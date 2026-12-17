import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Mail,
  MessageSquare,
  Send,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import { buildWebsiteShareTargets, DirectShareTarget } from '../utils/social';
import {
  WebappShareDestination,
  WebappShortLinkResult,
  copyTextSafely,
  getFallbackShortUrl,
  getOrCreateWebappShortLink,
} from '../utils/shortLinks';
import { SocialPlatformIcon, WhatsAppIcon } from './SocialIcons';

interface ShareStoreControlProps {
  storeName: string;
  headline: string;
  variant?: 'hero' | 'footer';
}

function renderShareIcon(id: DirectShareTarget['id']) {
  switch (id) {
    case 'whatsapp':
      return <WhatsAppIcon className="w-4 h-4 text-[var(--accent)]" />;
    case 'facebook':
      return <SocialPlatformIcon platform="facebook" className="w-4 h-4" />;
    case 'x':
      return <SocialPlatformIcon platform="x" className="w-4 h-4" />;
    case 'telegram':
      return <Send className="w-4 h-4" strokeWidth={1.75} />;
    case 'email':
      return <Mail className="w-4 h-4" strokeWidth={1.75} />;
    case 'sms':
      return <MessageSquare className="w-4 h-4" strokeWidth={1.75} />;
  }
}

export function ShareStoreControl({
  storeName,
  headline,
  variant = 'hero',
}: ShareStoreControlProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [sharedFeedback, setSharedFeedback] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [destination, setDestination] =
    useState<WebappShareDestination>('storefront');
  const [customAliasInput, setCustomAliasInput] = useState('');
  const [shortResult, setShortResult] = useState<WebappShortLinkResult | null>(
    null
  );
  const [isGeneratingShort, setIsGeneratingShort] = useState(false);
  const [copiedShort, setCopiedShort] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const fallbackShareUrl = useMemo(
    () => getFallbackShortUrl(destination),
    [destination]
  );

  const activeShareUrl = shortResult?.shortUrl || fallbackShareUrl;
  const activeShortCode =
    shortResult?.shortCode ||
    (destination === 'install'
      ? 'fgoldfashion_app'
      : destination === 'reels'
        ? 'fgoldfashion_reels'
        : 'fgoldfashion');

  const targets = useMemo(
    () => buildWebsiteShareTargets(storeName, headline, activeShareUrl),
    [storeName, headline, activeShareUrl]
  );

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  // Resolve default storefront short link on open or destination switch
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setIsGeneratingShort(true);
    setStatusNotice(null);
    void getOrCreateWebappShortLink(destination, { storeName })
      .then((res) => {
        if (!cancelled) {
          setShortResult(res);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsGeneratingShort(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, destination, storeName]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (!sharedFeedback) return;
    const timer = window.setTimeout(() => setSharedFeedback(false), 2600);
    return () => window.clearTimeout(timer);
  }, [sharedFeedback]);

  useEffect(() => {
    if (!copiedShort) return;
    const timer = window.setTimeout(() => setCopiedShort(false), 2200);
    return () => window.clearTimeout(timer);
  }, [copiedShort]);

  const handleCopyShortLink = async () => {
    if (!activeShareUrl) return;
    const ok = await copyTextSafely(activeShareUrl);
    if (ok) {
      setCopiedShort(true);
      setSharedFeedback(true);
      setStatusNotice(`Copied link: ${activeShareUrl.replace(/^https?:\/\//, '')}`);
    } else {
      inputRef.current?.focus();
      inputRef.current?.select();
      setStatusNotice('Select the link above to copy.');
    }
  };

  const handleNativeShare = () => {
    if (!activeShareUrl) return;
    if (!canNativeShare) {
      void handleCopyShortLink();
      return;
    }

    // Call navigator.share synchronously during click gesture so browser does not reject
    navigator
      .share({
        title: `${storeName} — Official Store`,
        text: `Shop ${storeName} — ${headline}`,
        url: activeShareUrl,
      })
      .then(() => {
        setSharedFeedback(true);
        setIsOpen(false);
      })
      .catch(async (error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        // In preview iframes / desktop browsers where Web Share API is blocked, fall back smoothly to copy
        const ok = await copyTextSafely(activeShareUrl);
        if (ok) {
          setCopiedShort(true);
          setSharedFeedback(true);
          setStatusNotice('Short link copied! Share it on WhatsApp or any app below.');
        }
      });
  };

  const handleCreateCustomCode = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = customAliasInput
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (!cleaned || cleaned.length < 3) {
      setStatusNotice('Enter at least 3 letters/numbers (e.g. fgold_eid).');
      return;
    }

    setIsGeneratingShort(true);
    setStatusNotice(null);
    try {
      const res = await getOrCreateWebappShortLink(destination, {
        customAlias: cleaned,
        storeName,
        forceRefresh: true,
      });
      setShortResult(res);
      setCustomAliasInput(res.shortCode);
      const copied = await copyTextSafely(res.shortUrl);
      if (copied) {
        setCopiedShort(true);
        setSharedFeedback(true);
      }
      setStatusNotice(`Direct link ready & copied!`);
    } finally {
      setIsGeneratingShort(false);
    }
  };

  const whatsappTarget = targets.find((t) => t.id === 'whatsapp');

  const modalContent =
    isOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                setIsOpen(false);
              }
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Share ${storeName}`}
              className="w-full sm:max-w-md bg-white border border-[#E4E4E0] rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 sm:p-5 text-left max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-[#E4E4E0]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-[#141413] truncate">
                      Share {storeName}
                    </p>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700 shrink-0">
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>/{activeShortCode}</span>
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5A5A56] mt-0.5">
                    Direct store link that opens straight in customers&apos; browsers
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close share options"
                  className="p-1.5 rounded-full text-[#5A5A56] hover:text-[#141413] hover:bg-[#F2F2F0] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Direct Webapp Link Box */}
              <div className="mb-3 p-3 rounded-xl bg-[#FAFAFA] border border-[#E4E4E0] space-y-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
                    <Link2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Direct Customer Link</span>
                  </span>
                  {isGeneratingShort && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#5A5A56]">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Preparing...</span>
                    </span>
                  )}
                </div>

                {/* Destination Selector */}
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['storefront', 'Open Store'],
                      ['install', 'Install App'],
                      ['reels', 'Watch Reels'],
                    ] as const
                  ).map(([destId, destLabel]) => (
                    <button
                      key={destId}
                      type="button"
                      onClick={() => {
                        setShortResult(null);
                        setDestination(destId);
                      }}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                        destination === destId
                          ? 'bg-[#141413] text-white'
                          : 'bg-white border border-[#E4E4E0] text-[#5A5A56] hover:text-[#141413]'
                      }`}
                    >
                      {destLabel}
                    </button>
                  ))}
                </div>

                {/* Copy & Open Link Row */}
                <div className="flex items-center gap-1.5">
                  <input
                    ref={inputRef}
                    type="text"
                    readOnly
                    value={activeShareUrl}
                    aria-label="Direct link to open store"
                    onFocus={(e) => e.currentTarget.select()}
                    onClick={(e) => e.currentTarget.select()}
                    className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-white border border-[#D4D4CE] text-xs font-semibold text-[#141413] focus:outline-none focus:border-[#141413]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyShortLink()}
                    className="h-9 px-3 rounded-lg bg-[#141413] hover:bg-[#2B2B29] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedShort ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <a
                    href={activeShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open store link"
                    aria-label="Open store link"
                    className="h-9 w-9 rounded-lg bg-white border border-[#D4D4CE] hover:border-[#141413] text-[#141413] inline-flex items-center justify-center shrink-0"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>

                {/* Custom Link Code Generator */}
                <form
                  onSubmit={(e) => void handleCreateCustomCode(e)}
                  className="pt-1 border-t border-[#E4E4E0] space-y-1.5"
                >
                  <label
                    htmlFor={`custom-short-code-${variant}`}
                    className="block text-[10px] font-semibold uppercase tracking-wider text-[#5A5A56]"
                  >
                    Custom Store Path (optional)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id={`custom-short-code-${variant}`}
                      type="text"
                      maxLength={28}
                      value={customAliasInput}
                      onChange={(e) => setCustomAliasInput(e.target.value)}
                      placeholder="e.g. fgold_eid or bridal"
                      className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-white border border-[#D4D4CE] text-xs text-[#141413] placeholder:text-[#8A8A84] focus:outline-none focus:border-[#141413]"
                    />
                    <button
                      type="submit"
                      disabled={isGeneratingShort || !customAliasInput.trim()}
                      className="h-8 px-3 rounded-lg bg-white border border-[#141413] text-[#141413] hover:bg-[#141413] hover:text-white text-[11px] font-semibold transition-colors disabled:opacity-45 cursor-pointer shrink-0"
                    >
                      Create Link
                    </button>
                  </div>
                </form>

                {statusNotice && (
                  <p className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    {statusNotice}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2.5">
                {whatsappTarget && (
                  <a
                    href={whatsappTarget.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsOpen(false)}
                    className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                  >
                    <WhatsAppIcon className="w-4 h-4 text-white" />
                    <span>Send on WhatsApp</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition-colors cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>
                    {canNativeShare ? 'Share via Phone' : 'Copy & Share Link'}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {targets.map((target) => (
                  <a
                    key={target.id}
                    href={target.href}
                    target={target.external ? '_blank' : undefined}
                    rel={target.external ? 'noopener noreferrer' : undefined}
                    onClick={() => setIsOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#141413] bg-[#FAFAFA] hover:bg-[#F0EFEA] border border-[#E4E4E0] rounded-lg transition-colors whitespace-nowrap"
                  >
                    {renderShareIcon(target.id)}
                    <span className="truncate">{target.label}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={
          variant === 'hero'
            ? 'group glass-btn-contrary-frost inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]'
            : 'group inline-flex items-center gap-1.5 text-xs font-medium text-[#141413] hover:text-[var(--accent)] transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded'
        }
      >
        <Share2
          className={`${
            variant === 'hero' ? 'w-4 h-4' : 'w-3.5 h-3.5'
          } transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-12`}
          strokeWidth={1.75}
        />
        <span>{sharedFeedback ? 'Copied Short Link' : 'Share Store'}</span>
      </button>

      {modalContent}
    </div>
  );
}
