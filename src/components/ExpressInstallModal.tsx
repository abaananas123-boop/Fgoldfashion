import { useEffect, useState } from 'react';
import {
  BellRing,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isInAppSocialBrowser } from '../utils/social';
import {
  copyTextSafely,
  getFallbackShortUrl,
  getOrCreateWebappShortLink,
  getPublicShareOrigin,
} from '../utils/shortLinks';
import {
  getNotificationPermission,
  isPushSupported,
  subscribeDeviceToPush,
} from '../utils/pushNotifications';

interface ExpressInstallModalProps {
  isOpen: boolean;
  storeName: string;
  appLogoUrl?: string;
  onClose: () => void;
}

export function ExpressInstallModal({
  isOpen,
  storeName,
  appLogoUrl = '/app-logo.png',
  onClose,
}: ExpressInstallModalProps) {
  const { isInstallable, isInstalled, isIOS, installStatusNote, install } =
    usePWAInstall();
  const [installingNow, setInstallingNow] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [resolvedShareUrl, setResolvedShareUrl] = useState<string>(() =>
    getFallbackShortUrl('install')
  );
  const [notifStatus, setNotifStatus] = useState<
    'idle' | 'enabling' | 'enabled' | 'denied'
  >(() =>
    getNotificationPermission() === 'granted'
      ? 'enabled'
      : getNotificationPermission() === 'denied'
        ? 'denied'
        : 'idle'
  );
  const inAppBrowser = isInAppSocialBrowser();
  const isInIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
  const isAndroid =
    typeof navigator !== 'undefined' &&
    /android/i.test(navigator.userAgent || '');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    void getOrCreateWebappShortLink('install', { storeName })
      .then((res) => {
        if (!cancelled && res.shortUrl) {
          setResolvedShareUrl(res.shortUrl);
        }
      })
      .catch(() => {
        // Keep fallback
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, storeName]);

  if (!isOpen) return null;

  const shareUrl = resolvedShareUrl || getFallbackShortUrl('install');
  const publicOrigin = getPublicShareOrigin();
  const chromeIntentHref = (() => {
    try {
      const parsed = new URL(publicOrigin || window.location.origin);
      return `intent://${parsed.host}/fgold-app#Intent;scheme=${parsed.protocol.replace(
        ':',
        ''
      )};package=com.android.chrome;end`;
    } catch {
      return '';
    }
  })();

  const handleManualInstallTap = async () => {
    setInstallingNow(true);
    try {
      const accepted = await install();
      if (accepted && isPushSupported() && getNotificationPermission() === 'default') {
        const res = await subscribeDeviceToPush(true).catch(() => null);
        if (res?.subscribed) setNotifStatus('enabled');
      }
    } finally {
      setInstallingNow(false);
    }
  };

  const handleEnableAlerts = async () => {
    setNotifStatus('enabling');
    try {
      const res = await subscribeDeviceToPush(true);
      if (res.subscribed) {
        setNotifStatus('enabled');
      } else if (res.permission === 'denied') {
        setNotifStatus('denied');
      } else {
        setNotifStatus('idle');
      }
    } catch {
      setNotifStatus('idle');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Install ${storeName} App`}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl border border-[#E4E4E0] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-[#141413] to-[#2B2B29] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white p-1 shrink-0 overflow-hidden shadow-xs">
              <img
                src={appLogoUrl || '/app-logo.png'}
                alt={`${storeName} logo`}
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-white/75 font-semibold">
                Official Store App
              </p>
              <h2 className="text-base font-bold text-white truncate">
                {storeName}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close app installer"
            className="p-1.5 rounded-full text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {isInstalled ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>{storeName} is Installed!</span>
              </div>
              <p className="text-xs text-emerald-900 leading-relaxed">
                This app is now installed on your phone home screen and updates automatically whenever store products or home sections change.
              </p>
            </div>
          ) : isInIframe ? (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1.5">
                <p className="font-bold">Open in Full Browser Tab to Install</p>
                <p className="leading-relaxed">
                  Embedded preview frames block browser app installation. Open the store in Chrome or Safari to see the 1-tap Install prompt.
                </p>
              </div>
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3 px-4 rounded-xl bg-[#F85606] hover:bg-[#E04D05] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Open Store in Browser &amp; Install</span>
              </a>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextSafely(shareUrl);
                  if (ok) {
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 2000);
                  }
                }}
                className="w-full py-2.5 px-4 rounded-xl border border-[#D4D4CE] text-xs font-semibold text-[#141413] inline-flex items-center justify-center gap-2 hover:border-[#141413] cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied! Open in Chrome / Safari' : 'Copy Install Link'}</span>
              </button>
            </div>
          ) : inAppBrowser ? (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1.5">
                <p className="font-bold">Open in Chrome / Safari to Install</p>
                <p className="leading-relaxed">
                  You opened this link inside a chat or social app browser (WhatsApp / Instagram / Facebook), which blocks automatic app installation.
                </p>
              </div>
              {chromeIntentHref && !isIOS && isAndroid && (
                <a
                  href={chromeIntentHref}
                  className="w-full py-3 px-4 rounded-xl bg-[#F85606] hover:bg-[#E04D05] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open in Chrome &amp; Install App</span>
                </a>
              )}
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextSafely(shareUrl);
                  if (ok) {
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 2000);
                  }
                }}
                className="w-full py-2.5 px-4 rounded-xl border border-[#D4D4CE] text-xs font-semibold text-[#141413] inline-flex items-center justify-center gap-2 hover:border-[#141413] cursor-pointer"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied Link! Paste in Chrome / Safari' : 'Copy Install Link'}</span>
              </button>
            </div>
          ) : isIOS ? (
            <div className="space-y-3">
              <p className="text-xs text-[#3F3F3C] leading-relaxed">
                Install <strong className="text-[#141413]">{storeName}</strong> directly to your iPhone or iPad Home Screen:
              </p>
              <ol className="space-y-2 text-xs text-[#3F3F3C] bg-[#FAFAFA] border border-[#E4E4E0] rounded-xl p-3.5">
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#F85606] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    Tap the{' '}
                    <strong className="inline-flex items-center gap-1 text-[#141413]">
                      Share <Share className="w-3 h-3 inline" />
                    </strong>{' '}
                    button in Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#F85606] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    Tap <strong className="text-[#141413]">Add to Home Screen</strong>, then tap <strong className="text-[#141413]">Add</strong>.
                  </span>
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-3">
              {isInstallable ? (
                <>
                  <p className="text-xs sm:text-sm text-[#3F3F3C] leading-relaxed">
                    Tap the button below to install <strong className="text-[#141413]">{storeName}</strong> directly onto your phone or desktop.
                  </p>
                  <button
                    type="button"
                    disabled={installingNow}
                    onClick={() => void handleManualInstallTap()}
                    className="w-full py-3.5 px-5 rounded-xl bg-[#F85606] hover:bg-[#E04D05] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-4 h-4" />
                    <span>
                      {installingNow
                        ? `Installing ${storeName}...`
                        : `Install ${storeName} on Phone`}
                    </span>
                  </button>
                </>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs text-[#3F3F3C] leading-relaxed bg-[#FAFAFA] border border-[#E4E4E0] rounded-xl p-3.5">
                    To install <strong className="text-[#141413]">{storeName}</strong> right now: tap your browser menu (<strong className="text-[#141413]">⋮</strong> in Chrome/Edge) → <strong className="text-[#141413]">Add to Home screen</strong> or <strong className="text-[#141413]">Install app</strong>.
                  </p>
                  {isAndroid && chromeIntentHref && (
                    <a
                      href={chromeIntentHref}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#F85606] hover:bg-[#E04D05] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open in Google Chrome to Install</span>
                    </a>
                  )}
                </div>
              )}

              {installStatusNote && (
                <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  {installStatusNote}
                </p>
              )}
            </div>
          )}

          {/* Instant Phone Notification Opt-In */}
          {isPushSupported() && (
            <div className="p-3.5 rounded-xl bg-[#FFF8F5] border border-[#F85606]/25 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <BellRing className="w-4 h-4 text-[#F85606] shrink-0 mt-0.5" />
                <div className="min-w-0 text-xs">
                  <p className="font-bold text-[#141413]">
                    {notifStatus === 'enabled'
                      ? 'Phone Alerts Enabled'
                      : 'Get New Arrivals & Flash Deals'}
                  </p>
                  <p className="text-[11px] text-[#5A5A56]">
                    {notifStatus === 'enabled'
                      ? 'You will receive live store alerts directly on this phone.'
                      : notifStatus === 'denied'
                        ? 'Allow notifications in browser settings to receive alerts.'
                        : 'Receive direct notifications from our store on your phone.'}
                  </p>
                </div>
              </div>
              {notifStatus !== 'enabled' && notifStatus !== 'denied' && (
                <button
                  type="button"
                  disabled={notifStatus === 'enabling'}
                  onClick={() => void handleEnableAlerts()}
                  className="px-3 py-1.5 rounded-lg bg-[#141413] text-white text-xs font-semibold hover:bg-[#2B2B29] shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {notifStatus === 'enabling' ? 'Enabling...' : 'Allow'}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 rounded-xl bg-[#F2F2F0] hover:bg-[#E4E4E0] text-xs font-semibold text-[#141413] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Continue to {storeName}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
