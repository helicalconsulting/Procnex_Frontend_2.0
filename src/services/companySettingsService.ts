import { getActiveCompanyCode } from '../lib/branding';
import { USE_MOCK } from '../config/mock';
import { apiRequest, API_BASE, ApiError } from '../api/client';

export interface Department {
  id: string;
  companyCode: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  categories?: Category[];
}

export interface Position {
  id: string;
  companyCode: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Unit {
  id: string;
  companyCode: string;
  name: string;
  abbreviation?: string;
  aliases?: string;
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Warehouse {
  id: string;
  companyCode: string;
  code: string;
  name: string;
  type: string;
  address?: string | null;
  city?: string | null;
  country?: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Branch {
  id: string;
  companyCode: string;
  code: string;
  name: string;
  city?: string | null;
  address?: string | null;
  managerId?: string | null;
  managerName?: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
  manager?: { id: string; fullName: string; username: string; email: string };
}

export interface Category {
  id: string;
  companyCode: string;
  departmentId: string;
  name: string;
  description: string | null;
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  department?: { id: string; name: string };
}

export interface ItemClass {
  id: string;
  name: string;
  code?: string;
  description?: string;
  supplierClassId?: string | null;
  supplierClassName?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierClass {
  id: string;
  name: string;
  code?: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_ITEM_CLASSES: ItemClass[] = [
  { id: 'ic-1', name: 'IT Hardware', code: 'IT-HW', description: 'Computers, servers, storage & IT equipment', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'ic-2', name: 'Networking', code: 'NET', description: 'Routers, switches, access points, cabling & telecom', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'ic-3', name: 'Office Supplies', code: 'OFF-SUP', description: 'Stationery, paper, printing consumables & desk items', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'ic-4', name: 'Electronics', code: 'ELEC', description: 'AV gear, displays, peripherals & electronic accessories', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'ic-5', name: 'Software / Licenses', code: 'SW-LIC', description: 'SaaS subscriptions, enterprise licenses & cloud tools', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'ic-6', name: 'Furniture', code: 'FURN', description: 'Ergonomic chairs, desks, workstations & storage', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'ic-7', name: 'Facilities & Maintenance', code: 'FAC-MNT', description: 'HVAC, electrical, plumbing & facility upkeep', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'ic-8', name: 'Stationery', code: 'STAT', description: 'Office paper, notebooks, pens & consumables', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'ic-9', name: 'Raw Materials', code: 'RAW-MAT', description: 'Production & manufacturing feedstocks', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'ic-10', name: 'General', code: 'GEN', description: 'General operational procurement', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
];

export const DEFAULT_SUPPLIER_CLASSES: SupplierClass[] = [
  { id: 'sc-1', name: 'Manufacturer / OEM', code: 'OEM', description: 'Original Equipment Manufacturer or primary producer', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'sc-2', name: 'Authorized Distributor', code: 'AUTH-DIST', description: 'Officially certified product distributor or channel partner', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'sc-3', name: 'Wholesaler / Trader', code: 'WHOLESALE', description: 'Stockist, bulk trader or commercial merchant', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'sc-4', name: 'Service Provider', code: 'SERV-PROV', description: 'Consulting, software services, SLA or maintenance vendor', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'sc-5', name: 'Contractor', code: 'CONTR', description: 'Turnkey projects, civil, mechanical or electrical contractor', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'sc-6', name: 'Consulting & Advisory', code: 'CONSULT', description: 'Strategic advisory, legal, financial or technical audit', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
  { id: 'sc-7', name: 'Tier 1 Supplier', code: 'TIER-1', description: 'Direct strategic supplier with long-term framework MSA', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
];

// ─── Mock Data ──────────────────────────────────────────────

const MOCK_DEPARTMENTS: Department[] = [];
const MOCK_CATEGORIES: Category[] = [];

// ─── Service ────────────────────────────────────────────────

async function mockListDepartments(): Promise<Department[]> {
  await new Promise((r) => setTimeout(r, 200));
  return MOCK_DEPARTMENTS;
}

async function apiListDepartments(): Promise<Department[]> {
  const data = await apiRequest<{ departments: Department[] }>('/company-settings/departments', { cacheTtlMs: 60000 });
  return data.departments || [];
}

async function mockListCategories(departmentId?: string, _companyCode?: string): Promise<Category[]> {
  await new Promise((r) => setTimeout(r, 200));
  if (departmentId) return MOCK_CATEGORIES.filter((c) => c.departmentId === departmentId);
  return MOCK_CATEGORIES;
}

async function apiListCategories(departmentId?: string, companyCode?: string): Promise<Category[]> {
  const params = new URLSearchParams();
  if (departmentId) params.append('departmentId', departmentId);
  if (companyCode) params.append('companyCode', companyCode);
  const query = params.toString() ? `?${params.toString()}` : '';
  try {
    const data = await apiRequest<{ categories: Category[] }>(`/company-settings/categories${query}`, {
      cacheTtlMs: 0,
      headers: companyCode ? { 'x-company-code': companyCode } : undefined,
    });
    return data.categories || [];
  } catch (err) {
    try {
      const publicData = await apiRequest<{ categories: Category[] }>(`/public/categories${query}`, {
        cacheTtlMs: 0,
        headers: companyCode ? { 'x-company-code': companyCode } : undefined,
      });
      return publicData.categories || [];
    } catch {
      throw err;
    }
  }
}

// ─── Create/Update/Delete ─────────────────────────────────

async function mockCreateDepartment(name: string, description?: string): Promise<Department> {
  await new Promise((r) => setTimeout(r, 200));
  const newDept: Department = {
    id: String(Date.now()),
    companyCode: 'HFL',
    name,
    description: description || null,
    isActive: true,
    createdBy: String(Date.now()),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  MOCK_DEPARTMENTS.push(newDept);
  return newDept;
}

async function apiCreateDepartment(name: string, description?: string): Promise<Department> {
  return apiRequest<Department>('/company-settings/departments', {
    method: 'POST',
    body: JSON.stringify({ name, description }),
  });
}

async function mockUpdateDepartment(id: string, data: { name?: string; description?: string; isActive?: boolean }): Promise<Department> {
  await new Promise((r) => setTimeout(r, 200));
  const idx = MOCK_DEPARTMENTS.findIndex((d) => d.id === id);
  if (idx === -1) throw new Error('Department not found');
  MOCK_DEPARTMENTS[idx] = { ...MOCK_DEPARTMENTS[idx], ...data };
  return MOCK_DEPARTMENTS[idx];
}

async function apiUpdateDepartment(id: string, data: { name?: string; description?: string; isActive?: boolean }): Promise<Department> {
  return apiRequest<Department>(`/company-settings/departments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

async function mockCreateCategory(departmentId: string, name: string, description?: string): Promise<Category> {
  await new Promise((r) => setTimeout(r, 200));
  const dept = MOCK_DEPARTMENTS.find((d) => d.id === departmentId);
  const newCat: Category = {
    id: String(Date.now()),
    companyCode: 'HFL',
    departmentId,
    name,
    description: description || null,
    isActive: true,
    createdBy: String(Date.now()),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    department: dept ? { id: dept.id, name: dept.name } : undefined,
  };
  MOCK_CATEGORIES.push(newCat);
  return newCat;
}

async function apiCreateCategory(departmentId: string, name: string, description?: string): Promise<Category> {
  return apiRequest<Category>('/company-settings/categories', {
    method: 'POST',
    body: JSON.stringify({ departmentId, name, description }),
  });
}

async function mockUpdateCategory(id: string, data: { departmentId?: string; name?: string; description?: string; isActive?: boolean }): Promise<Category> {
  await new Promise((r) => setTimeout(r, 200));
  const idx = MOCK_CATEGORIES.findIndex((c) => c.id === id);
  if (idx === -1) throw new Error('Category not found');
  MOCK_CATEGORIES[idx] = { ...MOCK_CATEGORIES[idx], ...data };
  if (data.departmentId) {
    const dept = MOCK_DEPARTMENTS.find((d) => d.id === data.departmentId);
    if (dept) MOCK_CATEGORIES[idx].department = { id: dept.id, name: dept.name };
  }
  return MOCK_CATEGORIES[idx];
}

async function apiUpdateCategory(id: string, data: { departmentId?: string; name?: string; description?: string; isActive?: boolean }): Promise<Category> {
  return apiRequest<Category>(`/company-settings/categories/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

// ─── Positions mock/API ─────────────────────────────────────

const MOCK_POSITIONS: Position[] = [];

async function mockListPositions(): Promise<Position[]> {
  await new Promise((r) => setTimeout(r, 150));
  return [...MOCK_POSITIONS];
}

async function apiListPositions(): Promise<Position[]> {
  const data = await apiRequest<{ positions: Position[] }>('/company-settings/positions', { cacheTtlMs: 60000 });
  return data.positions || [];
}

async function mockCreatePosition(name: string, description?: string): Promise<Position> {
  await new Promise((r) => setTimeout(r, 200));
  const position: Position = {
    id: String(Date.now()),
    companyCode: 'HFL',
    name,
    description: description || null,
    isActive: true,
    createdBy: String(Date.now()),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  MOCK_POSITIONS.push(position);
  return position;
}

async function apiCreatePosition(name: string, description?: string): Promise<Position> {
  return apiRequest<Position>('/company-settings/positions', {
    method: 'POST',
    body: JSON.stringify({ name, description }),
  });
}

async function mockDeletePosition(id: string): Promise<void> {
  await new Promise((r) => setTimeout(r, 150));
  const idx = MOCK_POSITIONS.findIndex((p) => p.id === id);
  if (idx >= 0) MOCK_POSITIONS.splice(idx, 1);
}

async function apiDeletePosition(id: string): Promise<void> {
  await apiRequest(`/company-settings/positions/${id}`, { method: 'DELETE' });
}

// ─── Company Profile ───────────────────────────────────

export interface CompanyProfile {
  id: string;
  companyCode: string;
  defaultCurrency: string;
  maxUsers?: number;
  maxVendors?: number;
  invitationExpiryHours: number;
  resubmissionDeadlineHours: number;
  createdAt: string;
  updatedAt: string;
  // White Label / Branding fields
  companyName?: string | null;
  companyPhone?: string | null;
  companyEmail?: string | null;
  companyWebsite?: string | null;
  companyAddress?: string | null;
  companyCity?: string | null;
  companyState?: string | null;
  companyCountry?: string | null;
  taxRegistrationNumber?: string | null;
  gstNumberLabel?: string | null;
  panNumberLabel?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankIfscCode?: string | null;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  primaryColor?: string | null;
  loginText?: string | null;
  supportEmail?: string | null;
  primaryPortalName?: string | null;
  requireNdaMnda?: boolean;
  // Multi-Tenant Email & Domain Branding
  senderDisplayName?: string | null;
  senderEmail?: string | null;
  replyToEmail?: string | null;
  customDomain?: string | null;
  resendDomainId?: string | null;
  domainStatus?: string | null;
  domainDnsRecords?: DnsRecord[] | null;
  domainVerifiedAt?: string | null;
  showValuesOnVerification?: boolean;
  showBranchOnDocuments?: boolean;
  showApproverBranchOnDocs?: boolean;
  showBranchIdOnDocuments?: boolean;
  exchangeRateMode?: 'AUTO' | 'MANUAL';
  xeAccountId?: string | null;
  xeApiKeyConfigured?: boolean;
  xeApiKeyMasked?: string | null;
  xeLastSyncedAt?: string | null;
}

export interface DnsRecord {
  record: string;
  name: string;
  type: string;
  value: string;
  ttl?: string;
  status?: string;
  priority?: number;
}

export interface DomainOperationResult {
  success: boolean;
  domain?: string;
  status?: string;
  records?: DnsRecord[];
  error?: string;
}

export interface UpdateBrandingPayload {
  companyName?: string;
  companyPhone?: string;
  companyEmail?: string;
  companyWebsite?: string;
  companyAddress?: string;
  companyCity?: string;
  companyState?: string;
  companyCountry?: string;
  taxRegistrationNumber?: string;
  gstNumberLabel?: string;
  panNumberLabel?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfscCode?: string;
  logoUrl?: string;
  faviconUrl?: string;
  primaryColor?: string;
  loginText?: string;
  supportEmail?: string;
  primaryPortalName?: string;
  maxUsers?: number;
  maxVendors?: number;
  senderDisplayName?: string;
  senderEmail?: string;
  replyToEmail?: string;
}

async function mockGetCompanyProfile(_forceRefresh = false): Promise<CompanyProfile> {
  await new Promise((r) => setTimeout(r, 200));
  return {
    id: '1', companyCode: 'HFL', defaultCurrency: 'KES',
    invitationExpiryHours: 168, resubmissionDeadlineHours: 72,
    createdAt: '', updatedAt: '',
    companyName: null, logoUrl: '/Procnex-logo.jpeg', faviconUrl: '/Procnex-logo.jpeg',
    primaryColor: '#0a6ed1', loginText: null, supportEmail: null,
  };
}

/**
 * Try authenticated profile first. If 401 (stale/invalid token),
 * fall back to the public endpoint (no auth required).
 * Public branding follows the company in the current URL or saved session.
 */
async function apiGetCompanyProfile(forceRefresh = false): Promise<CompanyProfile> {
  const isBrowser = typeof window !== 'undefined' && typeof window.location !== 'undefined';
  
  // If in browser and definitely no token, go straight to public endpoint
  if (isBrowser && typeof localStorage !== 'undefined' && !localStorage.getItem('heliflow_token')) {
    return apiGetPublicCompanyProfile();
  }
  
  // Try authenticated endpoint first
  try {
    const data = await apiRequest<{ profile: CompanyProfile }>('/company-settings/profile', { cacheTtlMs: forceRefresh ? 0 : 120000 });
    return data.profile;
  } catch (err) {
    // On 401 (stale token), use public endpoint instead
    if (err instanceof ApiError && err.status === 401) {
      if (typeof localStorage !== 'undefined') localStorage.removeItem('heliflow_token'); // Clear stale token silently
      return apiGetPublicCompanyProfile();
    }
    throw err;
  }
}

/**
 * Public endpoint — no auth required. Always returns profile data.
 * Never throws 401 errors.
 */
async function apiGetPublicCompanyProfile(companyCode = getActiveCompanyCode() || 'HFL'): Promise<CompanyProfile> {
  const data = await apiRequest<{ profile: CompanyProfile }>(`/company-settings/profile/public?companyCode=${encodeURIComponent(companyCode)}`, { cacheTtlMs: 0 });
  return data.profile;
}

async function mockGetDefaultCurrency(): Promise<string> {
  await new Promise((r) => setTimeout(r, 200));
  return 'KES';
}

async function apiGetDefaultCurrency(): Promise<string> {
  try {
    const data = await apiRequest<{ defaultCurrency: string }>('/company-settings/default-currency', { cacheTtlMs: 60000 });
    return data.defaultCurrency || 'KES';
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      console.warn('[CompanySettings] Auth required for default-currency — falling back to KES');
      return 'KES';
    }
    throw err;
  }
}

type UpdateCompanyProfilePayload = {
  defaultCurrency?: string;
  invitationExpiryHours?: number;
  resubmissionDeadlineHours?: number;
  requireNdaMnda?: boolean;
  exchangeRateMode?: 'AUTO' | 'MANUAL';
  xeApiKey?: string | null;
  xeAccountId?: string | null;
} & UpdateBrandingPayload;

async function mockUpdateCompanyProfile(payload: UpdateCompanyProfilePayload): Promise<CompanyProfile> {
  await new Promise((r) => setTimeout(r, 200));
  return {
    id: '1',
    companyCode: 'HFL',
    defaultCurrency: payload.defaultCurrency || 'KES',
    invitationExpiryHours: payload.invitationExpiryHours ?? 168,
    resubmissionDeadlineHours: payload.resubmissionDeadlineHours ?? 72,
    createdAt: '',
    updatedAt: '',
    companyName: payload.companyName || null,
    companyPhone: payload.companyPhone || null,
    companyEmail: payload.companyEmail || null,
    companyWebsite: payload.companyWebsite || null,
    companyAddress: payload.companyAddress || null,
    companyCity: payload.companyCity || null,
    companyState: payload.companyState || null,
    companyCountry: payload.companyCountry || null,
    taxRegistrationNumber: payload.taxRegistrationNumber || null,
    bankName: payload.bankName || null,
    bankAccountNumber: payload.bankAccountNumber || null,
    bankIfscCode: payload.bankIfscCode || null,
    logoUrl: payload.logoUrl || null,
    faviconUrl: payload.faviconUrl || null,
    primaryColor: payload.primaryColor || '#0a6ed1',
    loginText: payload.loginText || null,
    supportEmail: payload.supportEmail || null,
    primaryPortalName: payload.primaryPortalName || 'Employee',
  };
}

async function apiUpdateCompanyProfile(payload: UpdateCompanyProfilePayload): Promise<CompanyProfile> {
  const data = await apiRequest<{ profile: CompanyProfile }>('/company-settings/profile', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return data.profile;
}

// ─── Delete ─────────────────────────────────────────────────

async function mockDeleteDepartment(id: string): Promise<void> {
  await new Promise((r) => setTimeout(r, 200));
  const idx = MOCK_DEPARTMENTS.findIndex((d) => d.id === id);
  if (idx >= 0) MOCK_DEPARTMENTS.splice(idx, 1);
}

async function apiDeleteDepartment(id: string): Promise<void> {
  await apiRequest(`/company-settings/departments/${id}`, { method: 'DELETE' });
}

async function mockDeleteCategory(id: string): Promise<void> {
  await new Promise((r) => setTimeout(r, 200));
  const idx = MOCK_CATEGORIES.findIndex((c) => c.id === id);
  if (idx >= 0) MOCK_CATEGORIES.splice(idx, 1);
}

async function apiDeleteCategory(id: string): Promise<void> {
  await apiRequest(`/company-settings/categories/${id}`, { method: 'DELETE' });
}

// ─── Units mock/API ────────────────────────────────────────

const MOCK_UNITS: Unit[] = [];

async function mockListUnits(): Promise<Unit[]> {
  await new Promise((r) => setTimeout(r, 150));
  return [...MOCK_UNITS];
}

async function apiListUnits(): Promise<Unit[]> {
  const data = await apiRequest<{ units: Unit[] }>('/company-settings/units', { cacheTtlMs: 60000 });
  return data.units || [];
}

async function mockCreateUnit(name: string, abbreviation?: string, aliases?: string): Promise<Unit> {
  await new Promise((r) => setTimeout(r, 200));
  const unit: Unit = {
    id: String(Date.now()),
    companyCode: 'HFL',
    name,
    abbreviation,
    aliases,
    isActive: true,
    createdBy: String(Date.now()),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  MOCK_UNITS.push(unit);
  return unit;
}

async function apiCreateUnit(name: string, abbreviation?: string, aliases?: string): Promise<Unit> {
  return apiRequest<Unit>('/company-settings/units', {
    method: 'POST',
    body: JSON.stringify({ name, abbreviation, aliases }),
  });
}

async function mockDeleteUnit(id: string): Promise<void> {
  await new Promise((r) => setTimeout(r, 150));
  const idx = MOCK_UNITS.findIndex((u) => u.id === id);
  if (idx >= 0) MOCK_UNITS.splice(idx, 1);
}

async function apiDeleteUnit(id: string): Promise<void> {
  await apiRequest(`/company-settings/units/${id}`, { method: 'DELETE' });
}

// ─── Payment Terms ──────────────────────────────────────────────────────────

export interface PaymentTerm {
  id: string;
  companyCode: string;
  name: string;
  isActive: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

const MOCK_PAYMENT_TERMS: PaymentTerm[] = [];

async function mockListPaymentTerms(): Promise<PaymentTerm[]> {
  await new Promise((r) => setTimeout(r, 150));
  return [...MOCK_PAYMENT_TERMS];
}

async function apiListPaymentTerms(): Promise<PaymentTerm[]> {
  const data = await apiRequest<{ paymentTerms: PaymentTerm[] }>('/company-settings/payment-terms', { cacheTtlMs: 60000 });
  return data.paymentTerms || [];
}

async function mockCreatePaymentTerm(name: string): Promise<PaymentTerm> {
  await new Promise((r) => setTimeout(r, 200));
  const term: PaymentTerm = {
    id: String(Date.now()),
    companyCode: 'HFL',
    name,
    isActive: true,
    createdBy: String(Date.now()),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  MOCK_PAYMENT_TERMS.push(term);
  return term;
}

async function apiCreatePaymentTerm(name: string): Promise<PaymentTerm> {
  return apiRequest<PaymentTerm>('/company-settings/payment-terms', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

async function mockDeletePaymentTerm(id: string): Promise<void> {
  await new Promise((r) => setTimeout(r, 150));
  const idx = MOCK_PAYMENT_TERMS.findIndex((t) => t.id === id);
  if (idx >= 0) MOCK_PAYMENT_TERMS.splice(idx, 1);
}

async function apiDeletePaymentTerm(id: string): Promise<void> {
  await apiRequest(`/company-settings/payment-terms/${id}`, { method: 'DELETE' });
}

// ─── Company Payment Plans ────────────────────────────────────────────────

export interface PaymentPlan {
  id: string;
  name: string;
  milestones: Array<{ id: string; title: string; percentage: number }>;
}

async function mockListPaymentPlans(): Promise<PaymentPlan[]> {
  await new Promise((r) => setTimeout(r, 150));
  return [];
}

async function apiListPaymentPlans(): Promise<PaymentPlan[]> {
  const data = await apiRequest<{ paymentPlans: PaymentPlan[] }>('/company-settings/payment-plans', { cacheTtlMs: 0 });
  return data.paymentPlans || [];
}

async function mockCreatePaymentPlan(name: string, milestones: Array<{ title: string; percentage: number }>): Promise<PaymentPlan> {
  await new Promise((r) => setTimeout(r, 200));
  return {
    id: `plan_${Date.now()}`,
    name,
    milestones: milestones.map((m, i) => ({ id: `ms_${Date.now()}_${i}`, title: m.title, percentage: m.percentage })),
  };
}

async function apiCreatePaymentPlan(name: string, milestones: Array<{ title: string; percentage: number }>): Promise<PaymentPlan> {
  return apiRequest<PaymentPlan>('/company-settings/payment-plans', {
    method: 'POST',
    body: JSON.stringify({ name, milestones }),
  });
}

async function mockUpdatePaymentPlan(id: string, data: { name?: string; milestones?: Array<{ title: string; percentage: number }> }): Promise<PaymentPlan> {
  await new Promise((r) => setTimeout(r, 200));
  return {
    id,
    name: data.name || 'Plan',
    milestones: (data.milestones || []).map((m, i) => ({ id: `ms_${Date.now()}_${i}`, title: m.title, percentage: m.percentage })),
  };
}

async function apiUpdatePaymentPlan(id: string, data: { name?: string; milestones?: Array<{ title: string; percentage: number }> }): Promise<PaymentPlan> {
  return apiRequest<PaymentPlan>(`/company-settings/payment-plans/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

async function mockDeletePaymentPlan(id: string): Promise<void> {
  await new Promise((r) => setTimeout(r, 150));
}

async function apiDeletePaymentPlan(id: string): Promise<void> {
  await apiRequest(`/company-settings/payment-plans/${id}`, { method: 'DELETE' });
}

// ─── Email Templates ───────────────────────────────────────────────────────

export interface RequiredDocument {
  id: string;
  companyCode: string;
  name: string;
  fieldType: string;
  description?: string | null;
  acceptedFileTypes?: string;
  documentCategory: 'mandatory' | 'optional' | 'any_other';
  isActive: boolean;
  expirationAlertDays?: number;
  expirationAlertFrequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  trackIssueDate?: boolean;
  trackExpirationDate?: boolean;
  trackIssuingAuthority?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmailTemplate {
  templateKey: string;
  subject: string | null;
  bodyHtml: string;
}

async function mockListEmailTemplates(): Promise<EmailTemplate[]> {
  await new Promise((r) => setTimeout(r, 200));
  return [];
}

async function apiListEmailTemplates(): Promise<EmailTemplate[]> {
  const data = await apiRequest<{ templates: EmailTemplate[] }>('/company-settings/email-templates');
  return data.templates || [];
}

async function mockUpdateEmailTemplate(key: string, bodyHtml: string, subject?: string): Promise<EmailTemplate> {
  await new Promise((r) => setTimeout(r, 200));
  return { templateKey: key, subject: subject || null, bodyHtml };
}

async function apiUpdateEmailTemplate(key: string, bodyHtml: string, subject?: string): Promise<EmailTemplate> {
  const data = await apiRequest<{ template: EmailTemplate }>(`/company-settings/email-templates/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify({ subject, bodyHtml }),
  });
  return data.template;
}

async function mockGetEmailTemplate(key: string): Promise<EmailTemplate> {
  await new Promise((r) => setTimeout(r, 200));
  return { templateKey: key, subject: null, bodyHtml: '' };
}

async function apiGetEmailTemplate(key: string): Promise<EmailTemplate> {
  const data = await apiRequest<{ template: EmailTemplate }>(`/company-settings/email-templates/${encodeURIComponent(key)}`);
  return data.template;
}

async function mockResetEmailTemplate(key: string): Promise<EmailTemplate> {
  await new Promise((r) => setTimeout(r, 200));
  return { templateKey: key, subject: null, bodyHtml: '' };
}

async function apiResetEmailTemplate(key: string): Promise<EmailTemplate> {
  const data = await apiRequest<{ template: EmailTemplate }>(`/company-settings/email-templates/${encodeURIComponent(key)}/reset`, {
    method: 'DELETE',
  });
  return data.template;
}

// ─── Required Documents ─────────────────────────────────────────────────────

async function mockListRequiredDocuments(): Promise<RequiredDocument[]> {
  await new Promise((r) => setTimeout(r, 150));
  return [];
}

async function apiListRequiredDocuments(): Promise<RequiredDocument[]> {
  const data = await apiRequest<{ documents: RequiredDocument[] }>('/company-settings/required-documents', { cacheTtlMs: 60000 });
  return data.documents || [];
}

async function mockListRequiredDocumentsByCategory(category: 'mandatory' | 'optional' | 'any_other'): Promise<RequiredDocument[]> {
  await new Promise((r) => setTimeout(r, 150));
  return [];
}

async function apiListRequiredDocumentsByCategory(category: 'mandatory' | 'optional' | 'any_other'): Promise<RequiredDocument[]> {
  const data = await apiRequest<{ documents: RequiredDocument[] }>(`/company-settings/required-documents?category=${category}`, { cacheTtlMs: 60000 });
  return data.documents || [];
}

async function mockCreateRequiredDocument(
  name: string,
  documentCategory?: string,
  description?: string,
  acceptedFileTypes?: string,
  fieldType?: string,
  expirationAlertDays?: number,
  expirationAlertFrequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY',
  trackIssueDate?: boolean,
  trackExpirationDate?: boolean,
  trackIssuingAuthority?: boolean
): Promise<RequiredDocument> {
  await new Promise((r) => setTimeout(r, 200));
  const category = (documentCategory || 'mandatory') as 'mandatory' | 'optional' | 'any_other';
  return {
    id: String(Date.now()),
    companyCode: 'HFL',
    name,
    fieldType: fieldType || 'attachment',
    description: description || null,
    acceptedFileTypes: acceptedFileTypes || 'pdf,jpg,jpeg,png,doc,docx,xls,xlsx',
    documentCategory: category,
    isActive: true,
    expirationAlertDays: expirationAlertDays ?? 30,
    expirationAlertFrequency: expirationAlertFrequency || 'DAILY',
    trackIssueDate: trackIssueDate ?? true,
    trackExpirationDate: trackExpirationDate ?? true,
    trackIssuingAuthority: trackIssuingAuthority ?? true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

async function apiCreateRequiredDocument(
  name: string,
  documentCategory?: string,
  description?: string,
  acceptedFileTypes?: string,
  fieldType?: string,
  expirationAlertDays?: number,
  expirationAlertFrequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY',
  trackIssueDate?: boolean,
  trackExpirationDate?: boolean,
  trackIssuingAuthority?: boolean
): Promise<RequiredDocument> {
  return apiRequest<RequiredDocument>('/company-settings/required-documents', {
    method: 'POST',
    body: JSON.stringify({
      name,
      documentCategory,
      description,
      acceptedFileTypes,
      fieldType,
      expirationAlertDays,
      expirationAlertFrequency,
      trackIssueDate,
      trackExpirationDate,
      trackIssuingAuthority,
    }),
  });
}

async function mockUpdateRequiredDocument(
  id: string,
  data: {
    name?: string;
    documentCategory?: string;
    description?: string | null;
    acceptedFileTypes?: string;
    fieldType?: string;
    expirationAlertDays?: number;
    expirationAlertFrequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    trackIssueDate?: boolean;
    trackExpirationDate?: boolean;
    trackIssuingAuthority?: boolean;
  }
): Promise<RequiredDocument> {
  await new Promise((r) => setTimeout(r, 150));
  const category = (data.documentCategory || 'mandatory') as 'mandatory' | 'optional' | 'any_other';
  return {
    id,
    companyCode: 'HFL',
    name: data.name || 'Updated Document',
    fieldType: data.fieldType || 'attachment',
    description: data.description !== undefined ? data.description : null,
    acceptedFileTypes: data.acceptedFileTypes !== undefined ? data.acceptedFileTypes : 'pdf,jpg,jpeg,png,doc,docx,xls,xlsx',
    documentCategory: category,
    isActive: true,
    expirationAlertDays: data.expirationAlertDays ?? 30,
    expirationAlertFrequency: data.expirationAlertFrequency || 'DAILY',
    trackIssueDate: data.trackIssueDate ?? true,
    trackExpirationDate: data.trackExpirationDate ?? true,
    trackIssuingAuthority: data.trackIssuingAuthority ?? true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

async function apiUpdateRequiredDocument(
  id: string,
  data: {
    name?: string;
    documentCategory?: string;
    description?: string | null;
    acceptedFileTypes?: string;
    fieldType?: string;
    expirationAlertDays?: number;
    expirationAlertFrequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    trackIssueDate?: boolean;
    trackExpirationDate?: boolean;
    trackIssuingAuthority?: boolean;
  }
): Promise<RequiredDocument> {
  return apiRequest<RequiredDocument>(`/company-settings/required-documents/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

async function mockDeleteRequiredDocument(_id: string): Promise<void> {
  await new Promise((r) => setTimeout(r, 150));
}

async function apiDeleteRequiredDocument(id: string): Promise<void> {
  await apiRequest(`/company-settings/required-documents/${id}`, { method: 'DELETE' });
}

// ─── Mandatory Information Fields ────────────────────────────────────────

export interface MandatoryFieldConfig {
  gstNumberLabel: string;
  panNumberLabel: string;
  customFields: Array<{
    id: string;
    label: string;
    required: boolean;
  }>;
}

async function mockGetMandatoryFields(): Promise<MandatoryFieldConfig> {
  await new Promise((r) => setTimeout(r, 150));
  return {
    gstNumberLabel: 'VAT Number',
    panNumberLabel: 'PIN Number',
    customFields: [],
  };
}

async function apiGetMandatoryFields(): Promise<MandatoryFieldConfig> {
  const data = await apiRequest<{ fields: MandatoryFieldConfig | null }>('/company-settings/mandatory-fields');
  return data.fields || {
    gstNumberLabel: 'VAT Number',
    panNumberLabel: 'PIN Number',
    customFields: [],
  };
}

async function mockUpdateMandatoryFields(payload: MandatoryFieldConfig): Promise<MandatoryFieldConfig> {
  await new Promise((r) => setTimeout(r, 200));
  return payload;
}

async function apiUpdateMandatoryFields(payload: MandatoryFieldConfig): Promise<MandatoryFieldConfig> {
  const data = await apiRequest<{ fields: MandatoryFieldConfig }>('/company-settings/mandatory-fields', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return data.fields;
}

// ─── Form Field Configurations (Form Builder) ────────────────────

export interface FlexiFieldValidationRules {
  required?: boolean;
  // alphabetical / alphanumeric / number
  minLength?: number;
  maxLength?: number;
  // alphanumeric
  allowSpaces?: boolean;
  // number / numerical
  allowDecimal?: boolean;
  decimalPlaces?: number;
  // date
  dateRule?: 'any' | 'past' | 'future' | 'range';
  minDate?: string;
  maxDate?: string;
  // checkbox
  minSelections?: number;
  maxSelections?: number;
  // attachment
  allowedFileTypes?: string[];
  maxFileSizeMb?: number;
}

export interface FormFieldConfig {
  id?: string;
  companyCode?: string;
  formKey: string;
  fieldKey: string;
  sectionKey: string;
  sectionLabel: string;
  label: string;
  fieldType: string;
  isVisible: boolean;
  sortOrder: number;
  options?: string[];
  validationRules?: FlexiFieldValidationRules | null;
}

export interface CompanyLov {
  id: string;
  companyCode?: string;
  name: string;
  values: string[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

const MOCK_FORM_FIELDS: Record<string, FormFieldConfig[]> = {};

async function mockGetFormConfig(formKey: string): Promise<FormFieldConfig[]> {
  await new Promise((r) => setTimeout(r, 200));
  const existing = MOCK_FORM_FIELDS[formKey];
  if (existing) return [...existing];
  // Return defaults for vendor onboarding
  MOCK_FORM_FIELDS[formKey] = DEFAULT_VENDOR_FORM_FIELDS.map(f => ({ ...f, isVisible: true }));
  return [...MOCK_FORM_FIELDS[formKey]];
}

async function apiGetFormConfig(formKey: string): Promise<FormFieldConfig[]> {
  const data = await apiRequest<{ fields: FormFieldConfig[] }>(`/company-settings/form-config/${formKey}`, { cacheTtlMs: 30000 });
  return data.fields || [];
}

async function mockUpdateFormConfig(formKey: string, fields: FormFieldConfig[]): Promise<void> {
  await new Promise((r) => setTimeout(r, 200));
  MOCK_FORM_FIELDS[formKey] = fields.map(f => ({ ...f }));
}

async function apiUpdateFormConfig(formKey: string, fields: FormFieldConfig[]): Promise<void> {
  await apiRequest(`/company-settings/form-config/${formKey}`, {
    method: 'PUT',
    body: JSON.stringify({ fields }),
  });
}

async function mockSeedFormConfig(formKey: string): Promise<FormFieldConfig[]> {
  await new Promise((r) => setTimeout(r, 200));
  MOCK_FORM_FIELDS[formKey] = DEFAULT_VENDOR_FORM_FIELDS.map(f => ({ ...f, isVisible: true }));
  return [...MOCK_FORM_FIELDS[formKey]];
}

async function apiSeedFormConfig(formKey: string): Promise<FormFieldConfig[]> {
  const data = await apiRequest<{ fields: FormFieldConfig[] }>(`/company-settings/form-config/${formKey}/seed`, {
    method: 'POST',
  });
  return data.fields || [];
}

// Default vendor onboarding form fields
const DEFAULT_VENDOR_FORM_FIELDS: Array<Omit<FormFieldConfig, 'formKey'>> = [
  // Company Information
  { fieldKey: 'company_name', sectionKey: 'company_info', sectionLabel: 'Company Information', label: 'Company Name', fieldType: 'readonly', isVisible: true, sortOrder: 0 },
  { fieldKey: 'category', sectionKey: 'company_info', sectionLabel: 'Company Information', label: 'Category', fieldType: 'readonly', isVisible: true, sortOrder: 1 },
  { fieldKey: 'contact_person', sectionKey: 'company_info', sectionLabel: 'Company Information', label: 'Contact Person', fieldType: 'readonly', isVisible: true, sortOrder: 2 },
  { fieldKey: 'status', sectionKey: 'company_info', sectionLabel: 'Company Information', label: 'Status', fieldType: 'readonly', isVisible: true, sortOrder: 3 },
  { fieldKey: 'member_since', sectionKey: 'company_info', sectionLabel: 'Company Information', label: 'Member Since', fieldType: 'readonly', isVisible: true, sortOrder: 4 },
  { fieldKey: 'address', sectionKey: 'company_info', sectionLabel: 'Company Information', label: 'Address', fieldType: 'readonly', isVisible: true, sortOrder: 5 },
  { fieldKey: 'phone', sectionKey: 'company_info', sectionLabel: 'Company Information', label: 'Phone', fieldType: 'readonly', isVisible: true, sortOrder: 6 },
  { fieldKey: 'email', sectionKey: 'company_info', sectionLabel: 'Company Information', label: 'Email', fieldType: 'readonly', isVisible: true, sortOrder: 7 },
  { fieldKey: 'website', sectionKey: 'company_info', sectionLabel: 'Company Information', label: 'Website', fieldType: 'readonly', isVisible: true, sortOrder: 8 },
  // Banking
  { fieldKey: 'bank_name', sectionKey: 'banking', sectionLabel: 'Banking Details', label: 'Bank Name', fieldType: 'text', isVisible: true, sortOrder: 0 },
  { fieldKey: 'bank_branch', sectionKey: 'banking', sectionLabel: 'Banking Details', label: 'Branch', fieldType: 'text', isVisible: true, sortOrder: 1 },
  { fieldKey: 'bank_account_number', sectionKey: 'banking', sectionLabel: 'Banking Details', label: 'Account Number', fieldType: 'text', isVisible: true, sortOrder: 2 },
  { fieldKey: 'bank_ifsc_code', sectionKey: 'banking', sectionLabel: 'Banking Details', label: 'IFSC Code', fieldType: 'text', isVisible: true, sortOrder: 3 },
  // Documents
  { fieldKey: 'compliance_documents', sectionKey: 'documents', sectionLabel: 'Compliance Documents', label: 'Upload Compliance Documents', fieldType: 'file', isVisible: true, sortOrder: 0 },
  // Performance
  { fieldKey: 'quality_score', sectionKey: 'performance', sectionLabel: 'Performance Metrics', label: 'Quality Score', fieldType: 'readonly', isVisible: true, sortOrder: 0 },
  { fieldKey: 'delivery_score', sectionKey: 'performance', sectionLabel: 'Performance Metrics', label: 'Delivery Score', fieldType: 'readonly', isVisible: true, sortOrder: 1 },
  { fieldKey: 'price_score', sectionKey: 'performance', sectionLabel: 'Performance Metrics', label: 'Price Score', fieldType: 'readonly', isVisible: true, sortOrder: 2 },
  { fieldKey: 'overall_score', sectionKey: 'performance', sectionLabel: 'Performance Metrics', label: 'Overall Score', fieldType: 'readonly', isVisible: true, sortOrder: 3 },
  { fieldKey: 'win_rate', sectionKey: 'performance', sectionLabel: 'Performance Metrics', label: 'Quotation Win Rate', fieldType: 'readonly', isVisible: true, sortOrder: 4 },
  { fieldKey: 'total_quotations', sectionKey: 'performance', sectionLabel: 'Performance Metrics', label: 'Total Quotations', fieldType: 'readonly', isVisible: true, sortOrder: 5 },
  { fieldKey: 'total_orders', sectionKey: 'performance', sectionLabel: 'Performance Metrics', label: 'Total Orders', fieldType: 'readonly', isVisible: true, sortOrder: 6 },
  { fieldKey: 'delivered_orders', sectionKey: 'performance', sectionLabel: 'Performance Metrics', label: 'Delivered Orders', fieldType: 'readonly', isVisible: true, sortOrder: 7 },
];

// ─── Branding Image Upload ────────────────────────────────

export interface UploadBrandingImageResult {
  url: string;
  profile: CompanyProfile;
}

async function apiUploadBrandingImage(type: 'logo' | 'favicon', file: File): Promise<UploadBrandingImageResult> {
  const formData = new FormData();
  formData.append('image', file);

  const token = localStorage.getItem('heliflow_token');
  const res = await fetch(`${API_BASE}/company-settings/upload-branding-image/${type}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      // Do NOT set Content-Type — let browser set it with boundary for multipart
    },
    body: formData,
  });

  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json.error || json.message || 'Upload failed');
  }

  const data = json.data as { url: string; profile: CompanyProfile };
  return { url: data.url, profile: data.profile };
}

// ─── Document Templates (NDA / MNDA) ─────────────────────────────────────

export interface DocumentTemplate {
  id: string;
  companyCode: string;
  type: 'NDA' | 'MNDA' | 'ANY_OTHER';
  name: string;
  content: string;
  fileUrl?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  isActive: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  ocrText?: string | null;
  ocrStatus?: string | null;
  ocrProcessedAt?: string | null;
}

export interface DocumentTemplateInput {
  name: string;
  content: string;
  isActive?: boolean;
}

const MOCK_DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: '1', companyCode: 'HFL', type: 'NDA',
    name: 'Non-Disclosure Agreement',
    content: '<h1>NDA Template</h1><p>Default NDA content for {{companyName}} and {{vendorName}}.</p>',
    isActive: true, version: 1,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  },
  {
    id: '2', companyCode: 'HFL', type: 'MNDA',
    name: 'Mutual Non-Disclosure Agreement',
    content: '<h1>MNDA Template</h1><p>Default MNDA content for {{companyName}} and {{vendorName}}.</p>',
    isActive: true, version: 1,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  },
  {
    id: '3', companyCode: 'HFL', type: 'ANY_OTHER',
    name: 'General Agreement',
    content: '<h1>General Agreement</h1><p>This agreement is between {{companyName}} and {{vendorName}}.</p>',
    isActive: true, version: 1,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  },
];

async function mockListDocumentTemplates(): Promise<DocumentTemplate[]> {
  await new Promise(r => setTimeout(r, 200));
  return [...MOCK_DOCUMENT_TEMPLATES];
}

async function apiListDocumentTemplates(): Promise<DocumentTemplate[]> {
  const data = await apiRequest<{ templates: DocumentTemplate[] }>('/company-settings/document-templates', { cacheTtlMs: 60000 });
  return data.templates || [];
}

async function mockGetDocumentTemplate(type: 'NDA' | 'MNDA'): Promise<{ template: DocumentTemplate | null; defaultContent?: string }> {
  await new Promise(r => setTimeout(r, 150));
  const template = MOCK_DOCUMENT_TEMPLATES.find(t => t.type === type) || null;
  return {
    template,
    defaultContent: template ? undefined : (type === 'NDA'
      ? '<h1>Non-Disclosure Agreement</h1><p>This NDA is between {{companyName}} and {{vendorName}}.</p>'
      : '<h1>Mutual Non-Disclosure Agreement</h1><p>This MNDA is between {{companyName}} and {{vendorName}}.</p>'),
  };
}

async function apiGetDocumentTemplate(type: 'NDA' | 'MNDA'): Promise<{ template: DocumentTemplate | null; defaultContent?: string }> {
  return apiRequest<{ template: DocumentTemplate | null; defaultContent?: string }>(`/company-settings/document-templates/${type}`);
}

async function mockSaveDocumentTemplate(type: 'NDA' | 'MNDA', input: DocumentTemplateInput): Promise<DocumentTemplate> {
  await new Promise(r => setTimeout(r, 200));
  const idx = MOCK_DOCUMENT_TEMPLATES.findIndex(t => t.type === type);
  if (idx >= 0) {
    MOCK_DOCUMENT_TEMPLATES[idx] = {
      ...MOCK_DOCUMENT_TEMPLATES[idx],
      ...input,
      version: MOCK_DOCUMENT_TEMPLATES[idx].version + 1,
      updatedAt: new Date().toISOString(),
    };
    return MOCK_DOCUMENT_TEMPLATES[idx];
  }
  const newTemplate: DocumentTemplate = {
    id: String(Date.now()), companyCode: 'HFL', type,
    name: input.name,
    content: input.content,
    isActive: input.isActive ?? true, version: 1,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  MOCK_DOCUMENT_TEMPLATES.push(newTemplate);
  return newTemplate;
}

async function apiSaveDocumentTemplate(type: 'NDA' | 'MNDA', input: DocumentTemplateInput): Promise<DocumentTemplate> {
  const data = await apiRequest<{ template: DocumentTemplate }>(`/company-settings/document-templates/${type}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return data.template;
}

async function mockDeleteDocumentTemplate(type: 'NDA' | 'MNDA'): Promise<void> {
  await new Promise(r => setTimeout(r, 150));
  const idx = MOCK_DOCUMENT_TEMPLATES.findIndex(t => t.type === type);
  if (idx >= 0) MOCK_DOCUMENT_TEMPLATES.splice(idx, 1);
}

async function apiDeleteDocumentTemplate(type: 'NDA' | 'MNDA'): Promise<void> {
  await apiRequest(`/company-settings/document-templates/${type}`, { method: 'DELETE' });
}

// ─── New Document Template API (ID-based, supports multiple per type) ──

async function mockCreateDocumentTemplate(type: 'NDA' | 'MNDA' | 'ANY_OTHER', input: DocumentTemplateInput): Promise<DocumentTemplate> {
  await new Promise(r => setTimeout(r, 200));
  const newTemplate: DocumentTemplate = {
    id: String(Date.now()), companyCode: 'HFL', type,
    name: input.name,
    content: input.content,
    isActive: input.isActive ?? true, version: 1,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  MOCK_DOCUMENT_TEMPLATES.push(newTemplate);
  return newTemplate;
}

async function apiCreateDocumentTemplate(type: 'NDA' | 'MNDA' | 'ANY_OTHER', input: DocumentTemplateInput): Promise<DocumentTemplate> {
  const data = await apiRequest<{ template: DocumentTemplate }>('/company-settings/document-templates', {
    method: 'POST',
    body: JSON.stringify({ type, ...input }),
  });
  return data.template;
}

async function mockUpdateDocumentTemplateById(id: string, input: DocumentTemplateInput & { fileUrl?: string | null; fileName?: string | null; fileType?: string | null }): Promise<DocumentTemplate> {
  await new Promise(r => setTimeout(r, 200));
  const idx = MOCK_DOCUMENT_TEMPLATES.findIndex(t => t.id === id);
  if (idx >= 0) {
    MOCK_DOCUMENT_TEMPLATES[idx] = {
      ...MOCK_DOCUMENT_TEMPLATES[idx],
      ...input,
      version: MOCK_DOCUMENT_TEMPLATES[idx].version + 1,
      updatedAt: new Date().toISOString(),
    };
    return MOCK_DOCUMENT_TEMPLATES[idx];
  }
  throw new Error('Template not found');
}

async function apiUpdateDocumentTemplateById(id: string, input: DocumentTemplateInput & { fileUrl?: string | null; fileName?: string | null; fileType?: string | null }): Promise<DocumentTemplate> {
  const data = await apiRequest<{ template: DocumentTemplate }>(`/company-settings/document-templates/by-id/${id}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return data.template;
}

async function mockDeleteDocumentTemplateById(id: string): Promise<void> {
  await new Promise(r => setTimeout(r, 150));
  const idx = MOCK_DOCUMENT_TEMPLATES.findIndex(t => t.id === id);
  if (idx >= 0) MOCK_DOCUMENT_TEMPLATES.splice(idx, 1);
}

async function apiDeleteDocumentTemplateById(id: string): Promise<void> {
  await apiRequest(`/company-settings/document-templates/by-id/${id}`, { method: 'DELETE' });
}

// ─── Document Template File Upload ────────────────────────────

async function mockUploadDocumentTemplateFile(type: string, file: File): Promise<{ fileUrl: string; fileName: string; fileType: string }> {
  await new Promise(r => setTimeout(r, 500));
  return {
    fileUrl: URL.createObjectURL(file),
    fileName: file.name,
    fileType: file.type,
  };
}

async function apiUploadDocumentTemplateFile(type: string, file: File): Promise<{ fileUrl: string; fileName: string; fileType: string }> {
  const validationError = validateContractUploadFile(file);
  if (validationError) {
    console.warn('[DocUpload] Client-side validation failed:', validationError, { fileName: file.name, fileSize: file.size, fileType: file.type });
    throw new Error(validationError);
  }

  const formData = new FormData();
  formData.append('file', file);
  const token = localStorage.getItem('heliflow_token');
  console.log('[DocUpload] Starting upload:', { type, fileName: file.name, fileSize: file.size, fileType: file.type });

  const res = await fetch(`${API_BASE}/company-settings/document-templates/${encodeURIComponent(type)}/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  let json: any;
  try {
    json = await res.json();
  } catch {
    json = {};
  }

  if (!res.ok || !json.success) {
    const errCode = json.code || '';
    const errMsg = json.error || json.message || 'Upload failed';
    console.error('[DocUpload] Upload failed:', {
      status: res.status,
      code: errCode,
      message: errMsg,
      serverResponse: json,
      type,
      fileName: file.name,
    });
    throw new Error(errCode ? `${errMsg} (${errCode})` : errMsg);
  }

  console.log('[DocUpload] Upload successful:', { fileUrl: json.data?.fileUrl, fileName: json.data?.fileName });
  return json.data as { fileUrl: string; fileName: string; fileType: string };
}

// ─── Document Template OCR API Methods ────────────────────────

async function mockTriggerDocumentOcr(type: string): Promise<void> {
  await new Promise(r => setTimeout(r, 100));
}

async function apiTriggerDocumentOcr(type: string): Promise<void> {
  await apiRequest(`/company-settings/document-templates/${encodeURIComponent(type)}/ocr/trigger`, {
    method: 'POST',
  });
}

async function mockGetDocumentOcrStatus(type: string): Promise<{ ocrText: string | null; ocrStatus: string | null; ocrProcessedAt: string | null }> {
  await new Promise(r => setTimeout(r, 150));
  return { ocrText: null, ocrStatus: null, ocrProcessedAt: null };
}

async function apiGetDocumentOcrStatus(type: string): Promise<{ ocrText: string | null; ocrStatus: string | null; ocrProcessedAt: string | null }> {
  return apiRequest(`/company-settings/document-templates/${encodeURIComponent(type)}/ocr/status`, { cacheTtlMs: 0 });
}

async function mockSaveDocumentOcrText(type: string, ocrText: string): Promise<void> {
  await new Promise(r => setTimeout(r, 100));
}

async function apiSaveDocumentOcrText(type: string, ocrText: string): Promise<void> {
  await apiRequest(`/company-settings/document-templates/${encodeURIComponent(type)}/ocr/text`, {
    method: 'PUT',
    body: JSON.stringify({ ocrText }),
  });
}

// ─── Contract Templates (Company Settings) ──────────────────────────────────

export interface ContractTemplate {
  id: string;
  companyCode: string;
  type: string;
  name: string;
  description?: string | null;
  content: string;
  fileUrl?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  isActive: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  ocrText?: string | null;
  ocrStatus?: string | null;
  ocrProcessedAt?: string | null;
  layoutModel?: any;
}

export interface ContractTemplateInput {
  name: string;
  content: string;
  description?: string | null;
  isActive?: boolean;
  fileUrl?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  layoutModel?: any;
}

type ContractTemplateType = string;

const MOCK_CONTRACT_TEMPLATES: ContractTemplate[] = [
  { id: 'ct1', companyCode: 'HFL', type: 'PURCHASE_CONTRACT', name: 'Purchase Contract', content: '<h1>Purchase Contract</h1><p>Between {{companyName}} and {{vendorName}} dated {{currentDate}}.</p>', isActive: true, version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'ct2', companyCode: 'HFL', type: 'SERVICE_CONTRACT', name: 'Service Contract', content: '<h1>Service Contract</h1><p>Between {{companyName}} and {{vendorName}}.</p>', isActive: true, version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'ct3', companyCode: 'HFL', type: 'AMC', name: 'Annual Maintenance Contract', content: '<h1>AMC</h1><p>Annual maintenance agreement between {{companyName}} and {{vendorName}} for {{contractNumber}}.</p>', isActive: true, version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'ct4', companyCode: 'HFL', type: 'BINDING_CONTRACT', name: 'Binding Contract', content: '<h1>Binding Contract</h1><p>Binding agreement between {{companyName}} and {{vendorName}}.</p>', isActive: true, version: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  // ── Sample custom types ──
  { id: 'ct5', companyCode: 'HFL', type: 'LEASE_AGREEMENT', name: 'Lease Agreement', content: '<h1>Lease Agreement</h1><p>Lease agreement between {{companyName}} (Lessee) and {{vendorName}} (Lessor) for premises located at {{companyAddress}}.</p><p>Term: {{effectiveDate}} to {{expirationDate}}.</p>', isActive: true, version: 2, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'ct6', companyCode: 'HFL', type: 'CONSULTANCY_AGREEMENT', name: 'Consultancy Agreement', content: '<h1>Consultancy Agreement</h1><p>Consultancy services agreement between {{companyName}} and {{vendorName}}.</p><p>Scope: As defined in the attached Statement of Work (SOW).</p><p>Fees: {{awardValue}} {{currency}} as per payment terms {{paymentTerms}}.</p>', isActive: true, version: 2, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'ct7', companyCode: 'HFL', type: 'FRAMEWORK_AGREEMENT', name: 'Framework Agreement', content: '<h1>Framework Agreement</h1><p>Master framework agreement between {{companyName}} and {{vendorName}} (Vendor Code: {{vendorName}}).</p><p>This agreement sets out the general terms and conditions under which {{companyName}} may issue Purchase Orders to {{vendorName}} during the term {{effectiveDate}} to {{expirationDate}}.</p>', isActive: true, version: 2, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'ct8', companyCode: 'HFL', type: 'SOFTWARE_LICENCE', name: 'Software License Agreement', content: '<h1>Software License Agreement</h1><p>Software license agreement between {{companyName}} (Licensee) and {{vendorName}} (Licensor).</p><p>License Type: Perpetual / Subscription (as agreed).</p><p>License Fee: {{awardValue}} {{currency}}.</p><p>Support & Maintenance: {{supportPeriod}} with {{supportResponseTime}} response time.</p>', isActive: true, version: 2, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
];

async function mockListContractTemplates(): Promise<ContractTemplate[]> {
  await new Promise(r => setTimeout(r, 200));
  return [...MOCK_CONTRACT_TEMPLATES];
}

async function apiListContractTemplates(): Promise<ContractTemplate[]> {
  try {
    const data = await apiRequest<{ templates: ContractTemplate[] }>('/company-settings/contract-templates', { cacheTtlMs: 60000 });
    return data.templates || [];
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      console.warn('[CompanySettings] Auth required for contract templates — falling back to local templates');
      return mockListContractTemplates();
    }
    throw err;
  }
}

async function mockGetContractTemplate(type: ContractTemplateType): Promise<{ template: ContractTemplate | null; defaultContent?: string }> {
  await new Promise(r => setTimeout(r, 150));
  const template = MOCK_CONTRACT_TEMPLATES.find(t => t.type === type) || null;
  return {
    template,
    defaultContent: template?.content ? undefined : '<h1>Contract</h1><p>Standard contract template between {{company_name}} and {{vendor_name}}.</p>',
  };
}

async function apiGetContractTemplate(type: ContractTemplateType): Promise<{ template: ContractTemplate | null; defaultContent?: string }> {
  const data = await apiRequest<{ template: ContractTemplate | null; defaultContent?: string }>(`/company-settings/contract-templates/${type}`);
  return data;
}

async function mockSaveContractTemplate(type: ContractTemplateType, input: ContractTemplateInput): Promise<ContractTemplate> {
  await new Promise(r => setTimeout(r, 200));
  const idx = MOCK_CONTRACT_TEMPLATES.findIndex(t => t.type === type);
  if (idx >= 0) {
    MOCK_CONTRACT_TEMPLATES[idx] = {
      ...MOCK_CONTRACT_TEMPLATES[idx],
      ...input,
      version: MOCK_CONTRACT_TEMPLATES[idx].version + 1,
      updatedAt: new Date().toISOString(),
    };
    return MOCK_CONTRACT_TEMPLATES[idx];
  }
  const newTemplate: ContractTemplate = {
    id: String(Date.now()), companyCode: 'HFL', type,
    name: input.name,
    content: input.content,
    isActive: input.isActive ?? true, version: 1,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  MOCK_CONTRACT_TEMPLATES.push(newTemplate);
  return newTemplate;
}

async function apiSaveContractTemplate(type: ContractTemplateType, input: ContractTemplateInput): Promise<ContractTemplate> {
  const data = await apiRequest<{ template: ContractTemplate }>(`/company-settings/contract-templates/${type}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return data.template;
}

async function mockDeleteContractTemplate(type: ContractTemplateType): Promise<void> {
  await new Promise(r => setTimeout(r, 150));
  const idx = MOCK_CONTRACT_TEMPLATES.findIndex(t => t.type === type);
  if (idx >= 0) MOCK_CONTRACT_TEMPLATES.splice(idx, 1);
}

async function apiDeleteContractTemplate(type: ContractTemplateType): Promise<void> {
  await apiRequest(`/company-settings/contract-templates/${type}`, { method: 'DELETE' });
}

// ─── Allowed upload types ────────────────────────────────────────────
const ALLOWED_CONTRACT_UPLOAD_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/jpg',
  'image/png',
];

/** Accepted file extensions for contract template uploads — shared with the UI's file input accept attribute */
export const ALLOWED_CONTRACT_UPLOAD_EXTENSIONS = '.pdf,.doc,.docx,.jpg,.jpeg,.png';

/**
 * Validate that the file type is supported for upload.
 * Returns an error message if invalid, or null if valid.
 */
function validateContractUploadFile(file: File): string | null {
  if (!file) return 'No file selected.';

  if (file.size > 10 * 1024 * 1024) {
    return `File is too large (${(file.size / 1024 / 1024).toFixed(1)}MB). Maximum allowed is 10MB.`;
  }

  const isTypeAllowed = ALLOWED_CONTRACT_UPLOAD_TYPES.includes(file.type);
  if (!isTypeAllowed) {
    return `Unsupported file format: ${file.type || 'unknown'}. Please upload a PDF, DOC, or DOCX file.`;
  }

  return null;
}

// ─── Contract Template File Upload ──────────────────────────────────────

export interface ContractUploadResult {
  fileUrl: string;
  fileName: string;
  fileType: string;
  ocrStatus?: string | null;
  ocrText?: string | null;
  html?: string | null;
  layoutModel?: any;
  extractionId?: string | null;
}

async function apiUploadContractTemplateFile(type: string, file: File): Promise<ContractUploadResult> {
  // Client-side validation first
  const validationError = validateContractUploadFile(file);
  if (validationError) {
    console.warn('[ContractUpload] Client-side validation failed:', validationError, { fileName: file.name, fileSize: file.size, fileType: file.type });
    throw new Error(validationError);
  }

  const formData = new FormData();
  formData.append('file', file);
  const token = localStorage.getItem('heliflow_token');

  const res = await fetch(`${API_BASE}/company-settings/contract-templates/${encodeURIComponent(type)}/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      // No Content-Type — browser sets it for FormData
    },
    body: formData,
  });

  let json: any;
  try {
    json = await res.json();
  } catch {
    json = {};
  }

  if (!res.ok || !json.success) {
    const errCode = json.code || '';
    const errMsg = json.error || json.message || 'Upload failed';
    console.error('[ContractUpload] Upload failed:', {
      status: res.status,
      code: errCode,
      message: errMsg,
      serverResponse: json,
      type,
      fileName: file.name,
    });
    // Include the error code in the message so it's visible in the UI
    throw new Error(errCode ? `${errMsg} (${errCode})` : errMsg);
  }

  return json.data as ContractUploadResult;
}

async function mockUploadContractTemplateFile(type: string, file: File): Promise<ContractUploadResult> {
  await new Promise(r => setTimeout(r, 500));
  return {
    fileUrl: URL.createObjectURL(file),
    fileName: file.name,
    fileType: file.type,
  };
}

// ─── OCR API Methods ────────────────────────────────────────────

async function mockTriggerContractOcr(type: string): Promise<void> {
  await new Promise(r => setTimeout(r, 100));
}

async function apiTriggerContractOcr(type: string): Promise<void> {
  await apiRequest(`/company-settings/contract-templates/${encodeURIComponent(type)}/ocr/trigger`, {
    method: 'POST',
  });
}

async function mockGetContractOcrStatus(type: string): Promise<{ ocrText: string | null; ocrStatus: string | null; ocrProcessedAt: string | null; layoutModel?: ContractTemplate['layoutModel'] }> {
  await new Promise(r => setTimeout(r, 150));
  return { ocrText: null, ocrStatus: null, ocrProcessedAt: null };
}

async function apiGetContractOcrStatus(type: string): Promise<{ ocrText: string | null; ocrStatus: string | null; ocrProcessedAt: string | null; layoutModel?: ContractTemplate['layoutModel'] }> {
  return apiRequest(`/company-settings/contract-templates/${encodeURIComponent(type)}/ocr/status`, { cacheTtlMs: 0 });
}

async function mockSaveContractOcrText(type: string, ocrText: string): Promise<void> {
  await new Promise(r => setTimeout(r, 100));
}

async function apiSaveContractOcrText(type: string, ocrText: string): Promise<void> {
  await apiRequest(`/company-settings/contract-templates/${encodeURIComponent(type)}/ocr/text`, {
    method: 'PUT',
    body: JSON.stringify({ ocrText }),
  });
}

// ─── Item Classes & Supplier Classes Storage ───────────────────
const ITEM_CLASSES_STORAGE_KEY = 'procnex_company_item_classes';
const SUPPLIER_CLASSES_STORAGE_KEY = 'procnex_company_supplier_classes';

async function listItemClasses(includeInactive = false, companyCode?: string): Promise<ItemClass[]> {
  try {
    const cc = companyCode || getActiveCompanyCode();
    const data = await apiRequest<{ itemClasses: ItemClass[] }>(
      `/company-settings/item-classes?includeInactive=${includeInactive}`,
      {
        cacheTtlMs: 0,
        headers: cc ? { 'x-company-code': cc } : undefined,
      }
    );
    const list = data?.itemClasses || [];
    if (typeof window !== 'undefined') {
      localStorage.setItem(ITEM_CLASSES_STORAGE_KEY, JSON.stringify(list));
    }
    return list;
  } catch {
    try {
      const cc = companyCode || getActiveCompanyCode();
      const publicData = await apiRequest<{ itemClasses: ItemClass[] }>(
        `/public/item-classes?companyCode=${encodeURIComponent(cc || 'HFL')}`,
        { cacheTtlMs: 0 }
      );
      if (publicData?.itemClasses) return publicData.itemClasses;
    } catch {
      // ignore
    }
    const raw = typeof window !== 'undefined' ? localStorage.getItem(ITEM_CLASSES_STORAGE_KEY) : null;
    let list: ItemClass[] = raw ? JSON.parse(raw) : [];
    if (!list || list.length === 0) {
      list = DEFAULT_ITEM_CLASSES;
    }
    if (!includeInactive) list = list.filter((c) => c.isActive !== false);
    return list;
  }
}

async function createItemClass(data: { name: string; code?: string; description?: string; supplierClassId?: string; supplierClassName?: string }): Promise<ItemClass> {
  try {
    const res = await apiRequest<{ data?: ItemClass } | ItemClass>('/company-settings/item-classes', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    const created: ItemClass = (res as any)?.data || (res as any);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('itemClassesChanged', { detail: { itemClasses: [created] } }));
    }
    return created;
  } catch {
    const current = await listItemClasses(true);
    const newClass: ItemClass = {
      id: `ic-${Date.now()}`,
      name: data.name.trim(),
      code: data.code?.trim() || undefined,
      description: data.description?.trim() || undefined,
      supplierClassId: data.supplierClassId || undefined,
      supplierClassName: data.supplierClassName || undefined,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const updated = [...current, newClass];
    if (typeof window !== 'undefined') {
      localStorage.setItem(ITEM_CLASSES_STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('itemClassesChanged', { detail: { itemClasses: updated } }));
    }
    return newClass;
  }
}

async function updateItemClass(id: string, data: Partial<ItemClass>): Promise<ItemClass> {
  try {
    const res = await apiRequest<{ data?: ItemClass } | ItemClass>(`/company-settings/item-classes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    const updated: ItemClass = (res as any)?.data || (res as any);
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(ITEM_CLASSES_STORAGE_KEY);
        if (raw) {
          const parsed: ItemClass[] = JSON.parse(raw);
          const idx = parsed.findIndex((c) => c.id === id);
          if (idx !== -1) {
            parsed[idx] = { ...parsed[idx], ...updated };
            localStorage.setItem(ITEM_CLASSES_STORAGE_KEY, JSON.stringify(parsed));
          }
        }
      } catch {}
      window.dispatchEvent(new CustomEvent('itemClassesChanged', { detail: { itemClasses: [updated] } }));
    }
    return updated;
  } catch {
    const current = await listItemClasses(true);
    const idx = current.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Item class not found');
    current[idx] = {
      ...current[idx],
      ...data,
      updatedAt: new Date().toISOString(),
    };
    if (typeof window !== 'undefined') {
      localStorage.setItem(ITEM_CLASSES_STORAGE_KEY, JSON.stringify(current));
      window.dispatchEvent(new CustomEvent('itemClassesChanged', { detail: { itemClasses: current } }));
    }
    return current[idx];
  }
}

async function deleteItemClass(id: string): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(ITEM_CLASSES_STORAGE_KEY);
      if (raw) {
        const parsed: ItemClass[] = JSON.parse(raw);
        localStorage.setItem(ITEM_CLASSES_STORAGE_KEY, JSON.stringify(parsed.filter((c) => c.id !== id)));
      }
    } catch {}
  }
  await apiRequest(`/company-settings/item-classes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('itemClassesChanged', { detail: { deletedId: id } }));
  }
}

async function listSupplierClasses(includeInactive = false, companyCode?: string): Promise<SupplierClass[]> {
  try {
    const cc = companyCode || getActiveCompanyCode();
    const data = await apiRequest<{ supplierClasses: SupplierClass[] }>(
      `/company-settings/supplier-classes?includeInactive=${includeInactive}`,
      {
        cacheTtlMs: 0,
        headers: cc ? { 'x-company-code': cc } : undefined,
      }
    );
    const list = data?.supplierClasses || [];
    if (typeof window !== 'undefined') {
      localStorage.setItem(SUPPLIER_CLASSES_STORAGE_KEY, JSON.stringify(list));
    }
    return list;
  } catch {
    try {
      const cc = companyCode || getActiveCompanyCode();
      const publicData = await apiRequest<{ supplierClasses: SupplierClass[] }>(
        `/public/supplier-classes?companyCode=${encodeURIComponent(cc || 'HFL')}`,
        { cacheTtlMs: 0 }
      );
      if (publicData?.supplierClasses) return publicData.supplierClasses;
    } catch {
      // ignore
    }
    const raw = typeof window !== 'undefined' ? localStorage.getItem(SUPPLIER_CLASSES_STORAGE_KEY) : null;
    let list: SupplierClass[] = raw ? JSON.parse(raw) : [];
    if (!includeInactive) list = list.filter((c) => c.isActive !== false);
    return list;
  }
}

async function createSupplierClass(data: { name: string; code?: string; description?: string }): Promise<SupplierClass> {
  try {
    const res = await apiRequest<{ data?: SupplierClass } | SupplierClass>('/company-settings/supplier-classes', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    const created: SupplierClass = (res as any)?.data || (res as any);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('supplierClassesChanged', { detail: { supplierClasses: [created] } }));
    }
    return created;
  } catch {
    const current = await listSupplierClasses(true);
    const newClass: SupplierClass = {
      id: `sc-${Date.now()}`,
      name: data.name.trim(),
      code: data.code?.trim() || undefined,
      description: data.description?.trim() || undefined,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const updated = [...current, newClass];
    if (typeof window !== 'undefined') {
      localStorage.setItem(SUPPLIER_CLASSES_STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('supplierClassesChanged', { detail: { supplierClasses: updated } }));
    }
    return newClass;
  }
}

async function updateSupplierClass(id: string, data: Partial<SupplierClass>): Promise<SupplierClass> {
  try {
    const res = await apiRequest<{ data?: SupplierClass } | SupplierClass>(`/company-settings/supplier-classes/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    const updated: SupplierClass = (res as any)?.data || (res as any);
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(SUPPLIER_CLASSES_STORAGE_KEY);
        if (raw) {
          const parsed: SupplierClass[] = JSON.parse(raw);
          const idx = parsed.findIndex((c) => c.id === id);
          if (idx !== -1) {
            parsed[idx] = { ...parsed[idx], ...updated };
            localStorage.setItem(SUPPLIER_CLASSES_STORAGE_KEY, JSON.stringify(parsed));
          }
        }
      } catch {}
      window.dispatchEvent(new CustomEvent('supplierClassesChanged', { detail: { supplierClasses: [updated] } }));
    }
    return updated;
  } catch {
    const current = await listSupplierClasses(true);
    const idx = current.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Supplier class not found');
    current[idx] = {
      ...current[idx],
      ...data,
      updatedAt: new Date().toISOString(),
    };
    if (typeof window !== 'undefined') {
      localStorage.setItem(SUPPLIER_CLASSES_STORAGE_KEY, JSON.stringify(current));
      window.dispatchEvent(new CustomEvent('supplierClassesChanged', { detail: { supplierClasses: current } }));
    }
    return current[idx];
  }
}

async function deleteSupplierClass(id: string): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(SUPPLIER_CLASSES_STORAGE_KEY);
      if (raw) {
        const parsed: SupplierClass[] = JSON.parse(raw);
        localStorage.setItem(SUPPLIER_CLASSES_STORAGE_KEY, JSON.stringify(parsed.filter((c) => c.id !== id)));
      }
    } catch {}
  }
  await apiRequest(`/company-settings/supplier-classes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('supplierClassesChanged', { detail: { deletedId: id } }));
  }
}

export interface TenderLineItem {
  itemName: string;
  description?: string;
  quantity: number;
  uom: string;
  estimatedUnitPrice?: number;
}

export interface TenderEvalSubParameter {
  name: string;
  maxScore: number;
}

export interface TenderEvalParameter {
  name: string;
  weightage: number;
  subParameters: TenderEvalSubParameter[];
}

export interface TenderEvalCategory {
  name: string;
  weightage: number;
  enabled: boolean;
  parameters: TenderEvalParameter[];
}

export interface ExtractedTenderStructure {
  name: string;
  title: string;
  description: string;
  department: string;
  currency: string;
  paymentTerms: string;
  deliveryLocation: string;
  bidSecurityAmount: string;
  businessRequirements: string;
  lineItems: TenderLineItem[];
  evaluationCategories: TenderEvalCategory[];
  requiredDocuments: string[];
  extractedRawText: string;
  sourceFileName: string;
  aiUsed?: boolean;
  aiError?: string;
}

export interface CompanyTenderTemplate {
  id: string;
  companyCode: string;
  name: string;
  description?: string | null;
  title?: string | null;
  department?: string | null;
  currency?: string | null;
  paymentTerms?: string | null;
  deliveryLocation?: string | null;
  bidSecurityAmount?: string | null;
  businessRequirements?: string | null;
  notes?: string | null;
  lineItems: TenderLineItem[];
  evaluationCategories: TenderEvalCategory[];
  requiredDocuments: string[];
  sourceFileName?: string | null;
  extractedRawText?: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const companySettingsService = {
  listItemClasses,
  createItemClass,
  updateItemClass,
  deleteItemClass,
  listSupplierClasses,
  createSupplierClass,
  updateSupplierClass,
  deleteSupplierClass,
  listDepartments: USE_MOCK ? mockListDepartments : apiListDepartments,
  listCategories: USE_MOCK ? mockListCategories : apiListCategories,
  createDepartment: USE_MOCK ? mockCreateDepartment : apiCreateDepartment,
  updateDepartment: USE_MOCK ? mockUpdateDepartment : apiUpdateDepartment,
  deleteDepartment: USE_MOCK ? mockDeleteDepartment : apiDeleteDepartment,
  createCategory: USE_MOCK ? mockCreateCategory : apiCreateCategory,
  updateCategory: USE_MOCK ? mockUpdateCategory : apiUpdateCategory,
  deleteCategory: USE_MOCK ? mockDeleteCategory : apiDeleteCategory,
  listUnits: USE_MOCK ? mockListUnits : apiListUnits,
  createUnit: USE_MOCK ? mockCreateUnit : apiCreateUnit,
  deleteUnit: USE_MOCK ? mockDeleteUnit : apiDeleteUnit,
  listPositions: USE_MOCK ? mockListPositions : apiListPositions,
  createPosition: USE_MOCK ? mockCreatePosition : apiCreatePosition,
  deletePosition: USE_MOCK ? mockDeletePosition : apiDeletePosition,
  listPaymentTerms: USE_MOCK ? mockListPaymentTerms : apiListPaymentTerms,
  createPaymentTerm: USE_MOCK ? mockCreatePaymentTerm : apiCreatePaymentTerm,
  deletePaymentTerm: USE_MOCK ? mockDeletePaymentTerm : apiDeletePaymentTerm,
  listPaymentPlans: USE_MOCK ? mockListPaymentPlans : apiListPaymentPlans,
  createPaymentPlan: USE_MOCK ? mockCreatePaymentPlan : apiCreatePaymentPlan,
  updatePaymentPlan: USE_MOCK ? mockUpdatePaymentPlan : apiUpdatePaymentPlan,
  deletePaymentPlan: USE_MOCK ? mockDeletePaymentPlan : apiDeletePaymentPlan,
  getPublicCompanyProfile: apiGetPublicCompanyProfile,
  getCompanyProfile: USE_MOCK ? mockGetCompanyProfile : apiGetCompanyProfile,
  updateCompanyProfile: USE_MOCK ? mockUpdateCompanyProfile : apiUpdateCompanyProfile,
  getDefaultCurrency: USE_MOCK ? mockGetDefaultCurrency : apiGetDefaultCurrency,
  // Email Templates
  listEmailTemplates: USE_MOCK ? mockListEmailTemplates : apiListEmailTemplates,
  getEmailTemplate: USE_MOCK ? mockGetEmailTemplate : apiGetEmailTemplate,
  updateEmailTemplate: USE_MOCK ? mockUpdateEmailTemplate : apiUpdateEmailTemplate,
  resetEmailTemplate: USE_MOCK ? mockResetEmailTemplate : apiResetEmailTemplate,
  listRequiredDocuments: USE_MOCK ? mockListRequiredDocuments : apiListRequiredDocuments,
  listMandatoryDocuments: USE_MOCK
    ? () => mockListRequiredDocumentsByCategory('mandatory')
    : () => apiListRequiredDocumentsByCategory('mandatory'),
  listOptionalDocuments: USE_MOCK
    ? () => mockListRequiredDocumentsByCategory('optional')
    : () => apiListRequiredDocumentsByCategory('optional'),
  listAnyOtherDocuments: USE_MOCK
    ? () => mockListRequiredDocumentsByCategory('any_other')
    : () => apiListRequiredDocumentsByCategory('any_other'),
  createRequiredDocument: USE_MOCK ? mockCreateRequiredDocument : apiCreateRequiredDocument,
  updateRequiredDocument: USE_MOCK ? mockUpdateRequiredDocument : apiUpdateRequiredDocument,
  deleteRequiredDocument: USE_MOCK ? mockDeleteRequiredDocument : apiDeleteRequiredDocument,
  // Mandatory Information Fields
  getMandatoryFields: USE_MOCK ? mockGetMandatoryFields : apiGetMandatoryFields,
  updateMandatoryFields: USE_MOCK ? mockUpdateMandatoryFields : apiUpdateMandatoryFields,
  // Form Field Configurations (Form Builder & Flexi Fields)
  getFormConfig: USE_MOCK ? mockGetFormConfig : apiGetFormConfig,
  updateFormConfig: USE_MOCK ? mockUpdateFormConfig : apiUpdateFormConfig,
  seedFormConfig: USE_MOCK ? mockSeedFormConfig : apiSeedFormConfig,
  listFormFieldConfigs: async (formKey?: string, options?: { includeCommon?: boolean }) => {
    const params = new URLSearchParams();
    if (formKey) params.set('formKey', formKey);
    if (options?.includeCommon === false) params.set('includeCommon', 'false');
    const qs = params.toString();
    const query = qs ? `?${qs}` : '';
    // cacheTtlMs: 0 — always fetch fresh so newly added fields appear immediately
    const data = await apiRequest<{ configs: FormFieldConfig[] }>(`/form-config/form-fields${query}`, { cacheTtlMs: 0 });
    const configs = data.configs || [];
    return configs.filter((f) => f.sectionKey === 'custom_fields' || f.fieldKey.startsWith('cf_'));
  },
  createFormFieldConfig: async (payload: { formKey: string; fieldKey: string; label: string; fieldType: string; sectionKey?: string; sectionLabel?: string; sortOrder?: number; isVisible?: boolean; options?: string[]; validationRules?: FlexiFieldValidationRules | null }) => {
    const data = await apiRequest<FormFieldConfig>('/form-config/form-fields', {
      method: 'POST',
      body: JSON.stringify({
        sectionKey: 'custom_fields',
        sectionLabel: 'Custom Fields',
        sortOrder: 0,
        isVisible: true,
        ...payload,
      }),
    });
    return data;
  },
  updateFormFieldConfig: async (id: string, payload: Partial<FormFieldConfig>) => {
    const data = await apiRequest<FormFieldConfig>(`/form-config/form-fields/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return data;
  },
  deleteFormFieldConfig: async (id: string) => {
    await apiRequest(`/form-config/form-fields/${id}`, { method: 'DELETE' });
  },
  shiftFormFieldConfigs: async (payload: {
    sourceFieldIds: string[];
    targetFormKey: string;
    mode: 'copy' | 'move';
    overwriteExisting?: boolean;
  }): Promise<{
    targetFormKey: string;
    mode: 'copy' | 'move';
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    movedCount: number;
  }> => {
    return apiRequest('/form-config/form-fields/shift', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  // List of Values (LOV)
  listLovs: async (): Promise<CompanyLov[]> => {
    const data = await apiRequest<{ lovs: CompanyLov[] }>('/form-config/lovs', { cacheTtlMs: 0 });
    return data.lovs || [];
  },
  createLov: async (payload: { name: string; values: string[]; isActive?: boolean }): Promise<CompanyLov> => {
    return apiRequest<CompanyLov>('/form-config/lovs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateLov: async (id: string, payload: { name?: string; values?: string[]; isActive?: boolean }): Promise<CompanyLov> => {
    return apiRequest<CompanyLov>(`/form-config/lovs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  deleteLov: async (id: string): Promise<void> => {
    await apiRequest(`/form-config/lovs/${id}`, { method: 'DELETE' });
  },
  // Document Templates (NDA / MNDA)
  listDocumentTemplates: USE_MOCK ? mockListDocumentTemplates : apiListDocumentTemplates,
  getDocumentTemplate: USE_MOCK ? mockGetDocumentTemplate : apiGetDocumentTemplate,
  saveDocumentTemplate: USE_MOCK ? mockSaveDocumentTemplate : apiSaveDocumentTemplate,
  deleteDocumentTemplate: USE_MOCK ? mockDeleteDocumentTemplate : apiDeleteDocumentTemplate,
  createDocumentTemplate: USE_MOCK ? mockCreateDocumentTemplate : apiCreateDocumentTemplate,
  updateDocumentTemplateById: USE_MOCK ? mockUpdateDocumentTemplateById : apiUpdateDocumentTemplateById,
  deleteDocumentTemplateById: USE_MOCK ? mockDeleteDocumentTemplateById : apiDeleteDocumentTemplateById,
  uploadDocumentTemplateFile: USE_MOCK ? mockUploadDocumentTemplateFile : apiUploadDocumentTemplateFile,
  triggerDocumentOcr: USE_MOCK ? mockTriggerDocumentOcr : apiTriggerDocumentOcr,
  getDocumentOcrStatus: USE_MOCK ? mockGetDocumentOcrStatus : apiGetDocumentOcrStatus,
  saveDocumentOcrText: USE_MOCK ? mockSaveDocumentOcrText : apiSaveDocumentOcrText,
  // Tender Settings (OCR-Structured Tender Templates)
  listTenderTemplates: async (): Promise<CompanyTenderTemplate[]> => {
    const data = await apiRequest<{ templates: CompanyTenderTemplate[] }>('/company-settings/tender-templates', {
      cacheTtlMs: 0,
    });
    return data.templates || [];
  },
  extractTenderTemplateOcr: async (file: File): Promise<ExtractedTenderStructure> => {
    const formData = new FormData();
    formData.append('document', file);
    const data = await apiRequest<{ extracted: ExtractedTenderStructure }>('/company-settings/tender-templates/extract-ocr', {
      method: 'POST',
      body: formData,
    });
    return data.extracted;
  },
  createTenderTemplate: async (payload: Partial<CompanyTenderTemplate>): Promise<CompanyTenderTemplate> => {
    const data = await apiRequest<{ template: CompanyTenderTemplate }>('/company-settings/tender-templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.template;
  },
  updateTenderTemplate: async (id: string, payload: Partial<CompanyTenderTemplate>): Promise<CompanyTenderTemplate> => {
    const data = await apiRequest<{ template: CompanyTenderTemplate }>(`/company-settings/tender-templates/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return data.template;
  },
  deleteTenderTemplate: async (id: string): Promise<void> => {
    await apiRequest(`/company-settings/tender-templates/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  // Contract Templates (Company Settings)
  listContractTemplates: USE_MOCK ? mockListContractTemplates : apiListContractTemplates,
  getContractTemplate: USE_MOCK ? mockGetContractTemplate : apiGetContractTemplate,
  saveContractTemplate: USE_MOCK ? mockSaveContractTemplate : apiSaveContractTemplate,
  deleteContractTemplate: USE_MOCK ? mockDeleteContractTemplate : apiDeleteContractTemplate,
  // Contract Template File Upload
  uploadContractTemplateFile: USE_MOCK ? mockUploadContractTemplateFile : apiUploadContractTemplateFile,
  // OCR for Contract Templates
  triggerContractOcr: USE_MOCK ? mockTriggerContractOcr : apiTriggerContractOcr,
  getContractOcrStatus: USE_MOCK ? mockGetContractOcrStatus : apiGetContractOcrStatus,
  saveContractOcrText: USE_MOCK ? mockSaveContractOcrText : apiSaveContractOcrText,
  // Branding Image Upload — always uses real API (no mock)
  uploadBrandingImage: apiUploadBrandingImage,
  // Document Serialization Sequences
  listSequenceSettings: apiListSequenceSettings,
  updateSequenceSetting: apiUpdateSequenceSetting,
  generateNextSequence: apiGenerateNextSequence,
  backfillSupplierCodes: apiBackfillSupplierCodes,
  // Passcode Security & Multi-Level Repository
  getSettingsPasswordStatus: apiGetSettingsPasswordStatus,
  verifySettingsPassword: apiVerifySettingsPassword,
  updateSettingsPassword: apiUpdateSettingsPassword,
  removeSettingsPassword: apiRemoveSettingsPassword,
  listPasscodesRepository: apiListPasscodesRepository,
  upsertPasscodeRepository: apiUpsertPasscodeRepository,
  togglePasscodeRepository: apiTogglePasscodeRepository,
  deletePasscodeRepository: apiDeletePasscodeRepository,
  // Warehouses
  listWarehouses: apiListWarehouses,
  createWarehouse: apiCreateWarehouse,
  updateWarehouse: apiUpdateWarehouse,
  deleteWarehouse: apiDeleteWarehouse,
  setDefaultWarehouse: apiSetDefaultWarehouse,
  // Branches
  listBranches: apiListBranches,
  createBranch: apiCreateBranch,
  updateBranch: apiUpdateBranch,
  deleteBranch: apiDeleteBranch,
  setDefaultBranch: apiSetDefaultBranch,
  // Branch Settings Flags
  getBranchSettingsFlagSchema: apiGetBranchSettingsFlagSchema,
  getMyBranchSettingsFlags: apiGetMyBranchSettingsFlags,
  getBranchSettingsFlags: apiGetBranchSettingsFlags,
  updateBranchSettingsFlags: apiUpdateBranchSettingsFlags,
  copyBranchSettingsFlags: apiCopyBranchSettingsFlags,
  // Custom Domain & Email Verification
  registerCustomDomain: apiRegisterCustomDomain,
  verifyCustomDomain: apiVerifyCustomDomain,
  removeCustomDomain: apiRemoveCustomDomain,
  sendTestEmail: apiSendTestEmail,
};

// ─── Custom Domain & Email Verification API ───────────────────

async function apiRegisterCustomDomain(domain: string): Promise<DomainOperationResult> {
  return apiRequest<DomainOperationResult>('/company-settings/domain/register', {
    method: 'POST',
    body: JSON.stringify({ domain }),
  });
}

async function apiVerifyCustomDomain(): Promise<DomainOperationResult> {
  return apiRequest<DomainOperationResult>('/company-settings/domain/verify', {
    method: 'POST',
  });
}

async function apiRemoveCustomDomain(): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>('/company-settings/domain', {
    method: 'DELETE',
  });
}

async function apiSendTestEmail(recipientEmail: string): Promise<{ success: boolean; message: string }> {
  return apiRequest<{ success: boolean; message: string }>('/company-settings/email/send-test', {
    method: 'POST',
    body: JSON.stringify({ recipientEmail }),
  });
}

export interface SequenceSetting {
  id?: string;
  companyCode?: string;
  entityType: 'SUPPLIER_CODE' | 'PURCHASE_ORDER' | 'RFQ' | string;
  prefix: string;
  suffix?: string | null;
  nextNumber: number;
  paddingLength: number;
  resetFrequency: 'NEVER' | 'YEARLY' | 'FISCAL_YEAR' | 'MONTHLY' | string;
  periodStartDate?: string | null;
  periodEndDate?: string | null;
}

async function apiListSequenceSettings(): Promise<SequenceSetting[]> {
  const data = await apiRequest<{ settings: SequenceSetting[] }>('/company-settings/sequences');
  return data.settings || [];
}

async function apiUpdateSequenceSetting(payload: SequenceSetting): Promise<SequenceSetting> {
  const data = await apiRequest<{ setting: SequenceSetting }>('/company-settings/sequences', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return data.setting;
}

async function apiGenerateNextSequence(entityType: string): Promise<{ formattedCode: string; nextNumber: number }> {
  const data = await apiRequest<{ formattedCode: string; nextNumber: number }>(`/company-settings/sequences/next/${entityType}`, {
    method: 'POST',
  });
  return data;
}

async function apiBackfillSupplierCodes(): Promise<{ updated: number; nextCounter: number }> {
  const data = await apiRequest<{ updated: number; nextCounter: number }>('/company-settings/sequences/backfill/suppliers', {
    method: 'POST',
  });
  return data;
}

// ─── Company Settings Access Passcode & Multi-Level Repository API ───────────

export type PasscodeLevel = 'USER' | 'BRANCH' | 'ADMIN' | 'SUPER_ADMIN';

export interface SettingsPasscodeEntry {
  id: string;
  companyCode: string;
  level: PasscodeLevel;
  targetKey: string;
  targetId: string | null;
  targetLabel: string | null;
  isActive: boolean;
  updatedBy: string | null;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PasscodeBranchOption {
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
}

export interface PasscodeUserOption {
  id: string;
  fullName: string;
  email: string;
  roles: string[];
  branchId: string | null;
  branchCode: string | null;
}

export interface PasscodesRepositoryResponse {
  passcodes: SettingsPasscodeEntry[];
  branches: PasscodeBranchOption[];
  users: PasscodeUserOption[];
  callerLevel: PasscodeLevel;
  callerBranchId: string | null;
}

async function apiGetSettingsPasswordStatus(): Promise<{
  isPasswordProtected: boolean;
  applicableLevel?: PasscodeLevel | 'LEGACY' | null;
  targetLabel?: string | null;
}> {
  return apiRequest<{
    isPasswordProtected: boolean;
    applicableLevel?: PasscodeLevel | 'LEGACY' | null;
    targetLabel?: string | null;
  }>('/company-settings/access-password/status', { cacheTtlMs: 0 });
}

async function apiVerifySettingsPassword(password: string): Promise<{
  verified: boolean;
  isPasswordProtected: boolean;
  applicableLevel?: PasscodeLevel | 'LEGACY' | null;
  targetLabel?: string | null;
}> {
  return apiRequest<{
    verified: boolean;
    isPasswordProtected: boolean;
    applicableLevel?: PasscodeLevel | 'LEGACY' | null;
    targetLabel?: string | null;
  }>('/company-settings/verify-access-password', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

async function apiUpdateSettingsPassword(newPassword: string, currentPassword?: string): Promise<{ isPasswordProtected: boolean }> {
  return apiRequest<{ isPasswordProtected: boolean }>('/company-settings/access-password', {
    method: 'PUT',
    body: JSON.stringify({ newPassword, currentPassword }),
  });
}

async function apiRemoveSettingsPassword(currentPassword: string): Promise<{ isPasswordProtected: boolean }> {
  return apiRequest<{ isPasswordProtected: boolean }>('/company-settings/access-password', {
    method: 'DELETE',
    body: JSON.stringify({ currentPassword }),
  });
}

async function apiListPasscodesRepository(): Promise<PasscodesRepositoryResponse> {
  return apiRequest<PasscodesRepositoryResponse>('/company-settings/passcodes', { cacheTtlMs: 0 });
}

async function apiUpsertPasscodeRepository(payload: {
  level: PasscodeLevel;
  targetId?: string | null;
  newPasscode: string;
  currentPasscode?: string;
  isActive?: boolean;
}): Promise<SettingsPasscodeEntry> {
  return apiRequest<SettingsPasscodeEntry>('/company-settings/passcodes', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

async function apiTogglePasscodeRepository(id: string, isActive?: boolean): Promise<SettingsPasscodeEntry> {
  return apiRequest<SettingsPasscodeEntry>(`/company-settings/passcodes/${encodeURIComponent(id)}/toggle`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}

async function apiDeletePasscodeRepository(id: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(`/company-settings/passcodes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ─── Warehouse API ─────────────────────────────────────────────────────────

async function apiListWarehouses(includeInactive = false): Promise<Warehouse[]> {
  const query = includeInactive ? '?includeInactive=true' : '';
  const data = await apiRequest<{ warehouses: Warehouse[] }>(`/company-settings/warehouses${query}`, { cacheTtlMs: 30000 });
  return data.warehouses || [];
}

async function apiCreateWarehouse(payload: Partial<Warehouse>): Promise<Warehouse> {
  return apiRequest<Warehouse>('/company-settings/warehouses', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function apiUpdateWarehouse(id: string, payload: Partial<Warehouse>): Promise<Warehouse> {
  return apiRequest<Warehouse>(`/company-settings/warehouses/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

async function apiDeleteWarehouse(id: string): Promise<void> {
  await apiRequest(`/company-settings/warehouses/${id}`, { method: 'DELETE' });
}

async function apiSetDefaultWarehouse(id: string): Promise<Warehouse> {
  return apiRequest<Warehouse>(`/company-settings/warehouses/${id}/set-default`, {
    method: 'PATCH',
  });
}

// ─── Branch API ───────────────────────────────────────────────────────────

async function apiListBranches(includeInactive = false, companyCode?: string): Promise<Branch[]> {
  const params = new URLSearchParams();
  if (includeInactive) params.set('includeInactive', 'true');
  if (companyCode) params.set('companyCode', companyCode);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const data = await apiRequest<{ branches: Branch[] }>(`/company-settings/branches${qs}`, {
    cacheTtlMs: 30000,
    headers: companyCode ? { 'x-company-code': companyCode } : undefined,
  });
  return data.branches || [];
}

async function apiCreateBranch(
  payload: Partial<Branch> & { copySettingsFromBranchId?: string; settingsFlags?: Record<string, boolean> }
): Promise<Branch> {
  return apiRequest<Branch>('/company-settings/branches', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function apiUpdateBranch(id: string, payload: Partial<Branch>): Promise<Branch> {
  return apiRequest<Branch>(`/company-settings/branches/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

async function apiDeleteBranch(id: string): Promise<void> {
  await apiRequest(`/company-settings/branches/${id}`, { method: 'DELETE' });
}

async function apiSetDefaultBranch(id: string): Promise<Branch> {
  return apiRequest<Branch>(`/company-settings/branches/${id}/set-default`, {
    method: 'PATCH',
  });
}

// ─── Branch Settings Flags API ────────────────────────────────────────────

export interface BranchSettingsFlagsResponse {
  branchId: string | null;
  branchCode?: string;
  branchName?: string;
  flags: Record<string, boolean>;
  copiedFromBranchId?: string | null;
  flagsUpdatedAt?: string | null;
  isSuperAdmin?: boolean;
  isBranchAdmin?: boolean;
}

async function apiGetBranchSettingsFlagSchema(): Promise<{
  defs: any[];
  defaults: Record<string, boolean>;
  recommended: Record<string, boolean>;
}> {
  return apiRequest('/company-settings/branch-flags/schema', { cacheTtlMs: 300000 });
}

async function apiGetMyBranchSettingsFlags(): Promise<BranchSettingsFlagsResponse> {
  return apiRequest<BranchSettingsFlagsResponse>('/company-settings/branch-flags/my', {
    cacheTtlMs: 15000,
  });
}

async function apiGetBranchSettingsFlags(branchId: string): Promise<BranchSettingsFlagsResponse> {
  return apiRequest<BranchSettingsFlagsResponse>(`/company-settings/branch-flags/${branchId}`);
}

async function apiUpdateBranchSettingsFlags(
  branchId: string,
  flags: Record<string, boolean>
): Promise<BranchSettingsFlagsResponse> {
  return apiRequest<BranchSettingsFlagsResponse>(`/company-settings/branch-flags/${branchId}`, {
    method: 'PUT',
    body: JSON.stringify({ flags }),
  });
}

async function apiCopyBranchSettingsFlags(
  targetBranchId: string,
  sourceBranchId: string
): Promise<BranchSettingsFlagsResponse> {
  return apiRequest<BranchSettingsFlagsResponse>(
    `/company-settings/branch-flags/${targetBranchId}/copy-from/${sourceBranchId}`,
    { method: 'POST' }
  );
}

