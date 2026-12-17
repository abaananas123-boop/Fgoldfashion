import { useState } from 'react';
import {
  Check,
  ChevronRight,
  Crown,
  Gift,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  HeroHighlightSliderConfig,
  SectionAlign,
  SiteConfig,
  SiteVisibilityConfig,
} from '../types';
import { formatPKR } from '../utils/currency';
import { useImagePreview } from './ImagePreviewProvider';
import { InlineEditControls, RestoreHiddenPill } from './InlineEditControls';
import { QuickSingleFieldSpec } from './Header';

interface MarketplaceVouchersStripProps {
  storeName: string;
  checkout: SiteConfig['checkout'];
  visibility?: SiteVisibilityConfig;
  collectedPromoCode: string | null;
  onCollectVoucher: (code: string) => void;
  onShopDeals: () => void;
  onNavigateLink?: (url: string) => void;
  onOpenCart: () => void;
  highlightSlider?: HeroHighlightSliderConfig;
  isAdmin?: boolean;
  isHomeEditMode?: boolean;
  alignment?: SectionAlign;
  onCustomizeHighlightSlider?: () => void;
  onEditVouchers?: () => void;
  onToggleVouchers?: () => void;
  onEditCampaignBanner?: () => void;
  onToggleCampaignBanner?: () => void;
  onToggleVisibility?: (key: keyof SiteVisibilityConfig) => void;
  onQuickEditField?: (spec: QuickSingleFieldSpec) => void;
}

export function MarketplaceVouchersStrip({
  storeName,
  checkout,
  visibility,
  collectedPromoCode,
  onCollectVoucher,
  onShopDeals,
  onNavigateLink,
  onOpenCart,
  highlightSlider,
  isAdmin = false,
  isHomeEditMode = false,
  alignment = 'left',
  onCustomizeHighlightSlider,
  onEditVouchers,
  onToggleVouchers,
  onEditCampaignBanner,
  onToggleCampaignBanner,
  onToggleVisibility,
  onQuickEditField,
}: MarketplaceVouchersStripProps) {
  const { openImagePreview } = useImagePreview();
  const [isMoreVouchersOpen, setIsMoreVouchersOpen] = useState(false);

  const showVouchers = visibility?.showVouchersSection ?? true;
  const showVouchersHeading = visibility?.showVouchersHeading ?? true;
  const showVouchersMoreBtn = visibility?.showVouchersMoreBtn ?? true;
  const showVoucherDiscountTile = visibility?.showVoucherDiscountTile ?? true;
  const showVoucherShippingTile = visibility?.showVoucherShippingTile ?? true;
  const showVoucherCollectBtn = visibility?.showVoucherCollectBtn ?? true;

  const showBanner = visibility?.showCampaignBanner ?? true;
  const showCampaignEyebrow = visibility?.showCampaignEyebrow ?? true;
  const showCampaignHeading = visibility?.showCampaignHeading ?? true;
  const showCampaignSubtitle = visibility?.showCampaignSubtitle ?? true;
  const showCampaignRibbonText = visibility?.showCampaignRibbonText ?? true;
  const showCampaignMedia = visibility?.showCampaignMedia ?? true;
  const showCampaignCtaBtn = visibility?.showCampaignCtaBtn ?? true;

  const toggleVis = (key: keyof SiteVisibilityConfig, fallback?: () => void) => {
    if (onToggleVisibility) onToggleVisibility(key);
    else if (fallback) fallback();
  };

  if (!showVouchers && !showBanner && !isHomeEditMode) {
    return null;
  }

  const primaryPromoCode = (checkout.promoCode || 'FGOLD10').trim().toUpperCase();
  const discountPercent = Math.max(0, Math.min(90, checkout.promoDiscountPercent || 10));
  const freeThreshold = Math.max(0, checkout.freeShippingThreshold || 15000);
  const standardFee = Math.max(0, checkout.standardShippingFee || 350);
  const activeCoupons = (checkout.coupons ?? []).filter((c) => c.active);
  const isCollected =
    Boolean(collectedPromoCode) &&
    collectedPromoCode?.toUpperCase() === primaryPromoCode;

  const vouchersHeading =
    checkout.vouchersHeading?.trim() || 'Collect Vouchers & Save More';
  const vouchersMoreLabel = checkout.vouchersMoreLabel?.trim() || 'More Vouchers';
  const vouchersCtaLabel = checkout.vouchersCtaLabel?.trim() || 'Collect All';
  const vouchersCollectedLabel =
    checkout.vouchersCollectedLabel?.trim() || 'Collected · Apply in Bag';
  const voucherLeftSubtitle = checkout.voucherLeftSubtitle?.trim() || 'Voucher Max';
  const voucherRightSubtitle =
    checkout.voucherRightSubtitle?.trim() ||
    `Free shipping on ${formatPKR(freeThreshold)}+`;

  const bannerCfg = checkout.campaignBanner;
  const campaignEyebrow =
    bannerCfg?.eyebrow?.trim() ||
    highlightSlider?.eyebrow?.trim() ||
    `${storeName.toUpperCase()} EXCLUSIVE`;
  const campaignHeading =
    bannerCfg?.heading?.trim() ||
    highlightSlider?.heading?.trim() ||
    'SEASONAL GRAND SALE';
  const campaignSubtitle =
    bannerCfg?.subtitle?.trim() ||
    'Boutique · Jewellery · Kids (1M–10Y) · Beauty';
  const campaignBannerSub =
    bannerCfg?.ribbonText?.trim() ||
    highlightSlider?.description?.trim() ||
    `UP TO ${discountPercent}% OFF · FREE DELIVERY RS. ${freeThreshold.toLocaleString()}+`;
  const campaignCtaLabel = bannerCfg?.ctaLabel?.trim() || 'Shop Campaign';
  const campaignCtaUrl = bannerCfg?.ctaUrl?.trim() || '#catalog';
  const leftImg =
    bannerCfg?.leftImageUrl?.trim() ||
    '/src/assets/images/product_bridal_dress_1795171611227.jpg';
  const rightImg =
    bannerCfg?.rightImageUrl?.trim() ||
    '/src/assets/images/product_artificial_jewellery_1795093182654.jpg';
  const bannerBg = bannerCfg?.bgColor?.trim() || '#68124B';

  return (
    <section
      aria-label="Store vouchers and seasonal campaign"
      className={`max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-2 space-y-4 ${
        alignment === 'center'
          ? 'text-center'
          : alignment === 'right'
            ? 'text-right'
            : 'text-left'
      }`}
    >
      {/* Collect Vouchers & Save More Card */}
      {showVouchers ? (
        <div className="glass-surface rounded-2xl p-4 sm:p-5">
          {isHomeEditMode && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-900/10">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                Vouchers Card Controls
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {!showVoucherDiscountTile && (
                  <RestoreHiddenPill
                    label="Discount Tile"
                    onRestore={() => toggleVis('showVoucherDiscountTile')}
                  />
                )}
                {!showVoucherShippingTile && (
                  <RestoreHiddenPill
                    label="Shipping Tile"
                    onRestore={() => toggleVis('showVoucherShippingTile')}
                  />
                )}
                {!showVoucherCollectBtn && (
                  <RestoreHiddenPill
                    label="Collect Button"
                    onRestore={() => toggleVis('showVoucherCollectBtn')}
                  />
                )}
                {onEditVouchers && (
                  <button
                    type="button"
                    onClick={onEditVouchers}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>All Voucher Settings</span>
                  </button>
                )}
                {onToggleVouchers && (
                  <button
                    type="button"
                    onClick={onToggleVouchers}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] bg-white border border-[#D4D4CE] rounded-full hover:border-[var(--accent)] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Hide Card</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            {showVouchersHeading ? (
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-[var(--accent)] shrink-0" strokeWidth={2} />
                <h2 className="theme-heading font-serif text-xl sm:text-2xl font-medium text-[#0F172A] tracking-tight">
                  {vouchersHeading}
                </h2>
                {isHomeEditMode && (
                  <InlineEditControls
                    label="Vouchers Heading"
                    onEdit={
                      onQuickEditField
                        ? () =>
                            onQuickEditField({
                              fieldId: 'vouchersHeading',
                              title: 'Vouchers Heading',
                              label: 'Heading Text',
                              value: vouchersHeading,
                              visibilityKey: 'showVouchersHeading',
                              isVisible: showVouchersHeading,
                            })
                        : onEditVouchers
                    }
                    onHide={() => toggleVis('showVouchersHeading')}
                  />
                )}
              </div>
            ) : (
              isHomeEditMode && (
                <RestoreHiddenPill
                  label="Vouchers Heading"
                  onRestore={() => toggleVis('showVouchersHeading')}
                />
              )
            )}

            {showVouchersMoreBtn ? (
              <span className="inline-flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() => setIsMoreVouchersOpen(true)}
                  className="glass-btn-contrary-frost group inline-flex items-center gap-1 min-h-[36px] px-3.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer rounded-xl"
                >
                  <span>{vouchersMoreLabel}</span>
                  <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>
                {isHomeEditMode && (
                  <InlineEditControls
                    label="More Vouchers Button"
                    onEdit={
                      onQuickEditField
                        ? () =>
                            onQuickEditField({
                              fieldId: 'vouchersMoreLabel',
                              title: 'More Vouchers Button',
                              label: 'Button Label',
                              value: vouchersMoreLabel,
                              visibilityKey: 'showVouchersMoreBtn',
                              isVisible: showVouchersMoreBtn,
                            })
                        : onEditVouchers
                    }
                    onHide={() => toggleVis('showVouchersMoreBtn')}
                  />
                )}
              </span>
            ) : (
              isHomeEditMode && (
                <RestoreHiddenPill
                  label="More Vouchers Button"
                  onRestore={() => toggleVis('showVouchersMoreBtn')}
                />
              )
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
            {/* Voucher 1: Discount Percent */}
            {showVoucherDiscountTile && (
              <div className="sm:col-span-4 relative rounded-xl voucher-tile-rose backdrop-blur-md px-4 py-3 flex items-center justify-between gap-2 shadow-2xs">
                <div className="min-w-0">
                  <p className="text-base sm:text-lg font-bold text-[var(--accent)] tabular-nums leading-tight">
                    {discountPercent > 0 ? `${discountPercent}% OFF` : 'VIP Deal'}
                  </p>
                  <p className="text-xs font-medium text-slate-700 truncate mt-0.5">
                    {voucherLeftSubtitle} · Code{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {primaryPromoCode}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Gift className="w-5 h-5 text-[var(--accent)]/85 shrink-0" strokeWidth={1.75} />
                  {isHomeEditMode && (
                    <InlineEditControls
                      label="Discount Tile"
                      onEdit={onEditVouchers}
                      onHide={() => toggleVis('showVoucherDiscountTile')}
                    />
                  )}
                </div>
              </div>
            )}

            {/* Voucher 2: Free Shipping */}
            {showVoucherShippingTile && (
              <div className="sm:col-span-4 relative rounded-xl voucher-tile-teal backdrop-blur-md px-4 py-3 flex items-center justify-between gap-2 shadow-2xs">
                <div className="min-w-0">
                  <p className="text-base sm:text-lg font-bold text-[#0F766E] tabular-nums leading-tight">
                    {standardFee > 0 ? formatPKR(standardFee) : 'Free Delivery'}
                  </p>
                  <p className="text-xs font-medium text-slate-700 truncate mt-0.5">
                    {voucherRightSubtitle}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Truck className="w-5 h-5 text-[#0F766E]/85 shrink-0" strokeWidth={1.75} />
                  {isHomeEditMode && (
                    <InlineEditControls
                      label="Shipping Tile"
                      onEdit={onEditVouchers}
                      onHide={() => toggleVis('showVoucherShippingTile')}
                    />
                  )}
                </div>
              </div>
            )}

            {/* Voucher 3: Collect All CTA */}
            {showVoucherCollectBtn && (
              <div className="sm:col-span-4 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onCollectVoucher(primaryPromoCode);
                    if (isCollected) {
                      onOpenCart();
                    }
                  }}
                  className={`group flex-1 h-full min-h-[48px] px-5 py-3 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap ${
                    isCollected
                      ? 'glass-btn-contrary-teal'
                      : 'glass-btn-contrary-navy'
                  }`}
                >
                  {isCollected ? (
                    <>
                      <Check className="w-4 h-4 shrink-0 animate-btn-pop" strokeWidth={2.25} />
                      <span>{vouchersCollectedLabel}</span>
                    </>
                  ) : (
                    <span>{vouchersCtaLabel}</span>
                  )}
                </button>
                {isHomeEditMode && (
                  <InlineEditControls
                    label="Collect Button"
                    onEdit={
                      onQuickEditField
                        ? () =>
                            onQuickEditField({
                              fieldId: 'vouchersCtaLabel',
                              title: 'Collect Vouchers Button',
                              label: 'Collect Button Text',
                              value: vouchersCtaLabel,
                              secondaryLabel: 'Collected Button Text',
                              secondaryValue: vouchersCollectedLabel,
                              visibilityKey: 'showVoucherCollectBtn',
                              isVisible: showVoucherCollectBtn,
                            })
                        : onEditVouchers
                    }
                    onHide={() => toggleVis('showVoucherCollectBtn')}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        isHomeEditMode &&
        onToggleVouchers && (
          <div className="px-4 py-2.5 glass-surface rounded-xl flex items-center justify-between gap-3 text-xs">
            <span className="text-slate-600 font-medium">
              Vouchers Card is currently hidden
            </span>
            <button
              type="button"
              onClick={onToggleVouchers}
              className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restore Vouchers</span>
            </button>
          </div>
        )
      )}

      {/* Seasonal Podium Campaign Spotlight Banner */}
      {showBanner ? (
        <div
          className="relative overflow-hidden rounded-2xl border border-amber-300/40 text-white shadow-lg backdrop-blur-xl"
          style={{
            background: `linear-gradient(115deg, rgba(15,23,42,0.92) 0%, rgba(76,5,25,0.9) 46%, ${bannerBg} 76%, rgba(15,23,42,0.94) 100%)`,
          }}
        >
          {/* Radial Spotlight Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(251,191,36,0.24),transparent_68%)]"
          />

          <div className="relative z-10 px-4 sm:px-7 pt-5 pb-4">
            <div className="grid grid-cols-12 items-center gap-3 sm:gap-5">
              {/* Left Podium Photo */}
              <div className="col-span-3 flex justify-center">
                {showCampaignMedia && (
                  <div className="relative flex flex-col items-center">
                    <button
                      type="button"
                      onClick={() =>
                        openImagePreview({
                          src: leftImg,
                          alt: `${campaignHeading} — Showcase 1`,
                          items: [
                            { src: leftImg, alt: `${campaignHeading} — Showcase 1` },
                            { src: rightImg, alt: `${campaignHeading} — Showcase 2` },
                          ],
                        })
                      }
                      aria-label={`Full preview ${campaignHeading} left showcase photo`}
                      title="Full picture preview"
                      className="w-16 h-16 sm:w-22 sm:h-22 rounded-full p-0.5 bg-gradient-to-b from-[#F9E3A0] to-[#B07C22] shadow-lg overflow-hidden cursor-zoom-in hover:scale-105 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCE39D]"
                    >
                      <img
                        src={leftImg}
                        alt="Campaign showcase left"
                        className="w-full h-full rounded-full object-cover"
                      />
                    </button>
                    <div className="w-20 sm:w-28 h-2.5 -mt-1 rounded-full bg-gradient-to-r from-[#8E5F15] via-[#F7DC91] to-[#8E5F15] opacity-90 shadow-md" />
                  </div>
                )}
              </div>

              {/* Center Campaign Title */}
              <div className="col-span-6 text-center space-y-1.5">
                {showCampaignEyebrow ? (
                  <div className="inline-flex items-center justify-center gap-1.5">
                    <p className="inline-flex items-center justify-center gap-1.5 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.18em] text-[#FCE39D]">
                      <Crown className="w-3.5 h-3.5 text-[#FCE39D] shrink-0" />
                      <span className="truncate max-w-[180px] sm:max-w-none">
                        {campaignEyebrow}
                      </span>
                    </p>
                    {isHomeEditMode && (
                      <InlineEditControls
                        label="Campaign Eyebrow"
                        onEdit={
                          onQuickEditField
                            ? () =>
                                onQuickEditField({
                                  fieldId: 'campaignEyebrow',
                                  title: 'Campaign Eyebrow',
                                  label: 'Eyebrow Text',
                                  value: campaignEyebrow,
                                  visibilityKey: 'showCampaignEyebrow',
                                  isVisible: showCampaignEyebrow,
                                })
                            : onEditCampaignBanner
                        }
                        onHide={() => toggleVis('showCampaignEyebrow')}
                      />
                    )}
                  </div>
                ) : (
                  isHomeEditMode && (
                    <div>
                      <RestoreHiddenPill
                        label="Campaign Eyebrow"
                        onRestore={() => toggleVis('showCampaignEyebrow')}
                      />
                    </div>
                  )
                )}

                {showCampaignHeading ? (
                  <div className="inline-flex items-center justify-center gap-1.5 w-full">
                    <h3 className="theme-heading font-serif text-xl sm:text-3xl md:text-4xl font-semibold tracking-tight leading-tight text-[#FFF9EE]">
                      {campaignHeading}
                    </h3>
                    {isHomeEditMode && (
                      <InlineEditControls
                        label="Campaign Heading"
                        onEdit={
                          onQuickEditField
                            ? () =>
                                onQuickEditField({
                                  fieldId: 'campaignHeading',
                                  title: 'Campaign Main Heading',
                                  label: 'Heading Text',
                                  value: campaignHeading,
                                  visibilityKey: 'showCampaignHeading',
                                  isVisible: showCampaignHeading,
                                })
                            : onEditCampaignBanner
                        }
                        onHide={() => toggleVis('showCampaignHeading')}
                      />
                    )}
                  </div>
                ) : (
                  isHomeEditMode && (
                    <div>
                      <RestoreHiddenPill
                        label="Campaign Heading"
                        onRestore={() => toggleVis('showCampaignHeading')}
                      />
                    </div>
                  )
                )}

                {showCampaignSubtitle ? (
                  <div className="inline-flex items-center justify-center gap-1.5 w-full">
                    <p className="text-[11px] sm:text-xs text-white/85 truncate">
                      {campaignSubtitle}
                    </p>
                    {isHomeEditMode && (
                      <InlineEditControls
                        label="Campaign Subtitle"
                        onEdit={
                          onQuickEditField
                            ? () =>
                                onQuickEditField({
                                  fieldId: 'campaignSubtitle',
                                  title: 'Campaign Subtitle',
                                  label: 'Subtitle Text',
                                  value: campaignSubtitle,
                                  visibilityKey: 'showCampaignSubtitle',
                                  isVisible: showCampaignSubtitle,
                                })
                            : onEditCampaignBanner
                        }
                        onHide={() => toggleVis('showCampaignSubtitle')}
                      />
                    )}
                  </div>
                ) : (
                  isHomeEditMode && (
                    <div>
                      <RestoreHiddenPill
                        label="Campaign Subtitle"
                        onRestore={() => toggleVis('showCampaignSubtitle')}
                      />
                    </div>
                  )
                )}
              </div>

              {/* Right Podium Photo */}
              <div className="col-span-3 flex flex-col items-center justify-center gap-1.5">
                {showCampaignMedia ? (
                  <div className="relative flex flex-col items-center">
                    <button
                      type="button"
                      onClick={() =>
                        openImagePreview({
                          src: rightImg,
                          alt: `${campaignHeading} — Showcase 2`,
                          items: [
                            { src: leftImg, alt: `${campaignHeading} — Showcase 1` },
                            { src: rightImg, alt: `${campaignHeading} — Showcase 2` },
                          ],
                        })
                      }
                      aria-label={`Full preview ${campaignHeading} right showcase photo`}
                      title="Full picture preview"
                      className="w-16 h-16 sm:w-22 sm:h-22 rounded-full p-0.5 bg-gradient-to-b from-[#F9E3A0] to-[#B07C22] shadow-lg overflow-hidden cursor-zoom-in hover:scale-105 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FCE39D]"
                    >
                      <img
                        src={rightImg}
                        alt="Campaign showcase right"
                        className="w-full h-full rounded-full object-cover"
                      />
                    </button>
                    <div className="w-20 sm:w-28 h-2.5 -mt-1 rounded-full bg-gradient-to-r from-[#8E5F15] via-[#F7DC91] to-[#8E5F15] opacity-90 shadow-md" />
                    {isHomeEditMode && (
                      <div className="mt-1">
                        <InlineEditControls
                          label="Campaign Photos"
                          onEdit={onEditCampaignBanner}
                          onHide={() => toggleVis('showCampaignMedia')}
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  isHomeEditMode && (
                    <RestoreHiddenPill
                      label="Photos"
                      onRestore={() => toggleVis('showCampaignMedia')}
                    />
                  )
                )}
              </div>
            </div>

            {/* Bottom Gold Ribbon Strip */}
            <div className="mt-4 pt-3 border-t border-[#F7DC91]/25 flex flex-wrap items-center justify-center sm:justify-between gap-2.5">
              {showCampaignRibbonText ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[#FCE39D] tabular-nums">
                    {campaignBannerSub}
                  </span>
                  {isHomeEditMode && (
                    <InlineEditControls
                      label="Campaign Ribbon Text"
                      onEdit={
                        onQuickEditField
                          ? () =>
                              onQuickEditField({
                                fieldId: 'campaignRibbonText',
                                title: 'Campaign Ribbon Text',
                                label: 'Bottom Ribbon Copy',
                                value: campaignBannerSub,
                                visibilityKey: 'showCampaignRibbonText',
                                isVisible: showCampaignRibbonText,
                              })
                          : onEditCampaignBanner
                      }
                      onHide={() => toggleVis('showCampaignRibbonText')}
                    />
                  )}
                </span>
              ) : (
                isHomeEditMode && (
                  <RestoreHiddenPill
                    label="Ribbon Text"
                    onRestore={() => toggleVis('showCampaignRibbonText')}
                  />
                )
              )}

              <div className="flex flex-wrap items-center gap-2">
                {isHomeEditMode && onEditCampaignBanner && (
                  <button
                    type="button"
                    onClick={onEditCampaignBanner}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold bg-white text-[#141413] rounded-full hover:opacity-90 cursor-pointer whitespace-nowrap"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>All Banner Settings</span>
                  </button>
                )}
                {isHomeEditMode && onToggleCampaignBanner && (
                  <button
                    type="button"
                    onClick={onToggleCampaignBanner}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold bg-white/15 text-white border border-white/25 rounded-full hover:bg-white/25 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Hide Banner</span>
                  </button>
                )}
                {isAdmin && onCustomizeHighlightSlider && !isHomeEditMode && (
                  <button
                    type="button"
                    onClick={onCustomizeHighlightSlider}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold bg-white/15 text-white border border-white/25 rounded-lg hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>Customize Banner</span>
                  </button>
                )}

                {showCampaignCtaBtn ? (
                  <span className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (onNavigateLink && campaignCtaUrl) {
                          onNavigateLink(campaignCtaUrl);
                        } else {
                          onShopDeals();
                        }
                      }}
                      className="glass-btn-contrary-gold min-h-[40px] px-5 py-2 text-xs font-bold rounded-xl hover:scale-[1.03] active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                    >
                      {campaignCtaLabel}
                    </button>
                    {isHomeEditMode && (
                      <InlineEditControls
                        label="Campaign Button"
                        onEdit={
                          onQuickEditField
                            ? () =>
                                onQuickEditField({
                                  fieldId: 'campaignCtaLabel',
                                  title: 'Campaign CTA Button',
                                  label: 'Button Label',
                                  value: campaignCtaLabel,
                                  secondaryLabel: 'Destination Link',
                                  secondaryValue: campaignCtaUrl,
                                  visibilityKey: 'showCampaignCtaBtn',
                                  isVisible: showCampaignCtaBtn,
                                })
                            : onEditCampaignBanner
                        }
                        onHide={() => toggleVis('showCampaignCtaBtn')}
                      />
                    )}
                  </span>
                ) : (
                  isHomeEditMode && (
                    <RestoreHiddenPill
                      label="Campaign Button"
                      onRestore={() => toggleVis('showCampaignCtaBtn')}
                    />
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        isHomeEditMode &&
        onToggleCampaignBanner && (
          <div className="px-4 py-2.5 glass-surface rounded-xl flex items-center justify-between gap-3 text-xs">
            <span className="text-slate-600 font-medium">
              Seasonal Campaign Banner is currently hidden
            </span>
            <button
              type="button"
              onClick={onToggleCampaignBanner}
              className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restore Banner</span>
            </button>
          </div>
        )
      )}

      {/* More Vouchers Modal */}
      {isMoreVouchersOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Available Store Vouchers & Coupons"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
          onClick={() => setIsMoreVouchersOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-[#E4E4E0] rounded-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#E4E4E0] flex items-center justify-between bg-[#FAFAFA]">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                <h3 className="font-sans text-sm font-bold text-[#141413]">
                  {storeName} Vouchers &amp; Shipping Perks
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsMoreVouchersOpen(false)}
                aria-label="Close vouchers modal"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5A5A56] hover:text-[#141413] hover:bg-[#F2F2F0] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 max-h-[70vh] overflow-y-auto">
              {/* Primary Store Promo Code */}
              <div className="p-3.5 rounded-lg border border-[#EAD4D7] bg-[#FDF9FA] flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[var(--accent)]">
                    {discountPercent}% OFF Storewide
                  </p>
                  <p className="text-xs text-[#5A5A56] mt-0.5">
                    Code: <span className="font-mono font-semibold text-[#141413]">{primaryPromoCode}</span> · Applies automatically in Bag
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onCollectVoucher(primaryPromoCode);
                  }}
                  className={`min-h-[38px] px-3.5 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer ${
                    collectedPromoCode?.toUpperCase() === primaryPromoCode
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-[var(--accent)] text-white hover:opacity-90'
                  }`}
                >
                  {collectedPromoCode?.toUpperCase() === primaryPromoCode ? 'Collected ✓' : 'Collect'}
                </button>
              </div>

              {/* Additional Admin Coupons if configured */}
              {activeCoupons.map((coupon) => {
                const codeUpper = coupon.code.trim().toUpperCase();
                const picked = collectedPromoCode?.toUpperCase() === codeUpper;
                return (
                  <div
                    key={coupon.id}
                    className="p-3.5 rounded-lg border border-[#E4E4E0] bg-white flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#141413]">
                        {coupon.discountPercent}% OFF
                      </p>
                      <p className="text-xs text-[#5A5A56] mt-0.5">
                        Code: <span className="font-mono font-semibold text-[#141413]">{codeUpper}</span>
                        {coupon.minOrderAmount ? ` · Min ${formatPKR(coupon.minOrderAmount)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onCollectVoucher(codeUpper)}
                      className={`min-h-[38px] px-3.5 py-1.5 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer ${
                        picked
                          ? 'bg-[#0F766E] text-white'
                          : 'bg-[#141413] text-white hover:opacity-90'
                      }`}
                    >
                      {picked ? 'Collected ✓' : 'Collect'}
                    </button>
                  </div>
                );
              })}

              {/* Free Shipping Perk */}
              <div className="p-3.5 rounded-lg border border-[#D4EDE9] bg-[#F5FBF9]">
                <p className="text-sm font-bold text-[#0F766E]">
                  Complimentary Nationwide Delivery
                </p>
                <p className="text-xs text-[#5A5A56] mt-0.5">
                  Automatically free on orders of {formatPKR(freeThreshold)} or above (saves {formatPKR(standardFee)}).
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#FAFAFA] border-t border-[#E4E4E0] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsMoreVouchersOpen(false);
                  onShopDeals();
                }}
                className="min-h-[38px] px-2 text-xs font-semibold text-[#5A5A56] hover:text-[#141413] cursor-pointer"
              >
                Browse Products
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMoreVouchersOpen(false);
                  onOpenCart();
                }}
                className="min-h-[38px] px-4 py-2 text-xs font-bold bg-[#141413] hover:bg-[var(--accent)] text-white rounded-lg transition-colors cursor-pointer"
              >
                Open Bag &amp; Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
