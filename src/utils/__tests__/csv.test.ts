import { describe, expect, it, vi } from 'vitest';
import { buildCsvContent, csvCell, parseCsvText } from '../csv';
import {
  buildInventoryCsvConfig,
  buildUsersCsvConfig,
  buildVendorsCsvConfig,
  ITEM_CSV_HEADERS,
  USER_CSV_HEADERS,
  VENDOR_CSV_HEADERS,
} from '../moduleCsvConfigs';

describe('RFC-4180 CSV parser & exporter', () => {
  it('handles quoted commas, escaped quotes, UTF-8 BOM, and TSV', () => {
    const raw =
      '\uFEFF"Vendor Name",Email,Location\r\n' +
      '"Acme, ""Prime"" Ltd",sales@acme.com,"Nairobi, Kenya"\r\n';
    const parsed = parseCsvText(raw);
    expect(parsed.headers).toEqual(['Vendor Name', 'Email', 'Location']);
    expect(parsed.rows).toEqual([
      {
        'Vendor Name': 'Acme, "Prime" Ltd',
        Email: 'sales@acme.com',
        Location: 'Nairobi, Kenya',
      },
    ]);

    const tsv = 'Item Code\tItem Name\tUOM\nITM-1\t"Steel, 5mm"\tKG';
    const parsedTsv = parseCsvText(tsv, '\t');
    expect(parsedTsv.rows[0]).toEqual({
      'Item Code': 'ITM-1',
      'Item Name': 'Steel, 5mm',
      UOM: 'KG',
    });
  });

  it('escapes commas, quotes, and special characters cleanly in csvCell', () => {
    expect(csvCell('A & B #1')).toBe('A & B #1');
    expect(csvCell('Hello, "World"')).toBe('"Hello, ""World"""');
    const csv = buildCsvContent(['Name', 'Notes'], [['Test', 'Line 1, #2']]);
    expect(csv).toBe('Name,Notes\r\nTest,"Line 1, #2"');
  });
});

describe('2-stage validation for Users, Vendors, Inventory', () => {
  it('detects duplicates and missing/invalid fields in Users CSV', () => {
    const cfg = buildUsersCsvConfig({
      existingUsers: [{ username: 'existing.user', email: 'exists@co.com' }],
      rolesList: ['Purchase Clerk', 'Admin'],
      departmentsList: ['Procurement', 'Finance'],
      onCreateUser: vi.fn(),
    });

    expect(cfg.allHeaders).toEqual(USER_CSV_HEADERS);
    const validated = cfg.validateRows([
      {
        'Full Name': 'Valid User',
        Username: 'valid.user',
        Email: 'valid@co.com',
        Role: 'purchase clerk',
        Department: 'procurement',
      },
      {
        'Full Name': 'Dup User',
        Username: 'existing.user',
        Email: 'bad-email',
        Role: 'UnknownRole',
        Department: 'Procurement',
      },
    ]);

    expect(validated[0].status).toBe('valid');
    expect(validated[0].normalized?.roleName).toBe('Purchase Clerk');
    expect(validated[1].status).toBe('error');
    expect(validated[1].messages).toContain('Invalid email format');
    expect(validated[1].messages).toContain('Username already exists in system');
  });

  it('auto-links category IDs and flags duplicate emails in Vendors CSV', () => {
    const cfg = buildVendorsCsvConfig({
      existingVendors: [{ name: 'Old Vendor', email: 'old@vendor.com' }],
      categoriesList: [{ id: 'cat-1', name: 'IT Hardware' }],
      onCreateVendor: vi.fn(),
    });

    expect(cfg.allHeaders).toEqual(VENDOR_CSV_HEADERS);
    const validated = cfg.validateRows([
      {
        'Vendor Name': 'New Tech',
        Email: 'new@tech.com',
        Category: 'it hardware',
      },
      {
        'Vendor Name': 'Dup Email',
        Email: 'old@vendor.com',
        Category: 'Unknown Cat',
      },
    ]);

    expect(validated[0].status).toBe('valid');
    expect(validated[0].normalized?.categoryId).toBe('cat-1');
    expect(validated[1].status).toBe('error');
    expect(validated[1].messages).toContain('Vendor Email already exists in system');
  });

  it('validates numeric bounds and product class matching in Inventory CSV', () => {
    const cfg = buildInventoryCsvConfig({
      existingItems: [],
      unitsList: ['EA', 'KG'],
      itemClassesList: ['Office Supplies'],
      defaultCurrency: 'KES',
      onCreateItem: vi.fn(),
    });

    expect(cfg.allHeaders).toEqual(ITEM_CSV_HEADERS);
    const validated = cfg.validateRows([
      {
        'Item Code': 'ITM-10',
        'Item Name': 'Paper',
        'Product Class': 'office supplies',
        'Standard Price': '100',
        'Tax Rate (%)': '16',
        'Current Stock': '50',
      },
      {
        'Item Code': 'ITM-11',
        'Item Name': 'Bad Tax',
        'Standard Price': '-5',
        'Tax Rate (%)': '150',
      },
    ]);

    expect(validated[0].status).toBe('valid');
    expect(validated[0].normalized?.productClass).toBe('Office Supplies');
    expect(validated[1].status).toBe('error');
    expect(validated[1].messages).toContain('Standard Price must be a number >= 0');
    expect(validated[1].messages).toContain('Tax Rate (%) must be between 0 and 100');
  });
});
