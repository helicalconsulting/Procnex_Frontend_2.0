import { USE_MOCK } from '../config/mock';
import { apiRequest } from '../api/client';
import { toNumber } from '../api/normalize';
import { MOCK_PURCHASE_ORDERS } from '../api/mappers';
import type { PurchaseOrder } from '../types';

function normalizePO(po: any): any {
  const totalAmount = toNumber(po.totalAmount);
  const isDirectMasterRfq =
    po.rfq?.title === 'Direct PO Master' ||
    po.rfq?.title?.includes('Direct PO Master') ||
    po.rfq?.rfqNumber?.startsWith('RFQ-DIRECT');
  const rfqItems = !isDirectMasterRfq ? (po.rfq?.items || []) : [];
  const quoteItems = !isDirectMasterRfq ? (po.rfq?.selectedQuotation?.items || []) : [];

  const cleanItemName = (name: any, fallbackDesc?: any, fallbackIdx: number = 1): string => {
    const s = String(name || '').trim();
    if (!s || s === 'Direct PO Master' || s.includes('Direct PO Master') || s.startsWith('RFQ-DIRECT')) {
      const descStr = String(fallbackDesc || '').trim();
      if (descStr && !descStr.includes('Direct PO Master') && !descStr.startsWith('RFQ-DIRECT')) {
        return descStr;
      }
      return `Line Item ${fallbackIdx}`;
    }
    return s;
  };

  let items: any[] = [];
  if (rfqItems.length > 0) {
    items = rfqItems.map((item: any, idx: number) => {
      const quoteItem = quoteItems.find((q: any) => q.rfqItemId === item.id) || quoteItems[idx];
      const qty = Math.max(1, Number(item.quantity || item.orderedQty || 1));
      let price = Number(quoteItem?.unitPrice || item.unitPrice || 0);
      if (!price && totalAmount > 0) {
        price = Number((totalAmount / rfqItems.length / qty).toFixed(2));
      }
      const name = cleanItemName(item.itemName || item.name, item.description || item.desc, idx + 1);
      const desc = item.description || item.desc || '';
      const displayDesc = desc && desc !== name && !desc.includes('Direct PO Master') ? `${name} - ${desc}` : name;
      return {
        id: item.id || `po_item_${idx}`,
        itemNo: idx + 1,
        itemCode: item.itemCode || `ITM-${String(idx + 1).padStart(3, '0')}`,
        itemName: name,
        description: displayDesc,
        quantity: qty,
        unit: item.unit || 'pcs',
        unitPrice: price,
        totalPrice: Number(quoteItem?.totalPrice || (price * qty).toFixed(2)),
        total: Number(quoteItem?.totalPrice || (price * qty).toFixed(2)),
      };
    });
  } else if (po.items && Array.isArray(po.items) && po.items.length > 0) {
    items = po.items.map((item: any, idx: number) => {
      const qty = Math.max(1, Number(item.quantity || item.orderedQty || 1));
      const price = Number(item.unitPrice || 0);
      const name = cleanItemName(item.itemName || item.name, item.description || item.desc, idx + 1);
      const desc = item.description || item.desc || name;
      const displayDesc = desc && !desc.includes('Direct PO Master') ? desc : name;
      return {
        id: item.id || `po_item_${idx}`,
        itemNo: idx + 1,
        itemCode: item.itemCode || `ITM-${String(idx + 1).padStart(3, '0')}`,
        itemName: name,
        description: displayDesc,
        quantity: qty,
        unit: item.unit || 'pcs',
        unitPrice: price,
        totalPrice: Number(item.totalPrice || item.total || (price * qty)),
        total: Number(item.totalPrice || item.total || (price * qty)),
      };
    });
  }

  // Fallback to cached items from sessionStorage if items are empty or master dummy
  if (items.length === 0 || items.every((it: any) => !it.itemName || it.itemName.includes('Direct PO Master'))) {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const cached = window.sessionStorage.getItem(`po_items_${po.poNumber}`) || window.sessionStorage.getItem(`po_items_${po.id}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            items = parsed.map((item: any, idx: number) => {
              const name = cleanItemName(item.itemName || item.name, item.description, idx + 1);
              return {
                id: item.id || `po_item_${idx}`,
                itemNo: item.itemNo || idx + 1,
                itemCode: item.itemCode || `ITM-${String(idx + 1).padStart(3, '0')}`,
                itemName: name,
                description: item.description && !item.description.includes('Direct PO Master') ? item.description : name,
                quantity: Math.max(1, Number(item.quantity || item.orderedQty || 1)),
                unit: item.unit || 'pcs',
                unitPrice: Number(item.unitPrice || 0),
                totalPrice: Number(item.totalPrice || item.total || 0),
                total: Number(item.totalPrice || item.total || 0),
              };
            });
          }
        }
      }
    } catch {}
  }

  const paymentTerms =
    po.paymentTerms ||
    po.rfq?.selectedQuotation?.paymentTerms ||
    (po as any).payment_terms ||
    (po.rfq?.selectedQuotation?.paymentPlanSnapshot ? (typeof po.rfq.selectedQuotation.paymentPlanSnapshot === 'string' ? po.rfq.selectedQuotation.paymentPlanSnapshot : JSON.stringify(po.rfq.selectedQuotation.paymentPlanSnapshot)) : undefined);

  return {
    ...po,
    totalAmount,
    paymentTerms: paymentTerms || po.paymentTerms || 'Net 30',
    items: items.length > 0 ? items : po.items || [],
  };
}

interface ListResult {
  orders: PurchaseOrder[];
  total: number;
}

async function mockList(): Promise<ListResult> {
  await new Promise((r) => setTimeout(r, 300));
  return { orders: MOCK_PURCHASE_ORDERS, total: MOCK_PURCHASE_ORDERS.length };
}

async function apiList(params?: { page?: number; limit?: number }): Promise<ListResult> {
  const userStr = localStorage.getItem('heliflow_user');
  const user = userStr ? JSON.parse(userStr) : null;
  const rolesStr = localStorage.getItem('heliflow_roles');
  const roles: string[] = rolesStr ? JSON.parse(rolesStr) : (user?.roles || []);
  const isVendorAccount = roles.some((r: string) => typeof r === 'string' && r.toLowerCase().includes('vendor')) || !!localStorage.getItem('heliflow_vendor_token') || !!localStorage.getItem('heliflow_vendor');

  if (isVendorAccount) {
    try {
      const { vendorPortalService } = await import('./vendorPortalService');
      const vOrders = await vendorPortalService.listOrders();
      const orders: any[] = vOrders.map((vo, idx) => ({
        ...vo,
        vendorFulfillmentAllowed: vo.vendorFulfillmentAllowed || (vo as any).vendor_fulfillment_allowed || 'DISPATCH_AND_INVOICE',
        id: vo.id,
        poNumber: vo.poNumber,
        totalAmount: Number(vo.totalAmount || (vo as any).grandTotal || 0),
        status: vo.status || 'CONFIRMED',
        createdAt: vo.orderDate || new Date().toISOString(),
        paymentTerms: vo.paymentTerms || (vo as any).payment_terms || 'Net 30',
        currency: vo.currency || (vo as any).currency || (typeof window !== 'undefined' ? localStorage.getItem('company_default_currency') || 'KES' : 'KES'),
        buyerCompany: vo.buyerCompany || (vo as any).companyName || 'Procnex',
        buyerName: vo.buyerName || (vo as any).requisitioner || 'Buyer',
        vendor: {
          id: 'vendor_me',
          name: (vo as any).vendorName || user?.fullName || 'Vendor',
          email: (vo as any).vendorEmail || user?.email || '',
        },
        items: (vo.items || []).map((it: any, itemIdx: number) => ({
          id: it.id || `po_item_${idx}_${itemIdx}`,
          itemCode: it.itemCode || `ITM-${String(itemIdx + 1).padStart(3, '0')}`,
          itemName: it.name || it.itemName || 'Line Item',
          description: it.description || '',
          quantity: Number(it.quantity || 1),
          unit: it.unit || 'Pcs',
          unitPrice: Number(it.unitPrice || 0),
          totalPrice: Number(it.total || (it.unitPrice || 0) * (it.quantity || 1)),
        })),
      }));
      return { orders, total: orders.length };
    } catch {
      // Fallback to standard endpoint
    }
  }

  const query = new URLSearchParams();
  if (params?.page) query.set('page', String(params.page));
  if (params?.limit) query.set('limit', String(params.limit || 50));
  const qs = query.toString();
  const data = await apiRequest<{ purchaseOrders?: PurchaseOrder[]; pos?: PurchaseOrder[]; orders?: PurchaseOrder[]; total: number }>(
    `/purchase-orders${qs ? `?${qs}` : ''}`,
    { cacheTtlMs: 15000 }
  );
  const rawList = data.purchaseOrders || data.pos || data.orders || [];
  const orders = rawList.map(normalizePO);
  return {
    orders,
    total: data.total || orders.length,
  };
}

export interface StandalonePOPayload {
  vendorId: string;
  totalAmount: number;
  notes?: string;
  paymentTerms?: string;
  deliveryDate?: string;
  status?: string;
  items?: Array<{
    itemCode?: string;
    itemName: string;
    description?: string;
    quantity: number;
    unit?: string;
    unitPrice: number;
    taxPercent?: number;
    totalPrice: number;
  }>;
  sourceReferences?: Record<string, string>;
  requisitionIds?: string[];
}

async function createStandalonePO(payload: StandalonePOPayload): Promise<{ poNumber: string; id: string }> {
  if (USE_MOCK) {
    await new Promise(r => setTimeout(r, 400));
    const poNumber = `PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const newPO: any = {
      id: String(Date.now()),
      poNumber,
      vendorId: payload.vendorId,
      totalAmount: payload.totalAmount,
      status: payload.status || 'PENDING_APPROVAL',
      createdAt: new Date().toISOString(),
      vendor: { id: payload.vendorId, name: 'Selected Vendor', email: 'vendor@example.com' },
      items: payload.items || [],
    };
    MOCK_PURCHASE_ORDERS.unshift(newPO);
    return { id: newPO.id, poNumber };
  }
  const data = await apiRequest<any>('/purchase-orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const po = data?.po || data;
  return {
    id: po?.id || data?.id || '',
    poNumber: po?.poNumber || data?.poNumber || (payload as any).poNumber || '',
  };
}

export const purchaseOrderService = {
  list: USE_MOCK ? mockList : apiList,
  async create(rfqId: string, notes?: string, startLevelNumber?: number): Promise<{ poNumber: string; id: string }> {
    if (USE_MOCK) {
      await new Promise(r => setTimeout(r, 400));
      return { id: String(Date.now()), poNumber: `PO-${Date.now()}` };
    }
    const data = await apiRequest<{ poNumber: string; id: string }>('/purchase-orders', {
      method: 'POST',
      body: JSON.stringify({ rfqId, notes, startLevelNumber }),
    });
    return data;
  },
  createStandalonePO,
  async getById(id: number | string): Promise<any | null> {
    if (USE_MOCK) {
      return MOCK_PURCHASE_ORDERS.find(p => String(p.id) === String(id) || p.poNumber === String(id)) || null;
    }
    try {
      const data = await apiRequest<{ po?: any; purchaseOrder?: any }>(`/purchase-orders/${id}`);
      return data.po || data.purchaseOrder || data || null;
    } catch {
      return null;
    }
  },
  async delete(id: number | string): Promise<void> {
    if (USE_MOCK) {
      await new Promise(r => setTimeout(r, 200));
      const idx = MOCK_PURCHASE_ORDERS.findIndex(p => String(p.id) === String(id));
      if (idx !== -1) MOCK_PURCHASE_ORDERS.splice(idx, 1);
      return;
    }
    await apiRequest(`/purchase-orders/${id}`, { method: 'DELETE' });
  },
  async updateStatus(id: number | string, status: string, comments?: string, returnTarget?: string): Promise<void> {
    if (USE_MOCK) {
      await new Promise(r => setTimeout(r, 200));
      const found = MOCK_PURCHASE_ORDERS.find(p => String(p.id) === String(id) || p.poNumber === String(id));
      if (found) found.status = status;
      return;
    }
    await apiRequest(`/purchase-orders/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status, comments, returnTarget }),
    });
  },
};
