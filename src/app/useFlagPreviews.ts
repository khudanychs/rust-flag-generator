import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GalleryCard } from "../FlagGallery.tsx";
import type { BatchFlag } from "../flags/batch.ts";
import { rasterizeFlag } from "../flags/render.ts";
import type { FlagSize } from "../flags/types.ts";
import {
  computePreviewSize,
  renderPixelsToPngBlob,
  sharedRasterLimiter,
  type EnqueueRaster,
  type FlagEffects,
} from "./raster.ts";
import type { ApplyFlagEffects } from "./useFlagWorker.ts";

export type FlagPreviewOptions = Readonly<{
  batchKey: string;
  flags: readonly BatchFlag[];
  size: FlagSize;
  effects: FlagEffects;
  previewToken: number;
  applyEffects: ApplyFlagEffects;
  enqueueRaster?: EnqueueRaster;
}>;

export type FlagPreviewState = Readonly<{
  previewKey: string;
  cards: readonly GalleryCard[];
  retryCard: (flag: BatchFlag) => void;
}>;

type PreviewEntry =
  | { status: "ready"; url: string }
  | { status: "error"; message: string };

type PreviewRunState = Readonly<{
  key: string;
  entries: Readonly<Record<string, PreviewEntry>>;
}>;

type CardRetryState = Readonly<{
  batchKey: string;
  counts: Readonly<Record<string, number>>;
}>;

/**
 * Generates card preview URLs (direct flat SVG blobs when no effects are active,
 * or bounded preview-resolution PNGs processed through the worker) and manages
 * object URL lifetimes and per-card retries.
 */
export function useFlagPreviews(options: FlagPreviewOptions): FlagPreviewState {
  const {
    batchKey,
    flags,
    size,
    effects,
    previewToken,
    applyEffects,
    enqueueRaster = sharedRasterLimiter,
  } = options;
  const { width, height } = size;
  const { fabric, filter } = effects;

  const previewKey = `${batchKey}|${fabric ? 1 : 0}|${filter}|${previewToken}`;

  const activePreviewKeyRef = useRef("");
  const previewRasterCacheRef = useRef<Map<string, Uint8ClampedArray>>(
    new Map(),
  );
  const previewUrlsByKeyRef = useRef<Map<string, Set<string>>>(new Map());
  const startedJobsRef = useRef<Map<string, number>>(new Map());

  const [retryState, setRetryState] = useState<CardRetryState>({
    batchKey: "",
    counts: {},
  });

  const cardRetryMap = useMemo<Readonly<Record<string, number>>>(
    () => (retryState.batchKey === batchKey ? retryState.counts : {}),
    [retryState, batchKey],
  );

  const [previewRunState, setPreviewRunState] = useState<PreviewRunState>({
    key: "",
    entries: {},
  });

  const activePreviewEntries = useMemo<Readonly<Record<string, PreviewEntry>>>(
    () => (previewRunState.key === previewKey ? previewRunState.entries : {}),
    [previewRunState, previewKey],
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
      activePreviewKeyRef.current = "";
      for (const urls of urlsByKey.values()) {
        for (const url of urls) {
          URL.revokeObjectURL(url);
        }
      }
      urlsByKey.clear();
      rasterCache.clear();
    };
  }, []);

  useEffect(() => {
    previewRasterCacheRef.current.clear();
  }, [batchKey]);

  useEffect(() => {
    activePreviewKeyRef.current = previewKey;
    startedJobsRef.current.clear();
    return () => {
      revokeUrlsForKey(previewKey);
    };
  }, [previewKey, revokeUrlsForKey]);

  useEffect(() => {
    const needsEffects = fabric || filter !== "none";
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

    flags.forEach((flag, index) => {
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

      void enqueueRaster("normal", async () => {
        if (activePreviewKeyRef.current !== previewKey) return;

        const rasterCacheKey = `${flag.seedLabel}|${previewSize.width}x${previewSize.height}`;
        let basePixels = previewRasterCacheRef.current.get(rasterCacheKey);
        if (!basePixels) {
          const rasterized = await rasterizeFlag(flag.svg, previewSize);
          if (activePreviewKeyRef.current !== previewKey) return;
          basePixels = new Uint8ClampedArray(rasterized.data);
          previewRasterCacheRef.current.set(rasterCacheKey, basePixels);
        }

        const processedPixels = await applyEffects(
          basePixels,
          previewSize,
          {
            fabric,
            filter,
          },
          flag.seed,
        );
        if (activePreviewKeyRef.current !== previewKey) return;

        const pngBlob = await renderPixelsToPngBlob(processedPixels, previewSize);
        if (activePreviewKeyRef.current !== previewKey) return;

        const url = URL.createObjectURL(pngBlob);
        if (activePreviewKeyRef.current !== previewKey) {
          URL.revokeObjectURL(url);
          return;
        }
        registerPreviewUrl(previewKey, url);
        setCardEntry(cardKey, { status: "ready", url });
      }).catch((err: unknown) => {
        if (activePreviewKeyRef.current !== previewKey) return;
        const message = err instanceof Error ? err.message : String(err);
        setCardEntry(cardKey, { status: "error", message });
      });
    });
  }, [
    previewKey,
    flags,
    width,
    height,
    fabric,
    filter,
    cardRetryMap,
    applyEffects,
    enqueueRaster,
    registerPreviewUrl,
  ]);

  const retryCard = useCallback(
    (flag: BatchFlag) => {
      const targetKeys: string[] = [];
      flags.forEach((item, index) => {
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
      setRetryState((prev) => {
        const base = prev.batchKey === batchKey ? prev.counts : {};
        const next = { ...base };
        for (const key of targetKeys) {
          next[key] = (next[key] ?? 0) + 1;
        }
        return { batchKey, counts: next };
      });
    },
    [flags, previewKey, batchKey],
  );

  const cards = useMemo<readonly GalleryCard[]>(() => {
    return flags.map((flag, index) => {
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
  }, [flags, activePreviewEntries]);

  return useMemo<FlagPreviewState>(
    () => ({
      previewKey,
      cards,
      retryCard,
    }),
    [previewKey, cards, retryCard],
  );
}
