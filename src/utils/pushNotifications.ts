import { auth } from '../firebase';
import { getAdminUnlockToken } from './adminSecurity';

export interface PushBroadcastEntry {
  id: string;
  title: string;
  body: string;
  url: string;
  imageUrl?: string;
  sentAt: string;
  targeted: number;
  delivered: number;
  removedExpired: number;
  failed: number;
}

export interface AdminPushStats {
  totalDevices: number;
  standaloneDevices: number;
  androidDevices: number;
  iosDevices: number;
  desktopDevices: number;
  history: PushBroadcastEntry[];
}

export interface LatestStoreBroadcast {
  id: string;
  title: string;
  body: string;
  url: string;
  imageUrl?: string;
  sentAt: string;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as (Navigator & { standalone?: boolean }) | undefined;
  return (
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
    nav?.standalone === true
  );
}

export function detectDevicePlatform(): 'android' | 'ios' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  if (/android/.test(ua)) return 'android';
  if (
    /iphone|ipad|ipod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  ) {
    return 'ios';
  }
  return 'desktop';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function ensurePushRegistration(): Promise<ServiceWorkerRegistration> {
  const existingRoot = await navigator.serviceWorker.getRegistration('/');
  if (existingRoot) {
    if (existingRoot.active) return existingRoot;
    await navigator.serviceWorker.ready.catch(() => existingRoot);
    return existingRoot;
  }

  const registered = await navigator.serviceWorker.register('/sw.js', {
    scope: '/',
  });

  if (!registered.active) {
    await new Promise<void>((resolve) => {
      const worker = registered.installing || registered.waiting;
      if (!worker) {
        resolve();
        return;
      }
      const timer = window.setTimeout(resolve, 4000);
      worker.addEventListener('statechange', () => {
        if (worker.state === 'activated') {
          window.clearTimeout(timer);
          resolve();
        }
      });
    });
  }

  return registered;
}

async function cleanupLegacyPushScope(): Promise<void> {
  try {
    const legacyReg = await navigator.serviceWorker.getRegistration('/push-alerts/');
    if (!legacyReg) return;
    const legacySub = await legacyReg.pushManager.getSubscription();
    if (legacySub) {
      const oldEndpoint = legacySub.endpoint;
      await legacySub.unsubscribe().catch(() => {});
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: oldEndpoint }),
      }).catch(() => {});
    }
    await legacyReg.unregister().catch(() => {});
  } catch {
    // ignore cleanup errors
  }
}

export async function subscribeDeviceToPush(
  requestPermissionIfNeeded = true
): Promise<{
  subscribed: boolean;
  permission: NotificationPermission | 'unsupported';
  endpoint?: string;
  reason?: string;
}> {
  if (!isPushSupported()) {
    const isIos = detectDevicePlatform() === 'ios';
    return {
      subscribed: false,
      permission: 'unsupported',
      reason: isIos && !isStandalonePwa()
        ? 'On iPhone/iPad, tap Share → Add to Home Screen first, then open the installed app to allow notifications.'
        : 'Push notifications are not supported in this browser or preview frame.',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    if (!requestPermissionIfNeeded) {
      return { subscribed: false, permission };
    }
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return {
      subscribed: false,
      permission,
      reason:
        permission === 'denied'
          ? 'Notifications are blocked for this site. Allow notifications in your phone browser or app settings.'
          : 'Notification permission was dismissed.',
    };
  }

  const keyResp = await fetch('/api/push/vapid-public-key');
  const keyJson = (await keyResp.json().catch(() => ({}))) as {
    ok?: boolean;
    publicKey?: string;
  };
  if (!keyResp.ok || !keyJson.ok || !keyJson.publicKey) {
    throw new Error('Could not obtain notification server key.');
  }

  await cleanupLegacyPushScope();

  const registration = await ensurePushRegistration();
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyJson.publicKey),
    });
  }

  const subResp = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subscription: subscription.toJSON(),
      platform: detectDevicePlatform(),
      isStandalone: isStandalonePwa(),
    }),
  });

  const subJson = (await subResp.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
  };
  if (!subResp.ok || !subJson.ok) {
    throw new Error(subJson.message || 'Could not save device notification subscription.');
  }

  return {
    subscribed: true,
    permission: 'granted',
    endpoint: subscription.endpoint,
  };
}

export async function syncExistingPushSubscription(): Promise<boolean> {
  if (!isPushSupported() || Notification.permission !== 'granted') {
    return false;
  }
  try {
    const res = await subscribeDeviceToPush(false);
    return res.subscribed;
  } catch {
    return false;
  }
}

export async function unsubscribeDeviceFromPush(): Promise<void> {
  if (!isPushSupported()) return;
  for (const scope of ['/', '/push-alerts/']) {
    const registration = await navigator.serviceWorker.getRegistration(scope).catch(() => undefined);
    if (!registration) continue;
    const subscription = await registration.pushManager.getSubscription().catch(() => null);
    if (!subscription) continue;
    const endpoint = subscription.endpoint;
    await subscription.unsubscribe().catch(() => {});
    await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    }).catch(() => {});
  }
}

export async function showSystemNotificationIfPermitted(
  broadcast: LatestStoreBroadcast
): Promise<void> {
  if (!isPushSupported() || Notification.permission !== 'granted') {
    return;
  }
  try {
    const shownKey = `fgold_os_notified_${broadcast.id}`;
    try {
      if (window.localStorage.getItem(shownKey) === '1') return;
      window.localStorage.setItem(shownKey, '1');
    } catch {
      // ignore storage failure
    }

    const registration = await ensurePushRegistration();
    const existing = await registration
      .getNotifications({ tag: broadcast.id })
      .catch(() => []);
    if (existing.length > 0) return;

    const sentTime = Date.parse(broadcast.sentAt);
    type ExtendedNotificationOptions = NotificationOptions & {
      renotify?: boolean;
      timestamp?: number;
      image?: string;
    };
    const notificationOptions: ExtendedNotificationOptions = {
      body: broadcast.body,
      icon: '/api/pwa/icon/192.png',
      badge: '/api/pwa/badge/96.png',
      tag: broadcast.id,
      renotify: false,
      silent: false,
      timestamp: Number.isFinite(sentTime) ? sentTime : Date.now(),
      data: { url: broadcast.url || '/' },
      ...(broadcast.imageUrl ? { image: broadcast.imageUrl } : {}),
    };
    await registration.showNotification(broadcast.title, notificationOptions);
  } catch {
    // ignore browser notification restrictions
  }
}

export async function fetchLatestStoreBroadcast(): Promise<LatestStoreBroadcast | null> {
  try {
    const resp = await fetch('/api/push/latest');
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      ok?: boolean;
      latest?: LatestStoreBroadcast | null;
    };
    return data.ok && data.latest ? data.latest : null;
  } catch {
    return null;
  }
}

async function buildAdminHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in as the authorized store owner before managing push notifications.');
  }
  const idToken = await user.getIdToken();
  const unlockToken = getAdminUnlockToken();
  if (!unlockToken) {
    throw new Error('Unlock Admin Security with Biometrics or Password first.');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
    'X-Admin-Unlock-Token': unlockToken,
  };
}

export async function fetchAdminPushStats(): Promise<AdminPushStats> {
  const headers = await buildAdminHeaders();
  const resp = await fetch('/api/admin/push/stats', { headers });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    stats?: AdminPushStats;
  };
  if (!resp.ok || !data.ok || !data.stats) {
    throw new Error(data.message || 'Could not load installed phone notification stats.');
  }
  return data.stats;
}

export async function sendAdminPushBroadcast(input: {
  title: string;
  body: string;
  url?: string;
  imageUrl?: string;
}): Promise<PushBroadcastEntry> {
  const headers = await buildAdminHeaders();
  const resp = await fetch('/api/admin/push/send', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    entry?: PushBroadcastEntry;
  };
  if (!resp.ok || !data.ok || !data.entry) {
    throw new Error(data.message || 'Could not send push notification to installed phones.');
  }
  return data.entry;
}

export async function sendAdminTestPushNotification(input: {
  endpoint?: string;
  title?: string;
  body?: string;
  url?: string;
  imageUrl?: string;
}): Promise<{ delivered: number; targeted: number }> {
  const headers = await buildAdminHeaders();
  const resp = await fetch('/api/admin/push/test', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    delivered?: number;
    targeted?: number;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(
      data.message || 'Could not deliver test notification to this phone.'
    );
  }
  return {
    delivered: Number(data.delivered || 0),
    targeted: Number(data.targeted || 0),
  };
}
