import type { FlexiFieldValidationRules } from '../services/companySettingsService';

export const FLEXI_FILE_TYPE_PRESETS = [
  { id: 'pdf', label: 'PDF (.pdf)', extensions: ['.pdf'] },
  { id: 'image', label: 'Images (.png, .jpg, .jpeg, .webp)', extensions: ['.png', '.jpg', '.jpeg', '.webp'] },
  { id: 'word', label: 'Word (.doc, .docx)', extensions: ['.doc', '.docx'] },
  { id: 'excel', label: 'Excel (.xls, .xlsx)', extensions: ['.xls', '.xlsx'] },
] as const;

export const DEFAULT_FLEXI_ALLOWED_FILE_TYPES = [
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
];

export const DEFAULT_FLEXI_MAX_FILE_SIZE_MB = 10;

export function sanitizeFlexiFieldInput(
  fieldType: string,
  rawValue: string,
  rules?: FlexiFieldValidationRules | null
): string {
  const type = (fieldType || 'text').toLowerCase();
  let val = rawValue;

  if (type === 'alphabetical' || type === 'alphabetic') {
    val = val.replace(/[^a-zA-Z\s]/g, '');
    if (rules?.maxLength !== undefined && rules.maxLength > 0) {
      val = val.slice(0, rules.maxLength);
    }
    return val;
  }

  if (type === 'alphanumeric') {
    val = rules?.allowSpaces === false ? val.replace(/[^a-zA-Z0-9]/g, '') : val.replace(/[^a-zA-Z0-9\s]/g, '');
    if (rules?.maxLength !== undefined && rules.maxLength > 0) {
      val = val.slice(0, rules.maxLength);
    }
    return val;
  }

  if (type === 'number' || type === 'numerical') {
    if (rules?.allowDecimal) {
      let cleaned = val.replace(/[^0-9.]/g, '');
      const dotIdx = cleaned.indexOf('.');
      if (dotIdx !== -1) {
        cleaned = cleaned.slice(0, dotIdx + 1) + cleaned.slice(dotIdx + 1).replace(/\./g, '');
      }
      if (rules.decimalPlaces !== undefined && dotIdx !== -1) {
        const [intPart, decPart = ''] = cleaned.split('.');
        cleaned = `${intPart}.${decPart.slice(0, Math.max(0, rules.decimalPlaces))}`;
      }
      if (rules.maxLength !== undefined && rules.maxLength > 0) {
        cleaned = cleaned.slice(0, rules.maxLength);
      }
      return cleaned;
    }
    val = val.replace(/[^0-9]/g, '');
    if (rules?.maxLength !== undefined && rules.maxLength > 0) {
      val = val.slice(0, rules.maxLength);
    }
    return val;
  }

  if (rules?.maxLength !== undefined && rules.maxLength > 0) {
    val = val.slice(0, rules.maxLength);
  }
  return val;
}

export function resolveFlexiDateBounds(rules?: FlexiFieldValidationRules | null): { minDate?: string; maxDate?: string } {
  if (!rules?.dateRule || rules.dateRule === 'any') return {};
  const today = new Date().toISOString().slice(0, 10);
  if (rules.dateRule === 'past') return { maxDate: today };
  if (rules.dateRule === 'future') return { minDate: today };
  if (rules.dateRule === 'range') {
    return {
      minDate: rules.minDate || undefined,
      maxDate: rules.maxDate || undefined,
    };
  }
  return {};
}

export function validateFlexiFieldValue(
  field: {
    label: string;
    fieldType: string;
    options?: string[];
    validationRules?: FlexiFieldValidationRules | null;
  },
  value: string | File | null | undefined,
  opts?: { enforceRequired?: boolean }
): string | null {
  const type = (field.fieldType || 'text').toLowerCase();
  const rules = field.validationRules || {};
  const label = field.label || 'Field';
  const enforceRequired = opts?.enforceRequired !== false && rules.required === true;

  if (type === 'attachment' || type === 'file') {
    if (!value) {
      return enforceRequired ? `"${label}" is required.` : null;
    }
    if (typeof File !== 'undefined' && value instanceof File) {
      const allowed =
        rules.allowedFileTypes && rules.allowedFileTypes.length > 0
          ? rules.allowedFileTypes.map((e) => e.toLowerCase())
          : DEFAULT_FLEXI_ALLOWED_FILE_TYPES;
      const dot = value.name.lastIndexOf('.');
      const ext = dot !== -1 ? value.name.slice(dot).toLowerCase() : '';
      if (!ext || !allowed.includes(ext)) {
        return `"${label}" only accepts: ${allowed.join(', ')}.`;
      }
      const maxMb = rules.maxFileSizeMb ?? DEFAULT_FLEXI_MAX_FILE_SIZE_MB;
      if (value.size > maxMb * 1024 * 1024) {
        return `"${label}" exceeds the maximum file size of ${maxMb} MB.`;
      }
    }
    return null;
  }

  const str = typeof value === 'string' ? value.trim() : '';

  if (type === 'checkbox') {
    const fieldOptions = Array.isArray(field.options) ? field.options.filter(Boolean) : [];
    if (fieldOptions.length > 1) {
      const selected = str ? str.split(',').map((s) => s.trim()).filter(Boolean) : [];
      const minSel = rules.minSelections !== undefined ? rules.minSelections : (enforceRequired ? 1 : 0);
      if (selected.length < minSel) {
        return `Select at least ${minSel} option${minSel === 1 ? '' : 's'} for "${label}".`;
      }
      if (rules.maxSelections !== undefined && selected.length > rules.maxSelections) {
        return `Select at most ${rules.maxSelections} option${rules.maxSelections === 1 ? '' : 's'} for "${label}".`;
      }
      return null;
    }
    if (enforceRequired && str !== 'Yes' && str !== 'true') {
      return `"${fieldOptions[0] || label}" must be checked.`;
    }
    return null;
  }

  if (!str) {
    return enforceRequired ? `"${label}" is required.` : null;
  }

  if (type === 'alphabetical' || type === 'alphabetic') {
    if (!/^[A-Za-z\s]+$/.test(str)) {
      return `"${label}" must contain only letters and spaces.`;
    }
    if (rules.minLength !== undefined && str.length < rules.minLength) {
      return `"${label}" must be at least ${rules.minLength} characters.`;
    }
    if (rules.maxLength !== undefined && str.length > rules.maxLength) {
      return `"${label}" must be at most ${rules.maxLength} characters.`;
    }
    return null;
  }

  if (type === 'alphanumeric') {
    const allowSpaces = rules.allowSpaces !== false;
    const pattern = allowSpaces ? /^[A-Za-z0-9\s]+$/ : /^[A-Za-z0-9]+$/;
    if (!pattern.test(str)) {
      return allowSpaces
        ? `"${label}" must contain only letters, numbers, and spaces.`
        : `"${label}" must contain only letters and numbers (no spaces).`;
    }
    if (rules.minLength !== undefined && str.length < rules.minLength) {
      return `"${label}" must be at least ${rules.minLength} characters.`;
    }
    if (rules.maxLength !== undefined && str.length > rules.maxLength) {
      return `"${label}" must be at most ${rules.maxLength} characters.`;
    }
    return null;
  }

  if (type === 'number' || type === 'numerical') {
    if (rules.allowDecimal) {
      if (!/^\d+(\.\d+)?$/.test(str)) {
        return `"${label}" must be a valid number.`;
      }
      const decPart = str.split('.')[1] || '';
      if (rules.decimalPlaces !== undefined && decPart.length > rules.decimalPlaces) {
        return `"${label}" can have at most ${rules.decimalPlaces} decimal ${rules.decimalPlaces === 1 ? 'place' : 'places'}.`;
      }
    } else if (!/^\d+$/.test(str)) {
      return `"${label}" must contain only whole numbers.`;
    }
    if (rules.minLength !== undefined && str.length < rules.minLength) {
      return `"${label}" must be at least ${rules.minLength} characters.`;
    }
    if (rules.maxLength !== undefined && str.length > rules.maxLength) {
      return `"${label}" must be at most ${rules.maxLength} characters.`;
    }
    return null;
  }

  if (type === 'dropdown') {
    const fieldOptions = Array.isArray(field.options) ? field.options : [];
    if (fieldOptions.length > 0 && !fieldOptions.includes(str)) {
      return `Please select a valid option for "${label}".`;
    }
    return null;
  }

  if (type === 'date') {
    const parsed = new Date(str);
    if (isNaN(parsed.getTime())) {
      return `"${label}" must be a valid date.`;
    }
    const iso = str.slice(0, 10);
    const bounds = resolveFlexiDateBounds(rules);
    if (bounds.minDate && iso < bounds.minDate) {
      return `"${label}" must be on or after ${bounds.minDate}.`;
    }
    if (bounds.maxDate && iso > bounds.maxDate) {
      return `"${label}" must be on or before ${bounds.maxDate}.`;
    }
    return null;
  }

  if (rules.minLength !== undefined && str.length < rules.minLength) {
    return `"${label}" must be at least ${rules.minLength} characters.`;
  }
  if (rules.maxLength !== undefined && str.length > rules.maxLength) {
    return `"${label}" must be at most ${rules.maxLength} characters.`;
  }
  return null;
}

export function formatFlexiValidationSummary(
  fieldType: string,
  rules?: FlexiFieldValidationRules | null,
  options?: string[]
): string[] {
  const type = (fieldType || 'text').toLowerCase();
  const badges: string[] = [];

  if (rules?.required === true) {
    badges.push('Required');
  } else if (rules?.required === false) {
    badges.push('Optional');
  }

  if (type === 'alphabetical' || type === 'alphabetic') {
    if (rules?.minLength !== undefined && rules?.maxLength !== undefined) {
      badges.push(`Length: ${rules.minLength}–${rules.maxLength} chars`);
    } else if (rules?.minLength !== undefined) {
      badges.push(`Min Length: ${rules.minLength}`);
    } else if (rules?.maxLength !== undefined) {
      badges.push(`Max Length: ${rules.maxLength}`);
    }
  } else if (type === 'alphanumeric') {
    if (rules?.allowSpaces === false) badges.push('No spaces');
    if (rules?.minLength !== undefined && rules?.maxLength !== undefined) {
      badges.push(`Length: ${rules.minLength}–${rules.maxLength} chars`);
    } else if (rules?.minLength !== undefined) {
      badges.push(`Min Length: ${rules.minLength}`);
    } else if (rules?.maxLength !== undefined) {
      badges.push(`Max Length: ${rules.maxLength}`);
    }
  } else if (type === 'number' || type === 'numerical') {
    if (rules?.allowDecimal) {
      badges.push(
        rules.decimalPlaces !== undefined
          ? `Decimal (max ${rules.decimalPlaces} ${rules.decimalPlaces === 1 ? 'place' : 'places'})`
          : 'Decimal allowed'
      );
    } else {
      badges.push('Integer only');
    }
    if (rules?.minLength !== undefined && rules?.maxLength !== undefined) {
      badges.push(`Length: ${rules.minLength}–${rules.maxLength}`);
    } else if (rules?.minLength !== undefined) {
      badges.push(`Min Length: ${rules.minLength}`);
    } else if (rules?.maxLength !== undefined) {
      badges.push(`Max Length: ${rules.maxLength}`);
    }
  } else if (type === 'date') {
    if (rules?.dateRule === 'past') badges.push('Past / Today only');
    else if (rules?.dateRule === 'future') badges.push('Future / Today only');
    else if (rules?.dateRule === 'range') {
      if (rules.minDate && rules.maxDate) badges.push(`${rules.minDate} to ${rules.maxDate}`);
      else if (rules.minDate) badges.push(`From ${rules.minDate}`);
      else if (rules.maxDate) badges.push(`Until ${rules.maxDate}`);
    }
  } else if (type === 'checkbox') {
    const count = Array.isArray(options) ? options.length : 0;
    if (count > 1) {
      if (rules?.minSelections !== undefined && rules?.maxSelections !== undefined) {
        badges.push(`Select ${rules.minSelections}–${rules.maxSelections}`);
      } else if (rules?.minSelections !== undefined) {
        badges.push(`Min ${rules.minSelections} selected`);
      } else if (rules?.maxSelections !== undefined) {
        badges.push(`Max ${rules.maxSelections} selected`);
      }
    }
  } else if (type === 'attachment' || type === 'file') {
    if (rules?.allowedFileTypes && rules.allowedFileTypes.length > 0) {
      badges.push(`Types: ${rules.allowedFileTypes.join(', ')}`);
    }
    if (rules?.maxFileSizeMb !== undefined) {
      badges.push(`Max ${rules.maxFileSizeMb} MB`);
    }
  }

  return badges;
}

export function toggleMultiCheckboxOption(
  currentValue: string,
  option: string,
  checked: boolean,
  rules?: FlexiFieldValidationRules | null
): string {
  const selected = currentValue
    ? currentValue.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  const maxSel = rules?.maxSelections;

  if (!checked) {
    return selected.filter((item) => item !== option).join(', ');
  }

  if (maxSel === 1) {
    return option;
  }

  if (maxSel !== undefined && maxSel > 1 && selected.length >= maxSel && !selected.includes(option)) {
    return selected.join(', ');
  }

  if (selected.includes(option)) {
    return selected.join(', ');
  }
  return [...selected, option].join(', ');
}

export function isCheckboxOptionDisabled(
  selectedCount: number,
  isChecked: boolean,
  rules?: FlexiFieldValidationRules | null
): boolean {
  const maxSel = rules?.maxSelections;
  return Boolean(maxSel !== undefined && maxSel > 1 && !isChecked && selectedCount >= maxSel);
}
