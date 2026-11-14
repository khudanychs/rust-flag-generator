import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type JSX,
} from "react";
import type { BatchFlag } from "./flags/batch.ts";
import type { FlagSize } from "./flags/types.ts";

export type GalleryCard = BatchFlag &
  (
    | { status: "pending" }
    | { status: "ready"; previewUrl: string }
    | { status: "error"; message: string }
  );

export type FlagGalleryProps = Readonly<{
  cards: readonly GalleryCard[];
  appliedCount: number;
  pending: boolean;
  baseSize?: FlagSize;
  onPng: (flag: BatchFlag, size?: FlagSize) => Promise<void>;
  onSvg: (flag: BatchFlag) => void;
  onRetry: (flag: BatchFlag) => void;
}>;

const DEFAULT_BASE_SIZE: FlagSize = { width: 768, height: 512 };

function resolveBaseSize(baseSize?: FlagSize): FlagSize {
  if (
    baseSize &&
    Number.isFinite(baseSize.width) &&
    Number.isFinite(baseSize.height) &&
    baseSize.width > 0 &&
    baseSize.height > 0
  ) {
    return {
      width: Math.round(baseSize.width),
      height: Math.round(baseSize.height),
    };
  }
  return DEFAULT_BASE_SIZE;
}

const PNG_QUALITY_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  badge: string;
  longEdge: number | null;
}> = [
  { id: "original", label: "Original", badge: "Canvas size", longEdge: null },
  { id: "hd", label: "HD 720p", badge: "Standard HD", longEdge: 1280 },
  { id: "fhd", label: "Full HD 1080p", badge: "Full HD", longEdge: 1920 },
  { id: "2k", label: "2K QHD", badge: "Quad HD", longEdge: 2560 },
  { id: "4k", label: "4K UHD", badge: "Ultra HD 4K", longEdge: 3840 },
];

function scaleSizeToLongEdge(size: FlagSize, targetLongEdge: number): FlagSize {
  const { width, height } = size;
  if (width <= 0 || height <= 0 || targetLongEdge <= 0) {
    return size;
  }
  if (width >= height) {
    return {
      width: targetLongEdge,
      height: Math.max(1, Math.round((height / width) * targetLongEdge)),
    };
  }
  return {
    width: Math.max(1, Math.round((width / height) * targetLongEdge)),
    height: targetLongEdge,
  };
}

function isPointOutsideElement(
  element: HTMLElement,
  clientX: number,
  clientY: number,
): boolean {
  const rect = element.getBoundingClientRect();
  return (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom
  );
}

/**
 * Renders generated flags sequentially in a responsive grid with a centered
 * PNG export resolution modal dialog, SVG downloads, and error retry controls.
 */
export function FlagGallery(props: FlagGalleryProps): JSX.Element {
  const { cards, appliedCount, pending, baseSize, onPng, onSvg, onRetry } = props;
  const galleryId = useId();
  const dialogTitleId = `${galleryId}-png-export-title`;
  const [exportingKeys, setExportingKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [activeDialogCardKey, setActiveDialogCardKey] = useState<string | null>(
    null,
  );
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerDownOutsideRef = useRef<boolean>(false);

  const normalizedAppliedCount =
    Number.isFinite(appliedCount) && appliedCount >= 1
      ? Math.floor(appliedCount)
      : 1;
  const isSingleMode = normalizedAppliedCount === 1;
  const resolvedBaseSize = resolveBaseSize(baseSize);
  const mediaStyle = useMemo(
    () =>
      ({
        "--flag-aspect-w": String(resolvedBaseSize.width),
        "--flag-aspect-h": String(resolvedBaseSize.height),
        aspectRatio: `${resolvedBaseSize.width} / ${resolvedBaseSize.height}`,
      }) as CSSProperties,
    [resolvedBaseSize.width, resolvedBaseSize.height],
  );
  const slotCount = pending
    ? Math.max(cards.length, normalizedAppliedCount)
    : cards.length;
  const qualityOptions = useMemo(
    () =>
      PNG_QUALITY_PRESETS.map((preset) => {
        const size =
          preset.longEdge === null
            ? resolvedBaseSize
            : scaleSizeToLongEdge(resolvedBaseSize, preset.longEdge);
        return {
          id: preset.id,
          label: `${preset.label} (${size.width} × ${size.height})`,
          badge: preset.badge,
          size,
        };
      }),
    [resolvedBaseSize],
  );

  let activeDialogEntry: {
    cardKey: string;
    index: number;
    card: GalleryCard;
  } | null = null;
  if (activeDialogCardKey !== null) {
    for (let index = 0; index < cards.length; index++) {
      const card = cards[index];
      const cardKey = `${index}:${card.seedLabel}`;
      if (cardKey === activeDialogCardKey) {
        activeDialogEntry = { cardKey, index, card };
        break;
      }
    }
  }

  const isDialogCardReady =
    activeDialogEntry !== null &&
    activeDialogEntry.card.status === "ready" &&
    !exportingKeys.has(activeDialogEntry.cardKey);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isDialogCardReady) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isDialogCardReady]);

  const handlePngClick = useCallback(
    async (cardKey: string, flag: BatchFlag, size?: FlagSize) => {
      setExportingKeys((prev) => {
        const next = new Set(prev);
        next.add(cardKey);
        return next;
      });
      try {
        await onPng(flag, size);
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
          isSingleMode ? "gallery-grid gallery-grid--single" : "gallery-grid"
        }
      >
        {Array.from({ length: slotCount }, (_, index) => {
          const card = index < cards.length ? cards[index] : undefined;
          const status = card?.status ?? "pending";
          const cardKey = card
            ? `${index}:${card.seedLabel}`
            : `placeholder:${index}`;
          const isExportingPng = card ? exportingKeys.has(cardKey) : false;
          const isReady = card?.status === "ready";

          return (
            <article
              key={index}
              className="gallery-card"
              data-index={index}
              data-seed={card?.seedLabel}
              data-status={status}
            >
              <div
                className="gallery-card-media"
                style={status === "error" ? undefined : mediaStyle}
              >
                {card?.status === "ready" && (
                  <img
                    className="gallery-card-image"
                    src={card.previewUrl}
                    width={resolvedBaseSize.width}
                    height={resolvedBaseSize.height}
                    decoding="async"
                    alt={`Flag preview ${index + 1} for seed ${card.seedLabel}`}
                  />
                )}
                {status === "pending" && (
                  <div className="gallery-card-placeholder">
                    <span>{card ? "Rendering preview…" : "Generating flag…"}</span>
                  </div>
                )}
                {card?.status === "error" && (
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

              <div className="gallery-card-footer">
                <div className="gallery-card-meta">
                  <span className="gallery-card-index">#{index + 1}</span>
                  <code className="gallery-card-seed">
                    {card ? card.seedLabel : "Generating…"}
                  </code>
                </div>

                <div className="gallery-card-actions">
                  <button
                    type="button"
                    className="export"
                    disabled={!isReady || isExportingPng}
                    aria-haspopup="dialog"
                    onClick={() => {
                      if (card && isReady) {
                        setActiveDialogCardKey(cardKey);
                      }
                    }}
                  >
                    {isExportingPng ? "Exporting…" : "Export PNG"}
                  </button>
                  <button
                    type="button"
                    className="export"
                    disabled={!isReady}
                    onClick={() => {
                      if (card && isReady) {
                        onSvg(card);
                      }
                    }}
                  >
                    Export SVG (Flat)
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <dialog
        ref={dialogRef}
        className="png-export-dialog"
        aria-labelledby={dialogTitleId}
        {...({ closedby: "any" } as Record<string, string>)}
        onClose={() => {
          pointerDownOutsideRef.current = false;
          setActiveDialogCardKey(null);
        }}
        onPointerDown={(event) => {
          const dialog = dialogRef.current;
          if (!dialog) return;
          pointerDownOutsideRef.current =
            event.target === dialog &&
            isPointOutsideElement(dialog, event.clientX, event.clientY);
        }}
        onPointerUp={(event) => {
          const dialog = dialogRef.current;
          const startedOutside = pointerDownOutsideRef.current;
          pointerDownOutsideRef.current = false;
          if (
            dialog &&
            dialog.open &&
            startedOutside &&
            event.target === dialog &&
            isPointOutsideElement(dialog, event.clientX, event.clientY)
          ) {
            dialog.close();
          }
        }}
        onPointerCancel={() => {
          pointerDownOutsideRef.current = false;
        }}
      >
        {activeDialogEntry && activeDialogEntry.card.status === "ready" && (
          <div className="png-export-dialog-surface">
            <header className="png-export-dialog-header">
              <img
                className="png-export-dialog-thumb"
                src={activeDialogEntry.card.previewUrl}
                alt=""
              />
              <div className="png-export-dialog-heading">
                <h2 id={dialogTitleId} className="png-export-dialog-title">
                  Export PNG Resolution
                </h2>
                <div className="png-export-dialog-meta">
                  <span className="png-export-dialog-index">
                    #{activeDialogEntry.index + 1}
                  </span>
                  <code className="png-export-dialog-seed">
                    {activeDialogEntry.card.seedLabel}
                  </code>
                </div>
              </div>
              <button
                type="button"
                className="png-export-dialog-close"
                aria-label="Close"
                onClick={() => {
                  dialogRef.current?.close();
                }}
              >
                <span aria-hidden="true">×</span>
              </button>
            </header>

            <div className="png-export-dialog-options">
              {qualityOptions.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="png-quality-option"
                  onClick={() => {
                    dialogRef.current?.close();
                    void handlePngClick(
                      activeDialogEntry.cardKey,
                      activeDialogEntry.card,
                      option.size,
                    );
                  }}
                >
                  <span className="png-quality-option-label">
                    {option.label}
                  </span>{" "}
                  <span className="png-quality-option-badge">
                    {option.badge}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
