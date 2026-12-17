import {
  ChevronRight,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Truck,
  Zap,
} from 'lucide-react';
import { Product, SectionAlign, SiteConfig, SiteVisibilityConfig } from '../types';
import { formatPKR } from '../utils/currency';
import { detectMediaKind } from '../utils/imageUpload';
import { ImagePreviewTriggerButton } from './ImagePreviewProvider';
import { InlineEditControls, RestoreHiddenPill } from './InlineEditControls';
import { QuickSingleFieldSpec } from './Header';
import { ResilientImage } from './ResilientImage';

interface MarketplaceShowcaseSectionProps {
  products: Product[];
  freeShippingThreshold: number;
  catalogSection?: SiteConfig['catalogSection'];
  visibility?: SiteVisibilityConfig;
  isAdmin?: boolean;
  isHomeEditMode?: boolean;
  alignment?: SectionAlign;
  onInspectProduct: (product: Product) => void;
  onQuickAddToCart: (productId: string, variantId: string) => void;
  onShopMore: () => void;
  onAddFirstProduct?: () => void;
  onEditProduct?: (product: Product) => void;
  onDeleteProduct?: (productId: string) => void;
  onEditFlashSaleConfig?: () => void;
  onToggleFlashSale?: () => void;
  onToggleChoiceStrip?: () => void;
  onToggleVisibility?: (key: keyof SiteVisibilityConfig) => void;
  onQuickEditField?: (spec: QuickSingleFieldSpec) => void;
}

export function MarketplaceShowcaseSection({
  products,
  freeShippingThreshold,
  catalogSection,
  visibility,
  isAdmin = false,
  isHomeEditMode = false,
  alignment = 'left',
  onInspectProduct,
  onQuickAddToCart,
  onShopMore,
  onAddFirstProduct,
  onEditProduct,
  onDeleteProduct,
  onEditFlashSaleConfig,
  onToggleFlashSale,
  onToggleChoiceStrip,
  onToggleVisibility,
  onQuickEditField,
}: MarketplaceShowcaseSectionProps) {
  const showFlashSale = visibility?.showFlashSaleSection ?? true;
  const showFlashSaleHeading = visibility?.showFlashSaleHeading ?? true;
  const showFlashSaleCtaBtn = visibility?.showFlashSaleCtaBtn ?? true;
  const showFlashSaleQuickAddBtn = visibility?.showFlashSaleQuickAddBtn ?? true;

  const showChoice = visibility?.showChoiceStrip ?? true;
  const showChoiceHeading = visibility?.showChoiceHeading ?? true;
  const showChoiceDeliveryNote = visibility?.showChoiceDeliveryNote ?? true;
  const showChoiceCtaBtn = visibility?.showChoiceCtaBtn ?? true;

  const toggleVis = (key: keyof SiteVisibilityConfig, fallback?: () => void) => {
    if (onToggleVisibility) onToggleVisibility(key);
    else if (fallback) fallback();
  };

  if (!showFlashSale && !showChoice && !isHomeEditMode) {
    return null;
  }

  const configuredFlashIds = catalogSection?.flashSaleProductIds ?? [];
  const flashSaleProducts =
    configuredFlashIds.length > 0
      ? configuredFlashIds
          .map((id) => products.find((p) => p.id === id))
          .filter((p): p is Product => Boolean(p))
          .slice(0, 6)
      : products.slice(0, 6);

  const configuredChoiceIds = catalogSection?.choiceProductIds ?? [];
  const choiceRowProducts =
    configuredChoiceIds.length > 0
      ? configuredChoiceIds
          .map((id) => products.find((p) => p.id === id))
          .filter((p): p is Product => Boolean(p))
          .slice(0, 3)
      : products.length > 3
        ? products.slice(3, 6)
        : products.slice(0, 3);

  const flashTitle = catalogSection?.flashSaleTitle?.trim() || 'Flash Sale';
  const flashBadge = catalogSection?.flashSaleBadge?.trim() || 'Top Picks';
  const flashCta = catalogSection?.flashSaleCtaLabel?.trim() || 'Shop More';

  const choiceBadge = catalogSection?.choiceBadge?.trim() || 'CHOICE';
  const choiceHeading = catalogSection?.choiceHeading?.trim() || 'Curated Picks';
  const choiceDelivery =
    catalogSection?.choiceFreeDeliveryText?.trim() ||
    `Free Delivery ${formatPKR(freeShippingThreshold)}+`;
  const choiceCta =
    catalogSection?.choiceCtaLabel?.trim() || 'Shop Now | All Departments';

  return (
    <section
      id="flash-sale"
      aria-label="Flash Sale and Choice curated picks"
      className={`max-w-6xl mx-auto px-4 sm:px-6 pt-3 pb-2 space-y-5 ${
        alignment === 'center'
          ? 'text-center'
          : alignment === 'right'
            ? 'text-right'
            : 'text-left'
      }`}
    >
      {/* Flash Sale Grid */}
      {!showFlashSale ? (
        isHomeEditMode &&
        onToggleFlashSale && (
          <div className="glass-surface rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-600">
              Flash Sale Section is hidden from shoppers.
            </span>
            <button
              type="button"
              onClick={onToggleFlashSale}
              className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-[#141413] bg-white border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Flash Sale</span>
            </button>
          </div>
        )
      ) : (
        <div className="glass-surface rounded-2xl p-4 sm:p-5">
          {isHomeEditMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-900/10">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Flash Sale Row ({flashSaleProducts.length} items)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {!showFlashSaleQuickAddBtn && (
                  <RestoreHiddenPill
                    label="+ Quick Add"
                    onRestore={() => toggleVis('showFlashSaleQuickAddBtn')}
                  />
                )}
                {showFlashSaleQuickAddBtn && (
                  <button
                    type="button"
                    onClick={() => toggleVis('showFlashSaleQuickAddBtn')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-full hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Hide + Quick Add</span>
                  </button>
                )}
                {onEditFlashSaleConfig && (
                  <button
                    type="button"
                    onClick={onEditFlashSaleConfig}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-900 bg-white border border-slate-300 rounded-full hover:border-slate-900 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>All Flash Sale Text</span>
                  </button>
                )}
                {onAddFirstProduct && (
                  <button
                    type="button"
                    onClick={onAddFirstProduct}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-900 bg-white border border-slate-300 rounded-full hover:border-slate-900 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Product</span>
                  </button>
                )}
                {onToggleFlashSale && (
                  <button
                    type="button"
                    onClick={onToggleFlashSale}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] bg-white border border-slate-300 rounded-full hover:border-[var(--accent)] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Hide Section</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            {showFlashSaleHeading ? (
              <div className="flex items-center gap-2.5">
                <h2 className="theme-heading font-serif text-xl sm:text-2xl font-medium text-slate-900 tracking-tight inline-flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-rose-100/80 text-[var(--accent)] inline-flex items-center justify-center shrink-0">
                    <Zap
                      className="w-4 h-4 fill-[var(--accent)]"
                      strokeWidth={2}
                    />
                  </span>
                  <span>{flashTitle}</span>
                </h2>
                {flashBadge && (
                  <span className="hidden sm:inline-block text-xs font-medium text-slate-600">
                    <span aria-hidden="true" className="mr-1.5">·</span>
                    {flashBadge}
                  </span>
                )}
                {isHomeEditMode && (
                  <InlineEditControls
                    label="Flash Sale Heading"
                    onEdit={
                      onQuickEditField
                        ? () =>
                            onQuickEditField({
                              fieldId: 'flashSaleHeading',
                              title: 'Flash Sale Title & Badge',
                              label: 'Section Title',
                              value: flashTitle,
                              secondaryLabel: 'Subtitle Badge',
                              secondaryValue: flashBadge,
                              visibilityKey: 'showFlashSaleHeading',
                              isVisible: showFlashSaleHeading,
                            })
                        : onEditFlashSaleConfig
                    }
                    onHide={() => toggleVis('showFlashSaleHeading')}
                  />
                )}
              </div>
            ) : (
              isHomeEditMode && (
                <RestoreHiddenPill
                  label="Flash Sale Title"
                  onRestore={() => toggleVis('showFlashSaleHeading')}
                />
              )
            )}

            {showFlashSaleCtaBtn ? (
              <span className="inline-flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={onShopMore}
                  className="glass-btn-contrary-frost group inline-flex items-center gap-1 min-h-[36px] px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer rounded-xl"
                >
                  <span>{flashCta}</span>
                  <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>
                {isHomeEditMode && (
                  <InlineEditControls
                    label="Shop More Button"
                    onEdit={
                      onQuickEditField
                        ? () =>
                            onQuickEditField({
                              fieldId: 'flashSaleCtaLabel',
                              title: 'Flash Sale Button',
                              label: 'Button Label',
                              value: flashCta,
                              visibilityKey: 'showFlashSaleCtaBtn',
                              isVisible: showFlashSaleCtaBtn,
                            })
                        : onEditFlashSaleConfig
                    }
                    onHide={() => toggleVis('showFlashSaleCtaBtn')}
                  />
                )}
              </span>
            ) : (
              isHomeEditMode && (
                <RestoreHiddenPill
                  label="Shop More Button"
                  onRestore={() => toggleVis('showFlashSaleCtaBtn')}
                />
              )
            )}
          </div>

          {flashSaleProducts.length === 0 ? (
            <div className="py-7 px-4 rounded-lg bg-white/60 border border-dashed border-[#D4D4CE] text-center space-y-2">
              <p className="text-sm font-semibold text-[#141413]">
                {isAdmin
                  ? 'Ready to showcase your first Flash Sale items'
                  : 'Flash Sale arrivals are updating soon'}
              </p>
              <p className="text-xs text-[#5A5A56] max-w-md mx-auto">
                {isAdmin
                  ? 'Products you add in Store Manager automatically populate the Flash Sale row and 3D Showcase.'
                  : 'Browse our Store Departments or explore the 3D Showcase above while new pieces are published.'}
              </p>
              {isAdmin && onAddFirstProduct && (
                <button
                  type="button"
                  onClick={onAddFirstProduct}
                  className="glass-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Product to Catalog</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
              {flashSaleProducts.map((product) => {
                const firstVariant = product.variants[0];
                const effectivePrice = product.price + (firstVariant?.priceDelta ?? 0);
                const hasRealDiscount =
                  typeof product.compareAtPrice === 'number' &&
                  product.compareAtPrice > effectivePrice;
                const discountPct = hasRealDiscount
                  ? Math.round(
                      ((product.compareAtPrice! - effectivePrice) /
                        product.compareAtPrice!) *
                        100
                    )
                  : 0;
                const isOutOfStock = product.stockQuantity === 0;

                return (
                  <article
                    key={`flash-${product.id}`}
                    className="flash-sale-card relative group flex flex-col backdrop-blur-md rounded-xl overflow-hidden hover:-translate-y-0.5 hover:border-[var(--accent)]/60 hover:shadow-md transition-all"
                  >
                    {isHomeEditMode && (
                      <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1">
                        {onEditProduct && (
                          <button
                            type="button"
                            onClick={() => onEditProduct(product)}
                            aria-label={`Edit ${product.name}`}
                            className="p-1.5 rounded-full bg-white/95 border border-slate-200 text-slate-900 hover:border-slate-900 shadow-xs cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                        {onDeleteProduct && (
                          <button
                            type="button"
                            onClick={() => onDeleteProduct(product.id)}
                            aria-label={`Delete ${product.name}`}
                            className="p-1.5 rounded-full bg-white/95 border border-slate-200 text-[var(--accent)] hover:border-[var(--accent)] shadow-xs cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}

                    <ImagePreviewTriggerButton
                      src={product.imageUrl}
                      alt={product.name}
                      items={[
                        product.imageUrl,
                        ...(product.mediaGallery ?? []),
                      ]
                        .filter((u) => detectMediaKind(u) === 'image')
                        .map((u) => ({ src: u, alt: product.name }))}
                      size="xs"
                      className="absolute top-2 left-2 z-10"
                    />

                    <button
                      type="button"
                      onClick={() => onInspectProduct(product)}
                      aria-label={`View ${product.name}`}
                      className="relative aspect-square bg-[#F4F6FA] overflow-hidden cursor-pointer block w-full text-left"
                    >
                      <ResilientImage
                        src={product.imageUrl}
                        alt={product.name}
                        fallbackLabel={product.name}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </button>

                    <div className="p-3 flex flex-col flex-1 justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectProduct(product)}
                        className="text-left text-xs font-semibold text-[#141413] line-clamp-2 leading-snug hover:text-[var(--accent)] cursor-pointer"
                      >
                        {product.name}
                      </button>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="min-w-0">
                          <span className="block text-xs sm:text-sm font-bold text-[#141413] tabular-nums whitespace-nowrap">
                            {formatPKR(effectivePrice)}
                          </span>
                          {discountPct > 0 ? (
                            <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                              Save {discountPct}%
                            </span>
                          ) : product.statusNote ? (
                            <span className="block text-[11px] font-medium text-[var(--accent)] truncate">
                              {product.statusNote}
                            </span>
                          ) : null}
                        </div>

                        {showFlashSaleQuickAddBtn && !isOutOfStock && firstVariant && (
                          <button
                            type="button"
                            onClick={() => onQuickAddToCart(product.id, firstVariant.id)}
                            aria-label={`Quick add ${product.name} to bag`}
                            className="glass-btn-contrary-teal group/flashadd w-9 h-9 rounded-xl flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Plus className="w-4 h-4 transition-transform duration-200 group-hover/flashadd:rotate-90" strokeWidth={2.2} />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Choice · Curated Picks · Free Delivery Strip */}
      {!showChoice ? (
        isHomeEditMode &&
        onToggleChoiceStrip && (
          <div className="glass-surface rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-600">
              Choice / Curated Picks Strip is hidden from shoppers.
            </span>
            <button
              type="button"
              onClick={onToggleChoiceStrip}
              className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-[#141413] bg-white border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Choice Strip</span>
            </button>
          </div>
        )
      ) : (
        <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3.5">
          {isHomeEditMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-900/10">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Choice / Curated Picks Strip
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {onEditFlashSaleConfig && (
                  <button
                    type="button"
                    onClick={onEditFlashSaleConfig}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>All Choice Text</span>
                  </button>
                )}
                {onToggleChoiceStrip && (
                  <button
                    type="button"
                    onClick={onToggleChoiceStrip}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] bg-white border border-[#D4D4CE] rounded-full hover:border-[var(--accent)] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Hide Strip</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              {showChoiceHeading ? (
                <span className="inline-flex items-center gap-2">
                  {choiceBadge && (
                    <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--accent)]">
                      {choiceBadge}
                    </span>
                  )}
                  <span aria-hidden="true" className="text-[#D4D4CE]">·</span>
                  <span className="theme-heading font-serif text-lg sm:text-xl font-medium text-[#141413]">
                    {choiceHeading}
                  </span>
                  {isHomeEditMode && (
                    <InlineEditControls
                      label="Choice Heading"
                      onEdit={
                        onQuickEditField
                          ? () =>
                              onQuickEditField({
                                fieldId: 'choiceHeading',
                                title: 'Choice Strip Heading',
                                label: 'Heading Text',
                                value: choiceHeading,
                                secondaryLabel: 'Badge Tag',
                                secondaryValue: choiceBadge,
                                visibilityKey: 'showChoiceHeading',
                                isVisible: showChoiceHeading,
                              })
                          : onEditFlashSaleConfig
                      }
                      onHide={() => toggleVis('showChoiceHeading')}
                    />
                  )}
                </span>
              ) : (
                isHomeEditMode && (
                  <RestoreHiddenPill
                    label="Choice Heading"
                    onRestore={() => toggleVis('showChoiceHeading')}
                  />
                )
              )}

              {showChoiceDeliveryNote ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E]">
                  <Truck className="w-4 h-4 shrink-0" strokeWidth={1.9} />
                  <span>{choiceDelivery}</span>
                  {isHomeEditMode && (
                    <InlineEditControls
                      label="Choice Delivery Note"
                      onEdit={
                        onQuickEditField
                          ? () =>
                              onQuickEditField({
                                fieldId: 'choiceFreeDeliveryText',
                                title: 'Choice Delivery Note',
                                label: 'Delivery Note Text',
                                value: choiceDelivery,
                                visibilityKey: 'showChoiceDeliveryNote',
                                isVisible: showChoiceDeliveryNote,
                              })
                          : onEditFlashSaleConfig
                      }
                      onHide={() => toggleVis('showChoiceDeliveryNote')}
                    />
                  )}
                </span>
              ) : (
                isHomeEditMode && (
                  <RestoreHiddenPill
                    label="Delivery Note"
                    onRestore={() => toggleVis('showChoiceDeliveryNote')}
                  />
                )
              )}
            </div>

            {showChoiceCtaBtn ? (
              <span className="inline-flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={onShopMore}
                  className="glass-btn-contrary-frost group inline-flex items-center gap-1 min-h-[36px] px-3.5 text-xs font-semibold whitespace-nowrap cursor-pointer rounded-xl"
                >
                  <span>{choiceCta}</span>
                  <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>
                {isHomeEditMode && (
                  <InlineEditControls
                    label="Choice Button"
                    onEdit={
                      onQuickEditField
                        ? () =>
                            onQuickEditField({
                              fieldId: 'choiceCtaLabel',
                              title: 'Choice Strip Button',
                              label: 'Button Label',
                              value: choiceCta,
                              visibilityKey: 'showChoiceCtaBtn',
                              isVisible: showChoiceCtaBtn,
                            })
                        : onEditFlashSaleConfig
                    }
                    onHide={() => toggleVis('showChoiceCtaBtn')}
                  />
                )}
              </span>
            ) : (
              isHomeEditMode && (
                <RestoreHiddenPill
                  label="Choice Button"
                  onRestore={() => toggleVis('showChoiceCtaBtn')}
                />
              )
            )}
          </div>

          {choiceRowProducts.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
              {choiceRowProducts.map((product) => (
                <div
                  key={`choice-${product.id}`}
                  className="choice-strip-card group relative aspect-[16/10] rounded-xl overflow-hidden shadow-xs transition-all"
                >
                  {isHomeEditMode && (
                    <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1">
                      {onEditProduct && (
                        <button
                          type="button"
                          onClick={() => onEditProduct(product)}
                          aria-label={`Edit ${product.name}`}
                          className="p-1.5 rounded-full bg-white/95 border border-slate-200 text-slate-900 hover:border-slate-900 shadow-xs cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      {onDeleteProduct && (
                        <button
                          type="button"
                          onClick={() => onDeleteProduct(product.id)}
                          aria-label={`Delete ${product.name}`}
                          className="p-1.5 rounded-full bg-white/95 border border-slate-200 text-[var(--accent)] hover:border-[var(--accent)] shadow-xs cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}

                  <ImagePreviewTriggerButton
                    src={product.imageUrl}
                    alt={product.name}
                    items={[
                      product.imageUrl,
                      ...(product.mediaGallery ?? []),
                    ]
                      .filter((u) => detectMediaKind(u) === 'image')
                      .map((u) => ({ src: u, alt: product.name }))}
                    size="xs"
                    className="absolute top-2 left-2 z-10"
                  />

                  <button
                    type="button"
                    onClick={() => onInspectProduct(product)}
                    className="w-full h-full text-left cursor-pointer block"
                  >
                    <ResilientImage
                      src={product.imageUrl}
                      alt={product.name}
                      fallbackLabel={product.name}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0F172A]/90 via-[#0F172A]/40 to-transparent p-3.5 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-[#FDE68A] mb-0.5">
                          {product.category}
                        </p>
                        <p className="text-sm font-semibold text-white truncate">
                          {product.name}
                        </p>
                      </div>
                      <span className="text-xs sm:text-sm font-bold text-[#FDE68A] tabular-nums shrink-0">
                        {formatPKR(product.price)}
                      </span>
                    </div>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
