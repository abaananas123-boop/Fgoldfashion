import { useState } from 'react';
import {
  ArrowDownCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  Pencil,
  Share,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { HeroInstallCtaConfig, HeroInstallIconName } from '../types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isInAppSocialBrowser } from '../utils/social';
import { copyTextSafely, getPublicShareOrigin } from '../utils/shortLinks';
import { ResilientImage } from './ResilientImage';

export const HERO_INSTALL_ICON_OPTIONS: Array<{
  id: HeroInstallIconName;
  label: string;
}> = [
  { id: 'smartphone', label: 'Phone App' },
  { id: 'download', label: 'Download' },
  { id: 'arrow-down-circle', label: 'Circle Down' },
  { id: 'shopping-bag', label: 'Shop Bag' },
  { id: 'sparkles', label: 'Sparkles' },
  { id: 'zap', label: 'Fast Bolt' },
  { id: 'star', label: 'Featured' },
  { id: 'shield-check', label: 'Verified' },
];

export function renderHeroInstallIcon(
  iconName: HeroInstallIconName,
  className = 'w-4 h-4'
) {
  switch (iconName) {
    case 'download':
      return <Download className={className} strokeWidth={2.2} />;
    case 'sparkles':
      return <Sparkles className={className} strokeWidth={2.1} />;
    case 'shopping-bag':
      return <ShoppingBag className={className} strokeWidth={2.1} />;
    case 'zap':
      return <Zap className={className} strokeWidth={2.1} />;
    case 'star':
      return <Star className={className} strokeWidth={2.1} />;
    case 'arrow-down-circle':
      return <ArrowDownCircle className={className} strokeWidth={2.1} />;
    case 'shield-check':
      return <ShieldCheck className={className} strokeWidth={2.1} />;
    case 'smartphone':
    default:
      return <Smartphone className={className} strokeWidth={2.1} />;
  }
}

interface HeroInstallBadgeProps {
  config: HeroInstallCtaConfig;
  storeName: string;
  onClick?: () => void;
  disabled?: boolean;
}

export function HeroInstallBadge({
  config,
  storeName,
  onClick,
  disabled = false,
}: HeroInstallBadgeProps) {
  const isCompactCircle = config.shape === 'circle' || !config.showLabel;

  const shapeClass =
    config.shape === 'pill' || config.shape === 'circle'
      ? 'rounded-full'
      : config.shape === 'rounded'
        ? 'rounded-xl'
        : 'rounded-md';

  const sizeClass = isCompactCircle
    ? config.size === 'sm'
      ? 'w-9 h-9 p-0 justify-center'
      : config.size === 'lg'
        ? 'w-12 h-12 p-0 justify-center'
        : 'w-10 h-10 p-0 justify-center'
    : config.size === 'sm'
      ? 'px-3 py-1.5 text-[11px] gap-1.5'
      : config.size === 'lg'
        ? 'px-5 py-3 text-sm gap-2.5'
        : 'px-4 py-2 text-xs sm:text-sm gap-2';

  const iconSizeClass =
    config.size === 'sm'
      ? 'w-3.5 h-3.5'
      : config.size === 'lg'
        ? 'w-5 h-5'
        : 'w-4 h-4';

  const customThumbSizeClass =
    config.size === 'sm'
      ? 'w-4 h-4'
      : config.size === 'lg'
        ? 'w-6 h-6'
        : 'w-5 h-5';

  const hasCustomIcon = Boolean(config.customIconUrl?.trim());
  const displayLabel = config.label?.trim() || 'Install App';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={`${displayLabel} — ${storeName}`}
      aria-label={`${displayLabel} — ${storeName}`}
      style={{
        backgroundColor: config.bgColor || '#0D9488',
        color: config.textColor || '#FFFFFF',
        borderColor: config.borderColor || 'rgba(255,255,255,0.45)',
      }}
      className={`relative inline-flex items-center border backdrop-blur-md font-bold shadow-[0_8px_22px_-6px_rgba(15,23,42,0.28),inset_0_1px_0_rgba(255,255,255,0.45)] transition-transform duration-150 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-[#141413] ${shapeClass} ${sizeClass}`}
    >
      {hasCustomIcon ? (
        <span
          className={`${customThumbSizeClass} ${
            config.shape === 'pill' || config.shape === 'circle'
              ? 'rounded-full'
              : 'rounded'
          } overflow-hidden shrink-0 inline-flex items-center justify-center bg-white/90`}
        >
          <ResilientImage
            src={config.customIconUrl!.trim()}
            alt=""
            fallbackLabel={displayLabel}
            className="w-full h-full object-cover"
          />
        </span>
      ) : (
        <span className="shrink-0 inline-flex items-center justify-center">
          {renderHeroInstallIcon(config.iconName, iconSizeClass)}
        </span>
      )}

      {!isCompactCircle && config.showLabel && (
        <span className="flex flex-col items-start leading-none text-left">
          <span>{displayLabel}</span>
          {config.sublabel?.trim() && (
            <span className="text-[9px] font-medium opacity-85 mt-0.5">
              {config.sublabel.trim()}
            </span>
          )}
        </span>
      )}

      {config.badgeText?.trim() && (
        <span
          className={
            isCompactCircle
              ? 'absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-[#FCE39D] text-[#141413] text-[8px] font-black uppercase tracking-wider shadow-xs leading-none'
              : 'ml-0.5 px-1.5 py-0.5 rounded-full bg-white/20 text-current text-[9px] font-extrabold uppercase tracking-wider leading-none'
          }
        >
          {config.badgeText.trim()}
        </span>
      )}
    </button>
  );
}

interface HeroInstallControlProps {
  config: HeroInstallCtaConfig;
  storeName: string;
  isHomeEditMode?: boolean;
  onEdit?: () => void;
  onToggleHide?: () => void;
}

export function HeroInstallControl({
  config,
  storeName,
  isHomeEditMode = false,
  onEdit,
  onToggleHide,
}: HeroInstallControlProps) {
  const { isInstallable, isInstalled, isIOS, installStatusNote, install } =
    usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (config.hideWhenInstalled && isInstalled && !isHomeEditMode) {
    return null;
  }

  const isInIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  const inAppBrowser = isInAppSocialBrowser();
  const isAndroid =
    typeof navigator !== 'undefined' &&
    /android/i.test(navigator.userAgent || '');

  const publicOrigin =
    typeof window !== 'undefined'
      ? getPublicShareOrigin() || window.location.origin
      : '';

  const installUrl = publicOrigin ? `${publicOrigin}/fgold-app` : '/fgold-app';

  const chromeIntentHref = (() => {
    if (!isAndroid || !publicOrigin) return '';
    try {
      const parsed = new URL(publicOrigin);
      return `intent://${parsed.host}/fgold-app#Intent;scheme=${parsed.protocol.replace(
        ':',
        ''
      )};package=com.android.chrome;end`;
    } catch {
      return '';
    }
  })();

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <span className="inline-flex items-center gap-1 shrink-0">
        <HeroInstallBadge
          config={config}
          storeName={storeName}
          onClick={() => void handleClick()}
        />

        {isHomeEditMode && (
          <span className="inline-flex items-center gap-1">
            {isInstalled && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-white/90 text-[#141413] border border-[#D4D4CE] rounded-full">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                <span>App Mode Preview</span>
              </span>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                aria-label="Customize Hero Install App icon"
                title="Customize Install App Icon"
                className="p-2 text-[#141413] hover:text-[var(--accent)] border border-[#D4D4CE] rounded-full bg-white shadow-2xs cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {onToggleHide && (
              <button
                type="button"
                onClick={onToggleHide}
                aria-label="Remove Hero Install App icon"
                title="Hide Install App Icon"
                className="p-2 text-[#5A5A56] hover:text-[var(--accent)] border border-[#D4D4CE] rounded-full bg-white shadow-2xs cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </span>
        )}
      </span>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hero-pwa-install-guide-title"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-[#E4E4E0] text-[#141413]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className="w-10 h-10 rounded-xl border border-[#E4E4E0] bg-white flex items-center justify-center shrink-0 shadow-xs overflow-hidden"
                >
                  <ResilientImage
                    src={config.customIconUrl?.trim() || '/app-logo.png'}
                    alt={`${storeName} logo`}
                    fallbackLabel={storeName}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <h3
                    id="hero-pwa-install-guide-title"
                    className="text-base font-bold text-[#141413]"
                  >
                    Install {storeName} App
                  </h3>
                  <p className="text-[11px] text-[#5A5A56]">
                    {isInstalled
                      ? 'Already installed on this device'
                      : isIOS
                        ? 'iPhone & iPad Safari Steps'
                        : 'Add to Home Screen or Desktop'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close install instructions"
                className="p-1 text-[#5A5A56] hover:text-[#141413] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInstalled ? (
              <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  You are currently viewing {storeName} in installed standalone app
                  mode. Shoppers using a regular browser will see this button to
                  install your app.
                </span>
              </div>
            ) : isInIframe ? (
              <div className="mt-4 space-y-2.5">
                <p className="text-xs text-[#3F3F3C] bg-[#FAFAFA] border border-[#E4E4E0] rounded-xl p-3.5 leading-relaxed">
                  Embedded preview frames block direct app installation. Open{' '}
                  <strong className="text-[#141413]">{storeName}</strong> in its
                  own browser tab or on your phone to install directly.
                </p>
                <a
                  href={installUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 rounded-xl bg-[#6D2932] hover:bg-[#571F26] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Browser Tab &amp; Install</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(installUrl);
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  className="w-full py-2 px-4 rounded-xl border border-[#D4D4CE] text-xs font-semibold text-[#141413] inline-flex items-center justify-center gap-2 hover:border-[#141413] cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedLink ? 'Link Copied!' : 'Copy Install Link'}</span>
                </button>
              </div>
            ) : inAppBrowser ? (
              <div className="mt-4 space-y-2.5">
                <p className="text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-xl p-3.5 leading-relaxed">
                  In-app browsers (WhatsApp, Instagram, Facebook) block PWA
                  installation. Open this link in{' '}
                  <strong className="text-[#141413]">Chrome</strong> or{' '}
                  <strong className="text-[#141413]">Safari</strong> to install.
                </p>
                {chromeIntentHref && !isIOS && (
                  <a
                    href={chromeIntentHref}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#6D2932] hover:bg-[#571F26] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open in Chrome &amp; Install</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void copyTextSafely(installUrl).then((ok) => {
                      if (ok) {
                        setCopiedLink(true);
                        window.setTimeout(() => setCopiedLink(false), 2000);
                      }
                    });
                  }}
                  className="w-full py-2 px-4 rounded-xl border border-[#D4D4CE] text-xs font-semibold text-[#141413] inline-flex items-center justify-center gap-2 hover:border-[#141413] cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedLink ? 'Copied! Paste in Chrome / Safari' : 'Copy Install Link'}</span>
                </button>
              </div>
            ) : isIOS ? (
              <ol className="mt-4 space-y-2.5 text-xs text-[#3F3F3C] bg-[#FAFAFA] border border-[#E4E4E0] rounded-xl p-3.5">
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#6D2932] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Tap{' '}
                    <strong className="inline-flex items-center gap-1 text-[#141413]">
                      Share <Share className="w-3 h-3 inline" />
                    </strong>{' '}
                    in your Safari toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#6D2932] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Scroll down and tap{' '}
                    <strong className="text-[#141413]">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#6D2932] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Tap <strong className="text-[#141413]">Add</strong> in the top-right
                    to install {storeName} on your phone.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="mt-4 space-y-2.5">
                {isInstallable && (
                  <button
                    type="button"
                    onClick={() =>
                      void install().then((accepted) => {
                        if (accepted) setShowGuideModal(false);
                      })
                    }
                    className="w-full py-3 px-4 rounded-xl bg-[#F85606] hover:bg-[#E04D05] text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Install {storeName} App Now</span>
                  </button>
                )}

                <ol className="space-y-2.5 text-xs text-[#3F3F3C] bg-[#FAFAFA] border border-[#E4E4E0] rounded-xl p-3.5">
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#6D2932] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span>
                      Open your browser menu{' '}
                      <strong className="inline-flex items-center gap-0.5 text-[#141413]">
                        (<MoreVertical className="w-3 h-3 inline" />)
                      </strong>{' '}
                      or look for the install icon in the address bar.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#6D2932] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <span>
                      Select{' '}
                      <strong className="text-[#141413]">
                        Install app / Add to Home Screen
                      </strong>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#6D2932] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      3
                    </span>
                    <span>
                      Launch {storeName} directly from your home screen or desktop app
                      dock anytime.
                    </span>
                  </li>
                </ol>
                {chromeIntentHref && (
                  <a
                    href={chromeIntentHref}
                    className="w-full py-2.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Open in Chrome to Install</span>
                  </a>
                )}
              </div>
            )}

            {installStatusNote && (
              <p className="mt-3 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                {installStatusNote}
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="mt-4 w-full rounded-xl bg-[#141413] py-2.5 text-xs font-bold text-white hover:bg-[#2B2B29] cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
