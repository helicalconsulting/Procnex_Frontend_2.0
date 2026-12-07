import LandingTable, { type LandingColumn } from '../../components/shared/LandingTable';
import { useState, useMemo, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useServiceData } from '../../hooks/useServiceData';
import { grnService, type GoodsReceivedNote } from '../../services/grnService';
import { sseClient } from '../../services/sseClient';
import { purchaseOrderService } from '../../services/purchaseOrderService';
import { purchaseRequisitionService } from '../../services/purchaseRequisitionService';
import { invoiceService } from '../../services/invoiceService';
import { dispatchNoteService, type DispatchNote } from '../../services/dispatchNoteService';
import {
  PackageCheck,
  Search,
  Truck,
  Eye,
  X,
  ShoppingCart,
  CheckCircle2,
  Plus,
  Clock,
  FileText,
  Receipt,
} from 'lucide-react';
import { useCurrency } from '../../components/shared/CurrencyMaster';
import { useAuth } from '../../context/AuthContext';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { EmptyState, MetricCard, PageFrame, PageLead } from '../../components/ui/product';
import TablePagination from '../../components/shared/TablePagination';
import { cn } from '../../lib/utils';

function formatDate(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function isFrom16SeptOnwards(dateVal?: string): boolean {
  if (!dateVal) return true;
  const str = String(dateVal).toLowerCase();
  if (
    str.includes('aug') ||
    str.includes('2026-08') ||
    str.includes('01 sept') || str.includes('02 sept') || str.includes('03 sept') || str.includes('04 sept') ||
    str.includes('05 sept') || str.includes('06 sept') || str.includes('07 sept') || str.includes('08 sept') ||
    str.includes('09 sept') || str.includes('10 sept') || str.includes('11 sept') || str.includes('12 sept') ||
    str.includes('13 sept') || str.includes('14 sept') || str.includes('15 sept') ||
    str.includes('2026-09-01') || str.includes('2026-09-02') || str.includes('2026-09-03') || str.includes('2026-09-04') ||
    str.includes('2026-09-05') || str.includes('2026-09-06') || str.includes('2026-09-07') || str.includes('2026-09-08') ||
    str.includes('2026-09-09') || str.includes('2026-09-10') || str.includes('2026-09-11') || str.includes('2026-09-12') ||
    str.includes('2026-09-13') || str.includes('2026-09-14') || str.includes('2026-09-15')
  ) {
    return false;
  }
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return true;
  return d >= new Date('2026-09-16T00:00:00.000Z');
}

export default function CompanyGRNListPage() {
  const navigate = useNavigate();
  const { hasPermission, roles = [], user } = useAuth();
  const isVendor =
    roles.some((r) => String(r).toLowerCase().includes('vendor') || String(r).toLowerCase().includes('supplier')) ||
    String(user?.roleName || '').toLowerCase().includes('vendor') ||
    String(user?.roleName || '').toLowerCase().includes('supplier') ||
    !!(user as any)?.vendorId ||
    !!(user as any)?.isVendor;

  const canCreateGRN =
    !isVendor &&
    (hasPermission('PO Creation', 'canCreate') ||
      hasPermission('Goods Received Note', 'canCreate') ||
      hasPermission('GRN', 'canCreate'));

  const [searchParams] = useSearchParams();
  const location = useLocation();
  const queryClient = useQueryClient();

  const { companyDefaultCurrency, formatAmount } = useCurrency();

  const [search, setSearch] = useState('');
  const [kpiFilter, setKpiFilter] = useState<'ALL' | 'PENDING' | 'GRN'>(() => {
    const tab = searchParams.get('tab') || location.state?.tab;
    const filter = location.state?.filter;
    if (tab === 'recorded' || tab === 'grn' || filter === 'GRN') return 'GRN';
    if (tab === 'all' || filter === 'ALL') return 'ALL';
    return 'PENDING';
  });
  const [selectedGrn, setSelectedGrn] = useState<GoodsReceivedNote | null>(null);

  // Load GRNs with cached data
  const { data: grnData, loading: grnLoading, forceRefresh: forceRefreshGrns } = useServiceData(
    () => grnService.list({ limit: 100 }),
    { grns: [], total: 0 },
    [],
    { cacheKey: 'company-grn:list', cacheTtlMs: 30000 }
  );
  const grns = grnData.grns || [];

  // Load Purchase Orders from purchaseOrderService
  const { data: poData, loading: poLoading1, forceRefresh: forceRefreshPOs } = useServiceData(
    () => purchaseOrderService.list({ limit: 100 }),
    { orders: [], total: 0 },
    [],
    { cacheKey: 'company-grn:pos', cacheTtlMs: 30000 }
  );

  // Load Purchase Requisitions from purchaseRequisitionService (PO Creation workspace)
  const { data: reqList, loading: poLoading2, forceRefresh: forceRefreshReqs } = useServiceData(
    () => purchaseRequisitionService.list(),
    [],
    [],
    { cacheKey: 'company-grn:reqs', cacheTtlMs: 30000 }
  );

  // Load Dispatch Notes from dispatchNoteService
  const { data: dnData, forceRefresh: forceRefreshDNs } = useServiceData(
    () => dispatchNoteService.list({ limit: 100 }),
    { dispatchNotes: [], total: 0 },
    [],
    { cacheKey: 'company-grn:dns', cacheTtlMs: 30000 }
  );
  const dispatchNotes = dnData.dispatchNotes || [];

  // Load Invoices from invoiceService
  const { data: invoicesList, forceRefresh: forceRefreshInvoices } = useServiceData(
    () => invoiceService.list({ limit: 100 }),
    [],
    [],
    { cacheKey: 'company-grn:invoices', cacheTtlMs: 30000 }
  );

  // Map of PO ID/Number to Inbound Dispatch / Invoice
  const inboundShipmentMap = useMemo(() => {
    interface InboundInfo {
      type: 'DISPATCH' | 'INVOICE';
      refNumber: string;
      totalDispatches: number;
      dispatchNumbers: string[];
      pendingDispatches: string[];
      receivedDispatches: string[];
      hasPendingDispatch: boolean;
    }

    const map = new Map<string, InboundInfo>();

    const receivedDnSet = new Set<string>();
    (grns || []).forEach((g) => {
      if (g.dispatchNoteId) receivedDnSet.add(String(g.dispatchNoteId).toLowerCase().trim());
      if (g.dispatchNoteNumber) receivedDnSet.add(String(g.dispatchNoteNumber).toLowerCase().trim());
    });

    (dispatchNotes || []).forEach((dn) => {
      const pId = String(dn.poId || '').toLowerCase().trim();
      const pNum = String(dn.poNumber || dn.purchaseOrder?.poNumber || '').toLowerCase().trim();
      const dnNum = String(dn.dispatchNoteNumber || '').trim();
      const dnId = String(dn.id || '').toLowerCase().trim();

      const isReceived =
        dn.status === 'RECEIVED' ||
        (dnId && receivedDnSet.has(dnId)) ||
        (dnNum && receivedDnSet.has(dnNum.toLowerCase()));

      const keys = [pId, pNum].filter(Boolean);
      keys.forEach((key) => {
        let existing = map.get(key);
        if (!existing || existing.type !== 'DISPATCH') {
          existing = {
            type: 'DISPATCH',
            refNumber: dnNum,
            totalDispatches: 0,
            dispatchNumbers: [],
            pendingDispatches: [],
            receivedDispatches: [],
            hasPendingDispatch: false,
          };
          map.set(key, existing);
        }

        if (dnNum && !existing.dispatchNumbers.includes(dnNum)) {
          existing.dispatchNumbers.push(dnNum);
          existing.totalDispatches = existing.dispatchNumbers.length;
          if (isReceived) {
            existing.receivedDispatches.push(dnNum);
          } else {
            existing.pendingDispatches.push(dnNum);
          }
          existing.hasPendingDispatch = existing.pendingDispatches.length > 0;
          existing.refNumber = existing.pendingDispatches[0] || existing.dispatchNumbers[0] || dnNum;
        }
      });
    });

    (invoicesList || []).forEach((inv) => {
      const pId = String(inv.poId || '').toLowerCase().trim();
      const pNum = String(inv.poNumber || '').toLowerCase().trim();
      const invNum = String(inv.invoiceNumber || '').trim();
      const val: InboundInfo = {
        type: 'INVOICE',
        refNumber: invNum,
        totalDispatches: 0,
        dispatchNumbers: [],
        pendingDispatches: [],
        receivedDispatches: [],
        hasPendingDispatch: false,
      };
      if (pId && !map.has(pId)) map.set(pId, val);
      if (pNum && !map.has(pNum)) map.set(pNum, val);
    });

    return map;
  }, [dispatchNotes, invoicesList, grns]);

  // Auto-switch tab and invalidate queries when arriving with recorded tab state
  useEffect(() => {
    const tab = searchParams.get('tab') || location.state?.tab;
    const filter = location.state?.filter;
    // Only sync filter tab state
    if (tab === 'recorded' || tab === 'grn' || filter === 'GRN') {
      setKpiFilter('GRN');
    } else if (tab === 'pending' || filter === 'PENDING') {
      setKpiFilter('PENDING');
    } else if (tab === 'all' || filter === 'ALL') {
      setKpiFilter('ALL');
    }
  }, [searchParams, location.state]);

  // Real-time synchronization across tabs & components
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        forceRefreshGrns();
        forceRefreshPOs();
        forceRefreshReqs();
        forceRefreshDNs();
        forceRefreshInvoices();
      }, 300);
    };

    const unsubGrn = sseClient.on('grn_created', handleRefresh);
    const unsubPo = sseClient.on('po_status_changed', handleRefresh);
    const unsubNotif = sseClient.on('notification', handleRefresh);

    window.addEventListener('heliflow:grn-updated', handleRefresh);
    window.addEventListener('heliflow:po-updated', handleRefresh);
    window.addEventListener('heliflow:dispatch-note-created', handleRefresh);
    window.addEventListener('heliflow:invoice-created', handleRefresh);
    window.addEventListener('storage', handleRefresh);

    return () => {
      if (timer) clearTimeout(timer);
      unsubGrn();
      unsubPo();
      unsubNotif();
      window.removeEventListener('heliflow:grn-updated', handleRefresh);
      window.removeEventListener('heliflow:po-updated', handleRefresh);
      window.removeEventListener('heliflow:dispatch-note-created', handleRefresh);
      window.removeEventListener('heliflow:invoice-created', handleRefresh);
      window.removeEventListener('storage', handleRefresh);
    };
  }, [forceRefreshGrns, forceRefreshPOs, forceRefreshReqs, forceRefreshDNs, forceRefreshInvoices]);

  const poLoading = poLoading1 || poLoading2;

  // Unified Purchase Orders List prioritizing PO Creation documents
  const poList = useMemo(() => {
    const rawOrders = poData.orders || [];
    const rawReqs = reqList || [];

    const mappedReqs = rawReqs.map((req) => ({
      id: req.id || req.rfqId,
      poNumber: req.poNumber,
      vendor: {
        id: req.vendorGstVat || 'vendor_req',
        name: req.vendorName || 'Supplier',
      },
      totalAmount: Number(req.grandTotal || req.subtotal || 0),
      createdAt: req.poDate || req.createdAt || new Date().toISOString(),
      status: req.status || 'APPROVED',
      items: (req.items || []).map((it) => ({
        id: it.id || String(it.itemNo),
        itemName: it.itemName || it.name || it.title || it.description || 'Line Item',
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        totalPrice: it.total,
      })),
      isRequisition: true,
    }));

    const combined: any[] = [];
    const addedKeys = new Set<string>();

    mappedReqs.forEach((r) => {
      const numKey = String(r.poNumber || '').toLowerCase().trim();
      const idKey = String(r.id || '').toLowerCase().trim();
      const key = numKey || idKey;
      if (key && !addedKeys.has(key)) {
        addedKeys.add(key);
        if (numKey) addedKeys.add(numKey);
        if (idKey) addedKeys.add(idKey);
        combined.push(r);
      }
    });

    rawOrders.forEach((po) => {
      const numKey = String(po.poNumber || '').toLowerCase().trim();
      const idKey = String(po.id || '').toLowerCase().trim();
      if ((numKey && addedKeys.has(numKey)) || (idKey && addedKeys.has(idKey))) {
        return;
      }
      const key = numKey || idKey;
      if (key && !addedKeys.has(key)) {
        addedKeys.add(key);
        if (numKey) addedKeys.add(numKey);
        if (idKey) addedKeys.add(idKey);
        combined.push(po);
      }
    });

    return combined;
  }, [poData, reqList]);

  const invoicedPoNumbers = useMemo(() => {
    const set = new Set<string>();
    (invoicesList || []).forEach((inv) => {
      if (inv.poNumber) set.add(String(inv.poNumber).toLowerCase());
      if (inv.id) set.add(String(inv.id).toLowerCase());
    });
    return set;
  }, [invoicesList]);

  // Map of GRN ID / GRN Number / PO Number to active Invoice
  const invoicedGrnMap = useMemo(() => {
    const map = new Map<string, { id: string; invoiceNumber: string; status: string }>();

    (invoicesList || []).forEach((inv) => {
      if (inv.status === 'CANCELLED' || inv.status === 'REJECTED') return;
      const invInfo = { id: inv.id, invoiceNumber: inv.invoiceNumber, status: inv.status };

      const invGrnId = String(inv.grnId || (inv.grn as any)?.id || '').toLowerCase().trim();
      const invGrnNum = String(inv.grnNumber || (inv.grn as any)?.grnNumber || '').toLowerCase().trim();
      if (invGrnId) map.set(invGrnId, invInfo);
      if (invGrnNum) map.set(invGrnNum, invInfo);

      const pId = String(inv.poId || '').toLowerCase().trim();
      const pNum = String(inv.poNumber || '').toLowerCase().trim();
      if (pId) map.set(`po_id:${pId}`, invInfo);
      if (pNum) map.set(`po_num:${pNum}`, invInfo);
    });

    return map;
  }, [invoicesList]);

  const getGrnInvoice = useCallback(
    (grn: GoodsReceivedNote) => {
      // 1. Direct relation from backend query
      const directInv = (grn.invoices || []).find(
        (inv) => inv.status !== 'CANCELLED' && inv.status !== 'REJECTED'
      );
      if (directInv) {
        return { id: directInv.id, invoiceNumber: directInv.invoiceNumber, status: directInv.status };
      }

      // 2. Direct match by GRN ID or GRN Number in invoices
      const gId = String(grn.id || '').toLowerCase().trim();
      const gNum = String(grn.grnNumber || '').toLowerCase().trim();
      if (gId && invoicedGrnMap.has(gId)) return invoicedGrnMap.get(gId);
      if (gNum && invoicedGrnMap.has(gNum)) return invoicedGrnMap.get(gNum);

      // 3. Match via linked PO if PO is marked INVOICED or has matching invoice
      const poObj = poList.find(
        (p) =>
          String(p.id).toLowerCase().trim() === String(grn.poId || '').toLowerCase().trim() ||
          String(p.poNumber).toLowerCase().trim() === String(grn.purchaseOrder?.poNumber || '').toLowerCase().trim()
      );
      if (poObj && (poObj.status === 'INVOICED' || poObj.status === 'CLOSED')) {
        const pId = String(poObj.id || '').toLowerCase().trim();
        const pNum = String(poObj.poNumber || '').toLowerCase().trim();
        if (pId && invoicedGrnMap.has(`po_id:${pId}`)) return invoicedGrnMap.get(`po_id:${pId}`);
        if (pNum && invoicedGrnMap.has(`po_num:${pNum}`)) return invoicedGrnMap.get(`po_num:${pNum}`);
        return { id: '', invoiceNumber: 'Linked PO Invoiced', status: poObj.status };
      }

      const pId = String(grn.poId || grn.purchaseOrder?.id || '').toLowerCase().trim();
      const pNum = String(grn.purchaseOrder?.poNumber || '').toLowerCase().trim();
      if (pId && invoicedGrnMap.has(`po_id:${pId}`)) return invoicedGrnMap.get(`po_id:${pId}`);
      if (pNum && invoicedGrnMap.has(`po_num:${pNum}`)) return invoicedGrnMap.get(`po_num:${pNum}`);

      return null;
    },
    [invoicedGrnMap, poList]
  );

  const posWithGrn = useMemo(() => {
    const set = new Set<string>();
    (grns || []).forEach((g) => {
      if (g.poId) set.add(String(g.poId).toLowerCase().trim());
      if (g.purchaseOrder?.id) set.add(String(g.purchaseOrder.id).toLowerCase().trim());
      if (g.purchaseOrder?.poNumber) set.add(String(g.purchaseOrder.poNumber).toLowerCase().trim());
      if (g.vendorInvoiceNumber) set.add(String(g.vendorInvoiceNumber).toLowerCase().trim());
      if (g.dispatchNoteNumber) set.add(String(g.dispatchNoteNumber).toLowerCase().trim());
      if (g.notes) {
        const matches = g.notes.match(/po-[a-z0-9_-]+/gi);
        if (matches) {
          matches.forEach((m) => set.add(m.toLowerCase().trim()));
        }
      }
    });
    return set;
  }, [grns]);

  // Filter & Deduplicate POs by search & KPI filter — ONLY Approved POs allowed for GRN (from 16 Sept 2026 onwards)
  const filteredPOs = useMemo(() => {
    const seen = new Set<string>();

    let list = poList.filter((po) => {
      if (!po) return false;
      if (!isFrom16SeptOnwards(po.createdAt || po.poDate)) return false;

      const poIdStr = String(po.id || '').toLowerCase().trim();
      const poNumStr = String(po.poNumber || '').toLowerCase().trim();
      const uniqueKey = poIdStr || poNumStr;

      if (!uniqueKey) return false;
      if (seen.has(uniqueKey) || (poNumStr && seen.has(poNumStr)) || (poIdStr && seen.has(poIdStr))) {
        return false;
      }

      const s = String(po?.status || '').toUpperCase().trim();

      // Exclude unapproved PO statuses
      if (
        s === 'DRAFT' ||
        s === 'PENDING' ||
        s === 'PENDING_APPROVAL' ||
        s === 'REJECTED' ||
        s === 'CANCELLED' ||
        s === 'SUBMITTED'
      ) {
        return false;
      }

      // Only allow approved POs
      const isApproved =
        s === 'APPROVED' ||
        s === 'CONFIRMED' ||
        s === 'SENT_TO_VENDOR' ||
        s === 'PROCESSING' ||
        s === 'SHIPPED' ||
        s === 'DELIVERED' ||
        s === 'INVOICED' ||
        s === 'PARTIALLY_RECEIVED' ||
        s === 'GRN_RECEIVED' ||
        s === 'ISSUED' ||
        s === 'COMPLETED' ||
        s === 'APPROVED_BY_ADMIN' ||
        s.includes('APPROVED');

      if (!isApproved) return false;

      if (poIdStr) seen.add(poIdStr);
      if (poNumStr) seen.add(poNumStr);
      return true;
    });

    if (kpiFilter === 'PENDING') {
      list = list.filter((po) => {
        const poIdStr = String(po.id || '').toLowerCase().trim();
        const poNumStr = String(po.poNumber || '').toLowerCase().trim();
        const inbound = inboundShipmentMap.get(poIdStr) || inboundShipmentMap.get(poNumStr);
        if (inbound?.hasPendingDispatch) return true;

        const hasGrn =
          (poIdStr && posWithGrn.has(poIdStr)) ||
          (poNumStr && posWithGrn.has(poNumStr));
        const s = String(po?.status || '').toUpperCase().trim();
        return !hasGrn && s !== 'GRN_RECEIVED' && s !== 'DELIVERED' && s !== 'CLOSED';
      });
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((po) => {
        const poNum = String(po?.poNumber || '');
        const vName =
          typeof po?.vendor === 'object' && po?.vendor?.name
            ? String(po.vendor.name)
            : typeof po?.vendor === 'string'
            ? po.vendor
            : '';
        const statusStr = String(po?.status || '');
        return (
          poNum.toLowerCase().includes(q) ||
          vName.toLowerCase().includes(q) ||
          statusStr.toLowerCase().includes(q)
        );
      });
    }
    return list;
  }, [poList, search, kpiFilter, posWithGrn]);

  // Filter & Deduplicate GRNs by search & date cutoff
  const filteredGRNs = useMemo(() => {
    const seen = new Set<string>();
    let list = grns.filter((g) => {
      if (!g) return false;
      if (!isFrom16SeptOnwards(g.receivedDate || g.createdAt)) return false;

      const gId = String(g.id || '').toLowerCase().trim();
      const gNum = String(g.grnNumber || '').toLowerCase().trim();
      const key = gId || gNum;
      if (!key || seen.has(key) || (gNum && seen.has(gNum)) || (gId && seen.has(gId))) {
        return false;
      }
      if (gId) seen.add(gId);
      if (gNum) seen.add(gNum);
      return true;
    });

    if (!search.trim()) return list;
    const q = search.toLowerCase().trim();
    return list.filter((g) => {
      const gNum = String(g?.grnNumber || '');
      const poNum = String(g?.purchaseOrder?.poNumber || g?.poId || '');
      const vName =
        typeof g?.purchaseOrder?.vendor === 'object' && g?.purchaseOrder?.vendor?.name
          ? String(g.purchaseOrder.vendor.name)
          : String(g?.vendorName || '');
      const notesStr = String(g?.notes || '');
      return (
        gNum.toLowerCase().includes(q) ||
        poNum.toLowerCase().includes(q) ||
        vName.toLowerCase().includes(q) ||
        notesStr.toLowerCase().includes(q)
      );
    });
  }, [grns, search]);

  const [currentPage, setCurrentPage] = useState(1);
  const perPage = 8;

  useEffect(() => {
    setCurrentPage(1);
  }, [search, kpiFilter]);

  const totalPoPages = Math.max(1, Math.ceil(filteredPOs.length / perPage));
  const safePoPage = Math.min(currentPage, totalPoPages);
  const paginatedPOs = filteredPOs.slice((safePoPage - 1) * perPage, safePoPage * perPage);

  const totalGrnPages = Math.max(1, Math.ceil(filteredGRNs.length / perPage));
  const safeGrnPage = Math.min(currentPage, totalGrnPages);
  const paginatedGRNs = filteredGRNs.slice((safeGrnPage - 1) * perPage, safeGrnPage * perPage);

  // Unique Eligible Approved POs for GRN creation (from 16 Sept 2026 onwards)
  const approvedOrders = useMemo(() => {
    const seen = new Set<string>();
    return poList.filter((po) => {
      if (!po) return false;
      if (!isFrom16SeptOnwards(po.createdAt || po.poDate)) return false;

      const poIdStr = String(po.id || '').toLowerCase().trim();
      const poNumStr = String(po.poNumber || '').toLowerCase().trim();
      const uniqueKey = poIdStr || poNumStr;
      if (!uniqueKey || seen.has(uniqueKey) || (poNumStr && seen.has(poNumStr))) {
        return false;
      }

      const s = String(po?.status || '').toUpperCase().trim();

      if (
        s === 'DRAFT' ||
        s === 'PENDING' ||
        s === 'PENDING_APPROVAL' ||
        s === 'REJECTED' ||
        s === 'CANCELLED' ||
        s === 'SUBMITTED'
      ) {
        return false;
      }

      const isApproved =
        s === 'APPROVED' ||
        s === 'CONFIRMED' ||
        s === 'SENT_TO_VENDOR' ||
        s === 'PROCESSING' ||
        s === 'SHIPPED' ||
        s === 'DELIVERED' ||
        s === 'INVOICED' ||
        s === 'PARTIALLY_RECEIVED' ||
        s === 'GRN_RECEIVED' ||
        s === 'ISSUED' ||
        s === 'COMPLETED' ||
        s === 'APPROVED_BY_ADMIN' ||
        s.includes('APPROVED');

      if (!isApproved) return false;

      if (poIdStr) seen.add(poIdStr);
      if (poNumStr) seen.add(poNumStr);
      return true;
    });
  }, [poList]);

  // Accurate pending orders count
  const pendingOrdersCount = useMemo(() => {
    return approvedOrders.filter((po) => {
      const poIdStr = String(po.id || '').toLowerCase().trim();
      const poNumStr = String(po.poNumber || '').toLowerCase().trim();
      const inbound = inboundShipmentMap.get(poIdStr) || inboundShipmentMap.get(poNumStr);
      if (inbound?.hasPendingDispatch) return true;

      const hasGrn =
        (poIdStr && posWithGrn.has(poIdStr)) ||
        (poNumStr && posWithGrn.has(poNumStr));
      const s = String(po?.status || '').toUpperCase().trim();
      return !hasGrn && s !== 'GRN_RECEIVED' && s !== 'DELIVERED' && s !== 'CLOSED';
    }).length;
  }, [approvedOrders, posWithGrn, inboundShipmentMap]);

  // KPIs
  const kpis = useMemo(() => {
    return {
      totalOrders: approvedOrders.length,
      recordedGrns: grns.length,
      pendingGrns: pendingOrdersCount,
    };
  }, [approvedOrders.length, grns.length, pendingOrdersCount]);

  // Dynamic fallback for modal items if selectedGrn.items is missing or empty
  const modalItems = useMemo(() => {
    if (!selectedGrn) return [];
    if (Array.isArray(selectedGrn.items) && selectedGrn.items.length > 0) {
      return selectedGrn.items.map((it: any, idx: number) => {
        const ord = Number(it.orderedQty ?? it.quantity ?? 1);
        const rec = Number(it.receivedQty ?? it.invoicedQty ?? it.quantity ?? 1);
        const acc = it.acceptedQty != null ? Number(it.acceptedQty) : rec;
        const rej = it.rejectedQty != null ? Number(it.rejectedQty) : Math.max(0, rec - acc);
        return {
          id: it.id || `grn_item_${idx}`,
          itemName: it.itemName || it.description || it.name || 'Line Item',
          orderedQty: ord,
          receivedQty: rec,
          acceptedQty: acc,
          rejectedQty: rej,
          remarks: it.remarks || '—',
        };
      });
    }
    if (Array.isArray((selectedGrn as any).lineItems) && (selectedGrn as any).lineItems.length > 0) {
      return (selectedGrn as any).lineItems.map((it: any, idx: number) => {
        const ord = Number(it.orderedQty ?? it.quantity ?? it.poQty ?? 1);
        const rec = Number(it.receivedQty ?? it.invoicedQty ?? it.quantity ?? 1);
        const acc = it.acceptedQty != null ? Number(it.acceptedQty) : rec;
        const rej = it.rejectedQty != null ? Number(it.rejectedQty) : Math.max(0, rec - acc);
        return {
          id: it.id || `grn_item_${idx}`,
          itemName: it.itemName || it.description || it.name || 'Line Item',
          orderedQty: ord,
          receivedQty: rec,
          acceptedQty: acc,
          rejectedQty: rej,
          remarks: it.remarks || '—',
        };
      });
    }
    const targetPoId = String(selectedGrn.poId || selectedGrn.purchaseOrder?.id || '').toLowerCase();
    const targetPoNum = String(selectedGrn.purchaseOrder?.poNumber || '').toLowerCase();
    const matchedPo = poList.find(
      (p) =>
        (p.id && String(p.id).toLowerCase() === targetPoId) ||
        (p.poNumber && String(p.poNumber).toLowerCase() === targetPoNum)
    ) || selectedGrn.purchaseOrder;

    const rawPoItems = matchedPo?.items || (matchedPo as any)?.rfq?.items || [];
    if (Array.isArray(rawPoItems) && rawPoItems.length > 0) {
      return rawPoItems.map((it: any, idx: number) => {
        const ord = Number(it.quantity || it.orderedQty || 1);
        const rec = Number(it.quantity || it.receivedQty || it.invoicedQty || 1);
        const acc = it.acceptedQty != null ? Number(it.acceptedQty) : rec;
        const rej = it.rejectedQty != null ? Number(it.rejectedQty) : Math.max(0, rec - acc);
        return {
          id: it.id || `po_item_${idx}`,
          itemName: it.itemName || it.description || it.name || (matchedPo as any)?.title || 'Order Item',
          orderedQty: ord,
          receivedQty: rec,
          acceptedQty: acc,
          rejectedQty: rej,
          remarks: 'From Linked Purchase Order',
        };
      });
    }
    return [
      {
        id: 'default_item_1',
        itemName: 'Line Item',
        orderedQty: 1,
        receivedQty: 1,
        acceptedQty: 1,
        rejectedQty: 0,
        remarks: 'Inspected & Verified',
      },
    ];
  }, [selectedGrn, poList]);

  return (
    <PageFrame>
      <PageLead
        title="Goods Receipt Note (GRN) Management"
        description="Record physical goods receipts against POs or auto-fill from Vendor Invoices with direct posting & 3-way matching."
        action={
          <Button
            type="button"
            disabled={!canCreateGRN}
            onClick={() => navigate('/procurement/create-company-grn')}
          >
            <Plus className="size-4" /> New GRN Entry
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <MetricCard
          role="button"
          tabIndex={0}
          aria-pressed={kpiFilter === 'ALL'}
          className={cn(
            'cursor-pointer transition-all duration-200 hover:shadow-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
            kpiFilter === 'ALL' && 'border-primary/40 ring-2 ring-primary/10 bg-primary/[0.02]'
          )}
          onClick={() => setKpiFilter('ALL')}
          icon={ShoppingCart}
          label="Total Approved Orders"
          value={kpis.totalOrders}
          detail="Click to view all approved purchase orders"
          tone="primary"
        />
        <MetricCard
          role="button"
          tabIndex={0}
          aria-pressed={kpiFilter === 'PENDING'}
          className={cn(
            'cursor-pointer transition-all duration-200 hover:shadow-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
            kpiFilter === 'PENDING' && 'border-amber-500/40 ring-2 ring-amber-500/10 bg-amber-500/[0.02]'
          )}
          onClick={() => setKpiFilter('PENDING')}
          icon={Truck}
          label="Orders Pending GRN Entry"
          value={kpis.pendingGrns}
          detail="Click to view orders awaiting GRN inspection"
          tone="warning"
        />
        <MetricCard
          role="button"
          tabIndex={0}
          aria-pressed={kpiFilter === 'GRN'}
          className={cn(
            'cursor-pointer transition-all duration-200 hover:shadow-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
            kpiFilter === 'GRN' && 'border-emerald-500/40 ring-2 ring-emerald-500/10 bg-emerald-500/[0.02]'
          )}
          onClick={() => setKpiFilter('GRN')}
          icon={PackageCheck}
          label="Recorded GRNs"
          value={kpis.recordedGrns}
          detail="Click to view verified Goods Receipt Notes"
          tone="success"
        />
      </div>

      {/* Search & Filter Toolbar matching RFQ */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-xl">
          <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-11 rounded-xl pl-10 pr-10"
            type="text"
            placeholder={
              kpiFilter === 'GRN'
                ? 'Search recorded Goods Receipt Notes by GRN #, PO #, or supplier name...'
                : 'Search approved orders by PO # or supplier name...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {kpiFilter !== 'GRN' ? (
        <Card className="overflow-hidden border border-border/80 shadow-sm">
          {poLoading ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
              <div className="size-6 animate-spin rounded-full border-2 border-primary/20 border-t-primary" />
              Loading Purchase Orders…
            </div>
          ) : filteredPOs.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title={kpiFilter === 'PENDING' ? 'No Orders Pending GRN Entry' : 'No Purchase Orders Found'}
              description={search ? 'Try adjusting your search query.' : 'Once purchase orders are generated, they will appear here.'}
              action={search ? <Button variant="secondary" onClick={() => setSearch('')}>Clear search</Button> : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <LandingTable key="company-grn-orders" preferenceKey="company-grn-orders" columns={COMPANY_GRN_ORDERS_COLUMNS} className="w-full min-w-[800px] border-collapse text-left text-sm">
                <thead className="border-b border-border/70 bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3.5">PO Number</th>
                    <th className="px-5 py-3.5">Supplier / Vendor</th>
                    <th className="px-5 py-3.5 font-right">Total Value</th>
                    <th className="px-5 py-3.5">Order Date</th>
                    <th className="px-5 py-3.5">Inbound Dispatch Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {paginatedPOs.map((po) => {
                    const poNum = String(po?.poNumber || '');
                    const vName =
                      typeof po?.vendor === 'object' && po?.vendor?.name
                        ? String(po.vendor.name)
                        : typeof po?.vendor === 'string'
                        ? po.vendor
                        : 'Supplier';

                    const poIdStr = String(po?.id || '').toLowerCase();
                    const poNumStr = String(po?.poNumber || '').toLowerCase();
                    const hasGrn = (poIdStr && posWithGrn.has(poIdStr)) || (poNumStr && posWithGrn.has(poNumStr));
                    const inbound = inboundShipmentMap.get(poIdStr) || inboundShipmentMap.get(poNumStr);
                    const hasInbound = Boolean(inbound || (po as any).dispatchNoteNumber || (po as any).vendorDispatchNoteNumber);

                    return (
                      <tr key={String(po.id)} className="transition-colors hover:bg-muted/30">
                        <td className="px-5 py-4 font-bold text-primary">{poNum}</td>
                        <td className="px-5 py-4 font-medium text-foreground">
                          <div className="flex items-center gap-2.5">
                            <div className="grid size-7 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                              {vName.slice(0, 2).toUpperCase()}
                            </div>
                            <span>{vName}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4 font-semibold tabular-nums text-foreground">{formatAmount(po.totalAmount, companyDefaultCurrency)}</td>
                        <td className="px-5 py-4 text-xs text-muted-foreground">{formatDate(po.createdAt)}</td>
                        <td className="px-5 py-4">
                          {hasInbound ? (
                            <Badge variant="outline" className="gap-1.5 border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold text-xs">
                              <Truck className="size-3 text-emerald-500" />
                              {inbound?.type === 'INVOICE'
                                ? `Invoice: ${inbound.refNumber}`
                                : (inbound?.totalDispatches || 0) > 1
                                ? `${inbound?.totalDispatches} Dispatches (${inbound?.dispatchNumbers.join(', ')})`
                                : `Dispatch: ${inbound?.refNumber || 'Dispatched'}`}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="gap-1.5 border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400 font-medium text-xs">
                              <Clock className="size-3 text-amber-500" /> Awaiting Vendor Dispatch
                            </Badge>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {hasGrn && !inbound?.hasPendingDispatch ? (
                              <Button
                                variant="outline"
                                size="sm"
                                className="gap-1.5 border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
                                onClick={() => setKpiFilter('GRN')}
                              >
                                <CheckCircle2 className="size-3.5 text-emerald-500" /> GRN Created
                              </Button>
                            ) : hasInbound ? (
                              <Button
                                type="button"
                                disabled={!canCreateGRN}
                                onClick={() => {
                                  const pendingDn = inbound?.pendingDispatches?.[0] || '';
                                  const dnQuery = pendingDn ? `&dnId=${encodeURIComponent(pendingDn)}` : '';
                                  navigate(`/procurement/create-company-grn?poId=${encodeURIComponent(po.poNumber || po.id)}${dnQuery}`, { state: { po } });
                                }}
                              >
                                <Plus className="size-4" /> Create GRN
                                {inbound && inbound.totalDispatches > 1 && (
                                  <span className="ml-1 text-[11px] opacity-80">
                                    ({inbound.receivedDispatches.length}/{inbound.totalDispatches})
                                  </span>
                                )}
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                variant="secondary"
                                className="opacity-60 cursor-not-allowed text-xs"
                                onClick={() => alert(`Cannot create GRN yet: The vendor has not submitted a Dispatch Note or Invoice for PO #${po.poNumber}.`)}
                              >
                                <Clock className="size-3.5" /> Awaiting Dispatch
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </LandingTable>
            </div>
          )}
          <TablePagination
            currentPage={safePoPage}
            totalItems={filteredPOs.length}
            perPage={perPage}
            onPageChange={setCurrentPage}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden border border-border/80 shadow-sm">
          {grnLoading ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
              <div className="size-6 animate-spin rounded-full border-2 border-primary/20 border-t-primary" />
              Loading Goods Receipt Notes (GRNs)…
            </div>
          ) : filteredGRNs.length === 0 ? (
            <EmptyState
              icon={PackageCheck}
              title="No GRNs Recorded Yet"
              description="Click 'Total Approved Orders' card above or 'New GRN Entry' button to record a goods receipt note."
            />
          ) : (
            <div className="overflow-x-auto">
              <LandingTable key="company-grn-records" preferenceKey="company-grn-records" columns={COMPANY_GRN_RECORDS_COLUMNS} className="w-full min-w-[850px] border-collapse text-left text-sm">
                <thead className="border-b border-border/70 bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3.5">GRN Number</th>
                    <th className="px-5 py-3.5">Linked PO Number</th>
                    <th className="px-5 py-3.5">Supplier / Vendor</th>
                    <th className="px-5 py-3.5">Received Date</th>
                    <th className="px-5 py-3.5">Items Count</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {paginatedGRNs.map((grn) => {
                    const poObj = poList.find(
                      (p) => String(p.id) === String(grn.poId) || String(p.poNumber) === String(grn.purchaseOrder?.poNumber)
                    );

                    const itemsCount =
                      (grn.items && grn.items.length > 0)
                        ? grn.items.length
                        : (poObj?.items && poObj.items.length > 0)
                        ? poObj.items.length
                        : (grn.purchaseOrder && (grn.purchaseOrder as any).items && (grn.purchaseOrder as any).items.length > 0)
                        ? (grn.purchaseOrder as any).items.length
                        : 1;

                    return (
                      <tr key={grn.id} className="transition-colors hover:bg-muted/30">
                        <td className="px-5 py-4 font-bold text-primary">{grn.grnNumber}</td>
                        <td className="px-5 py-4 font-medium">{grn.purchaseOrder?.poNumber || '—'}</td>
                        <td className="px-5 py-4 font-medium text-foreground">{grn.purchaseOrder?.vendor?.name || 'Supplier'}</td>
                        <td className="px-5 py-4 text-xs text-muted-foreground">{new Date(grn.receivedDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</td>
                        <td className="px-5 py-4">
                          <Badge variant="outline" className="font-normal text-xs bg-secondary/50">
                            {itemsCount} line item(s)
                          </Badge>
                        </td>
                        <td className="px-5 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {(() => {
                              const grnPoIdKey = String(grn.poId || grn.purchaseOrder?.id || '').toLowerCase().trim();
                              const grnPoNumKey = String(grn.purchaseOrder?.poNumber || '').toLowerCase().trim();
                              const grnInbound = inboundShipmentMap.get(grnPoIdKey) || inboundShipmentMap.get(grnPoNumKey);
                              if (!grnInbound?.hasPendingDispatch) return null;
                              const nextPendingDn = grnInbound.pendingDispatches?.[0] || '';
                              const dnQuery = nextPendingDn ? `&dnId=${encodeURIComponent(nextPendingDn)}` : '';
                              return (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={!canCreateGRN}
                                  className="gap-1.5 font-semibold text-xs border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                                  onClick={() =>
                                    navigate(
                                      `/procurement/create-grn?poId=${encodeURIComponent(
                                        String(grn.poId || grn.purchaseOrder?.id || grn.purchaseOrder?.poNumber || '')
                                      )}${dnQuery}`
                                    )
                                  }
                                  title={`Record GRN for pending dispatch ${nextPendingDn}`}
                                >
                                  <Plus className="size-3.5" /> Record Next GRN
                                </Button>
                              );
                            })()}
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1.5"
                              onClick={() => setSelectedGrn(grn)}
                            >
                              <Eye className="size-3.5" /> View Details
                            </Button>
                            {(() => {
                              const linkedInvoice = getGrnInvoice(grn);
                              const isInvoiced = Boolean(linkedInvoice);

                              if (isInvoiced) {
                                return (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled
                                    className="gap-1.5 font-medium text-xs opacity-60 cursor-not-allowed bg-muted/30 text-muted-foreground border-border/60 hover:bg-muted/30 select-none"
                                    title={`Invoice already created: ${linkedInvoice?.invoiceNumber || ''}`}
                                  >
                                    <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0" /> Invoice Created
                                  </Button>
                                );
                              }

                              return (
                                <Button
                                  variant="default"
                                  size="sm"
                                  className="gap-1.5 font-semibold text-xs bg-primary hover:bg-primary/90 text-primary-foreground"
                                  onClick={() =>
                                    navigate(
                                      `/procurement/create-purchase-invoice?poId=${
                                        grn.poId || grn.purchaseOrder?.id || grn.purchaseOrder?.poNumber
                                      }&grnId=${grn.id || grn.grnNumber}`
                                    )
                                  }
                                >
                                  <Receipt className="size-3.5" /> Create Invoice
                                </Button>
                              );
                            })()}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </LandingTable>
            </div>
          )}
          <TablePagination
            currentPage={safeGrnPage}
            totalItems={filteredGRNs.length}
            perPage={perPage}
            onPageChange={setCurrentPage}
          />
        </Card>
      )}

      {/* Details Modal */}
      <Dialog open={!!selectedGrn} onOpenChange={(open) => { if (!open) setSelectedGrn(null); }}>
        {selectedGrn && (
          <DialogContent className="max-w-3xl">
            <DialogHeader className="pr-10">
              <DialogTitle>{selectedGrn.grnNumber}</DialogTitle>
              <DialogDescription>
                Linked PO: {selectedGrn.purchaseOrder?.poNumber} | Supplier: {selectedGrn.purchaseOrder?.vendor?.name}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Received Items Breakdown</h4>
              <div className="overflow-hidden rounded-xl border border-border/70">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border/70 bg-muted/40 font-semibold text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Item Name</th>
                      <th className="px-3 py-2 text-center">Ordered Qty</th>
                      <th className="px-3 py-2 text-center">Received Qty</th>
                      <th className="px-3 py-2 text-center text-emerald-600 dark:text-emerald-400">Accepted Qty</th>
                      <th className="px-3 py-2 text-center text-destructive">Rejected Qty</th>
                      <th className="px-3 py-2">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {modalItems.map((it: any) => (
                      <tr key={it.id}>
                        <td className="px-3 py-2.5 font-medium">{it.itemName}</td>
                        <td className="px-3 py-2.5 text-center text-muted-foreground">{it.orderedQty}</td>
                        <td className="px-3 py-2.5 text-center font-bold text-primary">{it.receivedQty}</td>
                        <td className="px-3 py-2.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{it.acceptedQty}</td>
                        <td className="px-3 py-2.5 text-center font-bold text-destructive">{it.rejectedQty}</td>
                        <td className="px-3 py-2.5 text-muted-foreground">{it.remarks || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  {modalItems.length > 1 && (
                    <tfoot className="border-t-2 border-border/80 bg-muted/20 font-semibold text-xs">
                      <tr>
                        <td className="px-3 py-2 text-foreground font-bold">Total</td>
                        <td className="px-3 py-2 text-center text-muted-foreground">
                          {modalItems.reduce((acc: number, it: any) => acc + (Number(it.orderedQty) || 0), 0)}
                        </td>
                        <td className="px-3 py-2 text-center font-bold text-primary">
                          {modalItems.reduce((acc: number, it: any) => acc + (Number(it.receivedQty) || 0), 0)}
                        </td>
                        <td className="px-3 py-2 text-center font-bold text-emerald-600 dark:text-emerald-400">
                          {modalItems.reduce((acc: number, it: any) => acc + (Number(it.acceptedQty) || 0), 0)}
                        </td>
                        <td className="px-3 py-2 text-center font-bold text-destructive">
                          {modalItems.reduce((acc: number, it: any) => acc + (Number(it.rejectedQty) || 0), 0)}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">—</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {selectedGrn.notes && (
                <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-xs">
                  <span className="font-semibold text-foreground">Notes / Remarks:</span>
                  <p className="mt-1 text-muted-foreground">{selectedGrn.notes}</p>
                </div>
              )}
            </div>

            <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
              {(() => {
                const modalInvoice = selectedGrn ? getGrnInvoice(selectedGrn) : null;
                const isModalInvoiced = Boolean(modalInvoice);

                if (isModalInvoiced) {
                  return (
                    <Button
                      type="button"
                      disabled
                      variant="outline"
                      className="gap-1.5 font-medium opacity-60 cursor-not-allowed bg-muted/30 text-muted-foreground border-border/60"
                      title={`Invoice already created: ${modalInvoice?.invoiceNumber || ''}`}
                    >
                      <CheckCircle2 className="size-4 text-emerald-500 shrink-0" /> Invoice Created ({modalInvoice?.invoiceNumber})
                    </Button>
                  );
                }

                return (
                  <Button
                    type="button"
                    className="gap-1.5 font-bold"
                    onClick={() => {
                      const poRef = selectedGrn.poId || selectedGrn.purchaseOrder?.id || selectedGrn.purchaseOrder?.poNumber;
                      navigate(`/procurement/create-purchase-invoice?poId=${poRef}&grnId=${selectedGrn.id || selectedGrn.grnNumber}`);
                    }}
                  >
                    <Receipt className="size-4" /> Create Purchase Invoice
                  </Button>
                );
              })()}
              <Button variant="secondary" onClick={() => setSelectedGrn(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </PageFrame>
  );
}

const COMPANY_GRN_ORDERS_COLUMNS: LandingColumn[] = [
  { key: 'po', label: 'PO number', defaultVisible: true, required: true },
  { key: 'supplier', label: 'Supplier / Vendor', defaultVisible: true },
  { key: 'value', label: 'Total value', defaultVisible: true },
  { key: 'date', label: 'Order date', defaultVisible: true },
  { key: 'dispatch', label: 'Inbound Dispatch Status', defaultVisible: true },
  { key: 'actions', label: 'Actions', defaultVisible: true, pinned: 'end' },
];

const COMPANY_GRN_RECORDS_COLUMNS: LandingColumn[] = [
  { key: 'grn', label: 'GRN number', defaultVisible: true, required: true },
  { key: 'po', label: 'Linked PO number', defaultVisible: true },
  { key: 'supplier', label: 'Supplier / Vendor', defaultVisible: true },
  { key: 'date', label: 'Received date', defaultVisible: true },
  { key: 'items', label: 'Items count', defaultVisible: true },
  { key: 'actions', label: 'Actions', defaultVisible: true, pinned: 'end' },
];
