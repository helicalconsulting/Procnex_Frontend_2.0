import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, CheckSquare, ChevronDown, FileText, Hash, Paperclip, Plus, RefreshCw, Search, SlidersHorizontal, Type, X } from 'lucide-react';
import type { FormFieldConfig } from '../../services/companySettingsService';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';

export type OnboardingField = Pick<FormFieldConfig, 'fieldKey' | 'label' | 'fieldType' | 'options' | 'validationRules'>;

const fieldTypes = {
  alphabetical: { label: 'Alphabetic', icon: Type },
  alphanumeric: { label: 'Alphanumeric', icon: Type },
  number: { label: 'Number', icon: Hash },
  date: { label: 'Date', icon: CalendarDays },
  dropdown: { label: 'Dropdown', icon: ChevronDown },
  checkbox: { label: 'Checkbox', icon: CheckSquare },
  attachment: { label: 'Attachment', icon: Paperclip },
};

interface Props {
  fields: FormFieldConfig[];
  selected: OnboardingField[];
  onChange: (fields: OnboardingField[]) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  disabled?: boolean;
}

export default function OnboardingFieldSelector({ fields, selected, onChange, loading, error, onRetry, disabled }: Props) {
  const id = useId();
  const [modalOpen, setModalOpen] = useState(false);
  const [query, setQuery] = useState('');
  const available = fields.filter(field => field.isVisible !== false).sort((a, b) => a.sortOrder - b.sortOrder);
  // Keep draft selections visible if settings change during a background refresh.
  const options = [...available, ...selected.filter(field => !available.some(option => option.fieldKey === field.fieldKey))];
  const visible = options.filter(field => !query.trim() || `${field.label} ${field.fieldType}`.toLowerCase().includes(query.trim().toLowerCase()));

  const toggleField = (field: FormFieldConfig | OnboardingField, checked: boolean) => {
    onChange(
      checked
        ? [...selected.filter(option => option.fieldKey !== field.fieldKey), { fieldKey: field.fieldKey, label: field.label, fieldType: field.fieldType, options: field.options, validationRules: field.validationRules }]
        : selected.filter(option => option.fieldKey !== field.fieldKey)
    );
  };

  return (
    <section className="onb-fields" aria-labelledby={`${id}-heading`}>
      <div className="onb-items-bar">
        <div className="onb-items-bar__left">
          <SlidersHorizontal size={15} />
          <span id={`${id}-heading`} className="onb-items-bar__label">Custom Flexi Fields</span>
          {selected.length > 0 && (
            <span className="onb-items-bar__count">{selected.length}</span>
          )}
        </div>
        <button
          type="button"
          className="onb-items-bar__btn"
          disabled={disabled}
          onClick={() => setModalOpen(true)}
        >
          <Plus size={14} />
          {selected.length === 0 ? 'Add Fields' : `Edit (${selected.length})`}
        </button>
      </div>

      {selected.length > 0 && (
        <div className="onb-items-preview">
          {selected.map((field) => (
            <span key={field.fieldKey} className="onb-items-preview__chip">
              <span className="onb-items-preview__name">{field.label}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${field.label}`}
                  onClick={() => toggleField(field, false)}
                  style={{ display: 'inline-flex', alignItems: 'center', marginLeft: 4, opacity: 0.7 }}
                >
                  <X size={12} />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      <p id={`${id}-help`} className="onb-fields__help">
        Click <strong>+ Add Fields</strong> to choose extra fields for this invitation. Manage fields in <strong>Company Settings → Forms Settings → Vendor Onboarding Form.</strong>
      </p>

      {modalOpen && createPortal(
        <div className="onb-modal-backdrop" style={{ zIndex: 10500 }} onClick={() => setModalOpen(false)}>
          <div
            className="onb-modal"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 560,
              width: '92vw',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              margin: 'auto',
            }}
          >
            <div className="onb-modal__header onb-modal__header--blue">
              <div className="onb-modal__title">
                <SlidersHorizontal size={18} />
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>Select Custom Flexi Fields</div>
                  <div style={{ fontSize: 12, opacity: 0.85 }}>Choose additional fields the supplier will complete during registration</div>
                </div>
              </div>
              <button
                type="button"
                className="onb-modal__close-btn"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="onb-modal__body" style={{ overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {loading && options.length === 0 && <p className="onb-fields__notice" role="status">Loading configured fields…</p>}
              {error && (
                <div className="onb-fields__notice onb-field-error" role="alert">
                  <span>Custom fields could not be loaded. Retry to see the available fields.</span>
                  <Button type="button" variant="outline" size="sm" onClick={onRetry}><RefreshCw size={14} /> Retry</Button>
                </div>
              )}
              {!loading && !error && options.length === 0 && (
                <p className="onb-fields__notice">No custom fields are configured for this form yet.</p>
              )}
              {options.length > 0 && (
                <>
                  <div className="onb-fields__search">
                    <Search size={16} aria-hidden="true" />
                    <Input aria-label="Search custom fields" placeholder="Search available fields…" value={query} onChange={event => setQuery(event.target.value)} />
                  </div>
                  <div className="onb-fields__options" role="group" aria-labelledby={`${id}-heading`} aria-describedby={`${id}-help`}>
                    {visible.map(field => {
                      const checked = selected.some(option => option.fieldKey === field.fieldKey);
                      const type = fieldTypes[field.fieldType as keyof typeof fieldTypes] ?? { label: field.fieldType, icon: FileText };
                      const Icon = type.icon;
                      return (
                        <label className={`onb-fields__option${checked ? ' is-selected' : ''}`} key={field.fieldKey}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            aria-label={field.label}
                            onChange={event => toggleField(field, event.target.checked)}
                          />
                          <span className="onb-fields__name">{field.label}</span>
                          <span className="onb-fields__type"><Icon size={14} aria-hidden="true" />{type.label}</span>
                        </label>
                      );
                    })}
                    {visible.length === 0 && <p className="onb-fields__notice">No fields match your search.</p>}
                  </div>
                </>
              )}
            </div>

            <div className="onb-modal__footer" style={{ padding: '12px 16px', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="onb-popup-done-btn"
                onClick={() => setModalOpen(false)}
              >
                Done ({selected.length} selected)
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}
