// ============================================================
// utils/moduleCsvConfigs.ts
// 1-to-1 Export & Import CSV configurations with 2-stage
// validation for Users, Vendors, and Inventory / Item Master.
// ============================================================

import type { CsvImportConfig, ValidatedCsvRow } from '../components/shared/CsvImportModal';
import {
  getCsvValue,
  isValidEmailFormat,
  isValidPhoneFormat,
  parseBooleanLike,
  parseNonNegativeNumber,
  parsePercentageValue,
} from './csv';
import type { CreateItemMasterPayload, ItemMaster } from '../services/itemMasterService';
import type { CreateVendorPayload } from '../services/vendorService';
import type { CreateUserPayload } from '../services/adminService';

// ─── 1. USERS CSV ────────────────────────────────────────────────────────────

export const USER_CSV_HEADERS = [
  'Full Name',
  'Username',
  'Email',
  'Phone',
  'Role',
  'Department',
  'User Type',
  'Mobile Access',
];

export const USER_CSV_REQUIRED_HEADERS = [
  'Full Name',
  'Username',
  'Email',
  'Role',
  'Department',
];

export function buildUsersCsvConfig(params: {
  existingUsers: Array<{ username?: string; email?: string }>;
  rolesList: string[];
  departmentsList: string[];
  companyCode?: string | null;
  onCreateUser: (payload: CreateUserPayload) => Promise<unknown>;
}): CsvImportConfig<CreateUserPayload> {
  const existingUsernames = new Set(
    params.existingUsers.map((u) => (u.username || '').trim().toLowerCase()).filter(Boolean)
  );
  const existingEmails = new Set(
    params.existingUsers.map((u) => (u.email || '').trim().toLowerCase()).filter(Boolean)
  );
  const roleMap = new Map(params.rolesList.map((r) => [r.trim().toLowerCase(), r.trim()]));
  const deptMap = new Map(params.departmentsList.map((d) => [d.trim().toLowerCase(), d.trim()]));

  return {
    title: 'Import Users from CSV',
    description:
      'Upload a .csv or .tsv file to bulk-create staff users. Welcome emails with password setup links will be sent automatically.',
    templateFileName: 'users-import-template.csv',
    excelTemplateEndpoint: '/admin/csv-template/users',
    excelTemplateFileName: 'users-import-template.xlsx',
    requiredHeaders: USER_CSV_REQUIRED_HEADERS,
    allHeaders: USER_CSV_HEADERS,
    sampleRow: [
      'Aarav Mehta',
      'aarav.mehta',
      'aarav.mehta@company.com',
      '+254712345678',
      params.rolesList[0] || 'Purchase Clerk',
      params.departmentsList[0] || 'Procurement',
      'WORKFLOW',
      'Yes',
    ],
    previewColumns: [
      { key: 'Full Name', label: 'Full Name' },
      { key: 'Username', label: 'Username' },
      { key: 'Email', label: 'Email' },
      { key: 'Role', label: 'Role', options: params.rolesList },
      { key: 'Department', label: 'Department', options: params.departmentsList },
      { key: 'User Type', label: 'User Type', options: ['WORKFLOW', 'P2P'] },
    ],
    validateRows: (rows) => {
      const seenUsernames = new Set<string>();
      const seenEmails = new Set<string>();

      return rows.map((raw, idx): ValidatedCsvRow<CreateUserPayload> => {
        const errors: string[] = [];
        const warnings: string[] = [];

        const fullName = getCsvValue(raw, 'Full Name');
        const username = getCsvValue(raw, 'Username');
        const email = getCsvValue(raw, 'Email');
        const phone = getCsvValue(raw, 'Phone');
        const roleInput = getCsvValue(raw, 'Role');
        const deptInput = getCsvValue(raw, 'Department');
        const userTypeRaw = getCsvValue(raw, 'User Type').toUpperCase();
        const mobileRaw = getCsvValue(raw, 'Mobile Access');

        if (!fullName) errors.push('Full Name is required');
        if (!username) {
          errors.push('Username is required');
        } else if (/\s/.test(username)) {
          errors.push('Username cannot contain spaces');
        }
        if (!email) {
          errors.push('Email is required');
        } else if (!isValidEmailFormat(email)) {
          errors.push('Invalid email format');
        }
        if (phone && !isValidPhoneFormat(phone)) {
          errors.push('Invalid phone format');
        }
        if (!roleInput) errors.push('Role is required');
        if (!deptInput) errors.push('Department is required');

        const usernameKey = username.toLowerCase();
        if (usernameKey) {
          if (seenUsernames.has(usernameKey)) errors.push('Duplicate Username in CSV');
          if (existingUsernames.has(usernameKey)) errors.push('Username already exists in system');
          seenUsernames.add(usernameKey);
        }

        const emailKey = email.toLowerCase();
        if (emailKey) {
          if (seenEmails.has(emailKey)) errors.push('Duplicate Email in CSV');
          if (existingEmails.has(emailKey)) errors.push('Email already exists in system');
          seenEmails.add(emailKey);
        }

        let resolvedRole = roleInput;
        if (roleInput && roleMap.size > 0) {
          const matched = roleMap.get(roleInput.toLowerCase());
          if (matched) resolvedRole = matched;
          else warnings.push(`Role "${roleInput}" not found in existing roles`);
        }

        let resolvedDept = deptInput;
        if (deptInput && deptMap.size > 0) {
          const matched = deptMap.get(deptInput.toLowerCase());
          if (matched) resolvedDept = matched;
          else warnings.push(`Department "${deptInput}" not in Company Settings`);
        }

        if (userTypeRaw && !['WORKFLOW', 'P2P', 'RFQ'].includes(userTypeRaw)) {
          warnings.push(`User Type "${userTypeRaw}" should be WORKFLOW or P2P`);
        }
        const userType = userTypeRaw === 'P2P' || userTypeRaw === 'RFQ' ? 'P2P' : 'WORKFLOW';
        if (mobileRaw && !['true', 'false', 'yes', 'no', '1', '0', 'y', 'n', 'active', 'inactive', 'enabled', 'disabled'].includes(mobileRaw.toLowerCase())) {
          warnings.push(`Mobile Access "${mobileRaw}" should be Yes or No`);
        }
        const isMobileAccessEnabled = parseBooleanLike(mobileRaw, false);

        const status = errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'valid';
        return {
          rowNumber: idx + 1,
          raw,
          status,
          messages: [...errors, ...warnings],
          normalized: {
            fullName,
            username,
            email,
            phone: phone || undefined,
            roleName: resolvedRole,
            department: resolvedDept,
            userType,
            companyCode: params.companyCode || undefined,
            isMobileAccessEnabled,
          },
        };
      });
    },
    onImportRows: async (rowsToImport) => {
      let imported = 0;
      let failed = 0;
      const errors: string[] = [];

      for (const row of rowsToImport) {
        if (!row.normalized) continue;
        try {
          await params.onCreateUser(row.normalized);
          imported += 1;
        } catch (err) {
          failed += 1;
          errors.push(`Row #${row.rowNumber} (${row.normalized.email}): ${err instanceof Error ? err.message : 'Failed'}`);
        }
      }
      return { imported, failed, errors };
    },
  };
}

// ─── 2. VENDORS CSV ──────────────────────────────────────────────────────────

export const VENDOR_CSV_HEADERS = [
  'Vendor Name',
  'Email',
  'Phone',
  'Contact Person',
  'Category',
  'Location',
  'Website',
  'Mobile Access',
];

export const VENDOR_CSV_REQUIRED_HEADERS = ['Vendor Name', 'Email'];

export function buildVendorsCsvConfig(params: {
  existingVendors: Array<{ name?: string; email?: string }>;
  categoriesList: Array<{ id: string; name: string }>;
  onCreateVendor: (payload: CreateVendorPayload) => Promise<unknown>;
}): CsvImportConfig<CreateVendorPayload> {
  const existingEmails = new Set(
    params.existingVendors.map((v) => (v.email || '').trim().toLowerCase()).filter(Boolean)
  );
  const existingNames = new Set(
    params.existingVendors.map((v) => (v.name || '').trim().toLowerCase()).filter(Boolean)
  );
  const categoryMap = new Map(
    params.categoriesList.map((c) => [c.name.trim().toLowerCase(), c])
  );

  return {
    title: 'Import Vendors from CSV',
    description:
      'Upload a .csv or .tsv file to bulk-import vendors with email, phone, duplicate, and category master validation.',
    templateFileName: 'vendors-import-template.csv',
    excelTemplateEndpoint: '/admin/csv-template/vendors',
    excelTemplateFileName: 'vendors-import-template.xlsx',
    requiredHeaders: VENDOR_CSV_REQUIRED_HEADERS,
    allHeaders: VENDOR_CSV_HEADERS,
    sampleRow: [
      'Apex Industrial Supplies Ltd',
      'sales@apexsupplies.com',
      '+254700112233',
      'John Kamau',
      params.categoriesList[0]?.name || 'General',
      'Nairobi, Kenya',
      'https://apexsupplies.com',
      'Yes',
    ],
    previewColumns: [
      { key: 'Vendor Name', label: 'Vendor Name' },
      { key: 'Email', label: 'Email' },
      { key: 'Phone', label: 'Phone' },
      {
        key: 'Category',
        label: 'Category',
        options: params.categoriesList.map((c) => c.name).filter(Boolean),
      },
      { key: 'Location', label: 'Location' },
    ],
    validateRows: (rows) => {
      const seenEmails = new Set<string>();
      const seenNames = new Set<string>();

      return rows.map((raw, idx): ValidatedCsvRow<CreateVendorPayload> => {
        const errors: string[] = [];
        const warnings: string[] = [];

        const name = getCsvValue(raw, 'Vendor Name');
        const email = getCsvValue(raw, 'Email');
        const phone = getCsvValue(raw, 'Phone');
        const contactPerson = getCsvValue(raw, 'Contact Person');
        const categoryInput = getCsvValue(raw, 'Category');
        const location = getCsvValue(raw, 'Location');
        const website = getCsvValue(raw, 'Website');
        const mobileRaw = getCsvValue(raw, 'Mobile Access');

        if (!name) errors.push('Vendor Name is required');
        if (!email) {
          errors.push('Email is required');
        } else if (!isValidEmailFormat(email)) {
          errors.push('Invalid email format');
        }
        if (phone && !isValidPhoneFormat(phone)) {
          errors.push('Invalid phone format');
        }
        if (website && (!/^https?:\/\/[^\s]+\.[^\s]+$/i.test(website) && !/^www\.[^\s]+\.[^\s]+$/i.test(website))) {
          errors.push('Invalid website URL (e.g. https://example.com)');
        }
        if (mobileRaw && !['true', 'false', 'yes', 'no', '1', '0', 'y', 'n', 'active', 'inactive', 'enabled', 'disabled'].includes(mobileRaw.toLowerCase())) {
          warnings.push(`Mobile Access "${mobileRaw}" should be Yes or No`);
        }

        const emailKey = email.toLowerCase();
        if (emailKey) {
          if (seenEmails.has(emailKey)) errors.push('Duplicate Email in CSV');
          if (existingEmails.has(emailKey)) errors.push('Vendor Email already exists in system');
          seenEmails.add(emailKey);
        }

        const nameKey = name.toLowerCase();
        if (nameKey) {
          if (seenNames.has(nameKey)) warnings.push('Duplicate Vendor Name in CSV');
          if (existingNames.has(nameKey)) warnings.push('Vendor Name already exists in system');
          seenNames.add(nameKey);
        }

        let resolvedCategory = categoryInput;
        let resolvedCategoryId: string | undefined;
        if (categoryInput && categoryMap.size > 0) {
          const matched = categoryMap.get(categoryInput.toLowerCase());
          if (matched) {
            resolvedCategory = matched.name;
            resolvedCategoryId = matched.id;
          } else {
            warnings.push(`Category "${categoryInput}" not found in Company Settings`);
          }
        }

        const status = errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'valid';
        return {
          rowNumber: idx + 1,
          raw,
          status,
          messages: [...errors, ...warnings],
          normalized: {
            name,
            email,
            phone: phone || undefined,
            contactPerson: contactPerson || undefined,
            category: resolvedCategory || undefined,
            categoryId: resolvedCategoryId,
            location: location || undefined,
            website: website || undefined,
            isMobileAccessEnabled: parseBooleanLike(mobileRaw, false),
          },
        };
      });
    },
    onImportRows: async (rowsToImport) => {
      let imported = 0;
      let failed = 0;
      const errors: string[] = [];

      for (const row of rowsToImport) {
        if (!row.normalized) continue;
        try {
          await params.onCreateVendor(row.normalized);
          imported += 1;
        } catch (err) {
          failed += 1;
          errors.push(`Row #${row.rowNumber} (${row.normalized.email}): ${err instanceof Error ? err.message : 'Failed'}`);
        }
      }
      return { imported, failed, errors };
    },
  };
}

// ─── 3. INVENTORY / ITEM MASTER CSV ──────────────────────────────────────────

export const ITEM_CSV_HEADERS = [
  'Item Code',
  'Item Name',
  'Item Type',
  'Product Class',
  'Category',
  'Standard Price',
  'Currency',
  'Tax Rate (%)',
  'Current Stock',
  'Min Stock',
  'Warehouse',
  'Brand',
  'Part Number',
  'HSN/SAC Code',
  'Status',
  'Description',
];

export const ITEM_CSV_REQUIRED_HEADERS = ['Item Code', 'Item Name'];

export function buildInventoryCsvConfig(params: {
  existingItems: ItemMaster[];
  unitsList: string[];
  itemClassesList: string[];
  vendorsList?: Array<{ id: string; name: string }>;
  defaultCurrency: string;
  onCreateItem: (payload: CreateItemMasterPayload) => Promise<unknown>;
}): CsvImportConfig<CreateItemMasterPayload> {
  const existingCodes = new Set(
    params.existingItems.map((i) => (i.itemCode || '').trim().toLowerCase()).filter(Boolean)
  );
  const classMap = new Map(params.itemClassesList.map((c) => [c.trim().toLowerCase(), c.trim()]));
  const defaultUom = params.unitsList[0] || 'EA';

  return {
    title: 'Import Inventory Items from CSV',
    description:
      'Upload a .csv or .tsv file to bulk-import items with SKU duplicate checks, numeric bounds, and product class validation.',
    templateFileName: 'inventory-items-import-template.csv',
    excelTemplateEndpoint: '/admin/csv-template/inventory',
    excelTemplateFileName: 'inventory-import-template.xlsx',
    requiredHeaders: ITEM_CSV_REQUIRED_HEADERS,
    allHeaders: ITEM_CSV_HEADERS,
    sampleRow: [
      'ITM-1001',
      'A4 Copy Paper (80gsm)',
      'Non-stock / consumable',
      params.itemClassesList[0] || 'Office Supplies',
      'Stationery',
      '450',
      params.defaultCurrency || 'KES',
      '16',
      '120',
      '20',
      'Main Warehouse',
      'Double A',
      'DA-A4-80',
      '480256',
      'ACTIVE',
      '500 sheets per ream',
    ],
    previewColumns: [
      { key: 'Item Code', label: 'Item Code' },
      { key: 'Item Name', label: 'Item Name' },
      { key: 'Product Class', label: 'Product Class', options: params.itemClassesList },
      { key: 'Standard Price', label: 'Price' },
      {
        key: 'Currency',
        label: 'Currency',
        options: Array.from(new Set([params.defaultCurrency || 'KES', 'USD', 'EUR', 'AED', 'INR', 'KES', 'SAR', 'GBP'])),
      },
      { key: 'Tax Rate (%)', label: 'Tax %' },
      { key: 'Current Stock', label: 'Stock' },
    ],
    validateRows: (rows) => {
      const seenCodes = new Set<string>();

      return rows.map((raw, idx): ValidatedCsvRow<CreateItemMasterPayload> => {
        const errors: string[] = [];
        const warnings: string[] = [];

        const itemCode = getCsvValue(raw, 'Item Code');
        const itemName = getCsvValue(raw, 'Item Name');
        const itemType = getCsvValue(raw, 'Item Type') || 'Non-stock / consumable';
        const productClassInput = getCsvValue(raw, 'Product Class');
        const categoryHierarchy = getCsvValue(raw, 'Category');
        const priceRaw = getCsvValue(raw, 'Standard Price');
        const currency = (getCsvValue(raw, 'Currency') || params.defaultCurrency || 'KES').toUpperCase();
        const taxRaw = getCsvValue(raw, 'Tax Rate (%)');
        const stockRaw = getCsvValue(raw, 'Current Stock');
        const minStockRaw = getCsvValue(raw, 'Min Stock');
        const warehouseName = getCsvValue(raw, 'Warehouse');
        const brand = getCsvValue(raw, 'Brand');
        const partNumber = getCsvValue(raw, 'Part Number');
        const hsnSacCode = getCsvValue(raw, 'HSN/SAC Code');
        const statusRaw = getCsvValue(raw, 'Status').toUpperCase();
        const description = getCsvValue(raw, 'Description');

        if (!itemCode) errors.push('Item Code is required');
        if (!itemName) errors.push('Item Name is required');
        if (currency && !/^[A-Z]{3}$/.test(currency)) {
          errors.push('Currency must be a 3-letter ISO code (e.g. KES, USD)');
        }
        const validItemTypes = ['non-stock / consumable', 'stock / raw material', 'fixed asset', 'service'];
        if (itemType && !validItemTypes.includes(itemType.toLowerCase())) {
          warnings.push(`Item Type "${itemType}" is not a standard type`);
        }
        if (statusRaw && !['ACTIVE', 'INACTIVE', 'PENDING_APPROVAL', 'ARCHIVED'].includes(statusRaw)) {
          warnings.push(`Status "${statusRaw}" should be ACTIVE, INACTIVE, or PENDING_APPROVAL`);
        }

        const codeKey = itemCode.toLowerCase();
        if (codeKey) {
          if (seenCodes.has(codeKey)) errors.push('Duplicate Item Code in CSV');
          if (existingCodes.has(codeKey)) errors.push('Item Code already exists in system');
          seenCodes.add(codeKey);
        }

        let standardPrice = 0;
        if (priceRaw !== '') {
          const parsed = parseNonNegativeNumber(priceRaw);
          if (parsed === null) errors.push('Standard Price must be a number >= 0');
          else standardPrice = parsed;
        }

        let taxRate = 0;
        if (taxRaw !== '') {
          const parsed = parsePercentageValue(taxRaw);
          if (parsed === null) errors.push('Tax Rate (%) must be between 0 and 100');
          else taxRate = parsed;
        }

        let currentStock = 0;
        if (stockRaw !== '') {
          const parsed = parseNonNegativeNumber(stockRaw);
          if (parsed === null) errors.push('Current Stock must be a number >= 0');
          else currentStock = parsed;
        }

        let minStock: number | undefined;
        if (minStockRaw !== '') {
          const parsed = parseNonNegativeNumber(minStockRaw);
          if (parsed === null) errors.push('Min Stock must be a number >= 0');
          else minStock = parsed;
        }

        let resolvedClass = productClassInput;
        if (productClassInput && classMap.size > 0) {
          const matched = classMap.get(productClassInput.toLowerCase());
          if (matched) resolvedClass = matched;
          else warnings.push(`Product Class "${productClassInput}" not in Item Classes`);
        }

        const itemStatus =
          statusRaw === 'INACTIVE' || statusRaw === 'PENDING_APPROVAL' || statusRaw === 'ARCHIVED'
            ? statusRaw
            : 'ACTIVE';

        const status = errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'valid';
        return {
          rowNumber: idx + 1,
          raw,
          status,
          messages: [...errors, ...warnings],
          normalized: {
            itemCode,
            itemName,
            itemType,
            productClass: resolvedClass || undefined,
            categoryHierarchy: categoryHierarchy || undefined,
            uom: defaultUom,
            standardPrice,
            currency,
            taxRate,
            isTaxExempt: taxRate === 0,
            taxTreatment: taxRate === 0 ? 'Exempt' : `Taxable ${taxRate}%`,
            currentStock,
            minStock,
            warehouseName: warehouseName || undefined,
            brand: brand || undefined,
            partNumber: partNumber || undefined,
            hsnSacCode: hsnSacCode || undefined,
            status: itemStatus,
            description: description || undefined,
            availableForPr: true,
            availableForRfq: true,
          },
        };
      });
    },
    onImportRows: async (rowsToImport) => {
      let imported = 0;
      let failed = 0;
      const errors: string[] = [];

      for (const row of rowsToImport) {
        if (!row.normalized) continue;
        try {
          await params.onCreateItem(row.normalized);
          imported += 1;
        } catch (err) {
          failed += 1;
          errors.push(`Row #${row.rowNumber} (${row.normalized.itemCode}): ${err instanceof Error ? err.message : 'Failed'}`);
        }
      }
      return { imported, failed, errors };
    },
  };
}
