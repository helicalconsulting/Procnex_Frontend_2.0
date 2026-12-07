export type BranchSettingFlagKey =
  | 'general.access_password'
  | 'general.currency_exchange'
  | 'general.language'
  | 'general.portal_name'
  | 'general.users_quota'
  | 'general.vendor_time_limits'
  | 'general.payment_terms'
  | 'general.units'
  | 'branding.white_label'
  | 'branding.email_domain'
  | 'departments.departments'
  | 'departments.item_classes'
  | 'departments.supplier_classes'
  | 'warehouses.warehouses'
  | 'forms.form_fields'
  | 'form_documents.required_documents'
  | 'email_templates.templates'
  | 'documents_contracts.contract_templates'
  | 'documents_contracts.document_templates'
  | 'doc_serialization.sequences'
  | 'budget_logic.budget_rules';

export type BranchSettingsFlagsMap = Record<BranchSettingFlagKey, boolean>;

export interface BranchSettingFlagDef {
  key: BranchSettingFlagKey;
  tab: string;
  tabLabel: string;
  label: string;
  description: string;
  recommended: boolean;
}

export const BRANCH_SETTING_FLAG_DEFS: BranchSettingFlagDef[] = [
  { key: 'general.access_password', tab: 'general', tabLabel: 'General', label: 'Settings Access Passcode', description: 'Manage passcode lock for Company Settings.', recommended: false },
  { key: 'general.currency_exchange', tab: 'general', tabLabel: 'General', label: 'Currency & Exchange Rates', description: 'Configure default currency and exchange rate mode.', recommended: false },
  { key: 'general.language', tab: 'general', tabLabel: 'General', label: 'Language & Localization', description: 'Configure branch language and localization preferences.', recommended: false },
  { key: 'general.portal_name', tab: 'general', tabLabel: 'General', label: 'Portal Name', description: 'Customize primary portal name for the branch.', recommended: false },
  { key: 'general.users_quota', tab: 'general', tabLabel: 'General', label: 'Active Users Quota', description: 'View or manage active user quota settings.', recommended: false },
  { key: 'general.vendor_time_limits', tab: 'general', tabLabel: 'General', label: 'Vendor Time Limits', description: 'Set invitation expiry and resubmission deadlines.', recommended: false },
  { key: 'general.payment_terms', tab: 'general', tabLabel: 'General', label: 'Payment Terms & Plans', description: 'Manage branch-isolated payment terms and payment plans.', recommended: true },
  { key: 'general.units', tab: 'general', tabLabel: 'General', label: 'Units of Measure', description: 'Manage branch-isolated units of measure.', recommended: true },
  { key: 'departments.departments', tab: 'departments', tabLabel: 'Departments', label: 'Departments & Categories', description: 'Manage branch-isolated departments, categories, and positions.', recommended: true },
  { key: 'departments.item_classes', tab: 'departments', tabLabel: 'Departments', label: 'Item Classes', description: 'Manage branch-isolated product demand classifications.', recommended: true },
  { key: 'departments.supplier_classes', tab: 'departments', tabLabel: 'Departments', label: 'Supplier Classes', description: 'Manage branch-isolated vendor classifications.', recommended: true },
  { key: 'warehouses.warehouses', tab: 'warehouses', tabLabel: 'Warehouses', label: 'Warehouse Master', description: 'Manage branch-isolated shipping & receiving warehouses.', recommended: true },
  { key: 'forms.form_fields', tab: 'forms', tabLabel: 'Forms Settings', label: 'Form Fields & LOVs', description: 'Customize branch-isolated form field visibility, mandatory fields, and LOVs.', recommended: false },
  { key: 'form_documents.required_documents', tab: 'form-documents', tabLabel: 'Required Documents', label: 'Required Documents', description: 'Manage branch-isolated vendor onboarding required documents.', recommended: false },
  { key: 'email_templates.templates', tab: 'email-templates', tabLabel: 'Email Templates', label: 'Email Templates', description: 'Customize branch-isolated email notification templates.', recommended: false },
  { key: 'documents_contracts.contract_templates', tab: 'documents-contracts', tabLabel: 'Documents & Contracts', label: 'Contract Templates', description: 'Manage branch-isolated contract templates.', recommended: false },
  { key: 'documents_contracts.document_templates', tab: 'documents-contracts', tabLabel: 'Documents & Contracts', label: 'Document Templates (NDA / MNDA)', description: 'Manage branch-isolated NDA & MNDA document templates.', recommended: false },
  { key: 'doc_serialization.sequences', tab: 'doc-serialization', tabLabel: 'Document Serialization', label: 'Document Serialization', description: 'Configure branch-isolated PR, PO, RFQ, GRN, Invoice, and Supplier prefixes.', recommended: true },
  { key: 'budget_logic.budget_rules', tab: 'budget-logic', tabLabel: 'Budget Settings', label: 'Budget Settings', description: 'Configure branch-specific budget rules and alert thresholds.', recommended: true },
];

export const ALL_BRANCH_SETTING_FLAG_KEYS: BranchSettingFlagKey[] = BRANCH_SETTING_FLAG_DEFS.map((d) => d.key);

export const DEFAULT_BRANCH_SETTINGS_FLAGS: BranchSettingsFlagsMap = ALL_BRANCH_SETTING_FLAG_KEYS.reduce(
  (acc, key) => {
    acc[key] = false;
    return acc;
  },
  {} as BranchSettingsFlagsMap
);

export const RECOMMENDED_BRANCH_SETTINGS_FLAGS: BranchSettingsFlagsMap = BRANCH_SETTING_FLAG_DEFS.reduce(
  (acc, def) => {
    acc[def.key] = def.recommended;
    return acc;
  },
  {} as BranchSettingsFlagsMap
);

export function resolveBranchSettingsFlags(raw?: unknown): BranchSettingsFlagsMap {
  const result: BranchSettingsFlagsMap = { ...DEFAULT_BRANCH_SETTINGS_FLAGS };
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    for (const key of ALL_BRANCH_SETTING_FLAG_KEYS) {
      if (typeof obj[key] === 'boolean') {
        result[key] = obj[key] as boolean;
      }
    }
  }
  return result;
}

export function hasAnyBranchSettingFlag(flags?: Partial<Record<string, boolean>> | null): boolean {
  if (!flags) return false;
  return ALL_BRANCH_SETTING_FLAG_KEYS.some((k) => flags[k] === true);
}
