import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  Send,
  Smartphone,
} from 'lucide-react';
import {
  AdminPushStats,
  fetchAdminPushStats,
  sendAdminPushBroadcast,
  sendAdminTestPushNotification,
  subscribeDeviceToPush,
} from '../utils/pushNotifications';
import { buildWhatsAppUrl } from '../utils/social';
import {
  copyTextSafely,
  getFallbackShortUrl,
  getOrCreateWebappShortLink,
} from '../utils/shortLinks';
import { WhatsAppIcon } from './SocialIcons';

interface PushNotificationsManagerPanelProps {
  storeName: string;
  pwaAppName?: string;
  pwaLogoUrl?: string;
  whatsappNumber?: string;
  onPreviewInstallLink?: () => void;
}

export function PushNotificationsManagerPanel({
  storeName,
  pwaAppName,
  pwaLogoUrl,
  whatsappNumber,
  onPreviewInstallLink,
}: PushNotificationsManagerPanelProps) {
  const effectiveAppName = pwaAppName?.trim() || storeName;
  const [stats, setStats] = useState<AdminPushStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [title, setTitle] = useState(effectiveAppName);
  const [body, setBody] = useState('');
  const [targetUrl, setTargetUrl] = useState('/');
  const [imageUrl, setImageUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [testingThisPhone, setTestingThisPhone] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [installShareUrl, setInstallShareUrl] = useState<string>(() =>
    getFallbackShortUrl('install')
  );

  useEffect(() => {
    let cancelled = false;
    void getOrCreateWebappShortLink('install', { storeName: effectiveAppName })
      .then((res) => {
        if (!cancelled && res.shortUrl) {
          setInstallShareUrl(res.shortUrl);
        }
      })
      .catch(() => {
        // Keep clean fallback short URL
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveAppName]);

  const whatsappShareUrl =
    buildWhatsAppUrl(
      '',
      `Install the official ${effectiveAppName} app on your phone using this direct link: ${installShareUrl}`
    ) ||
    `https://wa.me/?text=${encodeURIComponent(
      `Install the official ${effectiveAppName} app on your phone: ${installShareUrl}`
    )}`;

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    setStatsError(null);
    try {
      const next = await fetchAdminPushStats();
      setStats(next);
    } catch (err) {
      setStatsError(
        err instanceof Error
          ? err.message
          : 'Could not load installed device stats.'
      );
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const handleCopyInstallLink = async () => {
    const ok = await copyTextSafely(installShareUrl);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    }
  };

  const handleSendBroadcast = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim() || sending) return;
    setSending(true);
    setSendFeedback(null);
    try {
      const entry = await sendAdminPushBroadcast({
        title: title.trim(),
        body: body.trim(),
        url: targetUrl.trim() || '/',
        imageUrl: imageUrl.trim() || undefined,
      });
      setBody('');
      setSendFeedback({
        ok: true,
        message:
          entry.targeted === 0
            ? 'Published live to open storefronts (0 background phones subscribed yet).'
            : `Sent notification to ${entry.delivered} of ${entry.targeted} subscribed phone(s)${
                entry.removedExpired > 0
                  ? ` (${entry.removedExpired} expired removed)`
                  : ''
              }.`,
      });
      await loadStats();
    } catch (err) {
      setSendFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Could not send notification right now.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleTestOnThisPhone = async () => {
    if (testingThisPhone || sending) return;
    setTestingThisPhone(true);
    setSendFeedback(null);
    try {
      const subResult = await subscribeDeviceToPush(true);
      if (!subResult.subscribed) {
        setSendFeedback({
          ok: false,
          message:
            subResult.reason ||
            'Please allow notifications for this site so we can send a test alert to your phone notification bar.',
        });
        return;
      }

      const testTitle = title.trim() || effectiveAppName;
      const testBody =
        body.trim() ||
        `New arrivals & exclusive offers are live now in ${effectiveAppName}.`;
      const result = await sendAdminTestPushNotification({
        endpoint: subResult.endpoint,
        title: testTitle,
        body: testBody,
        url: targetUrl.trim() || '/',
        imageUrl: imageUrl.trim() || undefined,
      });

      setSendFeedback({
        ok: true,
        message: `Test notification sent to this phone's notification bar (${result.delivered}/${result.targeted} delivered). Pull down your phone notification shade to preview it.`,
      });
      await loadStats();
    } catch (err) {
      setSendFeedback({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Could not send a test notification to this phone.',
      });
    } finally {
      setTestingThisPhone(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-[#FAFAFA]">
      {/* SECTION 1: EXPRESS APP INSTALL LINK FOR PHONES */}
      <div className="bg-white border border-[#E4E4E0] rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl border border-[#E4E4E0] bg-white p-1 shrink-0 overflow-hidden">
              <img
                src={pwaLogoUrl || '/app-logo.png'}
                alt={`${effectiveAppName} logo`}
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#141413] flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-[#F85606]" />
                <span>Direct Phone App Install Link</span>
              </h3>
              <p className="text-xs text-[#5A5A56] mt-0.5 leading-relaxed max-w-2xl">
                Share this link via WhatsApp, SMS, or social media. As soon as anyone opens it on their phone, the{' '}
                <strong className="text-[#141413]">{effectiveAppName}</strong>{' '}
                installer launches automatically (Android Chrome triggers the install dialog, WhatsApp links jump directly to Chrome, and iPhone Safari shows 2-tap Home Screen install).
              </p>
            </div>
          </div>

          {onPreviewInstallLink && (
            <button
              type="button"
              onClick={onPreviewInstallLink}
              className="px-3 py-1.5 text-xs font-semibold text-[#141413] border border-[#D4D4CE] rounded-md hover:border-[#141413] cursor-pointer whitespace-nowrap"
            >
              Preview Install Prompt
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            readOnly
            value={installShareUrl}
            onClick={(e) => (e.currentTarget as HTMLInputElement).select()}
            aria-label="Shareable app install link"
            className="flex-1 h-10 px-3 text-xs font-mono bg-[#FAFAFA] border border-[#D4D4CE] rounded-md text-[#141413]"
          />
          <button
            type="button"
            onClick={() => void handleCopyInstallLink()}
            className="h-10 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-bold bg-[#141413] text-white rounded-md hover:bg-[#2B2B29] cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedLink ? 'Link Copied!' : 'Copy Install Link'}</span>
          </button>
          <a
            href={whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-10 px-4 inline-flex items-center justify-center gap-1.5 text-xs font-bold bg-[#128C7E] text-white rounded-md hover:opacity-95 whitespace-nowrap shrink-0"
          >
            <WhatsAppIcon className="w-3.5 h-3.5" />
            <span>Share on WhatsApp</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {whatsappNumber && (
          <p className="text-[11px] text-[#5A5A56]">
            Store WhatsApp linked: <span className="font-semibold text-[#141413]">{whatsappNumber}</span>
          </p>
        )}
      </div>

      {/* SECTION 2: INSTALLED PHONE STATS + SEND BROADCAST NOTIFICATION */}
      <div className="bg-white border border-[#E4E4E0] rounded-lg p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#141413] flex items-center gap-1.5">
              <BellRing className="w-4 h-4 text-[#F85606]" />
              <span>Send Push Notification to All Installed Phones</span>
            </h3>
            <p className="text-xs text-[#5A5A56] mt-0.5">
              Broadcast real push notifications directly to every phone and device subscribed to your app, plus live in-app banners.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingStats}
            onClick={() => void loadStats()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141413] border border-[#D4D4CE] rounded-md hover:border-[#141413] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
            <span>Refresh Devices</span>
          </button>
        </div>

        {statsError && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
            {statsError}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="p-3 rounded-md bg-[#FFF8F5] border border-[#F85606]/25">
            <p className="text-[11px] text-[#5A5A56]">Subscribed Phones</p>
            <p className="text-lg font-bold text-[#F85606] tabular-nums mt-0.5">
              {stats?.totalDevices ?? 0}
            </p>
          </div>
          <div className="p-3 rounded-md bg-[#FAFAFA] border border-[#E4E4E0]">
            <p className="text-[11px] text-[#5A5A56]">Installed Apps</p>
            <p className="text-lg font-bold text-[#141413] tabular-nums mt-0.5">
              {stats?.standaloneDevices ?? 0}
            </p>
          </div>
          <div className="p-3 rounded-md bg-[#FAFAFA] border border-[#E4E4E0]">
            <p className="text-[11px] text-[#5A5A56]">Android</p>
            <p className="text-lg font-bold text-[#141413] tabular-nums mt-0.5">
              {stats?.androidDevices ?? 0}
            </p>
          </div>
          <div className="p-3 rounded-md bg-[#FAFAFA] border border-[#E4E4E0]">
            <p className="text-[11px] text-[#5A5A56]">iPhone / iOS</p>
            <p className="text-lg font-bold text-[#141413] tabular-nums mt-0.5">
              {stats?.iosDevices ?? 0}
            </p>
          </div>
          <div className="p-3 rounded-md bg-[#FAFAFA] border border-[#E4E4E0]">
            <p className="text-[11px] text-[#5A5A56]">Desktop</p>
            <p className="text-lg font-bold text-[#141413] tabular-nums mt-0.5">
              {stats?.desktopDevices ?? 0}
            </p>
          </div>
        </div>

        <form onSubmit={handleSendBroadcast} className="space-y-3 pt-2 border-t border-[#F0F0EC]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#141413] mb-1">
                Notification Title
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={effectiveAppName}
                className="w-full h-10 px-3 text-xs bg-[#FAFAFA] border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#141413] mb-1">
                Open Link When Tapped
              </label>
              <select
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                className="w-full h-10 px-3 text-xs bg-[#FAFAFA] border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
              >
                <option value="/">Home Storefront (/)</option>
                <option value="/#catalog">Product Catalog (/#catalog)</option>
                <option value="/#vouchers-strip">Vouchers &amp; Flash Deals</option>
                <option value="/?install=1">App Install Page</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#141413] mb-1">
              Notification Message
            </label>
            <textarea
              required
              rows={3}
              maxLength={240}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="e.g., New Bridal & Festive Collection just arrived! Flat 20% off today with voucher EID20."
              className="w-full p-3 text-xs bg-[#FAFAFA] border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#141413] mb-1">
              Optional Banner Image URL (shown inside Android notification)
            </label>
            <input
              type="text"
              maxLength={350}
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="/uploads/... or https://..."
              className="w-full h-9 px-3 text-xs bg-[#FAFAFA] border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
            />
          </div>

          {/* Live Mobile Notification Bar Preview */}
          <div className="p-3.5 rounded-xl bg-[#F3F4F6] border border-[#E4E4E0] space-y-2">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#5A5A56]">
              <span>Mobile Notification Bar Preview</span>
              <span>High Priority · System Shade</span>
            </div>
            <div className="bg-white rounded-2xl border border-[#E4E4E0] shadow-xs p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-[#5A5A56]">
                <div className="flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-[#141413] inline-flex items-center justify-center p-0.5">
                    <img
                      src="/api/pwa/badge/96.png"
                      alt=""
                      className="w-full h-full object-contain"
                    />
                  </span>
                  <span className="font-semibold text-[#141413] truncate max-w-[160px]">
                    {effectiveAppName}
                  </span>
                  <span>· now</span>
                </div>
                <span className="text-[10px] text-[#8A8A84]">Notification bar</span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-bold text-[#141413] truncate">
                    {title.trim() || effectiveAppName}
                  </p>
                  <p className="text-xs text-[#3F3F3C] leading-snug line-clamp-2">
                    {body.trim() ||
                      'New arrivals & exclusive offers are live now in store. Tap to browse.'}
                  </p>
                </div>
                <img
                  src={pwaLogoUrl || '/api/pwa/icon/192.png'}
                  alt=""
                  className="w-10 h-10 rounded-lg object-contain border border-[#E4E4E0] bg-white shrink-0"
                />
              </div>
              {imageUrl.trim() && (
                <div className="rounded-lg overflow-hidden border border-[#E4E4E0] bg-[#FAFAFA] max-h-28">
                  <img
                    src={imageUrl.trim()}
                    alt=""
                    className="w-full h-24 object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                </div>
              )}
              <div className="pt-1 border-t border-[#F0F0EC] flex items-center gap-3 text-[11px] font-bold text-[#F85606]">
                <span>
                  {targetUrl.includes('catalog')
                    ? 'Browse Catalog'
                    : targetUrl.includes('voucher')
                      ? 'View Deals'
                      : targetUrl.includes('install')
                        ? 'Open App'
                        : 'Shop Now'}
                </span>
              </div>
            </div>
          </div>

          {sendFeedback && (
            <div
              role="status"
              className={`p-3 text-xs rounded-md border ${
                sendFeedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {sendFeedback.message}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={testingThisPhone || sending}
              onClick={() => void handleTestOnThisPhone()}
              className="h-10 px-4 inline-flex items-center gap-2 text-xs font-semibold border border-[#141413] text-[#141413] hover:bg-[#141413] hover:text-white rounded-md disabled:opacity-50 cursor-pointer transition-colors"
            >
              {testingThisPhone ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Smartphone className="w-3.5 h-3.5" />
              )}
              <span>
                {testingThisPhone ? 'Testing...' : 'Test on This Phone'}
              </span>
            </button>
            <button
              type="submit"
              disabled={sending || testingThisPhone || !title.trim() || !body.trim()}
              className="h-10 px-5 inline-flex items-center gap-2 text-xs font-bold bg-[#F85606] hover:bg-[#E04D05] text-white rounded-md disabled:opacity-50 cursor-pointer"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>
                {sending
                  ? 'Sending to Installed Phones...'
                  : 'Send Notification Now'}
              </span>
            </button>
          </div>
        </form>

        {/* SENT HISTORY */}
        {stats && stats.history.length > 0 && (
          <div className="pt-4 border-t border-[#F0F0EC] space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#5A5A56]">
              Recent Sent Notifications
            </h4>
            <div className="space-y-2">
              {stats.history.map((item) => (
                <div
                  key={item.id}
                  className="p-3 rounded-md bg-[#FAFAFA] border border-[#E4E4E0] flex flex-wrap items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-bold text-[#141413]">{item.title}</p>
                    <p className="text-[#5A5A56]">{item.body}</p>
                  </div>
                  <div className="text-right shrink-0 text-[11px] text-[#5A5A56]">
                    <p className="font-semibold text-[#141413] inline-flex items-center gap-1">
                      <Smartphone className="w-3 h-3 text-[#F85606]" />
                      <span>
                        {item.delivered}/{item.targeted} delivered
                      </span>
                    </p>
                    <p>{new Date(item.sentAt).toLocaleString()}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
