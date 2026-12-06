import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
} from "react";
import {
  isExperimentalPreferenceResult,
  PREFERENCE_FEATURE_KEYS,
  type PreferenceResult,
} from "../flags/preferences/ranking.ts";
import {
  countApprovedFlags,
  drawReviewRound,
  fitReviewProgress,
  REVIEW_ROUND_SIZE,
  REVIEW_TARGET_APPROVALS,
  verifyDraftRound,
  type ReviewCard,
  type ReviewRound,
  type ReviewSession,
} from "../flags/preferences/review.ts";
import {
  exportReview,
  loadReviewSession,
  saveReviewRound,
} from "./review-store.ts";

export type FlagReviewProps = Readonly<{
  onBack?: () => void;
  onProfileChange: (result: PreferenceResult | null) => void;
  rankingEnabled: boolean;
  onToggleRanking: () => void;
}>;

const FEATURE_LABELS: Readonly<Record<string, string>> = {
  "compFamily:divided": "Divided layout",
  "compFamily:wedge": "Wedge / chevron layout",
  "compFamily:cross": "Cross layout",
  "compFamily:diagonal": "Diagonal layout",
  "compFamily:saltire": "Saltire (X-cross) layout",
  "compFamily:canton": "Canton layout",
  "compFamily:bordered": "Bordered layout",
  "compFamily:center-emblem": "Center emblem layout",
  "compFamily:hoist-emblem": "Hoist emblem layout",
  "motifCount:none": "Pure geometric (no motif)",
  "motifCount:single": "Single motif",
  "motifCount:repeated": "Repeated motifs",
  "motifFamily:celestial": "Celestial motifs",
  "motifFamily:crosses": "Cross motifs",
  "motifFamily:weather": "Weather motifs",
  "motifFamily:land-water": "Land & water motifs",
  "motifFamily:plants": "Plant motifs",
  "motifFamily:birds": "Bird motifs",
  "motifFamily:land-animals": "Land animal motifs",
  "motifFamily:sea-life": "Sea life motifs",
  "motifFamily:tools": "Tool motifs",
  "motifFamily:navigation": "Navigation motifs",
  "motifFamily:architecture": "Architecture motifs",
  "motifFamily:heraldry": "Heraldry motifs",
  colorCountNorm: "More colors",
  dominantAreaShare: "Large dominant field",
  secondaryAreaShare: "Strong secondary field",
  areaBalance: "Balanced field areas",
  motifAreaShare: "Larger motif coverage",
  meanLightness: "Brighter overall palette",
  dominantLightness: "Lighter main field",
  meanChroma: "More vivid colors",
  maxChroma: "High-saturation accent",
  majorFieldContrast: "High main-field contrast",
  meanFieldContrast: "High overall contrast",
};

const MAX_TRAITS_PER_SIDE = 5;
const MIN_DISPLAY_WEIGHT = 1e-4;

function formatFeatureLabel(key: string): string {
  return FEATURE_LABELS[key] ?? key;
}

function formatAccuracy(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "Insufficient data";
  }
  return `${(value * 100).toFixed(1)}%`;
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === "AbortError") ||
    (err instanceof Error && err.name === "AbortError")
  );
}

function createSvgObjectUrls(svgs: readonly string[]): string[] {
  return svgs.map((svg) =>
    URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" })),
  );
}

function revokeUrls(urls: readonly string[]): void {
  for (const url of urls) {
    URL.revokeObjectURL(url);
  }
}

function orderSelectedSeeds(
  cards: readonly ReviewCard[],
  selectedSet: ReadonlySet<string>,
): string[] {
  const ordered: string[] = [];
  for (const card of cards) {
    if (selectedSet.has(card.seed.value)) {
      ordered.push(card.seed.value);
    }
  }
  return ordered;
}

/**
 * Interactive flag rating workflow: presents 9 flat 3:2 flags at a time on a
 * neutral surface, persists open drafts and confirmed rounds in IndexedDB,
 * tracks progress toward 100 approved flags, and surfaces personal preference
 * results with recommendation toggling and JSON export.
 */
export function FlagReview(props: FlagReviewProps): JSX.Element {
  const { onBack, onProfileChange, rankingEnabled, onToggleRanking } = props;

  const [session, setSession] = useState<ReviewSession | null>(null);
  const [draftRound, setDraftRound] = useState<ReviewRound | null>(null);
  const [cardUrls, setCardUrls] = useState<readonly string[]>([]);
  const [isLoadingRound, setIsLoadingRound] = useState(true);
  const [isSavingRound, setIsSavingRound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [mismatchWarning, setMismatchWarning] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string>("Loading review session…");

  const activeUrlsRef = useRef<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const draftSaveChainRef = useRef<Promise<void>>(Promise.resolve());
  const activeRoundIdRef = useRef<string | null>(null);
  const isConfirmingRef = useRef(false);
  const mountedRef = useRef(true);

  const replaceCardUrls = useCallback((nextUrls: string[]) => {
    const previous = activeUrlsRef.current;
    activeUrlsRef.current = nextUrls;
    setCardUrls(nextUrls);
    revokeUrls(previous);
  }, []);

  const selectedSeeds = useMemo<ReadonlySet<string>>(
    () => new Set(draftRound?.selected ?? []),
    [draftRound],
  );

  const approvedCount = useMemo(
    () => (session ? countApprovedFlags(session) : 0),
    [session],
  );
  const targetReached = approvedCount >= REVIEW_TARGET_APPROVALS;

  const confirmedRoundsCount = useMemo(
    () =>
      session
        ? session.rounds.filter((r) => r.status === "confirmed").length
        : 0,
    [session],
  );

  const [preferenceResult, setPreferenceResult] = useState<PreferenceResult | null>(null);
  const [showPreferences, setShowPreferences] = useState(false);

  const updateProfile = useCallback((savedSession: ReviewSession) => {
    const result = fitReviewProgress(savedSession);
    setPreferenceResult(result);
    onProfileChange(result);
  }, [onProfileChange]);

  const runLoadOrDrawRound = useCallback(
    async (
      sourceSession: ReviewSession | null,
      options: {
        forceNewRound?: boolean;
        allowResultsOnly?: boolean;
        markLoading?: boolean;
      } = {},
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (options.markLoading) {
        setIsLoadingRound(true);
        setLoadError(null);
        setSaveError(null);
        setMismatchWarning(null);
        setStatusNote("Preparing 9 flags to rate…");
      }

      try {
        const currentSession = sourceSession ?? (await loadReviewSession());
        if (controller.signal.aborted || !mountedRef.current) return;

        setSession(currentSession);
        if (!sourceSession) updateProfile(currentSession);

        const existingDraft = options.forceNewRound
          ? null
          : (currentSession.rounds.find((r) => r.status === "draft") ?? null);

        if (existingDraft) {
          const verified = await verifyDraftRound(
            existingDraft,
            controller.signal,
          );
          if (controller.signal.aborted || !mountedRef.current) return;

          const urls = createSvgObjectUrls(verified.svgs);
          activeRoundIdRef.current = existingDraft.id;
          setDraftRound(existingDraft);
          replaceCardUrls(urls);
          if (!verified.ok) {
            setMismatchWarning(
              `${verified.mismatches.length} saved card${verified.mismatches.length === 1 ? "" : "s"} changed after a generator update. You can still rate them or draw a fresh round.`,
            );
          }
          setStatusNote(
            `Restored round in progress (${existingDraft.selected.length} of ${existingDraft.cards.length} selected).`,
          );
          setIsLoadingRound(false);
          return;
        }

        const currentApproved = countApprovedFlags(currentSession);
        if (
          options.allowResultsOnly &&
          currentApproved >= REVIEW_TARGET_APPROVALS
        ) {
          activeRoundIdRef.current = null;
          setDraftRound(null);
          replaceCardUrls([]);
          setStatusNote(
            `Target reached: ${currentApproved} approved flags. Review your results or continue rating.`,
          );
          setIsLoadingRound(false);
          return;
        }

        const drawnRound = await drawReviewRound(
          currentSession,
          controller.signal,
        );
        if (controller.signal.aborted || !mountedRef.current) return;

        const savedSession = await saveReviewRound(drawnRound);
        if (controller.signal.aborted || !mountedRef.current) return;

        const verified = await verifyDraftRound(drawnRound, controller.signal);
        if (controller.signal.aborted || !mountedRef.current) return;

        const urls = createSvgObjectUrls(verified.svgs);
        activeRoundIdRef.current = drawnRound.id;
        setSession(savedSession);
        setDraftRound(drawnRound);
        replaceCardUrls(urls);
        setStatusNote(
          `New round of ${drawnRound.cards.length} flags ready. Select the ones you would keep or download.`,
        );
        setIsLoadingRound(false);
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
        setStatusNote(`Could not load review round: ${message}`);
        setIsLoadingRound(false);
      }
    },
    [replaceCardUrls, updateProfile],
  );

  const loadOrDrawRound = useCallback(
    (
      sourceSession: ReviewSession | null,
      options: { forceNewRound?: boolean; allowResultsOnly?: boolean } = {},
    ) => runLoadOrDrawRound(sourceSession, { ...options, markLoading: true }),
    [runLoadOrDrawRound],
  );

  useEffect(() => {
    mountedRef.current = true;
    const timer = window.setTimeout(() => {
      if (mountedRef.current) {
        void runLoadOrDrawRound(null, { allowResultsOnly: true });
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      mountedRef.current = false;
      abortRef.current?.abort();
      abortRef.current = null;
      revokeUrls(activeUrlsRef.current);
      activeUrlsRef.current = [];
    };
  }, [runLoadOrDrawRound]);

  const queueDraftSelectionSave = useCallback((roundToSave: ReviewRound) => {
    const targetId = roundToSave.id;
    draftSaveChainRef.current = draftSaveChainRef.current
      .then(async () => {
        if (
          !mountedRef.current ||
          isConfirmingRef.current ||
          activeRoundIdRef.current !== targetId
        ) {
          return;
        }
        const saved = await saveReviewRound(roundToSave);
        if (
          mountedRef.current &&
          !isConfirmingRef.current &&
          activeRoundIdRef.current === targetId
        ) {
          setSession(saved);
        }
      })
      .catch(() => {
        // Non-blocking draft persistence error; authoritative confirmation will surface save errors.
      });
  }, []);

  const handleToggleCard = useCallback(
    (seedValue: string) => {
      if (!draftRound || isSavingRound || isLoadingRound) {
        return;
      }
      const next = new Set(draftRound.selected);
      if (next.has(seedValue)) {
        next.delete(seedValue);
      } else {
        next.add(seedValue);
      }
      const ordered = orderSelectedSeeds(draftRound.cards, next);
      const updatedDraft: ReviewRound = {
        ...draftRound,
        selected: ordered,
        status: "draft",
      };
      setSaveError(null);
      setDraftRound(updatedDraft);
      setStatusNote(
        `${ordered.length} of ${draftRound.cards.length} selected in this round.`,
      );
      queueDraftSelectionSave(updatedDraft);
    },
    [draftRound, isSavingRound, isLoadingRound, queueDraftSelectionSave],
  );

  const handleConfirmRound = useCallback(async () => {
    if (!draftRound || isSavingRound || isLoadingRound) {
      return;
    }

    isConfirmingRef.current = true;
    setIsSavingRound(true);
    setSaveError(null);
    setStatusNote("Saving round…");

    const orderedSelected = orderSelectedSeeds(draftRound.cards, selectedSeeds);
    const confirmedRound: ReviewRound = {
      ...draftRound,
      selected: orderedSelected,
      status: "confirmed",
    };

    try {
      // Wait for any queued draft write to finish before writing the confirmed round.
      await draftSaveChainRef.current;
      const savedSession = await saveReviewRound(confirmedRound);
      if (!mountedRef.current) return;

      isConfirmingRef.current = false;
      setIsSavingRound(false);
      setSession(savedSession);
      updateProfile(savedSession);

      const nextApprovedCount = countApprovedFlags(savedSession);
      const justReachedTarget =
        !targetReached && nextApprovedCount >= REVIEW_TARGET_APPROVALS;

      if (justReachedTarget) {
        activeRoundIdRef.current = null;
        setDraftRound(null);
        replaceCardUrls([]);
        setStatusNote(
          `Round saved (${orderedSelected.length} selected). You reached ${nextApprovedCount} approved flags!`,
        );
        return;
      }

      await loadOrDrawRound(savedSession, { forceNewRound: true });
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      isConfirmingRef.current = false;
      setIsSavingRound(false);
      const message = err instanceof Error ? err.message : String(err);
      setSaveError(
        `Failed to save round: ${message}. Your selection is preserved — please retry.`,
      );
      setStatusNote(`Save failed: ${message}`);
    }
  }, [
    draftRound,
    isSavingRound,
    isLoadingRound,
    selectedSeeds,
    targetReached,
    replaceCardUrls,
    loadOrDrawRound,
    updateProfile,
  ]);

  const handleContinueRating = useCallback(() => {
    void loadOrDrawRound(session, { forceNewRound: true });
  }, [loadOrDrawRound, session]);

  const handleDownloadJson = useCallback(() => {
    if (!session) return;
    const blob = exportReview(session);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `flag-review-session-${approvedCount}-approved.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusNote("Downloaded review session JSON.");
  }, [session, approvedCount]);

  const { positiveTraits, negativeTraits } = useMemo(() => {
    const weights = preferenceResult?.profile?.weights;
    if (!weights) {
      return {
        positiveTraits: [] as Array<{ key: string; weight: number }>,
        negativeTraits: [] as Array<{ key: string; weight: number }>,
      };
    }
    const entries = PREFERENCE_FEATURE_KEYS.map((key) => ({
      key,
      weight: weights[key] ?? 0,
    })).filter((item) => Math.abs(item.weight) >= MIN_DISPLAY_WEIGHT);

    const positive = entries
      .filter((item) => item.weight > 0)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, MAX_TRAITS_PER_SIDE);
    const negative = entries
      .filter((item) => item.weight < 0)
      .sort((a, b) => a.weight - b.weight)
      .slice(0, MAX_TRAITS_PER_SIDE);

    return { positiveTraits: positive, negativeTraits: negative };
  }, [preferenceResult]);

  const isExperimental =
    preferenceResult !== null &&
    isExperimentalPreferenceResult(preferenceResult);

  const selectedCount = selectedSeeds.size;
  const progressValue = Math.min(approvedCount, REVIEW_TARGET_APPROVALS);

  return (
    <section className="flag-review" aria-label="Flag rating mode">
      <div className="flag-review-intro">
        <p className="flag-review-prompt">
          Select the flags you would keep or download. You can leave a round empty.
        </p>

        <div className="flag-review-progress">
          <div className="flag-review-progress-meta">
            <span>
              Approved:{" "}
              <strong>
                {approvedCount} / {REVIEW_TARGET_APPROVALS}
              </strong>
            </span>
            <span>
              {confirmedRoundsCount}{" "}
              {confirmedRoundsCount === 1 ? "round" : "rounds"} completed
            </span>
          </div>
          <progress
            className="flag-review-progress-bar"
            value={progressValue}
            max={REVIEW_TARGET_APPROVALS}
            aria-label="Approved flags progress toward 100"
          />
        </div>
      </div>

      {preferenceResult && !targetReached && (
        <button type="button" className="mode-switch flag-review-preferences-toggle"
          aria-expanded={showPreferences} onClick={() => setShowPreferences(open => !open)}>
          {showPreferences ? "Hide preference results" : "View preference results"}
        </button>
      )}

      <p
        className="flag-review-status"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {statusNote}
      </p>

      {loadError && (
        <div className="error-banner" role="alert">
          <p className="error">{loadError}</p>
          <button
            type="button"
            className="retry"
            onClick={() => void loadOrDrawRound(session)}
          >
            Retry
          </button>
        </div>
      )}

      {saveError && (
        <div className="error-banner" role="alert">
          <p className="error">{saveError}</p>
          <button
            type="button"
            className="retry"
            onClick={() => void handleConfirmRound()}
            disabled={isSavingRound}
          >
            Retry Save
          </button>
        </div>
      )}

      {mismatchWarning && (
        <div className="error-banner" role="alert">
          <p className="error">{mismatchWarning}</p>
          <button
            type="button"
            className="retry"
            onClick={() =>
              void loadOrDrawRound(session, { forceNewRound: true })
            }
          >
            Draw Fresh Round
          </button>
        </div>
      )}

      {(showPreferences || targetReached) && preferenceResult && (
        <section
          className="flag-review-results"
          aria-label="Personal flag preference results"
        >
          <div className="flag-review-results-header">
            <h2>Your Flag Preferences</h2>
            {isExperimental && (
              <span className="flag-review-badge-experimental">
                Experimental
              </span>
            )}
          </div>

          {isExperimental && (
            <p className="flag-review-experimental-note">
              {preferenceResult.profile === null
                ? "Not enough mixed rounds (with both selected and unselected flags) to train a personal model yet. Continue rating to unlock recommendations."
                : "Signal is still experimental (few comparable rounds or low held-out accuracy). Continue rating more rounds to strengthen your profile."}
            </p>
          )}

          <div className="flag-review-metrics">
            <div className="flag-review-metric">
              <span className="flag-review-metric-label">Approved flags</span>
              <span className="flag-review-metric-value">{approvedCount}</span>
              <span className="flag-review-metric-sub">
                Target: {REVIEW_TARGET_APPROVALS}+
              </span>
            </div>
            <div className="flag-review-metric">
              <span className="flag-review-metric-label">Comparable rounds</span>
              <span className="flag-review-metric-value">
                {preferenceResult.comparableRounds}
              </span>
              <span className="flag-review-metric-sub">
                Mixed rounds with picks &amp; skips
              </span>
            </div>
            <div className="flag-review-metric">
              <span className="flag-review-metric-label">
                Held-out pair accuracy
              </span>
              <span className="flag-review-metric-value">
                {formatAccuracy(preferenceResult.heldOutPairAccuracy)}
              </span>
              <span className="flag-review-metric-sub">
                vs 50.0% random baseline
              </span>
            </div>
          </div>

          {preferenceResult.profile && (
            <div className="flag-review-traits">
              <div className="flag-review-trait-group">
                <h3>Traits you favor</h3>
                {positiveTraits.length > 0 ? (
                  <ul className="flag-review-trait-list">
                    {positiveTraits.map((trait) => (
                      <li key={trait.key} className="flag-review-trait-item">
                        <span>{formatFeatureLabel(trait.key)}</span>
                        <span className="flag-review-trait-weight">
                          +{trait.weight.toFixed(2)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="flag-review-metric-sub">
                    No strong positive traits yet.
                  </p>
                )}
              </div>

              <div className="flag-review-trait-group">
                <h3>Traits you tend to skip</h3>
                {negativeTraits.length > 0 ? (
                  <ul className="flag-review-trait-list">
                    {negativeTraits.map((trait) => (
                      <li key={trait.key} className="flag-review-trait-item">
                        <span>{formatFeatureLabel(trait.key)}</span>
                        <span className="flag-review-trait-weight">
                          {trait.weight.toFixed(2)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="flag-review-metric-sub">
                    No strong negative traits yet.
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flag-review-results-controls">
            <button
              type="button"
              className="pref-mode-toggle"
              aria-pressed={rankingEnabled}
              disabled={!preferenceResult.profile}
              onClick={onToggleRanking}
            >
              {rankingEnabled
                ? "Recommended Generate: On"
                : "Recommended Generate: Off"}
            </button>

            <div className="flag-review-results-actions">
              {!draftRound && !isLoadingRound && (
                <button
                  type="button"
                  className="apply"
                  onClick={handleContinueRating}
                >
                  Continue rating
                </button>
              )}
              <button
                type="button"
                className="export"
                onClick={handleDownloadJson}
              >
                Download JSON
              </button>
              {onBack && (
                <button type="button" className="mode-switch" onClick={onBack}>
                  Try in Generator
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {(isLoadingRound || draftRound) && (
        <>
          <div className="flag-review-surface">
            <div
              className="flag-review-grid"
              role="group"
              aria-label="Nine flags to rate"
              aria-busy={isLoadingRound}
            >
              {isLoadingRound
                ? Array.from({ length: REVIEW_ROUND_SIZE }, (_, index) => (
                    <div key={index} className="flag-review-placeholder">
                      Loading…
                    </div>
                  ))
                : draftRound?.cards.map((card, index) => {
                    const isSelected = selectedSeeds.has(card.seed.value);
                    const url = cardUrls[index];
                    return (
                      <button
                        key={card.seed.value}
                        type="button"
                        className="flag-review-card"
                        aria-pressed={isSelected}
                        aria-label={`Flag ${index + 1} of ${draftRound.cards.length}${isSelected ? ", selected" : ""}`}
                        data-seed={card.seed.value}
                        disabled={isSavingRound}
                        onClick={() => handleToggleCard(card.seed.value)}
                      >
                        <span className="flag-review-card-media">
                          {url && (
                            <img
                              className="flag-review-card-image"
                              src={url}
                              width={768}
                              height={512}
                              alt=""
                              decoding="async"
                            />
                          )}
                          <span
                            className="flag-review-badge"
                            aria-hidden="true"
                          >
                            {isSelected ? "✓" : ""}
                          </span>
                        </span>
                      </button>
                    );
                  })}
            </div>
          </div>

          <div className="flag-review-actions">
            <span className="flag-review-selection-summary">
              {draftRound
                ? `${selectedCount} of ${draftRound.cards.length} selected (0 to ${draftRound.cards.length} allowed)`
                : "Preparing round…"}
            </span>

            <div className="flag-review-action-buttons">
              <button
                type="button"
                className="flag-review-confirm"
                disabled={isLoadingRound || isSavingRound || !draftRound}
                onClick={() => void handleConfirmRound()}
              >
                {isSavingRound ? "Saving…" : selectedCount ? "Save picks" : "Keep none"}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
