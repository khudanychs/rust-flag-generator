import { renderPixelsToPngBlob, type FilterType } from '../src/app/raster.ts';
import { generateFlagBatch, type BatchFlag } from '../src/flags/batch.ts';
import {
  V3_COMPOSITIONS,
  V3_PALETTES,
  resolveCompositionColors,
  type CompositionDefinition,
  type CompositionPalette,
} from '../src/flags/compositions.ts';
import { generateFlagV3 } from '../src/flags/generate-v3.ts';
import { rasterizeFlag, renderFlagSvg } from '../src/flags/render.ts';
import { parseSeed, type V3Seed } from '../src/flags/seed.ts';
import { flagSymbols } from '../src/flags/symbols.ts';
import type { FlagSize, LegacyLayout } from '../src/flags/types.ts';
import {
  DEFAULT_PROBE_MODULE_PATH,
  createWasmResolveColors,
  type BenchWorkerRequest,
  type BenchWorkerResponse,
  type ProbeWasmInitOutput,
  type ProbeWasmModule,
  type WorkerBackend,
} from './flags.worker.ts';

export type BenchmarkBackend = 'ts-main' | 'ts-worker' | 'wasm-worker';
export type BenchmarkRequest = Readonly<{ seed: V3Seed; size: FlagSize; count: 1 | 10 }>;
export type AssetBytes = Readonly<{ raw: number; gzip: number; brotli: number }>;

export interface PaletteParityReport {
  matrixCasesChecked: number;
  singleParityPassed: boolean;
  batchParityPassed: boolean;
  boundaryCheckedCount: number;
  batchSeedsChecked: readonly string[];
  batchSizesChecked: readonly string[];
  batchFlagsVerified: number;
}

export interface BatchRunMeasurement {
  backend: BenchmarkBackend;
  seed: string;
  size: FlagSize;
  count: 1 | 10;
  cold: boolean;
  firstFlagMs: number;
  fullBatchMs: number;
  generatorInvocations: number;
  resolverInvocations: number;
  longTaskCount: number;
  longTaskTotalMs: number;
  maxFrameGapMs: number;
  maxEventLoopLagMs: number;
  mainThreadSyncMs: number;
  flagsReturned: number;
  seedLabels: readonly string[];
}

export interface StartupStageMeasurement {
  backend: BenchmarkBackend;
  wasmVariant: 'none' | 'prod' | 'probe';
  totalStartupMs: number;
  workerSpawnMs: number;
  wasmFetchMs: number;
  wasmArrayBufferMs: number;
  wasmCompileMs: number;
  wasmInstantiateMs: number;
  wasmStreamingCombinedMs: number;
  wasmMemoryBytes: number;
}

export interface MicrobenchCaseResult {
  name: string;
  requestCount: number;
  iterations: number;
  totalMs: number;
  perCallUs: number;
  perItemUs: number;
}

export interface MicrobenchSuiteResult {
  resolverCases: readonly MicrobenchCaseResult[];
  complexityByColorCount: readonly MicrobenchCaseResult[];
  workerRoundTripCases: readonly MicrobenchCaseResult[];
}

export interface PixelBenchmarkMeasurement {
  size: FlagSize;
  rgbaBytes: number;
  wasmMemoryBeforeBytes: number;
  wasmMemoryAfterBytes: number;
  wasmMemoryDeltaBytes: number;
  bufferCopyMs: number;
  workerTransferRoundTripMs: number;
  workerCopyRoundTripMs: number;
  transferEffectMs: number;
  copyEffectMs: number;
  transferTransportOverheadMs: number;
  copyTransportOverheadMs: number;
  effectComputeMs: number;
  pngEncodeMs: number;
  pngBytes: number;
  jsHeapUsedBeforeBytes: number | null;
  jsHeapUsedAfterBytes: number | null;
  jsHeapTotalAfterBytes: number | null;
}

interface PerformanceMemoryInfo {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

type PerformanceWithMemory = Performance & {
  memory?: PerformanceMemoryInfo;
};

export const DEFAULT_PROD_WASM_MODULE_PATH = '/src/pkg/flag_processor.js';

const DIRECT_BG_ROLES: readonly CompositionDefinition['directBgRole'][] = [
  null,
  'primary',
  'secondary',
  'accent',
  'detail',
];

const SYNTHETIC_COMPS = new Map<string, CompositionDefinition>();
for (const colorCount of [2, 3, 4] as const) {
  for (const role of DIRECT_BG_ROLES) {
    SYNTHETIC_COMPS.set(`${colorCount}:${role ?? 'none'}`, {
      id: `parity-${colorCount}-${role ?? 'none'}`,
      family: V3_COMPOSITIONS[0].family,
      slotType: role === null ? null : 'center',
      requiredColorCount: colorCount,
      directBgRole: role,
      render: V3_COMPOSITIONS[0].render,
    });
  }
}

function getComp(
  colorCount: 2 | 3 | 4,
  role: CompositionDefinition['directBgRole'],
): CompositionDefinition {
  const comp = SYNTHETIC_COMPS.get(`${colorCount}:${role ?? 'none'}`);
  if (!comp) {
    throw new Error(`Missing synthetic composition for ${colorCount}:${role ?? 'none'}`);
  }
  return comp;
}

function rgbU32ToHex(rgb: number): string {
  return `#${(rgb >>> 0).toString(16).padStart(6, '0')}`;
}

function decodePalette(words: Uint32Array, offset = 0): CompositionPalette {
  return {
    primary: rgbU32ToHex(words[offset]),
    secondary: rgbU32ToHex(words[offset + 1]),
    accent: rgbU32ToHex(words[offset + 2]),
    detail: rgbU32ToHex(words[offset + 3]),
    motif: rgbU32ToHex(words[offset + 4]),
    directBg: rgbU32ToHex(words[offset + 5]),
  };
}

function palettesEqual(a: CompositionPalette, b: CompositionPalette): boolean {
  return (
    a.primary === b.primary &&
    a.secondary === b.secondary &&
    a.accent === b.accent &&
    a.detail === b.detail &&
    a.motif === b.motif &&
    a.directBg === b.directBg
  );
}

function resolveBrowserUrl(pathOrUrl: string): string {
  if (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null') {
    return new URL(pathOrUrl, window.location.origin).href;
  }
  return pathOrUrl;
}

let cachedMainProbe: { url: string; mod: ProbeWasmModule; output: ProbeWasmInitOutput } | null = null;

export async function loadMainProbeWasm(
  probeModuleUrl = DEFAULT_PROBE_MODULE_PATH,
): Promise<{ mod: ProbeWasmModule; output: ProbeWasmInitOutput }> {
  const resolved = resolveBrowserUrl(probeModuleUrl);
  if (cachedMainProbe && cachedMainProbe.url === resolved) {
    return { mod: cachedMainProbe.mod, output: cachedMainProbe.output };
  }
  const mod = (await import(/* @vite-ignore */ resolved)) as ProbeWasmModule;
  const output = await mod.default();
  cachedMainProbe = { url: resolved, mod, output };
  return { mod, output };
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type BenchWorkerPayload = DistributiveOmit<BenchWorkerRequest, 'id'>;

class BenchWorkerClient {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<
    number,
    {
      resolve: (resp: BenchWorkerResponse) => void;
      reject: (err: Error) => void;
      onItem?: (flag: BatchFlag) => void;
    }
  >();

  constructor() {
    this.worker = new Worker(new URL('./flags.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent<BenchWorkerResponse>) => {
      const msg = event.data;
      const entry = this.pending.get(msg.id);
      if (!entry) return;

      if (msg.action === 'batch-item') {
        entry.onItem?.(msg.flag);
        return;
      }

      this.pending.delete(msg.id);
      if (msg.action === 'error') {
        entry.reject(new Error(msg.message));
      } else {
        entry.resolve(msg);
      }
    };
    this.worker.onerror = (event: ErrorEvent) => {
      const err = new Error(event.message || 'Benchmark worker error');
      for (const entry of this.pending.values()) {
        entry.reject(err);
      }
      this.pending.clear();
    };
  }

  request(
    payload: BenchWorkerPayload,
    transfer: Transferable[] = [],
    onItem?: (flag: BatchFlag) => void,
  ): Promise<BenchWorkerResponse> {
    const id = this.nextId++;
    const fullReq = { ...payload, id } as BenchWorkerRequest;
    return new Promise<BenchWorkerResponse>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onItem });
      this.worker.postMessage(fullReq, transfer);
    });
  }

  terminate(): void {
    for (const entry of this.pending.values()) {
      entry.reject(new Error('Benchmark worker terminated'));
    }
    this.pending.clear();
    this.worker.terminate();
  }
}

const warmWorkers = new Map<WorkerBackend, BenchWorkerClient>();

async function getWarmWorker(
  backend: WorkerBackend,
  probeModuleUrl = DEFAULT_PROBE_MODULE_PATH,
): Promise<BenchWorkerClient> {
  const existing = warmWorkers.get(backend);
  if (existing) {
    return existing;
  }
  const client = new BenchWorkerClient();
  await client.request({ action: 'init', backend, probeModuleUrl });
  warmWorkers.set(backend, client);
  return client;
}

export function resetWarmBackends(): void {
  for (const client of warmWorkers.values()) {
    client.terminate();
  }
  warmWorkers.clear();
}

function unusedDescribeLegacy(): Promise<LegacyLayout> {
  return Promise.reject(new Error('Legacy v1 describe is not supported in v3 benchmark'));
}

interface MainThreadProbeHandle {
  stop: () => {
    longTaskCount: number;
    longTaskTotalMs: number;
    maxFrameGapMs: number;
    maxEventLoopLagMs: number;
  };
}

function startMainThreadMonitor(): MainThreadProbeHandle {
  let longTaskCount = 0;
  let longTaskTotalMs = 0;
  let observer: PerformanceObserver | null = null;

  if (
    typeof PerformanceObserver !== 'undefined' &&
    Array.isArray(PerformanceObserver.supportedEntryTypes) &&
    PerformanceObserver.supportedEntryTypes.includes('longtask')
  ) {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        longTaskCount += 1;
        longTaskTotalMs += entry.duration;
      }
    });
    observer.observe({ entryTypes: ['longtask'] });
  }

  let active = true;
  let maxFrameGapMs = 0;
  let lastRaf = performance.now();
  let rafId = 0;

  if (typeof requestAnimationFrame === 'function') {
    const onFrame = (now: number) => {
      if (!active) return;
      const gap = now - lastRaf;
      if (gap > maxFrameGapMs) {
        maxFrameGapMs = gap;
      }
      lastRaf = now;
      rafId = requestAnimationFrame(onFrame);
    };
    rafId = requestAnimationFrame(onFrame);
  }

  let maxEventLoopLagMs = 0;
  let lastTick = performance.now();
  let timerId = 0;
  const onTick = () => {
    if (!active) return;
    const now = performance.now();
    const lag = now - lastTick;
    if (lag > maxEventLoopLagMs) {
      maxEventLoopLagMs = lag;
    }
    lastTick = now;
    timerId = setTimeout(onTick, 0) as unknown as number;
  };
  timerId = setTimeout(onTick, 0) as unknown as number;

  return {
    stop: () => {
      active = false;
      if (typeof cancelAnimationFrame === 'function' && rafId !== 0) {
        cancelAnimationFrame(rafId);
      }
      clearTimeout(timerId);
      if (observer) {
        for (const entry of observer.takeRecords()) {
          longTaskCount += 1;
          longTaskTotalMs += entry.duration;
        }
        observer.disconnect();
      }
      return {
        longTaskCount,
        longTaskTotalMs,
        maxFrameGapMs,
        maxEventLoopLagMs,
      };
    },
  };
}

async function runBatchOnMain(
  request: BenchmarkRequest,
): Promise<{
  flags: BatchFlag[];
  firstFlagMs: number;
  fullBatchMs: number;
  generatorInvocations: number;
  resolverInvocations: number;
  mainThreadSyncMs: number;
}> {
  let generatorInvocations = 0;
  let resolverInvocations = 0;
  let mainThreadSyncMs = 0;
  const flags: BatchFlag[] = [];

  const trackedResolve = (
    paletteIndex: number,
    permOffset: number,
    comp: CompositionDefinition,
  ): CompositionPalette => {
    resolverInvocations += 1;
    return resolveCompositionColors(paletteIndex, permOffset, comp);
  };

  const t0 = performance.now();
  let firstFlagMs = 0;

  const iterable = generateFlagBatch(
    {
      rootSeed: request.seed,
      size: request.size,
      count: request.count,
    },
    unusedDescribeLegacy,
    undefined,
    {
      generateV3: async (seed, size) => {
        generatorInvocations += 1;
        const start = performance.now();
        const result = await generateFlagV3(seed, size, trackedResolve);
        mainThreadSyncMs += performance.now() - start;
        return result;
      },
    },
  );

  for await (const flag of iterable) {
    if (flags.length === 0) {
      firstFlagMs = performance.now() - t0;
    }
    flags.push(flag);
  }

  const fullBatchMs = performance.now() - t0;
  return {
    flags,
    firstFlagMs,
    fullBatchMs,
    generatorInvocations,
    resolverInvocations,
    mainThreadSyncMs,
  };
}

async function runBatchOnWorker(
  backend: WorkerBackend,
  request: BenchmarkRequest,
  cold: boolean,
  probeModuleUrl = DEFAULT_PROBE_MODULE_PATH,
): Promise<{
  flags: BatchFlag[];
  firstFlagMs: number;
  fullBatchMs: number;
  generatorInvocations: number;
  resolverInvocations: number;
  mainThreadSyncMs: number;
}> {
  const client = cold
    ? new BenchWorkerClient()
    : await getWarmWorker(backend, probeModuleUrl);

  const flags: BatchFlag[] = [];
  let firstFlagMs = 0;
  let mainThreadSyncMs = 0;
  const t0 = performance.now();

  try {
    const resp = await client.request(
      {
        action: 'batch',
        backend,
        request,
        probeModuleUrl,
      },
      [],
      (flag) => {
        const msgStart = performance.now();
        if (flags.length === 0) {
          firstFlagMs = msgStart - t0;
        }
        flags.push(flag);
        mainThreadSyncMs += performance.now() - msgStart;
      },
    );

    const fullBatchMs = performance.now() - t0;
    if (resp.action !== 'batch-done') {
      throw new Error(`Unexpected worker response action: ${resp.action}`);
    }

    return {
      flags,
      firstFlagMs,
      fullBatchMs,
      generatorInvocations: resp.generatorInvocations,
      resolverInvocations: resp.resolverInvocations,
      mainThreadSyncMs,
    };
  } finally {
    if (cold) {
      client.terminate();
    }
  }
}

export async function verifyPaletteParityDetailed(
  probeModuleUrl = DEFAULT_PROBE_MODULE_PATH,
): Promise<PaletteParityReport> {
  const { mod } = await loadMainProbeWasm(probeModuleUrl);

  const totalCases = V3_PALETTES.length * 24 * 3 * DIRECT_BG_ROLES.length;
  const quartets = new Uint32Array(totalCases * 4);
  const tsExpected: CompositionPalette[] = new Array(totalCases);

  let cursor = 0;
  for (let colorCountIdx = 0; colorCountIdx < 3; colorCountIdx++) {
    const requiredColorCount = (colorCountIdx + 2) as 2 | 3 | 4;
    for (let roleCode = 0; roleCode < DIRECT_BG_ROLES.length; roleCode++) {
      const role = DIRECT_BG_ROLES[roleCode];
      const comp = getComp(requiredColorCount, role);
      for (let paletteIndex = 0; paletteIndex < V3_PALETTES.length; paletteIndex++) {
        for (let permOffset = 0; permOffset < 24; permOffset++) {
          const tsPal = resolveCompositionColors(paletteIndex, permOffset, comp);
          const wasmSingleWords = mod.probe_v3_palette(
            paletteIndex,
            permOffset,
            requiredColorCount,
            roleCode,
          );
          const wasmSinglePal = decodePalette(wasmSingleWords, 0);
          if (!palettesEqual(tsPal, wasmSinglePal)) {
            throw new Error(
              `Single palette mismatch at palette=${paletteIndex}, perm=${permOffset}, count=${requiredColorCount}, role=${roleCode}: TS=${JSON.stringify(tsPal)} Wasm=${JSON.stringify(wasmSinglePal)}`,
            );
          }

          tsExpected[cursor] = tsPal;
          const qBase = cursor * 4;
          quartets[qBase] = paletteIndex;
          quartets[qBase + 1] = permOffset;
          quartets[qBase + 2] = requiredColorCount;
          quartets[qBase + 3] = roleCode;
          cursor += 1;
        }
      }
    }
  }

  const batchWords = mod.probe_v3_palettes(quartets);
  if (batchWords.length !== totalCases * 6) {
    throw new Error(
      `Expected ${totalCases * 6} words from probe_v3_palettes, got ${batchWords.length}`,
    );
  }
  for (let i = 0; i < totalCases; i++) {
    const wasmBatchPal = decodePalette(batchWords, i * 6);
    if (!palettesEqual(tsExpected[i], wasmBatchPal)) {
      throw new Error(
        `Batch palette mismatch at index ${i}: TS=${JSON.stringify(tsExpected[i])} Wasm=${JSON.stringify(wasmBatchPal)}`,
      );
    }
  }

  const boundaryWords = mod.probe_v3_boundary(quartets);
  if (boundaryWords.length !== totalCases * 6) {
    throw new Error(
      `Expected ${totalCases * 6} words from probe_v3_boundary, got ${boundaryWords.length}`,
    );
  }

  // Verify batch SVG + seed order parity across ts-main, ts-worker, and wasm-worker,
  // plus direct generateFlagV3 injection via createWasmResolveColors.
  const seedInputs = ['v3:1', 'v3:3', 'v3:e\u0301clair', 'v3:bench-alpha'];
  const sizes: readonly FlagSize[] = [
    { width: 768, height: 512 },
    { width: 256, height: 1024 },
    { width: 1024, height: 256 },
  ];
  const counts: readonly (1 | 10)[] = [1, 10];
  const wasmResolve = createWasmResolveColors(mod);

  let batchFlagsVerified = 0;
  for (const rawSeed of seedInputs) {
    const parsed = parseSeed(rawSeed);
    if (!parsed.ok || parsed.seed.version !== 'v3') {
      throw new Error(`Invalid v3 parity seed: ${rawSeed}`);
    }
    const seed = parsed.seed;

    for (const size of sizes) {
      const directTs = await generateFlagV3(seed, size, resolveCompositionColors);
      const directWasm = await generateFlagV3(seed, size, wasmResolve);
      const directTsSvg = renderFlagSvg(directTs.flag, flagSymbols);
      const directWasmSvg = renderFlagSvg(directWasm.flag, flagSymbols);
      if (directTsSvg !== directWasmSvg) {
        throw new Error(`Direct generateFlagV3 SVG mismatch for ${seed.value} at ${size.width}x${size.height}`);
      }

      for (const count of counts) {
        const req: BenchmarkRequest = { seed, size, count };
        const [mainRes, tsWorkerRes, wasmWorkerRes] = await Promise.all([
          runBatchOnMain(req),
          runBatchOnWorker('ts-worker', req, false, probeModuleUrl),
          runBatchOnWorker('wasm-worker', req, false, probeModuleUrl),
        ]);

        if (
          mainRes.flags.length !== count ||
          tsWorkerRes.flags.length !== count ||
          wasmWorkerRes.flags.length !== count
        ) {
          throw new Error(
            `Batch count mismatch for ${seed.value}: main=${mainRes.flags.length}, ts-worker=${tsWorkerRes.flags.length}, wasm-worker=${wasmWorkerRes.flags.length}`,
          );
        }

        for (let idx = 0; idx < count; idx++) {
          const a = mainRes.flags[idx];
          const b = tsWorkerRes.flags[idx];
          const c = wasmWorkerRes.flags[idx];
          if (a.seedLabel !== b.seedLabel || a.seedLabel !== c.seedLabel) {
            throw new Error(
              `Seed label order mismatch at slot ${idx} for ${seed.value}: ${a.seedLabel} vs ${b.seedLabel} vs ${c.seedLabel}`,
            );
          }
          if (a.svg !== b.svg || a.svg !== c.svg) {
            throw new Error(
              `SVG parity mismatch at slot ${idx} (${a.seedLabel}) for ${seed.value} ${size.width}x${size.height}`,
            );
          }
          batchFlagsVerified += 1;
        }
      }
    }
  }

  return {
    matrixCasesChecked: totalCases,
    singleParityPassed: true,
    batchParityPassed: true,
    boundaryCheckedCount: totalCases,
    batchSeedsChecked: seedInputs,
    batchSizesChecked: sizes.map((s) => `${s.width}x${s.height}`),
    batchFlagsVerified,
  };
}

export async function verifyPaletteParity(): Promise<void> {
  await verifyPaletteParityDetailed();
}

export async function measureBatchRun(
  backend: BenchmarkBackend,
  request: BenchmarkRequest,
  options?: { cold?: boolean; probeModuleUrl?: string },
): Promise<BatchRunMeasurement> {
  const cold = options?.cold ?? false;
  const probeModuleUrl = options?.probeModuleUrl ?? DEFAULT_PROBE_MODULE_PATH;

  if (cold && backend !== 'ts-main') {
    const existing = warmWorkers.get(backend);
    if (existing) {
      existing.terminate();
      warmWorkers.delete(backend);
    }
  }

  const monitor = startMainThreadMonitor();
  let runResult;
  try {
    if (backend === 'ts-main') {
      runResult = await runBatchOnMain(request);
    } else {
      runResult = await runBatchOnWorker(backend, request, cold, probeModuleUrl);
    }
  } finally {
    // monitor stopped immediately below
  }
  const mon = monitor.stop();

  return {
    backend,
    seed: request.seed.value,
    size: request.size,
    count: request.count,
    cold,
    firstFlagMs: runResult.firstFlagMs,
    fullBatchMs: runResult.fullBatchMs,
    generatorInvocations: runResult.generatorInvocations,
    resolverInvocations: runResult.resolverInvocations,
    longTaskCount: mon.longTaskCount,
    longTaskTotalMs: mon.longTaskTotalMs,
    maxFrameGapMs: mon.maxFrameGapMs,
    maxEventLoopLagMs: mon.maxEventLoopLagMs,
    mainThreadSyncMs: runResult.mainThreadSyncMs,
    flagsReturned: runResult.flags.length,
    seedLabels: runResult.flags.map((f) => f.seedLabel),
  };
}

export async function runBatchBenchmark(
  backend: BenchmarkBackend,
  request: BenchmarkRequest,
): Promise<void> {
  await measureBatchRun(backend, request);
}

function wasmJsUrlToBinaryUrl(jsUrl: string): string {
  return jsUrl.replace(/\.js(?:\?.*)?$/, '_bg.wasm');
}

export async function measureStartup(
  backend: BenchmarkBackend,
  options?: { wasmVariant?: 'prod' | 'probe'; moduleUrl?: string },
): Promise<StartupStageMeasurement> {
  const wasmVariant: 'none' | 'prod' | 'probe' =
    backend === 'wasm-worker' ? (options?.wasmVariant ?? 'probe') : 'none';
  const moduleUrl =
    options?.moduleUrl ??
    (wasmVariant === 'prod' ? DEFAULT_PROD_WASM_MODULE_PATH : DEFAULT_PROBE_MODULE_PATH);

  if (backend === 'ts-main') {
    const t0 = performance.now();
    const parsed = parseSeed('v3:startup-check');
    if (parsed.ok && parsed.seed.version === 'v3') {
      await generateFlagV3(parsed.seed, { width: 768, height: 512 });
    }
    const totalStartupMs = performance.now() - t0;
    return {
      backend,
      wasmVariant: 'none',
      totalStartupMs,
      workerSpawnMs: 0,
      wasmFetchMs: 0,
      wasmArrayBufferMs: 0,
      wasmCompileMs: 0,
      wasmInstantiateMs: 0,
      wasmStreamingCombinedMs: 0,
      wasmMemoryBytes: 0,
    };
  }

  if (backend === 'ts-worker') {
    const t0 = performance.now();
    const client = new BenchWorkerClient();
    try {
      await client.request({ action: 'init', backend: 'ts-worker' });
      const totalStartupMs = performance.now() - t0;
      return {
        backend,
        wasmVariant: 'none',
        totalStartupMs,
        workerSpawnMs: totalStartupMs,
        wasmFetchMs: 0,
        wasmArrayBufferMs: 0,
        wasmCompileMs: 0,
        wasmInstantiateMs: 0,
        wasmStreamingCombinedMs: 0,
        wasmMemoryBytes: 0,
      };
    } finally {
      client.terminate();
    }
  }

  // backend === 'wasm-worker':
  // 1) Measure full worker spawn + streaming wasm init end-to-end.
  const cacheBust = `?t=${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const bustedJsUrl = resolveBrowserUrl(`${moduleUrl}${cacheBust}`);
  const tSpawn0 = performance.now();
  const client = new BenchWorkerClient();
  let wasmMemoryBytes: number;
  try {
    const initResp = await client.request({
      action: 'init',
      backend: 'wasm-worker',
      probeModuleUrl: bustedJsUrl,
    });
    if (initResp.action !== 'init') {
      throw new Error(`Unexpected init response: ${initResp.action}`);
    }
    wasmMemoryBytes = initResp.wasmMemoryBytes;
  } finally {
    client.terminate();
  }
  const totalStartupMs = performance.now() - tSpawn0;

  // 2) Measure isolated fetch / arrayBuffer / compile / instantiate stages vs streaming compile+init.
  const jsMod = (await import(/* @vite-ignore */ bustedJsUrl)) as ProbeWasmModule;
  const wasmUrl = resolveBrowserUrl(`${wasmJsUrlToBinaryUrl(moduleUrl)}${cacheBust}`);

  const tFetch0 = performance.now();
  const resp = await fetch(wasmUrl, { cache: 'no-store' });
  const tFetch1 = performance.now();
  const bytes = await resp.arrayBuffer();
  const tBuf1 = performance.now();
  const compiled = await WebAssembly.compile(bytes);
  const tComp1 = performance.now();

  let wasmInstantiateMs = 0;
  if (typeof jsMod.initSync === 'function') {
    const tInst0 = performance.now();
    jsMod.initSync(compiled);
    wasmInstantiateMs = performance.now() - tInst0;
  }

  // 3) Measure streaming compilation + instantiation combined time (`init()` -> `instantiateStreaming`).
  const streamBust = `${moduleUrl}?stream=${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const streamJsMod = (await import(/* @vite-ignore */ resolveBrowserUrl(streamBust))) as ProbeWasmModule;
  const streamWasmUrl = resolveBrowserUrl(
    `${wasmJsUrlToBinaryUrl(moduleUrl)}?stream=${Date.now()}_${Math.random().toString(36).slice(2)}`,
  );
  const tStream0 = performance.now();
  await streamJsMod.default(fetch(streamWasmUrl, { cache: 'no-store' }));
  const wasmStreamingCombinedMs = performance.now() - tStream0;

  return {
    backend,
    wasmVariant,
    totalStartupMs,
    workerSpawnMs: Math.max(0, totalStartupMs - wasmStreamingCombinedMs),
    wasmFetchMs: tFetch1 - tFetch0,
    wasmArrayBufferMs: tBuf1 - tFetch1,
    wasmCompileMs: tComp1 - tBuf1,
    wasmInstantiateMs,
    wasmStreamingCombinedMs,
    wasmMemoryBytes,
  };
}

export async function runStartupBenchmark(backend: BenchmarkBackend): Promise<void> {
  await measureStartup(backend);
}

function buildQuartetBuffer(count: number, fixedColorCount?: 2 | 3 | 4): Uint32Array {
  const buf = new Uint32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const base = i * 4;
    buf[base] = (i * 7 + 3) % V3_PALETTES.length;
    buf[base + 1] = (i * 5 + 1) % 24;
    buf[base + 2] = fixedColorCount ?? ((i % 3) + 2);
    buf[base + 3] = i % 5;
  }
  return buf;
}

function buildQuartetInputs(count: number, fixedColorCount?: 2 | 3 | 4): Array<{
  paletteIndex: number;
  permOffset: number;
  comp: CompositionDefinition;
}> {
  const items: Array<{
    paletteIndex: number;
    permOffset: number;
    comp: CompositionDefinition;
  }> = new Array(count);
  for (let i = 0; i < count; i++) {
    const colorCount = fixedColorCount ?? (((i % 3) + 2) as 2 | 3 | 4);
    const role = DIRECT_BG_ROLES[i % 5];
    items[i] = {
      paletteIndex: (i * 7 + 3) % V3_PALETTES.length,
      permOffset: (i * 5 + 1) % 24,
      comp: getComp(colorCount, role),
    };
  }
  return items;
}

function timeLoop(iterations: number, fn: () => void): number {
  const t0 = performance.now();
  for (let i = 0; i < iterations; i++) {
    fn();
  }
  return performance.now() - t0;
}

export async function measureMicrobenchmarks(
  probeModuleUrl = DEFAULT_PROBE_MODULE_PATH,
): Promise<MicrobenchSuiteResult> {
  const { mod } = await loadMainProbeWasm(probeModuleUrl);
  const wasmWorker = await getWarmWorker('wasm-worker', probeModuleUrl);
  const tsWorker = await getWarmWorker('ts-worker', probeModuleUrl);

  const counts = [1, 16, 160] as const;
  const resolverCases: MicrobenchCaseResult[] = [];

  for (const n of counts) {
    const iterations = n === 1 ? 2000 : n === 16 ? 400 : 80;
    const inputs = buildQuartetInputs(n);
    const preallocQuartets = buildQuartetBuffer(n);
    const preallocFlatArgs = new Uint32Array(n * 4);
    preallocFlatArgs.set(preallocQuartets);

    // Warm up JIT / Wasm paths briefly before timing.
    for (let w = 0; w < 20; w++) {
      for (const item of inputs) {
        resolveCompositionColors(item.paletteIndex, item.permOffset, item.comp);
      }
      mod.probe_v3_palettes(preallocQuartets);
      mod.probe_v3_boundary(preallocQuartets);
    }

    let sink = 0;

    // 1. TS resolver loop
    const tsMs = timeLoop(iterations, () => {
      for (let i = 0; i < n; i++) {
        const item = inputs[i];
        const pal = resolveCompositionColors(item.paletteIndex, item.permOffset, item.comp);
        sink ^= pal.primary.charCodeAt(1);
      }
    });
    resolverCases.push({
      name: 'ts-resolve',
      requestCount: n,
      iterations,
      totalMs: tsMs,
      perCallUs: (tsMs * 1000) / iterations,
      perItemUs: (tsMs * 1000) / (iterations * n),
    });

    // 2. Wasm single calls (with JS->hex decode)
    const wasmSingleMs = timeLoop(iterations, () => {
      for (let i = 0; i < n; i++) {
        const base = i * 4;
        const out = mod.probe_v3_palette(
          preallocFlatArgs[base],
          preallocFlatArgs[base + 1],
          preallocFlatArgs[base + 2],
          preallocFlatArgs[base + 3],
        );
        const pal = decodePalette(out, 0);
        sink ^= pal.primary.charCodeAt(1);
      }
    });
    resolverCases.push({
      name: 'wasm-single-decode',
      requestCount: n,
      iterations,
      totalMs: wasmSingleMs,
      perCallUs: (wasmSingleMs * 1000) / iterations,
      perItemUs: (wasmSingleMs * 1000) / (iterations * n),
    });

    // 3. Wasm single calls raw u32 (no hex decode)
    const wasmSingleRawMs = timeLoop(iterations, () => {
      for (let i = 0; i < n; i++) {
        const base = i * 4;
        const out = mod.probe_v3_palette(
          preallocFlatArgs[base],
          preallocFlatArgs[base + 1],
          preallocFlatArgs[base + 2],
          preallocFlatArgs[base + 3],
        );
        sink ^= out[0];
      }
    });
    resolverCases.push({
      name: 'wasm-single-raw',
      requestCount: n,
      iterations,
      totalMs: wasmSingleRawMs,
      perCallUs: (wasmSingleRawMs * 1000) / iterations,
      perItemUs: (wasmSingleRawMs * 1000) / (iterations * n),
    });

    // 4. Wasm batch raw (preallocated quartet buffer, no hex decode)
    const wasmBatchRawMs = timeLoop(iterations, () => {
      const out = mod.probe_v3_palettes(preallocQuartets);
      sink ^= out[0];
    });
    resolverCases.push({
      name: 'wasm-batch-raw',
      requestCount: n,
      iterations,
      totalMs: wasmBatchRawMs,
      perCallUs: (wasmBatchRawMs * 1000) / iterations,
      perItemUs: (wasmBatchRawMs * 1000) / (iterations * n),
    });

    // 5. Wasm batch end-to-end (allocate & pack quartets + probe_v3_palettes + decode hex strings)
    const wasmBatchE2eMs = timeLoop(iterations, () => {
      const q = new Uint32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const item = inputs[i];
        const base = i * 4;
        q[base] = item.paletteIndex;
        q[base + 1] = item.permOffset;
        q[base + 2] = item.comp.requiredColorCount;
        q[base + 3] =
          item.comp.directBgRole === null
            ? 0
            : item.comp.directBgRole === 'primary'
              ? 1
              : item.comp.directBgRole === 'secondary'
                ? 2
                : item.comp.directBgRole === 'accent'
                  ? 3
                  : 4;
      }
      const out = mod.probe_v3_palettes(q);
      for (let i = 0; i < n; i++) {
        const pal = decodePalette(out, i * 6);
        sink ^= pal.primary.charCodeAt(1);
      }
    });
    resolverCases.push({
      name: 'wasm-batch-pack-decode',
      requestCount: n,
      iterations,
      totalMs: wasmBatchE2eMs,
      perCallUs: (wasmBatchE2eMs * 1000) / iterations,
      perItemUs: (wasmBatchE2eMs * 1000) / (iterations * n),
    });

    // 6. Wasm boundary control export (`probe_v3_boundary`, preallocated quartet buffer)
    const wasmBoundaryMs = timeLoop(iterations, () => {
      const out = mod.probe_v3_boundary(preallocQuartets);
      sink ^= out[0];
    });
    resolverCases.push({
      name: 'wasm-boundary-raw',
      requestCount: n,
      iterations,
      totalMs: wasmBoundaryMs,
      perCallUs: (wasmBoundaryMs * 1000) / iterations,
      perItemUs: (wasmBoundaryMs * 1000) / (iterations * n),
    });

    // 7. Pure JS pack + decode allocation cost (without Wasm call)
    const sampleOut = mod.probe_v3_boundary(preallocQuartets);
    const packDecodeMs = timeLoop(iterations, () => {
      const q = new Uint32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const item = inputs[i];
        const base = i * 4;
        q[base] = item.paletteIndex;
        q[base + 1] = item.permOffset;
        q[base + 2] = item.comp.requiredColorCount;
        q[base + 3] = i % 5;
      }
      for (let i = 0; i < n; i++) {
        const pal = decodePalette(sampleOut, i * 6);
        sink ^= pal.primary.charCodeAt(1) ^ q[0];
      }
    });
    resolverCases.push({
      name: 'js-pack-and-decode-only',
      requestCount: n,
      iterations,
      totalMs: packDecodeMs,
      perCallUs: (packDecodeMs * 1000) / iterations,
      perItemUs: (packDecodeMs * 1000) / (iterations * n),
    });

    if (sink === 0x12345678) {
      throw new Error('Unreachable dead-code elimination guard');
    }
  }

  // Complexity by requiredColorCount (2 vs 3 vs 4) at N=160
  const complexityByColorCount: MicrobenchCaseResult[] = [];
  for (const colorCount of [2, 3, 4] as const) {
    const n = 160;
    const iterations = 100;
    const inputs = buildQuartetInputs(n, colorCount);
    const quartets = buildQuartetBuffer(n, colorCount);

    let sink = 0;
    const tsMs = timeLoop(iterations, () => {
      for (let i = 0; i < n; i++) {
        const item = inputs[i];
        const pal = resolveCompositionColors(item.paletteIndex, item.permOffset, item.comp);
        sink ^= pal.primary.charCodeAt(1);
      }
    });
    complexityByColorCount.push({
      name: `ts-color-count-${colorCount}`,
      requestCount: n,
      iterations,
      totalMs: tsMs,
      perCallUs: (tsMs * 1000) / iterations,
      perItemUs: (tsMs * 1000) / (iterations * n),
    });

    const wasmMs = timeLoop(iterations, () => {
      const out = mod.probe_v3_palettes(quartets);
      sink ^= out[0];
    });
    complexityByColorCount.push({
      name: `wasm-batch-color-count-${colorCount}`,
      requestCount: n,
      iterations,
      totalMs: wasmMs,
      perCallUs: (wasmMs * 1000) / iterations,
      perItemUs: (wasmMs * 1000) / (iterations * n),
    });

    if (sink === 0x12345678) {
      throw new Error('Unreachable dead-code elimination guard');
    }
  }

  // Worker round-trip microbenchmarks: copy vs transferable across N = 1, 16, 160
  const workerRoundTripCases: MicrobenchCaseResult[] = [];
  const rtCases: Array<{
    name: string;
    client: BenchWorkerClient;
    mode: 'copy' | 'transfer';
    solve: 'none' | 'ts' | 'wasm';
  }> = [
    { name: 'worker-echo-copy', client: tsWorker, mode: 'copy', solve: 'none' },
    { name: 'worker-echo-transfer', client: tsWorker, mode: 'transfer', solve: 'none' },
    { name: 'ts-worker-quartets-copy', client: tsWorker, mode: 'copy', solve: 'ts' },
    { name: 'ts-worker-quartets-transfer', client: tsWorker, mode: 'transfer', solve: 'ts' },
    { name: 'wasm-worker-quartets-copy', client: wasmWorker, mode: 'copy', solve: 'wasm' },
    { name: 'wasm-worker-quartets-transfer', client: wasmWorker, mode: 'transfer', solve: 'wasm' },
  ];

  for (const n of counts) {
    const iterations = 40;
    const template = buildQuartetBuffer(n);

    for (const cfg of rtCases) {
      const t0 = performance.now();
      for (let i = 0; i < iterations; i++) {
        const copyBuf = template.slice().buffer;
        const transfer = cfg.mode === 'transfer' ? [copyBuf] : [];
        const resp = await cfg.client.request(
          {
            action: 'probe-quartets',
            requests: copyBuf,
            mode: cfg.mode,
            solve: cfg.solve,
            probeModuleUrl,
          },
          transfer,
        );
        if (resp.action !== 'probe-quartets') {
          throw new Error(`Unexpected response: ${resp.action}`);
        }
      }
      const totalMs = performance.now() - t0;
      workerRoundTripCases.push({
        name: cfg.name,
        requestCount: n,
        iterations,
        totalMs,
        perCallUs: (totalMs * 1000) / iterations,
        perItemUs: (totalMs * 1000) / (iterations * n),
      });
    }
  }

  return {
    resolverCases,
    complexityByColorCount,
    workerRoundTripCases,
  };
}

function readJsHeap(): { used: number | null; total: number | null } {
  const mem = (performance as PerformanceWithMemory).memory;
  if (!mem) {
    return { used: null, total: null };
  }
  return {
    used: mem.usedJSHeapSize,
    total: mem.totalJSHeapSize,
  };
}

export async function measurePixelPipeline(
  size: FlagSize,
  probeModuleUrl = DEFAULT_PROBE_MODULE_PATH,
  copyFirst = false,
): Promise<PixelBenchmarkMeasurement> {
  const parsed = parseSeed('v3:1');
  if (!parsed.ok || parsed.seed.version !== 'v3') {
    throw new Error('Failed to parse fixed pixel benchmark seed');
  }
  const design = await generateFlagV3(parsed.seed, size);
  const svg = renderFlagSvg(design.flag, flagSymbols);
  const imageData = await rasterizeFlag(svg, size);
  const pixels = imageData.data;
  const rgbaBytes = pixels.byteLength;

  const heapBefore = readJsHeap();

  // Measure owned buffer copy cost (`new Uint8ClampedArray(pixels)`).
  const tCopy0 = performance.now();
  const ownedCopy = new Uint8ClampedArray(pixels);
  const bufferCopyMs = performance.now() - tCopy0;

  // Use a fresh worker instance for clean Wasm linear memory before/after delta,
  // then compare Transferable vs structured-clone copy on the settled worker in alternating order.
  const client = new BenchWorkerClient();
  let wasmMemoryBeforeBytes: number;
  let wasmMemoryAfterBytes: number;
  let workerTransferRoundTripMs: number;
  let workerCopyRoundTripMs: number;
  let transferEffectMs: number;
  let copyEffectMs: number;
  let outPixels: Uint8ClampedArray;

  try {
    await client.request({
      action: 'init',
      backend: 'wasm-worker',
      probeModuleUrl,
    });

    // Cold/first run at `size`: captures Wasm linear memory growth and settles TurboFan + memory capacity.
    const coldResp = await client.request(
      {
        action: 'effects',
        size,
        pixels: ownedCopy.buffer,
        fabric: true,
        filter: 'vignette' satisfies FilterType,
        transferResponse: true,
        probeModuleUrl,
      },
      [ownedCopy.buffer],
    );
    if (coldResp.action !== 'effects') {
      throw new Error(`Unexpected pixel cold response: ${coldResp.action}`);
    }
    wasmMemoryBeforeBytes = coldResp.wasmMemoryBeforeBytes;
    wasmMemoryAfterBytes = coldResp.wasmMemoryAfterBytes;
    outPixels = new Uint8ClampedArray(coldResp.pixels);

    const runTransfer = async (): Promise<{ rtMs: number; effectMs: number }> => {
      const input = new Uint8ClampedArray(pixels);
      const t0 = performance.now();
      const resp = await client.request(
        {
          action: 'effects',
          size,
          pixels: input.buffer,
          fabric: true,
          filter: 'vignette' satisfies FilterType,
          transferResponse: true,
          probeModuleUrl,
        },
        [input.buffer],
      );
      const rtMs = performance.now() - t0;
      if (resp.action !== 'effects') {
        throw new Error(`Unexpected pixel transfer response: ${resp.action}`);
      }
      return { rtMs, effectMs: resp.effectMs };
    };

    const runCopy = async (): Promise<{ rtMs: number; effectMs: number }> => {
      const input = new Uint8ClampedArray(pixels);
      const t0 = performance.now();
      const resp = await client.request(
        {
          action: 'effects',
          size,
          pixels: input.buffer,
          fabric: true,
          filter: 'vignette' satisfies FilterType,
          transferResponse: false,
          probeModuleUrl,
        },
        [],
      );
      const rtMs = performance.now() - t0;
      if (resp.action !== 'effects') {
        throw new Error(`Unexpected pixel copy response: ${resp.action}`);
      }
      return { rtMs, effectMs: resp.effectMs };
    };

    if (copyFirst) {
      const c = await runCopy();
      const t = await runTransfer();
      workerCopyRoundTripMs = c.rtMs;
      copyEffectMs = c.effectMs;
      workerTransferRoundTripMs = t.rtMs;
      transferEffectMs = t.effectMs;
    } else {
      const t = await runTransfer();
      const c = await runCopy();
      workerTransferRoundTripMs = t.rtMs;
      transferEffectMs = t.effectMs;
      workerCopyRoundTripMs = c.rtMs;
      copyEffectMs = c.effectMs;
    }
  } finally {
    client.terminate();
  }

  const tPng0 = performance.now();
  const pngBlob = await renderPixelsToPngBlob(outPixels, size);
  const pngEncodeMs = performance.now() - tPng0;

  const heapAfter = readJsHeap();

  return {
    size,
    rgbaBytes,
    wasmMemoryBeforeBytes,
    wasmMemoryAfterBytes,
    wasmMemoryDeltaBytes: wasmMemoryAfterBytes - wasmMemoryBeforeBytes,
    bufferCopyMs,
    workerTransferRoundTripMs,
    workerCopyRoundTripMs,
    transferEffectMs,
    copyEffectMs,
    transferTransportOverheadMs: Math.max(0, workerTransferRoundTripMs - transferEffectMs),
    copyTransportOverheadMs: Math.max(0, workerCopyRoundTripMs - copyEffectMs),
    effectComputeMs: (transferEffectMs + copyEffectMs) / 2,
    pngEncodeMs,
    pngBytes: pngBlob.size,
    jsHeapUsedBeforeBytes: heapBefore.used,
    jsHeapUsedAfterBytes: heapAfter.used,
    jsHeapTotalAfterBytes: heapAfter.total,
  };
}

export async function runPixelBenchmark(size: FlagSize): Promise<void> {
  await measurePixelPipeline(size);
}
