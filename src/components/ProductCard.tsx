import { memo, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Film,
  Flame,
  Heart,
  Pencil,
  Plus,
  Ruler,
  Trash2,
} from 'lucide-react';
import { Product, SiteVisibilityConfig } from '../types';
import { formatPKR } from '../utils/currency';
import { detectMediaKind } from '../utils/imageUpload';
import { ImagePreviewTriggerButton } from './ImagePreviewProvider';
import { ResilientImage } from './ResilientImage';

interface ProductCardProps {
  product: Product;
  selectedVariantId: string;
  inBagQuantity: number;
  onSelectVariant: (productId: string, variantId: string) => void;
  onAddToCart: (productId: string, variantId: string) => void;
  onOpenDetail: (product: Product) => void;
  isWishlisted: boolean;
  onToggleWishlist: (productId: string) => void;
  isHomeEditMode?: boolean;
  visibility?: SiteVisibilityConfig;
  onToggleVisibility?: (key: keyof SiteVisibilityConfig) => void;
  onQuickEditProduct?: (product: Product) => void;
  onQuickDeleteProduct?: (productId: string) => void;
}

export const ProductCard = memo(function ProductCard({
  product,
  selectedVariantId,
  inBagQuantity,
  onSelectVariant,
  onAddToCart,
  onOpenDetail,
  isWishlisted,
  onToggleWishlist,
  isHomeEditMode = false,
  visibility,
  onToggleVisibility,
  onQuickEditProduct,
  onQuickDeleteProduct,
}: ProductCardProps) {
  const [justAdded, setJustAdded] = useState(false);
  const [heartPopping, setHeartPopping] = useState(false);
  const heartTimerRef = useRef<number | null>(null);
  const [mediaIdx, setMediaIdx] = useState(0);
  const [brokenMediaUrls, setBrokenMediaUrls] = useState<string[]>([]);

  useEffect(() => {
    return () => {
      if (heartTimerRef.current !== null) {
        window.clearTimeout(heartTimerRef.current);
      }
    };
  }, []);

  const showWishlistBtn = visibility?.showCardWishlistBtn ?? true;
  const showDescription = visibility?.showCardDescription ?? true;
  const showQuickAddBtn = visibility?.showCardQuickAddBtn ?? true;
  const showDetailsBtn = visibility?.showCardDetailsBtn ?? true;

  const dedicatedVideo = product.videoUrl?.trim() || '';
  const hasDirectPlayableVideo =
    Boolean(dedicatedVideo) && detectMediaKind(dedicatedVideo, 'video') === 'video';
  const orderedRawMedia = hasDirectPlayableVideo
    ? [dedicatedVideo, product.imageUrl, ...(product.mediaGallery ?? [])]
    : [
        product.imageUrl,
        ...(product.mediaGallery ?? []),
        ...(dedicatedVideo ? [dedicatedVideo] : []),
      ];

  const allMediaItems = Array.from(
    new Set(
      orderedRawMedia
        .map((u) => String(u || '').trim())
        .filter(Boolean)
    )
  );
  const validMediaItems = allMediaItems.filter((u) => !brokenMediaUrls.includes(u));
  const mediaItems = validMediaItems.length > 0 ? validMediaItems : allMediaItems;
  const safeMediaIdx = mediaIdx < mediaItems.length ? mediaIdx : 0;
  const displayMediaSrc = mediaItems[safeMediaIdx] || product.imageUrl;
  const isDedicatedVideoActive =
    Boolean(dedicatedVideo) && displayMediaSrc === dedicatedVideo;
  const isDisplayingVideo =
    isDedicatedVideoActive || detectMediaKind(displayMediaSrc) !== 'image';

  const variantsList = Array.isArray(product.variants) ? product.variants : [];
  const activeVariant =
    variantsList.find((v) => v.id === selectedVariantId) ||
    variantsList[0] || {
      id: 'default',
      name: product.volume || 'Standard',
      detail: '',
      inStock: true,
    };
  const effectivePrice = product.price + (activeVariant?.priceDelta ?? 0);

  const stockQty =
    typeof product.stockQuantity === 'number' &&
    Number.isFinite(product.stockQuantity)
      ? Math.max(0, Math.round(product.stockQuantity))
      : null;
  const isOutOfStock = stockQty === 0;
  const isLowStock = stockQty !== null && stockQty > 0 && stockQty <= 5;

  const handleQuickAdd = () => {
    if (isOutOfStock) return;
    onAddToCart(product.id, activeVariant.id);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1200);
  };

  const handleWishlistClick = () => {
    onToggleWishlist(product.id);
    if (heartTimerRef.current !== null) {
      window.clearTimeout(heartTimerRef.current);
    }
    setHeartPopping(false);
    window.requestAnimationFrame(() => {
      setHeartPopping(true);
      heartTimerRef.current = window.setTimeout(() => {
        setHeartPopping(false);
        heartTimerRef.current = null;
      }, 380);
    });
  };

  return (
    <article className="glass-surface group flex flex-col rounded-2xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--accent)]/45">
      {/* 4:3 Studio Product Photography & Muted Autoplay Video */}
      <div className="relative aspect-[4/3] bg-[#F4F6FA] overflow-hidden border-b border-black/5">
        {isDisplayingVideo ? (
          <div className="block w-full h-full">
            <ResilientImage
              src={displayMediaSrc}
              alt={`${product.name} — ${product.subtitle}`}
              fallbackLabel={product.name}
              mode="card"
              autoPlayVideo={true}
              posterUrl={product.imageUrl}
              fallbackImageUrl={validMediaItems.find((u) => detectMediaKind(u) === 'image')}
              expectedKind={isDedicatedVideoActive ? 'video' : 'auto'}
              onMediaError={() => {
                if (validMediaItems.length > 1) {
                  setBrokenMediaUrls((prev) =>
                    prev.includes(displayMediaSrc) ? prev : [...prev, displayMediaSrc]
                  );
                }
              }}
              className="w-full h-full object-contain"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            aria-label={`View details for ${product.name}`}
            className="block w-full h-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
          >
            <ResilientImage
              src={displayMediaSrc}
              alt={`${product.name} — ${product.subtitle}`}
              fallbackLabel={product.name}
              onMediaError={() => {
                if (validMediaItems.length > 1) {
                  setBrokenMediaUrls((prev) =>
                    prev.includes(displayMediaSrc) ? prev : [...prev, displayMediaSrc]
                  );
                }
              }}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          </button>
        )}

        {/* Direct Home Edit Controls for Manager */}
        {isHomeEditMode && (
          <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
            {onQuickEditProduct && (
              <button
                type="button"
                onClick={() => onQuickEditProduct(product)}
                aria-label={`Edit ${product.name}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-white/95 text-[#141413] border border-[#D4D4CE] rounded-md hover:border-[#141413] cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                <span>Edit</span>
              </button>
            )}
            {onQuickDeleteProduct && (
              <button
                type="button"
                onClick={() => onQuickDeleteProduct(product.id)}
                aria-label={`Delete ${product.name}`}
                className="p-1.5 bg-white/95 text-[#5A5A56] hover:text-[var(--accent)] border border-[#D4D4CE] rounded-md cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Full Picture Preview affordance */}
        {showWishlistBtn && !isDisplayingVideo && (
          <ImagePreviewTriggerButton
            src={displayMediaSrc}
            alt={product.name}
            items={mediaItems
              .filter((u) => detectMediaKind(u) === 'image')
              .map((u, idx) => ({
                src: u,
                alt: mediaItems.length > 1 ? `${product.name} (${idx + 1})` : product.name,
              }))}
            className="glass-btn-contrary-frost absolute top-3 right-[60px] z-10 w-10 h-10"
          />
        )}

        {/* Wishlist affordance */}
        {showWishlistBtn && (
          <button
            type="button"
            onClick={handleWishlistClick}
            aria-label={isWishlisted ? `Remove ${product.name} from saved` : `Save ${product.name}`}
            aria-pressed={isWishlisted}
            className={`glass-btn-contrary-frost absolute z-10 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer active:scale-90 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
              isDisplayingVideo ? 'top-3 left-3' : 'top-3 right-3'
            } ${isDisplayingVideo && isHomeEditMode ? 'top-14 left-3' : ''}`}
          >
            <Heart
              className={`w-4 h-4 transition-all duration-200 ${
                heartPopping ? 'animate-heart-pop' : ''
              } ${
                isWishlisted
                  ? 'fill-[var(--accent)] text-[var(--accent)] scale-105'
                  : 'text-slate-700 scale-100'
              }`}
              strokeWidth={1.75}
            />
          </button>
        )}

        {/* Multi-Media & Video Controls when product has multiple photos/videos */}
        {mediaItems.length > 1 && (
          <>
            <button
              type="button"
              onClick={() =>
                setMediaIdx(
                  (safeMediaIdx - 1 + mediaItems.length) % mediaItems.length
                )
              }
              aria-label={`Previous media for ${product.name}`}
              className={`group/prev glass-btn-contrary-frost absolute left-2.5 z-10 w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                isDisplayingVideo ? 'top-1/2 -translate-y-1/2' : 'bottom-3'
              }`}
            >
              <ChevronLeft className="w-4 h-4 transition-transform duration-200 group-hover/prev:-translate-x-0.5" />
            </button>
            <button
              type="button"
              onClick={() => setMediaIdx((safeMediaIdx + 1) % mediaItems.length)}
              aria-label={`Next media for ${product.name}`}
              className={`group/next glass-btn-contrary-frost absolute right-2.5 z-10 min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg cursor-pointer tabular-nums ${
                isDisplayingVideo ? 'top-1/2 -translate-y-1/2' : 'bottom-3 right-3'
              }`}
            >
              {dedicatedVideo && !isDedicatedVideoActive ? (
                <>
                  <Film className="w-3 h-3 text-[var(--accent)]" />
                  <span>
                    {safeMediaIdx + 1}/{mediaItems.length}
                  </span>
                </>
              ) : (
                <span>
                  {safeMediaIdx + 1}/{mediaItems.length}
                </span>
              )}
              <ChevronRight className="w-3 h-3 transition-transform duration-200 group-hover/next:translate-x-0.5" />
            </button>
          </>
        )}
      </div>

      {/* Card Body with identical field order across all cards */}
      <div className="p-5 flex flex-col flex-1">
        {/* Unboxed quiet metadata line */}
        <div className="flex items-center justify-between gap-2 text-xs text-slate-600 mb-1.5">
          <span className="uppercase tracking-wider truncate">
            {product.category}
            {product.subcategory ? (
              <>
                {' '}
                <span aria-hidden="true">·</span> {product.subcategory}
              </>
            ) : null}{' '}
            <span aria-hidden="true">·</span> {product.volume}
          </span>
          {product.statusNote && (
            <span className="text-[var(--accent)] font-medium whitespace-nowrap shrink-0">
              {product.statusNote}
            </span>
          )}
        </div>

        {/* Product Title & Price baseline */}
        <div className="flex items-baseline justify-between gap-3 mb-2">
          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="text-left font-serif text-xl font-medium text-[#141413] hover:text-[var(--accent)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-sm"
          >
            {product.name}
          </button>
          <div className="flex items-baseline gap-1.5 shrink-0">
            {typeof product.compareAtPrice === 'number' &&
              product.compareAtPrice > effectivePrice && (
                <span className="text-[11px] text-slate-400 line-through tabular-nums">
                  {formatPKR(product.compareAtPrice)}
                </span>
              )}
            <span className="text-[15px] font-bold text-[#141413] tabular-nums">
              {formatPKR(effectivePrice)}
            </span>
          </div>
        </div>

        {/* Low Stock Urgency Prompt (<= 5 remaining) */}
        {isLowStock && (
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] mb-2 tabular-nums">
            <Flame className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
            <span>
              Only {stockQty} left — Grab fast!
            </span>
          </p>
        )}
        {isOutOfStock && (
          <p className="text-xs font-medium text-slate-500 mb-2">
            Currently Sold Out
          </p>
        )}

        {product.allowCustomStitching && (
          <div className="mb-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-teal-50/90 text-teal-800 border border-teal-200/90">
              <Ruler className="w-3 h-3 shrink-0" strokeWidth={2} />
              <span>Custom Size Available</span>
            </span>
          </div>
        )}

        {/* Concise description */}
        {showDescription && (
          <div className="flex items-start gap-1.5 mb-4">
            <p className="text-sm text-slate-600 leading-relaxed line-clamp-2 flex-1">
              {product.description}
            </p>
            {isHomeEditMode && onToggleVisibility && (
              <button
                type="button"
                onClick={() => onToggleVisibility('showCardDescription')}
                aria-label="Hide card descriptions"
                title="Hide descriptions on cards"
                className="p-1 rounded-full bg-white/90 border border-slate-300 text-slate-600 hover:text-[var(--accent)] cursor-pointer shrink-0"
              >
                <EyeOff className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* Shade or Size Selector */}
        <div className="mt-auto pt-3 border-t border-slate-900/10">
          <div className="flex items-center justify-between gap-2 mb-3.5 min-h-[32px]">
            <span className="text-xs text-slate-600 truncate">
              {activeVariant.name}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
              {variantsList.map((variant) => {
                const isSelected = variant.id === activeVariant.id;
                if (variant.hex) {
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => onSelectVariant(product.id, variant.id)}
                      aria-label={`Select shade ${variant.name}`}
                      aria-pressed={isSelected}
                      title={`${variant.name} — ${variant.detail}`}
                      className={`w-6 h-6 rounded-full transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 ${
                        isSelected
                          ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--surface-bg)] scale-105'
                          : 'border border-black/15 hover:scale-105'
                      }`}
                      style={{ backgroundColor: variant.hex }}
                    />
                  );
                }

                const shortLabel = variant.name.includes('(')
                  ? variant.name.split('(')[0].trim()
                  : variant.name.split(' ').slice(0, 2).join(' ');

                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => onSelectVariant(product.id, variant.id)}
                    aria-pressed={isSelected}
                    className={`min-h-[32px] px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                      isSelected
                        ? 'glass-btn-contrary-navy'
                        : 'glass-btn-contrary-frost'
                    }`}
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Card Actions (Contrary Frosted Glass Buttons) */}
          {(showQuickAddBtn || showDetailsBtn) && (
            <div className="flex items-center gap-2">
              {showQuickAddBtn && (
                <div className="flex-1 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleQuickAdd}
                    disabled={isOutOfStock}
                    aria-label={`Quick add ${product.name} (${activeVariant.name}) to bag`}
                    className={`group/quickadd flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold rounded-xl whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 ${
                      isOutOfStock
                        ? 'bg-slate-200/80 text-slate-500 cursor-not-allowed'
                        : 'glass-btn-primary cursor-pointer'
                    }`}
                  >
                    {isOutOfStock ? (
                      <span>Sold Out</span>
                    ) : justAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5 animate-btn-pop" strokeWidth={2.5} />
                        <span>Added</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5 transition-transform duration-200 group-hover/quickadd:rotate-90" strokeWidth={2} />
                        <span className="tabular-nums">
                          {inBagQuantity > 0 ? `Quick Add (${inBagQuantity})` : 'Quick Add'}
                        </span>
                      </>
                    )}
                  </button>
                  {isHomeEditMode && onToggleVisibility && (
                    <button
                      type="button"
                      onClick={() => onToggleVisibility('showCardQuickAddBtn')}
                      aria-label="Hide Quick Add button on cards"
                      title="Hide Quick Add button"
                      className="p-1.5 rounded-full bg-white/90 border border-slate-300 text-slate-600 hover:text-[var(--accent)] cursor-pointer shrink-0"
                    >
                      <EyeOff className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              {showDetailsBtn && (
                <div className={`flex items-center gap-1 ${!showQuickAddBtn ? 'flex-1' : ''}`}>
                  <button
                    type="button"
                    onClick={() => onOpenDetail(product)}
                    className={`glass-btn-contrary-teal min-h-[42px] py-2.5 px-4 text-xs font-semibold rounded-xl whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                      !showQuickAddBtn ? 'flex-1' : ''
                    }`}
                  >
                    Details
                  </button>
                  {isHomeEditMode && onToggleVisibility && (
                    <button
                      type="button"
                      onClick={() => onToggleVisibility('showCardDetailsBtn')}
                      aria-label="Hide Details button on cards"
                      title="Hide Details button"
                      className="p-1.5 rounded-full bg-white/90 border border-slate-300 text-slate-600 hover:text-[var(--accent)] cursor-pointer shrink-0"
                    >
                      <EyeOff className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
});
