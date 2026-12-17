import 'dotenv/config';
import express from 'express';
import http from 'http';
import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import { execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import zlib from 'zlib';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  generateVAPIDKeys,
  sendNotification,
  setVapidDetails,
} from 'web-push';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_EMAIL =
  String(process.env.ADMIN_EMAIL || '').trim() || 'abaananas123@gmail.com';
const OWNER_ADMIN_EMAIL = ADMIN_EMAIL.toLowerCase();
const CATALOG_MANAGER_EMAILS = new Set(
  String(process.env.CATALOG_ADMIN_EMAILS || 'abaananas007@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.length > 0 && e !== OWNER_ADMIN_EMAIL)
);

type ServerAdminRole = 'owner' | 'catalog_manager' | 'delegated';

interface ServerAdminPermissions {
  manageProducts: boolean;
  manageOrders: boolean;
  manageReels: boolean;
  manageMedia: boolean;
  manageSettings: boolean;
  managePush: boolean;
  manageSecurity: boolean;
  manageSeoAndSocial: boolean;
  manageTeam: boolean;
  viewStatistics: boolean;
}

type DelegatedTaskPermissions = Omit<ServerAdminPermissions, 'manageTeam'>;

interface DelegatedAdminRecord {
  email: string;
  label: string;
  active: boolean;
  permissions: DelegatedTaskPermissions;
  updatedAt: string;
}

function getDeniedServerPermissions(): ServerAdminPermissions {
  return {
    manageProducts: false,
    manageOrders: false,
    manageReels: false,
    manageMedia: false,
    manageSettings: false,
    managePush: false,
    manageSecurity: false,
    manageSeoAndSocial: false,
    manageTeam: false,
    viewStatistics: false,
  };
}

function normalizeValidAdminEmail(raw: unknown): string | null {
  const email = String(raw ?? '').trim().toLowerCase();
  if (
    email.length < 5 ||
    email.length > 160 ||
    email.includes('/') ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return null;
  }
  return email;
}

function normalizeDelegatedPermissions(
  raw: unknown,
  fallback?: Partial<DelegatedTaskPermissions>
): DelegatedTaskPermissions {
  const src =
    raw && typeof raw === 'object'
      ? (raw as Partial<Record<keyof DelegatedTaskPermissions, unknown>>)
      : {};
  const def = fallback || {};
  return {
    manageProducts:
      typeof src.manageProducts === 'boolean'
        ? src.manageProducts
        : Boolean(def.manageProducts),
    manageOrders:
      typeof src.manageOrders === 'boolean'
        ? src.manageOrders
        : Boolean(def.manageOrders),
    manageReels:
      typeof src.manageReels === 'boolean' ? src.manageReels : Boolean(def.manageReels),
    manageMedia:
      typeof src.manageMedia === 'boolean' ? src.manageMedia : Boolean(def.manageMedia),
    manageSettings:
      typeof src.manageSettings === 'boolean'
        ? src.manageSettings
        : Boolean(def.manageSettings),
    managePush:
      typeof src.managePush === 'boolean' ? src.managePush : Boolean(def.managePush),
    manageSecurity:
      typeof src.manageSecurity === 'boolean'
        ? src.manageSecurity
        : def.manageSecurity ?? true,
    manageSeoAndSocial:
      typeof src.manageSeoAndSocial === 'boolean'
        ? src.manageSeoAndSocial
        : Boolean(def.manageSeoAndSocial),
    viewStatistics:
      typeof src.viewStatistics === 'boolean'
        ? src.viewStatistics
        : Boolean(def.viewStatistics),
  };
}

function getPermissionsForAdminRole(
  role: ServerAdminRole | null,
  customPermissions?: DelegatedTaskPermissions
): ServerAdminPermissions {
  if (role === 'owner') {
    return {
      manageProducts: true,
      manageOrders: true,
      manageReels: true,
      manageMedia: true,
      manageSettings: true,
      managePush: true,
      manageSecurity: true,
      manageSeoAndSocial: true,
      manageTeam: true,
      viewStatistics: true,
    };
  }
  if (role === 'delegated' && customPermissions) {
    return {
      ...customPermissions,
      manageTeam: false,
    };
  }
  if (role === 'catalog_manager') {
    if (customPermissions) {
      return {
        ...customPermissions,
        manageTeam: false,
      };
    }
    return {
      manageProducts: true,
      manageOrders: true,
      manageReels: true,
      manageMedia: true,
      manageSettings: false,
      managePush: false,
      manageSecurity: true,
      manageSeoAndSocial: false,
      manageTeam: false,
      viewStatistics: false,
    };
  }
  return getDeniedServerPermissions();
}
const MAX_MEDIA_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB max per chunked upload (supports 500 MB+ reels)
const MAX_SINGLE_SHOT_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB max for single-shot /api/media/upload
const MAX_CHUNK_BYTES = 16 * 1024 * 1024; // 16 MB max per chunk
const uploadsDir = path.resolve(__dirname, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

// Remove any orphaned .part-* temp files left by previous restarts/aborts
try {
  for (const name of fs.readdirSync(uploadsDir)) {
    if (name.startsWith('.part-')) {
      fs.unlink(path.join(uploadsDir, name), () => {});
    }
  }
} catch {
  // ignore startup cleanup errors
}

const UPLOAD_HMAC_SECRET = crypto.randomBytes(32);
const ADMIN_UNLOCK_HMAC_SECRET = process.env.SESSION_SECRET
  ? crypto
      .createHash('sha256')
      .update(`fgold-admin-unlock:${process.env.SESSION_SECRET}`)
      .digest()
  : crypto.randomBytes(32);
const PAYMENT_HMAC_SECRET = process.env.PAYMENT_HMAC_SECRET
  ? crypto
      .createHash('sha256')
      .update(`fgold-payment:${process.env.PAYMENT_HMAC_SECRET}`)
      .digest()
  : crypto.randomBytes(32);
const TIKTOK_SESSION_SECRET = process.env.SESSION_SECRET
  ? crypto
      .createHash('sha256')
      .update(`fgold-tiktok-oauth:${process.env.SESSION_SECRET}`)
      .digest()
  : crypto.randomBytes(32);

interface TikTokOAuthSession {
  sessionId: string;
  adminUid: string;
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  openId: string;
  displayName: string;
  avatarUrl?: string;
  scope?: string;
}

interface PendingTikTokOAuthState {
  state: string;
  adminUid: string;
  codeVerifier: string;
  redirectUri: string;
  expiresAt: number;
}

const tiktokOAuthSessions = new Map<string, TikTokOAuthSession>();
const pendingTikTokOAuthStates = new Map<string, PendingTikTokOAuthState>();

const secureDataDir = path.resolve(__dirname, '.data');
fs.mkdirSync(secureDataDir, { recursive: true, mode: 0o700 });
const adminSecurityFilePath = path.resolve(secureDataDir, 'admin-security.json');

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
let firebaseWebApiKey = '';
let firebaseProjectId = '';
let firebaseDatabaseId = '(default)';
try {
  const rawConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
    apiKey?: string;
    projectId?: string;
    firestoreDatabaseId?: string;
  };
  firebaseWebApiKey = String(rawConfig.apiKey || '').trim();
  firebaseProjectId = String(rawConfig.projectId || '').trim();
  firebaseDatabaseId = String(rawConfig.firestoreDatabaseId || '(default)').trim() || '(default)';
} catch {
  firebaseWebApiKey = '';
  firebaseProjectId = '';
  firebaseDatabaseId = '(default)';
}

const ADMIN_TOKEN_CACHE_TTL_MS = 4 * 60 * 1000;
const verifiedAdminTokenCache = new Map<
  string,
  { uid: string; email: string; expiresAt: number }
>();

const ADMIN_UNLOCK_TTL_MS = 4 * 60 * 60 * 1000;
const adminMinValidTokenTimeByUid = new Map<string, number>();
const adminMinValidTokenTimeByEmail = new Map<string, number>();

interface FailedAttemptState {
  count: number;
  windowStart: number;
  lockedUntil: number;
}
const failedAdminAttempts = new Map<string, FailedAttemptState>();

interface StoredAdminPasskey {
  id: string;
  publicKeySpkiBase64: string;
  coseAlg: number;
  counter: number;
  label: string;
  createdAt: string;
  transports?: string[];
}

interface AdminSecurityVault {
  passwordHash?: string;
  passkeys: StoredAdminPasskey[];
  updatedAt?: string;
}

interface PendingWebAuthnChallenge {
  challenge: string;
  uid: string;
  rpId: string;
  origin: string;
  kind: 'register' | 'auth';
  expiresAt: number;
}
const pendingWebAuthnChallenges = new Map<string, PendingWebAuthnChallenge>();

interface ChunkUploadSession {
  sessionId: string;
  storedName: string;
  partPath: string;
  finalPath: string;
  mediaKind: 'image' | 'video' | 'audio';
  ext: string;
  expectedSize: number;
  receivedBytes: number;
  enhance?: boolean;
  fileHandle: fs.promises.FileHandle;
  createdAt: number;
  lastActivityAt: number;
}

const activeUploadSessions = new Map<string, ChunkUploadSession>();

interface VideoProcessingJob {
  jobId: string;
  status: 'processing' | 'done' | 'error';
  progress: number;
  url?: string;
  posterDataUrl?: string;
  mediaKind: 'video';
  size?: number;
  sameFile?: boolean;
  transcoded?: boolean;
  reason?: string;
  startedAt: number;
  finishedAt?: number;
}

const videoProcessingJobs = new Map<string, VideoProcessingJob>();

// Periodically clean up abandoned chunk sessions & completed video jobs
setInterval(() => {
  const now = Date.now();
  for (const [sid, session] of activeUploadSessions.entries()) {
    if (
      now - session.lastActivityAt > 45 * 60 * 1000 ||
      now - session.createdAt > 3 * 60 * 60 * 1000
    ) {
      activeUploadSessions.delete(sid);
      void session.fileHandle.close().catch(() => {});
      fs.unlink(session.partPath, () => {});
    }
  }
  for (const [jid, job] of videoProcessingJobs.entries()) {
    if (now - job.startedAt > 45 * 60 * 1000) {
      videoProcessingJobs.delete(jid);
    }
  }
  for (const [cid, ch] of pendingWebAuthnChallenges.entries()) {
    if (now > ch.expiresAt) {
      pendingWebAuthnChallenges.delete(cid);
    }
  }
  for (const [k, attempt] of failedAdminAttempts.entries()) {
    if (now - attempt.windowStart > 30 * 60 * 1000 && now > attempt.lockedUntil) {
      failedAdminAttempts.delete(k);
    }
  }
  for (const [tokenHash, cached] of verifiedAdminTokenCache.entries()) {
    if (cached.expiresAt <= now) {
      verifiedAdminTokenCache.delete(tokenHash);
    }
  }
  for (const [stateKey, pending] of pendingTikTokOAuthStates.entries()) {
    if (pending.expiresAt <= now) {
      pendingTikTokOAuthStates.delete(stateKey);
    }
  }
  for (const [sid, session] of tiktokOAuthSessions.entries()) {
    if (session.expiresAt <= now) {
      tiktokOAuthSessions.delete(sid);
    }
  }
}, 5 * 60 * 1000).unref();

const ALLOWED_IMAGE_EXTENSIONS = new Set([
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
]);

const ALLOWED_VIDEO_EXTENSIONS = new Set([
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
]);

const ALLOWED_AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.m4a',
  '.wav',
  '.aac',
  '.ogg',
  '.flac',
]);

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/bmp': '.bmp',
  'image/tiff': '.tiff',
  'image/avif': '.avif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'image/x-icon': '.ico',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
  'video/x-matroska': '.mkv',
  'video/x-msvideo': '.avi',
  'video/avi': '.avi',
  'video/x-m4v': '.m4v',
  'video/x-ms-wmv': '.wmv',
  'video/x-flv': '.flv',
  'video/3gpp': '.3gp',
  'video/3gpp2': '.3g2',
  'video/ogg': '.ogv',
  'video/mpeg': '.mpeg',
  'video/mp2t': '.ts',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/flac': '.flac',
};

const EXT_TO_CONTENT_TYPE: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.ico': 'image/x-icon',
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
  '.vob': 'video/mp2p',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
};

function resolveUploadMediaMeta(
  rawFileName: string,
  contentType: string
): { ext: string; mediaKind: 'image' | 'video' | 'audio' } | null {
  let decodedName = rawFileName;
  try {
    decodedName = decodeURIComponent(rawFileName);
  } catch {
    decodedName = rawFileName;
  }
  const cleanName = path.basename(decodedName || 'media');
  const rawExt = path.extname(cleanName).toLowerCase();
  const normalizedMime = String(contentType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (ALLOWED_AUDIO_EXTENSIONS.has(rawExt)) {
    return { ext: rawExt, mediaKind: 'audio' };
  }
  if (ALLOWED_VIDEO_EXTENSIONS.has(rawExt)) {
    return { ext: rawExt, mediaKind: 'video' };
  }
  if (ALLOWED_IMAGE_EXTENSIONS.has(rawExt)) {
    return { ext: rawExt, mediaKind: 'image' };
  }
  if (normalizedMime.startsWith('audio/')) {
    return {
      ext: MIME_TO_EXT[normalizedMime] || '.mp3',
      mediaKind: 'audio',
    };
  }
  if (normalizedMime.startsWith('video/')) {
    return {
      ext: MIME_TO_EXT[normalizedMime] || '.mp4',
      mediaKind: 'video',
    };
  }
  if (normalizedMime.startsWith('image/') && normalizedMime !== 'image/svg+xml') {
    return {
      ext: MIME_TO_EXT[normalizedMime] || '.jpg',
      mediaKind: 'image',
    };
  }
  return null;
}

function invalidateAdminAuthCachesForEmail(targetEmail: string): void {
  const clean = String(targetEmail || '').trim().toLowerCase();
  if (!clean) return;
  adminMinValidTokenTimeByEmail.set(clean, Date.now());
  for (const [tokenHash, entry] of verifiedAdminTokenCache.entries()) {
    if (entry.email.toLowerCase() === clean) {
      verifiedAdminTokenCache.delete(tokenHash);
    }
  }
}

function parseFirestoreAdminAccessDoc(docJson: {
  name?: string;
  fields?: Record<string, {
    stringValue?: string;
    booleanValue?: boolean;
    timestampValue?: string;
    mapValue?: { fields?: Record<string, { booleanValue?: boolean }> };
  }>;
}): DelegatedAdminRecord | null {
  const fields = docJson?.fields;
  if (!fields) return null;
  const docEmailFromName = docJson.name
    ? decodeURIComponent(docJson.name.split('/').pop() || '')
    : '';
  const email = normalizeValidAdminEmail(fields.email?.stringValue || docEmailFromName);
  if (!email || email === OWNER_ADMIN_EMAIL) return null;
  const label =
    String(fields.label?.stringValue || '').trim().slice(0, 80) || 'Team Admin';
  const active = fields.active?.booleanValue !== false;
  const rawPermFields = fields.permissions?.mapValue?.fields || {};
  const permBoolMap: Record<string, boolean> = {};
  for (const [key, val] of Object.entries(rawPermFields)) {
    if (typeof val?.booleanValue === 'boolean') {
      permBoolMap[key] = val.booleanValue;
    }
  }
  return {
    email,
    label,
    active,
    permissions: normalizeDelegatedPermissions(permBoolMap),
    updatedAt: String(fields.updatedAt?.timestampValue || new Date().toISOString()),
  };
}

async function fetchFirestoreAdminAccessRule(
  email: string,
  idToken: string
): Promise<DelegatedAdminRecord | null> {
  const clean = normalizeValidAdminEmail(email);
  if (!clean || clean === OWNER_ADMIN_EMAIL || !firebaseProjectId || !idToken) {
    return null;
  }
  try {
    const dbName = firebaseDatabaseId || '(default)';
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseProjectId
    )}/databases/${encodeURIComponent(dbName)}/documents/adminAccess/${encodeURIComponent(
      clean
    )}`;
    const resp = await fetch(endpoint, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(3500),
    });
    if (!resp.ok) return null;
    const docJson = (await resp.json()) as Parameters<typeof parseFirestoreAdminAccessDoc>[0];
    const parsed = parseFirestoreAdminAccessDoc(docJson);
    if (parsed) {
      const state = readSecurityFileState();
      state.delegatedAdmins[clean] = parsed;
      writeSecurityFileState(state);
    }
    return parsed;
  } catch {
    return null;
  }
}

async function fetchFirestoreAllAdminAccessRules(
  ownerIdToken: string
): Promise<Record<string, DelegatedAdminRecord> | null> {
  if (!firebaseProjectId || !ownerIdToken) return null;
  try {
    const dbName = firebaseDatabaseId || '(default)';
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseProjectId
    )}/databases/${encodeURIComponent(dbName)}/documents/adminAccess?pageSize=100`;
    const resp = await fetch(endpoint, {
      method: 'GET',
      headers: { Authorization: `Bearer ${ownerIdToken}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      documents?: Array<Parameters<typeof parseFirestoreAdminAccessDoc>[0]>;
    };
    const result: Record<string, DelegatedAdminRecord> = {};
    for (const d of data.documents || []) {
      const parsed = parseFirestoreAdminAccessDoc(d);
      if (parsed) {
        result[parsed.email] = parsed;
      }
    }
    return result;
  } catch {
    return null;
  }
}

function resolveStoredAdminAccess(email: string): {
  role: ServerAdminRole | null;
  permissions: ServerAdminPermissions;
  hasExplicitRule: boolean;
} {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) {
    return {
      role: null,
      permissions: getDeniedServerPermissions(),
      hasExplicitRule: false,
    };
  }
  if (normalized === OWNER_ADMIN_EMAIL) {
    return {
      role: 'owner',
      permissions: getPermissionsForAdminRole('owner'),
      hasExplicitRule: true,
    };
  }
  const { delegatedAdmins } = readSecurityFileState();
  const explicit = delegatedAdmins[normalized];
  if (explicit) {
    if (!explicit.active) {
      return {
        role: null,
        permissions: getDeniedServerPermissions(),
        hasExplicitRule: true,
      };
    }
    const role: ServerAdminRole = CATALOG_MANAGER_EMAILS.has(normalized)
      ? 'catalog_manager'
      : 'delegated';
    return {
      role,
      permissions: getPermissionsForAdminRole(role, explicit.permissions),
      hasExplicitRule: true,
    };
  }
  if (CATALOG_MANAGER_EMAILS.has(normalized)) {
    return {
      role: 'catalog_manager',
      permissions: getPermissionsForAdminRole('catalog_manager'),
      hasExplicitRule: false,
    };
  }
  return {
    role: null,
    permissions: getDeniedServerPermissions(),
    hasExplicitRule: false,
  };
}

async function resolveAdminAccessForEmailAndToken(
  email: string,
  idToken?: string
): Promise<{
  role: ServerAdminRole | null;
  permissions: ServerAdminPermissions;
}> {
  const stored = resolveStoredAdminAccess(email);
  if (stored.hasExplicitRule || !idToken) {
    return { role: stored.role, permissions: stored.permissions };
  }
  const synced = await fetchFirestoreAdminAccessRule(email, idToken);
  if (synced) {
    if (!synced.active) {
      return { role: null, permissions: getDeniedServerPermissions() };
    }
    const role: ServerAdminRole = CATALOG_MANAGER_EMAILS.has(synced.email)
      ? 'catalog_manager'
      : 'delegated';
    return {
      role,
      permissions: getPermissionsForAdminRole(role, synced.permissions),
    };
  }
  return { role: stored.role, permissions: stored.permissions };
}

async function verifyFirebaseUserIdentity(
  authHeader: string | undefined
): Promise<
  | {
      ok: true;
      uid: string;
      email: string;
      isAdmin: boolean;
      role: ServerAdminRole | null;
      permissions: ServerAdminPermissions;
    }
  | { ok: false; status: number; reason: string }
> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, reason: 'missing_auth_token' };
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 8192 || !firebaseWebApiKey) {
    return { ok: false, status: 401, reason: 'invalid_auth_configuration' };
  }

  const tokenHash = crypto.createHash('sha256').update(idToken).digest('hex');
  const cached = verifiedAdminTokenCache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    const resolved = await resolveAdminAccessForEmailAndToken(cached.email, idToken);
    return {
      ok: true,
      uid: cached.uid,
      email: cached.email,
      isAdmin: resolved.role !== null,
      role: resolved.role,
      permissions: resolved.permissions,
    };
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        firebaseWebApiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!resp.ok) {
      return { ok: false, status: 401, reason: 'token_verification_failed' };
    }
    const data = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        disabled?: boolean;
        providerUserInfo?: Array<{ providerId?: string }>;
      }>;
    };
    const account = data.users?.[0];
    if (!account || account.disabled === true || !account.localId || !account.email) {
      return { ok: false, status: 401, reason: 'token_verification_failed' };
    }
    const hasGoogleProvider =
      Array.isArray(account.providerUserInfo) &&
      account.providerUserInfo.some((p) => p.providerId === 'google.com');
    const resolved =
      hasGoogleProvider && account.emailVerified === true
        ? await resolveAdminAccessForEmailAndToken(account.email, idToken)
        : { role: null, permissions: getDeniedServerPermissions() };
    const isAdmin = resolved.role !== null;

    if (isAdmin) {
      if (verifiedAdminTokenCache.size >= 500) {
        const now = Date.now();
        for (const [k, v] of verifiedAdminTokenCache.entries()) {
          if (v.expiresAt <= now) verifiedAdminTokenCache.delete(k);
        }
        if (verifiedAdminTokenCache.size >= 500) {
          const oldestKey = verifiedAdminTokenCache.keys().next().value;
          if (oldestKey) verifiedAdminTokenCache.delete(oldestKey);
        }
      }
      verifiedAdminTokenCache.set(tokenHash, {
        uid: account.localId,
        email: account.email,
        expiresAt: Date.now() + ADMIN_TOKEN_CACHE_TTL_MS,
      });
    }
    return {
      ok: true,
      uid: account.localId,
      email: account.email,
      isAdmin,
      role: resolved.role,
      permissions: resolved.permissions,
    };
  } catch {
    return { ok: false, status: 500, reason: 'auth_lookup_error' };
  }
}

async function verifyAdminBearerToken(
  authHeader: string | undefined
): Promise<
  | {
      ok: true;
      uid: string;
      email: string;
      role: ServerAdminRole;
      permissions: ServerAdminPermissions;
    }
  | { ok: false; status: number; reason: string }
> {
  const identity = await verifyFirebaseUserIdentity(authHeader);
  if (!identity.ok) return identity;
  if (!identity.isAdmin || !identity.role) {
    return { ok: false, status: 403, reason: 'admin_only_upload' };
  }
  return {
    ok: true,
    uid: identity.uid,
    email: identity.email,
    role: identity.role,
    permissions: identity.permissions,
  };
}

async function verifyOwnerAdminBearerToken(
  authHeader: string | undefined
): Promise<
  | { ok: true; uid: string; email: string; role: 'owner'; idToken: string }
  | { ok: false; status: number; reason: string }
> {
  const adminCheck = await verifyAdminBearerToken(authHeader);
  if (!adminCheck.ok) return adminCheck;
  if (adminCheck.role !== 'owner') {
    return { ok: false, status: 403, reason: 'owner_admin_only' };
  }
  const idToken = String(authHeader || '').slice('Bearer '.length).trim();
  return {
    ok: true,
    uid: adminCheck.uid,
    email: adminCheck.email,
    role: 'owner',
    idToken,
  };
}

function normalizeSingleSecurityVault(
  rawVault: unknown
): AdminSecurityVault {
  const parsed =
    rawVault && typeof rawVault === 'object'
      ? (rawVault as Partial<AdminSecurityVault>)
      : {};
  return {
    passwordHash:
      typeof parsed.passwordHash === 'string' && parsed.passwordHash.startsWith('scrypt$')
        ? parsed.passwordHash
        : undefined,
    passkeys: Array.isArray(parsed.passkeys) ? parsed.passkeys : [],
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
  };
}

function normalizeDelegatedRecord(
  emailKey: string,
  rawRecord: unknown
): DelegatedAdminRecord | null {
  const cleanEmail = normalizeValidAdminEmail(emailKey);
  if (!cleanEmail || cleanEmail === OWNER_ADMIN_EMAIL) return null;
  const src =
    rawRecord && typeof rawRecord === 'object'
      ? (rawRecord as Partial<DelegatedAdminRecord>)
      : {};
  return {
    email: cleanEmail,
    label: String(src.label || '').trim().slice(0, 80) || 'Team Admin',
    active: src.active !== false,
    permissions: normalizeDelegatedPermissions(src.permissions),
    updatedAt:
      typeof src.updatedAt === 'string' ? src.updatedAt : new Date().toISOString(),
  };
}

function readSecurityFileState(): {
  vaults: Record<string, AdminSecurityVault>;
  delegatedAdmins: Record<string, DelegatedAdminRecord>;
} {
  try {
    if (!fs.existsSync(adminSecurityFilePath)) {
      return { vaults: {}, delegatedAdmins: {} };
    }
    const raw = fs.readFileSync(adminSecurityFilePath, 'utf8');
    const parsed = JSON.parse(raw) as {
      version?: number;
      vaults?: Record<string, unknown>;
      delegatedAdmins?: Record<string, unknown>;
      passwordHash?: unknown;
      passkeys?: unknown;
      updatedAt?: unknown;
    };

    const vaults: Record<string, AdminSecurityVault> = {};
    if (parsed && typeof parsed.vaults === 'object' && parsed.vaults !== null) {
      for (const [emailKey, vaultVal] of Object.entries(parsed.vaults)) {
        const cleanKey = String(emailKey || '').trim().toLowerCase();
        if (!cleanKey) continue;
        vaults[cleanKey] = normalizeSingleSecurityVault(vaultVal);
      }
    } else if (parsed && (parsed.passwordHash || Array.isArray(parsed.passkeys))) {
      // Legacy single-vault migration: preserve owner's existing credentials & passkeys under OWNER_ADMIN_EMAIL
      vaults[OWNER_ADMIN_EMAIL] = normalizeSingleSecurityVault(parsed);
    }

    const delegatedAdmins: Record<string, DelegatedAdminRecord> = {};
    if (
      parsed &&
      typeof parsed.delegatedAdmins === 'object' &&
      parsed.delegatedAdmins !== null
    ) {
      for (const [emailKey, recVal] of Object.entries(parsed.delegatedAdmins)) {
        const normalized = normalizeDelegatedRecord(emailKey, recVal);
        if (normalized) {
          delegatedAdmins[normalized.email] = normalized;
        }
      }
    }

    return { vaults, delegatedAdmins };
  } catch {
    return { vaults: {}, delegatedAdmins: {} };
  }
}

function writeSecurityFileState(state: {
  vaults: Record<string, AdminSecurityVault>;
  delegatedAdmins: Record<string, DelegatedAdminRecord>;
}): void {
  const payload = JSON.stringify(
    {
      version: 2,
      vaults: state.vaults,
      delegatedAdmins: state.delegatedAdmins,
    },
    null,
    2
  );
  const tmpPath = `${adminSecurityFilePath}.tmp-${process.pid}`;
  fs.writeFileSync(tmpPath, payload, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, adminSecurityFilePath);
  try {
    fs.chmodSync(adminSecurityFilePath, 0o600);
  } catch {
    // ignore chmod failures on non-POSIX filesystems
  }
}

function readAdminSecurityVault(adminEmail: string): AdminSecurityVault {
  const cleanKey = String(adminEmail || '').trim().toLowerCase();
  if (!cleanKey) return { passkeys: [] };
  const { vaults } = readSecurityFileState();
  return vaults[cleanKey]
    ? { ...vaults[cleanKey], passkeys: [...vaults[cleanKey].passkeys] }
    : { passkeys: [] };
}

function writeAdminSecurityVault(
  adminEmail: string,
  vault: AdminSecurityVault
): void {
  const cleanKey = String(adminEmail || '').trim().toLowerCase();
  if (!cleanKey) return;
  const state = readSecurityFileState();
  state.vaults[cleanKey] = {
    ...vault,
    updatedAt: new Date().toISOString(),
  };
  writeSecurityFileState(state);
}

function hashAdminPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(
      password,
      salt,
      64,
      { N: 16384, r: 8, p: 1 },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(`scrypt$${salt}$${derivedKey.toString('hex')}`);
      }
    );
  });
}

function verifyScryptPassword(password: string, stored: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = String(stored || '').split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') {
      resolve(false);
      return;
    }
    const [, salt, expectedHex] = parts;
    if (!salt || !expectedHex) {
      resolve(false);
      return;
    }
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    crypto.scrypt(
      password,
      salt,
      expectedBuf.length,
      { N: 16384, r: 8, p: 1 },
      (err, derivedKey) => {
        if (err || derivedKey.length !== expectedBuf.length) {
          resolve(false);
          return;
        }
        resolve(crypto.timingSafeEqual(derivedKey, expectedBuf));
      }
    );
  });
}

async function verifyAdminPasswordAgainstVault(
  password: string,
  vault: AdminSecurityVault,
  role: ServerAdminRole
): Promise<boolean> {
  const envOverride =
    role === 'owner' ? String(process.env.ADMIN_ACCESS_PASSWORD || '') : '';
  if (envOverride.length > 0) {
    const a = crypto.createHash('sha256').update(password).digest();
    const b = crypto.createHash('sha256').update(envOverride).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (vault.passwordHash) {
    return await verifyScryptPassword(password, vault.passwordHash);
  }
  return false;
}

function issueAdminUnlockToken(
  uid: string,
  email: string,
  role: ServerAdminRole,
  method: 'biometric' | 'password' | 'setup'
): { token: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + ADMIN_UNLOCK_TTL_MS;
  const payload = {
    uid,
    email: email.toLowerCase(),
    role,
    method,
    iat: now,
    exp: expiresAt,
    jti: crypto.randomBytes(8).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', ADMIN_UNLOCK_HMAC_SECRET)
    .update(payloadB64)
    .digest('base64url');
  return { token: `${payloadB64}.${sigB64}`, expiresAt };
}

function verifyAdminUnlockToken(
  tokenHeader: unknown,
  expectedUid: string,
  expectedEmail: string,
  expectedRole?: ServerAdminRole
): boolean {
  const raw = String(tokenHeader || '').trim();
  const dotIdx = raw.indexOf('.');
  if (dotIdx <= 0) return false;
  const payloadB64 = raw.slice(0, dotIdx);
  const sigB64 = raw.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return false;

  const expectedSigB64 = crypto
    .createHmac('sha256', ADMIN_UNLOCK_HMAC_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const a = Buffer.from(expectedSigB64, 'utf8');
  const b = Buffer.from(sigB64, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as {
      uid?: string;
      email?: string;
      role?: string;
      iat?: number;
      exp?: number;
    };
    const now = Date.now();
    if (!parsed.exp || parsed.exp <= now) return false;
    if (parsed.uid !== expectedUid) return false;
    const lowerEmail = expectedEmail.toLowerCase();
    if (String(parsed.email || '').toLowerCase() !== lowerEmail) {
      return false;
    }
    if (expectedRole && parsed.role !== expectedRole) {
      return false;
    }
    const minIat = Math.max(
      adminMinValidTokenTimeByUid.get(expectedUid) || 0,
      adminMinValidTokenTimeByEmail.get(lowerEmail) || 0
    );
    if (!parsed.iat || parsed.iat < minIat) return false;
    return true;
  } catch {
    return false;
  }
}

function getTrustedClientIp(req: express.Request): string {
  return String(req.ip || req.socket.remoteAddress || 'unknown')
    .trim()
    .slice(0, 80) || 'unknown';
}

function getAttemptRateKey(req: express.Request, uid: string): string {
  return `${getTrustedClientIp(req)}|${uid}`;
}

function checkRateLimit(key: string): number {
  const now = Date.now();
  const state = failedAdminAttempts.get(key);
  if (!state) return 0;
  if (state.lockedUntil > now) {
    return Math.ceil((state.lockedUntil - now) / 1000);
  }
  return 0;
}

function recordFailedAttempt(key: string): number {
  const now = Date.now();
  const existing = failedAdminAttempts.get(key);
  if (!existing || now - existing.windowStart > 15 * 60 * 1000) {
    failedAdminAttempts.set(key, { count: 1, windowStart: now, lockedUntil: 0 });
    return 0;
  }
  existing.count += 1;
  if (existing.count >= 5) {
    existing.lockedUntil = now + 5 * 60 * 1000;
    return 300;
  }
  return 0;
}

function clearFailedAttempts(key: string): void {
  failedAdminAttempts.delete(key);
}

function isTrustedAppHostname(hostname: string): boolean {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host) return false;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === 'fgoldfashion.com' ||
    host === 'www.fgoldfashion.com' ||
    host === 'mega-timer-dwk2q.firebaseapp.com'
  ) {
    return true;
  }
  for (const envVal of [process.env.APP_URL, process.env.SHARED_APP_URL]) {
    if (!envVal) continue;
    try {
      if (new URL(envVal).hostname.toLowerCase() === host) {
        return true;
      }
    } catch {
      // ignore malformed env URL
    }
  }
  return /^ais-(?:dev|pre)-bc5yzieuvqzuemmn6p6nfm-\d+\.asia-east1\.run\.app$/.test(
    host
  );
}

function resolveValidatedRequestOrigin(req: express.Request): string | null {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (!rawHost || /[@/\s\\]/.test(rawHost)) return null;
  try {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const candidate = new URL(`${proto === 'http' ? 'http' : 'https'}://${rawHost}`);
    if (!isTrustedAppHostname(candidate.hostname)) return null;
    if (
      candidate.protocol !== 'https:' &&
      candidate.hostname !== 'localhost' &&
      candidate.hostname !== '127.0.0.1'
    ) {
      return `https://${candidate.host}`;
    }
    return candidate.origin;
  } catch {
    return null;
  }
}

function resolveWebAuthnContext(req: express.Request): {
  ok: true;
  rpId: string;
  origin: string;
} | { ok: false; reason: string } {
  const validatedOrigin = resolveValidatedRequestOrigin(req);
  if (!validatedOrigin) {
    return { ok: false, reason: 'invalid_rp_host' };
  }
  const hostUrl = new URL(validatedOrigin);
  const rpId = hostUrl.hostname.toLowerCase();
  const isLocalHost = rpId === 'localhost' || rpId === '127.0.0.1';
  const rawOrigin = String(req.headers.origin || '').trim();
  if (rawOrigin) {
    try {
      const originUrl = new URL(rawOrigin);
      if (originUrl.hostname.toLowerCase() !== rpId) {
        return { ok: false, reason: 'origin_host_mismatch' };
      }
      if (originUrl.protocol !== 'https:' && !(isLocalHost && originUrl.protocol === 'http:')) {
        return { ok: false, reason: 'insecure_origin' };
      }
      return { ok: true, rpId, origin: originUrl.origin };
    } catch {
      return { ok: false, reason: 'invalid_origin' };
    }
  }
  return { ok: true, rpId, origin: validatedOrigin };
}

// Compact deterministic CBOR decoder for WebAuthn attestationObject & COSE public keys
type CborValue = number | string | Buffer | CborValue[] | Map<unknown, CborValue> | boolean | null;
function decodeCborValue(buf: Buffer, offset = 0): { value: CborValue; nextOffset: number } {
  if (offset >= buf.length) throw new Error('cbor_eof');
  const initial = buf[offset++];
  const major = initial >> 5;
  const info = initial & 0x1f;

  const readUint = (ai: number): number => {
    if (ai < 24) return ai;
    if (ai === 24) {
      const v = buf.readUInt8(offset);
      offset += 1;
      return v;
    }
    if (ai === 25) {
      const v = buf.readUInt16BE(offset);
      offset += 2;
      return v;
    }
    if (ai === 26) {
      const v = buf.readUInt32BE(offset);
      offset += 4;
      return v;
    }
    throw new Error('cbor_unsupported_len');
  };

  if (major === 0) return { value: readUint(info), nextOffset: offset };
  if (major === 1) return { value: -1 - readUint(info), nextOffset: offset };
  if (major === 2) {
    const len = readUint(info);
    const slice = buf.subarray(offset, offset + len);
    return { value: slice, nextOffset: offset + len };
  }
  if (major === 3) {
    const len = readUint(info);
    const str = buf.subarray(offset, offset + len).toString('utf8');
    return { value: str, nextOffset: offset + len };
  }
  if (major === 4) {
    const len = readUint(info);
    const arr: CborValue[] = [];
    for (let i = 0; i < len; i++) {
      const item = decodeCborValue(buf, offset);
      arr.push(item.value);
      offset = item.nextOffset;
    }
    return { value: arr, nextOffset: offset };
  }
  if (major === 5) {
    const len = readUint(info);
    const map = new Map<unknown, CborValue>();
    for (let i = 0; i < len; i++) {
      const k = decodeCborValue(buf, offset);
      const v = decodeCborValue(buf, k.nextOffset);
      map.set(k.value, v.value);
      offset = v.nextOffset;
    }
    return { value: map, nextOffset: offset };
  }
  if (major === 7) {
    if (info === 20) return { value: false, nextOffset: offset };
    if (info === 21) return { value: true, nextOffset: offset };
    if (info === 22 || info === 23) return { value: null, nextOffset: offset };
  }
  throw new Error('cbor_unsupported_type');
}

function coseKeyToSpki(coseMap: Map<unknown, CborValue>): {
  spkiBase64: string;
  alg: number;
} {
  const kty = Number(coseMap.get(1));
  const alg = Number(coseMap.get(3));

  if (kty === 2 && (alg === -7 || !alg)) {
    const crv = Number(coseMap.get(-1));
    const x = coseMap.get(-2);
    const y = coseMap.get(-3);
    if (crv !== 1 || !Buffer.isBuffer(x) || !Buffer.isBuffer(y)) {
      throw new Error('unsupported_ec2_curve');
    }
    const keyObj = crypto.createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: x.toString('base64url'),
        y: y.toString('base64url'),
      },
      format: 'jwk',
    });
    const spki = keyObj.export({ type: 'spki', format: 'der' });
    return { spkiBase64: spki.toString('base64'), alg: -7 };
  }

  if (kty === 3 && alg === -257) {
    const n = coseMap.get(-1);
    const e = coseMap.get(-2);
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e)) {
      throw new Error('invalid_rsa_cose');
    }
    const keyObj = crypto.createPublicKey({
      key: {
        kty: 'RSA',
        n: n.toString('base64url'),
        e: e.toString('base64url'),
      },
      format: 'jwk',
    });
    const spki = keyObj.export({ type: 'spki', format: 'der' });
    return { spkiBase64: spki.toString('base64'), alg: -257 };
  }

  throw new Error('unsupported_cose_key');
}

function signSessionToken(sessionId: string): string {
  return crypto
    .createHmac('sha256', UPLOAD_HMAC_SECRET)
    .update(sessionId)
    .digest('hex');
}

function verifySessionToken(sessionId: string, token: string): boolean {
  if (!sessionId || !token) return false;
  const expected = signSessionToken(sessionId);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(token, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const CLOUD_FRIENDLY_VIDEO_MAX_BYTES = 50 * 1024 * 1024; // 50 MB fast-path limit (heavier files auto-compress in background)
const MAX_CLOUD_MEDIA_PARTS = 240; // Supports up to ~120 MB split across Firestore publicMedia chunks
const MAX_STREAM_RANGE_BYTES = 4 * 1024 * 1024; // Cap 206 Partial Content chunks well below Cloud Run 32 MB response ceiling

function parseFpsRatio(rawRatio: unknown): number {
  const s = String(rawRatio || '').trim();
  if (!s) return 0;
  if (s.includes('/')) {
    const [numStr, denStr] = s.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return num / den;
    }
    return 0;
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

async function isMp4FastStart(filePath: string): Promise<boolean> {
  let handle: fs.promises.FileHandle | null = null;
  try {
    handle = await fs.promises.open(filePath, 'r');
    const stat = await handle.stat();
    let pos = 0;
    const headerBuf = Buffer.alloc(16);
    for (let i = 0; i < 32 && pos + 8 <= stat.size; i++) {
      const { bytesRead } = await handle.read(headerBuf, 0, 16, pos);
      if (bytesRead < 8) break;
      let atomSize = headerBuf.readUInt32BE(0);
      const atomType = headerBuf.subarray(4, 8).toString('ascii');
      if (atomSize === 1 && bytesRead >= 16) {
        atomSize = Number(headerBuf.readBigUInt64BE(8));
      } else if (atomSize === 0) {
        atomSize = stat.size - pos;
      }
      if (atomType === 'moov') return true;
      if (atomType === 'mdat') return false;
      if (!Number.isFinite(atomSize) || atomSize < 8) break;
      pos += atomSize;
    }
  } catch {
    return false;
  } finally {
    if (handle) {
      await handle.close().catch(() => {});
    }
  }
  return false;
}

async function probeVideoStreams(inputPath: string): Promise<{
  vCodec: string;
  aCodec: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  hasAudio: boolean;
}> {
  let vCodec = '';
  let aCodec = '';
  let width = 0;
  let height = 0;
  let fps = 0;
  let durationSec = 0;
  let hasAudio = false;
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate:format=duration',
        '-of',
        'json',
        inputPath,
      ],
      { timeout: 8000 }
    );
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        width?: number;
        height?: number;
        r_frame_rate?: string;
        avg_frame_rate?: string;
      }>;
      format?: { duration?: string | number };
    };
    for (const s of parsed.streams || []) {
      if (s.codec_type === 'video' && !vCodec) {
        vCodec = (s.codec_name || '').toLowerCase();
        width = Number(s.width || 0) || 0;
        height = Number(s.height || 0) || 0;
        fps = parseFpsRatio(s.avg_frame_rate) || parseFpsRatio(s.r_frame_rate);
      }
      if (s.codec_type === 'audio' && !aCodec) {
        aCodec = (s.codec_name || '').toLowerCase();
        hasAudio = true;
      }
    }
    const parsedDur = Number(parsed.format?.duration || 0);
    if (Number.isFinite(parsedDur) && parsedDur > 0) {
      durationSec = parsedDur;
    }
  } catch {
    // ffprobe fallback handled by caller
  }
  return { vCodec, aCodec, width, height, fps, durationSec, hasAudio };
}

function computeCloudTargetVideoBitrateKbps(
  durationSec: number,
  audioKbps: number,
  targetBytes = 44 * 1024 * 1024
): number {
  const safeDur = durationSec > 0.5 ? durationSec : 45;
  const totalKbps = Math.floor((targetBytes * 8) / 1000 / safeDur);
  const minVideoKbps = safeDur > 900 ? 220 : safeDur > 360 ? 340 : 450;
  return Math.max(minVideoKbps, Math.min(2800, totalKbps - audioKbps - 40));
}

function runFfmpegWithProgress(
  args: string[],
  timeoutMs: number,
  durationSec: number,
  onProgress?: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const fullArgs = onProgress
      ? ['-progress', 'pipe:1', '-nostats', ...args]
      : args;
    const child = spawn('ffmpeg', fullArgs, {
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let settled = false;
    let stderrTail = '';
    let stdoutBuf = '';
    const safeDurUs = durationSec > 0.5 ? durationSec * 1_000_000 : 0;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error('ffmpeg_timeout'));
    }, timeoutMs);
    timer.unref();

    child.stdout?.on('data', (chunk: Buffer) => {
      if (!onProgress || safeDurUs <= 0) return;
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('out_time_us=')) {
          const us = Number(trimmed.slice(12));
          if (Number.isFinite(us) && us > 0) {
            const pct = Math.min(97, Math.max(5, Math.round((us / safeDurUs) * 95) + 3));
            onProgress(pct);
          }
        } else if (trimmed.startsWith('out_time_ms=')) {
          const us = Number(trimmed.slice(12));
          if (Number.isFinite(us) && us > 0) {
            const pct = Math.min(97, Math.max(5, Math.round((us / safeDurUs) * 95) + 3));
            onProgress(pct);
          }
        }
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4096);
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(stderrTail || `ffmpeg_exit_${code}`));
      }
    });
  });
}

/**
 * Extracts a crisp JPEG poster thumbnail (< 80 KB) from the video so Reels cards
 * and mobile browsers show an instant cover frame without blank black tiles.
 */
async function extractVideoPosterDataUrl(videoPath: string): Promise<string | undefined> {
  const tryAtOffset = async (seekSec: string): Promise<string | undefined> => {
    try {
      const { stdout } = await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-ss',
          seekSec,
          '-i',
          videoPath,
          '-frames:v',
          '1',
          '-vf',
          "scale='trunc(min(480,iw)/2)*2':-2",
          '-q:v',
          '4',
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          'pipe:1',
        ],
        {
          timeout: 10000,
          maxBuffer: 512 * 1024,
          encoding: 'buffer' as unknown as BufferEncoding,
        }
      );
      const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || '');
      if (buf.length > 200 && buf.length <= 85000) {
        return `data:image/jpeg;base64,${buf.toString('base64')}`;
      }
    } catch {
      // Try fallback offset or skip poster
    }
    return undefined;
  };

  return (await tryAtOffset('0.25')) ?? (await tryAtOffset('0'));
}

/**
 * Normalizes uploaded videos to mobile-universal, HD H.264 / AAC +faststart MP4
 */
async function transcodeOrRemuxVideo(
  inputPath: string,
  baseStoredName: string,
  canCopy: boolean,
  timeoutMs: number,
  metaHint?: { width?: number; height?: number; fps?: number; durationSec?: number; hasAudio?: boolean },
  enhance = false,
  useFastPreset = false,
  onProgress?: (pct: number) => void
): Promise<{ finalPath: string; storedName: string; size: number }> {
  const mp4StoredName = baseStoredName.replace(/\.[^.]+$/, '.mp4');
  const mp4OutPath = path.resolve(uploadsDir, `.fast-${mp4StoredName}`);
  const finalMp4Path = path.resolve(uploadsDir, mp4StoredName);

  const isLandscape = (metaHint?.width || 0) > (metaHint?.height || 0);
  const maxWidth = isLandscape ? 1280 : 720;
  const durationSec = metaHint?.durationSec || 0;
  const audioKbps = durationSec > 600 ? 64 : durationSec > 120 ? 96 : 128;
  const maxVideoKbps = computeCloudTargetVideoBitrateKbps(durationSec, audioKbps);
  const capFpsArgs = (metaHint?.fps || 0) > 30.5 ? ['-r', '30'] : [];

  const videoFilterChain = [
    `scale='trunc(min(${maxWidth},iw)/2)*2':-2`,
    ...(enhance
      ? ['eq=contrast=1.05:saturation=1.10:brightness=0.01', 'unsharp=5:5:0.42:5:5:0.0']
      : []),
  ].join(',');

  const audioFilterArgs =
    enhance && metaHint?.hasAudio ? ['-af', 'loudnorm=I=-14:TP=-1.5:LRA=11'] : [];

  try {
    const args = canCopy
      ? [
          '-y',
          '-i',
          inputPath,
          '-map',
          '0:v:0',
          '-map',
          '0:a?',
          '-c',
          'copy',
          '-movflags',
          '+faststart',
          mp4OutPath,
        ]
      : [
          '-y',
          '-threads',
          '0',
          '-i',
          inputPath,
          '-map',
          '0:v:0',
          '-map',
          '0:a?',
          '-c:v',
          'libx264',
          '-preset',
          useFastPreset ? 'superfast' : 'veryfast',
          '-profile:v',
          'main',
          '-level',
          '4.0',
          ...capFpsArgs,
          '-crf',
          useFastPreset ? '23' : '22',
          '-maxrate',
          `${maxVideoKbps}k`,
          '-bufsize',
          `${maxVideoKbps * 2}k`,
          '-g',
          '60',
          '-pix_fmt',
          'yuv420p',
          '-vf',
          videoFilterChain,
          ...audioFilterArgs,
          '-c:a',
          'aac',
          '-ar',
          '44100',
          '-b:a',
          `${audioKbps}k`,
          '-movflags',
          '+faststart',
          mp4OutPath,
        ];

    await runFfmpegWithProgress(args, timeoutMs, durationSec, onProgress);

    if (fs.existsSync(mp4OutPath)) {
      const outStat = fs.statSync(mp4OutPath);
      if (outStat.size > 0) {
        fs.renameSync(mp4OutPath, finalMp4Path);
        if (inputPath !== finalMp4Path) {
          fs.unlink(inputPath, () => {});
        }
        return {
          finalPath: finalMp4Path,
          storedName: mp4StoredName,
          size: outStat.size,
        };
      }
    }
  } catch (err) {
    fs.unlink(mp4OutPath, () => {});
    throw err;
  }

  throw new Error('empty_transcode_output');
}

type VideoFinalizeOutcome =
  | {
      ready: true;
      url: string;
      posterDataUrl?: string;
      size: number;
      sameFile: boolean;
      transcoded: boolean;
    }
  | { ready: false; jobId: string; statusToken: string };

async function scheduleOrPrepareVideo(
  inputPath: string,
  ext: string,
  baseStoredName: string,
  rawSize: number,
  options?: { enhance?: boolean }
): Promise<VideoFinalizeOutcome> {
  const enhance = Boolean(options?.enhance);
  const nativeStreamExts = new Set(['.webm', '.ogv', '.ogg']);
  const meta = await probeVideoStreams(inputPath);
  const { vCodec, aCodec } = meta;
  const isMp4WebCodec =
    vCodec === 'h264' || vCodec === 'vp8' || vCodec === 'vp9' || vCodec === 'av1';
  const isWebAudioCodec =
    !aCodec || aCodec === 'aac' || aCodec === 'mp3' || aCodec === 'opus' || aCodec === 'vorbis';

  // Instant pass-through for already compact, browser-native MP4/M4V/WebM (<= 50 MB)
  // unless explicit HD studio enhancement is requested.
  if (
    !enhance &&
    (((ext === '.mp4' || ext === '.m4v') &&
      vCodec === 'h264' &&
      (!aCodec || aCodec === 'aac' || aCodec === 'mp3')) ||
      (nativeStreamExts.has(ext) && Boolean(vCodec) && isMp4WebCodec && isWebAudioCodec))
  ) {
    if (rawSize <= CLOUD_FRIENDLY_VIDEO_MAX_BYTES) {
      if (ext === '.mp4' || ext === '.m4v') {
        const fastStartOk = await isMp4FastStart(inputPath);
        if (!fastStartOk) {
          try {
            const remuxed = await transcodeOrRemuxVideo(
              inputPath,
              baseStoredName,
              true,
              15000,
              meta,
              false
            );
            const posterDataUrl = await extractVideoPosterDataUrl(remuxed.finalPath);
            return {
              ready: true,
              url: `/uploads/${remuxed.storedName}`,
              posterDataUrl,
              size: remuxed.size,
              sameFile: false,
              transcoded: false,
            };
          } catch {
            // Fall back to serving original MP4
          }
        }
      }
      const posterDataUrl = await extractVideoPosterDataUrl(inputPath);
      return {
        ready: true,
        url: `/uploads/${baseStoredName}`,
        posterDataUrl,
        size: rawSize,
        sameFile: true,
        transcoded: false,
      };
    }
  }

  // Remux compact H.264 + AAC/MP3 .mov files (<= 50 MB) inline in ~0.4s when enhance is off
  const canFastCopyCompact =
    !enhance &&
    Boolean(vCodec) &&
    vCodec === 'h264' &&
    (!aCodec || aCodec === 'aac' || aCodec === 'mp3') &&
    rawSize <= CLOUD_FRIENDLY_VIDEO_MAX_BYTES;

  if (canFastCopyCompact) {
    try {
      const res = await transcodeOrRemuxVideo(inputPath, baseStoredName, true, 15000, meta, false);
      const posterDataUrl = await extractVideoPosterDataUrl(res.finalPath);
      return {
        ready: true,
        url: `/uploads/${res.storedName}`,
        posterDataUrl,
        size: res.size,
        sameFile: false,
        transcoded: false,
      };
    } catch {
      if (ext === '.mp4' || ext === '.m4v') {
        const posterDataUrl = await extractVideoPosterDataUrl(inputPath);
        return {
          ready: true,
          url: `/uploads/${baseStoredName}`,
          posterDataUrl,
          size: rawSize,
          sameFile: true,
          transcoded: false,
        };
      }
    }
  }

  // Transcode oversized (> 50 MB), non-web-native, or enhanced videos in a background job
  // so mobile playback is instant, HD, faststart-enabled, and persists cleanly to cloud media.
  const canFallbackOriginal =
    Boolean(vCodec) &&
    isMp4WebCodec &&
    (!aCodec || aCodec === 'aac' || aCodec === 'mp3') &&
    (ext === '.mp4' || ext === '.m4v') &&
    rawSize <= CLOUD_FRIENDLY_VIDEO_MAX_BYTES;

  const jobId = `vjob-${Date.now().toString(36)}-${crypto
    .randomBytes(6)
    .toString('hex')}`;
  const statusToken = signSessionToken(jobId);

  const job: VideoProcessingJob = {
    jobId,
    status: 'processing',
    progress: 12,
    mediaKind: 'video',
    sameFile: false,
    transcoded: true,
    startedAt: Date.now(),
  };
  videoProcessingJobs.set(jobId, job);

  let lastRealProgressAt = 0;
  const progressTicker = setInterval(() => {
    const active = videoProcessingJobs.get(jobId);
    if (!active || active.status !== 'processing') {
      clearInterval(progressTicker);
      return;
    }
    if (Date.now() - lastRealProgressAt > 3000 && active.progress < 94) {
      active.progress = Math.min(94, active.progress + 1);
    }
  }, 1000);
  progressTicker.unref();

  void (async () => {
    try {
      const useFastPreset = rawSize > 200 * 1024 * 1024;
      const res = await transcodeOrRemuxVideo(
        inputPath,
        baseStoredName,
        false,
        720000,
        meta,
        enhance,
        useFastPreset,
        (pct) => {
          lastRealProgressAt = Date.now();
          job.progress = Math.max(job.progress, pct);
        }
      );
      const posterDataUrl = await extractVideoPosterDataUrl(res.finalPath);
      job.status = 'done';
      job.progress = 100;
      job.url = `/uploads/${res.storedName}`;
      job.posterDataUrl = posterDataUrl;
      job.size = res.size;
      job.sameFile = false;
      job.transcoded = true;
      job.finishedAt = Date.now();
    } catch {
      if (canFallbackOriginal && fs.existsSync(inputPath)) {
        const posterDataUrl = await extractVideoPosterDataUrl(inputPath);
        job.status = 'done';
        job.progress = 100;
        job.url = `/uploads/${baseStoredName}`;
        job.posterDataUrl = posterDataUrl;
        job.size = rawSize;
        job.sameFile = true;
        job.transcoded = false;
        job.finishedAt = Date.now();
      } else {
        fs.unlink(inputPath, () => {});
        job.status = 'error';
        job.reason = 'video_processing_failed';
        job.finishedAt = Date.now();
      }
    } finally {
      clearInterval(progressTicker);
    }
  })();

  return {
    ready: false,
    jobId,
    statusToken,
  };
}

interface OrderItemPayload {
  productId?: string;
  name: string;
  variantName: string;
  volume?: string;
  unitPrice: number;
  quantity: number;
}

interface OrderShippingPayload {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
}

interface OrderPayload {
  orderNumber: string;
  createdAt: string;
  status?: string;
  items: OrderItemPayload[];
  subtotal: number;
  discount: number;
  shippingCost: number;
  total: number;
  paymentMethod: 'wallet' | 'card' | 'cod';
  shipping: OrderShippingPayload;
  orderNote?: string;
}

function normalizeWhatsAppDigits(rawPhone: string): string {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 11) {
    return `92${digits.slice(1)}`;
  }
  return digits;
}

function formatPKR(amount: number): string {
  return `Rs. ${Math.round(Number(amount) || 0).toLocaleString('en-PK')}`;
}

function formatPaymentMethod(method: string): string {
  if (method === 'cod') return 'Cash on Delivery (PKR)';
  if (method === 'wallet') return 'JazzCash / Easypaisa (PKR)';
  return 'Card Payment (PKR)';
}

function buildOrderWhatsAppText(order: OrderPayload, storeName: string): string {
  const safeStoreName = String(storeName || 'f. Gold & fashion').trim().slice(0, 100);
  const itemLines = order.items
    .slice(0, 50)
    .map((item, idx) => {
      const lineTotal = (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1);
      return `${idx + 1}. ${item.name} (${item.variantName}) x${item.quantity} — ${formatPKR(lineTotal)}`;
    })
    .join('\n');

  const lines = [
    `*New Order — ${safeStoreName}*`,
    `Order #: ${order.orderNumber}`,
    `Date: ${order.createdAt}`,
    `Payment: ${formatPaymentMethod(order.paymentMethod)}`,
    '',
    '*Customer Details*',
    `Name: ${order.shipping.fullName}`,
    `Phone: ${order.shipping.phone}`,
    `Email: ${order.shipping.email}`,
    `Address: ${order.shipping.address}`,
    `City / Postal: ${order.shipping.city}, ${order.shipping.postalCode}`,
    '',
    '*Order Items*',
    itemLines,
    '',
    `Subtotal: ${formatPKR(order.subtotal)}`,
  ];

  if (Number(order.discount) > 0) {
    lines.push(`Discount: -${formatPKR(order.discount)}`);
  }

  lines.push(
    `Shipping: ${Number(order.shippingCost) === 0 ? 'Complimentary' : formatPKR(order.shippingCost)}`,
    `*Total Due: ${formatPKR(order.total)}*`
  );

  if (typeof order.orderNote === 'string' && order.orderNote.trim()) {
    lines.push(`Delivery Note: ${order.orderNote.trim().slice(0, 300)}`);
  }

  return lines.join('\n');
}

function isValidOrderPayload(input: unknown): input is OrderPayload {
  if (!input || typeof input !== 'object') return false;
  const o = input as Partial<OrderPayload>;
  if (
    typeof o.orderNumber !== 'string' ||
    !o.orderNumber.trim() ||
    !Array.isArray(o.items) ||
    o.items.length === 0 ||
    !o.shipping ||
    typeof o.shipping !== 'object'
  ) {
    return false;
  }
  const s = o.shipping as Partial<OrderShippingPayload>;
  return Boolean(
    typeof s.fullName === 'string' &&
      s.fullName.trim() &&
      typeof s.phone === 'string' &&
      s.phone.trim() &&
      typeof s.address === 'string' &&
      s.address.trim() &&
      typeof s.city === 'string' &&
      s.city.trim()
  );
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const httpServer = http.createServer(app);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader(
      'Permissions-Policy',
      'publickey-credentials-create=(self), publickey-credentials-get=(self)'
    );

    const acceptEnc = String(req.headers['accept-encoding'] || '');
    if (
      (req.method !== 'GET' && req.method !== 'POST') ||
      !acceptEnc.includes('gzip') ||
      req.headers.range ||
      req.path.startsWith('/uploads/') ||
      req.path.startsWith('/api/media/')
    ) {
      next();
      return;
    }

    const MAX_GZIP_BUFFER_BYTES = 4 * 1024 * 1024;
    const origWriteHead = res.writeHead.bind(res);
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    const origFlushHeaders = res.flushHeaders.bind(res);

    const chunks: Buffer[] = [];
    let bufferedBytes = 0;
    let bypassed = false;
    let pendingStatusMessage: string | undefined;

    const shouldCompressType = (): boolean => {
      if (res.getHeader('Content-Encoding')) return false;
      const ct = String(res.getHeader('Content-Type') || '').toLowerCase();
      if (!ct || ct.includes('text/event-stream')) return false;
      return (
        ct.includes('text/') ||
        ct.includes('javascript') ||
        ct.includes('json') ||
        ct.includes('xml') ||
        ct.includes('manifest') ||
        ct.includes('svg')
      );
    };

    const flushBypassed = () => {
      if (bypassed) return;
      bypassed = true;
      if (pendingStatusMessage !== undefined) {
        origWriteHead(res.statusCode, pendingStatusMessage);
      }
      for (const c of chunks) {
        origWrite(c);
      }
      chunks.length = 0;
      bufferedBytes = 0;
    };

    res.writeHead = ((
      statusCode: number,
      statusMessageOrHeaders?: unknown,
      maybeHeaders?: unknown
    ) => {
      if (bypassed || res.headersSent) {
        return (origWriteHead as (...a: unknown[]) => typeof res)(
          statusCode,
          statusMessageOrHeaders,
          maybeHeaders
        );
      }
      res.statusCode = statusCode;
      let headersObj: Record<string, unknown> | undefined;
      if (typeof statusMessageOrHeaders === 'string') {
        pendingStatusMessage = statusMessageOrHeaders;
        if (maybeHeaders && typeof maybeHeaders === 'object') {
          headersObj = maybeHeaders as Record<string, unknown>;
        }
      } else if (statusMessageOrHeaders && typeof statusMessageOrHeaders === 'object') {
        headersObj = statusMessageOrHeaders as Record<string, unknown>;
      }
      if (headersObj) {
        for (const [key, val] of Object.entries(headersObj)) {
          if (val !== undefined) {
            res.setHeader(key, val as string | number | readonly string[]);
          }
        }
      }
      return res;
    }) as typeof res.writeHead;

    res.flushHeaders = () => {
      flushBypassed();
      origFlushHeaders();
    };

    res.write = ((chunk: unknown, encoding?: unknown, cb?: unknown) => {
      if (bypassed || res.headersSent) {
        return (origWrite as (...a: unknown[]) => boolean)(chunk, encoding, cb);
      }
      const chunkCb =
        typeof encoding === 'function'
          ? (encoding as () => void)
          : typeof cb === 'function'
            ? (cb as () => void)
            : undefined;

      if (chunk !== undefined && chunk !== null) {
        const buf = Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(
              String(chunk),
              typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8'
            );
        if (!shouldCompressType() || bufferedBytes + buf.length > MAX_GZIP_BUFFER_BYTES) {
          flushBypassed();
          return origWrite(buf, chunkCb);
        }
        chunks.push(buf);
        bufferedBytes += buf.length;
      }
      if (chunkCb) chunkCb();
      return true;
    }) as typeof res.write;

    res.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
      const endCb =
        typeof chunk === 'function'
          ? (chunk as () => void)
          : typeof encoding === 'function'
            ? (encoding as () => void)
            : typeof cb === 'function'
              ? (cb as () => void)
              : undefined;

      if (bypassed || res.headersSent) {
        return origEnd(
          typeof chunk === 'function' ? undefined : (chunk as string | Uint8Array),
          typeof encoding === 'string' ? (encoding as BufferEncoding) : (endCb as unknown as BufferEncoding),
          typeof encoding === 'string' ? endCb : undefined
        );
      }

      if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') {
        const buf = Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(
              String(chunk),
              typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8'
            );
        chunks.push(buf);
        bufferedBytes += buf.length;
      }

      const totalBuf = chunks.length > 0 ? Buffer.concat(chunks) : Buffer.alloc(0);
      chunks.length = 0;
      bufferedBytes = 0;
      bypassed = true;

      if (
        totalBuf.length < 1024 ||
        totalBuf.length > MAX_GZIP_BUFFER_BYTES ||
        !shouldCompressType()
      ) {
        if (pendingStatusMessage !== undefined) {
          origWriteHead(res.statusCode, pendingStatusMessage);
        }
        return endCb ? origEnd(totalBuf, endCb) : origEnd(totalBuf);
      }

      const gz = zlib.gzipSync(totalBuf, { level: zlib.constants.Z_BEST_SPEED });
      res.removeHeader('Content-Length');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(gz.length));
      if (pendingStatusMessage !== undefined) {
        origWriteHead(res.statusCode, pendingStatusMessage);
      }
      return endCb ? origEnd(gz, endCb) : origEnd(gz);
    }) as typeof res.end;

    next();
  });

  // Shared bounded 206 Partial Content disk streamer (prevents Cloud Run 32 MB proxy aborts & RAM spikes)
  const streamDiskFileWithRanges = async (
    req: express.Request,
    res: express.Response,
    resolvedPath: string,
    contentType: string,
    cacheControl: string
  ): Promise<boolean> => {
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(resolvedPath);
      if (!stat.isFile()) return false;
    } catch {
      return false;
    }

    const total = stat.size;
    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', cacheControl);
    res.setHeader('Last-Modified', stat.mtime.toUTCString());
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

    if (req.method === 'HEAD') {
      res.setHeader('Content-Length', String(total));
      res.status(200).end();
      return true;
    }

    const rangeHeader = req.headers.range;
    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
      const [rawStart, rawEnd] = rangeHeader.replace('bytes=', '').split('-');
      let start = 0;
      let end = total - 1;
      if (!rawStart && rawEnd) {
        const suffixLen = Number(rawEnd);
        start = Math.max(0, total - suffixLen);
        end = total - 1;
      } else {
        start = rawStart ? Number(rawStart) : 0;
        const requestedEnd = rawEnd ? Number(rawEnd) : start + MAX_STREAM_RANGE_BYTES - 1;
        end = Math.min(total - 1, start + MAX_STREAM_RANGE_BYTES - 1, requestedEnd);
      }

      if (
        total > 0 &&
        Number.isInteger(start) &&
        Number.isInteger(end) &&
        start >= 0 &&
        start <= end &&
        end < total
      ) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        const stream = fs.createReadStream(resolvedPath, { start, end });
        const destroyStream = () => {
          if (!stream.destroyed) stream.destroy();
        };
        res.once('close', destroyStream);
        stream.once('error', () => {
          destroyStream();
          if (!res.headersSent) {
            res.status(500).end();
          } else {
            res.end();
          }
        });
        stream.pipe(res);
        return true;
      }

      res.status(416);
      res.setHeader('Content-Range', `bytes */${total}`);
      res.end();
      return true;
    }

    if (total === 0) {
      res.setHeader('Content-Length', '0');
      res.status(200).end();
      return true;
    }

    res.setHeader('Content-Length', String(total));
    res.status(200);
    const stream = fs.createReadStream(resolvedPath);
    const destroyStream = () => {
      if (!stream.destroyed) stream.destroy();
    };
    res.once('close', destroyStream);
    stream.once('error', () => {
      destroyStream();
      if (!res.headersSent) {
        res.status(500).end();
      } else {
        res.end();
      }
    });
    stream.pipe(res);
    return true;
  };

  // Stream uploaded media with bounded 206 Partial Content chunks
  app.get('/uploads/:fileName', async (req, res) => {
    const fileName = String(req.params.fileName || '').trim();
    if (!fileName || fileName.startsWith('.') || fileName.includes('/') || fileName.includes('\\')) {
      res.status(404).json({ ok: false, reason: 'media_not_found' });
      return;
    }
    const resolvedPath = path.resolve(uploadsDir, fileName);
    if (!resolvedPath.startsWith(uploadsDir + path.sep)) {
      res.status(404).json({ ok: false, reason: 'media_not_found' });
      return;
    }

    const ext = path.extname(fileName).toLowerCase();
    const mappedType = EXT_TO_CONTENT_TYPE[ext] || 'application/octet-stream';
    const streamed = await streamDiskFileWithRanges(
      req,
      res,
      resolvedPath,
      mappedType,
      'public, max-age=604800'
    );
    if (!streamed && !res.headersSent) {
      res.status(404).json({ ok: false, reason: 'media_not_found' });
    }
  });

  // Never fall through missing /uploads files to SPA HTML catch-all
  app.use('/uploads', (_req, res) => {
    res.status(404).json({ ok: false, reason: 'media_not_found' });
  });

  const cloudMediaFetchInFlight = new Map<
    string,
    Promise<{ binPath: string; mimeType: string } | null>
  >();

  const pruneCloudDiskCacheIfNeeded = async () => {
    try {
      const entries = await fs.promises.readdir(uploadsDir);
      const binStats: Array<{ binPath: string; typePath: string; size: number; mtimeMs: number }> = [];
      let totalSize = 0;
      for (const name of entries) {
        if (!name.startsWith('.cloud-') || !name.endsWith('.bin')) continue;
        const binPath = path.resolve(uploadsDir, name);
        const typePath = binPath.replace(/\.bin$/, '.type');
        try {
          const st = await fs.promises.stat(binPath);
          totalSize += st.size;
          binStats.push({ binPath, typePath, size: st.size, mtimeMs: st.mtimeMs });
        } catch {
          // ignore
        }
      }
      const MAX_DISK_CACHE_BYTES = 600 * 1024 * 1024;
      if (totalSize > MAX_DISK_CACHE_BYTES && binStats.length > 2) {
        binStats.sort((a, b) => a.mtimeMs - b.mtimeMs);
        for (const item of binStats) {
          if (totalSize <= MAX_DISK_CACHE_BYTES * 0.75) break;
          await fs.promises.unlink(item.binPath).catch(() => {});
          await fs.promises.unlink(item.typePath).catch(() => {});
          totalSize -= item.size;
        }
      }
    } catch {
      // ignore pruning errors
    }
  };

  const fetchCloudMediaDocWithRetry = async (
    docId: string
  ): Promise<{ mimeType: string; buffer: Buffer } | null> => {
    const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseProjectId
    )}/databases/${encodeURIComponent(
      firebaseDatabaseId
    )}/documents/publicMedia/${encodeURIComponent(docId)}?key=${encodeURIComponent(
      firebaseWebApiKey
    )}`;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const fsResp = await fetch(firestoreUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(15000),
        });
        if (fsResp.status === 404) return null;
        if (!fsResp.ok) {
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
            continue;
          }
          return null;
        }
        const docJson = (await fsResp.json()) as {
          fields?: {
            dataUrl?: { stringValue?: string };
          };
        };
        const rawDataUrl = docJson.fields?.dataUrl?.stringValue || '';
        const match = /^data:([^;]+);base64,(.+)$/.exec(rawDataUrl);
        if (!match) return null;
        return {
          mimeType: match[1].trim().toLowerCase(),
          buffer: Buffer.from(match[2], 'base64'),
        };
      } catch {
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        }
      }
    }
    return null;
  };

  const ensureCloudMediaCachedOnDisk = async (
    mediaId: string,
    totalParts: number
  ): Promise<{ binPath: string; mimeType: string } | null> => {
    const cacheBinPath = path.resolve(uploadsDir, `.cloud-${mediaId}.bin`);
    const cacheTypePath = path.resolve(uploadsDir, `.cloud-${mediaId}.type`);

    try {
      if (fs.existsSync(cacheBinPath) && fs.existsSync(cacheTypePath)) {
        const [st, cachedType] = await Promise.all([
          fs.promises.stat(cacheBinPath),
          fs.promises.readFile(cacheTypePath, 'utf8'),
        ]);
        if (st.size > 0) {
          return { binPath: cacheBinPath, mimeType: cachedType.trim() };
        }
      }
    } catch {
      // Cache read failed — rebuild cleanly from Firestore
    }

    if (!firebaseProjectId || !firebaseWebApiKey) return null;

    const cacheKey = `${mediaId}:${totalParts}`;
    const existingPromise = cloudMediaFetchInFlight.get(cacheKey);
    if (existingPromise) {
      return existingPromise;
    }

    const work = (async (): Promise<{ binPath: string; mimeType: string } | null> => {
      const partPath = path.resolve(
        uploadsDir,
        `.cloud-${mediaId}-${crypto.randomBytes(4).toString('hex')}.part`
      );
      try {
        if (totalParts === 1) {
          const singleDoc = await fetchCloudMediaDocWithRetry(mediaId);
          if (!singleDoc || singleDoc.buffer.length === 0) return null;
          await fs.promises.writeFile(partPath, singleDoc.buffer);
          await fs.promises.writeFile(cacheTypePath, singleDoc.mimeType, 'utf8');
          await fs.promises.rename(partPath, cacheBinPath);
          void pruneCloudDiskCacheIfNeeded();
          return { binPath: cacheBinPath, mimeType: singleDoc.mimeType };
        }

        const handle = await fs.promises.open(partPath, 'w');
        let resolvedMime = 'video/mp4';
        try {
          const BATCH_CONCURRENCY = 8;
          for (let batchStart = 0; batchStart < totalParts; batchStart += BATCH_CONCURRENCY) {
            const batchIndices = Array.from(
              { length: Math.min(BATCH_CONCURRENCY, totalParts - batchStart) },
              (_, i) => batchStart + i
            );
            const batchResults = await Promise.all(
              batchIndices.map((idx) => fetchCloudMediaDocWithRetry(`${mediaId}-p${idx}`))
            );
            for (const part of batchResults) {
              if (!part || part.buffer.length === 0) {
                throw new Error('missing_cloud_media_part');
              }
              if (batchStart === 0 && part.mimeType) {
                resolvedMime = part.mimeType;
              }
              await handle.write(part.buffer);
            }
          }
        } finally {
          await handle.close().catch(() => {});
        }

        await fs.promises.writeFile(cacheTypePath, resolvedMime, 'utf8');
        await fs.promises.rename(partPath, cacheBinPath);
        void pruneCloudDiskCacheIfNeeded();
        return { binPath: cacheBinPath, mimeType: resolvedMime };
      } catch {
        fs.unlink(partPath, () => {});
        return null;
      } finally {
        cloudMediaFetchInFlight.delete(cacheKey);
      }
    })();

    cloudMediaFetchInFlight.set(cacheKey, work);
    return work;
  };

  // Serve cloud-persisted publicMedia from Firestore (+ local disk cache) with HTTP 206 Range streaming
  app.get('/api/media/c/:mediaId', async (req, res) => {
    const mediaId = String(req.params.mediaId || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(mediaId)) {
      res.status(400).json({ ok: false, reason: 'invalid_media_id' });
      return;
    }

    const partsParam = Number(req.query.parts || 1);
    const totalParts =
      Number.isInteger(partsParam) && partsParam >= 2 && partsParam <= MAX_CLOUD_MEDIA_PARTS
        ? partsParam
        : 1;

    try {
      const cached = await ensureCloudMediaCachedOnDisk(mediaId, totalParts);
      if (!cached) {
        res.status(404).json({ ok: false, reason: 'media_not_found' });
        return;
      }

      const safeType =
        cached.mimeType &&
        (cached.mimeType.startsWith('image/') ||
          cached.mimeType.startsWith('video/') ||
          cached.mimeType.startsWith('audio/')) &&
        cached.mimeType !== 'image/svg+xml'
          ? cached.mimeType
          : 'application/octet-stream';

      const streamed = await streamDiskFileWithRanges(
        req,
        res,
        cached.binPath,
        safeType,
        'public, max-age=31536000, immutable'
      );
      if (!streamed && !res.headersSent) {
        res.status(404).json({ ok: false, reason: 'media_not_found' });
      }
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ ok: false, reason: 'cloud_media_fetch_failed' });
      }
    }
  });

  // High-speed Chunked Upload: Step 2 (Accept both POST and PUT for proxy compatibility)
  const handleChunkUpload: express.RequestHandler = (req, res) => {
    const { sessionId, offset: offsetStr } = req.params;
    if (!/^[a-z0-9-]+$/i.test(String(sessionId || ''))) {
      req.resume();
      res.status(400).json({ ok: false, reason: 'invalid_upload_session' });
      return;
    }
    const uploadToken = String(req.headers['x-upload-token'] || '');
    if (!verifySessionToken(sessionId, uploadToken)) {
      req.resume();
      res.status(403).json({ ok: false, reason: 'invalid_upload_session' });
      return;
    }

    const session = activeUploadSessions.get(sessionId);
    if (!session) {
      req.resume();
      res.status(404).json({ ok: false, reason: 'upload_session_expired' });
      return;
    }

    const offset = Number(offsetStr);
    if (!Number.isInteger(offset) || offset < 0 || offset >= MAX_MEDIA_BYTES) {
      req.resume();
      res.status(400).json({ ok: false, reason: 'invalid_chunk_offset' });
      return;
    }

    const chunks: Buffer[] = [];
    let chunkBytes = 0;
    let aborted = false;

    req.on('data', (buf: Buffer) => {
      if (aborted) return;
      chunkBytes += buf.length;
      if (
        chunkBytes > MAX_CHUNK_BYTES ||
        offset + chunkBytes > MAX_MEDIA_BYTES ||
        session.receivedBytes + chunkBytes > MAX_MEDIA_BYTES
      ) {
        aborted = true;
        req.resume();
        res.status(413).json({ ok: false, reason: 'chunk_too_large' });
        return;
      }
      chunks.push(buf);
    });

    req.on('aborted', () => {
      aborted = true;
    });

    req.on('error', () => {
      if (!aborted && !res.headersSent) {
        aborted = true;
        res.status(500).json({ ok: false, reason: 'chunk_stream_error' });
      }
    });

    req.on('end', () => {
      if (aborted) return;
      const merged = Buffer.concat(chunks, chunkBytes);
      if (
        offset + merged.length > MAX_MEDIA_BYTES ||
        session.receivedBytes + merged.length > MAX_MEDIA_BYTES
      ) {
        res.status(413).json({ ok: false, reason: 'file_too_large' });
        return;
      }
      session.lastActivityAt = Date.now();
      session.fileHandle
        .write(merged, 0, merged.length, offset)
        .then(() => {
          session.receivedBytes = Math.max(session.receivedBytes, offset + merged.length);
          session.lastActivityAt = Date.now();
          res.json({ ok: true, bytes: merged.length });
        })
        .catch(() => {
          if (!res.headersSent) {
            res.status(500).json({ ok: false, reason: 'chunk_write_error' });
          }
        });
    });
  };
  app.post('/api/media/upload/chunk/:sessionId/:offset', handleChunkUpload);
  app.put('/api/media/upload/chunk/:sessionId/:offset', handleChunkUpload);

  // Fast single-request raw binary upload (used for <= 4 MB files; verifies admin & unlock BEFORE reading stream)
  app.post('/api/media/upload', async (req, res) => {
    const rawFileName = String(req.headers['x-file-name'] || 'media');
    const contentType = String(req.headers['content-type'] || '');
    const mediaMeta = resolveUploadMediaMeta(rawFileName, contentType);

    if (
      !req.headers.authorization?.startsWith('Bearer ') ||
      !req.headers['x-admin-unlock-token']
    ) {
      req.resume();
      res.status(req.headers.authorization?.startsWith('Bearer ') ? 403 : 401).json({
        ok: false,
        reason: req.headers.authorization?.startsWith('Bearer ')
          ? 'admin_biometric_or_password_required'
          : 'missing_auth_token',
      });
      return;
    }

    if (!mediaMeta) {
      req.resume();
      res.status(400).json({
        ok: false,
        reason: 'unsupported_media_format',
      });
      return;
    }

    const declaredLength = Number(req.headers['content-length'] || 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_SINGLE_SHOT_UPLOAD_BYTES) {
      req.resume();
      res.status(413).json({ ok: false, reason: 'file_too_large' });
      return;
    }

    // Pause socket consumption until Firebase Admin & Admin Unlock verification completes
    req.pause();
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      req.resume();
      res.status(authCheck.status).json({
        ok: false,
        reason: authCheck.reason,
      });
      return;
    }
    if (
      !authCheck.permissions.manageMedia &&
      !authCheck.permissions.manageProducts &&
      !authCheck.permissions.manageReels
    ) {
      req.resume();
      res.status(403).json({
        ok: false,
        reason: 'insufficient_task_permission',
      });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email
      )
    ) {
      req.resume();
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const bufferedChunks: Buffer[] = [];
    let totalBytes = 0;
    let streamError: string | null = null;
    let settledEarly = false;

    const payloadBytes = await new Promise<number>((resolve) => {
      const cleanup = () => {
        req.off('data', onData);
        req.off('end', onEnd);
        req.off('error', onError);
        req.off('aborted', onAborted);
      };
      const onData = (chunk: Buffer) => {
        if (settledEarly) return;
        totalBytes += chunk.length;
        if (totalBytes > MAX_SINGLE_SHOT_UPLOAD_BYTES) {
          settledEarly = true;
          cleanup();
          req.resume();
          if (!res.headersSent) {
            res.status(413).json({ ok: false, reason: 'file_too_large' });
          }
          resolve(-1);
          return;
        }
        bufferedChunks.push(chunk);
      };
      const onEnd = () => {
        cleanup();
        resolve(totalBytes);
      };
      const onError = () => {
        streamError = 'stream_read_error';
        cleanup();
        resolve(-1);
      };
      const onAborted = () => {
        settledEarly = true;
        cleanup();
        resolve(-1);
      };

      if (req.readableEnded) {
        resolve(0);
        return;
      }
      req.on('data', onData);
      req.on('end', onEnd);
      req.on('error', onError);
      req.on('aborted', onAborted);
      req.resume();
    });

    if (settledEarly || res.headersSent) return;
    if (streamError) {
      res.status(500).json({ ok: false, reason: streamError });
      return;
    }
    if (payloadBytes <= 0) {
      res.status(400).json({ ok: false, reason: 'empty_file' });
      return;
    }

    const fileId = `${Date.now().toString(36)}-${crypto
      .randomBytes(6)
      .toString('hex')}`;
    const storedName = `${mediaMeta.mediaKind}-${fileId}${mediaMeta.ext}`;
    const destPath = path.resolve(uploadsDir, storedName);

    try {
      await fs.promises.writeFile(destPath, Buffer.concat(bufferedChunks, totalBytes));
      if (mediaMeta.mediaKind === 'video') {
        const enhance = req.headers['x-video-enhance'] === '1';
        const outcome = await scheduleOrPrepareVideo(
          destPath,
          mediaMeta.ext,
          storedName,
          totalBytes,
          { enhance }
        );
        if (outcome.ready === false) {
          res.json({
            ok: true,
            processing: true,
            jobId: outcome.jobId,
            statusToken: outcome.statusToken,
            mediaKind: 'video',
          });
          return;
        }
        res.json({
          ok: true,
          url: outcome.url,
          posterDataUrl: outcome.posterDataUrl,
          mediaKind: 'video',
          size: outcome.size,
          sameFile: outcome.sameFile,
          transcoded: outcome.transcoded,
        });
        return;
      }

      res.json({
        ok: true,
        url: `/uploads/${storedName}`,
        mediaKind: mediaMeta.mediaKind,
        size: totalBytes,
      });
    } catch {
      fs.unlink(destPath, () => {});
      if (!res.headersSent) {
        res.status(500).json({ ok: false, reason: 'stream_write_error' });
      }
    }
  });

  // Permission-based Easypaisa Advance Payment Detection (6MB JSON for compressed receipt screenshots)
  const easypaisaTidsFilePath = path.resolve(secureDataDir, 'easypaisa-tids.json');
  const easypaisaDetectRateLimits = new Map<string, { count: number; resetAt: number }>();

  interface RecordedEasypaisaTid {
    tidHash: string;
    amountPkr: number;
    recipientNumber: string;
    firstSeenAt: string;
    verificationSource: string;
  }

  const readRecordedEasypaisaTids = (): RecordedEasypaisaTid[] => {
    try {
      if (!fs.existsSync(easypaisaTidsFilePath)) return [];
      const parsed = JSON.parse(fs.readFileSync(easypaisaTidsFilePath, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const writeRecordedEasypaisaTids = (entries: RecordedEasypaisaTid[]): void => {
    const trimmed = entries.slice(-1000);
    const tmp = `${easypaisaTidsFilePath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, easypaisaTidsFilePath);
    try {
      fs.chmodSync(easypaisaTidsFilePath, 0o600);
    } catch {
      // ignore chmod errors on non-POSIX
    }
  };

  const normalizePkMobileDigitsServer = (raw: string): string => {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('0092') && digits.length >= 13) return `0${digits.slice(4)}`;
    if (digits.startsWith('92') && digits.length >= 12) return `0${digits.slice(2)}`;
    if (digits.startsWith('3') && digits.length === 10) return `0${digits}`;
    return digits;
  };

  const fetchConfiguredEasypaisaNumber = async (): Promise<string> => {
    const fallback = '03261999102';
    if (!firebaseProjectId || !firebaseWebApiKey) return fallback;
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseProjectId
      )}/databases/${encodeURIComponent(
        firebaseDatabaseId
      )}/documents/settings/siteConfig?key=${encodeURIComponent(firebaseWebApiKey)}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!resp.ok) return fallback;
      const docJson = (await resp.json()) as {
        fields?: {
          checkout?: {
            mapValue?: {
              fields?: {
                easypaisaNumber?: { stringValue?: string };
              };
            };
          };
        };
      };
      const configured =
        docJson.fields?.checkout?.mapValue?.fields?.easypaisaNumber?.stringValue;
      const normalized = normalizePkMobileDigitsServer(configured || '');
      return normalized.length >= 10 ? normalized : fallback;
    } catch {
      return fallback;
    }
  };

  app.post(
    '/api/payments/easypaisa/detect',
    express.json({ limit: '6mb' }),
    async (req, res) => {
      const clientIp = getTrustedClientIp(req);
      const now = Date.now();
      if (easypaisaDetectRateLimits.size > 5000) {
        for (const [k, v] of easypaisaDetectRateLimits.entries()) {
          if (v.resetAt <= now) easypaisaDetectRateLimits.delete(k);
        }
      }
      const rateState = easypaisaDetectRateLimits.get(clientIp);
      if (rateState && rateState.resetAt > now) {
        if (rateState.count >= 20) {
          res.status(429).json({
            ok: false,
            reason: 'rate_limited',
            message: 'Too many verification attempts. Please wait a few minutes and try again.',
          });
          return;
        }
        rateState.count += 1;
      } else {
        easypaisaDetectRateLimits.set(clientIp, {
          count: 1,
          resetAt: now + 15 * 60 * 1000,
        });
      }

      const body = (req.body || {}) as {
        permissionGranted?: unknown;
        expectedAmountPkr?: unknown;
        senderMobile?: unknown;
        transactionId?: unknown;
        confirmationText?: unknown;
        receiptBase64?: unknown;
        receiptMimeType?: unknown;
        sourceHint?: unknown;
      };

      if (body.permissionGranted !== true) {
        res.status(400).json({
          ok: false,
          reason: 'customer_permission_required',
          message:
            'Please grant customer permission first to scan and verify your Easypaisa advance payment.',
        });
        return;
      }

      const rawExpectedAmount = Number(body.expectedAmountPkr);
      if (!Number.isFinite(rawExpectedAmount) || rawExpectedAmount <= 0 || rawExpectedAmount > 10_000_000) {
        res.status(400).json({
          ok: false,
          reason: 'invalid_expected_amount',
          message: 'Order amount must be greater than Rs. 0.',
        });
        return;
      }
      const expectedAmountPkr = Math.round(rawExpectedAmount);

      const storeEasypaisaNumber = await fetchConfiguredEasypaisaNumber();
      const rawSender = normalizePkMobileDigitsServer(String(body.senderMobile || ''));
      const rawTidInput = String(body.transactionId || '')
        .replace(/[^a-zA-Z0-9-]/g, '')
        .trim()
        .slice(0, 48);
      const confirmationText = String(body.confirmationText || '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
        .trim()
        .slice(0, 2000);
      const receiptBase64 =
        typeof body.receiptBase64 === 'string'
          ? body.receiptBase64.replace(/\s+/g, '').slice(0, 5_500_000)
          : '';
      const receiptMimeType = String(body.receiptMimeType || 'image/jpeg').trim();
      const allowedImageMimes = new Set([
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/webp',
        'image/gif',
      ]);

      if (!rawTidInput && !confirmationText && !receiptBase64) {
        res.status(400).json({
          ok: false,
          reason: 'missing_payment_proof',
          message:
            'Grant clipboard permission after copying your Easypaisa SMS, upload your transfer receipt screenshot, or enter the Easypaisa TID.',
        });
        return;
      }

      if (receiptBase64 && !allowedImageMimes.has(receiptMimeType.toLowerCase())) {
        res.status(400).json({
          ok: false,
          reason: 'unsupported_receipt_format',
          message: 'Receipt screenshot must be PNG, JPG, or WebP.',
        });
        return;
      }

      let extractedTid = rawTidInput;
      let extractedAmount = 0;
      let extractedRecipient = '';
      let extractedSender = rawSender;
      let extractedStatus = '';
      let isGenuineTransfer = false;
      let verificationSource: 'easypaisa_api' | 'clipboard_sms' | 'receipt_screenshot' | 'manual_tid' =
        receiptBase64
          ? 'receipt_screenshot'
          : body.sourceHint === 'clipboard_sms'
            ? 'clipboard_sms'
            : confirmationText
              ? 'clipboard_sms'
              : 'manual_tid';

      // Step 1: Deterministic Pakistani SMS / receipt regex parser for confirmation text
      if (confirmationText) {
        const tidMatch =
          /(?:TID|Trx\s*ID|Transaction\s*ID|Ref(?:\s*No)?|ID)\s*[:#-]?\s*([A-Z0-9]{6,32})/i.exec(
            confirmationText
          );
        if (tidMatch && !extractedTid) {
          extractedTid = tidMatch[1].trim();
        }
        const amtMatch = /(?:Rs\.?|PKR)\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i.exec(
          confirmationText
        );
        if (amtMatch) {
          extractedAmount = Math.round(Number(amtMatch[1].replace(/,/g, '')) || 0);
        }
        const phoneMatches = confirmationText.match(/(?:\+?92|0)?3\d{2}[\s-]?\d{7}/g) || [];
        for (const candidate of phoneMatches) {
          const norm = normalizePkMobileDigitsServer(candidate);
          if (norm === storeEasypaisaNumber) {
            extractedRecipient = norm;
          } else if (!extractedSender && norm.length === 11) {
            extractedSender = norm;
          }
        }
        if (/sent|transfer|paid|success|completed|received/i.test(confirmationText)) {
          isGenuineTransfer = true;
          extractedStatus = 'Transfer Confirmed';
        }
      }

      // Step 2: Multimodal Gemini extraction for screenshot OR complex SMS text
      const geminiKey = String(process.env.GEMINI_API_KEY || '').trim();
      if (geminiKey && (receiptBase64 || confirmationText)) {
        try {
          const ai = new GoogleGenAI({ apiKey: geminiKey });
          const contents: Array<Record<string, unknown>> = [
            {
              text: [
                'Extract transfer details from this Pakistani mobile wallet / Easypaisa / bank transfer confirmation.',
                `Expected recipient account number: ${storeEasypaisaNumber}.`,
                confirmationText ? `Confirmation text:\n${confirmationText}` : '',
                'Return strict JSON with boolean isTransferReceipt, boolean transferCompleted, string transactionId, number amountPkr, string recipientNumber, string senderNumber, string statusLabel.',
                'Normalize Pakistani mobile numbers if visible (e.g., 03261999102). If any field is absent, return empty string or 0.',
              ]
                .filter(Boolean)
                .join('\n'),
            },
          ];
          if (receiptBase64) {
            contents.push({
              inlineData: {
                mimeType: receiptMimeType,
                data: receiptBase64,
              },
            });
          }

          const parseResp = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: [{ role: 'user', parts: contents as never }],
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  isTransferReceipt: { type: Type.BOOLEAN },
                  transferCompleted: { type: Type.BOOLEAN },
                  transactionId: { type: Type.STRING },
                  amountPkr: { type: Type.NUMBER },
                  recipientNumber: { type: Type.STRING },
                  senderNumber: { type: Type.STRING },
                  statusLabel: { type: Type.STRING },
                },
              },
            },
          });

          const parsedJson = JSON.parse(parseResp.text || '{}') as {
            isTransferReceipt?: boolean;
            transferCompleted?: boolean;
            transactionId?: string;
            amountPkr?: number;
            recipientNumber?: string;
            senderNumber?: string;
            statusLabel?: string;
          };

          if (parsedJson.transactionId && !extractedTid) {
            extractedTid = String(parsedJson.transactionId)
              .replace(/[^a-zA-Z0-9-]/g, '')
              .trim()
              .slice(0, 48);
          }
          if (
            typeof parsedJson.amountPkr === 'number' &&
            Number.isFinite(parsedJson.amountPkr) &&
            parsedJson.amountPkr > 0
          ) {
            extractedAmount = Math.round(parsedJson.amountPkr);
          }
          const parsedRecipient = normalizePkMobileDigitsServer(
            String(parsedJson.recipientNumber || '')
          );
          if (parsedRecipient) {
            extractedRecipient = parsedRecipient;
          }
          const parsedSender = normalizePkMobileDigitsServer(
            String(parsedJson.senderNumber || '')
          );
          if (parsedSender && !extractedSender) {
            extractedSender = parsedSender;
          }
          if (parsedJson.isTransferReceipt && parsedJson.transferCompleted) {
            isGenuineTransfer = true;
          }
          if (parsedJson.statusLabel) {
            extractedStatus = String(parsedJson.statusLabel).trim().slice(0, 60);
          }
        } catch {
          // Fallback cleanly to deterministic extraction if Vision parser has a transient error
        }
      }

      if (!extractedTid || extractedTid.length < 6) {
        res.status(422).json({
          ok: false,
          reason: 'missing_transaction_id',
          message:
            'No valid Easypaisa Transaction ID (TID) was detected. Send the advance amount to ' +
            storeEasypaisaNumber +
            ' and copy the SMS/screenshot with TID.',
        });
        return;
      }

      if (extractedRecipient && extractedRecipient !== storeEasypaisaNumber) {
        res.status(422).json({
          ok: false,
          reason: 'recipient_mismatch',
          message: `Transfer proof points to ${extractedRecipient}, not store Easypaisa ${storeEasypaisaNumber}. Please transfer to ${storeEasypaisaNumber}.`,
        });
        return;
      }

      if (extractedAmount > 0 && extractedAmount < expectedAmountPkr) {
        res.status(422).json({
          ok: false,
          reason: 'amount_shortfall',
          message: `Detected Rs. ${extractedAmount.toLocaleString('en-PK')}, which is less than your order total Rs. ${expectedAmountPkr.toLocaleString('en-PK')}.`,
        });
        return;
      }

      if ((receiptBase64 || confirmationText) && !isGenuineTransfer && extractedAmount === 0) {
        res.status(422).json({
          ok: false,
          reason: 'unrecognized_easypaisa_proof',
          message: `Could not confirm an Easypaisa advance transfer to ${storeEasypaisaNumber} from that screenshot/text.`,
        });
        return;
      }

      const verifiedAmount = extractedAmount > 0 ? extractedAmount : expectedAmountPkr;
      const tidHash = crypto
        .createHash('sha256')
        .update(extractedTid.toUpperCase())
        .digest('hex')
        .slice(0, 32);

      const recorded = readRecordedEasypaisaTids();
      const existing = recorded.find((entry) => entry.tidHash === tidHash);
      if (existing && Math.abs(existing.amountPkr - verifiedAmount) > 5) {
        res.status(409).json({
          ok: false,
          reason: 'tid_already_used_different_amount',
          message: 'This Transaction ID (TID) has already been verified for another order amount.',
        });
        return;
      }
      if (!existing) {
        recorded.push({
          tidHash,
          amountPkr: verifiedAmount,
          recipientNumber: storeEasypaisaNumber,
          firstSeenAt: new Date().toISOString(),
          verificationSource,
        });
        writeRecordedEasypaisaTids(recorded);
      }

      const verificationToken = crypto
        .createHmac('sha256', PAYMENT_HMAC_SECRET)
        .update(`${tidHash}:${verifiedAmount}:${storeEasypaisaNumber}`)
        .digest('hex')
        .slice(0, 16);

      const recipientMatched = extractedRecipient === storeEasypaisaNumber || !extractedRecipient;
      res.json({
        ok: true,
        result: {
          detected: true,
          verified: true,
          transactionId: extractedTid,
          amountPkr: verifiedAmount,
          expectedAmountPkr,
          recipientNumber: storeEasypaisaNumber,
          recipientMatched,
          senderAccount: extractedSender || undefined,
          statusLabel: extractedStatus || 'Easypaisa Advance Detected & Verified',
          verificationSource,
          verificationToken,
          summary: `Easypaisa Rs. ${verifiedAmount.toLocaleString('en-PK')} -> ${storeEasypaisaNumber} (TID: ${extractedTid})`,
        },
      });
    }
  );

  app.use(express.json({ limit: '200kb' }));

  // Chunked upload Step 1: Init session
  app.post('/api/media/upload/init', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (
      !authCheck.permissions.manageMedia &&
      !authCheck.permissions.manageProducts &&
      !authCheck.permissions.manageReels
    ) {
      res.status(403).json({
        ok: false,
        reason: 'insufficient_task_permission',
      });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const now = Date.now();
    for (const [sid, s] of activeUploadSessions.entries()) {
      if (now - s.lastActivityAt > 15 * 60 * 1000) {
        activeUploadSessions.delete(sid);
        void s.fileHandle.close().catch(() => {});
        fs.unlink(s.partPath, () => {});
      }
    }
    if (activeUploadSessions.size >= 20) {
      res.status(429).json({ ok: false, reason: 'too_many_active_uploads' });
      return;
    }

    const body = (req.body || {}) as {
      fileName?: string;
      contentType?: string;
      size?: number;
      enhance?: boolean;
    };
    const fileSize = Number(body.size || 0);
    if (!Number.isFinite(fileSize) || fileSize <= 0) {
      res.status(400).json({ ok: false, reason: 'empty_file' });
      return;
    }
    if (fileSize > MAX_MEDIA_BYTES) {
      res.status(413).json({ ok: false, reason: 'file_too_large' });
      return;
    }

    const mediaMeta = resolveUploadMediaMeta(
      String(body.fileName || 'media'),
      String(body.contentType || '')
    );
    if (!mediaMeta) {
      res.status(400).json({ ok: false, reason: 'unsupported_media_format' });
      return;
    }

    const sessionId = `${Date.now().toString(36)}-${crypto
      .randomBytes(6)
      .toString('hex')}`;
    const storedName = `${mediaMeta.mediaKind}-${sessionId}${mediaMeta.ext}`;
    const partPath = path.resolve(uploadsDir, `.part-${storedName}`);
    const finalPath = path.resolve(uploadsDir, storedName);

    try {
      const fileHandle = await fs.promises.open(partPath, 'w+');
      activeUploadSessions.set(sessionId, {
        sessionId,
        storedName,
        partPath,
        finalPath,
        mediaKind: mediaMeta.mediaKind,
        ext: mediaMeta.ext,
        expectedSize: fileSize,
        receivedBytes: 0,
        enhance: Boolean(body.enhance),
        fileHandle,
        createdAt: Date.now(),
        lastActivityAt: Date.now(),
      });
      res.json({
        ok: true,
        sessionId,
        uploadToken: signSessionToken(sessionId),
      });
    } catch {
      fs.unlink(partPath, () => {});
      res.status(500).json({ ok: false, reason: 'session_init_failed' });
    }
  });

  // Chunked upload Step 3: Assemble & optimize video (non-blocking for heavier transcodes)
  app.post('/api/media/upload/complete/:sessionId', async (req, res) => {
    const { sessionId } = req.params;
    const uploadToken = String(req.headers['x-upload-token'] || '');
    if (!verifySessionToken(sessionId, uploadToken)) {
      res.status(403).json({ ok: false, reason: 'invalid_upload_session' });
      return;
    }

    const session = activeUploadSessions.get(sessionId);
    if (!session) {
      res.status(404).json({ ok: false, reason: 'upload_session_expired' });
      return;
    }
    activeUploadSessions.delete(sessionId);

    try {
      await session.fileHandle.close();
      await fs.promises.rename(session.partPath, session.finalPath);
      const assembledStat = await fs.promises.stat(session.finalPath);
      if (assembledStat.size <= 0) {
        fs.unlink(session.finalPath, () => {});
        res.status(400).json({ ok: false, reason: 'empty_file' });
        return;
      }

      if (session.mediaKind === 'video') {
        const outcome = await scheduleOrPrepareVideo(
          session.finalPath,
          session.ext,
          session.storedName,
          assembledStat.size,
          { enhance: Boolean(session.enhance) }
        );
        if (outcome.ready === false) {
          res.json({
            ok: true,
            processing: true,
            jobId: outcome.jobId,
            statusToken: outcome.statusToken,
            mediaKind: 'video',
          });
          return;
        }
        res.json({
          ok: true,
          url: outcome.url,
          posterDataUrl: outcome.posterDataUrl,
          mediaKind: 'video',
          size: outcome.size,
          sameFile: outcome.sameFile,
          transcoded: outcome.transcoded,
        });
        return;
      }

      res.json({
        ok: true,
        url: `/uploads/${session.storedName}`,
        mediaKind: session.mediaKind,
        size: assembledStat.size,
      });
    } catch {
      fs.unlink(session.partPath, () => {});
      fs.unlink(session.finalPath, () => {});
      res.status(500).json({ ok: false, reason: 'upload_complete_failed' });
    }
  });

  // Poll background video transcode job status (prevents reverse-proxy 30-60s timeout)
  app.get('/api/media/upload/status/:jobId', async (req, res) => {
    const { jobId } = req.params;
    const uploadToken = String(req.headers['x-upload-token'] || '');
    let authorized = verifySessionToken(jobId, uploadToken);
    if (!authorized) {
      const authCheck = await verifyAdminBearerToken(req.headers.authorization);
      authorized =
        authCheck.ok &&
        verifyAdminUnlockToken(
          req.headers['x-admin-unlock-token'],
          authCheck.uid,
          authCheck.email
        );
    }
    if (!authorized) {
      res.status(403).json({ ok: false, reason: 'invalid_upload_session' });
      return;
    }

    const job = videoProcessingJobs.get(jobId);
    if (!job) {
      res.status(404).json({ ok: false, reason: 'upload_session_expired' });
      return;
    }

    if (job.status === 'processing') {
      res.json({
        ok: true,
        status: 'processing',
        progress: job.progress,
        mediaKind: 'video',
      });
      return;
    }

    if (job.status === 'error') {
      res.json({
        ok: false,
        status: 'error',
        reason: job.reason || 'video_processing_failed',
      });
      return;
    }

    res.json({
      ok: true,
      status: 'done',
      url: job.url,
      posterDataUrl: job.posterDataUrl,
      mediaKind: 'video',
      size: job.size,
      sameFile: Boolean(job.sameFile),
      transcoded: Boolean(job.transcoded),
    });
  });

  // Curated loopable Boutique Background Music Library (synthesized stereo WAV cached on disk)
  const audioPresetDir = path.resolve(secureDataDir, 'audio-presets');
  fs.mkdirSync(audioPresetDir, { recursive: true });

  interface AudioPresetMeta {
    id: string;
    title: string;
    artist: string;
    mood: string;
    bpm: number;
    bars: number;
    chords: number[][];
    bassPattern: number[];
    leadNotes: number[];
  }

  const AUDIO_PRESETS: AudioPresetMeta[] = [
    {
      id: 'runway-couture',
      title: 'Runway Couture Beat',
      artist: 'Studio House',
      mood: 'Chic & Energetic',
      bpm: 118,
      bars: 4,
      chords: [
        [220.0, 261.63, 329.63, 392.0],
        [174.61, 220.0, 261.63, 349.23],
        [196.0, 246.94, 293.66, 392.0],
        [164.81, 196.0, 246.94, 329.63],
      ],
      bassPattern: [110, 110, 87.31, 98.0],
      leadNotes: [523.25, 659.25, 587.33, 493.88, 523.25, 783.99, 659.25, 587.33],
    },
    {
      id: 'golden-lofi',
      title: 'Golden Hour Lo-Fi',
      artist: 'Boutique Lounge',
      mood: 'Warm & Relaxed',
      bpm: 88,
      bars: 4,
      chords: [
        [261.63, 329.63, 392.0, 493.88],
        [220.0, 261.63, 329.63, 392.0],
        [174.61, 220.0, 261.63, 329.63],
        [196.0, 246.94, 293.66, 349.23],
      ],
      bassPattern: [130.81, 110.0, 87.31, 98.0],
      leadNotes: [659.25, 587.33, 523.25, 440.0, 523.25, 587.33, 493.88, 392.0],
    },
    {
      id: 'velvet-piano',
      title: 'Velvet Boutique Keys',
      artist: 'Bridal Editorial',
      mood: 'Luxury & Graceful',
      bpm: 92,
      bars: 4,
      chords: [
        [293.66, 349.23, 440.0, 523.25],
        [246.94, 293.66, 392.0, 493.88],
        [261.63, 329.63, 392.0, 493.88],
        [220.0, 261.63, 329.63, 440.0],
      ],
      bassPattern: [146.83, 123.47, 130.81, 110.0],
      leadNotes: [587.33, 659.25, 880.0, 783.99, 659.25, 587.33, 523.25, 659.25],
    },
    {
      id: 'festive-shimmer',
      title: 'Festive Shimmer',
      artist: 'Mehndi & Eid Edit',
      mood: 'Bright & Celebratory',
      bpm: 112,
      bars: 4,
      chords: [
        [261.63, 329.63, 392.0, 523.25],
        [293.66, 369.99, 440.0, 587.33],
        [329.63, 392.0, 493.88, 659.25],
        [293.66, 369.99, 440.0, 523.25],
      ],
      bassPattern: [130.81, 146.83, 164.81, 146.83],
      leadNotes: [783.99, 880.0, 1046.5, 880.0, 783.99, 659.25, 587.33, 659.25],
    },
    {
      id: 'studio-groove',
      title: 'Minimal Studio Bass',
      artist: 'Streetwear Lookbook',
      mood: 'Modern & Bold',
      bpm: 122,
      bars: 4,
      chords: [
        [196.0, 233.08, 293.66, 349.23],
        [174.61, 207.65, 261.63, 311.13],
        [155.56, 196.0, 233.08, 293.66],
        [174.61, 220.0, 261.63, 349.23],
      ],
      bassPattern: [98.0, 87.31, 77.78, 87.31],
      leadNotes: [392.0, 466.16, 587.33, 523.25, 466.16, 392.0, 349.23, 392.0],
    },
    {
      id: 'soft-acoustic',
      title: 'Sunlit Silk & Strings',
      artist: 'Everyday Wear',
      mood: 'Fresh & Breezy',
      bpm: 96,
      bars: 4,
      chords: [
        [220.0, 277.18, 329.63, 440.0],
        [196.0, 246.94, 293.66, 392.0],
        [164.81, 220.0, 261.63, 329.63],
        [146.83, 220.0, 293.66, 349.23],
      ],
      bassPattern: [110.0, 98.0, 82.41, 73.42],
      leadNotes: [440.0, 554.37, 659.25, 587.33, 554.37, 493.88, 440.0, 554.37],
    },
  ];

  const ensurePresetAudioFile = (preset: AudioPresetMeta): string => {
    const filePath = path.resolve(audioPresetDir, `${preset.id}.wav`);
    if (fs.existsSync(filePath) && fs.statSync(filePath).size > 10000) {
      return filePath;
    }

    const sampleRate = 22050;
    const beatSec = 60 / preset.bpm;
    const barSec = beatSec * 4;
    const totalSec = barSec * preset.bars;
    const totalSamples = Math.floor(totalSec * sampleRate);
    const headerSize = 44;
    const numChannels = 2;
    const dataSize = totalSamples * numChannels * 2;
    const buf = Buffer.alloc(headerSize + dataSize);

    buf.write('RIFF', 0);
    buf.writeUInt32LE(36 + dataSize, 4);
    buf.write('WAVE', 8);
    buf.write('fmt ', 12);
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(numChannels, 22);
    buf.writeUInt32LE(sampleRate, 24);
    buf.writeUInt32LE(sampleRate * numChannels * 2, 28);
    buf.writeUInt16LE(numChannels * 2, 32);
    buf.writeUInt16LE(16, 34);
    buf.write('data', 36);
    buf.writeUInt32LE(dataSize, 40);

    for (let i = 0; i < totalSamples; i++) {
      const t = i / sampleRate;
      const barIdx = Math.min(preset.bars - 1, Math.floor(t / barSec));
      const barLocalT = t - barIdx * barSec;
      const beatFrac = (t % beatSec) / beatSec;
      const halfBeatFrac = (t % (beatSec / 2)) / (beatSec / 2);
      const chord = preset.chords[barIdx];
      const bassFreq = preset.bassPattern[barIdx];

      // Warm electric piano / pad chord envelope
      const padEnv =
        Math.min(1, barLocalT / 0.08) * Math.exp(-barLocalT * 0.45);
      let padSample = 0;
      for (const freq of chord) {
        padSample +=
          (Math.sin(2 * Math.PI * freq * t) +
            0.25 * Math.sin(4 * Math.PI * freq * t)) *
          padEnv;
      }
      padSample /= chord.length;

      // Pluck arpeggio note on eighth beats
      const noteSlot = Math.floor(t / (beatSec / 2)) % preset.leadNotes.length;
      const noteFreq = preset.leadNotes[noteSlot];
      const pluckEnv = Math.exp(-halfBeatFrac * 3.8);
      const leadSample =
        (Math.sin(2 * Math.PI * noteFreq * t) +
          0.3 * Math.sin(2 * Math.PI * noteFreq * 2 * t)) *
        pluckEnv;

      // Soft warm sub bass pulse on beats
      const bassEnv = Math.min(1, beatFrac * 20) * Math.exp(-beatFrac * 2.2);
      const bassSample = Math.sin(2 * Math.PI * bassFreq * t) * bassEnv;

      // Subtle kick drum on beat 1 & 3, crisp closed hi-hat on off-beats
      const beatInBar = Math.floor((barLocalT / barSec) * 4);
      const kickEnv =
        beatInBar === 0 || beatInBar === 2
          ? Math.exp(-beatFrac * 18)
          : 0;
      const kickSweep = 55 + 95 * Math.exp(-beatFrac * 28);
      const kickSample = Math.sin(2 * Math.PI * kickSweep * beatFrac) * kickEnv;

      const hihatTrig = Math.exp(-halfBeatFrac * 24) * 0.06;
      const pseudoNoise = Math.sin(i * 12.9898 + 78.233) * Math.cos(i * 3.71);

      // Smooth stereo width + fade edges for click-free seamless looping
      const edgeFade =
        t < 0.04 ? t / 0.04 : t > totalSec - 0.04 ? (totalSec - t) / 0.04 : 1;

      const left =
        (padSample * 0.34 +
          leadSample * 0.24 +
          bassSample * 0.28 +
          kickSample * 0.22 +
          pseudoNoise * hihatTrig) *
        edgeFade;
      const right =
        (padSample * 0.32 +
          leadSample * 0.27 * Math.cos(t * 0.9) +
          bassSample * 0.28 +
          kickSample * 0.22 -
          pseudoNoise * hihatTrig * 0.9) *
        edgeFade;

      const lInt = Math.max(-32767, Math.min(32767, Math.round(Math.tanh(left) * 29000)));
      const rInt = Math.max(-32767, Math.min(32767, Math.round(Math.tanh(right) * 29000)));
      const offset = headerSize + i * 4;
      buf.writeInt16LE(lInt, offset);
      buf.writeInt16LE(rInt, offset + 2);
    }

    const tmpPath = `${filePath}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, buf);
    fs.renameSync(tmpPath, filePath);
    return filePath;
  };

  app.get('/api/media/audio/presets', (_req, res) => {
    res.json({
      ok: true,
      presets: AUDIO_PRESETS.map((p) => ({
        id: p.id,
        title: p.title,
        artist: p.artist,
        mood: p.mood,
        bpm: p.bpm,
        durationSec: Number(((60 / p.bpm) * 4 * p.bars).toFixed(2)),
        url: `/api/media/audio/preset/${encodeURIComponent(p.id)}`,
      })),
    });
  });

  app.get('/api/media/audio/preset/:trackId', (req, res) => {
    const trackId = String(req.params.trackId || '').trim();
    const preset = AUDIO_PRESETS.find((p) => p.id === trackId);
    if (!preset) {
      res.status(404).json({ ok: false, reason: 'preset_not_found' });
      return;
    }
    const wavPath = ensurePresetAudioFile(preset);
    const stat = fs.statSync(wavPath);
    const total = stat.size;
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Access-Control-Allow-Origin', '*');

    const rangeHeader = req.headers.range;
    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
      const [rawStart, rawEnd] = rangeHeader.replace('bytes=', '').split('-');
      const start = rawStart ? Number(rawStart) : 0;
      const end = rawEnd ? Math.min(total - 1, Number(rawEnd)) : total - 1;
      if (Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start <= end && end < total) {
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(wavPath, { start, end }).pipe(res);
        return;
      }
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(wavPath).pipe(res);
  });

  // TikTok-Style Server Video Editor: Trim, Speed, Rotate, Flip, Crop, Filters, Text Overlays & Music Mixer
  app.post('/api/media/video/edit', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (!authCheck.permissions.manageReels && !authCheck.permissions.manageMedia) {
      res.status(403).json({
        ok: false,
        reason: 'insufficient_task_permission',
      });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    let activeTranscodes = 0;
    for (const j of videoProcessingJobs.values()) {
      if (j.status === 'processing') activeTranscodes += 1;
    }
    if (activeTranscodes >= 3) {
      res.status(429).json({
        ok: false,
        reason: 'too_many_video_jobs',
        message: 'Another video export is currently processing. Please wait a moment.',
      });
      return;
    }

    const body = (req.body || {}) as {
      sourceUrl?: unknown;
      trimStart?: unknown;
      trimEnd?: unknown;
      speed?: unknown;
      rotateDeg?: unknown;
      flipH?: unknown;
      flipV?: unknown;
      aspectRatio?: unknown;
      filterPreset?: unknown;
      brightness?: unknown;
      contrast?: unknown;
      saturation?: unknown;
      originalVolume?: unknown;
      musicUrl?: unknown;
      musicVolume?: unknown;
      musicStartOffset?: unknown;
      musicFadeOut?: unknown;
      enhance?: unknown;
      textOverlays?: unknown;
    };

    const rawSourceUrl = String(body.sourceUrl || '').trim();
    if (!rawSourceUrl) {
      res.status(400).json({ ok: false, reason: 'missing_source_video' });
      return;
    }

    const tempPathsToClean: string[] = [];

    const resolveEditableLocalPath = async (rawMediaUrl: string): Promise<string | null> => {
      let pathname = rawMediaUrl;
      let searchParams = new URLSearchParams();
      try {
        const parsed = new URL(rawMediaUrl, 'http://localhost');
        pathname = parsed.pathname;
        searchParams = parsed.searchParams;
      } catch {
        // use raw
      }

      if (pathname.startsWith('/uploads/')) {
        const base = path.basename(pathname);
        if (!base || base.startsWith('.')) return null;
        const resolved = path.resolve(uploadsDir, base);
        if (!resolved.startsWith(uploadsDir + path.sep)) return null;
        if (fs.existsSync(resolved)) return resolved;
        return null;
      }

      if (pathname.startsWith('/api/media/audio/preset/')) {
        const trackId = decodeURIComponent(
          pathname.slice('/api/media/audio/preset/'.length).split('/')[0] || ''
        ).trim();
        const preset = AUDIO_PRESETS.find((p) => p.id === trackId);
        if (!preset) return null;
        return ensurePresetAudioFile(preset);
      }

      const cloudMatch = /^\/api\/media\/c\/([a-zA-Z0-9_-]{1,128})$/.exec(pathname);
      if (cloudMatch) {
        const mediaId = cloudMatch[1];
        const cacheBinPath = path.resolve(uploadsDir, `.cloud-${mediaId}.bin`);
        const cacheTypePath = path.resolve(uploadsDir, `.cloud-${mediaId}.type`);
        let cachedMime = '';
        if (fs.existsSync(cacheTypePath)) {
          try {
            cachedMime = fs.readFileSync(cacheTypePath, 'utf8').trim().toLowerCase();
          } catch {
            cachedMime = '';
          }
        }
        const extForEdit =
          MIME_TO_EXT[cachedMime] ||
          (mediaId.startsWith('aud-') ? '.mp3' : '.mp4');
        const tempEditInPath = path.resolve(
          uploadsDir,
          `.edit-src-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}${extForEdit}`
        );
        if (fs.existsSync(cacheBinPath) && fs.statSync(cacheBinPath).size > 0) {
          await fs.promises.copyFile(cacheBinPath, tempEditInPath);
          tempPathsToClean.push(tempEditInPath);
          return tempEditInPath;
        }
        if (!firebaseProjectId || !firebaseWebApiKey) return null;
        const rawParts = Number(searchParams.get('parts') || 1);
        const totalParts =
          Number.isInteger(rawParts) && rawParts >= 2 && rawParts <= MAX_CLOUD_MEDIA_PARTS
            ? rawParts
            : 1;
        const cached = await ensureCloudMediaCachedOnDisk(mediaId, totalParts);
        if (!cached || !fs.existsSync(cached.binPath)) return null;
        await fs.promises.copyFile(cached.binPath, tempEditInPath);
        tempPathsToClean.push(tempEditInPath);
        return tempEditInPath;
      }

      return null;
    };

    const cleanupTemps = () => {
      for (const p of tempPathsToClean) {
        fs.unlink(p, () => {});
      }
    };

    try {
      const sourcePath = await resolveEditableLocalPath(rawSourceUrl);
      if (!sourcePath) {
        cleanupTemps();
        res.status(404).json({ ok: false, reason: 'source_video_not_found' });
        return;
      }

      const rawMusicUrl = typeof body.musicUrl === 'string' ? body.musicUrl.trim() : '';
      let musicPath: string | null = null;
      if (rawMusicUrl) {
        musicPath = await resolveEditableLocalPath(rawMusicUrl);
      }

      const meta = await probeVideoStreams(sourcePath);
      const totalDuration = meta.durationSec > 0.2 ? meta.durationSec : 60;

      const rawTrimStart = Number(body.trimStart ?? 0);
      const trimStart = Number.isFinite(rawTrimStart)
        ? Math.max(0, Math.min(totalDuration - 0.5, rawTrimStart))
        : 0;
      const rawTrimEnd = Number(body.trimEnd ?? totalDuration);
      const trimEnd = Number.isFinite(rawTrimEnd)
        ? Math.max(trimStart + 0.5, Math.min(totalDuration, rawTrimEnd))
        : totalDuration;
      const trimmedDuration = Math.max(0.5, trimEnd - trimStart);

      const allowedSpeeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
      const rawSpeed = Number(body.speed ?? 1);
      const speed = allowedSpeeds.includes(rawSpeed) ? rawSpeed : 1;
      const finalDuration = Math.max(0.4, trimmedDuration / speed);

      const rotateDeg = [0, 90, 180, 270].includes(Number(body.rotateDeg))
        ? (Number(body.rotateDeg) as 0 | 90 | 180 | 270)
        : 0;
      const flipH = body.flipH === true;
      const flipV = body.flipV === true;

      const aspectRatio = ['original', '9:16', '4:5', '1:1', '16:9'].includes(
        String(body.aspectRatio || 'original')
      )
        ? String(body.aspectRatio)
        : 'original';

      const filterPreset = [
        'original',
        'warm-gold',
        'vibrant',
        'noir',
        'crisp',
        'vintage',
        'pastel',
      ].includes(String(body.filterPreset || 'original'))
        ? String(body.filterPreset)
        : 'original';

      const userBrightness = Math.max(-0.3, Math.min(0.3, Number(body.brightness ?? 0) || 0));
      const userContrast = Math.max(0.7, Math.min(1.5, Number(body.contrast ?? 1) || 1));
      const userSaturation = Math.max(0, Math.min(2, Number(body.saturation ?? 1) || 1));

      const originalVolume = Math.max(
        0,
        Math.min(1.5, Number.isFinite(Number(body.originalVolume)) ? Number(body.originalVolume) : 1)
      );
      const musicVolume = Math.max(
        0,
        Math.min(1.5, Number.isFinite(Number(body.musicVolume)) ? Number(body.musicVolume) : 0.7)
      );
      const musicStartOffset = Math.max(
        0,
        Math.min(300, Number(body.musicStartOffset ?? 0) || 0)
      );
      const musicFadeOut = body.musicFadeOut !== false;

      interface RawOverlayInput {
        text?: unknown;
        style?: unknown;
        color?: unknown;
        size?: unknown;
        xPct?: unknown;
        yPct?: unknown;
        startSec?: unknown;
        endSec?: unknown;
      }

      const rawOverlays = Array.isArray(body.textOverlays)
        ? (body.textOverlays as RawOverlayInput[]).slice(0, 12)
        : [];

      // Build FFmpeg video filter graph
      const vFilters: string[] = [];

      if (rotateDeg === 90) vFilters.push('transpose=1');
      else if (rotateDeg === 180) vFilters.push('transpose=1,transpose=1');
      else if (rotateDeg === 270) vFilters.push('transpose=2');

      if (flipH) vFilters.push('hflip');
      if (flipV) vFilters.push('vflip');

      if (aspectRatio === '9:16') {
        vFilters.push("crop='min(iw,ih*9/16)':'min(ih,iw*16/9)':'(iw-ow)/2':'(ih-oh)/2'");
      } else if (aspectRatio === '4:5') {
        vFilters.push("crop='min(iw,ih*4/5)':'min(ih,iw*5/4)':'(iw-ow)/2':'(ih-oh)/2'");
      } else if (aspectRatio === '1:1') {
        vFilters.push("crop='min(iw,ih)':'min(iw,ih)':'(iw-ow)/2':'(ih-oh)/2'");
      } else if (aspectRatio === '16:9') {
        vFilters.push("crop='min(iw,ih*16/9)':'min(ih,iw*9/16)':'(iw-ow)/2':'(ih-oh)/2'");
      }

      const enhance = body.enhance === true;
      const isRotated90or270 = rotateDeg === 90 || rotateDeg === 270;
      const effW = isRotated90or270 ? meta.height : meta.width;
      const effH = isRotated90or270 ? meta.width : meta.height;
      const isOutputLandscape =
        aspectRatio === '16:9' || (aspectRatio === 'original' && effW > effH);
      const maxEditWidth = isOutputLandscape ? 1280 : 720;

      // Normalize resolution (crisp HD for mobile Reels, even dimensions guaranteed)
      vFilters.push(`scale='trunc(min(${maxEditWidth},iw)/2)*2':-2`);

      if (enhance) {
        vFilters.push('unsharp=5:5:0.42:5:5:0.0');
      }

      // Color grading preset + adjustments
      let presetB = 0;
      let presetC = 1;
      let presetS = 1;
      let extraColorFilter = '';
      if (filterPreset === 'warm-gold') {
        presetB = 0.03;
        presetC = 1.08;
        presetS = 1.22;
        extraColorFilter = 'colorbalance=rs=0.06:gs=0.03:bs=-0.06';
      } else if (filterPreset === 'vibrant') {
        presetB = 0.02;
        presetC = 1.15;
        presetS = 1.35;
      } else if (filterPreset === 'noir') {
        presetB = 0;
        presetC = 1.22;
        presetS = 0;
      } else if (filterPreset === 'crisp') {
        presetB = 0.05;
        presetC = 1.12;
        presetS = 1.08;
      } else if (filterPreset === 'vintage') {
        presetB = 0.02;
        presetC = 0.92;
        presetS = 0.82;
        extraColorFilter = 'colorbalance=rs=0.07:gs=0.02:bs=-0.05';
      } else if (filterPreset === 'pastel') {
        presetB = 0.06;
        presetC = 0.88;
        presetS = 0.85;
      }

      const finalB = Math.max(-0.5, Math.min(0.5, presetB + userBrightness));
      const finalC = Math.max(0.5, Math.min(2.0, presetC * userContrast));
      const finalS =
        filterPreset === 'noir'
          ? 0
          : Math.max(0, Math.min(3.0, presetS * userSaturation));

      if (
        Math.abs(finalB) > 0.005 ||
        Math.abs(finalC - 1) > 0.01 ||
        Math.abs(finalS - 1) > 0.01
      ) {
        vFilters.push(
          `eq=brightness=${finalB.toFixed(3)}:contrast=${finalC.toFixed(3)}:saturation=${finalS.toFixed(3)}`
        );
      }
      if (extraColorFilter) {
        vFilters.push(extraColorFilter);
      }

      if (speed !== 1) {
        vFilters.push(`setpts=PTS/${speed}`);
      }

      const cleanDrawText = (raw: string): string => {
        return raw
          .replace(/✨/g, '★')
          .replace(/🔥/g, '★')
          .replace(/💛|❤️|💖|💕|💗/g, '♥')
          .replace(/🛍️|💍|📦/g, '✦')
          .replace(/[\u{1F000}-\u{1FFFF}\u{FE0F}]/gu, '')
          .trim()
          .slice(0, 120);
      };

      const sanitizeHexColor = (rawColor: unknown, fallback = '#FFFFFF'): string => {
        const s = String(rawColor || '').trim();
        return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
      };

      const editStamp = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
      const fontSans = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf';
      const fontSerif = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf';

      rawOverlays.forEach((ov, idx) => {
        const cleaned = cleanDrawText(String(ov.text || ''));
        if (!cleaned) return;
        const txtPath = path.resolve(uploadsDir, `.txt-${editStamp}-${idx}.txt`);
        fs.writeFileSync(txtPath, cleaned, 'utf8');
        tempPathsToClean.push(txtPath);

        const style = String(ov.style || 'classic');
        const sizeKey = String(ov.size || 'md');
        const fontSize = sizeKey === 'lg' ? 38 : sizeKey === 'sm' ? 22 : 30;
        const xPct = Math.max(0.1, Math.min(0.9, Number(ov.xPct ?? 0.5) || 0.5));
        const yPct = Math.max(0.1, Math.min(0.9, Number(ov.yPct ?? 0.5) || 0.5));
        const startSec = Math.max(0, Math.min(finalDuration - 0.1, Number(ov.startSec ?? 0) || 0));
        const endSec = Math.max(
          startSec + 0.1,
          Math.min(finalDuration, Number(ov.endSec ?? finalDuration) || finalDuration)
        );
        const fontColor = sanitizeHexColor(
          ov.color,
          style === 'box' ? '#141413' : style === 'gold' ? '#FDE68A' : '#FFFFFF'
        );
        const fontFile = style === 'gold' ? fontSerif : fontSans;

        let boxArgs = 'shadowcolor=black@0.85:shadowx=2:shadowy=2';
        if (style === 'pill') {
          boxArgs = 'box=1:boxcolor=black@0.72:boxborderw=14';
        } else if (style === 'box') {
          boxArgs = 'box=1:boxcolor=white@0.92:boxborderw=12';
        }

        const escapedPath = txtPath.replace(/\\/g, '/').replace(/:/g, '\\:');
        vFilters.push(
          `drawtext=fontfile='${fontFile}':textfile='${escapedPath}':fontcolor=${fontColor}:fontsize=${fontSize}:${boxArgs}:x='max(12,min(w-tw-12,w*${xPct.toFixed(
            3
          )}-tw/2))':y='max(12,min(h-th-12,h*${yPct.toFixed(
            3
          )}-th/2))':enable='between(t,${startSec.toFixed(2)},${endSec.toFixed(2)})'`
        );
      });

      vFilters.push('format=yuv420p');

      const outStoredName = `video-edit-${editStamp}.mp4`;
      const tempOutPath = path.resolve(uploadsDir, `.fast-${outStoredName}`);
      const finalOutPath = path.resolve(uploadsDir, outStoredName);

      // Build audio filter graph
      const keepOrigAudio = meta.hasAudio && originalVolume > 0.01;
      const useMusic = Boolean(musicPath) && musicVolume > 0.01;
      const fadeStart = Math.max(0, finalDuration - 0.85);
      const fadeFilter =
        musicFadeOut && finalDuration > 1.5
          ? `,afade=t=out:st=${fadeStart.toFixed(2)}:d=0.8`
          : '';

      const filterParts: string[] = [`[0:v]${vFilters.join(',')}[vout]`];
      let hasAudioOutput = false;

      const loudnormFilter = enhance ? ',loudnorm=I=-14:TP=-1.5:LRA=11' : '';

      if (keepOrigAudio && useMusic) {
        filterParts.push(
          `[0:a]atempo=${speed},volume=${originalVolume.toFixed(2)},aresample=44100[orig_a]`
        );
        filterParts.push(
          `[1:a]atrim=duration=${finalDuration.toFixed(2)},asetpts=PTS-STARTPTS,volume=${musicVolume.toFixed(
            2
          )},aresample=44100[bg_a]`
        );
        filterParts.push(
          `[orig_a][bg_a]amix=inputs=2:duration=first:dropout_transition=0${fadeFilter}${loudnormFilter}[aout]`
        );
        hasAudioOutput = true;
      } else if (useMusic) {
        filterParts.push(
          `[1:a]atrim=duration=${finalDuration.toFixed(2)},asetpts=PTS-STARTPTS,volume=${musicVolume.toFixed(
            2
          )},aresample=44100${fadeFilter}${loudnormFilter}[aout]`
        );
        hasAudioOutput = true;
      } else if (keepOrigAudio) {
        filterParts.push(
          `[0:a]atempo=${speed},volume=${originalVolume.toFixed(2)},aresample=44100${fadeFilter}${loudnormFilter}[aout]`
        );
        hasAudioOutput = true;
      }

      const ffArgs: string[] = [
        '-y',
        '-threads',
        '0',
        '-ss',
        trimStart.toFixed(3),
        '-t',
        trimmedDuration.toFixed(3),
        '-i',
        sourcePath,
      ];

      if (useMusic && musicPath) {
        ffArgs.push(
          '-stream_loop',
          '-1',
          '-ss',
          musicStartOffset.toFixed(2),
          '-i',
          musicPath
        );
      }

      ffArgs.push(
        '-filter_complex',
        filterParts.join(';'),
        '-map',
        '[vout]'
      );

      const editAudioKbps = finalDuration > 600 ? 64 : finalDuration > 120 ? 96 : 128;
      const editMaxVideoKbps = computeCloudTargetVideoBitrateKbps(
        finalDuration,
        hasAudioOutput ? editAudioKbps : 0
      );
      let isHeavyEditSource = false;
      try {
        isHeavyEditSource = fs.statSync(sourcePath).size > 200 * 1024 * 1024;
      } catch {
        isHeavyEditSource = false;
      }

      if (hasAudioOutput) {
        ffArgs.push('-map', '[aout]', '-c:a', 'aac', '-ar', '44100', '-b:a', `${editAudioKbps}k`);
      } else {
        ffArgs.push('-an');
      }

      ffArgs.push(
        '-c:v',
        'libx264',
        '-preset',
        isHeavyEditSource ? 'superfast' : 'veryfast',
        '-profile:v',
        'main',
        '-level',
        '4.0',
        ...(meta.fps > 30.5 ? ['-r', '30'] : []),
        '-crf',
        isHeavyEditSource ? '23' : '22',
        '-maxrate',
        `${editMaxVideoKbps}k`,
        '-bufsize',
        `${editMaxVideoKbps * 2}k`,
        '-g',
        '60',
        '-movflags',
        '+faststart',
        tempOutPath
      );

      const jobId = `vjob-${Date.now().toString(36)}-${crypto
        .randomBytes(6)
        .toString('hex')}`;
      const statusToken = signSessionToken(jobId);

      const job: VideoProcessingJob = {
        jobId,
        status: 'processing',
        progress: 8,
        mediaKind: 'video',
        sameFile: false,
        transcoded: true,
        startedAt: Date.now(),
      };
      videoProcessingJobs.set(jobId, job);

      let lastEditRealProgressAt = 0;
      const progressTicker = setInterval(() => {
        const active = videoProcessingJobs.get(jobId);
        if (!active || active.status !== 'processing') {
          clearInterval(progressTicker);
          return;
        }
        if (Date.now() - lastEditRealProgressAt > 2500 && active.progress < 94) {
          active.progress = Math.min(94, active.progress + 2);
        }
      }, 900);
      progressTicker.unref();

      void (async () => {
        try {
          await runFfmpegWithProgress(ffArgs, 600000, finalDuration, (pct) => {
            lastEditRealProgressAt = Date.now();
            job.progress = Math.max(job.progress, pct);
          });
          if (fs.existsSync(tempOutPath) && fs.statSync(tempOutPath).size > 0) {
            const outStat = fs.statSync(tempOutPath);
            fs.renameSync(tempOutPath, finalOutPath);
            const posterDataUrl = await extractVideoPosterDataUrl(finalOutPath);
            job.status = 'done';
            job.progress = 100;
            job.url = `/uploads/${outStoredName}`;
            job.posterDataUrl = posterDataUrl;
            job.size = outStat.size;
            job.sameFile = false;
            job.transcoded = true;
            job.finishedAt = Date.now();
          } else {
            fs.unlink(tempOutPath, () => {});
            job.status = 'error';
            job.reason = 'video_processing_failed';
            job.finishedAt = Date.now();
          }
        } catch {
          fs.unlink(tempOutPath, () => {});
          job.status = 'error';
          job.reason = 'video_processing_failed';
          job.finishedAt = Date.now();
        } finally {
          clearInterval(progressTicker);
          cleanupTemps();
        }
      })();

      res.json({
        ok: true,
        processing: true,
        jobId,
        statusToken,
        mediaKind: 'video',
      });
    } catch {
      cleanupTemps();
      res.status(500).json({ ok: false, reason: 'video_edit_failed' });
    }
  });

  // Extract clean MP3 audio from an uploaded video clip (e.g. saved TikTok Favorites video)
  app.post('/api/media/audio/extract', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (!authCheck.permissions.manageReels && !authCheck.permissions.manageMedia) {
      res.status(403).json({
        ok: false,
        reason: 'insufficient_task_permission',
      });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const body = (req.body || {}) as { sourceUrl?: unknown };
    const rawSource = String(body.sourceUrl || '').trim();
    if (!rawSource.startsWith('/uploads/')) {
      res.status(400).json({ ok: false, reason: 'invalid_source_video' });
      return;
    }

    const base = path.basename(rawSource.split('?')[0]);
    const sourcePath = path.resolve(uploadsDir, base);
    if (!sourcePath.startsWith(uploadsDir + path.sep) || !fs.existsSync(sourcePath)) {
      res.status(404).json({ ok: false, reason: 'source_video_not_found' });
      return;
    }

    try {
      const meta = await probeVideoStreams(sourcePath);
      if (!meta.hasAudio) {
        res.status(400).json({ ok: false, reason: 'video_has_no_audio' });
        return;
      }

      const outName = `audio-ext-${Date.now().toString(36)}-${crypto
        .randomBytes(4)
        .toString('hex')}.mp3`;
      const outPath = path.resolve(uploadsDir, outName);

      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          sourcePath,
          '-t',
          '300',
          '-vn',
          '-acodec',
          'libmp3lame',
          '-ab',
          '128k',
          '-ar',
          '44100',
          '-ac',
          '2',
          outPath,
        ],
        { timeout: 90000, maxBuffer: 2 * 1024 * 1024 }
      );

      if (!fs.existsSync(outPath) || fs.statSync(outPath).size === 0) {
        fs.unlink(outPath, () => {});
        res.status(500).json({ ok: false, reason: 'audio_extraction_failed' });
        return;
      }

      const outMeta = await probeVideoStreams(outPath);
      res.json({
        ok: true,
        audioUrl: `/uploads/${outName}`,
        durationSec: outMeta.durationSec > 0 ? Number(outMeta.durationSec.toFixed(1)) : undefined,
      });
    } catch {
      res.status(500).json({ ok: false, reason: 'audio_extraction_failed' });
    }
  });

  // SSRF-safe external URL validators & TikTok Audio / OAuth Helpers
  const TIKTOK_PAGE_DOMAINS = [
    'tiktok.com',
    'vt.tiktok.com',
    'vm.tiktok.com',
    'm.tiktok.com',
  ];
  const TIKTOK_MEDIA_CDN_DOMAINS = [
    'tiktok.com',
    'tiktokcdn.com',
    'tiktokcdn-us.com',
    'tiktokcdn-eu.com',
    'tiktokv.com',
    'muscdn.com',
    'byteoversea.com',
    'akamaized.net',
    'ibytedtos.com',
  ];

  const isPrivateOrReservedIp = (ip: string): boolean => {
    const clean = ip.trim().toLowerCase();
    if (!clean) return true;
    if (clean.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(clean.slice(7));
    }
    const v4 = net.isIPv4(clean);
    if (v4) {
      const parts = clean.split('.').map(Number);
      if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a >= 224) return true;
      return false;
    }
    if (net.isIPv6(clean)) {
      if (clean === '::1' || clean === '::') return true;
      if (clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
        return true;
      }
      return false;
    }
    return true;
  };

  const validateSafeDomainAndIp = async (
    rawUrl: string,
    allowedDomains: string[]
  ): Promise<URL> => {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed || trimmed.length > 1500) {
      throw new Error('invalid_url');
    }
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('invalid_url_scheme');
    }
    if (parsed.username || parsed.password) {
      throw new Error('invalid_url_credentials');
    }
    const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
    if (!host || net.isIP(host) !== 0 || host === 'localhost' || host.endsWith('.local')) {
      throw new Error('disallowed_host');
    }
    const domainAllowed = allowedDomains.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
    if (!domainAllowed) {
      throw new Error('disallowed_domain');
    }
    const resolved = await dns.lookup(host, { all: true });
    if (!resolved || resolved.length === 0) {
      throw new Error('dns_failed');
    }
    for (const entry of resolved) {
      if (isPrivateOrReservedIp(entry.address)) {
        throw new Error('blocked_private_ip');
      }
    }
    return parsed;
  };

  const safeAllowedFetch = async (
    rawUrl: string,
    allowedDomains: string[],
    headers: Record<string, string>,
    timeoutMs = 15000
  ): Promise<{ resp: Response; finalUrl: string }> => {
    let currentUrl = rawUrl;
    for (let hop = 0; hop < 5; hop++) {
      const safeParsed = await validateSafeDomainAndIp(currentUrl, allowedDomains);
      const resp = await fetch(safeParsed.toString(), {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get('location');
        if (!location) {
          return { resp, finalUrl: safeParsed.toString() };
        }
        currentUrl = new URL(location, safeParsed).toString();
        continue;
      }
      return { resp, finalUrl: safeParsed.toString() };
    }
    throw new Error('too_many_redirects');
  };

  // Cookie & HMAC helpers for TikTok Login Kit OAuth sessions
  const parseCookiesHeader = (header?: string): Record<string, string> => {
    const out: Record<string, string> = {};
    if (!header) return out;
    for (const part of header.split(';')) {
      const eq = part.indexOf('=');
      if (eq <= 0) continue;
      const key = part.slice(0, eq).trim();
      const val = part.slice(eq + 1).trim();
      if (key) {
        try {
          out[key] = decodeURIComponent(val);
        } catch {
          out[key] = val;
        }
      }
    }
    return out;
  };

  const signTikTokCookie = (sessionId: string): string => {
    const sig = crypto
      .createHmac('sha256', TIKTOK_SESSION_SECRET)
      .update(sessionId)
      .digest('base64url');
    return `${sessionId}.${sig}`;
  };

  const verifyTikTokCookie = (rawCookie?: string): string | null => {
    if (!rawCookie) return null;
    const parts = rawCookie.split('.');
    if (parts.length !== 2) return null;
    const [sessionId, sig] = parts;
    if (!sessionId || !sig) return null;
    const expected = crypto
      .createHmac('sha256', TIKTOK_SESSION_SECRET)
      .update(sessionId)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    return sessionId;
  };

  const getTikTokRedirectUri = (req: express.Request): string => {
    const envAppUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (envAppUrl) {
      return `${envAppUrl}/api/tiktok/auth/callback`;
    }
    const validatedOrigin = resolveValidatedRequestOrigin(req);
    if (validatedOrigin) {
      return `${validatedOrigin}/api/tiktok/auth/callback`;
    }
    return `http://localhost:${PORT}/api/tiktok/auth/callback`;
  };

  // Import Song / Sound metadata & audio directly from a TikTok video or sound link
  app.post('/api/tiktok/import-sound', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (!authCheck.permissions.manageReels) {
      res.status(403).json({
        ok: false,
        reason: 'insufficient_task_permission',
      });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const rawInputUrl = String((req.body as { url?: unknown })?.url || '').trim();
    if (!rawInputUrl) {
      res.status(400).json({ ok: false, reason: 'missing_tiktok_url' });
      return;
    }

    try {
      await validateSafeDomainAndIp(rawInputUrl, TIKTOK_PAGE_DOMAINS);
    } catch {
      res.status(400).json({
        ok: false,
        reason: 'invalid_tiktok_url',
      });
      return;
    }

    let canonicalUrl = rawInputUrl;
    let title = 'TikTok Favorite Sound';
    let artist = 'TikTok Creator';
    let coverUrl: string | undefined;
    let durationSec: number | undefined;
    let candidateStreamUrls: string[] = [];

    const browserHeaders = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    };

    let setCookies: string[] = [];

    try {
      const { resp: pageResp, finalUrl } = await safeAllowedFetch(
        rawInputUrl,
        TIKTOK_PAGE_DOMAINS,
        browserHeaders,
        14000
      );
      canonicalUrl = finalUrl;

      const rawSetCookie = pageResp.headers.get('set-cookie');
      if (rawSetCookie) {
        setCookies = [rawSetCookie.split(';')[0]];
      }

      if (pageResp.ok) {
        const html = await pageResp.text();
        const universalMatch =
          /<script[^>]+id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/i.exec(
            html
          );
        const sigiMatch =
          /<script[^>]+id="SIGI_STATE"[^>]*>([\s\S]*?)<\/script>/i.exec(html);

        const tryCollectFromObj = (root: unknown) => {
          const stack: unknown[] = [root];
          let steps = 0;
          while (stack.length > 0 && steps < 4000) {
            steps += 1;
            const cur = stack.pop();
            if (!cur || typeof cur !== 'object') continue;
            if (Array.isArray(cur)) {
              for (const item of cur) stack.push(item);
              continue;
            }
            const rec = cur as Record<string, unknown>;
            if (rec.music && typeof rec.music === 'object') {
              const m = rec.music as Record<string, unknown>;
              if (typeof m.title === 'string' && m.title.trim()) {
                title = m.title.trim().slice(0, 140);
              }
              if (typeof m.authorName === 'string' && m.authorName.trim()) {
                artist = m.authorName.trim().slice(0, 120);
              }
              if (typeof m.coverLarge === 'string' && m.coverLarge.startsWith('https://')) {
                coverUrl = m.coverLarge;
              } else if (typeof m.coverMedium === 'string' && m.coverMedium.startsWith('https://')) {
                coverUrl = m.coverMedium;
              }
              if (typeof m.duration === 'number' && m.duration > 0) {
                durationSec = m.duration;
              }
              if (typeof m.playUrl === 'string' && m.playUrl.startsWith('http')) {
                candidateStreamUrls.push(m.playUrl);
              }
            }
            if (rec.musicInfo && typeof rec.musicInfo === 'object') {
              const mi = rec.musicInfo as Record<string, unknown>;
              if (mi.music && typeof mi.music === 'object') {
                stack.push({ music: mi.music });
              }
            }
            if (rec.video && typeof rec.video === 'object') {
              const v = rec.video as Record<string, unknown>;
              if (typeof v.playAddr === 'string' && v.playAddr.startsWith('http')) {
                candidateStreamUrls.push(v.playAddr);
              }
              if (typeof v.downloadAddr === 'string' && v.downloadAddr.startsWith('http')) {
                candidateStreamUrls.push(v.downloadAddr);
              }
            }
            for (const val of Object.values(rec)) {
              if (val && typeof val === 'object') stack.push(val);
            }
          }
        };

        for (const rawJson of [universalMatch?.[1], sigiMatch?.[1]]) {
          if (!rawJson) continue;
          try {
            tryCollectFromObj(JSON.parse(rawJson));
          } catch {
            // ignore partial JSON parse error
          }
        }
      }
    } catch {
      // Ignore HTML parse failure and fall back to oEmbed metadata below
    }

    // Also query official public TikTok oEmbed for guaranteed title/author/thumbnail
    try {
      const oembedEndpoint = `https://www.tiktok.com/oembed?url=${encodeURIComponent(canonicalUrl)}`;
      const oeResp = await fetch(oembedEndpoint, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      if (oeResp.ok) {
        const oe = (await oeResp.json().catch(() => ({}))) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (title === 'TikTok Favorite Sound' && oe.title?.trim()) {
          title = oe.title.trim().slice(0, 140);
        }
        if (artist === 'TikTok Creator' && oe.author_name?.trim()) {
          artist = oe.author_name.trim().slice(0, 120);
        }
        if (!coverUrl && oe.thumbnail_url?.startsWith('https://')) {
          coverUrl = oe.thumbnail_url;
        }
      }
    } catch {
      // oEmbed optional
    }

    // Attempt safe CDN download & FFmpeg MP3 normalization if a stream URL was extracted
    const seenStreams = new Set<string>();
    const uniqueStreams = candidateStreamUrls.filter((u) => {
      if (!u || seenStreams.has(u)) return false;
      seenStreams.add(u);
      return true;
    });

    for (const streamUrl of uniqueStreams.slice(0, 4)) {
      const tempRawPath = path.resolve(
        uploadsDir,
        `.tk-dl-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.bin`
      );
      const outName = `audio-tk-${Date.now().toString(36)}-${crypto
        .randomBytes(4)
        .toString('hex')}.mp3`;
      const outPath = path.resolve(uploadsDir, outName);

      try {
        const { resp: mediaResp } = await safeAllowedFetch(
          streamUrl,
          TIKTOK_MEDIA_CDN_DOMAINS,
          {
            ...browserHeaders,
            Referer: 'https://www.tiktok.com/',
            ...(setCookies.length > 0 ? { Cookie: setCookies.join('; ') } : {}),
          },
          18000
        );
        if (!mediaResp.ok || !mediaResp.body) continue;

        const ctype = (mediaResp.headers.get('content-type') || '').toLowerCase();
        if (ctype.includes('text/html')) continue;

        const arrayBuf = await mediaResp.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        if (buf.length < 1024 || buf.length > 25 * 1024 * 1024) continue;

        await fs.promises.writeFile(tempRawPath, buf);

        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-i',
            tempRawPath,
            '-t',
            '300',
            '-vn',
            '-acodec',
            'libmp3lame',
            '-ab',
            '128k',
            '-ar',
            '44100',
            '-ac',
            '2',
            outPath,
          ],
          { timeout: 60000, maxBuffer: 2 * 1024 * 1024 }
        );

        if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1000) {
          const outMeta = await probeVideoStreams(outPath);
          res.json({
            ok: true,
            extracted: true,
            audioUrl: `/uploads/${outName}`,
            title,
            artist,
            coverUrl,
            durationSec:
              outMeta.durationSec > 0
                ? Number(outMeta.durationSec.toFixed(1))
                : durationSec,
            sourceUrl: canonicalUrl,
          });
          return;
        }
      } catch {
        fs.unlink(outPath, () => {});
      } finally {
        fs.unlink(tempRawPath, () => {});
      }
    }

    res.json({
      ok: true,
      extracted: false,
      title,
      artist,
      coverUrl,
      durationSec,
      sourceUrl: canonicalUrl,
      reason: 'tiktok_protected_audio',
    });
  });

  // TikTok Login Kit OAuth Status
  app.get('/api/tiktok/status', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (!authCheck.permissions.manageReels) {
      res.status(403).json({
        ok: false,
        reason: 'insufficient_task_permission',
      });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const configured = Boolean(
      String(process.env.TIKTOK_CLIENT_KEY || '').trim() &&
        String(process.env.TIKTOK_CLIENT_SECRET || '').trim()
    );
    const cookies = parseCookiesHeader(req.headers.cookie);
    const sid = verifyTikTokCookie(cookies.fgold_tiktok_session);
    const session = sid ? tiktokOAuthSessions.get(sid) : undefined;
    const isOwnerSession = Boolean(session && session.adminUid === authCheck.uid);

    res.json({
      ok: true,
      configured,
      connected: isOwnerSession,
      redirectUri: getTikTokRedirectUri(req),
      profile:
        isOwnerSession && session
          ? {
              openId: session.openId,
              displayName: session.displayName,
              avatarUrl: session.avatarUrl,
            }
          : null,
    });
  });

  // TikTok Login Kit OAuth Authorization URL Generator
  app.get('/api/tiktok/auth/url', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (!authCheck.permissions.manageReels) {
      res.status(403).json({
        ok: false,
        reason: 'insufficient_task_permission',
      });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const clientKey = String(process.env.TIKTOK_CLIENT_KEY || '').trim();
    const clientSecret = String(process.env.TIKTOK_CLIENT_SECRET || '').trim();
    if (!clientKey || !clientSecret) {
      res.status(400).json({
        ok: false,
        reason: 'tiktok_oauth_not_configured',
        redirectUri: getTikTokRedirectUri(req),
      });
      return;
    }

    const state = crypto.randomBytes(24).toString('base64url');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');
    const redirectUri = getTikTokRedirectUri(req);

    pendingTikTokOAuthStates.set(state, {
      state,
      adminUid: authCheck.uid,
      codeVerifier,
      redirectUri,
      expiresAt: Date.now() + 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_key: clientKey,
      scope: 'user.info.basic,video.list',
      response_type: 'code',
      redirect_uri: redirectUri,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    res.json({
      ok: true,
      url: `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`,
    });
  });

  // TikTok Login Kit OAuth Callback (supports trailing slash)
  app.get(['/api/tiktok/auth/callback', '/api/tiktok/auth/callback/'], async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const pending = state ? pendingTikTokOAuthStates.get(state) : undefined;
    if (state) pendingTikTokOAuthStates.delete(state);

    const renderPopupPage = (success: boolean, message: string) => {
      const eventType = success ? 'TIKTOK_OAUTH_SUCCESS' : 'TIKTOK_OAUTH_ERROR';
      const escapedMsg = String(message || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
      const targetOrigin = resolveValidatedRequestOrigin(req) || '';
      res
        .status(success ? 200 : 400)
        .type('text/html')
        .send(`<!DOCTYPE html>
<html>
  <head><meta charset="utf-8" /><title>TikTok Account Connection</title></head>
  <body style="font-family:sans-serif;padding:24px;text-align:center;background:#111;color:#fff;">
    <p>${escapedMsg}</p>
    <script>
      if (window.opener) {
        window.opener.postMessage({ type: '${eventType}' }, ${JSON.stringify(targetOrigin)} || window.location.origin);
        setTimeout(function() { window.close(); }, 350);
      } else {
        window.location.href = '/';
      }
    </script>
  </body>
</html>`);
    };

    if (!code || !pending || pending.expiresAt < Date.now()) {
      renderPopupPage(false, 'TikTok sign-in was cancelled or expired. You can close this window.');
      return;
    }

    const clientKey = String(process.env.TIKTOK_CLIENT_KEY || '').trim();
    const clientSecret = String(process.env.TIKTOK_CLIENT_SECRET || '').trim();
    if (!clientKey || !clientSecret) {
      renderPopupPage(false, 'TikTok app credentials are not configured on the server.');
      return;
    }

    try {
      const tokenResp = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_key: clientKey,
          client_secret: clientSecret,
          code,
          grant_type: 'authorization_code',
          redirect_uri: pending.redirectUri,
          code_verifier: pending.codeVerifier,
        }).toString(),
        signal: AbortSignal.timeout(15000),
      });

      const tokenJson = (await tokenResp.json().catch(() => ({}))) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        open_id?: string;
        scope?: string;
      };

      if (!tokenResp.ok || !tokenJson.access_token || !tokenJson.open_id) {
        renderPopupPage(false, 'Could not complete TikTok authorization. Please try again.');
        return;
      }

      let displayName = 'TikTok Creator';
      let avatarUrl: string | undefined;
      try {
        const userResp = await fetch(
          'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url',
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${tokenJson.access_token}`,
            },
            signal: AbortSignal.timeout(10000),
          }
        );
        if (userResp.ok) {
          const userData = (await userResp.json().catch(() => ({}))) as {
            data?: { user?: { display_name?: string; avatar_url?: string } };
          };
          if (userData.data?.user?.display_name) {
            displayName = userData.data.user.display_name.slice(0, 120);
          }
          if (userData.data?.user?.avatar_url) {
            avatarUrl = userData.data.user.avatar_url;
          }
        }
      } catch {
        // user profile optional
      }

      const sessionId = crypto.randomBytes(24).toString('base64url');
      tiktokOAuthSessions.set(sessionId, {
        sessionId,
        adminUid: pending.adminUid,
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresAt: Date.now() + Math.max(300, Number(tokenJson.expires_in || 86400)) * 1000,
        openId: tokenJson.open_id,
        displayName,
        avatarUrl,
        scope: tokenJson.scope,
      });

      const signed = signTikTokCookie(sessionId);
      res.setHeader(
        'Set-Cookie',
        `fgold_tiktok_session=${encodeURIComponent(
          signed
        )}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=2592000`
      );
      renderPopupPage(true, 'TikTok account connected! Returning to Video Studio...');
    } catch {
      renderPopupPage(false, 'Network error while connecting TikTok account.');
    }
  });

  // Fetch connected TikTok creator videos (to import their sounds into Favorites)
  app.get('/api/tiktok/videos', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (!authCheck.permissions.manageReels) {
      res.status(403).json({
        ok: false,
        reason: 'insufficient_task_permission',
      });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const cookies = parseCookiesHeader(req.headers.cookie);
    const sid = verifyTikTokCookie(cookies.fgold_tiktok_session);
    const session = sid ? tiktokOAuthSessions.get(sid) : undefined;
    if (!session || session.adminUid !== authCheck.uid) {
      res.status(401).json({ ok: false, reason: 'tiktok_not_connected' });
      return;
    }

    try {
      const vidResp = await fetch(
        'https://open.tiktokapis.com/v2/video/list/?fields=id,title,video_description,cover_image_url,share_url,duration',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ max_count: 20 }),
          signal: AbortSignal.timeout(15000),
        }
      );

      const vidData = (await vidResp.json().catch(() => ({}))) as {
        data?: {
          videos?: Array<{
            id?: string;
            title?: string;
            video_description?: string;
            cover_image_url?: string;
            share_url?: string;
            duration?: number;
          }>;
        };
      };

      if (!vidResp.ok) {
        res.status(502).json({ ok: false, reason: 'tiktok_api_error' });
        return;
      }

      res.json({
        ok: true,
        videos: Array.isArray(vidData.data?.videos) ? vidData.data!.videos : [],
      });
    } catch {
      res.status(502).json({ ok: false, reason: 'tiktok_api_error' });
    }
  });

  app.post('/api/tiktok/disconnect', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (!authCheck.permissions.manageReels) {
      res.status(403).json({
        ok: false,
        reason: 'insufficient_task_permission',
      });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const cookies = parseCookiesHeader(req.headers.cookie);
    const sid = verifyTikTokCookie(cookies.fgold_tiktok_session);
    if (sid) {
      const existing = tiktokOAuthSessions.get(sid);
      if (existing && existing.adminUid === authCheck.uid) {
        tiktokOAuthSessions.delete(sid);
      }
    }
    res.setHeader(
      'Set-Cookie',
      'fgold_tiktok_session=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0'
    );
    res.json({ ok: true });
  });

  // --- Storefront Short Links & Direct Webapp Redirects (/fgoldfashion, /go, /app, /s/:code) ---
  const shortLinksCacheFilePath = path.resolve(secureDataDir, 'short-links.json');
  const shortUrlCache = new Map<string, { shortUrl: string; shortCode: string; createdAt: number }>();
  const customShortPathCache = new Map<string, string>();

  const BUILTIN_SHORT_LINK_PATHS: Record<string, string> = {
    go: '/',
    shop: '/',
    store: '/',
    home: '/',
    webapp: '/',
    fgold: '/',
    fgoldfashion: '/',
    'fgold-shop': '/',
    app: '/?install=1',
    install: '/?install=1',
    'fgold-app': '/?install=1',
    fgoldapp: '/?install=1',
    reels: '/?view=reels',
    'fgold-reels': '/?view=reels',
    fgoldreels: '/?view=reels',
    bag: '/#bag',
    account: '/#account',
    catalog: '/#catalog',
  };

  const toPublicShareOrigin = (rawOrigin: string): string => {
    const explicitShared = String(process.env.SHARED_APP_URL || '').trim().replace(/\/+$/, '');
    if (explicitShared) {
      try {
        const parsedShared = new URL(explicitShared);
        if (parsedShared.protocol === 'https:' || parsedShared.protocol === 'http:') {
          return parsedShared.origin;
        }
      } catch {
        // Ignore malformed SHARED_APP_URL
      }
    }
    try {
      const parsed = new URL(rawOrigin);
      const lowerHost = parsed.hostname.toLowerCase();
      if (lowerHost.startsWith('ais-dev-') && lowerHost.endsWith('.run.app')) {
        parsed.hostname = `ais-pre-${parsed.hostname.slice('ais-dev-'.length)}`;
        return parsed.origin;
      }
      return parsed.origin;
    } catch {
      return rawOrigin;
    }
  };

  try {
    if (fs.existsSync(shortLinksCacheFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(shortLinksCacheFilePath, 'utf-8')) as {
        paths?: Record<string, string>;
      };
      if (parsed.paths && typeof parsed.paths === 'object') {
        for (const [codeKey, targetVal] of Object.entries(parsed.paths)) {
          if (/^[a-zA-Z0-9_-]{1,64}$/.test(codeKey) && typeof targetVal === 'string') {
            customShortPathCache.set(codeKey.toLowerCase(), targetVal);
          }
        }
      }
    }
  } catch {
    // Ignore malformed cache file on startup
  }

  const persistShortLinksCache = () => {
    try {
      const urlsObj: Record<string, { shortUrl: string; shortCode: string; createdAt: number }> = {};
      for (const [k, v] of Array.from(shortUrlCache.entries()).slice(-200)) {
        urlsObj[k] = v;
      }
      const pathsObj: Record<string, string> = {};
      for (const [k, v] of Array.from(customShortPathCache.entries()).slice(-200)) {
        pathsObj[k] = v;
      }
      fs.writeFileSync(
        shortLinksCacheFilePath,
        JSON.stringify({ urls: urlsObj, paths: pathsObj }),
        { mode: 0o600 }
      );
    } catch {
      // Non-fatal disk cache write failure
    }
  };

  const sanitizeSafeTargetPath = (rawPath: unknown): string => {
    const trimmed = String(rawPath || '/').trim();
    if (
      !trimmed ||
      !trimmed.startsWith('/') ||
      trimmed.startsWith('//') ||
      /[\r\n\0\\]/.test(trimmed)
    ) {
      return '/';
    }
    return trimmed.slice(0, 300);
  };

  const resolveSafeAppOrigin = (req: express.Request): string => {
    const candidates: string[] = [];
    const validatedReqOrigin = resolveValidatedRequestOrigin(req);
    if (validatedReqOrigin) {
      candidates.push(validatedReqOrigin);
    }
    if (process.env.APP_URL) {
      candidates.push(String(process.env.APP_URL).trim());
    }
    if (process.env.SHARED_APP_URL) {
      candidates.push(String(process.env.SHARED_APP_URL).trim());
    }

    for (const raw of candidates) {
      try {
        const parsed = new URL(raw);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
        if (isTrustedAppHostname(parsed.hostname)) {
          return toPublicShareOrigin(parsed.origin);
        }
      } catch {
        // Ignore invalid origin candidate
      }
    }
    return 'https://ais-pre-bc5yzieuvqzuemmn6p6nfm-1007510665700.asia-east1.run.app';
  };

  const normalizeShortBaseSlug = (rawName?: string): string => {
    const cleaned = String(rawName || '')
      .toLowerCase()
      .replace(/&/g, '')
      .replace(/[^a-z0-9]+/g, '');
    if (cleaned.length >= 5 && cleaned.length <= 20) {
      return cleaned;
    }
    return 'fgoldfashion';
  };

  const buildReadableAliasCandidates = (
    targetPath: string,
    storeName?: string,
    customAlias?: string
  ): string[] => {
    const candidates: string[] = [];
    const seen = new Set<string>();
    const pushSlug = (rawSlug: string) => {
      const normalized = rawSlug
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 30);
      if (normalized.length >= 5 && !seen.has(normalized)) {
        seen.add(normalized);
        candidates.push(normalized);
      }
    };

    const rawCustom = String(customAlias || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (rawCustom) {
      if (rawCustom.length >= 5) {
        pushSlug(rawCustom);
      } else {
        pushSlug(`${rawCustom}_fgold`);
      }
      pushSlug(`${rawCustom}_shop`);
      pushSlug(`${rawCustom}_store`);
      pushSlug(`${rawCustom}_app`);
      return candidates;
    }

    const base = normalizeShortBaseSlug(storeName);
    if (targetPath === '/?install=1') {
      pushSlug(`${base}_app`);
      pushSlug('fgoldfashion_app');
      pushSlug('fgold_app');
      pushSlug(`${base}_install`);
      pushSlug('fgold_webapp');
    } else if (targetPath === '/?view=reels') {
      pushSlug(`${base}_reels`);
      pushSlug('fgoldfashion_reels');
      pushSlug('fgold_reels');
      pushSlug(`${base}_tv`);
      pushSlug('fgold_videos');
    } else {
      pushSlug(base);
      pushSlug('fgoldfashion');
      pushSlug(`${base}_shop`);
      pushSlug('fgoldfashion_shop');
      pushSlug('fgoldfashion_store');
      pushSlug('fgold_fashion');
      pushSlug('fgold_store');
    }
    return candidates;
  };

  const normalizeComparableUrl = (rawUrl: string): string => {
    try {
      const u = new URL(rawUrl.trim());
      return `${u.origin}${u.pathname === '/' ? '/' : u.pathname.replace(/\/+$/, '')}${u.search}`;
    } catch {
      return rawUrl.trim();
    }
  };

  const verifyExistingShortRedirect = async (
    shortUrl: string,
    expectedTargetUrl: string
  ): Promise<boolean> => {
    try {
      const checkResp = await fetch(shortUrl, {
        method: 'HEAD',
        headers: { 'User-Agent': 'FGoldFashion-Webapp/1.0' },
        redirect: 'manual',
        signal: AbortSignal.timeout(3500),
      });
      const location = checkResp.headers.get('location') || '';
      if (!location) return false;
      return normalizeComparableUrl(location) === normalizeComparableUrl(expectedTargetUrl);
    } catch {
      return false;
    }
  };

  const resolveShortCodeTargetPath = async (rawCode: string): Promise<string> => {
    const code = rawCode.trim().toLowerCase();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(code)) return '/';
    if (BUILTIN_SHORT_LINK_PATHS[code]) {
      return BUILTIN_SHORT_LINK_PATHS[code];
    }
    const cached = customShortPathCache.get(code);
    if (cached) {
      return sanitizeSafeTargetPath(cached);
    }
    if (firebaseProjectId && firebaseWebApiKey) {
      try {
        const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          firebaseProjectId
        )}/databases/${encodeURIComponent(
          firebaseDatabaseId
        )}/documents/shortLinks/${encodeURIComponent(code)}?key=${encodeURIComponent(
          firebaseWebApiKey
        )}`;
        const fsResp = await fetch(fsUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(5000),
        });
        if (fsResp.ok) {
          const fsJson = (await fsResp.json()) as {
            fields?: { targetPath?: { stringValue?: string } };
          };
          const resolved = sanitizeSafeTargetPath(fsJson?.fields?.targetPath?.stringValue);
          customShortPathCache.set(code, resolved);
          persistShortLinksCache();
          return resolved;
        }
      } catch {
        // Fall back safely to root storefront
      }
    }
    return '/';
  };

  // Direct storefront share routes serve the app HTML directly without extra redirect hops
  app.get(
    [
      '/go',
      '/shop',
      '/store',
      '/fgold',
      '/fgoldfashion',
      '/app',
      '/install',
      '/fgold-app',
      '/fgoldapp',
      '/reels',
      '/fgold-reels',
      '/fgoldreels',
    ],
    (_req, _res, next) => {
      next();
    }
  );

  app.get('/s/:code', async (req, res) => {
    const targetPath = await resolveShortCodeTargetPath(String(req.params.code || ''));
    res.redirect(302, sanitizeSafeTargetPath(targetPath));
  });

  const shortLinkRateLimits = new Map<string, { count: number; resetAt: number }>();

  app.post('/api/short-links/shorten', async (req, res) => {
    const clientIp = getTrustedClientIp(req);
    const now = Date.now();
    if (shortLinkRateLimits.size > 5000) {
      for (const [k, v] of shortLinkRateLimits.entries()) {
        if (v.resetAt <= now) shortLinkRateLimits.delete(k);
      }
    }
    const rl = shortLinkRateLimits.get(clientIp);
    if (rl && rl.resetAt > now) {
      if (rl.count >= 60) {
        res.status(429).json({ ok: false, reason: 'rate_limited' });
        return;
      }
      rl.count += 1;
    } else {
      shortLinkRateLimits.set(clientIp, { count: 1, resetAt: now + 15 * 60 * 1000 });
    }

    const body = (req.body || {}) as {
      targetPath?: string;
      code?: string;
      customAlias?: string;
      storeName?: string;
      forceRefresh?: boolean;
    };
    const targetPath = sanitizeSafeTargetPath(body.targetPath);
    const customAliasRaw = String(body.customAlias || '').trim();
    const customCode = String(customAliasRaw || body.code || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 40);

    const safeOrigin = resolveSafeAppOrigin(req);
    const fullTargetUrl = `${safeOrigin}${targetPath}`;
    const defaultBrandedPath =
      targetPath === '/?install=1'
        ? '/fgold-app'
        : targetPath === '/?view=reels'
          ? '/fgold-reels'
          : '/fgoldfashion';
    const isCustomAlias =
      Boolean(customAliasRaw) &&
      customCode.length >= 2 &&
      !BUILTIN_SHORT_LINK_PATHS[customCode];
    const isStandardShareTarget =
      targetPath === '/' || targetPath === '/?install=1' || targetPath === '/?view=reels';

    if (isCustomAlias || !isStandardShareTarget) {
      const authCheck = await verifyAdminBearerToken(req.headers.authorization);
      if (!authCheck.ok) {
        res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
        return;
      }
      if (!authCheck.permissions.managePush && !authCheck.permissions.manageSettings) {
        res.status(403).json({ ok: false, reason: 'insufficient_task_permission' });
        return;
      }
      if (
        !verifyAdminUnlockToken(
          req.headers['x-admin-unlock-token'],
          authCheck.uid,
          authCheck.email,
          authCheck.role
        )
      ) {
        res.status(403).json({
          ok: false,
          reason: 'admin_biometric_or_password_required',
        });
        return;
      }
    }

    const brandedPath = isCustomAlias
      ? `/s/${customCode}`
      : customCode && BUILTIN_SHORT_LINK_PATHS[customCode] === targetPath
        ? `/${customCode}`
        : defaultBrandedPath;
    const directShortUrl = `${safeOrigin}${brandedPath}`;

    if (isCustomAlias) {
      if (customShortPathCache.size >= 500) {
        const oldestCode = customShortPathCache.keys().next().value;
        if (oldestCode) customShortPathCache.delete(oldestCode);
      }
      customShortPathCache.set(customCode, targetPath);
      persistShortLinksCache();
    }

    const candidates = buildReadableAliasCandidates(
      targetPath,
      body.storeName,
      customAliasRaw || undefined
    );
    const resolvedShortCode =
      customCode ||
      (targetPath === '/?install=1'
        ? 'fgold-app'
        : targetPath === '/?view=reels'
          ? 'fgold-reels'
          : candidates[0] || 'fgoldfashion');

    res.json({
      ok: true,
      shortUrl: directShortUrl,
      shortCode: resolvedShortCode,
      brandedShortUrl: directShortUrl,
      targetUrl: fullTargetUrl,
      targetPath,
      publicOrigin: safeOrigin,
      externalShortened: false,
      customAliasApplied: isCustomAlias,
    });
  });

  let isStorefrontReady = process.env.NODE_ENV === 'production';

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({ ok: true, ready: isStorefrontReady, ts: Date.now() });
  });

  app.get('/api/app-ready', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    if (!isStorefrontReady) {
      res.status(503).json({ ok: false, ready: false, ts: Date.now() });
      return;
    }
    res.json({ ok: true, ready: true, ts: Date.now() });
  });

  app.get('/api/auth/admin-check', async (req, res) => {
    const identity = await verifyFirebaseUserIdentity(req.headers.authorization);
    if (!identity.ok) {
      res.status(identity.status).json({
        ok: false,
        isAdmin: false,
        role: null,
        permissions: getPermissionsForAdminRole(null),
        reason: identity.reason,
      });
      return;
    }
    res.json({
      ok: true,
      isAdmin: identity.isAdmin,
      role: identity.role,
      permissions: identity.permissions,
    });
  });

  // --- Admin Compulsory Security Gate (Verified Store Admin Google Account + Biometric/Password) ---
  app.get('/api/admin/security/status', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    const vault = readAdminSecurityVault(authCheck.email);
    const hasEnvOverride =
      authCheck.role === 'owner' &&
      Boolean(
        process.env.ADMIN_ACCESS_PASSWORD && process.env.ADMIN_ACCESS_PASSWORD.length > 0
      );
    const hasPassword = hasEnvOverride || Boolean(vault.passwordHash);
    const initialized = hasPassword || vault.passkeys.length > 0;
    const unlocked = verifyAdminUnlockToken(
      req.headers['x-admin-unlock-token'],
      authCheck.uid,
      authCheck.email,
      authCheck.role
    );
    res.json({
      ok: true,
      email: authCheck.email,
      role: authCheck.role,
      initialized,
      hasPassword,
      hasEnvOverride,
      unlocked,
      passkeys: vault.passkeys.map((pk) => ({
        id: pk.id,
        label: pk.label,
        createdAt: pk.createdAt,
      })),
    });
  });

  app.post('/api/admin/security/setup', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    const rateKey = getAttemptRateKey(req, authCheck.uid);
    const retryAfterSeconds = checkRateLimit(rateKey);
    if (retryAfterSeconds > 0) {
      res.status(429).json({
        ok: false,
        reason: 'too_many_attempts',
        retryAfterSeconds,
      });
      return;
    }
    const vault = readAdminSecurityVault(authCheck.email);
    const hasEnvOverride =
      authCheck.role === 'owner' &&
      Boolean(
        process.env.ADMIN_ACCESS_PASSWORD && process.env.ADMIN_ACCESS_PASSWORD.length > 0
      );
    if (hasEnvOverride || vault.passwordHash) {
      recordFailedAttempt(rateKey);
      res.status(409).json({ ok: false, reason: 'already_initialized' });
      return;
    }
    const password = String((req.body as { password?: string })?.password || '');
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ ok: false, reason: 'password_length_invalid' });
      return;
    }
    clearFailedAttempts(rateKey);
    vault.passwordHash = await hashAdminPassword(password);
    writeAdminSecurityVault(authCheck.email, vault);
    const { token, expiresAt } = issueAdminUnlockToken(
      authCheck.uid,
      authCheck.email,
      authCheck.role,
      'setup'
    );
    res.json({ ok: true, unlockToken: token, expiresAt });
  });

  app.post('/api/admin/security/verify-password', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    const rateKey = getAttemptRateKey(req, authCheck.uid);
    const retryAfterSeconds = checkRateLimit(rateKey);
    if (retryAfterSeconds > 0) {
      res.status(429).json({
        ok: false,
        reason: 'too_many_attempts',
        retryAfterSeconds,
      });
      return;
    }

    const vault = readAdminSecurityVault(authCheck.email);
    const hasEnvOverride =
      authCheck.role === 'owner' &&
      Boolean(
        process.env.ADMIN_ACCESS_PASSWORD && process.env.ADMIN_ACCESS_PASSWORD.length > 0
      );
    if (!hasEnvOverride && !vault.passwordHash) {
      res.status(400).json({ ok: false, reason: 'password_not_configured' });
      return;
    }

    const password = String((req.body as { password?: string })?.password || '');
    if (!password) {
      res.status(400).json({ ok: false, reason: 'missing_password' });
      return;
    }

    const valid = await verifyAdminPasswordAgainstVault(
      password,
      vault,
      authCheck.role
    );
    if (!valid) {
      const lockoutSeconds = recordFailedAttempt(rateKey);
      if (lockoutSeconds > 0) {
        res.status(429).json({
          ok: false,
          reason: 'too_many_attempts',
          retryAfterSeconds: lockoutSeconds,
        });
        return;
      }
      res.status(401).json({ ok: false, reason: 'invalid_password' });
      return;
    }

    clearFailedAttempts(rateKey);
    const { token, expiresAt } = issueAdminUnlockToken(
      authCheck.uid,
      authCheck.email,
      authCheck.role,
      'password'
    );
    res.json({ ok: true, unlockToken: token, expiresAt });
  });

  app.post('/api/admin/security/lock', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    adminMinValidTokenTimeByUid.set(authCheck.uid, Date.now());
    invalidateAdminAuthCachesForEmail(authCheck.email);
    res.json({ ok: true });
  });

  app.post('/api/admin/security/change-password', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    const rateKey = getAttemptRateKey(req, authCheck.uid);
    const retryAfterSeconds = checkRateLimit(rateKey);
    if (retryAfterSeconds > 0) {
      res.status(429).json({
        ok: false,
        reason: 'too_many_attempts',
        retryAfterSeconds,
      });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const hasEnvOverride =
      authCheck.role === 'owner' &&
      Boolean(
        process.env.ADMIN_ACCESS_PASSWORD && process.env.ADMIN_ACCESS_PASSWORD.length > 0
      );
    if (hasEnvOverride) {
      res.status(409).json({ ok: false, reason: 'env_password_override_active' });
      return;
    }

    const body = (req.body || {}) as {
      currentPassword?: string;
      newPassword?: string;
    };
    const newPassword = String(body.newPassword || '');
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ ok: false, reason: 'password_length_invalid' });
      return;
    }

    const vault = readAdminSecurityVault(authCheck.email);
    if (vault.passwordHash) {
      const currentOk = await verifyAdminPasswordAgainstVault(
        String(body.currentPassword || ''),
        vault,
        authCheck.role
      );
      if (!currentOk) {
        const lockoutSeconds = recordFailedAttempt(rateKey);
        if (lockoutSeconds > 0) {
          res.status(429).json({
            ok: false,
            reason: 'too_many_attempts',
            retryAfterSeconds: lockoutSeconds,
          });
          return;
        }
        res.status(401).json({ ok: false, reason: 'invalid_current_password' });
        return;
      }
    }

    clearFailedAttempts(rateKey);
    vault.passwordHash = await hashAdminPassword(newPassword);
    writeAdminSecurityVault(authCheck.email, vault);
    adminMinValidTokenTimeByUid.set(authCheck.uid, Date.now());
    invalidateAdminAuthCachesForEmail(authCheck.email);
    const { token, expiresAt } = issueAdminUnlockToken(
      authCheck.uid,
      authCheck.email,
      authCheck.role,
      'password'
    );
    res.json({ ok: true, unlockToken: token, expiresAt });
  });

  app.post('/api/admin/security/webauthn/register-options', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    const vault = readAdminSecurityVault(authCheck.email);
    const hasEnvOverride =
      authCheck.role === 'owner' &&
      Boolean(
        process.env.ADMIN_ACCESS_PASSWORD && process.env.ADMIN_ACCESS_PASSWORD.length > 0
      );
    const initialized = hasEnvOverride || Boolean(vault.passwordHash) || vault.passkeys.length > 0;

    if (
      initialized &&
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const ctx = resolveWebAuthnContext(req);
    if (!ctx.ok) {
      res.status(400).json({ ok: false, reason: ctx.reason });
      return;
    }

    const challenge = crypto.randomBytes(32).toString('base64url');
    const challengeToken = crypto.randomBytes(16).toString('hex');
    pendingWebAuthnChallenges.set(challengeToken, {
      challenge,
      uid: authCheck.uid,
      rpId: ctx.rpId,
      origin: ctx.origin,
      kind: 'register',
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    const userIdB64 = Buffer.from(authCheck.uid, 'utf8').toString('base64url');
    res.json({
      ok: true,
      challengeToken,
      options: {
        challenge,
        rp: {
          name: 'F. Gold & Fashion Admin',
          id: ctx.rpId,
        },
        user: {
          id: userIdB64,
          name: authCheck.email,
          displayName:
            authCheck.role === 'owner'
              ? 'Store Owner Admin'
              : 'Catalog & Reels Admin',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        timeout: 60000,
        attestation: 'none',
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'preferred',
          userVerification: 'required',
        },
        excludeCredentials: vault.passkeys.map((pk) => ({
          type: 'public-key',
          id: pk.id,
          transports: pk.transports || ['internal', 'hybrid'],
        })),
      },
    });
  });

  app.post('/api/admin/security/webauthn/register-verify', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    const rateKey = getAttemptRateKey(req, authCheck.uid);
    const retryAfterSeconds = checkRateLimit(rateKey);
    if (retryAfterSeconds > 0) {
      res.status(429).json({
        ok: false,
        reason: 'too_many_attempts',
        retryAfterSeconds,
      });
      return;
    }
    const vault = readAdminSecurityVault(authCheck.email);
    const hasEnvOverride =
      authCheck.role === 'owner' &&
      Boolean(
        process.env.ADMIN_ACCESS_PASSWORD && process.env.ADMIN_ACCESS_PASSWORD.length > 0
      );
    const initialized = hasEnvOverride || Boolean(vault.passwordHash) || vault.passkeys.length > 0;
    if (
      initialized &&
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const body = (req.body || {}) as {
      challengeToken?: string;
      label?: string;
      credential?: {
        id?: string;
        rawId?: string;
        response?: {
          clientDataJSON?: string;
          attestationObject?: string;
          publicKey?: string;
          publicKeyAlgorithm?: number;
          transports?: string[];
        };
      };
    };

    const challengeToken = String(body.challengeToken || '');
    const challengeEntry = pendingWebAuthnChallenges.get(challengeToken);
    pendingWebAuthnChallenges.delete(challengeToken);
    if (
      !challengeEntry ||
      challengeEntry.kind !== 'register' ||
      challengeEntry.uid !== authCheck.uid ||
      challengeEntry.expiresAt < Date.now()
    ) {
      res.status(400).json({ ok: false, reason: 'challenge_expired_or_invalid' });
      return;
    }

    const cred = body.credential;
    const clientDataB64 = cred?.response?.clientDataJSON || '';
    const attObjB64 = cred?.response?.attestationObject || '';
    const credId = String(cred?.id || cred?.rawId || '').trim();
    if (!credId || !clientDataB64 || !attObjB64) {
      res.status(400).json({ ok: false, reason: 'invalid_credential_payload' });
      return;
    }

    try {
      const clientDataBuf = Buffer.from(clientDataB64, 'base64url');
      const clientData = JSON.parse(clientDataBuf.toString('utf8')) as {
        type?: string;
        challenge?: string;
        origin?: string;
      };
      if (
        clientData.type !== 'webauthn.create' ||
        clientData.challenge !== challengeEntry.challenge ||
        clientData.origin !== challengeEntry.origin
      ) {
        res.status(400).json({ ok: false, reason: 'client_data_mismatch' });
        return;
      }

      const attBuf = Buffer.from(attObjB64, 'base64url');
      const attDecoded = decodeCborValue(attBuf, 0).value;
      if (!(attDecoded instanceof Map)) {
        res.status(400).json({ ok: false, reason: 'invalid_attestation_object' });
        return;
      }
      const authData = attDecoded.get('authData');
      if (!Buffer.isBuffer(authData) || authData.length < 55) {
        res.status(400).json({ ok: false, reason: 'invalid_auth_data' });
        return;
      }

      const rpIdHash = authData.subarray(0, 32);
      const expectedRpHash = crypto
        .createHash('sha256')
        .update(challengeEntry.rpId)
        .digest();
      if (!crypto.timingSafeEqual(rpIdHash, expectedRpHash)) {
        res.status(400).json({ ok: false, reason: 'rp_id_mismatch' });
        return;
      }

      const flags = authData[32];
      const userPresent = (flags & 0x01) !== 0;
      const userVerified = (flags & 0x04) !== 0;
      const attestedCredData = (flags & 0x40) !== 0;
      if (!userPresent || !userVerified || !attestedCredData) {
        res.status(400).json({ ok: false, reason: 'biometric_verification_required' });
        return;
      }

      const signCount = authData.readUInt32BE(33);
      const credIdLen = authData.readUInt16BE(53);
      const credIdEnd = 55 + credIdLen;
      if (authData.length <= credIdEnd) {
        res.status(400).json({ ok: false, reason: 'missing_cose_public_key' });
        return;
      }
      const rawCredId = authData.subarray(55, credIdEnd).toString('base64url');
      const coseDecoded = decodeCborValue(authData, credIdEnd).value;
      if (!(coseDecoded instanceof Map)) {
        res.status(400).json({ ok: false, reason: 'invalid_cose_key' });
        return;
      }

      const { spkiBase64, alg } = coseKeyToSpki(coseDecoded);
      const cleanLabel =
        String(body.label || 'Biometric Device').trim().slice(0, 60) ||
        'Biometric Device';

      const nextPasskeys = vault.passkeys.filter((p) => p.id !== rawCredId);
      nextPasskeys.push({
        id: rawCredId,
        publicKeySpkiBase64: spkiBase64,
        coseAlg: alg,
        counter: signCount,
        label: cleanLabel,
        createdAt: new Date().toISOString(),
        transports: Array.isArray(cred?.response?.transports)
          ? cred.response.transports.slice(0, 6).map((t) => String(t))
          : ['internal'],
      });
      vault.passkeys = nextPasskeys.slice(-10);
      writeAdminSecurityVault(authCheck.email, vault);

      const { token, expiresAt } = issueAdminUnlockToken(
        authCheck.uid,
        authCheck.email,
        authCheck.role,
        'biometric'
      );
      res.json({
        ok: true,
        unlockToken: token,
        expiresAt,
        passkeys: vault.passkeys.map((pk) => ({
          id: pk.id,
          label: pk.label,
          createdAt: pk.createdAt,
        })),
      });
    } catch {
      res.status(400).json({ ok: false, reason: 'webauthn_registration_failed' });
    }
  });

  app.post('/api/admin/security/webauthn/auth-options', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    const vault = readAdminSecurityVault(authCheck.email);
    if (vault.passkeys.length === 0) {
      res.status(400).json({ ok: false, reason: 'no_passkeys_enrolled' });
      return;
    }
    const ctx = resolveWebAuthnContext(req);
    if (!ctx.ok) {
      res.status(400).json({ ok: false, reason: ctx.reason });
      return;
    }

    const challenge = crypto.randomBytes(32).toString('base64url');
    const challengeToken = crypto.randomBytes(16).toString('hex');
    pendingWebAuthnChallenges.set(challengeToken, {
      challenge,
      uid: authCheck.uid,
      rpId: ctx.rpId,
      origin: ctx.origin,
      kind: 'auth',
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    res.json({
      ok: true,
      challengeToken,
      options: {
        challenge,
        timeout: 60000,
        rpId: ctx.rpId,
        userVerification: 'required',
        allowCredentials: vault.passkeys.map((pk) => ({
          type: 'public-key',
          id: pk.id,
          transports: pk.transports || ['internal', 'hybrid'],
        })),
      },
    });
  });

  app.post('/api/admin/security/webauthn/auth-verify', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }

    const rateKey = getAttemptRateKey(req, authCheck.uid);
    const retryAfterSeconds = checkRateLimit(rateKey);
    if (retryAfterSeconds > 0) {
      res.status(429).json({
        ok: false,
        reason: 'too_many_attempts',
        retryAfterSeconds,
      });
      return;
    }

    const body = (req.body || {}) as {
      challengeToken?: string;
      credential?: {
        id?: string;
        rawId?: string;
        response?: {
          clientDataJSON?: string;
          authenticatorData?: string;
          signature?: string;
        };
      };
    };

    const challengeToken = String(body.challengeToken || '');
    const challengeEntry = pendingWebAuthnChallenges.get(challengeToken);
    pendingWebAuthnChallenges.delete(challengeToken);
    if (
      !challengeEntry ||
      challengeEntry.kind !== 'auth' ||
      challengeEntry.uid !== authCheck.uid ||
      challengeEntry.expiresAt < Date.now()
    ) {
      res.status(400).json({ ok: false, reason: 'challenge_expired_or_invalid' });
      return;
    }

    const cred = body.credential;
    const credId = String(cred?.id || cred?.rawId || '').trim();
    const clientDataB64 = cred?.response?.clientDataJSON || '';
    const authDataB64 = cred?.response?.authenticatorData || '';
    const sigB64 = cred?.response?.signature || '';
    if (!credId || !clientDataB64 || !authDataB64 || !sigB64) {
      res.status(400).json({ ok: false, reason: 'invalid_assertion_payload' });
      return;
    }

    const vault = readAdminSecurityVault(authCheck.email);
    const storedKey = vault.passkeys.find((pk) => pk.id === credId);
    if (!storedKey) {
      recordFailedAttempt(rateKey);
      res.status(401).json({ ok: false, reason: 'unknown_passkey' });
      return;
    }

    try {
      const clientDataBuf = Buffer.from(clientDataB64, 'base64url');
      const clientData = JSON.parse(clientDataBuf.toString('utf8')) as {
        type?: string;
        challenge?: string;
        origin?: string;
      };
      if (
        clientData.type !== 'webauthn.get' ||
        clientData.challenge !== challengeEntry.challenge ||
        clientData.origin !== challengeEntry.origin
      ) {
        recordFailedAttempt(rateKey);
        res.status(401).json({ ok: false, reason: 'client_data_mismatch' });
        return;
      }

      const authDataBuf = Buffer.from(authDataB64, 'base64url');
      if (authDataBuf.length < 37) {
        recordFailedAttempt(rateKey);
        res.status(401).json({ ok: false, reason: 'invalid_auth_data' });
        return;
      }

      const rpIdHash = authDataBuf.subarray(0, 32);
      const expectedRpHash = crypto
        .createHash('sha256')
        .update(challengeEntry.rpId)
        .digest();
      if (!crypto.timingSafeEqual(rpIdHash, expectedRpHash)) {
        recordFailedAttempt(rateKey);
        res.status(401).json({ ok: false, reason: 'rp_id_mismatch' });
        return;
      }

      const flags = authDataBuf[32];
      const userPresent = (flags & 0x01) !== 0;
      const userVerified = (flags & 0x04) !== 0;
      if (!userPresent || !userVerified) {
        recordFailedAttempt(rateKey);
        res.status(401).json({ ok: false, reason: 'biometric_verification_required' });
        return;
      }

      const signCount = authDataBuf.readUInt32BE(33);
      if ((storedKey.counter > 0 || signCount > 0) && signCount <= storedKey.counter) {
        recordFailedAttempt(rateKey);
        res.status(401).json({ ok: false, reason: 'replay_counter_detected' });
        return;
      }

      const clientDataHash = crypto
        .createHash('sha256')
        .update(clientDataBuf)
        .digest();
      const signedPayload = Buffer.concat([authDataBuf, clientDataHash]);
      const publicKey = crypto.createPublicKey({
        key: Buffer.from(storedKey.publicKeySpkiBase64, 'base64'),
        format: 'der',
        type: 'spki',
      });
      const signatureBuf = Buffer.from(sigB64, 'base64url');
      const sigValid = crypto.verify('sha256', signedPayload, publicKey, signatureBuf);
      if (!sigValid) {
        recordFailedAttempt(rateKey);
        res.status(401).json({ ok: false, reason: 'invalid_biometric_signature' });
        return;
      }

      storedKey.counter = signCount;
      writeAdminSecurityVault(authCheck.email, vault);
      clearFailedAttempts(rateKey);

      const { token, expiresAt } = issueAdminUnlockToken(
        authCheck.uid,
        authCheck.email,
        authCheck.role,
        'biometric'
      );
      res.json({ ok: true, unlockToken: token, expiresAt });
    } catch {
      recordFailedAttempt(rateKey);
      res.status(401).json({ ok: false, reason: 'biometric_verification_failed' });
    }
  });

  app.delete('/api/admin/security/passkey/:id', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const targetId = String(req.params.id || '').trim();
    const vault = readAdminSecurityVault(authCheck.email);
    const hasEnvOverride =
      authCheck.role === 'owner' &&
      Boolean(
        process.env.ADMIN_ACCESS_PASSWORD && process.env.ADMIN_ACCESS_PASSWORD.length > 0
      );
    const remaining = vault.passkeys.filter((pk) => pk.id !== targetId);
    if (remaining.length === 0 && !vault.passwordHash && !hasEnvOverride) {
      res.status(400).json({
        ok: false,
        reason: 'cannot_remove_last_auth_method',
      });
      return;
    }
    vault.passkeys = remaining;
    writeAdminSecurityVault(authCheck.email, vault);
    res.json({
      ok: true,
      passkeys: vault.passkeys.map((pk) => ({
        id: pk.id,
        label: pk.label,
        createdAt: pk.createdAt,
      })),
    });
  });

  // --- Owner-Only Admin Team Delegation & Central Password Provisioning ---
  const buildAdminTeamResponseList = () => {
    const state = readSecurityFileState();
    const envHasOverride = Boolean(
      process.env.ADMIN_ACCESS_PASSWORD && process.env.ADMIN_ACCESS_PASSWORD.length > 0
    );
    const list: Array<{
      email: string;
      label: string;
      role: ServerAdminRole;
      active: boolean;
      permissions: ServerAdminPermissions;
      hasPassword: boolean;
      hasEnvOverride: boolean;
      passkeysCount: number;
      passkeys: Array<{ id: string; label: string; createdAt: string }>;
      updatedAt?: string;
    }> = [];

    const ownerVault = state.vaults[OWNER_ADMIN_EMAIL] || { passkeys: [] };
    list.push({
      email: OWNER_ADMIN_EMAIL,
      label: 'Primary Owner Admin',
      role: 'owner',
      active: true,
      permissions: getPermissionsForAdminRole('owner'),
      hasPassword: envHasOverride || Boolean(ownerVault.passwordHash),
      hasEnvOverride: envHasOverride,
      passkeysCount: ownerVault.passkeys.length,
      passkeys: ownerVault.passkeys.map((pk) => ({
        id: pk.id,
        label: pk.label,
        createdAt: pk.createdAt,
      })),
      updatedAt: ownerVault.updatedAt,
    });

    const seenEmails = new Set<string>([OWNER_ADMIN_EMAIL]);
    const allDelegatedEmails = new Set<string>([
      ...Object.keys(state.delegatedAdmins),
      ...Array.from(CATALOG_MANAGER_EMAILS),
    ]);

    for (const rawEmail of Array.from(allDelegatedEmails).sort()) {
      const cleanEmail = normalizeValidAdminEmail(rawEmail);
      if (!cleanEmail || seenEmails.has(cleanEmail)) continue;
      seenEmails.add(cleanEmail);

      const record = state.delegatedAdmins[cleanEmail];
      const isEnvCatalog = CATALOG_MANAGER_EMAILS.has(cleanEmail);
      const active = record ? record.active : isEnvCatalog;
      const role: ServerAdminRole = isEnvCatalog ? 'catalog_manager' : 'delegated';
      const permissions = record
        ? getPermissionsForAdminRole(role, record.permissions)
        : getPermissionsForAdminRole('catalog_manager');
      const vault = state.vaults[cleanEmail] || { passkeys: [] };

      list.push({
        email: cleanEmail,
        label:
          record?.label ||
          (isEnvCatalog ? 'Catalog, Orders & Reels Admin' : 'Team Admin'),
        role,
        active,
        permissions,
        hasPassword: Boolean(vault.passwordHash),
        hasEnvOverride: false,
        passkeysCount: vault.passkeys.length,
        passkeys: vault.passkeys.map((pk) => ({
          id: pk.id,
          label: pk.label,
          createdAt: pk.createdAt,
        })),
        updatedAt: record?.updatedAt || vault.updatedAt,
      });
    }

    return list;
  };

  app.get('/api/admin/team', async (req, res) => {
    const authCheck = await verifyOwnerAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const cloudRules = await fetchFirestoreAllAdminAccessRules(authCheck.idToken);
    if (cloudRules) {
      const state = readSecurityFileState();
      let changed = false;
      for (const [email, rule] of Object.entries(cloudRules)) {
        if (!state.delegatedAdmins[email]) {
          state.delegatedAdmins[email] = rule;
          changed = true;
        }
      }
      if (changed) {
        writeSecurityFileState(state);
      }
    }

    res.json({
      ok: true,
      members: buildAdminTeamResponseList(),
    });
  });

  app.post('/api/admin/team/member', async (req, res) => {
    const authCheck = await verifyOwnerAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const body = (req.body || {}) as {
      email?: unknown;
      label?: unknown;
      active?: unknown;
      permissions?: unknown;
      password?: unknown;
    };

    const targetEmail = normalizeValidAdminEmail(body.email);
    if (!targetEmail) {
      res.status(400).json({ ok: false, reason: 'invalid_email' });
      return;
    }
    if (targetEmail === OWNER_ADMIN_EMAIL) {
      res.status(400).json({ ok: false, reason: 'cannot_modify_owner' });
      return;
    }

    const rawPassword = typeof body.password === 'string' ? body.password : '';
    if (rawPassword.length > 0 && (rawPassword.length < 8 || rawPassword.length > 128)) {
      res.status(400).json({ ok: false, reason: 'password_length_invalid' });
      return;
    }

    const state = readSecurityFileState();
    const existing = state.delegatedAdmins[targetEmail];
    const cleanLabel =
      String(body.label ?? existing?.label ?? '').trim().slice(0, 80) || 'Team Admin';
    const nextActive =
      typeof body.active === 'boolean' ? body.active : existing?.active ?? true;
    const nextPermissions = normalizeDelegatedPermissions(
      body.permissions,
      existing?.permissions
    );

    const record: DelegatedAdminRecord = {
      email: targetEmail,
      label: cleanLabel,
      active: nextActive,
      permissions: nextPermissions,
      updatedAt: new Date().toISOString(),
    };
    state.delegatedAdmins[targetEmail] = record;

    if (rawPassword.length > 0) {
      const existingVault = state.vaults[targetEmail] || { passkeys: [] };
      state.vaults[targetEmail] = {
        ...existingVault,
        passwordHash: await hashAdminPassword(rawPassword),
        updatedAt: new Date().toISOString(),
      };
    }

    writeSecurityFileState(state);
    invalidateAdminAuthCachesForEmail(targetEmail);

    const members = buildAdminTeamResponseList();
    const member = members.find((m) => m.email === targetEmail);
    res.json({ ok: true, member, members });
  });

  app.delete('/api/admin/team/member/:email', async (req, res) => {
    const authCheck = await verifyOwnerAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const targetEmail = normalizeValidAdminEmail(req.params.email);
    if (!targetEmail) {
      res.status(400).json({ ok: false, reason: 'invalid_email' });
      return;
    }
    if (targetEmail === OWNER_ADMIN_EMAIL) {
      res.status(400).json({ ok: false, reason: 'cannot_modify_owner' });
      return;
    }

    const state = readSecurityFileState();
    const isBuiltInCatalog = CATALOG_MANAGER_EMAILS.has(targetEmail);
    if (isBuiltInCatalog) {
      // Built-in env admin must stay explicitly disabled in delegatedAdmins so access stops immediately
      state.delegatedAdmins[targetEmail] = {
        email: targetEmail,
        label: 'Disabled Catalog Admin',
        active: false,
        permissions: normalizeDelegatedPermissions({}),
        updatedAt: new Date().toISOString(),
      };
    } else {
      delete state.delegatedAdmins[targetEmail];
      delete state.vaults[targetEmail];
    }
    writeSecurityFileState(state);
    invalidateAdminAuthCachesForEmail(targetEmail);

    res.json({
      ok: true,
      deactivated: isBuiltInCatalog,
      members: buildAdminTeamResponseList(),
    });
  });

  app.post('/api/admin/team/set-password', async (req, res) => {
    const authCheck = await verifyOwnerAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
      });
      return;
    }

    const body = (req.body || {}) as {
      targetEmail?: unknown;
      newPassword?: unknown;
    };
    const targetEmail = normalizeValidAdminEmail(body.targetEmail);
    if (!targetEmail) {
      res.status(400).json({ ok: false, reason: 'invalid_email' });
      return;
    }
    if (
      targetEmail === OWNER_ADMIN_EMAIL &&
      Boolean(
        process.env.ADMIN_ACCESS_PASSWORD && process.env.ADMIN_ACCESS_PASSWORD.length > 0
      )
    ) {
      res.status(409).json({ ok: false, reason: 'env_password_override_active' });
      return;
    }
    const newPassword = String(body.newPassword || '');
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ ok: false, reason: 'password_length_invalid' });
      return;
    }

    const targetAccess = resolveStoredAdminAccess(targetEmail);
    const state = readSecurityFileState();
    const isKnownAdmin =
      targetEmail === OWNER_ADMIN_EMAIL ||
      targetAccess.role !== null ||
      Boolean(state.delegatedAdmins[targetEmail]) ||
      CATALOG_MANAGER_EMAILS.has(targetEmail);
    if (!isKnownAdmin) {
      res.status(404).json({ ok: false, reason: 'target_not_admin' });
      return;
    }

    const existingVault = state.vaults[targetEmail] || { passkeys: [] };
    state.vaults[targetEmail] = {
      ...existingVault,
      passwordHash: await hashAdminPassword(newPassword),
      updatedAt: new Date().toISOString(),
    };
    writeSecurityFileState(state);
    invalidateAdminAuthCachesForEmail(targetEmail);

    let ownerUnlock: { token: string; expiresAt: number } | null = null;
    if (targetEmail === OWNER_ADMIN_EMAIL) {
      adminMinValidTokenTimeByUid.set(authCheck.uid, Date.now());
      ownerUnlock = issueAdminUnlockToken(
        authCheck.uid,
        authCheck.email,
        'owner',
        'password'
      );
    }

    res.json({
      ok: true,
      ...(ownerUnlock
        ? { unlockToken: ownerUnlock.token, expiresAt: ownerUnlock.expiresAt }
        : {}),
      members: buildAdminTeamResponseList(),
    });
  });

  // --- Dynamic PWA Manifest & Compliant PNG Icons (synced from Firestore siteConfig.pwaApp) ---
  interface LivePwaSettings {
    appName: string;
    shortName: string;
    logoUrl: string;
    themeColor: string;
    backgroundColor: string;
    description: string;
  }

  const DEFAULT_LIVE_PWA: LivePwaSettings = {
    appName: 'F. Gold & Fashion',
    shortName: 'F. Gold',
    logoUrl: '/app-logo.png',
    themeColor: '#6D2932',
    backgroundColor: '#FFFFFF',
    description:
      'Shop all departments in PKR at F. Gold & Fashion: boutique handbags, artificial jewellery, eastern & western dresses, baby garments, fragrance, and cosmetics.',
  };

  let cachedPwaSettings: { value: LivePwaSettings; fetchedAt: number } | null = null;
  const PWA_SETTINGS_CACHE_TTL_MS = 10_000;

  const normalizeHex = (raw: unknown, fallback: string): string => {
    const str = String(raw || '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(str) ? str.toUpperCase() : fallback;
  };

  const fetchLivePwaSettings = async (forceRefresh = false): Promise<LivePwaSettings> => {
    if (
      !forceRefresh &&
      cachedPwaSettings &&
      Date.now() - cachedPwaSettings.fetchedAt < PWA_SETTINGS_CACHE_TTL_MS
    ) {
      return cachedPwaSettings.value;
    }
    if (!firebaseProjectId || !firebaseWebApiKey) {
      return DEFAULT_LIVE_PWA;
    }
    try {
      const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseProjectId
      )}/databases/${encodeURIComponent(
        firebaseDatabaseId
      )}/documents/settings/siteConfig?key=${encodeURIComponent(firebaseWebApiKey)}`;
      const resp = await fetch(firestoreUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(6000),
      });
      if (!resp.ok) {
        return cachedPwaSettings?.value ?? DEFAULT_LIVE_PWA;
      }
      const docJson = (await resp.json()) as {
        fields?: {
          storeName?: { stringValue?: string };
          accentColor?: { stringValue?: string };
          seo?: { mapValue?: { fields?: { metaDescription?: { stringValue?: string } } } };
          pwaApp?: {
            mapValue?: {
              fields?: {
                appName?: { stringValue?: string };
                shortName?: { stringValue?: string };
                logoUrl?: { stringValue?: string };
                themeColor?: { stringValue?: string };
                backgroundColor?: { stringValue?: string };
              };
            };
          };
        };
      };
      const pwaFields = docJson.fields?.pwaApp?.mapValue?.fields;
      const storeName = String(docJson.fields?.storeName?.stringValue || '').trim();
      const appName =
        String(pwaFields?.appName?.stringValue || storeName || DEFAULT_LIVE_PWA.appName)
          .trim()
          .slice(0, 60) || DEFAULT_LIVE_PWA.appName;
      const rawShort = String(pwaFields?.shortName?.stringValue || '').trim();
      const shortName = (rawShort || appName).trim().slice(0, 12) || DEFAULT_LIVE_PWA.shortName;
      const logoUrl =
        String(pwaFields?.logoUrl?.stringValue || DEFAULT_LIVE_PWA.logoUrl)
          .trim()
          .slice(0, 350000) || DEFAULT_LIVE_PWA.logoUrl;
      const themeColor = normalizeHex(
        pwaFields?.themeColor?.stringValue || docJson.fields?.accentColor?.stringValue,
        DEFAULT_LIVE_PWA.themeColor
      );
      const backgroundColor = normalizeHex(
        pwaFields?.backgroundColor?.stringValue,
        DEFAULT_LIVE_PWA.backgroundColor
      );
      const description =
        String(
          docJson.fields?.seo?.mapValue?.fields?.metaDescription?.stringValue ||
            DEFAULT_LIVE_PWA.description
        )
          .trim()
          .slice(0, 320) || DEFAULT_LIVE_PWA.description;

      const resolved: LivePwaSettings = {
        appName,
        shortName,
        logoUrl,
        themeColor,
        backgroundColor,
        description,
      };
      cachedPwaSettings = { value: resolved, fetchedAt: Date.now() };
      return resolved;
    } catch {
      return cachedPwaSettings?.value ?? DEFAULT_LIVE_PWA;
    }
  };

  const computePwaVersion = (cfg: LivePwaSettings): string =>
    crypto
      .createHash('sha1')
      .update(
        `${cfg.appName}|${cfg.shortName}|${cfg.logoUrl}|${cfg.themeColor}|${cfg.backgroundColor}`
      )
      .digest('hex')
      .slice(0, 10);

  const resolvePublicAssetPath = (fileName: string): string => {
    const publicCandidate = path.resolve(__dirname, 'public', fileName);
    if (fs.existsSync(publicCandidate)) return publicCandidate;
    return path.resolve(__dirname, 'dist', fileName);
  };

  const isPrivateOrDisallowedHost = (rawHostname: string): boolean => {
    const host = rawHostname
      .trim()
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .replace(/\.+$/, '');
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^\d+$/.test(host) ||
      /^0x[0-9a-f]+$/i.test(host) ||
      /^0\d+\./.test(host) ||
      /^0\./.test(host) ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
      host === '::' ||
      host === '::1' ||
      /^::ffff:(0\.|10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|7f|0a|a9fe|c0a8|ac1[0-9a-f])/i.test(
        host
      ) ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80')
    ) {
      return true;
    }
    return false;
  };

  const isSafeExternalHttpUrl = (rawUrl: string, allowHttp = true): boolean => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.username || parsed.password) return false;
      if (allowHttp) {
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
      } else if (parsed.protocol !== 'https:') {
        return false;
      }
      return !isPrivateOrDisallowedHost(parsed.hostname);
    } catch {
      return false;
    }
  };

  const isSafeExternalLogoUrl = (rawUrl: string): boolean =>
    isSafeExternalHttpUrl(rawUrl, true);

  const resolveLogoSourceBuffer = async (logoUrl: string): Promise<Buffer | null> => {
    const trimmed = logoUrl.trim();
    if (!trimmed || trimmed === '/app-logo.png') {
      return null;
    }

    const dataMatch = /^data:image\/(png|jpeg|jpg|webp|gif|bmp);base64,(.+)$/i.exec(trimmed);
    if (dataMatch) {
      return Buffer.from(dataMatch[2], 'base64');
    }

    if (trimmed.startsWith('/api/media/c/')) {
      const urlObj = new URL(trimmed, 'http://localhost');
      const mediaId = path.basename(urlObj.pathname).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!mediaId) return null;
      const cacheBinPath = path.resolve(uploadsDir, `.cloud-${mediaId}.bin`);
      if (fs.existsSync(cacheBinPath)) {
        const cached = await fs.promises.readFile(cacheBinPath);
        if (cached.length > 0) return cached;
      }
      if (!firebaseProjectId || !firebaseWebApiKey) return null;
      const partsParam = Number(urlObj.searchParams.get('parts') || 1);
      const totalParts =
        Number.isInteger(partsParam) && partsParam >= 2 && partsParam <= 24 ? partsParam : 1;
      const fetchDoc = async (docId: string): Promise<Buffer | null> => {
        const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          firebaseProjectId
        )}/databases/${encodeURIComponent(
          firebaseDatabaseId
        )}/documents/publicMedia/${encodeURIComponent(docId)}?key=${encodeURIComponent(
          firebaseWebApiKey
        )}`;
        const resp = await fetch(docUrl, { signal: AbortSignal.timeout(10_000) });
        if (!resp.ok) return null;
        const docJson = (await resp.json()) as {
          fields?: { dataUrl?: { stringValue?: string } };
        };
        const rawData = docJson.fields?.dataUrl?.stringValue || '';
        const m = /^data:[^;]+;base64,(.+)$/.exec(rawData);
        return m ? Buffer.from(m[1], 'base64') : null;
      };
      if (totalParts > 1) {
        const bufs = await Promise.all(
          Array.from({ length: totalParts }, (_, i) => fetchDoc(`${mediaId}-p${i}`))
        );
        if (bufs.some((b) => !b || b.length === 0)) return null;
        return Buffer.concat(bufs as Buffer[]);
      }
      return fetchDoc(mediaId);
    }

    if (trimmed.startsWith('/uploads/')) {
      const cleanName = path.basename(trimmed.split('?')[0]);
      if (!cleanName || cleanName.startsWith('.')) return null;
      const diskPath = path.resolve(uploadsDir, cleanName);
      if (diskPath.startsWith(uploadsDir + path.sep) && fs.existsSync(diskPath)) {
        return fs.promises.readFile(diskPath);
      }
      return null;
    }

    if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/')) {
      const rel = trimmed.split('?')[0].replace(/^\/+/, '');
      const publicDir = path.resolve(__dirname, 'public');
      const srcAssetsDir = path.resolve(__dirname, 'src', 'assets');
      const localCandidates = [
        path.resolve(publicDir, rel),
        path.resolve(__dirname, rel),
      ];
      for (const candidate of localCandidates) {
        const withinPublic = candidate.startsWith(publicDir + path.sep);
        const withinSrcAssets = candidate.startsWith(srcAssetsDir + path.sep);
        if ((withinPublic || withinSrcAssets) && fs.existsSync(candidate)) {
          return fs.promises.readFile(candidate);
        }
      }
      return null;
    }

    if (isSafeExternalLogoUrl(trimmed)) {
      const resp = await fetch(trimmed, {
        method: 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) return null;
      const contentLen = Number(resp.headers.get('content-length') || 0);
      if (contentLen > 10 * 1024 * 1024) return null;
      const arrayBuf = await resp.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 10 * 1024 * 1024) {
        return null;
      }
      return Buffer.from(arrayBuf);
    }

    return null;
  };

  const handleManifestRequest: express.RequestHandler = async (req, res) => {
    const forceRefresh = typeof req.query.v === 'string' && req.query.v.length > 0;
    const pwa = await fetchLivePwaSettings(forceRefresh);
    const ver = computePwaVersion(pwa);
    const requestOrigin = resolveValidatedRequestOrigin(req);
    const scopeExtensionOrigins = Array.from(
      new Set(
        [
          requestOrigin,
          'https://mega-timer-dwk2q.firebaseapp.com',
          'https://ais-pre-bc5yzieuvqzuemmn6p6nfm-1007510665700.asia-east1.run.app',
        ].filter((origin): origin is string => Boolean(origin && origin.startsWith('https://')))
      )
    );
    const icon192Url = `/api/pwa/icon/192.png?v=${ver}`;

    const manifest = {
      id: '/',
      name: pwa.appName,
      short_name: pwa.shortName,
      description: pwa.description,
      lang: 'en-US',
      dir: 'ltr',
      theme_color: pwa.themeColor,
      background_color: pwa.backgroundColor,
      display: 'standalone',
      display_override: ['tabbed', 'window-controls-overlay', 'standalone', 'minimal-ui'],
      tab_strip: {
        home_tab: {
          scope_patterns: [{ pathname: '/' }],
        },
        new_tab_button: {
          url: '/?category=All#catalog',
        },
      },
      orientation: 'any',
      start_url: '/',
      scope: '/',
      categories: ['shopping', 'lifestyle', 'fashion'],
      iarc_rating_id: 'e84b072d-71b3-4d3e-86ae-31a8ce4e53b7',
      prefer_related_applications: false,
      related_applications: [
        {
          platform: 'play',
          url: 'https://play.google.com/store/apps/details?id=com.fgoldfashion.store',
          id: 'com.fgoldfashion.store',
        },
      ],
      scope_extensions: scopeExtensionOrigins.map((origin) => ({
        type: 'origin',
        origin,
      })),
      launch_handler: {
        client_mode: ['focus-existing', 'auto'],
      },
      edge_side_panel: {
        preferred_width: 480,
      },
      note_taking: {
        new_note_url: '/?note=new',
      },
      share_target: {
        action: '/',
        method: 'GET',
        params: {
          title: 'share_title',
          text: 'share_text',
          url: 'share_url',
        },
      },
      protocol_handlers: [
        {
          protocol: 'web+fgold',
          url: '/?link=%s',
        },
        {
          protocol: 'mailto',
          url: '/?mailto=%s',
        },
      ],
      file_handlers: [
        {
          action: '/',
          accept: {
            'application/json': ['.fgold', '.json'],
          },
        },
      ],
      shortcuts: [
        {
          name: 'Browse Catalog',
          short_name: 'Catalog',
          description: 'Explore all departments and new arrivals',
          url: '/?category=All#catalog',
          icons: [
            {
              src: icon192Url,
              sizes: '192x192',
              type: 'image/png',
            },
          ],
        },
        {
          name: 'Flash Sale Deals',
          short_name: 'Deals',
          description: 'Shop featured boutique deals and seasonal drops',
          url: '/#flash-sale',
          icons: [
            {
              src: icon192Url,
              sizes: '192x192',
              type: 'image/png',
            },
          ],
        },
        {
          name: 'My Account & Orders',
          short_name: 'Orders',
          description: 'Track orders, wishlist, and saved store details',
          url: '/?view=account#account',
          icons: [
            {
              src: icon192Url,
              sizes: '192x192',
              type: 'image/png',
            },
          ],
        },
        {
          name: 'Shopping Bag',
          short_name: 'Bag',
          description: 'Open your shopping bag and checkout',
          url: '/?view=cart',
          icons: [
            {
              src: icon192Url,
              sizes: '192x192',
              type: 'image/png',
            },
          ],
        },
      ],
      screenshots: [
        {
          src: '/pwa-screenshot-wide-1.png',
          sizes: '1280x720',
          type: 'image/png',
          form_factor: 'wide',
          label: `${pwa.appName} — All-Department Storefront`,
        },
        {
          src: '/pwa-screenshot-wide-2.png',
          sizes: '1280x720',
          type: 'image/png',
          form_factor: 'wide',
          label: `${pwa.appName} — Curated Collections & Deals`,
        },
        {
          src: '/pwa-screenshot-narrow-1.png',
          sizes: '720x1280',
          type: 'image/png',
          form_factor: 'narrow',
          label: `${pwa.appName} — Mobile Storefront & Dresses`,
        },
        {
          src: '/pwa-screenshot-narrow-2.png',
          sizes: '720x1280',
          type: 'image/png',
          form_factor: 'narrow',
          label: `${pwa.appName} — Artificial Jewellery & Accessories`,
        },
      ],
      widgets: [
        {
          name: `${pwa.appName} Highlights`,
          short_name: pwa.shortName,
          description: 'Quick boutique highlights and direct store access.',
          tag: 'fgold-highlights',
          template: 'fgold-highlights',
          ms_ac_template: '/api/pwa/widget-template.json',
          data: '/api/pwa/widget-data.json',
          type: 'application/json',
          screenshots: [
            {
              src: '/pwa-screenshot-wide-1.png',
              sizes: '1280x720',
              label: `${pwa.appName} Storefront Widget`,
            },
          ],
          icons: [
            {
              src: icon192Url,
              sizes: '192x192',
              type: 'image/png',
            },
          ],
          auth: false,
          update: 86400,
        },
      ],
      icons: [
        {
          src: `/api/pwa/icon/192.png?v=${ver}`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/pwa/icon/512.png?v=${ver}`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/pwa/icon/maskable-512.png?v=${ver}`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    };
    const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    const validatedOrigin = resolveValidatedRequestOrigin(req);
    if (reqOrigin && validatedOrigin && reqOrigin === validatedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', validatedOrigin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.status(200).send(JSON.stringify(manifest, null, 2));
  };

  app.get('/api/manifest.webmanifest', handleManifestRequest);
  app.get('/manifest.webmanifest', handleManifestRequest);

  app.get('/.well-known/web-app-origin-association', (req, res) => {
    const origin =
      resolveValidatedRequestOrigin(req) ||
      'https://ais-pre-bc5yzieuvqzuemmn6p6nfm-1007510665700.asia-east1.run.app';
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).json({
      web_apps: [
        {
          web_app_identity: `${origin}/manifest.webmanifest`,
        },
      ],
    });
  });

  app.get('/api/pwa/widget-template.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).json({
      type: 'AdaptiveCard',
      $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
      version: '1.5',
      body: [
        {
          type: 'TextBlock',
          text: '${appName}',
          weight: 'Bolder',
          size: 'Medium',
          wrap: true,
        },
        {
          type: 'TextBlock',
          text: '${description}',
          isSubtle: true,
          wrap: true,
        },
      ],
      actions: [
        {
          type: 'Action.OpenUrl',
          title: 'Open Store',
          url: '${storeUrl}',
        },
      ],
    });
  });

  app.get('/api/pwa/widget-data.json', async (_req, res) => {
    const pwa = await fetchLivePwaSettings(false);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.status(200).json({
      appName: pwa.appName,
      shortName: pwa.shortName,
      description: pwa.description,
      storeUrl: '/',
      updatedAt: new Date().toISOString(),
    });
  });

  app.get('/api/pwa/icon/:variant', async (req, res) => {
    const variant = String(req.params.variant || '').trim();
    const fallbackByVariant: Record<string, string> = {
      '192.png': 'pwa-192x192.png',
      '512.png': 'pwa-512x512.png',
      'maskable-512.png': 'pwa-maskable-512x512.png',
      'apple-touch-icon.png': 'apple-touch-icon.png',
    };
    const fallbackFile = fallbackByVariant[variant];
    if (!fallbackFile) {
      res.status(404).end();
      return;
    }

    const sendStaticFallback = () => {
      const staticPath = resolvePublicAssetPath(fallbackFile);
      if (!fs.existsSync(staticPath)) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(staticPath);
    };

    const forceRefresh = typeof req.query.v === 'string' && req.query.v.length > 0;
    const pwa = await fetchLivePwaSettings(forceRefresh);
    if (!pwa.logoUrl || pwa.logoUrl === '/app-logo.png') {
      sendStaticFallback();
      return;
    }

    const ver = computePwaVersion(pwa);
    const cacheOutPath = path.resolve(uploadsDir, `.pwa-icon-${ver}-${variant}`);
    try {
      if (fs.existsSync(cacheOutPath)) {
        const cached = await fs.promises.readFile(cacheOutPath);
        if (cached.length > 0) {
          res.setHeader('Content-Type', 'image/png');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.status(200).end(cached);
          return;
        }
      }
    } catch {
      // regenerate cleanly below
    }

    const sourceBuf = await resolveLogoSourceBuffer(pwa.logoUrl).catch(() => null);
    if (!sourceBuf || sourceBuf.length === 0) {
      sendStaticFallback();
      return;
    }

    const tmpInput = path.resolve(
      uploadsDir,
      `.pwa-src-${ver}-${crypto.randomBytes(4).toString('hex')}`
    );
    try {
      await fs.promises.writeFile(tmpInput, sourceBuf);
      const hexBg = pwa.backgroundColor.replace('#', '0x');
      let vfFilter = '';
      if (variant === '192.png') {
        vfFilter =
          'format=rgba,scale=192:192:force_original_aspect_ratio=decrease,pad=192:192:(ow-iw)/2:(oh-ih)/2:color=0x00000000';
      } else if (variant === '512.png') {
        vfFilter =
          'format=rgba,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000';
      } else if (variant === 'apple-touch-icon.png') {
        vfFilter = `format=rgba,scale=144:144:force_original_aspect_ratio=decrease,pad=180:180:(ow-iw)/2:(oh-ih)/2:color=${hexBg}`;
      } else {
        // maskable-512.png: keep logo inside central 75% safe zone (12.5% padding per side)
        vfFilter = `format=rgba,scale=384:384:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=${hexBg}`;
      }

      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', tmpInput, '-vf', vfFilter, '-frames:v', '1', cacheOutPath],
        { timeout: 15_000 }
      );
      const rendered = await fs.promises.readFile(cacheOutPath);
      if (rendered.length > 0) {
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.status(200).end(rendered);
        return;
      }
      sendStaticFallback();
    } catch {
      fs.unlink(cacheOutPath, () => {});
      sendStaticFallback();
    } finally {
      fs.unlink(tmpInput, () => {});
    }
  });

  // Monochrome transparent 96x96 PNG badge for Android notification status bar & header
  let cachedMonochromeBadgePng: Buffer | null = null;
  const getMonochromeBadgePng = (): Buffer => {
    if (cachedMonochromeBadgePng) return cachedMonochromeBadgePng;
    const size = 96;
    const rgba = Buffer.alloc(size * size * 4, 0);

    const setAlpha = (x: number, y: number, alpha: number) => {
      if (x < 0 || x >= size || y < 0 || y >= size) return;
      const clamped = Math.max(0, Math.min(255, Math.round(alpha)));
      const idx = (y * size + x) * 4;
      if (clamped > rgba[idx + 3]) {
        rgba[idx] = 255;
        rgba[idx + 1] = 255;
        rgba[idx + 2] = 255;
        rgba[idx + 3] = clamped;
      }
    };

    const distToSegment = (
      px: number,
      py: number,
      ax: number,
      ay: number,
      bx: number,
      by: number
    ): number => {
      const abx = bx - ax;
      const aby = by - ay;
      const apx = px - ax;
      const apy = py - ay;
      const lenSq = abx * abx + aby * aby;
      const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, (apx * abx + apy * aby) / lenSq));
      return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
    };

    const sdRoundedBox = (
      px: number,
      py: number,
      cx: number,
      cy: number,
      hx: number,
      hy: number,
      r: number
    ): number => {
      const dx = Math.abs(px - cx) - (hx - r);
      const dy = Math.abs(py - cy) - (hy - r);
      return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
    };

    // Draw luxury shopping bag silhouette + top handle arc + crisp inner diamond cut
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const px = x + 0.5;
        const py = y + 0.5;

        // Tapered boutique bag body centered at (48, 59)
        const bagTop = 34;
        const bagBottom = 84;
        const t = Math.max(0, Math.min(1, (py - bagTop) / (bagBottom - bagTop)));
        const halfW = 24 + t * 5;
        const bodySdf = sdRoundedBox(px, py, 48, 59, halfW, 25, 6);

        // Smooth top handle arch centered at (48, 34), radius 13, stroke half-width 3.2
        let handleAlpha = 0;
        if (py <= 36) {
          const ringDist = Math.abs(Math.hypot(px - 48, py - 34) - 13.5) - 3.2;
          handleAlpha = Math.max(0, Math.min(1, 0.7 - ringDist)) * 255;
        }

        // Inner cutout diamond facet at center of bag (48, 59) for sharp app identity
        const diamondDist =
          (Math.abs(px - 48) / 11 + Math.abs(py - 59) / 13 - 1) * 8.5;
        const bodyFill = Math.max(0, Math.min(1, 0.7 - bodySdf));
        const cutout = Math.max(0, Math.min(1, 0.7 + diamondDist));
        const bagAlpha = bodyFill * cutout * 255;

        // Tiny side dots/clasps connecting handle to bag
        const leftPin = distToSegment(px, py, 34.5, 34, 34.5, 40) - 2.6;
        const rightPin = distToSegment(px, py, 61.5, 34, 61.5, 40) - 2.6;
        const pinAlpha = Math.max(
          Math.max(0, Math.min(1, 0.7 - leftPin)) * 255,
          Math.max(0, Math.min(1, 0.7 - rightPin)) * 255
        );

        setAlpha(x, y, Math.max(bagAlpha, handleAlpha, pinAlpha));
      }
    }

    // Encode RGBA buffer as standard PNG
    const stride = size * 4;
    const rawScanlines = Buffer.alloc(size * (stride + 1));
    for (let y = 0; y < size; y += 1) {
      const rowOffset = y * (stride + 1);
      rawScanlines[rowOffset] = 0; // Filter type 0 (None)
      rgba.copy(rawScanlines, rowOffset + 1, y * stride, (y + 1) * stride);
    }

    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) {
        c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      crcTable[n] = c >>> 0;
    }
    const crc32 = (buf: Buffer): number => {
      let crc = 0xffffffff;
      for (let i = 0; i < buf.length; i += 1) {
        crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
      }
      return (crc ^ 0xffffffff) >>> 0;
    };

    const makeChunk = (type: string, data: Buffer): Buffer => {
      const typeBuf = Buffer.from(type, 'ascii');
      const lenBuf = Buffer.alloc(4);
      lenBuf.writeUInt32BE(data.length, 0);
      const crcBuf = Buffer.alloc(4);
      crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
      return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
    };

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0);
    ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    const compressed = zlib.deflateSync(rawScanlines, { level: 9 });
    cachedMonochromeBadgePng = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      makeChunk('IHDR', ihdr),
      makeChunk('IDAT', compressed),
      makeChunk('IEND', Buffer.alloc(0)),
    ]);
    return cachedMonochromeBadgePng;
  };

  app.get('/api/pwa/badge/96.png', (_req, res) => {
    const png = getMonochromeBadgePng();
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.status(200).end(png);
  });

  // --- Web Push Notifications Engine & Broadcast Routes (All Installed Phones) ---
  const vapidKeysFilePath = path.resolve(secureDataDir, 'vapid-keys.json');
  const pushSubsFilePath = path.resolve(secureDataDir, 'push-subscriptions.json');
  const pushHistoryFilePath = path.resolve(secureDataDir, 'push-history.json');
  const pushSubscribeRateLimits = new Map<string, { count: number; resetAt: number }>();

  interface StoredPushSubscriptionRecord {
    id: string;
    subscription: {
      endpoint: string;
      expirationTime?: number | null;
      keys: {
        p256dh: string;
        auth: string;
      };
    };
    platform: 'android' | 'ios' | 'desktop';
    isStandalone: boolean;
    updatedAt: string;
  }

  interface StoredPushHistoryEntry {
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

  const resolveVapidSubject = (rawSubject: string): string => {
    const trimmed = String(rawSubject || '').trim();
    const fallback = `mailto:${ADMIN_EMAIL}`;
    if (!trimmed) return fallback;
    const candidate =
      !trimmed.includes('://') && !trimmed.startsWith('mailto:') && trimmed.includes('@')
        ? `mailto:${trimmed}`
        : trimmed;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'mailto:' || parsed.protocol === 'https:') {
        return candidate;
      }
    } catch {
      // Invalid URL in VAPID_SUBJECT — fall back to admin mailto
    }
    return fallback;
  };

  const normalizeBase64Url = (raw: string): string =>
    String(raw || '')
      .trim()
      .replace(/^["']|["']$/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

  const isValidVapidKeyPair = (publicKey: string, privateKey: string): boolean => {
    try {
      const pubNorm = normalizeBase64Url(publicKey);
      const privNorm = normalizeBase64Url(privateKey);
      if (!pubNorm || !privNorm) return false;
      const pubBuf = Buffer.from(pubNorm, 'base64url');
      const privBuf = Buffer.from(privNorm, 'base64url');
      return pubBuf.length === 65 && pubBuf[0] === 0x04 && privBuf.length === 32;
    } catch {
      return false;
    }
  };

  const persistLocalVapidKeys = (publicKey: string, privateKey: string): void => {
    try {
      const tmp = `${vapidKeysFilePath}.tmp-${process.pid}`;
      fs.writeFileSync(
        tmp,
        JSON.stringify(
          {
            publicKey,
            privateKey,
            createdAt: new Date().toISOString(),
          },
          null,
          2
        ),
        { encoding: 'utf8', mode: 0o600 }
      );
      fs.renameSync(tmp, vapidKeysFilePath);
      try {
        fs.chmodSync(vapidKeysFilePath, 0o600);
      } catch {
        // ignore chmod errors
      }
    } catch {
      // ignore local disk write failures
    }
  };

  const getOrInitVapidKeys = (): {
    publicKey: string;
    privateKey: string;
    subject: string;
  } => {
    const envPublic = normalizeBase64Url(process.env.VAPID_PUBLIC_KEY || '');
    const envPrivate = normalizeBase64Url(process.env.VAPID_PRIVATE_KEY || '');
    const envSubject = resolveVapidSubject(String(process.env.VAPID_SUBJECT || ''));
    if (isValidVapidKeyPair(envPublic, envPrivate)) {
      return { publicKey: envPublic, privateKey: envPrivate, subject: envSubject };
    }
    try {
      if (fs.existsSync(vapidKeysFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(vapidKeysFilePath, 'utf8')) as {
          publicKey?: string;
          privateKey?: string;
        };
        const filePub = normalizeBase64Url(parsed.publicKey || '');
        const filePriv = normalizeBase64Url(parsed.privateKey || '');
        if (isValidVapidKeyPair(filePub, filePriv)) {
          return {
            publicKey: filePub,
            privateKey: filePriv,
            subject: envSubject,
          };
        }
      }
    } catch {
      // regenerate cleanly below
    }
    const generated = generateVAPIDKeys();
    persistLocalVapidKeys(generated.publicKey, generated.privateKey);
    return {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject: envSubject,
    };
  };

  let vapidConfig = getOrInitVapidKeys();
  try {
    setVapidDetails(
      vapidConfig.subject,
      vapidConfig.publicKey,
      vapidConfig.privateKey
    );
  } catch {
    const regenerated = generateVAPIDKeys();
    persistLocalVapidKeys(regenerated.publicKey, regenerated.privateKey);
    vapidConfig = {
      publicKey: regenerated.publicKey,
      privateKey: regenerated.privateKey,
      subject: `mailto:${ADMIN_EMAIL}`,
    };
    setVapidDetails(
      vapidConfig.subject,
      vapidConfig.publicKey,
      vapidConfig.privateKey
    );
  }

  const readPushSubscriptions = (): StoredPushSubscriptionRecord[] => {
    try {
      if (!fs.existsSync(pushSubsFilePath)) return [];
      const parsed = JSON.parse(fs.readFileSync(pushSubsFilePath, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const writePushSubscriptions = (list: StoredPushSubscriptionRecord[]): void => {
    const trimmed = list.slice(-5000);
    const tmp = `${pushSubsFilePath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmp, pushSubsFilePath);
    try {
      fs.chmodSync(pushSubsFilePath, 0o600);
    } catch {
      // ignore chmod errors
    }
  };

  const readPushHistory = (): StoredPushHistoryEntry[] => {
    try {
      if (!fs.existsSync(pushHistoryFilePath)) return [];
      const parsed = JSON.parse(fs.readFileSync(pushHistoryFilePath, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const writePushHistory = (list: StoredPushHistoryEntry[]): void => {
    const trimmed = list.slice(-30);
    const tmp = `${pushHistoryFilePath}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmp, pushHistoryFilePath);
    try {
      fs.chmodSync(pushHistoryFilePath, 0o600);
    } catch {
      // ignore chmod errors
    }
  };

  const isValidPushEndpointUrl = (rawEndpoint: string): boolean =>
    isSafeExternalHttpUrl(rawEndpoint, false);

  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, publicKey: vapidConfig.publicKey });
  });

  app.post('/api/push/subscribe', (req, res) => {
    const clientIp = getTrustedClientIp(req);
    const now = Date.now();
    if (pushSubscribeRateLimits.size > 5000) {
      for (const [k, v] of pushSubscribeRateLimits.entries()) {
        if (v.resetAt <= now) pushSubscribeRateLimits.delete(k);
      }
    }
    const rateState = pushSubscribeRateLimits.get(clientIp);
    if (rateState && rateState.resetAt > now) {
      if (rateState.count >= 40) {
        res.status(429).json({
          ok: false,
          reason: 'rate_limited',
          message: 'Too many subscription requests.',
        });
        return;
      }
      rateState.count += 1;
    } else {
      pushSubscribeRateLimits.set(clientIp, {
        count: 1,
        resetAt: now + 15 * 60 * 1000,
      });
    }

    const body = (req.body || {}) as {
      subscription?: {
        endpoint?: unknown;
        expirationTime?: unknown;
        keys?: { p256dh?: unknown; auth?: unknown };
      };
      platform?: unknown;
      isStandalone?: unknown;
    };

    const endpoint = String(body.subscription?.endpoint || '').trim().slice(0, 1200);
    const p256dh = String(body.subscription?.keys?.p256dh || '').trim();
    const authKey = String(body.subscription?.keys?.auth || '').trim();
    if (
      !isValidPushEndpointUrl(endpoint) ||
      p256dh.length < 16 ||
      p256dh.length > 300 ||
      authKey.length < 10 ||
      authKey.length > 200
    ) {
      res.status(400).json({
        ok: false,
        reason: 'invalid_push_subscription',
        message: 'Invalid browser push subscription payload.',
      });
      return;
    }

    const platform =
      body.platform === 'android' || body.platform === 'ios'
        ? body.platform
        : 'desktop';
    const id = crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 24);
    const current = readPushSubscriptions();
    const idx = current.findIndex((item) => item.id === id);
    const nextRecord: StoredPushSubscriptionRecord = {
      id,
      subscription: {
        endpoint,
        expirationTime:
          typeof body.subscription?.expirationTime === 'number'
            ? body.subscription.expirationTime
            : null,
        keys: { p256dh, auth: authKey },
      },
      platform,
      isStandalone: Boolean(body.isStandalone),
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) {
      current[idx] = nextRecord;
    } else {
      current.push(nextRecord);
    }
    writePushSubscriptions(current);
    res.json({ ok: true, id });
  });

  app.post('/api/push/unsubscribe', (req, res) => {
    const endpoint = String((req.body as { endpoint?: unknown })?.endpoint || '').trim();
    if (!endpoint) {
      res.json({ ok: true });
      return;
    }
    const id = crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 24);
    const remaining = readPushSubscriptions().filter((item) => item.id !== id);
    writePushSubscriptions(remaining);
    res.json({ ok: true });
  });

  app.get('/api/push/latest', (_req, res) => {
    const history = readPushHistory();
    const latest = history.length > 0 ? history[0] : null;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      latest: latest
        ? {
            id: latest.id,
            title: latest.title,
            body: latest.body,
            url: latest.url,
            imageUrl: latest.imageUrl,
            sentAt: latest.sentAt,
          }
        : null,
    });
  });

  app.get('/api/admin/push/stats', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (!authCheck.permissions.managePush) {
      res.status(403).json({ ok: false, reason: 'owner_admin_only' });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
        message: 'Unlock Admin Security with Biometrics or Password first.',
      });
      return;
    }

    const subs = readPushSubscriptions();
    const history = readPushHistory();
    res.json({
      ok: true,
      stats: {
        totalDevices: subs.length,
        standaloneDevices: subs.filter((s) => s.isStandalone).length,
        androidDevices: subs.filter((s) => s.platform === 'android').length,
        iosDevices: subs.filter((s) => s.platform === 'ios').length,
        desktopDevices: subs.filter((s) => s.platform === 'desktop').length,
        history,
      },
    });
  });

  app.post('/api/admin/push/send', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (!authCheck.permissions.managePush) {
      res.status(403).json({ ok: false, reason: 'owner_admin_only' });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
        message: 'Unlock Admin Security with Biometrics or Password first.',
      });
      return;
    }

    const pwa = await fetchLivePwaSettings(false);
    const body = (req.body || {}) as {
      title?: unknown;
      body?: unknown;
      url?: unknown;
      imageUrl?: unknown;
    };

    const sanitizePushText = (raw: unknown, maxLen: number): string =>
      String(raw ?? '')
        .replace(/[\r\n\t\u0000-\u001F\u007F]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxLen);

    const cleanTitle =
      sanitizePushText(body.title, 100) || pwa.appName;
    const cleanBody = sanitizePushText(body.body, 240);
    if (!cleanBody) {
      res.status(400).json({
        ok: false,
        reason: 'missing_notification_body',
        message: 'Enter a notification message before sending.',
      });
      return;
    }

    const rawTargetUrl = String(body.url || '/').trim();
    const safeUrl =
      rawTargetUrl.startsWith('/') && !rawTargetUrl.startsWith('//')
        ? rawTargetUrl.slice(0, 200)
        : '/';

    const rawImage = String(body.imageUrl || '').trim().slice(0, 350);
    let safeImageUrl: string | undefined;
    if (
      rawImage &&
      ((rawImage.startsWith('/uploads/') || rawImage.startsWith('/api/')) ||
        isSafeExternalLogoUrl(rawImage))
    ) {
      safeImageUrl = rawImage;
    }

    const pwaVer = computePwaVersion(pwa);
    const iconUrl = `/api/pwa/icon/192.png?v=${pwaVer}`;
    const badgeUrl = `/api/pwa/badge/96.png?v=${pwaVer}`;
    const entryId = `push-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const actionTitle = safeUrl.includes('catalog')
      ? 'Browse Catalog'
      : safeUrl.includes('voucher')
        ? 'View Deals'
        : safeUrl.includes('install')
          ? 'Open App'
          : 'Shop Now';

    const payloadJson = JSON.stringify({
      title: cleanTitle,
      body: cleanBody,
      url: safeUrl,
      icon: iconUrl,
      badge: badgeUrl,
      tag: entryId,
      timestamp: Date.now(),
      actionTitle,
      ...(safeImageUrl ? { image: safeImageUrl } : {}),
    });

    const subs = readPushSubscriptions();
    const expiredIds = new Set<string>();
    let delivered = 0;
    let failed = 0;

    await Promise.all(
      subs.map(async (device) => {
        try {
          await sendNotification(device.subscription, payloadJson, {
            TTL: 24 * 60 * 60,
            urgency: 'high',
          });
          delivered += 1;
        } catch (err: unknown) {
          const statusCode =
            typeof (err as { statusCode?: number })?.statusCode === 'number'
              ? (err as { statusCode: number }).statusCode
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            expiredIds.add(device.id);
          } else {
            failed += 1;
          }
        }
      })
    );

    if (expiredIds.size > 0) {
      writePushSubscriptions(subs.filter((s) => !expiredIds.has(s.id)));
    }

    const entry: StoredPushHistoryEntry = {
      id: entryId,
      title: cleanTitle,
      body: cleanBody,
      url: safeUrl,
      ...(safeImageUrl ? { imageUrl: safeImageUrl } : {}),
      sentAt: new Date().toISOString(),
      targeted: subs.length,
      delivered,
      removedExpired: expiredIds.size,
      failed,
    };

    const history = [entry, ...readPushHistory()].slice(0, 30);
    writePushHistory(history);

    res.json({ ok: true, entry });
  });

  app.post('/api/admin/push/test', async (req, res) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      res.status(authCheck.status).json({ ok: false, reason: authCheck.reason });
      return;
    }
    if (!authCheck.permissions.managePush) {
      res.status(403).json({ ok: false, reason: 'owner_admin_only' });
      return;
    }
    if (
      !verifyAdminUnlockToken(
        req.headers['x-admin-unlock-token'],
        authCheck.uid,
        authCheck.email,
        authCheck.role
      )
    ) {
      res.status(403).json({
        ok: false,
        reason: 'admin_biometric_or_password_required',
        message: 'Unlock Admin Security with Biometrics or Password first.',
      });
      return;
    }

    const pwa = await fetchLivePwaSettings(false);
    const body = (req.body || {}) as {
      endpoint?: unknown;
      title?: unknown;
      body?: unknown;
      url?: unknown;
      imageUrl?: unknown;
    };

    const sanitizePushText = (raw: unknown, maxLen: number): string =>
      String(raw ?? '')
        .replace(/[\r\n\t\u0000-\u001F\u007F]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxLen);

    const cleanTitle = sanitizePushText(body.title, 100) || pwa.appName;
    const cleanBody =
      sanitizePushText(body.body, 240) ||
      `New arrivals & exclusive offers are live now in ${pwa.appName}.`;
    const rawTargetUrl = String(body.url || '/').trim();
    const safeUrl =
      rawTargetUrl.startsWith('/') && !rawTargetUrl.startsWith('//')
        ? rawTargetUrl.slice(0, 200)
        : '/';
    const rawImage = String(body.imageUrl || '').trim().slice(0, 350);
    let safeImageUrl: string | undefined;
    if (
      rawImage &&
      (rawImage.startsWith('/uploads/') ||
        rawImage.startsWith('/api/') ||
        isSafeExternalLogoUrl(rawImage))
    ) {
      safeImageUrl = rawImage;
    }

    const pwaVer = computePwaVersion(pwa);
    const payloadJson = JSON.stringify({
      title: cleanTitle,
      body: cleanBody,
      url: safeUrl,
      icon: `/api/pwa/icon/192.png?v=${pwaVer}`,
      badge: `/api/pwa/badge/96.png?v=${pwaVer}`,
      tag: `test-${Date.now().toString(36)}`,
      timestamp: Date.now(),
      actionTitle: 'Shop Now',
      ...(safeImageUrl ? { image: safeImageUrl } : {}),
    });

    const requestedEndpoint = String(body.endpoint || '').trim();
    const subs = readPushSubscriptions();
    const targets = requestedEndpoint
      ? subs.filter((s) => s.subscription.endpoint === requestedEndpoint)
      : subs.slice(-1);

    if (targets.length === 0) {
      res.status(404).json({
        ok: false,
        reason: 'device_not_subscribed',
        message: 'This phone is not subscribed yet. Allow notifications first.',
      });
      return;
    }

    let delivered = 0;
    const expiredIds = new Set<string>();
    for (const device of targets) {
      try {
        await sendNotification(device.subscription, payloadJson, {
          TTL: 60 * 60,
          urgency: 'high',
        });
        delivered += 1;
      } catch (err: unknown) {
        const statusCode =
          typeof (err as { statusCode?: number })?.statusCode === 'number'
            ? (err as { statusCode: number }).statusCode
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.add(device.id);
        }
      }
    }

    if (expiredIds.size > 0) {
      writePushSubscriptions(subs.filter((s) => !expiredIds.has(s.id)));
    }

    res.json({ ok: delivered > 0, delivered, targeted: targets.length });
  });


  const whatsappNotifyRateLimits = new Map<string, { count: number; resetAt: number }>();

  const fetchServerWhatsAppStoreConfig = async (): Promise<{
    storeName: string;
    whatsappNumber: string;
  }> => {
    const fallback = { storeName: 'f. Gold & fashion', whatsappNumber: '' };
    if (!firebaseProjectId || !firebaseWebApiKey) return fallback;
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseProjectId
      )}/databases/${encodeURIComponent(
        firebaseDatabaseId
      )}/documents/settings/siteConfig?key=${encodeURIComponent(firebaseWebApiKey)}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!resp.ok) return fallback;
      const docJson = (await resp.json()) as {
        fields?: {
          storeName?: { stringValue?: string };
          socialLinks?: {
            mapValue?: {
              fields?: {
                whatsappNumber?: { stringValue?: string };
              };
            };
          };
        };
      };
      const storeName =
        String(docJson.fields?.storeName?.stringValue || '').trim().slice(0, 100) ||
        fallback.storeName;
      const whatsappNumber = normalizeWhatsAppDigits(
        String(docJson.fields?.socialLinks?.mapValue?.fields?.whatsappNumber?.stringValue || '')
      );
      return { storeName, whatsappNumber };
    } catch {
      return fallback;
    }
  };

  const verifyOrderTrackingExistsInFirestore = async (
    rawOrderNumber: string
  ): Promise<boolean> => {
    if (!firebaseProjectId || !firebaseWebApiKey) return false;
    const normalizedId = rawOrderNumber
      .trim()
      .replace(/^#/, '')
      .replace(/\s+/g, '-')
      .toUpperCase()
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .slice(0, 32);
    if (!normalizedId || normalizedId.length < 3) return false;
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseProjectId
      )}/databases/${encodeURIComponent(
        firebaseDatabaseId
      )}/documents/orderTracking/${encodeURIComponent(normalizedId)}?key=${encodeURIComponent(
        firebaseWebApiKey
      )}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
      return resp.ok;
    } catch {
      return false;
    }
  };

  app.post('/api/orders/whatsapp-notify', async (req, res) => {
    try {
      const clientIp = getTrustedClientIp(req);
      const now = Date.now();
      if (whatsappNotifyRateLimits.size > 5000) {
        for (const [k, v] of whatsappNotifyRateLimits.entries()) {
          if (v.resetAt <= now) whatsappNotifyRateLimits.delete(k);
        }
      }
      const rateState = whatsappNotifyRateLimits.get(clientIp);
      if (rateState && rateState.resetAt > now) {
        if (rateState.count >= 15) {
          res.status(429).json({
            ok: false,
            deliveredAutomatically: false,
            reason: 'rate_limited',
          });
          return;
        }
        rateState.count += 1;
      } else {
        whatsappNotifyRateLimits.set(clientIp, {
          count: 1,
          resetAt: now + 15 * 60 * 1000,
        });
      }

      const body = req.body as {
        order?: unknown;
      };

      if (!isValidOrderPayload(body?.order)) {
        res.status(400).json({
          ok: false,
          deliveredAutomatically: false,
          reason: 'invalid_order_payload',
        });
        return;
      }

      const order = body.order;
      const orderExists = await verifyOrderTrackingExistsInFirestore(order.orderNumber);
      if (!orderExists) {
        res.status(403).json({
          ok: false,
          deliveredAutomatically: false,
          reason: 'unverified_order',
        });
        return;
      }

      const serverStoreCfg = await fetchServerWhatsAppStoreConfig();
      const storeName = serverStoreCfg.storeName;
      const recipientPhone =
        normalizeWhatsAppDigits(process.env.WHATSAPP_STORE_RECIPIENT || '') ||
        serverStoreCfg.whatsappNumber;

      const message = buildOrderWhatsAppText(order, storeName);
      const webhookUrl = (process.env.WHATSAPP_WEBHOOK_URL || '').trim();
      const cloudToken = (process.env.WHATSAPP_CLOUD_ACCESS_TOKEN || '').trim();
      const cloudPhoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
      const callMeBotKey = (process.env.CALLMEBOT_API_KEY || '').trim();

      if (webhookUrl && isSafeExternalLogoUrl(webhookUrl)) {
        const resp = await fetch(webhookUrl, {
          method: 'POST',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'new_order',
            storeName,
            recipientPhone,
            message,
            order,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!resp.ok) {
          res.json({
            ok: true,
            deliveredAutomatically: false,
            recipientConfigured: Boolean(recipientPhone),
            reason: 'webhook_failed',
          });
          return;
        }
        res.json({
          ok: true,
          deliveredAutomatically: true,
          provider: 'webhook',
          recipientConfigured: Boolean(recipientPhone),
        });
        return;
      }

      if (cloudToken && cloudPhoneId && recipientPhone) {
        const graphUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(cloudPhoneId)}/messages`;
        const resp = await fetch(graphUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cloudToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: recipientPhone,
            type: 'text',
            text: { preview_url: false, body: message },
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!resp.ok) {
          res.json({
            ok: true,
            deliveredAutomatically: false,
            recipientConfigured: true,
            reason: 'whatsapp_cloud_failed',
          });
          return;
        }
        res.json({
          ok: true,
          deliveredAutomatically: true,
          provider: 'whatsapp_cloud_api',
          recipientConfigured: true,
        });
        return;
      }

      if (callMeBotKey && recipientPhone) {
        const botUrl = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
          recipientPhone
        )}&text=${encodeURIComponent(message)}&apikey=${encodeURIComponent(callMeBotKey)}`;
        const resp = await fetch(botUrl, { signal: AbortSignal.timeout(8000) });
        if (!resp.ok) {
          res.json({
            ok: true,
            deliveredAutomatically: false,
            recipientConfigured: true,
            reason: 'callmebot_failed',
          });
          return;
        }
        res.json({
          ok: true,
          deliveredAutomatically: true,
          provider: 'callmebot',
          recipientConfigured: true,
        });
        return;
      }

      res.json({
        ok: true,
        deliveredAutomatically: false,
        recipientConfigured: Boolean(recipientPhone),
        reason: 'automation_credentials_not_configured',
      });
    } catch {
      res.status(500).json({
        ok: false,
        deliveredAutomatically: false,
        recipientConfigured: false,
        reason: 'server_error',
      });
    }
  });

  // Google Search & Maps grounded parcel delivery lookup endpoint
  interface CachedDeliveryEntry {
    expiresAt: number;
    result: Record<string, unknown>;
  }
  const deliveryRatesCache = new Map<string, CachedDeliveryEntry>();
  const deliveryRateLimits = new Map<string, { count: number; resetAt: number }>();

  const sanitizeDeliveryField = (raw: unknown, maxLen: number): string =>
    String(raw ?? '')
      .replace(/[\r\n\t\u0000-\u001F\u007F]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);

  const isSafeWebUri = (raw: unknown): raw is string => {
    if (typeof raw !== 'string') return false;
    try {
      const parsed = new URL(raw.trim());
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  };

  app.post('/api/delivery/google-rates', async (req, res) => {
    const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        reason: 'gemini_api_key_missing',
        message:
          'Google delivery lookup is not configured on this server (missing GEMINI_API_KEY). Configure GEMINI_API_KEY in server environment variables.',
      });
      return;
    }

    const body = (req.body || {}) as {
      latitude?: unknown;
      longitude?: unknown;
      address?: unknown;
      city?: unknown;
      postalCode?: unknown;
      originCity?: unknown;
      weightKg?: unknown;
    };

    const hasLat = body.latitude !== undefined && body.latitude !== null && body.latitude !== '';
    const hasLng = body.longitude !== undefined && body.longitude !== null && body.longitude !== '';
    const latitude = hasLat ? Number(body.latitude) : undefined;
    const longitude = hasLng ? Number(body.longitude) : undefined;

    if (
      (latitude !== undefined && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) ||
      (longitude !== undefined && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) ||
      (latitude !== undefined) !== (longitude !== undefined)
    ) {
      res.status(400).json({
        ok: false,
        reason: 'invalid_coordinates',
        message: 'Provide valid GPS latitude and longitude coordinates.',
      });
      return;
    }

    const rawAddress = sanitizeDeliveryField(body.address, 140);
    const rawCity = sanitizeDeliveryField(body.city, 80);
    const rawPostalCode = sanitizeDeliveryField(body.postalCode, 24);
    const originCity = sanitizeDeliveryField(body.originCity, 80) || 'Lahore';
    const rawWeight = Number(body.weightKg);
    const weightKg = Number.isFinite(rawWeight)
      ? Math.round(Math.max(0.1, Math.min(100, rawWeight)) * 10) / 10
      : 0.5;

    if (latitude === undefined && !rawCity && !rawAddress && !rawPostalCode) {
      res.status(400).json({
        ok: false,
        reason: 'location_required',
        message: 'Share GPS location or enter a delivery city / address first.',
      });
      return;
    }

    const cacheKey = JSON.stringify({
      lat: latitude !== undefined ? Number(latitude.toFixed(3)) : null,
      lng: longitude !== undefined ? Number(longitude.toFixed(3)) : null,
      addr: latitude === undefined ? rawAddress.toLowerCase() : '',
      city: rawCity.toLowerCase(),
      postal: rawPostalCode.toLowerCase(),
      origin: originCity.toLowerCase(),
      wt: weightKg,
    });

    const cachedEntry = deliveryRatesCache.get(cacheKey);
    if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
      res.json({
        ok: true,
        result: { ...cachedEntry.result, cached: true },
      });
      return;
    }

    // Rate-limit only uncached Google API lookups per client IP
    const clientIp = getTrustedClientIp(req);
    const now = Date.now();
    if (deliveryRateLimits.size > 5000) {
      for (const [k, v] of deliveryRateLimits.entries()) {
        if (v.resetAt <= now) deliveryRateLimits.delete(k);
      }
    }
    const bucket = deliveryRateLimits.get(clientIp);
    if (!bucket || bucket.resetAt <= now) {
      deliveryRateLimits.set(clientIp, { count: 1, resetAt: now + 5 * 60 * 1000 });
    } else if (bucket.count >= 25) {
      res.status(429).json({
        ok: false,
        reason: 'rate_limit_exceeded',
        message: 'Too many delivery lookups in a short period. Please wait a minute and try again.',
      });
      return;
    } else {
      bucket.count += 1;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    try {
      const seenSources = new Map<
        string,
        { title: string; uri: string; sourceType: 'search' | 'maps' }
      >();

      let locationInfo = {
        streetAddress: rawAddress,
        area: '',
        city: rawCity,
        province: '',
        postalCode: rawPostalCode,
        country: 'Pakistan',
        formattedLocation: [rawAddress, rawCity, rawPostalCode].filter(Boolean).join(', '),
        latitude,
        longitude,
        resolvedVia: (latitude !== undefined ? 'gps-maps' : 'address-input') as
          | 'gps-maps'
          | 'address-input',
      };

      // Step 1: When GPS coordinates are provided, resolve precise address & city via Google Maps grounding
      if (latitude !== undefined && longitude !== undefined) {
        const mapsResponse = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents:
            'Identify the exact street address, neighborhood/area/sector, city, province/state, postal code, and country at these GPS coordinates for parcel delivery.',
          config: {
            tools: [{ googleMaps: {} }],
            toolConfig: {
              retrievalConfig: {
                latLng: { latitude, longitude },
              },
            },
          },
        });

        const mapsChunks =
          mapsResponse.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
        for (const chunk of mapsChunks as Array<{
          maps?: { uri?: string; title?: string };
        }>) {
          if (chunk.maps?.uri && isSafeWebUri(chunk.maps.uri)) {
            seenSources.set(chunk.maps.uri, {
              title: sanitizeDeliveryField(chunk.maps.title, 100) || 'Google Maps Location',
              uri: chunk.maps.uri.trim(),
              sourceType: 'maps',
            });
          }
        }

        const mapsRawText = String(mapsResponse.text || '').trim();
        if (mapsRawText) {
          const parsedLocResp = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Extract structured delivery address fields from the Google Maps location description below. Leave empty string if unknown.\n\n${mapsRawText}`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  streetAddress: { type: Type.STRING },
                  area: { type: Type.STRING },
                  city: { type: Type.STRING },
                  province: { type: Type.STRING },
                  postalCode: { type: Type.STRING },
                  country: { type: Type.STRING },
                  formattedLocation: { type: Type.STRING },
                },
                required: [
                  'streetAddress',
                  'area',
                  'city',
                  'province',
                  'postalCode',
                  'country',
                  'formattedLocation',
                ],
              },
            },
          });

          try {
            const parsedLoc = JSON.parse(String(parsedLocResp.text || '{}')) as Record<
              string,
              unknown
            >;
            const resolvedStreet =
              sanitizeDeliveryField(parsedLoc.streetAddress, 120) ||
              sanitizeDeliveryField(parsedLoc.area, 80) ||
              rawAddress;
            const resolvedCity =
              sanitizeDeliveryField(parsedLoc.city, 80) ||
              sanitizeDeliveryField(parsedLoc.area, 80) ||
              rawCity;
            const resolvedArea = sanitizeDeliveryField(parsedLoc.area, 80);
            const resolvedProvince = sanitizeDeliveryField(parsedLoc.province, 60);
            const resolvedPostal =
              sanitizeDeliveryField(parsedLoc.postalCode, 20) || rawPostalCode;
            const resolvedCountry =
              sanitizeDeliveryField(parsedLoc.country, 60) || 'Pakistan';
            const resolvedFormatted =
              sanitizeDeliveryField(parsedLoc.formattedLocation, 160) ||
              [resolvedStreet, resolvedCity, resolvedCountry].filter(Boolean).join(', ');

            locationInfo = {
              streetAddress: resolvedStreet,
              area: resolvedArea,
              city: resolvedCity,
              province: resolvedProvince,
              postalCode: resolvedPostal,
              country: resolvedCountry,
              formattedLocation: resolvedFormatted,
              latitude,
              longitude,
              resolvedVia: 'gps-maps',
            };
          } catch {
            // Keep basic formatted GPS coordinates if schema parse failed
          }
        }
      }

      const destinationSummary =
        [
          locationInfo.streetAddress,
          locationInfo.area,
          locationInfo.city,
          locationInfo.province,
          locationInfo.postalCode,
          locationInfo.country,
        ]
          .filter(Boolean)
          .join(', ') || `${latitude}, ${longitude}`;

      // Step 2: Collect live parcel courier delivery tariffs from Google Search for Origin -> Destination
      const searchPrompt = [
        `Search Google for current parcel courier delivery charges and shipping tariffs from "${originCity}" to destination "${destinationSummary}" for an e-commerce fashion/jewelry parcel weighing ${weightKg} kg.`,
        'Check major Pakistan domestic couriers (such as TCS Express, Leopards Courier, Trax, M&P Express, PostEx, Pakistan Post, Daewoo FastEx) if the destination is in Pakistan, or international express couriers (DHL, FedEx, UPS) converted to PKR if outside Pakistan.',
        'Include city/zone classification (Same City / Intra-Province / Inter-City / Remote Area / International), base weight allowance, extra per-kg charge, Cash on Delivery (COD) support, estimated delivery time, and realistic fee in Pakistani Rupees (PKR integer).',
        'Return ONLY a single valid JSON object (no markdown fences) with this structure:',
        '{"resolvedDestination":{"city":"","province":"","postalCode":"","country":"","formattedLocation":""},"zoneSummary":"","summaryNote":"","couriers":[{"courier":"","serviceName":"","estimatedFeePkr":0,"minFeePkr":0,"maxFeePkr":0,"estimatedDays":"","baseWeightKg":0.5,"extraPerKgPkr":0,"codAvailable":true,"notes":""}]}',
      ].join('\n');

      const searchResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: searchPrompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const groundingMeta = searchResponse.candidates?.[0]?.groundingMetadata;
      const searchChunks = groundingMeta?.groundingChunks ?? [];
      for (const chunk of searchChunks as Array<{
        web?: { uri?: string; title?: string };
      }>) {
        if (chunk.web?.uri && isSafeWebUri(chunk.web.uri)) {
          seenSources.set(chunk.web.uri, {
            title: sanitizeDeliveryField(chunk.web.title, 100) || 'Google Search Source',
            uri: chunk.web.uri.trim(),
            sourceType: 'search',
          });
        }
      }

      const searchQueries = Array.isArray(groundingMeta?.webSearchQueries)
        ? groundingMeta.webSearchQueries
            .map((q) => sanitizeDeliveryField(q, 120))
            .filter(Boolean)
            .slice(0, 8)
        : [];

      const rawSearchText = String(searchResponse.text || '').trim();
      if (!rawSearchText) {
        res.status(502).json({
          ok: false,
          reason: 'empty_google_search_response',
          message: 'Google did not return parcel delivery data for that location. Try adding a city name.',
        });
        return;
      }

      const extractJsonCandidate = (text: string): Record<string, unknown> | null => {
        const cleaned = text
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        try {
          return JSON.parse(cleaned) as Record<string, unknown>;
        } catch {
          const firstBrace = cleaned.indexOf('{');
          const lastBrace = cleaned.lastIndexOf('}');
          if (firstBrace >= 0 && lastBrace > firstBrace) {
            try {
              return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<
                string,
                unknown
              >;
            } catch {
              return null;
            }
          }
          return null;
        }
      };

      let structuredRates = extractJsonCandidate(rawSearchText);
      if (
        !structuredRates ||
        !Array.isArray(structuredRates.couriers) ||
        structuredRates.couriers.length === 0
      ) {
        const normalizeResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Convert this Google Search courier rate report into structured JSON matching the schema. Use integer PKR fees and preserve every courier mentioned.\n\n${rawSearchText}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                resolvedDestination: {
                  type: Type.OBJECT,
                  properties: {
                    city: { type: Type.STRING },
                    province: { type: Type.STRING },
                    postalCode: { type: Type.STRING },
                    country: { type: Type.STRING },
                    formattedLocation: { type: Type.STRING },
                  },
                },
                zoneSummary: { type: Type.STRING },
                summaryNote: { type: Type.STRING },
                couriers: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      courier: { type: Type.STRING },
                      serviceName: { type: Type.STRING },
                      estimatedFeePkr: { type: Type.INTEGER },
                      minFeePkr: { type: Type.INTEGER },
                      maxFeePkr: { type: Type.INTEGER },
                      estimatedDays: { type: Type.STRING },
                      baseWeightKg: { type: Type.NUMBER },
                      extraPerKgPkr: { type: Type.INTEGER },
                      codAvailable: { type: Type.BOOLEAN },
                      notes: { type: Type.STRING },
                    },
                    required: [
                      'courier',
                      'serviceName',
                      'estimatedFeePkr',
                      'estimatedDays',
                      'codAvailable',
                    ],
                  },
                },
              },
              required: ['zoneSummary', 'summaryNote', 'couriers'],
            },
          },
        });
        structuredRates = extractJsonCandidate(String(normalizeResp.text || ''));
      }

      const rawCouriers = Array.isArray(structuredRates?.couriers)
        ? (structuredRates.couriers as Array<Record<string, unknown>>)
        : [];

      const couriers = rawCouriers
        .map((c) => {
          const fee = Math.max(0, Math.round(Number(c.estimatedFeePkr) || 0));
          const minFee = Math.max(0, Math.round(Number(c.minFeePkr) || fee));
          const maxFee = Math.max(minFee, Math.round(Number(c.maxFeePkr) || fee));
          const courierName = sanitizeDeliveryField(c.courier, 60);
          if (!courierName || fee <= 0) return null;
          return {
            courier: courierName,
            serviceName:
              sanitizeDeliveryField(c.serviceName, 70) || 'Standard Parcel',
            estimatedFeePkr: fee,
            minFeePkr: minFee,
            maxFeePkr: maxFee,
            estimatedDays:
              sanitizeDeliveryField(c.estimatedDays, 40) || '2-4 business days',
            baseWeightKg: Math.max(0.25, Math.min(20, Number(c.baseWeightKg) || 0.5)),
            extraPerKgPkr: Math.max(0, Math.round(Number(c.extraPerKgPkr) || 0)),
            codAvailable: c.codAvailable !== false,
            notes: sanitizeDeliveryField(c.notes, 160),
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
        .slice(0, 10);

      if (couriers.length === 0) {
        res.status(502).json({
          ok: false,
          reason: 'no_courier_rates_found',
          message:
            'Could not extract valid PKR parcel courier rates from Google for this location. Try specifying a nearby major city.',
        });
        return;
      }

      const resolvedDest =
        structuredRates?.resolvedDestination &&
        typeof structuredRates.resolvedDestination === 'object'
          ? (structuredRates.resolvedDestination as Record<string, unknown>)
          : {};

      if (!locationInfo.city && resolvedDest.city) {
        locationInfo.city = sanitizeDeliveryField(resolvedDest.city, 80);
      }
      if (!locationInfo.province && resolvedDest.province) {
        locationInfo.province = sanitizeDeliveryField(resolvedDest.province, 60);
      }
      if (!locationInfo.postalCode && resolvedDest.postalCode) {
        locationInfo.postalCode = sanitizeDeliveryField(resolvedDest.postalCode, 20);
      }
      if (!locationInfo.country && resolvedDest.country) {
        locationInfo.country = sanitizeDeliveryField(resolvedDest.country, 60);
      }
      if (!locationInfo.formattedLocation && resolvedDest.formattedLocation) {
        locationInfo.formattedLocation = sanitizeDeliveryField(
          resolvedDest.formattedLocation,
          160
        );
      }

      // Select best-value (lowest reliable fee with COD if domestic) as recommended default
      const sortedByValue = [...couriers].sort(
        (a, b) => a.estimatedFeePkr - b.estimatedFeePkr
      );
      const recommended = sortedByValue[0];

      const resultPayload = {
        originCity,
        location: locationInfo,
        weightKg,
        zoneSummary:
          sanitizeDeliveryField(structuredRates?.zoneSummary, 140) ||
          `${originCity} to ${locationInfo.city || destinationSummary}`,
        recommendedCourier: recommended.courier,
        recommendedFeePkr: recommended.estimatedFeePkr,
        couriers,
        summaryNote:
          sanitizeDeliveryField(structuredRates?.summaryNote, 320) ||
          `Collected ${couriers.length} parcel courier options from Google for ${weightKg} kg parcel.`,
        sources: Array.from(seenSources.values()).slice(0, 12),
        searchQueries,
        fetchedAt: new Date().toISOString(),
      };

      if (deliveryRatesCache.size >= 200) {
        const oldestKey = deliveryRatesCache.keys().next().value;
        if (oldestKey) deliveryRatesCache.delete(oldestKey);
      }
      deliveryRatesCache.set(cacheKey, {
        expiresAt: Date.now() + 15 * 60 * 1000,
        result: resultPayload,
      });

      res.json({
        ok: true,
        result: resultPayload,
      });
    } catch (err) {
      let readableErr = err instanceof Error ? err.message : '';
      try {
        const parsedErr = JSON.parse(readableErr) as {
          error?: { message?: string };
          message?: string;
        };
        if (parsedErr?.error?.message) {
          readableErr = parsedErr.error.message;
        } else if (parsedErr?.message) {
          readableErr = parsedErr.message;
        }
      } catch {
        // Keep plain error text
      }
      const cleanReadable = sanitizeDeliveryField(readableErr, 180);
      res.status(502).json({
        ok: false,
        reason: 'google_delivery_lookup_failed',
        message: cleanReadable
          ? `Google delivery lookup failed: ${cleanReadable}`
          : 'Google delivery lookup failed right now. Please try again.',
      });
    }
  });

  // --- Google Search Engine Optimization (/robots.txt, /sitemap.xml & Dynamic Meta/Schema Injection) ---
  interface LiveSeoSnapshot {
    storeName: string;
    metaTitle: string;
    metaDescription: string;
    keywords: string;
    canonicalUrl: string;
    city: string;
    country: string;
    allowIndexing: boolean;
    products: Array<{
      id: string;
      name: string;
      category: string;
      description: string;
      price: number;
    }>;
    fetchedAt: number;
  }

  let cachedSeoSnapshot: LiveSeoSnapshot | null = null;
  let seoRefreshInFlight: Promise<LiveSeoSnapshot> | null = null;

  const refreshSeoSnapshot = async (): Promise<LiveSeoSnapshot> => {
    if (seoRefreshInFlight) return seoRefreshInFlight;
    const now = Date.now();
    const fallbackSnapshot: LiveSeoSnapshot = {
      storeName: cachedSeoSnapshot?.storeName || 'F. Gold & Fashion',
      metaTitle:
        cachedSeoSnapshot?.metaTitle ||
        'F. Gold & Fashion (fgoldfashion.ai) — Boutique, Jewellery & Lifestyle Store',
      metaDescription:
        cachedSeoSnapshot?.metaDescription ||
        'Shop F. Gold & Fashion (fgoldfashion.ai) in PKR: boutique bridal & party wear, artificial jewellery, eastern & western dresses, kids garments, fragrance & cosmetics.',
      keywords:
        cachedSeoSnapshot?.keywords ||
        'fgoldfashion.ai, fgoldfashion, F. Gold & Fashion, department store Pakistan, boutique handbags, artificial jewellery, bridal dresses, western wear, cosmetics PKR',
      canonicalUrl: cachedSeoSnapshot?.canonicalUrl || '',
      city: cachedSeoSnapshot?.city || 'Lahore',
      country: cachedSeoSnapshot?.country || 'Pakistan',
      allowIndexing: cachedSeoSnapshot?.allowIndexing ?? true,
      products: cachedSeoSnapshot?.products || [],
      fetchedAt: now,
    };

    if (!firebaseProjectId || !firebaseWebApiKey) {
      cachedSeoSnapshot = fallbackSnapshot;
      return fallbackSnapshot;
    }

    seoRefreshInFlight = (async () => {
      try {
        const [cfgResp, prodResp] = await Promise.all([
          fetch(
            `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
              firebaseProjectId
            )}/databases/${encodeURIComponent(
              firebaseDatabaseId
            )}/documents/settings/siteConfig?key=${encodeURIComponent(firebaseWebApiKey)}`,
            { signal: AbortSignal.timeout(700) }
          ),
          fetch(
            `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
              firebaseProjectId
            )}/databases/${encodeURIComponent(
              firebaseDatabaseId
            )}/documents/products?pageSize=40&key=${encodeURIComponent(firebaseWebApiKey)}`,
            { signal: AbortSignal.timeout(700) }
          ),
        ]);

      if (cfgResp.ok) {
        const cfgJson = (await cfgResp.json()) as {
          fields?: {
            storeName?: { stringValue?: string };
            seo?: {
              mapValue?: {
                fields?: {
                  metaTitle?: { stringValue?: string };
                  metaDescription?: { stringValue?: string };
                  keywords?: { stringValue?: string };
                  canonicalUrl?: { stringValue?: string };
                  city?: { stringValue?: string };
                  country?: { stringValue?: string };
                  allowIndexing?: { booleanValue?: boolean };
                };
              };
            };
          };
        };
        const seoFields = cfgJson.fields?.seo?.mapValue?.fields;
        if (cfgJson.fields?.storeName?.stringValue) {
          fallbackSnapshot.storeName = cfgJson.fields.storeName.stringValue.trim();
        }
        if (seoFields?.metaTitle?.stringValue) {
          fallbackSnapshot.metaTitle = seoFields.metaTitle.stringValue.trim();
        }
        if (seoFields?.metaDescription?.stringValue) {
          fallbackSnapshot.metaDescription = seoFields.metaDescription.stringValue.trim();
        }
        if (seoFields?.keywords?.stringValue) {
          fallbackSnapshot.keywords = seoFields.keywords.stringValue.trim();
        }
        if (seoFields?.canonicalUrl?.stringValue) {
          fallbackSnapshot.canonicalUrl = seoFields.canonicalUrl.stringValue.trim();
        }
        if (seoFields?.city?.stringValue) {
          fallbackSnapshot.city = seoFields.city.stringValue.trim();
        }
        if (seoFields?.country?.stringValue) {
          fallbackSnapshot.country = seoFields.country.stringValue.trim();
        }
        if (typeof seoFields?.allowIndexing?.booleanValue === 'boolean') {
          fallbackSnapshot.allowIndexing = seoFields.allowIndexing.booleanValue;
        }
      }

      if (prodResp.ok) {
        const prodJson = (await prodResp.json()) as {
          documents?: Array<{
            name?: string;
            fields?: {
              id?: { stringValue?: string };
              name?: { stringValue?: string };
              category?: { stringValue?: string };
              description?: { stringValue?: string };
              price?: { integerValue?: string; doubleValue?: number };
            };
          }>;
        };
        if (Array.isArray(prodJson.documents)) {
          fallbackSnapshot.products = prodJson.documents
            .map((d) => {
              const id =
                d.fields?.id?.stringValue ||
                (d.name ? d.name.split('/').pop() || '' : '');
              const price =
                typeof d.fields?.price?.doubleValue === 'number'
                  ? d.fields.price.doubleValue
                  : Number(d.fields?.price?.integerValue || 0);
              return {
                id: id.trim(),
                name: String(d.fields?.name?.stringValue || '').trim(),
                category: String(d.fields?.category?.stringValue || '').trim(),
                description: String(d.fields?.description?.stringValue || '').trim(),
                price: Number.isFinite(price) ? price : 0,
              };
            })
            .filter((p) => p.id && p.name);
        }
      }
      } catch {
        // Use fallback snapshot quietly
      }

      cachedSeoSnapshot = fallbackSnapshot;
      return fallbackSnapshot;
    })().finally(() => {
      seoRefreshInFlight = null;
    });

    return seoRefreshInFlight;
  };

  const getLiveSeoSnapshot = async (): Promise<LiveSeoSnapshot> => {
    const now = Date.now();
    if (cachedSeoSnapshot) {
      if (now - cachedSeoSnapshot.fetchedAt >= 60_000) {
        void refreshSeoSnapshot();
      }
      return cachedSeoSnapshot;
    }
    return refreshSeoSnapshot();
  };

  const escapeHtmlAttr = (val: string): string =>
    val
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const escapeXml = (val: string): string =>
    val
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const resolvePublicSiteUrl = (req: express.Request, customCanonical?: string): string => {
    const trimmedCanonical = String(customCanonical || '').trim();
    if (trimmedCanonical) {
      try {
        const parsed = new URL(trimmedCanonical);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          return parsed.origin;
        }
      } catch {
        // Ignore invalid canonical URL
      }
    }
    return resolveSafeAppOrigin(req);
  };

  const injectDynamicSeoHtml = async (html: string, req: express.Request): Promise<string> => {
    try {
      const seo = await getLiveSeoSnapshot();
      const publicOrigin = resolveSafeAppOrigin(req);
      const canonicalOrigin = resolvePublicSiteUrl(req, seo.canonicalUrl);
      const cleanPath = (req.path || '/').startsWith('/') ? req.path || '/' : '/';
      const canonicalHref = `${canonicalOrigin}${cleanPath === '/' ? '/' : cleanPath}`;
      const ogImageHref = `${publicOrigin}/api/pwa/icon/512.png`;
      const robotsContent = seo.allowIndexing ? 'index, follow, max-image-preview:large' : 'noindex, nofollow';

      const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebSite',
            '@id': `${canonicalOrigin}/#website`,
            url: `${canonicalOrigin}/`,
            name: seo.storeName,
            alternateName: ['fgoldfashion.ai', 'fgoldfashion', 'F. Gold & Fashion', 'fgold'],
            description: seo.metaDescription,
            potentialAction: {
              '@type': 'SearchAction',
              target: `${canonicalOrigin}/?q={search_term_string}`,
              'query-input': 'required name=search_term_string',
            },
          },
          {
            '@type': 'Store',
            '@id': `${canonicalOrigin}/#store`,
            name: seo.storeName,
            alternateName: ['fgoldfashion.ai', 'fgoldfashion'],
            url: `${canonicalOrigin}/`,
            image: ogImageHref,
            description: seo.metaDescription,
            currenciesAccepted: 'PKR',
            paymentAccepted: 'Cash on Delivery, JazzCash, Easypaisa, Credit Card',
            address: {
              '@type': 'PostalAddress',
              addressLocality: seo.city || 'Lahore',
              addressCountry: seo.country || 'Pakistan',
            },
            ...(seo.products.length > 0
              ? {
                  hasOfferCatalog: {
                    '@type': 'OfferCatalog',
                    name: `${seo.storeName} Catalog`,
                    itemListElement: seo.products.slice(0, 12).map((p) => ({
                      '@type': 'Product',
                      name: p.name,
                      category: p.category || undefined,
                      description: p.description || undefined,
                      url: `${canonicalOrigin}/?product=${encodeURIComponent(p.id)}`,
                      offers: {
                        '@type': 'Offer',
                        priceCurrency: 'PKR',
                        price: p.price,
                        availability: 'https://schema.org/InStock',
                      },
                    })),
                  },
                }
              : {}),
          },
        ],
      };

      const safeTitle = escapeHtmlAttr(seo.metaTitle);
      const safeDesc = escapeHtmlAttr(seo.metaDescription);
      const safeKeywords = escapeHtmlAttr(seo.keywords);
      const safeCanonical = escapeHtmlAttr(canonicalHref);
      const safeOgImage = escapeHtmlAttr(ogImageHref);
      const safeStoreName = escapeHtmlAttr(seo.storeName);

      let out = html
        .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
        .replace(
          /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="description" content="${safeDesc}" />`
        )
        .replace(
          /<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="keywords" content="${safeKeywords}" />`
        )
        .replace(
          /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="robots" content="${robotsContent}" />`
        )
        .replace(
          /<meta\s+property="og:site_name"\s+content="[^"]*"\s*\/?>/i,
          `<meta property="og:site_name" content="${safeStoreName}" />`
        )
        .replace(
          /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
          `<meta property="og:title" content="${safeTitle}" />`
        )
        .replace(
          /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
          `<meta property="og:description" content="${safeDesc}" />`
        )
        .replace(
          /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
          `<meta property="og:image" content="${safeOgImage}" />`
        )
        .replace(
          /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="twitter:title" content="${safeTitle}" />`
        )
        .replace(
          /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="twitter:description" content="${safeDesc}" />`
        )
        .replace(
          /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="twitter:image" content="${safeOgImage}" />`
        )
        .replace(
          /<script\s+type="application\/ld\+json"\s+id="store-jsonld">[\s\S]*?<\/script>/i,
          `<script type="application/ld+json" id="store-jsonld">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
        );

      if (/<link\s+rel="canonical"/i.test(out)) {
        out = out.replace(
          /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
          `<link rel="canonical" href="${safeCanonical}" />`
        );
      } else {
        out = out.replace(
          '</head>',
          `  <link rel="canonical" href="${safeCanonical}" />\n  </head>`
        );
      }

      if (/<meta\s+property="og:url"/i.test(out)) {
        out = out.replace(
          /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
          `<meta property="og:url" content="${safeCanonical}" />`
        );
      } else {
        out = out.replace(
          '</head>',
          `  <meta property="og:url" content="${safeCanonical}" />\n  </head>`
        );
      }

      return out;
    } catch {
      return html;
    }
  };

  app.get('/robots.txt', async (req, res) => {
    const seo = await getLiveSeoSnapshot();
    const publicOrigin = resolveSafeAppOrigin(req);
    const canonicalOrigin = resolvePublicSiteUrl(req, seo.canonicalUrl);
    const lines = seo.allowIndexing
      ? [
          'User-agent: *',
          'Allow: /',
          'Disallow: /api/',
          'Disallow: /uploads/',
          'Disallow: /__/',
          '',
          `Sitemap: ${canonicalOrigin || publicOrigin}/sitemap.xml`,
        ]
      : ['User-agent: *', 'Disallow: /'];
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(lines.join('\n') + '\n');
  });

  app.get('/sitemap.xml', async (req, res) => {
    const seo = await getLiveSeoSnapshot();
    const canonicalOrigin = resolvePublicSiteUrl(req, seo.canonicalUrl);
    const today = new Date().toISOString().slice(0, 10);

    const urlEntries: Array<{ loc: string; changefreq: string; priority: string }> = [
      { loc: `${canonicalOrigin}/`, changefreq: 'daily', priority: '1.0' },
      { loc: `${canonicalOrigin}/fgoldfashion`, changefreq: 'daily', priority: '0.9' },
      { loc: `${canonicalOrigin}/reels`, changefreq: 'daily', priority: '0.8' },
      { loc: `${canonicalOrigin}/fgold-app`, changefreq: 'weekly', priority: '0.7' },
    ];

    for (const product of seo.products.slice(0, 50)) {
      urlEntries.push({
        loc: `${canonicalOrigin}/?product=${encodeURIComponent(product.id)}`,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urlEntries.map(
        (u) =>
          `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
      ),
      '</urlset>',
    ].join('\n');

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(xml);
  });

  if (process.env.NODE_ENV !== 'production') {
    app.get('/sw.js', (_req, res) => {
      const devSwPath = path.resolve(__dirname, 'public', 'sw-push.js');
      if (!fs.existsSync(devSwPath)) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
      res.sendFile(devSwPath);
    });

    type ViteDevServer = Awaited<ReturnType<typeof import('vite')['createServer']>>;
    let viteServerPromise: Promise<ViteDevServer> | null = null;
    const getViteServer = (): Promise<ViteDevServer> => {
      if (!viteServerPromise) {
        viteServerPromise = (async () => {
          const { createServer: createViteServer } = await import('vite');
          return createViteServer({
            server: {
              middlewareMode: true,
              hmr:
                process.env.DISABLE_HMR === 'true'
                  ? false
                  : { server: httpServer },
              ws:
                process.env.DISABLE_HMR === 'true'
                  ? false
                  : { server: httpServer },
            },
            appType: 'custom',
          });
        })().catch((err) => {
          viteServerPromise = null;
          throw err;
        });
      }
      return viteServerPromise;
    };

    // Begin Vite initialization and pre-warm index.html in background immediately while HTTP port 3000 binds right away
    void getViteServer()
      .then(async (vite) => {
        try {
          const templatePath = path.resolve(__dirname, 'index.html');
          if (fs.existsSync(templatePath)) {
            const rawHtml = fs.readFileSync(templatePath, 'utf-8');
            await vite.transformIndexHtml('/', rawHtml);
          }
        } catch {
          // Non-fatal pre-warm error
        } finally {
          isStorefrontReady = true;
        }
      })
      .catch((err) => {
        console.error('Vite initialization error:', err);
      });

    if (process.env.DISABLE_HMR === 'true') {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const vite = await getViteServer();
          const transformed = await vite.transformRequest('/@vite/client');
          if (!transformed?.code) {
            next();
            return;
          }
          const patchedCode = transformed.code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR disabled in preview environment */'
            )
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return;'
            )
            .replace(
              'else throw new SendBeforeConnectError("invoke was called before connect");',
              'else return;'
            );
          res
            .status(200)
            .set({
              'Content-Type': 'application/javascript; charset=utf-8',
              'Cache-Control': 'no-store',
            })
            .end(patchedCode);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use((req, res, next) => {
      void getViteServer()
        .then((vite) => {
          vite.middlewares(req, res, next);
        })
        .catch(next);
    });

    app.use('*', async (req, res, next) => {
      try {
        const vite = await getViteServer();
        const templatePath = path.resolve(__dirname, 'index.html');
        let html = fs.readFileSync(templatePath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        html = await injectDynamicSeoHtml(html, req);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          if (
            filePath.endsWith(`${path.sep}sw.js`) ||
            filePath.endsWith(`${path.sep}sw-push.js`)
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', async (req, res) => {
      const indexPath = path.resolve(distDir, 'index.html');
      try {
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const seoHtml = await injectDynamicSeoHtml(rawHtml, req);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(seoHtml);
      } catch {
        res.sendFile(indexPath);
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    setTimeout(() => {
      void fetchLivePwaSettings().catch(() => {});
      void refreshSeoSnapshot().catch(() => {});
    }, 20);
  });
}

void startServer();
