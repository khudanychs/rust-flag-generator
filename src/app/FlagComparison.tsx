import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import "./flag-comparison.css";
import {
  COMPARISON_PAIR_COUNT,
  createComparisonStudy,
  exportComparisonStudy,
  getSideMode,
  loadComparisonStudy,
  recordPairVote,
  renderComparisonPairSvgs,
  resolveChosenEdition,
  saveComparisonStudy,
  summarizeComparisonStudy,
  type ComparisonEdition,
  type ComparisonStudy,
  type PairVote,
} from "../flags/preferences/comparison.ts";

type RenderedPairAssets = Readonly<{
  leftUrl: string;
  rightUrl: string;
  leftSvgHash: string;
  rightSvgHash: string;
}>;

const CHOICE_ORDER: readonly PairVote[] = ["left", "right", "neither"];

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function createSvgBlobUrl(svg: string): string {
  return URL.createObjectURL(
    new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
  );
}

function formatEditionLabel(edition: ComparisonEdition): string {
  return edition === "baseline" ? "Original (baseline)" : "New (candidate)";
}

function formatVoteOutcome(
  edition: ComparisonEdition | "neither",
): string {
  if (edition === "neither") return "Neither";
  return formatEditionLabel(edition);
}

function readExplicitStudySeed(): string | null {
  try {
    const param = new URLSearchParams(window.location.search).get("study");
    const trimmed = param?.trim() ?? "";
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

/**
 * Blind 10-pair A/B comparison subpage (/compare).
 *
 * Pre-generates all 10 baseline-vs-candidate v8 flag pairs and hidden randomized
 * side assignments before voting begins, hides edition labels and seeds until all
 * 10 pairs are completed, persists progress separately from Rate Flags, and reveals
 * summary counts, seeds, and JSON export once complete.
 */
export function FlagComparison(): JSX.Element {
  const [study, setStudy] = useState<ComparisonStudy | null>(null);
  const [renderedPairs, setRenderedPairs] = useState<
    Readonly<Record<number, RenderedPairAssets>>
  >({});
  const [pendingChoice, setPendingChoice] = useState<PairVote | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isRenderingPair, setIsRenderingPair] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string>(
    "Preparing 10 blind flag pairs…",
  );

  const mountedRef = useRef(true);
  const initAbortRef = useRef<AbortController | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);
  const activeUrlsRef = useRef<string[]>([]);
  const renderedPairsRef = useRef<Record<number, RenderedPairAssets>>({});
  const lastCommittedCountRef = useRef<number>(-1);
  const studyRef = useRef<ComparisonStudy | null>(null);

  const leftButtonRef = useRef<HTMLButtonElement | null>(null);
  const rightButtonRef = useRef<HTMLButtonElement | null>(null);
  const neitherButtonRef = useRef<HTMLButtonElement | null>(null);
  const pairHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const revealHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const revokeAllUrls = useCallback(() => {
    for (const url of activeUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    activeUrlsRef.current = [];
    renderedPairsRef.current = {};
    setRenderedPairs({});
  }, []);

  const ensurePairRendered = useCallback(
    async (
      targetStudy: ComparisonStudy,
      index: number,
      signal: AbortSignal,
    ): Promise<RenderedPairAssets | null> => {
      const existing = renderedPairsRef.current[index];
      if (existing) return existing;

      const pair = targetStudy.pairs[index];
      if (!pair) return null;

      const rendered = await renderComparisonPairSvgs(pair, {
        size: targetStudy.dimensions,
        signal,
      });
      if (signal.aborted || !mountedRef.current) return null;

      const assets: RenderedPairAssets = {
        leftUrl: createSvgBlobUrl(rendered.leftSvg),
        rightUrl: createSvgBlobUrl(rendered.rightSvg),
        leftSvgHash: rendered.leftSvgHash,
        rightSvgHash: rendered.rightSvgHash,
      };
      activeUrlsRef.current.push(assets.leftUrl, assets.rightUrl);
      renderedPairsRef.current = {
        ...renderedPairsRef.current,
        [index]: assets,
      };
      setRenderedPairs(renderedPairsRef.current);
      return assets;
    },
    [],
  );

  const initializeStudy = useCallback(
    async (options: { forceNew?: boolean } = {}) => {
      initAbortRef.current?.abort();
      renderAbortRef.current?.abort();
      const controller = new AbortController();
      initAbortRef.current = controller;

      revokeAllUrls();
      setPendingChoice(null);
      setLoadError(null);
      setStorageWarning(null);
      setIsInitializing(true);
      setStatusNote(
        options.forceNew
          ? "Creating a fresh set of 10 blind flag pairs…"
          : "Loading blind comparison study…",
      );

      try {
        const explicitSeed = options.forceNew ? null : readExplicitStudySeed();
        const saved = options.forceNew ? null : loadComparisonStudy();

        let nextStudy: ComparisonStudy;
        let restored = false;

        if (saved && (!explicitSeed || saved.studySeed === explicitSeed)) {
          nextStudy = saved;
          restored = true;
        } else {
          nextStudy = await createComparisonStudy(explicitSeed ?? undefined, {
            signal: controller.signal,
          });
          if (controller.signal.aborted || !mountedRef.current) return;

          const savedOk = saveComparisonStudy(nextStudy);
          if (!savedOk) {
            setStorageWarning(
              "Browser storage is unavailable. Progress will not persist across reloads; export JSON when finished.",
            );
          }
        }

        if (controller.signal.aborted || !mountedRef.current) return;

        studyRef.current = nextStudy;
        lastCommittedCountRef.current = nextStudy.votes.length;
        setStudy(nextStudy);
        setIsInitializing(false);

        if (nextStudy.votes.length >= nextStudy.pairs.length) {
          setStatusNote(
            restored
              ? "Restored completed 10-pair comparison results."
              : "All 10 pairs completed. Results revealed.",
          );
        } else {
          setStatusNote(
            restored
              ? `Restored comparison at pair ${nextStudy.votes.length + 1} of ${nextStudy.pairs.length}.`
              : `Pair 1 of ${nextStudy.pairs.length} ready. Choose which flag you would download.`,
          );
        }
      } catch (err: unknown) {
        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          isAbortError(err)
        ) {
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        setLoadError(message);
        setStatusNote(`Could not prepare comparison study: ${message}`);
        setIsInitializing(false);
      }
    },
    [revokeAllUrls],
  );

  useEffect(() => {
    mountedRef.current = true;
    const timer = window.setTimeout(() => {
      if (mountedRef.current) {
        void initializeStudy();
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      mountedRef.current = false;
      initAbortRef.current?.abort();
      renderAbortRef.current?.abort();
      for (const url of activeUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      activeUrlsRef.current = [];
    };
  }, [initializeStudy]);

  const summary = useMemo(
    () => (study ? summarizeComparisonStudy(study) : null),
    [study],
  );

  const currentIndex = study ? study.votes.length : 0;
  const isCompleted = summary?.completed ?? false;

  // Render the active pair immediately (and prefetch the next pair), or render all 10 on reveal.
  useEffect(() => {
    if (!study) return;
    renderAbortRef.current?.abort();
    const controller = new AbortController();
    renderAbortRef.current = controller;

    const run = async () => {
      try {
        if (isCompleted) {
          setIsRenderingPair(true);
          for (let i = 0; i < study.pairs.length; i++) {
            if (controller.signal.aborted || !mountedRef.current) return;
            await ensurePairRendered(study, i, controller.signal);
          }
          if (!controller.signal.aborted && mountedRef.current) {
            setIsRenderingPair(false);
          }
          return;
        }

        if (!renderedPairsRef.current[currentIndex]) {
          setIsRenderingPair(true);
        }
        await ensurePairRendered(study, currentIndex, controller.signal);
        if (controller.signal.aborted || !mountedRef.current) return;
        setIsRenderingPair(false);

        if (currentIndex + 1 < study.pairs.length) {
          await ensurePairRendered(study, currentIndex + 1, controller.signal);
        }
      } catch (err: unknown) {
        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          isAbortError(err)
        ) {
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        setLoadError(message);
        setIsRenderingPair(false);
      }
    };

    void run();

    return () => {
      controller.abort();
    };
  }, [study, currentIndex, isCompleted, ensurePairRendered]);

  const focusChoiceButton = useCallback((choice: PairVote) => {
    if (choice === "left") leftButtonRef.current?.focus();
    else if (choice === "right") rightButtonRef.current?.focus();
    else neitherButtonRef.current?.focus();
  }, []);

  const handleSelectChoice = useCallback(
    (choice: PairVote) => {
      if (!study || isCompleted || isInitializing || isRenderingPair) return;
      setPendingChoice(choice);
      const label =
        choice === "left"
          ? "Left flag"
          : choice === "right"
            ? "Right flag"
            : "Neither flag";
      setStatusNote(
        `Selected ${label} for pair ${study.votes.length + 1} of ${study.pairs.length}. Confirm to continue.`,
      );
    },
    [study, isCompleted, isInitializing, isRenderingPair],
  );

  const handleRadioKeyDown = useCallback(
    (choice: PairVote, e: ReactKeyboardEvent<HTMLButtonElement>) => {
      const idx = CHOICE_ORDER.indexOf(choice);
      if (idx === -1) return;

      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        const next = CHOICE_ORDER[(idx + 1) % CHOICE_ORDER.length];
        handleSelectChoice(next);
        focusChoiceButton(next);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        const prev =
          CHOICE_ORDER[(idx - 1 + CHOICE_ORDER.length) % CHOICE_ORDER.length];
        handleSelectChoice(prev);
        focusChoiceButton(prev);
      }
    },
    [handleSelectChoice, focusChoiceButton],
  );

  // Number-key shortcuts (1 = left, 2 = right, 3 = neither) during active blind voting.
  useEffect(() => {
    if (!study || isCompleted || isInitializing || isRenderingPair) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "1") {
        e.preventDefault();
        handleSelectChoice("left");
        focusChoiceButton("left");
      } else if (e.key === "2") {
        e.preventDefault();
        handleSelectChoice("right");
        focusChoiceButton("right");
      } else if (e.key === "3") {
        e.preventDefault();
        handleSelectChoice("neither");
        focusChoiceButton("neither");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    study,
    isCompleted,
    isInitializing,
    isRenderingPair,
    handleSelectChoice,
    focusChoiceButton,
  ]);

  const handleConfirmChoice = useCallback(() => {
    const activeStudy = studyRef.current;
    if (
      !activeStudy ||
      pendingChoice === null ||
      isInitializing ||
      isRenderingPair
    ) {
      return;
    }

    // Bind to the currently rendered `currentIndex` so two clicks in the same React render tick
    // cannot both commit against the updated ref before `setPendingChoice(null)` flushes.
    if (
      currentIndex >= activeStudy.pairs.length ||
      activeStudy.votes.length !== currentIndex ||
      lastCommittedCountRef.current !== currentIndex
    ) {
      return;
    }

    const updated = recordPairVote(activeStudy, currentIndex, pendingChoice);
    if (updated === activeStudy) return;

    lastCommittedCountRef.current = updated.votes.length;
    studyRef.current = updated;
    setPendingChoice(null);
    setStudy(updated);

    const savedOk = saveComparisonStudy(updated);
    if (!savedOk) {
      setStorageWarning(
        "Browser storage is unavailable. Progress will not persist across reloads; export JSON when finished.",
      );
    }

    if (updated.votes.length >= updated.pairs.length) {
      const nextSummary = summarizeComparisonStudy(updated);
      setStatusNote(
        `All ${updated.pairs.length} pairs completed. Results revealed: ${nextSummary.baseline} original, ${nextSummary.candidate} new, ${nextSummary.neither} neither.`,
      );
      window.requestAnimationFrame(() => {
        revealHeadingRef.current?.focus();
      });
    } else {
      setStatusNote(
        `Saved choice for pair ${currentIndex + 1} of ${updated.pairs.length}. Now viewing pair ${updated.votes.length + 1} of ${updated.pairs.length}.`,
      );
      window.requestAnimationFrame(() => {
        pairHeadingRef.current?.focus();
      });
    }
  }, [currentIndex, pendingChoice, isInitializing, isRenderingPair]);

  const handleExportJson = useCallback(() => {
    if (!study || !isCompleted) return;
    const hashes = study.pairs.map((_, index) => {
      const assets = renderedPairsRef.current[index];
      return assets
        ? { leftSvgHash: assets.leftSvgHash, rightSvgHash: assets.rightSvgHash }
        : { leftSvgHash: "", rightSvgHash: "" };
    });
    const allHashed = hashes.every(
      (h) => h.leftSvgHash.length > 0 && h.rightSvgHash.length > 0,
    );
    const blob = exportComparisonStudy(study, allHashed ? hashes : undefined);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `flag-comparison-${study.studySeed}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusNote("Downloaded comparison results JSON.");
  }, [study, isCompleted]);

  const handleStartNewStudy = useCallback(() => {
    if (window.location.search.includes("study=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    void initializeStudy({ forceNew: true });
  }, [initializeStudy]);

  const totalPairs = study?.pairs.length ?? COMPARISON_PAIR_COUNT;
  const completedVotes = study?.votes.length ?? 0;
  const currentAssets = renderedPairs[currentIndex];

  return (
    <main className="flag-comparison" aria-label="Blind flag comparison">
      <a className="flag-comparison-nav" href="/">
        ← Flag Generator
      </a>

      <header className="flag-comparison-header">
        <div className="flag-comparison-heading-group">
          <h1>Blind Flag Comparison</h1>
          <p className="flag-comparison-prompt">
            {isCompleted
              ? "All 10 blind pairs are complete. Review the revealed editions and seeds below."
              : "Choose which flag you would download, or choose neither. Editions and seeds stay hidden until all 10 pairs are done."}
          </p>
        </div>

        <div className="flag-comparison-progress">
          <div className="flag-comparison-progress-meta">
            <span>
              {isCompleted ? (
                <strong>Completed ({totalPairs} / {totalPairs})</strong>
              ) : (
                <>
                  Pair{" "}
                  <strong>
                    {Math.min(completedVotes + 1, totalPairs)} / {totalPairs}
                  </strong>
                </>
              )}
            </span>
            <span>{completedVotes} voted</span>
          </div>
          <progress
            className="flag-comparison-progress-bar"
            value={completedVotes}
            max={totalPairs}
            aria-label="Blind comparison progress"
          />
        </div>
      </header>

      <p
        className="flag-comparison-status"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {statusNote}
      </p>

      {storageWarning && (
        <div className="flag-comparison-alert" role="alert">
          <span>{storageWarning}</span>
        </div>
      )}

      {loadError && (
        <div className="flag-comparison-alert" role="alert">
          <span>{loadError}</span>
          <button
            type="button"
            className="flag-comparison-restart"
            onClick={() => void initializeStudy()}
          >
            Retry
          </button>
        </div>
      )}

      {!isCompleted && (
        <section
          className="flag-comparison-surface"
          aria-label={
            study
              ? `Pair ${currentIndex + 1} of ${totalPairs}`
              : "Loading comparison pair"
          }
          aria-busy={isInitializing || isRenderingPair}
        >
          <h2
            ref={pairHeadingRef}
            tabIndex={-1}
            className="flag-comparison-pair-heading"
          >
            <span>
              {study
                ? `Pair ${currentIndex + 1} of ${totalPairs}: Which flag would you download?`
                : "Preparing blind pairs…"}
            </span>
            <span className="flag-comparison-shortcut-hint">
              Keys: 1 Left · 2 Right · 3 Neither
            </span>
          </h2>

          <div
            className="flag-comparison-choices"
            role="radiogroup"
            aria-label="Choose which flag you would download"
          >
            <div className="flag-comparison-pair">
              {isInitializing || isRenderingPair || !currentAssets ? (
                <>
                  <div className="flag-comparison-placeholder">Loading left flag…</div>
                  <div className="flag-comparison-placeholder">Loading right flag…</div>
                </>
              ) : (
                <>
                  <button
                    ref={leftButtonRef}
                    type="button"
                    role="radio"
                    className="flag-comparison-card"
                    aria-checked={pendingChoice === "left"}
                    aria-label={`Left flag, pair ${currentIndex + 1} of ${totalPairs}`}
                    tabIndex={pendingChoice === null || pendingChoice === "left" ? 0 : -1}
                    onClick={() => handleSelectChoice("left")}
                    onKeyDown={(e) => handleRadioKeyDown("left", e)}
                  >
                    <span className="flag-comparison-media">
                      <img
                        className="flag-comparison-image"
                        src={currentAssets.leftUrl}
                        width={768}
                        height={512}
                        alt={`Left flag option for pair ${currentIndex + 1}`}
                        decoding="async"
                      />
                    </span>
                    <span className="flag-comparison-card-footer">
                      <span>Left flag</span>
                      <span
                        className="flag-comparison-radio-dot"
                        aria-hidden="true"
                      >
                        {pendingChoice === "left" ? "✓" : ""}
                      </span>
                    </span>
                  </button>

                  <button
                    ref={rightButtonRef}
                    type="button"
                    role="radio"
                    className="flag-comparison-card"
                    aria-checked={pendingChoice === "right"}
                    aria-label={`Right flag, pair ${currentIndex + 1} of ${totalPairs}`}
                    tabIndex={pendingChoice === "right" ? 0 : -1}
                    onClick={() => handleSelectChoice("right")}
                    onKeyDown={(e) => handleRadioKeyDown("right", e)}
                  >
                    <span className="flag-comparison-media">
                      <img
                        className="flag-comparison-image"
                        src={currentAssets.rightUrl}
                        width={768}
                        height={512}
                        alt={`Right flag option for pair ${currentIndex + 1}`}
                        decoding="async"
                      />
                    </span>
                    <span className="flag-comparison-card-footer">
                      <span>Right flag</span>
                      <span
                        className="flag-comparison-radio-dot"
                        aria-hidden="true"
                      >
                        {pendingChoice === "right" ? "✓" : ""}
                      </span>
                    </span>
                  </button>
                </>
              )}
            </div>

            <div className="flag-comparison-actions">
              <button
                ref={neitherButtonRef}
                type="button"
                role="radio"
                className="flag-comparison-neither"
                aria-checked={pendingChoice === "neither"}
                tabIndex={pendingChoice === "neither" ? 0 : -1}
                disabled={isInitializing || isRenderingPair || !currentAssets}
                onClick={() => handleSelectChoice("neither")}
                onKeyDown={(e) => handleRadioKeyDown("neither", e)}
              >
                <span
                  className="flag-comparison-radio-dot"
                  aria-hidden="true"
                >
                  {pendingChoice === "neither" ? "✓" : ""}
                </span>
                <span>Neither flag</span>
              </button>

              <button
                type="button"
                className="flag-comparison-confirm"
                disabled={
                  pendingChoice === null ||
                  isInitializing ||
                  isRenderingPair ||
                  !currentAssets
                }
                onClick={handleConfirmChoice}
              >
                {currentIndex + 1 === totalPairs
                  ? "Finish & reveal"
                  : "Confirm choice"}
              </button>
            </div>
          </div>
        </section>
      )}

      {isCompleted && study && summary && (
        <section
          className="flag-comparison-reveal"
          aria-label="Blind comparison results"
        >
          <div className="flag-comparison-summary-panel">
            <div className="flag-comparison-summary-header">
              <h2 ref={revealHeadingRef} tabIndex={-1}>
                Comparison Results
              </h2>
              <span className="flag-comparison-study-meta">
                Study seed: <code>{study.studySeed}</code> ·{" "}
                {study.dimensions.width}×{study.dimensions.height} flat SVG ·{" "}
                {study.generatorRevision}
              </span>
            </div>

            <div className="flag-comparison-metrics">
              <div className="flag-comparison-metric" data-metric="baseline">
                <span className="flag-comparison-metric-label">
                  Original (baseline)
                </span>
                <span className="flag-comparison-metric-value">
                  {summary.baseline}
                </span>
                <span className="flag-comparison-metric-sub">
                  of {summary.total} pairs
                </span>
              </div>

              <div className="flag-comparison-metric" data-metric="candidate">
                <span className="flag-comparison-metric-label">
                  New (candidate)
                </span>
                <span className="flag-comparison-metric-value">
                  {summary.candidate}
                </span>
                <span className="flag-comparison-metric-sub">
                  of {summary.total} pairs
                </span>
              </div>

              <div className="flag-comparison-metric" data-metric="neither">
                <span className="flag-comparison-metric-label">Neither</span>
                <span className="flag-comparison-metric-value">
                  {summary.neither}
                </span>
                <span className="flag-comparison-metric-sub">
                  of {summary.total} pairs
                </span>
              </div>
            </div>

            <div className="flag-comparison-reveal-actions">
              <button
                type="button"
                className="flag-comparison-export"
                onClick={handleExportJson}
              >
                Export JSON
              </button>
              <button
                type="button"
                className="flag-comparison-restart"
                onClick={handleStartNewStudy}
              >
                Start new comparison
              </button>
            </div>
          </div>

          <ol className="flag-comparison-reveal-list">
            {study.pairs.map((pair, index) => {
              const vote = study.votes[index];
              const chosenEdition = resolveChosenEdition(pair, vote);
              const leftMode = getSideMode(pair, "left");
              const rightMode = getSideMode(pair, "right");
              const assets = renderedPairs[index];

              return (
                <li
                  key={`${pair.left.value}-${pair.right.value}`}
                  className="flag-comparison-reveal-item"
                >
                  <div className="flag-comparison-reveal-item-header">
                    <h3>Pair {index + 1}</h3>
                    <span className="flag-comparison-vote-pill">
                      You chose: {formatVoteOutcome(chosenEdition)}
                    </span>
                  </div>

                  <div className="flag-comparison-reveal-pair">
                    <div
                      className={`flag-comparison-reveal-card${
                        vote === "left"
                          ? " flag-comparison-reveal-card--picked"
                          : ""
                      }`}
                    >
                      <div className="flag-comparison-reveal-badges">
                        <span
                          className={`flag-comparison-edition-badge flag-comparison-edition-badge--${leftMode}`}
                        >
                          Left · {formatEditionLabel(leftMode)}
                        </span>
                        {vote === "left" && (
                          <span className="flag-comparison-picked-tag">
                            ✓ Picked
                          </span>
                        )}
                      </div>
                      <span className="flag-comparison-media">
                        {assets ? (
                          <img
                            className="flag-comparison-image"
                            src={assets.leftUrl}
                            width={768}
                            height={512}
                            alt={`Pair ${index + 1} left flag (${leftMode})`}
                            decoding="async"
                          />
                        ) : (
                          <span className="flag-comparison-placeholder">
                            Rendering…
                          </span>
                        )}
                      </span>
                      <code className="flag-comparison-seed">
                        {pair.left.value}
                      </code>
                    </div>

                    <div
                      className={`flag-comparison-reveal-card${
                        vote === "right"
                          ? " flag-comparison-reveal-card--picked"
                          : ""
                      }`}
                    >
                      <div className="flag-comparison-reveal-badges">
                        <span
                          className={`flag-comparison-edition-badge flag-comparison-edition-badge--${rightMode}`}
                        >
                          Right · {formatEditionLabel(rightMode)}
                        </span>
                        {vote === "right" && (
                          <span className="flag-comparison-picked-tag">
                            ✓ Picked
                          </span>
                        )}
                      </div>
                      <span className="flag-comparison-media">
                        {assets ? (
                          <img
                            className="flag-comparison-image"
                            src={assets.rightUrl}
                            width={768}
                            height={512}
                            alt={`Pair ${index + 1} right flag (${rightMode})`}
                            decoding="async"
                          />
                        ) : (
                          <span className="flag-comparison-placeholder">
                            Rendering…
                          </span>
                        )}
                      </span>
                      <code className="flag-comparison-seed">
                        {pair.right.value}
                      </code>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}
    </main>
  );
}
