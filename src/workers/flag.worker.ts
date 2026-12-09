/// <reference lib="webworker" />

import init, { apply_flag_effects } from "../pkg/flag_processor.js";

// Re-declare `self` so `postMessage` resolves to the worker overload
// (the app tsconfig only ships the DOM lib by default, which would
// otherwise type `self` as `Window`).
declare const self: DedicatedWorkerGlobalScope;

export type FlagSize = Readonly<{ width: number; height: number }>;

export type WorkerRequest = {
  id: number;
  action: "effects";
  size: FlagSize;
  pixels: ArrayBuffer;
  fabric: boolean;
  filter: "none" | "grayscale" | "invert" | "vignette";
  fabricSeed?: number;
};

export type WorkerResponse =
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
