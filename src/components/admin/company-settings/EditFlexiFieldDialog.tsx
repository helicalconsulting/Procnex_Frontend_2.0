import { useEffect, useState } from 'react';
import { Edit3, Plus, Save, X } from 'lucide-react';
import {
  companySettingsService,
  type FlexiFieldValidationRules,
  type FormFieldConfig,
} from '../../../services/companySettingsService';
import {
  DEFAULT_FLEXI_ALLOWED_FILE_TYPES,
  DEFAULT_FLEXI_MAX_FILE_SIZE_MB,
  FLEXI_FILE_TYPE_PRESETS,
} from '../../../utils/flexiFieldValidation';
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
import { SettingsField } from './SettingsField';

interface EditFlexiFieldDialogProps {
  field: FormFieldConfig | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void> | void;
}

export function EditFlexiFieldDialog({
  field,
  open,
  onOpenChange,
  onSaved,
}: EditFlexiFieldDialogProps) {
  const [label, setLabel] = useState('');
  const [fieldType, setFieldType] = useState('alphabetical');
  const [required, setRequired] = useState(true);
  const [options, setOptions] = useState<string[]>([]);
  const [optionInput, setOptionInput] = useState('');
  const [minLength, setMinLength] = useState('');
  const [maxLength, setMaxLength] = useState('');
  const [allowSpaces, setAllowSpaces] = useState(true);
  const [allowDecimal, setAllowDecimal] = useState(false);
  const [decimalPlaces, setDecimalPlaces] = useState('2');
  const [dateRule, setDateRule] = useState<'any' | 'past' | 'future' | 'range'>('any');
  const [minDate, setMinDate] = useState('');
  const [maxDate, setMaxDate] = useState('');
  const [minSelections, setMinSelections] = useState('');
  const [maxSelections, setMaxSelections] = useState('');
  const [allowedFileTypes, setAllowedFileTypes] = useState<string[]>([...DEFAULT_FLEXI_ALLOWED_FILE_TYPES]);
  const [maxFileSizeMb, setMaxFileSizeMb] = useState(String(DEFAULT_FLEXI_MAX_FILE_SIZE_MB));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !field) return;
    const rules = field.validationRules || {};
    setError(null);
    setLabel(field.label);
    setFieldType(field.fieldType);
    setRequired(field.fieldType === 'checkbox' ? rules.required === true : rules.required !== false);
    setOptions(Array.isArray(field.options) ? [...field.options] : []);
    setOptionInput('');
    setMinLength(rules.minLength !== undefined ? String(rules.minLength) : '');
    setMaxLength(rules.maxLength !== undefined ? String(rules.maxLength) : '');
    setAllowSpaces(rules.allowSpaces !== false);
    setAllowDecimal(Boolean(rules.allowDecimal));
    setDecimalPlaces(rules.decimalPlaces !== undefined ? String(rules.decimalPlaces) : '2');
    setDateRule(rules.dateRule || 'any');
    setMinDate(rules.minDate || '');
    setMaxDate(rules.maxDate || '');
    setMinSelections(rules.minSelections !== undefined ? String(rules.minSelections) : '');
    setMaxSelections(rules.maxSelections !== undefined ? String(rules.maxSelections) : '');
    setAllowedFileTypes(
      rules.allowedFileTypes && rules.allowedFileTypes.length > 0
        ? [...rules.allowedFileTypes]
        : [...DEFAULT_FLEXI_ALLOWED_FILE_TYPES]
    );
    setMaxFileSizeMb(
      rules.maxFileSizeMb !== undefined ? String(rules.maxFileSizeMb) : String(DEFAULT_FLEXI_MAX_FILE_SIZE_MB)
    );
  }, [open, field]);

  const handleFieldTypeChange = (nextType: string) => {
    setFieldType(nextType);
    if (nextType === 'checkbox') setRequired(false);
    else if (fieldType === 'checkbox') setRequired(true);
  };

  const handleAddOption = () => {
    const trimmed = optionInput.trim();
    if (!trimmed) return;
    if (!options.includes(trimmed)) {
      setOptions((prev) => [...prev, trimmed]);
    }
    setOptionInput('');
  };

  const toggleAllowedFilePreset = (extensions: string[]) => {
    setAllowedFileTypes((prev) => {
      const hasAll = extensions.every((ext) => prev.includes(ext));
      if (hasAll) {
        return prev.filter((ext) => !extensions.includes(ext));
      }
      return Array.from(new Set([...prev, ...extensions]));
    });
  };

  const handleSave = async () => {
    if (!field?.id || !label.trim()) return;
    setError(null);

    const pendingOpt = optionInput.trim();
    const effectiveOptions =
      fieldType === 'dropdown' || fieldType === 'checkbox'
        ? pendingOpt && !options.includes(pendingOpt)
          ? [...options, pendingOpt]
          : options
        : [];

    if (fieldType === 'dropdown' && effectiveOptions.length === 0) {
      setError('Please add at least one option for the dropdown field.');
      return;
    }
    if (fieldType === 'checkbox' && effectiveOptions.length === 0) {
      setError('Please enter at least one checkbox name.');
      return;
    }

    const rules: FlexiFieldValidationRules = { required };

    if (fieldType === 'alphabetical' || fieldType === 'alphanumeric' || fieldType === 'number') {
      const minL = minLength.trim() !== '' ? parseInt(minLength, 10) : undefined;
      const maxL = maxLength.trim() !== '' ? parseInt(maxLength, 10) : undefined;
      if (minL !== undefined && (isNaN(minL) || minL < 0)) {
        setError('Min string length must be 0 or greater.');
        return;
      }
      if (maxL !== undefined && (isNaN(maxL) || maxL < 1)) {
        setError('Max string length must be at least 1.');
        return;
      }
      if (minL !== undefined && maxL !== undefined && minL > maxL) {
        setError('Min string length cannot be greater than max string length.');
        return;
      }
      if (minL !== undefined) rules.minLength = minL;
      if (maxL !== undefined) rules.maxLength = maxL;
    }

    if (fieldType === 'alphanumeric') {
      rules.allowSpaces = allowSpaces;
    }

    if (fieldType === 'number') {
      rules.allowDecimal = allowDecimal;
      if (allowDecimal) {
        const dp = decimalPlaces.trim() !== '' ? parseInt(decimalPlaces, 10) : 2;
        if (isNaN(dp) || dp < 0 || dp > 10) {
          setError('Decimal places must be between 0 and 10.');
          return;
        }
        rules.decimalPlaces = dp;
      }
    }

    if (fieldType === 'date') {
      rules.dateRule = dateRule;
      if (dateRule === 'range') {
        if (minDate) rules.minDate = minDate;
        if (maxDate) rules.maxDate = maxDate;
        if (minDate && maxDate && minDate > maxDate) {
          setError('Min date cannot be after max date.');
          return;
        }
      }
    }

    if (fieldType === 'checkbox' && effectiveOptions.length > 1) {
      const minS = minSelections.trim() !== '' ? parseInt(minSelections, 10) : undefined;
      const maxS = maxSelections.trim() !== '' ? parseInt(maxSelections, 10) : undefined;
      if (minS !== undefined && (isNaN(minS) || minS < 0 || minS > effectiveOptions.length)) {
        setError(`Min selections must be between 0 and ${effectiveOptions.length}.`);
        return;
      }
      if (maxS !== undefined && (isNaN(maxS) || maxS < 1 || maxS > effectiveOptions.length)) {
        setError(`Max selections must be between 1 and ${effectiveOptions.length}.`);
        return;
      }
      if (minS !== undefined && maxS !== undefined && minS > maxS) {
        setError('Min selections cannot exceed max selections.');
        return;
      }
      if (minS !== undefined) rules.minSelections = minS;
      if (maxS !== undefined) rules.maxSelections = maxS;
    }

    if (fieldType === 'attachment') {
      if (allowedFileTypes.length === 0) {
        setError('Please select at least one allowed file type.');
        return;
      }
      const maxMb = maxFileSizeMb.trim() !== '' ? parseFloat(maxFileSizeMb) : DEFAULT_FLEXI_MAX_FILE_SIZE_MB;
      if (isNaN(maxMb) || maxMb <= 0 || maxMb > 100) {
        setError('Max file size must be between 0.1 and 100 MB.');
        return;
      }
      rules.allowedFileTypes = allowedFileTypes;
      rules.maxFileSizeMb = maxMb;
    }

    setSaving(true);
    try {
      await companySettingsService.updateFormFieldConfig(field.id, {
        label: label.trim(),
        fieldType,
        options: effectiveOptions,
        validationRules: rules,
      });
      onOpenChange(false);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update flexi field');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!saving) onOpenChange(nextOpen); }}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        style={{ maxWidth: 680, maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
      >
        <DialogHeader>
          <DialogTitle style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Edit3 size={17} />
            Edit Custom Flexi Field
          </DialogTitle>
          <DialogDescription>
            Update the field name, type, options, and validation rules.
          </DialogDescription>
        </DialogHeader>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto', paddingRight: 4 }}>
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

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <SettingsField className="company-settings__field" style={{ flex: '1 1 220px' }}>
              <label>Field Name</label>
              <Input
                type="text"
                placeholder="e.g. Emergency Contact / Project Code"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </SettingsField>
            <SettingsField className="company-settings__field" style={{ width: 180 }}>
              <label>Type</label>
              <Select value={fieldType} onChange={(e) => handleFieldTypeChange(e.target.value)}>
                <option value="alphabetical">Alphabetic</option>
                <option value="alphanumeric">Alphanumeric</option>
                <option value="number">Number</option>
                <option value="date">Date</option>
                <option value="dropdown">Dropdown</option>
                <option value="checkbox">Checkbox</option>
                <option value="attachment">Attachment</option>
              </Select>
            </SettingsField>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                height: 38,
                padding: '0 8px',
                fontSize: 13,
                fontWeight: 500,
                color: 'var(--text-primary, #1e293b)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={required}
                onChange={(e) => setRequired(e.target.checked)}
                style={{ width: 16, height: 16, cursor: 'pointer' }}
              />
              Required
            </label>
          </div>

          {(fieldType === 'alphabetical' || fieldType === 'alphanumeric') && (
            <div
              style={{
                padding: '14px 16px',
                background: 'var(--surface-elevated, #f8fafc)',
                borderRadius: 8,
                border: '1px solid var(--border, #e2e8f0)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                {fieldType === 'alphabetical'
                  ? 'Alphabetic String Length Validation'
                  : 'Alphanumeric String Length & Format Validation'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                <SettingsField className="company-settings__field" style={{ width: 160 }}>
                  <label>Min String Length</label>
                  <Input
                    type="number"
                    min={0}
                    max={5000}
                    placeholder="e.g. 2"
                    value={minLength}
                    onChange={(e) => setMinLength(e.target.value)}
                  />
                </SettingsField>
                <SettingsField className="company-settings__field" style={{ width: 160 }}>
                  <label>Max String Length</label>
                  <Input
                    type="number"
                    min={1}
                    max={5000}
                    placeholder="e.g. 50"
                    value={maxLength}
                    onChange={(e) => setMaxLength(e.target.value)}
                  />
                </SettingsField>
                {fieldType === 'alphanumeric' && (
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      height: 38,
                      fontSize: 13,
                      fontWeight: 500,
                      color: 'var(--text-primary, #1e293b)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={allowSpaces}
                      onChange={(e) => setAllowSpaces(e.target.checked)}
                      style={{ width: 16, height: 16, cursor: 'pointer' }}
                    />
                    Allow Spaces
                  </label>
                )}
              </div>
            </div>
          )}

          {fieldType === 'number' && (
            <div
              style={{
                padding: '14px 16px',
                background: 'var(--surface-elevated, #f8fafc)',
                borderRadius: 8,
                border: '1px solid var(--border, #e2e8f0)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                Numerical Validation (Decimal &amp; String Length)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    height: 38,
                    paddingRight: 8,
                    fontSize: 13,
                    fontWeight: 500,
                    color: 'var(--text-primary, #1e293b)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={allowDecimal}
                    onChange={(e) => setAllowDecimal(e.target.checked)}
                    style={{ width: 16, height: 16, cursor: 'pointer' }}
                  />
                  Allow Decimal
                </label>
                {allowDecimal && (
                  <SettingsField className="company-settings__field" style={{ width: 160 }}>
                    <label>Decimal Places</label>
                    <Input
                      type="number"
                      min={0}
                      max={10}
                      placeholder="e.g. 2"
                      value={decimalPlaces}
                      onChange={(e) => setDecimalPlaces(e.target.value)}
                    />
                  </SettingsField>
                )}
                <SettingsField className="company-settings__field" style={{ width: 160 }}>
                  <label>Min String Length</label>
                  <Input
                    type="number"
                    min={0}
                    max={5000}
                    placeholder="e.g. 1"
                    value={minLength}
                    onChange={(e) => setMinLength(e.target.value)}
                  />
                </SettingsField>
                <SettingsField className="company-settings__field" style={{ width: 160 }}>
                  <label>Max String Length</label>
                  <Input
                    type="number"
                    min={1}
                    max={5000}
                    placeholder="e.g. 12"
                    value={maxLength}
                    onChange={(e) => setMaxLength(e.target.value)}
                  />
                </SettingsField>
              </div>
            </div>
          )}

          {fieldType === 'date' && (
            <div
              style={{
                padding: '14px 16px',
                background: 'var(--surface-elevated, #f8fafc)',
                borderRadius: 8,
                border: '1px solid var(--border, #e2e8f0)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                Date Validation Rules
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
                <SettingsField className="company-settings__field" style={{ width: 210 }}>
                  <label>Allowed Dates</label>
                  <Select
                    value={dateRule}
                    onChange={(e) => setDateRule(e.target.value as 'any' | 'past' | 'future' | 'range')}
                  >
                    <option value="any">Any Date</option>
                    <option value="past">Past / Today Only</option>
                    <option value="future">Future / Today Only</option>
                    <option value="range">Custom Date Range</option>
                  </Select>
                </SettingsField>
                {dateRule === 'range' && (
                  <>
                    <SettingsField className="company-settings__field" style={{ width: 170 }}>
                      <label>Min Date</label>
                      <Input type="date" value={minDate} onChange={(e) => setMinDate(e.target.value)} />
                    </SettingsField>
                    <SettingsField className="company-settings__field" style={{ width: 170 }}>
                      <label>Max Date</label>
                      <Input type="date" value={maxDate} onChange={(e) => setMaxDate(e.target.value)} />
                    </SettingsField>
                  </>
                )}
              </div>
            </div>
          )}

          {(fieldType === 'dropdown' || fieldType === 'checkbox') && (
            <div
              style={{
                padding: '14px 16px',
                background: 'var(--surface-elevated, #f8fafc)',
                borderRadius: 8,
                border: '1px solid var(--border, #e2e8f0)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                {fieldType === 'checkbox' ? 'Checkbox Name(s) / Label(s)' : 'Dropdown Options'}{' '}
                <span style={{ color: '#dc2626' }}>*</span>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <Input
                  type="text"
                  placeholder={
                    fieldType === 'checkbox'
                      ? 'Type a checkbox name and press Add'
                      : 'Type an option and press Add (e.g. Regular, Express)'
                  }
                  value={optionInput}
                  onChange={(e) => setOptionInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddOption();
                    }
                  }}
                />
                <Button type="button" variant="outline" size="sm" onClick={handleAddOption} disabled={!optionInput.trim()}>
                  <Plus size={13} /> Add
                </Button>
              </div>
              {options.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {options.map((opt, idx) => (
                    <span
                      key={idx}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '3px 10px',
                        borderRadius: 12,
                        background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.12)',
                        color: 'var(--primary-500, #0a6ed1)',
                        fontSize: 12,
                        fontWeight: 500,
                      }}
                    >
                      {opt}
                      <button
                        type="button"
                        onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'inherit',
                          cursor: 'pointer',
                          padding: 0,
                          display: 'flex',
                          alignItems: 'center',
                        }}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: '#dc2626' }}>
                  {fieldType === 'checkbox'
                    ? 'At least one checkbox name is required.'
                    : 'At least one option is required to save a dropdown field.'}
                </div>
              )}

              {fieldType === 'checkbox' && options.length > 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 4 }}>
                  <SettingsField className="company-settings__field" style={{ width: 160 }}>
                    <label>Min Selections</label>
                    <Input
                      type="number"
                      min={0}
                      max={options.length}
                      placeholder="e.g. 1"
                      value={minSelections}
                      onChange={(e) => setMinSelections(e.target.value)}
                    />
                  </SettingsField>
                  <SettingsField className="company-settings__field" style={{ width: 160 }}>
                    <label>Max Selections</label>
                    <Input
                      type="number"
                      min={1}
                      max={options.length}
                      placeholder={`e.g. ${options.length}`}
                      value={maxSelections}
                      onChange={(e) => setMaxSelections(e.target.value)}
                    />
                  </SettingsField>
                </div>
              )}
            </div>
          )}

          {fieldType === 'attachment' && (
            <div
              style={{
                padding: '14px 16px',
                background: 'var(--surface-elevated, #f8fafc)',
                borderRadius: 8,
                border: '1px solid var(--border, #e2e8f0)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #1e293b)' }}>
                Attachment Validation Rules
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
                {FLEXI_FILE_TYPE_PRESETS.map((preset) => {
                  const checked = preset.extensions.every((ext) => allowedFileTypes.includes(ext));
                  return (
                    <label
                      key={preset.id}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 13,
                        color: 'var(--text-primary, #1e293b)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAllowedFilePreset(preset.extensions)}
                        style={{ width: 15, height: 15, cursor: 'pointer' }}
                      />
                      {preset.label}
                    </label>
                  );
                })}
              </div>
              <SettingsField className="company-settings__field" style={{ width: 180 }}>
                <label>Max File Size (MB)</label>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  step="0.5"
                  placeholder="e.g. 10"
                  value={maxFileSizeMb}
                  onChange={(e) => setMaxFileSizeMb(e.target.value)}
                />
              </SettingsField>
            </div>
          )}
        </div>

        <DialogFooter style={{ marginTop: 8 }}>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleSave}
            disabled={
              saving ||
              !label.trim() ||
              ((fieldType === 'dropdown' || fieldType === 'checkbox') && options.length === 0 && !optionInput.trim())
            }
          >
            <Save size={14} />
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
