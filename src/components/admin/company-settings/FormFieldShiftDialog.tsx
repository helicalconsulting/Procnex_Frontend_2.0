import { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, CheckSquare, Copy, MoveRight, Square } from 'lucide-react';
import { companySettingsService, type FormFieldConfig } from '../../../services/companySettingsService';
import { Button } from '../../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../ui/dialog';
import { Select } from '../../ui/input';

export interface FormShiftOption {
  key: string;
  label: string;
}

interface FormFieldShiftDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  forms: FormShiftOption[];
  initialTargetFormKey?: string | null;
  onShifted: (targetFormKey: string, summaryMessage: string) => Promise<void> | void;
}

export function FormFieldShiftDialog({
  open,
  onOpenChange,
  forms,
  initialTargetFormKey,
  onShifted,
}: FormFieldShiftDialogProps) {
  const [allFields, setAllFields] = useState<FormFieldConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [targetFormKey, setTargetFormKey] = useState<string>('');
  const [selectedSourceForms, setSelectedSourceForms] = useState<string[]>([]);
  const [selectedFieldIds, setSelectedFieldIds] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<'copy' | 'move'>('copy');
  const [overwriteExisting, setOverwriteExisting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTargetFormKey(initialTargetFormKey || forms[0]?.key || '');
    setSelectedSourceForms([]);
    setSelectedFieldIds(new Set());
    setMode('copy');
    setOverwriteExisting(false);

    let cancelled = false;
    setLoading(true);
    companySettingsService
      .listFormFieldConfigs()
      .then((configs) => {
        if (!cancelled) setAllFields(configs);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load form fields');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, initialTargetFormKey, forms]);

  const fieldsByForm = useMemo(() => {
    const map = new Map<string, FormFieldConfig[]>();
    for (const field of allFields) {
      const list = map.get(field.formKey) || [];
      list.push(field);
      map.set(field.formKey, list);
    }
    return map;
  }, [allFields]);

  const targetFieldKeys = useMemo(() => {
    const targetList = fieldsByForm.get(targetFormKey) || [];
    return new Set(targetList.map((f) => f.fieldKey));
  }, [fieldsByForm, targetFormKey]);

  const availableSourceForms = useMemo(
    () => forms.filter((f) => f.key !== targetFormKey),
    [forms, targetFormKey]
  );

  // When targetFormKey changes, remove it from selectedSourceForms and prune its fields
  const handleTargetChange = (nextTarget: string) => {
    setTargetFormKey(nextTarget);
    setSelectedSourceForms((prev) => prev.filter((k) => k !== nextTarget));
    const targetIds = new Set((fieldsByForm.get(nextTarget) || []).map((f) => f.id).filter(Boolean) as string[]);
    if (targetIds.size > 0) {
      setSelectedFieldIds((prev) => {
        const next = new Set(prev);
        for (const id of targetIds) next.delete(id);
        return next;
      });
    }
  };

  const toggleSourceForm = (formKey: string) => {
    const formFields = (fieldsByForm.get(formKey) || []).filter((f) => Boolean(f.id));
    const isSelected = selectedSourceForms.includes(formKey);
    if (isSelected) {
      setSelectedSourceForms((prev) => prev.filter((k) => k !== formKey));
      setSelectedFieldIds((prev) => {
        const next = new Set(prev);
        for (const f of formFields) {
          if (f.id) next.delete(f.id);
        }
        return next;
      });
    } else {
      setSelectedSourceForms((prev) => [...prev, formKey]);
      setSelectedFieldIds((prev) => {
        const next = new Set(prev);
        for (const f of formFields) {
          if (f.id) next.add(f.id);
        }
        return next;
      });
    }
  };

  const handleSelectAllSourceForms = () => {
    const formsWithFields = availableSourceForms.filter(
      (f) => (fieldsByForm.get(f.key) || []).length > 0
    );
    if (selectedSourceForms.length === formsWithFields.length) {
      setSelectedSourceForms([]);
      setSelectedFieldIds(new Set());
      return;
    }
    const nextKeys = formsWithFields.map((f) => f.key);
    const nextIds = new Set<string>();
    for (const key of nextKeys) {
      for (const field of fieldsByForm.get(key) || []) {
        if (field.id) nextIds.add(field.id);
      }
    }
    setSelectedSourceForms(nextKeys);
    setSelectedFieldIds(nextIds);
  };

  const toggleField = (id: string) => {
    setSelectedFieldIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroupFields = (formKey: string) => {
    const ids = (fieldsByForm.get(formKey) || []).map((f) => f.id).filter(Boolean) as string[];
    const allChecked = ids.length > 0 && ids.every((id) => selectedFieldIds.has(id));
    setSelectedFieldIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (allChecked) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    if (!targetFormKey || selectedFieldIds.size === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await companySettingsService.shiftFormFieldConfigs({
        sourceFieldIds: Array.from(selectedFieldIds),
        targetFormKey,
        mode,
        overwriteExisting,
      });

      const targetLabel = forms.find((f) => f.key === targetFormKey)?.label || targetFormKey;
      const parts: string[] = [];
      if (result.createdCount > 0) parts.push(`${result.createdCount} added`);
      if (result.updatedCount > 0) parts.push(`${result.updatedCount} updated`);
      if (result.movedCount > 0) parts.push(`${result.movedCount} removed from source`);
      if (result.skippedCount > 0) parts.push(`${result.skippedCount} skipped (already existed)`);
      const detail = parts.length > 0 ? parts.join(', ') : 'No changes made';
      const summary = `${mode === 'move' ? 'Moved' : 'Copied'} fields to ${targetLabel}: ${detail}.`;

      onOpenChange(false);
      await onShifted(targetFormKey, summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to shift fields');
    } finally {
      setSubmitting(false);
    }
  };

  const formsWithFieldsCount = availableSourceForms.filter(
    (f) => (fieldsByForm.get(f.key) || []).length > 0
  ).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent style={{ maxWidth: 740, maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}>
        <DialogHeader>
          <DialogTitle style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ArrowRightLeft size={18} />
            Shift Fields Between Forms
          </DialogTitle>
          <DialogDescription>
            Select one or more source forms and copy or move their custom flexi fields into a target form.
          </DialogDescription>
        </DialogHeader>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, overflowY: 'auto', paddingRight: 4 }}>
          {error && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                fontSize: 13,
              }}
            >
              {error}
            </div>
          )}

          {/* Target Form & Mode */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 12, alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6, color: 'var(--text-secondary, #64748b)' }}>
                Target Form (Destination)
              </label>
              <Select
                aria-label="Target form"
                value={targetFormKey}
                onChange={(e) => handleTargetChange(e.target.value)}
              >
                {forms.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label} ({(fieldsByForm.get(f.key) || []).length} fields)
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6, color: 'var(--text-secondary, #64748b)' }}>
                Shift Mode
              </label>
              <div style={{ display: 'inline-flex', gap: 6 }}>
                <Button
                  type="button"
                  size="sm"
                  variant={mode === 'copy' ? 'default' : 'outline'}
                  onClick={() => setMode('copy')}
                >
                  <Copy size={13} /> Copy
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={mode === 'move' ? 'default' : 'outline'}
                  onClick={() => setMode('move')}
                >
                  <MoveRight size={13} /> Move
                </Button>
              </div>
            </div>
          </div>

          {/* Source Forms Multi-select */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary, #64748b)' }}>
                Source Forms (Select one or multiple)
              </label>
              {formsWithFieldsCount > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={handleSelectAllSourceForms}>
                  {selectedSourceForms.length === formsWithFieldsCount ? 'Clear All' : 'Select All Forms'}
                </Button>
              )}
            </div>

            {loading ? (
              <div style={{ padding: 16, fontSize: 13, color: 'var(--text-secondary, #64748b)' }}>
                Loading forms and fields...
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {availableSourceForms.map((form) => {
                  const count = (fieldsByForm.get(form.key) || []).length;
                  const checked = selectedSourceForms.includes(form.key);
                  return (
                    <button
                      key={form.key}
                      type="button"
                      disabled={count === 0}
                      onClick={() => toggleSourceForm(form.key)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '6px 10px',
                        borderRadius: 8,
                        fontSize: 13,
                        fontWeight: 500,
                        cursor: count === 0 ? 'not-allowed' : 'pointer',
                        opacity: count === 0 ? 0.5 : 1,
                        border: checked
                          ? '1px solid var(--primary-500, #0a6ed1)'
                          : '1px solid var(--border, #e2e8f0)',
                        background: checked
                          ? 'rgba(var(--primary-rgb, 10, 110, 209), 0.1)'
                          : 'var(--surface-card, #fff)',
                        color: checked
                          ? 'var(--primary-500, #0a6ed1)'
                          : 'var(--text-primary, #1e293b)',
                      }}
                    >
                      {checked ? <CheckSquare size={14} /> : <Square size={14} />}
                      <span>{form.label}</span>
                      <span
                        style={{
                          fontSize: 11,
                          padding: '1px 6px',
                          borderRadius: 10,
                          background: 'var(--muted, #f1f5f9)',
                          color: 'var(--text-secondary, #475569)',
                        }}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Fields List Grouped by Selected Source Forms */}
          {selectedSourceForms.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary, #64748b)' }}>
                Fields to {mode === 'move' ? 'Move' : 'Copy'} ({selectedFieldIds.size} selected)
              </div>
              <div
                style={{
                  border: '1px solid var(--border, #e2e8f0)',
                  borderRadius: 8,
                  maxHeight: 260,
                  overflowY: 'auto',
                }}
              >
                {selectedSourceForms.map((formKey) => {
                  const formLabel = forms.find((f) => f.key === formKey)?.label || formKey;
                  const groupFields = fieldsByForm.get(formKey) || [];
                  if (groupFields.length === 0) return null;
                  const groupAllSelected = groupFields.every((f) => f.id && selectedFieldIds.has(f.id));

                  return (
                    <div key={formKey}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '8px 12px',
                          background: 'var(--muted, #f8fafc)',
                          borderBottom: '1px solid var(--border, #e2e8f0)',
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        <span>{formLabel}</span>
                        <button
                          type="button"
                          onClick={() => toggleGroupFields(formKey)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--primary-500, #0a6ed1)',
                            cursor: 'pointer',
                            fontSize: 12,
                            fontWeight: 600,
                          }}
                        >
                          {groupAllSelected ? 'Deselect All' : 'Select All'}
                        </button>
                      </div>
                      {groupFields.map((field) => {
                        const fieldId = field.id || '';
                        const isChecked = Boolean(fieldId && selectedFieldIds.has(fieldId));
                        const existsInTarget = targetFieldKeys.has(field.fieldKey);
                        return (
                          <label
                            key={fieldId || `${formKey}-${field.fieldKey}`}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              padding: '8px 12px',
                              borderBottom: '1px solid var(--border, #e2e8f0)',
                              cursor: 'pointer',
                              fontSize: 13,
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => fieldId && toggleField(fieldId)}
                              />
                              <div>
                                <div style={{ fontWeight: 500, color: 'var(--text-primary, #1e293b)' }}>
                                  {field.label}
                                </div>
                                <div style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)' }}>
                                  Key: {field.fieldKey}
                                </div>
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              {existsInTarget && (
                                <span
                                  style={{
                                    fontSize: 11,
                                    padding: '2px 7px',
                                    borderRadius: 8,
                                    background: '#fef3c7',
                                    color: '#92400e',
                                    fontWeight: 500,
                                  }}
                                >
                                  Exists in target
                                </span>
                              )}
                              <span
                                style={{
                                  fontSize: 11,
                                  padding: '2px 8px',
                                  borderRadius: 10,
                                  background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.12)',
                                  color: 'var(--primary-500, #0a6ed1)',
                                  fontWeight: 600,
                                  textTransform: 'capitalize',
                                }}
                              >
                                {field.fieldType}
                              </span>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Conflict handling */}
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-secondary, #475569)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={overwriteExisting}
              onChange={(e) => setOverwriteExisting(e.target.checked)}
            />
            Overwrite fields in target form if the same Field Key already exists
          </label>
        </div>

        <DialogFooter style={{ marginTop: 8 }}>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || !targetFormKey || selectedFieldIds.size === 0}
          >
            {submitting
              ? mode === 'move'
                ? 'Moving...'
                : 'Copying...'
              : `${mode === 'move' ? 'Move' : 'Copy'} ${selectedFieldIds.size} Field${selectedFieldIds.size === 1 ? '' : 's'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
