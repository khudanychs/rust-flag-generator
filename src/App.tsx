import { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";
import { rasterizeFlag, renderFlagSvg, renderLegacyDesign } from "./flags/render.ts";
import type { FlagSize, LegacyLayout } from "./flags/types.ts";

const randomSeed = () => Math.floor(Math.random() * 1_000_000);

type FilterType = "none" | "grayscale" | "invert" | "vignette";

type WorkerRequest =
  | { id: number; action: "describe"; seed: number }
  | {
      id: number;
      action: "effects";
      size: FlagSize;
      pixels: ArrayBuffer;
      fabric: boolean;
      filter: FilterType;
    };

type WorkerResponse =
  | { id: number; action: "describe"; layout: LegacyLayout }
  | { id: number; action: "effects"; pixels: ArrayBuffer }
  | { id: number; action: "error"; message: string };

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

type CompletedResult = {
  seed: number;
  width: number;
  height: number;
  svg: string;
};

type CachedRaster = {
  key: string;
  svg: string;
  pixels: Uint8ClampedArray;
};

function triggerDownload(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<number, PendingRequest>>(new Map());
  const nextReqIdRef = useRef(1);
  const activeGenRef = useRef(0);
  const layoutCacheRef = useRef<Map<number, LegacyLayout>>(new Map());
  const baseRasterCacheRef = useRef<CachedRaster | null>(null);

  const [width, setWidth] = useState(512);
  const [height, setHeight] = useState(512);
  const [seed, setSeed] = useState<number>(() => randomSeed());
  const [filter, setFilter] = useState<FilterType>("none");
  const [enableFabric, setEnableFabric] = useState(false);
  const [completedResult, setCompletedResult] = useState<CompletedResult | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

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
      const message = e.message || "Flag worker encountered an unexpected error";
      disposeWorker(message);
    };
    workerRef.current = worker;
    return worker;
  }, [disposeWorker]);

  const sendWorkerRequest = useCallback(
    (payload: RequestPayload, transfer: Transferable[] = []): Promise<WorkerResponse> => {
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

  useEffect(() => {
    return () => {
      disposeWorker("Flag worker terminated");
    };
  }, [disposeWorker]);

  useEffect(() => {
    const gen = ++activeGenRef.current;
    let cancelled = false;

    const isStale = () => cancelled || activeGenRef.current !== gen;

    setCompletedResult(null);
    setProcessing(true);
    setError(null);

    async function runPipeline() {
      let layout = layoutCacheRef.current.get(seed);
      if (!layout) {
        const descResponse = await sendWorkerRequest({ action: "describe", seed });
        if (isStale()) return;
        if (descResponse.action !== "describe") {
          throw new Error(`Unexpected worker response action: ${descResponse.action}`);
        }
        layout = descResponse.layout;
        layoutCacheRef.current.set(seed, layout);
      }

      const rasterKey = `${seed}:${width}x${height}`;
      let base = baseRasterCacheRef.current;
      if (!base || base.key !== rasterKey) {
        const size: FlagSize = { width, height };
        const design = renderLegacyDesign(layout, size);
        const svg = renderFlagSvg(design);
        const rasterized = await rasterizeFlag(svg, size);
        if (isStale()) return;
        base = {
          key: rasterKey,
          svg,
          pixels: new Uint8ClampedArray(rasterized.data),
        };
        baseRasterCacheRef.current = base;
      }

      // Copy into a dedicated buffer because transferring detaches the underlying ArrayBuffer.
      const pixelCopy = new Uint8ClampedArray(base.pixels);
      const effectsResponse = await sendWorkerRequest(
        {
          action: "effects",
          size: { width, height },
          pixels: pixelCopy.buffer,
          fabric: enableFabric,
          filter,
        },
        [pixelCopy.buffer],
      );
      if (isStale()) return;
      if (effectsResponse.action !== "effects") {
        throw new Error(`Unexpected worker response action: ${effectsResponse.action}`);
      }

      const expectedBytes = width * height * 4;
      if (effectsResponse.pixels.byteLength !== expectedBytes) {
        throw new Error(
          `Worker returned ${effectsResponse.pixels.byteLength} bytes, expected ${expectedBytes}`,
        );
      }

      const canvas = canvasRef.current;
      if (!canvas) {
        throw new Error("Preview canvas is unavailable");
      }
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Failed to obtain 2D canvas context");
      }
      const output = new ImageData(
        new Uint8ClampedArray(effectsResponse.pixels),
        width,
        height,
      );
      ctx.putImageData(output, 0, 0);

      setCompletedResult({ seed, width, height, svg: base.svg });
      setProcessing(false);
    }

    runPipeline().catch((err: unknown) => {
      if (isStale()) return;
      setCompletedResult(null);
      setError(err instanceof Error ? err.message : String(err));
      setProcessing(false);
    });

    return () => {
      cancelled = true;
    };
  }, [seed, width, height, enableFabric, filter, retryToken, sendWorkerRequest]);

  const generate = useCallback(() => {
    setSeed(randomSeed());
  }, []);

  const retry = useCallback(() => {
    setRetryToken((n) => n + 1);
  }, []);

  const canExport = completedResult !== null && !processing && error === null;

  const exportPng = useCallback(() => {
    if (!canExport || !completedResult) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    triggerDownload(canvas.toDataURL("image/png"), `flag-${completedResult.seed}.png`);
  }, [canExport, completedResult]);

  const exportSvg = useCallback(() => {
    if (!canExport || !completedResult) return;
    const blob = new Blob([completedResult.svg], {
      type: "image/svg+xml;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    triggerDownload(url, `flag-${completedResult.seed}-flat.svg`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [canExport, completedResult]);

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
            step={64}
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
            step={64}
            value={height}
            onChange={(e) => setHeight(Number(e.target.value))}
          />
        </label>
        <label>
          Seed: {seed}
          <input
            type="range"
            min={0}
            max={1_000_000}
            step={1}
            value={seed}
            onChange={(e) => setSeed(Number(e.target.value))}
          />
        </label>
        <label>
          Filter:
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as FilterType)}
          >
            <option value="none">None</option>
            <option value="grayscale">Grayscale</option>
            <option value="invert">Invert</option>
            <option value="vignette">Vignette</option>
          </select>
        </label>
        <label className="toggle">
          <input
            type="checkbox"
            checked={enableFabric}
            onChange={(e) => setEnableFabric(e.target.checked)}
          />
          Enable 3D Fabric Effect
        </label>
      </div>
      <div className="actions">
        <button type="button" onClick={generate}>
          {processing ? "Processing…" : "🎲 Generate"}
        </button>
        <button
          type="button"
          onClick={exportPng}
          disabled={!canExport}
          className="export"
        >
          ⬇️ Export PNG
        </button>
        <button
          type="button"
          onClick={exportSvg}
          disabled={!canExport}
          className="export"
        >
          ⬇️ Export SVG (Flat)
        </button>
      </div>
      {error && (
        <div className="error-banner" role="alert">
          <p className="error">{error}</p>
          <button type="button" onClick={retry} className="retry">
            Retry
          </button>
        </div>
      )}
      <canvas ref={canvasRef} className="canvas" />
    </div>
  );
}

export default App;
