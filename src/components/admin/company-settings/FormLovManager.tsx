import { useMemo, useState } from 'react';
import { Edit3, List, Plus, Save, Search, Tag, Trash2, X } from 'lucide-react';
import { companySettingsService, type CompanyLov } from '../../../services/companySettingsService';
import { Button } from '../../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../ui/dialog';
import { Input } from '../../ui/input';
import { SettingsField } from './SettingsField';

interface FormLovManagerProps {
  lovs: CompanyLov[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onMessage: (msg: string) => void;
}

function splitAndMergeValues(existing: string[], rawInput: string): string[] {
  const parts = rawInput
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  if (parts.length === 0) return existing;

  const seen = new Set(existing.map((v) => v.toLowerCase()));
  const next = [...existing];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      next.push(part);
    }
  }
  return next;
}

export function FormLovManager({ lovs, loading, onRefresh, onMessage }: FormLovManagerProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [lovName, setLovName] = useState('');
  const [lovValues, setLovValues] = useState<string[]>([]);
  const [valueInput, setValueInput] = useState('');
  const [saving, setSaving] = useState(false);

  const [viewingLov, setViewingLov] = useState<CompanyLov | null>(null);
  const [viewSearch, setViewSearch] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setLovName('');
    setLovValues([]);
    setValueInput('');
  };

  const handleAddValue = () => {
    if (!valueInput.trim()) return;
    setLovValues((prev) => splitAndMergeValues(prev, valueInput));
    setValueInput('');
  };

  const handleRemoveValue = (idx: number) => {
    setLovValues((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleEdit = (lov: CompanyLov) => {
    setEditingId(lov.id);
    setLovName(lov.name);
    setLovValues(Array.isArray(lov.values) ? [...lov.values] : []);
    setValueInput('');
  };

  const handleSave = async () => {
    const trimmedName = lovName.trim();
    if (!trimmedName) return;

    const effectiveValues = valueInput.trim()
      ? splitAndMergeValues(lovValues, valueInput)
      : lovValues;

    if (effectiveValues.length === 0) {
      onMessage('Please add at least one value for the LOV.');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        await companySettingsService.updateLov(editingId, {
          name: trimmedName,
          values: effectiveValues,
        });
        onMessage(`LOV "${trimmedName}" updated successfully!`);
      } else {
        await companySettingsService.createLov({
          name: trimmedName,
          values: effectiveValues,
        });
        onMessage(`LOV "${trimmedName}" saved successfully!`);
      }
      resetForm();
      await onRefresh();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Failed to save LOV');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (lov: CompanyLov) => {
    try {
      await companySettingsService.deleteLov(lov.id);
      if (editingId === lov.id) resetForm();
      if (viewingLov?.id === lov.id) setViewingLov(null);
      await onRefresh();
      onMessage(`LOV "${lov.name}" deleted.`);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Failed to delete LOV');
    }
  };

  const filteredViewValues = useMemo(() => {
    if (!viewingLov) return [];
    const q = viewSearch.trim().toLowerCase();
    if (!q) return viewingLov.values;
    return viewingLov.values.filter((v) => v.toLowerCase().includes(q));
  }, [viewingLov, viewSearch]);

  const hasValues = lovValues.length > 0 || valueInput.trim().length > 0;

  return (
    <div className="cs-section-card" style={{ marginTop: 20 }}>
      <div className="cs-section-header">
        <div className="cs-section-header__left">
          <h2>
            <Tag size={17} /> LOV (List of Values) — New Values
          </h2>
          <p>
            Define reusable Lists of Values (e.g. Colors: Red, Blue, Green) and load them into Dropdown or Checkbox fields across any form.
          </p>
        </div>
      </div>

      <div className="cs-section-body" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="settings-flexi-create">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
            <h3 style={{ fontSize: 15, fontWeight: 600, margin: 0, color: 'var(--text-primary, #1e293b)' }}>
              {editingId ? 'Edit LOV & Values' : 'Define New LOV & Values'}
            </h3>
            {editingId && (
              <Button type="button" variant="outline" size="sm" onClick={resetForm}>
                <X size={13} /> Cancel Edit
              </Button>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <SettingsField className="company-settings__field" style={{ flex: '1 1 220px' }}>
              <label>LOV Name</label>
              <Input
                type="text"
                placeholder="e.g. Colors, Sizes, Packaging Type"
                value={lovName}
                onChange={(e) => setLovName(e.target.value)}
              />
            </SettingsField>

            <SettingsField className="company-settings__field" style={{ flex: '2 1 300px' }}>
              <label>Add New Value(s)</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <Input
                  type="text"
                  placeholder="Type value(s) separated by comma or press Add (e.g. Red, Blue, Green)"
                  value={valueInput}
                  onChange={(e) => setValueInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddValue();
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="default"
                  onClick={handleAddValue}
                  disabled={!valueInput.trim()}
                >
                  <Plus size={14} /> Add Value
                </Button>
              </div>
            </SettingsField>

            <div>
              <Button
                type="button"
                variant="default"
                size="default"
                className="settings-action"
                onClick={handleSave}
                disabled={saving || !lovName.trim() || !hasValues}
              >
                {editingId ? <Save size={14} /> : <Plus size={14} />}
                {saving ? 'Saving...' : editingId ? 'Save LOV' : 'Create LOV'}
              </Button>
            </div>
          </div>

          {lovValues.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 6,
                marginTop: 12,
                maxHeight: 132,
                overflowY: 'auto',
                padding: '6px 2px',
              }}
            >
              {lovValues.map((val, idx) => (
                <span
                  key={`${val}-${idx}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.1)',
                    color: 'var(--primary-500, #0a6ed1)',
                    border: '1px solid rgba(var(--primary-rgb, 10, 110, 209), 0.25)',
                    padding: '4px 10px',
                    borderRadius: 16,
                    fontSize: 13,
                    fontWeight: 500,
                  }}
                >
                  {val}
                  <button
                    type="button"
                    onClick={() => handleRemoveValue(idx)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'inherit',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                    title="Remove value"
                    aria-label={`Remove ${val}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="settings-flexi-list">
          <div
            className="settings-flexi-list-header"
            style={{ display: 'grid', gridTemplateColumns: '1.2fr 2fr auto', gap: 12, alignItems: 'center' }}
          >
            <div>LOV Name</div>
            <div>Defined Values</div>
            <div style={{ width: 90, textAlign: 'right' }}>Actions</div>
          </div>

          {loading ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-secondary, #64748b)', fontSize: 14 }}>
              Loading LOVs...
            </div>
          ) : lovs.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary, #64748b)', fontSize: 14 }}>
              No LOVs defined yet. Create one above (for example: <strong>Colors</strong> with values <strong>Red, Blue, Green</strong>).
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {lovs.map((lov) => (
                  <div
                    key={lov.id}
                    style={{
                      padding: '12px 16px',
                      borderBottom: '1px solid var(--border, #e2e8f0)',
                      display: 'grid',
                      gridTemplateColumns: '1.2fr 2fr auto',
                      gap: 12,
                      alignItems: 'center',
                      background: 'var(--surface-card, #fff)',
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary, #1e293b)' }}>
                      {lov.name}
                      <span style={{ display: 'block', fontSize: 11, fontWeight: 500, color: 'var(--text-secondary, #64748b)' }}>
                        {lov.values.length} {lov.values.length === 1 ? 'value' : 'values'}
                      </span>
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          setViewSearch('');
                          setViewingLov(lov);
                        }}
                        title={`View all ${lov.values.length} value(s) for ${lov.name}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 7,
                          padding: '6px 12px',
                          borderRadius: 999,
                          background: 'rgba(16, 185, 129, 0.12)',
                          border: '1px solid rgba(16, 185, 129, 0.35)',
                          color: '#10b981',
                          fontSize: 13.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <List size={14} />
                        <span>
                          {lov.values.length === 1
                            ? `${lov.values[0]} (View LOV)`
                            : `${lov.values.length} Values (View LOV)`}
                        </span>
                      </button>
                    </div>

                    <div style={{ width: 90, textAlign: 'right', display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
                      <Button
                        aria-label={`Edit ${lov.name}`}
                        variant="ghost"
                        size="icon-sm"
                        type="button"
                        className="settings-action"
                        onClick={() => handleEdit(lov)}
                        title="Edit LOV"
                      >
                        <Edit3 size={14} />
                      </Button>
                      <Button
                        aria-label={`Delete ${lov.name}`}
                        variant="ghost"
                        size="icon-sm"
                        type="button"
                        className="settings-action settings-icon--danger"
                        onClick={() => handleDelete(lov)}
                        title="Delete LOV"
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── View All LOV Values Modal ── */}
      <Dialog
        open={Boolean(viewingLov)}
        onOpenChange={(open) => {
          if (!open) {
            setViewingLov(null);
            setViewSearch('');
          }
        }}
      >
        <DialogContent className="sm:max-w-[560px]">
          {viewingLov && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base font-bold">
                  <Tag className="size-4 text-primary" />
                  <span>{viewingLov.name}</span>
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                    {viewingLov.values.length} {viewingLov.values.length === 1 ? 'value' : 'values'}
                  </span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  All defined values in this List of Values. Load them into any Dropdown or Checkbox flexi field.
                </DialogDescription>
              </DialogHeader>

              {viewingLov.values.length > 6 && (
                <div className="relative">
                  <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    type="text"
                    value={viewSearch}
                    onChange={(e) => setViewSearch(e.target.value)}
                    placeholder="Search values..."
                    aria-label="Search LOV values"
                    className="pl-9"
                  />
                </div>
              )}

              <div className="max-h-72 overflow-y-auto rounded-xl border border-border/70 bg-muted/20 p-3">
                {filteredViewValues.length === 0 ? (
                  <p className="text-center text-xs text-muted-foreground py-4 m-0">
                    No values match "{viewSearch}".
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {filteredViewValues.map((val, idx) => (
                      <span
                        key={`${viewingLov.id}-modal-${idx}`}
                        className="inline-flex items-center rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-medium text-primary"
                      >
                        {val}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <DialogFooter className="gap-2 sm:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const target = viewingLov;
                    setViewingLov(null);
                    setViewSearch('');
                    handleEdit(target);
                  }}
                >
                  <Edit3 className="size-3.5 mr-1.5" /> Edit LOV
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    setViewingLov(null);
                    setViewSearch('');
                  }}
                >
                  Close
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
