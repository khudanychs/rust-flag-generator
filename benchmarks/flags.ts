import { parseSeed } from '../src/flags/seed.ts';
import type { FlagSize } from '../src/flags/types.ts';
import {
  measureBatchRun,
  measureMicrobenchmarks,
  measurePixelPipeline,
  measureStartup,
  resetWarmBackends,
  runBatchBenchmark,
  runPixelBenchmark,
  runStartupBenchmark,
  verifyPaletteParity,
  verifyPaletteParityDetailed,
  type AssetBytes,
  type BatchRunMeasurement,
  type BenchmarkBackend,
  type BenchmarkRequest,
  type MicrobenchSuiteResult,
  type PaletteParityReport,
  type PixelBenchmarkMeasurement,
  type StartupStageMeasurement,
} from './flag-backends.ts';

export type {
  AssetBytes,
  BatchRunMeasurement,
  BenchmarkBackend,
  BenchmarkRequest,
  MicrobenchSuiteResult,
  PaletteParityReport,
  PixelBenchmarkMeasurement,
  StartupStageMeasurement,
};

export {
  measureBatchRun,
  measureMicrobenchmarks,
  measurePixelPipeline,
  measureStartup,
  resetWarmBackends,
  runBatchBenchmark,
  runPixelBenchmark,
  runStartupBenchmark,
  verifyPaletteParity,
  verifyPaletteParityDetailed,
};

export interface FlagBenchApi {
  verifyPaletteParity: typeof verifyPaletteParity;
  verifyPaletteParityDetailed: typeof verifyPaletteParityDetailed;
  runBatchBenchmark: typeof runBatchBenchmark;
  measureBatchRun: typeof measureBatchRun;
  runStartupBenchmark: typeof runStartupBenchmark;
  measureStartup: typeof measureStartup;
  runPixelBenchmark: typeof runPixelBenchmark;
  measurePixelPipeline: typeof measurePixelPipeline;
  measureMicrobenchmarks: typeof measureMicrobenchmarks;
  resetWarmBackends: typeof resetWarmBackends;
  parseV3Seed: (raw: string) => BenchmarkRequest['seed'];
}

function parseV3Seed(raw: string): BenchmarkRequest['seed'] {
  const parsed = parseSeed(raw);
  if (!parsed.ok || parsed.seed.version !== 'v3') {
    throw new Error(`Invalid v3 seed "${raw}"`);
  }
  return parsed.seed;
}

const api: FlagBenchApi = {
  verifyPaletteParity,
  verifyPaletteParityDetailed,
  runBatchBenchmark,
  measureBatchRun,
  runStartupBenchmark,
  measureStartup,
  runPixelBenchmark,
  measurePixelPipeline,
  measureMicrobenchmarks,
  resetWarmBackends,
  parseV3Seed,
};

declare global {
  interface Window {
    __flagBench?: FlagBenchApi;
  }
}

if (typeof window !== 'undefined') {
  window.__flagBench = api;
}

function bindButton(id: string, handler: () => Promise<unknown>): void {
  if (typeof document === 'undefined') return;
  const button = document.getElementById(id);
  const output = document.getElementById('bench-output');
  if (!button || !output) return;
  button.addEventListener('click', () => {
    output.textContent = `Running ${id}...`;
    void handler()
      .then((res) => {
        output.textContent = JSON.stringify(res ?? { ok: true }, null, 2);
      })
      .catch((err: unknown) => {
        output.textContent = `Error: ${err instanceof Error ? err.message : String(err)}`;
      });
  });
}

if (typeof document !== 'undefined') {
  bindButton('btn-parity', () => verifyPaletteParityDetailed());
  bindButton('btn-batch', async () => {
    const seed = parseV3Seed('v3:1');
    const size: FlagSize = { width: 768, height: 512 };
    return {
      tsMain: await measureBatchRun('ts-main', { seed, size, count: 10 }),
      tsWorker: await measureBatchRun('ts-worker', { seed, size, count: 10 }),
      wasmWorker: await measureBatchRun('wasm-worker', { seed, size, count: 10 }),
    };
  });
  bindButton('btn-micro', () => measureMicrobenchmarks());
  bindButton('btn-pixel', () => measurePixelPipeline({ width: 768, height: 512 }));
}
