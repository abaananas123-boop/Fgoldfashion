import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Film,
  Flame,
  Heart,
  Minus,
  Plus,
  Ruler,
  ShoppingBag,
  X,
} from 'lucide-react';
import { Product, SiteConfig, getCategoryFieldLabels } from '../types';
import { formatPKR } from '../utils/currency';
import { detectMediaKind } from '../utils/imageUpload';
import { buildWhatsAppUrl } from '../utils/social';
import { ImagePreviewTriggerButton } from './ImagePreviewProvider';
import { ResilientImage } from './ResilientImage';
import { SizeGuideModal } from './SizeGuideModal';
import { WhatsAppIcon } from './SocialIcons';

interface ProductDetailModalProps {
  product: Product | null;
  allProducts?: Product[];
  selectedVariantId: string;
  socialLinks: SiteConfig['socialLinks'];
  onSelectVariant: (productId: string, variantId: string) => void;
  onSelectProduct?: (product: Product) => void;
  onAddToCart: (
    productId: string,
    variantId: string,
    quantity: number,
    customNote?: string
  ) => void;
  onClose: () => void;
  isWishlisted: boolean;
  onToggleWishlist: (productId: string) => void;
}

type DetailTab = 'actives' | 'ritual' | 'inci';

const COMPLEMENTARY_GROUPS: Record<string, string[]> = {
  Boutique: ['Eastern Wear', 'Artificial Jewellery', 'Western Wear', 'Kids (1M–10Y)'],
  'Eastern Wear': ['Boutique', 'Artificial Jewellery', 'Kids (1M–10Y)', 'Fragrance'],
  'Western Wear': ['Boutique', 'Artificial Jewellery', 'Cosmetics', 'Fragrance'],
  'Artificial Jewellery': ['Boutique', 'Eastern Wear', 'Western Wear', 'Fragrance'],
  'Kids (1M–10Y)': ['Boutique', 'Eastern Wear', 'Western Wear'],
  Skincare: ['Cosmetics', 'Fragrance'],
  Cosmetics: ['Skincare', 'Fragrance', 'Artificial Jewellery'],
  Fragrance: ['Cosmetics', 'Skincare', 'Boutique', 'Artificial Jewellery'],
};

export function ProductDetailModal({
  product,
  allProducts = [],
  selectedVariantId,
  socialLinks,
  onSelectVariant,
  onSelectProduct,
  onAddToCart,
  onClose,
  isWishlisted,
  onToggleWishlist,
}: ProductDetailModalProps) {
  const [quantity, setQuantity] = useState(1);
  const [activeTab, setActiveTab] = useState<DetailTab>('actives');
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [justAdded, setJustAdded] = useState(false);
  const [customSizeNote, setCustomSizeNote] = useState('');
  const [isSizeGuideOpen, setIsSizeGuideOpen] = useState(false);
  const [quickAddedRelatedId, setQuickAddedRelatedId] = useState<string | null>(null);

  const modalScrollRef = useRef<HTMLDivElement | null>(null);
  const relatedRailRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setQuantity(1);
    setActiveTab('actives');
    setActiveMediaIndex(0);
    setJustAdded(false);
    setCustomSizeNote('');
    setIsSizeGuideOpen(false);
    setQuickAddedRelatedId(null);
    if (modalScrollRef.current) {
      modalScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, onClose]);

  const relatedProducts = useMemo(() => {
    if (!product || allProducts.length <= 1) return [];
    const baseCategory = product.category.trim().toLowerCase();
    const baseSubcategory = String(product.subcategory || '').trim().toLowerCase();
    const complementary = COMPLEMENTARY_GROUPS[product.category] ?? [];

    return allProducts
      .filter((candidate) => candidate.id !== product.id)
      .map((candidate) => {
        let score = 0;
        const candCat = candidate.category.trim().toLowerCase();
        const candSub = String(candidate.subcategory || '').trim().toLowerCase();
        if (candCat === baseCategory) {
          score += 6;
          if (baseSubcategory && candSub && candSub === baseSubcategory) {
            score += 5;
          }
        } else if (complementary.includes(candidate.category)) {
          score += 3;
        }
        const priceDiffRatio =
          product.price > 0
            ? Math.abs(candidate.price - product.price) / product.price
            : 1;
        if (priceDiffRatio <= 0.4) score += 1;
        if (candidate.stockQuantity !== 0) score += 1;
        return { candidate, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((entry) => entry.candidate);
  }, [product, allProducts]);

  if (!product) return null;

  const dedicatedVideo = product.videoUrl?.trim() || '';
  const galleryItems = Array.from(
    new Set(
      [
        product.imageUrl,
        ...(product.mediaGallery ?? []),
        ...(dedicatedVideo ? [dedicatedVideo] : []),
      ]
        .map((u) => String(u || '').trim())
        .filter(Boolean)
    )
  );
  const safeIndex = activeMediaIndex < galleryItems.length ? activeMediaIndex : 0;
  const showcaseSrc = galleryItems[safeIndex] || product.imageUrl;
  const isDedicatedVideo = Boolean(dedicatedVideo) && showcaseSrc === dedicatedVideo;

  const stockQty =
    typeof product.stockQuantity === 'number' &&
    Number.isFinite(product.stockQuantity)
      ? Math.max(0, Math.round(product.stockQuantity))
      : null;
  const isOutOfStock = stockQty === 0;
  const isLowStock = stockQty !== null && stockQty > 0 && stockQty <= 5;
  const maxSelectableQty = stockQty !== null && stockQty > 0 ? Math.min(10, stockQty) : 10;

  const fieldLabels = getCategoryFieldLabels(product.category);
  const variantsList = Array.isArray(product.variants) ? product.variants : [];
  const activeVariant =
    variantsList.find((v) => v.id === selectedVariantId) ||
    variantsList[0] || {
      id: 'default',
      name: product.volume || 'Standard',
      detail: '',
      inStock: true,
    };
  const unitPrice = product.price + (activeVariant?.priceDelta ?? 0);
  const productWhatsappUrl =
    socialLinks.showOnProductPage && socialLinks.whatsappNumber
      ? buildWhatsAppUrl(
          socialLinks.whatsappNumber,
          `${socialLinks.whatsappMessage ? `${socialLinks.whatsappMessage} ` : ''}Product: ${product.name} (${activeVariant.name}) — ${formatPKR(unitPrice * quantity)} (Qty ${quantity})`
        )
      : '';

  const handleAdd = () => {
    if (isOutOfStock) return;
    const trimmedCustomNote = product.allowCustomStitching
      ? customSizeNote.trim().slice(0, 240)
      : '';
    onAddToCart(
      product.id,
      activeVariant.id,
      quantity,
      trimmedCustomNote || undefined
    );
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1500);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        ref={modalScrollRef}
        className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-[#FAFAFA] border border-[#E4E4E0] rounded-lg shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-white/95 border border-[#E4E4E0] flex items-center justify-center text-[#141413] hover:bg-[#F2F2F0] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        >
          <X className="w-4 h-4" strokeWidth={1.75} />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
          {/* Sticky Gallery Left */}
          <div className="md:col-span-6 bg-[#F2F2F0] flex flex-col justify-between border-b md:border-b-0 md:border-r border-[#E4E4E0]">
            {(() => {
              const isShowcaseImage =
                !isDedicatedVideo && detectMediaKind(showcaseSrc) === 'image';
              const previewGallery = galleryItems
                .filter(
                  (u) => u !== dedicatedVideo && detectMediaKind(u) === 'image'
                )
                .map((u, idx) => ({
                  src: u,
                  alt:
                    galleryItems.length > 1
                      ? `${product.name} (${idx + 1})`
                      : product.name,
                }));

              return (
                <div className="relative aspect-[4/3] md:aspect-auto md:flex-1 md:min-h-[380px] min-h-[260px] overflow-hidden bg-black/5">
                  <ResilientImage
                    src={showcaseSrc}
                    alt={product.name}
                    fallbackLabel={product.name}
                    autoPlayVideo={true}
                    posterUrl={product.imageUrl}
                    fallbackImageUrl={galleryItems.find(
                      (u) => detectMediaKind(u) === 'image'
                    )}
                    expectedKind={isDedicatedVideo ? 'video' : 'auto'}
                    enableFullPreview={isShowcaseImage}
                    showPreviewBadge={false}
                    previewItems={previewGallery}
                    className="w-full h-full object-cover"
                  />
                  {isShowcaseImage && (
                    <ImagePreviewTriggerButton
                      src={showcaseSrc}
                      alt={product.name}
                      items={previewGallery}
                      label="Full View"
                      size="md"
                      className="absolute bottom-3 right-3 z-10"
                    />
                  )}
                </div>
              );
            })()}

            {galleryItems.length > 1 && (
              <div className="p-3 bg-white border-t border-[#E4E4E0] flex items-center gap-2 overflow-x-auto">
                {galleryItems.map((mediaUrl, idx) => {
                  const isVid =
                    (Boolean(dedicatedVideo) && mediaUrl === dedicatedVideo) ||
                    detectMediaKind(mediaUrl) !== 'image';
                  const isSelected = idx === safeIndex;
                  return (
                    <button
                      key={`${mediaUrl}-${idx}`}
                      type="button"
                      onClick={() => setActiveMediaIndex(idx)}
                      aria-label={`View ${isVid ? 'video' : 'photo'} ${idx + 1}`}
                      aria-pressed={isSelected}
                      className={`relative w-16 h-12 rounded overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                        isSelected
                          ? 'border-[#141413] ring-1 ring-[#141413]'
                          : 'border-[#E4E4E0] opacity-80 hover:opacity-100'
                      }`}
                    >
                      <ResilientImage
                        src={mediaUrl}
                        alt={`${product.name} media ${idx + 1}`}
                        mode="thumb"
                        posterUrl={product.imageUrl}
                        fallbackImageUrl={galleryItems.find((u) => detectMediaKind(u) === 'image')}
                        expectedKind={mediaUrl === dedicatedVideo ? 'video' : 'auto'}
                        className="w-full h-full object-cover"
                      />
                      {isVid && (
                        <span className="absolute inset-x-0 bottom-0 py-0.5 bg-black/75 text-white text-[9px] font-medium flex items-center justify-center gap-0.5 pointer-events-none">
                          <Film className="w-2.5 h-2.5" />
                          <span>Video</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Contiguous Purchase Module Right */}
          <div className="md:col-span-6 p-6 sm:p-8 flex flex-col">
            <div className="text-xs uppercase tracking-wider text-[#5A5A56] mb-2">
              {product.category}
              {product.subcategory ? (
                <>
                  {' '}
                  <span aria-hidden="true">·</span> {product.subcategory}
                </>
              ) : null}{' '}
              <span aria-hidden="true">·</span> {product.volume}
              {product.statusNote ? (
                <>
                  {' '}
                  <span aria-hidden="true">·</span>{' '}
                  <span className="text-[var(--accent)] font-medium">{product.statusNote}</span>
                </>
              ) : null}
            </div>

            <div className="flex items-baseline justify-between gap-4 mb-1">
              <h2
                id="pdp-title"
                className="font-serif text-3xl font-medium text-[#141413] leading-tight"
              >
                {product.name}
              </h2>
              <span className="text-xl font-semibold text-[#141413] tabular-nums shrink-0">
                {formatPKR(unitPrice)}
              </span>
            </div>

            <p className="text-sm text-[#5A5A56] mb-3">{product.subtitle}</p>
            {isLowStock && (
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] mb-3 tabular-nums">
                <Flame className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                <span>Only {stockQty} left — Grab fast before it sells out!</span>
              </p>
            )}
            {isOutOfStock && (
              <p className="text-xs font-semibold text-[#8A8A84] mb-3">
                Currently Sold Out
              </p>
            )}
            <p className="text-sm text-[#141413]/85 leading-relaxed mb-6">
              {product.description}
            </p>

            {(product.allowCustomStitching || product.showSizeGuide) && (
              <div className="flex flex-wrap items-center gap-2 mb-4">
                {product.allowCustomStitching && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200">
                    <Ruler className="w-3.5 h-3.5 shrink-0" />
                    <span>Custom Size Available</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setIsSizeGuideOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-white text-[#141413] border border-[#D4D4CE] hover:border-[#141413] active:scale-95 transition-all cursor-pointer"
                >
                  <Ruler className="w-3 h-3 text-[#5A5A56]" />
                  <span>Size Guide</span>
                </button>
              </div>
            )}

            {/* Variant Selector */}
            <div className="mb-5">
              <div className="flex items-center justify-between text-xs mb-2.5">
                <span className="font-medium text-[#141413]">
                  Selection: {activeVariant.name}
                </span>
                <span className="text-[#5A5A56]">{activeVariant.detail}</span>
              </div>

              <div className="flex flex-wrap gap-2">
                {product.variants.map((variant) => {
                  const isSelected = variant.id === activeVariant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => onSelectVariant(product.id, variant.id)}
                      aria-pressed={isSelected}
                      className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                        isSelected
                          ? 'border-[#141413] bg-[#141413] text-white'
                          : 'border-[#D4D4CE] bg-white text-[#141413] hover:border-[#141413]'
                      }`}
                    >
                      {variant.hex && (
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
                          style={{ backgroundColor: variant.hex }}
                        />
                      )}
                      <span>{variant.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {product.allowCustomStitching && (
              <div className="mb-5 p-3 rounded-lg bg-teal-50/70 border border-teal-200/90 space-y-1.5">
                <label
                  htmlFor="pdp-custom-size-note"
                  className="flex items-center justify-between gap-2 text-xs font-semibold text-teal-900"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Ruler className="w-3.5 h-3.5 text-teal-700" />
                    <span>Custom Size / Measurements (Optional)</span>
                  </span>
                </label>
                {product.sizeGuideNote?.trim() && (
                  <p className="text-[11px] text-teal-800 leading-relaxed">
                    {product.sizeGuideNote.trim()}
                  </p>
                )}
                <input
                  id="pdp-custom-size-note"
                  type="text"
                  maxLength={240}
                  value={customSizeNote}
                  onChange={(e) => setCustomSizeNote(e.target.value)}
                  placeholder='e.g. Chest 38", Waist 32", Length 42" (optional)'
                  className="w-full h-9 px-3 text-xs bg-white border border-teal-200 rounded-md focus:outline-none focus:border-teal-700"
                />
              </div>
            )}

            {/* Contiguous Quantity + Primary Buy CTA */}
            <div className="flex items-center gap-3 pb-6 border-b border-[#E4E4E0]">
              <div className="inline-flex items-center border border-[#D4D4CE] rounded-md bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={isOutOfStock}
                  aria-label="Decrease quantity"
                  className="w-10 h-11 flex items-center justify-center text-[#5A5A56] hover:text-[#141413] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-8 text-center text-sm font-medium tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(maxSelectableQty, q + 1))}
                  disabled={isOutOfStock}
                  aria-label="Increase quantity"
                  className="w-10 h-11 flex items-center justify-center text-[#5A5A56] hover:text-[#141413] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAdd}
                disabled={isOutOfStock}
                className={`flex-1 h-11 px-5 inline-flex items-center justify-center gap-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 ${
                  isOutOfStock
                    ? 'bg-[#E4E4E0] text-[#5A5A56] cursor-not-allowed'
                    : justAdded
                      ? 'bg-[var(--accent)] text-white cursor-pointer'
                      : 'bg-[#141413] text-white hover:bg-[#2B2B29] cursor-pointer'
                }`}
              >
                {isOutOfStock ? (
                  <span>Sold Out</span>
                ) : justAdded ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Added to Bag</span>
                  </>
                ) : (
                  <span className="tabular-nums">
                    Add to Bag — {formatPKR(unitPrice * quantity)}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onToggleWishlist(product.id)}
                aria-label={isWishlisted ? 'Remove from saved' : 'Save product'}
                aria-pressed={isWishlisted}
                className="w-11 h-11 rounded-md border border-[#D4D4CE] bg-white flex items-center justify-center hover:border-[#141413] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <Heart
                  className={`w-4 h-4 ${
                    isWishlisted ? 'fill-[var(--accent)] text-[var(--accent)]' : 'text-[#5A5A56]'
                  }`}
                  strokeWidth={1.75}
                />
              </button>
            </div>

            {productWhatsappUrl && (
              <div className="pt-3">
                <a
                  href={productWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-xs font-medium text-[var(--accent)] hover:underline underline-offset-4"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5" />
                  <span>Order or ask about this product on WhatsApp</span>
                </a>
              </div>
            )}

            {/* Structured Product Details */}
            <div className="pt-5">
              <div className="flex items-center gap-6 border-b border-[#E4E4E0] mb-4">
                {(
                  [
                    {
                      id: 'actives',
                      label: fieldLabels.tab1,
                    },
                    {
                      id: 'ritual',
                      label: fieldLabels.tab2,
                    },
                    {
                      id: 'inci',
                      label: fieldLabels.tab3,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`pb-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none ${
                      activeTab === tab.id
                        ? 'border-[#141413] text-[#141413]'
                        : 'border-transparent text-[#5A5A56] hover:text-[#141413]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {activeTab === 'actives' && (
                <div className="space-y-3">
                  {product.keyActives.map((active) => (
                    <div
                      key={active.name}
                      className="flex items-start justify-between gap-4 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#141413]">{active.name}</p>
                        <p className="text-[#5A5A56] mt-0.5 leading-relaxed">
                          {active.benefit}
                        </p>
                      </div>
                      <span className="font-medium text-[var(--accent)] tabular-nums shrink-0">
                        {active.concentration}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {activeTab === 'ritual' && (
                <div className="space-y-3 text-xs leading-relaxed">
                  <div>
                    <p className="font-semibold text-[#141413]">
                      {fieldLabels.usageHeading}
                    </p>
                    <p className="text-[#5A5A56] mt-0.5">{product.howToUse}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#F0F0EC]">
                    <div>
                      <p className="text-[#5A5A56]">
                        {fieldLabels.audienceHeading}
                      </p>
                      <p className="font-medium text-[#141413] mt-0.5">{product.skinTypes}</p>
                    </div>
                    <div>
                      <p className="text-[#5A5A56]">
                        {fieldLabels.finishHeading}
                      </p>
                      <p className="font-medium text-[#141413] mt-0.5">{product.finish}</p>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'inci' && (
                <p className="text-xs text-[#5A5A56] leading-relaxed">
                  {product.fullIngredients}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Related Items Below Product Details */}
        {relatedProducts.length > 0 && (
          <section
            aria-label="Related items"
            className="border-t border-[#E4E4E0] bg-white px-5 sm:px-8 py-5"
          >
            <div className="flex items-end justify-between gap-3 mb-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#5A5A56] mb-0.5">
                  More from {product.category}
                </p>
                <h3 className="font-serif text-xl sm:text-2xl font-medium text-[#141413]">
                  Related Items
                </h3>
              </div>

              {relatedProducts.length > 2 && (
                <div className="hidden sm:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      relatedRailRef.current?.scrollBy({ left: -320, behavior: 'smooth' })
                    }
                    aria-label="Scroll related items left"
                    className="w-8 h-8 rounded-full border border-[#D4D4CE] bg-white hover:border-[#141413] flex items-center justify-center text-[#141413] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      relatedRailRef.current?.scrollBy({ left: 320, behavior: 'smooth' })
                    }
                    aria-label="Scroll related items right"
                    className="w-8 h-8 rounded-full border border-[#D4D4CE] bg-white hover:border-[#141413] flex items-center justify-center text-[#141413] cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div
              ref={relatedRailRef}
              className="flex gap-3 sm:gap-3.5 overflow-x-auto pb-1 snap-x snap-mandatory scroll-smooth no-scrollbar"
            >
              {relatedProducts.map((rel) => {
                const relStock =
                  typeof rel.stockQuantity === 'number' && Number.isFinite(rel.stockQuantity)
                    ? Math.max(0, Math.round(rel.stockQuantity))
                    : null;
                const relSoldOut = relStock === 0;
                const relAdded = quickAddedRelatedId === rel.id;
                const defaultVariantId = rel.variants[0]?.id || 'default';

                return (
                  <div
                    key={rel.id}
                    className="group w-[156px] sm:w-[178px] shrink-0 snap-start rounded-lg border border-[#E4E4E0] bg-[#FAFAFA] hover:border-[#141413] transition-colors overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProduct?.(rel)}
                      className="text-left flex-1 flex flex-col cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                    >
                      <div className="relative aspect-[4/5] w-full bg-[#F2F2F0] overflow-hidden">
                        <ResilientImage
                          src={rel.imageUrl}
                          alt={rel.name}
                          fallbackLabel={rel.name}
                          mode="card"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        {rel.videoUrl && (
                          <span
                            aria-hidden="true"
                            className="absolute top-2 left-2 w-6 h-6 rounded-full bg-black/65 text-white flex items-center justify-center"
                          >
                            <Film className="w-3 h-3" />
                          </span>
                        )}
                        {relSoldOut && (
                          <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-medium">
                            Sold Out
                          </span>
                        )}
                      </div>

                      <div className="p-2.5 flex-1 flex flex-col">
                        <p className="text-[10px] uppercase tracking-wider text-[#5A5A56] truncate">
                          {rel.subcategory || rel.category}
                        </p>
                        <p className="font-serif text-sm font-medium text-[#141413] line-clamp-2 leading-snug mt-0.5">
                          {rel.name}
                        </p>
                      </div>
                    </button>

                    <div className="px-2.5 pb-2.5 pt-1 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#141413] tabular-nums">
                        {formatPKR(rel.price)}
                      </span>
                      {!relSoldOut && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAddToCart(rel.id, defaultVariantId, 1);
                            setQuickAddedRelatedId(rel.id);
                            window.setTimeout(() => {
                              setQuickAddedRelatedId((prev) =>
                                prev === rel.id ? null : prev
                              );
                            }, 1300);
                          }}
                          aria-label={`Quick add ${rel.name} to bag`}
                          title="Add to Bag"
                          className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                            relAdded
                              ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                              : 'bg-white border-[#D4D4CE] text-[#141413] hover:border-[#141413]'
                          }`}
                        >
                          {relAdded ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Added</span>
                            </>
                          ) : (
                            <>
                              <ShoppingBag className="w-3 h-3" />
                              <span>Bag</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      <SizeGuideModal
        isOpen={isSizeGuideOpen}
        onClose={() => setIsSizeGuideOpen(false)}
        defaultCategory={product.category}
        customNote={product.sizeGuideNote}
      />
    </div>
  );
}
