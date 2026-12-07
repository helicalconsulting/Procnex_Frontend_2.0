import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  CheckSquare,
  ChevronDown,
  Download,
  FileText,
  Hash,
  Paperclip,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import {
  companySettingsService,
  type FlexiFieldValidationRules,
  type FormFieldConfig,
} from '../../services/companySettingsService';
import {
  formatFlexiValidationSummary,
  isCheckboxOptionDisabled,
  resolveFlexiDateBounds,
  sanitizeFlexiFieldInput,
  toggleMultiCheckboxOption,
  validateFlexiFieldValue,
} from '../../utils/flexiFieldValidation';

export interface FlexiFieldAttachment {
  name: string;
  size?: string | number;
  type?: string;
  dataUrl?: string;
  url?: string;
}

export interface FlexiFieldEntry {
  fieldKey: string;
  label: string;
  fieldType: string;
  value: string;
  options?: string[];
  validationRules?: FlexiFieldValidationRules | null;
  attachment?: FlexiFieldAttachment | null;
}

interface DataEntryFlexiFieldsProps {
  formKey: string;
  formLabel: string;
  fields: FlexiFieldEntry[];
  onChange: (fields: FlexiFieldEntry[]) => void;
  disabled?: boolean;
  title?: string;
  description?: string;
  compact?: boolean;
  className?: string;
}

const FIELD_TYPE_META: Record<string, { label: string; icon: typeof FileText }> = {
  alphabetical: { label: 'Alphabetic', icon: Type },
  alphabetic: { label: 'Alphabetic', icon: Type },
  alphanumeric: { label: 'Alphanumeric', icon: Type },
  text: { label: 'Text', icon: Type },
  number: { label: 'Number', icon: Hash },
  numerical: { label: 'Number', icon: Hash },
  date: { label: 'Date', icon: CalendarDays },
  dropdown: { label: 'Dropdown', icon: ChevronDown },
  checkbox: { label: 'Checkbox', icon: CheckSquare },
  attachment: { label: 'Attachment', icon: Paperclip },
  file: { label: 'Attachment', icon: Paperclip },
};

export function normalizeFlexiFieldList(raw: unknown): FlexiFieldEntry[] {
  if (!Array.isArray(raw)) return [];
  const result: FlexiFieldEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const fieldKey = String(obj.fieldKey ?? '').trim();
    const label = String(obj.label ?? '').trim();
    if (!fieldKey || !label) continue;
    result.push({
      fieldKey,
      label,
      fieldType: String(obj.fieldType ?? 'alphanumeric').trim() || 'alphanumeric',
      value: obj.value === undefined || obj.value === null ? '' : String(obj.value),
      options: Array.isArray(obj.options) ? obj.options.map((o) => String(o)) : undefined,
      validationRules:
        obj.validationRules && typeof obj.validationRules === 'object'
          ? (obj.validationRules as FlexiFieldValidationRules)
          : undefined,
      attachment:
        obj.attachment && typeof obj.attachment === 'object'
          ? (obj.attachment as FlexiFieldAttachment)
          : undefined,
    });
  }
  return result;
}

export function validateDataEntryFlexiFields(fields: FlexiFieldEntry[]): string | null {
  for (const field of fields) {
    const type = (field.fieldType || '').toLowerCase();
    const targetVal =
      type === 'file' || type === 'attachment'
        ? field.attachment?.name || field.value || null
        : field.value;
    const err = validateFlexiFieldValue(
      {
        label: field.label,
        fieldType: field.fieldType,
        options: field.options,
        validationRules: field.validationRules,
      },
      targetVal,
      { enforceRequired: true }
    );
    if (err) return err;
  }
  return null;
}

function downloadAttachment(att: FlexiFieldAttachment) {
  const src = att.dataUrl || att.url;
  if (!src) return;
  const link = document.createElement('a');
  link.href = src;
  link.download = att.name || 'attachment';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function DataEntryFlexiFields({
  formKey,
  formLabel,
  fields,
  onChange,
  disabled = false,
  title = 'Additional Flexible Fields',
  description,
  compact = false,
  className = '',
}: DataEntryFlexiFieldsProps) {
  const baseId = useId();
  const menuId = `${baseId}-menu`;
  const containerRef = useRef<HTMLDivElement>(null);

  const [configuredFields, setConfiguredFields] = useState<FormFieldConfig[]>([]);
  const [loadingConfigs, setLoadingConfigs] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [touchedKeys, setTouchedKeys] = useState<Record<string, boolean>>({});
  const [attachmentErrors, setAttachmentErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    setLoadingConfigs(true);
    companySettingsService
      .listFormFieldConfigs(formKey)
      .then((list) => {
        if (cancelled) return;
        const active = (list || [])
          .filter((f) => f.isVisible !== false)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        setConfiguredFields(active);
      })
      .catch(() => {
        if (!cancelled) setConfiguredFields([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingConfigs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [formKey]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const availableToAdd = useMemo(() => {
    const usedKeys = new Set(fields.map((f) => f.fieldKey));
    return configuredFields.filter((cfg) => !usedKeys.has(cfg.fieldKey));
  }, [configuredFields, fields]);

  const filteredAvailable = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return availableToAdd;
    return availableToAdd.filter(
      (f) => f.label.toLowerCase().includes(q) || f.fieldType.toLowerCase().includes(q)
    );
  }, [availableToAdd, searchQuery]);

  if (disabled && fields.length === 0) {
    return null;
  }

  const handleAddField = (cfg: FormFieldConfig) => {
    const isSingleCheckbox =
      cfg.fieldType.toLowerCase() === 'checkbox' && (!cfg.options || cfg.options.length <= 1);
    const nextEntry: FlexiFieldEntry = {
      fieldKey: cfg.fieldKey,
      label: cfg.label,
      fieldType: cfg.fieldType,
      value: isSingleCheckbox ? 'No' : '',
      ...(cfg.options && cfg.options.length > 0 ? { options: cfg.options } : {}),
      ...(cfg.validationRules ? { validationRules: cfg.validationRules } : {}),
    };
    onChange([...fields, nextEntry]);
    setMenuOpen(false);
    setSearchQuery('');
  };

  const handleRemoveField = (fieldKey: string) => {
    onChange(fields.filter((f) => f.fieldKey !== fieldKey));
  };

  const handleUpdateValue = (fieldKey: string, value: string) => {
    onChange(fields.map((f) => (f.fieldKey === fieldKey ? { ...f, value } : f)));
  };

  const handleFileChange = (field: FlexiFieldEntry, file: File | undefined) => {
    if (!file) return;
    const validationErr = validateFlexiFieldValue(
      {
        label: field.label,
        fieldType: field.fieldType,
        options: field.options,
        validationRules: field.validationRules,
      },
      file,
      { enforceRequired: false }
    );
    if (validationErr) {
      setAttachmentErrors((prev) => ({ ...prev, [field.fieldKey]: validationErr }));
      return;
    }
    setAttachmentErrors((prev) => {
      const next = { ...prev };
      delete next[field.fieldKey];
      return next;
    });
    const reader = new FileReader();
    reader.onload = () => {
      const attachment: FlexiFieldAttachment = {
        name: file.name,
        size: `${(file.size / 1024).toFixed(1)} KB`,
        type: file.type || 'application/octet-stream',
        dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
      };
      onChange(
        fields.map((f) =>
          f.fieldKey === field.fieldKey ? { ...f, value: file.name, attachment } : f
        )
      );
    };
    reader.readAsDataURL(file);
  };

  const handleClearAttachment = (fieldKey: string) => {
    setAttachmentErrors((prev) => {
      const next = { ...prev };
      delete next[fieldKey];
      return next;
    });
    onChange(
      fields.map((f) =>
        f.fieldKey === fieldKey ? { ...f, value: '', attachment: null } : f
      )
    );
  };

  return (
    <div
      className={`rounded-xl border border-border/80 bg-card/60 p-4 ${className}`}
      style={{ marginTop: compact ? 8 : 0 }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary shrink-0">
            <Sparkles className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground">{title}</div>
            <p className="text-xs text-muted-foreground m-0">
              {description || `Call pre-configured flexible fields from Company Settings → Forms Settings → ${formLabel}.`}
            </p>
          </div>
        </div>

        {!disabled && (
          <div ref={containerRef} className="relative inline-block">
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls={menuId}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15 transition-colors cursor-pointer"
            >
              <Plus className="size-3.5" />
              Add Flexi Field
            </button>

            {menuOpen && (
              <div
                id={menuId}
                className="absolute right-0 mt-1.5 z-50 w-72 rounded-xl border border-border bg-popover text-popover-foreground shadow-xl overflow-hidden"
              >
                <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground border-b border-border bg-muted/40">
                  {formLabel} Fields
                </div>

                {availableToAdd.length > 5 && (
                  <div className="p-2 border-b border-border flex items-center gap-2">
                    <Search className="size-3.5 text-muted-foreground shrink-0" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search fields..."
                      aria-label="Search flexible fields"
                      className="w-full bg-transparent text-xs outline-none text-foreground placeholder:text-muted-foreground"
                    />
                  </div>
                )}

                <div className="max-h-64 overflow-y-auto">
                  {loadingConfigs ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      Loading configured fields…
                    </div>
                  ) : configuredFields.length === 0 ? (
                    <div className="p-4 text-center space-y-1">
                      <p className="text-xs font-semibold text-foreground m-0">
                        No flexible fields created yet
                      </p>
                      <p className="text-[11px] text-muted-foreground m-0 leading-relaxed">
                        Go to <strong>Company Settings → Forms Settings → {formLabel}</strong> to create fields.
                      </p>
                    </div>
                  ) : filteredAvailable.length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted-foreground">
                      {availableToAdd.length === 0
                        ? 'All configured flexible fields have been added.'
                        : 'No matching fields found.'}
                    </div>
                  ) : (
                    filteredAvailable.map((cfg) => {
                      const meta = FIELD_TYPE_META[cfg.fieldType] || {
                        label: cfg.fieldType,
                        icon: FileText,
                      };
                      const Icon = meta.icon;
                      return (
                        <button
                          key={cfg.fieldKey}
                          type="button"
                          onClick={() => handleAddField(cfg)}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs hover:bg-accent transition-colors border-b border-border/50 last:border-b-0 cursor-pointer"
                        >
                          <span className="flex size-6 items-center justify-center rounded-md bg-primary/10 text-primary shrink-0">
                            <Icon className="size-3.5" />
                          </span>
                          <span className="flex-1 font-medium text-foreground truncate">
                            {cfg.label}
                          </span>
                          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary capitalize shrink-0">
                            {meta.label}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {fields.length === 0 ? (
        <p className="pt-3 text-xs text-muted-foreground m-0">
          No flexible fields added to this document yet. Click <strong>Add Flexi Field</strong> to call fields configured in Forms Settings.
        </p>
      ) : (
        <div
          className={`grid gap-3 pt-3 ${
            compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 md:grid-cols-2'
          }`}
        >
          {fields.map((field) => {
            const inputId = `${baseId}-${field.fieldKey}`;
            const rules = field.validationRules || {};
            const normalizedType = field.fieldType.toLowerCase();
            const isAttachment = normalizedType === 'file' || normalizedType === 'attachment';
            const isNumber = normalizedType === 'number' || normalizedType === 'numerical';
            const isAlpha = normalizedType === 'alphabetical' || normalizedType === 'alphabetic';
            const isDropdown = normalizedType === 'dropdown';
            const isCheckbox = normalizedType === 'checkbox';
            const isDate = normalizedType === 'date';
            const dateBounds = isDate ? resolveFlexiDateBounds(rules) : {};
            const hints = formatFlexiValidationSummary(field.fieldType, rules, field.options);
            const showErr = touchedKeys[field.fieldKey] || field.value.length > 0;
            const fieldError = attachmentErrors[field.fieldKey] || (
              showErr
                ? validateFlexiFieldValue(
                    {
                      label: field.label,
                      fieldType: field.fieldType,
                      options: field.options,
                      validationRules: rules,
                    },
                    isAttachment ? field.attachment?.name || field.value || null : field.value,
                    { enforceRequired: Boolean(touchedKeys[field.fieldKey]) }
                  )
                : null
            );

            return (
              <div
                key={field.fieldKey}
                className="flex flex-col gap-1.5 rounded-lg border border-border/60 bg-background/70 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={inputId}
                    className="text-xs font-semibold text-foreground truncate"
                  >
                    {field.label}
                    {rules.required ? <span className="text-destructive ml-1">*</span> : null}
                  </label>
                  {!disabled && (
                    <button
                      type="button"
                      onClick={() => handleRemoveField(field.fieldKey)}
                      title={`Remove ${field.label}`}
                      aria-label={`Remove ${field.label}`}
                      className="text-muted-foreground hover:text-destructive transition-colors p-0.5 rounded cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>

                {isAttachment ? (
                  <div className="space-y-1.5">
                    {!disabled && (
                      <input
                        id={inputId}
                        type="file"
                        accept={
                          rules.allowedFileTypes?.length
                            ? rules.allowedFileTypes.join(',')
                            : undefined
                        }
                        onChange={(e) => {
                          handleFileChange(field, e.target.files?.[0]);
                          e.target.value = '';
                        }}
                        className="block w-full text-xs text-muted-foreground file:mr-2 file:rounded-md file:border file:border-border file:bg-muted file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-foreground hover:file:bg-accent cursor-pointer"
                      />
                    )}
                    {(field.attachment?.name || field.value) ? (
                      <div className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-muted/40 px-2.5 py-1.5 text-xs">
                        <span className="flex items-center gap-1.5 truncate font-medium text-foreground">
                          <Paperclip className="size-3.5 text-primary shrink-0" />
                          {field.attachment?.name || field.value}
                        </span>
                        <span className="flex items-center gap-1 shrink-0">
                          {(field.attachment?.dataUrl || field.attachment?.url) && (
                            <button
                              type="button"
                              onClick={() => downloadAttachment(field.attachment!)}
                              title="Download attachment"
                              aria-label={`Download ${field.attachment?.name || field.label}`}
                              className="text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="size-3.5" />
                            </button>
                          )}
                          {!disabled && (
                            <button
                              type="button"
                              onClick={() => handleClearAttachment(field.fieldKey)}
                              title="Clear attachment"
                              aria-label={`Clear ${field.label} attachment`}
                              className="text-muted-foreground hover:text-destructive cursor-pointer"
                            >
                              <X className="size-3.5" />
                            </button>
                          )}
                        </span>
                      </div>
                    ) : disabled ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : null}
                  </div>
                ) : isDropdown ? (
                  <select
                    id={inputId}
                    value={field.value}
                    disabled={disabled}
                    onBlur={() => setTouchedKeys((prev) => ({ ...prev, [field.fieldKey]: true }))}
                    onChange={(e) => handleUpdateValue(field.fieldKey, e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground outline-none focus:border-primary disabled:opacity-60"
                  >
                    <option value="">-- Select {field.label} --</option>
                    {(field.options || []).map((opt, idx) => (
                      <option key={`${field.fieldKey}-opt-${idx}`} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : isCheckbox ? (
                  field.options && field.options.length > 1 ? (
                    <div className="flex flex-wrap gap-2.5 pt-1">
                      {(() => {
                        const selectedList = field.value
                          ? field.value.split(',').map((s) => s.trim()).filter(Boolean)
                          : [];
                        return field.options.map((opt, idx) => {
                          const isChecked = selectedList.includes(opt);
                          const optDisabled = disabled || isCheckboxOptionDisabled(selectedList.length, isChecked, rules);
                          return (
                            <label
                              key={`${field.fieldKey}-chk-${idx}`}
                              className={`inline-flex items-center gap-1.5 text-xs text-foreground ${optDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={optDisabled}
                                onChange={(e) => {
                                  setTouchedKeys((prev) => ({ ...prev, [field.fieldKey]: true }));
                                  handleUpdateValue(
                                    field.fieldKey,
                                    toggleMultiCheckboxOption(field.value, opt, e.target.checked, rules)
                                  );
                                }}
                                className="size-4 accent-primary cursor-pointer disabled:cursor-not-allowed"
                              />
                              <span>{opt}</span>
                            </label>
                          );
                        });
                      })()}
                    </div>
                  ) : (
                    <label
                      htmlFor={inputId}
                      className="flex items-center gap-2 h-9 cursor-pointer select-none text-sm text-foreground"
                    >
                      <input
                        id={inputId}
                        type="checkbox"
                        checked={field.value === 'Yes'}
                        disabled={disabled}
                        onChange={(e) => {
                          setTouchedKeys((prev) => ({ ...prev, [field.fieldKey]: true }));
                          handleUpdateValue(field.fieldKey, e.target.checked ? 'Yes' : 'No');
                        }}
                        className="size-4 accent-primary cursor-pointer"
                      />
                      <span>{field.options?.[0] || (field.value === 'Yes' ? 'Yes' : 'No')}</span>
                    </label>
                  )
                ) : isDate ? (
                  <input
                    id={inputId}
                    type="date"
                    min={dateBounds.minDate}
                    max={dateBounds.maxDate}
                    value={field.value}
                    disabled={disabled}
                    onBlur={() => setTouchedKeys((prev) => ({ ...prev, [field.fieldKey]: true }))}
                    onChange={(e) => handleUpdateValue(field.fieldKey, e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground outline-none focus:border-primary disabled:opacity-60"
                  />
                ) : isNumber ? (
                  <input
                    id={inputId}
                    type="text"
                    inputMode={rules.allowDecimal ? 'decimal' : 'numeric'}
                    maxLength={rules.maxLength}
                    value={field.value}
                    disabled={disabled}
                    placeholder={`Enter ${field.label.toLowerCase()}`}
                    onBlur={() => setTouchedKeys((prev) => ({ ...prev, [field.fieldKey]: true }))}
                    onChange={(e) =>
                      handleUpdateValue(
                        field.fieldKey,
                        sanitizeFlexiFieldInput('number', e.target.value, rules)
                      )
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground outline-none focus:border-primary disabled:opacity-60"
                  />
                ) : isAlpha ? (
                  <input
                    id={inputId}
                    type="text"
                    maxLength={rules.maxLength}
                    value={field.value}
                    disabled={disabled}
                    placeholder={`Enter ${field.label.toLowerCase()} (letters only)`}
                    onBlur={() => setTouchedKeys((prev) => ({ ...prev, [field.fieldKey]: true }))}
                    onChange={(e) =>
                      handleUpdateValue(
                        field.fieldKey,
                        sanitizeFlexiFieldInput('alphabetical', e.target.value, rules)
                      )
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground outline-none focus:border-primary disabled:opacity-60"
                  />
                ) : (
                  <input
                    id={inputId}
                    type="text"
                    maxLength={rules.maxLength}
                    value={field.value}
                    disabled={disabled}
                    placeholder={`Enter ${field.label.toLowerCase()}`}
                    onBlur={() => setTouchedKeys((prev) => ({ ...prev, [field.fieldKey]: true }))}
                    onChange={(e) =>
                      handleUpdateValue(
                        field.fieldKey,
                        sanitizeFlexiFieldInput(field.fieldType, e.target.value, rules)
                      )
                    }
                    className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground outline-none focus:border-primary disabled:opacity-60"
                  />
                )}

                {!disabled && (fieldError ? (
                  <span className="text-[11px] font-medium text-destructive">{fieldError}</span>
                ) : hints.length > 0 ? (
                  <span className="text-[11px] text-muted-foreground">{hints.join(' • ')}</span>
                ) : null)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function FlexiFieldsReadOnlySection({
  fields,
  title = 'Additional Flexible Fields',
  className = '',
}: {
  fields?: FlexiFieldEntry[] | null;
  title?: string;
  className?: string;
}) {
  const normalized = useMemo(() => normalizeFlexiFieldList(fields), [fields]);
  if (normalized.length === 0) return null;

  return (
    <div className={`rounded-xl border border-border/70 bg-muted/20 p-3.5 ${className}`}>
      <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2.5">
        {title}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        {normalized.map((f) => (
          <div
            key={f.fieldKey}
            className="flex flex-col gap-0.5 rounded-lg border border-border/50 bg-background/70 px-2.5 py-2"
          >
            <span className="text-[11px] font-semibold text-muted-foreground">{f.label}</span>
            {f.attachment?.dataUrl || f.attachment?.url ? (
              <button
                type="button"
                onClick={() => downloadAttachment(f.attachment!)}
                className="inline-flex items-center gap-1 text-primary font-semibold hover:underline text-left cursor-pointer"
              >
                <Download className="size-3 shrink-0" />
                <span className="truncate">{f.attachment.name || f.value || 'Download'}</span>
              </button>
            ) : (
              <span className="font-medium text-foreground break-words">
                {f.value || '—'}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
