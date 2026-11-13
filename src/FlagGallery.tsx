import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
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
  pending: boolean;
  baseSize?: FlagSize;
  onPng: (flag: BatchFlag, size?: FlagSize) => Promise<void>;
  onSvg: (flag: BatchFlag) => void;
  onRetry: (flag: BatchFlag) => void;
}>;

const DEFAULT_BASE_SIZE: FlagSize = { width: 768, height: 512 };

const PNG_QUALITY_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  longEdge: number | null;
}> = [
  { id: "original", label: "Original", longEdge: null },
  { id: "hd", label: "HD 720p", longEdge: 1280 },
  { id: "fhd", label: "Full HD 1080p", longEdge: 1920 },
  { id: "2k", label: "2K QHD", longEdge: 2560 },
  { id: "4k", label: "4K UHD", longEdge: 3840 },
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

/**
 * Renders generated flags sequentially in a responsive grid with per-card
 * PNG quality menu / SVG downloads and error retry controls.
 */
export function FlagGallery(props: FlagGalleryProps): JSX.Element {
  const { cards, pending, baseSize, onPng, onSvg, onRetry } = props;
  const galleryId = useId();
  const [exportingKeys, setExportingKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [openMenuCardKey, setOpenMenuCardKey] = useState<string | null>(null);
  const openMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const openTriggerButtonRef = useRef<HTMLButtonElement | null>(null);

  const resolvedBaseSize = baseSize ?? DEFAULT_BASE_SIZE;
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
          size,
        };
      }),
    [resolvedBaseSize],
  );

  useEffect(() => {
    if (openMenuCardKey === null) return;

    const handlePointerDown = (event: PointerEvent) => {
      const container = openMenuContainerRef.current;
      if (container && !container.contains(event.target as Node)) {
        setOpenMenuCardKey(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      const wasFocusedInside =
        openMenuContainerRef.current?.contains(document.activeElement) ?? false;
      setOpenMenuCardKey(null);
      if (wasFocusedInside) {
        openTriggerButtonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuCardKey]);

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
          cards.length === 1 ? "gallery-grid gallery-grid--single" : "gallery-grid"
        }
      >
        {cards.map((card, index) => {
          const cardKey = `${index}:${card.seedLabel}`;
          const isExportingPng = exportingKeys.has(cardKey);
          const isReady = card.status === "ready";
          const isMenuOpen =
            openMenuCardKey === cardKey && isReady && !isExportingPng;
          const menuId = `${galleryId}-png-menu-${index}`;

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

              <div
                className="gallery-card-actions"
                ref={isMenuOpen ? openMenuContainerRef : undefined}
              >
                <button
                  ref={isMenuOpen ? openTriggerButtonRef : undefined}
                  type="button"
                  className="export"
                  disabled={!isReady || isExportingPng}
                  aria-haspopup="menu"
                  aria-expanded={isMenuOpen}
                  aria-controls={isMenuOpen ? menuId : undefined}
                  onClick={() => {
                    setOpenMenuCardKey((prev) =>
                      prev === cardKey ? null : cardKey,
                    );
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

                {isMenuOpen && (
                  <div
                    id={menuId}
                    className="png-quality-menu"
                    role="menu"
                    aria-label={`PNG export resolution for flag ${index + 1}`}
                  >
                    {qualityOptions.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        role="menuitem"
                        className="png-quality-option"
                        onClick={() => {
                          setOpenMenuCardKey(null);
                          void handlePngClick(cardKey, card, option.size);
                        }}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
