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
import "./app/gallery.css";
import { FlagControls } from "./app/FlagControls.tsx";
import { requestRandomFlagSeed } from "./app/flag-api.ts";
import { isLocalToolsEnabled } from "./app/local-tools.ts";
import type { FilterType, FlagEffects } from "./app/raster.ts";
import { useFlagBatch } from "./app/useFlagBatch.ts";
import { useFlagExport } from "./app/useFlagExport.ts";
import { useFlagPreviews } from "./app/useFlagPreviews.ts";
import { useFlagWorker } from "./app/useFlagWorker.ts";
import { FlagGallery } from "./FlagGallery.tsx";
import { parseBatchCount } from "./flags/batch-count.ts";
import { parseSeed, type Seed } from "./flags/seed.ts";
import type { FlagSize } from "./flags/types.ts";

const MAX_RECENT_SEEDS = 32;

type AppliedBatch = {
  rootSeed: Seed;
  seedLabel: string;
  count: number;
  seq: number;
};

export function App({ initialSeed }: { initialSeed: Seed }): JSX.Element {
  const showLocalTools = import.meta.env.DEV && isLocalToolsEnabled();

  const [width, setWidth] = useState(768);
  const [height, setHeight] = useState(512);
  const [seedText, setSeedText] = useState<string>(initialSeed.value);
  const [countText, setCountText] = useState<string>("1");
  const [appliedBatch, setAppliedBatch] = useState<AppliedBatch>({
    rootSeed: initialSeed,
    seedLabel: initialSeed.value,
    count: 1,
    seq: 0,
  });
  const [inputError, setInputError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterType>("none");
  const [enableFabric, setEnableFabric] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [previewToken, setPreviewToken] = useState(0);
  const [isSelectingSeed, setIsSelectingSeed] = useState(false);

  const recentSeedsRef = useRef<string[]>([]);
  const recordedBatchRef = useRef<{ batchKey: string; count: number }>({
    batchKey: "",
    count: 0,
  });
  const lastRecordedSeedLabelRef = useRef<string | null>(null);
  const generateAbortRef = useRef<AbortController | null>(null);
  const generateRequestIdRef = useRef(0);

  const baseSize = useMemo<FlagSize>(() => ({ width, height }), [width, height]);
  const effects = useMemo<FlagEffects>(
    () => ({ fabric: enableFabric, filter }),
    [enableFabric, filter],
  );

  const { applyEffects } = useFlagWorker();

  const batch = useFlagBatch({
    rootSeed: appliedBatch.rootSeed,
    count: appliedBatch.count,
    size: baseSize,
    seq: appliedBatch.seq,
    retryToken,
  });

  useEffect(() => {
    return () => {
      generateRequestIdRef.current += 1;
      generateAbortRef.current?.abort();
      generateAbortRef.current = null;
    };
  }, []);

  // Track recent displayed seeds in session memory so server-side random selection keeps variety.
  useEffect(() => {
    if (recordedBatchRef.current.batchKey !== batch.batchKey) {
      recordedBatchRef.current = { batchKey: batch.batchKey, count: 0 };
    }
    const startIndex = recordedBatchRef.current.count;
    if (startIndex >= batch.flags.length) {
      return;
    }

    const recent = recentSeedsRef.current;
    for (let i = startIndex; i < batch.flags.length; i++) {
      const flag = batch.flags[i];
      if (!flag) continue;
      if (flag.seedLabel === lastRecordedSeedLabelRef.current) continue;
      recent.push(flag.seedLabel);
      lastRecordedSeedLabelRef.current = flag.seedLabel;
    }
    if (recent.length > MAX_RECENT_SEEDS) {
      recent.splice(0, recent.length - MAX_RECENT_SEEDS);
    }
    recordedBatchRef.current.count = batch.flags.length;
  }, [batch.batchKey, batch.flags]);

  const { previewKey, cards, retryCard } = useFlagPreviews({
    batchKey: batch.batchKey,
    flags: batch.flags,
    size: baseSize,
    effects,
    previewToken,
    applyEffects,
  });

  const { exportError, clearExportError, exportPng, exportSvg } =
    useFlagExport({
      batchKey: batch.batchKey,
      previewKey,
      size: baseSize,
      effects,
      applyEffects,
    });

  const cancelPendingGenerate = useCallback(() => {
    generateRequestIdRef.current += 1;
    if (generateAbortRef.current) {
      generateAbortRef.current.abort();
      generateAbortRef.current = null;
    }
    setIsSelectingSeed(false);
  }, []);

  const applyBatchInputs = useCallback(
    (rawSeed: string, rawCount: string) => {
      cancelPendingGenerate();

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
      clearExportError();
      setAppliedBatch((prev) => ({
        rootSeed: parsedSeed.seed,
        seedLabel: parsedSeed.seed.value,
        count: parsedCount.count,
        seq: prev.seq + 1,
      }));
    },
    [cancelPendingGenerate, clearExportError],
  );

  const handleBatchSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      applyBatchInputs(seedText, countText);
    },
    [applyBatchInputs, seedText, countText],
  );

  const handleGenerate = useCallback(() => {
    cancelPendingGenerate();

    const parsedCount = parseBatchCount(countText);
    if (!parsedCount.ok) {
      setInputError(parsedCount.error);
      return;
    }

    const controller = new AbortController();
    generateAbortRef.current = controller;
    const requestId = generateRequestIdRef.current;
    const recentSnapshot = recentSeedsRef.current.slice(-MAX_RECENT_SEEDS);

    setIsSelectingSeed(true);
    setInputError(null);
    clearExportError();

    void requestRandomFlagSeed(recentSnapshot, controller.signal)
      .then((selectedSeed) => {
        if (
          controller.signal.aborted ||
          generateRequestIdRef.current !== requestId
        ) {
          return;
        }
        generateAbortRef.current = null;
        setIsSelectingSeed(false);
        setSeedText(selectedSeed.value);
        setAppliedBatch((prev) => ({
          rootSeed: selectedSeed,
          seedLabel: selectedSeed.value,
          count: parsedCount.count,
          seq: prev.seq + 1,
        }));
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          generateRequestIdRef.current !== requestId ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        generateAbortRef.current = null;
        setIsSelectingSeed(false);
        const message = err instanceof Error ? err.message : String(err);
        setInputError(message);
      });
  }, [cancelPendingGenerate, countText, clearExportError]);

  const handleRetryBanner = useCallback(() => {
    if (inputError !== null) {
      applyBatchInputs(seedText, countText);
      return;
    }
    clearExportError();
    setRetryToken((n) => n + 1);
  }, [inputError, applyBatchInputs, seedText, countText, clearExportError]);

  const handleFilterChange = useCallback((nextFilter: FilterType) => {
    setFilter(nextFilter);
    setPreviewToken((n) => n + 1);
  }, []);

  const handleEnableFabricChange = useCallback((nextFabric: boolean) => {
    setEnableFabric(nextFabric);
    setPreviewToken((n) => n + 1);
  }, []);

  const hasPendingCards = cards.some((card) => card.status === "pending");
  const hasCardErrors = cards.some((card) => card.status === "error");
  const isBatchPending = isSelectingSeed || !batch.done || hasPendingCards;
  const bannerError = inputError ?? batch.error ?? exportError;

  const statusMessage = useMemo(() => {
    if (inputError) return inputError;
    if (exportError) return `Export error: ${exportError}`;
    if (isSelectingSeed) {
      return "Selecting distinct flag…";
    }
    if (batch.error) {
      return `Batch stopped after ${batch.flags.length} of ${appliedBatch.count}: ${batch.error}`;
    }
    if (!batch.done) {
      return `Generating batch (${batch.flags.length}/${appliedBatch.count})…`;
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
    isSelectingSeed,
    batch.error,
    batch.flags.length,
    batch.done,
    appliedBatch.count,
    appliedBatch.seedLabel,
    hasPendingCards,
    hasCardErrors,
    cards,
  ]);

  return (
    <div className="app">
      <header className="app-header">
        <h1>Flag Generator</h1>
        <nav className="app-header-actions" aria-label="Secondary pages">
          {showLocalTools && (
            <>
              <a className="symbol-nav" href="/symbols">
                Symbols
              </a>
              <a className="symbol-nav" href="/rate">
                Rate Flags
              </a>
            </>
          )}
          <a className="symbol-nav symbol-nav--pill" href="/compare">
            Flag Duel
          </a>
        </nav>
      </header>

      <FlagControls
        width={width}
        height={height}
        seedText={seedText}
        seedVersion={appliedBatch.rootSeed.version}
        countText={countText}
        filter={filter}
        enableFabric={enableFabric}
        isBatchPending={isBatchPending}
        onWidthChange={setWidth}
        onHeightChange={setHeight}
        onSeedTextChange={setSeedText}
        onCountTextChange={setCountText}
        onFilterChange={handleFilterChange}
        onEnableFabricChange={handleEnableFabricChange}
        onSubmit={handleBatchSubmit}
        onGenerate={handleGenerate}
      />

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
        appliedCount={appliedBatch.count}
        pending={isBatchPending}
        baseSize={baseSize}
        onPng={exportPng}
        onSvg={exportSvg}
        onRetry={retryCard}
      />
    </div>
  );
}

export default App;
