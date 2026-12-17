import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  sanitizeFavoriteSoundForFirestore,
  sanitizePublicMediaForFirestore,
} from '../firebase';
import { FavoriteSound } from '../types';
import { getAdminUnlockToken } from './adminSecurity';

export const MEDIA_FILE_ACCEPT =
  'image/*,video/*,.mp4,.mov,.webm,.mkv,.avi,.m4v,.wmv,.flv,.3gp,.3g2,.ogv,.ogg,.mpeg,.mpg,.ts,.mts,.m2ts,.vob,.heic,.heif,.avif,.tiff,.tif,.bmp,.png,.jpg,.jpeg,.webp,.gif';

export const VIDEO_FILE_ACCEPT =
  'video/*,.mp4,.mov,.webm,.mkv,.avi,.m4v,.wmv,.flv,.3gp,.3g2,.ogv,.ogg,.mpeg,.mpg,.ts,.mts,.m2ts,.vob';

export const AUDIO_FILE_ACCEPT = 'audio/*,.mp3,.m4a,.wav,.aac,.ogg,.flac';

const VIDEO_EXTENSIONS = [
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.avi',
  '.m4v',
  '.wmv',
  '.flv',
  '.3gp',
  '.3g2',
  '.ogv',
  '.ogg',
  '.mpeg',
  '.mpg',
  '.ts',
  '.mts',
  '.m2ts',
  '.vob',
];

export function isVideoFile(file: File): boolean {
  if (file.type.toLowerCase().startsWith('video/')) return true;
  const lowerName = file.name.toLowerCase();
  return VIDEO_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
}

export function normalizeMediaUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed, 'https://example.invalid');
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'dropbox.com' || host.endsWith('.dropbox.com')) {
      parsed.searchParams.delete('dl');
      parsed.searchParams.set('raw', '1');
      return parsed.toString();
    }
  } catch {
    // Keep original trimmed URL if relative or non-standard
  }
  return trimmed;
}

export function getVideoEmbedUrl(
  rawUrl: string,
  options?: { autoplay?: boolean }
): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  const auto = Boolean(options?.autoplay);

  try {
    const parsed = new URL(trimmed, 'https://example.invalid');
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'youtu.be') {
      const videoId = parsed.pathname.split('/').filter(Boolean)[0];
      if (!videoId) return null;
      const params = new URLSearchParams({ rel: '0', playsinline: '1' });
      if (auto) {
        params.set('autoplay', '1');
        params.set('mute', '1');
        params.set('loop', '1');
        params.set('playlist', videoId);
      }
      return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      let videoId = '';
      if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/')[2] || '';
      } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/live/')) {
        videoId = parsed.pathname.split('/')[2] || '';
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
      if (!videoId) return null;
      const params = new URLSearchParams({ rel: '0', playsinline: '1' });
      if (auto) {
        params.set('autoplay', '1');
        params.set('mute', '1');
        params.set('loop', '1');
        params.set('playlist', videoId);
      }
      return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
    }

    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      let videoId = '';
      if (host === 'player.vimeo.com' && parsed.pathname.startsWith('/video/')) {
        videoId = parsed.pathname.split('/')[2] || '';
      } else {
        const segments = parsed.pathname.split('/').filter(Boolean);
        const last = segments[segments.length - 1];
        if (last && /^\d+$/.test(last)) videoId = last;
      }
      if (!videoId) return null;
      const params = new URLSearchParams({ playsinline: '1' });
      if (auto) {
        params.set('autoplay', '1');
        params.set('muted', '1');
        params.set('loop', '1');
      }
      return `https://player.vimeo.com/video/${videoId}?${params.toString()}`;
    }

    if (host === 'drive.google.com') {
      const match = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      const fileId = match?.[1] || parsed.searchParams.get('id');
      if (fileId) {
        return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
      }
    }

    if (host === 'dailymotion.com' || host === 'dai.ly') {
      const id =
        host === 'dai.ly'
          ? parsed.pathname.split('/').filter(Boolean)[0]
          : parsed.pathname.match(/\/video\/([^_/?]+)/)?.[1];
      if (id) {
        return `https://www.dailymotion.com/embed/video/${encodeURIComponent(id)}${auto ? '?autoplay=1&mute=1' : ''}`;
      }
    }

    if (host === 'streamable.com') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      if (id && id !== 'e') {
        return `https://streamable.com/e/${encodeURIComponent(id)}${auto ? '?autoplay=1&muted=1' : ''}`;
      }
    }
  } catch {
    return null;
  }

  return null;
}

const EXPLICIT_IMAGE_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.tif',
  '.tiff',
  '.avif',
  '.heic',
  '.heif',
  '.jfif',
  '.ico',
];

const VIDEO_EXTENSION_MIME_MAP: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
  '.flv': 'video/x-flv',
  '.3gp': 'video/3gpp',
  '.3g2': 'video/3gpp2',
  '.ogv': 'video/ogg',
  '.ogg': 'video/ogg',
  '.mpeg': 'video/mpeg',
  '.mpg': 'video/mpeg',
  '.ts': 'video/mp2t',
  '.mts': 'video/mp2t',
  '.m2ts': 'video/mp2t',
  '.vob': 'video/dvd',
};

export function extractCloudMediaId(url: string): string | null {
  const trimmed = String(url || '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/api\/media\/c\/([a-zA-Z0-9_-]{1,128})(?:[?#]|$)/);
  return match ? match[1] : null;
}

export function extractCloudMediaInfo(url: string): { id: string; parts: number } | null {
  const id = extractCloudMediaId(url);
  if (!id) return null;
  try {
    const parsed = new URL(url.trim(), 'https://example.invalid');
    const rawParts = Number(parsed.searchParams.get('parts') || 1);
    const parts =
      Number.isInteger(rawParts) && rawParts >= 2 && rawParts <= 240 ? rawParts : 1;
    return { id, parts };
  } catch {
    return { id, parts: 1 };
  }
}

export function isExplicitImageUrl(url: string): boolean {
  const lower = String(url || '').trim().toLowerCase();
  if (!lower) return false;
  if (lower.startsWith('data:image/')) return true;
  const clean = lower.split('#')[0].split('?')[0];
  if (clean.includes('/uploads/image-') || clean.includes('/api/media/c/img-')) {
    return true;
  }
  return EXPLICIT_IMAGE_EXTENSIONS.some((ext) => clean.endsWith(ext));
}

export function getVideoMimeHint(url: string): string | undefined {
  const lower = String(url || '').trim().toLowerCase();
  if (!lower) return undefined;
  if (lower.startsWith('data:video/')) {
    return lower.slice(5).split(/[;,]/)[0] || undefined;
  }
  const clean = lower.split('#')[0].split('?')[0];
  for (const [ext, mime] of Object.entries(VIDEO_EXTENSION_MIME_MAP)) {
    if (clean.endsWith(ext)) return mime;
  }
  return undefined;
}

export type MediaKind = 'image' | 'video' | 'embed';

export function detectMediaKind(
  src: string,
  expectedKind: 'auto' | 'video' = 'auto'
): MediaKind {
  const trimmed = String(src || '').trim();
  if (!trimmed) return 'image';

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:video/')) return 'video';
  if (lower.startsWith('data:image/')) return 'image';

  if (getVideoEmbedUrl(trimmed)) return 'embed';

  const withoutHash = lower.split('#')[0];
  const withoutQuery = withoutHash.split('?')[0];
  if (VIDEO_EXTENSIONS.some((ext) => withoutQuery.endsWith(ext))) {
    return 'video';
  }

  if (
    withoutQuery.includes('/uploads/video-') ||
    withoutQuery.includes('/api/media/c/vid-') ||
    lower.includes('#video') ||
    lower.includes('media=video') ||
    lower.includes('mime=video') ||
    lower.includes('kind=video')
  ) {
    return 'video';
  }

  if (withoutQuery.includes('/api/media/c/img-')) {
    return 'image';
  }

  let decodedQuery = '';
  const qIndex = withoutHash.indexOf('?');
  if (qIndex >= 0) {
    const rawQuery = withoutHash.slice(qIndex + 1);
    try {
      decodedQuery = decodeURIComponent(rawQuery).toLowerCase();
    } catch {
      decodedQuery = rawQuery.toLowerCase();
    }
    if (
      decodedQuery.includes('content-type=video/') ||
      decodedQuery.includes('content_type=video/') ||
      decodedQuery.includes('type=video/') ||
      decodedQuery.includes('type=video&') ||
      decodedQuery.endsWith('type=video') ||
      /[?&](format|ext)=(mp4|mov|webm|mkv|avi|m4v|3gp|ogv)\b/.test(`?${decodedQuery}`)
    ) {
      return 'video';
    }
    try {
      const parsed = new URL(trimmed, 'https://example.invalid');
      for (const value of parsed.searchParams.values()) {
        const valClean = value.trim().toLowerCase().split('#')[0].split('?')[0];
        if (VIDEO_EXTENSIONS.some((ext) => valClean.endsWith(ext))) {
          return 'video';
        }
      }
    } catch {
      // Ignore invalid query parsing
    }
  }

  if (expectedKind === 'video') {
    return 'video';
  }

  return 'image';
}

const SINGLE_SHOT_MAX_BYTES = 3 * 1024 * 1024; // 3 MB fast single-request upload
const PARALLEL_WORKERS = 4; // 4 concurrent proxy-friendly streams (keeps 2 HTTP slots free)

function getChunkSizeForFile(totalBytes: number): number {
  if (totalBytes <= 32 * 1024 * 1024) return 1 * 1024 * 1024; // 1 MB fast smooth chunks
  if (totalBytes <= 128 * 1024 * 1024) return 2 * 1024 * 1024; // 2 MB chunks
  if (totalBytes <= 512 * 1024 * 1024) return 4 * 1024 * 1024; // 4 MB chunks for heavy clips
  return 8 * 1024 * 1024; // 8 MB chunks for >512 MB up to 2 GB reels
}

function throwFriendlyUploadError(status: number, reason?: string): never {
  if (reason === 'unsupported_media_format') {
    throw new Error('Unsupported file format. Upload any image or video file.');
  }
  if (reason === 'file_too_large' || reason === 'chunk_too_large' || status === 413) {
    throw new Error('File exceeds the 2 GB upload limit.');
  }
  if (reason === 'video_processing_failed') {
    throw new Error('Could not process this video format. Try converting to MP4 (H.264) or a smaller clip.');
  }
  if (reason === 'empty_file') {
    throw new Error('Selected file is empty (0 bytes). Please choose a valid photo or video.');
  }
  if (reason === 'admin_biometric_or_password_required') {
    throw new Error('Please unlock Admin Security with Biometrics or Password before uploading.');
  }
  if (reason === 'admin_only_upload' || status === 401 || status === 403) {
    throw new Error('Store manager session expired or unauthorized. Please sign in again and retry.');
  }
  if (status === 502 || status === 504) {
    throw new Error('Server connection timed out while uploading. Please check your connection and retry.');
  }
  if (reason) {
    throw new Error(`Upload failed (${reason}). Please try again.`);
  }
  throw new Error('Could not upload media file. Please check your connection and try again.');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 35000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Upload request timed out. Please check your connection and retry.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function pollVideoProcessingJob(
  jobId: string,
  statusToken: string,
  idToken: string,
  onProgress?: (percent: number) => void
): Promise<{
  url: string;
  mediaKind: 'video';
  sameFile: boolean;
  transcoded: boolean;
  posterDataUrl?: string;
}> {
  const maxWaitMs = 12 * 60 * 1000;
  const started = Date.now();
  let pollCount = 0;
  let consecutiveErrors = 0;
  let activeToken = idToken;

  while (Date.now() - started < maxWaitMs) {
    await new Promise((r) => setTimeout(r, pollCount < 8 ? 250 : 600));
    pollCount += 1;

    let resp: Response;
    try {
      resp = await fetchWithTimeout(
        `/api/media/upload/status/${encodeURIComponent(jobId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${activeToken}`,
            'X-Upload-Token': statusToken,
            ...(getAdminUnlockToken()
              ? { 'X-Admin-Unlock-Token': getAdminUnlockToken()! }
              : {}),
          },
        },
        15000
      );
    } catch (err) {
      consecutiveErrors += 1;
      if (consecutiveErrors <= 8) {
        await new Promise((r) => setTimeout(r, Math.min(2500, 500 * consecutiveErrors)));
        continue;
      }
      throw err;
    }

    if (resp.status === 401 && consecutiveErrors < 4 && auth.currentUser) {
      consecutiveErrors += 1;
      try {
        activeToken = await auth.currentUser.getIdToken(true);
        continue;
      } catch {
        // Fall through to normal error handling
      }
    }

    if (
      (resp.status === 429 || resp.status === 502 || resp.status === 503 || resp.status === 504) &&
      consecutiveErrors < 8
    ) {
      consecutiveErrors += 1;
      await new Promise((r) => setTimeout(r, Math.min(2500, 500 * consecutiveErrors)));
      continue;
    }

    consecutiveErrors = 0;

    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: 'processing' | 'done' | 'error';
      progress?: number;
      url?: string;
      sameFile?: boolean;
      transcoded?: boolean;
      posterDataUrl?: string;
      reason?: string;
    };

    if (!resp.ok && resp.status !== 200) {
      throwFriendlyUploadError(resp.status, data.reason);
    }

    if (data.status === 'error' || data.ok === false) {
      throwFriendlyUploadError(resp.status || 500, data.reason || 'video_processing_failed');
    }

    if (data.status === 'done' && data.url) {
      onProgress?.(94);
      return {
        url: data.url,
        mediaKind: 'video',
        sameFile: Boolean(data.sameFile),
        transcoded: Boolean(data.transcoded),
        posterDataUrl:
          typeof data.posterDataUrl === 'string' && data.posterDataUrl.startsWith('data:image/')
            ? data.posterDataUrl
            : undefined,
      };
    }

    const jobPct = Number(data.progress || 0);
    const mappedPct = Math.min(94, Math.max(88, Math.round(88 + (jobPct / 100) * 6)));
    onProgress?.(mappedPct);
  }

  throw new Error('Video optimization took too long. Please try a shorter or pre-compressed MP4 clip.');
}

function xhrSendBinary<T = Record<string, unknown>>(
  method: 'POST' | 'PUT',
  url: string,
  headers: Record<string, string>,
  body: Blob,
  timeoutMs: number,
  onUploadBytes?: (loadedBytes: number) => void
): Promise<{ status: number; data: T }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    xhr.timeout = timeoutMs;
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable || ev.loaded > 0) {
        onUploadBytes?.(ev.loaded);
      }
    };

    xhr.onload = () => {
      let data = {} as T;
      try {
        data = JSON.parse(xhr.responseText || '{}') as T;
      } catch {
        data = {} as T;
      }
      resolve({ status: xhr.status, data });
    };

    xhr.onerror = () => {
      reject(new Error('Network connection interrupted while uploading media.'));
    };

    xhr.ontimeout = () => {
      reject(new Error('Upload request timed out. Please check your connection and retry.'));
    };

    xhr.onabort = () => {
      reject(new Error('Upload was cancelled.'));
    };

    xhr.send(body);
  });
}

export const REEL_MAX_VIDEO_BYTES = 50 * 1024 * 1024; // ~50 MB target cloud-compressed reel budget
export const REEL_MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB raw upload limit (supports 500 MB+ reels)

const CLOUD_MEDIA_MAX_DATA_URL_LEN = 720000;
const CLOUD_VIDEO_CHUNK_RAW_BYTES = 524286; // divisible by 3 -> ~699 KB base64 per Firestore doc (< 750 KB rule)
const CLOUD_VIDEO_MAX_CHUNKS = 220; // ~110 MB max cloud-persisted video in Firestore publicMedia

function blobToVideoDataUrl(blob: Blob, safeVideoMime: string): Promise<string> {
  const normalizedMime = safeVideoMime.startsWith('video/') ? safeVideoMime : 'video/mp4';
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read video chunk.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Invalid video chunk data.'));
        return;
      }
      const raw = reader.result;
      const commaIdx = raw.indexOf(',');
      if (commaIdx < 0) {
        reject(new Error('Invalid data URL format.'));
        return;
      }
      const b64 = raw.slice(commaIdx + 1);
      // Enforce valid `data:video/...;base64,` prefix required by firestore.rules
      const header = raw.slice(0, commaIdx);
      const outHeader = header.startsWith('data:video/')
        ? header
        : `data:${normalizedMime};base64`;
      resolve(`${outHeader},${b64}`);
    };
    reader.readAsDataURL(new Blob([blob], { type: normalizedMime }));
  });
}

async function persistMediaDataUrlToCloud(
  dataUrl: string,
  mediaKind: 'image' | 'video'
): Promise<string> {
  const prefix = mediaKind === 'video' ? 'vid' : 'img';
  const rawId = `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const { id, payload } = sanitizePublicMediaForFirestore({
    id: rawId,
    dataUrl,
    mediaKind,
  });
  await setDoc(doc(db, 'publicMedia', id), payload);
  return `/api/media/c/${id}`;
}

export async function persistPosterDataUrlToCloud(
  posterDataUrl?: string
): Promise<string | undefined> {
  if (
    typeof posterDataUrl !== 'string' ||
    !posterDataUrl.startsWith('data:image/') ||
    posterDataUrl.length > CLOUD_MEDIA_MAX_DATA_URL_LEN
  ) {
    return undefined;
  }
  try {
    return await persistMediaDataUrlToCloud(posterDataUrl, 'image');
  } catch {
    return posterDataUrl.length <= 120000 ? posterDataUrl : undefined;
  }
}

async function fetchServerVideoBlobInRanges(
  serverUrl: string,
  maxCloudBytes: number
): Promise<{ blob: Blob; mimeType: string } | null> {
  const RANGE_SLICE_BYTES = 4 * 1024 * 1024; // Strictly <= Cloud Run 32 MB ceiling & server MAX_STREAM_RANGE_BYTES
  let totalBytes = 0;
  let resolvedMime = 'video/mp4';

  try {
    const headResp = await fetchWithTimeout(serverUrl, { method: 'HEAD' }, 20000);
    if (!headResp.ok) return null;
    totalBytes = Number(headResp.headers.get('content-length') || 0);
    const ct = (headResp.headers.get('content-type') || 'video/mp4').split(';')[0].trim();
    if (ct.startsWith('video/')) resolvedMime = ct;
  } catch {
    totalBytes = 0;
  }

  if (totalBytes > maxCloudBytes) {
    return null;
  }

  if (!Number.isFinite(totalBytes) || totalBytes <= RANGE_SLICE_BYTES) {
    const resp = await fetchWithTimeout(serverUrl, { method: 'GET' }, 120000);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    if (blob.size === 0 || blob.size > maxCloudBytes) return null;
    const ct = (resp.headers.get('content-type') || resolvedMime).split(';')[0].trim();
    return { blob, mimeType: ct.startsWith('video/') ? ct : resolvedMime };
  }

  const parts: ArrayBuffer[] = [];
  let offset = 0;
  while (offset < totalBytes) {
    const end = Math.min(totalBytes - 1, offset + RANGE_SLICE_BYTES - 1);
    let sliceBuf: ArrayBuffer | null = null;
    let fullFallback = false;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const resp = await fetchWithTimeout(
          serverUrl,
          {
            method: 'GET',
            headers: { Range: `bytes=${offset}-${end}` },
          },
          60000
        );
        if (!resp.ok) {
          throw new Error(`range_http_${resp.status}`);
        }
        const ct = (resp.headers.get('content-type') || resolvedMime).split(';')[0].trim();
        if (ct.startsWith('video/')) resolvedMime = ct;
        sliceBuf = await resp.arrayBuffer();
        if (resp.status === 200) {
          fullFallback = true;
        }
        break;
      } catch {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
      }
    }

    if (!sliceBuf || sliceBuf.byteLength === 0) {
      return null;
    }
    parts.push(sliceBuf);
    if (fullFallback) {
      break;
    }
    offset += sliceBuf.byteLength;
  }

  const stitched = new Blob(parts, { type: resolvedMime });
  if (stitched.size === 0 || stitched.size > maxCloudBytes) {
    return null;
  }
  return { blob: stitched, mimeType: resolvedMime };
}

export async function tryPersistUploadedVideoToCloud(
  serverUrl: string,
  opts?: {
    localFile?: File;
    sameFile?: boolean;
    transcoded?: boolean;
    onProgress?: (percent: number) => void;
    onStage?: (stage: 'uploading' | 'processing' | 'persisting') => void;
  }
): Promise<string> {
  try {
    const maxCloudBytes = CLOUD_VIDEO_CHUNK_RAW_BYTES * CLOUD_VIDEO_MAX_CHUNKS;

    // Fast path: skip re-downloading when server kept the exact file or an untranscoded web-native file
    let sourceBlob: Blob | null = null;
    let safeVideoMime = 'video/mp4';

    const localFile = opts?.localFile;
    const canReuseLocalFile =
      Boolean(localFile) &&
      localFile!.size > 0 &&
      localFile!.size <= maxCloudBytes &&
      (Boolean(opts?.sameFile) ||
        (!opts?.transcoded && /\.(mp4|m4v|webm|ogv|ogg)$/i.test(localFile!.name)));

    if (canReuseLocalFile && localFile) {
      sourceBlob = localFile;
      const hinted =
        (localFile.type && localFile.type.startsWith('video/')
          ? localFile.type.split(';')[0].trim()
          : undefined) || getVideoMimeHint(localFile.name);
      safeVideoMime = hinted && hinted.startsWith('video/') ? hinted : 'video/mp4';
    } else {
      const downloaded = await fetchServerVideoBlobInRanges(serverUrl, maxCloudBytes);
      if (!downloaded) return serverUrl;
      sourceBlob = downloaded.blob;
      safeVideoMime = downloaded.mimeType;
    }

    if (!sourceBlob || sourceBlob.size === 0 || sourceBlob.size > maxCloudBytes) {
      return serverUrl;
    }

    opts?.onStage?.('persisting');
    opts?.onProgress?.(95);

    if (sourceBlob.size <= CLOUD_VIDEO_CHUNK_RAW_BYTES) {
      const singleDataUrl = await blobToVideoDataUrl(sourceBlob, safeVideoMime);
      if (singleDataUrl.length <= CLOUD_MEDIA_MAX_DATA_URL_LEN) {
        const cloudUrl = await persistMediaDataUrlToCloud(singleDataUrl, 'video');
        opts?.onProgress?.(99);
        return cloudUrl;
      }
    }

    const totalParts = Math.ceil(sourceBlob.size / CLOUD_VIDEO_CHUNK_RAW_BYTES);
    if (totalParts < 2 || totalParts > CLOUD_VIDEO_MAX_CHUNKS) {
      return serverUrl;
    }

    const baseId = `vid-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    // Build chunk descriptors and process in batches of 4 to avoid peaking mobile RAM on 50 MB clips
    const BATCH_LIMIT = 4;
    const batchRanges: Array<{ startPart: number; endPart: number }> = [];
    for (let batchStart = 0; batchStart < totalParts; batchStart += BATCH_LIMIT) {
      batchRanges.push({
        startPart: batchStart,
        endPart: Math.min(totalParts, batchStart + BATCH_LIMIT),
      });
    }

    let completedBatches = 0;
    let nextBatchIdx = 0;
    const batchWorkerCount = Math.min(3, batchRanges.length);

    await Promise.all(
      Array.from({ length: batchWorkerCount }, async () => {
        while (nextBatchIdx < batchRanges.length) {
          const idx = nextBatchIdx;
          nextBatchIdx += 1;
          const { startPart, endPart } = batchRanges[idx];

          const encodedParts = await Promise.all(
            Array.from({ length: endPart - startPart }, (_, offset) => {
              const partIdx = startPart + offset;
              const startByte = partIdx * CLOUD_VIDEO_CHUNK_RAW_BYTES;
              const endByte = Math.min(
                sourceBlob!.size,
                startByte + CLOUD_VIDEO_CHUNK_RAW_BYTES
              );
              return blobToVideoDataUrl(
                sourceBlob!.slice(startByte, endByte),
                safeVideoMime
              );
            })
          );

          let lastErr: unknown = null;
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
              const batch = writeBatch(db);
              for (let offset = 0; offset < encodedParts.length; offset++) {
                const partIdx = startPart + offset;
                const { id: partDocId, payload } = sanitizePublicMediaForFirestore({
                  id: `${baseId}-p${partIdx}`,
                  dataUrl: encodedParts[offset],
                  mediaKind: 'video',
                });
                batch.set(doc(db, 'publicMedia', partDocId), payload);
              }
              await batch.commit();
              lastErr = null;
              break;
            } catch (err) {
              lastErr = err;
              if (attempt < 2) {
                await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
              }
            }
          }
          if (lastErr) {
            throw lastErr;
          }

          completedBatches += 1;
          const pct = Math.min(
            99,
            95 + Math.round((completedBatches / batchRanges.length) * 4)
          );
          opts?.onProgress?.(pct);
        }
      })
    );

    return `/api/media/c/${baseId}?parts=${totalParts}`;
  } catch {
    // Keep serverUrl fallback if cloud persistence is skipped
  }
  return serverUrl;
}

export async function uploadStoreMediaFile(
  file: File,
  options?: {
    videoOnly?: boolean;
    enhance?: boolean;
    maxVideoBytes?: number;
    skipCloudPersistence?: boolean;
    onProgress?: (percent: number) => void;
    onStage?: (stage: 'uploading' | 'processing' | 'persisting') => void;
    onCloudUrlReady?: (cloudUrl: string) => void;
  }
): Promise<{ url: string; mediaKind: 'image' | 'video'; posterUrl?: string }> {
  const videoDetected = isVideoFile(file);
  if (options?.videoOnly && !videoDetected) {
    throw new Error('Please choose a video file (.mp4, .mov, .webm, .mkv, .avi, etc.).');
  }
  if (file.size <= 0) {
    throw new Error('Selected file is empty (0 bytes). Please choose a valid photo or video.');
  }
  if (
    videoDetected &&
    options?.maxVideoBytes &&
    file.size > options.maxVideoBytes
  ) {
    const maxGb = options.maxVideoBytes / (1024 * 1024 * 1024);
    const limitLabel =
      maxGb >= 1
        ? `${Number.isInteger(maxGb) ? maxGb : maxGb.toFixed(1)} GB`
        : `${Math.round(options.maxVideoBytes / (1024 * 1024))} MB`;
    const fileSizeLabel =
      file.size >= 1024 * 1024 * 1024
        ? `${(file.size / (1024 * 1024 * 1024)).toFixed(2)} GB`
        : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
    throw new Error(
      `This video is ${fileSizeLabel}. Reels support uploads up to ${limitLabel}.`
    );
  }

  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as the store manager before uploading photos or videos.');
  }

  const finalizeVideoResult = async (
    serverUrl: string,
    meta: { sameFile: boolean; transcoded: boolean; posterDataUrl?: string }
  ): Promise<{ url: string; mediaKind: 'video'; posterUrl?: string }> => {
    const posterPromise = persistPosterDataUrlToCloud(meta.posterDataUrl);

    if (options?.skipCloudPersistence) {
      const posterUrl = await posterPromise;
      options?.onProgress?.(100);
      return { url: serverUrl, mediaKind: 'video', posterUrl };
    }

    if (options?.onCloudUrlReady) {
      const notify = options.onCloudUrlReady;
      void tryPersistUploadedVideoToCloud(serverUrl, {
        localFile: file,
        sameFile: meta.sameFile,
        transcoded: meta.transcoded,
      }).then((cloudUrl) => {
        if (cloudUrl && cloudUrl !== serverUrl) {
          notify(cloudUrl);
        }
      });
      const posterUrl = await posterPromise;
      options?.onProgress?.(100);
      return { url: serverUrl, mediaKind: 'video', posterUrl };
    }

    const [synced, posterUrl] = await Promise.all([
      tryPersistUploadedVideoToCloud(serverUrl, {
        localFile: file,
        sameFile: meta.sameFile,
        transcoded: meta.transcoded,
        onProgress: options?.onProgress,
        onStage: options?.onStage,
      }),
      posterPromise,
    ]);
    options?.onProgress?.(100);
    return { url: synced, mediaKind: 'video', posterUrl };
  };

  // Persist all browser-decodable images directly to Firestore publicMedia so they work
  // seamlessly across dev previews, published links, TikTok/social in-app browsers, and restarts.
  if (!videoDetected) {
    options?.onStage?.('uploading');
    options?.onProgress?.(10);
    try {
      const compressedDataUrl = await readAndCompressImageFile(file, 1440, 420000);
      options?.onStage?.('persisting');
      options?.onProgress?.(60);
      if (
        compressedDataUrl.startsWith('data:image/') &&
        compressedDataUrl.length <= CLOUD_MEDIA_MAX_DATA_URL_LEN
      ) {
        const cloudUrl = await persistMediaDataUrlToCloud(compressedDataUrl, 'image');
        options?.onProgress?.(100);
        return { url: cloudUrl, mediaKind: 'image' };
      }
    } catch {
      // Fall back to server binary upload below (e.g. if browser cannot decode exotic image format)
    }
  }

  options?.onStage?.('uploading');
  options?.onProgress?.(2);
  let idToken = await user.getIdToken();

  // Fast single-shot path for files <= 3 MB with real byte progress + automatic 401 refresh
  if (file.size <= SINGLE_SHOT_MAX_BYTES) {
    options?.onProgress?.(5);
    const sendSingle = (token: string) =>
      xhrSendBinary<{
        ok?: boolean;
        processing?: boolean;
        jobId?: string;
        statusToken?: string;
        url?: string;
        mediaKind?: 'image' | 'video';
        sameFile?: boolean;
        transcoded?: boolean;
        posterDataUrl?: string;
        reason?: string;
      }>(
        'POST',
        '/api/media/upload',
        {
          Authorization: `Bearer ${token}`,
          ...(getAdminUnlockToken()
            ? { 'X-Admin-Unlock-Token': getAdminUnlockToken()! }
            : {}),
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name),
          ...(videoDetected && options?.enhance ? { 'X-Video-Enhance': '1' } : {}),
        },
        file,
        60000,
        (loaded) => {
          const pct = Math.min(92, Math.max(5, Math.round((loaded / Math.max(1, file.size)) * 87) + 5));
          options?.onProgress?.(pct);
        }
      );

    let { status, data } = await sendSingle(idToken);
    if (status === 401) {
      idToken = await user.getIdToken(true);
      const retryRes = await sendSingle(idToken);
      status = retryRes.status;
      data = retryRes.data;
    }

    if (status >= 200 && status < 300 && data.ok && data.processing && data.jobId && data.statusToken) {
      options?.onStage?.('processing');
      options?.onProgress?.(88);
      const processed = await pollVideoProcessingJob(
        data.jobId,
        data.statusToken,
        idToken,
        options?.onProgress
      );
      return finalizeVideoResult(processed.url, {
        sameFile: processed.sameFile,
        transcoded: processed.transcoded,
        posterDataUrl: processed.posterDataUrl,
      });
    }

    if (status < 200 || status >= 300 || !data.ok || !data.url) {
      throwFriendlyUploadError(status, data.reason);
    }

    const resolvedKind = data.mediaKind ?? (videoDetected ? 'video' : 'image');
    if (resolvedKind === 'video') {
      return finalizeVideoResult(data.url, {
        sameFile: Boolean(data.sameFile),
        transcoded: Boolean(data.transcoded),
        posterDataUrl:
          typeof data.posterDataUrl === 'string' ? data.posterDataUrl : undefined,
      });
    }
    options?.onProgress?.(100);
    return {
      url: data.url,
      mediaKind: resolvedKind,
    };
  }

  // Parallel chunked upload via POST + XHR upload progress for larger videos/photos
  options?.onProgress?.(3);
  const initSession = async (token: string) =>
    fetchWithTimeout(
      '/api/media/upload/init',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(getAdminUnlockToken()
            ? { 'X-Admin-Unlock-Token': getAdminUnlockToken()! }
            : {}),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: file.name,
          contentType: file.type || 'application/octet-stream',
          size: file.size,
          enhance: Boolean(videoDetected && options?.enhance),
        }),
      },
      25000
    );

  let initResp = await initSession(idToken);
  if (initResp.status === 401) {
    idToken = await user.getIdToken(true);
    initResp = await initSession(idToken);
  }

  const initData = (await initResp.json().catch(() => ({}))) as {
    ok?: boolean;
    sessionId?: string;
    uploadToken?: string;
    reason?: string;
  };
  if (!initResp.ok || !initData.ok || !initData.sessionId || !initData.uploadToken) {
    throwFriendlyUploadError(initResp.status, initData.reason);
  }

  options?.onProgress?.(5);
  const { sessionId, uploadToken } = initData;
  const totalBytes = file.size;
  const chunkSize = getChunkSizeForFile(totalBytes);
  const chunkOffsets: Array<{ start: number; end: number }> = [];
  for (let start = 0; start < totalBytes; start += chunkSize) {
    chunkOffsets.push({
      start,
      end: Math.min(totalBytes, start + chunkSize),
    });
  }

  const inFlightLoaded = new Array<number>(chunkOffsets.length).fill(0);
  const emitByteProgress = () => {
    const uploadedSoFar = inFlightLoaded.reduce((acc, n) => acc + n, 0);
    const pct = Math.min(88, Math.max(5, Math.round((uploadedSoFar / totalBytes) * 83) + 5));
    options?.onProgress?.(pct);
  };

  let nextIdx = 0;

  const uploadSingleChunk = async (chunkIdx: number, start: number, end: number) => {
    const chunkLen = end - start;
    const blob = file.slice(start, end);
    let lastErr: unknown = null;

    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        inFlightLoaded[chunkIdx] = 0;
        const { status, data } = await xhrSendBinary<{ ok?: boolean; reason?: string }>(
          'POST',
          `/api/media/upload/chunk/${encodeURIComponent(sessionId)}/${start}`,
          {
            'X-Upload-Token': uploadToken,
            'Content-Type': 'application/octet-stream',
          },
          blob,
          120000,
          (loaded) => {
            inFlightLoaded[chunkIdx] = Math.min(chunkLen, loaded);
            emitByteProgress();
          }
        );

        if (status < 200 || status >= 300 || !data.ok) {
          throw new Error(data.reason || `chunk_http_${status}`);
        }
        inFlightLoaded[chunkIdx] = chunkLen;
        emitByteProgress();
        return;
      } catch (err) {
        inFlightLoaded[chunkIdx] = 0;
        emitByteProgress();
        lastErr = err;
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
        }
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('Chunk upload failed.');
  };

  const workerCount = Math.min(PARALLEL_WORKERS, chunkOffsets.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIdx < chunkOffsets.length) {
        const myIdx = nextIdx;
        nextIdx += 1;
        const { start, end } = chunkOffsets[myIdx];
        await uploadSingleChunk(myIdx, start, end);
      }
    })
  );

  options?.onStage?.('processing');
  options?.onProgress?.(89);
  const completeResp = await fetchWithTimeout(
    `/api/media/upload/complete/${encodeURIComponent(sessionId)}`,
    {
      method: 'POST',
      headers: {
        'X-Upload-Token': uploadToken,
      },
    },
    45000
  );

  const completeData = (await completeResp.json().catch(() => ({}))) as {
    ok?: boolean;
    processing?: boolean;
    jobId?: string;
    statusToken?: string;
    url?: string;
    mediaKind?: 'image' | 'video';
    sameFile?: boolean;
    transcoded?: boolean;
    posterDataUrl?: string;
    reason?: string;
  };

  if (
    completeResp.ok &&
    completeData.ok &&
    completeData.processing &&
    completeData.jobId &&
    completeData.statusToken
  ) {
    const processed = await pollVideoProcessingJob(
      completeData.jobId,
      completeData.statusToken,
      idToken,
      options?.onProgress
    );
    return finalizeVideoResult(processed.url, {
      sameFile: processed.sameFile,
      transcoded: processed.transcoded,
      posterDataUrl: processed.posterDataUrl,
    });
  }

  if (!completeResp.ok || !completeData.ok || !completeData.url) {
    throwFriendlyUploadError(completeResp.status, completeData.reason);
  }

  const resolvedKind = completeData.mediaKind ?? (videoDetected ? 'video' : 'image');
  if (resolvedKind === 'video') {
    return finalizeVideoResult(completeData.url, {
      sameFile: Boolean(completeData.sameFile),
      transcoded: Boolean(completeData.transcoded),
      posterDataUrl:
        typeof completeData.posterDataUrl === 'string'
          ? completeData.posterDataUrl
          : undefined,
    });
  }
  options?.onProgress?.(100);
  return {
    url: completeData.url,
    mediaKind: resolvedKind,
  };
}

export interface AudioTrackPreset {
  id: string;
  title: string;
  artist: string;
  mood: string;
  bpm: number;
  durationSec: number;
  url: string;
}

export interface VideoTextOverlaySpec {
  id: string;
  text: string;
  style: 'classic' | 'pill' | 'gold' | 'box';
  color: string;
  size: 'sm' | 'md' | 'lg';
  xPct: number;
  yPct: number;
  startSec: number;
  endSec: number;
}

export interface VideoEditRequestSpec {
  sourceUrl: string;
  trimStart: number;
  trimEnd: number;
  speed: number;
  rotateDeg: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  aspectRatio: 'original' | '9:16' | '4:5' | '1:1' | '16:9';
  filterPreset: 'original' | 'warm-gold' | 'vibrant' | 'noir' | 'crisp' | 'vintage' | 'pastel';
  brightness: number;
  contrast: number;
  saturation: number;
  originalVolume: number;
  musicUrl?: string;
  musicVolume: number;
  musicStartOffset: number;
  musicFadeOut: boolean;
  enhance?: boolean;
  textOverlays: VideoTextOverlaySpec[];
}

export async function fetchAudioPresets(): Promise<AudioTrackPreset[]> {
  try {
    const resp = await fetchWithTimeout('/api/media/audio/presets', { method: 'GET' }, 10000);
    if (!resp.ok) return [];
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      presets?: AudioTrackPreset[];
    };
    return Array.isArray(data.presets) ? data.presets : [];
  } catch {
    return [];
  }
}

function blobToAudioDataUrl(blob: Blob, safeAudioMime: string): Promise<string> {
  const normalizedMime = safeAudioMime.startsWith('audio/') ? safeAudioMime : 'audio/mpeg';
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read audio chunk.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Invalid audio chunk data.'));
        return;
      }
      const raw = reader.result;
      const commaIdx = raw.indexOf(',');
      if (commaIdx < 0) {
        reject(new Error('Invalid audio data URL.'));
        return;
      }
      const b64 = raw.slice(commaIdx + 1);
      const header = raw.slice(0, commaIdx);
      const outHeader = header.startsWith('data:audio/')
        ? header
        : `data:${normalizedMime};base64`;
      resolve(`${outHeader},${b64}`);
    };
    reader.readAsDataURL(new Blob([blob], { type: normalizedMime }));
  });
}

export async function tryPersistAudioToCloud(
  serverAudioUrl: string,
  localFile?: File
): Promise<string> {
  try {
    const maxAudioBytes = CLOUD_VIDEO_CHUNK_RAW_BYTES * 16; // ~7.8 MB
    let blob: Blob | null = null;
    let safeMime = 'audio/mpeg';

    if (localFile && localFile.size > 0 && localFile.size <= maxAudioBytes) {
      blob = localFile;
      safeMime = localFile.type.startsWith('audio/')
        ? localFile.type.split(';')[0].trim()
        : 'audio/mpeg';
    } else if (serverAudioUrl.startsWith('/uploads/')) {
      const resp = await fetchWithTimeout(serverAudioUrl, { method: 'GET' }, 25000);
      if (!resp.ok) return serverAudioUrl;
      const fetched = await resp.blob();
      if (fetched.size === 0 || fetched.size > maxAudioBytes) return serverAudioUrl;
      blob = fetched;
      const ctype = (resp.headers.get('content-type') || 'audio/mpeg').split(';')[0].trim();
      safeMime = ctype.startsWith('audio/') ? ctype : 'audio/mpeg';
    }

    if (!blob || blob.size === 0 || blob.size > maxAudioBytes) {
      return serverAudioUrl;
    }

    if (blob.size <= CLOUD_VIDEO_CHUNK_RAW_BYTES) {
      const dataUrl = await blobToAudioDataUrl(blob, safeMime);
      if (dataUrl.length <= CLOUD_MEDIA_MAX_DATA_URL_LEN) {
        const audId = `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        const { id, payload } = sanitizePublicMediaForFirestore({
          id: audId,
          dataUrl,
          mediaKind: 'audio',
        });
        await setDoc(doc(db, 'publicMedia', id), payload);
        return `/api/media/c/${id}`;
      }
    }

    const totalParts = Math.ceil(blob.size / CLOUD_VIDEO_CHUNK_RAW_BYTES);
    if (totalParts < 2 || totalParts > 16) return serverAudioUrl;

    const baseId = `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const partDataUrls = await Promise.all(
      Array.from({ length: totalParts }, (_, idx) => {
        const startByte = idx * CLOUD_VIDEO_CHUNK_RAW_BYTES;
        const endByte = Math.min(blob!.size, startByte + CLOUD_VIDEO_CHUNK_RAW_BYTES);
        return blobToAudioDataUrl(blob!.slice(startByte, endByte), safeMime);
      })
    );

    const batch = writeBatch(db);
    for (let i = 0; i < totalParts; i++) {
      const { id: partDocId, payload } = sanitizePublicMediaForFirestore({
        id: `${baseId}-p${i}`,
        dataUrl: partDataUrls[i],
        mediaKind: 'audio',
      });
      batch.set(doc(db, 'publicMedia', partDocId), payload);
    }
    await batch.commit();
    return `/api/media/c/${baseId}?parts=${totalParts}`;
  } catch {
    return serverAudioUrl;
  }
}

export async function uploadCustomAudioFile(
  file: File,
  onProgress?: (percent: number) => void,
  onCloudUrlReady?: (cloudUrl: string) => void
): Promise<string> {
  if (file.size <= 0) {
    throw new Error('Selected audio file is empty.');
  }
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as store manager to upload music.');
  }

  let idToken = await user.getIdToken();
  onProgress?.(5);

  let serverUrl = '';

  if (file.size <= SINGLE_SHOT_MAX_BYTES) {
    const sendAudio = (token: string) =>
      xhrSendBinary<{ ok?: boolean; url?: string; reason?: string }>(
        'POST',
        '/api/media/upload',
        {
          Authorization: `Bearer ${token}`,
          ...(getAdminUnlockToken()
            ? { 'X-Admin-Unlock-Token': getAdminUnlockToken()! }
            : {}),
          'Content-Type': file.type || 'audio/mpeg',
          'X-File-Name': encodeURIComponent(file.name),
        },
        file,
        60000,
        (loaded) => {
          onProgress?.(Math.min(96, Math.round((loaded / Math.max(1, file.size)) * 90) + 5));
        }
      );

    let { status, data } = await sendAudio(idToken);
    if (status === 401) {
      idToken = await user.getIdToken(true);
      const retry = await sendAudio(idToken);
      status = retry.status;
      data = retry.data;
    }
    if (status < 200 || status >= 300 || !data.ok || !data.url) {
      throwFriendlyUploadError(status, data.reason);
    }
    serverUrl = data.url;
  } else {
    const initResp = await fetchWithTimeout(
      '/api/media/upload/init',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          ...(getAdminUnlockToken()
            ? { 'X-Admin-Unlock-Token': getAdminUnlockToken()! }
            : {}),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: file.name,
          contentType: file.type || 'audio/mpeg',
          size: file.size,
        }),
      },
      20000
    );
    const initData = (await initResp.json().catch(() => ({}))) as {
      ok?: boolean;
      sessionId?: string;
      uploadToken?: string;
      reason?: string;
    };
    if (!initResp.ok || !initData.ok || !initData.sessionId || !initData.uploadToken) {
      throwFriendlyUploadError(initResp.status, initData.reason);
    }
    const chunkSize = getChunkSizeForFile(file.size);
    for (let start = 0; start < file.size; start += chunkSize) {
      const end = Math.min(file.size, start + chunkSize);
      await xhrSendBinary(
        'POST',
        `/api/media/upload/chunk/${encodeURIComponent(initData.sessionId)}/${start}`,
        {
          'X-Upload-Token': initData.uploadToken,
          'Content-Type': 'application/octet-stream',
        },
        file.slice(start, end),
        60000
      );
      onProgress?.(Math.min(92, Math.round((end / file.size) * 85) + 5));
    }
    const completeResp = await fetchWithTimeout(
      `/api/media/upload/complete/${encodeURIComponent(initData.sessionId)}`,
      {
        method: 'POST',
        headers: { 'X-Upload-Token': initData.uploadToken },
      },
      30000
    );
    const completeData = (await completeResp.json().catch(() => ({}))) as {
      ok?: boolean;
      url?: string;
      reason?: string;
    };
    if (!completeResp.ok || !completeData.ok || !completeData.url) {
      throwFriendlyUploadError(completeResp.status, completeData.reason);
    }
    serverUrl = completeData.url;
  }

  if (onCloudUrlReady) {
    void tryPersistAudioToCloud(serverUrl, file).then((cloudUrl) => {
      if (cloudUrl && cloudUrl !== serverUrl) {
        onCloudUrlReady(cloudUrl);
      }
    });
  }

  onProgress?.(100);
  return serverUrl;
}

export async function fetchFavoriteSounds(): Promise<FavoriteSound[]> {
  if (!auth.currentUser) return [];
  const path = 'favoriteSounds';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      return {
        id: String(raw.id || d.id),
        title: String(raw.title || 'TikTok Sound'),
        artist: String(raw.artist || 'TikTok Audio'),
        audioUrl: String(raw.audioUrl || ''),
        sourceType: (raw.sourceType as FavoriteSound['sourceType']) || 'custom-upload',
        ...(typeof raw.sourceUrl === 'string' ? { sourceUrl: raw.sourceUrl } : {}),
        ...(typeof raw.coverUrl === 'string' ? { coverUrl: raw.coverUrl } : {}),
        ...(typeof raw.durationSec === 'number' ? { durationSec: raw.durationSec } : {}),
        isFavorite: raw.isFavorite !== false,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveFavoriteSound(sound: FavoriteSound): Promise<FavoriteSound> {
  const { id, payload } = sanitizeFavoriteSoundForFirestore(sound);
  const path = `favoriteSounds/${id}`;
  try {
    await setDoc(doc(db, 'favoriteSounds', id), payload);
    return {
      ...sound,
      id,
      title: String(payload.title),
      artist: String(payload.artist),
      audioUrl: String(payload.audioUrl),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteFavoriteSound(soundId: string): Promise<void> {
  const path = `favoriteSounds/${soundId}`;
  try {
    await deleteDoc(doc(db, 'favoriteSounds', soundId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export interface TikTokStatusResponse {
  configured: boolean;
  connected: boolean;
  redirectUri: string;
  profile: {
    openId: string;
    displayName: string;
    avatarUrl?: string;
  } | null;
}

export interface TikTokAccountVideo {
  id?: string;
  title?: string;
  video_description?: string;
  cover_image_url?: string;
  share_url?: string;
  duration?: number;
}

export interface TikTokSoundImportResult {
  extracted: boolean;
  audioUrl?: string;
  title: string;
  artist: string;
  coverUrl?: string;
  durationSec?: number;
  sourceUrl: string;
  reason?: string;
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as store manager first.');
  }
  const idToken = await user.getIdToken();
  return {
    Authorization: `Bearer ${idToken}`,
    ...(getAdminUnlockToken()
      ? { 'X-Admin-Unlock-Token': getAdminUnlockToken()! }
      : {}),
  };
}

export async function fetchTikTokStatus(): Promise<TikTokStatusResponse> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetchWithTimeout('/api/tiktok/status', { method: 'GET', headers }, 12000);
  const data = (await resp.json().catch(() => ({}))) as Partial<TikTokStatusResponse> & {
    ok?: boolean;
    reason?: string;
  };
  if (!resp.ok || !data.ok) {
    throwFriendlyUploadError(resp.status, data.reason);
  }
  return {
    configured: Boolean(data.configured),
    connected: Boolean(data.connected),
    redirectUri: String(data.redirectUri || ''),
    profile: data.profile || null,
  };
}

export async function getTikTokAuthUrl(): Promise<string> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetchWithTimeout('/api/tiktok/auth/url', { method: 'GET', headers }, 12000);
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    url?: string;
    reason?: string;
  };
  if (!resp.ok || !data.ok || !data.url) {
    throw new Error(
      data.reason === 'tiktok_oauth_not_configured'
        ? 'TikTok App credentials (TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET) are not added yet in Settings -> Secrets.'
        : data.reason || 'Could not start TikTok sign-in.'
    );
  }
  return data.url;
}

export async function disconnectTikTokAccount(): Promise<void> {
  const headers = await getAdminAuthHeaders();
  await fetchWithTimeout('/api/tiktok/disconnect', { method: 'POST', headers }, 10000);
}

export async function fetchTikTokAccountVideos(): Promise<TikTokAccountVideo[]> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetchWithTimeout('/api/tiktok/videos', { method: 'GET', headers }, 15000);
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    videos?: TikTokAccountVideo[];
    reason?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(data.reason || 'Could not load TikTok videos.');
  }
  return Array.isArray(data.videos) ? data.videos : [];
}

export async function importSoundFromTikTokLink(
  tiktokUrl: string
): Promise<TikTokSoundImportResult> {
  const headers = await getAdminAuthHeaders();
  const resp = await fetchWithTimeout(
    '/api/tiktok/import-sound',
    {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url: tiktokUrl.trim() }),
    },
    35000
  );
  const data = (await resp.json().catch(() => ({}))) as TikTokSoundImportResult & {
    ok?: boolean;
  };
  if (!resp.ok || !data.ok) {
    if (data.reason === 'invalid_tiktok_url') {
      throw new Error('Please paste a valid TikTok video or sound link (tiktok.com / vt.tiktok.com).');
    }
    throwFriendlyUploadError(resp.status, data.reason);
  }
  return data;
}

export async function extractAudioFromVideoFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<{ audioUrl: string; durationSec?: number; title: string }> {
  onProgress?.(10);
  const uploaded = await uploadStoreMediaFile(file, {
    videoOnly: true,
    skipCloudPersistence: true,
    onProgress: (pct) => onProgress?.(Math.min(75, Math.round(pct * 0.7) + 10)),
  });

  onProgress?.(82);
  const headers = await getAdminAuthHeaders();
  const resp = await fetchWithTimeout(
    '/api/media/audio/extract',
    {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sourceUrl: uploaded.url }),
    },
    60000
  );
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    audioUrl?: string;
    durationSec?: number;
    reason?: string;
  };
  if (!resp.ok || !data.ok || !data.audioUrl) {
    if (data.reason === 'video_has_no_audio') {
      throw new Error('This video clip has no audio track.');
    }
    throwFriendlyUploadError(resp.status, data.reason);
  }

  onProgress?.(100);
  return {
    audioUrl: data.audioUrl,
    durationSec: data.durationSec,
    title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Extracted TikTok Audio',
  };
}

export interface ParsedTikTokExportItem {
  url: string;
  date?: string;
  kind: 'sound' | 'video';
}

export function parseTikTokDataExportText(rawText: string): ParsedTikTokExportItem[] {
  const results: ParsedTikTokExportItem[] = [];
  const seen = new Set<string>();
  const addLink = (rawUrl: string, kind: 'sound' | 'video', date?: string) => {
    const clean = String(rawUrl || '').trim();
    if (!clean || seen.has(clean)) return;
    if (!/^https?:\/\/([a-z0-9-]+\.)?tiktok\.com\//i.test(clean)) return;
    seen.add(clean);
    results.push({ url: clean, kind, date });
  };

  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    const activity = (parsed.Activity || parsed) as Record<string, unknown>;
    const favSoundsWrap = (activity['Favorite Sounds'] || parsed['Favorite Sounds']) as
      | Record<string, unknown>
      | undefined;
    const favSoundList =
      (favSoundsWrap?.FavoriteSoundList as Array<{ Link?: string; Date?: string }>) || [];
    for (const item of favSoundList) {
      if (item?.Link) addLink(item.Link, 'sound', item.Date);
    }
    const favVidWrap = (activity['Favorite Videos'] || parsed['Favorite Videos']) as
      | Record<string, unknown>
      | undefined;
    const favVidList =
      (favVidWrap?.FavoriteVideoList as Array<{ Link?: string; Date?: string }>) || [];
    for (const item of favVidList) {
      if (item?.Link) addLink(item.Link, 'video', item.Date);
    }
    if (results.length > 0) return results.slice(0, 100);
  } catch {
    // Fall back to plain-text URL scan (for Favorite Sounds.txt / pasted list)
  }

  const matches = rawText.match(/https?:\/\/(?:[a-z0-9-]+\.)?tiktok\.com\/[^\s"'<>]+/gi) || [];
  for (const url of matches) {
    const kind = url.toLowerCase().includes('/music/') ? 'sound' : 'video';
    addLink(url, kind);
    if (results.length >= 100) break;
  }
  return results;
}

export async function applyServerVideoEdits(
  spec: VideoEditRequestSpec,
  options?: {
    awaitCloudPersistence?: boolean;
    onProgress?: (percent: number) => void;
    onStage?: (stage: 'uploading' | 'processing' | 'persisting') => void;
    onCloudUrlReady?: (cloudUrl: string) => void;
  }
): Promise<{ url: string; posterUrl?: string }> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in as store manager before editing videos.');
  }

  let idToken = await user.getIdToken();
  options?.onProgress?.(8);

  const sendEdit = async (token: string) =>
    fetchWithTimeout(
      '/api/media/video/edit',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(getAdminUnlockToken()
            ? { 'X-Admin-Unlock-Token': getAdminUnlockToken()! }
            : {}),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(spec),
      },
      30000
    );

  let resp = await sendEdit(idToken);
  if (resp.status === 401) {
    idToken = await user.getIdToken(true);
    resp = await sendEdit(idToken);
  }

  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    processing?: boolean;
    jobId?: string;
    statusToken?: string;
    url?: string;
    posterDataUrl?: string;
    reason?: string;
  };

  if (!resp.ok || !data.ok) {
    throwFriendlyUploadError(resp.status, data.reason);
  }

  let outputUrl = data.url || '';
  let posterDataUrl =
    typeof data.posterDataUrl === 'string' && data.posterDataUrl.startsWith('data:image/')
      ? data.posterDataUrl
      : undefined;

  if (data.processing && data.jobId && data.statusToken) {
    const processed = await pollVideoProcessingJob(
      data.jobId,
      data.statusToken,
      idToken,
      (pct) => {
        options?.onProgress?.(Math.max(12, pct));
      }
    );
    outputUrl = processed.url;
    posterDataUrl = processed.posterDataUrl || posterDataUrl;
  }

  if (!outputUrl) {
    throw new Error('Video edit did not return an output URL.');
  }

  const posterPromise = persistPosterDataUrlToCloud(posterDataUrl);

  if (options?.awaitCloudPersistence) {
    const [syncedUrl, posterUrl] = await Promise.all([
      tryPersistUploadedVideoToCloud(outputUrl, {
        sameFile: false,
        transcoded: true,
        onProgress: options?.onProgress,
        onStage: options?.onStage,
      }),
      posterPromise,
    ]);
    options?.onProgress?.(100);
    return { url: syncedUrl, posterUrl };
  }

  if (options?.onCloudUrlReady) {
    const notify = options.onCloudUrlReady;
    void tryPersistUploadedVideoToCloud(outputUrl, {
      sameFile: false,
      transcoded: true,
    }).then((cloudUrl) => {
      if (cloudUrl && cloudUrl !== outputUrl) {
        notify(cloudUrl);
      }
    });
  }

  const posterUrl = await posterPromise;
  options?.onProgress?.(100);
  return { url: outputUrl, posterUrl };
}

export async function uploadMultipleStoreMediaFiles(
  files: FileList | File[],
  options?: {
    videoOnly?: boolean;
    maxFiles?: number;
    onProgress?: (percent: number, activeLabel?: string) => void;
  }
): Promise<Array<{ url: string; mediaKind: 'image' | 'video'; fileName: string }>> {
  const list = Array.from(files).slice(0, options?.maxFiles ?? 12);
  if (list.length === 0) return [];

  if (list.length === 1) {
    const single = list[0];
    const res = await uploadStoreMediaFile(single, {
      videoOnly: options?.videoOnly,
      onProgress: (pct) => options?.onProgress?.(pct, single.name),
    });
    return [{ ...res, fileName: single.name }];
  }

  const totalBytes = Math.max(
    1,
    list.reduce((sum, f) => sum + Math.max(1, f.size), 0)
  );
  const progressPerFile = new Array<number>(list.length).fill(0);
  const results = new Array<{ url: string; mediaKind: 'image' | 'video'; fileName: string }>(
    list.length
  );

  let nextIndex = 0;
  const hasLargeOrVideo = list.some((f) => isVideoFile(f) || f.size > 4 * 1024 * 1024);
  const allSmallEnoughForParallel = list.every((f) => f.size <= 16 * 1024 * 1024);
  const maxConcurrent = hasLargeOrVideo
    ? allSmallEnoughForParallel
      ? Math.min(2, list.length)
      : 1
    : Math.min(4, list.length);

  await Promise.all(
    Array.from({ length: maxConcurrent }, async () => {
      while (nextIndex < list.length) {
        const idx = nextIndex;
        nextIndex += 1;
        const file = list[idx];
        const res = await uploadStoreMediaFile(file, {
          videoOnly: options?.videoOnly,
          onProgress: (pct) => {
            progressPerFile[idx] = pct;
            const weighted =
              list.reduce(
                (acc, f, fIdx) => acc + (Math.max(1, f.size) * progressPerFile[fIdx]) / 100,
                0
              ) / totalBytes;
            options?.onProgress?.(
              Math.min(99, Math.max(2, Math.round(weighted * 100))),
              `${idx + 1}/${list.length}`
            );
          },
        });
        progressPerFile[idx] = 100;
        results[idx] = { ...res, fileName: file.name };
      }
    })
  );

  options?.onProgress?.(100);
  return results;
}

export function readAndCompressImageFile(
  file: File,
  maxDimension = 1280,
  maxLength = 350000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Invalid image file.'));
        return;
      }
      const dataUrl = reader.result;
      if (
        /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(dataUrl) &&
        dataUrl.length <= maxLength
      ) {
        resolve(dataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.onload = () => {
        const tryCompress = (dim: number, quality: number): string => {
          const scale = Math.min(
            1,
            dim / Math.max(img.width || 1, img.height || 1)
          );
          const width = Math.max(1, Math.round(img.width * scale));
          const height = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return dataUrl;
          ctx.drawImage(img, 0, 0, width, height);
          return canvas.toDataURL('image/jpeg', quality);
        };

        for (const q of [0.86, 0.78, 0.68, 0.56]) {
          const attempt = tryCompress(maxDimension, q);
          if (attempt.length <= maxLength) {
            resolve(attempt);
            return;
          }
        }

        const mediumDim = Math.max(480, Math.round(maxDimension * 0.7));
        for (const q of [0.76, 0.64, 0.5]) {
          const attempt = tryCompress(mediumDim, q);
          if (attempt.length <= maxLength) {
            resolve(attempt);
            return;
          }
        }

        const smallDim = Math.max(360, Math.round(maxDimension * 0.5));
        for (const q of [0.64, 0.48]) {
          const attempt = tryCompress(smallDim, q);
          if (attempt.length <= maxLength) {
            resolve(attempt);
            return;
          }
        }

        resolve(tryCompress(Math.max(320, Math.round(maxDimension * 0.4)), 0.42));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
