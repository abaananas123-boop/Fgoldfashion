import { User } from 'firebase/auth';

import { AdminPermissions, AdminRole, DelegatedAdminMember } from '../types';

export interface AdminPasskeySummary {
  id: string;
  label: string;
  createdAt: string;
}

export interface AdminSecurityStatus {
  email: string;
  role?: AdminRole;
  initialized: boolean;
  hasPassword: boolean;
  hasEnvOverride: boolean;
  unlocked: boolean;
  passkeys: AdminPasskeySummary[];
}

// Stored strictly in memory for the current tab session (never localStorage/sessionStorage)
let activeUnlockToken: string | null = null;
let activeUnlockExpiresAt = 0;

export function getAdminUnlockToken(): string | null {
  if (!activeUnlockToken) return null;
  if (activeUnlockExpiresAt > 0 && Date.now() >= activeUnlockExpiresAt - 5000) {
    activeUnlockToken = null;
    activeUnlockExpiresAt = 0;
    return null;
  }
  return activeUnlockToken;
}

export function setAdminUnlockToken(
  token: string | null,
  expiresAt?: number
): void {
  activeUnlockToken = token;
  activeUnlockExpiresAt =
    token && typeof expiresAt === 'number' && Number.isFinite(expiresAt)
      ? expiresAt
      : token
        ? Date.now() + 4 * 60 * 60 * 1000
        : 0;
}

export function clearAdminUnlockToken(): void {
  activeUnlockToken = null;
  activeUnlockExpiresAt = 0;
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.credentials)
  );
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  try {
    if (
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable ===
      'function'
    ) {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

function base64UrlToUint8Array(base64url: string): Uint8Array {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function formatSecurityError(
  reason: string | undefined,
  retryAfterSeconds?: number
): string {
  switch (reason) {
    case 'too_many_attempts':
      return `Too many failed attempts. Please wait ${retryAfterSeconds || 300} seconds before trying again.`;
    case 'invalid_password':
      return 'Incorrect Admin Password. Please try again.';
    case 'invalid_current_password':
      return 'Current password does not match.';
    case 'password_length_invalid':
      return 'Admin Password must be between 8 and 128 characters.';
    case 'already_initialized':
      return 'Admin security is already initialized. Verify with your biometric or password.';
    case 'no_passkeys_enrolled':
      return 'No biometric passkey is registered yet. Unlock with your Admin Password and enroll this device.';
    case 'biometric_verification_required':
      return 'Device biometric verification (Fingerprint / Face ID / PIN) is mandatory.';
    case 'cannot_remove_last_auth_method':
      return 'You must keep either an Admin Password or at least one Biometric Passkey active.';
    case 'owner_admin_only':
      return 'Only the Owner Administrator can perform this action.';
    case 'cannot_modify_owner':
      return 'The primary Owner Administrator account cannot be removed or downgraded.';
    case 'invalid_email':
      return 'Enter a valid Google email address.';
    case 'target_not_admin':
      return 'The selected Google account is not configured as an active or delegated admin.';
    case 'admin_biometric_or_password_required':
      return 'Unlock Admin Security with Biometrics or your Admin Password first.';
    case 'env_password_override_active':
      return 'Server ADMIN_ACCESS_PASSWORD environment override is active. Clear or update it in server environment variables.';
    case 'too_many_active_uploads':
    case 'too_many_video_jobs':
      return 'Too many active media uploads or video jobs are running right now. Please wait for one to finish.';
    case 'rate_limited':
      return 'Too many requests in a short time. Please wait a moment and try again.';
    case 'admin_only_upload':
    case 'token_verification_failed':
      return 'Only an authorized Store Administrator Google account can access Admin Security.';
    default:
      return reason
        ? `Verification error (${reason}). Please try again.`
        : 'Security verification failed. Please try again.';
  }
}

function formatWebAuthnBrowserError(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  const inIframe = typeof window !== 'undefined' && window.self !== window.top;
  if ((name === 'NotAllowedError' || name === 'SecurityError') && inIframe) {
    return 'Fingerprint / Face ID is blocked inside embedded preview frames by the browser. Use your Admin Password here, or open the store in a full browser tab / installed app to use Biometrics.';
  }
  if (name === 'NotAllowedError') {
    return 'Biometric prompt was cancelled or timed out. Try again or use your Admin Password.';
  }
  if (name === 'InvalidStateError') {
    return 'This device biometric passkey is already registered.';
  }
  if (name === 'NotSupportedError') {
    return 'This browser or device does not support biometric passkeys. Use your Admin Password.';
  }
  return err instanceof Error && err.message
    ? err.message
    : 'Biometric authentication could not complete.';
}

async function authHeaders(
  user: User,
  extra?: Record<string, string>
): Promise<Record<string, string>> {
  const idToken = await user.getIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
    'Content-Type': 'application/json',
    ...extra,
  };
  const unlockToken = getAdminUnlockToken();
  if (unlockToken) {
    headers['X-Admin-Unlock-Token'] = unlockToken;
  }
  return headers;
}

export async function fetchAdminSecurityStatus(
  user: User
): Promise<AdminSecurityStatus> {
  const resp = await fetch('/api/admin/security/status', {
    method: 'GET',
    headers: await authHeaders(user),
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<AdminSecurityStatus> & {
    ok?: boolean;
    reason?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(formatSecurityError(data.reason));
  }
  return {
    email: data.email || user.email || '',
    role: data.role,
    initialized: Boolean(data.initialized),
    hasPassword: Boolean(data.hasPassword),
    hasEnvOverride: Boolean(data.hasEnvOverride),
    unlocked: Boolean(data.unlocked),
    passkeys: Array.isArray(data.passkeys) ? data.passkeys : [],
  };
}

export async function setupInitialAdminPassword(
  user: User,
  password: string
): Promise<{ unlockToken: string; expiresAt: number }> {
  const resp = await fetch('/api/admin/security/setup', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify({ password }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    unlockToken?: string;
    expiresAt?: number;
    reason?: string;
  };
  if (!resp.ok || !data.ok || !data.unlockToken) {
    throw new Error(formatSecurityError(data.reason));
  }
  setAdminUnlockToken(data.unlockToken, data.expiresAt);
  return {
    unlockToken: data.unlockToken,
    expiresAt: data.expiresAt || Date.now() + 4 * 60 * 60 * 1000,
  };
}

export async function unlockAdminWithPassword(
  user: User,
  password: string
): Promise<{ unlockToken: string; expiresAt: number }> {
  const resp = await fetch('/api/admin/security/verify-password', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify({ password }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    unlockToken?: string;
    expiresAt?: number;
    reason?: string;
    retryAfterSeconds?: number;
  };
  if (!resp.ok || !data.ok || !data.unlockToken) {
    throw new Error(formatSecurityError(data.reason, data.retryAfterSeconds));
  }
  setAdminUnlockToken(data.unlockToken, data.expiresAt);
  return {
    unlockToken: data.unlockToken,
    expiresAt: data.expiresAt || Date.now() + 4 * 60 * 60 * 1000,
  };
}

export async function changeAdminPassword(
  user: User,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const resp = await fetch('/api/admin/security/change-password', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    unlockToken?: string;
    expiresAt?: number;
    reason?: string;
  };
  if (!resp.ok || !data.ok || !data.unlockToken) {
    throw new Error(formatSecurityError(data.reason));
  }
  setAdminUnlockToken(data.unlockToken, data.expiresAt);
}

export async function lockAdminSession(user: User | null): Promise<void> {
  clearAdminUnlockToken();
  if (!user) return;
  try {
    await fetch('/api/admin/security/lock', {
      method: 'POST',
      headers: await authHeaders(user),
    });
  } catch {
    // local in-memory unlock token already cleared
  }
}

export async function registerAdminPasskey(
  user: User,
  label: string
): Promise<AdminPasskeySummary[]> {
  if (!isWebAuthnSupported()) {
    throw new Error(
      'Biometric passkeys are not supported on this browser. Please use your Admin Password.'
    );
  }

  const optResp = await fetch('/api/admin/security/webauthn/register-options', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify({}),
  });
  const optData = (await optResp.json().catch(() => ({}))) as {
    ok?: boolean;
    challengeToken?: string;
    options?: {
      challenge: string;
      rp: { name: string; id: string };
      user: { id: string; name: string; displayName: string };
      pubKeyCredParams: PublicKeyCredentialParameters[];
      timeout?: number;
      attestation?: AttestationConveyancePreference;
      authenticatorSelection?: AuthenticatorSelectionCriteria;
      excludeCredentials?: Array<{
        type: 'public-key';
        id: string;
        transports?: AuthenticatorTransport[];
      }>;
    };
    reason?: string;
  };
  if (!optResp.ok || !optData.ok || !optData.options || !optData.challengeToken) {
    throw new Error(formatSecurityError(optData.reason));
  }

  let credential: Credential | null = null;
  try {
    const publicKey: PublicKeyCredentialCreationOptions = {
      challenge: base64UrlToUint8Array(optData.options.challenge) as BufferSource,
      rp: optData.options.rp,
      user: {
        id: base64UrlToUint8Array(optData.options.user.id) as BufferSource,
        name: optData.options.user.name,
        displayName: optData.options.user.displayName,
      },
      pubKeyCredParams: optData.options.pubKeyCredParams,
      timeout: optData.options.timeout ?? 60000,
      attestation: optData.options.attestation ?? 'none',
      authenticatorSelection: optData.options.authenticatorSelection,
      excludeCredentials: (optData.options.excludeCredentials || []).map((c) => ({
        type: 'public-key',
        id: base64UrlToUint8Array(c.id) as BufferSource,
        transports: c.transports,
      })),
    };
    credential = await navigator.credentials.create({ publicKey });
  } catch (err) {
    throw new Error(formatWebAuthnBrowserError(err));
  }

  if (!(credential instanceof PublicKeyCredential)) {
    throw new Error('Could not read biometric credential from browser.');
  }

  const attResp = credential.response as AuthenticatorAttestationResponse;
  const transports =
    typeof attResp.getTransports === 'function' ? attResp.getTransports() : ['internal'];

  const verifyResp = await fetch('/api/admin/security/webauthn/register-verify', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify({
      challengeToken: optData.challengeToken,
      label: label.trim() || 'Admin Biometric Device',
      credential: {
        id: credential.id,
        rawId: bufferToBase64Url(credential.rawId),
        response: {
          clientDataJSON: bufferToBase64Url(attResp.clientDataJSON),
          attestationObject: bufferToBase64Url(attResp.attestationObject),
          transports,
        },
      },
    }),
  });
  const verifyData = (await verifyResp.json().catch(() => ({}))) as {
    ok?: boolean;
    unlockToken?: string;
    expiresAt?: number;
    passkeys?: AdminPasskeySummary[];
    reason?: string;
  };
  if (!verifyResp.ok || !verifyData.ok || !verifyData.unlockToken) {
    throw new Error(formatSecurityError(verifyData.reason));
  }

  setAdminUnlockToken(verifyData.unlockToken, verifyData.expiresAt);
  return Array.isArray(verifyData.passkeys) ? verifyData.passkeys : [];
}

export async function unlockAdminWithPasskey(
  user: User
): Promise<{ unlockToken: string; expiresAt: number }> {
  if (!isWebAuthnSupported()) {
    throw new Error(
      'Biometric verification is not supported on this browser. Please enter your Admin Password.'
    );
  }

  const optResp = await fetch('/api/admin/security/webauthn/auth-options', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify({}),
  });
  const optData = (await optResp.json().catch(() => ({}))) as {
    ok?: boolean;
    challengeToken?: string;
    options?: {
      challenge: string;
      timeout?: number;
      rpId: string;
      userVerification?: UserVerificationRequirement;
      allowCredentials?: Array<{
        type: 'public-key';
        id: string;
        transports?: AuthenticatorTransport[];
      }>;
    };
    reason?: string;
  };
  if (!optResp.ok || !optData.ok || !optData.options || !optData.challengeToken) {
    throw new Error(formatSecurityError(optData.reason));
  }

  let assertion: Credential | null = null;
  try {
    const publicKey: PublicKeyCredentialRequestOptions = {
      challenge: base64UrlToUint8Array(optData.options.challenge) as BufferSource,
      timeout: optData.options.timeout ?? 60000,
      rpId: optData.options.rpId,
      userVerification: optData.options.userVerification ?? 'required',
      allowCredentials: (optData.options.allowCredentials || []).map((c) => ({
        type: 'public-key',
        id: base64UrlToUint8Array(c.id) as BufferSource,
        transports: c.transports,
      })),
    };
    assertion = await navigator.credentials.get({ publicKey });
  } catch (err) {
    throw new Error(formatWebAuthnBrowserError(err));
  }

  if (!(assertion instanceof PublicKeyCredential)) {
    throw new Error('Biometric verification did not return a valid assertion.');
  }

  const authResp = assertion.response as AuthenticatorAssertionResponse;
  const verifyResp = await fetch('/api/admin/security/webauthn/auth-verify', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify({
      challengeToken: optData.challengeToken,
      credential: {
        id: assertion.id,
        rawId: bufferToBase64Url(assertion.rawId),
        response: {
          clientDataJSON: bufferToBase64Url(authResp.clientDataJSON),
          authenticatorData: bufferToBase64Url(authResp.authenticatorData),
          signature: bufferToBase64Url(authResp.signature),
        },
      },
    }),
  });
  const verifyData = (await verifyResp.json().catch(() => ({}))) as {
    ok?: boolean;
    unlockToken?: string;
    expiresAt?: number;
    reason?: string;
    retryAfterSeconds?: number;
  };
  if (!verifyResp.ok || !verifyData.ok || !verifyData.unlockToken) {
    throw new Error(
      formatSecurityError(verifyData.reason, verifyData.retryAfterSeconds)
    );
  }

  setAdminUnlockToken(verifyData.unlockToken, verifyData.expiresAt);
  return {
    unlockToken: verifyData.unlockToken,
    expiresAt: verifyData.expiresAt || Date.now() + 4 * 60 * 60 * 1000,
  };
}

export async function deleteAdminPasskey(
  user: User,
  passkeyId: string
): Promise<AdminPasskeySummary[]> {
  const resp = await fetch(
    `/api/admin/security/passkey/${encodeURIComponent(passkeyId)}`,
    {
      method: 'DELETE',
      headers: await authHeaders(user),
    }
  );
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    passkeys?: AdminPasskeySummary[];
    reason?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(formatSecurityError(data.reason));
  }
  return Array.isArray(data.passkeys) ? data.passkeys : [];
}

export async function fetchAdminTeamList(
  user: User
): Promise<DelegatedAdminMember[]> {
  const resp = await fetch('/api/admin/team', {
    method: 'GET',
    headers: await authHeaders(user),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    members?: DelegatedAdminMember[];
    reason?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(formatSecurityError(data.reason));
  }
  return Array.isArray(data.members) ? data.members : [];
}

export async function saveAdminTeamMember(
  user: User,
  payload: {
    email: string;
    label: string;
    active: boolean;
    permissions: Partial<AdminPermissions>;
    password?: string;
  }
): Promise<{
  member: DelegatedAdminMember;
  members: DelegatedAdminMember[];
}> {
  const resp = await fetch('/api/admin/team/member', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    member?: DelegatedAdminMember;
    members?: DelegatedAdminMember[];
    reason?: string;
  };
  if (!resp.ok || !data.ok || !data.member) {
    throw new Error(formatSecurityError(data.reason));
  }
  return {
    member: data.member,
    members: Array.isArray(data.members) ? data.members : [],
  };
}

export async function deleteAdminTeamMember(
  user: User,
  email: string
): Promise<{
  members: DelegatedAdminMember[];
  deactivated: boolean;
}> {
  const resp = await fetch(
    `/api/admin/team/member/${encodeURIComponent(email.trim().toLowerCase())}`,
    {
      method: 'DELETE',
      headers: await authHeaders(user),
    }
  );
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    members?: DelegatedAdminMember[];
    deactivated?: boolean;
    reason?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(formatSecurityError(data.reason));
  }
  return {
    members: Array.isArray(data.members) ? data.members : [],
    deactivated: Boolean(data.deactivated),
  };
}

export async function setAdminAccountPassword(
  user: User,
  targetEmail: string,
  newPassword: string
): Promise<{
  members: DelegatedAdminMember[];
}> {
  const resp = await fetch('/api/admin/team/set-password', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify({ targetEmail, newPassword }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    members?: DelegatedAdminMember[];
    unlockToken?: string;
    expiresAt?: number;
    reason?: string;
  };
  if (!resp.ok || !data.ok) {
    throw new Error(formatSecurityError(data.reason));
  }
  if (data.unlockToken) {
    setAdminUnlockToken(data.unlockToken, data.expiresAt);
  }
  return {
    members: Array.isArray(data.members) ? data.members : [],
  };
}

