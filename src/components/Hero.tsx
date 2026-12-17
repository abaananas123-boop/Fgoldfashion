import { FormEvent, Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  LayoutGrid,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  CategoryFilter,
  DEFAULT_CATEGORIES,
  DEFAULT_SUBCATEGORIES,
  Hero3DShowcaseConfig,
  HeroGuarantee,
  HeroHighlightSliderConfig,
  HomeBox,
  HomeLink,
  MarketplaceShortcutTile,
  Product,
  SectionAlign,
  SiteConfig,
  SiteVisibilityConfig,
  isKidsCategory,
} from '../types';
import {
  buildWhatsAppUrl,
  isExternalSiteLink,
  isInAppSocialBrowser,
  normalizeSiteLinkUrl,
  sanitizeSafeHttpUrl,
} from '../utils/social';
import { DEFAULT_HERO_INSTALL_CTA } from '../data/defaultSiteConfig';
const Department3DShowcase = lazy(() =>
  import('./Department3DShowcase').then((m) => ({ default: m.Department3DShowcase }))
);
import { HeroInstallControl } from './HeroInstallControl';
import { HighlightShowcaseSlider } from './HighlightShowcaseSlider';
import { HomeCustomBoxes } from './HomeCustomBoxes';
import { ImagePreviewTriggerButton } from './ImagePreviewProvider';
import { InlineEditControls, RestoreHiddenPill } from './InlineEditControls';
import { QuickSingleFieldSpec } from './Header';
import { ResilientImage } from './ResilientImage';
import { ShareStoreControl } from './ShareStoreControl';
import { SocialPlatformIcon, WhatsAppIcon } from './SocialIcons';

interface HeroProps {
  storeName: string;
  hero: SiteConfig['hero'];
  socialLinks: SiteConfig['socialLinks'];
  categories?: string[];
  subcategoriesMap?: Record<string, string[]>;
  activeCategory?: CategoryFilter;
  activeSubcategory?: string;
  categoryCounts?: Record<string, number>;
  subcategoryCounts?: Record<string, Record<string, number>>;
  totalProductCount?: number;
  products?: Product[];
  hero3dShowcase?: Hero3DShowcaseConfig;
  highlightSlider?: HeroHighlightSliderConfig;
  promoDiscountPercent?: number;
  freeShippingThreshold?: number;
  isAdmin?: boolean;
  onSelectCategory?: (category: CategoryFilter, subcategory?: string) => void;
  onInspectProduct?: (product: Product) => void;
  onCustomize3D?: () => void;
  onCustomizeHighlightSlider?: () => void;
  onAddCategory?: (categoryName: string) => boolean | void;
  onDeleteCategory?: (categoryName: string) => void;
  onAddSubcategory?: (
    parentCategory: string,
    subcategoryName: string
  ) => boolean | void;
  onDeleteSubcategory?: (
    parentCategory: string,
    subcategoryName: string
  ) => void;
  customBoxes?: HomeBox[];
  customLinks?: HomeLink[];
  visibility?: SiteVisibilityConfig;
  isHomeEditMode?: boolean;
  onExploreCatalog: () => void;
  onViewBestsellers: () => void;
  onOpenAccount?: () => void;
  onScrollToVouchers?: () => void;
  onNavigateLink?: (url: string) => void;
  renderSection?: 'all' | 'heroStage' | 'trustBar' | 'shortcutsStrip' | 'highlightSlider';
  alignment?: SectionAlign;
  reverseSplit?: boolean;
  onEditHero?: () => void;
  onToggleSecondaryCta?: () => void;
  onToggleGuaranteesSection?: () => void;
  onAddGuarantee?: () => void;
  onEditGuarantee?: (index: number, item: HeroGuarantee) => void;
  onDeleteGuarantee?: (index: number) => void;
  onAddCustomBox?: () => void;
  onEditCustomBox?: (box: HomeBox) => void;
  onDeleteCustomBox?: (boxId: string) => void;
  onAddHeroLink?: () => void;
  onEditHeroLink?: (link: HomeLink) => void;
  onDeleteHeroLink?: (linkId: string) => void;
  onDeleteSocialAccount?: (accountId: string) => void;
  onToggleHeroSection?: () => void;
  onToggleHeroEyebrow?: () => void;
  onToggleShareCta?: () => void;
  onEditHeroInstallIcon?: () => void;
  onToggleHeroInstallCta?: () => void;
  onToggleShortcutsStrip?: () => void;
  onEditPromoCard?: () => void;
  onTogglePromoCard?: () => void;
  onAddShortcutTile?: () => void;
  onEditShortcutTile?: (tile: MarketplaceShortcutTile) => void;
  onDeleteShortcutTile?: (tileId: string) => void;
  onResetShortcutTiles?: () => void;
  onToggleVisibility?: (key: keyof SiteVisibilityConfig) => void;
  onQuickEditField?: (spec: QuickSingleFieldSpec) => void;
  onToggleHero3d?: () => void;
}

function getCategoryThumbUrl(category: string): string {
  const lower = category.toLowerCase();
  if (lower.includes('boutique') || lower.includes('bridal')) {
    return '/src/assets/images/product_bridal_dress_1795171611227.jpg';
  }
  if (lower.includes('jewel')) {
    return '/src/assets/images/product_artificial_jewellery_1795093182654.jpg';
  }
  if (lower.includes('western')) {
    return '/src/assets/images/product_western_short_dress_1795171612445.jpg';
  }
  if (lower.includes('eastern')) {
    return '/src/assets/images/product_eastern_dress_1795084480580.jpg';
  }
  if (lower.includes('baby') || lower.includes('kid')) {
    return '/src/assets/images/product_kids_girl_dress_1795171612075.jpg';
  }
  if (lower.includes('skin')) {
    return '/src/assets/images/product_barrier_serum_1795082515519.jpg';
  }
  if (lower.includes('fragrance') || lower.includes('perfume')) {
    return '/src/assets/images/product_fig_eau_parfum_1795082517674.jpg';
  }
  if (lower.includes('cosmetic')) {
    return '/src/assets/images/product_velvet_lip_tint_1795082516603.jpg';
  }
  return '/src/assets/images/product_party_wear_1795171612744.jpg';
}

function getGuaranteeIcon(title: string, idx: number) {
  const lower = title.toLowerCase();
  if (lower.includes('ship') || lower.includes('deliver') || lower.includes('dispatch')) {
    return <Truck className="w-3.5 h-3.5 text-[#FCD34D] shrink-0" strokeWidth={2} />;
  }
  if (lower.includes('return') || lower.includes('exchange') || lower.includes('refund')) {
    return <RotateCcw className="w-3.5 h-3.5 text-[#FCD34D] shrink-0" strokeWidth={2} />;
  }
  if (lower.includes('pay') || lower.includes('safe') || lower.includes('cod') || lower.includes('pkr')) {
    return <ShieldCheck className="w-3.5 h-3.5 text-[#FCD34D] shrink-0" strokeWidth={2} />;
  }
  return idx % 2 === 0 ? (
    <ShieldCheck className="w-3.5 h-3.5 text-[#FCD34D] shrink-0" strokeWidth={2} />
  ) : (
    <Truck className="w-3.5 h-3.5 text-[#FCD34D] shrink-0" strokeWidth={2} />
  );
}

export function buildDefaultShortcutTiles(
  categories: string[],
  freeShippingThreshold: number
): MarketplaceShortcutTile[] {
  const tiles: MarketplaceShortcutTile[] = [
    {
      id: 'default-choice',
      label: 'Everyday Picks',
      badgeText: 'CHOICE',
      bgColor: '#FCE39D',
      textColor: '#141413',
      targetUrl: '#catalog',
    },
    {
      id: 'default-free-delivery',
      label: `Free Rs.${Math.round(freeShippingThreshold / 1000)}K+`,
      badgeText: 'FREE',
      bgColor: '#0F766E',
      textColor: '#FFFFFF',
      targetUrl: '#vouchers-strip',
    },
  ];
  for (const cat of categories.slice(0, 6)) {
    tiles.push({
      id: `default-cat-${cat.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      label: cat,
      imageUrl: getCategoryThumbUrl(cat),
      bgColor: '#F5F5F3',
      textColor: '#141413',
      targetUrl: `#category:${cat}`,
    });
  }
  return tiles;
}

export function Hero({
  storeName,
  hero,
  socialLinks,
  categories = DEFAULT_CATEGORIES,
  subcategoriesMap = DEFAULT_SUBCATEGORIES,
  activeCategory = 'All',
  activeSubcategory = 'All',
  categoryCounts = {},
  subcategoryCounts = {},
  totalProductCount = 0,
  products = [],
  hero3dShowcase,
  highlightSlider,
  promoDiscountPercent = 10,
  freeShippingThreshold = 15000,
  isAdmin = false,
  onSelectCategory,
  onInspectProduct,
  onCustomize3D,
  onCustomizeHighlightSlider,
  onAddCategory,
  onDeleteCategory,
  onAddSubcategory,
  onDeleteSubcategory,
  customBoxes = [],
  customLinks = [],
  visibility,
  isHomeEditMode = false,
  onExploreCatalog,
  onViewBestsellers,
  onOpenAccount,
  onScrollToVouchers,
  onNavigateLink = () => {},
  renderSection = 'all',
  alignment = 'left',
  reverseSplit = false,
  onEditHero,
  onToggleSecondaryCta,
  onToggleGuaranteesSection,
  onAddGuarantee,
  onEditGuarantee,
  onDeleteGuarantee,
  onAddCustomBox,
  onEditCustomBox,
  onDeleteCustomBox,
  onAddHeroLink,
  onEditHeroLink,
  onDeleteHeroLink,
  onDeleteSocialAccount,
  onToggleHeroSection,
  onToggleHeroEyebrow,
  onToggleShareCta,
  onEditHeroInstallIcon,
  onToggleHeroInstallCta,
  onToggleShortcutsStrip,
  onEditPromoCard,
  onTogglePromoCard,
  onAddShortcutTile,
  onEditShortcutTile,
  onDeleteShortcutTile,
  onResetShortcutTiles,
  onToggleVisibility,
  onQuickEditField,
  onToggleHero3d,
}: HeroProps) {
  const [isCategoriesOpen, setIsCategoriesOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [targetParentCategory, setTargetParentCategory] = useState('__top__');
  const [categoryFeedback, setCategoryFeedback] = useState<string | null>(null);
  const categoryMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isCategoriesOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        categoryMenuRef.current &&
        !categoryMenuRef.current.contains(event.target as Node)
      ) {
        setIsCategoriesOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsCategoriesOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isCategoriesOpen]);

  const handleCategoryCreate = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim().slice(0, 60);
    if (!trimmed) return;

    if (targetParentCategory !== '__top__' && onAddSubcategory) {
      const existingSubs = subcategoriesMap[targetParentCategory] ?? [];
      const alreadyExists = existingSubs.some(
        (sub) => sub.toLowerCase() === trimmed.toLowerCase()
      );
      if (alreadyExists) {
        setCategoryFeedback(
          `"${trimmed}" is already inside ${targetParentCategory}.`
        );
        return;
      }
      onAddSubcategory(targetParentCategory, trimmed);
      setNewCategoryName('');
      setCategoryFeedback(`Added "${trimmed}" inside ${targetParentCategory}.`);
      window.setTimeout(() => setCategoryFeedback(null), 2400);
      return;
    }

    if (!onAddCategory) return;
    const alreadyExists = categories.some(
      (cat) => cat.toLowerCase() === trimmed.toLowerCase()
    );
    if (alreadyExists) {
      setCategoryFeedback(`"${trimmed}" is already in your store categories.`);
      return;
    }
    onAddCategory(trimmed);
    setNewCategoryName('');
    setCategoryFeedback(`Added "${trimmed}" to store departments.`);
    window.setTimeout(() => setCategoryFeedback(null), 2400);
  };

  const whatsappUrl = buildWhatsAppUrl(
    socialLinks.whatsappNumber,
    socialLinks.whatsappMessage
  );
  const heroCustomLinks = customLinks.filter((l) => l.placement === 'hero');
  const hasSocials =
    Boolean(whatsappUrl) ||
    socialLinks.accounts.length > 0 ||
    heroCustomLinks.length > 0;
  const showSecondaryCta = visibility?.showHeroSecondaryCta ?? true;
  const showGuarantees = visibility?.showHeroGuarantees ?? true;
  const showHeroSection = visibility?.showHeroSection ?? true;
  const showHeroEyebrow = visibility?.showHeroEyebrow ?? true;
  const showHeroHeadline = visibility?.showHeroHeadline ?? true;
  const showHeroDescription = visibility?.showHeroDescription ?? true;
  const showHeroPrimaryCta = visibility?.showHeroPrimaryCta ?? true;
  const showHeroDepartmentsBtn = visibility?.showHeroDepartmentsBtn ?? true;
  const showHeroQuickDeptStrip = visibility?.showHeroQuickDeptStrip ?? true;
  const showHeroSocialsRow = visibility?.showHeroSocialsRow ?? true;
  const showShareCta = visibility?.showHeroShareCta ?? true;
  const showHeroInstallCta = visibility?.showHeroInstallCta ?? true;
  const resolvedInstallCta = {
    ...DEFAULT_HERO_INSTALL_CTA,
    ...hero.installCta,
  };
  const showShortcutsStrip = visibility?.showMarketplaceShortcuts ?? true;
  const showPromoCard = hero.showPromoCard ?? true;

  const toggleVis = (key: keyof SiteVisibilityConfig, fallback?: () => void) => {
    if (onToggleVisibility) onToggleVisibility(key);
    else if (fallback) fallback();
  };

  const renderHeroStage = renderSection === 'all' || renderSection === 'heroStage';
  const renderTrustBar = renderSection === 'all' || renderSection === 'trustBar';
  const renderShortcutsStrip = renderSection === 'all' || renderSection === 'shortcutsStrip';
  const renderHighlightSlider = renderSection === 'all' || renderSection === 'highlightSlider';

  const alignTextClass =
    alignment === 'center'
      ? 'text-center items-center'
      : alignment === 'right'
        ? 'text-right items-end'
        : 'text-left items-start';
  const alignFlexClass =
    alignment === 'center'
      ? 'justify-center'
      : alignment === 'right'
        ? 'justify-end'
        : 'justify-start';

  const resolvedTiles: MarketplaceShortcutTile[] = (
    Array.isArray(hero.shortcutTiles)
      ? hero.shortcutTiles
      : buildDefaultShortcutTiles(categories, freeShippingThreshold)
  ).filter(
    (tile) =>
      tile.id !== 'default-track-order' &&
      tile.targetUrl.trim().toLowerCase() !== '#track-order'
  );

  const handleTileAction = (targetUrl: string) => {
    const clean = targetUrl.trim();
    if (!clean || clean === '#catalog') {
      onExploreCatalog();
      return;
    }
    if (clean === '#vouchers-strip') {
      if (onScrollToVouchers) onScrollToVouchers();
      else onExploreCatalog();
      return;
    }
    if (clean === '#account' || clean === '#track-order') {
      if (onOpenAccount) onOpenAccount();
      else onNavigateLink(clean);
      return;
    }
    if (clean.startsWith('#category:')) {
      const cat = clean.slice('#category:'.length);
      onSelectCategory?.(cat, 'All');
      return;
    }
    onNavigateLink(clean);
  };

  return (
    <section
      id={renderHeroStage ? 'top' : undefined}
      className="bg-transparent"
    >
      {/* Modern Editorial Hero Stage */}
      {renderHeroStage && (!showHeroSection ? (
        isHomeEditMode &&
        onToggleHeroSection && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-3">
            <div className="bg-white border border-dashed border-slate-300 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-600">
                Top Hero Deal Banner is hidden from shoppers.
              </span>
              <button
                type="button"
                onClick={onToggleHeroSection}
                className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-md hover:border-slate-900 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore Hero Banner</span>
              </button>
            </div>
          </div>
        )
      ) : (
        <div className="relative overflow-hidden hero-aurora-stage backdrop-blur-[2px]">
          {/* Colorful translucent multi-hue studio aurora blobs */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 -right-24 w-[460px] h-[460px] rounded-full bg-rose-400/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 w-[380px] h-[380px] rounded-full bg-teal-400/18 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/3 left-1/2 -translate-x-1/2 w-[320px] h-[320px] rounded-full bg-amber-300/18 blur-3xl"
          />

          <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-7 lg:pt-8 lg:pb-10">
            {/* Top Eyebrow Bar + Categories Dropdown Corner */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div className="flex flex-wrap items-center gap-2">
                {showHeroEyebrow ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/70 backdrop-blur-md border border-rose-200/80 text-[11px] sm:text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent)] shadow-2xs">
                      {hero.eyebrow}
                    </span>
                    {isHomeEditMode && (
                      <InlineEditControls
                        label="Hero Eyebrow"
                        onEdit={
                          onQuickEditField
                            ? () =>
                                onQuickEditField({
                                  fieldId: 'heroEyebrow',
                                  title: 'Hero Eyebrow Tag',
                                  label: 'Eyebrow Text',
                                  value: hero.eyebrow,
                                  visibilityKey: 'showHeroEyebrow',
                                  isVisible: showHeroEyebrow,
                                })
                            : onEditHero
                        }
                        onHide={() => toggleVis('showHeroEyebrow', onToggleHeroEyebrow)}
                      />
                    )}
                  </span>
                ) : (
                  isHomeEditMode && (
                    <RestoreHiddenPill
                      label="Eyebrow"
                      onRestore={() => toggleVis('showHeroEyebrow', onToggleHeroEyebrow)}
                    />
                  )
                )}
                {isHomeEditMode && onEditHero && (
                  <button
                    type="button"
                    onClick={onEditHero}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#141413] bg-white/95 border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer whitespace-nowrap shadow-2xs"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>All Hero Text</span>
                  </button>
                )}
                {isHomeEditMode && onToggleHeroSection && (
                  <button
                    type="button"
                    onClick={onToggleHeroSection}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] bg-white/95 border border-[#D4D4CE] rounded-full hover:border-[var(--accent)] cursor-pointer whitespace-nowrap shadow-2xs"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Hide Hero Banner</span>
                  </button>
                )}
              </div>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              {showHeroInstallCta && resolvedInstallCta.placement === 'top-bar' && (
                <HeroInstallControl
                  config={resolvedInstallCta}
                  storeName={storeName}
                  isHomeEditMode={isHomeEditMode}
                  onEdit={onEditHeroInstallIcon}
                  onToggleHide={() => toggleVis('showHeroInstallCta', onToggleHeroInstallCta)}
                />
              )}
              {!showHeroInstallCta && resolvedInstallCta.placement === 'top-bar' && isHomeEditMode && (
                <RestoreHiddenPill
                  label="Install Button"
                  onRestore={() => toggleVis('showHeroInstallCta', onToggleHeroInstallCta)}
                />
              )}

            {showHeroDepartmentsBtn ? (
            <div ref={categoryMenuRef} className="relative inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsCategoriesOpen((prev) => !prev)}
                aria-expanded={isCategoriesOpen}
                aria-haspopup="true"
                className={`inline-flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  isCategoriesOpen
                    ? 'glass-btn-contrary-navy'
                    : 'glass-btn-contrary-frost'
                }`}
              >
                <LayoutGrid className="w-4 h-4 text-[var(--accent)]" strokeWidth={1.9} />
                <span>
                  {activeCategory !== 'All'
                    ? `${activeCategory}${
                        activeSubcategory && activeSubcategory !== 'All'
                          ? ` · ${activeSubcategory}`
                          : ''
                      }`
                    : 'All Departments'}
                </span>
                <span
                  className={`text-[11px] tabular-nums ${
                    isCategoriesOpen ? 'text-white/80' : 'text-slate-600'
                  }`}
                >
                  ({categories.length})
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${
                    isCategoriesOpen ? 'rotate-180' : ''
                  }`}
                  strokeWidth={2}
                />
              </button>
              {isHomeEditMode && (
                <InlineEditControls
                  label="Departments Button"
                  onHide={() => toggleVis('showHeroDepartmentsBtn')}
                />
              )}

              {isCategoriesOpen && (
                <div
                  role="region"
                  aria-label="All product categories"
                  className="absolute right-0 top-full mt-2 w-[min(92vw,400px)] z-40 bg-white border border-[#E4E4E0] rounded-xl shadow-2xl overflow-hidden"
                >
                  <div className="px-4 py-3 bg-[#FAFAFA] border-b border-[#E4E4E0] flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-[#141413]">
                        Store Departments &amp; Sections
                      </p>
                      <p className="text-[11px] text-[#5A5A56]">
                        Select any department or subcategory to browse
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsCategoriesOpen(false)}
                      aria-label="Close categories menu"
                      className="p-1 text-[#5A5A56] hover:text-[#141413] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="max-h-80 overflow-y-auto p-2 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectCategory?.('All', 'All');
                        setIsCategoriesOpen(false);
                      }}
                      className={`w-full min-h-[40px] px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        activeCategory === 'All'
                          ? 'bg-[#141413] text-white font-semibold'
                          : 'text-[#141413] hover:bg-[#F5F3EE]'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        {activeCategory === 'All' && (
                          <Check className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>All Departments</span>
                      </span>
                      <span
                        className={`text-[11px] tabular-nums ${
                          activeCategory === 'All' ? 'text-white/90' : 'text-[#5A5A56]'
                        }`}
                      >
                        {totalProductCount} items
                      </span>
                    </button>

                    {categories.map((cat) => {
                      const count = categoryCounts[cat] ?? 0;
                      const isDeptSelected =
                        activeCategory === cat &&
                        (!activeSubcategory || activeSubcategory === 'All');
                      const isDeptParentActive = activeCategory === cat;
                      const subs = subcategoriesMap[cat] ?? [];

                      return (
                        <div key={cat} className="space-y-0.5">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectCategory?.(cat, 'All');
                                setIsCategoriesOpen(false);
                              }}
                              className={`flex-1 px-3 py-2 rounded-md text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer text-left ${
                                isDeptSelected
                                  ? 'bg-[#141413] text-white font-medium'
                                  : isDeptParentActive
                                    ? 'bg-[#F2F2F0] text-[#141413] font-medium'
                                    : 'text-[#141413] hover:bg-[#F2F2F0]'
                              }`}
                            >
                              <span className="flex items-center gap-2 truncate">
                                {isDeptSelected && (
                                  <Check className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span className="truncate">{cat}</span>
                                {isKidsCategory(cat) && (
                                  <span
                                    className={`text-[10px] font-normal ${
                                      isDeptSelected
                                        ? 'text-white/75'
                                        : 'text-[#5A5A56]'
                                    }`}
                                  >
                                    (1M–10Y)
                                  </span>
                                )}
                              </span>
                              <span
                                className={`text-[11px] tabular-nums shrink-0 ${
                                  isDeptSelected ? 'text-white/80' : 'text-[#5A5A56]'
                                }`}
                              >
                                {count} {count === 1 ? 'item' : 'items'}
                              </span>
                            </button>

                            {isAdmin && onDeleteCategory && categories.length > 1 && (
                              <button
                                type="button"
                                onClick={() => onDeleteCategory(cat)}
                                aria-label={`Remove ${cat} category`}
                                title={`Remove ${cat}`}
                                className="p-2 text-[#5A5A56] hover:text-[var(--accent)] rounded-md hover:bg-[#FAFAFA] cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {subs.length > 0 && (
                            <div className="ml-4 pl-2.5 border-l border-[#E4E4E0] space-y-0.5 py-0.5">
                              {subs.map((sub) => {
                                const subCount = subcategoryCounts[cat]?.[sub] ?? 0;
                                const isSubSelected =
                                  activeCategory === cat && activeSubcategory === sub;
                                return (
                                  <div
                                    key={`${cat}-${sub}`}
                                    className="flex items-center gap-1"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onSelectCategory?.(cat, sub);
                                        setIsCategoriesOpen(false);
                                      }}
                                      className={`flex-1 px-2.5 py-1.5 rounded text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer text-left ${
                                        isSubSelected
                                          ? 'bg-[#141413] text-white font-medium'
                                          : 'text-[#5A5A56] hover:bg-[#F2F2F0] hover:text-[#141413]'
                                      }`}
                                    >
                                      <span className="flex items-center gap-1.5 truncate">
                                        {isSubSelected && (
                                          <Check className="w-3 h-3 shrink-0" />
                                        )}
                                        <span className="truncate">{sub}</span>
                                      </span>
                                      <span
                                        className={`text-[10px] tabular-nums shrink-0 ${
                                          isSubSelected
                                            ? 'text-white/80'
                                            : 'text-[#8A8A84]'
                                        }`}
                                      >
                                        {subCount}
                                      </span>
                                    </button>

                                    {isAdmin && onDeleteSubcategory && (
                                      <button
                                        type="button"
                                        onClick={() => onDeleteSubcategory(cat, sub)}
                                        aria-label={`Remove ${sub} from ${cat}`}
                                        title={`Remove ${sub}`}
                                        className="p-1 text-[#8A8A84] hover:text-[var(--accent)] rounded cursor-pointer shrink-0"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {isAdmin && onAddCategory && (
                    <form
                      onSubmit={handleCategoryCreate}
                      className="p-3 bg-[#FAFAFA] border-t border-[#E4E4E0] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="hero-new-category-input"
                          className="text-[11px] font-semibold uppercase tracking-wider text-[#5A5A56]"
                        >
                          Add Category / Subcategory
                        </label>
                        <select
                          value={targetParentCategory}
                          onChange={(e) => setTargetParentCategory(e.target.value)}
                          aria-label="Target department for new category"
                          className="h-7 px-2 text-[11px] bg-white border border-[#D4D4CE] rounded text-[#141413]"
                        >
                          <option value="__top__">New Top Department</option>
                          {categories.map((cat) => (
                            <option key={cat} value={cat}>
                              Inside: {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          id="hero-new-category-input"
                          type="text"
                          maxLength={60}
                          value={newCategoryName}
                          onChange={(e) => setNewCategoryName(e.target.value)}
                          placeholder={
                            targetParentCategory === '__top__'
                              ? 'e.g., Handbags, Watches, Home'
                              : `e.g., New section in ${targetParentCategory}`
                          }
                          className="flex-1 min-w-0 h-9 px-2.5 text-xs bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                        />
                        <button
                          type="submit"
                          disabled={!newCategoryName.trim()}
                          className="h-9 px-3 inline-flex items-center gap-1 text-xs font-medium bg-[#141413] text-white rounded-md hover:bg-[#2B2B29] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                      {categoryFeedback && (
                        <p className="text-[11px] text-[var(--accent)] font-medium">
                          {categoryFeedback}
                        </p>
                      )}
                    </form>
                  )}
                </div>
              )}
            </div>
            ) : (
              isHomeEditMode && (
                <RestoreHiddenPill
                  label="Departments Button"
                  onRestore={() => toggleVis('showHeroDepartmentsBtn')}
                />
              )
            )}
            </div>
          </div>

          {/* Hero Split: Editorial Headline Left + 3D Podium Showcase Right */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-stretch">
            <div
              className={`${
                hero3dShowcase?.enabled === false && !isAdmin
                  ? 'lg:col-span-12 max-w-2xl'
                  : 'lg:col-span-6'
              } ${reverseSplit ? 'lg:order-2' : 'lg:order-1'} flex flex-col justify-center ${alignTextClass} ${
                hero3dShowcase?.enabled === false && !isAdmin && alignment === 'center'
                  ? 'mx-auto'
                  : hero3dShowcase?.enabled === false && !isAdmin && alignment === 'right'
                    ? 'ml-auto'
                    : ''
              }`}
            >
              {showHeroHeadline ? (
                <div className="flex items-start gap-2 mb-3.5 w-full">
                  <h1 className="theme-heading font-serif text-[clamp(2.15rem,4.1vw,3.45rem)] leading-[1.08] font-semibold text-[#0F172A] tracking-tight text-balance flex-1">
                    {hero.headline}
                  </h1>
                  {isHomeEditMode && (
                    <InlineEditControls
                      label="Hero Headline"
                      className="mt-2"
                      onEdit={
                        onQuickEditField
                          ? () =>
                              onQuickEditField({
                                fieldId: 'heroHeadline',
                                title: 'Hero Main Headline',
                                label: 'Headline Text',
                                value: hero.headline,
                                multiline: true,
                                visibilityKey: 'showHeroHeadline',
                                isVisible: showHeroHeadline,
                              })
                          : onEditHero
                      }
                      onHide={() => toggleVis('showHeroHeadline')}
                    />
                  )}
                </div>
              ) : (
                isHomeEditMode && (
                  <div className="mb-3">
                    <RestoreHiddenPill
                      label="Hero Headline"
                      onRestore={() => toggleVis('showHeroHeadline')}
                    />
                  </div>
                )
              )}

              {showHeroDescription ? (
                <div className="flex items-start gap-2 mb-6 w-full max-w-xl">
                  <p className="text-sm sm:text-[15px] leading-relaxed text-slate-700 flex-1">
                    {hero.description}
                  </p>
                  {isHomeEditMode && (
                    <InlineEditControls
                      label="Hero Description"
                      onEdit={
                        onQuickEditField
                          ? () =>
                              onQuickEditField({
                                fieldId: 'heroDescription',
                                title: 'Hero Description Paragraph',
                                label: 'Description Text',
                                value: hero.description,
                                multiline: true,
                                visibilityKey: 'showHeroDescription',
                                isVisible: showHeroDescription,
                              })
                          : onEditHero
                      }
                      onHide={() => toggleVis('showHeroDescription')}
                    />
                  )}
                </div>
              ) : (
                isHomeEditMode && (
                  <div className="mb-4">
                    <RestoreHiddenPill
                      label="Hero Description"
                      onRestore={() => toggleVis('showHeroDescription')}
                    />
                  </div>
                )
              )}

              <div className={`flex flex-wrap items-center ${alignFlexClass} gap-3 w-full`}>
                {showHeroPrimaryCta ? (
                  <span className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onExploreCatalog}
                      className="glass-btn-primary group inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>{hero.primaryCta}</span>
                      <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" strokeWidth={2} />
                    </button>
                    {isHomeEditMode && (
                      <InlineEditControls
                        label="Primary Hero Button"
                        onEdit={
                          onQuickEditField
                            ? () =>
                                onQuickEditField({
                                  fieldId: 'heroPrimaryCta',
                                  title: 'Hero Primary Button',
                                  label: 'Button Label',
                                  value: hero.primaryCta,
                                  visibilityKey: 'showHeroPrimaryCta',
                                  isVisible: showHeroPrimaryCta,
                                })
                            : onEditHero
                        }
                        onHide={() => toggleVis('showHeroPrimaryCta')}
                      />
                    )}
                  </span>
                ) : (
                  isHomeEditMode && (
                    <RestoreHiddenPill
                      label="Primary Button"
                      onRestore={() => toggleVis('showHeroPrimaryCta')}
                    />
                  )
                )}

                {showSecondaryCta ? (
                  <span className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={onViewBestsellers}
                      className="glass-btn-contrary-teal min-h-[44px] px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {hero.secondaryCta}
                    </button>
                    {isHomeEditMode && (
                      <InlineEditControls
                        label="Secondary Hero Button"
                        onEdit={
                          onQuickEditField
                            ? () =>
                                onQuickEditField({
                                  fieldId: 'heroSecondaryCta',
                                  title: 'Hero Secondary Button',
                                  label: 'Button Label',
                                  value: hero.secondaryCta,
                                  visibilityKey: 'showHeroSecondaryCta',
                                  isVisible: showSecondaryCta,
                                })
                            : onEditHero
                        }
                        onHide={() => toggleVis('showHeroSecondaryCta', onToggleSecondaryCta)}
                      />
                    )}
                  </span>
                ) : (
                  isHomeEditMode && (
                    <RestoreHiddenPill
                      label="2nd Button"
                      onRestore={() => toggleVis('showHeroSecondaryCta', onToggleSecondaryCta)}
                    />
                  )
                )}

                {showShareCta ? (
                  <span className="inline-flex items-center gap-1">
                    <ShareStoreControl
                      storeName={storeName}
                      headline={hero.headline}
                      variant="hero"
                    />
                    {isHomeEditMode && (
                      <InlineEditControls
                        label="Share Button"
                        onHide={() => toggleVis('showHeroShareCta', onToggleShareCta)}
                      />
                    )}
                  </span>
                ) : (
                  isHomeEditMode && (
                    <RestoreHiddenPill
                      label="Share Button"
                      onRestore={() => toggleVis('showHeroShareCta', onToggleShareCta)}
                    />
                  )
                )}

                {showHeroInstallCta ? (
                  resolvedInstallCta.placement === 'cta-row' && (
                    <HeroInstallControl
                      config={resolvedInstallCta}
                      storeName={storeName}
                      isHomeEditMode={isHomeEditMode}
                      onEdit={onEditHeroInstallIcon}
                      onToggleHide={() => toggleVis('showHeroInstallCta', onToggleHeroInstallCta)}
                    />
                  )
                ) : (
                  isHomeEditMode && (
                    <RestoreHiddenPill
                      label="Install Button"
                      onRestore={() => toggleVis('showHeroInstallCta', onToggleHeroInstallCta)}
                    />
                  )
                )}
              </div>

              {/* Instant Quick Department Access Strip */}
              {categories.length > 0 && (showHeroQuickDeptStrip ? (
                <div className="mt-5 w-full">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      Quick Department Access
                    </p>
                    {isHomeEditMode && (
                      <InlineEditControls
                        label="Quick Department Pills"
                        onHide={() => toggleVis('showHeroQuickDeptStrip')}
                      />
                    )}
                  </div>
                  <div
                    role="navigation"
                    aria-label="Quick department jump"
                    className={`flex items-center ${alignFlexClass} gap-2 overflow-x-auto no-scrollbar pb-1`}
                  >
                    {categories.slice(0, 6).map((cat) => {
                      const isCatActive = activeCategory === cat;
                      return (
                        <button
                          key={`hero-dept-${cat}`}
                          type="button"
                          onClick={() => onSelectCategory?.(cat, 'All')}
                          className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer ${
                            isCatActive
                              ? 'glass-btn-primary'
                              : 'glass-btn-contrary-frost'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                isHomeEditMode && (
                  <div className="mt-4">
                    <RestoreHiddenPill
                      label="Quick Dept Pills"
                      onRestore={() => toggleVis('showHeroQuickDeptStrip')}
                    />
                  </div>
                )
              ))}

              {(hasSocials || isHomeEditMode) && (showHeroSocialsRow ? (
                <div className={`mt-4 pt-3.5 border-t border-slate-900/10 flex flex-wrap items-center ${alignFlexClass} gap-x-5 gap-y-2 text-xs font-medium text-slate-700 w-full`}>
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target={isInAppSocialBrowser() ? undefined : '_blank'}
                      rel={isInAppSocialBrowser() ? undefined : 'noopener noreferrer'}
                      className="inline-flex items-center gap-1.5 text-[#141413] hover:text-[var(--accent)] transition-colors whitespace-nowrap"
                    >
                      <WhatsAppIcon className="w-3.5 h-3.5 text-[#128C7E]" />
                      <span>WhatsApp</span>
                    </a>
                  )}

                  {socialLinks.accounts.map((acc) => {
                    const safeAccUrl = sanitizeSafeHttpUrl(acc.url);
                    if (!safeAccUrl) return null;
                    return (
                    <span key={acc.id} className="inline-flex items-center gap-1">
                      <a
                        href={safeAccUrl}
                        target={isInAppSocialBrowser() ? undefined : '_blank'}
                        rel={isInAppSocialBrowser() ? undefined : 'noopener noreferrer'}
                        className="inline-flex items-center gap-1.5 hover:text-[#141413] transition-colors whitespace-nowrap"
                      >
                        <SocialPlatformIcon
                          platform={acc.platform}
                          className="w-3.5 h-3.5"
                        />
                        <span>{acc.label}</span>
                      </a>
                      {isHomeEditMode && onDeleteSocialAccount && (
                        <button
                          type="button"
                          onClick={() => onDeleteSocialAccount(acc.id)}
                          aria-label={`Delete ${acc.label}`}
                          className="p-0.5 text-[#5A5A56] hover:text-[var(--accent)] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                    );
                  })}

                  {heroCustomLinks.map((link) => {
                    const resolvedUrl = normalizeSiteLinkUrl(link.url);
                    const openNewTab =
                      (link.openInNewTab ?? isExternalSiteLink(resolvedUrl)) &&
                      !isInAppSocialBrowser();

                    return (
                      <span
                        key={link.id}
                        className="inline-flex items-center gap-1"
                      >
                        {openNewTab ? (
                          <a
                            href={resolvedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#141413] hover:text-[var(--accent)] hover:underline underline-offset-4 transition-colors whitespace-nowrap"
                          >
                            <span>{link.label}</span>
                            <ExternalLink className="w-3 h-3 text-[#8A8A84]" />
                          </a>
                        ) : isExternalSiteLink(resolvedUrl) ? (
                          <a
                            href={resolvedUrl}
                            className="inline-flex items-center gap-1 text-[#141413] hover:text-[var(--accent)] hover:underline underline-offset-4 transition-colors whitespace-nowrap"
                          >
                            <span>{link.label}</span>
                            <ExternalLink className="w-3 h-3 text-[#8A8A84]" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigateLink(resolvedUrl)}
                            className="text-[#141413] hover:text-[var(--accent)] hover:underline underline-offset-4 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            {link.label}
                          </button>
                        )}

                        {isHomeEditMode && (
                          <span className="inline-flex items-center gap-0.5 ml-0.5">
                            {onEditHeroLink && (
                              <button
                                type="button"
                                onClick={() => onEditHeroLink(link)}
                                aria-label={`Edit ${link.label}`}
                                className="p-0.5 text-[#5A5A56] hover:text-[#141413] cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                            {onDeleteHeroLink && (
                              <button
                                type="button"
                                onClick={() => onDeleteHeroLink(link.id)}
                                aria-label={`Delete ${link.label}`}
                                className="p-0.5 text-[#5A5A56] hover:text-[var(--accent)] cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </span>
                        )}
                      </span>
                    );
                  })}

                  {isHomeEditMode && onAddHeroLink && (
                    <button
                      type="button"
                      onClick={onAddHeroLink}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Link</span>
                    </button>
                  )}

                  {isHomeEditMode && (
                    <InlineEditControls
                      label="Social Links Row"
                      onHide={() => toggleVis('showHeroSocialsRow')}
                    />
                  )}
                </div>
              ) : (
                isHomeEditMode && (
                  <div className="mt-4">
                    <RestoreHiddenPill
                      label="Social Links Row"
                      onRestore={() => toggleVis('showHeroSocialsRow')}
                    />
                  </div>
                )
              ))}
            </div>

            {/* Right column: 3D Product Showcase inside Deal Stage */}
            {(hero3dShowcase?.enabled !== false || isAdmin) && (
              <div
                className={`lg:col-span-6 ${
                  reverseSplit ? 'lg:order-1' : 'lg:order-2'
                } relative flex flex-col items-center justify-center rounded-3xl glass-surface p-3 sm:p-4 overflow-hidden bg-[radial-gradient(circle_at_50%_40%,rgba(244,63,94,0.12),rgba(20,184,166,0.10)_52%,transparent_80%)]`}
              >
                {isHomeEditMode && onToggleHero3d && (
                  <div className="w-full flex justify-end px-2 pt-1 pb-1">
                    {hero3dShowcase?.enabled === false ? (
                      <RestoreHiddenPill
                        label="3D Box"
                        onRestore={onToggleHero3d}
                      />
                    ) : (
                      <InlineEditControls
                        label="3D Showcase Box"
                        onEdit={onCustomize3D}
                        onHide={onToggleHero3d}
                      />
                    )}
                  </div>
                )}
                {products.length > 0 ||
                (hero3dShowcase?.mode === 'custom' &&
                  (hero3dShowcase.items?.length ?? 0) > 0) ||
                isAdmin ? (
                  <Suspense
                    fallback={
                      <div className="w-full h-[300px] lg:h-[360px] rounded-2xl bg-white/45 flex items-center justify-center text-xs font-medium text-slate-500">
                        Loading 3D showcase...
                      </div>
                    }
                  >
                    <Department3DShowcase
                      products={products}
                      categories={categories}
                      activeCategory={activeCategory}
                      activeSubcategory={activeSubcategory}
                      showcaseConfig={hero3dShowcase}
                      isAdmin={isAdmin}
                      onSelectDepartment={(cat, sub) =>
                        onSelectCategory?.(cat, sub)
                      }
                      onInspectProduct={onInspectProduct}
                      onNavigateLink={onNavigateLink}
                      onCustomize={onCustomize3D}
                    />
                  </Suspense>
                ) : (
                  <div className="w-full h-full min-h-[260px] lg:min-h-[360px] rounded-xl overflow-hidden border border-white/80 bg-white shadow-md">
                    <ResilientImage
                      src={hero.imageUrl}
                      alt={`${storeName} — ${hero.headline}`}
                      fallbackLabel={`${storeName} Studio Collection`}
                      enableFullPreview
                      priority
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {showHeroInstallCta && resolvedInstallCta.placement === 'hero-corner' && (
            <div className="mt-4 flex justify-end sm:mt-0 sm:absolute sm:bottom-4 sm:right-6 z-20">
              <HeroInstallControl
                config={resolvedInstallCta}
                storeName={storeName}
                isHomeEditMode={isHomeEditMode}
                onEdit={onEditHeroInstallIcon}
                onToggleHide={onToggleHeroInstallCta}
              />
            </div>
          )}
        </div>
      </div>
      ))}

      {/* Refined Midnight Obsidian Translucent Glass Trust & Guarantees Bar */}
      {renderTrustBar && (showGuarantees || isHomeEditMode) && (
        <div className="bg-gradient-to-r from-[#0F172A]/90 via-[#1E1B4B]/88 to-[#0F172A]/90 backdrop-blur-xl text-slate-50 border-b border-white/15">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3">
            {isHomeEditMode && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-white/15">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/80">
                  Trust Bar / Highlight Boxes ({hero.guarantees.length})
                  {!showGuarantees ? ' · Hidden' : ''}
                </span>
                <div className="flex items-center gap-2">
                  {onAddGuarantee && (
                    <button
                      type="button"
                      onClick={onAddGuarantee}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#141413] bg-white rounded cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Item</span>
                    </button>
                  )}
                  {onToggleGuaranteesSection && (
                    <button
                      type="button"
                      onClick={onToggleGuaranteesSection}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-white/15 rounded hover:bg-white/25 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{showGuarantees ? 'Hide Strip' : 'Show Strip'}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {showGuarantees && (
              <div
                className={`flex flex-wrap items-center ${
                  alignment === 'center'
                    ? 'justify-center'
                    : alignment === 'right'
                      ? 'justify-end'
                      : 'justify-around sm:justify-between'
                } gap-x-6 gap-y-2`}
              >
                {hero.guarantees.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 text-xs font-medium tracking-tight"
                    title={item.subtitle}
                  >
                    {getGuaranteeIcon(item.title, idx)}
                    <span className="whitespace-nowrap">{item.title}</span>
                    {isHomeEditMode && (
                      <span className="inline-flex items-center gap-0.5 ml-1">
                        {onEditGuarantee && (
                          <button
                            type="button"
                            onClick={() => onEditGuarantee(idx, item)}
                            aria-label={`Edit ${item.title}`}
                            className="p-0.5 text-white/75 hover:text-white cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                        {onDeleteGuarantee && (
                          <button
                            type="button"
                            onClick={() => onDeleteGuarantee(idx)}
                            aria-label={`Delete ${item.title}`}
                            className="p-0.5 text-white/75 hover:text-[#FCD34D] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick Marketplace Feature & Category Shortcuts Strip */}
      {renderShortcutsStrip && (!showShortcutsStrip ? (
        isHomeEditMode &&
        onToggleShortcutsStrip && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-3">
            <div className="bg-white border border-dashed border-[#D4D4CE] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#5A5A56]">
                Quick Promo Card &amp; Category Shortcuts Strip is hidden.
              </span>
              <button
                type="button"
                onClick={onToggleShortcutsStrip}
                className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-[#141413] bg-[#FAFAFA] border border-[#D4D4CE] rounded-md hover:border-[#141413] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore Shortcuts Strip</span>
              </button>
            </div>
          </div>
        )
      ) : (
        <div className="bg-white/55 backdrop-blur-md border-b border-white/75">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 space-y-2.5">
            {isHomeEditMode && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EFEFED]">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5A5A56]">
                  Promo Card &amp; Shortcut Tiles ({resolvedTiles.length})
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {!showPromoCard && onTogglePromoCard && (
                    <button
                      type="button"
                      onClick={onTogglePromoCard}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#141413] bg-[#FAFAFA] border border-[#D4D4CE] rounded hover:border-[#141413] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restore Promo Card</span>
                    </button>
                  )}
                  {onAddShortcutTile && (
                    <button
                      type="button"
                      onClick={onAddShortcutTile}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#141413] bg-[#FAFAFA] border border-[#D4D4CE] rounded hover:border-[#141413] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Tile</span>
                    </button>
                  )}
                  {Array.isArray(hero.shortcutTiles) && onResetShortcutTiles && (
                    <button
                      type="button"
                      onClick={onResetShortcutTiles}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#5A5A56] bg-white border border-[#D4D4CE] rounded hover:text-[#141413] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Default Tiles</span>
                    </button>
                  )}
                  {onToggleShortcutsStrip && (
                    <button
                      type="button"
                      onClick={onToggleShortcutsStrip}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] bg-white border border-[#D4D4CE] rounded hover:border-[var(--accent)] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hide Strip</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            <div
              className={`flex items-stretch gap-3 overflow-x-auto pb-1 ${
                alignment === 'center'
                  ? 'sm:justify-center'
                  : alignment === 'right'
                    ? 'sm:justify-end'
                    : 'justify-start'
              }`}
            >
              {/* Left Featured Promo Card */}
              {showPromoCard && (
                <div className="relative shrink-0 w-44 sm:w-48">
                  {isHomeEditMode && (
                    <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1">
                      {onEditPromoCard && (
                        <button
                          type="button"
                          onClick={onEditPromoCard}
                          aria-label="Edit Promo Card"
                          className="p-1 rounded bg-white/95 border border-[#D4D4CE] text-[#141413] hover:border-[#141413] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      {onTogglePromoCard && (
                        <button
                          type="button"
                          onClick={onTogglePromoCard}
                          aria-label="Remove Promo Card"
                          className="p-1 rounded bg-white/95 border border-[#D4D4CE] text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      hero.promoCardTargetUrl?.trim()
                        ? handleTileAction(hero.promoCardTargetUrl)
                        : onScrollToVouchers
                          ? onScrollToVouchers()
                          : onExploreCatalog()
                    }
                    className="glass-surface promo-tile-rose group w-full h-full rounded-2xl p-3 flex flex-col justify-between text-left hover:border-[var(--accent)] hover:-translate-y-0.5 active:scale-[0.985] transition-all duration-200 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#9F1239] via-[#BE185D] to-[#E11D48] text-white flex flex-col items-center justify-center shrink-0 leading-none shadow-sm">
                        <span className="text-[7px] font-bold uppercase text-[#FDE68A]">
                          {hero.promoCardEyebrow?.trim() || 'UP TO'}
                        </span>
                        <span className="text-sm font-black tabular-nums">
                          {hero.promoCardBadge?.trim() || `${promoDiscountPercent}%`}
                        </span>
                        <span className="text-[7px] font-bold uppercase text-[#FDE68A]">
                          {hero.promoCardSubBadge?.trim() || 'OFF'}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 leading-tight truncate">
                          {hero.promoCardTitle?.trim() || 'Vouchers'}
                        </p>
                        <p className="text-[11px] font-semibold text-[var(--accent)] leading-tight truncate">
                          {hero.promoCardSubtitle?.trim() || '& Deals'}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 pt-1.5 border-t border-rose-200/60 flex items-center justify-between text-[11px] font-semibold text-slate-900">
                      <span>{hero.promoCardCta?.trim() || 'Shop here'}</span>
                      <ChevronRight className="w-3.5 h-3.5 text-[var(--accent)] transition-transform duration-200 group-hover:translate-x-0.5" />
                    </div>
                  </button>
                </div>
              )}

              {/* Customizable Shortcut Tiles */}
              {resolvedTiles.map((tile) => (
                <div
                  key={tile.id}
                  className="relative shrink-0 w-20 sm:w-24 flex flex-col items-center text-center group"
                >
                  {isHomeEditMode && (
                    <div className="absolute -top-1 -right-1 z-10 flex items-center gap-0.5">
                      {onEditShortcutTile && (
                        <button
                          type="button"
                          onClick={() => onEditShortcutTile(tile)}
                          aria-label={`Edit ${tile.label}`}
                          className="p-1 rounded-full bg-white border border-[#D4D4CE] text-[#141413] hover:border-[#141413] shadow-2xs cursor-pointer"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                        </button>
                      )}
                      {onDeleteShortcutTile && (
                        <button
                          type="button"
                          onClick={() => onDeleteShortcutTile(tile.id)}
                          aria-label={`Delete ${tile.label}`}
                          className="p-1 rounded-full bg-white border border-[#D4D4CE] text-[var(--accent)] hover:border-[var(--accent)] shadow-2xs cursor-pointer"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {tile.imageUrl?.trim() && (
                    <ImagePreviewTriggerButton
                      src={tile.imageUrl}
                      alt={tile.label}
                      size="xs"
                      className="absolute -top-1 -left-1 z-10 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => handleTileAction(tile.targetUrl)}
                    className="w-full flex flex-col items-center text-center gap-2 py-1 rounded-xl active:scale-95 transition-transform duration-200 cursor-pointer"
                  >
                    {tile.imageUrl?.trim() ? (
                      <span className="w-14 h-14 rounded-2xl overflow-hidden border border-[#E4E4E0] bg-[#F5F5F3] shadow-2xs group-hover:-translate-y-0.5 group-hover:border-[var(--accent)] transition-all">
                        <ResilientImage
                          src={tile.imageUrl}
                          alt={tile.label}
                          fallbackLabel={tile.label}
                          className="w-full h-full object-cover"
                        />
                      </span>
                    ) : (
                      <span
                        className="w-14 h-14 rounded-2xl font-extrabold text-[11px] tracking-tight flex flex-col items-center justify-center shadow-2xs group-hover:-translate-y-0.5 transition-transform px-1.5 leading-tight"
                        style={{
                          backgroundColor: tile.bgColor || '#141413',
                          color: tile.textColor || '#FFFFFF',
                        }}
                      >
                        {tile.id === 'default-free-delivery' && (
                          <Truck className="w-4 h-4 mb-0.5" strokeWidth={2.1} />
                        )}
                        <span className="truncate max-w-full">
                          {tile.badgeText?.trim() || tile.label.slice(0, 6).toUpperCase()}
                        </span>
                      </span>
                    )}
                    <span className="text-xs font-medium text-[#141413] leading-tight line-clamp-2">
                      {tile.label}
                    </span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}

      {/* Customizable Highlight Picture & Product Slider + Custom Hero Boxes */}
      {renderHighlightSlider && (
        <div
          className={`max-w-6xl mx-auto px-4 sm:px-6 pb-2 ${
            alignment === 'center'
              ? 'text-center'
              : alignment === 'right'
                ? 'text-right'
                : 'text-left'
          }`}
        >
          <HighlightShowcaseSlider
            config={highlightSlider}
            products={products}
            isAdmin={isAdmin}
            isHomeEditMode={isHomeEditMode}
            onInspectProduct={onInspectProduct}
            onNavigateLink={onNavigateLink}
            onCustomize={onCustomizeHighlightSlider}
          />

          <HomeCustomBoxes
            boxes={customBoxes}
            placement="hero"
            isHomeEditMode={isHomeEditMode}
            onNavigateLink={onNavigateLink}
            onAddBox={() => onAddCustomBox?.()}
            onEditBox={(box) => onEditCustomBox?.(box)}
            onDeleteBox={(boxId) => onDeleteCustomBox?.(boxId)}
          />
        </div>
      )}
    </section>
  );
}
