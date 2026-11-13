import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import "./App.css";
import { generateFlag } from "./flags/generate.ts";
import { rasterizeFlag, renderFlagSvg, renderLegacyDesign } from "./flags/render.ts";
import { createRandomSeed, parseSeed, type Seed } from "./flags/seed.ts";
import { flagSymbols } from "./flags/symbols.ts";
import type { FlagSize, LegacyLayout } from "./flags/types.ts";
import type { WorkerRequest, WorkerResponse } from "./workers/flag.worker.ts";

type FilterType = "none" | "grayscale" | "invert" | "vignette";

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

type AppliedSeed = {
  seed: Seed;
  label: string;
  seq: number;
};

type CompletedResult = {
  key: string;
  seedLabel: string;
  width: number;
  height: number;
  svg: string;
};

type CachedRaster = {
  key: string;
  svg: string;
  pixels: Uint8ClampedArray;
};

function createInitialSeedState(): { text: string; applied: AppliedSeed } {
  const text = createRandomSeed();
  const parsed = parseSeed(text);
  if (!parsed.ok) {
    throw new Error(`Invalid generated random seed: ${parsed.error}`);
  }
  return {
    text,
    applied: { seed: parsed.seed, label: text, seq: 0 },
  };
}

function safeSeedFilenamePart(label: string): string {
  const cleaned = label.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  return (cleaned || "flag").slice(0, 64);
}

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
  const v1LayoutCacheRef = useRef<Map<number, LegacyLayout>>(new Map());
  const baseRasterCacheRef = useRef<CachedRaster | null>(null);

  const [initialSeedState] = useState(createInitialSeedState);
  const [width, setWidth] = useState(768);
  const [height, setHeight] = useState(512);
  const [seedText, setSeedText] = useState<string>(initialSeedState.text);
  const [appliedSeed, setAppliedSeed] = useState<AppliedSeed>(initialSeedState.applied);
  const [seedError, setSeedError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterType>("none");
  const [enableFabric, setEnableFabric] = useState(false);
  const [completedResult, setCompletedResult] = useState<CompletedResult | null>(null);
  const [pipelineError, setPipelineError] = useState<{ key: string; message: string } | null>(
    null,
  );
  const [retryToken, setRetryToken] = useState(0);

  const seedKey =
    appliedSeed.seed.version === "v1"
      ? `v1:${appliedSeed.seed.value}`
      : `v2:${appliedSeed.seed.value}`;
  const currentKey = `${seedKey}|${width}x${height}|${enableFabric ? 1 : 0}|${filter}|${appliedSeed.seq}|${retryToken}`;

  const activePipelineError =
    pipelineError !== null && pipelineError.key === currentKey ? pipelineError.message : null;
  const error = seedError ?? activePipelineError;
  const isCurrentCompleted =
    seedError === null &&
    completedResult !== null &&
    completedResult.key === currentKey &&
    activePipelineError === null;
  const processing =
    seedError === null && !isCurrentCompleted && activePipelineError === null;
  const canExport = isCurrentCompleted;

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
    const targetSeed = appliedSeed.seed;
    const targetLabel = appliedSeed.label;

    async function runPipeline() {
      const size: FlagSize = { width, height };
      const rasterKey = `${seedKey}:${width}x${height}`;
      let base = baseRasterCacheRef.current;

      if (!base || base.key !== rasterKey) {
        let svg: string;
        if (targetSeed.version === "v1") {
          let layout = v1LayoutCacheRef.current.get(targetSeed.value);
          if (!layout) {
            const descResponse = await sendWorkerRequest({
              action: "describe",
              seed: targetSeed.value,
            });
            if (isStale()) return;
            if (descResponse.action !== "describe") {
              throw new Error(`Unexpected worker response action: ${descResponse.action}`);
            }
            layout = descResponse.layout;
            v1LayoutCacheRef.current.set(targetSeed.value, layout);
          }
          const design = renderLegacyDesign(layout, size);
          svg = renderFlagSvg(design);
        } else {
          const design = await generateFlag(targetSeed, size);
          if (isStale()) return;
          svg = renderFlagSvg(design, flagSymbols);
        }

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
          size,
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

      setPipelineError(null);
      setCompletedResult({
        key: currentKey,
        seedLabel: targetLabel,
        width,
        height,
        svg: base.svg,
      });
    }

    runPipeline().catch((err: unknown) => {
      if (isStale()) return;
      setPipelineError({
        key: currentKey,
        message: err instanceof Error ? err.message : String(err),
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    currentKey,
    seedKey,
    appliedSeed,
    width,
    height,
    enableFabric,
    filter,
    sendWorkerRequest,
  ]);

  const applySeedString = useCallback((rawInput: string) => {
    const parsed = parseSeed(rawInput);
    if (!parsed.ok) {
      setSeedError(parsed.error);
      return;
    }
    setSeedError(null);
    const label =
      parsed.seed.version === "v1" ? String(parsed.seed.value) : parsed.seed.value;
    setAppliedSeed((prev) => ({
      seed: parsed.seed,
      label,
      seq: prev.seq + 1,
    }));
  }, []);

  const handleSeedSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      applySeedString(seedText);
    },
    [applySeedString, seedText],
  );

  const generate = useCallback(() => {
    const next = createRandomSeed();
    setSeedText(next);
    applySeedString(next);
  }, [applySeedString]);

  const retry = useCallback(() => {
    if (seedError !== null) {
      applySeedString(seedText);
      return;
    }
    setPipelineError(null);
    setRetryToken((n) => n + 1);
  }, [seedError, applySeedString, seedText]);

  const exportPng = useCallback(() => {
    if (!canExport || !completedResult) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const slug = safeSeedFilenamePart(completedResult.seedLabel);
    triggerDownload(canvas.toDataURL("image/png"), `flag-${slug}.png`);
  }, [canExport, completedResult]);

  const exportSvg = useCallback(() => {
    if (!canExport || !completedResult) return;
    const blob = new Blob([completedResult.svg], {
      type: "image/svg+xml;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const slug = safeSeedFilenamePart(completedResult.seedLabel);
    triggerDownload(url, `flag-${slug}-flat.svg`);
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
        <form className="seed-form" onSubmit={handleSeedSubmit}>
          <label htmlFor="seed-input">Seed ({appliedSeed.seed.version})</label>
          <div className="seed-row">
            <input
              id="seed-input"
              type="text"
              value={seedText}
              onChange={(e) => setSeedText(e.target.value)}
              placeholder="e.g. v2:42, Czechia, or 0..1000000"
            />
            <button type="submit" className="apply">
              Apply
            </button>
          </div>
        </form>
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
