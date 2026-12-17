import { doc, setDoc } from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  reportFirestoreError,
  sanitizeShortLinkForFirestore,
  verifyAdminAccessOnServer,
} from '../firebase';
import { isTransientFirestoreError } from './liveSync';

export type WebappShareDestination = 'storefront' | 'install' | 'reels';

export interface WebappShortLinkResult {
  shortUrl: string;
  shortCode: string;
  brandedShortUrl: string;
  targetUrl: string;
  targetPath: string;
  publicOrigin: string;
  externalShortened: boolean;
  customAliasApplied?: boolean;
}

const DESTINATION_TARGET_MAP: Record<
  WebappShareDestination,
  { path: string; code: string; brandedPath: string; label: string }
> = {
  storefront: {
    path: '/',
    code: 'fgoldfashion',
    brandedPath: '/fgoldfashion',
    label: 'Open Store Webapp',
  },
  install: {
    path: '/?install=1',
    code: 'fgold-app',
    brandedPath: '/fgold-app',
    label: 'Open & Install Webapp',
  },
  reels: {
    path: '/?view=reels',
    code: 'fgold-reels',
    brandedPath: '/fgold-reels',
    label: 'Watch Store Reels',
  },
};

const clientShortLinkCache = new Map<string, WebappShortLinkResult>();

export function getPublicShareOrigin(): string {
  if (typeof window === 'undefined') return '';
  try {
    const parsed = new URL(window.location.origin);
    const hostLower = parsed.hostname.toLowerCase();
    if (hostLower.startsWith('ais-dev-') && hostLower.endsWith('.run.app')) {
      parsed.hostname = `ais-pre-${parsed.hostname.slice('ais-dev-'.length)}`;
    }
    return parsed.origin;
  } catch {
    return window.location.origin;
  }
}

export function getFallbackShortUrl(
  destination: WebappShareDestination = 'storefront'
): string {
  const origin = getPublicShareOrigin();
  const spec = getDestinationSpec(destination);
  return `${origin}${spec.brandedPath}`;
}

export function getDestinationSpec(destination: WebappShareDestination) {
  return DESTINATION_TARGET_MAP[destination] || DESTINATION_TARGET_MAP.storefront;
}

export async function copyTextSafely(text: string): Promise<boolean> {
  if (!text || typeof window === 'undefined') return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand copy fallback for restricted preview frames
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}

export async function getOrCreateWebappShortLink(
  destination: WebappShareDestination = 'storefront',
  options?: { forceRefresh?: boolean; customAlias?: string; storeName?: string }
): Promise<WebappShortLinkResult> {
  const origin = getPublicShareOrigin();
  const spec = getDestinationSpec(destination);
  const customAliasClean = String(options?.customAlias || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);

  const cacheKey = `${origin}|${spec.path}|${customAliasClean}`;

  if (!options?.forceRefresh) {
    const cached = clientShortLinkCache.get(cacheKey);
    if (cached) return cached;
  }

  const defaultPath = customAliasClean ? `/s/${customAliasClean}` : spec.brandedPath;
  const fallbackResult: WebappShortLinkResult = {
    shortUrl: `${origin}${defaultPath}`,
    shortCode: customAliasClean || spec.code,
    brandedShortUrl: `${origin}${defaultPath}`,
    targetUrl: `${origin}${spec.path}`,
    targetPath: spec.path,
    publicOrigin: origin,
    externalShortened: false,
    customAliasApplied: Boolean(customAliasClean),
  };

  try {
    const resp = await fetch('/api/short-links/shorten', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPath: spec.path,
        code: customAliasClean || spec.code,
        customAlias: customAliasClean || undefined,
        storeName: options?.storeName,
        forceRefresh: Boolean(options?.forceRefresh),
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (resp.ok) {
      const data = (await resp.json()) as Partial<WebappShortLinkResult> & {
        ok?: boolean;
      };
      if (data.ok && (data.brandedShortUrl || data.shortUrl)) {
        const publicOrigin = data.publicOrigin || origin;
        const directUrl = data.brandedShortUrl || data.shortUrl || fallbackResult.shortUrl;
        const resolvedCode =
          data.shortCode ||
          directUrl.split('/').pop() ||
          customAliasClean ||
          spec.code;
        const normalized: WebappShortLinkResult = {
          shortUrl: directUrl,
          shortCode: resolvedCode,
          brandedShortUrl: directUrl,
          targetUrl: data.targetUrl || `${publicOrigin}${spec.path}`,
          targetPath: data.targetPath || spec.path,
          publicOrigin,
          externalShortened: false,
          customAliasApplied: Boolean(data.customAliasApplied),
        };
        clientShortLinkCache.set(cacheKey, normalized);

        // Save relative path mapping in Firestore only when verified store admin is signed in
        if (auth.currentUser?.emailVerified === true) {
          const signedInUser = auth.currentUser;
          void verifyAdminAccessOnServer(signedInUser).then((access) => {
            if (
              access.isAdmin &&
              (access.permissions.managePush || access.permissions.manageSettings)
            ) {
              void persistShortLinkIfAdmin(
                customAliasClean || spec.code,
                spec.label,
                spec.path
              );
            }
          });
        }

        return normalized;
      }
    }
  } catch {
    // Graceful built-in direct path fallback below
  }

  return fallbackResult;
}

async function persistShortLinkIfAdmin(
  code: string,
  label: string,
  targetPath: string,
  externalShortUrl?: string
): Promise<void> {
  const path = `shortLinks/${code}`;
  try {
    const { id, payload } = sanitizeShortLinkForFirestore({
      code,
      label,
      targetPath,
      externalShortUrl,
    });
    await setDoc(doc(db, 'shortLinks', id), payload);
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (
      !msg.includes('permission') &&
      !msg.includes('insufficient') &&
      !isTransientFirestoreError(err)
    ) {
      reportFirestoreError(err, OperationType.WRITE, path);
    }
  }
}
