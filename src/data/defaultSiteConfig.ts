import {
  DEFAULT_CATEGORIES,
  DEFAULT_SUBCATEGORIES,
  HeroInstallCtaConfig,
  HomeSectionId,
  PwaAppConfig,
  SiteConfig,
} from '../types';
import { EDITORIAL_LAB_IMAGE_URL, HERO_IMAGE_URL } from './products';

export const DEFAULT_PWA_APP_CONFIG: PwaAppConfig = {
  appName: 'F. Gold & Fashion',
  shortName: 'F. Gold',
  logoUrl: '/app-logo.png',
  themeColor: '#6D2932',
  backgroundColor: '#FFFFFF',
};

export const DEFAULT_HERO_INSTALL_CTA: HeroInstallCtaConfig = {
  label: 'Install App',
  sublabel: '',
  badgeText: '',
  showLabel: true,
  hideWhenInstalled: false,
  iconName: 'smartphone',
  customIconUrl: '/app-logo.png',
  placement: 'cta-row',
  shape: 'pill',
  size: 'md',
  bgColor: '#6D2932',
  textColor: '#FFFFFF',
  borderColor: '#6D2932',
};

export const DEFAULT_HOME_SECTION_ORDER: HomeSectionId[] = [
  'heroStage',
  'trustBar',
  'shortcutsStrip',
  'highlightSlider',
  'vouchersBanner',
  'flashAndChoice',
  'customHeroSections',
  'catalog',
  'featuresSection',
  'philosophy',
];

export function mergeHomeSectionOrder(rawOrder?: unknown[]): HomeSectionId[] {
  const incoming = Array.isArray(rawOrder) ? rawOrder : [];
  const seen = new Set<HomeSectionId>();
  const ordered: HomeSectionId[] = [];

  for (const id of incoming) {
    if (
      typeof id === 'string' &&
      DEFAULT_HOME_SECTION_ORDER.includes(id as HomeSectionId) &&
      !seen.has(id as HomeSectionId)
    ) {
      seen.add(id as HomeSectionId);
      ordered.push(id as HomeSectionId);
    }
  }

  for (let defIdx = 0; defIdx < DEFAULT_HOME_SECTION_ORDER.length; defIdx++) {
    const defId = DEFAULT_HOME_SECTION_ORDER[defIdx];
    if (seen.has(defId)) continue;
    seen.add(defId);

    // Insert right after the nearest earlier default neighbor that already exists in ordered
    let inserted = false;
    for (let prevIdx = defIdx - 1; prevIdx >= 0; prevIdx--) {
      const prevId = DEFAULT_HOME_SECTION_ORDER[prevIdx];
      const pos = ordered.indexOf(prevId);
      if (pos >= 0) {
        ordered.splice(pos + 1, 0, defId);
        inserted = true;
        break;
      }
    }
    if (!inserted) {
      ordered.unshift(defId);
    }
  }

  return ordered;
}

export const HOME_SECTION_LABELS: Record<HomeSectionId, string> = {
  heroStage: 'Hero Banner & 3D Podium Showcase',
  trustBar: 'Trust & Guarantees Utility Bar',
  shortcutsStrip: 'Quick Promo Card & Category Shortcuts',
  highlightSlider: 'Highlight Slider & Hero Feature Boxes',
  boutiqueReels: 'Boutique Video Reels Showcase',
  vouchersBanner: 'Collect Vouchers & Campaign Banner',
  flashAndChoice: 'Flash Sale & Curated Choice Strip',
  customHeroSections: 'Custom Homepage Sections',
  catalog: 'Main Product Catalog & Department Filter',
  featuresSection: 'Store Features & Highlights Section',
  philosophy: 'Brand Story & Standards (Philosophy)',
};

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  storeName: 'F. Gold & Fashion',
  footerTagline:
    'All-department lifestyle store — boutique party wear & bridal dresses, men’s & women’s artificial jewellery, short & long western dresses, eastern wear, and kids garments (1 month to 10 years).',
  accentColor: '#BE185D',
  headerBackgroundImage: '',
  headerTextTheme: 'dark',
  navLabels: {
    shopAll: 'Shop All',
    skincare: 'Boutique',
    color: 'Jewellery',
    ingredients: 'Our Store',
    searchPlaceholder: 'Search dresses, jewellery, kids...',
    searchButtonLabel: 'Search',
    trackOrderLabel: 'Account',
    dealsBadgeTop: 'FLASH',
    dealsBadgeBottom: 'DEALS',
    bagLabel: 'Bag',
  },
  categories: [...DEFAULT_CATEGORIES],
  subcategories: { ...DEFAULT_SUBCATEGORIES },
  hero: {
    eyebrow: 'All-Department Boutique & Lifestyle Store',
    headline: 'Curated style across every department, crafted for everyday elegance.',
    description:
      'Explore boutique party wear & bridal dresses, short & long western wear, baby girl & boy garments (1 month to 10 years), men’s & women’s artificial jewellery, eastern wear, fragrance, and cosmetics.',
    primaryCta: 'Explore All Departments',
    secondaryCta: 'Shop Boutique',
    imageUrl: HERO_IMAGE_URL,
    promoCardEyebrow: 'UP TO',
    promoCardBadge: '',
    promoCardSubBadge: 'OFF',
    promoCardTitle: 'Vouchers',
    promoCardSubtitle: '& Deals',
    promoCardCta: 'Shop here',
    promoCardTargetUrl: '#vouchers-strip',
    showPromoCard: true,
    installCta: { ...DEFAULT_HERO_INSTALL_CTA },
    guarantees: [
      {
        title: 'All Store Departments',
        subtitle: 'Boutique, jewellery, apparel, kids (1M–10Y) & beauty',
      },
      {
        title: 'Curated Quality',
        subtitle: 'Hand-picked fabrics, finishes & formulations',
      },
      {
        title: 'Nationwide PKR',
        subtitle: 'Cash on Delivery, JazzCash, Easypaisa & Cards',
      },
      {
        title: 'Complimentary Shipping',
        subtitle: 'Free courier delivery on orders Rs. 15,000+',
      },
    ],
  },
  catalogSection: {
    eyebrow: 'All Store Departments',
    heading: 'Shop Across Every Category',
    flashSaleTitle: 'Flash Sale',
    flashSaleBadge: 'Top Picks',
    flashSaleCtaLabel: 'Shop More',
    flashSaleProductIds: [],
    choiceBadge: 'CHOICE',
    choiceHeading: 'Curated Picks',
    choiceFreeDeliveryText: '',
    choiceCtaLabel: 'Shop Now | All Departments',
    choiceProductIds: [],
    newsletterEyebrow: 'Newsletter',
    newsletterHeading: 'Receive seasonal releases & private collection notes',
    newsletterDescription: '',
    newsletterButtonLabel: 'Subscribe',
  },
  featuresSection: {
    eyebrow: 'Curated Features & Services',
    heading: 'Store Highlights & Links',
  },
  philosophy: {
    visible: true,
    eyebrow: 'Our Store Standards',
    heading: 'Thoughtful curation across fashion, jewellery, family wear, and personal care.',
    imageUrl: EDITORIAL_LAB_IMAGE_URL,
    pillars: [
      {
        title: '01. Multi-Department Curation',
        description:
          'Every department — from boutique bridal & party wear and men’s & women’s jewellery to western, eastern, and kids garments (1 month to 10 years) — is selected for lasting craftsmanship.',
      },
      {
        title: '02. Transparent Materials & Sizing',
        description:
          'Clear fabric compositions, metal plating notes, age-accurate kids sizing (1M–10Y), and verified ingredient lists on every product page.',
      },
      {
        title: '03. Tailored Service & Delivery',
        description:
          'Direct WhatsApp order support, careful gift-ready packaging, and fast nationwide courier dispatch across Pakistan.',
      },
    ],
    metrics: [
      { value: '8+', label: 'Store departments' },
      { value: '1M–10Y', label: 'Kids garments sizing' },
      { value: '48 hrs', label: 'Nationwide dispatch' },
    ],
  },
  checkout: {
    freeShippingThreshold: 15000,
    standardShippingFee: 350,
    easypaisaNumber: '03261999102',
    easypaisaAccountTitle: 'F. Gold & Fashion',
    promoCode: 'FGOLD10',
    promoDiscountPercent: 10,
    coupons: [],
    cityShippingRates: [],
    vouchersHeading: 'Collect Vouchers & Save More',
    vouchersMoreLabel: 'More Vouchers',
    vouchersCtaLabel: 'Collect All',
    vouchersCollectedLabel: 'Collected · Apply in Bag',
    voucherLeftSubtitle: 'Voucher Max',
    voucherRightSubtitle: '',
    campaignBanner: {
      eyebrow: '',
      heading: 'SEASONAL GRAND SALE',
      subtitle: 'Boutique · Jewellery · Kids (1M–10Y) · Beauty',
      ribbonText: '',
      ctaLabel: 'Shop Campaign',
      ctaUrl: '#catalog',
      leftImageUrl: '/src/assets/images/product_bridal_dress_1795171611227.jpg',
      rightImageUrl: '/src/assets/images/product_artificial_jewellery_1795093182654.jpg',
      bgColor: '#881337',
    },
  },
  socialLinks: {
    whatsappNumber: '',
    whatsappMessage: 'Assalam-o-Alaikum, I would like to inquire about f. Gold & fashion.',
    showOnProductPage: true,
    googleReviewUrl: '',
    accounts: [],
  },
  seo: {
    metaTitle: 'f. Gold & fashion (fgoldfashion.ai) — Boutique, Jewellery & Lifestyle Store',
    metaDescription:
      'Shop f. Gold & fashion (fgoldfashion.ai) in PKR: boutique bridal & party wear, men’s & women’s artificial jewellery, short & long western dresses, kids garments, fragrance & cosmetics.',
    keywords:
      'fgoldfashion.ai, fgoldfashion, f. Gold & fashion, department store Pakistan, party wear dresses, bridal dresses, short dresses, long dresses, baby girl dresses, baby boy dresses, kids garments, mens artificial jewellery, womens artificial jewellery PKR',
    canonicalUrl: '',
    city: 'Lahore',
    country: 'Pakistan',
    allowIndexing: true,
  },
  teamMembers: [
    {
      id: 'member-director',
      name: 'f. Gold & fashion Management',
      role: 'Founder & Store Director',
      specialty: 'All-Department Curation, Boutique & Customer Care',
    },
  ],
  customBoxes: [],
  customLinks: [],
  homeSliders: [],
  customSections: [],
  homeTheme: {
    pageBgColor: '#F7F8FB',
    surfaceColor: '#FFFFFF',
    textColor: '#0F172A',
    mutedTextColor: '#475569',
    borderColor: '#E2E8F0',
    buttonBgColor: '#0F172A',
    buttonTextColor: '#FFFFFF',
    headingFont: 'Cormorant Garamond',
    bodyFont: 'Plus Jakarta Sans',
    headingStyle: 'normal',
    headingWeight: 'medium',
    bodyWeight: 'normal',
    headingScale: 'standard',
  },
  visibility: {
    showHeroGuarantees: true,
    showHeroSecondaryCta: true,
    showCatalog: true,
    showTeamMembers: true,
    showSeoCard: true,
    showHeaderSearch: true,
    showHeaderDealsBadge: true,
    showHeaderStoreName: true,
    showHeaderShopAllNav: true,
    showHeaderBoutiqueNav: true,
    showHeaderAccountBtn: true,
    showHeaderInstallBtn: true,
    showHeaderBagBtn: true,
    showHeroSection: true,
    showHeroEyebrow: true,
    showHeroHeadline: true,
    showHeroDescription: true,
    showHeroPrimaryCta: true,
    showHeroDepartmentsBtn: true,
    showHeroQuickDeptStrip: true,
    showHeroSocialsRow: true,
    showHeroTrackOrderCta: true,
    showHeroShareCta: true,
    showHeroInstallCta: true,
    showMarketplaceShortcuts: true,
    showVouchersSection: true,
    showVouchersHeading: true,
    showVouchersMoreBtn: true,
    showVoucherDiscountTile: true,
    showVoucherShippingTile: true,
    showVoucherCollectBtn: true,
    showCampaignBanner: true,
    showCampaignEyebrow: true,
    showCampaignHeading: true,
    showCampaignSubtitle: true,
    showCampaignRibbonText: true,
    showCampaignMedia: true,
    showCampaignCtaBtn: true,
    showFlashSaleSection: true,
    showFlashSaleHeading: true,
    showFlashSaleCtaBtn: true,
    showFlashSaleQuickAddBtn: true,
    showChoiceStrip: true,
    showChoiceHeading: true,
    showChoiceDeliveryNote: true,
    showChoiceCtaBtn: true,
    showBoutiqueReels: true,
    showBoutiqueReelsHeading: true,
    showBoutiqueReelsShopBtn: true,
    showCatalogHeader: true,
    showCatalogToolbar: true,
    showCardWishlistBtn: true,
    showCardDescription: true,
    showCardQuickAddBtn: true,
    showCardDetailsBtn: true,
    showPhilosophyHeading: true,
    showPhilosophyImage: true,
    showPhilosophyPillars: true,
    showPhilosophyMetrics: true,
    showFooterNewsletter: true,
    showFooterBrandInfo: true,
    showFooterNavLinks: true,
    showNewsletterHeading: true,
    showNewsletterForm: true,
    showFooterSocialBar: true,
    showFooterReviewLink: true,
    showFooterShareBtn: true,
    showFooterBackToTop: true,
    showBottomNavBar: true,
  },
  homeLayout: {
    sectionOrder: [...DEFAULT_HOME_SECTION_ORDER],
    sectionMeta: {},
  },
  pwaApp: { ...DEFAULT_PWA_APP_CONFIG },
};
