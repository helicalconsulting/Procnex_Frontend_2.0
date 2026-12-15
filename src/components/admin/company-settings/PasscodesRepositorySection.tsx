import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Eye,
  EyeOff,
  Key,
  Lock,
  Plus,
  Power,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import {
  companySettingsService,
  type PasscodeBranchOption,
  type PasscodeLevel,
  type PasscodeUserOption,
  type SettingsPasscodeEntry,
} from '../../../services/companySettingsService';
import { Button } from '../../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../ui/dialog';
import { Input, Select } from '../../ui/input';

interface PasscodesRepositorySectionProps {
  canEdit: boolean;
  isPasscodeProtected: boolean;
  applicableLevel?: PasscodeLevel | 'LEGACY' | null;
  onLockNow: () => void;
  onStatusChanged: () => Promise<void> | void;
  onNotify: (msg: string) => void;
}

const LEVEL_META: Record<
  PasscodeLevel,
  { label: string; shortLabel: string; description: string; badgeBg: string; badgeColor: string }
> = {
  USER: {
    label: 'User Level',
    shortLabel: 'User',
    description: 'Applies to a specific user or all standard users by default.',
    badgeBg: 'rgba(59, 130, 246, 0.12)',
    badgeColor: '#2563eb',
  },
  BRANCH: {
    label: 'Branch Level',
    shortLabel: 'Branch',
    description: 'Applies to a specific branch or all branches by default.',
    badgeBg: 'rgba(14, 165, 233, 0.12)',
    badgeColor: '#0284c7',
  },
  ADMIN: {
    label: 'Admin Level',
    shortLabel: 'Admin',
    description: 'Applies to company Admin users accessing Company Settings.',
    badgeBg: 'rgba(245, 158, 11, 0.14)',
    badgeColor: '#d97706',
  },
  SUPER_ADMIN: {
    label: 'Super Admin Level',
    shortLabel: 'Super Admin',
    description: 'Applies to Super Admin users accessing Company Settings.',
    badgeBg: 'rgba(139, 92, 246, 0.14)',
    badgeColor: '#7c3aed',
  },
};

const ALL_LEVELS: PasscodeLevel[] = ['USER', 'BRANCH', 'ADMIN', 'SUPER_ADMIN'];

function LevelIcon({ level }: { level: PasscodeLevel }) {
  if (level === 'SUPER_ADMIN') return <ShieldAlert size={14} />;
  if (level === 'ADMIN') return <Shield size={14} />;
  if (level === 'BRANCH') return <Building2 size={14} />;
  return <User size={14} />;
}

export function PasscodesRepositorySection({
  canEdit,
  isPasscodeProtected,
  applicableLevel,
  onLockNow,
  onStatusChanged,
  onNotify,
}: PasscodesRepositorySectionProps) {
  const [entries, setEntries] = useState<SettingsPasscodeEntry[]>([]);
  const [branches, setBranches] = useState<PasscodeBranchOption[]>([]);
  const [users, setUsers] = useState<PasscodeUserOption[]>([]);
  const [callerLevel, setCallerLevel] = useState<PasscodeLevel>('ADMIN');
  const [callerBranchId, setCallerBranchId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterLevel, setFilterLevel] = useState<PasscodeLevel | 'ALL'>('ALL');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalLevel, setModalLevel] = useState<PasscodeLevel>('USER');
  const [modalTargetId, setModalTargetId] = useState<string>('DEFAULT');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchRepository = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await companySettingsService.listPasscodesRepository();
      setEntries(res.passcodes || []);
      setBranches(res.branches || []);
      setUsers(res.users || []);
      setCallerLevel(res.callerLevel || 'ADMIN');
      setCallerBranchId(res.callerBranchId || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load passwords repository');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRepository();
  }, [fetchRepository]);

  const canManageLevel = useCallback(
    (level: PasscodeLevel) => {
      if (!canEdit) return false;
      if (callerLevel === 'SUPER_ADMIN') return true;
      if (callerLevel === 'ADMIN') return level !== 'SUPER_ADMIN';
      if (callerLevel === 'BRANCH') return level === 'BRANCH' || level === 'USER';
      return level === 'USER';
    },
    [canEdit, callerLevel]
  );

  const manageableLevels = useMemo(
    () => ALL_LEVELS.filter((lvl) => canManageLevel(lvl)),
    [canManageLevel]
  );

  const filteredEntries = useMemo(() => {
    if (filterLevel === 'ALL') return entries;
    return entries.filter((e) => e.level === filterLevel);
  }, [entries, filterLevel]);

  const countsByLevel = useMemo(() => {
    const counts: Record<PasscodeLevel, number> = { USER: 0, BRANCH: 0, ADMIN: 0, SUPER_ADMIN: 0 };
    for (const e of entries) {
      if (e.level in counts) counts[e.level as PasscodeLevel] += 1;
    }
    return counts;
  }, [entries]);

  const availableBranches = useMemo(() => {
    if (callerLevel === 'BRANCH' && callerBranchId) {
      return branches.filter((b) => b.id === callerBranchId);
    }
    return branches;
  }, [branches, callerLevel, callerBranchId]);

  const configuredKeysByLevel = useMemo(() => {
    const map: Record<PasscodeLevel, Set<string>> = {
      USER: new Set(),
      BRANCH: new Set(),
      ADMIN: new Set(),
      SUPER_ADMIN: new Set(),
    };
    for (const e of entries) {
      if (e.level in map) {
        map[e.level as PasscodeLevel].add(e.targetKey);
      }
    }
    return map;
  }, [entries]);

  const pickDefaultTargetForLevel = useCallback(
    (lvl: PasscodeLevel) => {
      const configured = configuredKeysByLevel[lvl];
      if (lvl === 'BRANCH') {
        const unconfigured = availableBranches.find((b) => !configured.has(b.id));
        if (unconfigured) return unconfigured.id;
        return callerLevel === 'BRANCH' ? availableBranches[0]?.id || 'DEFAULT' : 'DEFAULT';
      }
      if (lvl === 'USER') {
        const unconfigured = users.find((u) => !configured.has(u.id));
        if (unconfigured) return unconfigured.id;
        return 'DEFAULT';
      }
      return 'DEFAULT';
    },
    [availableBranches, callerLevel, configuredKeysByLevel, users]
  );

  const openAddModal = (presetLevel?: PasscodeLevel, presetTargetKey?: string) => {
    const defaultLevel =
      presetLevel && canManageLevel(presetLevel)
        ? presetLevel
        : manageableLevels[0] || 'USER';
    setModalLevel(defaultLevel);
    setModalTargetId(presetTargetKey ?? pickDefaultTargetForLevel(defaultLevel));
    setNewPasscode('');
    setConfirmPasscode('');
    setShowPasscode(false);
    setModalError(null);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (newPasscode.trim().length < 4) {
      setModalError('Passcode must be at least 4 characters long.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setModalError('Passcodes do not match.');
      return;
    }

    setSaving(true);
    setModalError(null);
    try {
      await companySettingsService.upsertPasscodeRepository({
        level: modalLevel,
        targetId:
          modalLevel === 'BRANCH' || modalLevel === 'USER'
            ? modalTargetId === 'DEFAULT'
              ? null
              : modalTargetId
            : null,
        newPasscode: newPasscode.trim(),
        isActive: true,
      });
      setModalOpen(false);
      await fetchRepository();
      await onStatusChanged();
      onNotify(`${LEVEL_META[modalLevel].label} passcode saved.`);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to save passcode.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (entry: SettingsPasscodeEntry) => {
    setBusyId(entry.id);
    try {
      await companySettingsService.togglePasscodeRepository(entry.id, !entry.isActive);
      await fetchRepository();
      await onStatusChanged();
      onNotify(`${entry.targetLabel || LEVEL_META[entry.level].label} passcode ${!entry.isActive ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update passcode status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (entry: SettingsPasscodeEntry) => {
    setBusyId(entry.id);
    try {
      await companySettingsService.deletePasscodeRepository(entry.id);
      await fetchRepository();
      await onStatusChanged();
      onNotify(`${entry.targetLabel || LEVEL_META[entry.level].label} passcode removed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove passcode.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="cs-section-card">
      <div className="cs-section-header">
        <div className="cs-section-header__left">
          <h2>
            <Lock size={17} /> Passwords Repository (Multi-Level Access Passcodes)
          </h2>
          <p>
            Configure Company Settings access passcodes across User, Branch, Admin, and Super Admin levels.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {isPasscodeProtected && (
            <Button type="button" variant="outline" size="sm" onClick={onLockNow}>
              <Lock size={14} /> Lock Now
            </Button>
          )}
          {manageableLevels.length > 0 && (
            <Button
              type="button"
              size="sm"
              onClick={() => openAddModal(filterLevel === 'ALL' ? undefined : filterLevel)}
            >
              <Plus size={14} /> Set Passcode
            </Button>
          )}
        </div>
      </div>

      <div className="cs-section-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Status Banner */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            padding: '12px 14px',
            borderRadius: 10,
            background: isPasscodeProtected ? 'rgba(16, 185, 129, 0.08)' : 'rgba(245, 158, 11, 0.08)',
            border: isPasscodeProtected ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(245, 158, 11, 0.35)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {isPasscodeProtected ? (
              <ShieldCheck size={20} color="#10b981" />
            ) : (
              <Lock size={20} color="#f59e0b" />
            )}
            <div>
              <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
                {isPasscodeProtected
                  ? `Your Access Level is Protected${applicableLevel && applicableLevel !== 'LEGACY' ? ` (${LEVEL_META[applicableLevel].label})` : ''}`
                  : 'No Passcode Active for Your Access Level'}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Your role level: <strong>{LEVEL_META[callerLevel].label}</strong> • {entries.filter((e) => e.isActive).length} active passcode(s) in repository
              </div>
            </div>
          </div>
        </div>

        {/* Level Filter Tabs */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button
            type="button"
            size="sm"
            variant={filterLevel === 'ALL' ? 'default' : 'outline'}
            onClick={() => setFilterLevel('ALL')}
          >
            All Levels ({entries.length})
          </Button>
          {ALL_LEVELS.map((lvl) => (
            <Button
              key={lvl}
              type="button"
              size="sm"
              variant={filterLevel === lvl ? 'default' : 'outline'}
              onClick={() => setFilterLevel(lvl)}
            >
              <LevelIcon level={lvl} />
              {LEVEL_META[lvl].label} ({countsByLevel[lvl]})
            </Button>
          ))}
        </div>

        {error && (
          <div style={{ padding: '10px 12px', borderRadius: 8, background: 'rgba(239, 68, 68, 0.1)', color: '#dc2626', fontSize: 13 }}>
            {error}
          </div>
        )}

        {/* Repository List */}
        {loading ? (
          <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
            Loading passwords repository…
          </div>
        ) : filteredEntries.length === 0 ? (
          <div
            style={{
              padding: '24px 16px',
              textAlign: 'center',
              border: '1px dashed var(--border-color, #cbd5e1)',
              borderRadius: 10,
              color: 'var(--text-secondary)',
              fontSize: 13.5,
            }}
          >
            No passcodes configured for {filterLevel === 'ALL' ? 'any level' : LEVEL_META[filterLevel].label} yet.
            {manageableLevels.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openAddModal(filterLevel === 'ALL' ? undefined : filterLevel)}
                >
                  <Plus size={14} /> Add {filterLevel === 'ALL' ? '' : LEVEL_META[filterLevel].shortLabel + ' '}Passcode
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {filteredEntries.map((entry) => {
              const meta = LEVEL_META[entry.level as PasscodeLevel] || LEVEL_META.USER;
              const allowed = canManageLevel(entry.level as PasscodeLevel);
              const isBusy = busyId === entry.id;

              return (
                <div
                  key={entry.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border-color, #e2e8f0)',
                    background: 'var(--card-bg, transparent)',
                    opacity: entry.isActive ? 1 : 0.7,
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '2px 9px',
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 600,
                          background: meta.badgeBg,
                          color: meta.badgeColor,
                        }}
                      >
                        <LevelIcon level={entry.level as PasscodeLevel} />
                        {meta.label}
                      </span>
                      <span style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
                        {entry.targetLabel || entry.targetKey}
                      </span>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: entry.isActive ? 'rgba(16, 185, 129, 0.12)' : 'rgba(100, 116, 139, 0.12)',
                          color: entry.isActive ? '#059669' : '#64748b',
                        }}
                      >
                        {entry.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Passcode: •••••••• • Updated {new Date(entry.updatedAt).toLocaleDateString()}
                      {entry.updatedByName ? ` by ${entry.updatedByName}` : ''}
                    </div>
                  </div>

                  {allowed && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => openAddModal(entry.level as PasscodeLevel, entry.targetId || 'DEFAULT')}
                      >
                        <Key size={13} /> Change
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBusy}
                        onClick={() => handleToggle(entry)}
                      >
                        <Power size={13} /> {entry.isActive ? 'Disable' : 'Enable'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={isBusy}
                        onClick={() => handleDelete(entry)}
                      >
                        <Trash2 size={13} /> Remove
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Update Passcode Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="settings-dialog" style={{ maxWidth: 460 }}>
          <DialogHeader>
            <DialogTitle style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Key size={18} /> Set Passcode in Repository
            </DialogTitle>
            <DialogDescription>
              Assign or update a Company Settings access passcode for a specific level.
            </DialogDescription>
          </DialogHeader>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '4px 0' }}>
            {modalError && (
              <div style={{ padding: '9px 12px', borderRadius: 8, background: 'rgba(239, 68, 68, 0.1)', color: '#dc2626', fontSize: 13 }}>
                {modalError}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                Access Level
              </label>
              <Select
                value={modalLevel}
                onChange={(e) => {
                  const next = e.target.value as PasscodeLevel;
                  setModalLevel(next);
                  setModalTargetId(pickDefaultTargetForLevel(next));
                }}
              >
                {manageableLevels.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {LEVEL_META[lvl].label}
                  </option>
                ))}
              </Select>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                {LEVEL_META[modalLevel].description}
              </div>
            </div>

            {modalLevel === 'BRANCH' && (
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                  Target Branch
                </label>
                <Select
                  value={modalTargetId}
                  onChange={(e) => setModalTargetId(e.target.value)}
                >
                  {callerLevel !== 'BRANCH' && (
                    <option value="DEFAULT">
                      All Branches (Default){configuredKeysByLevel.BRANCH.has('DEFAULT') ? ' — ✓ Passcode Set' : ''}
                    </option>
                  )}
                  {availableBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code}){b.isDefault ? ' • Default' : ''}
                      {configuredKeysByLevel.BRANCH.has(b.id) ? ' — ✓ Passcode Set' : ''}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {modalLevel === 'USER' && (
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                  Target User
                </label>
                <Select
                  value={modalTargetId}
                  onChange={(e) => setModalTargetId(e.target.value)}
                >
                  <option value="DEFAULT">
                    All Users (Default){configuredKeysByLevel.USER.has('DEFAULT') ? ' — ✓ Passcode Set' : ''}
                  </option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.email}){configuredKeysByLevel.USER.has(u.id) ? ' — ✓ Passcode Set' : ''}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                Passcode (min 4 characters)
              </label>
              <div style={{ position: 'relative' }}>
                <Input
                  type={showPasscode ? 'text' : 'password'}
                  placeholder="Enter passcode"
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value)}
                  style={{ paddingRight: 40 }}
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((v) => !v)}
                  aria-label="Toggle passcode visibility"
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {showPasscode ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                Confirm Passcode
              </label>
              <Input
                type={showPasscode ? 'text' : 'password'}
                placeholder="Re-enter passcode"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving || newPasscode.trim().length < 4 || newPasscode !== confirmPasscode}
            >
              <Check size={15} /> {saving ? 'Saving…' : 'Save Passcode'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
