import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Image as ImageIcon,
  LayoutGrid,
  Pencil,
  Search,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { CategoryFilter, SiteConfig, SiteVisibilityConfig } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { ThemeModeToggle, type ColorMode } from './ThemeModeToggle';
import { useImagePreview } from './ImagePreviewProvider';
import { ResilientImage } from './ResilientImage';
import { InlineEditControls, RestoreHiddenPill } from './InlineEditControls';

export interface QuickSingleFieldSpec {
  fieldId: string;
  title: string;
  label: string;
  value: string;
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  secondaryLabel?: string;
  secondaryValue?: string;
  secondaryPlaceholder?: string;
  visibilityKey?: keyof SiteVisibilityConfig;
  isVisible?: boolean;
}

interface HeaderProps {
  storeName: string;
  pwaAppName?: string;
  pwaLogoUrl?: string;
  navLabels: SiteConfig['navLabels'];
  headerBackgroundImage?: string;
  headerTextTheme?: 'dark' | 'light';
  colorMode?: ColorMode;
  onToggleColorMode?: (origin?: { x: number; y: number }) => void;
  visibility?: SiteVisibilityConfig;
  isHomeEditMode?: boolean;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSubmitSearch: () => void;
  cartCount: number;
  onOpenCart: () => void;
  onOpenAccount: () => void;
  activePage?: 'home' | 'account';
  customerEmail?: string | null;
  customerPhotoUrl?: string | null;
  categories?: string[];
  activeCategory?: CategoryFilter;
  onNavigateCategory: (category: CategoryFilter) => void;
  onScrollToDeals: () => void;
  onEditHeaderText?: () => void;
  onEditHeaderBg?: () => void;
  onToggleSearchBar?: () => void;
  onToggleDealsBadge?: () => void;
  onToggleVisibility?: (key: keyof SiteVisibilityConfig) => void;
  onQuickEditField?: (spec: QuickSingleFieldSpec) => void;
}

export function Header({
  storeName,
  pwaAppName,
  pwaLogoUrl,
  navLabels,
  headerBackgroundImage,
  headerTextTheme = 'dark',
  colorMode = 'day',
  onToggleColorMode,
  visibility,
  isHomeEditMode = false,
  searchQuery,
  onSearchChange,
  onSubmitSearch,
  cartCount,
  onOpenCart,
  onOpenAccount,
  activePage = 'home',
  customerEmail,
  customerPhotoUrl,
  categories = [],
  activeCategory = 'All',
  onNavigateCategory,
  onScrollToDeals,
  onEditHeaderText,
  onEditHeaderBg,
  onToggleSearchBar,
  onToggleDealsBadge,
  onToggleVisibility,
  onQuickEditField,
}: HeaderProps) {
  const { openImagePreview } = useImagePreview();
  const [isDeptMenuOpen, setIsDeptMenuOpen] = useState(false);
  const deptDropdownRef = useRef<HTMLDivElement | null>(null);
  const hasBgImage = Boolean(headerBackgroundImage && headerBackgroundImage.trim());
  const isLightInk = headerTextTheme === 'light' || colorMode === 'dark';

  useEffect(() => {
    if (!isDeptMenuOpen) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (
        deptDropdownRef.current &&
        !deptDropdownRef.current.contains(event.target as Node)
      ) {
        setIsDeptMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsDeptMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isDeptMenuOpen]);

  const showStoreName = visibility?.showHeaderStoreName ?? true;
  const showSearch = visibility?.showHeaderSearch ?? true;
  const showShopAllNav = visibility?.showHeaderShopAllNav ?? true;
  const showBoutiqueNav = visibility?.showHeaderBoutiqueNav ?? true;
  const showDealsBadge = visibility?.showHeaderDealsBadge ?? true;
  const showAccountBtn = visibility?.showHeaderAccountBtn ?? true;
  const showInstallBtn = visibility?.showHeaderInstallBtn ?? true;
  const showBagBtn = visibility?.showHeaderBagBtn ?? true;

  const searchPlaceholder =
    navLabels.searchPlaceholder?.trim() || 'Search dresses, jewellery, kids...';
  const searchButtonLabel = navLabels.searchButtonLabel?.trim() || 'Search';
  const rawAccountLabel = navLabels.trackOrderLabel?.trim();
  const accountLabel =
    rawAccountLabel && rawAccountLabel.toLowerCase() !== 'track order'
      ? rawAccountLabel
      : 'Account';
  const dealsBadgeTop = navLabels.dealsBadgeTop?.trim() || 'FLASH';
  const dealsBadgeBottom = navLabels.dealsBadgeBottom?.trim() || 'DEALS';
  const bagLabel = navLabels.bagLabel?.trim() || 'Bag';

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmitSearch();
  };

  const toggleKey = (key: keyof SiteVisibilityConfig, legacyToggle?: () => void) => {
    if (onToggleVisibility) {
      onToggleVisibility(key);
    } else if (legacyToggle) {
      legacyToggle();
    }
  };

  return (
    <header
      ref={deptDropdownRef}
      className={`sticky top-0 z-40 relative border-b transition-colors ${
        isLightInk
          ? 'border-white/15 bg-[#0F172A]/85 text-white backdrop-blur-xl'
          : 'border-white/70 bg-white/75 backdrop-blur-xl shadow-[0_6px_24px_-6px_rgba(15,23,42,0.08)] text-[var(--text-primary)]'
      }`}
    >
      {hasBgImage && (
        <div
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden pointer-events-none select-none"
        >
          <ResilientImage
            src={headerBackgroundImage!.trim()}
            alt=""
            fallbackLabel=""
            mode="background"
            className="w-full h-full object-cover"
          />
          <div
            className={`absolute inset-0 backdrop-blur-[2px] ${
              isLightInk ? 'bg-[#141413]/68' : 'bg-white/85'
            }`}
          />
        </div>
      )}

      <div className="relative z-10 max-w-6xl mx-auto px-3 sm:px-6 py-2.5 sm:py-0 sm:h-16 flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2.5 gap-y-2 sm:gap-5">
        {/* Store Wordmark */}
        {showStoreName && (
          <div className="order-1 inline-flex items-center gap-1.5 min-w-0 max-w-[40%] sm:max-w-none shrink-0">
            <a
              href="#top"
              className={`theme-heading text-lg sm:text-2xl tracking-tight truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-sm ${
                isLightInk ? 'text-white' : 'text-[var(--text-primary)]'
              }`}
            >
              {storeName}
            </a>
            {isHomeEditMode && (
              <InlineEditControls
                label="Store Brand Name"
                onEdit={
                  onQuickEditField
                    ? () =>
                        onQuickEditField({
                          fieldId: 'storeName',
                          title: 'Store Brand Name',
                          label: 'Header & Footer Brand Name',
                          value: storeName,
                          visibilityKey: 'showHeaderStoreName',
                          isVisible: showStoreName,
                        })
                    : onEditHeaderText
                }
                onHide={() => toggleKey('showHeaderStoreName')}
              />
            )}
          </div>
        )}

        {/* Clean Accessible Search Bar (Full width row on mobile, inline on sm+) */}
        {showSearch && (
          <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 sm:max-w-md flex items-center gap-1.5 min-w-0">
            <form
              onSubmit={handleFormSubmit}
              role="search"
              aria-label="Search store catalog"
              className={`flex-1 flex items-center rounded-xl border transition-all pl-3 pr-1 py-0.5 backdrop-blur-md min-w-0 ${
                colorMode === 'dark'
                  ? 'bg-slate-900/80 border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] focus-within:bg-slate-900 focus-within:border-rose-300/60 focus-within:ring-2 focus-within:ring-rose-400/20'
                  : isLightInk
                    ? 'bg-white/90 border-white/40 focus-within:border-white'
                    : 'bg-white/65 border-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] focus-within:bg-white/90 focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent)]/15'
              }`}
            >
              <Search
                className={`w-4 h-4 shrink-0 mr-2 hidden sm:block ${
                  colorMode === 'dark' ? 'text-slate-400' : 'text-slate-500'
                }`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label="Search products"
                className={`flex-1 min-w-0 h-9 text-xs sm:text-sm bg-transparent focus:outline-none ${
                  colorMode === 'dark'
                    ? 'text-slate-100 placeholder:text-slate-400'
                    : 'text-slate-900 placeholder:text-slate-400'
                }`}
              />

              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search query"
                  className={`group w-8 h-8 inline-flex items-center justify-center cursor-pointer shrink-0 rounded-lg ${
                    colorMode === 'dark'
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <X className="w-4 h-4 transition-transform duration-150 group-hover:scale-110 group-hover:rotate-90" />
                </button>
              )}

              <button
                type="submit"
                aria-label={searchButtonLabel}
                className="group glass-btn-primary h-8 sm:h-9 px-3 sm:px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Search className="w-3.5 h-3.5 sm:hidden transition-transform duration-200 group-hover:scale-110" strokeWidth={2} />
                <span className="hidden sm:inline">{searchButtonLabel}</span>
              </button>
            </form>
            {isHomeEditMode && (
              <InlineEditControls
                label="Search Bar"
                onEdit={
                  onQuickEditField
                    ? () =>
                        onQuickEditField({
                          fieldId: 'headerSearch',
                          title: 'Search Button & Placeholder',
                          label: 'Search Button Label',
                          value: searchButtonLabel,
                          secondaryLabel: 'Search Input Placeholder',
                          secondaryValue: searchPlaceholder,
                          visibilityKey: 'showHeaderSearch',
                          isVisible: showSearch,
                        })
                    : onEditHeaderText
                }
                onHide={() => toggleKey('showHeaderSearch', onToggleSearchBar)}
              />
            )}
          </div>
        )}

        {/* Right Quick Actions */}
        <div className="order-2 sm:order-3 flex items-center gap-1.5 sm:gap-3 shrink-0 ml-auto">
          <nav
            aria-label="Primary navigation"
            className={`hidden lg:flex items-center gap-4 text-xs font-semibold ${
              isLightInk ? 'text-white/90' : 'text-[#444440]'
            }`}
          >
            {showShopAllNav && (
              <span className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onNavigateCategory('All')}
                  className={`py-1.5 hover:-translate-y-0.5 hover:underline underline-offset-4 transition-all duration-200 whitespace-nowrap cursor-pointer ${
                    isLightInk ? 'hover:text-white' : 'hover:text-[var(--accent)]'
                  }`}
                >
                  {navLabels.shopAll}
                </button>
                {isHomeEditMode && (
                  <InlineEditControls
                    label="Shop All Link"
                    onEdit={
                      onQuickEditField
                        ? () =>
                            onQuickEditField({
                              fieldId: 'navShopAll',
                              title: 'Shop All Nav Button',
                              label: 'Button Label',
                              value: navLabels.shopAll,
                              visibilityKey: 'showHeaderShopAllNav',
                              isVisible: showShopAllNav,
                            })
                        : onEditHeaderText
                    }
                    onHide={() => toggleKey('showHeaderShopAllNav')}
                  />
                )}
              </span>
            )}

            {showBoutiqueNav && (
              <span className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onNavigateCategory('Boutique')}
                  className={`py-1.5 hover:-translate-y-0.5 hover:underline underline-offset-4 transition-all duration-200 whitespace-nowrap cursor-pointer ${
                    isLightInk ? 'hover:text-white' : 'hover:text-[var(--accent)]'
                  }`}
                >
                  {navLabels.skincare}
                </button>
                {isHomeEditMode && (
                  <InlineEditControls
                    label="Boutique Link"
                    onEdit={
                      onQuickEditField
                        ? () =>
                            onQuickEditField({
                              fieldId: 'navBoutique',
                              title: 'Boutique Nav Button',
                              label: 'Button Label',
                              value: navLabels.skincare,
                              visibilityKey: 'showHeaderBoutiqueNav',
                              isVisible: showBoutiqueNav,
                            })
                        : onEditHeaderText
                    }
                    onHide={() => toggleKey('showHeaderBoutiqueNav')}
                  />
                )}
              </span>
            )}

            <button
              type="button"
              onClick={() => {
                if (categories.length > 0) {
                  setIsDeptMenuOpen((prev) => !prev);
                } else {
                  onNavigateCategory('All');
                }
              }}
              aria-expanded={isDeptMenuOpen}
              aria-haspopup="true"
              className={`group inline-flex items-center gap-1.5 py-1.5 hover:-translate-y-0.5 hover:underline underline-offset-4 transition-all duration-200 whitespace-nowrap cursor-pointer ${
                isDeptMenuOpen
                  ? 'text-[var(--accent)]'
                  : isLightInk
                    ? 'text-white hover:text-[#FCE39D]'
                    : 'hover:text-[var(--accent)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[var(--accent)] transition-transform duration-200 group-hover:scale-110" />
              <span>Departments</span>
              {categories.length > 0 && (
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    isDeptMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              )}
            </button>

            {showDealsBadge && (
              <span className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={onScrollToDeals}
                  className={`py-1.5 hover:-translate-y-0.5 hover:underline underline-offset-4 transition-all duration-200 whitespace-nowrap cursor-pointer ${
                    isLightInk ? 'text-[#FCE39D] hover:text-white' : 'text-[var(--accent)] hover:opacity-85'
                  }`}
                >
                  {dealsBadgeTop} {dealsBadgeBottom}
                </button>
                {isHomeEditMode && (
                  <InlineEditControls
                    label="Deals Button"
                    onEdit={
                      onQuickEditField
                        ? () =>
                            onQuickEditField({
                              fieldId: 'navDeals',
                              title: 'Flash Deals Nav Button',
                              label: 'Top Word',
                              value: dealsBadgeTop,
                              secondaryLabel: 'Second Word',
                              secondaryValue: dealsBadgeBottom,
                              visibilityKey: 'showHeaderDealsBadge',
                              isVisible: showDealsBadge,
                            })
                        : onEditHeaderText
                    }
                    onHide={() => toggleKey('showHeaderDealsBadge', onToggleDealsBadge)}
                  />
                )}
              </span>
            )}

            {showAccountBtn && (
              <span className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={onOpenAccount}
                  aria-current={activePage === 'account' ? 'page' : undefined}
                  className={`group inline-flex items-center gap-1.5 py-1.5 hover:-translate-y-0.5 hover:underline underline-offset-4 transition-all duration-200 whitespace-nowrap cursor-pointer ${
                    activePage === 'account'
                      ? 'text-[var(--accent)]'
                      : isLightInk
                        ? 'hover:text-white'
                        : 'hover:text-[var(--accent)]'
                  }`}
                >
                  {customerPhotoUrl ? (
                    <img
                      src={customerPhotoUrl}
                      alt=""
                      className="w-4 h-4 rounded-full object-cover border border-[var(--accent)]/40 transition-transform duration-200 group-hover:scale-110"
                    />
                  ) : (
                    <User className="w-3.5 h-3.5 text-[var(--accent)] transition-transform duration-200 group-hover:scale-110" />
                  )}
                  <span>{customerEmail ? customerEmail.split('@')[0] : accountLabel}</span>
                </button>
                {isHomeEditMode && (
                  <InlineEditControls
                    label="Account Button"
                    onEdit={
                      onQuickEditField
                        ? () =>
                            onQuickEditField({
                              fieldId: 'navAccount',
                              title: 'Account Button',
                              label: 'Button Label',
                              value: accountLabel,
                              visibilityKey: 'showHeaderAccountBtn',
                              isVisible: showAccountBtn,
                            })
                        : onEditHeaderText
                    }
                    onHide={() => toggleKey('showHeaderAccountBtn')}
                  />
                )}
              </span>
            )}
          </nav>

          {/* Mobile/Tablet Dedicated Departments Button */}
          <button
            type="button"
            onClick={() => {
              if (categories.length > 0) {
                setIsDeptMenuOpen((prev) => !prev);
              } else {
                onNavigateCategory('All');
              }
            }}
            aria-expanded={isDeptMenuOpen}
            aria-haspopup="true"
            aria-label="Browse store departments"
            title="Departments"
            className={`group lg:hidden inline-flex items-center justify-center gap-1 h-10 px-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer shrink-0 ${
              isDeptMenuOpen
                ? 'glass-btn-primary'
                : isLightInk
                  ? 'border border-white/30 bg-white/15 backdrop-blur-md text-white hover:bg-white/25'
                  : 'glass-btn-contrary-frost'
            }`}
          >
            <LayoutGrid
              className={`w-4 h-4 transition-transform duration-200 group-hover:scale-110 ${
                isDeptMenuOpen ? 'text-white' : 'text-[var(--accent)]'
              }`}
              strokeWidth={1.9}
            />
            <span className="hidden sm:inline">Departments</span>
          </button>

          {/* Accessible Mobile Account Button */}
          {showAccountBtn && (
            <button
              type="button"
              onClick={onOpenAccount}
              aria-label="Open customer account"
              className={`group lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl transition-all cursor-pointer shrink-0 ${
                activePage === 'account'
                  ? 'glass-btn-primary'
                  : isLightInk
                    ? 'border border-white/30 bg-white/15 backdrop-blur-md text-white hover:bg-white/25 hover:scale-[1.03]'
                    : 'glass-btn-contrary-frost'
              }`}
            >
              {customerPhotoUrl ? (
                <img
                  src={customerPhotoUrl}
                  alt=""
                  className="w-full h-full rounded-xl object-cover"
                />
              ) : (
                <User className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" strokeWidth={1.9} />
              )}
            </button>
          )}

          {/* Day / Dark Mode Animated Toggle */}
          {onToggleColorMode && (
            <ThemeModeToggle
              mode={colorMode}
              isLightInk={isLightInk}
              onToggle={onToggleColorMode}
            />
          )}

          {/* In-App PWA Install Button */}
          {showInstallBtn && (
            <span className="inline-flex items-center gap-1 shrink-0">
              <PWAInstallButton
                variant="header"
                isLightInk={isLightInk}
                storeName={pwaAppName || storeName}
                appLogoUrl={pwaLogoUrl}
              />
              {isHomeEditMode && (
                <InlineEditControls
                  label="Header Install Button"
                  onHide={() => toggleKey('showHeaderInstallBtn')}
                />
              )}
            </span>
          )}

          {showBagBtn && (
            <span className="inline-flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onOpenCart}
                aria-label={`Open shopping bag, ${cartCount} items`}
                className={`group inline-flex items-center justify-center gap-1.5 h-10 px-3 sm:px-4 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                  isLightInk
                    ? 'glass-btn-contrary-gold'
                    : 'glass-btn-contrary-teal'
                }`}
              >
                <ShoppingBag className="w-4 h-4 transition-transform duration-200 group-hover:-rotate-6 group-hover:scale-110" strokeWidth={1.9} />
                <span key={`desk-${cartCount}`} className="tabular-nums hidden sm:inline animate-btn-pop">
                  {bagLabel} ({cartCount})
                </span>
                <span key={`mob-${cartCount}`} className="tabular-nums sm:hidden animate-btn-pop">
                  {cartCount}
                </span>
              </button>
              {isHomeEditMode && (
                <InlineEditControls
                  label="Bag Button"
                  onEdit={
                    onQuickEditField
                      ? () =>
                          onQuickEditField({
                            fieldId: 'navBag',
                            title: 'Shopping Bag Button',
                            label: 'Button Label',
                            value: bagLabel,
                            visibilityKey: 'showHeaderBagBtn',
                            isVisible: showBagBtn,
                          })
                      : onEditHeaderText
                  }
                  onHide={() => toggleKey('showHeaderBagBtn')}
                />
              )}
            </span>
          )}
        </div>
      </div>

      {isDeptMenuOpen && categories.length > 0 && (
        <div
          role="region"
          aria-label="Store departments"
          className={`absolute right-3 sm:right-6 top-full mt-2 w-[min(92vw,340px)] z-50 rounded-2xl border backdrop-blur-xl shadow-2xl overflow-hidden ${
            colorMode === 'dark'
              ? 'bg-[#0F172A]/95 border-white/15 text-white'
              : 'bg-white/95 border-slate-200 text-[#141413]'
          }`}
        >
          <div
            className={`px-4 py-2.5 border-b flex items-center justify-between ${
              colorMode === 'dark'
                ? 'border-white/10 bg-white/5'
                : 'border-slate-200/80 bg-slate-50/80'
            }`}
          >
            <div className="flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-[var(--accent)]" />
              <span className="text-xs font-bold uppercase tracking-wider">
                Store Departments
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsDeptMenuOpen(false)}
              aria-label="Close departments menu"
              className={`p-1 rounded-lg cursor-pointer ${
                colorMode === 'dark'
                  ? 'text-slate-300 hover:text-white hover:bg-white/10'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="max-h-80 overflow-y-auto p-2 space-y-1">
            {['All', ...categories].map((cat) => {
              const isSelected = activeCategory === cat;
              const label = cat === 'All' ? 'All Departments' : cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setIsDeptMenuOpen(false);
                    onNavigateCategory(cat as CategoryFilter);
                  }}
                  className={`w-full min-h-[38px] px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--accent)] text-white font-semibold'
                      : colorMode === 'dark'
                        ? 'text-slate-200 hover:bg-white/10'
                        : 'text-[#141413] hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">{label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isHomeEditMode && (
        <div className="relative z-10 border-t border-black/10 bg-white/60 backdrop-blur-md px-3 sm:px-6 py-1.5">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold uppercase tracking-wider opacity-80">
              Header Elements (Edit / Hide Separately)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {!showStoreName && (
                <RestoreHiddenPill
                  label="Store Name"
                  onRestore={() => toggleKey('showHeaderStoreName')}
                />
              )}
              {!showSearch && (
                <RestoreHiddenPill
                  label="Search Bar"
                  onRestore={() => toggleKey('showHeaderSearch', onToggleSearchBar)}
                />
              )}
              {!showShopAllNav && (
                <RestoreHiddenPill
                  label="Shop All Nav"
                  onRestore={() => toggleKey('showHeaderShopAllNav')}
                />
              )}
              {!showBoutiqueNav && (
                <RestoreHiddenPill
                  label="Boutique Nav"
                  onRestore={() => toggleKey('showHeaderBoutiqueNav')}
                />
              )}
              {!showDealsBadge && (
                <RestoreHiddenPill
                  label="Deals Button"
                  onRestore={() => toggleKey('showHeaderDealsBadge', onToggleDealsBadge)}
                />
              )}
              {!showAccountBtn && (
                <RestoreHiddenPill
                  label="Account Button"
                  onRestore={() => toggleKey('showHeaderAccountBtn')}
                />
              )}
              {!showInstallBtn && (
                <RestoreHiddenPill
                  label="Install Button"
                  onRestore={() => toggleKey('showHeaderInstallBtn')}
                />
              )}
              {!showBagBtn && (
                <RestoreHiddenPill
                  label="Bag Button"
                  onRestore={() => toggleKey('showHeaderBagBtn')}
                />
              )}
              {onEditHeaderText && (
                <button
                  type="button"
                  onClick={onEditHeaderText}
                  className="inline-flex items-center gap-1 px-2.5 py-1 font-medium bg-white text-[#141413] border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  <span>All Header Texts</span>
                </button>
              )}
              {onEditHeaderBg && (
                <button
                  type="button"
                  onClick={onEditHeaderBg}
                  className="inline-flex items-center gap-1 px-2.5 py-1 font-medium bg-white text-[#141413] border border-[#D4D4CE] rounded-full hover:border-[#141413] cursor-pointer"
                >
                  <ImageIcon className="w-3 h-3" />
                  <span>Header Background</span>
                </button>
              )}
              {hasBgImage && (
                <button
                  type="button"
                  onClick={() =>
                    openImagePreview({
                      src: headerBackgroundImage!.trim(),
                      alt: `${storeName} Header Background`,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 font-medium bg-white text-[#141413] border border-[#D4D4CE] rounded-full hover:border-[var(--accent)] cursor-pointer"
                >
                  <ImageIcon className="w-3 h-3 text-[var(--accent)]" />
                  <span>Full Preview Bg</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

