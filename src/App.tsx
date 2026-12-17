import { CSSProperties, ReactNode, Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { ColorMode } from './components/ThemeModeToggle';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BellRing,
  EyeOff,
  Heart,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { BUILTIN_PRODUCT_IDS } from './data/products';
import {
  DEFAULT_HERO_INSTALL_CTA,
  DEFAULT_HOME_SECTION_ORDER,
  DEFAULT_PWA_APP_CONFIG,
  DEFAULT_SITE_CONFIG,
  HOME_SECTION_LABELS,
  mergeHomeSectionOrder,
} from './data/defaultSiteConfig';
import { DEFAULT_ORDERS } from './data/defaultOrders';
import {
  OperationType,
  auth,
  buildCustomerCancellationNote,
  buildInitialOrderTracking,
  canCustomerCancelOrder,
  db,
  deleteFirebaseAccount,
  findHero3DShowcaseRuleViolation,
  findHeroHighlightSliderRuleViolation,
  findSiteConfigRuleViolation,
  formatTrackingTimestampLabel,
  handleFirestoreError,
  normalizeOrderTrackingId,
  reauthenticateCustomerWithGoogle,
  reportFirestoreError,
  sanitizeCustomerProfileForFirestore,
  sanitizeHero3DShowcaseForFirestore,
  sanitizeHeroHighlightSliderForFirestore,
  sanitizeMediaAssetForFirestore,
  sanitizeOrderForFirestore,
  sanitizeOrderTrackingForFirestore,
  sanitizeProductForFirestore,
  sanitizeSiteConfigForFirestore,
  sanitizeSubscriberForFirestore,
  signInAsCustomer,
  signOutAccount,
  toValidFirestoreId,
  verifyAdminAccessOnServer,
} from './firebase';
import {
  AdminPermissions,
  AdminRole,
  CampaignBannerConfig,
  CartItem,
  CategoryFilter,
  CustomHomeSection,
  CustomerProfile,
  DEFAULT_CATEGORIES,
  DEFAULT_SUBCATEGORIES,
  Hero3DShowcaseConfig,
  HeroGuarantee,
  HeroHighlightSliderConfig,
  HomeBox,
  HomeLayoutConfig,
  HomeLink,
  HomeSectionId,
  HomeThemeConfig,
  MarketplaceShortcutTile,
  MediaAsset,
  OrderRecord,
  OrderTrackingEvent,
  OrderTrackingRecord,
  PhilosophyPillar,
  Product,
  ProofMetric,
  SectionAlign,
  SiteConfig,
  SiteVisibilityConfig,
  SortOption,
  SubscriberRecord,
  isKidsCategory,
} from './types';
const CustomerAccountPage = lazy(() =>
  import('./components/CustomerAccountPage').then((m) => ({
    default: m.CustomerAccountPage,
  }))
);
import { CustomHomeSections } from './components/CustomHomeSections';
import { Header, QuickSingleFieldSpec } from './components/Header';
import { Hero, buildDefaultShortcutTiles } from './components/Hero';
const Hero3DCustomizerModal = lazy(() =>
  import('./components/Hero3DCustomizerModal').then((m) => ({
    default: m.Hero3DCustomizerModal,
  }))
);
import { DEFAULT_HIGHLIGHT_SLIDER_CONFIG } from './components/HighlightShowcaseSlider';
const HighlightSliderCustomizerModal = lazy(() =>
  import('./components/HighlightSliderCustomizerModal').then((m) => ({
    default: m.HighlightSliderCustomizerModal,
  }))
);
import { HomeCustomBoxes } from './components/HomeCustomBoxes';
import { HomeManagerBar } from './components/HomeManagerBar';
import type { QuickComposerState } from './components/HomeQuickComposerModal';
const HomeQuickComposerModal = lazy(() =>
  import('./components/HomeQuickComposerModal').then((m) => ({
    default: m.HomeQuickComposerModal,
  }))
);
import { HomeQuickLinksBar } from './components/HomeQuickLinksBar';
import { InlineEditControls, RestoreHiddenPill } from './components/InlineEditControls';
import { MarketplaceShowcaseSection } from './components/MarketplaceShowcaseSection';
import { MarketplaceVouchersStrip } from './components/MarketplaceVouchersStrip';
import { BottomAppBar } from './components/BottomAppBar';
import { ProductCard } from './components/ProductCard';
const ProductDetailModal = lazy(() =>
  import('./components/ProductDetailModal').then((m) => ({
    default: m.ProductDetailModal,
  }))
);
import type { OrderDispatchResult } from './components/CartDrawer';
const CartDrawer = lazy(() =>
  import('./components/CartDrawer').then((m) => ({
    default: m.CartDrawer,
  }))
);
import type { ManagerTab, ProductModalIntent } from './components/CatalogManagerModal';
const CatalogManagerModal = lazy(() =>
  import('./components/CatalogManagerModal').then((m) => ({
    default: m.CatalogManagerModal,
  }))
);
import { PhilosophySection } from './components/PhilosophySection';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SectionPositionBar } from './components/SectionPositionBar';
import { Footer } from './components/Footer';
const AdminSecurityGateModal = lazy(() =>
  import('./components/AdminSecurityGateModal').then((m) => ({
    default: m.AdminSecurityGateModal,
  }))
);
const ExpressInstallModal = lazy(() =>
  import('./components/ExpressInstallModal').then((m) => ({
    default: m.ExpressInstallModal,
  }))
);
import { ImagePreviewProvider } from './components/ImagePreviewProvider';
import {
  clearAdminUnlockToken,
  lockAdminSession,
} from './utils/adminSecurity';
import {
  StorefrontSyncScope,
  broadcastStorefrontUpdate,
  isTransientFirestoreError,
  subscribeStorefrontBroadcast,
} from './utils/liveSync';
import {
  LatestStoreBroadcast,
  detectDevicePlatform,
  fetchLatestStoreBroadcast,
  getNotificationPermission,
  isPushSupported,
  isStandalonePwa,
  showSystemNotificationIfPermitted,
  subscribeDeviceToPush,
  syncExistingPushSubscription,
} from './utils/pushNotifications';
import { sanitizeSafeHttpUrl } from './utils/social';

const STORAGE_KEYS = {
  catalog: 'fgold_catalog_pkr_v1',
  boutiqueMigrated: 'fgold_boutique_jewellery_v2',
  subcategoriesMigrated: 'fgold_subcategories_v3',
  siteConfig: 'fgold_site_config_v1',
  hero3dShowcase: 'fgold_hero3d_v1',
  heroHighlightSlider: 'fgold_highlight_v1',
  cart: 'olenna_cart_v1',
  wishlist: 'olenna_wishlist_v1',
  order: 'olenna_latest_order_v1',
  collectedPromo: 'fgold_collected_promo_v1',
  recentlyViewed: 'fgold_recently_viewed_v1',
};

const LEGACY_REMOVED_CATEGORIES = new Set<string>(['Lips & Cheeks', 'Complexion']);
const LEGACY_REMOVED_IDS = new Set<string>([
  'velvet-lip-stain',
  'luminous-skin-tint',
  'mineral-cheek-veil',
  ...BUILTIN_PRODUCT_IDS,
]);

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function normalizeCategoriesList(raw?: string[]): string[] {
  const source = Array.isArray(raw) && raw.length > 0 ? raw : DEFAULT_CATEGORIES;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of source) {
    const trimmed = String(item || '').trim().slice(0, 60);
    if (trimmed && !seen.has(trimmed.toLowerCase())) {
      seen.add(trimmed.toLowerCase());
      result.push(trimmed);
    }
    if (result.length >= 40) break;
  }
  return result.length > 0 ? result : [...DEFAULT_CATEGORIES];
}

function normalizeSubcategoriesMap(
  raw?: Record<string, string[]>
): Record<string, string[]> {
  if (!raw || typeof raw !== 'object') {
    const defaults: Record<string, string[]> = {};
    for (const [key, list] of Object.entries(DEFAULT_SUBCATEGORIES)) {
      defaults[key] = [...list];
    }
    return defaults;
  }

  const result: Record<string, string[]> = {};
  for (const [rawKey, rawList] of Object.entries(raw)) {
    const cleanKey = String(rawKey || '').trim().slice(0, 60);
    if (!cleanKey || !Array.isArray(rawList)) continue;
    const seen = new Set<string>();
    const cleanedList: string[] = [];
    for (const item of rawList) {
      const cleanItem = String(item || '').trim().slice(0, 60);
      if (cleanItem && !seen.has(cleanItem.toLowerCase())) {
        seen.add(cleanItem.toLowerCase());
        cleanedList.push(cleanItem);
      }
      if (cleanedList.length >= 30) break;
    }
    if (cleanedList.length > 0) {
      result[cleanKey] = cleanedList;
    }
  }

  return result;
}

function mergeSiteConfig(rawStored: Partial<SiteConfig> | null = {}): SiteConfig {
  const stored: Partial<SiteConfig> =
    rawStored && typeof rawStored === 'object' && !Array.isArray(rawStored)
      ? rawStored
      : {};
  const legacyNames = new Set([
    'Olenna',
    'Olenna Cosmetics',
    'f.fold&fashion',
  ]);
  const resolvedStoreName =
    stored.storeName && !legacyNames.has(stored.storeName)
      ? stored.storeName
      : DEFAULT_SITE_CONFIG.storeName;
  const resolvedWhatsappMessage =
    stored.socialLinks?.whatsappMessage &&
    !stored.socialLinks.whatsappMessage.includes('f.fold&fashion')
      ? stored.socialLinks.whatsappMessage
      : DEFAULT_SITE_CONFIG.socialLinks.whatsappMessage;

  const mergedNav = { ...DEFAULT_SITE_CONFIG.navLabels, ...stored.navLabels };
  if (stored.navLabels?.skincare === 'Skincare') {
    mergedNav.skincare = DEFAULT_SITE_CONFIG.navLabels.skincare;
    if (
      stored.navLabels?.color === 'Color' ||
      stored.navLabels?.color === 'Boutique'
    ) {
      mergedNav.color = DEFAULT_SITE_CONFIG.navLabels.color;
    }
  } else if (mergedNav.color === 'Color') {
    mergedNav.color = DEFAULT_SITE_CONFIG.navLabels.color;
  }
  if (
    mergedNav.ingredients === 'Atelier' ||
    mergedNav.ingredients === 'Ingredients'
  ) {
    mergedNav.ingredients = DEFAULT_SITE_CONFIG.navLabels.ingredients;
  }

  const rawHero = stored.hero;
  const isLegacyCosmeticsHero =
    !rawHero ||
    rawHero.imageUrl === '/src/assets/images/hero_cosmetics_atelier_1795082514915.jpg' ||
    rawHero.secondaryCta === 'Shop Skincare' ||
    rawHero.eyebrow?.includes('Beauty Atelier') ||
    rawHero.eyebrow?.includes('Botanical Skincare Atelier');
  const mergedHero = isLegacyCosmeticsHero
    ? DEFAULT_SITE_CONFIG.hero
    : {
        ...DEFAULT_SITE_CONFIG.hero,
        ...rawHero,
        installCta: {
          ...DEFAULT_SITE_CONFIG.hero.installCta!,
          ...rawHero?.installCta,
        },
      };

  const rawPhilosophy = stored.philosophy;
  const isLegacyCosmeticsPhilosophy =
    !rawPhilosophy ||
    rawPhilosophy.imageUrl === '/src/assets/images/editorial_botanical_lab_1795082517410.jpg' ||
    rawPhilosophy.eyebrow === 'Formulation Standards';
  const mergedPhilosophy = isLegacyCosmeticsPhilosophy
    ? DEFAULT_SITE_CONFIG.philosophy
    : { ...DEFAULT_SITE_CONFIG.philosophy, ...rawPhilosophy };

  const isLegacyTagline =
    !stored.footerTagline ||
    stored.footerTagline.includes('Cosmetics, Dresses & Baby Wear') ||
    stored.footerTagline.includes('botanical skincare crafted');

  const isUntouchedLegacyTheme =
    (!stored.accentColor || stored.accentColor.toUpperCase() === '#6D2932') &&
    (!stored.homeTheme?.pageBgColor || stored.homeTheme.pageBgColor.toUpperCase() === '#FAFAFA') &&
    (!stored.homeTheme?.textColor || stored.homeTheme.textColor.toUpperCase() === '#141413');

  return {
    ...DEFAULT_SITE_CONFIG,
    ...stored,
    accentColor: isUntouchedLegacyTheme
      ? DEFAULT_SITE_CONFIG.accentColor
      : stored.accentColor || DEFAULT_SITE_CONFIG.accentColor,
    storeName: resolvedStoreName,
    footerTagline: isLegacyTagline
      ? DEFAULT_SITE_CONFIG.footerTagline
      : stored.footerTagline!,
    navLabels: mergedNav,
    categories: normalizeCategoriesList(stored.categories),
    subcategories: normalizeSubcategoriesMap(stored.subcategories),
    hero: mergedHero,
    headerBackgroundImage:
      stored.headerBackgroundImage ?? DEFAULT_SITE_CONFIG.headerBackgroundImage ?? '',
    headerTextTheme: stored.headerTextTheme === 'light' ? 'light' : 'dark',
    catalogSection:
      stored.catalogSection?.eyebrow === 'Curated Formulations' ||
      stored.catalogSection?.eyebrow === 'Curated Collection'
        ? DEFAULT_SITE_CONFIG.catalogSection
        : {
            ...DEFAULT_SITE_CONFIG.catalogSection,
            ...stored.catalogSection,
          },
    featuresSection: {
      ...DEFAULT_SITE_CONFIG.featuresSection!,
      ...stored.featuresSection,
    },
    philosophy: mergedPhilosophy,
    checkout: {
      ...DEFAULT_SITE_CONFIG.checkout,
      ...stored.checkout,
      easypaisaNumber:
        stored.checkout?.easypaisaNumber?.trim() ||
        DEFAULT_SITE_CONFIG.checkout.easypaisaNumber,
      easypaisaAccountTitle:
        stored.checkout?.easypaisaAccountTitle?.trim() ||
        DEFAULT_SITE_CONFIG.checkout.easypaisaAccountTitle,
      campaignBanner: {
        ...DEFAULT_SITE_CONFIG.checkout.campaignBanner,
        ...stored.checkout?.campaignBanner,
      },
    },
    socialLinks: {
      ...DEFAULT_SITE_CONFIG.socialLinks,
      ...stored.socialLinks,
      whatsappMessage: resolvedWhatsappMessage,
      accounts:
        stored.socialLinks?.accounts ?? DEFAULT_SITE_CONFIG.socialLinks.accounts,
    },
    seo: {
      ...DEFAULT_SITE_CONFIG.seo!,
      ...stored.seo,
    },
    teamMembers:
      stored.teamMembers ?? DEFAULT_SITE_CONFIG.teamMembers ?? [],
    customBoxes: stored.customBoxes ?? DEFAULT_SITE_CONFIG.customBoxes ?? [],
    customLinks: stored.customLinks ?? DEFAULT_SITE_CONFIG.customLinks ?? [],
    homeSliders: [],
    customSections: Array.isArray(stored.customSections)
      ? stored.customSections
      : DEFAULT_SITE_CONFIG.customSections ?? [],
    homeTheme: isUntouchedLegacyTheme
      ? {
          ...DEFAULT_SITE_CONFIG.homeTheme!,
          ...stored.homeTheme,
          pageBgColor: DEFAULT_SITE_CONFIG.homeTheme!.pageBgColor,
          surfaceColor: DEFAULT_SITE_CONFIG.homeTheme!.surfaceColor,
          textColor: DEFAULT_SITE_CONFIG.homeTheme!.textColor,
          mutedTextColor: DEFAULT_SITE_CONFIG.homeTheme!.mutedTextColor,
          borderColor: DEFAULT_SITE_CONFIG.homeTheme!.borderColor,
          buttonBgColor: DEFAULT_SITE_CONFIG.homeTheme!.buttonBgColor,
          buttonTextColor: DEFAULT_SITE_CONFIG.homeTheme!.buttonTextColor,
        }
      : {
          ...DEFAULT_SITE_CONFIG.homeTheme!,
          ...stored.homeTheme,
        },
    visibility: {
      ...DEFAULT_SITE_CONFIG.visibility!,
      ...stored.visibility,
    },
    homeLayout: {
      sectionOrder: mergeHomeSectionOrder(stored.homeLayout?.sectionOrder),
      sectionMeta: stored.homeLayout?.sectionMeta ?? {},
    },
    hero3dShowcase:
      stored.hero3dShowcase ?? DEFAULT_SITE_CONFIG.hero3dShowcase,
    pwaApp: {
      ...DEFAULT_PWA_APP_CONFIG,
      ...stored.pwaApp,
    },
  };
}

export default function App() {
  const [products, setProducts] = useState<Product[]>(() => {
    const stored = readJsonStorage<Product[] | null>(STORAGE_KEYS.catalog, null);
    if (!Array.isArray(stored)) return [];
    return stored
      .filter(
        (p): p is Product =>
          Boolean(p && typeof p === 'object') &&
          Boolean(p.id) &&
          Boolean(p.category?.trim()) &&
          !LEGACY_REMOVED_CATEGORIES.has(p.category) &&
          !LEGACY_REMOVED_IDS.has(p.id)
      )
      .map((p) => ({
        ...p,
        variants: Array.isArray(p.variants) ? p.variants : [],
        keyActives: Array.isArray(p.keyActives) ? p.keyActives : [],
      }));
  });
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(() =>
    mergeSiteConfig(readJsonStorage<Partial<SiteConfig>>(STORAGE_KEYS.siteConfig, {}))
  );
  const [hero3dShowcaseDoc, setHero3dShowcaseDoc] = useState<
    Hero3DShowcaseConfig | undefined
  >(() =>
    readJsonStorage<Hero3DShowcaseConfig | undefined>(
      STORAGE_KEYS.hero3dShowcase,
      undefined
    )
  );
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('All');
  const [subcategoryFilter, setSubcategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (
        params.get('q') ||
        params.get('share_title') ||
        params.get('share_text') ||
        ''
      );
    } catch {
      return '';
    }
  });
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [showSavedOnly, setShowSavedOnly] = useState(false);

  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>(() => {
    const defaults: Record<string, string> = {};
    for (const product of products) {
      if (Array.isArray(product.variants) && product.variants[0]) {
        defaults[product.id] = product.variants[0].id;
      }
    }
    return defaults;
  });

  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    const raw = readJsonStorage<CartItem[]>(STORAGE_KEYS.cart, []);
    return Array.isArray(raw) ? raw : [];
  });
  const [wishlist, setWishlist] = useState<string[]>(() => {
    const raw = readJsonStorage<string[]>(STORAGE_KEYS.wishlist, []);
    return Array.isArray(raw) ? raw : [];
  });
  const [latestOrder, setLatestOrder] = useState<OrderRecord | null>(() =>
    readJsonStorage<OrderRecord | null>(STORAGE_KEYS.order, null)
  );
  const [collectedPromoCode, setCollectedPromoCode] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEYS.collectedPromo);
    } catch {
      return null;
    }
  });
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [trackingRecords, setTrackingRecords] = useState<
    Record<string, OrderTrackingRecord>
  >({});
  const [ordersLoaded, setOrdersLoaded] = useState(false);
  const [trackingLoaded, setTrackingLoaded] = useState(false);
  const trackingCreatedAtRef = useRef<Record<string, unknown>>({});
  const backfilledTrackingIdsRef = useRef<Set<string>>(new Set());
  const [activePage, setActivePage] = useState<'home' | 'account'>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const linkParam = (params.get('link') || '').toLowerCase();
      if (
        params.get('track')?.trim() ||
        params.get('view') === 'account' ||
        params.get('note') === 'new' ||
        linkParam.includes('account') ||
        window.location.hash === '#account'
      ) {
        return 'account';
      }
    } catch {
      // Ignore malformed URL params
    }
    return 'home';
  });
  const [accountTrackingSeed, setAccountTrackingSeed] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const trackParam = params.get('track');
      return trackParam?.trim() ? normalizeOrderTrackingId(trackParam) : null;
    } catch {
      return null;
    }
  });
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    const raw = readJsonStorage<string[]>(STORAGE_KEYS.recentlyViewed, []);
    return Array.isArray(raw) ? raw : [];
  });
  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null>(null);
  const customerProfileCreatedAtRef = useRef<unknown>(null);
  const isDeletingAccountRef = useRef(false);
  const [accountDeletedBanner, setAccountDeletedBanner] = useState<string | null>(null);
  const [customerOrders, setCustomerOrders] = useState<OrderRecord[]>([]);

  const [productsSynced, setProductsSynced] = useState(false);
  const [productsEmptyInCloud, setProductsEmptyInCloud] = useState(false);
  const [staleCloudProductIds, setStaleCloudProductIds] = useState<string[]>([]);
  const [configSynced, setConfigSynced] = useState(false);
  const [configEmptyInCloud, setConfigEmptyInCloud] = useState(false);

  const migratedCloudCategoriesRef = useRef(false);
  const seededConfigRef = useRef(false);
  const seededOrdersRef = useRef(false);

  const [isAdminIdentity, setIsAdminIdentity] = useState(false);
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [adminPermissions, setAdminPermissions] = useState<AdminPermissions>({
    manageProducts: false,
    manageOrders: false,
    manageReels: false,
    manageMedia: false,
    manageSettings: false,
    managePush: false,
    manageSecurity: false,
    manageSeoAndSocial: false,
    manageTeam: false,
    viewStatistics: false,
  });
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
  const [isSecurityModalOpen, setIsSecurityModalOpen] = useState(false);
  const isAdmin = isAdminIdentity && isAdminUnlocked;
  const isOwnerAdmin =
    isAdminIdentity && adminRole === 'owner' && isAdminUnlocked;
  const canManageProducts =
    isAdmin && (adminRole === 'owner' || adminPermissions.manageProducts);
  const canManageOrders =
    isAdmin && (adminRole === 'owner' || adminPermissions.manageOrders);
  const canManageMedia =
    isAdmin &&
    (adminRole === 'owner' ||
      adminPermissions.manageMedia ||
      adminPermissions.manageProducts);
  const canManageSettings =
    isAdmin && (adminRole === 'owner' || adminPermissions.manageSettings);
  const canManageSeoAndSocial =
    isAdmin &&
    (adminRole === 'owner' ||
      adminPermissions.manageSeoAndSocial ||
      adminPermissions.manageSettings);
  const canManagePush =
    isAdmin && (adminRole === 'owner' || adminPermissions.managePush);
  const canManageTeam =
    isAdmin && (adminRole === 'owner' || adminPermissions.manageTeam);
  const canViewStatistics =
    isAdmin && (adminRole === 'owner' || adminPermissions.viewStatistics);
  const firstAllowedManagerTab: ManagerTab = canManageProducts
    ? 'products'
    : canManageOrders
      ? 'orders'
      : canManageMedia
        ? 'gallery'
        : canManageSettings
          ? 'frontpage'
          : canManageSeoAndSocial
            ? 'social'
            : canManagePush
              ? 'notifications'
              : canViewStatistics
                ? 'statistics'
                : canManageTeam
                  ? 'team'
                  : 'products';

  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const deepLinkedProductHandledRef = useRef(false);
  useEffect(() => {
    if (deepLinkedProductHandledRef.current || products.length === 0) return;
    try {
      const targetProductId = new URLSearchParams(window.location.search).get('product')?.trim();
      if (!targetProductId) {
        deepLinkedProductHandledRef.current = true;
        return;
      }
      const match = products.find((p) => p.id === targetProductId);
      if (match) {
        deepLinkedProductHandledRef.current = true;
        setActiveProduct(match);
      }
    } catch {
      deepLinkedProductHandledRef.current = true;
    }
  }, [products]);
  const [isCartOpen, setIsCartOpen] = useState(false);

  // Handle PWA manifest launch actions: shortcuts, share_target, protocol_handlers, and file_handlers
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const viewParam = (params.get('view') || '').toLowerCase();
      const catParam = params.get('category')?.trim();
      const linkParam = (params.get('link') || '').trim().toLowerCase();
      const hasSharedInput = Boolean(
        params.get('share_title') || params.get('share_text') || params.get('share_url')
      );

      if (viewParam === 'cart' || linkParam.includes('cart') || linkParam.includes('bag')) {
        setDrawerInitialView('bag');
        setIsCartOpen(true);
      } else if (catParam) {
        setCategoryFilter(catParam as CategoryFilter);
        window.setTimeout(() => {
          document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
        }, 120);
      } else if (hasSharedInput || linkParam.includes('catalog')) {
        window.setTimeout(() => {
          document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
        }, 120);
      } else if (linkParam.includes('deals') || linkParam.includes('flash')) {
        window.setTimeout(() => {
          document.getElementById('flash-sale')?.scrollIntoView({ behavior: 'smooth' });
        }, 120);
      }
    } catch {
      // Ignore malformed launch URL parameters
    }

    const winWithLaunch = window as Window & {
      launchQueue?: {
        setConsumer: (
          consumer: (launchParams: {
            files?: Array<{ getFile: () => Promise<File> }>;
          }) => void | Promise<void>
        ) => void;
      };
    };
    if (winWithLaunch.launchQueue?.setConsumer) {
      try {
        winWithLaunch.launchQueue.setConsumer(async (launchParams) => {
          const handle = launchParams.files?.[0];
          if (!handle) return;
          try {
            const file = await handle.getFile();
            const text = await file.text();
            const parsed = JSON.parse(text) as { orderNumber?: string; query?: string };
            if (parsed.orderNumber) {
              setAccountTrackingSeed(normalizeOrderTrackingId(parsed.orderNumber));
              setActivePage('account');
            } else if (parsed.query) {
              setSearchQuery(String(parsed.query));
            }
          } catch {
            // Ignore non-JSON or unreadable launched files
          }
        });
      } catch {
        // Ignore unsupported launchQueue consumers
      }
    }
  }, []);

  const [isManagerOpen, setIsManagerOpen] = useState(false);
  const [managerTab, setManagerTab] = useState<ManagerTab>('products');
  const [productModalIntent, setProductModalIntent] =
    useState<ProductModalIntent>(null);
  const [drawerInitialView, setDrawerInitialView] = useState<'bag' | 'receipt'>('bag');
  const [isHomeEditMode, setIsHomeEditMode] = useState(false);
  const canEditHome = canManageSettings && isHomeEditMode;
  const [is3DCustomizerOpen, setIs3DCustomizerOpen] = useState(false);
  const [heroHighlightSliderDoc, setHeroHighlightSliderDoc] = useState<
    HeroHighlightSliderConfig | undefined
  >(() =>
    readJsonStorage<HeroHighlightSliderConfig | undefined>(
      STORAGE_KEYS.heroHighlightSlider,
      undefined
    )
  );
  const [isHighlightCustomizerOpen, setIsHighlightCustomizerOpen] =
    useState(false);
  const [quickComposer, setQuickComposer] = useState<QuickComposerState | null>(
    null
  );
  const [homeSaveStatus, setHomeSaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [canRetryConfigSave, setCanRetryConfigSave] = useState(false);
  const latestSiteConfigRef = useRef<SiteConfig>(siteConfig);
  const lastFailedSiteConfigRef = useRef<SiteConfig | null>(null);
  const saveStatusTimerRef = useRef<number | null>(null);
  const configWriteSeqRef = useRef(0);
  const lastCloudSyncAtRef = useRef(0);
  const cloudSyncInFlightRef = useRef(false);

  const [colorMode, setColorMode] = useState<ColorMode>(() => {
    if (typeof window === 'undefined') return 'day';
    try {
      const saved = window.localStorage.getItem('fgold_color_mode');
      return saved === 'dark' ? 'dark' : 'day';
    } catch {
      return 'day';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.colorMode = colorMode;
    root.classList.toggle('dark', colorMode === 'dark');
    try {
      window.localStorage.setItem('fgold_color_mode', colorMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [colorMode]);

  const handleToggleColorMode = (origin?: { x: number; y: number }) => {
    const nextMode: ColorMode = colorMode === 'dark' ? 'day' : 'dark';
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const docWithVt = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };

    if (!prefersReduced && typeof docWithVt.startViewTransition === 'function') {
      const x = origin?.x ?? window.innerWidth / 2;
      const y = origin?.y ?? 32;
      const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );
      document.documentElement.style.setProperty('--vt-x', `${Math.round(x)}px`);
      document.documentElement.style.setProperty('--vt-y', `${Math.round(y)}px`);
      document.documentElement.style.setProperty('--vt-r', `${Math.ceil(radius)}px`);
      docWithVt.startViewTransition(() => {
        flushSync(() => {
          setColorMode(nextMode);
        });
      });
      return;
    }

    setColorMode(nextMode);
  };

  const [isExpressInstallOpen, setIsExpressInstallOpen] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const pathClean = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      return (
        params.get('install') === '1' ||
        pathClean === '/install' ||
        pathClean === '/app' ||
        pathClean === '/fgold-app' ||
        pathClean === '/fgoldapp'
      );
    } catch {
      return false;
    }
  });
  const [latestBroadcast, setLatestBroadcast] = useState<LatestStoreBroadcast | null>(
    null
  );
  const [standalonePushDismissed, setStandalonePushDismissed] = useState<boolean>(() => {
    try {
      const dismissedAt = Number(
        window.localStorage.getItem('fgold_push_prompt_dismissed_at') || 0
      );
      return dismissedAt > 0 && Date.now() - dismissedAt < 24 * 60 * 60 * 1000;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    latestSiteConfigRef.current = siteConfig;
  }, [siteConfig]);

  // Sync existing Web Push subscription & check latest store broadcast banner (deferred past first paint)
  useEffect(() => {
    let lastCheckedAt = 0;
    const checkPushAndBroadcast = async () => {
      const now = Date.now();
      if (now - lastCheckedAt < 60_000) return;
      lastCheckedAt = now;
      await syncExistingPushSubscription();
      const latest = await fetchLatestStoreBroadcast();
      if (!latest) return;
      try {
        const lastSeenId = window.localStorage.getItem('fgold_last_seen_push_id');
        if (lastSeenId !== latest.id) {
          setLatestBroadcast(latest);
          void showSystemNotificationIfPermitted(latest);
        }
      } catch {
        setLatestBroadcast(latest);
      }
    };

    const startupTimer = window.setTimeout(() => {
      void checkPushAndBroadcast();
    }, 1500);

    const handleVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkPushAndBroadcast();
      }
    };
    document.addEventListener('visibilitychange', handleVisible);
    return () => {
      window.clearTimeout(startupTimer);
      document.removeEventListener('visibilitychange', handleVisible);
    };
  }, []);

  // Firebase Auth state listener (verifies store admin identity server-side)
  useEffect(() => {
    let activeCheckToken = 0;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      const checkId = ++activeCheckToken;
      clearAdminUnlockToken();
      setIsAdminIdentity(false);
      setAdminRole(null);
      setAdminPermissions({
        manageProducts: false,
        manageOrders: false,
        manageReels: false,
        manageMedia: false,
        manageSettings: false,
        managePush: false,
        manageSecurity: false,
        manageSeoAndSocial: false,
        manageTeam: false,
        viewStatistics: false,
      });
      setIsAdminUnlocked(false);
      setIsSecurityModalOpen(false);
      setIsManagerOpen(false);
      setIsHomeEditMode(false);
      setAuthNotice(null);
      setAuthUser(user);
      setAuthReady(true);

      if (!user) return;
      void verifyAdminAccessOnServer(user).then((access) => {
        if (checkId !== activeCheckToken) return;
        setIsAdminIdentity(access.isAdmin);
        setAdminRole(access.role);
        setAdminPermissions(access.permissions);
      });
    });
    return () => {
      activeCheckToken += 1;
      unsubscribe();
    };
  }, []);

  // Signed-in customer private profile listener (/customerProfiles/{uid})
  useEffect(() => {
    if (!authReady || !authUser) {
      setCustomerProfile(null);
      customerProfileCreatedAtRef.current = null;
      return;
    }

    const profileRef = doc(db, 'customerProfiles', authUser.uid);
    const unsubscribe = onSnapshot(
      profileRef,
      (snap) => {
        if (!snap.exists()) {
          if (isDeletingAccountRef.current) {
            setCustomerProfile(null);
            return;
          }
          const initialPayload = sanitizeCustomerProfileForFirestore({
            uid: authUser.uid,
            email: authUser.email || '',
            displayName:
              authUser.displayName ||
              authUser.email?.split('@')[0] ||
              'Valued Customer',
            photoUrl: authUser.photoURL || undefined,
            followedStore: false,
          });
          setDoc(profileRef, initialPayload.payload).catch((err) => {
            console.error('Could not initialize customer profile:', err);
          });
          return;
        }
        const data = snap.data() as CustomerProfile & { createdAt?: unknown };
        if (data.createdAt !== undefined) {
          customerProfileCreatedAtRef.current = data.createdAt;
        }
        setCustomerProfile({
          uid: data.uid || authUser.uid,
          email: data.email || authUser.email || '',
          displayName:
            data.displayName ||
            authUser.displayName ||
            authUser.email?.split('@')[0] ||
            'Valued Customer',
          phone: data.phone,
          defaultAddress: data.defaultAddress,
          defaultCity: data.defaultCity,
          defaultPostalCode: data.defaultPostalCode,
          photoUrl: data.photoUrl || authUser.photoURL || undefined,
          followedStore: Boolean(data.followedStore),
        });
      },
      (error) => {
        if (!isTransientFirestoreError(error) && !isDeletingAccountRef.current) {
          reportFirestoreError(
            error,
            OperationType.GET,
            `customerProfiles/${authUser.uid}`
          );
        }
      }
    );

    return () => unsubscribe();
  }, [authReady, authUser]);

  // Signed-in customer strictly isolated orders listener (customerUid == authUser.uid)
  useEffect(() => {
    if (!authReady || !authUser) {
      setCustomerOrders([]);
      return;
    }

    const q = query(
      collection(db, 'orders'),
      where('customerUid', '==', authUser.uid)
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const rows = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as OrderRecord & {
            createdTimestamp?: Timestamp;
          };
          const tsMillis =
            data.createdTimestamp &&
            typeof data.createdTimestamp.toMillis === 'function'
              ? data.createdTimestamp.toMillis()
              : 0;
          const record: OrderRecord = {
            orderNumber: data.orderNumber || docSnap.id,
            createdAt: data.createdAt,
            status: data.status,
            customerUid: data.customerUid,
            items: data.items || [],
            subtotal: data.subtotal,
            discount: data.discount,
            shippingCost: data.shippingCost,
            total: data.total,
            paymentMethod: data.paymentMethod,
            shipping: data.shipping,
            orderNote: data.orderNote,
          };
          return { record, tsMillis };
        });

        rows.sort((a, b) => b.tsMillis - a.tsMillis);
        setCustomerOrders(rows.map((r) => r.record));
      },
      (error) => {
        if (!isTransientFirestoreError(error)) {
          reportFirestoreError(error, OperationType.LIST, 'orders');
        }
      }
    );

    return () => unsubscribe();
  }, [authReady, authUser]);

  // Public real-time Firestore listeners & cross-device / PWA server sync
  useEffect(() => {
    const applyProductsDocs = (
      docs: Array<{ id: string; data: () => unknown }>
    ) => {
      if (docs.length === 0) {
        setProducts([]);
        setStaleCloudProductIds([]);
        setProductsEmptyInCloud(true);
        setProductsSynced(true);
        return;
      }
      setProductsEmptyInCloud(false);
      setProductsSynced(true);

      const staleIds: string[] = [];

      const docsWithOrder = docs
        .map((docSnap) => {
          const data = docSnap.data() as Product & { sortOrder?: number };
          const pid = data.id || docSnap.id;
          const isLegacyRemoved =
            !data.category?.trim() ||
            LEGACY_REMOVED_CATEGORIES.has(data.category) ||
            LEGACY_REMOVED_IDS.has(pid);
          if (isLegacyRemoved) {
            staleIds.push(docSnap.id);
            return null;
          }

          const hydrated: Product = {
            ...data,
            id: pid,
            variants: Array.isArray(data.variants) ? data.variants : [],
            keyActives: Array.isArray(data.keyActives) ? data.keyActives : [],
          };

          return {
            docId: docSnap.id,
            product: hydrated,
            sortOrder:
              typeof data.sortOrder === 'number'
                ? data.sortOrder
                : Number.MAX_SAFE_INTEGER,
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      setStaleCloudProductIds(staleIds);

      docsWithOrder.sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) {
          return a.sortOrder - b.sortOrder;
        }
        return a.product.name.localeCompare(b.product.name);
      });

      const cloudValidProducts = docsWithOrder.map((entry) => entry.product);
      setProducts(cloudValidProducts);
      setSelectedVariants((prev) => {
        const updated = { ...prev };
        for (const product of cloudValidProducts) {
          if (
            !updated[product.id] &&
            Array.isArray(product.variants) &&
            product.variants[0]
          ) {
            updated[product.id] = product.variants[0].id;
          }
        }
        return updated;
      });
    };

    const applySiteConfigSnapshot = (
      exists: boolean,
      data?: Partial<SiteConfig>
    ) => {
      if (!exists || !data) {
        setConfigEmptyInCloud(true);
        setConfigSynced(true);
        return;
      }
      setConfigEmptyInCloud(false);
      setConfigSynced(true);
      const merged = mergeSiteConfig(data);
      latestSiteConfigRef.current = merged;
      setSiteConfig(merged);
    };

    const applyHero3dData = (data: Hero3DShowcaseConfig) => {
      setHero3dShowcaseDoc(data);
      try {
        window.localStorage.setItem(
          STORAGE_KEYS.hero3dShowcase,
          JSON.stringify(data)
        );
      } catch {
        // Ignore storage quota errors
      }
    };

    const applyHighlightData = (data: HeroHighlightSliderConfig) => {
      setHeroHighlightSliderDoc(data);
      try {
        window.localStorage.setItem(
          STORAGE_KEYS.heroHighlightSlider,
          JSON.stringify(data)
        );
      } catch {
        // Ignore storage quota errors
      }
    };

    const unsubProducts = onSnapshot(
      collection(db, 'products'),
      (snapshot) => {
        applyProductsDocs(snapshot.docs);
      },
      (error) => {
        if (!isTransientFirestoreError(error)) {
          reportFirestoreError(error, OperationType.LIST, 'products');
        }
      }
    );

    const unsubConfig = onSnapshot(
      doc(db, 'settings', 'siteConfig'),
      (snap) => {
        applySiteConfigSnapshot(
          snap.exists(),
          snap.exists() ? (snap.data() as Partial<SiteConfig>) : undefined
        );
      },
      (error) => {
        if (!isTransientFirestoreError(error)) {
          reportFirestoreError(error, OperationType.GET, 'settings/siteConfig');
        }
      }
    );

    const unsubHero3d = onSnapshot(
      doc(db, 'settings', 'hero3dShowcase'),
      (snap) => {
        if (!snap.exists()) return;
        applyHero3dData(snap.data() as Hero3DShowcaseConfig);
      },
      (error) => {
        if (!isTransientFirestoreError(error)) {
          reportFirestoreError(
            error,
            OperationType.GET,
            'settings/hero3dShowcase'
          );
        }
      }
    );

    const unsubHighlight = onSnapshot(
      doc(db, 'settings', 'heroHighlightSlider'),
      (snap) => {
        if (!snap.exists()) return;
        applyHighlightData(snap.data() as HeroHighlightSliderConfig);
      },
      (error) => {
        if (!isTransientFirestoreError(error)) {
          reportFirestoreError(
            error,
            OperationType.GET,
            'settings/heroHighlightSlider'
          );
        }
      }
    );

    // Active server sync when installed PWAs or mobile tabs resume from background,
    // reconnect online, or receive same-device publish signals
    const syncFromCloudServer = async (
      scope: StorefrontSyncScope = 'all',
      force = false
    ) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (cloudSyncInFlightRef.current) return;
      const now = Date.now();
      if (!force && now - lastCloudSyncAtRef.current < 15_000) return;

      cloudSyncInFlightRef.current = true;
      lastCloudSyncAtRef.current = now;
      const seqAtStart = configWriteSeqRef.current;

      try {
        const tasks: Promise<void>[] = [];

        if (scope === 'all' || scope === 'siteConfig') {
          tasks.push(
            getDocFromServer(doc(db, 'settings', 'siteConfig'))
              .then((snap) => {
                if (configWriteSeqRef.current !== seqAtStart) return;
                applySiteConfigSnapshot(
                  snap.exists(),
                  snap.exists()
                    ? (snap.data() as Partial<SiteConfig>)
                    : undefined
                );
              })
              .catch(() => {})
          );
        }

        if (scope === 'all' || scope === 'hero3d') {
          tasks.push(
            getDocFromServer(doc(db, 'settings', 'hero3dShowcase'))
              .then((snap) => {
                if (!snap.exists()) return;
                applyHero3dData(snap.data() as Hero3DShowcaseConfig);
              })
              .catch(() => {})
          );
        }

        if (scope === 'all' || scope === 'highlight') {
          tasks.push(
            getDocFromServer(doc(db, 'settings', 'heroHighlightSlider'))
              .then((snap) => {
                if (!snap.exists()) return;
                applyHighlightData(snap.data() as HeroHighlightSliderConfig);
              })
              .catch(() => {})
          );
        }

        if (scope === 'all' || scope === 'products') {
          tasks.push(
            getDocsFromServer(collection(db, 'products'))
              .then((snapshot) => {
                applyProductsDocs(snapshot.docs);
              })
              .catch(() => {})
          );
        }

        await Promise.all(tasks);
      } finally {
        cloudSyncInFlightRef.current = false;
      }
    };

    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastCloudSyncAtRef.current >= 120_000
      ) {
        void syncFromCloudServer('all', false);
      }
    };
    const handleOnline = () => {
      void syncFromCloudServer('all', true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    const unsubBroadcast = subscribeStorefrontBroadcast((scope) => {
      void syncFromCloudServer(scope, true);
    });

    return () => {
      unsubProducts();
      unsubConfig();
      unsubHero3d();
      unsubHighlight();
      unsubBroadcast();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  // Clean up built-in starter products & auto-seed siteConfig when owner admin signs in
  useEffect(() => {
    if (!authReady || !isOwnerAdmin) return;

    if (
      productsSynced &&
      !productsEmptyInCloud &&
      staleCloudProductIds.length > 0 &&
      !migratedCloudCategoriesRef.current
    ) {
      migratedCloudCategoriesRef.current = true;
      const batch = writeBatch(db);
      for (const staleId of staleCloudProductIds) {
        batch.delete(doc(db, 'products', staleId));
      }
      batch.commit().catch((error) => {
        if (!isTransientFirestoreError(error)) {
          reportFirestoreError(error, OperationType.WRITE, 'products');
        }
      });
    }

    if (configSynced && configEmptyInCloud && !seededConfigRef.current) {
      seededConfigRef.current = true;
      setDoc(
        doc(db, 'settings', 'siteConfig'),
        sanitizeSiteConfigForFirestore(siteConfig)
      ).catch((error) => {
        if (!isTransientFirestoreError(error)) {
          reportFirestoreError(error, OperationType.WRITE, 'settings/siteConfig');
        }
      });
    }
  }, [
    authReady,
    isOwnerAdmin,
    productsSynced,
    productsEmptyInCloud,
    staleCloudProductIds,
    configSynced,
    configEmptyInCloud,
    siteConfig,
  ]);

  // Orders-admin-only real-time listener for customer orders (contains customer PII)
  useEffect(() => {
    if (!authReady || !canManageOrders) {
      setOrders([]);
      setOrdersLoaded(false);
      return;
    }

    const unsubscribe = onSnapshot(
      collection(db, 'orders'),
      (snapshot) => {
        if (snapshot.empty) {
          if (isOwnerAdmin && !seededOrdersRef.current) {
            seededOrdersRef.current = true;
            const batch = writeBatch(db);
            for (const sampleOrder of DEFAULT_ORDERS) {
              const { id, payload } = sanitizeOrderForFirestore(sampleOrder);
              batch.set(doc(db, 'orders', id), payload);
              const initialTrack = buildInitialOrderTracking(sampleOrder);
              const { id: trackId, payload: trackPayload } =
                sanitizeOrderTrackingForFirestore(initialTrack);
              batch.set(doc(db, 'orderTracking', trackId), trackPayload);
            }
            batch.commit().catch((error) => {
              if (!isTransientFirestoreError(error)) {
                reportFirestoreError(error, OperationType.WRITE, 'orders');
              }
            });
            return;
          }
          setOrders([]);
          setOrdersLoaded(true);
          return;
        }

        seededOrdersRef.current = true;
        const rows = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as OrderRecord & {
            createdTimestamp?: Timestamp;
          };
          const tsMillis =
            data.createdTimestamp && typeof data.createdTimestamp.toMillis === 'function'
              ? data.createdTimestamp.toMillis()
              : 0;
          const record: OrderRecord = {
            orderNumber: data.orderNumber || docSnap.id,
            createdAt: data.createdAt,
            status: data.status,
            items: data.items || [],
            subtotal: data.subtotal,
            discount: data.discount,
            shippingCost: data.shippingCost,
            total: data.total,
            paymentMethod: data.paymentMethod,
            shipping: data.shipping,
          };
          return { record, tsMillis };
        });

        rows.sort((a, b) => b.tsMillis - a.tsMillis);
        setOrders(rows.map((r) => r.record));
        setOrdersLoaded(true);
      },
      (error) => {
        if (!isTransientFirestoreError(error)) {
          reportFirestoreError(error, OperationType.LIST, 'orders');
        }
      }
    );

    return () => unsubscribe();
  }, [authReady, canManageOrders, isOwnerAdmin]);

  // Orders-admin-only real-time listener for order tracking documents
  useEffect(() => {
    if (!authReady || !canManageOrders) {
      setTrackingRecords({});
      trackingCreatedAtRef.current = {};
      setTrackingLoaded(false);
      return;
    }

    const unsubscribe = onSnapshot(
      collection(db, 'orderTracking'),
      (snapshot) => {
        const nextMap: Record<string, OrderTrackingRecord> = {};
        const createdAtMap: Record<string, unknown> = {};
        snapshot.docs.forEach((docSnap) => {
          const data = docSnap.data() as Partial<OrderTrackingRecord> & {
            createdAt?: unknown;
          };
          const normId = normalizeOrderTrackingId(
            data.orderNumber || docSnap.id
          );
          if (!normId) return;
          if (data.createdAt !== undefined) {
            createdAtMap[normId] = data.createdAt;
          }
          nextMap[normId] = {
            orderNumber: data.orderNumber || normId,
            status: data.status || 'Confirmed — Preparing Shipment',
            courierName: data.courierName,
            trackingNumber: data.trackingNumber,
            trackingUrl: data.trackingUrl,
            estimatedDelivery: data.estimatedDelivery,
            destinationCity: data.destinationCity || 'Pakistan',
            itemCount: Number(data.itemCount) || 1,
            orderDateLabel: data.orderDateLabel || 'Recent Order',
            updatedAtLabel: data.updatedAtLabel || 'Recently updated',
            events: Array.isArray(data.events) ? data.events : [],
          };
        });
        trackingCreatedAtRef.current = createdAtMap;
        setTrackingRecords(nextMap);
        setTrackingLoaded(true);
      },
      (error) => {
        if (!isTransientFirestoreError(error)) {
          reportFirestoreError(error, OperationType.LIST, 'orderTracking');
        }
      }
    );

    return () => unsubscribe();
  }, [authReady, canManageOrders]);

  // Auto-backfill missing zero-PII tracking projections for any pre-existing orders
  useEffect(() => {
    if (!canManageOrders || !ordersLoaded || !trackingLoaded || orders.length === 0) {
      return;
    }
    const missingOrders = orders.filter((order) => {
      const normId = normalizeOrderTrackingId(order.orderNumber);
      if (!normId) return false;
      if (trackingRecords[normId]) return false;
      if (backfilledTrackingIdsRef.current.has(normId)) return false;
      return true;
    });
    if (missingOrders.length === 0) return;

    const batch = writeBatch(db);
    for (const order of missingOrders) {
      const normId = normalizeOrderTrackingId(order.orderNumber);
      backfilledTrackingIdsRef.current.add(normId);
      const initialTrack = buildInitialOrderTracking(order);
      const { id: trackId, payload: trackPayload } =
        sanitizeOrderTrackingForFirestore(initialTrack);
      batch.set(doc(db, 'orderTracking', trackId), trackPayload);
    }

    batch.commit().catch((err) => {
      if (!isTransientFirestoreError(err)) {
        console.error('Could not backfill orderTracking docs:', err);
      }
    });
  }, [canManageOrders, ordersLoaded, trackingLoaded, orders, trackingRecords]);

  // Route ?track=ORDER_NUMBER deep links directly to dedicated Account page
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const trackParam = params.get('track');
      if (trackParam && trackParam.trim()) {
        setAccountTrackingSeed(normalizeOrderTrackingId(trackParam));
        setActivePage('account');
      }
    } catch {
      // Ignore malformed URL params
    }
  }, []);

  // Push/Settings-admin real-time listener for newsletter subscribers (contains customer email PII)
  useEffect(() => {
    if (!authReady || !(canManagePush || canManageSettings)) {
      setSubscribers([]);
      return;
    }

    const unsubscribe = onSnapshot(
      collection(db, 'subscribers'),
      (snapshot) => {
        const rows = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as {
            email?: string;
            source?: string;
            subscribedAt?: Timestamp;
          };
          const tsMillis =
            data.subscribedAt && typeof data.subscribedAt.toMillis === 'function'
              ? data.subscribedAt.toMillis()
              : 0;
          const formattedDate =
            tsMillis > 0
              ? new Date(tsMillis).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })
              : 'Just now';
          return {
            record: {
              id: docSnap.id,
              email: data.email || '',
              source: data.source || 'footer',
              subscribedAt: formattedDate,
            } satisfies SubscriberRecord,
            tsMillis,
          };
        });

        rows.sort((a, b) => b.tsMillis - a.tsMillis);
        setSubscribers(rows.map((r) => r.record));
      },
      (error) => {
        if (!isTransientFirestoreError(error)) {
          reportFirestoreError(error, OperationType.LIST, 'subscribers');
        }
      }
    );

    return () => unsubscribe();
  }, [authReady, canManagePush, canManageSettings]);

  // Media-admin real-time listener for Manager Media Gallery
  useEffect(() => {
    if (!authReady || !canManageMedia) {
      setMediaAssets([]);
      return;
    }

    const unsubscribe = onSnapshot(
      collection(db, 'mediaLibrary'),
      (snapshot) => {
        const rows = snapshot.docs.map((docSnap) => {
          const data = docSnap.data() as {
            id?: string;
            title?: string;
            url?: string;
            mediaKind?: 'image' | 'video';
            categoryTag?: string;
            createdAt?: Timestamp;
          };
          const tsMillis =
            data.createdAt && typeof data.createdAt.toMillis === 'function'
              ? data.createdAt.toMillis()
              : 0;
          const formattedDate =
            tsMillis > 0
              ? new Date(tsMillis).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                })
              : 'Just now';
          return {
            asset: {
              id: data.id || docSnap.id,
              title: data.title || 'Product Media',
              url: data.url || '',
              mediaKind: data.mediaKind === 'video' ? 'video' : 'image',
              categoryTag: data.categoryTag || 'General',
              createdAt: formattedDate,
            } satisfies MediaAsset,
            tsMillis,
          };
        });

        rows.sort((a, b) => b.tsMillis - a.tsMillis);
        setMediaAssets(rows.map((r) => r.asset));
      },
      (error) => {
        if (!isTransientFirestoreError(error)) {
          reportFirestoreError(error, OperationType.LIST, 'mediaLibrary');
        }
      }
    );

    return () => unsubscribe();
  }, [authReady, canManageMedia]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEYS.catalog, JSON.stringify(products));
      } catch {
        // Ignore storage quota errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [products]);

  useEffect(() => {
    const seoConfig = siteConfig.seo ?? DEFAULT_SITE_CONFIG.seo!;
    const resolvedTitle =
      seoConfig.metaTitle.trim() ||
      `${siteConfig.storeName} — All-Department Boutique, Jewellery & Lifestyle Store`;
    const resolvedDescription =
      seoConfig.metaDescription.trim() || siteConfig.footerTagline;
    const resolvedKeywords = seoConfig.keywords.trim();
    const resolvedRobots =
      seoConfig.allowIndexing === false ? 'noindex, nofollow' : 'index, follow';

    if (document.title !== resolvedTitle) {
      document.title = resolvedTitle;
    }

    const canonicalUrl =
      seoConfig.canonicalUrl.trim() ||
      window.location.origin + window.location.pathname;
    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    if (canonicalLink.getAttribute('href') !== canonicalUrl) {
      canonicalLink.href = canonicalUrl;
    }

    const upsertMeta = (
      attrName: 'name' | 'property',
      attrValue: string,
      content: string
    ) => {
      if (!content) return;
      let tag = document.querySelector<HTMLMetaElement>(
        `meta[${attrName}="${attrValue}"]`
      );
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute(attrName, attrValue);
        document.head.appendChild(tag);
      }
      if (tag.content !== content) {
        tag.content = content;
      }
    };

    const activePwa = siteConfig.pwaApp ?? DEFAULT_PWA_APP_CONFIG;
    const resolvedPwaName =
      activePwa.appName?.trim() || siteConfig.storeName || 'F. Gold & Fashion';
    const resolvedPwaShortName =
      (activePwa.shortName?.trim() || resolvedPwaName).slice(0, 12) || 'F. Gold';
    const resolvedPwaThemeColor = activePwa.themeColor || siteConfig.accentColor;
    const resolvedPwaBgColor = activePwa.backgroundColor || '#FFFFFF';
    const resolvedPwaLogo = activePwa.logoUrl?.trim() || '/app-logo.png';

    const pwaSignature = `${resolvedPwaName}|${resolvedPwaShortName}|${resolvedPwaLogo}|${resolvedPwaThemeColor}|${resolvedPwaBgColor}`;
    let pwaHash = 2166136261;
    for (let i = 0; i < pwaSignature.length; i++) {
      pwaHash ^= pwaSignature.charCodeAt(i);
      pwaHash = Math.imul(pwaHash, 16777619);
    }
    const pwaVer = (pwaHash >>> 0).toString(36);

    const upsertHeadLink = (
      selector: string,
      rel: string,
      href: string,
      extra?: Record<string, string>
    ) => {
      let el = document.querySelector<HTMLLinkElement>(selector);
      if (!el) {
        el = document.createElement('link');
        el.rel = rel;
        document.head.appendChild(el);
      }
      if (extra) {
        for (const [k, v] of Object.entries(extra)) {
          if (el.getAttribute(k) !== v) {
            el.setAttribute(k, v);
          }
        }
      }
      if (rel === 'manifest' && el.getAttribute('crossorigin') !== 'use-credentials') {
        el.setAttribute('crossorigin', 'use-credentials');
      }
      if (el.getAttribute('href') !== href) {
        el.href = href;
      }
    };

    const isDefaultPwaMeta =
      resolvedPwaName === DEFAULT_PWA_APP_CONFIG.appName &&
      resolvedPwaShortName === DEFAULT_PWA_APP_CONFIG.shortName &&
      resolvedPwaLogo === DEFAULT_PWA_APP_CONFIG.logoUrl &&
      resolvedPwaThemeColor === DEFAULT_PWA_APP_CONFIG.themeColor &&
      resolvedPwaBgColor === DEFAULT_PWA_APP_CONFIG.backgroundColor;

    upsertHeadLink(
      'link[rel="manifest"]',
      'manifest',
      isDefaultPwaMeta
        ? '/manifest.webmanifest'
        : `/manifest.webmanifest?v=${pwaVer}`
    );
    upsertHeadLink(
      'link[rel="apple-touch-icon"]',
      'apple-touch-icon',
      isDefaultPwaMeta
        ? '/apple-touch-icon.png'
        : `/api/pwa/icon/apple-touch-icon.png?v=${pwaVer}`
    );
    upsertHeadLink(
      'link[rel="icon"]',
      'icon',
      isDefaultPwaMeta
        ? '/pwa-192x192.png'
        : `/api/pwa/icon/192.png?v=${pwaVer}`,
      { type: 'image/png', sizes: '192x192' }
    );

    const ogImageAbsolute =
      resolvedPwaLogo.startsWith('http://') ||
      resolvedPwaLogo.startsWith('https://') ||
      resolvedPwaLogo.startsWith('data:')
        ? resolvedPwaLogo
        : `${window.location.origin}${resolvedPwaLogo.startsWith('/') ? '' : '/'}${resolvedPwaLogo}`;

    upsertMeta('name', 'description', resolvedDescription);
    upsertMeta('name', 'keywords', resolvedKeywords);
    upsertMeta('name', 'robots', resolvedRobots);
    upsertMeta(
      'name',
      'theme-color',
      colorMode === 'dark' ? '#0F172A' : resolvedPwaThemeColor
    );
    upsertMeta('name', 'apple-mobile-web-app-title', resolvedPwaShortName);
    upsertMeta('property', 'og:site_name', resolvedPwaName);
    upsertMeta('property', 'og:title', resolvedTitle);
    upsertMeta('property', 'og:description', resolvedDescription);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:image', ogImageAbsolute);
    upsertMeta('name', 'twitter:title', resolvedTitle);
    upsertMeta('name', 'twitter:description', resolvedDescription);
    upsertMeta('name', 'twitter:image', ogImageAbsolute);

    const storageTimer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          STORAGE_KEYS.siteConfig,
          JSON.stringify(siteConfig)
        );
      } catch {
        // Ignore storage quota errors
      }
    }, 350);

    return () => window.clearTimeout(storageTimer);
  }, [siteConfig, colorMode]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const jsonLdEl = document.getElementById('store-jsonld');
      if (!jsonLdEl) return;
      const seoConfig = siteConfig.seo ?? DEFAULT_SITE_CONFIG.seo!;
      const resolvedDescription =
        seoConfig.metaDescription.trim() || siteConfig.footerTagline;
      const canonicalUrl =
        seoConfig.canonicalUrl.trim() ||
        window.location.origin + window.location.pathname;
      const activePwa = siteConfig.pwaApp ?? DEFAULT_PWA_APP_CONFIG;
      const resolvedPwaLogo = activePwa.logoUrl?.trim() || '/app-logo.png';
      const ogImageAbsolute =
        resolvedPwaLogo.startsWith('http://') ||
        resolvedPwaLogo.startsWith('https://') ||
        resolvedPwaLogo.startsWith('data:')
          ? resolvedPwaLogo
          : `${window.location.origin}${resolvedPwaLogo.startsWith('/') ? '' : '/'}${resolvedPwaLogo}`;
      const sameAs = siteConfig.socialLinks.accounts
        .map((acc) => acc.url)
        .filter(Boolean);
      const membersSchema = (siteConfig.teamMembers || []).map((member) => ({
        '@type': 'Person',
        name: member.name,
        jobTitle: member.role,
        description: member.specialty || undefined,
        email: member.email || undefined,
        telephone: member.phone || undefined,
      }));
      const baseOriginUrl = (() => {
        try {
          return new URL(canonicalUrl).origin;
        } catch {
          return window.location.origin;
        }
      })();
      const schemaPayload = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebSite',
            '@id': `${baseOriginUrl}/#website`,
            url: `${baseOriginUrl}/`,
            name: siteConfig.storeName,
            alternateName: [
              'fgoldfashion.ai',
              'fgoldfashion',
              siteConfig.storeName,
              'F. Gold & Fashion',
            ],
            description: resolvedDescription,
            potentialAction: {
              '@type': 'SearchAction',
              target: `${baseOriginUrl}/?q={search_term_string}`,
              'query-input': 'required name=search_term_string',
            },
          },
          {
            '@type': 'Store',
            '@id': `${baseOriginUrl}/#store`,
            name: siteConfig.storeName,
            alternateName: ['fgoldfashion.ai', 'fgoldfashion'],
            url: canonicalUrl,
            image: ogImageAbsolute,
            description: resolvedDescription,
            currenciesAccepted: 'PKR',
            paymentAccepted: 'Cash on Delivery, JazzCash, Easypaisa, Credit Card',
            address:
              seoConfig.city || seoConfig.country
                ? {
                    '@type': 'PostalAddress',
                    addressLocality: seoConfig.city || undefined,
                    addressCountry: seoConfig.country || undefined,
                  }
                : undefined,
            employee: membersSchema.length > 0 ? membersSchema : undefined,
            sameAs: sameAs.length > 0 ? sameAs : undefined,
            hasOfferCatalog: {
              '@type': 'OfferCatalog',
              name: `${siteConfig.storeName} Catalog`,
              itemListElement: products.slice(0, 12).map((product) => ({
                '@type': 'Product',
                name: product.name,
                category: product.category,
                description: product.description,
                url: `${baseOriginUrl}/?product=${encodeURIComponent(product.id)}`,
                offers: {
                  '@type': 'Offer',
                  priceCurrency: 'PKR',
                  price: product.price,
                  availability: 'https://schema.org/InStock',
                },
              })),
            },
          },
        ],
      };
      jsonLdEl.textContent = JSON.stringify(schemaPayload);
    }, 400);

    return () => window.clearTimeout(timer);
  }, [siteConfig, products]);

  // Pause PWA SW auto-reload while admin is editing or customer has cart open
  useEffect(() => {
    const shouldPause = Boolean(
      isCartOpen ||
        (isAdmin &&
          (isHomeEditMode ||
            isManagerOpen ||
            quickComposer !== null ||
            is3DCustomizerOpen ||
            isHighlightCustomizerOpen))
    );
    window.__fgoldPauseAutoReload = shouldPause;
    if (!shouldPause) {
      window.__fgoldFlushPendingSwReload?.();
    }
  }, [
    isCartOpen,
    isAdmin,
    isHomeEditMode,
    isManagerOpen,
    quickComposer,
    is3DCustomizerOpen,
    isHighlightCustomizerOpen,
  ]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(cartItems));
    } catch {
      // Ignore storage quota errors
    }
  }, [cartItems]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.wishlist, JSON.stringify(wishlist));
    } catch {
      // Ignore storage quota errors
    }
  }, [wishlist]);

  useEffect(() => {
    try {
      if (latestOrder) {
        window.localStorage.setItem(STORAGE_KEYS.order, JSON.stringify(latestOrder));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [latestOrder]);

  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.quantity, 0),
    [cartItems]
  );

  const availableCategories = useMemo(() => {
    const base = normalizeCategoriesList(siteConfig.categories);
    const seen = new Set(base.map((c) => c.toLowerCase()));
    const combined = [...base];
    for (const product of products) {
      const cat = product.category?.trim();
      if (cat && !seen.has(cat.toLowerCase())) {
        seen.add(cat.toLowerCase());
        combined.push(cat);
      }
    }
    return combined;
  }, [siteConfig.categories, products]);

  const availableSubcategoriesMap = useMemo(() => {
    const map = normalizeSubcategoriesMap(siteConfig.subcategories);
    for (const product of products) {
      const cat = product.category?.trim();
      const sub = product.subcategory?.trim();
      if (cat && sub) {
        const current = map[cat] ?? [];
        if (!current.some((s) => s.toLowerCase() === sub.toLowerCase())) {
          map[cat] = [...current, sub];
        }
      }
    }
    return map;
  }, [siteConfig.subcategories, products]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const cat of availableCategories) {
      counts[cat] = 0;
    }
    for (const product of products) {
      const cat = product.category?.trim();
      if (cat) {
        counts[cat] = (counts[cat] ?? 0) + 1;
      }
    }
    return counts;
  }, [availableCategories, products]);

  const subcategoryCounts = useMemo(() => {
    const counts: Record<string, Record<string, number>> = {};
    for (const product of products) {
      const cat = product.category?.trim();
      const sub = product.subcategory?.trim();
      if (cat && sub) {
        if (!counts[cat]) counts[cat] = {};
        counts[cat][sub] = (counts[cat][sub] ?? 0) + 1;
      }
    }
    return counts;
  }, [products]);

  const activeCategorySubcategories = useMemo(() => {
    if (categoryFilter === 'All') return [];
    return availableSubcategoriesMap[categoryFilter] ?? [];
  }, [availableSubcategoriesMap, categoryFilter]);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const list = products.filter((product) => {
      if (categoryFilter !== 'All' && product.category !== categoryFilter) {
        return false;
      }
      if (
        categoryFilter !== 'All' &&
        subcategoryFilter !== 'All' &&
        (product.subcategory || '').toLowerCase() !==
          subcategoryFilter.toLowerCase()
      ) {
        return false;
      }
      if (showSavedOnly && !wishlist.includes(product.id)) {
        return false;
      }
      if (!query) return true;

      const haystack = [
        product.name,
        product.subtitle,
        product.category,
        product.subcategory ?? '',
        product.description,
        ...(Array.isArray(product.variants) ? product.variants : []).map(
          (v) => v.name
        ),
        ...(Array.isArray(product.keyActives) ? product.keyActives : []).map(
          (a) => a.name
        ),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    });

    if (sortBy === 'price-asc') {
      return [...list].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price-desc') {
      return [...list].sort((a, b) => b.price - a.price);
    }
    return list;
  }, [
    products,
    categoryFilter,
    subcategoryFilter,
    searchQuery,
    sortBy,
    showSavedOnly,
    wishlist,
  ]);

  const handleCustomerSignIn = async () => {
    setAuthLoading(true);
    setAuthNotice(null);
    setAccountDeletedBanner(null);
    try {
      await signInAsCustomer();
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (!message.includes('popup-closed-by-user')) {
        setAuthNotice('Sign-in did not complete. Please try again.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLockAdmin = async () => {
    await lockAdminSession(authUser);
    setIsAdminUnlocked(false);
    setIsSecurityModalOpen(false);
    setIsManagerOpen(false);
    setIsHomeEditMode(false);
  };

  const handleSignOut = async () => {
    await lockAdminSession(authUser);
    setIsAdminIdentity(false);
    setIsAdminUnlocked(false);
    setIsSecurityModalOpen(false);
    setIsManagerOpen(false);
    setIsHomeEditMode(false);
    setAuthNotice(null);
    setLatestOrder(null);
    try {
      window.localStorage.removeItem(STORAGE_KEYS.order);
    } catch {
      // Ignore storage errors
    }
    try {
      await signOutAccount();
    } catch {
      setAuthNotice('Could not sign out right now.');
    }
  };

  const handleSaveCustomerProfile = async (
    patch: Partial<CustomerProfile>
  ): Promise<boolean> => {
    if (!authUser) return false;
    const merged: CustomerProfile = {
      uid: authUser.uid,
      email: customerProfile?.email || authUser.email || '',
      displayName:
        patch.displayName?.trim() ||
        customerProfile?.displayName ||
        authUser.displayName ||
        authUser.email?.split('@')[0] ||
        'Valued Customer',
      phone: patch.phone !== undefined ? patch.phone : customerProfile?.phone,
      defaultAddress:
        patch.defaultAddress !== undefined
          ? patch.defaultAddress
          : customerProfile?.defaultAddress,
      defaultCity:
        patch.defaultCity !== undefined
          ? patch.defaultCity
          : customerProfile?.defaultCity,
      defaultPostalCode:
        patch.defaultPostalCode !== undefined
          ? patch.defaultPostalCode
          : customerProfile?.defaultPostalCode,
      photoUrl: customerProfile?.photoUrl || authUser.photoURL || undefined,
      followedStore:
        patch.followedStore !== undefined
          ? patch.followedStore
          : Boolean(customerProfile?.followedStore),
    };
    const { id, payload } = sanitizeCustomerProfileForFirestore(merged, {
      preserveCreatedAt: customerProfileCreatedAtRef.current ?? undefined,
    });
    setCustomerProfile(merged);
    try {
      await setDoc(doc(db, 'customerProfiles', id), payload);
      return true;
    } catch (error) {
      if (!isTransientFirestoreError(error)) {
        reportFirestoreError(
          error,
          OperationType.UPDATE,
          `customerProfiles/${id}`
        );
      }
      return false;
    }
  };

  const handleCancelCustomerOrder = async (
    orderNumber: string,
    options?: { reason?: string; refundAccount?: string }
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!authUser) {
      return {
        ok: false,
        error: 'Please sign in with Google to cancel orders online.',
      };
    }

    const normId = normalizeOrderTrackingId(orderNumber);
    if (!normId) {
      return { ok: false, error: 'Invalid order number.' };
    }

    try {
      const orderRef = doc(db, 'orders', normId);
      const orderSnap = await getDoc(orderRef);
      if (!orderSnap.exists()) {
        return {
          ok: false,
          error: 'Could not locate this order in the store ledger.',
        };
      }

      const liveOrder = orderSnap.data() as OrderRecord;
      if (liveOrder.customerUid !== authUser.uid) {
        return {
          ok: false,
          error: 'Only the signed-in account that placed this order can cancel it directly.',
        };
      }

      if (!canCustomerCancelOrder(liveOrder.status)) {
        return {
          ok: false,
          error:
            liveOrder.status.toLowerCase().includes('cancel')
              ? 'This order is already cancelled.'
              : 'Delivered orders cannot be cancelled online.',
        };
      }

      const updatedNote = buildCustomerCancellationNote(
        liveOrder,
        options?.reason,
        options?.refundAccount
      );

      const trackingRef = doc(db, 'orderTracking', normId);
      const trackingSnap = await getDoc(trackingRef);

      const batch = writeBatch(db);
      batch.update(orderRef, {
        status: 'Cancelled',
        orderNote: updatedNote,
      });

      if (trackingSnap.exists()) {
        const existingTracking = trackingSnap.data() as OrderTrackingRecord;
        if (canCustomerCancelOrder(existingTracking.status)) {
          const cancelTimestamp = formatTrackingTimestampLabel();
          const newEvent: OrderTrackingEvent = {
            id: `evt-cancel-${Date.now().toString(36)}`,
            timestamp: cancelTimestamp,
            status: 'Cancelled',
            location: 'Customer Request',
            note: updatedNote.slice(0, 300),
          };
          const priorEvents = Array.isArray(existingTracking.events)
            ? existingTracking.events.slice(-24)
            : [];
          const sanitizedEvents = [...priorEvents, newEvent].map((ev, idx) => {
            const cleanEv: Record<string, string> = {
              id:
                toValidFirestoreId(ev.id || `evt-${idx + 1}`, 'evt').slice(0, 64) ||
                `evt-${idx + 1}`,
              timestamp:
                (ev.timestamp || cancelTimestamp).trim().slice(0, 60) ||
                cancelTimestamp,
              status: (ev.status || 'Cancelled').trim().slice(0, 80) || 'Cancelled',
            };
            const loc = ev.location?.trim().slice(0, 80);
            if (loc) cleanEv.location = loc;
            const note = ev.note?.trim().slice(0, 300);
            if (note) cleanEv.note = note;
            return cleanEv;
          });

          batch.update(trackingRef, {
            status: 'Cancelled',
            updatedAtLabel: cancelTimestamp,
            events: sanitizedEvents,
            updatedAt: serverTimestamp(),
          });
        }
      }

      await batch.commit();

      setCustomerOrders((prev) =>
        prev.map((ord) =>
          normalizeOrderTrackingId(ord.orderNumber) === normId
            ? { ...ord, status: 'Cancelled', orderNote: updatedNote }
            : ord
        )
      );
      setLatestOrder((prev) =>
        prev && normalizeOrderTrackingId(prev.orderNumber) === normId
          ? { ...prev, status: 'Cancelled', orderNote: updatedNote }
          : prev
      );
      if (canManageOrders) {
        setOrders((prev) =>
          prev.map((ord) =>
            normalizeOrderTrackingId(ord.orderNumber) === normId
              ? { ...ord, status: 'Cancelled', orderNote: updatedNote }
              : ord
          )
        );
      }

      return { ok: true };
    } catch (error) {
      console.error('Could not cancel customer order:', error);
      return {
        ok: false,
        error:
          'Unable to cancel the order right now. Please check your connection or message our WhatsApp support.',
      };
    }
  };

  const handleDeleteCustomerAccount = async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    if (!authUser) {
      return { ok: false, error: 'Please sign in first.' };
    }
    if (isAdminIdentity) {
      return {
        ok: false,
        error:
          'Store Administrator accounts are protected and cannot be deleted from the customer storefront.',
      };
    }

    const targetUser = authUser;
    const targetUid = authUser.uid;
    const backupProfile = customerProfile;
    const backupCreatedAt = customerProfileCreatedAtRef.current ?? undefined;
    isDeletingAccountRef.current = true;

    try {
      await deleteDoc(doc(db, 'customerProfiles', targetUid));

      try {
        await deleteFirebaseAccount(targetUser);
      } catch (authErr) {
        const errCode =
          typeof authErr === 'object' && authErr !== null && 'code' in authErr
            ? String((authErr as { code?: string }).code)
            : '';
        if (errCode.includes('requires-recent-login')) {
          const refreshedUser = await reauthenticateCustomerWithGoogle(targetUser);
          await deleteFirebaseAccount(refreshedUser);
        } else {
          throw authErr;
        }
      }

      try {
        window.localStorage.removeItem(STORAGE_KEYS.order);
        window.localStorage.removeItem(STORAGE_KEYS.cart);
        window.localStorage.removeItem(STORAGE_KEYS.wishlist);
        window.localStorage.removeItem(STORAGE_KEYS.recentlyViewed);
        window.localStorage.removeItem(STORAGE_KEYS.collectedPromo);
      } catch {
        // ignore storage errors
      }

      setCartItems([]);
      setWishlist([]);
      setRecentlyViewedIds([]);
      setCollectedPromoCode(null);
      setLatestOrder(null);
      setCustomerProfile(null);
      setCustomerOrders([]);
      setAuthUser(null);
      setAccountDeletedBanner(
        'Your account and saved personal data have been permanently deleted.'
      );
      return { ok: true };
    } catch (error) {
      const errCode =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (backupProfile) {
        const { id, payload } = sanitizeCustomerProfileForFirestore(backupProfile, {
          preserveCreatedAt: backupCreatedAt,
        });
        void setDoc(doc(db, 'customerProfiles', id), payload).catch(() => {
          // ignore restore failure
        });
      }
      if (
        errCode.includes('popup-closed-by-user') ||
        errCode.includes('cancelled-popup-request')
      ) {
        return {
          ok: false,
          error:
            'Google verification was cancelled, so your account remained active.',
        };
      }
      console.error('Account deletion failed:', error);
      return {
        ok: false,
        error:
          'Could not delete your account right now. Please try signing out and back in, then try again.',
      };
    } finally {
      isDeletingAccountRef.current = false;
    }
  };

  const handleSelectVariant = (productId: string, variantId: string) => {
    setSelectedVariants((prev) => ({ ...prev, [productId]: variantId }));
  };

  const handleAddToCart = (
    productId: string,
    variantId: string,
    quantity = 1,
    customNote?: string
  ) => {
    const cleanNote = customNote?.trim().slice(0, 240) || undefined;
    setCartItems((prev) => {
      const existingIndex = prev.findIndex(
        (item) => item.productId === productId && item.variantId === variantId
      );
      if (existingIndex >= 0) {
        return prev.map((item, idx) =>
          idx === existingIndex
            ? {
                ...item,
                quantity: Math.min(10, item.quantity + quantity),
                ...(cleanNote
                  ? { customNote: cleanNote }
                  : item.customNote
                    ? { customNote: item.customNote }
                    : {}),
              }
            : item
        );
      }
      return [
        ...prev,
        {
          productId,
          variantId,
          quantity,
          ...(cleanNote ? { customNote: cleanNote } : {}),
        },
      ];
    });
  };

  const handleUpdateQuantity = (productId: string, variantId: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) =>
          item.productId === productId && item.variantId === variantId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveCartItem = (productId: string, variantId: string) => {
    setCartItems((prev) =>
      prev.filter(
        (item) => !(item.productId === productId && item.variantId === variantId)
      )
    );
  };

  const handleChangeVariant = (
    productId: string,
    oldVariantId: string,
    newVariantId: string
  ) => {
    if (oldVariantId === newVariantId) return;
    setCartItems((prev) => {
      const oldIndex = prev.findIndex(
        (item) => item.productId === productId && item.variantId === oldVariantId
      );
      if (oldIndex < 0) return prev;
      const oldItem = prev[oldIndex];
      const targetIndex = prev.findIndex(
        (item) => item.productId === productId && item.variantId === newVariantId
      );
      if (targetIndex >= 0) {
        return prev
          .map((item, idx) =>
            idx === targetIndex
              ? {
                  ...item,
                  quantity: Math.min(10, item.quantity + oldItem.quantity),
                  ...(item.customNote || oldItem.customNote
                    ? { customNote: item.customNote || oldItem.customNote }
                    : {}),
                }
              : item
          )
          .filter((_, idx) => idx !== oldIndex);
      }
      return prev.map((item, idx) =>
        idx === oldIndex ? { ...item, variantId: newVariantId } : item
      );
    });
  };

  const handleRemoveCartItems = (
    targets: Array<{ productId: string; variantId: string }>
  ) => {
    if (targets.length === 0) return;
    const targetSet = new Set(
      targets.map((t) => `${t.productId}::${t.variantId}`)
    );
    setCartItems((prev) =>
      prev.filter((item) => !targetSet.has(`${item.productId}::${item.variantId}`))
    );
  };

  const handleToggleWishlist = (productId: string) => {
    setWishlist((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    );
  };

  const handleSaveProduct = async (saved: Product, isNew: boolean) => {
    if (!canManageProducts) return;
    const minSortOrder = products.reduce(
      (min, p, idx) => Math.min(min, idx),
      0
    );
    const sortOrder = isNew
      ? minSortOrder - 1
      : products.findIndex((p) => p.id === saved.id);
    const { id, payload } = sanitizeProductForFirestore(
      saved,
      sortOrder >= 0 ? sortOrder : 0
    );
    const normalizedSaved: Product = { ...saved, id };

    setProducts((prev) =>
      isNew
        ? [normalizedSaved, ...prev]
        : prev.map((item) => (item.id === id ? normalizedSaved : item))
    );
    setSelectedVariants((prev) => ({
      ...prev,
      [id]: normalizedSaved.variants[0]?.id || '',
    }));

    try {
      await setDoc(doc(db, 'products', id), payload);
      broadcastStorefrontUpdate('products');
    } catch (error) {
      if (!isTransientFirestoreError(error)) {
        reportFirestoreError(
          error,
          isNew ? OperationType.CREATE : OperationType.UPDATE,
          `products/${id}`
        );
      }
      setAuthNotice(
        'Could not sync product changes to cloud right now. Please check your connection or admin session.'
      );
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    if (!canManageProducts) return;
    const safeId = toValidFirestoreId(productId, 'prod');
    setProducts((prev) => prev.filter((p) => p.id !== productId));
    setCartItems((prev) => prev.filter((item) => item.productId !== productId));
    setWishlist((prev) => prev.filter((id) => id !== productId));
    if (activeProduct?.id === productId) {
      setActiveProduct(null);
    }

    try {
      await deleteDoc(doc(db, 'products', safeId));
      broadcastStorefrontUpdate('products');
    } catch (error) {
      if (!isTransientFirestoreError(error)) {
        reportFirestoreError(error, OperationType.DELETE, `products/${safeId}`);
      }
      setAuthNotice(
        'Could not delete product from cloud right now. Please check your connection or admin session.'
      );
    }
  };

  const markPublishSuccess = () => {
    if (saveStatusTimerRef.current !== null) {
      window.clearTimeout(saveStatusTimerRef.current);
    }
    setHomeSaveStatus('saved');
    saveStatusTimerRef.current = window.setTimeout(() => {
      setHomeSaveStatus('idle');
      saveStatusTimerRef.current = null;
    }, 2600);
  };

  const handleSaveSiteConfig = async (nextConfig: SiteConfig): Promise<boolean> => {
    if (!canManageSettings && !canManageSeoAndSocial) {
      setAuthNotice(
        'Your admin account does not have permission to publish storefront setting changes.'
      );
      return false;
    }
    const previousConfig = latestSiteConfigRef.current;
    const effectiveConfig: SiteConfig =
      !canManageSettings && canManageSeoAndSocial
        ? {
            ...previousConfig,
            socialLinks: nextConfig.socialLinks,
            seo: nextConfig.seo,
            teamMembers: nextConfig.teamMembers,
          }
        : nextConfig;
    const payload = sanitizeSiteConfigForFirestore(effectiveConfig);
    const ruleViolation = findSiteConfigRuleViolation(payload);
    if (ruleViolation) {
      console.error('Storefront settings failed pre-save validation:', ruleViolation);
      setHomeSaveStatus('error');
      setCanRetryConfigSave(false);
      setAuthNotice(
        'Could not publish changes to cloud because some settings exceeded field limits. Please review and try again.'
      );
      return false;
    }

    const writeSeq = ++configWriteSeqRef.current;
    latestSiteConfigRef.current = effectiveConfig;
    setSiteConfig(effectiveConfig);
    if (saveStatusTimerRef.current !== null) {
      window.clearTimeout(saveStatusTimerRef.current);
      saveStatusTimerRef.current = null;
    }
    setHomeSaveStatus('saving');

    try {
      await setDoc(doc(db, 'settings', 'siteConfig'), payload);
      lastFailedSiteConfigRef.current = null;
      setCanRetryConfigSave(false);
      setAuthNotice(null);
      markPublishSuccess();
      broadcastStorefrontUpdate('siteConfig');
      return true;
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code.includes('permission-denied') && auth.currentUser) {
        try {
          const tokenResult = await auth.currentUser.getIdTokenResult(true);
          try {
            await setDoc(doc(db, 'settings', 'siteConfig'), payload);
            lastFailedSiteConfigRef.current = null;
            setCanRetryConfigSave(false);
            setAuthNotice(null);
            markPublishSuccess();
            broadcastStorefrontUpdate('siteConfig');
            return true;
          } catch (retryError) {
            const claimVerified = Boolean(tokenResult.claims?.email_verified);
            console.error(
              'Could not save storefront settings:',
              retryError,
              JSON.stringify({
                ruleViolation,
                claimVerified,
                signInProvider: tokenResult.signInProvider,
                approxBytes: JSON.stringify(payload).length,
              })
            );
          }
        } catch (tokenError) {
          console.error('Could not save storefront settings:', tokenError);
        }
      } else {
        console.error('Could not save storefront settings:', error);
      }

      lastFailedSiteConfigRef.current = nextConfig;
      setCanRetryConfigSave(true);
      setHomeSaveStatus('error');
      if (configWriteSeqRef.current === writeSeq) {
        latestSiteConfigRef.current = previousConfig;
        setSiteConfig(previousConfig);
      }
      setAuthNotice(
        'Could not publish changes to cloud. Click Retry Save or sign in again as the store administrator.'
      );
      return false;
    }
  };

  const handleSaveHero3DShowcase = async (
    nextShowcase: Hero3DShowcaseConfig
  ): Promise<boolean> => {
    if (!canManageSettings) {
      setAuthNotice(
        'Only administrators with Storefront Settings access can modify Hero 3D showcase settings.'
      );
      return false;
    }
    const previousShowcaseDoc = hero3dShowcaseDoc;
    const previousSiteConfig = latestSiteConfigRef.current;
    const payload = sanitizeHero3DShowcaseForFirestore(nextShowcase);
    const ruleViolation = findHero3DShowcaseRuleViolation(payload);
    if (ruleViolation) {
      console.error('Hero 3D settings failed pre-save validation:', ruleViolation);
      setHomeSaveStatus('error');
      setAuthNotice(
        'Could not publish 3D showcase changes to cloud because some settings exceeded field limits.'
      );
      return false;
    }
    setHero3dShowcaseDoc(nextShowcase);
    const updatedConfig = { ...latestSiteConfigRef.current, hero3dShowcase: nextShowcase };
    latestSiteConfigRef.current = updatedConfig;
    setSiteConfig(updatedConfig);
    setHomeSaveStatus('saving');
    try {
      await setDoc(doc(db, 'settings', 'hero3dShowcase'), payload);
      try {
        window.localStorage.setItem(
          STORAGE_KEYS.hero3dShowcase,
          JSON.stringify(nextShowcase)
        );
      } catch {
        // Ignore storage quota errors
      }
      setAuthNotice(null);
      markPublishSuccess();
      broadcastStorefrontUpdate('hero3d');
      return true;
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code.includes('permission-denied') && auth.currentUser) {
        try {
          const tokenResult = await auth.currentUser.getIdTokenResult(true);
          try {
            await setDoc(doc(db, 'settings', 'hero3dShowcase'), payload);
            try {
              window.localStorage.setItem(
                STORAGE_KEYS.hero3dShowcase,
                JSON.stringify(nextShowcase)
              );
            } catch {
              // Ignore storage quota errors
            }
            setAuthNotice(null);
            markPublishSuccess();
            broadcastStorefrontUpdate('hero3d');
            return true;
          } catch (retryError) {
            const claimVerified = Boolean(tokenResult.claims?.email_verified);
            console.error(
              'Could not save Hero 3D showcase:',
              retryError,
              JSON.stringify({
                ruleViolation,
                claimVerified,
                signInProvider: tokenResult.signInProvider,
                approxBytes: JSON.stringify(payload).length,
              })
            );
          }
        } catch (tokenError) {
          console.error('Could not save Hero 3D showcase:', tokenError);
        }
      } else {
        console.error('Could not save Hero 3D showcase:', error);
      }
      setHero3dShowcaseDoc(previousShowcaseDoc);
      latestSiteConfigRef.current = previousSiteConfig;
      setSiteConfig(previousSiteConfig);
      setHomeSaveStatus('error');
      setAuthNotice(
        'Could not publish 3D showcase changes to cloud. Please sign out and sign back in as the store administrator.'
      );
      return false;
    }
  };

  const handleSaveHeroHighlightSlider = async (
    nextHighlightConfig: HeroHighlightSliderConfig
  ): Promise<boolean> => {
    if (!canManageSettings) {
      setAuthNotice(
        'Only administrators with Storefront Settings access can modify highlight slider settings.'
      );
      return false;
    }
    const previousDoc = heroHighlightSliderDoc;
    const payload = sanitizeHeroHighlightSliderForFirestore(nextHighlightConfig);
    const ruleViolation = findHeroHighlightSliderRuleViolation(payload);
    if (ruleViolation) {
      console.error(
        'Highlight slider settings failed pre-save validation:',
        ruleViolation
      );
      setHomeSaveStatus('error');
      setAuthNotice(
        'Could not publish highlight slider changes to cloud because some settings exceeded field limits.'
      );
      return false;
    }
    setHeroHighlightSliderDoc(nextHighlightConfig);
    setHomeSaveStatus('saving');
    try {
      await setDoc(doc(db, 'settings', 'heroHighlightSlider'), payload);
      try {
        window.localStorage.setItem(
          STORAGE_KEYS.heroHighlightSlider,
          JSON.stringify(nextHighlightConfig)
        );
      } catch {
        // Ignore storage quota errors
      }
      setAuthNotice(null);
      markPublishSuccess();
      broadcastStorefrontUpdate('highlight');
      return true;
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : '';
      if (code.includes('permission-denied') && auth.currentUser) {
        try {
          const tokenResult = await auth.currentUser.getIdTokenResult(true);
          try {
            await setDoc(doc(db, 'settings', 'heroHighlightSlider'), payload);
            try {
              window.localStorage.setItem(
                STORAGE_KEYS.heroHighlightSlider,
                JSON.stringify(nextHighlightConfig)
              );
            } catch {
              // Ignore storage quota errors
            }
            setAuthNotice(null);
            markPublishSuccess();
            broadcastStorefrontUpdate('highlight');
            return true;
          } catch (retryError) {
            const claimVerified = Boolean(tokenResult.claims?.email_verified);
            console.error(
              'Could not save highlight slider:',
              retryError,
              JSON.stringify({
                ruleViolation,
                claimVerified,
                signInProvider: tokenResult.signInProvider,
                approxBytes: JSON.stringify(payload).length,
              })
            );
          }
        } catch (tokenError) {
          console.error('Could not save highlight slider:', tokenError);
        }
      } else {
        console.error('Could not save highlight slider:', error);
      }
      setHeroHighlightSliderDoc(previousDoc);
      setHomeSaveStatus('error');
      setAuthNotice(
        'Could not publish highlight slider changes to cloud. Please sign out and sign back in as the store administrator.'
      );
      return false;
    }
  };

  const handleResetSiteConfig = async (): Promise<boolean> => {
    if (!canManageSettings) return false;
    return handleSaveSiteConfig(DEFAULT_SITE_CONFIG);
  };

  const handleResetSampleOrders = async () => {
    if (!isOwnerAdmin) return;
    const batch = writeBatch(db);
    for (const sampleOrder of DEFAULT_ORDERS) {
      const { id, payload } = sanitizeOrderForFirestore(sampleOrder);
      batch.set(doc(db, 'orders', id), payload);
      const initialTrack = buildInitialOrderTracking(sampleOrder);
      const { id: trackId, payload: trackPayload } =
        sanitizeOrderTrackingForFirestore(initialTrack, {
          preserveCreatedAt:
            trackingCreatedAtRef.current[trackIdFromOrder(sampleOrder)],
        });
      batch.set(doc(db, 'orderTracking', trackId), trackPayload);
    }
    try {
      await batch.commit();
    } catch (error) {
      if (!isTransientFirestoreError(error)) {
        reportFirestoreError(error, OperationType.WRITE, 'orders');
      }
      setAuthNotice('Could not reset sample orders right now. Please try again.');
    }
  };

  function trackIdFromOrder(order: OrderRecord): string {
    return normalizeOrderTrackingId(order.orderNumber);
  }

  const handleClearOrders = async () => {
    if (!isOwnerAdmin) return;
    seededOrdersRef.current = true;
    const batch = writeBatch(db);
    for (const order of orders) {
      const safeId = toValidFirestoreId(order.orderNumber, 'ord');
      batch.delete(doc(db, 'orders', safeId));
      const trackId = normalizeOrderTrackingId(order.orderNumber);
      if (trackId) {
        batch.delete(doc(db, 'orderTracking', trackId));
      }
    }
    setOrders([]);
    setTrackingRecords({});
    try {
      await batch.commit();
    } catch (error) {
      if (!isTransientFirestoreError(error)) {
        reportFirestoreError(error, OperationType.DELETE, 'orders');
      }
      setAuthNotice('Could not clear orders right now. Please try again.');
    }
  };

  const handlePublishOrderTracking = async (
    order: OrderRecord,
    nextTracking: OrderTrackingRecord
  ) => {
    if (!canManageOrders) return;
    const normTrackId = normalizeOrderTrackingId(order.orderNumber);
    const existingCreatedAt = trackingCreatedAtRef.current[normTrackId];
    const { id: trackId, payload } = sanitizeOrderTrackingForFirestore(
      nextTracking,
      existingCreatedAt ? { preserveCreatedAt: existingCreatedAt } : undefined
    );
    const safeOrderId = toValidFirestoreId(order.orderNumber, 'ord');

    try {
      await setDoc(doc(db, 'orderTracking', trackId), payload);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `orderTracking/${trackId}`
      );
    }

    try {
      await updateDoc(doc(db, 'orders', safeOrderId), {
        status: String(payload.status),
      });
    } catch {
      // Keep tracking published even if legacy /orders document uses another doc ID
    }
  };

  const handleCreateManualOrder = async (
    newOrder: OrderRecord,
    initialTracking: OrderTrackingRecord
  ) => {
    if (!canManageOrders) return;
    const { id: orderId, payload: orderPayload } =
      sanitizeOrderForFirestore(newOrder);
    const { id: trackId, payload: trackPayload } =
      sanitizeOrderTrackingForFirestore(initialTracking);

    const batch = writeBatch(db);
    batch.set(doc(db, 'orders', orderId), orderPayload);
    batch.set(doc(db, 'orderTracking', trackId), trackPayload);

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `orders/${orderId}`);
    }
  };

  const handleSubscribeNewsletter = async (rawEmail: string) => {
    try {
      await addDoc(
        collection(db, 'subscribers'),
        sanitizeSubscriberForFirestore(rawEmail)
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'subscribers');
    }
  };

  const handleDeleteSubscriber = async (subscriberId: string) => {
    if (!(canManagePush || canManageSettings)) return;
    const safeId = toValidFirestoreId(subscriberId, 'sub');
    setSubscribers((prev) => prev.filter((s) => s.id !== subscriberId));
    try {
      await deleteDoc(doc(db, 'subscribers', safeId));
    } catch (error) {
      if (!isTransientFirestoreError(error)) {
        reportFirestoreError(
          error,
          OperationType.DELETE,
          `subscribers/${safeId}`
        );
      }
      setAuthNotice('Could not remove subscriber right now. Please try again.');
    }
  };

  const handleAddMediaAssets = async (
    items: Array<{
      title: string;
      url: string;
      mediaKind: 'image' | 'video';
      categoryTag: string;
    }>
  ): Promise<MediaAsset[]> => {
    if (!canManageMedia || items.length === 0) return [];
    const existingUrls = new Set(mediaAssets.map((m) => m.url.trim()));
    const createdAssets: MediaAsset[] = [];
    const batch = writeBatch(db);
    let batchCount = 0;

    items.forEach((item, index) => {
      const cleanUrl = item.url.trim();
      if (!cleanUrl || existingUrls.has(cleanUrl)) return;
      existingUrls.add(cleanUrl);
      const rawId = `media-${Date.now().toString(36)}-${index}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      const { id, payload } = sanitizeMediaAssetForFirestore({
        id: rawId,
        title: item.title,
        url: cleanUrl,
        mediaKind: item.mediaKind,
        categoryTag: item.categoryTag,
      });
      batch.set(doc(db, 'mediaLibrary', id), payload);
      batchCount += 1;
      createdAssets.push({
        id,
        title: payload.title,
        url: payload.url,
        mediaKind: payload.mediaKind as 'image' | 'video',
        categoryTag: payload.categoryTag,
        createdAt: 'Just now',
      });
    });

    if (batchCount === 0) {
      return mediaAssets.filter((m) =>
        items.some((item) => item.url.trim() === m.url.trim())
      );
    }

    try {
      await batch.commit();
      return createdAssets;
    } catch (error) {
      if (!isTransientFirestoreError(error)) {
        reportFirestoreError(error, OperationType.WRITE, 'mediaLibrary');
      }
      return [];
    }
  };

  const handleUpdateMediaAsset = async (
    assetId: string,
    patch: { title?: string; categoryTag?: string }
  ) => {
    if (!canManageMedia) return;
    const safeId = toValidFirestoreId(assetId, 'media');
    const cleanPatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (typeof patch.title === 'string' && patch.title.trim()) {
      cleanPatch.title = patch.title.trim().slice(0, 120);
    }
    if (typeof patch.categoryTag === 'string') {
      cleanPatch.categoryTag = patch.categoryTag.trim().slice(0, 60) || 'General';
    }
    try {
      await updateDoc(doc(db, 'mediaLibrary', safeId), cleanPatch);
    } catch (error) {
      if (!isTransientFirestoreError(error)) {
        reportFirestoreError(
          error,
          OperationType.UPDATE,
          `mediaLibrary/${safeId}`
        );
      }
    }
  };

  const handleDeleteMediaAssets = async (assetIds: string[]) => {
    if (!canManageMedia || assetIds.length === 0) return;
    const batch = writeBatch(db);
    for (const rawId of assetIds) {
      const safeId = toValidFirestoreId(rawId, 'media');
      batch.delete(doc(db, 'mediaLibrary', safeId));
    }
    try {
      await batch.commit();
    } catch (error) {
      if (!isTransientFirestoreError(error)) {
        reportFirestoreError(error, OperationType.DELETE, 'mediaLibrary');
      }
    }
  };

  const handleOrderConfirmed = async (
    newOrder: OrderRecord
  ): Promise<OrderDispatchResult> => {
    const canonicalOrderNumber =
      normalizeOrderTrackingId(newOrder.orderNumber) ||
      toValidFirestoreId(newOrder.orderNumber, 'FG');
    const normalizedOrder: OrderRecord = {
      ...newOrder,
      orderNumber: canonicalOrderNumber,
    };
    const orderWithOwner: OrderRecord = authUser?.uid
      ? { ...normalizedOrder, customerUid: authUser.uid }
      : normalizedOrder;
    const { id, payload } = sanitizeOrderForFirestore(orderWithOwner);
    const initialTracking = buildInitialOrderTracking(orderWithOwner);
    const { id: trackId, payload: trackPayload } =
      sanitizeOrderTrackingForFirestore(initialTracking);

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', id), payload);
      batch.set(doc(db, 'orderTracking', trackId), trackPayload);
      await batch.commit();
    } catch (error) {
      console.error('Could not submit customer order:', error);
      throw error;
    }

    setLatestOrder(orderWithOwner);
    if (canManageOrders) {
      setOrders((prev) => [orderWithOwner, ...prev]);
    }

    try {
      const res = await fetch('/api/orders/whatsapp-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order: normalizedOrder,
        }),
      });
      if (!res.ok) {
        return {
          deliveredAutomatically: false,
          recipientConfigured: Boolean(
            siteConfig.socialLinks.whatsappNumber.trim()
          ),
        };
      }
      const data = (await res.json()) as Partial<OrderDispatchResult>;
      return {
        deliveredAutomatically: Boolean(data.deliveredAutomatically),
        provider: data.provider,
        recipientConfigured: Boolean(
          data.recipientConfigured ?? siteConfig.socialLinks.whatsappNumber.trim()
        ),
      };
    } catch {
      return {
        deliveredAutomatically: false,
        recipientConfigured: Boolean(
          siteConfig.socialLinks.whatsappNumber.trim()
        ),
      };
    }
  };

  const persistHomeConfigUpdate = async (nextConfig: SiteConfig) => {
    await handleSaveSiteConfig(nextConfig);
  };

  const currentVisibility: SiteVisibilityConfig = {
    ...DEFAULT_SITE_CONFIG.visibility!,
    ...siteConfig.visibility,
  };

  const activeHero3dEnabled =
    hero3dShowcaseDoc?.enabled ?? siteConfig.hero3dShowcase?.enabled ?? true;
  const activeHighlightEnabled = heroHighlightSliderDoc?.enabled ?? true;

  const hiddenSectionCount =
    Object.values(currentVisibility).filter((v) => v === false).length +
    [
      siteConfig.philosophy.visible,
      siteConfig.hero.showPromoCard ?? true,
      activeHero3dEnabled,
      activeHighlightEnabled,
    ].filter((v) => !v).length;

  const handleRestoreHiddenSections = () => {
    persistHomeConfigUpdate({
      ...siteConfig,
      hero: { ...siteConfig.hero, showPromoCard: true },
      philosophy: { ...siteConfig.philosophy, visible: true },
      visibility: {
        ...DEFAULT_SITE_CONFIG.visibility!,
      },
    });
    if (!activeHero3dEnabled && (hero3dShowcaseDoc || siteConfig.hero3dShowcase)) {
      const base3d = hero3dShowcaseDoc ?? siteConfig.hero3dShowcase!;
      void handleSaveHero3DShowcase({ ...base3d, enabled: true });
    }
    if (!activeHighlightEnabled) {
      const baseHl = heroHighlightSliderDoc ?? DEFAULT_HIGHLIGHT_SLIDER_CONFIG;
      void handleSaveHeroHighlightSlider({ ...baseHl, enabled: true });
    }
  };

  const handleToggleHero3d = () => {
    const base3d: Hero3DShowcaseConfig = hero3dShowcaseDoc ??
      siteConfig.hero3dShowcase ?? {
        enabled: true,
        mode: 'auto-products',
        frameStyle: 'gold',
        aspectShape: 'portrait',
        depthLevel: 'medium',
        autoPlay: true,
        items: [],
      };
    void handleSaveHero3DShowcase({
      ...base3d,
      enabled: !activeHero3dEnabled,
    });
  };

  const handleToggleVisibilityKey = (key: keyof SiteVisibilityConfig) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      visibility: {
        ...currentVisibility,
        [key]: !(currentVisibility[key] ?? true),
      },
    });
  };

  const handleSaveSingleField = (patch: {
    fieldId: string;
    value: string;
    secondaryValue?: string;
    visibilityKey?: keyof SiteVisibilityConfig;
    isVisible?: boolean;
  }) => {
    const nextVis: SiteVisibilityConfig =
      patch.visibilityKey && typeof patch.isVisible === 'boolean'
        ? {
            ...currentVisibility,
            [patch.visibilityKey]: patch.isVisible,
          }
        : currentVisibility;

    const val = patch.value;
    const sec = patch.secondaryValue;
    let nextConfig: SiteConfig = {
      ...siteConfig,
      visibility: nextVis,
    };

    switch (patch.fieldId) {
      case 'storeName':
        nextConfig.storeName = val;
        break;
      case 'headerSearch':
        nextConfig.navLabels = {
          ...siteConfig.navLabels,
          searchButtonLabel: val,
          ...(sec !== undefined ? { searchPlaceholder: sec } : {}),
        };
        break;
      case 'navShopAll':
        nextConfig.navLabels = { ...siteConfig.navLabels, shopAll: val };
        break;
      case 'navBoutique':
        nextConfig.navLabels = { ...siteConfig.navLabels, skincare: val };
        break;
      case 'navDeals':
        nextConfig.navLabels = {
          ...siteConfig.navLabels,
          dealsBadgeTop: val,
          ...(sec !== undefined ? { dealsBadgeBottom: sec } : {}),
        };
        break;
      case 'navAccount':
        nextConfig.navLabels = { ...siteConfig.navLabels, trackOrderLabel: val };
        break;
      case 'navBag':
        nextConfig.navLabels = { ...siteConfig.navLabels, bagLabel: val };
        break;
      case 'heroEyebrow':
        nextConfig.hero = { ...siteConfig.hero, eyebrow: val };
        break;
      case 'heroHeadline':
        nextConfig.hero = { ...siteConfig.hero, headline: val };
        break;
      case 'heroDescription':
        nextConfig.hero = { ...siteConfig.hero, description: val };
        break;
      case 'heroPrimaryCta':
        nextConfig.hero = { ...siteConfig.hero, primaryCta: val };
        break;
      case 'heroSecondaryCta':
        nextConfig.hero = { ...siteConfig.hero, secondaryCta: val };
        break;
      case 'vouchersHeading':
        nextConfig.checkout = { ...siteConfig.checkout, vouchersHeading: val };
        break;
      case 'vouchersMoreLabel':
        nextConfig.checkout = { ...siteConfig.checkout, vouchersMoreLabel: val };
        break;
      case 'vouchersCtaLabel':
        nextConfig.checkout = {
          ...siteConfig.checkout,
          vouchersCtaLabel: val,
          ...(sec !== undefined ? { vouchersCollectedLabel: sec } : {}),
        };
        break;
      case 'campaignEyebrow':
        nextConfig.checkout = {
          ...siteConfig.checkout,
          campaignBanner: {
            ...DEFAULT_SITE_CONFIG.checkout.campaignBanner!,
            ...siteConfig.checkout.campaignBanner,
            eyebrow: val,
          },
        };
        break;
      case 'campaignHeading':
        nextConfig.checkout = {
          ...siteConfig.checkout,
          campaignBanner: {
            ...DEFAULT_SITE_CONFIG.checkout.campaignBanner!,
            ...siteConfig.checkout.campaignBanner,
            heading: val,
          },
        };
        break;
      case 'campaignSubtitle':
        nextConfig.checkout = {
          ...siteConfig.checkout,
          campaignBanner: {
            ...DEFAULT_SITE_CONFIG.checkout.campaignBanner!,
            ...siteConfig.checkout.campaignBanner,
            subtitle: val,
          },
        };
        break;
      case 'campaignRibbonText':
        nextConfig.checkout = {
          ...siteConfig.checkout,
          campaignBanner: {
            ...DEFAULT_SITE_CONFIG.checkout.campaignBanner!,
            ...siteConfig.checkout.campaignBanner,
            ribbonText: val,
          },
        };
        break;
      case 'campaignCtaLabel':
        nextConfig.checkout = {
          ...siteConfig.checkout,
          campaignBanner: {
            ...DEFAULT_SITE_CONFIG.checkout.campaignBanner!,
            ...siteConfig.checkout.campaignBanner,
            ctaLabel: val,
            ...(sec !== undefined ? { ctaUrl: sec } : {}),
          },
        };
        break;
      case 'flashSaleHeading':
        nextConfig.catalogSection = {
          ...siteConfig.catalogSection,
          flashSaleTitle: val,
          ...(sec !== undefined ? { flashSaleBadge: sec } : {}),
        };
        break;
      case 'flashSaleCtaLabel':
        nextConfig.catalogSection = {
          ...siteConfig.catalogSection,
          flashSaleCtaLabel: val,
        };
        break;
      case 'choiceHeading':
        nextConfig.catalogSection = {
          ...siteConfig.catalogSection,
          choiceHeading: val,
          ...(sec !== undefined ? { choiceBadge: sec } : {}),
        };
        break;
      case 'choiceFreeDeliveryText':
        nextConfig.catalogSection = {
          ...siteConfig.catalogSection,
          choiceFreeDeliveryText: val,
        };
        break;
      case 'choiceCtaLabel':
        nextConfig.catalogSection = {
          ...siteConfig.catalogSection,
          choiceCtaLabel: val,
        };
        break;
      case 'catalogEyebrow':
        nextConfig.catalogSection = {
          ...siteConfig.catalogSection,
          eyebrow: val,
        };
        break;
      case 'catalogHeading':
        nextConfig.catalogSection = {
          ...siteConfig.catalogSection,
          heading: val,
        };
        break;
      case 'philosophyEyebrow':
        nextConfig.philosophy = { ...siteConfig.philosophy, eyebrow: val };
        break;
      case 'philosophyHeading':
        nextConfig.philosophy = { ...siteConfig.philosophy, heading: val };
        break;
      case 'footerTagline':
        nextConfig.footerTagline = val;
        break;
      case 'newsletterHeading':
        nextConfig.catalogSection = {
          ...siteConfig.catalogSection,
          newsletterHeading: val,
          ...(sec !== undefined ? { newsletterDescription: sec } : {}),
        };
        break;
      case 'newsletterButtonLabel':
        nextConfig.catalogSection = {
          ...siteConfig.catalogSection,
          newsletterButtonLabel: val,
        };
        break;
      default:
        break;
    }

    persistHomeConfigUpdate(nextConfig);
  };

  const handleSaveCustomBox = (savedBox: HomeBox, isNew: boolean) => {
    const existing = siteConfig.customBoxes ?? [];
    const nextBoxes = isNew
      ? [...existing, savedBox]
      : existing.map((b) => (b.id === savedBox.id ? savedBox : b));
    persistHomeConfigUpdate({ ...siteConfig, customBoxes: nextBoxes });
  };

  const handleDeleteCustomBox = (boxId: string) => {
    const nextBoxes = (siteConfig.customBoxes ?? []).filter(
      (b) => b.id !== boxId
    );
    persistHomeConfigUpdate({ ...siteConfig, customBoxes: nextBoxes });
  };

  const handleSaveCustomLink = (savedLink: HomeLink, isNew: boolean) => {
    const existing = siteConfig.customLinks ?? [];
    const nextLinks = isNew
      ? [...existing, savedLink]
      : existing.map((l) => (l.id === savedLink.id ? savedLink : l));
    persistHomeConfigUpdate({ ...siteConfig, customLinks: nextLinks });
  };

  const handleDeleteCustomLink = (linkId: string) => {
    const nextLinks = (siteConfig.customLinks ?? []).filter(
      (l) => l.id !== linkId
    );
    persistHomeConfigUpdate({ ...siteConfig, customLinks: nextLinks });
  };

  const handleSaveCustomSection = (
    savedSection: CustomHomeSection,
    isNew: boolean
  ) => {
    const existing = siteConfig.customSections ?? [];
    const nextSections = isNew
      ? [...existing, savedSection]
      : existing.map((s) => (s.id === savedSection.id ? savedSection : s));
    persistHomeConfigUpdate({ ...siteConfig, customSections: nextSections });
  };

  const handleDeleteCustomSection = (sectionId: string) => {
    const nextSections = (siteConfig.customSections ?? []).filter(
      (s) => s.id !== sectionId
    );
    persistHomeConfigUpdate({ ...siteConfig, customSections: nextSections });
  };

  const handleSaveHeaderBg = (patch: {
    headerBackgroundImage: string;
    headerTextTheme: 'dark' | 'light';
  }) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      headerBackgroundImage: patch.headerBackgroundImage,
      headerTextTheme: patch.headerTextTheme,
    });
  };

  const handleSaveTheme = (patch: {
    accentColor: string;
    homeTheme: HomeThemeConfig;
  }) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      accentColor: patch.accentColor,
      homeTheme: patch.homeTheme,
    });
  };

  const handleSaveSectionHeading = (patch: {
    target: 'catalog' | 'features';
    eyebrow: string;
    heading: string;
  }) => {
    if (patch.target === 'catalog') {
      persistHomeConfigUpdate({
        ...siteConfig,
        catalogSection: {
          ...siteConfig.catalogSection,
          eyebrow: patch.eyebrow.trim(),
          heading: patch.heading.trim(),
        },
      });
    } else {
      persistHomeConfigUpdate({
        ...siteConfig,
        featuresSection: {
          eyebrow: patch.eyebrow.trim(),
          heading: patch.heading.trim(),
        },
      });
    }
  };

  const handleSaveHeaderText = (patch: {
    storeName: string;
    navLabels: SiteConfig['navLabels'];
    showHeaderSearch: boolean;
    showHeaderDealsBadge: boolean;
  }) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      storeName: patch.storeName,
      navLabels: patch.navLabels,
      visibility: {
        ...currentVisibility,
        showHeaderSearch: patch.showHeaderSearch,
        showHeaderDealsBadge: patch.showHeaderDealsBadge,
      },
    });
  };

  const handleSavePromoCard = (patch: {
    promoCardEyebrow: string;
    promoCardBadge: string;
    promoCardSubBadge: string;
    promoCardTitle: string;
    promoCardSubtitle: string;
    promoCardCta: string;
    promoCardTargetUrl: string;
  }) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      hero: {
        ...siteConfig.hero,
        ...patch,
        showPromoCard: true,
      },
    });
  };

  const handleSaveHeroInstallIcon = (patch: {
    installCta: NonNullable<SiteConfig['hero']['installCta']>;
    showHeroInstallCta: boolean;
  }) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      hero: {
        ...siteConfig.hero,
        installCta: patch.installCta,
      },
      visibility: {
        ...currentVisibility,
        showHeroInstallCta: patch.showHeroInstallCta,
      },
    });
  };

  const handleSavePwaAppSettings = (patch: {
    pwaApp: NonNullable<SiteConfig['pwaApp']>;
    syncHeroInstallLogo: boolean;
  }) => {
    const nextHeroInstallCta = patch.syncHeroInstallLogo
      ? {
          ...DEFAULT_HERO_INSTALL_CTA,
          ...siteConfig.hero.installCta,
          customIconUrl: patch.pwaApp.logoUrl,
        }
      : siteConfig.hero.installCta;
    persistHomeConfigUpdate({
      ...siteConfig,
      pwaApp: patch.pwaApp,
      hero: {
        ...siteConfig.hero,
        ...(nextHeroInstallCta ? { installCta: nextHeroInstallCta } : {}),
      },
    });
  };

  const getMaterializedShortcutTiles = (): MarketplaceShortcutTile[] =>
    Array.isArray(siteConfig.hero.shortcutTiles)
      ? siteConfig.hero.shortcutTiles
      : buildDefaultShortcutTiles(
          availableCategories,
          siteConfig.checkout.freeShippingThreshold
        );

  const handleSaveShortcutTile = (
    tile: MarketplaceShortcutTile,
    isNew: boolean
  ) => {
    const base = getMaterializedShortcutTiles();
    const nextTiles = isNew
      ? [...base, tile]
      : base.map((item) => (item.id === tile.id ? tile : item));
    persistHomeConfigUpdate({
      ...siteConfig,
      hero: {
        ...siteConfig.hero,
        shortcutTiles: nextTiles,
      },
    });
  };

  const handleDeleteShortcutTile = (tileId: string) => {
    const base = getMaterializedShortcutTiles();
    persistHomeConfigUpdate({
      ...siteConfig,
      hero: {
        ...siteConfig.hero,
        shortcutTiles: base.filter((t) => t.id !== tileId),
      },
    });
  };

  const handleResetShortcutTiles = () => {
    const nextHero = { ...siteConfig.hero };
    delete nextHero.shortcutTiles;
    persistHomeConfigUpdate({
      ...siteConfig,
      hero: nextHero,
    });
  };

  const handleSaveVouchers = (patch: SiteConfig['checkout']) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      checkout: patch,
    });
  };

  const handleSaveCampaignBanner = (banner: CampaignBannerConfig) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      checkout: {
        ...siteConfig.checkout,
        campaignBanner: banner,
      },
    });
  };

  const handleSaveFlashSaleConfig = (patch: SiteConfig['catalogSection']) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      catalogSection: patch,
    });
  };

  const handleSavePhilosophyHeader = (patch: {
    eyebrow: string;
    heading: string;
    imageUrl: string;
  }) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      philosophy: {
        ...siteConfig.philosophy,
        ...patch,
      },
    });
  };

  const handleSaveFooterConfig = (patch: {
    storeName: string;
    footerTagline: string;
    newsletterEyebrow: string;
    newsletterHeading: string;
    newsletterDescription: string;
    newsletterButtonLabel: string;
    showFooterNewsletter: boolean;
    showBottomNavBar: boolean;
  }) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      storeName: patch.storeName,
      footerTagline: patch.footerTagline,
      catalogSection: {
        ...siteConfig.catalogSection,
        newsletterEyebrow: patch.newsletterEyebrow,
        newsletterHeading: patch.newsletterHeading,
        newsletterDescription: patch.newsletterDescription,
        newsletterButtonLabel: patch.newsletterButtonLabel,
      },
      visibility: {
        ...currentVisibility,
        showFooterNewsletter: patch.showFooterNewsletter,
        showBottomNavBar: patch.showBottomNavBar,
      },
    });
  };

  const handleSaveSectionManager = (patch: {
    visibility: SiteVisibilityConfig;
    hero3dEnabled: boolean;
    highlightEnabled: boolean;
    philosophyVisible: boolean;
  }) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      philosophy: {
        ...siteConfig.philosophy,
        visible: patch.philosophyVisible,
      },
      visibility: patch.visibility,
    });

    if (patch.hero3dEnabled !== activeHero3dEnabled) {
      const base3d: Hero3DShowcaseConfig = hero3dShowcaseDoc ??
        siteConfig.hero3dShowcase ?? {
          enabled: true,
          mode: 'auto-products',
          frameStyle: 'gold',
          aspectShape: 'portrait',
          depthLevel: 'medium',
          autoPlay: true,
          items: [],
        };
      void handleSaveHero3DShowcase({
        ...base3d,
        enabled: patch.hero3dEnabled,
      });
    }

    if (patch.highlightEnabled !== activeHighlightEnabled) {
      const baseHl = heroHighlightSliderDoc ?? DEFAULT_HIGHLIGHT_SLIDER_CONFIG;
      void handleSaveHeroHighlightSlider({
        ...baseHl,
        enabled: patch.highlightEnabled,
      });
    }
  };

  const handleSaveGuarantee = (guarantee: HeroGuarantee, index?: number) => {
    const next =
      typeof index === 'number'
        ? siteConfig.hero.guarantees.map((g, i) => (i === index ? guarantee : g))
        : [...siteConfig.hero.guarantees, guarantee];
    persistHomeConfigUpdate({
      ...siteConfig,
      hero: { ...siteConfig.hero, guarantees: next },
      visibility: { ...currentVisibility, showHeroGuarantees: true },
    });
  };

  const handleDeleteGuarantee = (index: number) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      hero: {
        ...siteConfig.hero,
        guarantees: siteConfig.hero.guarantees.filter((_, i) => i !== index),
      },
    });
  };

  const handleSavePillar = (pillar: PhilosophyPillar, index?: number) => {
    const next =
      typeof index === 'number'
        ? siteConfig.philosophy.pillars.map((p, i) => (i === index ? pillar : p))
        : [...siteConfig.philosophy.pillars, pillar];
    persistHomeConfigUpdate({
      ...siteConfig,
      philosophy: { ...siteConfig.philosophy, pillars: next },
    });
  };

  const handleDeletePillar = (index: number) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      philosophy: {
        ...siteConfig.philosophy,
        pillars: siteConfig.philosophy.pillars.filter((_, i) => i !== index),
      },
    });
  };

  const handleSaveMetric = (metric: ProofMetric, index?: number) => {
    const next =
      typeof index === 'number'
        ? siteConfig.philosophy.metrics.map((m, i) => (i === index ? metric : m))
        : [...siteConfig.philosophy.metrics, metric];
    persistHomeConfigUpdate({
      ...siteConfig,
      philosophy: { ...siteConfig.philosophy, metrics: next },
    });
  };

  const handleDeleteMetric = (index: number) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      philosophy: {
        ...siteConfig.philosophy,
        metrics: siteConfig.philosophy.metrics.filter((_, i) => i !== index),
      },
    });
  };

  const handleDeleteSocialAccount = (accountId: string) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      socialLinks: {
        ...siteConfig.socialLinks,
        accounts: siteConfig.socialLinks.accounts.filter(
          (acc) => acc.id !== accountId
        ),
      },
    });
  };

  const handleDeleteTeamMember = (memberId: string) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      teamMembers: (siteConfig.teamMembers ?? []).filter(
        (m) => m.id !== memberId
      ),
    });
  };

  const handleAddCategory = (rawName: string): boolean => {
    if (!canManageSettings) return false;
    const trimmed = rawName.trim().slice(0, 60);
    if (!trimmed) return false;
    const exists = availableCategories.some(
      (cat) => cat.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) return false;
    const nextCategories = [...availableCategories, trimmed].slice(0, 40);
    persistHomeConfigUpdate({
      ...siteConfig,
      categories: nextCategories,
    });
    return true;
  };

  const handleDeleteCategory = (catName: string) => {
    if (!canManageSettings || availableCategories.length <= 1) return;
    const nextCategories = availableCategories.filter((cat) => cat !== catName);
    const nextSubMap = { ...(siteConfig.subcategories ?? DEFAULT_SUBCATEGORIES) };
    delete nextSubMap[catName];
    if (categoryFilter === catName) {
      setCategoryFilter('All');
      setSubcategoryFilter('All');
    }
    persistHomeConfigUpdate({
      ...siteConfig,
      categories: nextCategories,
      subcategories: nextSubMap,
    });
  };

  const handleAddSubcategory = (
    parentCategory: string,
    rawSubName: string
  ): boolean => {
    if (!canManageSettings) return false;
    const trimmed = rawSubName.trim().slice(0, 60);
    if (!trimmed) return false;
    const currentMap = { ...availableSubcategoriesMap };
    const existing = currentMap[parentCategory] ?? [];
    if (existing.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
      return false;
    }
    currentMap[parentCategory] = [...existing, trimmed].slice(0, 30);
    persistHomeConfigUpdate({
      ...siteConfig,
      subcategories: currentMap,
    });
    return true;
  };

  const handleDeleteSubcategory = (
    parentCategory: string,
    subName: string
  ) => {
    if (!canManageSettings) return;
    const currentMap = { ...availableSubcategoriesMap };
    const nextList = (currentMap[parentCategory] ?? []).filter(
      (s) => s !== subName
    );
    if (nextList.length > 0) {
      currentMap[parentCategory] = nextList;
    } else {
      delete currentMap[parentCategory];
    }
    if (categoryFilter === parentCategory && subcategoryFilter === subName) {
      setSubcategoryFilter('All');
    }
    persistHomeConfigUpdate({
      ...siteConfig,
      subcategories: currentMap,
    });
  };

  const openAccountPage = (orderNumber?: string) => {
    setIsCartOpen(false);
    if (orderNumber && orderNumber.trim()) {
      setAccountTrackingSeed(normalizeOrderTrackingId(orderNumber));
    }
    setActivePage('account');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleInspectProduct = (product: Product) => {
    setActiveProduct(product);
    setRecentlyViewedIds((prev) => {
      const next = [product.id, ...prev.filter((id) => id !== product.id)].slice(
        0,
        12
      );
      try {
        window.localStorage.setItem(
          STORAGE_KEYS.recentlyViewed,
          JSON.stringify(next)
        );
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const wishlistProducts = useMemo(
    () =>
      wishlist
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p)),
    [wishlist, products]
  );

  const recentlyViewedProducts = useMemo(
    () =>
      recentlyViewedIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p)),
    [recentlyViewedIds, products]
  );

  const resolvedSectionOrder = useMemo<HomeSectionId[]>(() => {
    return mergeHomeSectionOrder(siteConfig.homeLayout?.sectionOrder);
  }, [siteConfig.homeLayout?.sectionOrder]);

  const resolvedSectionMeta = siteConfig.homeLayout?.sectionMeta ?? {};

  const moveHomeSection = (
    sectionId: HomeSectionId,
    target: 'top' | 'middle' | 'bottom' | 'up' | 'down'
  ) => {
    const list = [...resolvedSectionOrder];
    const idx = list.indexOf(sectionId);
    if (idx < 0) return;
    list.splice(idx, 1);
    let nextIdx = idx;
    if (target === 'top') nextIdx = 0;
    else if (target === 'bottom') nextIdx = list.length;
    else if (target === 'middle') nextIdx = Math.floor(list.length / 2);
    else if (target === 'up') nextIdx = Math.max(0, idx - 1);
    else if (target === 'down') nextIdx = Math.min(list.length, idx + 1);
    list.splice(nextIdx, 0, sectionId);
    persistHomeConfigUpdate({
      ...siteConfig,
      homeLayout: {
        sectionOrder: list,
        sectionMeta: resolvedSectionMeta,
      },
    });
  };

  const setHomeSectionAlign = (sectionId: HomeSectionId, align: SectionAlign) => {
    const existing = resolvedSectionMeta[sectionId] ?? {};
    persistHomeConfigUpdate({
      ...siteConfig,
      homeLayout: {
        sectionOrder: resolvedSectionOrder,
        sectionMeta: {
          ...resolvedSectionMeta,
          [sectionId]: { ...existing, align },
        },
      },
    });
  };

  const toggleHomeSectionSplit = (sectionId: HomeSectionId) => {
    const existing = resolvedSectionMeta[sectionId] ?? {};
    persistHomeConfigUpdate({
      ...siteConfig,
      homeLayout: {
        sectionOrder: resolvedSectionOrder,
        sectionMeta: {
          ...resolvedSectionMeta,
          [sectionId]: {
            ...existing,
            reverseSplit: !existing.reverseSplit,
          },
        },
      },
    });
  };

  const handleSaveLayoutOrganizer = (nextLayout: HomeLayoutConfig) => {
    persistHomeConfigUpdate({
      ...siteConfig,
      homeLayout: nextLayout,
    });
  };

  const scrollToCatalog = (category?: CategoryFilter, subcategory?: string) => {
    setIsCartOpen(false);
    if (category) {
      setCategoryFilter(category);
      setSubcategoryFilter(
        category === 'All' ? 'All' : subcategory || 'All'
      );
      setShowSavedOnly(false);
    }
    const needSwitch = activePage !== 'home';
    if (needSwitch) {
      setActivePage('home');
    }
    window.setTimeout(
      () => {
        const el = document.getElementById('catalog');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      },
      needSwitch ? 80 : 0
    );
  };

  const scrollToPhilosophy = () => {
    const needSwitch = activePage !== 'home';
    if (needSwitch) {
      setActivePage('home');
    }
    window.setTimeout(
      () => {
        const el = document.getElementById('philosophy');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      },
      needSwitch ? 80 : 0
    );
  };

  const navigateSiteLink = (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    if (trimmed === '#account' || trimmed === '#track-order') {
      openAccountPage();
      return;
    }
    if (trimmed === '#reels' || trimmed === '#boutique-reels') {
      scrollToCatalog('All');
      return;
    }
    if (trimmed.startsWith('#category:')) {
      const cat = trimmed.slice('#category:'.length) as CategoryFilter;
      scrollToCatalog(cat);
      return;
    }
    if (trimmed === '#catalog') {
      scrollToCatalog('All');
      return;
    }
    if (trimmed === '#philosophy') {
      scrollToPhilosophy();
      return;
    }
    if (trimmed === '#top') {
      setActivePage('home');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (trimmed.startsWith('#')) {
      const needSwitch = activePage !== 'home';
      if (needSwitch) setActivePage('home');
      window.setTimeout(
        () => {
          const target = document.getElementById(trimmed.slice(1));
          if (target) target.scrollIntoView({ behavior: 'smooth' });
        },
        needSwitch ? 80 : 0
      );
      return;
    }
    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
      window.location.assign(trimmed);
      return;
    }
    const lower = trimmed.toLowerCase();
    if (lower.startsWith('mailto:') || lower.startsWith('tel:')) {
      window.location.assign(trimmed);
      return;
    }
    const safeExternalUrl = sanitizeSafeHttpUrl(trimmed);
    if (safeExternalUrl) {
      window.location.assign(safeExternalUrl);
    }
  };

  const openBagDrawer = () => {
    setDrawerInitialView('bag');
    setIsCartOpen(true);
  };

  const openOrderReceipt = () => {
    setDrawerInitialView('receipt');
    setIsCartOpen(true);
  };

  const activeHomeTheme: HomeThemeConfig = {
    ...DEFAULT_SITE_CONFIG.homeTheme!,
    ...siteConfig.homeTheme,
  };
  const headingWeightCss =
    activeHomeTheme.headingWeight === 'bold'
      ? '700'
      : activeHomeTheme.headingWeight === 'semibold'
        ? '600'
        : activeHomeTheme.headingWeight === 'medium'
          ? '500'
          : '400';

  const isDarkColorMode = colorMode === 'dark';
  const themeCssVars = {
    '--accent': siteConfig.accentColor,
    '--accent-ink': isDarkColorMode
      ? `color-mix(in srgb, ${siteConfig.accentColor} 32%, #FDA4AF 68%)`
      : siteConfig.accentColor,
    '--page-bg': isDarkColorMode ? '#070B14' : activeHomeTheme.pageBgColor,
    '--surface-bg': isDarkColorMode ? '#101829' : activeHomeTheme.surfaceColor,
    '--text-primary': isDarkColorMode ? '#F8FAFC' : activeHomeTheme.textColor,
    '--text-muted': isDarkColorMode ? '#94A3B8' : activeHomeTheme.mutedTextColor,
    '--border-subtle': isDarkColorMode ? 'rgba(148, 163, 184, 0.22)' : activeHomeTheme.borderColor,
    '--btn-bg': isDarkColorMode ? '#1C2742' : activeHomeTheme.buttonBgColor,
    '--btn-text': isDarkColorMode ? '#F8FAFC' : activeHomeTheme.buttonTextColor,
    '--heading-font': `"${activeHomeTheme.headingFont}", Georgia, serif`,
    '--body-font': `"${activeHomeTheme.bodyFont}", system-ui, -apple-system, sans-serif`,
    '--heading-weight': headingWeightCss,
    '--heading-style': activeHomeTheme.headingStyle === 'italic' ? 'italic' : 'normal',
    '--heading-transform':
      activeHomeTheme.headingStyle === 'uppercase' ? 'uppercase' : 'none',
    '--body-weight': activeHomeTheme.bodyWeight === 'medium' ? '500' : '400',
  } as CSSProperties;

  // Load optional Google Fonts dynamically only when customized away from the 2 preloaded families
  useEffect(() => {
    const OPTIONAL_FONT_FAMILIES: Record<string, string> = {
      'Playfair Display': 'Playfair+Display:ital,wght@0,500;0,600;0,700;1,500',
      Lora: 'Lora:ital,wght@0,500;0,600;0,700;1,500',
      Merriweather: 'Merriweather:wght@400;700',
      'DM Sans': 'DM+Sans:wght@400;500;600;700',
      Poppins: 'Poppins:wght@400;500;600;700',
    };
    const needed = [activeHomeTheme.headingFont, activeHomeTheme.bodyFont]
      .map((f) => OPTIONAL_FONT_FAMILIES[f])
      .filter((v): v is string => Boolean(v));
    if (needed.length === 0) return;

    const unique = Array.from(new Set(needed));
    const href = `https://fonts.googleapis.com/css2?${unique
      .map((q) => `family=${q}`)
      .join('&')}&display=swap`;
    let link = document.querySelector<HTMLLinkElement>('link[data-fgold-dynamic-fonts]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'stylesheet';
      link.setAttribute('data-fgold-dynamic-fonts', 'true');
      document.head.appendChild(link);
    }
    if (link.href !== href) {
      link.href = href;
    }
  }, [activeHomeTheme.headingFont, activeHomeTheme.bodyFont]);

  const handleCollectVoucher = (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setCollectedPromoCode(clean);
    try {
      window.localStorage.setItem(STORAGE_KEYS.collectedPromo, clean);
    } catch {
      // Ignore storage quota errors
    }
  };

  return (
    <ImagePreviewProvider>
      <div className="min-h-screen flex flex-col" style={themeCssVars}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-lg focus:bg-[#141413] focus:text-white focus:text-xs focus:font-semibold focus:shadow-lg"
        >
          Skip to main content
        </a>
      <Header
        storeName={siteConfig.storeName}
        pwaAppName={siteConfig.pwaApp?.appName || siteConfig.storeName}
        pwaLogoUrl={siteConfig.pwaApp?.logoUrl || '/app-logo.png'}
        navLabels={siteConfig.navLabels}
        headerBackgroundImage={siteConfig.headerBackgroundImage}
        headerTextTheme={siteConfig.headerTextTheme}
        colorMode={colorMode}
        onToggleColorMode={handleToggleColorMode}
        visibility={currentVisibility}
        isHomeEditMode={canEditHome}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSubmitSearch={() => scrollToCatalog()}
        cartCount={cartCount}
        onOpenCart={openBagDrawer}
        onOpenAccount={() => openAccountPage()}
        activePage={activePage}
        customerEmail={authUser?.email ?? null}
        customerPhotoUrl={customerProfile?.photoUrl || authUser?.photoURL || null}
        onNavigateCategory={scrollToCatalog}
        onScrollToDeals={() => {
          const needSwitch = activePage !== 'home';
          if (needSwitch) setActivePage('home');
          window.setTimeout(
            () => {
              const el = document.getElementById('flash-sale');
              if (el) el.scrollIntoView({ behavior: 'smooth' });
              else scrollToCatalog('All');
            },
            needSwitch ? 80 : 0
          );
        }}
        categories={availableCategories}
        activeCategory={categoryFilter}
        onEditHeaderText={() =>
          setQuickComposer({
            type: 'headerText',
            storeName: siteConfig.storeName,
            navLabels: siteConfig.navLabels,
            showHeaderSearch: currentVisibility.showHeaderSearch ?? true,
            showHeaderDealsBadge: currentVisibility.showHeaderDealsBadge ?? true,
          })
        }
        onEditHeaderBg={() =>
          setQuickComposer({
            type: 'headerBg',
            imageUrl: siteConfig.headerBackgroundImage ?? '',
            textTheme: siteConfig.headerTextTheme ?? 'dark',
          })
        }
        onToggleSearchBar={() => handleToggleVisibilityKey('showHeaderSearch')}
        onToggleDealsBadge={() =>
          handleToggleVisibilityKey('showHeaderDealsBadge')
        }
        onToggleVisibility={handleToggleVisibilityKey}
        onQuickEditField={(spec) =>
          setQuickComposer({ type: 'singleField', ...spec })
        }
      />

      {isAdmin && (
        <HomeManagerBar
          isHomeEditMode={canEditHome}
          canManageSettings={canManageSettings}
          canManageProducts={canManageProducts}
          canManageOrders={canManageOrders}
          canManageMedia={canManageMedia}
          canManagePush={canManagePush}
          canManageTeam={canManageTeam}
          onToggleEditMode={() => {
            if (!canManageSettings) return;
            setActivePage('home');
            setIsHomeEditMode((prev) => !prev);
          }}
          onAddSection={() => {
            if (!canManageSettings) return;
            setQuickComposer({ type: 'section', initialPlacement: 'features' });
          }}
          onAddBox={() => {
            if (!canManageSettings) return;
            setQuickComposer({ type: 'box', initialPlacement: 'features' });
          }}
          onAddLink={() => {
            if (!canManageSettings) return;
            setQuickComposer({ type: 'link', initialPlacement: 'quickbar' });
          }}
          onEditHeaderBg={() => {
            if (!canManageSettings) return;
            setQuickComposer({
              type: 'headerBg',
              imageUrl: siteConfig.headerBackgroundImage ?? '',
              textTheme: siteConfig.headerTextTheme ?? 'dark',
            });
          }}
          onEditTheme={() => {
            if (!canManageSettings) return;
            setQuickComposer({
              type: 'theme',
              accentColor: siteConfig.accentColor,
              homeTheme: activeHomeTheme,
            });
          }}
          onEditPwaApp={
            canManageSettings
              ? () =>
                  setQuickComposer({
                    type: 'pwaAppSettings',
                    pwaApp: {
                      ...DEFAULT_PWA_APP_CONFIG,
                      ...siteConfig.pwaApp,
                    },
                    heroInstallLogoUrl: siteConfig.hero.installCta?.customIconUrl,
                  })
              : undefined
          }
          onOpenPushManager={
            canManagePush
              ? () => {
                  setManagerTab('notifications');
                  setProductModalIntent(null);
                  setIsManagerOpen(true);
                }
              : undefined
          }
          onCustomize3D={
            canManageSettings ? () => setIs3DCustomizerOpen(true) : undefined
          }
          onCustomizeHighlightSlider={
            canManageSettings
              ? () => setIsHighlightCustomizerOpen(true)
              : undefined
          }
          onAddProduct={() => {
            if (!canManageProducts) return;
            setManagerTab('products');
            setProductModalIntent({ type: 'new' });
            setIsManagerOpen(true);
          }}
          onOpenGallery={() => {
            if (!canManageMedia) return;
            setManagerTab('gallery');
            setProductModalIntent(null);
            setIsManagerOpen(true);
          }}
          onOpenOrderTrackingManager={
            canManageOrders
              ? () => {
                  setManagerTab('orders');
                  setProductModalIntent(null);
                  setIsManagerOpen(true);
                }
              : undefined
          }
          ordersCount={orders.length}
          onOpenStoreManager={() => {
            setManagerTab(firstAllowedManagerTab);
            setProductModalIntent(null);
            setIsManagerOpen(true);
          }}
          onOpenTeamManager={
            canManageTeam
              ? () => {
                  setManagerTab('team');
                  setProductModalIntent(null);
                  setIsManagerOpen(true);
                }
              : undefined
          }
          onOpenSecuritySettings={() => setIsSecurityModalOpen(true)}
          onLockAdmin={() => void handleLockAdmin()}
          onOpenSectionManager={
            canManageSettings
              ? () =>
                  setQuickComposer({
                    type: 'sectionManager',
                    visibility: currentVisibility,
                    hero3dEnabled: activeHero3dEnabled,
                    highlightEnabled: activeHighlightEnabled,
                    philosophyVisible: siteConfig.philosophy.visible,
                  })
              : undefined
          }
          onOpenLayoutOrganizer={
            canManageSettings
              ? () =>
                  setQuickComposer({
                    type: 'layoutOrganizer',
                    homeLayout: {
                      sectionOrder: resolvedSectionOrder,
                      sectionMeta: resolvedSectionMeta,
                    },
                  })
              : undefined
          }
          hiddenSectionCount={canManageSettings ? hiddenSectionCount : 0}
          onRestoreHiddenSections={handleRestoreHiddenSections}
          saveStatus={homeSaveStatus}
          authNotice={authNotice}
          canRetrySave={canRetryConfigSave}
          onRetrySave={() => {
            if (lastFailedSiteConfigRef.current) {
              void handleSaveSiteConfig(lastFailedSiteConfigRef.current);
            }
          }}
          onRefreshSession={handleCustomerSignIn}
          onDismissNotice={() => setAuthNotice(null)}
        />
      )}

      <div
        className="storefront-canvas flex-1 flex flex-col"
        data-heading-scale={activeHomeTheme.headingScale}
      >
        <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
          {activePage === 'account' ? (
            <Suspense
              fallback={
                <div className="max-w-4xl mx-auto px-6 py-20 text-center text-sm font-medium text-slate-600">
                  Loading account...
                </div>
              }
            >
              <CustomerAccountPage
                storeName={siteConfig.storeName}
                pwaAppName={siteConfig.pwaApp?.appName || siteConfig.storeName}
                pwaLogoUrl={siteConfig.pwaApp?.logoUrl || '/app-logo.png'}
                user={authUser}
                isAdmin={isAdmin}
                adminRoleLabel={
                  adminRole === 'owner'
                    ? 'Store Owner Admin'
                    : adminRole === 'catalog_manager'
                      ? 'Catalog & Orders Admin'
                      : 'Delegated Staff Admin'
                }
                customerProfile={customerProfile}
                customerOrders={customerOrders}
                wishlistProducts={wishlistProducts}
                recentlyViewedProducts={recentlyViewedProducts}
                checkoutConfig={siteConfig.checkout}
                socialLinks={siteConfig.socialLinks}
                collectedPromoCode={collectedPromoCode}
                selectedTrackingOrderNumber={accountTrackingSeed}
                authLoading={authLoading}
                onSignInCustomer={handleCustomerSignIn}
                onSignOut={handleSignOut}
                onSaveProfile={handleSaveCustomerProfile}
                onCancelOrder={handleCancelCustomerOrder}
                onDeleteAccount={handleDeleteCustomerAccount}
                accountDeletedBanner={accountDeletedBanner}
                onBackToHome={() => {
                  setActivePage('home');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onInspectProduct={handleInspectProduct}
                onCollectVoucher={handleCollectVoucher}
                onOpenCart={openBagDrawer}
                onOpenStoreManager={
                  isAdmin
                    ? () => {
                        setManagerTab(
                          canManageOrders ? 'orders' : firstAllowedManagerTab
                        );
                        setProductModalIntent(null);
                        setIsManagerOpen(true);
                      }
                    : undefined
                }
              />
            </Suspense>
          ) : (
            <>
              <HomeQuickLinksBar
                links={siteConfig.customLinks ?? []}
                isHomeEditMode={canEditHome}
                onNavigateLink={navigateSiteLink}
                onAddLink={() =>
                  setQuickComposer({ type: 'link', initialPlacement: 'quickbar' })
                }
                onEditLink={(link) =>
                  setQuickComposer({
                    type: 'link',
                    initialPlacement: link.placement,
                    existing: link,
                  })
                }
                onDeleteLink={handleDeleteCustomLink}
              />

              {resolvedSectionOrder.map((sectionId, sectionIdx) => {
                const meta = resolvedSectionMeta[sectionId] ?? {};
                const sectionAlign = meta.align ?? 'left';
                const supportsSplitSwap =
                  sectionId === 'heroStage' || sectionId === 'philosophy';

                const heroSharedProps = {
                  storeName: siteConfig.storeName,
                  hero: siteConfig.hero,
                  socialLinks: siteConfig.socialLinks,
                  categories: availableCategories,
                  subcategoriesMap: availableSubcategoriesMap,
                  activeCategory: categoryFilter,
                  activeSubcategory: subcategoryFilter,
                  categoryCounts,
                  subcategoryCounts,
                  totalProductCount: products.length,
                  products,
                  hero3dShowcase: hero3dShowcaseDoc ?? siteConfig.hero3dShowcase,
                  highlightSlider: heroHighlightSliderDoc,
                  promoDiscountPercent: siteConfig.checkout.promoDiscountPercent,
                  freeShippingThreshold: siteConfig.checkout.freeShippingThreshold,
                  isAdmin: canManageSettings,
                  onSelectCategory: (cat: CategoryFilter, sub?: string) =>
                    scrollToCatalog(cat, sub),
                  onInspectProduct: handleInspectProduct,
                  onCustomize3D: () => setIs3DCustomizerOpen(true),
                  onCustomizeHighlightSlider: () =>
                    setIsHighlightCustomizerOpen(true),
                  onAddCategory: canManageSettings ? handleAddCategory : undefined,
                  onDeleteCategory: canManageSettings ? handleDeleteCategory : undefined,
                  onAddSubcategory: canManageSettings ? handleAddSubcategory : undefined,
                  onDeleteSubcategory: canManageSettings ? handleDeleteSubcategory : undefined,
                  customBoxes: siteConfig.customBoxes ?? [],
                  customLinks: siteConfig.customLinks ?? [],
                  visibility: currentVisibility,
                  isHomeEditMode: canEditHome,
                  alignment: sectionAlign,
                  reverseSplit: Boolean(meta.reverseSplit),
                  onExploreCatalog: () => scrollToCatalog('All'),
                  onViewBestsellers: () => scrollToCatalog('Boutique'),
                  onOpenAccount: () => openAccountPage(),
                  onScrollToVouchers: () => {
                    const el = document.getElementById('vouchers-strip');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                    else scrollToCatalog('All');
                  },
                  onNavigateLink: navigateSiteLink,
                  onEditHero: () =>
                    setQuickComposer({
                      type: 'hero',
                      eyebrow: siteConfig.hero.eyebrow,
                      headline: siteConfig.hero.headline,
                      description: siteConfig.hero.description,
                      primaryCta: siteConfig.hero.primaryCta,
                      secondaryCta: siteConfig.hero.secondaryCta,
                      imageUrl: siteConfig.hero.imageUrl,
                    }),
                  onToggleSecondaryCta: () =>
                    handleToggleVisibilityKey('showHeroSecondaryCta'),
                  onToggleGuaranteesSection: () =>
                    handleToggleVisibilityKey('showHeroGuarantees'),
                  onAddGuarantee: () => setQuickComposer({ type: 'guarantee' }),
                  onEditGuarantee: (index: number, existing: HeroGuarantee) =>
                    setQuickComposer({ type: 'guarantee', index, existing }),
                  onDeleteGuarantee: handleDeleteGuarantee,
                  onAddCustomBox: () =>
                    setQuickComposer({ type: 'box', initialPlacement: 'hero' }),
                  onEditCustomBox: (box: HomeBox) =>
                    setQuickComposer({
                      type: 'box',
                      initialPlacement: box.placement,
                      existing: box,
                    }),
                  onDeleteCustomBox: handleDeleteCustomBox,
                  onAddHeroLink: () =>
                    setQuickComposer({ type: 'link', initialPlacement: 'hero' }),
                  onEditHeroLink: (link: HomeLink) =>
                    setQuickComposer({
                      type: 'link',
                      initialPlacement: link.placement,
                      existing: link,
                    }),
                  onDeleteHeroLink: handleDeleteCustomLink,
                  onDeleteSocialAccount: handleDeleteSocialAccount,
                  onToggleHeroSection: () =>
                    handleToggleVisibilityKey('showHeroSection'),
                  onToggleHeroEyebrow: () =>
                    handleToggleVisibilityKey('showHeroEyebrow'),
                  onToggleShareCta: () =>
                    handleToggleVisibilityKey('showHeroShareCta'),
                  onEditHeroInstallIcon: () =>
                    setQuickComposer({
                      type: 'heroInstallIcon',
                      installCta: {
                        ...DEFAULT_SITE_CONFIG.hero.installCta!,
                        ...siteConfig.hero.installCta,
                      },
                      showHeroInstallCta:
                        currentVisibility.showHeroInstallCta ?? true,
                    }),
                  onToggleHeroInstallCta: () =>
                    handleToggleVisibilityKey('showHeroInstallCta'),
                  onToggleShortcutsStrip: () =>
                    handleToggleVisibilityKey('showMarketplaceShortcuts'),
                  onEditPromoCard: () =>
                    setQuickComposer({
                      type: 'promoCard',
                      promoCardEyebrow: siteConfig.hero.promoCardEyebrow ?? 'UP TO',
                      promoCardBadge: siteConfig.hero.promoCardBadge ?? '',
                      promoCardSubBadge: siteConfig.hero.promoCardSubBadge ?? 'OFF',
                      promoCardTitle: siteConfig.hero.promoCardTitle ?? 'Vouchers',
                      promoCardSubtitle: siteConfig.hero.promoCardSubtitle ?? '& Deals',
                      promoCardCta: siteConfig.hero.promoCardCta ?? 'Shop here',
                      promoCardTargetUrl:
                        siteConfig.hero.promoCardTargetUrl ?? '#vouchers-strip',
                    }),
                  onTogglePromoCard: () =>
                    persistHomeConfigUpdate({
                      ...siteConfig,
                      hero: {
                        ...siteConfig.hero,
                        showPromoCard: !(siteConfig.hero.showPromoCard ?? true),
                      },
                    }),
                  onAddShortcutTile: () =>
                    setQuickComposer({ type: 'shortcutTile' }),
                  onEditShortcutTile: (existing: MarketplaceShortcutTile) =>
                    setQuickComposer({ type: 'shortcutTile', existing }),
                  onDeleteShortcutTile: handleDeleteShortcutTile,
                  onResetShortcutTiles: handleResetShortcutTiles,
                  onToggleVisibility: handleToggleVisibilityKey,
                  onQuickEditField: (spec: QuickSingleFieldSpec) =>
                    setQuickComposer({ type: 'singleField', ...spec }),
                  onToggleHero3d: handleToggleHero3d,
                };

                let sectionNode: ReactNode = null;
                if (sectionId === 'heroStage') {
                  sectionNode = <Hero {...heroSharedProps} renderSection="heroStage" />;
                } else if (sectionId === 'trustBar') {
                  sectionNode = <Hero {...heroSharedProps} renderSection="trustBar" />;
                } else if (sectionId === 'shortcutsStrip') {
                  sectionNode = <Hero {...heroSharedProps} renderSection="shortcutsStrip" />;
                } else if (sectionId === 'highlightSlider') {
                  sectionNode = <Hero {...heroSharedProps} renderSection="highlightSlider" />;
                } else if (sectionId === 'vouchersBanner') {
                  sectionNode = (
                    <div id="vouchers-strip">
                      <MarketplaceVouchersStrip
                        storeName={siteConfig.storeName}
                        checkout={siteConfig.checkout}
                        visibility={currentVisibility}
                        collectedPromoCode={collectedPromoCode}
                        onCollectVoucher={handleCollectVoucher}
                        onShopDeals={() => scrollToCatalog('All')}
                        onNavigateLink={navigateSiteLink}
                        onOpenCart={openBagDrawer}
                        highlightSlider={heroHighlightSliderDoc}
                        isAdmin={canManageSettings}
                        isHomeEditMode={canEditHome}
                        alignment={sectionAlign}
                        onCustomizeHighlightSlider={() =>
                          setIsHighlightCustomizerOpen(true)
                        }
                        onEditVouchers={() =>
                          setQuickComposer({
                            type: 'vouchersEditor',
                            checkout: siteConfig.checkout,
                          })
                        }
                        onToggleVouchers={() =>
                          handleToggleVisibilityKey('showVouchersSection')
                        }
                        onEditCampaignBanner={() =>
                          setQuickComposer({
                            type: 'campaignBanner',
                            banner:
                              siteConfig.checkout.campaignBanner ??
                              DEFAULT_SITE_CONFIG.checkout.campaignBanner!,
                          })
                        }
                        onToggleCampaignBanner={() =>
                          handleToggleVisibilityKey('showCampaignBanner')
                        }
                        onToggleVisibility={handleToggleVisibilityKey}
                        onQuickEditField={(spec) =>
                          setQuickComposer({ type: 'singleField', ...spec })
                        }
                      />
                    </div>
                  );
                } else if (sectionId === 'flashAndChoice') {
                  sectionNode = (
                    <MarketplaceShowcaseSection
                      products={products}
                      freeShippingThreshold={siteConfig.checkout.freeShippingThreshold}
                      catalogSection={siteConfig.catalogSection}
                      visibility={currentVisibility}
                      isAdmin={canManageProducts}
                      isHomeEditMode={canEditHome}
                      alignment={sectionAlign}
                      onInspectProduct={handleInspectProduct}
                      onQuickAddToCart={(pid, vid) => handleAddToCart(pid, vid, 1)}
                      onShopMore={() => scrollToCatalog('All')}
                      onAddFirstProduct={
                        canManageProducts
                          ? () => {
                              setManagerTab('products');
                              setProductModalIntent({ type: 'new' });
                              setIsManagerOpen(true);
                            }
                          : undefined
                      }
                      onEditProduct={
                        canManageProducts
                          ? (prod) => {
                              setManagerTab('products');
                              setProductModalIntent({ type: 'edit', product: prod });
                              setIsManagerOpen(true);
                            }
                          : undefined
                      }
                      onDeleteProduct={
                        canManageProducts ? handleDeleteProduct : undefined
                      }
                      onEditFlashSaleConfig={() =>
                        setQuickComposer({
                          type: 'flashSaleConfig',
                          catalogSection: siteConfig.catalogSection,
                        })
                      }
                      onToggleFlashSale={() =>
                        handleToggleVisibilityKey('showFlashSaleSection')
                      }
                      onToggleChoiceStrip={() =>
                        handleToggleVisibilityKey('showChoiceStrip')
                      }
                      onToggleVisibility={handleToggleVisibilityKey}
                      onQuickEditField={(spec) =>
                        setQuickComposer({ type: 'singleField', ...spec })
                      }
                    />
                  );
                } else if (sectionId === 'customHeroSections') {
                  sectionNode = (
                    <CustomHomeSections
                      sections={siteConfig.customSections ?? []}
                      placement="hero"
                      isHomeEditMode={canEditHome}
                      alignment={sectionAlign}
                      onNavigateLink={navigateSiteLink}
                      onAddSection={(placement) =>
                        setQuickComposer({ type: 'section', initialPlacement: placement })
                      }
                      onEditSection={(section) =>
                        setQuickComposer({
                          type: 'section',
                          initialPlacement: section.placement,
                          existing: section,
                        })
                      }
                      onDeleteSection={handleDeleteCustomSection}
                    />
                  );
                } else if (sectionId === 'catalog') {
                  const showCatalogHeader = currentVisibility.showCatalogHeader ?? true;
                  const showCatalogToolbar = currentVisibility.showCatalogToolbar ?? true;
                  const showCardWishlistBtn = currentVisibility.showCardWishlistBtn ?? true;
                  const showCardDescription = currentVisibility.showCardDescription ?? true;
                  const showCardQuickAddBtn = currentVisibility.showCardQuickAddBtn ?? true;
                  const showCardDetailsBtn = currentVisibility.showCardDetailsBtn ?? true;

                  sectionNode = currentVisibility.showCatalog ? (
                    <section id="catalog" className="max-w-6xl mx-auto px-6 py-14 lg:py-16">
                      {showCatalogHeader && (
                        <div
                          className={`flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 ${
                            sectionAlign === 'center'
                              ? 'md:flex-col md:items-center text-center'
                              : sectionAlign === 'right'
                                ? 'md:flex-row-reverse text-right'
                                : 'text-left'
                          }`}
                        >
                          <div>
                            <div className="inline-flex items-center gap-1.5 mb-2">
                              <p className="text-xs font-medium tracking-widest uppercase text-[var(--accent)]">
                                {siteConfig.catalogSection.eyebrow}
                              </p>
                              {canEditHome && (
                                <InlineEditControls
                                  label="Catalog Eyebrow"
                                  onEdit={() =>
                                    setQuickComposer({
                                      type: 'singleField',
                                      fieldId: 'catalogEyebrow',
                                      title: 'Catalog Eyebrow',
                                      label: 'Eyebrow Text',
                                      value: siteConfig.catalogSection.eyebrow,
                                    })
                                  }
                                />
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="font-serif text-3xl sm:text-4xl font-medium text-[#141413]">
                                {siteConfig.catalogSection.heading}
                              </h2>
                              {canEditHome && (
                                <InlineEditControls
                                  label="Catalog Heading"
                                  onEdit={() =>
                                    setQuickComposer({
                                      type: 'singleField',
                                      fieldId: 'catalogHeading',
                                      title: 'Catalog Heading',
                                      label: 'Heading Text',
                                      value: siteConfig.catalogSection.heading,
                                      visibilityKey: 'showCatalogHeader',
                                      isVisible: showCatalogHeader,
                                    })
                                  }
                                  onHide={() =>
                                    handleToggleVisibilityKey('showCatalogHeader')
                                  }
                                />
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <p className="text-xs text-[#5A5A56] tabular-nums">
                              Showing {filteredProducts.length} of {products.length} items
                            </p>
                            {canEditHome && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setQuickComposer({
                                      type: 'sectionHeading',
                                      target: 'catalog',
                                      eyebrow: siteConfig.catalogSection.eyebrow,
                                      heading: siteConfig.catalogSection.heading,
                                    })
                                  }
                                  className="glass-btn-contrary-frost inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>Edit Heading</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setManagerTab('products');
                                    setProductModalIntent({ type: 'new' });
                                    setIsManagerOpen(true);
                                  }}
                                  className="glass-btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Add Product</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleVisibilityKey('showCatalog')}
                                  className="glass-btn-contrary-frost inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold !text-[var(--accent)] rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <EyeOff className="w-3.5 h-3.5" />
                                  <span>Hide Catalog</span>
                                </button>
                              </>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setManagerTab(firstAllowedManagerTab);
                                  setProductModalIntent(null);
                                  setIsManagerOpen(true);
                                }}
                                className="glass-btn-contrary-teal inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Store Manager</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {canEditHome &&
                        (!showCatalogHeader ||
                          !showCatalogToolbar ||
                          !showCardWishlistBtn ||
                          !showCardDescription ||
                          !showCardQuickAddBtn ||
                          !showCardDetailsBtn) && (
                          <div className="mb-6 flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-white/75 backdrop-blur-md border border-dashed border-slate-300">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 px-1">
                              Hidden Catalog Elements:
                            </span>
                            {!showCatalogHeader && (
                              <RestoreHiddenPill
                                label="Catalog Header"
                                onRestore={() =>
                                  handleToggleVisibilityKey('showCatalogHeader')
                                }
                              />
                            )}
                            {!showCatalogToolbar && (
                              <RestoreHiddenPill
                                label="Filter Toolbar"
                                onRestore={() =>
                                  handleToggleVisibilityKey('showCatalogToolbar')
                                }
                              />
                            )}
                            {!showCardWishlistBtn && (
                              <RestoreHiddenPill
                                label="Card Wishlist Button"
                                onRestore={() =>
                                  handleToggleVisibilityKey('showCardWishlistBtn')
                                }
                              />
                            )}
                            {!showCardDescription && (
                              <RestoreHiddenPill
                                label="Card Description"
                                onRestore={() =>
                                  handleToggleVisibilityKey('showCardDescription')
                                }
                              />
                            )}
                            {!showCardQuickAddBtn && (
                              <RestoreHiddenPill
                                label="Card Quick Add Button"
                                onRestore={() =>
                                  handleToggleVisibilityKey('showCardQuickAddBtn')
                                }
                              />
                            )}
                            {!showCardDetailsBtn && (
                              <RestoreHiddenPill
                                label="Card Details Button"
                                onRestore={() =>
                                  handleToggleVisibilityKey('showCardDetailsBtn')
                                }
                              />
                            )}
                          </div>
                        )}

                      <CustomHomeSections
                        sections={siteConfig.customSections ?? []}
                        placement="catalog"
                        isHomeEditMode={canEditHome}
                        onNavigateLink={navigateSiteLink}
                        onAddSection={(placement) =>
                          setQuickComposer({ type: 'section', initialPlacement: placement })
                        }
                        onEditSection={(section) =>
                          setQuickComposer({
                            type: 'section',
                            initialPlacement: section.placement,
                            existing: section,
                          })
                        }
                        onDeleteSection={handleDeleteCustomSection}
                      />

                      <HomeCustomBoxes
                        boxes={siteConfig.customBoxes ?? []}
                        placement="catalog"
                        isHomeEditMode={canEditHome}
                        onNavigateLink={navigateSiteLink}
                        onAddBox={() =>
                          setQuickComposer({ type: 'box', initialPlacement: 'catalog' })
                        }
                        onEditBox={(box) =>
                          setQuickComposer({
                            type: 'box',
                            initialPlacement: box.placement,
                            existing: box,
                          })
                        }
                        onDeleteBox={handleDeleteCustomBox}
                      />

                      {/* Interactive Filter, Search & Sort Toolbar */}
                      {showCatalogToolbar && (
                        <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3 mb-8 relative">
                          {canEditHome && (
                            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/50">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                                Catalog Filter & Search Toolbar
                              </span>
                              <InlineEditControls
                                label="Filter Toolbar"
                                onHide={() =>
                                  handleToggleVisibilityKey('showCatalogToolbar')
                                }
                              />
                            </div>
                          )}

                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            {/* Category Segmented Filter Tabs */}
                            <div
                              role="tablist"
                              aria-label="Filter by category"
                              className="no-scrollbar flex items-center gap-1.5 p-1.5 bg-white/55 backdrop-blur-md border border-white/75 rounded-xl overflow-x-auto"
                            >
                              {['All', ...availableCategories].map((category) => {
                                const isActive = categoryFilter === category && !showSavedOnly;
                                return (
                                  <button
                                    key={category}
                                    type="button"
                                    role="tab"
                                    aria-selected={isActive}
                                    onClick={() => {
                                      setCategoryFilter(category);
                                      setSubcategoryFilter('All');
                                      setShowSavedOnly(false);
                                    }}
                                    className={`min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                                      isActive
                                        ? 'glass-btn-primary'
                                        : 'glass-btn-contrary-frost'
                                    }`}
                                  >
                                    {category}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Search, Saved Toggle & Sort */}
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
                              <div className="relative flex-1 sm:w-64">
                                <Search
                                  className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                                  strokeWidth={1.75}
                                />
                                <input
                                  type="search"
                                  value={searchQuery}
                                  onChange={(e) => setSearchQuery(e.target.value)}
                                  placeholder="Search any department, dress, kids 1M–10Y..."
                                  aria-label="Search store catalog"
                                  className="w-full h-11 pl-10 pr-10 text-sm sm:text-xs bg-white/75 backdrop-blur-md border border-white/80 rounded-xl placeholder:text-slate-500 focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15"
                                />
                                {searchQuery && (
                                  <button
                                    type="button"
                                    onClick={() => setSearchQuery('')}
                                    aria-label="Clear search"
                                    className="w-8 h-8 rounded-md flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 hover:bg-white/70 cursor-pointer"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => setShowSavedOnly((prev) => !prev)}
                                aria-pressed={showSavedOnly}
                                className={`group h-11 px-4 inline-flex items-center gap-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                                  showSavedOnly
                                    ? 'glass-btn-contrary-teal'
                                    : 'glass-btn-contrary-frost'
                                }`}
                              >
                                <Heart
                                  key={String(showSavedOnly)}
                                  className={`w-4 h-4 transition-transform duration-200 group-hover:scale-110 ${showSavedOnly ? 'fill-white animate-heart-pop' : 'text-[var(--accent)]'}`}
                                  strokeWidth={1.75}
                                />
                                <span key={wishlist.length} className="tabular-nums animate-btn-pop">
                                  Saved ({wishlist.length})
                                </span>
                              </button>

                              <select
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value as SortOption)}
                                aria-label="Sort products"
                                className="h-11 px-3.5 text-xs font-semibold bg-white/75 backdrop-blur-md border border-white/80 rounded-xl text-slate-900 focus:outline-none focus:border-[var(--accent)] cursor-pointer"
                              >
                                <option value="featured">Sort: Featured</option>
                                <option value="price-asc">Price: Low to High</option>
                                <option value="price-desc">Price: High to Low</option>
                              </select>
                            </div>
                          </div>

                          {/* Subcategory Secondary Filter Row */}
                          {categoryFilter !== 'All' &&
                            activeCategorySubcategories.length > 0 && (
                              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <div
                                  role="tablist"
                                  aria-label={`${categoryFilter} sections`}
                                  className="no-scrollbar flex items-center gap-1.5 p-1 bg-white/55 backdrop-blur-md border border-white/75 rounded-xl overflow-x-auto"
                                >
                                  <button
                                    type="button"
                                    role="tab"
                                    aria-selected={subcategoryFilter === 'All'}
                                    onClick={() => setSubcategoryFilter('All')}
                                    className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                                      subcategoryFilter === 'All'
                                        ? 'glass-btn-contrary-navy'
                                        : 'glass-btn-contrary-frost'
                                    }`}
                                  >
                                    All {categoryFilter}
                                  </button>
                                  {activeCategorySubcategories.map((sub) => {
                                    const isSubActive = subcategoryFilter === sub;
                                    const subCount =
                                      subcategoryCounts[categoryFilter]?.[sub] ?? 0;
                                    return (
                                      <button
                                        key={`${categoryFilter}-${sub}`}
                                        type="button"
                                        role="tab"
                                        aria-selected={isSubActive}
                                        onClick={() => setSubcategoryFilter(sub)}
                                        className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                                          isSubActive
                                            ? 'glass-btn-contrary-navy'
                                            : 'glass-btn-contrary-frost'
                                        }`}
                                      >
                                        {sub}{' '}
                                        <span
                                          className={`text-[11px] tabular-nums ${
                                            isSubActive ? 'text-white/80' : 'text-slate-500'
                                          }`}
                                        >
                                          ({subCount})
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>

                                {isKidsCategory(categoryFilter) && (
                                  <p className="text-xs text-slate-600 whitespace-nowrap">
                                    Kids Collection <span aria-hidden="true">·</span> 1 Month to 10 Years
                                  </p>
                                )}
                              </div>
                            )}
                        </div>
                      )}

                      {/* 3-Column Product Grid */}
                      {products.length === 0 ? (
                        <div className="glass-surface py-16 px-6 text-center rounded-2xl">
                          <p className="font-serif text-2xl text-[#141413] mb-1">
                            No products published yet
                          </p>
                          <p className="text-sm text-[#5A5A56] mb-5">
                            {canManageProducts
                              ? 'Add your own products with photos, videos, variants, and PKR pricing.'
                              : 'New collections and products are being added soon.'}
                          </p>
                          {canManageProducts && (
                            <button
                              type="button"
                              onClick={() => {
                                setManagerTab('products');
                                setProductModalIntent({ type: 'new' });
                                setIsManagerOpen(true);
                              }}
                              className="glass-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-xl cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add Your First Product</span>
                            </button>
                          )}
                        </div>
                      ) : filteredProducts.length === 0 ? (
                        <div className="glass-surface py-16 text-center rounded-2xl">
                          <p className="font-serif text-2xl text-[#141413] mb-1">
                            No items match your filter
                          </p>
                          <p className="text-sm text-[#5A5A56] mb-5">
                            Clear your search or switch back to view the full collection.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setCategoryFilter('All');
                              setSubcategoryFilter('All');
                              setSearchQuery('');
                              setShowSavedOnly(false);
                            }}
                            className="glass-btn-primary min-h-[44px] px-5 py-2.5 text-xs font-semibold rounded-xl cursor-pointer"
                          >
                            Reset Filters
                          </button>
                        </div>
                      ) : (
                        <div className="catalog-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                          {filteredProducts.map((product) => {
                            const activeVariantId =
                              selectedVariants[product.id] ||
                              product.variants?.[0]?.id ||
                              'default';
                            const inBagQuantity =
                              cartItems.find(
                                (item) =>
                                  item.productId === product.id &&
                                  item.variantId === activeVariantId
                              )?.quantity ?? 0;

                            return (
                              <ProductCard
                                key={product.id}
                                product={product}
                                selectedVariantId={activeVariantId}
                                inBagQuantity={inBagQuantity}
                                onSelectVariant={handleSelectVariant}
                                onAddToCart={(pid, vid) => handleAddToCart(pid, vid, 1)}
                                onOpenDetail={handleInspectProduct}
                                isWishlisted={wishlist.includes(product.id)}
                                onToggleWishlist={handleToggleWishlist}
                                isHomeEditMode={canEditHome}
                                visibility={currentVisibility}
                                onToggleVisibility={handleToggleVisibilityKey}
                                onQuickEditProduct={
                                  canManageProducts
                                    ? (prod) => {
                                        setManagerTab('products');
                                        setProductModalIntent({
                                          type: 'edit',
                                          product: prod,
                                        });
                                        setIsManagerOpen(true);
                                      }
                                    : undefined
                                }
                                onQuickDeleteProduct={
                                  canManageProducts
                                    ? handleDeleteProduct
                                    : undefined
                                }
                              />
                            );
                          })}
                        </div>
                      )}
                    </section>
                  ) : null;
                } else if (sectionId === 'featuresSection') {
                  sectionNode = (
                    <>
                      <HomeCustomBoxes
                        boxes={siteConfig.customBoxes ?? []}
                        placement="features"
                        sectionEyebrow={
                          siteConfig.featuresSection?.eyebrow ||
                          'Curated Features & Services'
                        }
                        sectionHeading={
                          siteConfig.featuresSection?.heading ||
                          'Store Highlights & Links'
                        }
                        isHomeEditMode={canEditHome}
                        alignment={sectionAlign}
                        onNavigateLink={navigateSiteLink}
                        onAddBox={() =>
                          setQuickComposer({
                            type: 'box',
                            initialPlacement: 'features',
                          })
                        }
                        onEditBox={(box) =>
                          setQuickComposer({
                            type: 'box',
                            initialPlacement: box.placement,
                            existing: box,
                          })
                        }
                        onDeleteBox={handleDeleteCustomBox}
                        onEditSectionHeading={() =>
                          setQuickComposer({
                            type: 'sectionHeading',
                            target: 'features',
                            eyebrow:
                              siteConfig.featuresSection?.eyebrow ||
                              'Curated Features & Services',
                            heading:
                              siteConfig.featuresSection?.heading ||
                              'Store Highlights & Links',
                          })
                        }
                      />

                      <CustomHomeSections
                        sections={siteConfig.customSections ?? []}
                        placement="features"
                        isHomeEditMode={canEditHome}
                        alignment={sectionAlign}
                        onNavigateLink={navigateSiteLink}
                        onAddSection={(placement) =>
                          setQuickComposer({
                            type: 'section',
                            initialPlacement: placement,
                          })
                        }
                        onEditSection={(section) =>
                          setQuickComposer({
                            type: 'section',
                            initialPlacement: section.placement,
                            existing: section,
                          })
                        }
                        onDeleteSection={handleDeleteCustomSection}
                      />
                    </>
                  );
                } else if (sectionId === 'philosophy') {
                  sectionNode = (
                    <PhilosophySection
                      storeName={siteConfig.storeName}
                      philosophy={siteConfig.philosophy}
                      visibility={currentVisibility}
                      isHomeEditMode={canEditHome}
                      alignment={sectionAlign}
                      reverseSplit={Boolean(meta.reverseSplit)}
                      onEditHeader={() =>
                        setQuickComposer({
                          type: 'philosophyHeader',
                          eyebrow: siteConfig.philosophy.eyebrow,
                          heading: siteConfig.philosophy.heading,
                          imageUrl: siteConfig.philosophy.imageUrl,
                        })
                      }
                      onHideSection={() =>
                        persistHomeConfigUpdate({
                          ...siteConfig,
                          philosophy: { ...siteConfig.philosophy, visible: false },
                        })
                      }
                      onAddPillar={() => setQuickComposer({ type: 'pillar' })}
                      onEditPillar={(index, existing) =>
                        setQuickComposer({ type: 'pillar', index, existing })
                      }
                      onDeletePillar={handleDeletePillar}
                      onAddMetric={() => setQuickComposer({ type: 'metric' })}
                      onEditMetric={(index, existing) =>
                        setQuickComposer({ type: 'metric', index, existing })
                      }
                      onDeleteMetric={handleDeleteMetric}
                      onToggleVisibility={handleToggleVisibilityKey}
                      onQuickEditField={(spec) =>
                        setQuickComposer({ type: 'singleField', ...spec })
                      }
                    />
                  );
                }

                return (
                  <div key={sectionId}>
                    {canEditHome && (
                      <SectionPositionBar
                        sectionId={sectionId}
                        label={HOME_SECTION_LABELS[sectionId]}
                        positionIndex={sectionIdx}
                        totalCount={resolvedSectionOrder.length}
                        align={sectionAlign}
                        reverseSplit={Boolean(meta.reverseSplit)}
                        supportsSplitSwap={supportsSplitSwap}
                        onMove={moveHomeSection}
                        onChangeAlign={setHomeSectionAlign}
                        onToggleSplit={
                          supportsSplitSwap ? toggleHomeSectionSplit : undefined
                        }
                      />
                    )}
                    {sectionNode}
                  </div>
                );
              })}
            </>
          )}
        </main>

        <Footer
          storeName={siteConfig.storeName}
          heroHeadline={siteConfig.hero.headline}
          footerTagline={siteConfig.footerTagline}
          socialLinks={siteConfig.socialLinks}
          catalogSection={siteConfig.catalogSection}
          seo={siteConfig.seo}
          teamMembers={siteConfig.teamMembers}
          categories={availableCategories}
          customLinks={siteConfig.customLinks ?? []}
          visibility={currentVisibility}
          isHomeEditMode={canEditHome}
          onNavigateCategory={scrollToCatalog}
          onNavigateLink={navigateSiteLink}
          latestOrder={latestOrder}
          onViewOrderReceipt={openOrderReceipt}
          onOpenAccount={() => openAccountPage()}
          isAdmin={isAdmin}
          canManageSettings={canManageSettings}
          canManageSeoAndSocial={canManageSeoAndSocial}
          userEmail={authUser?.email ?? null}
          authNotice={authNotice}
          onSignOut={handleSignOut}
          onOpenCatalogManager={() => {
            if (!isAdmin) return;
            setManagerTab(firstAllowedManagerTab);
            setProductModalIntent(null);
            setIsManagerOpen(true);
          }}
          onOpenSocialManager={() => {
            if (!canManageSeoAndSocial) return;
            setManagerTab('social');
            setProductModalIntent(null);
            setIsManagerOpen(true);
          }}
          onOpenSeoMembersManager={() => {
            if (!canManageSeoAndSocial) return;
            setManagerTab('seo-members');
            setProductModalIntent(null);
            setIsManagerOpen(true);
          }}
          onAddFooterLink={() =>
            setQuickComposer({ type: 'link', initialPlacement: 'footer' })
          }
          onEditFooterLink={(link) =>
            setQuickComposer({
              type: 'link',
              initialPlacement: link.placement,
              existing: link,
            })
          }
          onDeleteFooterLink={handleDeleteCustomLink}
          onDeleteSocialAccount={handleDeleteSocialAccount}
          onDeleteTeamMember={handleDeleteTeamMember}
          onToggleTeamMembersBox={() =>
            handleToggleVisibilityKey('showTeamMembers')
          }
          onToggleSeoBox={() => handleToggleVisibilityKey('showSeoCard')}
          onEditFooterConfig={() =>
            setQuickComposer({
              type: 'footerConfig',
              storeName: siteConfig.storeName,
              footerTagline: siteConfig.footerTagline,
              newsletterEyebrow:
                siteConfig.catalogSection.newsletterEyebrow ?? 'Newsletter',
              newsletterHeading:
                siteConfig.catalogSection.newsletterHeading ??
                'Receive seasonal releases & private collection notes',
              newsletterDescription:
                siteConfig.catalogSection.newsletterDescription ?? '',
              newsletterButtonLabel:
                siteConfig.catalogSection.newsletterButtonLabel ?? 'Subscribe',
              showFooterNewsletter: currentVisibility.showFooterNewsletter ?? true,
              showBottomNavBar: currentVisibility.showBottomNavBar ?? true,
            })
          }
          onToggleFooterNewsletter={() =>
            handleToggleVisibilityKey('showFooterNewsletter')
          }
          onSubscribeNewsletter={handleSubscribeNewsletter}
          onToggleVisibility={handleToggleVisibilityKey}
          onQuickEditField={(spec) =>
            setQuickComposer({ type: 'singleField', ...spec })
          }
        />
      </div>

      <Suspense fallback={null}>
        {activeProduct && (
          <ProductDetailModal
            product={activeProduct}
            allProducts={products}
            selectedVariantId={
              selectedVariants[activeProduct.id] ||
              activeProduct.variants?.[0]?.id ||
              'default'
            }
            socialLinks={siteConfig.socialLinks}
            onSelectVariant={handleSelectVariant}
            onSelectProduct={handleInspectProduct}
            onAddToCart={handleAddToCart}
            onClose={() => setActiveProduct(null)}
            isWishlisted={wishlist.includes(activeProduct.id)}
            onToggleWishlist={handleToggleWishlist}
          />
        )}

        {isCartOpen && (
          <CartDrawer
            isOpen={isCartOpen}
            onClose={() => setIsCartOpen(false)}
            cartItems={cartItems}
            products={products}
            storeName={siteConfig.storeName}
            storeOriginCity={siteConfig.seo?.city || 'Lahore'}
            storeWhatsappNumber={siteConfig.socialLinks.whatsappNumber}
            checkoutConfig={siteConfig.checkout}
            collectedPromoCode={collectedPromoCode}
            onUpdateQuantity={handleUpdateQuantity}
            onChangeVariant={handleChangeVariant}
            onRemoveItem={handleRemoveCartItem}
            onRemoveItems={handleRemoveCartItems}
            onClearCart={() => setCartItems([])}
            latestOrder={latestOrder}
            customerProfile={customerProfile}
            signedInEmail={authUser?.email ?? null}
            isSignedInCustomer={Boolean(authUser)}
            onCancelOrder={handleCancelCustomerOrder}
            onOrderConfirmed={handleOrderConfirmed}
            onOpenAccount={(orderNumber) => {
              setIsCartOpen(false);
              openAccountPage(orderNumber);
            }}
            onBrowseCategory={(cat) => {
              setIsCartOpen(false);
              scrollToCatalog(cat);
            }}
            hasBottomNavBar={currentVisibility.showBottomNavBar ?? true}
            initialView={drawerInitialView}
          />
        )}
      </Suspense>

      {(currentVisibility.showBottomNavBar ?? true) && (
        <BottomAppBar
          cartCount={cartCount}
          whatsappNumber={siteConfig.socialLinks.whatsappNumber}
          whatsappMessage={siteConfig.socialLinks.whatsappMessage}
          activePage={activePage}
          isCartOpen={isCartOpen}
          colorMode={colorMode}
          customerPhotoUrl={customerProfile?.photoUrl || authUser?.photoURL || null}
          onScrollHome={() => {
            setIsCartOpen(false);
            setActivePage('home');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          categories={availableCategories}
          activeCategory={categoryFilter}
          onSelectDepartment={(cat) => scrollToCatalog(cat as CategoryFilter)}
          onOpenCart={openBagDrawer}
          onOpenAccount={() => openAccountPage()}
          onScrollToNewsletter={() => {
            setIsCartOpen(false);
            const needSwitch = activePage !== 'home';
            if (needSwitch) setActivePage('home');
            window.setTimeout(
              () => {
                const el = document.getElementById('footer-concierge');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              },
              needSwitch ? 80 : 0
            );
          }}
        />
      )}

      <OfflineIndicator />

      <Suspense fallback={null}>
        {isAdmin && isManagerOpen && (
          <CatalogManagerModal
            isOpen={isManagerOpen}
            onClose={() => {
              setIsManagerOpen(false);
              setProductModalIntent(null);
            }}
            products={products}
            categories={availableCategories}
            subcategoriesMap={availableSubcategoriesMap}
            onAddCategory={canManageSettings ? handleAddCategory : undefined}
            onAddSubcategory={canManageSettings ? handleAddSubcategory : undefined}
            onSaveProduct={handleSaveProduct}
            onDeleteProduct={handleDeleteProduct}
            siteConfig={siteConfig}
            onSaveSiteConfig={handleSaveSiteConfig}
            onResetSiteConfig={handleResetSiteConfig}
            orders={orders}
            trackingRecords={trackingRecords}
            onPublishOrderTracking={handlePublishOrderTracking}
            onCreateManualOrder={handleCreateManualOrder}
            subscribers={subscribers}
            onResetSampleOrders={handleResetSampleOrders}
            onClearOrders={handleClearOrders}
            onDeleteSubscriber={handleDeleteSubscriber}
            mediaAssets={mediaAssets}
            onAddMediaAssets={handleAddMediaAssets}
            onUpdateMediaAsset={handleUpdateMediaAsset}
            onDeleteMediaAssets={handleDeleteMediaAssets}
            initialTab={managerTab}
            initialProductIntent={productModalIntent}
            canManageSettings={canManageSettings}
            adminPermissions={adminPermissions}
            currentUser={authUser}
            onOpenSecuritySettings={() => setIsSecurityModalOpen(true)}
            onPreviewInstallLink={() => {
              setIsManagerOpen(false);
              setIsExpressInstallOpen(true);
            }}
          />
        )}

        {canManageSettings && quickComposer && (
          <HomeQuickComposerModal
            composer={quickComposer}
            categories={availableCategories}
            storeName={siteConfig.storeName}
            onClose={() => setQuickComposer(null)}
            onSaveBox={handleSaveCustomBox}
            onSaveLink={handleSaveCustomLink}
            onSaveGuarantee={handleSaveGuarantee}
            onSavePillar={handleSavePillar}
            onSaveMetric={handleSaveMetric}
            onSaveHeroCopy={(patch) =>
              persistHomeConfigUpdate({
                ...siteConfig,
                hero: { ...siteConfig.hero, ...patch },
              })
            }
            onSaveHeaderBg={handleSaveHeaderBg}
            onSaveCustomSection={handleSaveCustomSection}
            onSaveTheme={handleSaveTheme}
            onSaveSectionHeading={handleSaveSectionHeading}
            onSaveHeaderText={handleSaveHeaderText}
            onSavePromoCard={handleSavePromoCard}
            onSaveShortcutTile={handleSaveShortcutTile}
            onSaveVouchers={handleSaveVouchers}
            onSaveCampaignBanner={handleSaveCampaignBanner}
            onSaveFlashSaleConfig={handleSaveFlashSaleConfig}
            onSavePhilosophyHeader={handleSavePhilosophyHeader}
            onSaveFooterConfig={handleSaveFooterConfig}
            onSaveSectionManager={handleSaveSectionManager}
            onSaveLayoutOrganizer={handleSaveLayoutOrganizer}
            onSaveHeroInstallIcon={handleSaveHeroInstallIcon}
            onSavePwaAppSettings={handleSavePwaAppSettings}
            onSaveSingleField={handleSaveSingleField}
          />
        )}

        {canManageSettings && is3DCustomizerOpen && (
          <Hero3DCustomizerModal
            isOpen={is3DCustomizerOpen}
            initialConfig={hero3dShowcaseDoc ?? siteConfig.hero3dShowcase}
            products={products}
            categories={availableCategories}
            subcategoriesMap={availableSubcategoriesMap}
            mediaAssets={mediaAssets}
            onAddMediaAssets={handleAddMediaAssets}
            onClose={() => setIs3DCustomizerOpen(false)}
            onSave={(nextShowcase: Hero3DShowcaseConfig) => {
              void handleSaveHero3DShowcase(nextShowcase);
            }}
          />
        )}

        {canManageSettings && isHighlightCustomizerOpen && (
          <HighlightSliderCustomizerModal
            isOpen={isHighlightCustomizerOpen}
            initialConfig={heroHighlightSliderDoc}
            products={products}
            categories={availableCategories}
            mediaAssets={mediaAssets}
            onAddMediaAssets={handleAddMediaAssets}
            onClose={() => setIsHighlightCustomizerOpen(false)}
            onSave={handleSaveHeroHighlightSlider}
          />
        )}

        {isAdminIdentity && (!isAdminUnlocked || isSecurityModalOpen) && (
          <AdminSecurityGateModal
            isOpen={!isAdminUnlocked || isSecurityModalOpen}
            user={authUser}
            adminRole={adminRole}
            isUnlocked={isAdminUnlocked}
            onUnlocked={() => {
              setIsAdminUnlocked(true);
              setIsSecurityModalOpen(false);
            }}
            onLocked={() => {
              setIsAdminUnlocked(false);
              setIsSecurityModalOpen(false);
              setIsManagerOpen(false);
              setIsHomeEditMode(false);
            }}
            onSignOut={handleSignOut}
            onCloseManage={
              isAdminUnlocked ? () => setIsSecurityModalOpen(false) : undefined
            }
            onOpenTeamManager={
              canManageTeam
                ? () => {
                    setIsSecurityModalOpen(false);
                    setManagerTab('team');
                    setProductModalIntent(null);
                    setIsManagerOpen(true);
                  }
                : undefined
            }
          />
        )}
      </Suspense>
      {latestBroadcast && (
        <div
          role="status"
          className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-50 bg-white border border-[var(--accent)]/35 rounded-xl shadow-xl p-3.5 flex items-start gap-3"
        >
          <span className="w-9 h-9 rounded-lg bg-[#FDF5F6] text-[var(--accent)] flex items-center justify-center shrink-0">
            <BellRing className="w-4 h-4" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-bold text-[#141413] truncate">
              {latestBroadcast.title}
            </p>
            <p className="text-xs text-[#5A5A56] leading-snug line-clamp-3">
              {latestBroadcast.body}
            </p>
            {latestBroadcast.url && latestBroadcast.url !== '/' && (
              <button
                type="button"
                onClick={() => {
                  try {
                    window.localStorage.setItem(
                      'fgold_last_seen_push_id',
                      latestBroadcast.id
                    );
                  } catch {
                    // ignore storage errors
                  }
                  const target = latestBroadcast.url;
                  setLatestBroadcast(null);
                  navigateSiteLink(target.replace(/^\/+/, ''));
                }}
                className="text-[11px] font-bold text-[var(--accent)] hover:underline cursor-pointer"
              >
                Open Update →
              </button>
            )}
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => {
              try {
                window.localStorage.setItem(
                  'fgold_last_seen_push_id',
                  latestBroadcast.id
                );
              } catch {
                // ignore storage errors
              }
              setLatestBroadcast(null);
            }}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5A5A56] hover:text-[#141413] hover:bg-[#F5F3EE] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {(isStandalonePwa() || detectDevicePlatform() !== 'desktop') &&
        !standalonePushDismissed &&
        isPushSupported() &&
        getNotificationPermission() === 'default' &&
        !isExpressInstallOpen && (
          <div className="fixed bottom-16 sm:bottom-20 right-4 left-4 sm:left-auto sm:w-80 z-40 bg-[#141413] text-white rounded-xl shadow-xl p-3 flex items-center justify-between gap-2.5 border border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing className="w-4 h-4 text-[#FCE39D] shrink-0" />
              <span className="text-xs font-medium truncate">
                Get {siteConfig.pwaApp?.appName || siteConfig.storeName} alerts in notification bar?
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void subscribeDeviceToPush(true).finally(() => {
                    try {
                      window.localStorage.setItem(
                        'fgold_push_prompt_dismissed_at',
                        String(Date.now())
                      );
                    } catch {
                      // ignore storage error
                    }
                    setStandalonePushDismissed(true);
                  });
                }}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-bold cursor-pointer"
              >
                Allow
              </button>
              <button
                type="button"
                aria-label="Dismiss notification prompt"
                onClick={() => {
                  try {
                    window.localStorage.setItem(
                      'fgold_push_prompt_dismissed_at',
                      String(Date.now())
                    );
                  } catch {
                    // ignore storage error
                  }
                  setStandalonePushDismissed(true);
                }}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-white/75 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

      <Suspense fallback={null}>
        {isExpressInstallOpen && (
          <ExpressInstallModal
            isOpen={isExpressInstallOpen}
            storeName={siteConfig.pwaApp?.appName || siteConfig.storeName}
            appLogoUrl={siteConfig.pwaApp?.logoUrl || '/app-logo.png'}
            onClose={() => {
              setIsExpressInstallOpen(false);
              try {
                const url = new URL(window.location.href);
                let changed = false;
                if (url.searchParams.has('install')) {
                  url.searchParams.delete('install');
                  changed = true;
                }
                const cleanPath = url.pathname.replace(/\/+$/, '').toLowerCase();
                if (
                  cleanPath === '/install' ||
                  cleanPath === '/app' ||
                  cleanPath === '/fgold-app' ||
                  cleanPath === '/fgoldapp'
                ) {
                  url.pathname = '/';
                  changed = true;
                }
                if (changed) {
                  window.history.replaceState({}, '', url.pathname + url.search + url.hash);
                }
              } catch {
                // ignore history update failure
              }
            }}
          />
        )}
      </Suspense>
      </div>
    </ImagePreviewProvider>
  );
}
