import { describe, expect, it } from 'vitest';
import { normalizeFlexiFieldList, validateDataEntryFlexiFields } from '../DataEntryFlexiFields';

describe('DataEntryFlexiFields helpers', () => {
  it('normalizes stored flexi fields and skips malformed entries', () => {
    const list = normalizeFlexiFieldList([
      { fieldKey: 'cf_1', label: 'Project Code', fieldType: 'alphanumeric', value: 'PRJ99' },
      { fieldKey: '', label: 'Missing Key', fieldType: 'text', value: 'x' },
      null,
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      fieldKey: 'cf_1',
      label: 'Project Code',
      fieldType: 'alphanumeric',
      value: 'PRJ99',
    });
  });

  it('validates required and constrained flexi fields', () => {
    expect(
      validateDataEntryFlexiFields([
        {
          fieldKey: 'cf_req',
          label: 'Cost Center',
          fieldType: 'alphanumeric',
          value: '',
          validationRules: { required: true },
        },
      ])
    ).toContain('Cost Center');

    expect(
      validateDataEntryFlexiFields([
        {
          fieldKey: 'cf_req',
          label: 'Cost Center',
          fieldType: 'alphanumeric',
          value: 'CC01',
          validationRules: { required: true, minLength: 3 },
        },
      ])
    ).toBeNull();
  });
});
