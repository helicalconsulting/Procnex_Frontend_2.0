import { describe, expect, it } from 'vitest';
import {
  formatFlexiValidationSummary,
  isCheckboxOptionDisabled,
  sanitizeFlexiFieldInput,
  toggleMultiCheckboxOption,
  validateFlexiFieldValue,
} from '../flexiFieldValidation';

describe('flexiFieldValidation (frontend)', () => {
  it('sanitizes alphabetical and alphanumeric strings with maxLength', () => {
    expect(sanitizeFlexiFieldInput('alphabetical', 'Abc123 Def!', { maxLength: 5 })).toBe('Abc D');
    expect(sanitizeFlexiFieldInput('alphanumeric', 'PRJ 101-A', { allowSpaces: false, maxLength: 6 })).toBe('PRJ101');
  });

  it('sanitizes numerical inputs with decimal and string length', () => {
    expect(sanitizeFlexiFieldInput('number', '12.345.67', { allowDecimal: true, decimalPlaces: 2, maxLength: 6 })).toBe('12.34');
    expect(sanitizeFlexiFieldInput('number', '12.34', { allowDecimal: false, maxLength: 3 })).toBe('123');
  });

  it('validates all flexi field types consistently', () => {
    expect(
      validateFlexiFieldValue(
        { label: 'Name', fieldType: 'alphabetical', validationRules: { required: true, minLength: 3, maxLength: 10 } },
        'Jo'
      )
    ).toBe('"Name" must be at least 3 characters.');

    expect(
      validateFlexiFieldValue(
        { label: 'Amount', fieldType: 'number', validationRules: { allowDecimal: true, decimalPlaces: 2, maxLength: 8 } },
        '12.345'
      )
    ).toBe('"Amount" can have at most 2 decimal places.');

    expect(
      validateFlexiFieldValue(
        { label: 'Terms', fieldType: 'checkbox', options: ['I agree'], validationRules: { required: true } },
        'No'
      )
    ).toBe('"I agree" must be checked.');

    expect(
      validateFlexiFieldValue(
        { label: 'Certs', fieldType: 'checkbox', options: ['ISO 9001', 'ISO 14001'], validationRules: { minSelections: 1 } },
        ''
      )
    ).toBe('Select at least 1 option for "Certs".');

    expect(
      validateFlexiFieldValue(
        { label: 'Tier', fieldType: 'dropdown', options: ['Gold', 'Silver'], validationRules: { required: true } },
        'Bronze'
      )
    ).toBe('Please select a valid option for "Tier".');
  });

  it('formats concise validation summary badges', () => {
    expect(
      formatFlexiValidationSummary('number', { required: true, allowDecimal: true, decimalPlaces: 2, minLength: 1, maxLength: 8 })
    ).toEqual(['Required', 'Decimal (max 2 places)', 'Length: 1–8']);
  });

  it('enforces maxSelections on multi-checkbox toggling and disabling', () => {
    // When maxSelections is 1, clicking a new option switches selection instead of selecting both
    expect(toggleMultiCheckboxOption('yes', 'no', true, { minSelections: 1, maxSelections: 1 })).toBe('no');
    expect(toggleMultiCheckboxOption('no', 'no', false, { minSelections: 1, maxSelections: 1 })).toBe('');

    // When maxSelections > 1, cannot add past maxSelections and unchecked options disable
    expect(toggleMultiCheckboxOption('A, B', 'C', true, { maxSelections: 2 })).toBe('A, B');
    expect(isCheckboxOptionDisabled(2, false, { maxSelections: 2 })).toBe(true);
    expect(isCheckboxOptionDisabled(2, true, { maxSelections: 2 })).toBe(false);
  });
});
