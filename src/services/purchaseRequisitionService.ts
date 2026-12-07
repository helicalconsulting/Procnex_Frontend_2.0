import { USE_MOCK } from '../config/mock';
import { apiRequest } from '../api/client';
import type { FlexiFieldEntry } from '../components/shared/DataEntryFlexiFields';

// ─── Types ──────────────────────────────────────────────────

export interface PurchaseRequisitionItem {
  id?: string;
  itemNo: number;
  itemCode?: string;
  itemName?: string;
  description: string;
  showDescription?: boolean;
  quantity: number;
  unit: string;
  unitPrice: number;
  taxPercent: number;
  discount: number;
  total: number;
}

export interface PurchaseRequisition {
  id?: string;
  prNumber?: string;
  rfqId?: string;
  poNumber?: string;
  requisitionType?: 'SINGLE' | 'MULTI';
  department?: string;
  departmentId?: string;
  description?: string;
  justification?: string;
  requesterId?: string;
  requesterName?: string;
  requesterEmail?: string;
  priority?: 'LOW' | 'MODERATE' | 'URGENT' | 'MEDIUM' | 'HIGH' | string;
  submittedToUserId?: string;
  submittedToName?: string;
  submittedToEmail?: string;
  conversionStatus?: 'PENDING' | 'CONVERTED_TO_PO' | 'CONVERTED_TO_RFQ' | 'REJECTED';
  convertedToPoId?: string;
  convertedToRfqId?: string;
  status: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'SENT_TO_VENDOR' | 'PO_CREATED' | 'IN_RFQ' | string;

  // Company Details
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  companyWebsite: string;

  // Vendor Details
  vendorName: string;
  vendorAddress: string;
  vendorContactPerson: string;
  vendorPhone: string;
  vendorEmail: string;
  vendorGstVat: string;

  // Ship To
  shipToCompany: string;
  shipToWarehouse: string;
  shipToAddress: string;
  shipToContact: string;
  shipToPhone: string;

  // PO Details
  poDate: string;
  currency: string;
  requisitioner: string;
  shipVia: string;
  fob: string;
  paymentTerms: string;
  deliveryDate: string;
  shippingTerms: string;
  vendorFulfillmentAllowed?: 'DISPATCH_AND_INVOICE' | 'DISPATCH_ONLY' | 'INVOICE_ONLY';
  branchId?: string;
  branchCode?: string;
  branchName?: string;
  branch?: any;

  // Items
  items: PurchaseRequisitionItem[];

  // Charges
  shippingCharges: number;
  otherCharges: number;

  // Notes
  internalNotes: string;
  specialInstructions: string;

  // Calculated
  subtotal: number;
  taxTotal: number;
  discountTotal: number;
  grandTotal: number;
  flexiFields?: FlexiFieldEntry[] | null;

  // Meta
  createdAt?: string;
  updatedAt?: string;
}

// ─── Mock Data ──────────────────────────────────────────────

function generateMockPR(rfqId: string): PurchaseRequisition {
  return {
    id: `mock-pr-${Date.now()}`,
    rfqId,
    poNumber: `PR-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`,
    status: 'DRAFT',

    companyName: 'Procnex',
    companyAddress: '123 Business Park, Sector 62, Noida, UP 201301',
    companyPhone: '+91-120-4567890',
    companyEmail: 'procurement@procnex.com',
    companyWebsite: 'www.procnex.com',

    vendorName: 'Fabricast Limited',
    vendorAddress: '456 Industrial Area, Chennai, TN 600001',
    vendorContactPerson: 'Rajesh Kumar',
    vendorPhone: '+91-44-2345678',
    vendorEmail: 'info@fabricast.com',
    vendorGstVat: 'GST-33ABCDE1234F1Z5',

    shipToCompany: 'Procnex',
    shipToWarehouse: 'Warehouse A - Noida',
    shipToAddress: '123 Business Park, Sector 62, Noida, UP 201301',
    shipToContact: 'Warehouse Manager',
    shipToPhone: '+91-120-4567891',

    poDate: new Date().toISOString().slice(0, 10),
    currency: (typeof window !== 'undefined' && localStorage.getItem('company_default_currency')) || 'KES',
    requisitioner: 'Procurement Manager',
    shipVia: 'Surface',
    fob: 'Destination',
    paymentTerms: 'Net 30',
    deliveryDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
    shippingTerms: 'FOB Destination',
    vendorFulfillmentAllowed: 'DISPATCH_AND_INVOICE',

    items: [
      { itemNo: 1, description: 'Industrial Bearing Assembly - Type A', quantity: 50, unit: 'Pcs', unitPrice: 1250, taxPercent: 18, discount: 0, total: 73750 },
      { itemNo: 2, description: 'Hydraulic Pump Unit - HP-200', quantity: 10, unit: 'Pcs', unitPrice: 8500, taxPercent: 18, discount: 5, total: 96050 },
      { itemNo: 3, description: 'Steel Reinforcement Bars - 16mm', quantity: 500, unit: 'Kg', unitPrice: 85, taxPercent: 18, discount: 0, total: 50150 },
    ],

    shippingCharges: 5000,
    otherCharges: 2500,

    internalNotes: 'Priority delivery required for Production Line A.',
    specialInstructions: 'Inspect all items upon arrival. Submit GRN within 24 hours.',

    subtotal: 219950,
    taxTotal: 39591,
    discountTotal: 4250,
    grandTotal: 262791,

    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

// ─── Mock API ───────────────────────────────────────────────

async function mockGetByRfqId(rfqId: string): Promise<PurchaseRequisition | null> {
  await new Promise(r => setTimeout(r, 600));
  // Return null on first fetch (no existing PR), caller creates new from RFQ data
  return null;
}

async function mockSave(data: PurchaseRequisition): Promise<PurchaseRequisition> {
  await new Promise(r => setTimeout(r, 400));
  return { ...data, id: data.id || `mock-pr-${Date.now()}`, updatedAt: new Date().toISOString() };
}

async function mockList(): Promise<PurchaseRequisition[]> {
  await new Promise(r => setTimeout(r, 300));
  return [
    generateMockPR('rfq-1'),
    generateMockPR('rfq-2'),
  ];
}

async function mockGetById(id: string): Promise<PurchaseRequisition> {
  await new Promise(r => setTimeout(r, 300));
  return generateMockPR('rfq-mock');
}

async function mockSendToVendor(id: string): Promise<{ success: boolean }> {
  await new Promise(r => setTimeout(r, 500));
  return { success: true };
}

// ─── API Functions ──────────────────────────────────────────

async function apiGetByRfqId(rfqId: string): Promise<PurchaseRequisition | null> {
  try {
    const data = await apiRequest<{ purchaseRequisition: PurchaseRequisition | null }>(
      `/purchase-requisitions/rfq/${rfqId}`
    );
    return data.purchaseRequisition;
  } catch {
    return null;
  }
}

async function apiSave(data: PurchaseRequisition): Promise<PurchaseRequisition> {
  return apiRequest<PurchaseRequisition>('/purchase-requisitions', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

async function apiList(params?: Record<string, string>): Promise<PurchaseRequisition[]> {
  const query = params ? `?${new URLSearchParams(params).toString()}` : '';
  const data = await apiRequest<{ purchaseRequisitions: PurchaseRequisition[] }>(`/purchase-requisitions${query}`);
  return data.purchaseRequisitions || [];
}

async function apiCreateRequisition(data: any): Promise<{ purchaseRequisition: PurchaseRequisition }> {
  return apiRequest<{ purchaseRequisition: PurchaseRequisition }>('/purchase-requisitions/new', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

async function apiConvertToDirectPO(payload: {
  requisitionIds: string[];
  vendorId?: string;
  vendorName?: string;
  notes?: string;
}): Promise<any> {
  return apiRequest<any>('/purchase-requisitions/convert-to-po', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function apiConvertToRFQ(payload: {
  requisitionIds: string[];
  title?: string;
  closingDate?: string;
  currency?: string;
  department?: string;
  description?: string;
}): Promise<any> {
  return apiRequest<any>('/purchase-requisitions/convert-to-rfq', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

async function apiGetById(id: string): Promise<PurchaseRequisition> {
  return apiRequest<PurchaseRequisition>(`/purchase-requisitions/${id}`);
}

async function apiSendToVendor(id: string): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>(`/purchase-requisitions/${id}/send`, { method: 'POST' });
}

async function mockDelete(id: string): Promise<{ success: boolean }> {
  await new Promise(r => setTimeout(r, 300));
  return { success: true };
}

async function apiDelete(id: string): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>(`/purchase-requisitions/${id}`, { method: 'DELETE' });
}

// ─── Service Export ─────────────────────────────────────────

export const purchaseRequisitionService = {
  getByRfqId: USE_MOCK ? mockGetByRfqId : apiGetByRfqId,
  save: USE_MOCK ? mockSave : apiSave,
  createRequisition: apiCreateRequisition,
  convertToDirectPO: apiConvertToDirectPO,
  convertToRFQ: apiConvertToRFQ,
  list: USE_MOCK ? mockList : apiList,
  getById: USE_MOCK ? mockGetById : apiGetById,
  sendToVendor: USE_MOCK ? mockSendToVendor : apiSendToVendor,
  delete: USE_MOCK ? mockDelete : apiDelete,
};
