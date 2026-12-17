import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isInAppSocialBrowser } from '../utils/social';
import { copyTextSafely, getPublicShareOrigin } from '../utils/shortLinks';

interface PWAInstallButtonProps {
  variant?: 'header' | 'card';
  isLightInk?: boolean;
  storeName?: string;
  appLogoUrl?: string;
}

export function PWAInstallButton({
  variant = 'header',
  isLightInk = false,
  storeName = 'F. Gold & Fashion',
  appLogoUrl = '/app-logo.png',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, installStatusNote, install } =
    usePWAInstall();
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Only suppress when already running as an installed standalone PWA
  if (isInstalled) {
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

  const handleAction = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowInstallGuide(true);
  };

  const handleCopyLink = async () => {
    const ok = await copyTextSafely(installUrl);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <div className="glass-surface rounded-2xl p-3.5 sm:p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl border border-white/85 bg-white/85 flex items-center justify-center shrink-0 shadow-xs overflow-hidden">
              <img
                src={appLogoUrl || '/app-logo.png'}
                alt={`${storeName} logo`}
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">
                Install {storeName} App
              </p>
              <p className="text-[11px] text-[#475569] truncate">
                {isIOS
                  ? 'Add to your iPhone or iPad Home Screen'
                  : 'Install on Android, iPhone, or Desktop for 1-tap access'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleAction()}
            className="group glass-btn-contrary-teal inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-y-0.5" />
            <span>{isInstallable ? 'Install App' : 'Get App'}</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void handleAction()}
          title={`Install ${storeName} as an app`}
          aria-label={`Install ${storeName} app`}
          className={`group inline-flex items-center justify-center gap-1.5 h-10 w-10 md:w-auto md:px-3.5 text-xs font-bold rounded-xl border transition-all duration-200 hover:scale-[1.03] active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
            isLightInk
              ? 'border-white/30 bg-white/15 backdrop-blur-md text-white hover:bg-white/25'
              : 'glass-btn-contrary-frost'
          }`}
        >
          <Download
            className="w-4 h-4 transition-transform duration-200 group-hover:translate-y-0.5"
            strokeWidth={2}
          />
          <span className="hidden md:inline">Install App</span>
        </button>
      )}

      {showInstallGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={() => setShowInstallGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl glass-surface p-6 text-[#0F172A] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl border border-white/85 bg-white/85 flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src={appLogoUrl || '/app-logo.png'}
                    alt={`${storeName} logo`}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <h3
                    id="pwa-install-guide-title"
                    className="text-base font-bold text-[#0F172A]"
                  >
                    Install {storeName}
                  </h3>
                  <p className="text-[11px] text-[#475569]">
                    {isInIframe
                      ? 'Open in a full browser tab to install'
                      : inAppBrowser
                        ? 'Open in Chrome or Safari to install'
                        : isIOS
                          ? 'iPhone & iPad Safari Steps'
                          : 'Add to Phone Home Screen or Desktop'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                aria-label="Close instructions"
                className="glass-btn-contrary-frost p-1.5 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe ? (
              <div className="space-y-3">
                <p className="text-xs text-[#334155] leading-relaxed bg-white/65 border border-white/85 rounded-xl p-3.5">
                  Embedded preview windows block direct app installation. Open{' '}
                  <strong className="text-[#0F172A]">{storeName}</strong> in a
                  full browser window or on your phone to see the 1-tap{' '}
                  <strong className="text-[#0F172A]">Install App</strong> prompt.
                </p>
                <a
                  href={installUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 rounded-xl glass-btn-primary text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in Browser Tab &amp; Install</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="w-full py-2.5 px-4 rounded-xl glass-btn-contrary-frost text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedLink ? 'Link Copied! Open on Phone' : 'Copy Install Link'}
                  </span>
                </button>
              </div>
            ) : inAppBrowser ? (
              <div className="space-y-3">
                <p className="text-xs text-[#334155] leading-relaxed bg-amber-50/90 border border-amber-200 rounded-xl p-3.5">
                  Chat and social app browsers (WhatsApp, Instagram, Facebook)
                  block app installation. Open this link in{' '}
                  <strong className="text-[#0F172A]">Chrome</strong> or{' '}
                  <strong className="text-[#0F172A]">Safari</strong> to install.
                </p>
                {chromeIntentHref && !isIOS && (
                  <a
                    href={chromeIntentHref}
                    className="w-full py-2.5 px-4 rounded-xl glass-btn-primary text-xs font-bold inline-flex items-center justify-center gap-2"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open in Chrome &amp; Install</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="w-full py-2.5 px-4 rounded-xl glass-btn-contrary-frost text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedLink ? 'Copied! Paste in Chrome / Safari' : 'Copy Install Link'}
                  </span>
                </button>
              </div>
            ) : isIOS ? (
              <ol className="space-y-2.5 text-xs text-[#334155] bg-white/60 border border-white/85 rounded-xl p-3.5">
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Open in <strong className="text-[#0F172A]">Safari</strong> and tap
                    the{' '}
                    <strong className="inline-flex items-center gap-1 text-[#0F172A]">
                      Share <Share className="w-3 h-3 inline" />
                    </strong>{' '}
                    button in the toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Scroll down and tap{' '}
                    <strong className="text-[#0F172A]">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Tap <strong className="text-[#0F172A]">Add</strong> in the top-right
                    corner to launch as a standalone app.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="space-y-3">
                {isInstallable && (
                  <button
                    type="button"
                    onClick={() =>
                      void install().then((accepted) => {
                        if (accepted) setShowInstallGuide(false);
                      })
                    }
                    className="w-full py-3 px-4 rounded-xl bg-[#F85606] hover:bg-[#E04D05] text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Install {storeName} App Now</span>
                  </button>
                )}

                <ol className="space-y-2.5 text-xs text-[#334155] bg-white/60 border border-white/85 rounded-xl p-3.5">
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <span>
                      Tap your browser menu{' '}
                      <strong className="inline-flex items-center gap-0.5 text-[#0F172A]">
                        (<MoreVertical className="w-3 h-3 inline" />)
                      </strong>{' '}
                      or the Install icon in the address bar.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <span>
                      Tap{' '}
                      <strong className="text-[#0F172A]">
                        Install app / Add to Home screen
                      </strong>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                      3
                    </span>
                    <span>
                      Confirm <strong className="text-[#0F172A]">Install</strong> to add{' '}
                      {storeName} to your home screen.
                    </span>
                  </li>
                </ol>

                {chromeIntentHref && (
                  <a
                    href={chromeIntentHref}
                    className="w-full py-2.5 px-4 rounded-xl glass-btn-contrary-teal text-xs font-bold inline-flex items-center justify-center gap-2"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Open in Chrome to Install</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="w-full py-2 px-4 rounded-xl glass-btn-contrary-frost text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {copiedLink ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedLink ? 'Install Link Copied!' : 'Copy Direct Install Link'}
                  </span>
                </button>
              </div>
            )}

            {installStatusNote && (
              <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                {installStatusNote}
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowInstallGuide(false)}
              className="w-full rounded-xl glass-btn-primary py-2.5 text-xs font-bold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
