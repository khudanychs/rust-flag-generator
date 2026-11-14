/// <reference lib="webworker" />

import init, {
  apply_flag_effects,
  describe_layout,
} from "../pkg/flag_processor.js";

// Re-declare `self` so `postMessage` resolves to the worker overload
// (the app tsconfig only ships the DOM lib by default, which would
// otherwise type `self` as `Window`).
declare const self: DedicatedWorkerGlobalScope;

export type FlagSize = Readonly<{ width: number; height: number }>;

export type LegacyLayout =
  | {
      type: "horizontal_stripes" | "vertical_stripes";
      bands: number;
      wideMiddle: boolean;
      colors: string[];
    }
  | { type: "canton" | "chevron"; colors: string[] }
  | { type: "nordic_cross"; thicknessFrac: number; colors: string[] }
  | {
      type: "nordic_star";
      thicknessFrac: number;
      starScale: number;
      colors: string[];
    }
  | {
      type: "rising_sun";
      rays: number;
      cxFrac: number;
      cyFrac: number;
      colors: string[];
    };

export type WorkerRequest =
  | { id: number; action: "describe"; seed: number }
  | {
      id: number;
      action: "effects";
      size: FlagSize;
      pixels: ArrayBuffer;
      fabric: boolean;
      filter: "none" | "grayscale" | "invert" | "vignette";
      fabricSeed?: number;
    };

export type WorkerResponse =
  | { id: number; action: "describe"; layout: LegacyLayout }
  | { id: number; action: "effects"; pixels: ArrayBuffer }
  | { id: number; action: "error"; message: string };

let wasmReady: Promise<void> | null = null;

/**
 * Lazily initializes the WASM module once; clears the cached promise on
 * failure so subsequent requests can retry initialization.
 */
function ensureInit(): Promise<void> {
  if (!wasmReady) {
    wasmReady = init()
      .then(() => undefined)
      .catch((err: unknown) => {
        wasmReady = null;
        throw err;
      });
  }
  return wasmReady;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveInt(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value) && value > 0;
}

function isHexColorArray(value: unknown, expectedLength: number): value is string[] {
  return (
    Array.isArray(value) &&
    value.length === expectedLength &&
    value.every(
      (item) => typeof item === "string" && /^#[0-9a-fA-F]{6}$/.test(item)
    )
  );
}

function parseLegacyLayout(rawJson: string): LegacyLayout {
  const parsed: unknown = JSON.parse(rawJson);
  if (!isPlainObject(parsed) || typeof parsed.type !== "string") {
    throw new Error("Invalid layout descriptor: expected object with string type");
  }

  switch (parsed.type) {
    case "horizontal_stripes":
    case "vertical_stripes": {
      if (
        !isPositiveInt(parsed.bands) ||
        typeof parsed.wideMiddle !== "boolean" ||
        !isHexColorArray(parsed.colors, parsed.bands)
      ) {
        throw new Error(`Invalid ${parsed.type} layout descriptor`);
      }
      return {
        type: parsed.type,
        bands: parsed.bands,
        wideMiddle: parsed.wideMiddle,
        colors: parsed.colors,
      };
    }
    case "canton":
    case "chevron": {
      if (!isHexColorArray(parsed.colors, 2)) {
        throw new Error(`Invalid ${parsed.type} layout descriptor`);
      }
      return {
        type: parsed.type,
        colors: parsed.colors,
      };
    }
    case "nordic_cross": {
      if (
        !isFiniteNumber(parsed.thicknessFrac) ||
        parsed.thicknessFrac <= 0 ||
        !isHexColorArray(parsed.colors, 2)
      ) {
        throw new Error("Invalid nordic_cross layout descriptor");
      }
      return {
        type: "nordic_cross",
        thicknessFrac: parsed.thicknessFrac,
        colors: parsed.colors,
      };
    }
    case "nordic_star": {
      if (
        !isFiniteNumber(parsed.thicknessFrac) ||
        parsed.thicknessFrac <= 0 ||
        !isFiniteNumber(parsed.starScale) ||
        parsed.starScale <= 0 ||
        !isHexColorArray(parsed.colors, 3)
      ) {
        throw new Error("Invalid nordic_star layout descriptor");
      }
      return {
        type: "nordic_star",
        thicknessFrac: parsed.thicknessFrac,
        starScale: parsed.starScale,
        colors: parsed.colors,
      };
    }
    case "rising_sun": {
      if (
        !isPositiveInt(parsed.rays) ||
        !isFiniteNumber(parsed.cxFrac) ||
        !isFiniteNumber(parsed.cyFrac) ||
        !isHexColorArray(parsed.colors, 2)
      ) {
        throw new Error("Invalid rising_sun layout descriptor");
      }
      return {
        type: "rising_sun",
        rays: parsed.rays,
        cxFrac: parsed.cxFrac,
        cyFrac: parsed.cyFrac,
        colors: parsed.colors,
      };
    }
    default:
      throw new Error(`Unsupported layout type: ${parsed.type}`);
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

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return String(err);
}

/**
 * Handles a single worker request, lazily initializing WASM and returning a
 * response that preserves `request.id` on both success and error.
 */
export async function handleRequest(
  request: WorkerRequest
): Promise<WorkerResponse> {
  const id = request.id;

  try {
    if (request.action === "describe") {
      if (!isFiniteNumber(request.seed)) {
        return { id, action: "error", message: "Seed must be a finite number" };
      }

      await ensureInit();
      const layout = parseLegacyLayout(describe_layout(request.seed));
      return { id, action: "describe", layout };
    }

    if (request.action === "effects") {
      const { size, pixels, fabric, filter, fabricSeed } = request;
      if (
        !size ||
        !isPositiveInt(size.width) ||
        !isPositiveInt(size.height)
      ) {
        return {
          id,
          action: "error",
          message: "Image dimensions must be positive integers",
        };
      }
      if (!(pixels instanceof ArrayBuffer)) {
        return {
          id,
          action: "error",
          message: "Pixels must be an ArrayBuffer",
        };
      }
      const expectedBytes = size.width * size.height * 4;
      if (!Number.isSafeInteger(expectedBytes) || pixels.byteLength !== expectedBytes) {
        return {
          id,
          action: "error",
          message: `Expected ${expectedBytes} RGBA bytes for ${size.width}x${size.height}, got ${pixels.byteLength}`,
        };
      }
      if (typeof fabric !== "boolean") {
        return { id, action: "error", message: "Invalid fabric flag" };
      }
      if (
        filter !== "none" &&
        filter !== "grayscale" &&
        filter !== "invert" &&
        filter !== "vignette"
      ) {
        return { id, action: "error", message: `Unsupported filter: ${String(filter)}` };
      }
      if (
        fabricSeed !== undefined &&
        (!isFiniteNumber(fabricSeed) ||
          !Number.isInteger(fabricSeed) ||
          fabricSeed < 0 ||
          fabricSeed > 0xffff_ffff)
      ) {
        return { id, action: "error", message: "Invalid fabric seed" };
      }

      await ensureInit();
      const result = apply_flag_effects(
        new Uint8Array(pixels),
        size.width,
        size.height,
        fabric,
        filter,
        fabricSeed
      );
      return { id, action: "effects", pixels: toArrayBuffer(result) };
    }

    return {
      id,
      action: "error",
      message: `Unsupported worker action: ${String((request as { action?: unknown }).action)}`,
    };
  } catch (err: unknown) {
    return { id, action: "error", message: formatErrorMessage(err) };
  }
}

if (typeof self !== "undefined" && typeof self.postMessage === "function") {
  self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
    const data = event.data;
    if (!isPlainObject(data) || typeof data.id !== "number") {
      const fallbackId =
        isPlainObject(data) && typeof data.id === "number" ? data.id : -1;
      self.postMessage({
        id: fallbackId,
        action: "error",
        message: "Invalid worker request payload",
      } satisfies WorkerResponse);
      return;
    }

    const response = await handleRequest(data as WorkerRequest);
    if (response.action === "effects") {
      self.postMessage(response, [response.pixels]);
    } else {
      self.postMessage(response);
    }
  };
}
