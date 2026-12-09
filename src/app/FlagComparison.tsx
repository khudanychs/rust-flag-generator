import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
} from "react";
import "./flag-comparison.css";
import {
  buildDuelTelemetryPayload,
  createInitialDuelState,
  DUEL_PAIR_COUNT,
  loadDuelState,
  recordDuelVote,
  saveDuelState,
  undoLastDuelVote,
  type PersistedDuelState,
} from "./duel-store.ts";
import {
  requestComparisonDuel,
  submitComparisonTelemetry,
  type DuelGamePayload,
  type DuelVote,
} from "./flag-api.ts";

type RenderedPairUrls = Readonly<{
  leftUrl: string;
  rightUrl: string;
}>;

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

function readExplicitStudySeed(): string | null {
  try {
    const param = new URLSearchParams(window.location.search).get("study");
    const trimmed = param?.trim() ?? "";
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

function generatorUrlForSeed(seed: string): string {
  return `/?seed=${encodeURIComponent(seed)}`;
}

/**
 * 10-round Flag Duel subpage (/compare):
 * - Fetches 10 pairs of v1 flags upfront from the server API for instant 0ms round transitions.
 * - Borderless 1-click voting with a sleek centered Neither pill, Undo, and desktop-only keyboard badges.
 * - Submits anonymous telemetry once on round-10 completion and displays winning flags with Generator links.
 */
export function FlagComparison(): JSX.Element {
  const [game, setGame] = useState<DuelGamePayload | null>(null);
  const [duelState, setDuelState] = useState<PersistedDuelState | null>(null);
  const [pairUrls, setPairUrls] = useState<readonly RenderedPairUrls[]>([]);
  const [isInitializing, setIsInitializing] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [telemetryFailed, setTelemetryFailed] = useState(false);
  const [statusNote, setStatusNote] = useState<string>(
    "Preparing 10 Flag Duel matchups…",
  );

  const mountedRef = useRef(true);
  const initAbortRef = useRef<AbortController | null>(null);
  const activeUrlsRef = useRef<string[]>([]);
  const lastCommittedCountRef = useRef<number>(-1);
  const duelStateRef = useRef<PersistedDuelState | null>(null);
  const telemetryInFlightRef = useRef<string | null>(null);

  const revealHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const revokeAllUrls = useCallback(() => {
    for (const url of activeUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    activeUrlsRef.current = [];
    setPairUrls([]);
  }, []);

  const initializeDuel = useCallback(
    async (options: { forceNew?: boolean } = {}) => {
      initAbortRef.current?.abort();
      const controller = new AbortController();
      initAbortRef.current = controller;

      revokeAllUrls();
      setLoadError(null);
      setStorageWarning(null);
      setTelemetryFailed(false);
      telemetryInFlightRef.current = null;
      setIsInitializing(true);
      setStatusNote(
        options.forceNew
          ? "Drawing 10 fresh Flag Duel matchups…"
          : "Loading Flag Duel…",
      );

      try {
        const explicitSeed = options.forceNew ? null : readExplicitStudySeed();
        const saved = options.forceNew ? null : loadDuelState();

        const targetSeed =
          saved && (!explicitSeed || saved.studySeed === explicitSeed)
            ? saved.studySeed
            : explicitSeed ?? undefined;

        const nextGame = await requestComparisonDuel(
          targetSeed,
          controller.signal,
        );
        if (controller.signal.aborted || !mountedRef.current) return;

        const restored =
          saved !== null && saved.studySeed === nextGame.studySeed;
        const nextState = restored
          ? saved
          : createInitialDuelState(nextGame.studySeed);

        if (!restored) {
          const savedOk = saveDuelState(nextState);
          if (!savedOk) {
            setStorageWarning(
              "Browser storage is unavailable. Progress will not persist across reloads.",
            );
          }
        }

        const urls: RenderedPairUrls[] = nextGame.pairs.map((pair) => ({
          leftUrl: createSvgBlobUrl(pair.leftSvg),
          rightUrl: createSvgBlobUrl(pair.rightSvg),
        }));
        activeUrlsRef.current = urls.flatMap((u) => [u.leftUrl, u.rightUrl]);

        duelStateRef.current = nextState;
        lastCommittedCountRef.current = nextState.votes.length;
        setGame(nextGame);
        setDuelState(nextState);
        setPairUrls(urls);
        setIsInitializing(false);

        if (nextState.votes.length >= nextGame.pairs.length) {
          setStatusNote(
            restored
              ? "Restored completed 10-round Flag Duel results."
              : "All 10 rounds completed.",
          );
        } else {
          setStatusNote(
            restored
              ? `Restored round ${nextState.votes.length + 1} of ${nextGame.pairs.length}.`
              : `Round 1 of ${nextGame.pairs.length} ready. Pick the better flag, or skip both.`,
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
        setStatusNote(`Could not prepare Flag Duel: ${message}`);
        setIsInitializing(false);
      }
    },
    [revokeAllUrls],
  );

  useEffect(() => {
    mountedRef.current = true;
    const timer = window.setTimeout(() => {
      if (mountedRef.current) {
        void initializeDuel();
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      mountedRef.current = false;
      initAbortRef.current?.abort();
      for (const url of activeUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      activeUrlsRef.current = [];
    };
  }, [initializeDuel]);

  const totalPairs = game?.pairs.length ?? DUEL_PAIR_COUNT;
  const completedVotes = duelState?.votes.length ?? 0;
  const currentIndex = completedVotes;
  const isCompleted = game !== null && completedVotes >= totalPairs;

  // Submit anonymous telemetry once upon finishing round 10.
  useEffect(() => {
    if (!isCompleted || !game || !duelState || duelState.telemetrySent) return;
    if (telemetryInFlightRef.current === duelState.studySeed) {
      return;
    }

    telemetryInFlightRef.current = duelState.studySeed;

    const payload = buildDuelTelemetryPayload(game, duelState);
    void submitComparisonTelemetry(payload).then((result) => {
      if (!mountedRef.current) return;
      if (duelStateRef.current?.studySeed !== game.studySeed) return;

      if (result.ok) {
        const updated: PersistedDuelState = {
          ...duelStateRef.current,
          telemetrySent: true,
        };
        duelStateRef.current = updated;
        setDuelState(updated);
        saveDuelState(updated);
        setTelemetryFailed(false);
      } else {
        telemetryInFlightRef.current = null;
        setTelemetryFailed(true);
      }
    });
  }, [isCompleted, game, duelState]);

  const telemetryStatus: "sending" | "sent" | "failed" = duelState?.telemetrySent
    ? "sent"
    : telemetryFailed
      ? "failed"
      : "sending";

  const handleVote = useCallback(
    (vote: DuelVote) => {
      const activeGame = game;
      const activeState = duelStateRef.current;
      if (!activeGame || !activeState || isInitializing || isCompleted) {
        return;
      }

      if (
        currentIndex >= activeGame.pairs.length ||
        activeState.votes.length !== currentIndex ||
        lastCommittedCountRef.current !== currentIndex
      ) {
        return;
      }

      const updated = recordDuelVote(
        activeState,
        currentIndex,
        vote,
        activeGame.pairs.length,
      );
      if (updated === activeState) return;

      lastCommittedCountRef.current = updated.votes.length;
      duelStateRef.current = updated;
      setDuelState(updated);

      const savedOk = saveDuelState(updated);
      if (!savedOk) {
        setStorageWarning(
          "Browser storage is unavailable. Progress will not persist across reloads.",
        );
      }

      const choiceLabel =
        vote === "left" ? "Left flag" : vote === "right" ? "Right flag" : "Neither";

      if (updated.votes.length >= activeGame.pairs.length) {
        setStatusNote(
          `Picked ${choiceLabel} on round ${currentIndex + 1}. All ${activeGame.pairs.length} rounds completed!`,
        );
        window.requestAnimationFrame(() => {
          revealHeadingRef.current?.focus({ preventScroll: true });
        });
      } else {
        setStatusNote(
          `Picked ${choiceLabel} for round ${currentIndex + 1}. Now viewing round ${updated.votes.length + 1} of ${activeGame.pairs.length}.`,
        );
      }
    },
    [game, currentIndex, isInitializing, isCompleted],
  );

  const handleUndo = useCallback(() => {
    const activeGame = game;
    const activeState = duelStateRef.current;
    if (!activeGame || !activeState || isInitializing || isCompleted) {
      return;
    }
    if (activeState.votes.length === 0) return;

    const updated = undoLastDuelVote(activeState, activeGame.pairs.length);
    if (updated === activeState) return;

    lastCommittedCountRef.current = updated.votes.length;
    duelStateRef.current = updated;
    setDuelState(updated);
    saveDuelState(updated);
    setStatusNote(
      `Undid previous choice. Now back on round ${updated.votes.length + 1} of ${activeGame.pairs.length}.`,
    );
  }, [game, isInitializing, isCompleted]);

  // Keyboard shortcuts during active duel: 1 = Left, 2 = Right, 3 = Neither, Z / Backspace = Undo.
  useEffect(() => {
    if (!game || isCompleted || isInitializing) return;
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

      const clearStaleFocus = () => {
        const active = document.activeElement;
        if (active instanceof HTMLElement && active.closest(".flag-comparison")) {
          active.blur();
        }
      };

      if (e.key === "1") {
        e.preventDefault();
        clearStaleFocus();
        handleVote("left");
      } else if (e.key === "2") {
        e.preventDefault();
        clearStaleFocus();
        handleVote("right");
      } else if (e.key === "3") {
        e.preventDefault();
        clearStaleFocus();
        handleVote("neither");
      } else if (
        e.key === "z" ||
        e.key === "Z" ||
        e.key === "Backspace"
      ) {
        if ((duelStateRef.current?.votes.length ?? 0) > 0) {
          e.preventDefault();
          clearStaleFocus();
          handleUndo();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [game, isCompleted, isInitializing, handleVote, handleUndo]);

  const handleDownloadJson = useCallback(() => {
    if (!game || !duelState || !isCompleted) return;
    const payload = buildDuelTelemetryPayload(game, duelState);
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `flag-duel-${game.studySeed}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusNote("Downloaded Flag Duel results JSON.");
  }, [game, duelState, isCompleted]);

  const handleStartNewDuel = useCallback(() => {
    if (window.location.search.includes("study=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    void initializeDuel({ forceNew: true });
  }, [initializeDuel]);

  const summary = useMemo(() => {
    if (!game || !duelState) {
      return { picked: 0, neither: 0 };
    }
    let picked = 0;
    let neither = 0;
    for (let i = 0; i < Math.min(duelState.votes.length, game.pairs.length); i++) {
      if (duelState.votes[i] === "neither") neither++;
      else picked++;
    }
    return { picked, neither };
  }, [game, duelState]);

  const pickedFlags = useMemo(() => {
    if (!game || !duelState || !isCompleted) return [];
    const winners: Array<{
      pairNumber: number;
      seed: string;
      url: string;
    }> = [];
    for (let i = 0; i < game.pairs.length; i++) {
      const vote = duelState.votes[i];
      const pair = game.pairs[i];
      const urls = pairUrls[i];
      if (!pair || !urls || vote === "neither") continue;
      winners.push({
        pairNumber: pair.pairNumber,
        seed: vote === "left" ? pair.leftSeed : pair.rightSeed,
        url: vote === "left" ? urls.leftUrl : urls.rightUrl,
      });
    }
    return winners;
  }, [game, duelState, isCompleted, pairUrls]);

  const currentUrls = pairUrls[currentIndex];

  return (
    <main className="flag-comparison" aria-label="Flag Duel">
      <header className="flag-comparison-topbar">
        <a className="flag-comparison-nav" href="/">
          ← Flag Generator
        </a>

        <div className="flag-comparison-progress">
          <div className="flag-comparison-progress-meta">
            <span>
              {isCompleted ? (
                <strong>
                  {totalPairs} / {totalPairs}
                </strong>
              ) : (
                <>
                  Round{" "}
                  <strong>
                    {Math.min(completedVotes + 1, totalPairs)} / {totalPairs}
                  </strong>
                </>
              )}
            </span>
          </div>
          <progress
            className="flag-comparison-progress-bar"
            value={completedVotes}
            max={totalPairs}
            aria-label="Flag Duel progress"
          />
        </div>
      </header>

      <div className="flag-comparison-intro">
        <h1>Flag Duel</h1>
        <p className="flag-comparison-prompt">
          {isCompleted
            ? "All 10 rounds complete. Open any winning design in the Generator."
            : "Pick the better flag, or skip both."}
        </p>
      </div>

      <p
        className="sr-only"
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
            onClick={() => void initializeDuel()}
          >
            Retry
          </button>
        </div>
      )}

      {!isCompleted && (
        <section
          className="flag-duel-stage"
          aria-label={
            game
              ? `Round ${currentIndex + 1} of ${totalPairs}`
              : "Loading Flag Duel"
          }
          aria-busy={isInitializing}
        >
          <h2 className="sr-only">
            {game
              ? `Round ${currentIndex + 1} of ${totalPairs}: Pick the better flag, or skip both.`
              : "Preparing 10 matchups…"}
          </h2>

          <div className="flag-duel-pair">
            {isInitializing || !currentUrls ? (
              <>
                <div className="flag-comparison-placeholder">
                  Loading flag…
                </div>
                <div className="flag-comparison-placeholder">
                  Loading flag…
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="flag-comparison-card"
                  aria-label={`Pick left flag, round ${currentIndex + 1} of ${totalPairs}`}
                  onClick={() => handleVote("left")}
                >
                  <span className="flag-comparison-media">
                    <img
                      className="flag-comparison-image"
                      src={currentUrls.leftUrl}
                      width={768}
                      height={512}
                      alt={`Left flag option for round ${currentIndex + 1}`}
                      decoding="async"
                    />
                  </span>
                  <span className="flag-comparison-card-footer">
                    <span>Left</span>
                    <kbd className="flag-duel-key" aria-hidden="true">
                      1
                    </kbd>
                  </span>
                </button>

                <button
                  type="button"
                  className="flag-comparison-card"
                  aria-label={`Pick right flag, round ${currentIndex + 1} of ${totalPairs}`}
                  onClick={() => handleVote("right")}
                >
                  <span className="flag-comparison-media">
                    <img
                      className="flag-comparison-image"
                      src={currentUrls.rightUrl}
                      width={768}
                      height={512}
                      alt={`Right flag option for round ${currentIndex + 1}`}
                      decoding="async"
                    />
                  </span>
                  <span className="flag-comparison-card-footer">
                    <span>Right</span>
                    <kbd className="flag-duel-key" aria-hidden="true">
                      2
                    </kbd>
                  </span>
                </button>
              </>
            )}
          </div>

          <div className="flag-duel-actions">
            <button
              type="button"
              className="flag-duel-undo"
              disabled={isInitializing || completedVotes === 0}
              onClick={handleUndo}
            >
              ← Undo
            </button>

            <button
              type="button"
              className="flag-comparison-neither"
              disabled={isInitializing || !currentUrls}
              aria-label={`Neither flag, skip round ${currentIndex + 1} of ${totalPairs}`}
              onClick={() => handleVote("neither")}
            >
              <span>Neither</span>
              <kbd className="flag-duel-key" aria-hidden="true">
                3
              </kbd>
            </button>

            <span className="flag-duel-spacer" aria-hidden="true" />
          </div>

          <p className="flag-duel-shortcuts" aria-hidden="true">
            1 Left · 2 Right · 3 Neither · Z Undo
          </p>
        </section>
      )}

      {isCompleted && game && duelState && (
        <section
          className="flag-comparison-reveal"
          aria-label="Flag duel results"
        >
          <div className="flag-comparison-summary-panel">
            <div className="flag-comparison-summary-header">
              <h2 ref={revealHeadingRef} tabIndex={-1}>
                Duel Complete
              </h2>
              <span className="flag-comparison-study-meta">
                <code>{game.studySeed}</code> ·{" "}
                {telemetryStatus === "sent"
                  ? "Anonymous picks sent."
                  : telemetryStatus === "sending"
                    ? "Sending anonymous picks…"
                    : "Saved locally."}
              </span>
            </div>

            <div className="flag-comparison-metrics">
              <div className="flag-comparison-metric" data-metric="picked">
                <span className="flag-comparison-metric-label">
                  Flags picked
                </span>
                <span className="flag-comparison-metric-value">
                  {summary.picked}
                </span>
                <span className="flag-comparison-metric-sub">
                  of {totalPairs} rounds
                </span>
              </div>

              <div className="flag-comparison-metric" data-metric="neither">
                <span className="flag-comparison-metric-label">
                  Skipped (Neither)
                </span>
                <span className="flag-comparison-metric-value">
                  {summary.neither}
                </span>
                <span className="flag-comparison-metric-sub">
                  of {totalPairs} rounds
                </span>
              </div>
            </div>

            <div className="flag-comparison-reveal-actions">
              <button
                type="button"
                className="flag-comparison-confirm"
                onClick={handleStartNewDuel}
              >
                Play another 10 rounds
              </button>
              <button
                type="button"
                className="flag-comparison-restart"
                onClick={handleDownloadJson}
              >
                Download JSON
              </button>
            </div>
          </div>

          <div className="flag-duel-winners-section">
            <h3>Your Picked Flags ({pickedFlags.length})</h3>
            {pickedFlags.length === 0 ? (
              <p className="flag-duel-empty-note">
                You skipped all 10 rounds. Start another 10 rounds anytime!
              </p>
            ) : (
              <ol className="flag-duel-winners-grid">
                {pickedFlags.map((winner) => (
                  <li key={winner.seed} className="flag-duel-winner-card">
                    <span className="flag-comparison-media">
                      <img
                        className="flag-comparison-image"
                        src={winner.url}
                        width={768}
                        height={512}
                        alt={`Winning flag from round ${winner.pairNumber}`}
                        decoding="async"
                      />
                    </span>
                    <div className="flag-duel-winner-meta">
                      <span className="flag-comparison-vote-pill">
                        Round {winner.pairNumber}
                      </span>
                      <a
                        className="flag-duel-open-link"
                        href={generatorUrlForSeed(winner.seed)}
                      >
                        Open in Generator
                      </a>
                    </div>
                    <code className="flag-comparison-seed">{winner.seed}</code>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <details className="flag-duel-all-rounds">
            <summary>All {totalPairs} matchups &amp; seeds</summary>
            <ol className="flag-comparison-reveal-list">
              {game.pairs.map((pair, index) => {
                const vote = duelState.votes[index];
                const urls = pairUrls[index];
                const outcomeLabel =
                  vote === "left"
                    ? "Left flag"
                    : vote === "right"
                      ? "Right flag"
                      : "Neither";

                return (
                  <li
                    key={`${pair.leftSeed}-${pair.rightSeed}`}
                    className="flag-comparison-reveal-item"
                  >
                    <div className="flag-comparison-reveal-item-header">
                      <h3>Round {pair.pairNumber}</h3>
                      <span className="flag-comparison-vote-pill">
                        Picked: {outcomeLabel}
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
                          <span className="flag-comparison-vote-pill">Left</span>
                          {vote === "left" && (
                            <span className="flag-comparison-picked-tag">
                              Winner
                            </span>
                          )}
                          <a
                            className="flag-duel-open-link"
                            href={generatorUrlForSeed(pair.leftSeed)}
                          >
                            Open in Generator
                          </a>
                        </div>
                        <span className="flag-comparison-media">
                          {urls && (
                            <img
                              className="flag-comparison-image"
                              src={urls.leftUrl}
                              width={768}
                              height={512}
                              alt={`Round ${pair.pairNumber} left flag`}
                              decoding="async"
                            />
                          )}
                        </span>
                        <code className="flag-comparison-seed">
                          {pair.leftSeed}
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
                          <span className="flag-comparison-vote-pill">Right</span>
                          {vote === "right" && (
                            <span className="flag-comparison-picked-tag">
                              Winner
                            </span>
                          )}
                          <a
                            className="flag-duel-open-link"
                            href={generatorUrlForSeed(pair.rightSeed)}
                          >
                            Open in Generator
                          </a>
                        </div>
                        <span className="flag-comparison-media">
                          {urls && (
                            <img
                              className="flag-comparison-image"
                              src={urls.rightUrl}
                              width={768}
                              height={512}
                              alt={`Round ${pair.pairNumber} right flag`}
                              decoding="async"
                            />
                          )}
                        </span>
                        <code className="flag-comparison-seed">
                          {pair.rightSeed}
                        </code>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </details>
        </section>
      )}
    </main>
  );
}
