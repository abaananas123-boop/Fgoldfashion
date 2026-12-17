import { FormEvent, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Ban,
  BellOff,
  BellRing,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Gift,
  Heart,
  Loader2,
  LogOut,
  MapPin,
  MessageSquare,
  Package,
  RotateCcw,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  Tag,
  Trash2,
  Truck,
  User as UserIcon,
  Wallet,
  X,
} from 'lucide-react';
import {
  canCustomerCancelOrder,
  db,
  isSafeHttpUrl,
  normalizeOrderTrackingId,
} from '../firebase';
import { isTransientFirestoreError } from '../utils/liveSync';
import {
  CustomerProfile,
  OrderRecord,
  OrderTrackingRecord,
  Product,
  SiteConfig,
} from '../types';
import { formatPKR } from '../utils/currency';
import {
  getNotificationPermission,
  isPushSupported,
  subscribeDeviceToPush,
  unsubscribeDeviceFromPush,
} from '../utils/pushNotifications';
import { buildWhatsAppUrl, isInAppSocialBrowser } from '../utils/social';
import {
  copyTextSafely,
  getFallbackShortUrl,
  getOrCreateWebappShortLink,
} from '../utils/shortLinks';
import { PWAInstallButton } from './PWAInstallButton';
import {
  ImagePreviewTriggerButton,
  useImagePreview,
} from './ImagePreviewProvider';
import { ResilientImage } from './ResilientImage';
import { WhatsAppIcon } from './SocialIcons';

export interface CustomerAccountPageProps {
  storeName: string;
  pwaAppName?: string;
  pwaLogoUrl?: string;
  user: User | null;
  isAdmin: boolean;
  adminRoleLabel?: string;
  customerProfile: CustomerProfile | null;
  customerOrders: OrderRecord[];
  wishlistProducts: Product[];
  recentlyViewedProducts: Product[];
  checkoutConfig: SiteConfig['checkout'];
  socialLinks: SiteConfig['socialLinks'];
  collectedPromoCode: string | null;
  selectedTrackingOrderNumber?: string | null;
  authLoading: boolean;
  onSignInCustomer: () => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
  onSaveProfile: (patch: Partial<CustomerProfile>) => Promise<boolean | void>;
  onCancelOrder: (
    orderNumber: string,
    options?: { reason?: string; refundAccount?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteAccount: () => Promise<{ ok: boolean; error?: string }>;
  accountDeletedBanner?: string | null;
  onBackToHome: () => void;
  onInspectProduct: (product: Product) => void;
  onCollectVoucher: (code: string) => void;
  onOpenCart: () => void;
  onOpenStoreManager?: () => void;
}

type OrderTabKey =
  | 'all'
  | 'to-pay'
  | 'to-ship'
  | 'to-receive'
  | 'to-review'
  | 'returns';

const PROGRESS_STEPS = [
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'packed', label: 'Packed' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'out', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
] as const;

function resolveStageState(status: string): {
  activeStepIndex: number;
  variant: 'normal' | 'hold' | 'cancelled';
} {
  const lower = status.toLowerCase();
  if (lower.includes('cancel') || lower.includes('return')) {
    return { activeStepIndex: 0, variant: 'cancelled' };
  }
  if (lower.includes('delay') || lower.includes('hold')) {
    return { activeStepIndex: 2, variant: 'hold' };
  }
  if (lower.includes('deliver') && !lower.includes('out for')) {
    return { activeStepIndex: 4, variant: 'normal' };
  }
  if (lower.includes('out for')) {
    return { activeStepIndex: 3, variant: 'normal' };
  }
  if (
    lower.includes('ship') ||
    lower.includes('transit') ||
    lower.includes('dispatch') ||
    lower.includes('courier')
  ) {
    if (lower.includes('ready for dispatch') || lower.includes('packed')) {
      return { activeStepIndex: 1, variant: 'normal' };
    }
    return { activeStepIndex: 2, variant: 'normal' };
  }
  if (lower.includes('pack') || lower.includes('prepar')) {
    if (lower.includes('preparing shipment')) {
      return { activeStepIndex: 0, variant: 'normal' };
    }
    return { activeStepIndex: 1, variant: 'normal' };
  }
  return { activeStepIndex: 0, variant: 'normal' };
}

function classifyOrderTab(status: string): Exclude<OrderTabKey, 'all'> {
  const lower = status.toLowerCase();
  if (lower.includes('cancel') || lower.includes('return') || lower.includes('refund')) {
    return 'returns';
  }
  if (lower.includes('deliver') && !lower.includes('out for')) {
    return 'to-review';
  }
  if (
    lower.includes('ship') ||
    lower.includes('transit') ||
    lower.includes('courier') ||
    lower.includes('out for')
  ) {
    return 'to-receive';
  }
  if (lower.includes('delay') || lower.includes('hold') || lower.includes('unpaid')) {
    return 'to-pay';
  }
  return 'to-ship';
}

export function CustomerAccountPage({
  storeName,
  pwaAppName,
  pwaLogoUrl,
  user,
  isAdmin,
  adminRoleLabel = 'Store Admin',
  customerProfile,
  customerOrders,
  wishlistProducts,
  recentlyViewedProducts,
  checkoutConfig,
  socialLinks,
  collectedPromoCode,
  selectedTrackingOrderNumber,
  authLoading,
  onSignInCustomer,
  onSignOut,
  onSaveProfile,
  onCancelOrder,
  onDeleteAccount,
  accountDeletedBanner,
  onBackToHome,
  onInspectProduct,
  onCollectVoucher,
  onOpenCart,
  onOpenStoreManager,
}: CustomerAccountPageProps) {
  const { openImagePreview } = useImagePreview();
  const [activeOrderTab, setActiveOrderTab] = useState<OrderTabKey>('all');
  const [selectedOrderNumber, setSelectedOrderNumber] = useState<string>(() => {
    if (selectedTrackingOrderNumber?.trim()) {
      return normalizeOrderTrackingId(selectedTrackingOrderNumber);
    }
    return '';
  });
  const [manualTrackInput, setManualTrackInput] = useState<string>(
    selectedTrackingOrderNumber?.trim() || ''
  );
  const [trackingDoc, setTrackingDoc] = useState<OrderTrackingRecord | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingNotFound, setTrackingNotFound] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [copiedTrackingNo, setCopiedTrackingNo] = useState(false);

  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [isVouchersModalOpen, setIsVouchersModalOpen] = useState(false);
  const [isWishlistModalOpen, setIsWishlistModalOpen] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [shortShareUrl, setShortShareUrl] = useState<string>('');
  const [isCreatingShortLink, setIsCreatingShortLink] = useState(false);

  const [profileForm, setProfileForm] = useState({
    displayName: '',
    phone: '',
    defaultAddress: '',
    defaultCity: '',
    defaultPostalCode: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedToast, setProfileSavedToast] = useState<string | null>(null);

  const [cancelTargetOrder, setCancelTargetOrder] = useState<OrderRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('Ordered by mistake');
  const [cancelCustomNote, setCancelCustomNote] = useState('');
  const [refundAccountInput, setRefundAccountInput] = useState('');
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [cancelOrderError, setCancelOrderError] = useState<string | null>(null);

  const [isDeleteAccountModalOpen, setIsDeleteAccountModalOpen] = useState(false);
  const [deleteAccountConfirmed, setDeleteAccountConfirmed] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

  const openCancelOrderDialog = (order: OrderRecord) => {
    setCancelTargetOrder(order);
    setCancelReason('Ordered by mistake');
    setCancelCustomNote('');
    setRefundAccountInput(order.shipping.phone || '');
    setCancelOrderError(null);
  };

  const handleConfirmCancelOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelTargetOrder || cancellingOrder) return;
    setCancellingOrder(true);
    setCancelOrderError(null);
    const chosenReason =
      cancelReason === 'Other'
        ? cancelCustomNote.trim() || 'Customer requested cancellation'
        : cancelCustomNote.trim()
          ? `${cancelReason} — ${cancelCustomNote.trim()}`
          : cancelReason;

    const result = await onCancelOrder(cancelTargetOrder.orderNumber, {
      reason: chosenReason,
      refundAccount:
        cancelTargetOrder.paymentMethod === 'wallet'
          ? refundAccountInput.trim()
          : undefined,
    });
    setCancellingOrder(false);
    if (!result.ok) {
      setCancelOrderError(result.error || 'Could not cancel order.');
      return;
    }

    const cancelledNo = cancelTargetOrder.orderNumber;
    const wasPaid = cancelTargetOrder.paymentMethod !== 'cod';
    setCancelTargetOrder(null);
    setProfileSavedToast(
      wasPaid
        ? `Order #${cancelledNo} cancelled. Your full refund request has been logged.`
        : `Order #${cancelledNo} has been cancelled.`
    );
    window.setTimeout(() => setProfileSavedToast(null), 5000);
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deleteAccountConfirmed || deletingAccount) return;
    setDeletingAccount(true);
    setDeleteAccountError(null);
    const result = await onDeleteAccount();
    setDeletingAccount(false);
    if (!result.ok) {
      setDeleteAccountError(
        result.error || 'Could not delete your account right now.'
      );
      return;
    }
    setIsDeleteAccountModalOpen(false);
    setIsAddressModalOpen(false);
    setDeleteAccountConfirmed(false);
  };

  useEffect(() => {
    if (selectedTrackingOrderNumber?.trim()) {
      const norm = normalizeOrderTrackingId(selectedTrackingOrderNumber);
      setSelectedOrderNumber(norm);
      setManualTrackInput(norm);
    }
  }, [selectedTrackingOrderNumber]);

  // Default selected order to customer's most recent order once loaded if nothing else selected
  useEffect(() => {
    if (!user) {
      setSelectedOrderNumber('');
      setTrackingDoc(null);
      return;
    }
    if (!selectedOrderNumber && customerOrders.length > 0) {
      setSelectedOrderNumber(
        normalizeOrderTrackingId(customerOrders[0].orderNumber)
      );
    }
  }, [user, customerOrders, selectedOrderNumber]);

  // Populate address modal form when opened or profile changes
  useEffect(() => {
    if (!user) return;
    setProfileForm({
      displayName:
        customerProfile?.displayName ||
        user.displayName ||
        (user.email ? user.email.split('@')[0] : '') ||
        '',
      phone: customerProfile?.phone || '',
      defaultAddress: customerProfile?.defaultAddress || '',
      defaultCity: customerProfile?.defaultCity || '',
      defaultPostalCode: customerProfile?.defaultPostalCode || '',
    });
  }, [user, customerProfile, isAddressModalOpen]);

  // Real-time /orderTracking/{orderId} listener strictly for signed-in user's selected/entered order
  useEffect(() => {
    if (!user || !selectedOrderNumber) {
      setTrackingDoc(null);
      setTrackingLoading(false);
      setTrackingNotFound(false);
      setTrackingError(null);
      return;
    }

    setTrackingLoading(true);
    setTrackingNotFound(false);
    setTrackingError(null);

    const unsubscribe = onSnapshot(
      doc(db, 'orderTracking', selectedOrderNumber),
      (snapshot) => {
        setTrackingLoading(false);
        if (!snapshot.exists()) {
          setTrackingDoc(null);
          setTrackingNotFound(true);
          return;
        }
        const data = snapshot.data() as Partial<OrderTrackingRecord>;
        setTrackingDoc({
          orderNumber: data.orderNumber || snapshot.id,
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
        });
        setTrackingNotFound(false);
      },
      (err) => {
        if (!isTransientFirestoreError(err)) {
          console.error('Customer order tracking error:', err);
          setTrackingDoc(null);
          setTrackingError(
            'Unable to load live tracking for this Order # right now. Please verify the order ID.'
          );
        }
        setTrackingLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user, selectedOrderNumber]);

  const activeCoupons = useMemo(() => {
    const list: Array<{
      code: string;
      discountPercent: number;
      minOrderAmount?: number;
      expiresAt?: string;
    }> = [];
    if (checkoutConfig.promoCode?.trim() && checkoutConfig.promoDiscountPercent > 0) {
      list.push({
        code: checkoutConfig.promoCode.trim().toUpperCase(),
        discountPercent: checkoutConfig.promoDiscountPercent,
      });
    }
    for (const coupon of checkoutConfig.coupons ?? []) {
      if (!coupon.active || !coupon.code?.trim()) continue;
      const upper = coupon.code.trim().toUpperCase();
      if (!list.some((item) => item.code === upper)) {
        list.push({
          code: upper,
          discountPercent: coupon.discountPercent,
          minOrderAmount: coupon.minOrderAmount,
          expiresAt: coupon.expiresAt,
        });
      }
    }
    return list;
  }, [checkoutConfig]);

  const maxVoucherPercent = useMemo(() => {
    if (activeCoupons.length === 0) return checkoutConfig.promoDiscountPercent || 10;
    return activeCoupons.reduce(
      (max, c) => Math.max(max, c.discountPercent),
      0
    );
  }, [activeCoupons, checkoutConfig.promoDiscountPercent]);

  const orderTabCounts = useMemo(() => {
    const counts: Record<OrderTabKey, number> = {
      all: customerOrders.length,
      'to-pay': 0,
      'to-ship': 0,
      'to-receive': 0,
      'to-review': 0,
      returns: 0,
    };
    for (const ord of customerOrders) {
      const tab = classifyOrderTab(ord.status);
      counts[tab] += 1;
    }
    return counts;
  }, [customerOrders]);

  const filteredCustomerOrders = useMemo(() => {
    if (activeOrderTab === 'all') return customerOrders;
    return customerOrders.filter(
      (ord) => classifyOrderTab(ord.status) === activeOrderTab
    );
  }, [customerOrders, activeOrderTab]);

  const matchedCustomerOrder = useMemo(() => {
    if (!selectedOrderNumber) return null;
    return (
      customerOrders.find(
        (ord) =>
          normalizeOrderTrackingId(ord.orderNumber) === selectedOrderNumber
      ) ?? null
    );
  }, [customerOrders, selectedOrderNumber]);

  const orderedTrackingEvents = useMemo(() => {
    if (!trackingDoc?.events) return [];
    return [...trackingDoc.events].reverse();
  }, [trackingDoc?.events]);

  const handleTrackSubmit = (e: FormEvent) => {
    e.preventDefault();
    const norm = normalizeOrderTrackingId(manualTrackInput);
    if (!norm || norm.length < 3) {
      setTrackingError('Please enter a valid Order Number (e.g. FG-4198).');
      return;
    }
    setTrackingError(null);
    setSelectedOrderNumber(norm);
  };

  const handleCopyTrackingNumber = async () => {
    if (!trackingDoc?.trackingNumber) return;
    try {
      await navigator.clipboard.writeText(trackingDoc.trackingNumber);
      setCopiedTrackingNo(true);
      window.setTimeout(() => setCopiedTrackingNo(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  useEffect(() => {
    let cancelled = false;
    void getOrCreateWebappShortLink('storefront', { storeName })
      .then((res) => {
        if (!cancelled && res.shortUrl) {
          setShortShareUrl(res.shortUrl);
        }
      })
      .catch(() => {
        // Keep synchronous fallback ready
      });
    return () => {
      cancelled = true;
    };
  }, [storeName]);

  const resolveStoreShortLink = async (): Promise<string> => {
    if (shortShareUrl) return shortShareUrl;
    setIsCreatingShortLink(true);
    try {
      const res = await getOrCreateWebappShortLink('storefront', { storeName });
      setShortShareUrl(res.shortUrl);
      return res.shortUrl;
    } catch {
      return getFallbackShortUrl('storefront');
    } finally {
      setIsCreatingShortLink(false);
    }
  };

  const handleCopyShortStoreLink = async () => {
    const shareUrl = await resolveStoreShortLink();
    const ok = await copyTextSafely(shareUrl);
    if (ok) {
      setShareFeedback(`Short link copied: ${shareUrl}`);
    } else {
      setShareFeedback(shareUrl);
    }
    window.setTimeout(() => setShareFeedback(null), 3200);
  };

  const handleShareStore = () => {
    const readyUrl = shortShareUrl || getFallbackShortUrl('storefront');
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      // Call navigator.share synchronously during click gesture
      navigator
        .share({
          title: storeName,
          text: `Explore ${storeName} — Boutique, Jewellery, Apparel, Kids & Lifestyle Store`,
          url: readyUrl,
        })
        .then(() => {
          setShareFeedback('Short store link shared!');
          window.setTimeout(() => setShareFeedback(null), 3200);
        })
        .catch(async (error: unknown) => {
          if (error instanceof DOMException && error.name === 'AbortError') {
            return;
          }
          const ok = await copyTextSafely(readyUrl);
          setShareFeedback(
            ok ? `Short link copied: ${readyUrl}` : `Store link: ${readyUrl}`
          );
          window.setTimeout(() => setShareFeedback(null), 3200);
        });
      return;
    }

    void handleCopyShortStoreLink();
  };

  const handleSaveAddressForm = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const ok = await onSaveProfile({
        displayName: profileForm.displayName.trim(),
        phone: profileForm.phone.trim(),
        defaultAddress: profileForm.defaultAddress.trim(),
        defaultCity: profileForm.defaultCity.trim(),
        defaultPostalCode: profileForm.defaultPostalCode.trim(),
      });
      if (ok !== false) {
        setProfileSavedToast('Delivery profile updated.');
        setIsAddressModalOpen(false);
        window.setTimeout(() => setProfileSavedToast(null), 2600);
      } else {
        setProfileSavedToast('Could not save delivery profile right now. Please try again.');
        window.setTimeout(() => setProfileSavedToast(null), 3200);
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleFollowStore = async () => {
    if (!user) return;
    await onSaveProfile({
      followedStore: !(customerProfile?.followedStore ?? false),
    });
  };

  const whatsappCareUrl = buildWhatsAppUrl(
    socialLinks.whatsappNumber,
    `Assalam-o-Alaikum ${storeName}, I need assistance with my account${
      selectedOrderNumber ? ` / Order #${selectedOrderNumber}` : ''
    }.`
  );

  const openWhatsAppCare = () => {
    if (!whatsappCareUrl) return;
    if (isInAppSocialBrowser()) {
      window.location.href = whatsappCareUrl;
    } else {
      window.open(whatsappCareUrl, '_blank', 'noopener,noreferrer');
    }
  };

  // SIGNED-OUT VIEW: Strict privacy gate — zero customer emails, orders, or tracking leaked
  if (!user) {
    return (
      <div className="min-h-[75vh] bg-transparent pb-20">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-5 pb-12">
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={onBackToHome}
              className="glass-btn-contrary-frost group inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" />
              <span>Back to Shop</span>
            </button>
            <span className="text-[11px] font-semibold uppercase tracking-widest text-[#475569]">
              Customer Account
            </span>
          </div>

          {accountDeletedBanner && (
            <div
              role="status"
              className="mb-4 p-4 rounded-2xl bg-emerald-50/85 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-start gap-2.5 backdrop-blur-xs"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{accountDeletedBanner}</span>
            </div>
          )}

          <div className="glass-surface rounded-3xl overflow-hidden">
            <div className="bg-gradient-to-r from-rose-500/12 via-indigo-500/10 to-teal-500/12 px-6 py-7 border-b border-white/75">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-white/85 border border-white shadow-sm flex items-center justify-center text-[var(--accent)] shrink-0">
                  <UserIcon className="w-8 h-8" strokeWidth={1.75} />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--accent)] mb-1">
                    {storeName} Account
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-semibold text-[#0F172A] leading-tight">
                    Sign in to view your private orders &amp; tracking
                  </h1>
                </div>
              </div>
            </div>

            <div className="p-6 space-y-6">
              <p className="text-sm text-[#475569] leading-relaxed">
                Each customer’s verified email, delivery address book, personal order
                history, and live courier tracking timeline are kept strictly private
                inside your signed-in account.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-2xl bg-white/60 border border-white/85">
                  <Package className="w-4 h-4 text-[var(--accent)] mb-2" />
                  <p className="font-semibold text-[#0F172A] mb-0.5">My Orders</p>
                  <p className="text-[#475569]">
                    Only your own orders are shown to you.
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-white/60 border border-white/85">
                  <Truck className="w-4 h-4 text-teal-700 mb-2" />
                  <p className="font-semibold text-[#0F172A] mb-0.5">Live Tracking</p>
                  <p className="text-[#475569]">
                    Real-time shipment steps &amp; courier number.
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-white/60 border border-white/85">
                  <ShieldCheck className="w-4 h-4 text-indigo-600 mb-2" />
                  <p className="font-semibold text-[#0F172A] mb-0.5">Verified Email</p>
                  <p className="text-[#475569]">
                    Saved delivery address for 1-tap checkout.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void onSignInCustomer()}
                  className="glass-btn-primary group flex-1 sm:flex-none inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {authLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UserIcon className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
                  )}
                  <span>
                    {authLoading
                      ? 'Signing in...'
                      : 'Sign in with Google Account'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="glass-btn-contrary-frost px-5 py-3 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4">
            <PWAInstallButton
              variant="card"
              storeName={pwaAppName || storeName}
              appLogoUrl={pwaLogoUrl}
            />
          </div>
        </div>
      </div>
    );
  }

  // SIGNED-IN CUSTOMER DASHBOARD
  const displayName =
    customerProfile?.displayName?.trim() ||
    user.displayName?.trim() ||
    user.email?.split('@')[0] ||
    'Valued Customer';
  const verifiedEmail = customerProfile?.email || user.email || '';
  const avatarUrl = customerProfile?.photoUrl || user.photoURL || '';
  const isFollowingStore = Boolean(customerProfile?.followedStore);
  const stageState = trackingDoc
    ? resolveStageState(trackingDoc.status)
    : { activeStepIndex: 0, variant: 'normal' as const };
  const safeTrackingUrl =
    trackingDoc?.trackingUrl && isSafeHttpUrl(trackingDoc.trackingUrl)
      ? trackingDoc.trackingUrl.trim()
      : null;

  return (
    <div className="min-h-[80vh] bg-transparent pb-24">
      {/* Top Translucent Aura Band */}
      <div className="bg-gradient-to-b from-rose-500/10 via-indigo-500/5 to-transparent pt-4 pb-4">
        <div className="max-w-3xl mx-auto px-3 sm:px-5 space-y-4">
          {/* Top Navigation Bar */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBackToHome}
              className="glass-btn-contrary-frost group inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-translate-x-0.5" />
              <span>Back to Shop</span>
            </button>

            <div className="flex items-center gap-2">
              {isAdmin && onOpenStoreManager && (
                <button
                  type="button"
                  onClick={onOpenStoreManager}
                  className="glass-btn-contrary-navy group inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[11px] font-semibold cursor-pointer"
                >
                  <SlidersHorizontal className="w-3 h-3 transition-transform duration-200 group-hover:scale-110" />
                  <span>Admin Studio</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsAddressModalOpen(true)}
                aria-label="Account Settings & Address Book"
                title="Edit Profile & Saved Delivery Address"
                className="glass-btn-contrary-frost group w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
              >
                <Settings className="w-4 h-4 transition-transform duration-300 group-hover:rotate-45" strokeWidth={1.85} />
              </button>
              <button
                type="button"
                onClick={() => void onSignOut()}
                aria-label="Sign out"
                title="Sign out"
                className="glass-btn-contrary-frost group inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>

          {/* Profile Identity Row (Avatar + Name + Verified Email + Counters) */}
          <div className="flex items-center gap-3.5 sm:gap-4 pt-1">
            <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full overflow-hidden bg-white/80 border-2 border-white shadow-sm shrink-0 flex items-center justify-center">
              {avatarUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    openImagePreview({
                      src: avatarUrl,
                      alt: displayName,
                    })
                  }
                  aria-label={`Full preview profile picture of ${displayName}`}
                  title="Full picture preview"
                  className="w-full h-full cursor-zoom-in block"
                >
                  <img
                    src={avatarUrl}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ) : (
                <span className="text-xl font-bold text-[var(--accent)]">
                  {displayName.slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl sm:text-[28px] font-semibold text-[#0F172A] tracking-tight truncate">
                  {displayName}
                </h1>
                {isAdmin && (
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-900/90 text-white text-[10px] font-bold uppercase tracking-wider">
                    {adminRoleLabel}
                  </span>
                )}
              </div>

              {verifiedEmail && (
                <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/75 backdrop-blur-xs border border-white/90 text-[11px] font-medium text-[#0F172A] max-w-full">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span className="truncate">{verifiedEmail}</span>
                </div>
              )}

              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#475569]">
                <button
                  type="button"
                  onClick={() => setIsWishlistModalOpen(true)}
                  className="hover:text-[var(--accent)] cursor-pointer"
                >
                  <strong className="font-bold text-[#0F172A] tabular-nums">
                    {wishlistProducts.length}
                  </strong>{' '}
                  Wishlist
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => void handleToggleFollowStore()}
                  className="hover:text-[var(--accent)] cursor-pointer"
                >
                  <strong className="font-bold text-[#0F172A] tabular-nums">
                    {isFollowingStore ? 1 : 0}
                  </strong>{' '}
                  Followed {isFollowingStore ? 'Store' : 'Stores'}
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setIsVouchersModalOpen(true)}
                  className="hover:text-[var(--accent)] cursor-pointer"
                >
                  <strong className="font-bold text-[#0F172A] tabular-nums">
                    {activeCoupons.length}
                  </strong>{' '}
                  Vouchers
                </button>
              </div>
            </div>
          </div>

          {(profileSavedToast || shareFeedback) && (
            <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-50/85 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2 backdrop-blur-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{profileSavedToast || shareFeedback}</span>
            </div>
          )}

          {/* Frosted Glass Container for 2 Promo Cards + 5 Utility Shortcuts */}
          <div className="glass-surface rounded-3xl p-3.5 sm:p-4 space-y-4">
            {/* 2 Side-by-Side Promo Tiles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              {/* Left Promo Card: Vouchers & Deals */}
              <div className="rounded-2xl bg-gradient-to-br from-rose-500/10 via-white/70 to-amber-500/10 border border-white/90 p-3 flex items-center gap-3">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-br from-[var(--accent)] to-rose-600 text-white flex flex-col items-center justify-center shrink-0 shadow-xs leading-none">
                  <span className="text-[8px] font-bold uppercase tracking-wider opacity-90">
                    UP TO
                  </span>
                  <span className="text-base sm:text-lg font-black">
                    {maxVoucherPercent}%
                  </span>
                  <span className="text-[8px] font-bold uppercase">OFF</span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">
                      Store Vouchers
                    </p>
                    <ChevronRight className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                  </div>
                  <p className="text-[11px] font-bold text-[var(--accent)]">
                    {activeCoupons.length > 0
                      ? `${activeCoupons.length} Active Code${activeCoupons.length > 1 ? 's' : ''}`
                      : 'Member Savings'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsVouchersModalOpen(true)}
                    className="glass-btn-primary mt-1.5 px-3 py-1 rounded-full text-[10px] font-bold cursor-pointer"
                  >
                    {collectedPromoCode ? `Active: ${collectedPromoCode}` : 'Collect Now'}
                  </button>
                </div>
              </div>

              {/* Right Promo Card: Invite & Share Store */}
              <div className="rounded-2xl bg-gradient-to-br from-teal-500/10 via-white/70 to-indigo-500/12 border border-white/90 p-3 flex items-center gap-3">
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-gradient-to-br from-teal-600 to-indigo-600 text-white flex flex-col items-center justify-center shrink-0 shadow-xs">
                  <Gift className="w-5 h-5" />
                  <span className="text-[8px] font-extrabold uppercase mt-0.5">
                    SHARE
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">
                      {storeName}
                    </p>
                    <ChevronRight className="w-3.5 h-3.5 text-[#475569] shrink-0" />
                  </div>
                  <p className="text-[11px] font-bold text-teal-700 truncate">
                    {shortShareUrl ? shortShareUrl.replace(/^https?:\/\//, '') : 'Short Link · Open Webapp'}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isCreatingShortLink}
                      onClick={() => void handleShareStore()}
                      className="glass-btn-contrary-teal group px-3 py-1 rounded-full text-[10px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-60"
                    >
                      {isCreatingShortLink ? (
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      ) : (
                        <Share2 className="w-2.5 h-2.5 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-12" />
                      )}
                      <span>Share</span>
                    </button>
                    <button
                      type="button"
                      disabled={isCreatingShortLink}
                      onClick={() => void handleCopyShortStoreLink()}
                      className="px-2.5 py-1 rounded-full bg-white/85 border border-teal-200 hover:border-teal-500 text-teal-800 text-[10px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-60"
                    >
                      <Copy className="w-2.5 h-2.5" />
                      <span>Short Link</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 5 Quick Utility Icons Row */}
            <div className="grid grid-cols-5 gap-1 pt-1 text-center">
              <button
                type="button"
                onClick={() => setIsWishlistModalOpen(true)}
                className="flex flex-col items-center gap-1.5 py-1.5 rounded-xl hover:bg-white/55 hover:-translate-y-0.5 active:scale-95 transition-all duration-200 group cursor-pointer"
              >
                <span className="w-10 h-10 rounded-xl bg-rose-500/12 border border-white/85 text-[var(--accent)] flex items-center justify-center group-hover:scale-110 group-hover:-translate-y-0.5 transition-transform duration-200">
                  <Heart className="w-5 h-5" strokeWidth={1.85} />
                </span>
                <span className="text-[11px] font-semibold text-[#0F172A] leading-tight">
                  Wishlist
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleFollowStore()}
                className="flex flex-col items-center gap-1.5 py-1.5 rounded-xl hover:bg-white/55 hover:-translate-y-0.5 active:scale-95 transition-all duration-200 group cursor-pointer"
              >
                <span
                  className={`w-10 h-10 rounded-xl border border-white/85 flex items-center justify-center group-hover:scale-110 group-hover:-translate-y-0.5 transition-transform duration-200 ${
                    isFollowingStore
                      ? 'bg-emerald-500/15 text-emerald-700'
                      : 'bg-indigo-500/12 text-indigo-700'
                  }`}
                >
                  <Store className="w-5 h-5" strokeWidth={1.85} />
                </span>
                <span className="text-[11px] font-semibold text-[#0F172A] leading-tight">
                  {isFollowingStore ? 'Following' : 'Follow Store'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsVouchersModalOpen(true)}
                className="flex flex-col items-center gap-1.5 py-1.5 rounded-xl hover:bg-white/55 hover:-translate-y-0.5 active:scale-95 transition-all duration-200 group cursor-pointer"
              >
                <span className="w-10 h-10 rounded-xl bg-amber-500/14 border border-white/85 text-amber-700 flex items-center justify-center group-hover:scale-110 group-hover:-translate-y-0.5 transition-transform duration-200">
                  <Tag className="w-5 h-5" strokeWidth={1.85} />
                </span>
                <span className="text-[11px] font-semibold text-[#0F172A] leading-tight">
                  Vouchers
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsAddressModalOpen(true)}
                className="flex flex-col items-center gap-1.5 py-1.5 rounded-xl hover:bg-white/55 hover:-translate-y-0.5 active:scale-95 transition-all duration-200 group cursor-pointer"
              >
                <span className="w-10 h-10 rounded-xl bg-sky-500/14 border border-white/85 text-sky-700 flex items-center justify-center group-hover:scale-110 group-hover:-translate-y-0.5 transition-transform duration-200">
                  <MapPin className="w-5 h-5" strokeWidth={1.85} />
                </span>
                <span className="text-[11px] font-semibold text-[#0F172A] leading-tight">
                  Address
                </span>
              </button>

              {whatsappCareUrl ? (
                <button
                  type="button"
                  onClick={openWhatsAppCare}
                  className="flex flex-col items-center gap-1.5 py-1.5 rounded-xl hover:bg-white/55 hover:-translate-y-0.5 active:scale-95 transition-all duration-200 group cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-xl bg-teal-500/14 border border-white/85 text-teal-700 flex items-center justify-center group-hover:scale-110 group-hover:-translate-y-0.5 transition-transform duration-200">
                    <WhatsAppIcon className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] font-semibold text-[#0F172A] leading-tight">
                    Care 24/7
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenCart}
                  className="flex flex-col items-center gap-1.5 py-1.5 rounded-xl hover:bg-white/55 hover:-translate-y-0.5 active:scale-95 transition-all duration-200 group cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-xl bg-rose-500/12 border border-white/85 text-[var(--accent)] flex items-center justify-center group-hover:scale-110 group-hover:-translate-y-0.5 transition-transform duration-200">
                    <ShoppingBag className="w-5 h-5" strokeWidth={1.85} />
                  </span>
                  <span className="text-[11px] font-semibold text-[#0F172A] leading-tight">
                    My Bag
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Stacked Frosted Glass Cards */}
      <div className="max-w-3xl mx-auto px-3 sm:px-5 space-y-4">
        <PWAInstallButton
          variant="card"
          storeName={pwaAppName || storeName}
          appLogoUrl={pwaLogoUrl}
        />

        <PhonePushAlertsCard storeName={pwaAppName || storeName} />

        {/* MY ORDERS & LIVE TRACKING CARD */}
        <section className="glass-surface rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xl sm:text-2xl font-semibold text-[#0F172A]">
                My Orders
              </h2>
              <p className="text-[11px] text-[#475569]">
                Showing orders exclusively for {verifiedEmail}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveOrderTab('all')}
              className="glass-btn-contrary-frost group inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
            >
              <span>View All ({customerOrders.length})</span>
              <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          </div>

          {/* 5 Order Stage Tabs */}
          <div className="grid grid-cols-5 gap-1.5 pt-1">
            {(
              [
                { key: 'to-pay', label: 'To Pay', Icon: Wallet },
                { key: 'to-ship', label: 'To Ship', Icon: Package },
                { key: 'to-receive', label: 'To Receive', Icon: Truck },
                { key: 'to-review', label: 'To Review', Icon: MessageSquare },
                {
                  key: 'returns',
                  label: 'Returns & Cancellations',
                  Icon: RotateCcw,
                },
              ] as const
            ).map(({ key, label, Icon }) => {
              const isSelected = activeOrderTab === key;
              const count = orderTabCounts[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    setActiveOrderTab((prev) => (prev === key ? 'all' : key))
                  }
                  className={`group relative flex flex-col items-center text-center gap-1.5 py-2.5 px-1 rounded-2xl hover:-translate-y-0.5 active:scale-95 transition-all duration-200 cursor-pointer ${
                    isSelected
                      ? 'bg-rose-500/12 border border-rose-300/70 text-[var(--accent)] shadow-xs'
                      : 'text-[#0F172A] border border-transparent hover:bg-white/55'
                  }`}
                >
                  <div className="relative">
                    <Icon
                      className={`w-5 h-5 sm:w-6 sm:h-6 text-[var(--accent)] transition-transform duration-200 group-hover:scale-110 group-hover:-translate-y-0.5 ${isSelected ? 'animate-btn-pop' : ''}`}
                      strokeWidth={1.9}
                    />
                    {count > 0 && (
                      <span
                        key={`${key}-${count}`}
                        className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--accent)] text-white text-[9px] font-bold flex items-center justify-center tabular-nums animate-btn-pop"
                      >
                        {count}
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10px] sm:text-[11px] leading-tight ${
                      isSelected ? 'font-bold text-[var(--accent)]' : 'font-semibold'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Customer's Own Order List */}
          {filteredCustomerOrders.length === 0 ? (
            <div className="rounded-2xl bg-white/55 border border-dashed border-slate-300/80 p-5 text-center space-y-2">
              <p className="text-xs font-semibold text-[#0F172A]">
                {customerOrders.length === 0
                  ? 'No orders placed under this account yet.'
                  : 'No orders in this stage right now.'}
              </p>
              <p className="text-[11px] text-[#475569]">
                {customerOrders.length === 0
                  ? 'Place an order while signed in, or look up an Order # below to inspect live courier updates.'
                  : 'Tap "View All" or pick another tab above.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredCustomerOrders.map((order) => {
                const normId = normalizeOrderTrackingId(order.orderNumber);
                const isSelected = selectedOrderNumber === normId;
                const cancellable = canCustomerCancelOrder(order.status);
                const isPaidOnline = order.paymentMethod !== 'cod';
                const orderPreviewItems = order.items
                  .filter((it) => Boolean(it.imageUrl))
                  .map((it) => ({
                    src: it.imageUrl,
                    alt: it.name,
                  }));
                return (
                  <div
                    key={order.orderNumber}
                    className={`relative group rounded-2xl border transition-all overflow-hidden ${
                      isSelected
                        ? 'border-[var(--accent)] bg-rose-50/60 shadow-xs'
                        : 'border-white/85 bg-white/60 hover:bg-white/80'
                    }`}
                  >
                    {order.items[0]?.imageUrl && (
                      <ImagePreviewTriggerButton
                        src={order.items[0].imageUrl}
                        alt={order.items[0].name}
                        items={orderPreviewItems}
                        size="xs"
                        className="absolute top-2 left-2 z-10 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedOrderNumber(normId);
                        setManualTrackInput(order.orderNumber);
                      }}
                      className="w-full text-left p-3.5 cursor-pointer flex items-center justify-between gap-3 hover:-translate-y-0.5 active:scale-[0.985] transition-all duration-200"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {order.items[0]?.imageUrl ? (
                          <div className="w-12 h-12 rounded-xl overflow-hidden bg-white/80 border border-white shrink-0">
                            <ResilientImage
                              src={order.items[0].imageUrl}
                              alt={order.items[0].name}
                              fallbackLabel={order.orderNumber}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-rose-500/12 text-[var(--accent)] flex items-center justify-center shrink-0">
                            <Package className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="font-bold text-[#0F172A] tabular-nums">
                              #{order.orderNumber}
                            </span>
                            <span
                              className={`text-[11px] font-semibold truncate max-w-[180px] ${
                                order.status.toLowerCase().includes('cancel')
                                  ? 'text-rose-700'
                                  : 'text-teal-700'
                              }`}
                            >
                              · {order.status}
                            </span>
                            {isPaidOnline && (
                              <span className="text-[11px] font-semibold text-emerald-700">
                                ·{' '}
                                {order.paymentMethod === 'wallet'
                                  ? 'Paid (Wallet)'
                                  : 'Paid (Card)'}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#475569] truncate mt-0.5">
                            {order.createdAt} ·{' '}
                            {order.items.reduce((sum, it) => sum + it.quantity, 0)}{' '}
                            item(s) · {order.shipping.city}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-xs sm:text-sm font-bold text-[var(--accent)] tabular-nums">
                          {formatPKR(order.total)}
                        </p>
                        <span className="text-[10px] font-semibold text-[#475569]">
                          {isSelected ? 'Tracking Open' : 'Track ›'}
                        </span>
                      </div>
                    </button>

                    {(cancellable || order.status.toLowerCase().includes('cancel')) && (
                      <div className="px-3.5 py-2 border-t border-white/80 bg-white/45 flex flex-wrap items-center justify-between gap-2">
                        {cancellable ? (
                          <>
                            <span className="text-[11px] text-[#475569]">
                              {isPaidOnline
                                ? 'Paid online — eligible for cancellation & full refund'
                                : 'Eligible for instant cancellation before delivery'}
                            </span>
                            <button
                              type="button"
                              onClick={() => openCancelOrderDialog(order)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-rose-50/90 border border-rose-300 text-[11px] font-bold text-rose-700 hover:bg-rose-100 hover:-translate-y-0.5 active:scale-95 transition-all duration-200 cursor-pointer"
                            >
                              <Ban className="w-3 h-3" />
                              <span>Cancel Order</span>
                            </button>
                          </>
                        ) : (
                          <span className="text-[11px] text-rose-700 font-medium">
                            {isPaidOnline
                              ? 'Cancelled — Refund request logged for your payment'
                              : 'Order cancelled by customer'}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Account-Only Order Tracking Lookup Input */}
          <div className="pt-3 border-t border-white/80 space-y-3">
            <form
              onSubmit={handleTrackSubmit}
              className="flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={manualTrackInput}
                  onChange={(e) => setManualTrackInput(e.target.value)}
                  placeholder="Lookup Order # for live tracking (e.g. FG-4198)"
                  aria-label="Order Number for live tracking"
                  className="w-full h-10 pl-9 pr-3 text-xs bg-white/80 border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <button
                type="submit"
                className="glass-btn-contrary-navy h-10 px-5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Track Parcel
              </button>
            </form>

            {trackingError && (
              <div className="p-3 rounded-xl bg-rose-50/85 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{trackingError}</span>
              </div>
            )}

            {trackingLoading && (
              <div className="p-4 rounded-xl bg-white/60 border border-white/85 text-xs text-[#475569] flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
                <span>Loading live tracking updates for #{selectedOrderNumber}...</span>
              </div>
            )}

            {!trackingLoading && trackingNotFound && selectedOrderNumber && (
              <div className="p-4 rounded-xl bg-white/60 border border-white/85 text-xs text-[#475569]">
                No live tracking projection found yet for{' '}
                <strong className="text-[#0F172A]">#{selectedOrderNumber}</strong>.
                Confirm the order number or message Customer Care on WhatsApp.
              </div>
            )}

            {/* Live Order Tracking Stepper & Timeline */}
            {!trackingLoading && trackingDoc && (
              <div className="rounded-2xl border border-white/90 bg-white/65 backdrop-blur-xs p-4 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-widest text-[var(--accent)]">
                      Live Shipment Tracking · #{trackingDoc.orderNumber}
                    </p>
                    <p className="text-sm font-bold text-[#0F172A] mt-0.5">
                      {trackingDoc.status}
                    </p>
                    <p className="text-[11px] text-[#475569] mt-0.5">
                      Destination: {trackingDoc.destinationCity} · Updated:{' '}
                      {trackingDoc.updatedAtLabel}
                    </p>
                  </div>
                  {trackingDoc.estimatedDelivery && (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50/90 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                      ETA: {trackingDoc.estimatedDelivery}
                    </span>
                  )}
                </div>

                {/* 5-Step Progress Stepper */}
                <div className="grid grid-cols-5 gap-1 pt-1">
                  {PROGRESS_STEPS.map((stepItem, idx) => {
                    const isCompleted =
                      stageState.variant !== 'cancelled' &&
                      idx <= stageState.activeStepIndex;
                    const isCurrent =
                      stageState.variant !== 'cancelled' &&
                      idx === stageState.activeStepIndex;
                    return (
                      <div key={stepItem.key} className="text-center space-y-1.5">
                        <div className="flex items-center">
                          <div
                            className={`h-1 flex-1 rounded-full ${
                              idx === 0
                                ? 'bg-transparent'
                                : isCompleted
                                  ? 'bg-[var(--accent)]'
                                  : 'bg-slate-200'
                            }`}
                          />
                          <div
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                              stageState.variant === 'cancelled' && idx === 0
                                ? 'bg-rose-600 text-white'
                                : isCurrent
                                  ? 'bg-[var(--accent)] text-white ring-4 ring-rose-500/20'
                                  : isCompleted
                                    ? 'bg-[var(--accent)] text-white'
                                    : 'bg-slate-200 text-[#475569]'
                            }`}
                          >
                            {isCompleted ? (
                              <Check className="w-3 h-3" strokeWidth={2.5} />
                            ) : (
                              idx + 1
                            )}
                          </div>
                          <div
                            className={`h-1 flex-1 rounded-full ${
                              idx === PROGRESS_STEPS.length - 1
                                ? 'bg-transparent'
                                : idx < stageState.activeStepIndex &&
                                    stageState.variant !== 'cancelled'
                                  ? 'bg-[var(--accent)]'
                                  : 'bg-slate-200'
                            }`}
                          />
                        </div>
                        <p
                          className={`text-[10px] leading-tight ${
                            isCompleted
                              ? 'font-semibold text-[#0F172A]'
                              : 'text-[#64748B]'
                          }`}
                        >
                          {stepItem.label}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Courier & Tracking # */}
                {(trackingDoc.courierName ||
                  trackingDoc.trackingNumber ||
                  safeTrackingUrl) && (
                  <div className="p-3 rounded-xl bg-white/75 border border-white/90 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      {trackingDoc.courierName && (
                        <p className="font-semibold text-[#0F172A]">
                          Courier: {trackingDoc.courierName}
                        </p>
                      )}
                      {trackingDoc.trackingNumber && (
                        <p className="text-[#475569] font-mono">
                          Tracking #: {trackingDoc.trackingNumber}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {trackingDoc.trackingNumber && (
                        <button
                          type="button"
                          onClick={() => void handleCopyTrackingNumber()}
                          className="glass-btn-contrary-frost group inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer"
                        >
                          {copiedTrackingNo ? (
                            <Check className="w-3 h-3 text-emerald-700 animate-btn-pop" />
                          ) : (
                            <Copy className="w-3 h-3 transition-transform duration-200 group-hover:scale-110" />
                          )}
                          <span>{copiedTrackingNo ? 'Copied' : 'Copy #'}</span>
                        </button>
                      )}
                      {safeTrackingUrl && (
                        <a
                          href={safeTrackingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="glass-btn-contrary-teal group inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold"
                        >
                          <span>Courier Link</span>
                          <ExternalLink className="w-3 h-3 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* Matched Customer Order Line Items */}
                {matchedCustomerOrder && matchedCustomerOrder.items.length > 0 && (
                  <div className="p-3 rounded-xl bg-white/75 border border-white/90 space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                      Order Items ({matchedCustomerOrder.items.length})
                    </p>
                    <div className="space-y-1.5">
                      {matchedCustomerOrder.items.map((item, idx) => (
                        <div
                          key={`${item.productId}-${idx}`}
                          className="flex items-start justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="text-[#0F172A] truncate">
                              {item.quantity} × {item.name} ({item.variantName})
                            </p>
                            {item.customNote?.trim() && (
                              <p className="text-[11px] font-medium text-teal-800 truncate">
                                Custom Size: {item.customNote.trim()}
                              </p>
                            )}
                          </div>
                          <span className="font-semibold text-[#0F172A] tabular-nums shrink-0">
                            {formatPKR(item.unitPrice * item.quantity)}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="pt-1.5 border-t border-slate-200/70 flex items-center justify-between text-xs font-bold text-[#0F172A]">
                      <span>Total Paid / COD</span>
                      <span className="text-[var(--accent)] tabular-nums">
                        {formatPKR(matchedCustomerOrder.total)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Chronological Events Timeline */}
                {orderedTrackingEvents.length > 0 && (
                  <div className="space-y-2.5 pt-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                      Shipment Timeline
                    </p>
                    <div className="space-y-2.5 pl-2 border-l-2 border-rose-400/40">
                      {orderedTrackingEvents.map((ev, idx) => (
                        <div key={ev.id || idx} className="pl-3 relative">
                          <span
                            className={`w-2.5 h-2.5 rounded-full absolute -left-[7px] top-1 ${
                              idx === 0 ? 'bg-[var(--accent)]' : 'bg-slate-300'
                            }`}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                            <span className="font-semibold text-[#0F172A]">
                              {ev.status}
                            </span>
                            <span className="text-[10px] text-[#64748B] flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {ev.timestamp}
                            </span>
                          </div>
                          {ev.location && (
                            <p className="text-[11px] text-[#475569]">
                              {ev.location}
                            </p>
                          )}
                          {ev.note && (
                            <p className="text-[11px] text-[#475569] mt-0.5">
                              {ev.note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {/* Matched Customer Order Cancel Action inside Live Tracker */}
                {matchedCustomerOrder &&
                  canCustomerCancelOrder(matchedCustomerOrder.status) &&
                  canCustomerCancelOrder(trackingDoc.status) && (
                    <div className="pt-2 border-t border-white/80 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] text-[#475569]">
                        {matchedCustomerOrder.paymentMethod !== 'cod'
                          ? 'Need to cancel after payment? Full refund will be initiated.'
                          : 'Need to change your mind before delivery?'}
                      </p>
                      <button
                        type="button"
                        onClick={() => openCancelOrderDialog(matchedCustomerOrder)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50/90 border border-rose-300 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Cancel Order</span>
                      </button>
                    </div>
                  )}
              </div>
            )}
          </div>
        </section>

        {/* RECENTLY VIEWED CARD */}
        <section className="glass-surface rounded-3xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl sm:text-2xl font-semibold text-[#0F172A]">
              Recently Viewed
            </h2>
            <button
              type="button"
              onClick={onBackToHome}
              className="glass-btn-contrary-frost group inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
            >
              <span>View More</span>
              <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </button>
          </div>

          {recentlyViewedProducts.length === 0 ? (
            <div className="rounded-2xl bg-white/55 border border-dashed border-slate-300/80 p-5 text-center space-y-2.5">
              <p className="text-xs font-medium text-[#475569]">
                Products you open and inspect will appear here for quick access.
              </p>
              <button
                type="button"
                onClick={onBackToHome}
                className="glass-btn-contrary-navy group inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <span>Explore Store Catalog</span>
                <ChevronRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              {recentlyViewedProducts.slice(0, 6).map((prod) => {
                const discountPct =
                  prod.compareAtPrice && prod.compareAtPrice > prod.price
                    ? Math.round(
                        ((prod.compareAtPrice - prod.price) /
                          prod.compareAtPrice) *
                          100
                      )
                    : 0;
                return (
                  <div key={prod.id} className="relative group">
                    <ImagePreviewTriggerButton
                      src={prod.imageUrl}
                      alt={prod.name}
                      items={[
                        prod.imageUrl,
                        ...(prod.mediaGallery ?? []),
                      ].map((u) => ({ src: u, alt: prod.name }))}
                      size="xs"
                      className="absolute top-1.5 right-1.5 z-10"
                    />
                    <button
                      type="button"
                      onClick={() => onInspectProduct(prod)}
                      className="w-full text-left cursor-pointer space-y-1.5"
                    >
                      <div className="relative aspect-square rounded-2xl overflow-hidden bg-white/75 border border-white/90 shadow-xs">
                        <ResilientImage
                          src={prod.imageUrl}
                          alt={prod.name}
                          fallbackLabel={prod.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        {discountPct > 0 && (
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold shadow-xs">
                            ↓ {discountPct}%
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="text-xs sm:text-sm font-bold text-[var(--accent)] tabular-nums leading-tight">
                          {formatPKR(prod.price)}
                        </p>
                        {prod.compareAtPrice && prod.compareAtPrice > prod.price && (
                          <p className="text-[10px] sm:text-[11px] text-[#64748B] line-through tabular-nums">
                            {formatPKR(prod.compareAtPrice)}
                          </p>
                        )}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* BOTTOM PERKS SPLIT CARD */}
        <section className="glass-surface rounded-3xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xl sm:text-2xl font-semibold text-[#0F172A]">
              Store Perks &amp; Savings
            </h2>
            <span className="text-[11px] font-medium text-[#475569]">
              Active Storefront Benefits
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Left Perk: Free Delivery Threshold */}
            <div className="rounded-2xl bg-white/60 border border-white/90 p-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#475569]">
                  Free Delivery
                </p>
                <p className="text-sm font-bold text-[#0F172A] mt-0.5">
                  {checkoutConfig.freeShippingThreshold > 0
                    ? `Orders ${formatPKR(checkoutConfig.freeShippingThreshold)}+`
                    : 'Complimentary Shipping'}
                </p>
              </div>
              <button
                type="button"
                onClick={onBackToHome}
                className="glass-btn-contrary-teal px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer shrink-0"
              >
                Shop Now
              </button>
            </div>

            {/* Right Perk: Promo Code */}
            <div className="rounded-2xl bg-white/60 border border-white/90 p-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#475569]">
                  Promo {checkoutConfig.promoCode || 'STORE'}
                </p>
                <p className="text-sm font-bold text-[#0F172A] mt-0.5">
                  {checkoutConfig.promoDiscountPercent > 0
                    ? `${checkoutConfig.promoDiscountPercent}% OFF`
                    : 'Exclusive Deals'}
                </p>
              </div>
              <button
                key={collectedPromoCode === checkoutConfig.promoCode?.toUpperCase() ? 'collected' : 'collect'}
                type="button"
                onClick={() => {
                  if (checkoutConfig.promoCode?.trim()) {
                    onCollectVoucher(checkoutConfig.promoCode);
                  } else {
                    setIsVouchersModalOpen(true);
                  }
                }}
                className={`${
                  collectedPromoCode === checkoutConfig.promoCode?.toUpperCase()
                    ? 'glass-btn-contrary-frost text-emerald-700 animate-btn-pop'
                    : 'glass-btn-contrary-gold'
                } px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer shrink-0`}
              >
                {collectedPromoCode === checkoutConfig.promoCode?.toUpperCase()
                  ? 'Collected ✓'
                  : 'Collect'}
              </button>
            </div>
          </div>
        </section>

        {/* PRIVACY & ACCOUNT DELETION CARD */}
        <section
          aria-label="Privacy and Account Management"
          className="glass-surface rounded-3xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <h2 className="font-sans text-sm sm:text-base font-bold text-[#0F172A]">
                Privacy &amp; Account Deletion
              </h2>
              <p className="text-[11px] text-[#475569] leading-relaxed">
                {isAdmin
                  ? 'Store Administrator accounts are protected from storefront self-deletion.'
                  : `Permanently delete your ${storeName} customer account, saved delivery address, and personal profile data.`}
              </p>
            </div>
            {!isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setDeleteAccountConfirmed(false);
                  setDeleteAccountError(null);
                  setIsDeleteAccountModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50/90 border border-rose-300 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete My Account</span>
              </button>
            )}
          </div>
        </section>
      </div>

      {/* PROFILE & ADDRESS BOOK MODAL */}
      {isAddressModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Profile and Delivery Address"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm"
        >
          <div className="glass-surface rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-sans text-base font-bold text-[#0F172A]">
                  Account &amp; Delivery Address
                </h3>
                <p className="text-[11px] text-[#475569]">{verifiedEmail}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddressModalOpen(false)}
                aria-label="Close address dialog"
                className="glass-btn-contrary-frost p-1.5 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAddressForm} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.displayName}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, displayName: e.target.value }))
                  }
                  className="w-full h-10 px-3 text-xs bg-white/85 border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                  Phone / WhatsApp Number
                </label>
                <input
                  type="tel"
                  placeholder="03XX-XXXXXXX"
                  value={profileForm.phone}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, phone: e.target.value }))
                  }
                  className="w-full h-10 px-3 text-xs bg-white/85 border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                  Default Delivery Address
                </label>
                <input
                  type="text"
                  placeholder="House #, Street, Sector / Block"
                  value={profileForm.defaultAddress}
                  onChange={(e) =>
                    setProfileForm((p) => ({ ...p, defaultAddress: e.target.value }))
                  }
                  className="w-full h-10 px-3 text-xs bg-white/85 border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    City
                  </label>
                  <input
                    type="text"
                    placeholder="Lahore"
                    value={profileForm.defaultCity}
                    onChange={(e) =>
                      setProfileForm((p) => ({ ...p, defaultCity: e.target.value }))
                    }
                    className="w-full h-10 px-3 text-xs bg-white/85 border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    Postal Code
                  </label>
                  <input
                    type="text"
                    placeholder="54000"
                    value={profileForm.defaultPostalCode}
                    onChange={(e) =>
                      setProfileForm((p) => ({
                        ...p,
                        defaultPostalCode: e.target.value,
                      }))
                    }
                    className="w-full h-10 px-3 text-xs bg-white/85 border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddressModalOpen(false)}
                  className="glass-btn-contrary-frost px-4 py-2 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="glass-btn-primary px-5 py-2 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-60"
                >
                  {savingProfile ? 'Saving...' : 'Save Address'}
                </button>
              </div>
            </form>

            {!isAdmin && (
              <div className="pt-3 border-t border-white/80 flex items-center justify-between gap-3">
                <p className="text-[11px] text-[#475569]">
                  Want to remove your account &amp; saved address?
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddressModalOpen(false);
                    setDeleteAccountConfirmed(false);
                    setDeleteAccountError(null);
                    setIsDeleteAccountModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 hover:underline cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Account</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VOUCHERS MODAL */}
      {isVouchersModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Store Vouchers"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm"
        >
          <div className="glass-surface rounded-3xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-sans text-base font-bold text-[#0F172A]">
                Available Store Vouchers
              </h3>
              <button
                type="button"
                onClick={() => setIsVouchersModalOpen(false)}
                aria-label="Close vouchers dialog"
                className="glass-btn-contrary-frost p-1.5 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeCoupons.length === 0 ? (
              <p className="text-xs text-[#475569] py-4 text-center">
                No extra vouchers are active right now. Enjoy free shipping on
                orders {formatPKR(checkoutConfig.freeShippingThreshold)}+.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto">
                {activeCoupons.map((voucher) => {
                  const isCollected = collectedPromoCode === voucher.code;
                  return (
                    <div
                      key={voucher.code}
                      className="p-3 rounded-2xl border border-rose-200/80 bg-rose-50/55 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-extrabold text-[var(--accent)]">
                          {voucher.discountPercent}% OFF · {voucher.code}
                        </p>
                        <p className="text-[11px] text-[#475569]">
                          {voucher.minOrderAmount
                            ? `Min order ${formatPKR(voucher.minOrderAmount)}`
                            : 'Valid storewide'}
                          {voucher.expiresAt ? ` · Expires ${voucher.expiresAt}` : ''}
                        </p>
                      </div>
                      <button
                        key={`${voucher.code}-${isCollected}`}
                        type="button"
                        onClick={() => onCollectVoucher(voucher.code)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer shrink-0 ${
                          isCollected
                            ? 'glass-btn-contrary-teal animate-btn-pop'
                            : 'glass-btn-primary'
                        }`}
                      >
                        {isCollected ? 'Collected ✓' : 'Collect'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* WISHLIST MODAL */}
      {isWishlistModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="My Wishlist"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm"
        >
          <div className="glass-surface rounded-3xl max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-sans text-base font-bold text-[#0F172A]">
                My Wishlist ({wishlistProducts.length})
              </h3>
              <button
                type="button"
                onClick={() => setIsWishlistModalOpen(false)}
                aria-label="Close wishlist dialog"
                className="glass-btn-contrary-frost p-1.5 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {wishlistProducts.length === 0 ? (
              <p className="text-xs text-[#475569] py-6 text-center">
                No saved products in your wishlist yet. Tap the heart icon on any
                product to save it here.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-80 overflow-y-auto">
                {wishlistProducts.map((prod) => (
                  <div key={prod.id} className="relative group">
                    <ImagePreviewTriggerButton
                      src={prod.imageUrl}
                      alt={prod.name}
                      items={[
                        prod.imageUrl,
                        ...(prod.mediaGallery ?? []),
                      ].map((u) => ({ src: u, alt: prod.name }))}
                      size="xs"
                      className="absolute top-3 right-3 z-10"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setIsWishlistModalOpen(false);
                        onInspectProduct(prod);
                      }}
                      className="w-full text-left p-2 rounded-2xl border border-white/90 bg-white/60 hover:bg-white/85 hover:border-[var(--accent)] cursor-pointer space-y-1.5 transition-all"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden bg-white/80">
                        <ResilientImage
                          src={prod.imageUrl}
                          alt={prod.name}
                          fallbackLabel={prod.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <p className="text-xs font-semibold text-[#0F172A] line-clamp-1">
                        {prod.name}
                      </p>
                      <p className="text-xs font-bold text-[var(--accent)] tabular-nums">
                        {formatPKR(prod.price)}
                      </p>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CANCEL ORDER & REFUND MODAL */}
      {cancelTargetOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Cancel Order ${cancelTargetOrder.orderNumber}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm"
          onClick={() => {
            if (!cancellingOrder) setCancelTargetOrder(null);
          }}
        >
          <div
            className="glass-surface rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                  Order Cancellation
                </p>
                <h3 className="font-sans text-base font-bold text-[#0F172A] mt-0.5">
                  Cancel Order #{cancelTargetOrder.orderNumber}
                </h3>
                <p className="text-xs text-[#475569] mt-0.5">
                  Total: <strong className="text-[#0F172A]">{formatPKR(cancelTargetOrder.total)}</strong> ·{' '}
                  {cancelTargetOrder.paymentMethod === 'cod'
                    ? 'Cash on Delivery'
                    : cancelTargetOrder.paymentMethod === 'wallet'
                      ? 'Paid via Easypaisa / JazzCash'
                      : 'Paid via Card'}
                </p>
              </div>
              <button
                type="button"
                disabled={cancellingOrder}
                onClick={() => setCancelTargetOrder(null)}
                aria-label="Close cancel order dialog"
                className="glass-btn-contrary-frost p-1.5 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {cancelTargetOrder.paymentMethod !== 'cod' && (
              <div className="p-3 rounded-2xl bg-emerald-50/85 border border-emerald-200 text-xs text-emerald-800 space-y-1">
                <p className="font-bold">
                  Full Refund Protection ({formatPKR(cancelTargetOrder.total)})
                </p>
                <p className="leading-relaxed">
                  {cancelTargetOrder.paymentMethod === 'wallet'
                    ? 'Even after wallet payment, cancelling stops dispatch and submits your full refund request to our accounts desk.'
                    : 'Even after card payment, cancelling stops dispatch and initiates a full refund back to your card within 3–5 business days.'}
                </p>
              </div>
            )}

            <form onSubmit={handleConfirmCancelOrder} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Reason for cancellation
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Ordered by mistake',
                    'Changed my mind',
                    'Wrong size or shade',
                    'Want to change address',
                    'Delivery taking too long',
                    'Other',
                  ].map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setCancelReason(reason)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold transition-all cursor-pointer ${
                        cancelReason === reason
                          ? 'glass-btn-contrary-navy'
                          : 'glass-btn-contrary-frost'
                      }`}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </div>

              {cancelTargetOrder.paymentMethod === 'wallet' && (
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    Easypaisa / JazzCash Number for Refund
                  </label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={refundAccountInput}
                    onChange={(e) => setRefundAccountInput(e.target.value)}
                    placeholder={cancelTargetOrder.shipping.phone || '03XX-XXXXXXX'}
                    className="w-full h-10 px-3 text-xs bg-white/85 border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                  Additional Note (Optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={cancelCustomNote}
                  onChange={(e) => setCancelCustomNote(e.target.value)}
                  placeholder="Any quick note for our dispatch & refund desk..."
                  className="w-full h-10 px-3 text-xs bg-white/85 border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              {cancelOrderError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-xl bg-rose-50/90 border border-rose-200 text-xs text-rose-800"
                >
                  {cancelOrderError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={cancellingOrder}
                  onClick={() => setCancelTargetOrder(null)}
                  className="glass-btn-contrary-frost px-4 py-2 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Keep Order
                </button>
                <button
                  type="submit"
                  disabled={cancellingOrder}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-red-600/90 backdrop-blur-xs rounded-xl hover:bg-red-700 cursor-pointer disabled:opacity-60"
                >
                  {cancellingOrder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {cancellingOrder ? 'Cancelling...' : 'Confirm Cancel Order'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PERMANENT ACCOUNT DELETION MODAL */}
      {isDeleteAccountModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete Customer Account"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm"
          onClick={() => {
            if (!deletingAccount) setIsDeleteAccountModalOpen(false);
          }}
        >
          <div
            className="glass-surface rounded-3xl border-rose-300/80 max-w-md w-full p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-rose-100/90 text-rose-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-sans text-base font-bold text-[#0F172A]">
                    Delete Your Account?
                  </h3>
                  <p className="text-[11px] text-[#475569] truncate">
                    {verifiedEmail}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setIsDeleteAccountModalOpen(false)}
                aria-label="Close delete account dialog"
                className="glass-btn-contrary-frost p-1.5 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-rose-50/85 border border-rose-200 text-xs text-rose-900 space-y-1.5 leading-relaxed">
              <p className="font-bold">This action permanently removes:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>Your signed-in {storeName} account &amp; profile</li>
                <li>Your saved delivery address, city, and phone number</li>
                <li>Your wishlist, saved promo code, and local shopping bag</li>
              </ul>
              <p className="text-[11px] pt-1 text-rose-800">
                For security, Google may briefly ask you to confirm your sign-in before deletion completes.
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#0F172A] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={deleteAccountConfirmed}
                onChange={(e) => setDeleteAccountConfirmed(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-rose-600 rounded cursor-pointer shrink-0"
              />
              <span>
                I understand this permanently deletes my account and saved delivery profile.
              </span>
            </label>

            {deleteAccountError && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-rose-50/90 border border-rose-200 text-xs text-rose-800"
              >
                {deleteAccountError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setIsDeleteAccountModalOpen(false)}
                className="glass-btn-contrary-frost px-4 py-2 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Keep Account
              </button>
              <button
                type="button"
                disabled={!deleteAccountConfirmed || deletingAccount}
                onClick={() => void handleConfirmDeleteAccount()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-red-600/90 backdrop-blur-xs rounded-xl hover:bg-red-700 cursor-pointer disabled:opacity-50"
              >
                {deletingAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {deletingAccount ? 'Deleting Account...' : 'Delete Account Permanently'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PhonePushAlertsCard({ storeName }: { storeName: string }) {
  const supported = isPushSupported();
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!supported) return null;

  const isEnabled = permission === 'granted';
  const isDenied = permission === 'denied';

  const handleToggleAlerts = async () => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (isEnabled) {
        await unsubscribeDeviceFromPush();
        setFeedback('Phone alerts paused for this device.');
      } else {
        const res = await subscribeDeviceToPush(true);
        setPermission(res.permission);
        if (res.subscribed) {
          setFeedback(`Connected! This phone will now receive ${storeName} notifications.`);
        } else if (res.reason) {
          setFeedback(res.reason);
        }
      }
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Could not update phone notifications.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Phone Push Notifications"
      className="glass-surface rounded-2xl p-4 flex items-center justify-between gap-3"
    >
      <div className="flex items-start gap-3 min-w-0">
        <div
          key={String(isEnabled)}
          className={`w-10 h-10 rounded-xl border border-white/85 flex items-center justify-center shrink-0 transition-transform duration-200 ${
            isEnabled
              ? 'bg-emerald-500/15 text-emerald-700 animate-btn-pop'
              : 'bg-rose-500/12 text-[var(--accent)]'
          }`}
        >
          {isEnabled ? (
            <BellRing className="w-5 h-5" />
          ) : (
            <BellOff className="w-5 h-5" />
          )}
        </div>
        <div className="min-w-0">
          <h2 className="font-sans text-sm font-bold text-[#0F172A]">
            {isEnabled ? 'Phone Notifications Active' : 'Get Phone Notifications'}
          </h2>
          <p className="text-[11px] text-[#475569] leading-relaxed">
            {isDenied
              ? 'Notifications are blocked in browser/phone settings. Enable them in site settings to receive offers & order updates.'
              : isEnabled
                ? `You will receive instant store offers, new arrivals, and updates directly on this phone.`
                : `Allow alerts so ${storeName} can notify your phone when new drops or vouchers go live.`}
          </p>
          {feedback && (
            <p className="text-[11px] font-medium text-[#0F172A] mt-1">{feedback}</p>
          )}
        </div>
      </div>

      {!isDenied && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleToggleAlerts()}
          className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 active:scale-95 transition-all cursor-pointer disabled:opacity-50 ${
            isEnabled ? 'glass-btn-contrary-frost' : 'glass-btn-primary'
          }`}
        >
          {busy ? 'Updating...' : isEnabled ? 'Pause Alerts' : 'Allow Alerts'}
        </button>
      )}
    </section>
  );
}
