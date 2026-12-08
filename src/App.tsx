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
import "./app/flag-review.css";
import { FlagControls } from "./app/FlagControls.tsx";
import { FlagReview } from "./app/FlagReview.tsx";
import {
  loadPreferenceRankingEnabled,
  savePreferenceRankingEnabled,
  selectRandomV4Seed,
} from "./app/random-v4.ts";
import type { FilterType, FlagEffects } from "./app/raster.ts";
import { loadReviewSession } from "./app/review-store.ts";
import { useFlagBatch } from "./app/useFlagBatch.ts";
import { useFlagExport } from "./app/useFlagExport.ts";
import { useFlagPreviews } from "./app/useFlagPreviews.ts";
import { useFlagWorker } from "./app/useFlagWorker.ts";
import { FlagGallery } from "./FlagGallery.tsx";
import { parseBatchCount } from "./flags/batch.ts";
import {
  isExperimentalPreferenceResult,
  type PreferenceResult,
} from "./flags/preferences/ranking.ts";
import { fitReviewProgress } from "./flags/preferences/review.ts";
import { parseSeed, type ModernSeed, type Seed } from "./flags/seed.ts";
import type { FlagSize } from "./flags/types.ts";
import type { V4VisualSignature } from "./flags/v4/quality.ts";

const MAX_RECENT_V4_SIGNATURES = 64;

type AppliedBatch = {
  rootSeed: Seed;
  seedLabel: string;
  count: number;
  seq: number;
};

export function App({ initialSeed }: { initialSeed: ModernSeed }): JSX.Element {
  const [width, setWidth] = useState(768);
  const [height, setHeight] = useState(512);
  const [seedText, setSeedText] = useState<string>(initialSeed.value);
  const [countText, setCountText] = useState<string>("1");
  const [appliedBatch, setAppliedBatch] = useState<AppliedBatch>({
    rootSeed: initialSeed, seedLabel: initialSeed.value, count: 1, seq: 0,
  });
  const [inputError, setInputError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterType>("none");
  const [enableFabric, setEnableFabric] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [previewToken, setPreviewToken] = useState(0);
  const [isSelectingSeed, setIsSelectingSeed] = useState(false);
  const [mode, setMode] = useState<"generator" | "review">("generator");
  const [preferenceResult, setPreferenceResult] =
    useState<PreferenceResult | null>(null);
  const [rankingOverride, setRankingOverride] = useState<boolean | null>(null);
  const rankingEnabled = rankingOverride ?? loadPreferenceRankingEnabled(
    preferenceResult !== null && !isExperimentalPreferenceResult(preferenceResult),
  );

  const recentV4SignaturesRef = useRef<V4VisualSignature[]>([]);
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

  const { describeLegacy, applyEffects } = useFlagWorker();

  const batch = useFlagBatch({
    rootSeed: appliedBatch.rootSeed,
    count: appliedBatch.count,
    size: baseSize,
    seq: appliedBatch.seq,
    retryToken,
    describeLegacy,
  });

  useEffect(() => {
    let cancelled = false;
    void loadReviewSession()
      .then((session) => {
        if (cancelled) return;
        setPreferenceResult(fitReviewProgress(session));
      })
      .catch(() => {
        // Ignore IndexedDB unavailability on startup; generator works without a profile.
      });

    return () => {
      cancelled = true;
      generateRequestIdRef.current += 1;
      generateAbortRef.current?.abort();
      generateAbortRef.current = null;
    };
  }, []);

  // Track up to the last 64 displayed visual signatures in session memory for random Generate diversity.
  useEffect(() => {
    if (recordedBatchRef.current.batchKey !== batch.batchKey) {
      recordedBatchRef.current = { batchKey: batch.batchKey, count: 0 };
    }
    const startIndex = recordedBatchRef.current.count;
    if (startIndex >= batch.flags.length) {
      return;
    }

    const recent = recentV4SignaturesRef.current;
    for (let i = startIndex; i < batch.flags.length; i++) {
      const flag = batch.flags[i];
      if (!flag?.visualSignature) continue;
      if (flag.seedLabel === lastRecordedSeedLabelRef.current) continue;
      recent.push(flag.visualSignature);
      lastRecordedSeedLabelRef.current = flag.seedLabel;
    }
    if (recent.length > MAX_RECENT_V4_SIGNATURES) {
      recent.splice(0, recent.length - MAX_RECENT_V4_SIGNATURES);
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
    const recentSnapshot = recentV4SignaturesRef.current.slice(
      -MAX_RECENT_V4_SIGNATURES,
    );

    setIsSelectingSeed(true);
    setInputError(null);
    clearExportError();

    const activeProfile =
      rankingEnabled && preferenceResult?.profile
        ? preferenceResult.profile
        : undefined;

    void selectRandomV4Seed(recentSnapshot, controller.signal, activeProfile)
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
  }, [
    cancelPendingGenerate,
    countText,
    clearExportError,
    rankingEnabled,
    preferenceResult,
  ]);

  const handleToggleRanking = useCallback(() => {
    const next = !rankingEnabled;
    savePreferenceRankingEnabled(next);
    setRankingOverride(next);
  }, [rankingEnabled]);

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
        <div className="app-header-actions">
          <a className="symbol-nav" href="/symbols">Symbols</a>
          <a className="symbol-nav" href="/compare">Compare</a>
          {mode === "generator" && preferenceResult?.profile && (
            <button
              type="button"
              className="pref-mode-toggle"
              aria-pressed={rankingEnabled}
              onClick={handleToggleRanking}
            >
              {rankingEnabled ? "Recommended: On" : "Recommended: Off"}
            </button>
          )}
          <button
            type="button"
            className="mode-switch"
            onClick={() => {
              if (mode === "generator") {
                cancelPendingGenerate();
                setMode("review");
              } else {
                setMode("generator");
              }
            }}
          >
            {mode === "generator" ? "Rate Flags" : "Back to Generator"}
          </button>
        </div>
      </header>

      {mode === "review" ? (
        <FlagReview
          onBack={() => setMode("generator")}
          onProfileChange={setPreferenceResult}
          rankingEnabled={rankingEnabled}
          onToggleRanking={handleToggleRanking}
        />
      ) : (
        <>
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
        </>
      )}
    </div>
  );
}

export default App;
