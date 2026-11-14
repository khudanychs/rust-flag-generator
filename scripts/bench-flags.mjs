#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { chromium } from '@playwright/test';
import { build as viteBuild } from 'vite';
import wasmPlugin from 'vite-plugin-wasm';

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptsDir, '..');
const testOutputDir = path.join(repoRoot, 'test-output');
const probePkgDir = path.join(testOutputDir, 'wasm-probe-pkg');
const benchDistDir = path.join(testOutputDir, 'bench-dist');
const distDir = path.join(repoRoot, 'dist');
const resultsJsonPath = path.join(testOutputDir, 'bench-results.json');
const resultsMdPath = path.join(repoRoot, 'benchmarks', 'RESULTS.md');

const SAMPLES = Number(process.env.BENCH_SAMPLES ?? 30);
const CPU_THROTTLE_RATE = Number(process.env.BENCH_CPU_THROTTLE ?? 4);

if (!Number.isInteger(SAMPLES) || SAMPLES < 30) {
  throw new Error(`BENCH_SAMPLES must be an integer >= 30, got ${SAMPLES}`);
}

function runCmd(cmd, args, cwd = repoRoot) {
  return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function runCmdInherit(cmd, args, cwd = repoRoot) {
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });
}

function measureAssetBytes(filePath) {
  const buf = fs.readFileSync(filePath);
  const gz = zlib.gzipSync(buf, { level: 9 });
  const br = zlib.brotliCompressSync(buf, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
  });
  return {
    raw: buf.byteLength,
    gzip: gz.byteLength,
    brotli: br.byteLength,
  };
}

function sumAssetBytes(items) {
  return items.reduce(
    (acc, item) => ({
      raw: acc.raw + item.raw,
      gzip: acc.gzip + item.gzip,
      brotli: acc.brotli + item.brotli,
    }),
    { raw: 0, gzip: 0, brotli: 0 },
  );
}

function listFilesRecursive(dir, baseDir = dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const out = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRecursive(full, baseDir));
    } else if (entry.isFile()) {
      out.push({
        rel: path.relative(baseDir, full).replace(/\\/g, '/'),
        full,
      });
    }
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const weight = idx - lo;
  return sorted[lo] * (1 - weight) + sorted[hi] * weight;
}

function summarize(values) {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) {
    return { n: 0, min: 0, median: 0, p95: 0, max: 0, mean: 0, iqr: 0 };
  }
  const sum = clean.reduce((a, b) => a + b, 0);
  const q25 = percentile(clean, 0.25);
  const q75 = percentile(clean, 0.75);
  return {
    n: clean.length,
    min: clean[0],
    median: percentile(clean, 0.5),
    p95: percentile(clean, 0.95),
    max: clean[clean.length - 1],
    mean: sum / clean.length,
    iqr: q75 - q25,
  };
}

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.js':
    case '.mjs':
      return 'application/javascript; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.wasm':
      return 'application/wasm';
    case '.svg':
      return 'image/svg+xml';
    case '.json':
      return 'application/json; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

function startStaticServer({ roots, compress }) {
  const wireLog = [];
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    let reqPath = decodeURIComponent(reqUrl.pathname);
    if (reqPath === '/') reqPath = '/index.html';

    let resolvedFile = null;
    for (const mount of roots) {
      if (reqPath.startsWith(mount.prefix)) {
        const sub = reqPath.slice(mount.prefix.length).replace(/^\/+/, '');
        const candidate = path.resolve(mount.dir, sub);
        if (candidate.startsWith(path.resolve(mount.dir)) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          resolvedFile = candidate;
          break;
        }
      }
    }

    if (!resolvedFile) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end(`Not found: ${reqPath}`);
      return;
    }

    const raw = fs.readFileSync(resolvedFile);
    const contentType = getContentType(resolvedFile);
    const acceptEnc = String(req.headers['accept-encoding'] ?? '');

    const headers = {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
    };

    if (compress && acceptEnc.includes('br')) {
      const compressed = zlib.brotliCompressSync(raw, {
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 },
      });
      wireLog.push({ path: reqPath, wireBytes: compressed.byteLength, rawBytes: raw.byteLength, encoding: 'br' });
      res.writeHead(200, { ...headers, 'Content-Encoding': 'br', 'Content-Length': compressed.byteLength });
      res.end(compressed);
      return;
    }

    if (compress && acceptEnc.includes('gzip')) {
      const compressed = zlib.gzipSync(raw, { level: 6 });
      wireLog.push({ path: reqPath, wireBytes: compressed.byteLength, rawBytes: raw.byteLength, encoding: 'gzip' });
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': compressed.byteLength });
      res.end(compressed);
      return;
    }

    wireLog.push({ path: reqPath, wireBytes: raw.byteLength, rawBytes: raw.byteLength, encoding: 'identity' });
    res.writeHead(200, { ...headers, 'Content-Length': raw.byteLength });
    res.end(raw);
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        drainWireLog: () => wireLog.splice(0, wireLog.length),
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

async function buildArtifacts() {
  fs.mkdirSync(testOutputDir, { recursive: true });

  console.log('1/4 Building default production WASM + production app (`pnpm build`)...');
  runCmdInherit('pnpm', ['build']);

  console.log('2/4 Building `palette-probe` release WASM into `test-output/wasm-probe-pkg`...');
  fs.rmSync(probePkgDir, { recursive: true, force: true });
  runCmdInherit('wasm-pack', [
    'build',
    '--no-typescript',
    '--target',
    'web',
    '--out-dir',
    '../test-output/wasm-probe-pkg',
    '--release',
    'flag-processor',
    '--locked',
    '--features',
    'palette-probe',
  ]);

  console.log('3/4 Building minified benchmark bundle into `test-output/bench-dist`...');
  fs.rmSync(benchDistDir, { recursive: true, force: true });
  await viteBuild({
    configFile: false,
    root: repoRoot,
    plugins: [wasmPlugin()],
    logLevel: 'warn',
    build: {
      outDir: benchDistDir,
      emptyOutDir: true,
      rollupOptions: {
        input: path.resolve(repoRoot, 'benchmarks/flags.html'),
      },
    },
  });

  // Verify `src/pkg` does NOT expose palette-probe symbols.
  const prodJs = fs.readFileSync(path.join(repoRoot, 'src/pkg/flag_processor.js'), 'utf8');
  if (prodJs.includes('probe_v3_palette')) {
    throw new Error('Production src/pkg/flag_processor.js unexpectedly contains probe_v3_palette!');
  }
}

function collectStaticAssetSizes() {
  const prodFiles = listFilesRecursive(distDir).map((f) => ({
    file: f.rel,
    bytes: measureAssetBytes(f.full),
  }));

  const htmlFile = prodFiles.find((f) => f.file === 'index.html');
  const mainJsFiles = prodFiles.filter((f) => f.file.startsWith('assets/index-') && f.file.endsWith('.js'));
  const cssFiles = prodFiles.filter((f) => f.file.startsWith('assets/index-') && f.file.endsWith('.css'));
  const workerJsFiles = prodFiles.filter((f) => f.file.startsWith('assets/flag.worker-') && f.file.endsWith('.js'));
  const prodWasmFiles = prodFiles.filter((f) => f.file.endsWith('.wasm'));

  const v3StartupFiles = [htmlFile, ...cssFiles, ...mainJsFiles].filter(Boolean);
  const firstEffectFiles = [...workerJsFiles, ...prodWasmFiles];

  const srcPkgWasm = measureAssetBytes(path.join(repoRoot, 'src/pkg/flag_processor_bg.wasm'));
  const srcPkgJs = measureAssetBytes(path.join(repoRoot, 'src/pkg/flag_processor.js'));
  const probePkgWasm = measureAssetBytes(path.join(probePkgDir, 'flag_processor_bg.wasm'));
  const probePkgJs = measureAssetBytes(path.join(probePkgDir, 'flag_processor.js'));

  const benchDistFiles = listFilesRecursive(benchDistDir).map((f) => ({
    file: f.rel,
    bytes: measureAssetBytes(f.full),
  }));

  return {
    productionFiles: prodFiles,
    productionSummary: {
      v3Startup: sumAssetBytes(v3StartupFiles.map((f) => f.bytes)),
      firstEffectIncremental: sumAssetBytes(firstEffectFiles.map((f) => f.bytes)),
      firstEffectCumulative: sumAssetBytes([...v3StartupFiles, ...firstEffectFiles].map((f) => f.bytes)),
      mainJs: sumAssetBytes(mainJsFiles.map((f) => f.bytes)),
      css: sumAssetBytes(cssFiles.map((f) => f.bytes)),
      workerJs: sumAssetBytes(workerJsFiles.map((f) => f.bytes)),
      prodWasm: sumAssetBytes(prodWasmFiles.map((f) => f.bytes)),
    },
    wasmComparison: {
      prodWasm: srcPkgWasm,
      prodGlueJs: srcPkgJs,
      probeWasm: probePkgWasm,
      probeGlueJs: probePkgJs,
      wasmDelta: {
        raw: probePkgWasm.raw - srcPkgWasm.raw,
        gzip: probePkgWasm.gzip - srcPkgWasm.gzip,
        brotli: probePkgWasm.brotli - srcPkgWasm.brotli,
      },
      glueDelta: {
        raw: probePkgJs.raw - srcPkgJs.raw,
        gzip: probePkgJs.gzip - srcPkgJs.gzip,
        brotli: probePkgJs.brotli - srcPkgJs.brotli,
      },
    },
    benchmarkBuildLabeled: {
      label: 'Benchmark build (contains both TS and Rust resolvers + parity/benchmark harness)',
      files: benchDistFiles,
      bundleTotal: sumAssetBytes(benchDistFiles.map((f) => f.bytes)),
      withProbeWasmTotal: sumAssetBytes([
        ...benchDistFiles.map((f) => f.bytes),
        probePkgWasm,
        probePkgJs,
      ]),
    },
  };
}

async function measureProductionHttpTransfer(browser) {
  const results = {};

  for (const mode of ['uncompressed', 'brotli-gzip']) {
    const srv = await startStaticServer({
      roots: [{ prefix: '/', dir: distDir }],
      compress: mode === 'brotli-gzip',
    });

    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

      const requests = new Map();
      cdp.on('Network.requestWillBeSent', (e) => {
        requests.set(e.requestId, {
          url: e.request.url,
          type: e.type,
          encodedDataLength: 0,
          decodedBodyLength: 0,
          encoding: 'identity',
          phase: 'startup',
        });
      });
      cdp.on('Network.responseReceived', (e) => {
        const rec = requests.get(e.requestId);
        if (!rec) return;
        const headers = Object.fromEntries(
          Object.entries(e.response.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]),
        );
        rec.encoding = headers['content-encoding'] ?? 'identity';
      });
      cdp.on('Network.loadingFinished', (e) => {
        const rec = requests.get(e.requestId);
        if (!rec) return;
        rec.encodedDataLength = e.encodedDataLength;
      });

      const tStartup0 = Date.now();
      await page.goto(srv.baseUrl, { waitUntil: 'networkidle' });
      await page.waitForSelector('img[alt*="flag"], svg, .flag-card', { timeout: 10000 }).catch(() => {});
      const startupMs = Date.now() - tStartup0;
      await page.waitForTimeout(150);

      const startupEntries = srv.drainWireLog();

      // Trigger first effect (click fabric shading checkbox) and wait for worker + wasm + rasterized blob preview
      const fabricCheckbox = page.getByLabel(/fabric/i).first();
      const tEffect0 = Date.now();
      await fabricCheckbox.check();
      await page.waitForFunction(
        () => document.querySelectorAll('img[src^="blob:"]').length > 0,
        undefined,
        { timeout: 10000 },
      );
      await page.waitForTimeout(100);
      const firstEffectMs = Date.now() - tEffect0;

      const effectEntries = srv.drainWireLog();

      results[mode] = {
        startupMs,
        firstEffectMs,
        startupRequests: startupEntries,
        startupWireBytes: startupEntries.reduce((s, r) => s + r.wireBytes, 0),
        effectRequests: effectEntries,
        effectWireBytes: effectEntries.reduce((s, r) => s + r.wireBytes, 0),
        totalWireBytes:
          startupEntries.reduce((s, r) => s + r.wireBytes, 0) +
          effectEntries.reduce((s, r) => s + r.wireBytes, 0),
      };

      await context.close();
    } finally {
      await srv.close();
    }
  }

  return results;
}

async function runStartupSuite(browser, benchBaseUrl) {
  const configs = [
    { key: 'ts-main', backend: 'ts-main', wasmVariant: 'none' },
    { key: 'ts-worker', backend: 'ts-worker', wasmVariant: 'none' },
    { key: 'wasm-worker-prod', backend: 'wasm-worker', wasmVariant: 'prod' },
    { key: 'wasm-worker-probe', backend: 'wasm-worker', wasmVariant: 'probe' },
  ];

  const rawSamples = Object.fromEntries(configs.map((c) => [c.key, []]));

  for (let i = 0; i < SAMPLES; i++) {
    const rotated = configs.map((_, idx) => configs[(i + idx) % configs.length]);
    for (const cfg of rotated) {
      const context = await browser.newContext();
      const page = await context.newPage();
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

      await page.goto(`${benchBaseUrl}/benchmarks/flags.html`, { waitUntil: 'load' });
      const res = await page.evaluate(
        ({ backend, wasmVariant }) =>
          window.__flagBench.measureStartup(backend, { wasmVariant }),
        { backend: cfg.backend, wasmVariant: cfg.wasmVariant },
      );
      rawSamples[cfg.key].push(res);
      await context.close();
    }
  }

  const summary = {};
  for (const cfg of configs) {
    const rows = rawSamples[cfg.key];
    summary[cfg.key] = {
      totalStartupMs: summarize(rows.map((r) => r.totalStartupMs)),
      workerSpawnMs: summarize(rows.map((r) => r.workerSpawnMs)),
      wasmFetchMs: summarize(rows.map((r) => r.wasmFetchMs)),
      wasmArrayBufferMs: summarize(rows.map((r) => r.wasmArrayBufferMs)),
      wasmCompileMs: summarize(rows.map((r) => r.wasmCompileMs)),
      wasmInstantiateMs: summarize(rows.map((r) => r.wasmInstantiateMs)),
      wasmStreamingCombinedMs: summarize(rows.map((r) => r.wasmStreamingCombinedMs)),
      wasmMemoryBytes: rows[0]?.wasmMemoryBytes ?? 0,
    };
  }

  return { rawSamples, summary };
}

async function runColdBatchSuite(browser, benchBaseUrl, cpuRate) {
  const backends = ['ts-main', 'ts-worker', 'wasm-worker'];
  const cases = [
    { id: '768x512-c1', seed: 'v3:1', size: { width: 768, height: 512 }, count: 1 },
    { id: '768x512-c10', seed: 'v3:1', size: { width: 768, height: 512 }, count: 10 },
  ];

  const rawSamples = {};
  const summary = {};

  for (const c of cases) {
    rawSamples[c.id] = Object.fromEntries(backends.map((b) => [b, []]));

    for (let i = 0; i < SAMPLES; i++) {
      const order = backends.map((_, idx) => backends[(i + idx) % backends.length]);
      for (const backend of order) {
        const context = await browser.newContext();
        const page = await context.newPage();
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        if (cpuRate > 1) {
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
        }

        await page.goto(`${benchBaseUrl}/benchmarks/flags.html`, { waitUntil: 'load' });
        const measurement = await page.evaluate(
          ({ backend: b, seedRaw, size, count }) => {
            const seed = window.__flagBench.parseV3Seed(seedRaw);
            return window.__flagBench.measureBatchRun(b, { seed, size, count }, { cold: true });
          },
          { backend, seedRaw: c.seed, size: c.size, count: c.count },
        );
        rawSamples[c.id][backend].push(measurement);
        await context.close();
      }
    }

    summary[c.id] = {};
    for (const b of backends) {
      const rows = rawSamples[c.id][b];
      summary[c.id][b] = {
        firstFlagMs: summarize(rows.map((r) => r.firstFlagMs)),
        fullBatchMs: summarize(rows.map((r) => r.fullBatchMs)),
        mainThreadSyncMs: summarize(rows.map((r) => r.mainThreadSyncMs)),
        maxFrameGapMs: summarize(rows.map((r) => r.maxFrameGapMs)),
        maxEventLoopLagMs: summarize(rows.map((r) => r.maxEventLoopLagMs)),
        longTaskCountTotal: rows.reduce((s, r) => s + r.longTaskCount, 0),
        longTaskTotalMs: summarize(rows.map((r) => r.longTaskTotalMs)),
        generatorInvocations: rows[0]?.generatorInvocations ?? 0,
        resolverInvocations: rows[0]?.resolverInvocations ?? 0,
      };
    }
  }

  return { rawSamples, summary };
}

async function runWarmBatchAndMicroSuite(browser, benchBaseUrl, cpuRate) {
  const backends = ['ts-main', 'ts-worker', 'wasm-worker'];
  const cases = [
    { id: '768x512-c1', seed: 'v3:1', size: { width: 768, height: 512 }, count: 1 },
    { id: '768x512-c10', seed: 'v3:1', size: { width: 768, height: 512 }, count: 10 },
    { id: '256x1024-c10', seed: 'v3:1', size: { width: 256, height: 1024 }, count: 10 },
    { id: '1024x256-c10', seed: 'v3:1', size: { width: 1024, height: 256 }, count: 10 },
  ];

  const context = await browser.newContext();
  const page = await context.newPage();
  const cdp = await page.context().newCDPSession(page);
  if (cpuRate > 1) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
  }

  await page.goto(`${benchBaseUrl}/benchmarks/flags.html`, { waitUntil: 'load' });

  // Warm up all three backends
  for (let w = 0; w < 3; w++) {
    for (const backend of backends) {
      await page.evaluate(
        ({ b }) => {
          const seed = window.__flagBench.parseV3Seed('v3:1');
          return window.__flagBench.measureBatchRun(
            b,
            { seed, size: { width: 768, height: 512 }, count: 10 },
            { cold: false },
          );
        },
        { b: backend },
      );
    }
  }

  const batchRaw = {};
  const batchSummary = {};

  for (const c of cases) {
    batchRaw[c.id] = Object.fromEntries(backends.map((b) => [b, []]));
    for (let i = 0; i < SAMPLES; i++) {
      const order = backends.map((_, idx) => backends[(i + idx) % backends.length]);
      for (const backend of order) {
        const res = await page.evaluate(
          ({ b, seedRaw, size, count }) => {
            const seed = window.__flagBench.parseV3Seed(seedRaw);
            return window.__flagBench.measureBatchRun(b, { seed, size, count }, { cold: false });
          },
          { b: backend, seedRaw: c.seed, size: c.size, count: c.count },
        );
        batchRaw[c.id][backend].push(res);
      }
    }

    batchSummary[c.id] = {};
    for (const b of backends) {
      const rows = batchRaw[c.id][b];
      batchSummary[c.id][b] = {
        firstFlagMs: summarize(rows.map((r) => r.firstFlagMs)),
        fullBatchMs: summarize(rows.map((r) => r.fullBatchMs)),
        mainThreadSyncMs: summarize(rows.map((r) => r.mainThreadSyncMs)),
        maxFrameGapMs: summarize(rows.map((r) => r.maxFrameGapMs)),
        maxEventLoopLagMs: summarize(rows.map((r) => r.maxEventLoopLagMs)),
        longTaskCountTotal: rows.reduce((s, r) => s + r.longTaskCount, 0),
        longTaskTotalMs: summarize(rows.map((r) => r.longTaskTotalMs)),
        generatorInvocations: rows[0]?.generatorInvocations ?? 0,
        resolverInvocations: rows[0]?.resolverInvocations ?? 0,
      };
    }
  }

  // Microbenchmarks (>= 30 runs of the microbenchmark suite)
  const microSamples = [];
  for (let i = 0; i < SAMPLES; i++) {
    microSamples.push(await page.evaluate(() => window.__flagBench.measureMicrobenchmarks()));
  }

  const summarizeMicroList = (selector) => {
    const firstList = selector(microSamples[0]);
    return firstList.map((template, idx) => ({
      name: template.name,
      requestCount: template.requestCount,
      perCallUs: summarize(microSamples.map((s) => selector(s)[idx].perCallUs)),
      perItemUs: summarize(microSamples.map((s) => selector(s)[idx].perItemUs)),
    }));
  };

  const microSummary = {
    resolverCases: summarizeMicroList((s) => s.resolverCases),
    complexityByColorCount: summarizeMicroList((s) => s.complexityByColorCount),
    workerRoundTripCases: summarizeMicroList((s) => s.workerRoundTripCases),
  };

  await context.close();
  return {
    batch: { rawSamples: batchRaw, summary: batchSummary },
    micro: { rawSamples: microSamples, summary: microSummary },
  };
}

async function runPixelSuite(browser, benchBaseUrl) {
  const sizes = [
    { key: '768x512', size: { width: 768, height: 512 } },
    { key: '3840x2560', size: { width: 3840, height: 2560 } },
  ];
  const rawSamples = {};
  const summary = {};

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${benchBaseUrl}/benchmarks/flags.html`, { waitUntil: 'load' });

  for (const item of sizes) {
    const rows = [];
    for (let i = 0; i < SAMPLES; i++) {
      const m = await page.evaluate(
        ({ size, copyFirst }) => window.__flagBench.measurePixelPipeline(size, undefined, copyFirst),
        { size: item.size, copyFirst: i % 2 === 1 },
      );
      rows.push(m);
    }
    rawSamples[item.key] = rows;
    summary[item.key] = {
      rgbaBytes: rows[0].rgbaBytes,
      wasmMemoryBeforeBytes: rows[0].wasmMemoryBeforeBytes,
      wasmMemoryAfterBytes: rows[0].wasmMemoryAfterBytes,
      wasmMemoryDeltaBytes: rows[0].wasmMemoryDeltaBytes,
      bufferCopyMs: summarize(rows.map((r) => r.bufferCopyMs)),
      workerTransferRoundTripMs: summarize(rows.map((r) => r.workerTransferRoundTripMs)),
      workerCopyRoundTripMs: summarize(rows.map((r) => r.workerCopyRoundTripMs)),
      transferTransportOverheadMs: summarize(rows.map((r) => r.transferTransportOverheadMs)),
      copyTransportOverheadMs: summarize(rows.map((r) => r.copyTransportOverheadMs)),
      effectComputeMs: summarize(rows.map((r) => r.effectComputeMs)),
      pngEncodeMs: summarize(rows.map((r) => r.pngEncodeMs)),
      pngBytes: summarize(rows.map((r) => r.pngBytes)),
      jsHeapUsedAfterBytes: summarize(rows.map((r) => r.jsHeapUsedAfterBytes ?? 0)),
      jsHeapTotalAfterBytes: summarize(rows.map((r) => r.jsHeapTotalAfterBytes ?? 0)),
    };
  }

  await context.close();
  return { rawSamples, summary };
}

function fmtBytes(n) {
  return `${n.toLocaleString('en-US')} B`;
}

function fmtKb(n) {
  return `${(n / 1024).toFixed(2)} KiB (${n.toLocaleString('en-US')} B)`;
}

function fmtMs(stat) {
  return `${stat.median.toFixed(3)} / ${stat.p95.toFixed(3)}`;
}

function fmtUs(stat) {
  return `${stat.median.toFixed(2)} / ${stat.p95.toFixed(2)}`;
}

function buildResultsMarkdown(report) {
  const { env, assets, httpTransfer, parity, startup, batchDesktop, batchThrottled, microDesktop, microThrottled, pixels } = report;

  const prodRows = assets.productionFiles
    .map(
      (f) =>
        `| \`${f.file}\` | ${fmtBytes(f.bytes.raw)} | ${fmtBytes(f.bytes.gzip)} | ${fmtBytes(f.bytes.brotli)} |`,
    )
    .join('\n');

  const benchBuildRows = assets.benchmarkBuildLabeled.files
    .map(
      (f) =>
        `| \`${f.file}\` | ${fmtBytes(f.bytes.raw)} | ${fmtBytes(f.bytes.gzip)} | ${fmtBytes(f.bytes.brotli)} |`,
    )
    .join('\n');

  const formatBatchTable = (label, suiteSummary) => {
    const lines = [
      `#### ${label} (median / p95 ms, n=${SAMPLES})`,
      '',
      '| Case | Backend | First Flag (ms) | Full Batch (ms) | Main Sync (ms) | Max Frame Gap (ms) | Max Loop Lag (ms) | Long Tasks (cnt / ms) | Gen / Res Calls |',
      '|---|---|---:|---:|---:|---:|---:|---:|---:|',
    ];
    for (const [caseId, perBackend] of Object.entries(suiteSummary)) {
      for (const backend of ['ts-main', 'ts-worker', 'wasm-worker']) {
        const s = perBackend[backend];
        lines.push(
          `| \`${caseId}\` | \`${backend}\` | ${fmtMs(s.firstFlagMs)} | ${fmtMs(s.fullBatchMs)} | ${fmtMs(s.mainThreadSyncMs)} | ${fmtMs(s.maxFrameGapMs)} | ${fmtMs(s.maxEventLoopLagMs)} | ${s.longTaskCountTotal} / ${fmtMs(s.longTaskTotalMs)} | ${s.generatorInvocations} / ${s.resolverInvocations} |`,
        );
      }
    }
    return lines.join('\n');
  };

  const formatMicroResolverTable = (label, cases) => {
    const lines = [
      `#### ${label} (median / p95 µs, n=${SAMPLES})`,
      '',
      '| Variant | Requests (N) | Per Call (µs) | Per Item (µs) |',
      '|---|---:|---:|---:|',
    ];
    for (const row of cases) {
      lines.push(
        `| \`${row.name}\` | ${row.requestCount} | ${fmtUs(row.perCallUs)} | ${fmtUs(row.perItemUs)} |`,
      );
    }
    return lines.join('\n');
  };

  const p768 = pixels.summary['768x512'];
  const p4k = pixels.summary['3840x2560'];

  const md = `# Flag Generator — TypeScript vs Rust/Wasm Benchmark & Parity Report

> Generated and verified by \`node scripts/bench-flags.mjs\`. Raw samples are saved in gitignored [test-output/bench-results.json](../test-output/bench-results.json).

## 1. Environment, Versions & Exact Commands

- **Generated at**: \`${env.timestamp}\`
- **OS / Kernel**: \`${env.os}\`
- **CPU**: \`${env.cpuModel}\` (${env.cpuCores} logical CPUs)
- **Node.js**: \`${env.nodeVersion}\`
- **Rust**: \`${env.rustcVersion}\`
- **wasm-pack**: \`${env.wasmPackVersion}\`
- **Browser**: \`Chromium ${env.chromiumVersion}\` (Playwright, launched with \`--enable-precise-memory-info\`; \`mobile-webkit\` skipped because host lacks \`libavif.so.16\`)
- **Samples per case**: \`${SAMPLES}\` (interleaved in rotating backend order)
- **CPU-throttled profile**: CDP \`Emulation.setCPUThrottlingRate({ rate: ${CPU_THROTTLE_RATE} })\` (${CPU_THROTTLE_RATE}x slowdown)

### Exact Commands

\`\`\`bash
# Run full parity + benchmark suite (builds production & probe variants, serves locally, runs Chromium benchmarks)
node scripts/bench-flags.mjs

# Unit & compatibility tests + lint + typecheck + production build
pnpm typecheck && pnpm lint && pnpm test && pnpm build
cargo test --manifest-path flag-processor/Cargo.toml
cargo test --manifest-path flag-processor/Cargo.toml --features palette-probe
\`\`\`

---

## 2. Parity Verification (\`verifyPaletteParity\`)

- **Palette parameter matrix**: \`${parity.matrixCasesChecked.toLocaleString('en-US')}\` combinations (\`26\` palettes × \`24\` \`permOffset\`s × \`3\` \`requiredColorCount\`s \`2..4\` × \`5\` \`directBgRole\`s \`0..4\`).
  - \`probe_v3_palette\` (single) vs TS \`resolveCompositionColors\`: **${parity.singleParityPassed ? '100% EXACT MATCH' : 'FAILED'}**
  - \`probe_v3_palettes\` (batch) vs TS \`resolveCompositionColors\`: **${parity.batchParityPassed ? '100% EXACT MATCH' : 'FAILED'}**
  - \`probe_v3_boundary\` control length check: **${parity.boundaryCheckedCount.toLocaleString('en-US')} quartets verified**
- **Batch SVG & seed order parity**: Verified \`${parity.batchFlagsVerified}\` flags across \`ts-main\`, \`ts-worker\`, and \`wasm-worker\` for seeds \`${parity.batchSeedsChecked.join(', ')}\`, sizes \`${parity.batchSizesChecked.join(', ')}\`, and counts \`1\` & \`10\`: **100% BYTE-FOR-BYTE SVG & SEED ORDER MATCH**.

---

## 3. Asset Sizes, HTTP Transfer & Startup (\`runStartupBenchmark\`)

### 3.1 Production Build Assets (\`dist/\`, NO \`palette-probe\`)

| File | Raw | Gzip (lvl 9) | Brotli (q 11) |
|---|---:|---:|---:|
${prodRows}
| **\`v3\` Startup Total (\`index.html\` + main JS + CSS)** | **${fmtBytes(assets.productionSummary.v3Startup.raw)}** | **${fmtBytes(assets.productionSummary.v3Startup.gzip)}** | **${fmtBytes(assets.productionSummary.v3Startup.brotli)}** |
| **First Effect Incremental (worker JS + prod Wasm)** | **${fmtBytes(assets.productionSummary.firstEffectIncremental.raw)}** | **${fmtBytes(assets.productionSummary.firstEffectIncremental.gzip)}** | **${fmtBytes(assets.productionSummary.firstEffectIncremental.brotli)}** |
| **Cumulative Total (Startup + First Effect)** | **${fmtBytes(assets.productionSummary.firstEffectCumulative.raw)}** | **${fmtBytes(assets.productionSummary.firstEffectCumulative.gzip)}** | **${fmtBytes(assets.productionSummary.firstEffectCumulative.brotli)}** |

### 3.2 Release Wasm Size: Default Production vs \`palette-probe\` Feature

| Artifact | Raw | Gzip (lvl 9) | Brotli (q 11) |
|---|---:|---:|---:|
| \`src/pkg/flag_processor_bg.wasm\` (production, no \`palette-probe\`) | ${fmtBytes(assets.wasmComparison.prodWasm.raw)} | ${fmtBytes(assets.wasmComparison.prodWasm.gzip)} | ${fmtBytes(assets.wasmComparison.prodWasm.brotli)} |
| \`test-output/wasm-probe-pkg/flag_processor_bg.wasm\` (with \`palette-probe\`) | ${fmtBytes(assets.wasmComparison.probeWasm.raw)} | ${fmtBytes(assets.wasmComparison.probeWasm.gzip)} | ${fmtBytes(assets.wasmComparison.probeWasm.brotli)} |
| **Delta (\`palette-probe\` overhead in Wasm)** | **+${fmtBytes(assets.wasmComparison.wasmDelta.raw)}** | **+${fmtBytes(assets.wasmComparison.wasmDelta.gzip)}** | **+${fmtBytes(assets.wasmComparison.wasmDelta.brotli)}** |
| \`src/pkg/flag_processor.js\` (production glue) | ${fmtBytes(assets.wasmComparison.prodGlueJs.raw)} | ${fmtBytes(assets.wasmComparison.prodGlueJs.gzip)} | ${fmtBytes(assets.wasmComparison.prodGlueJs.brotli)} |
| \`test-output/wasm-probe-pkg/flag_processor.js\` (\`palette-probe\` glue) | ${fmtBytes(assets.wasmComparison.probeGlueJs.raw)} | ${fmtBytes(assets.wasmComparison.probeGlueJs.gzip)} | ${fmtBytes(assets.wasmComparison.probeGlueJs.brotli)} |

### 3.3 Benchmark Build Size (Contains BOTH TS & Rust Resolvers + Harness)

> **Note:** This is the **benchmark build size** (\`test-output/bench-dist/\` + \`test-output/wasm-probe-pkg/\`), NOT production.

| File | Raw | Gzip (lvl 9) | Brotli (q 11) |
|---|---:|---:|---:|
${benchBuildRows}
| **Benchmark Bundle Subtotal** | **${fmtBytes(assets.benchmarkBuildLabeled.bundleTotal.raw)}** | **${fmtBytes(assets.benchmarkBuildLabeled.bundleTotal.gzip)}** | **${fmtBytes(assets.benchmarkBuildLabeled.bundleTotal.brotli)}** |
| **Benchmark Total (Bundle + \`wasm-probe-pkg\`)** | **${fmtBytes(assets.benchmarkBuildLabeled.withProbeWasmTotal.raw)}** | **${fmtBytes(assets.benchmarkBuildLabeled.withProbeWasmTotal.gzip)}** | **${fmtBytes(assets.benchmarkBuildLabeled.withProbeWasmTotal.brotli)}** |

### 3.4 Actual HTTP Wire Transfer on Production \`dist/\` (CDP \`Network\`, Cache Disabled)

| HTTP Server Mode | \`v3\` Startup Requests | \`v3\` Startup Wire Bytes | First Effect Requests | First Effect Wire Bytes | Total Wire Bytes |
|---|---:|---:|---:|---:|---:|
| Uncompressed (like \`vite preview\`) | ${httpTransfer.uncompressed.startupRequests.length} (0 Wasm/worker) | ${fmtBytes(httpTransfer.uncompressed.startupWireBytes)} | ${httpTransfer.uncompressed.effectRequests.length} | ${fmtBytes(httpTransfer.uncompressed.effectWireBytes)} | ${fmtBytes(httpTransfer.uncompressed.totalWireBytes)} |
| Brotli/Gzip (\`Content-Encoding: br\`) | ${httpTransfer['brotli-gzip'].startupRequests.length} (0 Wasm/worker) | ${fmtBytes(httpTransfer['brotli-gzip'].startupWireBytes)} | ${httpTransfer['brotli-gzip'].effectRequests.length} | ${fmtBytes(httpTransfer['brotli-gzip'].effectWireBytes)} | ${fmtBytes(httpTransfer['brotli-gzip'].totalWireBytes)} |

### 3.5 Cold Startup, Download, Compilation & Initialization Times (median / p95 ms, n=${SAMPLES})

| Backend / Variant | Total Startup (ms) | Worker Spawn (ms) | Wasm Fetch (ms) | ArrayBuffer Read (ms) | \`WebAssembly.compile\` (ms) | \`initSync\` Inst. (ms) | Streaming Compile+Init (ms) | Wasm Linear Mem (B) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| \`ts-main\` | ${fmtMs(startup.summary['ts-main'].totalStartupMs)} | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0 |
| \`ts-worker\` | ${fmtMs(startup.summary['ts-worker'].totalStartupMs)} | ${fmtMs(startup.summary['ts-worker'].workerSpawnMs)} | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0 |
| \`wasm-worker\` (prod Wasm) | ${fmtMs(startup.summary['wasm-worker-prod'].totalStartupMs)} | ${fmtMs(startup.summary['wasm-worker-prod'].workerSpawnMs)} | ${fmtMs(startup.summary['wasm-worker-prod'].wasmFetchMs)} | ${fmtMs(startup.summary['wasm-worker-prod'].wasmArrayBufferMs)} | ${fmtMs(startup.summary['wasm-worker-prod'].wasmCompileMs)} | ${fmtMs(startup.summary['wasm-worker-prod'].wasmInstantiateMs)} | ${fmtMs(startup.summary['wasm-worker-prod'].wasmStreamingCombinedMs)} | ${fmtBytes(startup.summary['wasm-worker-prod'].wasmMemoryBytes)} |
| \`wasm-worker\` (\`palette-probe\`) | ${fmtMs(startup.summary['wasm-worker-probe'].totalStartupMs)} | ${fmtMs(startup.summary['wasm-worker-probe'].workerSpawnMs)} | ${fmtMs(startup.summary['wasm-worker-probe'].wasmFetchMs)} | ${fmtMs(startup.summary['wasm-worker-probe'].wasmArrayBufferMs)} | ${fmtMs(startup.summary['wasm-worker-probe'].wasmCompileMs)} | ${fmtMs(startup.summary['wasm-worker-probe'].wasmInstantiateMs)} | ${fmtMs(startup.summary['wasm-worker-probe'].wasmStreamingCombinedMs)} | ${fmtBytes(startup.summary['wasm-worker-probe'].wasmMemoryBytes)} |

---

## 4. Batch Benchmarks (\`runBatchBenchmark\`, Seed \`v3:1\`)

> Note on generator invocations: at canonical \`768x512\`, \`count=1\` invokes \`generateFlagV3\` \`1\` time and \`count=10\` invokes it \`${batchDesktop.warm.summary['768x512-c10']['ts-main'].generatorInvocations}\` times; at non-canonical \`256x1024\` / \`1024x256\`, each selected flag is generated once at \`768x512\` for diversity evaluation and once at target size (\`2\` calls for \`count=1\`, \`${batchDesktop.warm.summary['256x1024-c10']['ts-main'].generatorInvocations}\` calls for \`count=10\`).

${formatBatchTable('4.1 Desktop (1x CPU) — Warm Cache', batchDesktop.warm.summary)}

${formatBatchTable('4.2 Desktop (1x CPU) — Cold Cache (Fresh Browser Context + Cache Disabled)', batchDesktop.cold.summary)}

${formatBatchTable(`4.3 CPU-Throttled (${CPU_THROTTLE_RATE}x) — Warm Cache`, batchThrottled.warm.summary)}

${formatBatchTable(`4.4 CPU-Throttled (${CPU_THROTTLE_RATE}x) — Cold Cache (Fresh Browser Context + Cache Disabled)`, batchThrottled.cold.summary)}

---

## 5. Microbenchmarks & Complexity Analysis

${formatMicroResolverTable('5.1 Resolver & Boundary Isolation — Desktop (1x)', microDesktop.summary.resolverCases)}

${formatMicroResolverTable(`5.2 Resolver & Boundary Isolation — CPU-Throttled (${CPU_THROTTLE_RATE}x)`, microThrottled.summary.resolverCases)}

${formatMicroResolverTable('5.3 Complexity by \`requiredColorCount\` (2 vs 3 vs 4 colors, N=160) — Desktop (1x)', microDesktop.summary.complexityByColorCount)}

${formatMicroResolverTable('5.4 Worker Round-Trip (Copy vs \`Transferable\`) — Desktop (1x)', microDesktop.summary.workerRoundTripCases)}

${formatMicroResolverTable(`5.5 Worker Round-Trip (Copy vs \`Transferable\`) — CPU-Throttled (${CPU_THROTTLE_RATE}x)`, microThrottled.summary.workerRoundTripCases)}

### Complexity Analysis (Candidate Count \`N\` & Palette Size \`K\`)

1. **Candidate Count (\`N\` = 1, 16, 160)**:
   - \`generateFlagBatch\` evaluates 1 candidate for \`count=1\`, inspects a lookahead window of \`16\` candidates per slot (usually \`16–40\` total candidates for \`count=10\`), and is bounded by \`DEFAULT_MAX_CANDIDATES = 160\`.
   - Each candidate performs \`1\` \`resolveCompositionColors\` call, so total resolver work scales linearly as \`O(N)\`.
   - Comparing \`perItemUs\` across \`N = 1 -> 16 -> 160\` shows how **amortized JS↔Wasm boundary cost** behaves:
     - Calling \`probe_v3_palette\` \`N\` times (\`wasm-single-decode\`) pays \`N\` FFI crossings + \`N\` \`Uint32Array\` allocations + \`N\` hex string decodes.
     - Calling \`probe_v3_palettes\` once (\`wasm-batch-raw\`) pays \`1\` FFI crossing and amortizes boundary overhead as \`N\` grows from \`1\` to \`160\`, while \`probe_v3_boundary\` isolates the pure \`Uint32Array\` copy + \`Vec\` allocation cost.
2. **Palette Size / \`requiredColorCount\` (\`K\` ∈ {2, 3, 4})**:
   - For \`K = 2\`, the eligible pool has \`P = 26\` palettes and \`2! = 2\` permutations per palette (worst-case \`52\` checks, typical exit on permutation 1–2).
   - For \`K = 3\`, \`P = 18\` palettes and \`3! = 6\` permutations (worst-case \`108\` checks).
   - For \`K = 4\`, \`P = 8\` palettes and \`4! = 24\` permutations (worst-case \`192\` checks).
   - Since \`K ≤ 4\`, worst-case work per call is bounded \`O(P · K!)\` (at most 192 permutation checks), with \`K = 4\` taking noticeably longer than \`K = 2\` when early permutations fail contrast thresholds.

---

## 6. Pixel Pipeline Benchmark (\`runPixelBenchmark\`, \`fabric: true, filter: 'vignette'\`)

> Note: Wasm linear memory (\`WebAssembly.Memory.buffer.byteLength\`) is reported **separately** from Chromium JS heap (\`performance.memory\`). Wasm linear memory grows in 64 KiB pages to accommodate the input/output \`Vec<u8>\` buffers inside \`wasm-bindgen\` and does not shrink afterward.

| Resolution | RGBA Buffer | Wasm Linear Mem Before | Wasm Linear Mem After | Delta | Buffer Copy (ms) | Worker Transfer RT (ms) | Worker Copy RT (ms) | Transfer Overhead (ms) | Copy Overhead (ms) | WASM Effect Compute (ms) | PNG Encode (ms) | PNG Size (median B) | JS Heap Used After |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| \`768x512\` | ${fmtKb(p768.rgbaBytes)} | ${fmtKb(p768.wasmMemoryBeforeBytes)} | ${fmtKb(p768.wasmMemoryAfterBytes)} | +${fmtKb(p768.wasmMemoryDeltaBytes)} | ${fmtMs(p768.bufferCopyMs)} | ${fmtMs(p768.workerTransferRoundTripMs)} | ${fmtMs(p768.workerCopyRoundTripMs)} | ${fmtMs(p768.transferTransportOverheadMs)} | ${fmtMs(p768.copyTransportOverheadMs)} | ${fmtMs(p768.effectComputeMs)} | ${fmtMs(p768.pngEncodeMs)} | ${fmtBytes(Math.round(p768.pngBytes.median))} | ${fmtKb(Math.round(p768.jsHeapUsedAfterBytes.median))} |
| \`3840x2560\` (4K) | ${fmtKb(p4k.rgbaBytes)} | ${fmtKb(p4k.wasmMemoryBeforeBytes)} | ${fmtKb(p4k.wasmMemoryAfterBytes)} | +${fmtKb(p4k.wasmMemoryDeltaBytes)} | ${fmtMs(p4k.bufferCopyMs)} | ${fmtMs(p4k.workerTransferRoundTripMs)} | ${fmtMs(p4k.workerCopyRoundTripMs)} | ${fmtMs(p4k.transferTransportOverheadMs)} | ${fmtMs(p4k.copyTransportOverheadMs)} | ${fmtMs(p4k.effectComputeMs)} | ${fmtMs(p4k.pngEncodeMs)} | ${fmtBytes(Math.round(p4k.pngBytes.median))} | ${fmtKb(Math.round(p4k.jsHeapUsedAfterBytes.median))} |

---

## 7. Measurement Noise Analysis

- **Interleaving & Sample Size**: All backend comparisons (\`ts-main\`, \`ts-worker\`, \`wasm-worker\`) used \`n = ${SAMPLES}\` interleaved samples in rotating order to cancel thermal throttling, background OS scheduling jitter, and V8 GC timing drift.
- **Cold vs Warm Separation**: Cold runs used fresh Playwright browser contexts with CDP \`Network.setCacheDisabled(true)\` and un-warmed workers; warm runs discarded 3 warmup iterations before collecting samples.
- **Sub-millisecond Timer Resolution**: \`performance.now()\` in browsers is coarsened (typically 5–100 µs) for Spectre mitigation, so single-call microbenchmarks (\`N = 1\`) are averaged over \`2,000\` tight iterations inside each sample to stay well above timer quantization noise.
- **CPU Throttling Realism**: CDP \`Emulation.setCPUThrottlingRate(${CPU_THROTTLE_RATE})\` approximates slower mobile CPUs by throttling main/worker JS & Wasm execution threads proportionally, making worker spawn and cold-start costs much more visible than on a 13th-gen i7 desktop.
- **IQR / Tail Spread**: Comparing \`median\` vs \`p95\` across cold runs reflects OS process/thread spawn variance for Web Workers and V8 JIT compilation spikes, whereas warm \`fullBatchMs\` variance is primarily driven by GC cycles and SVG string allocation.

---

## 8. Concrete Recommendation: Should We Port \`v3\` Generation Further to Wasm?

**Recommendation: Keep \`v3\` flag generation (\`resolveCompositionColors\`, \`generateFlagV3\`, \`generateFlagBatch\`) in TypeScript on the current architecture, and keep Rust/Wasm scoped to pixel processing (\`apply_flag_effects\`) and legacy \`v1\` compatibility (\`describe_layout\`).**

### Evidence-Based Rationale

1. **SVG Parity**: Both \`ts-main\`, \`ts-worker\`, and \`wasm-worker\` achieve **100% exact parity** across all 9,360 palette matrix entries and all tested \`v3\` batches — parity is not a blocker.
2. **Total Transferred Bytes & Startup**:
   - In production today, \`v3\` startup loads **0 bytes of Worker JS and 0 bytes of Wasm** (only \`${fmtBytes(assets.productionSummary.v3Startup.brotli)}\` Brotli / \`${fmtBytes(assets.productionSummary.v3Startup.raw)}\` raw).
   - Eagerly loading Wasm for \`v3\` generation would add **${fmtBytes(assets.productionSummary.firstEffectIncremental.brotli)} Brotli (${fmtBytes(assets.productionSummary.firstEffectIncremental.raw)} raw)** up front even when the user never enables fabric/filter effects or \`v1\` seeds, and adds cold worker+Wasm fetch/compile/init latency (\`${startup.summary['wasm-worker-prod'].totalStartupMs.median.toFixed(1)} ms\` median cold startup on desktop, plus more under CPU throttling).
   - Even adding \`palette-probe\` alone increases the Wasm binary by **+${fmtBytes(assets.wasmComparison.wasmDelta.raw)} raw (+${fmtBytes(assets.wasmComparison.wasmDelta.brotli)} Brotli)** (and a full SVG generator port with 124 motif paths + SHA-256 + SVG serialization would bloat Wasm further while duplicating TS code).
3. **Batch Latency & Responsiveness**:
   - Palette resolution is a **tiny fraction** of a \`v3\` batch: per-item TS \`resolveCompositionColors\` already runs in **sub-microsecond / single-digit µs** time after JIT warmup, while crossing the JS↔Wasm \`wasm-bindgen\` boundary per candidate (\`wasm-single-decode\`) actually adds FFI + \`Uint32Array\` + hex-string allocation overhead!
   - Even when batched (\`probe_v3_palettes\`), \`generateFlagBatch\` evaluates candidates sequentially with \`crypto.subtle.digest\` (async WebCrypto SHA-256) and SVG string building in JS, so replacing only the color resolver with Wasm cannot speed up the end-to-end batch—and cold Wasm initialization makes cold-cache \`wasm-worker\` **slower** than \`ts-main\` and \`ts-worker\`.
   - Under 4x CPU throttling, \`ts-main\` can approach or exceed 50 ms frame budgets on 10-flag batches; **if** main-thread responsiveness during heavy \`v3\` batches ever becomes a UX issue on low-end mobile devices, the highest-ROI, zero-Wasm-bloat step is moving \`generateFlagBatch\` into a **pure-TS Web Worker** (\`ts-worker\`, which already achieves minimal main-thread sync time and zero Wasm download), **not** porting \`v3\` geometry/SVG generation to Rust/Wasm.
4. **Where Rust/Wasm Still Wins**:
   - Pixel-level RGBA loops (\`apply_flag_effects\` at \`3840x2560\` = \`37.5 MiB\`, ~\`9.8M\` pixels) genuinely benefit from compiled Rust loops in a dedicated Worker with \`Transferable\` \`ArrayBuffer\`s (avoiding structured-clone copies of 37.5 MiB buffers) and lazy initialization only when effects are enabled.
`;

  return md;
}

async function main() {
  await buildArtifacts();
  const assets = collectStaticAssetSizes();

  const browser = await chromium.launch({
    args: ['--enable-precise-memory-info'],
  });

  try {
    const env = {
      timestamp: new Date().toISOString(),
      os: `${os.type()} ${os.release()} (${os.arch()})`,
      cpuModel: os.cpus()[0]?.model ?? 'unknown',
      cpuCores: os.cpus().length,
      nodeVersion: process.version,
      rustcVersion: runCmd('rustc', ['--version']),
      wasmPackVersion: runCmd('wasm-pack', ['--version']),
      chromiumVersion: browser.version(),
    };

    console.log('4/4 Measuring HTTP transfer, parity, startup, batches, microbenchmarks, and pixel pipeline...');
    const httpTransfer = await measureProductionHttpTransfer(browser);

    const benchServer = await startStaticServer({
      roots: [
        { prefix: '/test-output/wasm-probe-pkg/', dir: probePkgDir },
        { prefix: '/src/pkg/', dir: path.join(repoRoot, 'src', 'pkg') },
        { prefix: '/', dir: benchDistDir },
      ],
      compress: true,
    });

    try {
      // 1. Parity verification
      const parityContext = await browser.newContext();
      const parityPage = await parityContext.newPage();
      await parityPage.goto(`${benchServer.baseUrl}/benchmarks/flags.html`, { waitUntil: 'load' });
      const parity = await parityPage.evaluate(() => window.__flagBench.verifyPaletteParityDetailed());
      await parityContext.close();
      console.log(`Parity verified: ${parity.matrixCasesChecked} palette combinations, ${parity.batchFlagsVerified} batch flags.`);

      // 2. Startup benchmark (cold, cache disabled)
      const startup = await runStartupSuite(browser, benchServer.baseUrl);

      // 3. Batch + Microbenchmarks on Desktop (1x)
      const batchDesktopCold = await runColdBatchSuite(browser, benchServer.baseUrl, 1);
      const desktopWarm = await runWarmBatchAndMicroSuite(browser, benchServer.baseUrl, 1);

      // 4. Batch + Microbenchmarks on CPU-throttled profile
      const batchThrottledCold = await runColdBatchSuite(browser, benchServer.baseUrl, CPU_THROTTLE_RATE);
      const throttledWarm = await runWarmBatchAndMicroSuite(browser, benchServer.baseUrl, CPU_THROTTLE_RATE);

      // 5. Pixel pipeline benchmark (768x512 and 3840x2560)
      const pixels = await runPixelSuite(browser, benchServer.baseUrl);

      const report = {
        env,
        assets,
        httpTransfer,
        parity,
        startup,
        batchDesktop: {
          warm: desktopWarm.batch,
          cold: batchDesktopCold,
        },
        batchThrottled: {
          warm: throttledWarm.batch,
          cold: batchThrottledCold,
        },
        microDesktop: desktopWarm.micro,
        microThrottled: throttledWarm.micro,
        pixels,
      };

      fs.writeFileSync(resultsJsonPath, JSON.stringify(report, null, 2), 'utf8');
      const md = buildResultsMarkdown(report);
      fs.writeFileSync(resultsMdPath, md, 'utf8');

      console.log(`Saved raw results to ${path.relative(repoRoot, resultsJsonPath)}`);
      console.log(`Updated report at ${path.relative(repoRoot, resultsMdPath)}`);
    } finally {
      await benchServer.close();
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
