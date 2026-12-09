import { useEffect, useMemo, useRef, useState } from "react";
import type { BatchFlag } from "../flags/batch.ts";
import type { Seed } from "../flags/seed.ts";
import type { FlagSize } from "../flags/types.ts";
import { requestFlagBatch } from "./flag-api.ts";

export type FlagBatchOptions = Readonly<{
  rootSeed: Seed;
  count: number;
  size: FlagSize;
  seq: number;
  retryToken: number;
}>;

export type FlagBatchState = Readonly<{
  batchKey: string;
  flags: readonly BatchFlag[];
  done: boolean;
  error: string | null;
}>;

type BatchRunState = Readonly<{
  key: string;
  flags: readonly BatchFlag[];
  done: boolean;
  error: string | null;
}>;

/**
 * Fetches a deterministic batch of flat flag SVGs from the server API for the
 * active seed, count, and dimensions while aborting superseded runs.
 */
export function useFlagBatch(options: FlagBatchOptions): FlagBatchState {
  const { rootSeed, count, size, seq, retryToken } = options;
  const { width, height } = size;

  const batchKey = `${rootSeed.value}|${count}|${width}x${height}|${seq}|${retryToken}`;
  const batchGenRef = useRef(0);
  const activeBatchKeyRef = useRef("");

  const [batchRunState, setBatchRunState] = useState<BatchRunState>({
    key: "",
    flags: [],
    done: false,
    error: null,
  });

  const activeBatch = useMemo<BatchRunState>(() => {
    if (batchRunState.key === batchKey) {
      return batchRunState;
    }
    return { key: batchKey, flags: [], done: false, error: null };
  }, [batchRunState, batchKey]);

  useEffect(() => {
    activeBatchKeyRef.current = batchKey;
    const gen = ++batchGenRef.current;
    const controller = new AbortController();
    let cancelled = false;

    const isStale = () =>
      cancelled ||
      batchGenRef.current !== gen ||
      activeBatchKeyRef.current !== batchKey;

    async function runBatch() {
      const flags = await requestFlagBatch(
        {
          seed: rootSeed.value,
          count,
          width,
          height,
        },
        controller.signal,
      );
      if (isStale()) return;
      setBatchRunState({
        key: batchKey,
        flags,
        done: true,
        error: null,
      });
    }

    runBatch().catch((err: unknown) => {
      if (isStale() || controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : String(err);
      setBatchRunState((prev) => ({
        key: batchKey,
        flags: prev.key === batchKey ? prev.flags : [],
        done: true,
        error: message,
      }));
    });

    return () => {
      cancelled = true;
      controller.abort();
      activeBatchKeyRef.current = "";
    };
  }, [batchKey, rootSeed, count, width, height]);

  return useMemo<FlagBatchState>(
    () => ({
      batchKey,
      flags: activeBatch.flags,
      done: activeBatch.done,
      error: activeBatch.error,
    }),
    [batchKey, activeBatch.flags, activeBatch.done, activeBatch.error],
  );
}
