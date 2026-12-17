import {
  ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ImagePreviewContext,
  OpenImagePreviewOptions,
  PreviewMediaItem,
  useImagePreview,
} from '../context/imagePreviewContext';
import { detectMediaKind, normalizeMediaUrl } from '../utils/imageUpload';
import { isInAppSocialBrowser, sanitizeSafeMediaHref } from '../utils/social';
import { ResilientImage } from './ResilientImage';

export type { OpenImagePreviewOptions, PreviewMediaItem };
export { useImagePreview };

function dedupePreviewItems(
  src: string,
  alt: string | undefined,
  rawItems?: PreviewMediaItem[]
): { items: PreviewMediaItem[]; startIndex: number } {
  const normalizedMain = normalizeMediaUrl(src);
  const candidates: PreviewMediaItem[] = [];
  const seen = new Set<string>();

  const pushCandidate = (rawSrc: string, rawAlt?: string) => {
    const clean = normalizeMediaUrl(rawSrc);
    if (!clean || seen.has(clean)) return;
    if (detectMediaKind(clean) !== 'image') return;
    seen.add(clean);
    candidates.push({ src: clean, alt: rawAlt?.trim() || alt });
  };

  if (Array.isArray(rawItems) && rawItems.length > 0) {
    for (const item of rawItems) {
      pushCandidate(item.src, item.alt);
    }
  }

  if (normalizedMain) {
    const existingIdx = candidates.findIndex((c) => c.src === normalizedMain);
    if (existingIdx === -1) {
      pushCandidate(normalizedMain, alt);
    }
  }

  const foundIndex = normalizedMain
    ? candidates.findIndex((c) => c.src === normalizedMain)
    : 0;

  return {
    items: candidates,
    startIndex: foundIndex >= 0 ? foundIndex : 0,
  };
}

export function ImagePreviewProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<PreviewMediaItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<number>(0);

  const closeImagePreview = useCallback(() => {
    setIsOpen(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const openImagePreview = useCallback((options: OpenImagePreviewOptions) => {
    const { items: cleanItems, startIndex } = dedupePreviewItems(
      options.src,
      options.alt,
      options.items
    );
    if (cleanItems.length === 0) return;

    const requestedIdx =
      typeof options.initialIndex === 'number' &&
      options.initialIndex >= 0 &&
      options.initialIndex < cleanItems.length
        ? options.initialIndex
        : startIndex;

    setItems(cleanItems);
    setActiveIndex(requestedIdx);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsOpen(true);
  }, []);

  const goPrev = useCallback(() => {
    if (items.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [items.length]);

  const goNext = useCallback(() => {
    if (items.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % items.length);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [items.length]);

  const adjustZoom = useCallback((delta: number) => {
    setZoom((prev) => {
      const next = Math.min(3.5, Math.max(1, Number((prev + delta).toFixed(2))));
      if (next <= 1) {
        setPan({ x: 0, y: 0 });
      }
      return next;
    });
  }, []);

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeImagePreview();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        adjustZoom(0.5);
      } else if (e.key === '-') {
        e.preventDefault();
        adjustZoom(-0.5);
      } else if (e.key === '0') {
        e.preventDefault();
        resetView();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, closeImagePreview, goPrev, goNext, adjustZoom, resetView]);

  const safeIndex = activeIndex < items.length ? activeIndex : 0;
  const activeItem = items[safeIndex];
  const canOpenExternally =
    Boolean(activeItem?.src) &&
    !activeItem.src.startsWith('data:') &&
    !activeItem.src.startsWith('blob:');

  const handleStageDoubleClick = () => {
    if (zoom > 1) {
      resetView();
    } else {
      setZoom(2);
    }
  };

  return (
    <ImagePreviewContext.Provider value={{ openImagePreview, closeImagePreview }}>
      {children}

      {isOpen && activeItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.alt || 'Full picture preview'}
          onClick={closeImagePreview}
          className="fixed inset-0 z-[150] bg-black/94 backdrop-blur-sm flex flex-col text-white select-none"
        >
          {/* Top Toolbar */}
          <header
            onClick={(e) => e.stopPropagation()}
            className="px-3.5 sm:px-5 h-14 border-b border-white/10 bg-black/45 flex items-center justify-between gap-3 shrink-0"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {items.length > 1 && (
                <span className="px-2 py-0.5 rounded bg-white/15 text-white text-xs font-semibold tabular-nums shrink-0">
                  {safeIndex + 1} / {items.length}
                </span>
              )}
              <p className="text-xs sm:text-sm font-medium text-white/90 truncate">
                {activeItem.alt || 'Picture Full Preview'}
              </p>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => adjustZoom(-0.5)}
                disabled={zoom <= 1}
                aria-label="Zoom out"
                title="Zoom out"
                className="w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <ZoomOut className="w-4 h-4" />
              </button>

              <span className="min-w-[44px] text-center text-xs font-medium text-white/80 tabular-nums">
                {Math.round(zoom * 100)}%
              </span>

              <button
                type="button"
                onClick={() => adjustZoom(0.5)}
                disabled={zoom >= 3.5}
                aria-label="Zoom in"
                title="Zoom in"
                className="w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <ZoomIn className="w-4 h-4" />
              </button>

              {zoom > 1 && (
                <button
                  type="button"
                  onClick={resetView}
                  aria-label="Reset zoom"
                  title="Reset zoom"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}

              {canOpenExternally &&
                sanitizeSafeMediaHref(activeItem.src) && (
                  <a
                    href={sanitizeSafeMediaHref(activeItem.src)}
                    target={isInAppSocialBrowser() ? undefined : '_blank'}
                    rel={isInAppSocialBrowser() ? undefined : 'noopener noreferrer'}
                    aria-label="Open original image in new tab"
                    title="Open original photo"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}

              <button
                type="button"
                onClick={closeImagePreview}
                aria-label="Close full picture preview"
                title="Close (Esc)"
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition-colors ml-1"
              >
                <X className="w-4 h-4" strokeWidth={2.25} />
              </button>
            </div>
          </header>

          {/* Main Image Canvas */}
          <div
            className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden p-3 sm:p-6"
            onWheel={(e) => {
              if (Math.abs(e.deltaY) < 4) return;
              adjustZoom(e.deltaY < 0 ? 0.25 : -0.25);
            }}
            onPointerDown={(e) => {
              if (zoom > 1) {
                e.stopPropagation();
                setIsDragging(true);
                dragStartRef.current = {
                  x: e.clientX,
                  y: e.clientY,
                  panX: pan.x,
                  panY: pan.y,
                };
              } else {
                swipeStartRef.current = { x: e.clientX, y: e.clientY };
              }
            }}
            onPointerMove={(e) => {
              if (!isDragging || !dragStartRef.current) return;
              const dx = e.clientX - dragStartRef.current.x;
              const dy = e.clientY - dragStartRef.current.y;
              setPan({
                x: dragStartRef.current.panX + dx,
                y: dragStartRef.current.panY + dy,
              });
            }}
            onPointerUp={(e) => {
              if (isDragging) {
                setIsDragging(false);
                dragStartRef.current = null;
                return;
              }
              if (swipeStartRef.current) {
                const dx = e.clientX - swipeStartRef.current.x;
                const dy = e.clientY - swipeStartRef.current.y;
                swipeStartRef.current = null;
                if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) && items.length > 1) {
                  if (dx < 0) goNext();
                  else goPrev();
                }
              }
            }}
            onPointerCancel={() => {
              setIsDragging(false);
              dragStartRef.current = null;
              swipeStartRef.current = null;
            }}
          >
            <div
              onClick={(e) => {
                e.stopPropagation();
                const now = Date.now();
                if (now - lastTapRef.current < 280) {
                  handleStageDoubleClick();
                  lastTapRef.current = 0;
                } else {
                  lastTapRef.current = now;
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                handleStageDoubleClick();
              }}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                cursor: zoom > 1 ? (isDragging ? 'grabbing' : 'grab') : 'zoom-in',
              }}
              className="max-w-full max-h-full flex items-center justify-center transition-transform duration-150 ease-out"
            >
              <ResilientImage
                src={activeItem.src}
                alt={activeItem.alt || 'Full picture preview'}
                fallbackLabel={activeItem.alt || 'Preview'}
                disablePreview
                className="max-w-[94vw] max-h-[76vh] sm:max-h-[80vh] w-auto h-auto object-contain rounded shadow-2xl"
              />
            </div>

            {items.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goPrev();
                  }}
                  aria-label="Previous picture"
                  className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors shadow-lg"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    goNext();
                  }}
                  aria-label="Next picture"
                  className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors shadow-lg"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          {/* Bottom Thumbnail Filmstrip (multi-image) or Hint */}
          <footer
            onClick={(e) => e.stopPropagation()}
            className="px-4 py-2.5 border-t border-white/10 bg-black/55 shrink-0"
          >
            {items.length > 1 ? (
              <div className="flex items-center justify-center gap-2 overflow-x-auto py-0.5">
                {items.map((item, idx) => {
                  const isCurrent = idx === safeIndex;
                  return (
                    <button
                      key={`${item.src.slice(0, 32)}-${idx}`}
                      type="button"
                      onClick={() => {
                        setActiveIndex(idx);
                        resetView();
                      }}
                      aria-label={`Preview image ${idx + 1}`}
                      className={`w-12 h-12 rounded-md overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                        isCurrent
                          ? 'border-[#F85606] ring-2 ring-[#F85606]/50 scale-105'
                          : 'border-white/25 opacity-65 hover:opacity-100'
                      }`}
                    >
                      <ResilientImage
                        src={item.src}
                        alt={item.alt || `Thumbnail ${idx + 1}`}
                        mode="thumb"
                        disablePreview
                        className="w-full h-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-center text-[11px] text-white/60">
                Double-tap or use + / - to zoom · Tap outside or press Esc to close
              </p>
            )}
          </footer>
        </div>
      )}
    </ImagePreviewContext.Provider>
  );
}

interface ImagePreviewTriggerButtonProps {
  src: string;
  alt?: string;
  items?: PreviewMediaItem[];
  initialIndex?: number;
  label?: string;
  className?: string;
  size?: 'xs' | 'sm' | 'md';
}

export function ImagePreviewTriggerButton({
  src,
  alt,
  items,
  initialIndex,
  label,
  className = '',
  size = 'sm',
}: ImagePreviewTriggerButtonProps) {
  const { openImagePreview } = useImagePreview();
  const cleanSrc = normalizeMediaUrl(src);
  if (!cleanSrc || detectMediaKind(cleanSrc) !== 'image') return null;

  const sizeClass =
    size === 'xs'
      ? 'w-6 h-6'
      : size === 'md'
        ? 'px-2.5 py-1.5 gap-1.5 text-xs'
        : 'w-8 h-8';

  const iconSize = size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openImagePreview({
          src: cleanSrc,
          alt,
          items,
          initialIndex,
        });
      }}
      aria-label={`Full preview${alt ? `: ${alt}` : ''}`}
      title="Full picture preview"
      className={`inline-flex items-center justify-center rounded-full bg-white/92 hover:bg-white text-[#141413] hover:text-[#F85606] border border-[#D4D4CE] shadow-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F85606] ${sizeClass} ${className}`}
    >
      <Maximize2 className={iconSize} strokeWidth={2} />
      {label && <span className="font-medium whitespace-nowrap">{label}</span>}
    </button>
  );
}
