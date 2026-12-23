import { companySettingsService } from './companySettingsService';
import { USE_MOCK } from '../config/mock';
import { apiRequest, API_BASE } from '../api/client';
import { authService } from './authService';
import { MOCK_RFQS, MOCK_QUOTATIONS } from '../api/mappers';
import { VENDOR_ORDERS_MOCK, VENDOR_INVOICES_MOCK, type VendorOrderMock, type VendorInvoiceMock } from '../mocks/vendorPortal.mock';
import type { RFQ } from '../types';

export interface VendorNotification {
  id: string;
  type: string;
  title: string;
  message: string | null;
  metadata?: { rfqId?: string; rfqNumber?: string } | null;
  isRead: boolean;
  createdAt: string;
}

export interface SubmitQuotationPayload {
  totalPrice: number;
  leadTimeDays?: number;
  paymentTerms?: string;
  paymentPlanId?: string;
  currency?: string;
  vendorQuotationNumber?: string;
  items: Array<{
    rfqItemId: string;
    unitPrice: number;
    totalPrice: number;
  }>;
  // Simple RFQ custom field values (fieldId → value)
  customFieldValues?: Record<string, string | number>;
  // Bid Security fields (vendor fills)
  bidSecurityValueType?: string;
  bidSecurityValue?: number;
  bidSecurityCurrency?: string;
  bidSecurityValidityValue?: number;
  bidSecurityValidityUnit?: string;
  bidSecurityIssueDate?: string;
  bidSecurityExpiryDate?: string;
  bidSecurityBondNumber?: string;
  bidSecurityIssuer?: string;
  // Bid Bond fields (vendor fills)
  bidBondNumber?: string;
  bidBondIssuer?: string;
  bidBondAmount?: number;
  bidBondCurrency?: string;
  bidBondIssueDate?: string;
  bidBondExpiryDate?: string;
  bidBondValidityValue?: number;
  bidBondValidityUnit?: string;
}

export interface PaymentPlanMilestone {
  id: string;
  paymentPlanId: string;
  title: string;
  percentage: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentPlan {
  id: string;
  vendorId: string;
  name: string;
  milestones: PaymentPlanMilestone[];
  createdAt: string;
  updatedAt: string;
}

type VendorRequestOptions = RequestInit & {
  cacheTtlMs?: number;
  timeoutMs?: number;
};

async function vendorFetch<T>(path: string, options?: VendorRequestOptions): Promise<T> {
  return apiRequest<T>(`/vendors${path}`, options);
}

async function mockVendorRfqs(): Promise<RFQ[]> {
  return MOCK_RFQS.filter((r) => r.status === 'SENT' || r.status === 'IN_PROGRESS');
}

type VendorRfqApiRow = RFQ & {
  inviteStatus?: string;
  hasSubmittedQuotation?: boolean;
};

async function apiVendorRfqs(): Promise<VendorRfqApiRow[]> {
  const data = await vendorFetch<{ rfqs: VendorRfqApiRow[] }>('/rfqs');
  return data.rfqs || [];
}

async function mockVendorQuotations(): Promise<VendorQuotationRow[]> {
  return MOCK_QUOTATIONS.map((q) => ({
    id: q.id,
    rfqId: q.rfqId,
    totalPrice: q.totalPrice,
    currency: q.currency,
    leadTimeDays: q.leadTimeDays ?? null,
    paymentTerms: q.paymentTerms ?? null,
    score: q.score ?? null,
    status: q.status,
    submittedAt: q.submittedAt,
    versionNumber: q.versionNumber,
    qNo: q.qNo,
    vendorQuotationNumber: q.vendorQuotationNumber,
    returnReason: q.returnReason,
    returnComment: q.returnComment || q.returnReason,
    bidSecurityValueType: q.bidSecurityValueType,
    bidSecurityValue: q.bidSecurityValue,
    bidSecurityCurrency: q.bidSecurityCurrency,
    bidSecurityValidityValue: q.bidSecurityValidityValue,
    bidSecurityValidityUnit: q.bidSecurityValidityUnit,
    bidSecurityBondNumber: q.bidSecurityBondNumber || (!q.bidBondRequired ? q.bidBondNumber : undefined),
    bidSecurityIssuer: q.bidSecurityIssuer || (!q.bidBondRequired ? q.bidBondIssuer : undefined),
    bidBondNumber: q.bidBondNumber || (!q.bidSecurityRequired ? q.bidSecurityBondNumber : undefined),
    bidBondIssuer: q.bidBondIssuer || (!q.bidSecurityRequired ? q.bidSecurityIssuer : undefined),
    bidBondAmount: q.bidBondAmount ?? (!q.bidSecurityRequired ? q.bidSecurityValue : undefined),
    bidBondValidityValue: q.bidBondValidityValue ?? (!q.bidSecurityRequired ? q.bidSecurityValidityValue : undefined),
    bidBondValidityUnit: q.bidBondValidityUnit ?? (!q.bidSecurityRequired ? q.bidSecurityValidityUnit : undefined),
    customFieldValues: q.customFieldValues ?? null,
    evalParamValues: q.evalParamValues ?? null,
    rfq: {
      id: q.rfqId,
      rfqNumber: `RFQ-${q.rfqId}`,
      title: `RFQ ${q.rfqId}`,
      status: 'SENT',
    },
    items: (q.items || []).map((i) => ({
      id: i.id,
      rfqItemId: i.rfqItemId,
      itemName: `Item ${i.rfqItemId}`,
      quantity: 1,
      unit: 'Pcs',
      unitPrice: i.unitPrice,
      totalPrice: i.totalPrice,
    })),
  }));
}

export interface VendorQuotationRow {
  id: string;
  rfqId: string;
  totalPrice: number;
  currency?: string;
  leadTimeDays: number | null;
  paymentTerms: string | null;
  paymentPlanSnapshot?: Array<{ title: string; percentage: number }> | null;
  customFieldValues?: Record<string, string | number> | null;
  evalParamValues?: Record<string, string> | null;
  score: number | null;
  status: string;
  submittedAt: string;
  versionNumber?: number;
  qNo?: string;
  vendorQuotationNumber?: string;
  returnReason?: string | null;
  returnComment?: string | null;
  bidSecurityValueType?: string;
  bidSecurityValue?: number;
  bidSecurityCurrency?: string;
  bidSecurityValidityValue?: number;
  bidSecurityValidityUnit?: string;
  bidSecurityBondNumber?: string;
  bidSecurityIssuer?: string;
  bidBondNumber?: string;
  bidBondIssuer?: string;
  bidBondAmount?: number;
  bidBondValidityValue?: number;
  bidBondValidityUnit?: string;
  selectedItemIds?: string[] | null;
  rfq: { id: string; rfqNumber: string; title: string; status: string; closingDate?: string | null };
  items: Array<{
    id: string;
    rfqItemId: string;
    itemName: string;
    description?: string | null;
    quantity: number;
    unit: string;
    unitPrice: number;
    totalPrice: number;
  }>;
  attachments?: Array<{
    id: string;
    originalName: string;
    publicUrl: string;
    mimeType: string;
    fileSize: number;
    uploadedAt: string;
  }>;
}

async function apiVendorQuotations(): Promise<VendorQuotationRow[]> {
  const data = await vendorFetch<{ quotations: VendorQuotationRow[] }>('/quotations');
  return data.quotations || [];
}

async function mockNotifications(): Promise<{ notifications: VendorNotification[]; unreadCount: number }> {
  return { notifications: [], unreadCount: 0 };
}

async function apiNotifications(): Promise<{ notifications: VendorNotification[]; unreadCount: number }> {
  return vendorFetch<{ notifications: VendorNotification[]; unreadCount: number }>('/notifications?limit=50');
}

async function apiMarkNotificationRead(id: string): Promise<void> {
  await vendorFetch(`/notifications/${id}/read`, { method: 'PUT' });
}

async function apiMarkAllNotificationsRead(): Promise<void> {
  await vendorFetch('/notifications/read-all', { method: 'PUT' });
}

async function apiDeleteAllNotifications(): Promise<void> {
  await vendorFetch('/notifications', { method: 'DELETE' });
}  async function apiSubmitQuotation(rfqId: string, payload: SubmitQuotationPayload, attachments?: File[], bidBondDocument?: File): Promise<{ id: string } | void> {
  const token = authService.getToken();
  const TIMEOUT_MS = 120_000; // 2 minutes — file uploads + backend processing can be slow

  // Determine if we need FormData (attachments or bid bond document)
  const hasFiles = (attachments && attachments.length > 0) || !!bidBondDocument;

  if (hasFiles) {
    const formData = new FormData();
    formData.append('totalPrice', String(payload.totalPrice));
    if (payload.leadTimeDays) formData.append('leadTimeDays', String(payload.leadTimeDays));
    if (payload.paymentTerms) formData.append('paymentTerms', payload.paymentTerms);
    if (payload.paymentPlanId) formData.append('paymentPlanId', payload.paymentPlanId);
    if (payload.currency) formData.append('currency', payload.currency);
    formData.append('items', JSON.stringify(payload.items));
    if (payload.customFieldValues) {
      formData.append('customFieldValues', JSON.stringify(payload.customFieldValues));
    }
    if (payload.vendorQuotationNumber) formData.append('vendorQuotationNumber', payload.vendorQuotationNumber);
    // Bid Security fields
    if (payload.bidSecurityValueType) formData.append('bidSecurityValueType', payload.bidSecurityValueType);
    if (payload.bidSecurityValue) formData.append('bidSecurityValue', String(payload.bidSecurityValue));
    if (payload.bidSecurityCurrency) formData.append('bidSecurityCurrency', payload.bidSecurityCurrency);
    if (payload.bidSecurityValidityValue) formData.append('bidSecurityValidityValue', String(payload.bidSecurityValidityValue));
    if (payload.bidSecurityValidityUnit) formData.append('bidSecurityValidityUnit', payload.bidSecurityValidityUnit);
    if (payload.bidSecurityIssueDate) formData.append('bidSecurityIssueDate', payload.bidSecurityIssueDate);
    if (payload.bidSecurityExpiryDate) formData.append('bidSecurityExpiryDate', payload.bidSecurityExpiryDate);
    if (payload.bidSecurityBondNumber) formData.append('bidSecurityBondNumber', payload.bidSecurityBondNumber);
    if (payload.bidSecurityIssuer) formData.append('bidSecurityIssuer', payload.bidSecurityIssuer);
    // Bid Bond fields
    if (payload.bidBondNumber) formData.append('bidBondNumber', payload.bidBondNumber);
    if (payload.bidBondIssuer) formData.append('bidBondIssuer', payload.bidBondIssuer);
    if (payload.bidBondAmount) formData.append('bidBondAmount', String(payload.bidBondAmount));
    if (payload.bidBondCurrency) formData.append('bidBondCurrency', payload.bidBondCurrency);
    if (payload.bidBondIssueDate) formData.append('bidBondIssueDate', payload.bidBondIssueDate);
    if (payload.bidBondExpiryDate) formData.append('bidBondExpiryDate', payload.bidBondExpiryDate);
    if (payload.bidBondValidityValue) formData.append('bidBondValidityValue', String(payload.bidBondValidityValue));
    if (payload.bidBondValidityUnit) formData.append('bidBondValidityUnit', payload.bidBondValidityUnit);
    if (attachments) {
      attachments.forEach(file => formData.append('attachments', file));
    }
    if (bidBondDocument) {
      formData.append('bidBondDocument', bidBondDocument);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${API_BASE}/vendors/rfqs/${rfqId}/quotations`, {
        method: 'POST',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: formData,
        signal: controller.signal,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string; message?: string }).error || (err as { message?: string }).message || 'Failed to submit quotation');
      }
      const json = await res.json();
      return json.data || json;
    } catch (fetchErr) {
      if (fetchErr instanceof DOMException && fetchErr.name === 'AbortError') {
        throw new Error('Quotation submission timed out. The quotation may have been saved — please check your quotations list and refresh.');
      }
      throw fetchErr;
    } finally {
      clearTimeout(timer);
    }
  } else {
    return await vendorFetch<{ id: string }>(`/rfqs/${rfqId}/quotations`, {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: TIMEOUT_MS,
    });
  }
}

async function mockSubmitQuotation(rfqId: string, payload: SubmitQuotationPayload): Promise<{ id: string } | void> {
  await new Promise((r) => setTimeout(r, 300));
  const newId = `q-${Date.now()}`;
  const matchedRfq = MOCK_RFQS.find((r: any) => String(r.id) === String(rfqId) || r.rfqNumber === rfqId);
  const rfqNum = matchedRfq?.rfqNumber || (rfqId.startsWith('RFQ-') ? rfqId : `RFQ-${rfqId}`);

  MOCK_QUOTATIONS.push({
    id: newId,
    rfqId,
    vendorId: '1',
    totalPrice: payload.totalPrice,
    leadTimeDays: payload.leadTimeDays || 30,
    paymentTerms: payload.paymentTerms || 'Net 30',
    score: 4.5,
    status: 'SUBMITTED',
    submittedAt: new Date().toISOString(),
    vendor: MOCK_VENDORS[0],
    rfq: matchedRfq || { id: rfqId, rfqNumber: rfqNum, title: rfqNum },
    items: payload.items.map((it, idx) => ({
      id: `item-${idx + 1}`,
      quotationId: newId,
      rfqItemId: it.rfqItemId,
      unitPrice: it.unitPrice,
      totalPrice: it.unitPrice * (it.quantity || 1),
      notes: it.notes || '',
    })),
    versionNumber: 1,
    qNo: 'Q1',
    vendorQuotationNumber: payload.vendorQuotationNumber || `ACM-QT-${Date.now().toString().slice(-4)}`,
    isLatestVersion: true,
  });
  return { id: newId };
}

async function mockResubmitQuotation(rfqId: string, payload: SubmitQuotationPayload): Promise<{ id: string } | void> {
  await new Promise((r) => setTimeout(r, 300));
  const cleanId = String(rfqId).toLowerCase().trim().replace(/^rfq-?/i, '');
  const existing = MOCK_QUOTATIONS.filter(q => {
    const qRfqId = String(q.rfqId || (q as any).rfq?.id || '').toLowerCase().trim().replace(/^rfq-?/i, '');
    const qRfqNum = String((q as any).rfqNumber || (q as any).rfq?.rfqNumber || '').toLowerCase().trim().replace(/^rfq-?/i, '');
    return qRfqId === cleanId || qRfqNum === cleanId || (qRfqId && cleanId.includes(qRfqId)) || (qRfqNum && cleanId.includes(qRfqNum));
  });
  const maxVersion = existing.reduce((max, q) => Math.max(max, q.versionNumber || 1), 1);
  const newVersion = maxVersion + 1;
  const newId = `q-${rfqId}-v${newVersion}`;

  const matchedRfq = MOCK_RFQS.find((r: any) => String(r.id) === String(rfqId) || r.rfqNumber === rfqId);
  const rfqNum = matchedRfq?.rfqNumber || (rfqId.startsWith('RFQ-') ? rfqId : `RFQ-${rfqId}`);

  // Create historical snapshot array of all past versions
  const prevQuote = existing.length > 0 ? existing[existing.length - 1] : null;
  const prevHistory = prevQuote && Array.isArray((prevQuote as any).versionHistory) ? [...(prevQuote as any).versionHistory] : [];

  if (prevQuote) {
    const oldSnapshot = {
      id: `${prevQuote.id}-v${prevQuote.versionNumber || (prevHistory.length + 1)}`,
      versionNumber: prevQuote.versionNumber || (prevHistory.length + 1),
      qNo: `Q${prevQuote.versionNumber || (prevHistory.length + 1)}`,
      totalPrice: prevQuote.totalPrice,
      totalPriceNum: typeof prevQuote.totalPrice === 'number' ? prevQuote.totalPrice : ((prevQuote as any).totalPriceNum ?? (Number(prevQuote.totalPrice) || 0)),
      currency: prevQuote.currency,
      leadTimeDays: prevQuote.leadTimeDays,
      paymentTerms: prevQuote.paymentTerms,
      items: prevQuote.items ? JSON.parse(JSON.stringify(prevQuote.items)) : [],
      customFieldValues: prevQuote.customFieldValues ? JSON.parse(JSON.stringify(prevQuote.customFieldValues)) : null,
      evalParamValues: prevQuote.evalParamValues ? JSON.parse(JSON.stringify(prevQuote.evalParamValues)) : null,
      submittedAt: prevQuote.submittedAt || new Date().toISOString(),
      status: 'RETURNED',
      returnReason: prevQuote.returnReason || 'Quotation returned for revision by procurement team.',
      returnComment: prevQuote.returnComment || prevQuote.returnReason,
    };
    prevHistory.push(oldSnapshot);
  }

  existing.forEach(q => {
    q.isLatestVersion = false;
    (q as any).versionHistory = prevHistory;
  });

  const newQuotation: Quotation & { versionHistory?: any[] } = {
    id: newId,
    rfqId,
    vendorId: '1',
    totalPrice: payload.totalPrice,
    leadTimeDays: payload.leadTimeDays || 30,
    paymentTerms: payload.paymentTerms || 'Net 30',
    score: 4.5,
    status: 'SUBMITTED',
    submittedAt: new Date().toISOString(),
    vendor: MOCK_VENDORS[0],
    rfq: matchedRfq || { id: rfqId, rfqNumber: rfqNum, title: rfqNum },
    items: payload.items.map((it, idx) => ({
      id: `item-${idx + 1}`,
      quotationId: newId,
      rfqItemId: it.rfqItemId,
      unitPrice: it.unitPrice,
      totalPrice: it.unitPrice * (it.quantity || 1),
      notes: it.notes || '',
    })),
    versionNumber: newVersion,
    qNo: `Q${newVersion}`,
    vendorQuotationNumber: payload.vendorQuotationNumber || `ACM-QT-V${newVersion}`,
    isLatestVersion: true,
    versionHistory: prevHistory,
  };

  MOCK_QUOTATIONS.push(newQuotation);
  return { id: newId };
}

async function apiResubmitQuotation(rfqId: string, payload: SubmitQuotationPayload, bidBondDocument?: File): Promise<{ id: string } | void> {
  const token = authService.getToken();
  const TIMEOUT_MS = 120_000;

  if (bidBondDocument) {
    const formData = new FormData();
    formData.append('totalPrice', String(payload.totalPrice));
    if (payload.leadTimeDays) formData.append('leadTimeDays', String(payload.leadTimeDays));
    if (payload.paymentTerms) formData.append('paymentTerms', payload.paymentTerms);
    if (payload.paymentPlanId) formData.append('paymentPlanId', payload.paymentPlanId);
    if (payload.currency) formData.append('currency', payload.currency);
    formData.append('items', JSON.stringify(payload.items));
    if (payload.customFieldValues) {
      formData.append('customFieldValues', JSON.stringify(payload.customFieldValues));
    }
    if (payload.vendorQuotationNumber) formData.append('vendorQuotationNumber', payload.vendorQuotationNumber);
    // Bid Security fields
    if (payload.bidSecurityValueType) formData.append('bidSecurityValueType', payload.bidSecurityValueType);
    if (payload.bidSecurityValue) formData.append('bidSecurityValue', String(payload.bidSecurityValue));
    if (payload.bidSecurityCurrency) formData.append('bidSecurityCurrency', payload.bidSecurityCurrency);
    if (payload.bidSecurityValidityValue) formData.append('bidSecurityValidityValue', String(payload.bidSecurityValidityValue));
    if (payload.bidSecurityValidityUnit) formData.append('bidSecurityValidityUnit', payload.bidSecurityValidityUnit);
    if (payload.bidSecurityIssueDate) formData.append('bidSecurityIssueDate', payload.bidSecurityIssueDate);
    if (payload.bidSecurityExpiryDate) formData.append('bidSecurityExpiryDate', payload.bidSecurityExpiryDate);
    if (payload.bidSecurityBondNumber) formData.append('bidSecurityBondNumber', payload.bidSecurityBondNumber);
    if (payload.bidSecurityIssuer) formData.append('bidSecurityIssuer', payload.bidSecurityIssuer);
    // Bid Bond fields
    if (payload.bidBondNumber) formData.append('bidBondNumber', payload.bidBondNumber);
    if (payload.bidBondIssuer) formData.append('bidBondIssuer', payload.bidBondIssuer);
    if (payload.bidBondAmount) formData.append('bidBondAmount', String(payload.bidBondAmount));
    if (payload.bidBondCurrency) formData.append('bidBondCurrency', payload.bidBondCurrency);
    if (payload.bidBondIssueDate) formData.append('bidBondIssueDate', payload.bidBondIssueDate);
    if (payload.bidBondExpiryDate) formData.append('bidBondExpiryDate', payload.bidBondExpiryDate);
    if (payload.bidBondValidityValue) formData.append('bidBondValidityValue', String(payload.bidBondValidityValue));
    if (payload.bidBondValidityUnit) formData.append('bidBondValidityUnit', payload.bidBondValidityUnit);
    formData.append('bidBondDocument', bidBondDocument);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${API_BASE}/vendors/rfqs/${rfqId}/quotations`, {
        method: 'PUT',
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: formData,
        signal: controller.signal,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string; message?: string }).error || (err as { message?: string }).message || 'Failed to resubmit quotation');
      }
      const json = await res.json();
      return json.data || json;
    } catch (fetchErr) {
      if (fetchErr instanceof DOMException && fetchErr.name === 'AbortError') {
        throw new Error('Quotation resubmission timed out. Please check your quotations list and refresh.');
      }
      throw fetchErr;
    } finally {
      clearTimeout(timer);
    }
  } else {
    return await vendorFetch<{ id: string }>(`/rfqs/${rfqId}/quotations`, {
      method: 'PUT',
      body: JSON.stringify(payload),
      timeoutMs: TIMEOUT_MS,
    });
  }
}

async function mockOrders(): Promise<VendorOrderMock[]> {
  return VENDOR_ORDERS_MOCK;
}

async function apiOrders(): Promise<VendorOrderMock[]> {
  try {
    const data = await vendorFetch<{ orders?: VendorOrderMock[] }>('/orders');
    return data.orders ?? [];
  } catch {
    return [];
  }
}

async function mockInvoices(): Promise<VendorInvoiceMock[]> {
  return VENDOR_INVOICES_MOCK;
}

async function apiInvoices(): Promise<VendorInvoiceMock[]> {
  try {
    const data = await vendorFetch<{ invoices?: VendorInvoiceMock[] }>('/invoices');
    return (data.invoices as VendorInvoiceMock[]) ?? [];
  } catch {
    return [];
  }
}

// ─── Vendor Payments ─────────────────────────────────────────

export interface VendorPaymentRecord {
  id: string;
  paymentNumber: string;
  invoiceId?: string | null;
  invoiceNumber?: string;
  poNumber?: string;
  amount: number;
  currency?: string;
  method: string;
  status: string;
  paymentDate: string;
  referenceNumber?: string;
  bankAccount?: string;
  comments?: string;
  attachments?: any;
  createdAt?: string;
}

export interface RecordVendorPaymentPayload {
  invoiceId?: string;
  invoiceNumber?: string;
  amount: number;
  currency?: string;
  method: string;
  referenceNumber?: string;
  bankAccount?: string;
  paymentDate: string;
  comments?: string;
  status?: string;
}

const LOCAL_STORAGE_VENDOR_PAYMENTS_KEY = 'heliflow_vendor_payments_cache';

function getLocalVendorPayments(): VendorPaymentRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_VENDOR_PAYMENTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalVendorPayments(payments: VendorPaymentRecord[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_VENDOR_PAYMENTS_KEY, JSON.stringify(payments));
  } catch {}
}

async function apiListPayments(): Promise<VendorPaymentRecord[]> {
  const localPayments = getLocalVendorPayments();
  try {
    const data = await vendorFetch<{ payments?: VendorPaymentRecord[] }>('/payments', { cacheTtlMs: 0 });
    const serverPayments = (data.payments || []).filter((p) => {
      const s = String(p.status || '').toUpperCase();
      return (
        s === 'RECEIVED' ||
        s === 'PAID' ||
        s === 'CLEARED' ||
        s === 'PARTIAL' ||
        String(p.paymentNumber || '').startsWith('VPAY-')
      );
    });

    // Merge serverPayments with localPayments, deduplicating by paymentNumber or id
    const seen = new Set<string>();
    const combined: VendorPaymentRecord[] = [];
    for (const p of [...serverPayments, ...localPayments]) {
      const key = p.paymentNumber || p.id;
      if (key && !seen.has(key)) {
        seen.add(key);
        combined.push(p);
      }
    }
    return combined;
  } catch {
    return localPayments;
  }
}

async function apiRecordPayment(payload: RecordVendorPaymentPayload): Promise<VendorPaymentRecord> {
  const localId = `vpay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const localPayment: VendorPaymentRecord = {
    id: localId,
    paymentNumber: `VPAY-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`,
    invoiceId: payload.invoiceId || null,
    invoiceNumber: payload.invoiceNumber || '—',
    amount: payload.amount,
    currency: payload.currency || (typeof window !== 'undefined' ? localStorage.getItem('company_default_currency') || 'KES' : 'KES'),
    method: payload.method || 'NEFT',
    status: payload.status || 'RECEIVED',
    paymentDate: payload.paymentDate || new Date().toISOString(),
    referenceNumber: payload.referenceNumber || '—',
    bankAccount: payload.bankAccount || '',
    comments: payload.comments || '',
    createdAt: new Date().toISOString(),
  };

  // Optimistically store in local storage
  const current = getLocalVendorPayments();
  saveLocalVendorPayments([localPayment, ...current]);

  try {
    const res = await vendorFetch<{ payment: any }>('/payments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res?.payment) {
      const savedResult: VendorPaymentRecord = {
        ...localPayment,
        ...res.payment,
        id: res.payment.id || localId,
      };
      // Replace the optimistic localPayment with the server-confirmed record
      const updatedLocal = getLocalVendorPayments().map((p) =>
        p.id === localId || p.paymentNumber === savedResult.paymentNumber ? savedResult : p
      );
      saveLocalVendorPayments(updatedLocal);
      return savedResult;
    }
  } catch (err) {
    console.warn('Backend payment record fallback to local store:', err);
  }

  return localPayment;
}

async function apiDeletePayment(paymentId: string): Promise<void> {
  const current = getLocalVendorPayments();
  saveLocalVendorPayments(current.filter((p) => p.id !== paymentId));

  try {
    await vendorFetch(`/payments/${paymentId}`, {
      method: 'DELETE',
    });
  } catch (err) {
    console.warn('Backend delete payment fallback:', err);
  }
}

// ─── Bid Security (Vendor-facing) ───────────────────────────

async function apiVendorGetBidSecurity(quotationId: string): Promise<import('../types').QuotationBidSecurity | null> {
  try {
    return await vendorFetch<import('../types').QuotationBidSecurity>(`/quotations/${quotationId}/bid-security`);
  } catch {
    return null;
  }
}

// ─── Quotation Evaluation ───────────────────────────────────

async function apiGetQuotationEvaluation(rfqId: string): Promise<{
  rfq: { id: string; rfqNumber: string; title: string; rfqType: string; status: string };
  quotation: { id: string; score: number | null; status: string } | null;
  evaluation: {
    finalScore: number;
    rank: number;
    isRecommended: boolean;
    totalWeightedScore: number;
    categoryScores: Array<{
      categoryName: string;
      weightage: number;
      earned: number;
      maxPossible: number;
      percentage: number;
      weightedScore: number;
      subParameterScores: Array<{ subParameterId: string; subParameterName: string; maxScore: number; score: number }>;
    }>;
  };
}> {
  // Use enterprise evaluation scores endpoint (simple eval endpoint doesn't exist on backend)
  const scores = await vendorFetch<Record<string, unknown>>(`/rfqs/${rfqId}/evaluation/scores`, { cacheTtlMs: 0 });
  const suppliers = (scores.suppliers as Array<Record<string, unknown>>) || [];
  const vendorEval = suppliers[0] as Record<string, unknown> | undefined;
  const categoryScores = ((vendorEval?.categoryScores as Array<Record<string, unknown>>) || []).map((cs: Record<string, unknown>) => ({
    categoryName: cs.categoryName as string,
    weightage: cs.weightage as number,
    earned: cs.earned as number,
    maxPossible: cs.maxPossible as number,
    percentage: cs.percentage as number,
    weightedScore: cs.weightedScore as number,
    subParameterScores: ((cs.subParameterScores as Array<Record<string, unknown>>) || []).map((sp: Record<string, unknown>) => ({
      subParameterId: sp.subParameterId as string,
      subParameterName: sp.subParameterName as string,
      maxScore: sp.maxScore as number,
      score: sp.score as number,
    })),
  }));

  return {
    rfq: scores.rfq as { id: string; rfqNumber: string; title: string; rfqType: string; status: string },
    quotation: null,
    evaluation: {
      finalScore: (vendorEval?.finalScore as number) || 0,
      rank: (vendorEval?.rank as number) || 0,
      isRecommended: (vendorEval?.isRecommended as boolean) || false,
      totalWeightedScore: (vendorEval?.totalWeightedScore as number) || 0,
      categoryScores,
    },
  };
}

// ─── Profile ────────────────────────────────────────────────

export interface VendorProfileData {
  company: {
    name: string;
    email: string;
    phone: string | null;
    address: string | null;
    location: string | null;
    website: string | null;
    category: string | null;
    contactPerson: string | null;
    gstNumber: string | null;
    panNumber: string | null;
    status: string;
    isActive: boolean;
    createdAt: string;
  };
  banking: {
    bankName: string | null;
    bankBranch: string | null;
    bankAccountNumber: string | null;
    bankIfscCode: string | null;
  };
  documents: Array<{
    id: string;
    name: string;
    type: string;
    status: 'pending' | 'verified' | 'rejected';
    uploadedAt: string;
    verifiedAt: string | null;
    rejectionReason: string | null;
    issueDate?: string | null;
    expirationDate?: string | null;
    issuingAuthority?: string | null;
  }>;
  requiredDocuments?: Array<{
    id: string;
    name: string;
    documentCategory?: string;
    trackIssueDate?: boolean;
    trackExpirationDate?: boolean;
    trackIssuingAuthority?: boolean;
    expirationAlertDays?: number;
    expirationAlertFrequency?: string;
  }>;
  performance: {
    avgQuality: number;
    avgDelivery: number;
    avgPriceScore: number;
    overallScore: number;
    quotationWinRate: number;
    totalQuotations: number;
    totalOrders: number;
    deliveredOrders: number;
  };
  // Mandatory info field labels (from Company Settings)
  gstNumberLabel?: string;
  panNumberLabel?: string;
  // Custom field definitions (id + label + required) from Company Settings
  mandatoryCustomFields?: Array<{ id: string; label: string; required: boolean }>;
  // Vendor's stored custom field values
  customFieldValues?: Record<string, string>;
}

async function apiGetProfile(): Promise<VendorProfileData> {
  // cacheTtlMs=0 ensures every vendor profile fetch goes directly to the backend.
  // This prevents stale vendor data from showing in the document upload form
  // when switching between vendor accounts in the same browser.
  return vendorFetch<VendorProfileData>('/profile', { cacheTtlMs: 0 });
}

export interface UpdateCompanyPayload {
  name?: string;
  phone?: string;
  contactPerson?: string;
  category?: string;
  address?: string;
  location?: string;
  website?: string;
  gstNumber?: string;
  panNumber?: string;
}

async function apiUpdateCompany(payload: UpdateCompanyPayload): Promise<void> {
  await vendorFetch('/profile/company', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export interface UpdateBankingPayload {
  bankName?: string;
  bankBranch?: string;
  bankAccountNumber?: string;
  bankIfscCode?: string;
}

async function apiUpdateBanking(payload: UpdateBankingPayload): Promise<void> {
  await vendorFetch('/profile/banking', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

async function apiUploadDocument(
  file: File,
  documentType: string,
  issueDate?: string,
  expirationDate?: string,
  issuingAuthority?: string
): Promise<VendorProfileData['documents'][0]> {
  const formData = new FormData();
  formData.append('document', file);
  formData.append('documentType', documentType);
  if (issueDate) formData.append('issueDate', issueDate);
  if (expirationDate) formData.append('expirationDate', expirationDate);
  if (issuingAuthority) formData.append('issuingAuthority', issuingAuthority);

  const token = authService.getToken();
  const res = await fetch(`${API_BASE}/vendors/profile/documents`, {
    method: 'POST',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      (err as { error?: string; message?: string }).error
        || (err as { message?: string }).message
        || 'Upload failed'
    );
  }
  const json = await res.json();
  return json.data;
}

// ─── Widget Preferences ────────────────────────────────────

export interface VendorWidgetPref {
  widgetId: string;
  isActive: boolean;
  sortOrder?: number;
}

async function apiGetWidgetPreferences(): Promise<VendorWidgetPref[]> {
  const data = await vendorFetch<{ widgets: VendorWidgetPref[] }>('/widgets');
  return data.widgets || [];
}

async function apiSaveWidgetPreferences(widgets: { widgetId: string; isActive: boolean }[]): Promise<void> {
  await vendorFetch('/widgets', {
    method: 'PUT',
    body: JSON.stringify({ widgets }),
  });
}

// ─── Vendor Agreements (Signed NDA/MNDA) ────────────────────────────────

export interface VendorAgreement {
  id: string;
  documentType: string;
  selectedDocType: string;
  companyCode: string;
  companyName: string;
  contentSnapshot: string;
  status: string;
  signedAt: string;
  signatures: Array<{
    id: string;
    signerName: string;
    signerType: string;
    signatureUrl: string;
    signedAt: string;
  }>;
  createdAt: string;
}

async function apiListAgreements(): Promise<VendorAgreement[]> {
  const data = await vendorFetch<{ agreements: VendorAgreement[]; total: number }>('/agreements');
  return data.agreements || [];
}

// ─── Payment Plan API ────────────────────────────────────────────────────

async function apiListPaymentPlans(): Promise<PaymentPlan[]> {
  const data = await vendorFetch<{ paymentPlans: PaymentPlan[] }>('/payment-plans');
  return data.paymentPlans || [];
}

async function apiCreatePaymentPlan(name: string, milestones: Array<{ title: string; percentage: number }>): Promise<PaymentPlan> {
  return vendorFetch<PaymentPlan>('/payment-plans', {
    method: 'POST',
    body: JSON.stringify({ name, milestones }),
  });
}

async function apiUpdatePaymentPlan(planId: string, data: { name?: string; milestones?: Array<{ title: string; percentage: number }> }): Promise<PaymentPlan> {
  return vendorFetch<PaymentPlan>(`/payment-plans/${planId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

async function apiDeletePaymentPlan(planId: string): Promise<void> {
  await vendorFetch(`/payment-plans/${planId}`, { method: 'DELETE' });
}

async function apiGetRfq(rfqId: string): Promise<{ rfq: any; myQuotation: any; inviteStatus: string }> {
  return vendorFetch<{ rfq: any; myQuotation: any; inviteStatus: string }>(`/rfqs/${rfqId}`, { cacheTtlMs: 0 });
}

export interface CompanyBranding {
  loginText?: string | null;
  faviconUrl?: string | null;
  primaryPortalName?: string | null;
  companyCode: string;
  companyName: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
  supportEmail?: string | null;
}

async function apiGetCompanyBranding(companyCode: string): Promise<CompanyBranding> {
  const branding = await apiRequest<CompanyBranding>(`/vendors/branding/${encodeURIComponent(companyCode)}`, { cacheTtlMs: 0 });
  const profile = await companySettingsService.getPublicCompanyProfile(companyCode);
  if (profile.companyCode?.toUpperCase() !== companyCode.toUpperCase()) throw new Error('Unable to load organization branding. Please try again.');
  return { ...branding, ...profile, companyName: profile.companyName || branding.companyName };
}

export const vendorPortalService = {
  getCompanyBranding: apiGetCompanyBranding,
  getRfq: apiGetRfq,
  listRfqs: USE_MOCK ? mockVendorRfqs : apiVendorRfqs,
  listQuotations: USE_MOCK ? mockVendorQuotations : apiVendorQuotations,
  listOrders: USE_MOCK ? mockOrders : apiOrders,
  listInvoices: USE_MOCK ? mockInvoices : apiInvoices,
  listNotifications: USE_MOCK ? mockNotifications : apiNotifications,
  markNotificationRead: USE_MOCK ? async () => {} : apiMarkNotificationRead,
  markAllNotificationsRead: USE_MOCK ? async () => {} : apiMarkAllNotificationsRead,
  deleteAllNotifications: USE_MOCK ? async () => {} : apiDeleteAllNotifications,
  submitQuotation: USE_MOCK ? mockSubmitQuotation : apiSubmitQuotation,
  resubmitQuotation: USE_MOCK ? mockResubmitQuotation : apiResubmitQuotation,
  getTenderByCustomSlug: async (slug: string, companyCode?: string): Promise<{
    rfq: any;
    loggedInVendor?: { id: string; name: string; email: string } | null;
    companyBranding: {
      companyCode: string;
      companyName?: string;
      website?: string | null;
      logoUrl?: string | null;
      phone?: string | null;
      email?: string | null;
      address?: string | null;
      city?: string | null;
      country?: string | null;
      primaryColor?: string | null;
    };
  }> => {
    const path = companyCode
      ? `/vendors/tender/${encodeURIComponent(companyCode)}/${encodeURIComponent(slug)}`
      : `/vendors/tender/by-slug/${encodeURIComponent(slug)}`;
    return apiRequest(path, { cacheTtlMs: 0 });
  },
  submitPublicTenderQuotation: async (
    slug: string,
    payload: SubmitQuotationPayload & {
      bidderName?: string;
      bidderEmail?: string;
      bidderPhone?: string;
      notes?: string;
    },
    attachments?: File[],
    bidBondDocument?: File
  ): Promise<{ id: string } | void> => {
    const hasFiles = (attachments && attachments.length > 0) || !!bidBondDocument;
    const token = authService.getToken();
    const path = `/vendors/public-tender/${encodeURIComponent(slug)}/quotations`;

    if (hasFiles) {
      const formData = new FormData();
      if (payload.bidderName) formData.append('bidderName', payload.bidderName);
      if (payload.bidderEmail) formData.append('bidderEmail', payload.bidderEmail);
      if (payload.bidderPhone) formData.append('bidderPhone', payload.bidderPhone);
      formData.append('totalPrice', String(payload.totalPrice));
      if (payload.leadTimeDays) formData.append('leadTimeDays', String(payload.leadTimeDays));
      if (payload.paymentTerms) formData.append('paymentTerms', payload.paymentTerms);
      if (payload.paymentPlanId) formData.append('paymentPlanId', payload.paymentPlanId);
      if (payload.currency) formData.append('currency', payload.currency);
      if (payload.notes) formData.append('notes', payload.notes);
      formData.append('items', JSON.stringify(payload.items));
      if (payload.customFieldValues) {
        formData.append('customFieldValues', JSON.stringify(payload.customFieldValues));
      }
      if (payload.vendorQuotationNumber) formData.append('vendorQuotationNumber', payload.vendorQuotationNumber);
      if (payload.bidSecurityValueType) formData.append('bidSecurityValueType', payload.bidSecurityValueType);
      if (payload.bidSecurityValue != null) formData.append('bidSecurityValue', String(payload.bidSecurityValue));
      if (payload.bidSecurityCurrency) formData.append('bidSecurityCurrency', payload.bidSecurityCurrency);
      if (payload.bidSecurityValidityValue != null) formData.append('bidSecurityValidityValue', String(payload.bidSecurityValidityValue));
      if (payload.bidSecurityValidityUnit) formData.append('bidSecurityValidityUnit', payload.bidSecurityValidityUnit);
      if (payload.bidSecurityBondNumber) formData.append('bidSecurityBondNumber', payload.bidSecurityBondNumber);
      if (payload.bidSecurityIssuer) formData.append('bidSecurityIssuer', payload.bidSecurityIssuer);
      if (payload.bidBondNumber) formData.append('bidBondNumber', payload.bidBondNumber);
      if (payload.bidBondIssuer) formData.append('bidBondIssuer', payload.bidBondIssuer);
      if (payload.bidBondAmount != null) formData.append('bidBondAmount', String(payload.bidBondAmount));
      if (payload.bidBondCurrency) formData.append('bidBondCurrency', payload.bidBondCurrency);
      if (payload.bidBondValidityValue != null) formData.append('bidBondValidityValue', String(payload.bidBondValidityValue));
      if (payload.bidBondValidityUnit) formData.append('bidBondValidityUnit', payload.bidBondValidityUnit);
      if (attachments) {
        for (const f of attachments) formData.append('attachments', f);
      }
      if (bidBondDocument) {
        formData.append('bidBondDocument', bidBondDocument);
      }
      const res = await fetch(`${API_BASE}${path}`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error?.message || json?.message || `Submission failed (${res.status})`);
      }
      return json?.data ?? json;
    }

    return apiRequest(path, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getBidSecurity: apiVendorGetBidSecurity,
  getQuotationEvaluation: apiGetQuotationEvaluation,
  getProfile: apiGetProfile,
  updateCompany: apiUpdateCompany,
  updateBanking: apiUpdateBanking,
  uploadDocument: apiUploadDocument,
  getWidgetPreferences: apiGetWidgetPreferences,
  saveWidgetPreferences: apiSaveWidgetPreferences,
  // Payment plans
  listPaymentPlans: apiListPaymentPlans,
  createPaymentPlan: apiCreatePaymentPlan,
  updatePaymentPlan: apiUpdatePaymentPlan,
  deletePaymentPlan: apiDeletePaymentPlan,
  // Agreements
  listAgreements: apiListAgreements,
  // Payments
  listPayments: apiListPayments,
  recordPayment: apiRecordPayment,
  deletePayment: apiDeletePayment,
};
