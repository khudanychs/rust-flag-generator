/// <reference lib="webworker" />

import { generateFlagBatch, type BatchFlag } from '../src/flags/batch.ts';
import {
  V3_COMPOSITIONS,
  resolveCompositionColors,
  type CompositionDefinition,
  type CompositionPalette,
  type ResolveV3Colors,
} from '../src/flags/compositions.ts';
import { generateFlagV3 } from '../src/flags/generate-v3.ts';
import type { V3Seed } from '../src/flags/seed.ts';
import type { FlagSize, LegacyLayout } from '../src/flags/types.ts';

declare const self: DedicatedWorkerGlobalScope;

export type WorkerBackend = 'ts-worker' | 'wasm-worker';
export type WorkerFilter = 'none' | 'grayscale' | 'invert' | 'vignette';

export interface ProbeWasmInitOutput {
  readonly memory: WebAssembly.Memory;
}

export interface ProbeWasmModule {
  default: (moduleOrPath?: string | URL | Request | Response | BufferSource | WebAssembly.Module) => Promise<ProbeWasmInitOutput>;
  initSync?: (module: BufferSource | WebAssembly.Module) => ProbeWasmInitOutput;
  apply_flag_effects: (
    pixels: Uint8Array,
    width: number,
    height: number,
    fabric: boolean,
    filter: string,
  ) => Uint8Array;
  describe_layout: (seed: number) => string;
  probe_v3_palette: (
    paletteIndex: number,
    permOffset: number,
    requiredColorCount: number,
    directBgRole: number,
  ) => Uint32Array;
  probe_v3_palettes: (requests: Uint32Array) => Uint32Array;
  probe_v3_boundary: (requests: Uint32Array) => Uint32Array;
}

export type BenchWorkerRequest =
  | {
      id: number;
      action: 'init';
      backend: WorkerBackend;
      probeModuleUrl?: string;
    }
  | {
      id: number;
      action: 'batch';
      backend: WorkerBackend;
      request: Readonly<{ seed: V3Seed; size: FlagSize; count: 1 | 10 }>;
      probeModuleUrl?: string;
    }
  | {
      id: number;
      action: 'probe-quartets';
      requests: ArrayBuffer;
      mode: 'copy' | 'transfer';
      solve: 'none' | 'ts' | 'wasm';
      probeModuleUrl?: string;
    }
  | {
      id: number;
      action: 'effects';
      size: FlagSize;
      pixels: ArrayBuffer;
      fabric: boolean;
      filter: WorkerFilter;
      transferResponse: boolean;
      probeModuleUrl?: string;
    };

export type BenchWorkerResponse =
  | {
      id: number;
      action: 'init';
      backend: WorkerBackend;
      initMs: number;
      wasmMemoryBytes: number;
    }
  | {
      id: number;
      action: 'batch-item';
      flag: BatchFlag;
    }
  | {
      id: number;
      action: 'batch-done';
      generatorInvocations: number;
      resolverInvocations: number;
    }
  | {
      id: number;
      action: 'probe-quartets';
      result: ArrayBuffer;
      workerComputeMs: number;
    }
  | {
      id: number;
      action: 'effects';
      pixels: ArrayBuffer;
      effectMs: number;
      wasmMemoryBeforeBytes: number;
      wasmMemoryAfterBytes: number;
    }
  | {
      id: number;
      action: 'error';
      message: string;
    };

export const DEFAULT_PROBE_MODULE_PATH = '/test-output/wasm-probe-pkg/flag_processor.js';

const DIRECT_BG_ROLE_CODE: Record<NonNullable<CompositionDefinition['directBgRole']>, number> = {
  primary: 1,
  secondary: 2,
  accent: 3,
  detail: 4,
};

const CODE_TO_DIRECT_BG_ROLE: readonly CompositionDefinition['directBgRole'][] = [
  null,
  'primary',
  'secondary',
  'accent',
  'detail',
];

function encodeDirectBgRole(role: CompositionDefinition['directBgRole']): number {
  return role === null ? 0 : DIRECT_BG_ROLE_CODE[role];
}

function rgbU32ToHex(rgb: number): string {
  return `#${(rgb >>> 0).toString(16).padStart(6, '0')}`;
}

function hexToRgbU32(hex: string): number {
  return parseInt(hex.startsWith('#') ? hex.slice(1) : hex, 16) >>> 0;
}

export function createWasmResolveColors(probe: ProbeWasmModule): ResolveV3Colors {
  return (paletteIndex, permOffset, comp) => {
    const out = probe.probe_v3_palette(
      paletteIndex >>> 0,
      permOffset >>> 0,
      comp.requiredColorCount,
      encodeDirectBgRole(comp.directBgRole),
    );
    return {
      primary: rgbU32ToHex(out[0]),
      secondary: rgbU32ToHex(out[1]),
      accent: rgbU32ToHex(out[2]),
      detail: rgbU32ToHex(out[3]),
      motif: rgbU32ToHex(out[4]),
      directBg: rgbU32ToHex(out[5]),
    };
  };
}

let loadedProbe: { url: string; mod: ProbeWasmModule; output: ProbeWasmInitOutput } | null = null;
let loadingProbePromise: Promise<{ mod: ProbeWasmModule; output: ProbeWasmInitOutput }> | null = null;

function resolveModuleUrl(pathOrUrl: string): string {
  if (typeof self !== 'undefined' && self.location?.origin && self.location.origin !== 'null') {
    return new URL(pathOrUrl, self.location.origin).href;
  }
  return pathOrUrl;
}

async function ensureProbeWasm(
  probeModuleUrl = DEFAULT_PROBE_MODULE_PATH,
): Promise<{ mod: ProbeWasmModule; output: ProbeWasmInitOutput; initMs: number }> {
  const resolvedUrl = resolveModuleUrl(probeModuleUrl);
  if (loadedProbe && loadedProbe.url === resolvedUrl) {
    return { mod: loadedProbe.mod, output: loadedProbe.output, initMs: 0 };
  }

  const t0 = performance.now();
  if (!loadingProbePromise) {
    loadingProbePromise = (async () => {
      const mod = (await import(/* @vite-ignore */ resolvedUrl)) as ProbeWasmModule;
      const output = await mod.default();
      loadedProbe = { url: resolvedUrl, mod, output };
      return { mod, output };
    })().catch((err: unknown) => {
      loadingProbePromise = null;
      throw err;
    });
  }
  const { mod, output } = await loadingProbePromise;
  const initMs = performance.now() - t0;
  return { mod, output, initMs };
}

function unusedDescribeLegacy(): Promise<LegacyLayout> {
  return Promise.reject(new Error('Legacy v1 describe is not supported in v3 benchmark worker'));
}

function makeSyntheticComp(
  requiredColorCount: 2 | 3 | 4,
  directBgRole: CompositionDefinition['directBgRole'],
): CompositionDefinition {
  const base = V3_COMPOSITIONS[0];
  return {
    id: `bench-${requiredColorCount}-${directBgRole ?? 'none'}`,
    family: base.family,
    slotType: directBgRole === null ? null : 'center',
    requiredColorCount,
    directBgRole,
    render: base.render,
  };
}

const SYNTHETIC_COMPS = new Map<string, CompositionDefinition>();
for (const count of [2, 3, 4] as const) {
  for (const role of CODE_TO_DIRECT_BG_ROLE) {
    SYNTHETIC_COMPS.set(`${count}:${role ?? 'none'}`, makeSyntheticComp(count, role));
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  return bytes.slice().buffer;
}

function toUint32ArrayBuffer(words: Uint32Array): ArrayBuffer {
  if (
    words.buffer instanceof ArrayBuffer &&
    words.byteOffset === 0 &&
    words.byteLength === words.buffer.byteLength
  ) {
    return words.buffer;
  }
  return words.slice().buffer;
}

function formatError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = async (event: MessageEvent<BenchWorkerRequest>) => {
    const req = event.data;
    const id = req.id;

    try {
      if (req.action === 'init') {
        if (req.backend === 'wasm-worker') {
          const { output, initMs } = await ensureProbeWasm(req.probeModuleUrl);
          self.postMessage({
            id,
            action: 'init',
            backend: req.backend,
            initMs,
            wasmMemoryBytes: output.memory.buffer.byteLength,
          } satisfies BenchWorkerResponse);
        } else {
          self.postMessage({
            id,
            action: 'init',
            backend: req.backend,
            initMs: 0,
            wasmMemoryBytes: 0,
          } satisfies BenchWorkerResponse);
        }
        return;
      }

      if (req.action === 'batch') {
        let baseResolve: ResolveV3Colors = resolveCompositionColors;
        if (req.backend === 'wasm-worker') {
          const { mod } = await ensureProbeWasm(req.probeModuleUrl);
          baseResolve = createWasmResolveColors(mod);
        }

        let generatorInvocations = 0;
        let resolverInvocations = 0;
        const trackedResolve: ResolveV3Colors = (paletteIndex, permOffset, comp): CompositionPalette => {
          resolverInvocations += 1;
          return baseResolve(paletteIndex, permOffset, comp);
        };

        const batchIterable = generateFlagBatch(
          {
            rootSeed: req.request.seed,
            size: req.request.size,
            count: req.request.count,
          },
          unusedDescribeLegacy,
          undefined,
          {
            generateV3: (seed, size) => {
              generatorInvocations += 1;
              return generateFlagV3(seed, size, trackedResolve);
            },
          },
        );

        for await (const flag of batchIterable) {
          self.postMessage({
            id,
            action: 'batch-item',
            flag,
          } satisfies BenchWorkerResponse);
        }

        self.postMessage({
          id,
          action: 'batch-done',
          generatorInvocations,
          resolverInvocations,
        } satisfies BenchWorkerResponse);
        return;
      }

      if (req.action === 'probe-quartets') {
        const quartets = new Uint32Array(req.requests);
        const count = Math.floor(quartets.length / 4);
        let outWords: Uint32Array;
        let computeStart = performance.now();

        if (req.solve === 'wasm') {
          const { mod } = await ensureProbeWasm(req.probeModuleUrl);
          computeStart = performance.now();
          outWords = mod.probe_v3_palettes(quartets);
        } else if (req.solve === 'ts') {
          outWords = new Uint32Array(count * 6);
          for (let i = 0; i < count; i++) {
            const pIdx = quartets[i * 4];
            const permOffset = quartets[i * 4 + 1];
            const colorCount = quartets[i * 4 + 2] as 2 | 3 | 4;
            const roleCode = quartets[i * 4 + 3];
            const role = CODE_TO_DIRECT_BG_ROLE[roleCode] ?? null;
            const comp = SYNTHETIC_COMPS.get(`${colorCount}:${role ?? 'none'}`)!;
            const res = resolveCompositionColors(pIdx, permOffset, comp);
            const base = i * 6;
            outWords[base] = hexToRgbU32(res.primary);
            outWords[base + 1] = hexToRgbU32(res.secondary);
            outWords[base + 2] = hexToRgbU32(res.accent);
            outWords[base + 3] = hexToRgbU32(res.detail);
            outWords[base + 4] = hexToRgbU32(res.motif);
            outWords[base + 5] = hexToRgbU32(res.directBg);
          }
        } else {
          outWords = new Uint32Array(count * 6);
          outWords.fill(0x002868);
        }

        const workerComputeMs = performance.now() - computeStart;
        const resultBuf = toUint32ArrayBuffer(outWords);
        const response: BenchWorkerResponse = {
          id,
          action: 'probe-quartets',
          result: resultBuf,
          workerComputeMs,
        };
        if (req.mode === 'transfer') {
          self.postMessage(response, [resultBuf]);
        } else {
          self.postMessage(response);
        }
        return;
      }

      if (req.action === 'effects') {
        const { mod, output } = await ensureProbeWasm(req.probeModuleUrl);
        const wasmMemoryBeforeBytes = output.memory.buffer.byteLength;
        const t0 = performance.now();
        const result = mod.apply_flag_effects(
          new Uint8Array(req.pixels),
          req.size.width,
          req.size.height,
          req.fabric,
          req.filter,
        );
        const effectMs = performance.now() - t0;
        const wasmMemoryAfterBytes = output.memory.buffer.byteLength;
        const outBuf = toArrayBuffer(result);
        const response: BenchWorkerResponse = {
          id,
          action: 'effects',
          pixels: outBuf,
          effectMs,
          wasmMemoryBeforeBytes,
          wasmMemoryAfterBytes,
        };
        if (req.transferResponse) {
          self.postMessage(response, [outBuf]);
        } else {
          self.postMessage(response);
        }
        return;
      }
    } catch (err: unknown) {
      self.postMessage({
        id,
        action: 'error',
        message: formatError(err),
      } satisfies BenchWorkerResponse);
    }
  };
}
