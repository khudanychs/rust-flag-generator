import type { FlagSize } from "../flags/types.ts";

export type FilterType = "none" | "grayscale" | "invert" | "vignette";

export type FlagEffects = Readonly<{
  fabric: boolean;
  filter: FilterType;
}>;

export type JobPriority = "high" | "normal";

export type EnqueueRaster = <T>(
  priority: "high" | "normal",
  task: () => Promise<T>,
) => Promise<T>;

export const MAX_PREVIEW_EDGE = 1536;
export const MIN_PREVIEW_EDGE = 768;
export const MAX_RASTER_CONCURRENCY = 2;

export function computePreviewSize(size: FlagSize): FlagSize {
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

export function safeSeedFilenamePart(label: string): string {
  const cleaned = label
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return (cleaned || "flag").slice(0, 64);
}

export function triggerDownload(href: string, filename: string): void {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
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

export async function renderPixelsToPngBlob(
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
 * bounded worker/canvas budget, giving `'high'` priority tasks precedence.
 */
export function createRasterLimiter(maxConcurrent: number): EnqueueRaster {
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) {
    throw new RangeError(
      `maxConcurrent must be a positive integer, got ${maxConcurrent}`,
    );
  }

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

/**
 * Shared raster limiter instance used by previews (`normal`) and exports (`high`).
 */
export const sharedRasterLimiter: EnqueueRaster = createRasterLimiter(
  MAX_RASTER_CONCURRENCY,
);
