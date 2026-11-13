import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type JSX,
} from "react";
import "./App.css";
import { FlagGallery, type GalleryCard } from "./FlagGallery.tsx";
import {
  generateFlagBatch,
  parseBatchCount,
  type BatchFlag,
} from "./flags/batch.ts";
import { rasterizeFlag } from "./flags/render.ts";
import { createRandomSeed, parseSeed, type Seed } from "./flags/seed.ts";
import type { FlagSize, LegacyLayout } from "./flags/types.ts";
import type { WorkerRequest, WorkerResponse } from "./workers/flag.worker.ts";

type FilterType = "none" | "grayscale" | "invert" | "vignette";
type PngResolutionPreset = "custom" | "hd" | "fhd" | "2k" | "4k";

const PNG_RESOLUTION_LONG_EDGES: Record<
  Exclude<PngResolutionPreset, "custom">,
  number
> = {
  hd: 1280,
  fhd: 1920,
  "2k": 2560,
  "4k": 3840,
};

function scaleSizeToLongEdge(size: FlagSize, targetLongEdge: number): FlagSize {
  const { width, height } = size;
  if (width <= 0 || height <= 0 || targetLongEdge <= 0) {
    return size;
  }
  if (width >= height) {
    return {
      width: targetLongEdge,
      height: Math.max(1, Math.round((height / width) * targetLongEdge)),
    };
  }
  return {
    width: Math.max(1, Math.round((width / height) * targetLongEdge)),
    height: targetLongEdge,
  };
}

function resolvePngExportSize(
  canvasSize: FlagSize,
  preset: PngResolutionPreset,
): FlagSize {
  if (preset === "custom") {
    return canvasSize;
  }
  return scaleSizeToLongEdge(canvasSize, PNG_RESOLUTION_LONG_EDGES[preset]);
}

type RequestPayload =
  | { action: "describe"; seed: number }
  | {
      action: "effects";
      size: FlagSize;
      pixels: ArrayBuffer;
      fabric: boolean;
      filter: FilterType;
    };

type PendingRequest = {
  resolve: (response: WorkerResponse) => void;
  reject: (err: Error) => void;
};

type AppliedBatch = {
  rootSeed: Seed;
  seedLabel: string;
  count: number;
  seq: number;
};

type BatchRunState = {
  key: string;
  flags: readonly BatchFlag[];
  done: boolean;
  error: string | null;
};

type PreviewEntry =
  | { status: "ready"; url: string }
  | { status: "error"; message: string };

type PreviewRunState = {
  key: string;
  entries: Readonly<Record<string, PreviewEntry>>;
};

type JobPriority = "high" | "normal";

const MAX_PREVIEW_EDGE = 1536;
const MIN_PREVIEW_EDGE = 768;
const MAX_RASTER_CONCURRENCY = 2;

function createInitialBatchState(): { text: string; applied: AppliedBatch } {
  const text = createRandomSeed("v3");
  const parsed = parseSeed(text);
  if (!parsed.ok) {
    throw new Error(`Invalid generated random seed: ${parsed.error}`);
  }
  return {
    text,
    applied: {
      rootSeed: parsed.seed,
      seedLabel: text,
      count: 1,
      seq: 0,
    },
  };
}

function computePreviewSize(size: FlagSize): FlagSize {
  const maxEdge = Math.max(size.width, size.height);
  if (maxEdge <= 0) {
    return size;
  }
  const dpr =
    typeof window !== "undefined"
      ? Math.min(2, Math.max(1, window.devicePixelRatio || 1))
      : 1;
  const targetEdge = Math.min(
    MAX_PREVIEW_EDGE,
    Math.max(size.width, size.height, MIN_PREVIEW_EDGE) * dpr,
  );
  if (targetEdge === maxEdge) {
    return size;
  }
  const scale = targetEdge / maxEdge;
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

function safeSeedFilenamePart(label: string): string {
  const cleaned = label
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return (cleaned || "flag").slice(0, 64);
}

function triggerDownload(href: string, filename: string): void {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("Failed to encode PNG image"));
      }
    }, "image/png");
  });
}

async function renderPixelsToPngBlob(
  pixels: Uint8ClampedArray,
  size: FlagSize,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to obtain 2D canvas context");
  }
  const imageData = new ImageData(
    new Uint8ClampedArray(pixels),
    size.width,
    size.height,
  );
  ctx.putImageData(imageData, 0, 0);
  return canvasToPngBlob(canvas);
}

/**
 * Limits concurrent rasterization tasks so large batches and exports share a
 * bounded worker/canvas budget.
 */
function createRasterLimiter(maxConcurrent: number) {
  let activeCount = 0;
  const highQueue: Array<() => void> = [];
  const normalQueue: Array<() => void> = [];

  const pump = () => {
    while (activeCount < maxConcurrent) {
      const next = highQueue.shift() ?? normalQueue.shift();
      if (!next) return;
      activeCount++;
      next();
    }
  };

  return function enqueue<T>(
    priority: JobPriority,
    task: () => Promise<T>,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = () => {
        task()
          .then(resolve, reject)
          .finally(() => {
            activeCount--;
            pump();
          });
      };
      if (priority === "high") {
        highQueue.push(run);
      } else {
        normalQueue.push(run);
      }
      pump();
    });
  };
}

function formatSeedKey(seed: Seed): string {
  return `${seed.version}:${seed.value}`;
}

function App(): JSX.Element {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<number, PendingRequest>>(new Map());
  const nextReqIdRef = useRef(1);
  const batchGenRef = useRef(0);
  const activeBatchKeyRef = useRef("");
  const activePreviewKeyRef = useRef("");
  const v1LayoutCacheRef = useRef<Map<number, LegacyLayout>>(new Map());
  const previewRasterCacheRef = useRef<Map<string, Uint8ClampedArray>>(
    new Map(),
  );
  const previewUrlsByKeyRef = useRef<Map<string, Set<string>>>(new Map());
  const startedJobsRef = useRef<Map<string, number>>(new Map());
  const enqueueRasterRef = useRef(createRasterLimiter(MAX_RASTER_CONCURRENCY));

  const [initialBatch] = useState(createInitialBatchState);
  const [width, setWidth] = useState(768);
  const [height, setHeight] = useState(512);
  const [seedText, setSeedText] = useState<string>(initialBatch.text);
  const [countText, setCountText] = useState<string>("1");
  const [appliedBatch, setAppliedBatch] = useState<AppliedBatch>(
    initialBatch.applied,
  );
  const [inputError, setInputError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterType>("none");
  const [pngResolution, setPngResolution] = useState<PngResolutionPreset>("custom");
  const [enableFabric, setEnableFabric] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [previewToken, setPreviewToken] = useState(0);
  const [cardRetryMap, setCardRetryMap] = useState<Readonly<Record<string, number>>>({});

  const batchKey = `${formatSeedKey(appliedBatch.rootSeed)}|${appliedBatch.count}|${width}x${height}|${appliedBatch.seq}|${retryToken}`;
  const previewKey = `${batchKey}|${enableFabric ? 1 : 0}|${filter}|${previewToken}`;

  const [batchRunState, setBatchRunState] = useState<BatchRunState>({
    key: "",
    flags: [],
    done: false,
    error: null,
  });
  const [previewRunState, setPreviewRunState] = useState<PreviewRunState>({
    key: "",
    entries: {},
  });

  const activeBatch = useMemo<BatchRunState>(() => {
    if (batchRunState.key === batchKey) {
      return batchRunState;
    }
    return { key: batchKey, flags: [], done: false, error: null };
  }, [batchRunState, batchKey]);

  const activePreviewEntries = useMemo<Readonly<Record<string, PreviewEntry>>>(
    () => (previewRunState.key === previewKey ? previewRunState.entries : {}),
    [previewRunState, previewKey],
  );

  const cards = useMemo<readonly GalleryCard[]>(() => {
    return activeBatch.flags.map((flag, index) => {
      const cardKey = `${index}:${flag.seedLabel}`;
      const entry = activePreviewEntries[cardKey];
      if (!entry) {
        return { ...flag, status: "pending" };
      }
      if (entry.status === "error") {
        return { ...flag, status: "error", message: entry.message };
      }
      return { ...flag, status: "ready", previewUrl: entry.url };
    });
  }, [activeBatch.flags, activePreviewEntries]);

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
      new URL("./workers/flag.worker.ts", import.meta.url),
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

  const registerPreviewUrl = useCallback((key: string, url: string) => {
    let urls = previewUrlsByKeyRef.current.get(key);
    if (!urls) {
      urls = new Set();
      previewUrlsByKeyRef.current.set(key, urls);
    }
    urls.add(url);
  }, []);

  const revokeUrlsForKey = useCallback((key: string) => {
    const urls = previewUrlsByKeyRef.current.get(key);
    if (!urls) return;
    for (const url of urls) {
      URL.revokeObjectURL(url);
    }
    previewUrlsByKeyRef.current.delete(key);
  }, []);

  useEffect(() => {
    const urlsByKey = previewUrlsByKeyRef.current;
    const rasterCache = previewRasterCacheRef.current;
    return () => {
      disposeWorker("Flag worker terminated");
      for (const urls of urlsByKey.values()) {
        for (const url of urls) {
          URL.revokeObjectURL(url);
        }
      }
      urlsByKey.clear();
      rasterCache.clear();
    };
  }, [disposeWorker]);

  useEffect(() => {
    activeBatchKeyRef.current = batchKey;
    previewRasterCacheRef.current.clear();
  }, [batchKey]);

  useEffect(() => {
    activePreviewKeyRef.current = previewKey;
    startedJobsRef.current.clear();
    return () => {
      revokeUrlsForKey(previewKey);
    };
  }, [previewKey, revokeUrlsForKey]);

  // Effect 1: Stream the ordered batch of flags for the current applied seed, count, and dimensions.
  useEffect(() => {
    const gen = ++batchGenRef.current;
    const controller = new AbortController();
    let cancelled = false;
    const isStale = () =>
      cancelled ||
      batchGenRef.current !== gen ||
      activeBatchKeyRef.current !== batchKey;

    async function runBatch() {
      const size: FlagSize = { width, height };
      for await (const flag of generateFlagBatch(
        {
          rootSeed: appliedBatch.rootSeed,
          count: appliedBatch.count,
          size,
        },
        describeLegacy,
        controller.signal,
      )) {
        if (isStale()) return;
        setBatchRunState((prev) => {
          const flags = prev.key === batchKey ? [...prev.flags, flag] : [flag];
          return { key: batchKey, flags, done: false, error: null };
        });
      }

      if (isStale()) return;
      setBatchRunState((prev) => ({
        key: batchKey,
        flags: prev.key === batchKey ? prev.flags : [],
        done: true,
        error: null,
      }));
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
    };
  }, [batchKey, appliedBatch, width, height, describeLegacy]);

  // Effect 2: Render card previews (direct flat SVG URLs, or preview-resolution effects capped at 2 jobs).
  useEffect(() => {
    const needsEffects = enableFabric || filter !== "none";
    const previewSize = computePreviewSize({ width, height });

    const setCardEntry = (cardKey: string, entry: PreviewEntry) => {
      setPreviewRunState((prev) => {
        const baseEntries = prev.key === previewKey ? prev.entries : {};
        return {
          key: previewKey,
          entries: { ...baseEntries, [cardKey]: entry },
        };
      });
    };

    activeBatch.flags.forEach((flag, index) => {
      const cardKey = `${index}:${flag.seedLabel}`;
      const jobId = `${previewKey}|${cardKey}`;
      const retryCount = cardRetryMap[cardKey] ?? 0;
      if (startedJobsRef.current.get(jobId) === retryCount) {
        return;
      }
      startedJobsRef.current.set(jobId, retryCount);

      if (!needsEffects) {
        void Promise.resolve().then(() => {
          if (activePreviewKeyRef.current !== previewKey) return;
          const svgBlob = new Blob([flag.svg], {
            type: "image/svg+xml;charset=utf-8",
          });
          const url = URL.createObjectURL(svgBlob);
          if (activePreviewKeyRef.current !== previewKey) {
            URL.revokeObjectURL(url);
            return;
          }
          registerPreviewUrl(previewKey, url);
          setCardEntry(cardKey, { status: "ready", url });
        });
        return;
      }

      void enqueueRasterRef
        .current("normal", async () => {
          if (activePreviewKeyRef.current !== previewKey) return;

          const rasterCacheKey = `${flag.seedLabel}|${previewSize.width}x${previewSize.height}`;
          let basePixels = previewRasterCacheRef.current.get(rasterCacheKey);
          if (!basePixels) {
            const rasterized = await rasterizeFlag(flag.svg, previewSize);
            if (activePreviewKeyRef.current !== previewKey) return;
            basePixels = new Uint8ClampedArray(rasterized.data);
            previewRasterCacheRef.current.set(rasterCacheKey, basePixels);
          }

          // Copy into a dedicated buffer because worker transfer detaches the ArrayBuffer.
          const pixelCopy = new Uint8ClampedArray(basePixels);
          const effectsResponse = await sendWorkerRequest(
            {
              action: "effects",
              size: previewSize,
              pixels: pixelCopy.buffer,
              fabric: enableFabric,
              filter,
            },
            [pixelCopy.buffer],
          );
          if (activePreviewKeyRef.current !== previewKey) return;
          if (effectsResponse.action !== "effects") {
            throw new Error(
              `Unexpected worker response action: ${effectsResponse.action}`,
            );
          }

          const expectedBytes = previewSize.width * previewSize.height * 4;
          if (effectsResponse.pixels.byteLength !== expectedBytes) {
            throw new Error(
              `Worker returned ${effectsResponse.pixels.byteLength} bytes, expected ${expectedBytes}`,
            );
          }

          const pngBlob = await renderPixelsToPngBlob(
            new Uint8ClampedArray(effectsResponse.pixels),
            previewSize,
          );
          if (activePreviewKeyRef.current !== previewKey) return;

          const url = URL.createObjectURL(pngBlob);
          if (activePreviewKeyRef.current !== previewKey) {
            URL.revokeObjectURL(url);
            return;
          }
          registerPreviewUrl(previewKey, url);
          setCardEntry(cardKey, { status: "ready", url });
        })
        .catch((err: unknown) => {
          if (activePreviewKeyRef.current !== previewKey) return;
          const message = err instanceof Error ? err.message : String(err);
          setCardEntry(cardKey, { status: "error", message });
        });
    });
  }, [
    previewKey,
    activeBatch.flags,
    width,
    height,
    enableFabric,
    filter,
    cardRetryMap,
    sendWorkerRequest,
    registerPreviewUrl,
  ]);

  const applyBatchInputs = useCallback(
    (rawSeed: string, rawCount: string) => {
      const parsedSeed = parseSeed(rawSeed);
      if (!parsedSeed.ok) {
        setInputError(parsedSeed.error);
        return;
      }
      const parsedCount = parseBatchCount(rawCount);
      if (!parsedCount.ok) {
        setInputError(parsedCount.error);
        return;
      }

      setInputError(null);
      setExportError(null);
      setCardRetryMap({});
      const seedLabel =
        parsedSeed.seed.version === "v1"
          ? String(parsedSeed.seed.value)
          : parsedSeed.seed.value;
      setAppliedBatch((prev) => ({
        rootSeed: parsedSeed.seed,
        seedLabel,
        count: parsedCount.count,
        seq: prev.seq + 1,
      }));
    },
    [],
  );

  const handleBatchSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      applyBatchInputs(seedText, countText);
    },
    [applyBatchInputs, seedText, countText],
  );

  const handleGenerate = useCallback(() => {
    const parsedCount = parseBatchCount(countText);
    if (!parsedCount.ok) {
      setInputError(parsedCount.error);
      return;
    }
    const nextSeed = createRandomSeed("v3");
    const parsedSeed = parseSeed(nextSeed);
    if (!parsedSeed.ok) {
      setInputError(parsedSeed.error);
      return;
    }

    setSeedText(nextSeed);
    setInputError(null);
    setExportError(null);
    setCardRetryMap({});
    setAppliedBatch((prev) => ({
      rootSeed: parsedSeed.seed,
      seedLabel: nextSeed,
      count: parsedCount.count,
      seq: prev.seq + 1,
    }));
  }, [countText]);

  const handleRetryBanner = useCallback(() => {
    if (inputError !== null) {
      applyBatchInputs(seedText, countText);
      return;
    }
    setExportError(null);
    setCardRetryMap({});
    setRetryToken((n) => n + 1);
  }, [inputError, applyBatchInputs, seedText, countText]);

  const handleCardRetry = useCallback(
    (flag: BatchFlag) => {
      const targetKeys: string[] = [];
      activeBatch.flags.forEach((item, index) => {
        if (item === flag || item.seedLabel === flag.seedLabel) {
          targetKeys.push(`${index}:${item.seedLabel}`);
        }
      });
      if (targetKeys.length === 0) return;

      setPreviewRunState((prev) => {
        if (prev.key !== previewKey) return prev;
        const nextEntries = { ...prev.entries };
        for (const key of targetKeys) {
          delete nextEntries[key];
        }
        return { key: previewKey, entries: nextEntries };
      });
      setCardRetryMap((prev) => {
        const next = { ...prev };
        for (const key of targetKeys) {
          next[key] = (next[key] ?? 0) + 1;
        }
        return next;
      });
    },
    [activeBatch.flags, previewKey],
  );

  const handlePngExport = useCallback(
    async (flag: BatchFlag): Promise<void> => {
      const capturedPreviewKey = previewKey;
      const targetPreset = pngResolution;
      const targetSize = resolvePngExportSize({ width, height }, targetPreset);
      const targetFabric = enableFabric;
      const targetFilter = filter;
      const isStale = () => activePreviewKeyRef.current !== capturedPreviewKey;

      if (isStale()) return;

      try {
        await enqueueRasterRef.current("high", async () => {
          if (isStale()) return;

          const rasterized = await rasterizeFlag(flag.svg, targetSize);
          if (isStale()) return;

          let outputPixels = new Uint8ClampedArray(rasterized.data);
          if (targetFabric || targetFilter !== "none") {
            const pixelCopy = new Uint8ClampedArray(rasterized.data);
            const effectsResponse = await sendWorkerRequest(
              {
                action: "effects",
                size: targetSize,
                pixels: pixelCopy.buffer,
                fabric: targetFabric,
                filter: targetFilter,
              },
              [pixelCopy.buffer],
            );
            if (isStale()) return;
            if (effectsResponse.action !== "effects") {
              throw new Error(
                `Unexpected worker response action: ${effectsResponse.action}`,
              );
            }
            const expectedBytes = targetSize.width * targetSize.height * 4;
            if (effectsResponse.pixels.byteLength !== expectedBytes) {
              throw new Error(
                `Worker returned ${effectsResponse.pixels.byteLength} bytes, expected ${expectedBytes}`,
              );
            }
            outputPixels = new Uint8ClampedArray(effectsResponse.pixels);
          }

          const pngBlob = await renderPixelsToPngBlob(outputPixels, targetSize);
          if (isStale()) return;

          const url = URL.createObjectURL(pngBlob);
          let downloaded = false;
          try {
            if (isStale()) return;
            const slug = safeSeedFilenamePart(flag.seedLabel);
            const filename =
              targetPreset === "custom"
                ? `flag-${slug}.png`
                : `flag-${slug}-${targetSize.width}x${targetSize.height}.png`;
            triggerDownload(url, filename);
            downloaded = true;
          } finally {
            if (!downloaded) {
              URL.revokeObjectURL(url);
            } else {
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
          }
        });

        if (!isStale()) {
          setExportError(null);
        }
      } catch (err: unknown) {
        if (!isStale()) {
          setExportError(err instanceof Error ? err.message : String(err));
        }
      }
    },
    [
      previewKey,
      width,
      height,
      pngResolution,
      enableFabric,
      filter,
      sendWorkerRequest,
    ],
  );

  const handleSvgExport = useCallback(
    (flag: BatchFlag) => {
      if (activeBatchKeyRef.current !== batchKey) return;
      const blob = new Blob([flag.svg], {
        type: "image/svg+xml;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      let downloaded = false;
      try {
        if (activeBatchKeyRef.current !== batchKey) return;
        const slug = safeSeedFilenamePart(flag.seedLabel);
        triggerDownload(url, `flag-${slug}-flat.svg`);
        downloaded = true;
      } finally {
        if (!downloaded) {
          URL.revokeObjectURL(url);
        } else {
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      }
    },
    [batchKey],
  );

  const hasPendingCards = cards.some((card) => card.status === "pending");
  const hasCardErrors = cards.some((card) => card.status === "error");
  const isBatchPending = !activeBatch.done || hasPendingCards;
  const bannerError = inputError ?? activeBatch.error ?? exportError;

  const statusMessage = useMemo(() => {
    if (inputError) return inputError;
    if (exportError) return `Export error: ${exportError}`;
    if (activeBatch.error) {
      return `Batch stopped after ${activeBatch.flags.length} of ${appliedBatch.count}: ${activeBatch.error}`;
    }
    if (!activeBatch.done) {
      return `Generating batch (${activeBatch.flags.length}/${appliedBatch.count})…`;
    }
    if (hasPendingCards) {
      const readyCount = cards.filter((c) => c.status === "ready").length;
      return `Rendering previews (${readyCount}/${cards.length})…`;
    }
    if (hasCardErrors) {
      return `Generated ${cards.length} ${cards.length === 1 ? "flag" : "flags"} with preview errors.`;
    }
    return `Ready: ${cards.length} ${cards.length === 1 ? "flag" : "flags"} from seed ${appliedBatch.seedLabel}.`;
  }, [
    inputError,
    exportError,
    activeBatch.error,
    activeBatch.flags.length,
    activeBatch.done,
    appliedBatch.count,
    appliedBatch.seedLabel,
    hasPendingCards,
    hasCardErrors,
    cards,
  ]);

  const hdSize = scaleSizeToLongEdge({ width, height }, PNG_RESOLUTION_LONG_EDGES.hd);
  const fhdSize = scaleSizeToLongEdge({ width, height }, PNG_RESOLUTION_LONG_EDGES.fhd);
  const qhdSize = scaleSizeToLongEdge({ width, height }, PNG_RESOLUTION_LONG_EDGES["2k"]);
  const uhdSize = scaleSizeToLongEdge({ width, height }, PNG_RESOLUTION_LONG_EDGES["4k"]);

  return (
    <div className="app">
      <h1>Flag Generator</h1>

      <div className="controls">
        <label>
          Width: {width}
          <input
            type="range"
            min={64}
            max={1024}
            step={1}
            value={width}
            onChange={(e) => setWidth(Number(e.target.value))}
          />
        </label>
        <label>
          Height: {height}
          <input
            type="range"
            min={64}
            max={1024}
            step={1}
            value={height}
            onChange={(e) => setHeight(Number(e.target.value))}
          />
        </label>

        <form className="seed-form" onSubmit={handleBatchSubmit}>
          <div className="seed-field">
            <label htmlFor="seed-input">
              Seed ({appliedBatch.rootSeed.version})
            </label>
            <input
              id="seed-input"
              type="text"
              value={seedText}
              onChange={(e) => setSeedText(e.target.value)}
              placeholder="e.g. v3:42, v2:42, Czechia, or 0..1000000"
            />
          </div>

          <div className="count-field">
            <label htmlFor="batch-count-input">Batch count (1–10)</label>
            <input
              id="batch-count-input"
              type="text"
              inputMode="numeric"
              value={countText}
              onChange={(e) => setCountText(e.target.value)}
            />
          </div>

          <div className="form-actions">
            <button type="submit" className="apply">
              Apply
            </button>
            <button
              type="button"
              className="generate"
              onClick={handleGenerate}
            >
              {isBatchPending ? "Generating…" : "🎲 Generate"}
            </button>
          </div>
        </form>

        <label>
          Filter:
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as FilterType);
              setPreviewToken((n) => n + 1);
            }}
          >
            <option value="none">None</option>
            <option value="grayscale">Grayscale</option>
            <option value="invert">Invert</option>
            <option value="vignette">Vignette</option>
          </select>
        </label>

        <label>
          PNG Resolution:
          <select
            value={pngResolution}
            onChange={(e) =>
              setPngResolution(e.target.value as PngResolutionPreset)
            }
          >
            <option value="custom">
              Custom ({width} × {height})
            </option>
            <option value="hd">
              HD 720p ({hdSize.width} × {hdSize.height})
            </option>
            <option value="fhd">
              Full HD 1080p ({fhdSize.width} × {fhdSize.height})
            </option>
            <option value="2k">
              2K QHD ({qhdSize.width} × {qhdSize.height})
            </option>
            <option value="4k">
              4K UHD ({uhdSize.width} × {uhdSize.height})
            </option>
          </select>
        </label>

        <label className="toggle">
          <input
            type="checkbox"
            checked={enableFabric}
            onChange={(e) => {
              setEnableFabric(e.target.checked);
              setPreviewToken((n) => n + 1);
            }}
          />
          Enable 3D Fabric Effect
        </label>
      </div>

      <p
        className="batch-status"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {statusMessage}
      </p>

      {bannerError && (
        <div className="error-banner" role="alert">
          <p className="error">{bannerError}</p>
          <button
            type="button"
            onClick={handleRetryBanner}
            className="retry"
          >
            Retry
          </button>
        </div>
      )}

      <FlagGallery
        cards={cards}
        pending={isBatchPending}
        onPng={handlePngExport}
        onSvg={handleSvgExport}
        onRetry={handleCardRetry}
      />
    </div>
  );
}

export default App;
