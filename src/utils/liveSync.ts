export type StorefrontSyncScope =
  | 'siteConfig'
  | 'hero3d'
  | 'highlight'
  | 'products'
  | 'all';

const SYNC_CHANNEL_NAME = 'fgold_storefront_live_sync_v1';
const SYNC_STORAGE_PULSE_KEY = 'fgold_live_sync_pulse_v1';

interface SyncMessage {
  scope: StorefrontSyncScope;
  senderId: string;
  ts: number;
}

const TAB_SENDER_ID = `${Date.now().toString(36)}-${Math.random()
  .toString(36)
  .slice(2, 8)}`;

export function isTransientFirestoreError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code).toLowerCase()
      : '';
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error || '').toLowerCase();

  if (code.includes('permission-denied') || message.includes('insufficient permissions')) {
    return false;
  }

  return (
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('cancelled') ||
    code.includes('aborted') ||
    code.includes('internal') ||
    code.includes('unknown') ||
    code.includes('resource-exhausted') ||
    code.includes('failed-precondition') ||
    message.includes('the client is offline') ||
    message.includes('network') ||
    message.includes('timeout') ||
    message.includes('failed to fetch') ||
    message.includes('failed to get document because the client is offline')
  );
}

export function broadcastStorefrontUpdate(scope: StorefrontSyncScope): void {
  if (typeof window === 'undefined') return;

  const payload: SyncMessage = {
    scope,
    senderId: TAB_SENDER_ID,
    ts: Date.now(),
  };

  try {
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channel.postMessage(payload);
      channel.close();
    }
  } catch {
    // Ignore BroadcastChannel errors in restricted WebViews
  }

  try {
    window.localStorage.setItem(SYNC_STORAGE_PULSE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore localStorage quota/private mode errors
  }
}

export function subscribeStorefrontBroadcast(
  onUpdate: (scope: StorefrontSyncScope) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let channel: BroadcastChannel | null = null;
  try {
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent<SyncMessage>) => {
        const msg = event.data;
        if (!msg || msg.senderId === TAB_SENDER_ID) return;
        onUpdate(msg.scope || 'all');
      };
    }
  } catch {
    channel = null;
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key !== SYNC_STORAGE_PULSE_KEY || !event.newValue) return;
    try {
      const msg = JSON.parse(event.newValue) as SyncMessage;
      if (!msg || msg.senderId === TAB_SENDER_ID) return;
      onUpdate(msg.scope || 'all');
    } catch {
      // Ignore malformed storage payload
    }
  };

  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener('storage', handleStorage);
    if (channel) {
      try {
        channel.close();
      } catch {
        // Ignore close errors
      }
    }
  };
}
