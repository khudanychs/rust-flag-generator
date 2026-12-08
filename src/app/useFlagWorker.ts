import { useCallback, useEffect, useMemo, useRef } from "react";
import type { Seed } from "../flags/seed.ts";
import type { FlagSize, LegacyLayout } from "../flags/types.ts";
import type {
  WorkerRequest,
  WorkerResponse,
} from "../workers/flag.worker.ts";
import type { FilterType, FlagEffects } from "./raster.ts";

const textEncoder = new TextEncoder();

function canonicalSeedKey(seed: Seed): string {
  switch (seed.version) {
    case "v1":
      return `v1:${seed.value}`;
    case "v2":
      return `v2:${seed.value}`;
    case "v3":
    case "v4":
    case "v5":
    case "v6":
    case "v7":
    case "v8": {
      const prefix = `${seed.version}:`;
      return seed.value.startsWith(prefix) ? seed.value : `${prefix}${seed.value}`;
    }
  }
}

/**
 * Deterministically derives an unsigned 32-bit integer for procedural fabric
 * shading from a seed's version (`v1`–`v8`) and canonical seed value.
 */
export function deriveFabricSeed(seed: Seed): number {
  const bytes = textEncoder.encode(canonicalSeedKey(seed));
  // FNV-1a 32-bit followed by Murmur3 fmix32 for full avalanche on short/sequential seeds.
  let hash = 0x811c9dc5;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

type RequestPayload =
  | { action: "describe"; seed: number }
  | {
      action: "effects";
      size: FlagSize;
      pixels: ArrayBuffer;
      fabric: boolean;
      filter: FilterType;
      fabricSeed?: number;
    };

type PendingRequest = {
  resolve: (response: WorkerResponse) => void;
  reject: (err: Error) => void;
};

export type ApplyFlagEffects = (
  pixels: Uint8ClampedArray,
  size: FlagSize,
  effects: FlagEffects,
  seed: Seed,
) => Promise<Uint8ClampedArray>;

export type FlagWorkerApi = Readonly<{
  describeLegacy: (seed: number) => Promise<LegacyLayout>;
  applyEffects: ApplyFlagEffects;
}>;

/**
 * Lazily spawns and manages the Rust/WASM flag worker, caching `v1` legacy
 * layouts, transferring owned pixel buffers, and rejecting pending requests on
 * error or unmount.
 */
export function useFlagWorker(): FlagWorkerApi {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<number, PendingRequest>>(new Map());
  const nextReqIdRef = useRef(1);
  const v1LayoutCacheRef = useRef<Map<number, LegacyLayout>>(new Map());

  const rejectAllPending = useCallback((reason: Error) => {
    for (const entry of pendingRef.current.values()) {
      entry.reject(reason);
    }
    pendingRef.current.clear();
  }, []);

  const disposeWorker = useCallback(
    (reason: string) => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      rejectAllPending(new Error(reason));
    },
    [rejectAllPending],
  );

  const getOrCreateWorker = useCallback((): Worker => {
    if (workerRef.current) {
      return workerRef.current;
    }
    const worker = new Worker(
      new URL("../workers/flag.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const response = e.data;
      const pending = pendingRef.current.get(response.id);
      if (!pending) return;
      pendingRef.current.delete(response.id);
      if (response.action === "error") {
        pending.reject(new Error(response.message));
      } else {
        pending.resolve(response);
      }
    };
    worker.onerror = (e: ErrorEvent) => {
      const message =
        e.message || "Flag worker encountered an unexpected error";
      disposeWorker(message);
    };
    worker.onmessageerror = () => {
      disposeWorker("Flag worker failed to deserialize response");
    };
    workerRef.current = worker;
    return worker;
  }, [disposeWorker]);

  const sendWorkerRequest = useCallback(
    (
      payload: RequestPayload,
      transfer: Transferable[] = [],
    ): Promise<WorkerResponse> => {
      const worker = getOrCreateWorker();
      const id = nextReqIdRef.current++;
      const request: WorkerRequest =
        payload.action === "describe"
          ? { id, action: "describe", seed: payload.seed }
          : {
              id,
              action: "effects",
              size: payload.size,
              pixels: payload.pixels,
              fabric: payload.fabric,
              filter: payload.filter,
              ...(payload.fabricSeed !== undefined
                ? { fabricSeed: payload.fabricSeed }
                : {}),
            };

      return new Promise<WorkerResponse>((resolve, reject) => {
        pendingRef.current.set(id, { resolve, reject });
        try {
          worker.postMessage(request, transfer);
        } catch (err) {
          pendingRef.current.delete(id);
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    },
    [getOrCreateWorker],
  );

  const describeLegacy = useCallback(
    async (seedNum: number): Promise<LegacyLayout> => {
      const cached = v1LayoutCacheRef.current.get(seedNum);
      if (cached) {
        return cached;
      }
      const response = await sendWorkerRequest({
        action: "describe",
        seed: seedNum,
      });
      if (response.action !== "describe") {
        throw new Error(
          `Unexpected worker response action: ${response.action}`,
        );
      }
      v1LayoutCacheRef.current.set(seedNum, response.layout);
      return response.layout;
    },
    [sendWorkerRequest],
  );

  const applyEffects = useCallback<ApplyFlagEffects>(
    async (
      pixels: Uint8ClampedArray,
      size: FlagSize,
      effects: FlagEffects,
      seed: Seed,
    ): Promise<Uint8ClampedArray> => {
      // Copy into an owned buffer so transferring never detaches caller/cached memory.
      const ownedPixels = new Uint8ClampedArray(pixels);
      const fabricSeed = effects.fabric ? deriveFabricSeed(seed) : undefined;
      const response = await sendWorkerRequest(
        {
          action: "effects",
          size,
          pixels: ownedPixels.buffer,
          fabric: effects.fabric,
          filter: effects.filter,
          ...(fabricSeed !== undefined ? { fabricSeed } : {}),
        },
        [ownedPixels.buffer],
      );
      if (response.action !== "effects") {
        throw new Error(`Unexpected worker response action: ${response.action}`);
      }
      const expectedBytes = size.width * size.height * 4;
      if (response.pixels.byteLength !== expectedBytes) {
        throw new Error(
          `Worker returned ${response.pixels.byteLength} bytes, expected ${expectedBytes}`,
        );
      }
      return new Uint8ClampedArray(response.pixels);
    },
    [sendWorkerRequest],
  );

  useEffect(() => {
    return () => {
      disposeWorker("Flag worker terminated");
    };
  }, [disposeWorker]);

  return useMemo(
    () => ({
      describeLegacy,
      applyEffects,
    }),
    [describeLegacy, applyEffects],
  );
}
