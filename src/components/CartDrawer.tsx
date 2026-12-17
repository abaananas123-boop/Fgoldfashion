import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Crosshair,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Truck,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { canCustomerCancelOrder } from '../firebase';
import {
  CartItem,
  CustomerProfile,
  OrderRecord,
  PaymentMethod,
  Product,
  ShippingDetails,
  SiteConfig,
} from '../types';
import { formatPKR } from '../utils/currency';
import {
  detectBrowserCoordinates,
  estimateCartWeightKg,
  fetchGoogleDeliveryRates,
  GoogleDeliveryRatesResult,
} from '../utils/deliveryRates';
import {
  compressReceiptImageFile,
  detectEasypaisaAdvancePayment,
  EasypaisaDetectionResult,
  formatPkMobileDisplay,
  normalizePkMobileDigits,
  readPaymentClipboardWithPermission,
} from '../utils/easypaisaPayment';
import {
  buildOrderWhatsAppUrl,
  buildWhatsAppUrl,
  sanitizeSafeHttpUrl,
} from '../utils/social';
import { ResilientImage } from './ResilientImage';
import { WhatsAppIcon } from './SocialIcons';

export interface OrderDispatchResult {
  deliveredAutomatically: boolean;
  provider?: string;
  recipientConfigured: boolean;
}

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cartItems: CartItem[];
  products: Product[];
  storeName: string;
  storeOriginCity?: string;
  storeWhatsappNumber: string;
  checkoutConfig: SiteConfig['checkout'];
  collectedPromoCode?: string | null;
  onUpdateQuantity: (productId: string, variantId: string, delta: number) => void;
  onChangeVariant?: (
    productId: string,
    oldVariantId: string,
    newVariantId: string
  ) => void;
  onRemoveItem: (productId: string, variantId: string) => void;
  onRemoveItems?: (items: Array<{ productId: string; variantId: string }>) => void;
  onClearCart: () => void;
  latestOrder: OrderRecord | null;
  customerProfile?: CustomerProfile | null;
  signedInEmail?: string | null;
  isSignedInCustomer?: boolean;
  onCancelOrder?: (
    orderNumber: string,
    options?: { reason?: string; refundAccount?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  onOrderConfirmed: (order: OrderRecord) => Promise<OrderDispatchResult> | void;
  onOpenAccount?: (orderNumber?: string) => void;
  onBrowseCategory?: (category: string) => void;
  hasBottomNavBar?: boolean;
  initialView?: 'bag' | 'receipt';
}

const EMPTY_SHIPPING: ShippingDetails = {
  fullName: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  postalCode: '',
};

const getItemKey = (productId: string, variantId: string) =>
  `${productId}::${variantId}`;

function CartCheckbox({
  checked,
  indeterminate = false,
  onToggle,
  ariaLabel,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onToggle: () => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? 'mixed' : checked}
      aria-label={ariaLabel}
      onClick={onToggle}
      className="group w-8 h-8 -ml-1 flex items-center justify-center shrink-0 cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      <span
        className={`w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center transition-all duration-200 group-hover:scale-110 group-active:scale-90 ${
          checked || indeterminate
            ? 'bg-[var(--accent)] border-[var(--accent)] text-white shadow-xs'
            : 'bg-white/80 border-slate-300 backdrop-blur-xs'
        }`}
      >
        {checked && <Check className="w-3 h-3 animate-btn-pop" strokeWidth={3} />}
        {!checked && indeterminate && (
          <span className="w-2.5 h-0.5 bg-white rounded-full animate-btn-pop" />
        )}
      </span>
    </button>
  );
}

export function CartDrawer({
  isOpen,
  onClose,
  cartItems,
  products,
  storeName,
  storeOriginCity = 'Lahore',
  storeWhatsappNumber,
  checkoutConfig,
  collectedPromoCode,
  onUpdateQuantity,
  onChangeVariant,
  onRemoveItem,
  onRemoveItems,
  onClearCart,
  latestOrder,
  customerProfile,
  signedInEmail,
  isSignedInCustomer = false,
  onCancelOrder,
  onOrderConfirmed,
  onOpenAccount,
  onBrowseCategory,
  hasBottomNavBar = true,
  initialView = 'bag',
}: CartDrawerProps) {
  const [step, setStep] = useState<'bag' | 'checkout' | 'receipt'>('bag');
  const wasOpenRef = useRef(false);
  const [isReceiptCancelOpen, setIsReceiptCancelOpen] = useState(false);
  const [receiptCancelReason, setReceiptCancelReason] = useState('Ordered by mistake');
  const [receiptRefundAccount, setReceiptRefundAccount] = useState('');
  const [cancellingReceiptOrder, setCancellingReceiptOrder] = useState(false);
  const [receiptCancelError, setReceiptCancelError] = useState<string | null>(null);
  const [receiptCancelSuccess, setReceiptCancelSuccess] = useState<string | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [knownKeys, setKnownKeys] = useState<string[]>([]);
  const [isVoucherSheetOpen, setIsVoucherSheetOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [selectionHint, setSelectionHint] = useState<string | null>(null);
  const [variantPickerTarget, setVariantPickerTarget] = useState<{
    product: Product;
    currentVariantId: string;
  } | null>(null);

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);

  const [shipping, setShipping] = useState<ShippingDetails>(EMPTY_SHIPPING);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('wallet');
  const [walletMode, setWalletMode] = useState<'easypaisa-advance' | 'mobile-wallet'>(
    'easypaisa-advance'
  );
  const [walletNumber, setWalletNumber] = useState('');
  const [cardLastFour, setCardLastFour] = useState('');
  const [easypaisaPermissionGranted, setEasypaisaPermissionGranted] = useState(false);
  const [easypaisaSmsText, setEasypaisaSmsText] = useState('');
  const [easypaisaTidInput, setEasypaisaTidInput] = useState('');
  const [easypaisaReceiptPreview, setEasypaisaReceiptPreview] = useState<string | null>(null);
  const [easypaisaReceiptData, setEasypaisaReceiptData] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);
  const [easypaisaDetecting, setEasypaisaDetecting] = useState(false);
  const [easypaisaDetection, setEasypaisaDetection] =
    useState<EasypaisaDetectionResult | null>(null);
  const [easypaisaDetectError, setEasypaisaDetectError] = useState<string | null>(null);
  const [easypaisaCopied, setEasypaisaCopied] = useState(false);
  const easypaisaReceiptInputRef = useRef<HTMLInputElement | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [whatsappStatus, setWhatsappStatus] = useState<
    'idle' | 'sending' | 'auto-sent' | 'manual-ready'
  >('idle');

  const [googleRatesResult, setGoogleRatesResult] =
    useState<GoogleDeliveryRatesResult | null>(null);
  const [selectedCourierName, setSelectedCourierName] = useState<string>('');
  const [ratesLoading, setRatesLoading] = useState(false);
  const [gpsDetecting, setGpsDetecting] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [showAllCouriers, setShowAllCouriers] = useState(true);
  const [showGoogleSources, setShowGoogleSources] = useState(false);
  const lookupSeqRef = useRef(0);
  const lookupAbortRef = useRef<AbortController | null>(null);
  const lastFetchedSignatureRef = useRef<string>('');

  const resolvedItems = useMemo(
    () =>
      cartItems
        .map((item) => {
          const product = products.find((p) => p.id === item.productId);
          if (!product) return null;
          const variantsList = Array.isArray(product.variants)
            ? product.variants
            : [];
          const variant =
            variantsList.find((v) => v.id === item.variantId) ||
            variantsList[0] || {
              id: item.variantId || 'default',
              name: product.volume || 'Standard',
              detail: '',
              inStock: true,
            };
          const unitPrice = product.price + (variant.priceDelta ?? 0);
          return {
            ...item,
            key: getItemKey(item.productId, variant.id),
            product,
            variant,
            unitPrice,
            lineTotal: unitPrice * item.quantity,
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
    [cartItems, products]
  );

  // Auto-select newly added items while preserving user checkboxes for existing items
  useEffect(() => {
    const currentKeys = resolvedItems.map((entry) => entry.key);
    const currentSet = new Set(currentKeys);
    const knownSet = new Set(knownKeys);
    const newlyAdded = currentKeys.filter((k) => !knownSet.has(k));

    setSelectedKeys((prev) => {
      const kept = prev.filter((k) => currentSet.has(k));
      if (newlyAdded.length === 0 && kept.length === prev.length) return prev;
      return Array.from(new Set([...kept, ...newlyAdded]));
    });
    setKnownKeys(currentKeys);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedItems.map((r) => r.key).join('|')]);

  const activePromoCode = checkoutConfig.promoCode.trim().toUpperCase();
  const availableVouchers = useMemo(() => {
    const list: Array<{
      code: string;
      discountPercent: number;
      minOrderAmount: number;
    }> = [];
    if (activePromoCode && checkoutConfig.promoDiscountPercent > 0) {
      list.push({
        code: activePromoCode,
        discountPercent: checkoutConfig.promoDiscountPercent,
        minOrderAmount: 0,
      });
    }
    for (const c of checkoutConfig.coupons ?? []) {
      if (!c.active) continue;
      const clean = c.code.trim().toUpperCase();
      if (!clean || list.some((item) => item.code === clean)) continue;
      list.push({
        code: clean,
        discountPercent: c.discountPercent,
        minOrderAmount: c.minOrderAmount ?? 0,
      });
    }
    return list;
  }, [activePromoCode, checkoutConfig.promoDiscountPercent, checkoutConfig.coupons]);

  const findCouponMatch = (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) return null;
    return availableVouchers.find((v) => v.code === clean) ?? null;
  };

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (isOpen) {
      if (justOpened) {
        setStep(initialView === 'receipt' && latestOrder ? 'receipt' : 'bag');
        setFormError(null);
        setConfirmDeleteOpen(false);
        setSelectionHint(null);
        setIsReceiptCancelOpen(false);
        setReceiptCancelError(null);
        setReceiptCancelSuccess(null);
        if (initialView === 'receipt') {
          setWhatsappStatus('idle');
        }
      }
      setShipping((prev) => ({
        fullName: prev.fullName || customerProfile?.displayName || '',
        email: prev.email || customerProfile?.email || signedInEmail || '',
        phone: prev.phone || customerProfile?.phone || '',
        address: prev.address || customerProfile?.defaultAddress || '',
        city: prev.city || customerProfile?.defaultCity || '',
        postalCode: prev.postalCode || customerProfile?.defaultPostalCode || '',
      }));
      if (initialView !== 'receipt' && collectedPromoCode && !appliedPromo) {
        const matched = findCouponMatch(collectedPromoCode);
        if (matched) {
          setPromoInput(matched.code);
          setAppliedPromo(matched.code);
          setPromoFeedback(
            `Voucher ${matched.code} applied (${matched.discountPercent}% off).`
          );
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialView, latestOrder, collectedPromoCode, customerProfile, signedInEmail]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (variantPickerTarget) {
          setVariantPickerTarget(null);
        } else if (isVoucherSheetOpen) {
          setIsVoucherSheetOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose, isVoucherSheetOpen, variantPickerTarget]);

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const selectedItems = useMemo(
    () => resolvedItems.filter((entry) => selectedSet.has(entry.key)),
    [resolvedItems, selectedSet]
  );
  const parcelWeightKg = useMemo(
    () => estimateCartWeightKg(selectedItems),
    [selectedItems]
  );
  const originCityClean = storeOriginCity?.trim() || 'Lahore';

  const runGoogleDeliveryLookup = async (options: {
    latitude?: number;
    longitude?: number;
    address?: string;
    city?: string;
    postalCode?: string;
    signature?: string;
    applyResolvedLocation?: boolean;
  }) => {
    if (lookupAbortRef.current) {
      lookupAbortRef.current.abort();
    }
    const controller = new AbortController();
    lookupAbortRef.current = controller;
    const seq = ++lookupSeqRef.current;

    setRatesLoading(true);
    setRatesError(null);
    if (options.signature) {
      lastFetchedSignatureRef.current = options.signature;
    }

    try {
      const result = await fetchGoogleDeliveryRates({
        latitude: options.latitude,
        longitude: options.longitude,
        address: options.address,
        city: options.city,
        postalCode: options.postalCode,
        originCity: originCityClean,
        weightKg: parcelWeightKg,
        signal: controller.signal,
      });

      if (seq !== lookupSeqRef.current) return;

      setGoogleRatesResult(result);
      setSelectedCourierName((prev) => {
        if (prev && result.couriers.some((c) => c.courier === prev)) return prev;
        return result.recommendedCourier || result.couriers[0]?.courier || '';
      });

      if (options.applyResolvedLocation) {
        const resolvedStreet =
          result.location.streetAddress ||
          result.location.area ||
          result.location.formattedLocation;
        setShipping((prev) => ({
          ...prev,
          address: resolvedStreet || prev.address,
          city: result.location.city || prev.city,
          postalCode: result.location.postalCode || prev.postalCode,
        }));
      } else if (result.location.postalCode && !shipping.postalCode.trim()) {
        setShipping((prev) => ({
          ...prev,
          postalCode: prev.postalCode.trim() || result.location.postalCode,
        }));
      }

      const finalCity = (
        result.location.city ||
        options.city ||
        shipping.city ||
        ''
      )
        .trim()
        .toLowerCase();
      if (finalCity) {
        lastFetchedSignatureRef.current = `${finalCity}|${parcelWeightKg}|${originCityClean.toLowerCase()}`;
      }
    } catch (err) {
      if (controller.signal.aborted || seq !== lookupSeqRef.current) return;
      setRatesError(
        err instanceof Error
          ? err.message
          : 'Could not collect Google delivery rates for this location.'
      );
    } finally {
      if (seq === lookupSeqRef.current) {
        setRatesLoading(false);
      }
    }
  };

  const handleDetectGpsLocation = async () => {
    setGpsDetecting(true);
    setRatesError(null);
    try {
      const coords = await detectBrowserCoordinates();
      await runGoogleDeliveryLookup({
        latitude: coords.latitude,
        longitude: coords.longitude,
        applyResolvedLocation: true,
      });
    } catch (err) {
      setRatesError(
        err instanceof Error
          ? err.message
          : 'Could not detect GPS location right now.'
      );
    } finally {
      setGpsDetecting(false);
    }
  };

  // Automatically collect Google delivery rates whenever a valid city is known in checkout or saved profile
  useEffect(() => {
    if (!isOpen || selectedItems.length === 0 || step === 'receipt') return;
    const cleanCity = shipping.city.trim();
    if (cleanCity.length < 3) return;
    const sig = `${cleanCity.toLowerCase()}|${parcelWeightKg}|${originCityClean.toLowerCase()}`;
    if (lastFetchedSignatureRef.current === sig) return;

    const timer = window.setTimeout(() => {
      void runGoogleDeliveryLookup({
        city: cleanCity,
        address: shipping.address.trim() || undefined,
        postalCode: shipping.postalCode.trim() || undefined,
        signature: sig,
      });
    }, step === 'checkout' ? 650 : 900);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, step, shipping.city, parcelWeightKg, originCityClean, selectedItems.length]);

  if (!isOpen) return null;
  const selectedUnitCount = selectedItems.reduce(
    (sum, item) => sum + item.quantity,
    0
  );
  const allSelected =
    resolvedItems.length > 0 && selectedItems.length === resolvedItems.length;

  const freeThreshold = Math.max(0, checkoutConfig.freeShippingThreshold);
  const standardFee = Math.max(0, checkoutConfig.standardShippingFee);

  const rawSelectedSubtotal = selectedItems.reduce(
    (sum, item) => sum + item.lineTotal,
    0
  );
  const matchedApplied = appliedPromo ? findCouponMatch(appliedPromo) : null;
  const discountRate = matchedApplied
    ? Math.min(90, Math.max(0, matchedApplied.discountPercent)) / 100
    : 0;
  const meetsPromoMin =
    !matchedApplied ||
    rawSelectedSubtotal >= (matchedApplied.minOrderAmount ?? 0);
  const discount =
    matchedApplied && meetsPromoMin && selectedItems.length > 0
      ? Math.round(rawSelectedSubtotal * discountRate)
      : 0;
  const discountedSubtotal = Math.max(0, rawSelectedSubtotal - discount);

  const cityInputLower = shipping.city.trim().toLowerCase();
  const matchedCityRate = cityInputLower
    ? (checkoutConfig.cityShippingRates ?? []).find(
        (r) => r.city.trim().toLowerCase() === cityInputLower
      )
    : undefined;

  const googleLocationMatchesCity =
    Boolean(googleRatesResult) &&
    (!cityInputLower ||
      googleRatesResult!.location.city.trim().toLowerCase() === cityInputLower ||
      googleRatesResult!.location.formattedLocation
        .toLowerCase()
        .includes(cityInputLower) ||
      googleRatesResult!.location.resolvedVia === 'gps-maps');

  const activeSelectedCourier = googleLocationMatchesCity
    ? googleRatesResult!.couriers.find(
        (c) => c.courier === selectedCourierName
      ) ?? googleRatesResult!.couriers[0] ?? null
    : null;

  const effectiveThreshold = matchedCityRate?.freeAbove ?? freeThreshold;
  const effectiveShippingFee = activeSelectedCourier
    ? activeSelectedCourier.estimatedFeePkr
    : (matchedCityRate?.fee ?? standardFee);

  const qualifiesFreeShipping =
    selectedItems.length > 0 &&
    effectiveThreshold > 0 &&
    discountedSubtotal >= effectiveThreshold;
  const shippingCost =
    selectedItems.length === 0
      ? 0
      : qualifiesFreeShipping
        ? 0
        : effectiveShippingFee;
  const total = discountedSubtotal + shippingCost;

  // Group items by category (matching marketplace store sections in screenshot)
  const groupedSections: Array<{
    category: string;
    items: typeof resolvedItems;
  }> = [];
  const groupMap = new Map<string, typeof resolvedItems>();
  for (const entry of resolvedItems) {
    const cat = entry.product.category || storeName;
    const bucket = groupMap.get(cat);
    if (bucket) {
      bucket.push(entry);
    } else {
      const nextBucket = [entry];
      groupMap.set(cat, nextBucket);
      groupedSections.push({ category: cat, items: nextBucket });
    }
  }

  const toggleItemSelection = (key: string) => {
    setSelectionHint(null);
    setConfirmDeleteOpen(false);
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleGroupSelection = (groupItems: typeof resolvedItems) => {
    setSelectionHint(null);
    setConfirmDeleteOpen(false);
    const groupKeys = groupItems.map((i) => i.key);
    const allGroupChecked = groupKeys.every((k) => selectedSet.has(k));
    setSelectedKeys((prev) => {
      if (allGroupChecked) {
        const removeSet = new Set(groupKeys);
        return prev.filter((k) => !removeSet.has(k));
      }
      return Array.from(new Set([...prev, ...groupKeys]));
    });
  };

  const toggleSelectAll = () => {
    setSelectionHint(null);
    setConfirmDeleteOpen(false);
    if (allSelected) {
      setSelectedKeys([]);
    } else {
      setSelectedKeys(resolvedItems.map((i) => i.key));
    }
  };

  const handleTrashClick = () => {
    if (resolvedItems.length === 0) return;
    if (selectedItems.length === 0) {
      setSelectionHint('Select at least one item checkbox to remove.');
      return;
    }
    setSelectionHint(null);
    setConfirmDeleteOpen((prev) => !prev);
  };

  const handleConfirmDeleteSelected = () => {
    const targets = selectedItems.map((entry) => ({
      productId: entry.product.id,
      variantId: entry.variant.id,
    }));
    if (onRemoveItems) {
      onRemoveItems(targets);
    } else {
      for (const target of targets) {
        onRemoveItem(target.productId, target.variantId);
      }
    }
    setSelectedKeys([]);
    setConfirmDeleteOpen(false);
  };

  const applyVoucherCode = (rawCode: string) => {
    const matched = findCouponMatch(rawCode);
    if (!rawCode.trim()) return;
    if (matched) {
      setPromoInput(matched.code);
      setAppliedPromo(matched.code);
      setPromoFeedback(
        matched.minOrderAmount > 0 && rawSelectedSubtotal < matched.minOrderAmount
          ? `${matched.code} saved — add ${formatPKR(matched.minOrderAmount - rawSelectedSubtotal)} more to unlock ${matched.discountPercent}% off.`
          : `${matched.code} applied — ${matched.discountPercent}% off your selected items.`
      );
      setIsVoucherSheetOpen(false);
    } else {
      setPromoFeedback(
        activePromoCode
          ? `Code not recognized. Try ${activePromoCode} for ${checkoutConfig.promoDiscountPercent}% off.`
          : 'Voucher code not recognized.'
      );
    }
  };

  const handleApplyPromo = () => {
    applyVoucherCode(promoInput);
  };

  const handleProceedToCheckout = () => {
    if (selectedItems.length === 0) {
      setSelectionHint('Select at least one item to proceed to checkout.');
      return;
    }
    setSelectionHint(null);
    setStep('checkout');
  };

  const handlePlaceOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmittingOrder || selectedItems.length === 0) return;
    if (
      !shipping.fullName.trim() ||
      shipping.email.trim().length < 3 ||
      shipping.phone.trim().length < 6 ||
      shipping.address.trim().length < 3 ||
      shipping.city.trim().length < 2 ||
      shipping.postalCode.trim().length < 2
    ) {
      setFormError(
        'Please complete all required delivery fields (including a valid phone number, address, city, and postal code).'
      );
      return;
    }

    const storeEasypaisaDigits =
      normalizePkMobileDigits(checkoutConfig.easypaisaNumber || '03261999102') ||
      '03261999102';

    if (paymentMethod === 'wallet') {
      if (walletMode === 'easypaisa-advance') {
        if (!easypaisaDetection?.verified) {
          if (
            easypaisaPermissionGranted &&
            (easypaisaSmsText.trim() || easypaisaTidInput.trim() || easypaisaReceiptData)
          ) {
            setFormError(
              'Tap "Detect & Verify Payment" to verify your advance transfer before placing the order.'
            );
          } else {
            setFormError(
              `Send advance amount to Easypaisa ${storeEasypaisaDigits}, grant detection permission to verify your transfer, or choose Cash on Delivery.`
            );
          }
          return;
        }
      } else if (walletNumber.replace(/\D/g, '').length < 10) {
        setFormError(
          'Enter a valid JazzCash or Easypaisa mobile number (e.g., 0300 1234567) or choose another method.'
        );
        return;
      }
    }

    if (
      paymentMethod === 'card' &&
      cardLastFour.replace(/\D/g, '').length < 4
    ) {
      setFormError(
        'Enter at least the last 4 digits of your card or choose Easypaisa Advance or Cash on Delivery.'
      );
      return;
    }

    const orderNum = `FG-${Math.floor(10000 + Math.random() * 90000)}`;
    const deliveryNoteParts: string[] = [];
    if (paymentMethod === 'wallet' && easypaisaDetection?.verified) {
      deliveryNoteParts.push(
        `Easypaisa Paid (${storeEasypaisaDigits}) TID:${easypaisaDetection.transactionId} Rs.${easypaisaDetection.amountPkr}`
      );
    }
    if (activeSelectedCourier) {
      deliveryNoteParts.push(
        `Courier: ${activeSelectedCourier.courier} (${activeSelectedCourier.serviceName}) · ${parcelWeightKg}kg · Google Rate: ${formatPKR(activeSelectedCourier.estimatedFeePkr)}`
      );
      if (qualifiesFreeShipping) {
        deliveryNoteParts.push('(Waived by Free Shipping)');
      }
    } else if (shipping.city.trim()) {
      deliveryNoteParts.push(
        `City: ${shipping.city.trim()} · Parcel ${parcelWeightKg}kg`
      );
    }
    const orderNoteText = deliveryNoteParts.join(' | ').trim().slice(0, 300);

    const newOrder: OrderRecord = {
      orderNumber: orderNum,
      createdAt: new Date().toLocaleDateString('en-PK', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      status: 'Confirmed — Preparing Shipment',
      items: selectedItems.map((entry) => ({
        productId: entry.product.id,
        name: entry.product.name,
        variantName: entry.variant.name,
        volume: entry.product.volume,
        unitPrice: entry.unitPrice,
        quantity: entry.quantity,
        imageUrl: entry.product.imageUrl,
        ...(entry.customNote && entry.customNote.trim()
          ? { customNote: entry.customNote.trim().slice(0, 240) }
          : {}),
      })),
      subtotal: rawSelectedSubtotal,
      discount,
      shippingCost,
      total,
      paymentMethod,
      shipping: { ...shipping },
      ...(orderNoteText ? { orderNote: orderNoteText } : {}),
    };

    setFormError(null);
    setIsSubmittingOrder(true);
    setWhatsappStatus('sending');

    try {
      const result = await Promise.resolve(onOrderConfirmed(newOrder));
      if (selectedItems.length === resolvedItems.length) {
        onClearCart();
      } else if (onRemoveItems) {
        onRemoveItems(
          selectedItems.map((entry) => ({
            productId: entry.product.id,
            variantId: entry.variant.id,
          }))
        );
      } else {
        for (const entry of selectedItems) {
          onRemoveItem(entry.product.id, entry.variant.id);
        }
      }
      setAppliedPromo(null);
      setPromoInput('');
      setPromoFeedback(null);
      setEasypaisaDetection(null);
      setEasypaisaSmsText('');
      setEasypaisaTidInput('');
      setEasypaisaReceiptPreview(null);
      setEasypaisaReceiptData(null);
      setEasypaisaDetectError(null);
      setStep('receipt');
      if (result && result.deliveredAutomatically) {
        setWhatsappStatus('auto-sent');
      } else {
        setWhatsappStatus('manual-ready');
      }
    } catch {
      setWhatsappStatus('idle');
      setFormError(
        'Could not submit your order right now. Please check your internet connection and tap Place Order again.'
      );
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="My Cart and Checkout"
      className={`storefront-canvas fixed inset-x-0 top-0 ${
        hasBottomNavBar ? 'bottom-12 sm:bottom-14' : 'bottom-0'
      } ${
        isVoucherSheetOpen || variantPickerTarget ? 'z-50' : 'z-40'
      } flex flex-col`}
    >
      <div className="w-full max-w-3xl mx-auto h-full bg-transparent sm:border-x sm:border-white/55 flex flex-col overflow-hidden">
        {/* TOP FROSTED GLASS HEADER BAR */}
        <header className="px-3.5 sm:px-5 h-14 glass-surface border-x-0 border-t-0 flex items-center justify-between gap-2.5 shrink-0">
          {step === 'bag' ? (
            <>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Back to store"
                  className="glass-btn-contrary-frost group w-9 h-9 rounded-full flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                >
                  <ArrowLeft className="w-4 h-4 sm:w-[18px] sm:h-[18px] transition-transform duration-200 group-hover:-translate-x-0.5" strokeWidth={2} />
                </button>
                <h2 className="text-lg sm:text-xl font-semibold text-[#0F172A] tracking-tight whitespace-nowrap">
                  My Cart
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setIsVoucherSheetOpen(true)}
                className="glass-btn-contrary-frost group flex-1 max-w-sm h-9 px-3.5 rounded-full flex items-center justify-between gap-2 text-xs sm:text-sm cursor-pointer min-w-0"
              >
                <span className="truncate font-medium">
                  {appliedPromo
                    ? `Voucher: ${appliedPromo} applied`
                    : 'View my voucher'}
                </span>
                <ChevronRight
                  className="w-4 h-4 text-[var(--accent)] shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
                  strokeWidth={2}
                />
              </button>

              <button
                type="button"
                onClick={handleTrashClick}
                aria-label="Remove selected items"
                title="Remove selected items"
                className="glass-btn-contrary-frost group w-9 h-9 rounded-full flex items-center justify-center cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              >
                <Trash2 className="w-[17px] h-[17px] transition-all duration-200 group-hover:scale-110 group-hover:text-rose-600" strokeWidth={1.9} />
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2.5">
                {step === 'checkout' && (
                  <button
                    type="button"
                    onClick={() => setStep('bag')}
                    aria-label="Back to cart"
                    className="glass-btn-contrary-frost group w-9 h-9 rounded-full flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                  >
                    <ArrowLeft className="w-4 h-4 sm:w-[18px] sm:h-[18px] transition-transform duration-200 group-hover:-translate-x-0.5" />
                  </button>
                )}
                <h2 className="text-lg sm:text-xl font-semibold text-[#0F172A]">
                  {step === 'checkout' ? 'Checkout' : 'Order Confirmation'}
                </h2>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close cart"
                className="glass-btn-contrary-frost group w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4 transition-transform duration-200 group-hover:scale-110 group-hover:rotate-90" />
              </button>
            </>
          )}
        </header>

        {/* STEP 1: FROSTED GLASS BAG VIEW */}
        {step === 'bag' && (
          <>
            {confirmDeleteOpen && (
              <div
                role="alert"
                className="mx-3 sm:mx-4 mt-3 px-4 py-2.5 rounded-2xl glass-surface border-rose-300/80 flex items-center justify-between gap-3 text-xs shrink-0"
              >
                <span className="font-medium text-[#0F172A]">
                  Remove {selectedItems.length} selected{' '}
                  {selectedItems.length === 1 ? 'item' : 'items'} from My Cart?
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(false)}
                    className="glass-btn-contrary-frost px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteSelected}
                    className="glass-btn-primary px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
            )}

            {selectionHint && (
              <div
                role="status"
                className="mx-3 sm:mx-4 mt-3 px-4 py-2 rounded-2xl glass-surface flex items-center justify-between gap-2 text-xs text-[var(--accent)] font-medium shrink-0"
              >
                <span>{selectionHint}</span>
                <button
                  type="button"
                  onClick={() => setSelectionHint(null)}
                  className="p-0.5 text-[var(--accent)] hover:opacity-75 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-3">
              {resolvedItems.length === 0 ? (
                <div className="h-full flex items-center justify-center py-8">
                  <div className="glass-surface rounded-3xl max-w-md w-full flex flex-col items-center justify-center text-center px-6 py-12">
                    <span className="w-14 h-14 rounded-2xl bg-rose-500/12 border border-white/80 flex items-center justify-center text-[var(--accent)] mb-4">
                      <ShoppingBag className="w-7 h-7" strokeWidth={1.6} />
                    </span>
                    <h3 className="text-2xl font-semibold text-[#0F172A] mb-1.5">
                      Your cart is empty
                    </h3>
                    <p className="text-xs sm:text-sm text-[#475569] max-w-xs mb-6 leading-relaxed">
                      Add items from {storeName} boutique, artificial jewellery,
                      dresses, baby wear, fragrance, or cosmetics.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={onClose}
                        className="glass-btn-primary px-6 py-2.5 text-xs sm:text-sm font-bold rounded-xl cursor-pointer"
                      >
                        Continue Shopping
                      </button>
                      {latestOrder && (
                        <button
                          type="button"
                          onClick={() => setStep('receipt')}
                          className="glass-btn-contrary-teal px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl cursor-pointer"
                        >
                          View Order ({latestOrder.orderNumber})
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 pb-4">
                  {groupedSections.map((group) => {
                    const groupKeys = group.items.map((i) => i.key);
                    const checkedCount = groupKeys.filter((k) =>
                      selectedSet.has(k)
                    ).length;
                    const groupAllChecked =
                      groupKeys.length > 0 && checkedCount === groupKeys.length;
                    const groupIndeterminate =
                      checkedCount > 0 && checkedCount < groupKeys.length;

                    return (
                      <section
                        key={group.category}
                        aria-label={`${group.category} cart group`}
                        className="glass-surface rounded-2xl overflow-hidden"
                      >
                        {/* Store / Department Section Header */}
                        <div className="px-3.5 sm:px-4 pt-3 pb-2.5 border-b border-white/70 flex items-center gap-2">
                          <CartCheckbox
                            checked={groupAllChecked}
                            indeterminate={groupIndeterminate}
                            onToggle={() => toggleGroupSelection(group.items)}
                            ariaLabel={`Select all items in ${group.category}`}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (onBrowseCategory) {
                                onClose();
                                onBrowseCategory(group.category);
                              } else {
                                toggleGroupSelection(group.items);
                              }
                            }}
                            className="flex items-center gap-1.5 min-w-0 text-left group cursor-pointer"
                          >
                            <Store
                              className="w-4 h-4 text-[var(--accent)] shrink-0"
                              strokeWidth={1.8}
                            />
                            <span className="font-sans text-sm sm:text-[15px] font-bold text-[#0F172A] truncate group-hover:text-[var(--accent)] transition-colors">
                              {group.category}
                            </span>
                            <ChevronRight
                              className="w-4 h-4 text-[#64748B] shrink-0"
                              strokeWidth={2}
                            />
                          </button>
                        </div>

                        {/* Items in Group */}
                        <ul className="divide-y divide-slate-200/60">
                          {group.items.map((entry) => {
                            const isChecked = selectedSet.has(entry.key);
                            const hasCompare =
                              typeof entry.product.compareAtPrice === 'number' &&
                              entry.product.compareAtPrice > entry.unitPrice;
                            const hasMultipleVariants =
                              entry.product.variants.length > 1;

                            return (
                              <li
                                key={entry.key}
                                className="px-3.5 sm:px-4 py-3.5 flex items-center gap-2.5 sm:gap-3.5"
                              >
                                <CartCheckbox
                                  checked={isChecked}
                                  onToggle={() => toggleItemSelection(entry.key)}
                                  ariaLabel={`Select ${entry.product.name}`}
                                />

                                <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-white/75 border border-white/90 shadow-xs shrink-0">
                                  <ResilientImage
                                    src={entry.product.imageUrl}
                                    alt={entry.product.name}
                                    mode="thumb"
                                    enableFullPreview
                                    showPreviewBadge={false}
                                    previewItems={[
                                      entry.product.imageUrl,
                                      ...(entry.product.mediaGallery ?? []),
                                    ].map((u) => ({
                                      src: u,
                                      alt: entry.product.name,
                                    }))}
                                    className="w-full h-full object-cover"
                                  />
                                </div>

                                <div className="flex-1 min-w-0 self-stretch flex flex-col justify-between">
                                  <div className="space-y-1">
                                    <p className="font-sans text-xs sm:text-sm font-semibold text-[#0F172A] leading-snug line-clamp-2">
                                      {entry.product.name}
                                    </p>

                                    {hasMultipleVariants ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setVariantPickerTarget({
                                            product: entry.product,
                                            currentVariantId: entry.variant.id,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 max-w-full text-[11px] sm:text-xs text-[#475569] hover:text-[var(--accent)] cursor-pointer"
                                      >
                                        <span className="truncate">
                                          {entry.product.subcategory ||
                                            entry.product.category}{' '}
                                          · Option: {entry.variant.name}
                                        </span>
                                        <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#64748B]" />
                                      </button>
                                    ) : (
                                      <p className="text-[11px] sm:text-xs text-[#475569] truncate">
                                        {entry.product.subcategory ||
                                          entry.product.category}{' '}
                                        · Option: {entry.variant.name}
                                      </p>
                                    )}

                                    {entry.customNote?.trim() && (
                                      <p
                                        title={entry.customNote.trim()}
                                        className="inline-block max-w-full px-2 py-0.5 rounded-md bg-teal-50/90 border border-teal-200/80 text-[11px] font-medium text-teal-800 truncate"
                                      >
                                        Custom Size: {entry.customNote.trim()}
                                      </p>
                                    )}
                                  </div>

                                  <div className="flex items-end justify-between gap-2 pt-2">
                                    <div className="min-w-0">
                                      <p className="text-sm sm:text-base font-bold text-[var(--accent)] tabular-nums leading-tight">
                                        {formatPKR(entry.unitPrice)}
                                      </p>
                                      {hasCompare && (
                                        <p className="text-[11px] text-[#64748B] line-through tabular-nums leading-tight mt-0.5">
                                          {formatPKR(entry.product.compareAtPrice!)}
                                        </p>
                                      )}
                                    </div>

                                    <div className="inline-flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onUpdateQuantity(
                                            entry.product.id,
                                            entry.variant.id,
                                            -1
                                          )
                                        }
                                        aria-label={`Decrease ${entry.product.name} quantity`}
                                        className="glass-btn-contrary-frost group/qty w-8 h-8 rounded-lg flex items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer"
                                      >
                                        <Minus className="w-3.5 h-3.5 transition-transform duration-150 group-hover/qty:scale-110" strokeWidth={2.2} />
                                      </button>
                                      <span
                                        key={entry.quantity}
                                        className="min-w-[26px] text-center text-xs sm:text-sm font-bold text-[#0F172A] tabular-nums animate-btn-pop"
                                      >
                                        {entry.quantity}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onUpdateQuantity(
                                            entry.product.id,
                                            entry.variant.id,
                                            1
                                          )
                                        }
                                        aria-label={`Increase ${entry.product.name} quantity`}
                                        className="glass-btn-contrary-frost group/qty w-8 h-8 rounded-lg flex items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer"
                                      >
                                        <Plus className="w-3.5 h-3.5 transition-transform duration-150 group-hover/qty:scale-110" strokeWidth={2.2} />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>

            {/* STICKY FROSTED GLASS CHECKOUT FOOTER BAR */}
            {resolvedItems.length > 0 && (
              <div className="px-3.5 sm:px-5 py-3 glass-surface border-x-0 border-b-0 flex items-center justify-between gap-2.5 shrink-0">
                <div className="flex items-center gap-1 shrink-0">
                  <CartCheckbox
                    checked={allSelected}
                    indeterminate={
                      selectedItems.length > 0 && !allSelected
                    }
                    onToggle={toggleSelectAll}
                    ariaLabel="Select all cart items"
                  />
                  <button
                    type="button"
                    onClick={toggleSelectAll}
                    className="text-xs sm:text-sm font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
                  >
                    All
                  </button>
                </div>

                <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                  <div className="text-right min-w-0">
                    <p className="text-xs sm:text-sm font-medium text-[#0F172A] whitespace-nowrap">
                      Subtotal:{' '}
                      <span className="font-bold text-[var(--accent)] tabular-nums">
                        {formatPKR(discountedSubtotal)}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#475569] whitespace-nowrap leading-tight">
                      {activeSelectedCourier
                        ? `${activeSelectedCourier.courier}: `
                        : 'Shipping Fee: '}
                      <span className="font-semibold text-[var(--accent)] tabular-nums">
                        {selectedItems.length === 0 || shippingCost === 0
                          ? 'Rs. 0'
                          : formatPKR(shippingCost)}
                      </span>
                      {ratesLoading && (
                        <span className="text-[#475569] ml-1">(checking Google...)</span>
                      )}
                      {discount > 0 && (
                        <span className="text-emerald-700 font-semibold ml-1">
                          (-{formatPKR(discount)})
                        </span>
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleProceedToCheckout}
                    className="glass-btn-primary h-10 sm:h-11 px-5 sm:px-6 text-xs sm:text-sm font-bold rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Check Out({selectedUnitCount})
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* STEP 2: FROSTED GLASS CHECKOUT FORM */}
        {step === 'checkout' && (
          <form
            onSubmit={handlePlaceOrder}
            className="flex-1 flex flex-col overflow-hidden bg-transparent"
          >
            <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="p-3.5 text-xs font-medium text-rose-800 glass-surface border-rose-300 rounded-2xl"
                >
                  {formError}
                </div>
              )}

              {/* Selected Items Brief Summary */}
              <div className="glass-surface rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-[#0F172A]">
                  <span>Order Items ({selectedUnitCount})</span>
                  <span className="text-[var(--accent)] tabular-nums">
                    {formatPKR(discountedSubtotal)}
                  </span>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {selectedItems.map((entry) => (
                    <div
                      key={entry.key}
                      className="flex items-center gap-2 px-2.5 py-1.5 bg-white/75 border border-white/90 rounded-xl shrink-0 max-w-[205px]"
                    >
                      <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0">
                        <ResilientImage
                          src={entry.product.imageUrl}
                          alt={entry.product.name}
                          mode="thumb"
                          enableFullPreview
                          showPreviewBadge={false}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 text-[11px]">
                        <p className="font-semibold text-[#0F172A] truncate">
                          {entry.product.name}
                        </p>
                        <p className="text-[#475569] tabular-nums">
                          x{entry.quantity} · {formatPKR(entry.lineTotal)}
                        </p>
                        {entry.customNote?.trim() && (
                          <p className="text-[10px] font-medium text-teal-800 truncate">
                            Custom Size: {entry.customNote.trim()}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 px-1">
                  <h3 className="font-sans text-xs font-bold uppercase tracking-wider text-[#475569]">
                    Recipient &amp; Delivery Location
                  </h3>
                  <button
                    type="button"
                    disabled={gpsDetecting || ratesLoading}
                    onClick={() => void handleDetectGpsLocation()}
                    className="glass-btn-contrary-navy group inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl disabled:opacity-50 cursor-pointer"
                  >
                    {gpsDetecting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-300" />
                    ) : (
                      <Crosshair className="w-3.5 h-3.5 text-teal-300 transition-transform duration-300 group-hover:rotate-45" />
                    )}
                    <span>
                      {gpsDetecting
                        ? 'Detecting Location...'
                        : 'Use My GPS Location'}
                    </span>
                  </button>
                </div>

                <div className="space-y-3 glass-surface rounded-2xl p-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={shipping.fullName}
                      onChange={(e) =>
                        setShipping({ ...shipping, fullName: e.target.value })
                      }
                      placeholder="Ayesha Khan"
                      className="w-full h-10 px-3 text-sm bg-white/80 backdrop-blur-xs border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        required
                        value={shipping.email}
                        onChange={(e) =>
                          setShipping({ ...shipping, email: e.target.value })
                        }
                        placeholder="ayesha@example.com"
                        className="w-full h-10 px-3 text-sm bg-white/80 backdrop-blur-xs border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                        Phone
                      </label>
                      <input
                        type="tel"
                        required
                        value={shipping.phone}
                        onChange={(e) =>
                          setShipping({ ...shipping, phone: e.target.value })
                        }
                        placeholder="0300 1234567"
                        className="w-full h-10 px-3 text-sm bg-white/80 backdrop-blur-xs border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                      Street Address
                    </label>
                    <input
                      type="text"
                      required
                      value={shipping.address}
                      onChange={(e) =>
                        setShipping({ ...shipping, address: e.target.value })
                      }
                      placeholder="House 14, Street 6, Gulberg III"
                      className="w-full h-10 px-3 text-sm bg-white/80 backdrop-blur-xs border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                        City
                      </label>
                      <input
                        type="text"
                        required
                        value={shipping.city}
                        onChange={(e) =>
                          setShipping({ ...shipping, city: e.target.value })
                        }
                        placeholder="Lahore"
                        className="w-full h-10 px-3 text-sm bg-white/80 backdrop-blur-xs border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                        Postal Code
                      </label>
                      <input
                        type="text"
                        required
                        value={shipping.postalCode}
                        onChange={(e) =>
                          setShipping({
                            ...shipping,
                            postalCode: e.target.value,
                          })
                        }
                        placeholder="54660"
                        className="w-full h-10 px-3 text-sm bg-white/80 backdrop-blur-xs border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* LIVE GOOGLE PARCEL DELIVERY CHARGES & COURIER DATA */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 px-1">
                  <h3 className="font-sans text-xs font-bold uppercase tracking-wider text-[#475569] flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Google Parcel Delivery Rates ({parcelWeightKg} kg)</span>
                  </h3>
                  <button
                    type="button"
                    disabled={ratesLoading || (!shipping.city.trim() && !shipping.address.trim())}
                    onClick={() =>
                      void runGoogleDeliveryLookup({
                        city: shipping.city.trim(),
                        address: shipping.address.trim(),
                        postalCode: shipping.postalCode.trim(),
                      })
                    }
                    className="glass-btn-contrary-frost group inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-xl disabled:opacity-45 cursor-pointer"
                  >
                    {ratesLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin text-[var(--accent)]" />
                    ) : (
                      <Truck className="w-3 h-3 text-[var(--accent)] transition-transform duration-200 group-hover:translate-x-0.5" />
                    )}
                    <span>{ratesLoading ? 'Collecting...' : 'Refresh Google Rates'}</span>
                  </button>
                </div>

                <div className="glass-surface rounded-2xl p-4 space-y-3">
                  {ratesLoading && !googleRatesResult && (
                    <div className="flex items-center gap-2.5 text-xs text-[#475569] py-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)] shrink-0" />
                      <span>
                        Collecting courier delivery rates from Google for{' '}
                        <strong className="text-[#0F172A]">
                          {shipping.city.trim() || 'your location'}
                        </strong>
                        ...
                      </span>
                    </div>
                  )}

                  {ratesError && (
                    <div className="p-2.5 text-xs text-rose-800 bg-rose-50/85 border border-rose-200 rounded-xl flex items-center justify-between gap-2">
                      <span>{ratesError}</span>
                      <button
                        type="button"
                        onClick={() => setRatesError(null)}
                        className="p-0.5 shrink-0 cursor-pointer"
                        aria-label="Dismiss rate error"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {!ratesLoading && !googleRatesResult && !ratesError && (
                    <p className="text-xs text-[#475569] leading-relaxed">
                      Tap{' '}
                      <strong className="text-[#0F172A]">Use My GPS Location</strong>{' '}
                      or type your city above — courier delivery charges from Google will
                      be collected and added to your total automatically.
                    </p>
                  )}

                  {googleRatesResult && (
                    <div className="space-y-3">
                      <div className="p-3 rounded-xl bg-white/65 border border-white/90 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                            <span className="truncate">
                              {googleRatesResult.originCity} →{' '}
                              {googleRatesResult.location.formattedLocation ||
                                googleRatesResult.location.city ||
                                shipping.city}
                            </span>
                          </p>
                          <p className="text-[11px] text-[#475569] mt-0.5">
                            {googleRatesResult.zoneSummary} · Parcel weight:{' '}
                            {googleRatesResult.weightKg} kg
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="text-[11px] text-[#475569]">
                            Applied Parcel Fee
                          </p>
                          <p className="text-sm font-bold text-[var(--accent)] tabular-nums">
                            {qualifiesFreeShipping
                              ? 'Complimentary (Rs. 0)'
                              : formatPKR(shippingCost)}
                          </p>
                          {qualifiesFreeShipping && activeSelectedCourier && (
                            <p className="text-[10px] text-emerald-700 font-medium">
                              {formatPKR(activeSelectedCourier.estimatedFeePkr)} waived
                            </p>
                          )}
                        </div>
                      </div>

                      <p className="text-[11px] text-[#475569] leading-relaxed">
                        {googleRatesResult.summaryNote}
                      </p>

                      <div>
                        <button
                          type="button"
                          onClick={() => setShowAllCouriers((prev) => !prev)}
                          className="w-full flex items-center justify-between text-xs font-semibold text-[#0F172A] py-1 cursor-pointer"
                        >
                          <span>
                            All Google Courier Rates ({googleRatesResult.couriers.length})
                          </span>
                          <ChevronDown
                            className={`w-4 h-4 transition-transform ${
                              showAllCouriers ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        {showAllCouriers && (
                          <div className="mt-2 space-y-2">
                            {googleRatesResult.couriers.map((courier) => {
                              const isChosen =
                                activeSelectedCourier?.courier === courier.courier;
                              return (
                                <button
                                  key={`${courier.courier}-${courier.serviceName}`}
                                  type="button"
                                  onClick={() =>
                                    setSelectedCourierName(courier.courier)
                                  }
                                  className={`w-full p-3 rounded-xl border text-left hover:-translate-y-0.5 active:scale-[0.985] transition-all duration-200 cursor-pointer flex items-start justify-between gap-3 ${
                                    isChosen
                                      ? 'border-[var(--accent)] bg-rose-50/75 shadow-xs'
                                      : 'border-white/85 bg-white/60 hover:bg-white/85'
                                  }`}
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="text-xs font-bold text-[#0F172A]">
                                        {courier.courier}
                                      </span>
                                      <span className="text-[11px] text-[#475569]">
                                        · {courier.serviceName}
                                      </span>
                                      {courier.courier ===
                                        googleRatesResult.recommendedCourier && (
                                        <span className="text-[10px] font-bold text-teal-700">
                                          · Best Rate
                                        </span>
                                      )}
                                      {courier.codAvailable && (
                                        <span className="text-[10px] font-semibold text-emerald-700">
                                          · COD
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-[#475569]">
                                      Est. {courier.estimatedDays} · Base {courier.baseWeightKg}
                                      kg
                                      {courier.extraPerKgPkr > 0
                                        ? ` · +${formatPKR(courier.extraPerKgPkr)}/extra kg`
                                        : ''}
                                    </p>
                                    {courier.notes && (
                                      <p className="text-[10px] text-[#64748B]">
                                        {courier.notes}
                                      </p>
                                    )}
                                  </div>

                                  <div className="text-right shrink-0">
                                    <p className="text-xs sm:text-sm font-bold text-[var(--accent)] tabular-nums">
                                      {formatPKR(courier.estimatedFeePkr)}
                                    </p>
                                    {courier.maxFeePkr > courier.minFeePkr && (
                                      <p className="text-[10px] text-[#64748B] tabular-nums">
                                        {formatPKR(courier.minFeePkr)}–
                                        {formatPKR(courier.maxFeePkr)}
                                      </p>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {googleRatesResult.sources.length > 0 && (
                        <div className="pt-2 border-t border-white/75">
                          <button
                            type="button"
                            onClick={() => setShowGoogleSources((prev) => !prev)}
                            className="text-[11px] font-medium text-[#475569] hover:text-[var(--accent)] underline underline-offset-2 cursor-pointer"
                          >
                            {showGoogleSources
                              ? 'Hide Google Rate & Map Sources'
                              : `View Google Sources (${googleRatesResult.sources.length})`}
                          </button>

                          {showGoogleSources && (
                            <ul className="mt-2 space-y-1">
                              {googleRatesResult.sources.map((src) => {
                                const safeSrcUri = sanitizeSafeHttpUrl(src.uri);
                                if (!safeSrcUri) return null;
                                return (
                                <li key={src.uri}>
                                  <a
                                    href={safeSrcUri}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] text-[#0F172A] hover:text-[var(--accent)] underline underline-offset-2"
                                  >
                                    <span className="truncate max-w-[260px]">
                                      {src.title}
                                    </span>
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <h3 className="font-sans text-xs font-bold uppercase tracking-wider text-[#475569] mb-2.5 px-1">
                  Payment Method (PKR Rs.)
                </h3>
                <div className="glass-surface rounded-2xl p-4 space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('wallet')}
                      aria-pressed={paymentMethod === 'wallet'}
                      className={`py-2.5 px-2 text-xs font-semibold rounded-xl text-center transition-all cursor-pointer ${
                        paymentMethod === 'wallet'
                          ? 'glass-btn-primary'
                          : 'glass-btn-contrary-frost'
                      }`}
                    >
                      Easypaisa / Wallet
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('card')}
                      aria-pressed={paymentMethod === 'card'}
                      className={`py-2.5 px-2 text-xs font-semibold rounded-xl text-center transition-all cursor-pointer whitespace-nowrap ${
                        paymentMethod === 'card'
                          ? 'glass-btn-primary'
                          : 'glass-btn-contrary-frost'
                      }`}
                    >
                      Card (PKR)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('cod')}
                      aria-pressed={paymentMethod === 'cod'}
                      className={`py-2.5 px-2 text-xs font-semibold rounded-xl text-center transition-all cursor-pointer whitespace-nowrap ${
                        paymentMethod === 'cod'
                          ? 'glass-btn-primary'
                          : 'glass-btn-contrary-frost'
                      }`}
                    >
                      Cash on Delivery
                    </button>
                  </div>

                  {paymentMethod === 'wallet' && (() => {
                    const epDigits =
                      normalizePkMobileDigits(
                        checkoutConfig.easypaisaNumber || '03261999102'
                      ) || '03261999102';
                    const epDisplay = formatPkMobileDisplay(epDigits);
                    const epTitle =
                      checkoutConfig.easypaisaAccountTitle?.trim() || storeName;

                    const runEasypaisaVerify = async (override?: {
                      smsText?: string;
                      receiptBase64?: string;
                      receiptMimeType?: string;
                      sourceHint?: 'clipboard_sms' | 'receipt_screenshot' | 'manual_tid';
                      permissionGranted?: boolean;
                    }) => {
                      const perm = override?.permissionGranted ?? easypaisaPermissionGranted;
                      if (!perm) {
                        setEasypaisaDetectError(
                          'Please tick the customer permission box first to allow automatic payment detection.'
                        );
                        return;
                      }
                      setEasypaisaDetecting(true);
                      setEasypaisaDetectError(null);
                      try {
                        const result = await detectEasypaisaAdvancePayment({
                          permissionGranted: true,
                          expectedAmountPkr: total,
                          expectedRecipientNumber: epDigits,
                          senderMobile: walletNumber.trim() || undefined,
                          transactionId: easypaisaTidInput.trim() || undefined,
                          confirmationText:
                            override?.smsText ?? (easypaisaSmsText.trim() || undefined),
                          receiptBase64:
                            override?.receiptBase64 ?? easypaisaReceiptData?.base64,
                          receiptMimeType:
                            override?.receiptMimeType ?? easypaisaReceiptData?.mimeType,
                          sourceHint: override?.sourceHint,
                        });
                        setEasypaisaDetection(result);
                        if (result.transactionId && !easypaisaTidInput) {
                          setEasypaisaTidInput(result.transactionId);
                        }
                        if (result.senderAccount && !walletNumber) {
                          setWalletNumber(result.senderAccount);
                        }
                        setFormError(null);
                      } catch (err) {
                        setEasypaisaDetection(null);
                        setEasypaisaDetectError(
                          err instanceof Error
                            ? err.message
                            : 'Could not verify Easypaisa advance payment.'
                        );
                      } finally {
                        setEasypaisaDetecting(false);
                      }
                    };

                    const handleGrantClipboardAutoDetect = async () => {
                      setEasypaisaPermissionGranted(true);
                      setEasypaisaDetectError(null);
                      setEasypaisaDetecting(true);
                      const clip = await readPaymentClipboardWithPermission();
                      if (clip.ok && clip.text) {
                        setEasypaisaSmsText(clip.text);
                        await runEasypaisaVerify({
                          permissionGranted: true,
                          smsText: clip.text,
                          sourceHint: 'clipboard_sms',
                        });
                        return;
                      }
                      if (
                        easypaisaReceiptData ||
                        easypaisaSmsText.trim() ||
                        easypaisaTidInput.trim()
                      ) {
                        await runEasypaisaVerify({ permissionGranted: true });
                        return;
                      }
                      setEasypaisaDetecting(false);
                      if (clip.error) {
                        setEasypaisaDetectError(clip.error);
                      } else {
                        setEasypaisaDetectError(
                          'Permission granted! Copy your Easypaisa confirmation SMS to clipboard and tap again, or upload your transfer screenshot / TID below.'
                        );
                      }
                    };

                    return (
                      <div className="space-y-3 pt-1">
                        {/* Mode Toggle inside Wallet */}
                        <div className="flex items-center gap-1.5 p-1 bg-white/55 border border-white/80 rounded-xl text-[11px]">
                          <button
                            type="button"
                            onClick={() => setWalletMode('easypaisa-advance')}
                            className={`flex-1 py-1.5 px-2 rounded-lg font-semibold transition-all cursor-pointer ${
                              walletMode === 'easypaisa-advance'
                                ? 'glass-btn-contrary-teal'
                                : 'text-[#475569] hover:text-[#0F172A]'
                            }`}
                          >
                            Easypaisa Advance ({epDigits})
                          </button>
                          <button
                            type="button"
                            onClick={() => setWalletMode('mobile-wallet')}
                            className={`flex-1 py-1.5 px-2 rounded-lg font-semibold transition-all cursor-pointer ${
                              walletMode === 'mobile-wallet'
                                ? 'glass-btn-contrary-navy'
                                : 'text-[#475569] hover:text-[#0F172A]'
                            }`}
                          >
                            JazzCash / Mobile Request
                          </button>
                        </div>

                        {walletMode === 'easypaisa-advance' ? (
                          <div className="rounded-xl border border-teal-200/80 bg-teal-50/45 backdrop-blur-xs p-3.5 space-y-3">
                            {/* Official Easypaisa Number Banner */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-teal-200/70">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0 shadow-xs">
                                  <Wallet className="w-4 h-4" />
                                </span>
                                <div className="min-w-0">
                                  <p className="text-[10px] font-bold uppercase tracking-wider text-teal-800">
                                    Send Advance Money via Easypaisa
                                  </p>
                                  <p className="text-sm sm:text-base font-extrabold text-[#0F172A] tabular-nums">
                                    {epDisplay}
                                  </p>
                                  <p className="text-[11px] text-[#475569] truncate">
                                    Account Title: <strong className="text-[#0F172A]">{epTitle}</strong> · Exact Total:{' '}
                                    <strong className="text-[var(--accent)] tabular-nums">
                                      {formatPKR(total)}
                                    </strong>
                                  </p>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(epDigits);
                                  setEasypaisaCopied(true);
                                  window.setTimeout(() => setEasypaisaCopied(false), 2000);
                                }}
                                className="glass-btn-contrary-frost group inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-teal-800 cursor-pointer shrink-0"
                              >
                                {easypaisaCopied ? (
                                  <Check className="w-3.5 h-3.5 animate-btn-pop" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110" />
                                )}
                                <span>{easypaisaCopied ? 'Copied!' : 'Copy Number'}</span>
                              </button>
                            </div>

                            {/* Customer Permission Consent */}
                            <label className="flex items-start gap-2 text-xs text-[#0F172A] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={easypaisaPermissionGranted}
                                onChange={(e) => {
                                  setEasypaisaPermissionGranted(e.target.checked);
                                  setEasypaisaDetectError(null);
                                }}
                                className="mt-0.5 w-4 h-4 accent-teal-700 rounded shrink-0 cursor-pointer"
                              />
                              <span className="leading-snug">
                                I give permission to automatically detect &amp; verify my Easypaisa advance transfer to{' '}
                                <strong className="tabular-nums">{epDigits}</strong> for this order.
                              </span>
                            </label>

                            {/* Quick Auto-Detect Buttons (Clipboard Permission & Receipt Upload) */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={easypaisaDetecting}
                                onClick={() => void handleGrantClipboardAutoDetect()}
                                className="glass-btn-contrary-teal group py-2.5 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                {easypaisaDetecting ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Sparkles className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110 group-hover:rotate-12" />
                                )}
                                <span>
                                  {easypaisaDetecting
                                    ? 'Detecting Payment...'
                                    : 'Auto-Detect Copied SMS'}
                                </span>
                              </button>

                              <button
                                type="button"
                                disabled={easypaisaDetecting}
                                onClick={() => {
                                  if (!easypaisaPermissionGranted) {
                                    setEasypaisaPermissionGranted(true);
                                  }
                                  easypaisaReceiptInputRef.current?.click();
                                }}
                                className="glass-btn-contrary-frost group py-2.5 px-3 rounded-xl text-teal-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <Upload className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-translate-y-0.5" />
                                <span>Upload Receipt Screenshot</span>
                              </button>
                              <input
                                ref={easypaisaReceiptInputRef}
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = '';
                                  if (!file) return;
                                  setEasypaisaDetectError(null);
                                  try {
                                    const compressed = await compressReceiptImageFile(file);
                                    setEasypaisaReceiptPreview(compressed.previewDataUrl);
                                    setEasypaisaReceiptData({
                                      base64: compressed.base64Data,
                                      mimeType: compressed.mimeType,
                                    });
                                    setEasypaisaPermissionGranted(true);
                                    await runEasypaisaVerify({
                                      permissionGranted: true,
                                      receiptBase64: compressed.base64Data,
                                      receiptMimeType: compressed.mimeType,
                                      sourceHint: 'receipt_screenshot',
                                    });
                                  } catch (err) {
                                    setEasypaisaDetectError(
                                      err instanceof Error
                                        ? err.message
                                        : 'Could not read receipt screenshot.'
                                    );
                                  }
                                }}
                              />
                            </div>

                            {easypaisaReceiptPreview && (
                              <div className="flex items-center gap-2.5 p-2 rounded-xl bg-white/80 border border-teal-200">
                                <img
                                  src={easypaisaReceiptPreview}
                                  alt="Easypaisa receipt preview"
                                  className="w-10 h-10 object-cover rounded-lg border border-white shrink-0"
                                />
                                <p className="text-[11px] text-[#475569] flex-1 truncate">
                                  Receipt screenshot attached for auto-detection
                                </p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEasypaisaReceiptPreview(null);
                                    setEasypaisaReceiptData(null);
                                    setEasypaisaDetection(null);
                                  }}
                                  className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                            )}

                            {/* Manual Paste SMS or TID + Sender */}
                            <div className="space-y-2 pt-1">
                              <textarea
                                rows={2}
                                value={easypaisaSmsText}
                                onChange={(e) => {
                                  setEasypaisaSmsText(e.target.value);
                                  setEasypaisaDetection(null);
                                }}
                                placeholder={`Optional: Paste 3737 / Easypaisa confirmation SMS (e.g., Rs. ${total} sent to ${epDigits} TID: 1234567890)`}
                                className="w-full p-2.5 text-xs bg-white/85 border border-white/90 rounded-xl focus:outline-none focus:border-teal-700"
                              />
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  value={easypaisaTidInput}
                                  onChange={(e) => {
                                    setEasypaisaTidInput(e.target.value);
                                    setEasypaisaDetection(null);
                                  }}
                                  placeholder="Transaction ID (TID)"
                                  aria-label="Easypaisa Transaction ID"
                                  className="h-9 px-2.5 text-xs bg-white/85 border border-white/90 rounded-xl tabular-nums focus:outline-none focus:border-teal-700"
                                />
                                <input
                                  type="tel"
                                  value={walletNumber}
                                  onChange={(e) => setWalletNumber(e.target.value)}
                                  placeholder="Your Easypaisa No. (optional)"
                                  aria-label="Sender Easypaisa number"
                                  className="h-9 px-2.5 text-xs bg-white/85 border border-white/90 rounded-xl tabular-nums focus:outline-none focus:border-teal-700"
                                />
                              </div>

                              {(easypaisaSmsText.trim() || easypaisaTidInput.trim()) &&
                                !easypaisaDetection?.verified && (
                                  <button
                                    type="button"
                                    disabled={easypaisaDetecting}
                                    onClick={() => void runEasypaisaVerify()}
                                    className="glass-btn-contrary-navy w-full py-2.5 px-3 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60"
                                  >
                                    {easypaisaDetecting
                                      ? 'Verifying Easypaisa Payment...'
                                      : 'Detect & Verify Payment'}
                                  </button>
                                )}
                            </div>

                            {easypaisaDetectError && (
                              <div
                                role="alert"
                                className="p-2.5 rounded-xl bg-rose-50/90 border border-rose-200 text-[11px] text-rose-800"
                              >
                                {easypaisaDetectError}
                              </div>
                            )}

                            {easypaisaDetection?.verified && (
                              <div
                                role="status"
                                className="p-3 rounded-xl bg-white/85 border border-emerald-400 flex items-start gap-2 text-xs text-emerald-950"
                              >
                                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                                <div className="min-w-0 space-y-0.5">
                                  <p className="font-bold text-emerald-800">
                                    Advance Payment Detected &amp; Verified
                                  </p>
                                  <p className="text-[11px] text-[#334155] tabular-nums">
                                    {easypaisaDetection.summary}
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div>
                            <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                              JazzCash / Easypaisa Mobile Number
                            </label>
                            <input
                              type="tel"
                              value={walletNumber}
                              onChange={(e) => setWalletNumber(e.target.value)}
                              placeholder="0300 1234567"
                              className="w-full h-10 px-3 text-sm bg-white/80 border border-white/90 rounded-xl tabular-nums focus:outline-none focus:border-[var(--accent)]"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {paymentMethod === 'card' && (
                    <div>
                      <label className="block text-xs font-semibold text-[#0F172A] mb-1">
                        Visa / Mastercard / PayPak Card Number
                      </label>
                      <input
                        type="text"
                        value={cardLastFour}
                        onChange={(e) => setCardLastFour(e.target.value)}
                        placeholder="4242 4242 4242 4242"
                        className="w-full h-10 px-3 text-sm bg-white/80 border border-white/90 rounded-xl tabular-nums focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                  )}

                  {paymentMethod === 'cod' && (
                    <p className="text-xs text-[#475569] leading-relaxed bg-white/60 border border-white/85 p-3 rounded-xl">
                      Pay{' '}
                      <span className="font-bold text-[var(--accent)] tabular-nums">
                        {formatPKR(total)}
                      </span>{' '}
                      in cash upon courier arrival.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3 glass-surface border-x-0 border-b-0 flex items-center justify-between gap-4 shrink-0">
              <div>
                <p className="text-xs text-[#475569]">
                  Total Due{' '}
                  {shippingCost === 0
                    ? '(Free Shipping)'
                    : `(incl. ${formatPKR(shippingCost)} shipping)`}
                </p>
                <p className="text-base sm:text-lg font-bold text-[var(--accent)] tabular-nums">
                  {formatPKR(total)}
                </p>
              </div>
              <button
                type="submit"
                disabled={isSubmittingOrder}
                className="glass-btn-primary h-11 px-6 inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-bold rounded-xl disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSubmittingOrder && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {isSubmittingOrder ? 'Placing Order...' : 'Place Order'}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* STEP 3: FROSTED GLASS ORDER CONFIRMATION RECEIPT */}
        {step === 'receipt' && latestOrder && (
          <div className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-5 space-y-4 bg-transparent">
            <div className="p-5 glass-surface rounded-2xl">
              <div className="flex items-center gap-2 text-[var(--accent)] mb-2">
                <CheckCircle2 className="w-5 h-5" strokeWidth={1.75} />
                <span className="text-xs font-bold uppercase tracking-wider">
                  {latestOrder.status}
                </span>
              </div>
              <h3 className="text-2xl font-semibold text-[#0F172A] tabular-nums">
                Order #{latestOrder.orderNumber}
              </h3>
              <p className="text-xs text-[#475569] mt-1">
                Placed on {latestOrder.createdAt}{' '}
                <span aria-hidden="true">·</span>{' '}
                {latestOrder.paymentMethod === 'cod'
                  ? 'Cash on Delivery (PKR)'
                  : latestOrder.paymentMethod === 'wallet'
                    ? 'JazzCash / Easypaisa Verified (PKR)'
                    : 'Card Payment Verified (PKR)'}
              </p>
            </div>

            <div>
              <h4 className="font-sans text-xs font-bold uppercase tracking-wider text-[#475569] mb-2 px-1">
                Shipping Destination
              </h4>
              <div className="text-sm text-[#0F172A] space-y-0.5 glass-surface rounded-2xl p-4">
                <p className="font-semibold">{latestOrder.shipping.fullName}</p>
                <p className="text-xs text-[#475569]">
                  {latestOrder.shipping.address}
                </p>
                <p className="text-xs text-[#475569]">
                  {latestOrder.shipping.city}, {latestOrder.shipping.postalCode}
                </p>
                <p className="text-xs text-[#475569] pt-1">
                  {latestOrder.shipping.email}{' '}
                  <span aria-hidden="true">·</span>{' '}
                  {latestOrder.shipping.phone}
                </p>
              </div>
            </div>

            <div>
              <h4 className="font-sans text-xs font-bold uppercase tracking-wider text-[#475569] mb-2 px-1">
                Itemized Receipt
              </h4>
              <div className="glass-surface rounded-2xl p-4">
                <ul className="divide-y divide-slate-200/70">
                  {latestOrder.items.map((item) => (
                    <li
                      key={`${item.productId}-${item.variantName}`}
                      className="py-3 first:pt-0 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F172A] truncate">
                          {item.name}
                        </p>
                        <p className="text-[#475569]">
                          {item.variantName} <span aria-hidden="true">·</span> Qty{' '}
                          <span className="tabular-nums">{item.quantity}</span>
                        </p>
                        {item.customNote?.trim() && (
                          <p className="text-[11px] font-medium text-teal-800 mt-0.5">
                            Custom Size: {item.customNote.trim()}
                          </p>
                        )}
                      </div>
                      <span className="font-bold text-[var(--accent)] tabular-nums shrink-0">
                        {formatPKR(item.unitPrice * item.quantity)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 pt-3 border-t border-slate-200/70 space-y-1.5 text-xs">
                  <div className="flex justify-between text-[#475569]">
                    <span>Subtotal</span>
                    <span className="tabular-nums">
                      {formatPKR(latestOrder.subtotal)}
                    </span>
                  </div>
                  {latestOrder.discount > 0 && (
                    <div className="flex justify-between text-[var(--accent)] font-medium">
                      <span>Discount</span>
                      <span className="tabular-nums">
                        -{formatPKR(latestOrder.discount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#475569]">
                    <span>Shipping</span>
                    <span className="tabular-nums">
                      {latestOrder.shippingCost === 0
                        ? 'Complimentary'
                        : formatPKR(latestOrder.shippingCost)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-[#0F172A] pt-2 border-t border-slate-200/70">
                    <span>Total (PKR)</span>
                    <span className="text-[var(--accent)] tabular-nums">
                      {formatPKR(latestOrder.total)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {(() => {
              const orderWhatsappUrl = buildOrderWhatsAppUrl(
                storeWhatsappNumber,
                latestOrder,
                storeName
              );

              return (
                <div className="p-4 glass-surface rounded-2xl space-y-3">
                  <div className="flex items-start gap-2.5">
                    {whatsappStatus === 'sending' ? (
                      <Loader2 className="w-4 h-4 text-[var(--accent)] animate-spin mt-0.5 shrink-0" />
                    ) : (
                      <WhatsAppIcon className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" />
                    )}
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-[#0F172A]">
                        {whatsappStatus === 'sending'
                          ? `Sending order details to ${storeName} on WhatsApp...`
                          : whatsappStatus === 'auto-sent'
                            ? `Delivered automatically to ${storeName} on WhatsApp`
                            : orderWhatsappUrl
                              ? `WhatsApp Order Confirmation (${storeName})`
                              : `Order recorded for ${storeName}`}
                      </p>
                      <p className="text-[11px] text-[#475569] leading-relaxed">
                        {whatsappStatus === 'auto-sent'
                          ? 'Your name, delivery address, phone number, and itemized order were sent directly to our WhatsApp desk.'
                          : orderWhatsappUrl
                            ? 'Tap below to send your pre-filled customer details and order summary directly to our WhatsApp desk.'
                            : 'Your order is saved in our store ledger for dispatch.'}
                      </p>
                    </div>
                  </div>

                  {orderWhatsappUrl && (
                    <a
                      href={orderWhatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`w-full py-2.5 px-4 inline-flex items-center justify-center gap-2 text-xs font-semibold rounded-xl ${
                        whatsappStatus === 'auto-sent'
                          ? 'glass-btn-contrary-frost'
                          : 'glass-btn-contrary-teal'
                      }`}
                    >
                      <WhatsAppIcon className="w-3.5 h-3.5" />
                      <span>
                        {whatsappStatus === 'auto-sent'
                          ? 'Open Order Copy on WhatsApp'
                          : 'Send Order Details on WhatsApp'}
                      </span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              );
            })()}

            {receiptCancelSuccess && (
              <div
                role="status"
                className="p-3.5 rounded-2xl bg-emerald-50/85 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-start gap-2 backdrop-blur-xs"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{receiptCancelSuccess}</span>
              </div>
            )}

            {canCustomerCancelOrder(latestOrder.status) && (
              <div className="p-4 glass-surface border-rose-200/90 rounded-2xl space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#0F172A]">
                      Need to Cancel This Order?
                    </p>
                    <p className="text-[11px] text-[#475569] mt-0.5 leading-relaxed">
                      {latestOrder.paymentMethod !== 'cod'
                        ? `Already paid (${formatPKR(latestOrder.total)})? You can still cancel now and request a full refund.`
                        : 'Cancel anytime before delivery if you placed it by mistake.'}
                    </p>
                  </div>
                  {!isReceiptCancelOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptCancelError(null);
                        setReceiptRefundAccount(latestOrder.shipping.phone || '');
                        setIsReceiptCancelOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50/90 border border-rose-300 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer shrink-0"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Cancel Order</span>
                    </button>
                  )}
                </div>

                {isReceiptCancelOpen && (
                  <div className="pt-3 border-t border-slate-200/70 space-y-3">
                    {isSignedInCustomer && latestOrder.customerUid && onCancelOrder ? (
                      <>
                        <div className="space-y-1.5">
                          <label className="block text-[11px] font-semibold text-[#0F172A]">
                            Cancellation Reason
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              'Ordered by mistake',
                              'Changed my mind',
                              'Wrong size or shade',
                              'Update delivery details',
                            ].map((reason) => (
                              <button
                                key={reason}
                                type="button"
                                onClick={() => setReceiptCancelReason(reason)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                                  receiptCancelReason === reason
                                    ? 'glass-btn-contrary-navy'
                                    : 'glass-btn-contrary-frost'
                                }`}
                              >
                                {reason}
                              </button>
                            ))}
                          </div>
                        </div>

                        {latestOrder.paymentMethod === 'wallet' && (
                          <div>
                            <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                              Easypaisa / JazzCash Number for Full Refund
                            </label>
                            <input
                              type="tel"
                              maxLength={40}
                              value={receiptRefundAccount}
                              onChange={(e) => setReceiptRefundAccount(e.target.value)}
                              placeholder={latestOrder.shipping.phone || '03XX-XXXXXXX'}
                              className="w-full h-9 px-3 text-xs bg-white/85 border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                            />
                          </div>
                        )}

                        {receiptCancelError && (
                          <p className="text-xs text-rose-700 font-medium">
                            {receiptCancelError}
                          </p>
                        )}

                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={cancellingReceiptOrder}
                            onClick={() => setIsReceiptCancelOpen(false)}
                            className="glass-btn-contrary-frost px-3 py-1.5 text-xs font-semibold rounded-xl cursor-pointer"
                          >
                            Keep Order
                          </button>
                          <button
                            type="button"
                            disabled={cancellingReceiptOrder}
                            onClick={async () => {
                              setCancellingReceiptOrder(true);
                              setReceiptCancelError(null);
                              const res = await onCancelOrder(latestOrder.orderNumber, {
                                reason: receiptCancelReason,
                                refundAccount:
                                  latestOrder.paymentMethod === 'wallet'
                                    ? receiptRefundAccount.trim()
                                    : undefined,
                              });
                              setCancellingReceiptOrder(false);
                              if (!res.ok) {
                                setReceiptCancelError(
                                  res.error || 'Could not cancel order right now.'
                                );
                                return;
                              }
                              setIsReceiptCancelOpen(false);
                              setReceiptCancelSuccess(
                                latestOrder.paymentMethod !== 'cod'
                                  ? `Order #${latestOrder.orderNumber} cancelled. Full refund request logged.`
                                  : `Order #${latestOrder.orderNumber} has been cancelled.`
                              );
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-red-600/90 backdrop-blur-xs rounded-xl hover:bg-red-700 cursor-pointer disabled:opacity-60"
                          >
                            {cancellingReceiptOrder && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            )}
                            <span>
                              {cancellingReceiptOrder
                                ? 'Cancelling...'
                                : 'Confirm Cancel Order'}
                            </span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2.5 text-xs text-[#475569]">
                        <p>
                          Guest checkout orders are cancelled via WhatsApp verification so no one else can cancel your parcel.
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          {(() => {
                            const cancelWa = buildWhatsAppUrl(
                              storeWhatsappNumber,
                              `Assalam-o-Alaikum ${storeName}, please CANCEL my Order #${latestOrder.orderNumber} (Total: ${formatPKR(latestOrder.total)}, Payment: ${latestOrder.paymentMethod.toUpperCase()}). Name: ${latestOrder.shipping.fullName}, Phone: ${latestOrder.shipping.phone}.`
                            );
                            return cancelWa ? (
                              <a
                                href={cancelWa}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600/90 text-white text-xs font-bold hover:bg-red-700"
                              >
                                <WhatsAppIcon className="w-3.5 h-3.5" />
                                <span>Request Cancel on WhatsApp</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : null;
                          })()}
                          <button
                            type="button"
                            onClick={() => setIsReceiptCancelOpen(false)}
                            className="glass-btn-contrary-frost px-3 py-2 text-xs font-semibold rounded-xl cursor-pointer"
                          >
                            Keep Order
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2.5 pb-4">
              {onOpenAccount && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAccount(latestOrder.orderNumber);
                  }}
                  className="glass-btn-contrary-navy group w-full py-3 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold rounded-xl cursor-pointer"
                >
                  <Truck className="w-4 h-4 text-teal-300 transition-transform duration-200 group-hover:translate-x-0.5" />
                  <span>Track Order in My Account</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="glass-btn-primary w-full py-3 px-4 text-sm font-bold rounded-xl cursor-pointer"
              >
                Return to Storefront
              </button>
            </div>
          </div>
        )}
      </div>

      {/* VIEW MY VOUCHER SHEET */}
      {isVoucherSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="My Vouchers & Promo Codes"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setIsVoucherSheetOpen(false)}
        >
          <div
            className="w-full sm:max-w-md glass-surface rounded-t-3xl sm:rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-white/75 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-[var(--accent)]" />
                <h3 className="font-sans text-sm font-bold text-[#0F172A]">
                  My Vouchers &amp; Promo Codes
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsVoucherSheetOpen(false)}
                aria-label="Close vouchers"
                className="glass-btn-contrary-frost p-1.5 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  placeholder="Enter voucher or promo code"
                  aria-label="Voucher code"
                  className="flex-1 h-10 px-3 text-xs bg-white/85 border border-white/90 rounded-xl focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={handleApplyPromo}
                  className="glass-btn-primary px-4 h-10 text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
                >
                  Apply
                </button>
              </div>

              {promoFeedback && (
                <p className="text-xs text-[var(--accent)] font-semibold">
                  {promoFeedback}
                </p>
              )}

              {availableVouchers.length > 0 ? (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                    Available Store Vouchers
                  </p>
                  {availableVouchers.map((voucher) => {
                    const isApplied = appliedPromo === voucher.code;
                    return (
                      <div
                        key={voucher.code}
                        className="p-3 rounded-xl border border-rose-200/80 bg-rose-50/55 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-bold text-[var(--accent)] tabular-nums">
                            {voucher.discountPercent}% OFF · {voucher.code}
                          </p>
                          <p className="text-[11px] text-[#475569]">
                            {voucher.minOrderAmount > 0
                              ? `Min. spend ${formatPKR(voucher.minOrderAmount)}`
                              : 'Valid on all selected cart items'}
                          </p>
                        </div>
                        {isApplied ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAppliedPromo(null);
                              setPromoFeedback(null);
                            }}
                            className="glass-btn-contrary-frost px-3 py-1.5 text-xs font-semibold text-[var(--accent)] rounded-xl cursor-pointer"
                          >
                            Remove
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => applyVoucherCode(voucher.code)}
                            className="glass-btn-primary px-3.5 py-1.5 text-xs font-bold rounded-xl cursor-pointer"
                          >
                            Apply
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#475569]">
                  No active store vouchers right now. Enter a promo code above
                  if you have one.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* INLINE VARIANT SWITCHER MODAL */}
      {variantPickerTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Select Product Option"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/45 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setVariantPickerTarget(null)}
        >
          <div
            className="w-full sm:max-w-md glass-surface rounded-t-3xl sm:rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-white/75 flex items-center justify-between gap-2">
              <h3 className="font-sans text-sm font-bold text-[#0F172A] truncate">
                Select Option — {variantPickerTarget.product.name}
              </h3>
              <button
                type="button"
                onClick={() => setVariantPickerTarget(null)}
                aria-label="Close option selector"
                className="glass-btn-contrary-frost p-1.5 rounded-full cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2 max-h-[60vh] overflow-y-auto">
              {variantPickerTarget.product.variants.map((v) => {
                const isSelected = v.id === variantPickerTarget.currentVariantId;
                const price =
                  variantPickerTarget.product.price + (v.priceDelta ?? 0);
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      if (onChangeVariant && !isSelected) {
                        onChangeVariant(
                          variantPickerTarget.product.id,
                          variantPickerTarget.currentVariantId,
                          v.id
                        );
                      }
                      setVariantPickerTarget(null);
                    }}
                    className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-3 cursor-pointer transition-all ${
                      isSelected
                        ? 'border-[var(--accent)] bg-rose-50/75 shadow-xs'
                        : 'border-white/85 bg-white/60 hover:bg-white/85'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {v.hex && (
                        <span
                          className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                          style={{ backgroundColor: v.hex }}
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-[#0F172A] truncate">
                          {v.name}
                        </p>
                        {v.detail && (
                          <p className="text-[11px] text-[#475569] truncate">
                            {v.detail}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="text-xs sm:text-sm font-bold text-[var(--accent)] tabular-nums shrink-0">
                      {formatPKR(price)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
