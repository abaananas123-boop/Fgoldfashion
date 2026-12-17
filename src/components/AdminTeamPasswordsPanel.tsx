import { FormEvent, useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { deleteDoc, doc, getDocFromServer, setDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  db,
  normalizeAdminEmailDocId,
  sanitizeAdminAccessForFirestore,
} from '../firebase';
import { AdminPermissions, DelegatedAdminMember } from '../types';
import {
  deleteAdminTeamMember,
  fetchAdminTeamList,
  saveAdminTeamMember,
  setAdminAccountPassword,
} from '../utils/adminSecurity';

interface AdminTeamPasswordsPanelProps {
  currentUser: User | null;
}

type TaskKey = keyof Omit<AdminPermissions, 'manageTeam' | 'manageSecurity'>;

interface TaskOption {
  key: TaskKey;
  label: string;
  description: string;
}

const TASK_OPTIONS: TaskOption[] = [
  {
    key: 'manageProducts',
    label: 'Products Catalog',
    description: 'Publish, edit & delete store products, prices, variants & stock',
  },
  {
    key: 'manageOrders',
    label: 'Orders & Tracking',
    description: 'View customer orders and update courier delivery tracking',
  },
  {
    key: 'manageReels',
    label: 'Boutique Video Reels',
    description: 'Upload, edit, publish video reels & manage favorite sounds',
  },
  {
    key: 'manageMedia',
    label: 'Media Gallery',
    description: 'Upload & organize product photos and videos in Manager Gallery',
  },
  {
    key: 'manageSettings',
    label: 'Home Page & App Settings',
    description: 'Edit Home layout, themes, 3D/Highlight sliders, PWA logo & reviews',
  },
  {
    key: 'manageSeoAndSocial',
    label: 'SEO, Team & Social Links',
    description: 'Edit search SEO details, display members, WhatsApp & social links',
  },
  {
    key: 'managePush',
    label: 'Push & App Install Links',
    description: 'Send push broadcasts, view subscribers & create short links',
  },
  {
    key: 'viewStatistics',
    label: 'Sales Statistics',
    description: 'View revenue KPIs, top categories & order analytics',
  },
];

function createEmptyTaskPermissions(): AdminPermissions {
  return {
    manageProducts: false,
    manageOrders: false,
    manageReels: false,
    manageMedia: false,
    manageSettings: false,
    managePush: false,
    manageSecurity: true,
    manageSeoAndSocial: false,
    manageTeam: false,
    viewStatistics: false,
  };
}

export function AdminTeamPasswordsPanel({
  currentUser,
}: AdminTeamPasswordsPanelProps) {
  const [members, setMembers] = useState<DelegatedAdminMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Form state for adding or editing a delegated Google ID
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [activeInput, setActiveInput] = useState(true);
  const [initialPasswordInput, setInitialPasswordInput] = useState('');
  const [showInitialPassword, setShowInitialPassword] = useState(false);
  const [taskPermissions, setTaskPermissions] = useState<AdminPermissions>(() => ({
    ...createEmptyTaskPermissions(),
    manageProducts: true,
    manageOrders: true,
    manageReels: true,
    manageMedia: true,
  }));

  // Per-account password reset drawer state
  const [passwordTargetEmail, setPasswordTargetEmail] = useState<string | null>(null);
  const [targetPasswordInput, setTargetPasswordInput] = useState('');
  const [targetConfirmInput, setTargetConfirmInput] = useState('');
  const [showTargetPassword, setShowTargetPassword] = useState(false);

  const loadTeam = useCallback(async () => {
    if (!currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchAdminTeamList(currentUser);
      setMembers(list);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not load admin accounts and permissions.'
      );
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    void loadTeam();
  }, [loadTeam]);

  const resetMemberForm = () => {
    setEditingEmail(null);
    setEmailInput('');
    setLabelInput('');
    setActiveInput(true);
    setInitialPasswordInput('');
    setShowInitialPassword(false);
    setTaskPermissions({
      ...createEmptyTaskPermissions(),
      manageProducts: true,
      manageOrders: true,
      manageReels: true,
      manageMedia: true,
    });
  };

  const applyPreset = (
    preset:
      | 'catalog_full'
      | 'products_only'
      | 'orders_only'
      | 'reels_media'
      | 'store_editor'
  ) => {
    const base = createEmptyTaskPermissions();
    if (preset === 'catalog_full') {
      base.manageProducts = true;
      base.manageOrders = true;
      base.manageReels = true;
      base.manageMedia = true;
      if (!labelInput.trim()) setLabelInput('Products, Orders & Reels Staff');
    } else if (preset === 'products_only') {
      base.manageProducts = true;
      base.manageMedia = true;
      if (!labelInput.trim()) setLabelInput('Product Publisher');
    } else if (preset === 'orders_only') {
      base.manageOrders = true;
      if (!labelInput.trim()) setLabelInput('Orders & Dispatch Desk');
    } else if (preset === 'reels_media') {
      base.manageReels = true;
      base.manageMedia = true;
      if (!labelInput.trim()) setLabelInput('Reels & Media Creator');
    } else if (preset === 'store_editor') {
      base.manageProducts = true;
      base.manageOrders = true;
      base.manageReels = true;
      base.manageMedia = true;
      base.manageSettings = true;
      base.manageSeoAndSocial = true;
      base.managePush = true;
      base.viewStatistics = true;
      if (!labelInput.trim()) setLabelInput('Senior Store Co-Manager');
    }
    setTaskPermissions(base);
  };

  const syncFirestoreRuleForMember = async (member: {
    email: string;
    label: string;
    role?: string;
    active: boolean;
    permissions: AdminPermissions;
  }) => {
    const docId = normalizeAdminEmailDocId(member.email);
    const ownerEmail = members
      .find((m) => m.role === 'owner')
      ?.email.trim()
      .toLowerCase();
    const signedInEmail = currentUser?.email?.trim().toLowerCase();
    if (
      !docId ||
      member.role === 'owner' ||
      (ownerEmail && docId === ownerEmail) ||
      (signedInEmail && docId === signedInEmail)
    ) {
      return;
    }
    const ref = doc(db, 'adminAccess', docId);
    const existingSnap = await getDocFromServer(ref).catch(() => null);
    const preserveCreatedAt = existingSnap?.exists()
      ? existingSnap.data()?.createdAt
      : undefined;
    const { payload } = sanitizeAdminAccessForFirestore(member, preserveCreatedAt);
    await setDoc(ref, payload);
  };

  const handleSaveMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid Google email address.');
      return;
    }
    const ownerEmail = members
      .find((m) => m.role === 'owner')
      ?.email.trim()
      .toLowerCase();
    const signedInEmail = currentUser.email?.trim().toLowerCase();
    if (cleanEmail === ownerEmail || cleanEmail === signedInEmail) {
      setErrorMsg('The primary Owner Google ID always has full access.');
      return;
    }
    const selectedTaskCount = TASK_OPTIONS.filter(
      (opt) => taskPermissions[opt.key]
    ).length;
    if (activeInput && selectedTaskCount === 0) {
      setErrorMsg(
        'Select at least one specific task/permission for this Google ID, or pause access.'
      );
      return;
    }
    if (
      initialPasswordInput.length > 0 &&
      (initialPasswordInput.length < 8 || initialPasswordInput.length > 128)
    ) {
      setErrorMsg('Admin Password must be between 8 and 128 characters.');
      return;
    }

    setBusyKey('save-member');
    try {
      const result = await saveAdminTeamMember(currentUser, {
        email: cleanEmail,
        label: labelInput.trim() || 'Team Admin',
        active: activeInput,
        permissions: { ...taskPermissions, manageSecurity: true, manageTeam: false },
        ...(initialPasswordInput ? { password: initialPasswordInput } : {}),
      });
      await syncFirestoreRuleForMember(result.member);
      setMembers(result.members);
      setSuccessMsg(
        `${cleanEmail} saved with selected work permissions${
          initialPasswordInput ? ' and Admin Password' : ''
        }.`
      );
      resetMemberForm();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not save delegated Google ID.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleStartEdit = (member: DelegatedAdminMember) => {
    setEditingEmail(member.email);
    setEmailInput(member.email);
    setLabelInput(member.label);
    setActiveInput(member.active);
    setInitialPasswordInput('');
    setTaskPermissions({
      ...createEmptyTaskPermissions(),
      ...member.permissions,
      manageSecurity: true,
      manageTeam: false,
    });
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleToggleActive = async (member: DelegatedAdminMember) => {
    if (!currentUser || member.role === 'owner') return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyKey(`toggle-${member.email}`);
    try {
      const nextActive = !member.active;
      const result = await saveAdminTeamMember(currentUser, {
        email: member.email,
        label: member.label,
        active: nextActive,
        permissions: member.permissions,
      });
      await syncFirestoreRuleForMember(result.member);
      setMembers(result.members);
      setSuccessMsg(
        `${member.email} access ${nextActive ? 'resumed' : 'paused'}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not update account status.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemoveMember = async (member: DelegatedAdminMember) => {
    if (!currentUser || member.role === 'owner') return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyKey(`delete-${member.email}`);
    try {
      const removal = await deleteAdminTeamMember(currentUser, member.email);
      const docId = normalizeAdminEmailDocId(member.email);
      if (removal.deactivated) {
        await syncFirestoreRuleForMember({
          email: member.email,
          label: 'Disabled Catalog Admin',
          active: false,
          permissions: createEmptyTaskPermissions(),
        });
      } else {
        await deleteDoc(doc(db, 'adminAccess', docId)).catch(() => {});
      }
      setMembers(removal.members);
      if (editingEmail === member.email) {
        resetMemberForm();
      }
      if (passwordTargetEmail === member.email) {
        setPasswordTargetEmail(null);
      }
      setSuccessMsg(`Removed admin access for ${member.email}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not remove delegated Google ID.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveAccountPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser || !passwordTargetEmail) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (targetPasswordInput.length < 8 || targetPasswordInput.length > 128) {
      setErrorMsg('Password must be between 8 and 128 characters.');
      return;
    }
    if (targetPasswordInput !== targetConfirmInput) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setBusyKey(`pwd-${passwordTargetEmail}`);
    try {
      const res = await setAdminAccountPassword(
        currentUser,
        passwordTargetEmail,
        targetPasswordInput
      );
      setMembers(res.members);
      setSuccessMsg(
        `Admin Password saved securely for ${passwordTargetEmail}.`
      );
      setPasswordTargetEmail(null);
      setTargetPasswordInput('');
      setTargetConfirmInput('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not update password for this admin account.'
      );
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E4E4E0]">
        <div>
          <h3 className="font-serif text-xl font-medium text-[#141413] flex items-center gap-2">
            <Users className="w-5 h-5 text-[var(--accent)]" />
            <span>Admin Google IDs, Tasks &amp; Passwords</span>
          </h3>
          <p className="text-xs text-[#5A5A56] mt-1">
            Add staff Google IDs with exact task permissions and manage Admin Passwords across all admin accounts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadTeam()}
          disabled={loading || busyKey !== null}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#141413] bg-white border border-[#D4D4CE] rounded-md hover:border-[#141413] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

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
          className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Add / Edit Delegated Google ID Form */}
      <form
        onSubmit={handleSaveMember}
        className="bg-white border border-[#E4E4E0] rounded-lg p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-[#141413] flex items-center gap-1.5">
            <UserPlus className="w-4 h-4 text-[var(--accent)]" />
            <span>
              {editingEmail
                ? `Edit Tasks for ${editingEmail}`
                : 'Add Google ID for Specific Tasks'}
            </span>
          </h4>
          {editingEmail && (
            <button
              type="button"
              onClick={resetMemberForm}
              className="text-xs font-medium text-[#5A5A56] hover:text-[#141413] underline cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <div>
            <label
              htmlFor="team-admin-email"
              className="block text-xs font-medium text-[#141413] mb-1"
            >
              Google Account Email *
            </label>
            <input
              id="team-admin-email"
              type="email"
              required
              disabled={editingEmail !== null}
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="e.g. staff.fgold@gmail.com"
              className="w-full h-10 px-3 text-xs bg-[#FAFAFA] border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413] disabled:opacity-70"
            />
          </div>

          <div>
            <label
              htmlFor="team-admin-label"
              className="block text-xs font-medium text-[#141413] mb-1"
            >
              Work Role / Label
            </label>
            <input
              id="team-admin-label"
              type="text"
              maxLength={80}
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder="e.g. Product Publisher / Order Desk"
              className="w-full h-10 px-3 text-xs bg-[#FAFAFA] border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
            />
          </div>

          <div>
            <label
              htmlFor="team-admin-init-password"
              className="block text-xs font-medium text-[#141413] mb-1"
            >
              {editingEmail
                ? 'Replace Admin Password (Optional)'
                : 'Set Admin Password (Optional, min 8 chars)'}
            </label>
            <div className="relative">
              <input
                id="team-admin-init-password"
                type={showInitialPassword ? 'text' : 'password'}
                value={initialPasswordInput}
                onChange={(e) => setInitialPasswordInput(e.target.value)}
                minLength={initialPasswordInput ? 8 : undefined}
                placeholder="Min 8 characters"
                className="w-full h-10 px-3 pr-9 text-xs bg-[#FAFAFA] border border-[#D4D4CE] rounded-md focus:outline-none focus:border-[#141413]"
              />
              <button
                type="button"
                onClick={() => setShowInitialPassword((prev) => !prev)}
                aria-label={showInitialPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5A5A56] hover:text-[#141413] cursor-pointer"
              >
                {showInitialPassword ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Quick Task Presets */}
        <div className="space-y-2 pt-1">
          <p className="text-[11px] font-medium text-[#5A5A56]">
            Quick Task Presets:
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('catalog_full')}
              className="px-2.5 py-1 text-[11px] font-medium bg-[#FAFAFA] border border-[#D4D4CE] rounded hover:border-[#141413] cursor-pointer"
            >
              Products + Orders + Reels
            </button>
            <button
              type="button"
              onClick={() => applyPreset('products_only')}
              className="px-2.5 py-1 text-[11px] font-medium bg-[#FAFAFA] border border-[#D4D4CE] rounded hover:border-[#141413] cursor-pointer"
            >
              Products Only
            </button>
            <button
              type="button"
              onClick={() => applyPreset('orders_only')}
              className="px-2.5 py-1 text-[11px] font-medium bg-[#FAFAFA] border border-[#D4D4CE] rounded hover:border-[#141413] cursor-pointer"
            >
              Orders &amp; Tracking Only
            </button>
            <button
              type="button"
              onClick={() => applyPreset('reels_media')}
              className="px-2.5 py-1 text-[11px] font-medium bg-[#FAFAFA] border border-[#D4D4CE] rounded hover:border-[#141413] cursor-pointer"
            >
              Video Reels &amp; Gallery
            </button>
            <button
              type="button"
              onClick={() => applyPreset('store_editor')}
              className="px-2.5 py-1 text-[11px] font-medium bg-[#FAFAFA] border border-[#D4D4CE] rounded hover:border-[#141413] cursor-pointer"
            >
              Full Store Co-Manager
            </button>
          </div>
        </div>

        {/* Specific Task Checkboxes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
          {TASK_OPTIONS.map((opt) => {
            const checked = Boolean(taskPermissions[opt.key]);
            return (
              <label
                key={opt.key}
                className={`flex items-start gap-2.5 p-3 rounded-md border transition-colors cursor-pointer ${
                  checked
                    ? 'bg-[#FFF9F7] border-[var(--accent)]/45'
                    : 'bg-[#FAFAFA] border-[#E4E4E0] hover:border-[#D4D4CE]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    setTaskPermissions((prev) => ({
                      ...prev,
                      [opt.key]: e.target.checked,
                    }))
                  }
                  className="mt-0.5 accent-[var(--accent)] cursor-pointer"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#141413]">
                    {opt.label}
                  </p>
                  <p className="text-[11px] text-[#5A5A56] leading-snug">
                    {opt.description}
                  </p>
                </div>
              </label>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFEFED]">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[#141413] cursor-pointer">
            <input
              type="checkbox"
              checked={activeInput}
              onChange={(e) => setActiveInput(e.target.checked)}
              className="accent-emerald-700 cursor-pointer"
            />
            <span>Account Active (can unlock &amp; perform assigned tasks)</span>
          </label>

          <button
            type="submit"
            disabled={busyKey !== null}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#141413] text-white rounded-md hover:bg-[#2B2B29] disabled:opacity-50 cursor-pointer"
          >
            {busyKey === 'save-member' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>
              {editingEmail ? 'Save Task Permissions' : 'Save Google ID & Permissions'}
            </span>
          </button>
        </div>
      </form>

      {/* Existing Admin Accounts & Central Password Provisioning */}
      <div className="space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-[#5A5A56] flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
          <span>All Admin Accounts &amp; Passwords ({members.length})</span>
        </h4>

        {loading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#5A5A56] bg-white border border-[#E4E4E0] rounded-lg">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading admin accounts...</span>
          </div>
        ) : (
          <ul className="space-y-3">
            {members.map((member) => {
              const isOwner = member.role === 'owner';
              const isEditingPassword = passwordTargetEmail === member.email;
              const activeTaskLabels = TASK_OPTIONS.filter(
                (t) => member.permissions[t.key]
              ).map((t) => t.label);

              return (
                <li
                  key={member.email}
                  className="bg-white border border-[#E4E4E0] rounded-lg p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <UserCheck className="w-4 h-4 text-[#141413] shrink-0" />
                        <span className="text-sm font-semibold text-[#141413] break-all">
                          {member.email}
                        </span>
                        {isOwner ? (
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-[#141413] text-white rounded">
                            Owner Admin
                          </span>
                        ) : (
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded ${
                              member.active
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {member.active ? 'Active' : 'Paused'}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 text-[10px] font-medium rounded inline-flex items-center gap-1 ${
                            member.hasPassword
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-red-50 text-red-700 border border-red-200'
                          }`}
                        >
                          <KeyRound className="w-2.5 h-2.5" />
                          <span>
                            {member.hasPassword ? 'Password Set' : 'No Password Set'}
                          </span>
                        </span>
                        <span className="px-2 py-0.5 text-[10px] font-medium bg-[#F5F5F2] text-[#5A5A56] rounded inline-flex items-center gap-1">
                          <Fingerprint className="w-2.5 h-2.5" />
                          <span>
                            {member.passkeysCount}{' '}
                            {member.passkeysCount === 1 ? 'Passkey' : 'Passkeys'}
                          </span>
                        </span>
                      </div>

                      <p className="text-xs text-[#5A5A56]">
                        {member.label}
                        {!isOwner && (
                          <>
                            {' '}
                            <span aria-hidden="true">·</span> Tasks:{' '}
                            <span className="text-[#141413] font-medium">
                              {activeTaskLabels.length > 0
                                ? activeTaskLabels.join(', ')
                                : 'No tasks assigned'}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => {
                          if (isEditingPassword) {
                            setPasswordTargetEmail(null);
                          } else {
                            setPasswordTargetEmail(member.email);
                            setTargetPasswordInput('');
                            setTargetConfirmInput('');
                            setShowTargetPassword(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#141413] bg-[#FFF8F6] border border-[#6D2932]/35 rounded hover:border-[#6D2932] cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3 text-[#6D2932]" />
                        <span>
                          {member.hasPassword ? 'Reset Password' : 'Add Password'}
                        </span>
                      </button>

                      {!isOwner && (
                        <>
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handleStartEdit(member)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#141413] border border-[#D4D4CE] rounded hover:border-[#141413] cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit Tasks</span>
                          </button>

                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleToggleActive(member)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#5A5A56] border border-[#D4D4CE] rounded hover:text-[#141413] hover:border-[#141413] cursor-pointer"
                          >
                            {member.active ? (
                              <>
                                <PauseCircle className="w-3.5 h-3.5 text-amber-700" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle className="w-3.5 h-3.5 text-emerald-700" />
                                <span>Activate</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleRemoveMember(member)}
                            aria-label={`Remove ${member.email}`}
                            className="p-1.5 text-[#5A5A56] hover:text-red-700 border border-[#D4D4CE] rounded hover:border-red-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isEditingPassword && (
                    <form
                      onSubmit={handleSaveAccountPassword}
                      className="pt-3 border-t border-[#EFEFED] flex flex-wrap items-end gap-2.5"
                    >
                      <div className="flex-1 min-w-[180px]">
                        <label className="block text-[11px] font-medium text-[#141413] mb-1">
                          New Password for {member.email}
                        </label>
                        <div className="relative">
                          <input
                            type={showTargetPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            maxLength={128}
                            value={targetPasswordInput}
                            onChange={(e) => setTargetPasswordInput(e.target.value)}
                            placeholder="Min 8 characters"
                            className="w-full h-9 px-3 pr-8 text-xs bg-[#FAFAFA] border border-[#D4D4CE] rounded-md"
                          />
                          <button
                            type="button"
                            onClick={() => setShowTargetPassword((prev) => !prev)}
                            aria-label={
                              showTargetPassword ? 'Hide password' : 'Show password'
                            }
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5A5A56] cursor-pointer"
                          >
                            {showTargetPassword ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="flex-1 min-w-[180px]">
                        <label className="block text-[11px] font-medium text-[#141413] mb-1">
                          Confirm Password
                        </label>
                        <input
                          type={showTargetPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          maxLength={128}
                          value={targetConfirmInput}
                          onChange={(e) => setTargetConfirmInput(e.target.value)}
                          placeholder="Re-enter password"
                          className="w-full h-9 px-3 text-xs bg-[#FAFAFA] border border-[#D4D4CE] rounded-md"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={busyKey !== null}
                          className="h-9 px-3.5 text-xs font-semibold bg-[#6D2932] hover:bg-[#582028] text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {busyKey === `pwd-${member.email}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <KeyRound className="w-3.5 h-3.5" />
                          )}
                          <span>Save Password</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPasswordTargetEmail(null)}
                          className="h-9 px-3 text-xs font-medium text-[#5A5A56] border border-[#D4D4CE] rounded-md hover:text-[#141413] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
