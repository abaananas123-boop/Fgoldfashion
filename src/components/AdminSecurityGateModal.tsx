import { FormEvent, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Plus,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AdminRole } from '../types';
import {
  AdminPasskeySummary,
  AdminSecurityStatus,
  changeAdminPassword,
  deleteAdminPasskey,
  fetchAdminSecurityStatus,
  isPlatformBiometricAvailable,
  isWebAuthnSupported,
  lockAdminSession,
  registerAdminPasskey,
  setupInitialAdminPassword,
  unlockAdminWithPasskey,
  unlockAdminWithPassword,
} from '../utils/adminSecurity';

interface AdminSecurityGateModalProps {
  isOpen: boolean;
  user: User | null;
  adminRole?: AdminRole | null;
  isUnlocked: boolean;
  onUnlocked: () => void;
  onLocked: () => void;
  onSignOut: () => Promise<void> | void;
  onCloseManage?: () => void;
  onOpenTeamManager?: () => void;
}

export function AdminSecurityGateModal({
  isOpen,
  user,
  adminRole,
  isUnlocked,
  onUnlocked,
  onLocked,
  onSignOut,
  onCloseManage,
  onOpenTeamManager,
}: AdminSecurityGateModalProps) {
  const [status, setStatus] = useState<AdminSecurityStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(false);

  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmNewPasswordInput, setConfirmNewPasswordInput] = useState('');

  const [deviceLabel, setDeviceLabel] = useState(() => {
    if (typeof navigator === 'undefined') return 'Admin Device';
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad/i.test(ua)) return 'iPhone / iPad Face ID';
    if (/Android/i.test(ua)) return 'Android Fingerprint';
    if (/Mac/i.test(ua)) return 'Mac Touch ID';
    if (/Windows/i.test(ua)) return 'Windows Hello';
    return 'Admin Biometric Device';
  });

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [justConfiguredSetup, setJustConfiguredSetup] = useState(false);

  const loadStatus = async (targetUser: User) => {
    setLoadingStatus(true);
    setErrorMsg(null);
    try {
      const next = await fetchAdminSecurityStatus(targetUser);
      setStatus(next);
      if (next.unlocked && !isUnlocked) {
        onUnlocked();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not check Admin Security status.'
      );
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !user) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setJustConfiguredSetup(false);
    void loadStatus(user);
    void (async () => {
      const supported =
        isWebAuthnSupported() && (await isPlatformBiometricAvailable());
      setBiometricSupported(supported || isWebAuthnSupported());
    })();
  }, [isOpen, user]);

  if (!isOpen || !user) return null;

  const effectiveRole: AdminRole = status?.role ?? adminRole ?? 'owner';
  const isOwnerRole = effectiveRole === 'owner';
  const roleBadgeLabel = isOwnerRole
    ? 'Store Owner Admin'
    : effectiveRole === 'catalog_manager'
      ? 'Catalog, Orders & Reels Admin'
      : 'Delegated Staff Admin';
  const canCloseModal = isUnlocked && Boolean(onCloseManage);

  const handleSetupPassword = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (passwordInput.length < 8) {
      setErrorMsg('Admin Password must be at least 8 characters long.');
      return;
    }
    if (passwordInput !== confirmPasswordInput) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setBusyAction('setup');
    try {
      await setupInitialAdminPassword(user, passwordInput);
      setPasswordInput('');
      setConfirmPasswordInput('');
      setJustConfiguredSetup(true);
      setSuccessMsg(
        'Admin Password configured securely. You can now add Fingerprint / Face ID or enter Manager Studio.'
      );
      const next = await fetchAdminSecurityStatus(user);
      setStatus(next);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not save Admin Password.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyPassword = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!passwordInput) {
      setErrorMsg('Please enter your Admin Password.');
      return;
    }
    setBusyAction('verify-password');
    try {
      await unlockAdminWithPassword(user, passwordInput);
      setPasswordInput('');
      onUnlocked();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Password verification failed.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleBiometricUnlock = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyAction('verify-biometric');
    try {
      await unlockAdminWithPasskey(user);
      onUnlocked();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Biometric verification failed. Use your Admin Password below.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleEnrollBiometric = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyAction('enroll-biometric');
    try {
      const updatedPasskeys: AdminPasskeySummary[] = await registerAdminPasskey(
        user,
        deviceLabel
      );
      setStatus((prev) =>
        prev
          ? { ...prev, initialized: true, unlocked: true, passkeys: updatedPasskeys }
          : prev
      );
      setSuccessMsg(
        'Biometric Passkey registered! You can now unlock Admin with Fingerprint / Face ID.'
      );
      if (justConfiguredSetup) {
        setJustConfiguredSetup(false);
        onUnlocked();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not register biometric passkey.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeletePasskey = async (id: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyAction(`delete-${id}`);
    try {
      const updated = await deleteAdminPasskey(user, id);
      setStatus((prev) => (prev ? { ...prev, passkeys: updated } : prev));
      setSuccessMsg('Biometric passkey removed.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not remove passkey.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (newPasswordInput.length < 8) {
      setErrorMsg('New Admin Password must be at least 8 characters.');
      return;
    }
    if (newPasswordInput !== confirmNewPasswordInput) {
      setErrorMsg('New passwords do not match.');
      return;
    }
    setBusyAction('change-password');
    try {
      await changeAdminPassword(user, currentPasswordInput, newPasswordInput);
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmNewPasswordInput('');
      setSuccessMsg('Admin Password updated successfully.');
      const next = await fetchAdminSecurityStatus(user);
      setStatus(next);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not update Admin Password.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleLockNow = async () => {
    setBusyAction('lock');
    try {
      await lockAdminSession(user);
      onLocked();
    } finally {
      setBusyAction(null);
    }
  };

  const showGateView = !isUnlocked;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Admin Security Verification"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={() => {
        if (canCloseModal) onCloseManage?.();
      }}
    >
      <div
        className="w-full max-w-md bg-white border border-[#E4E4E0] rounded-xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-6 py-4 bg-[#141413] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#6D2932] flex items-center justify-center shrink-0">
              {showGateView ? (
                <Lock className="w-4 h-4 text-white" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-white" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight truncate">
                {showGateView
                  ? 'Compulsory Admin Verification'
                  : 'Admin Security & Biometrics'}
              </h2>
              <p className="text-[11px] text-white/75 truncate">
                {roleBadgeLabel}: {user.email}
              </p>
            </div>
          </div>
          {canCloseModal && (
            <button
              type="button"
              onClick={onCloseManage}
              aria-label="Close security settings"
              className="p-1.5 rounded-full text-white/75 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {loadingStatus && !status ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-xs text-[#5A5A56]">
              <Loader2 className="w-5 h-5 animate-spin text-[#6D2932]" />
              <span>Checking admin security vault...</span>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              {/* FIRST-RUN SETUP */}
              {showGateView && status && !status.initialized && !justConfiguredSetup && (
                <form onSubmit={handleSetupPassword} className="space-y-4">
                  <div className="p-3.5 rounded-lg bg-[#FFF8F6] border border-[#6D2932]/20 space-y-1">
                    <p className="text-xs font-semibold text-[#141413]">
                      First-Time Security Setup Required
                    </p>
                    <p className="text-[11px] text-[#5A5A56] leading-relaxed">
                      {isOwnerRole
                        ? 'Create an Admin Password to protect Manager Studio. You can also register Fingerprint / Face ID immediately after.'
                        : 'Create your Admin Password to protect your Products, Orders & Reels workspace. You can also register Fingerprint / Face ID immediately after.'}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-admin-password"
                      className="block text-xs font-medium text-[#141413]"
                    >
                      New Admin Password (min 8 characters)
                    </label>
                    <div className="relative">
                      <input
                        id="setup-admin-password"
                        type={showPassword ? 'text' : 'password'}
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        placeholder="Enter strong admin password"
                        className="w-full h-10 px-3 pr-10 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5A5A56] hover:text-[#141413] cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="setup-admin-password-confirm"
                      className="block text-xs font-medium text-[#141413]"
                    >
                      Confirm Admin Password
                    </label>
                    <input
                      id="setup-admin-password-confirm"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      placeholder="Re-enter admin password"
                      className="w-full h-10 px-3 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busyAction !== null}
                    className="w-full h-10 bg-[#6D2932] hover:bg-[#582028] text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {busyAction === 'setup' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <KeyRound className="w-4 h-4" />
                    )}
                    <span>Save Admin Password &amp; Continue</span>
                  </button>
                </form>
              )}

              {/* OPTIONAL POST-SETUP BIOMETRIC ENROLLMENT */}
              {showGateView && justConfiguredSetup && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-lg bg-[#FAFAFA] border border-[#E4E4E0] space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#141413]">
                      <Fingerprint className="w-4 h-4 text-[#6D2932]" />
                      <span>Enable Fingerprint / Face ID (Recommended)</span>
                    </div>
                    <p className="text-[11px] text-[#5A5A56] leading-relaxed">
                      Enroll this phone or computer so you can unlock Manager Studio
                      instantly with biometrics on future visits.
                    </p>
                    <input
                      type="text"
                      value={deviceLabel}
                      onChange={(e) => setDeviceLabel(e.target.value)}
                      placeholder="Device name (e.g. My iPhone)"
                      className="w-full h-9 px-3 text-xs bg-white border border-[#D4D4CE] rounded-md"
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    {biometricSupported && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={handleEnrollBiometric}
                        className="w-full h-10 bg-[#141413] hover:bg-[#2B2B29] text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        {busyAction === 'enroll-biometric' ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Fingerprint className="w-4 h-4" />
                        )}
                        <span>Register Fingerprint / Face ID</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setJustConfiguredSetup(false);
                        onUnlocked();
                      }}
                      className="w-full h-10 bg-white border border-[#D4D4CE] hover:border-[#141413] text-[#141413] text-xs font-semibold rounded-md cursor-pointer"
                    >
                      Enter Manager Studio Now
                    </button>
                  </div>
                </div>
              )}

              {/* COMPULSORY UNLOCK GATE */}
              {showGateView && status && status.initialized && !justConfiguredSetup && (
                <div className="space-y-4">
                  <p className="text-xs text-[#5A5A56] leading-relaxed">
                    Google sign-in verified for{' '}
                    <strong className="text-[#141413]">{user.email}</strong>.{' '}
                    {isOwnerRole
                      ? 'Complete biometric or password verification to unlock Store Manager controls.'
                      : 'Complete biometric or password verification to unlock Products, Orders & Reels controls.'}
                  </p>

                  {status.passkeys.length > 0 && (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={handleBiometricUnlock}
                        className="w-full h-11 bg-[#6D2932] hover:bg-[#582028] text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
                      >
                        {busyAction === 'verify-biometric' ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Fingerprint className="w-4 h-4" />
                        )}
                        <span>Verify with Fingerprint / Face ID</span>
                      </button>
                      <p className="text-[11px] text-center text-[#5A5A56]">
                        Enrolled devices: {status.passkeys.map((p) => p.label).join(', ')}
                      </p>
                    </div>
                  )}

                  {status.hasPassword && (
                    <form
                      onSubmit={handleVerifyPassword}
                      className="space-y-3 pt-2 border-t border-[#EFEFED]"
                    >
                      <label
                        htmlFor="unlock-admin-password"
                        className="block text-xs font-medium text-[#141413]"
                      >
                        {status.passkeys.length > 0
                          ? 'Or Unlock with Admin Password'
                          : 'Admin Password'}
                      </label>
                      <div className="relative">
                        <input
                          id="unlock-admin-password"
                          type={showPassword ? 'text' : 'password'}
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          autoComplete="current-password"
                          placeholder="Enter Admin Password"
                          className="w-full h-10 px-3 pr-10 text-sm bg-white border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5A5A56] hover:text-[#141413] cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={busyAction !== null}
                        className="w-full h-10 bg-[#141413] hover:bg-[#2B2B29] text-white text-xs font-semibold rounded-md inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        {busyAction === 'verify-password' ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <KeyRound className="w-4 h-4" />
                        )}
                        <span>Unlock with Password</span>
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* UNLOCKED MANAGEMENT PANEL */}
              {!showGateView && status && (
                <div className="space-y-5">
                  <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-emerald-950">
                          Admin Session Verified
                        </p>
                        <p className="text-[11px] text-emerald-800 truncate">
                          Protected by Google Auth + Biometric / Password
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={handleLockNow}
                      className="px-3 py-1.5 text-[11px] font-semibold text-emerald-900 bg-white border border-emerald-300 rounded hover:border-emerald-600 inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Lock Now</span>
                    </button>
                  </div>

                  {isOwnerRole && onOpenTeamManager && (
                    <div className="p-3.5 rounded-lg bg-[#FFF8F6] border border-[#6D2932]/25 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#141413]">
                          Staff Google IDs &amp; All Admin Passwords
                        </p>
                        <p className="text-[11px] text-[#5A5A56]">
                          Add Google accounts for specific tasks and set passwords for any admin.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onOpenTeamManager}
                        className="px-3 py-1.5 text-[11px] font-semibold bg-[#6D2932] hover:bg-[#582028] text-white rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                      >
                        <Users className="w-3 h-3" />
                        <span>Manage Admins</span>
                      </button>
                    </div>
                  )}

                  {/* Enrolled Biometrics */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#141413] flex items-center gap-1.5">
                        <Fingerprint className="w-3.5 h-3.5 text-[#6D2932]" />
                        <span>Biometric Passkeys ({status.passkeys.length})</span>
                      </h3>
                    </div>

                    {status.passkeys.length > 0 ? (
                      <ul className="space-y-2">
                        {status.passkeys.map((pk) => (
                          <li
                            key={pk.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 bg-[#FAFAFA] border border-[#E4E4E0] rounded-md text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Smartphone className="w-3.5 h-3.5 text-[#5A5A56] shrink-0" />
                              <div className="min-w-0">
                                <p className="font-medium text-[#141413] truncate">
                                  {pk.label}
                                </p>
                                <p className="text-[10px] text-[#5A5A56]">
                                  Enrolled{' '}
                                  {new Date(pk.createdAt).toLocaleDateString()}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => handleDeletePasskey(pk.id)}
                              aria-label={`Remove ${pk.label}`}
                              className="p-1.5 text-[#5A5A56] hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-[#5A5A56]">
                        No fingerprint or Face ID device registered yet.
                      </p>
                    )}

                    {biometricSupported && (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={deviceLabel}
                          onChange={(e) => setDeviceLabel(e.target.value)}
                          placeholder="Device name"
                          className="flex-1 h-9 px-3 text-xs bg-white border border-[#D4D4CE] rounded-md"
                        />
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={handleEnrollBiometric}
                          className="h-9 px-3 bg-[#141413] hover:bg-[#2B2B29] text-white text-xs font-medium rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          {busyAction === 'enroll-biometric' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>Add Biometric</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Change Admin Password */}
                  <form
                    onSubmit={handleChangePassword}
                    className="space-y-3 pt-4 border-t border-[#EFEFED]"
                  >
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#141413] flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[#6D2932]" />
                      <span>
                        {status.hasEnvOverride
                          ? 'Admin Password (Env Managed)'
                          : 'Change Admin Password'}
                      </span>
                    </h3>

                    {status.hasEnvOverride && (
                      <p className="text-[11px] text-[#5A5A56]">
                        ADMIN_ACCESS_PASSWORD environment secret is active. You can
                        still maintain a secondary fallback password below.
                      </p>
                    )}

                    {status.hasPassword && !status.hasEnvOverride && (
                      <input
                        type="password"
                        value={currentPasswordInput}
                        onChange={(e) => setCurrentPasswordInput(e.target.value)}
                        autoComplete="current-password"
                        placeholder="Current Admin Password"
                        required
                        className="w-full h-9 px-3 text-xs bg-white border border-[#D4D4CE] rounded-md"
                      />
                    )}
                    <input
                      type="password"
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      autoComplete="new-password"
                      placeholder="New Admin Password (min 8 chars)"
                      required
                      minLength={8}
                      className="w-full h-9 px-3 text-xs bg-white border border-[#D4D4CE] rounded-md"
                    />
                    <input
                      type="password"
                      value={confirmNewPasswordInput}
                      onChange={(e) => setConfirmNewPasswordInput(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Confirm New Admin Password"
                      required
                      minLength={8}
                      className="w-full h-9 px-3 text-xs bg-white border border-[#D4D4CE] rounded-md"
                    />
                    <button
                      type="submit"
                      disabled={busyAction !== null}
                      className="w-full h-9 bg-white border border-[#141413] text-[#141413] hover:bg-[#141413] hover:text-white text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {busyAction === 'change-password'
                        ? 'Updating...'
                        : 'Update Admin Password'}
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Footer Actions */}
        <div className="px-6 py-3 bg-[#FAFAFA] border-t border-[#E4E4E0] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:text-red-900 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>

          {canCloseModal ? (
            <button
              type="button"
              onClick={onCloseManage}
              className="px-4 py-1.5 text-xs font-semibold bg-[#141413] text-white rounded-md hover:bg-[#2B2B29] cursor-pointer"
            >
              Done
            </button>
          ) : (
            <span className="text-[11px] text-[#5A5A56]">
              Verification required to edit store
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
