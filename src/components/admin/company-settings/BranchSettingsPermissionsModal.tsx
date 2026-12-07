import React, { useEffect, useMemo, useState } from 'react';
import { X, Copy, CheckCircle2, Shield, Sparkles, Loader2 } from 'lucide-react';
import {
  BRANCH_SETTING_FLAG_DEFS,
  DEFAULT_BRANCH_SETTINGS_FLAGS,
  RECOMMENDED_BRANCH_SETTINGS_FLAGS,
  resolveBranchSettingsFlags,
  type BranchSettingFlagKey,
  type BranchSettingsFlagsMap,
} from '../../../constants/branchSettingsFlags';
import { companySettingsService, type Branch } from '../../../services/companySettingsService';
import { Button } from '../../ui/button';
import { Select } from '../../ui/input';

interface BranchSettingsPermissionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialBranchId?: string;
}

export const BranchSettingsPermissionsModal: React.FC<BranchSettingsPermissionsModalProps> = ({
  isOpen,
  onClose,
  initialBranchId,
}) => {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(initialBranchId || '');
  const [flags, setFlags] = useState<BranchSettingsFlagsMap>({ ...DEFAULT_BRANCH_SETTINGS_FLAGS });
  const [copySourceId, setCopySourceId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await companySettingsService.listBranches(true);
        if (cancelled) return;
        setBranches(list);
        const targetId =
          initialBranchId && list.some((b) => b.id === initialBranchId)
            ? initialBranchId
            : list[0]?.id || '';
        setSelectedBranchId(targetId);
      } catch {
        // Ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, initialBranchId]);

  useEffect(() => {
    if (!isOpen || !selectedBranchId) return;
    let cancelled = false;
    setLoading(true);
    setStatusMsg(null);
    (async () => {
      try {
        const res = await companySettingsService.getBranchSettingsFlags(selectedBranchId);
        if (!cancelled) {
          setFlags(resolveBranchSettingsFlags(res.flags));
        }
      } catch (err: any) {
        if (!cancelled) {
          setStatusMsg({ type: 'error', text: err?.message || 'Failed to load branch flags' });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedBranchId]);

  const groupedDefs = useMemo(() => {
    const map = new Map<string, { tabLabel: string; items: typeof BRANCH_SETTING_FLAG_DEFS }>();
    for (const def of BRANCH_SETTING_FLAG_DEFS) {
      if (!map.has(def.tab)) {
        map.set(def.tab, { tabLabel: def.tabLabel, items: [] });
      }
      map.get(def.tab)!.items.push(def);
    }
    return Array.from(map.entries());
  }, []);

  if (!isOpen) return null;

  const enabledCount = Object.values(flags).filter(Boolean).length;

  const toggleFlag = (key: BranchSettingFlagKey) => {
    setFlags((prev) => ({ ...prev, [key]: !prev[key] }));
    setStatusMsg(null);
  };

  const applyPreset = (preset: 'recommended' | 'all' | 'none') => {
    if (preset === 'recommended') {
      setFlags({ ...RECOMMENDED_BRANCH_SETTINGS_FLAGS });
    } else if (preset === 'all') {
      const allOn = { ...DEFAULT_BRANCH_SETTINGS_FLAGS };
      for (const k of Object.keys(allOn) as BranchSettingFlagKey[]) allOn[k] = true;
      setFlags(allOn);
    } else {
      setFlags({ ...DEFAULT_BRANCH_SETTINGS_FLAGS });
    }
    setStatusMsg(null);
  };

  const handleSave = async () => {
    if (!selectedBranchId) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      await companySettingsService.updateBranchSettingsFlags(selectedBranchId, flags);
      setStatusMsg({ type: 'success', text: 'Branch settings permissions saved.' });
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err?.message || 'Failed to save permissions' });
    } finally {
      setSaving(false);
    }
  };

  const handleCopyFromBranch = async () => {
    if (!selectedBranchId || !copySourceId || copySourceId === selectedBranchId) return;
    setCopying(true);
    setStatusMsg(null);
    try {
      const res = await companySettingsService.copyBranchSettingsFlags(selectedBranchId, copySourceId);
      setFlags(resolveBranchSettingsFlags(res.flags));
      const src = branches.find((b) => b.id === copySourceId);
      setStatusMsg({
        type: 'success',
        text: `Copied settings permissions from ${src?.name || 'selected branch'}.`,
      });
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: err?.message || 'Failed to copy settings flags' });
    } finally {
      setCopying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-border bg-background shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-muted/30">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
              <Shield size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-foreground leading-tight">
                Branch Admin Settings Permissions
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Control which Company Settings sections each Branch Admin can access. Enabled sections use branch-isolated data.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </Button>
        </div>

        {/* Branch Selector, Copy & Presets Bar */}
        <div className="px-6 py-4 border-b border-border bg-muted/15 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5">
                Target Branch
              </label>
              <Select
                value={selectedBranchId}
                onChange={(e) => {
                  setSelectedBranchId(e.target.value);
                  setCopySourceId('');
                }}
                className="h-9 text-sm"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code}){b.isDefault ? ' — Default' : ''}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-muted-foreground mb-1.5">
                Copy Allowed Settings From Another Branch
              </label>
              <div className="flex items-center gap-2">
                <Select
                  value={copySourceId}
                  onChange={(e) => setCopySourceId(e.target.value)}
                  className="h-9 text-sm flex-1 min-w-0"
                >
                  <option value="">Select source branch...</option>
                  {branches
                    .filter((b) => b.id !== selectedBranchId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                </Select>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!copySourceId || copying || !selectedBranchId}
                  onClick={handleCopyFromBranch}
                  className="shrink-0 whitespace-nowrap"
                >
                  {copying ? <Loader2 size={14} className="animate-spin" /> : <Copy size={14} />}
                  Copy Flags
                </Button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-xs font-medium text-muted-foreground">
              <strong className="text-foreground">{enabledCount}</strong> of {BRANCH_SETTING_FLAG_DEFS.length} sections enabled for this branch
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyPreset('recommended')}
                className="border-primary/35 bg-primary/5 text-primary hover:bg-primary/10 whitespace-nowrap"
              >
                <Sparkles size={13} />
                Recommended
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyPreset('all')}
                className="whitespace-nowrap"
              >
                All On
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyPreset('none')}
                className="whitespace-nowrap text-muted-foreground"
              >
                All Off
              </Button>
            </div>
          </div>
        </div>

        {/* Flags Grid */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-muted-foreground gap-2">
              <Loader2 size={18} className="animate-spin" /> Loading branch permissions...
            </div>
          ) : (
            groupedDefs.map(([tabKey, group]) => (
              <div key={tabKey} className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="px-4 py-2.5 bg-muted/40 border-b border-border flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {group.tabLabel}
                  </span>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {group.items.filter((i) => flags[i.key]).length} / {group.items.length} enabled
                  </span>
                </div>
                <div className="divide-y divide-border">
                  {group.items.map((item) => {
                    const checked = Boolean(flags[item.key]);
                    return (
                      <div
                        key={item.key}
                        onClick={() => toggleFlag(item.key)}
                        className="flex items-center justify-between gap-4 px-4 py-3 cursor-pointer hover:bg-muted/20 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-medium text-foreground">{item.label}</span>
                            {item.recommended && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-600">
                                Recommended
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">{item.description}</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          aria-label={item.label}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFlag(item.key);
                          }}
                          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ${
                            checked ? 'bg-primary' : 'bg-muted-foreground/30'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition duration-200 ${
                              checked ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-border bg-muted/20 flex items-center justify-between gap-4">
          <div className="text-xs min-h-[18px]">
            {statusMsg && (
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  statusMsg.type === 'success' ? 'text-emerald-600' : 'text-destructive'
                }`}
              >
                {statusMsg.type === 'success' && <CheckCircle2 size={14} />}
                {statusMsg.text}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || loading || !selectedBranchId}
              onClick={handleSave}
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              Save Permissions
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
