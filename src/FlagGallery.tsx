import { useCallback, useState, type JSX } from "react";
import type { BatchFlag } from "./flags/batch.ts";

export type GalleryCard = BatchFlag &
  (
    | { status: "pending" }
    | { status: "ready"; previewUrl: string }
    | { status: "error"; message: string }
  );

export type FlagGalleryProps = Readonly<{
  cards: readonly GalleryCard[];
  pending: boolean;
  onPng: (flag: BatchFlag) => Promise<void>;
  onSvg: (flag: BatchFlag) => void;
  onRetry: (flag: BatchFlag) => void;
}>;

/**
 * Renders generated flags sequentially in a responsive grid with per-card
 * PNG/SVG downloads and error retry controls.
 */
export function FlagGallery(props: FlagGalleryProps): JSX.Element {
  const { cards, pending, onPng, onSvg, onRetry } = props;
  const [exportingKeys, setExportingKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const handlePngClick = useCallback(
    async (cardKey: string, flag: BatchFlag) => {
      setExportingKeys((prev) => {
        const next = new Set(prev);
        next.add(cardKey);
        return next;
      });
      try {
        await onPng(flag);
      } catch {
        // Export failures are surfaced by the parent callback; prevent unhandled rejections.
      } finally {
        setExportingKeys((prev) => {
          if (!prev.has(cardKey)) return prev;
          const next = new Set(prev);
          next.delete(cardKey);
          return next;
        });
      }
    },
    [onPng],
  );

  return (
    <section
      className="gallery"
      aria-label="Flag gallery"
      aria-busy={pending}
    >
      <div
        className={
          cards.length === 1 ? "gallery-grid gallery-grid--single" : "gallery-grid"
        }
      >
        {cards.map((card, index) => {
          const cardKey = `${index}:${card.seedLabel}`;
          const isExportingPng = exportingKeys.has(cardKey);
          const isReady = card.status === "ready";

          return (
            <article
              key={cardKey}
              className="gallery-card"
              data-index={index}
              data-seed={card.seedLabel}
              data-status={card.status}
            >
              <div className="gallery-card-media">
                {card.status === "ready" && (
                  <img
                    className="gallery-card-image"
                    src={card.previewUrl}
                    alt={`Flag preview ${index + 1} for seed ${card.seedLabel}`}
                  />
                )}
                {card.status === "pending" && (
                  <div className="gallery-card-placeholder">
                    <span>Rendering preview…</span>
                  </div>
                )}
                {card.status === "error" && (
                  <div className="gallery-card-error">
                    <p className="error">{card.message}</p>
                    <button
                      type="button"
                      className="retry"
                      onClick={() => onRetry(card)}
                    >
                      Retry
                    </button>
                  </div>
                )}
              </div>

              <div className="gallery-card-meta">
                <span className="gallery-card-index">#{index + 1}</span>
                <code className="gallery-card-seed">{card.seedLabel}</code>
              </div>

              <div className="gallery-card-actions">
                <button
                  type="button"
                  className="export"
                  disabled={!isReady || isExportingPng}
                  onClick={() => {
                    void handlePngClick(cardKey, card);
                  }}
                >
                  {isExportingPng ? "Exporting…" : "Export PNG"}
                </button>
                <button
                  type="button"
                  className="export"
                  disabled={!isReady}
                  onClick={() => onSvg(card)}
                >
                  Export SVG (Flat)
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
