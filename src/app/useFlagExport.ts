import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BatchFlag } from "../flags/batch.ts";
import { rasterizeFlag } from "../flags/render.ts";
import type { FlagSize } from "../flags/types.ts";
import {
  renderPixelsToPngBlob,
  safeSeedFilenamePart,
  sharedRasterLimiter,
  triggerDownload,
  type EnqueueRaster,
  type FlagEffects,
} from "./raster.ts";
import type { ApplyFlagEffects } from "./useFlagWorker.ts";

export type FlagExportOptions = Readonly<{
  batchKey: string;
  previewKey: string;
  size: FlagSize;
  effects: FlagEffects;
  applyEffects: ApplyFlagEffects;
  enqueueRaster?: EnqueueRaster;
}>;

export type FlagExportActions = Readonly<{
  exportError: string | null;
  clearExportError: () => void;
  exportPng: (flag: BatchFlag, customSize?: FlagSize) => Promise<void>;
  exportSvg: (flag: BatchFlag) => void;
}>;

type ExportErrorState = Readonly<{
  key: string;
  message: string | null;
}>;

/**
 * Provides high-priority PNG rasterization/download and flat SVG download
 * actions, revoking temporary object URLs and dropping stale or unmounted work.
 */
export function useFlagExport(options: FlagExportOptions): FlagExportActions {
  const {
    batchKey,
    previewKey,
    size,
    effects,
    applyEffects,
    enqueueRaster = sharedRasterLimiter,
  } = options;
  const { width, height } = size;
  const { fabric, filter } = effects;

  const mountedRef = useRef(true);
  const activeBatchKeyRef = useRef(batchKey);
  const activePreviewKeyRef = useRef(previewKey);

  const [errorState, setErrorState] = useState<ExportErrorState>({
    key: "",
    message: null,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeBatchKeyRef.current = "";
      activePreviewKeyRef.current = "";
    };
  }, []);

  useEffect(() => {
    activeBatchKeyRef.current = batchKey;
  }, [batchKey]);

  useEffect(() => {
    activePreviewKeyRef.current = previewKey;
  }, [previewKey]);

  const exportError =
    errorState.key === previewKey ? errorState.message : null;

  const clearExportError = useCallback(() => {
    setErrorState({ key: previewKey, message: null });
  }, [previewKey]);

  const exportPng = useCallback(
    async (flag: BatchFlag, customSize?: FlagSize): Promise<void> => {
      const capturedPreviewKey = previewKey;
      const targetSize = customSize ?? { width, height };
      const isOriginalSize =
        targetSize.width === width && targetSize.height === height;
      const targetFabric = fabric;
      const targetFilter = filter;

      const isStale = () =>
        !mountedRef.current ||
        activePreviewKeyRef.current !== capturedPreviewKey;

      if (isStale()) return;

      try {
        await enqueueRaster("high", async () => {
          if (isStale()) return;

          const rasterized = await rasterizeFlag(flag.svg, targetSize);
          if (isStale()) return;

          let outputPixels: Uint8ClampedArray = new Uint8ClampedArray(
            rasterized.data,
          );
          if (targetFabric || targetFilter !== "none") {
            outputPixels = await applyEffects(
              outputPixels,
              targetSize,
              {
                fabric: targetFabric,
                filter: targetFilter,
              },
              flag.seed,
            );
            if (isStale()) return;
          }

          const pngBlob = await renderPixelsToPngBlob(outputPixels, targetSize);
          if (isStale()) return;

          const url = URL.createObjectURL(pngBlob);
          let downloaded = false;
          try {
            if (isStale()) return;
            const slug = safeSeedFilenamePart(flag.seedLabel);
            const filename = isOriginalSize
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
          setErrorState({ key: capturedPreviewKey, message: null });
        }
      } catch (err: unknown) {
        if (!isStale()) {
          setErrorState({
            key: capturedPreviewKey,
            message: err instanceof Error ? err.message : String(err),
          });
        }
      }
    },
    [previewKey, width, height, fabric, filter, applyEffects, enqueueRaster],
  );

  const exportSvg = useCallback(
    (flag: BatchFlag) => {
      if (!mountedRef.current || activeBatchKeyRef.current !== batchKey) {
        return;
      }
      const blob = new Blob([flag.svg], {
        type: "image/svg+xml;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      let downloaded = false;
      try {
        if (!mountedRef.current || activeBatchKeyRef.current !== batchKey) {
          return;
        }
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

  return useMemo<FlagExportActions>(
    () => ({
      exportError,
      clearExportError,
      exportPng,
      exportSvg,
    }),
    [exportError, clearExportError, exportPng, exportSvg],
  );
}
