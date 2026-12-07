import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { rfqService } from '../../services/rfqService';
import { contractService } from '../../services/contractService';
import { purchaseRequisitionService, type PurchaseRequisition, type PurchaseRequisitionItem } from '../../services/purchaseRequisitionService';
import { erpService, type ERPStockItem } from '../../services/erpService';
import { apiRequest } from '../../api/client';
import { MessageStrip } from '../../components/shared/MessageStrip';
import { useCurrency, CurrencySelector } from '../../components/shared/CurrencyMaster';
import { sseClient } from '../../services/sseClient';
import {
  Save, Eye, FileText, Printer, Send, ArrowLeft, Plus, Trash2,
  ShoppingCart, Building2, Truck, ClipboardList, Hash, DollarSign,
  Percent, Calculator, X, Loader2, AlertTriangle, Settings,
  AlertCircle, Download, FileCheck, ShieldAlert, CheckCircle2, PieChart, IndianRupee, Pencil,
  ArrowLeftRight, Globe, Receipt, Check, ChevronDown, Layers,
} from 'lucide-react';
import { companySettingsService, type Warehouse, type PaymentTerm, type PaymentPlan, type Unit } from '../../services/companySettingsService';
import CustomPaymentPlanModal from '../../components/vendor/CustomPaymentPlanModal';
import '../../components/vendor/vendor-rfq-workspace.css';
import { useBranding } from '../../context/BrandingContext';
import PriorityBadge from '../../components/shared/PriorityBadge';
import PurchaseOrderDocument from '../../components/purchase-orders/PurchaseOrderDocument';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { useAuth } from '../../context/AuthContext';
import ActionSendingOverlay from '../../components/shared/ActionSendingOverlay';
import { DetailSkeleton } from '../../components/shared/Skeleton';
import PhoneInput from '../../components/shared/PhoneInput';
import { COUNTRY_CODES } from '../../config/countryCodes';
import { DataEntryFlexiFields, normalizeFlexiFieldList } from '../../components/shared/DataEntryFlexiFields';
import './PurchaseRequisitionPage.css';

// ─── Helper ─────────────────────────────────────────────────

function detectCountryCode(fullPhone: string = '', fallback: string = '+91'): string {
  const trimmed = (fullPhone || '').trim();
  if (!trimmed) return fallback;
  const matched = COUNTRY_CODES.find(cc => trimmed.startsWith(cc.dial));
  return matched ? matched.dial : fallback;
}

function getPhoneNumberOnly(fullPhone: string = '', countryCode: string = '+91'): string {
  const trimmed = (fullPhone || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith(countryCode)) {
    return trimmed.slice(countryCode.length).trim();
  }
  const matched = COUNTRY_CODES.find(cc => trimmed.startsWith(cc.dial));
  if (matched) {
    return trimmed.slice(matched.dial.length).trim();
  }
  return trimmed;
}

function generatePONumber(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const seq = String(Math.floor(Math.random() * 9000) + 1000);
  return `PO-${year}${month}${day}-${seq}`;
}

function calcItemTotal(
  item: Partial<PurchaseRequisitionItem>,
  currentTaxMode: 'NONE' | 'LINE_ITEM' | 'TOTAL_AMOUNT' = 'NONE'
): number {
  const qty = Number(item.quantity) || 0;
  const price = Number(item.unitPrice) || 0;
  const base = price * qty;
  if (currentTaxMode === 'LINE_ITEM' && (Number(item.taxPercent) || 0) > 0) {
    return Math.round(base * (1 + (Number(item.taxPercent) || 0) / 100) * 100) / 100;
  }
  return base;
}

function sanitizePrItems(rawItems: any[]): PurchaseRequisitionItem[] {
  return (rawItems || []).map((i: any, idx: number) => {
    let itemName = (i.itemName || i.name || '').trim();
    let description = (i.description || '').trim();
    if (!itemName) {
      if (description.includes(' - ')) {
        const parts = description.split(' - ');
        itemName = parts[0].trim();
        description = parts.slice(1).join(' - ').trim();
      } else {
        itemName = description || `Item ${idx + 1}`;
        description = '';
      }
    } else if (description.toLowerCase() === itemName.toLowerCase()) {
      description = '';
    }
    const hasDesc = Boolean(i.showDescription ?? (description && description.length > 0));
    return {
      ...i,
      itemNo: i.itemNo || idx + 1,
      itemCode: i.itemCode || `ITEM-00${idx + 1}`,
      itemName,
      description,
      showDescription: hasDesc,
      quantity: Number(i.quantity) || 0,
      unit: i.unit || 'Pcs',
      unitPrice: Number(i.unitPrice) || 0,
      taxPercent: Number(i.taxPercent) || 0,
      discount: Number(i.discount) || 0,
      total: calcItemTotal({ quantity: Number(i.quantity) || 0, unitPrice: Number(i.unitPrice) || 0 }),
    };
  });
}

function formatCurrency(amount: number, currency?: string): string {
  const safeCurr = currency || (typeof window !== 'undefined' ? localStorage.getItem('company_default_currency') || 'KES' : 'KES');
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: safeCurr,
      minimumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${safeCurr} ${Number(amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  }
}

function getStatusLabel(status: string): string {
  const s = String(status || '').toUpperCase();
  const labels: Record<string, string> = {
    DRAFT: 'Draft',
    PENDING_APPROVAL: 'Pending Approval',
    APPROVED: 'Completed',
    SENT_TO_VENDOR: 'Sent to Vendor',
    RETURNED: 'Returned for Re-Review',
    RE_REVIEW: 'Returned for Re-Review',
    RETURN_FOR_RE_REVIEW: 'Returned for Re-Review',
    REVISION_REQUESTED: 'Returned for Re-Review',
  };
  return labels[s] || status.replace(/_/g, ' ');
}

// ─── Component ──────────────────────────────────────────────

export default function PurchaseRequisitionPage() {
  const { rfqId } = useParams<{ rfqId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const contractId = searchParams.get('contractId');
  const { roles, hasPermission } = useAuth();
  const canCreatePO = hasPermission('PO Creation', 'canCreate') || hasPermission('Goods Received Note', 'canCreate') || hasPermission('GRN', 'canCreate');
  const { formatAmount, companyDefaultCurrency, convert } = useCurrency();
  const branding = useBranding();

  const [pr, setPr] = useState<PurchaseRequisition | null>(null);
  const isPrEditable = !pr || ['DRAFT', 'RETURNED', 'RE_REVIEW', 'RETURN_FOR_RE_REVIEW', 'REVISION_REQUESTED'].includes(String(pr.status || '').toUpperCase());
  const isReadOnly = searchParams.get('mode') === 'view' || searchParams.get('readOnly') === 'true' || Boolean((location.state as any)?.readOnly) || !isPrEditable;
  const isFormDisabled = isReadOnly || !canCreatePO;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<'draft' | 'approval' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [contractData, setContractData] = useState<any>(null);
  const [contractBalance, setContractBalance] = useState<{ contractValue: number; consumedValue: number; remainingValue: number; currency: string } | null>(null);
  const [poCreated, setPoCreated] = useState(false);

  // Print / PDF state
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const printAreaRef = useRef<HTMLDivElement>(null);

  // Send to Vendor modal
  const [showSendModal, setShowSendModal] = useState(false);
  const [sendTo, setSendTo] = useState('');
  const [sendCc, setSendCc] = useState('');
  const [sendSubject, setSendSubject] = useState('');
  const [sendMessage, setSendMessage] = useState('');
  const [sending, setSending] = useState(false);

  useBodyScrollLock(showSendModal || showPreviewModal);

  // Validation
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [itemValidationErrors, setItemValidationErrors] = useState<Record<number, Record<string, string>>>({});


  // Clear errors when user edits fields
  const clearFieldError = useCallback((field: string) => {
    setValidationErrors(prev => {
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
  }, []);

  const clearItemError = useCallback((idx: number, field: string) => {
    setItemValidationErrors(prev => {
      const copy = { ...prev };
      if (copy[idx]) {
        const iCopy = { ...copy[idx] };
        delete iCopy[field];
        if (Object.keys(iCopy).length === 0) delete copy[idx];
        else copy[idx] = iCopy;
      }
      return copy;
    });
  }, []);

  // Tax Mode state: 'NONE' | 'LINE_ITEM' | 'TOTAL_AMOUNT'
  const [taxMode, setTaxMode] = useState<'NONE' | 'LINE_ITEM' | 'TOTAL_AMOUNT'>('NONE');
  const [totalTaxRate, setTotalTaxRate] = useState<number>(5);
  const [taxMenuOpen, setTaxMenuOpen] = useState(false);
  const taxMenuRef = useRef<HTMLDivElement>(null);

  // Close tax menu on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (taxMenuRef.current && !taxMenuRef.current.contains(event.target as Node)) {
        setTaxMenuOpen(false);
      }
    }
    if (taxMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [taxMenuOpen]);

  // Country Codes for Phone Inputs
  const [companyCountryCode, setCompanyCountryCode] = useState('+91');
  const [vendorCountryCode, setVendorCountryCode] = useState('+91');
  const [shipToCountryCode, setShipToCountryCode] = useState('+91');

  // Company settings & Warehouses for auto-fill
  const [companyProfile, setCompanyProfile] = useState<Record<string, any> | null>(null);
  const [vendorsList, setVendorsList] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('');

  // Payment Terms & Custom Payment Plans state
  const [paymentTermsList, setPaymentTermsList] = useState<PaymentTerm[]>([]);
  const [unitsList, setUnitsList] = useState<Unit[]>([]);

  const unitOptions = useMemo(() => {
    if (!unitsList || unitsList.length === 0) {
      return ['Pcs', 'Kg', 'Ltr', 'Mtr', 'Box', 'Set'];
    }
    const seen = new Set<string>();
    const options: string[] = [];
    unitsList.forEach((u) => {
      const val = u.abbreviation?.trim() || u.name?.trim();
      if (val && !seen.has(val.toLowerCase())) {
        seen.add(val.toLowerCase());
        options.push(val);
      }
    });
    return options.length > 0 ? options : ['Pcs', 'Kg', 'Ltr', 'Mtr', 'Box', 'Set'];
  }, [unitsList]);
  const [customPlans, setCustomPlans] = useState<PaymentPlan[]>([]);
  const [selectedPaymentPlanId, setSelectedPaymentPlanId] = useState<string | null>(null);
  const [showCustomPlanModal, setShowCustomPlanModal] = useState(false);
  const [editPlan, setEditPlan] = useState<PaymentPlan | null>(null);
  const [showViewPlanModal, setShowViewPlanModal] = useState(false);
  const [deleteConfirmPlanId, setDeleteConfirmPlanId] = useState<string | null>(null);
  const [isDeletingPlan, setIsDeletingPlan] = useState(false);
  const [deletePlanError, setDeletePlanError] = useState<string | null>(null);
  const [planSaving, setPlanSaving] = useState(false);

  useEffect(() => {
    apiRequest<{ vendors?: any[]; data?: any[] }>('/vendors')
      .then((res) => {
        const list = res.vendors || res.data || [];
        setVendorsList(list);
        setPr((prev) => {
          if (!prev) return prev;
          if (!prev.vendorAddress && prev.vendorName) {
            const v = list.find((item: any) =>
              (item.name && item.name.toLowerCase().trim() === prev.vendorName.toLowerCase().trim()) ||
              item.id === (prev as any).vendorId ||
              item.id === (prev as any).selectedVendorId
            );
            if (v && (v.address || v.location)) {
              return {
                ...prev,
                vendorAddress: v.address || v.location || prev.vendorAddress,
                vendorPhone: prev.vendorPhone || v.phone,
                vendorEmail: prev.vendorEmail || v.email,
                vendorGstVat: prev.vendorGstVat || v.gstNumber || v.panNumber,
              };
            }
          }
          return prev;
        });
      })
      .catch(() => {});

    companySettingsService.listWarehouses(true)
      .then((whs) => {
        const list = whs || [];
        setWarehouses(list);
        if (list.length > 0) {
          const defWh = list.find(w => w.isDefault && w.isActive) || list.find(w => w.isActive) || list[0];
          if (defWh) {
            const whLabel = defWh.code ? `${defWh.code} — ${defWh.name}` : defWh.name;
            const fullAddress = [defWh.address, defWh.city, defWh.country].filter(Boolean).join(', ');
            if (defWh.phone) {
              setShipToCountryCode(detectCountryCode(defWh.phone, '+91'));
            }
            setPr(prev => {
              if (!prev) {
                setSelectedWarehouseId(defWh.id);
                return prev;
              }
              if (!prev.shipToWarehouse || prev.shipToWarehouse.trim() === '') {
                setSelectedWarehouseId((prevId) => (prevId === '__custom__' ? '__custom__' : defWh.id));
                // Only default if not explicitly set to custom
                return {
                  ...prev,
                  shipToWarehouse: whLabel,
                  shipToAddress: fullAddress || prev.shipToAddress,
                  shipToContact: defWh.contactPerson || prev.shipToContact,
                  shipToPhone: defWh.phone || prev.shipToPhone,
                };
              }
              const matchedWh = list.find(w => `${w.code} — ${w.name}` === prev.shipToWarehouse || w.name === prev.shipToWarehouse);
              if (matchedWh) {
                setSelectedWarehouseId(matchedWh.id);
              } else {
                setSelectedWarehouseId('__custom__');
              }
              return prev;
            });
          }
        }
      })
      .catch(() => {});

    companySettingsService.listPaymentTerms()
      .then((terms) => {
        if (terms && terms.length > 0) {
          setPaymentTermsList(terms.filter((t) => t.isActive));
        } else {
          setPaymentTermsList([
            { id: '1', name: 'Net 15', isActive: true } as any,
            { id: '2', name: 'Net 30', isActive: true } as any,
            { id: '3', name: 'Net 45', isActive: true } as any,
            { id: '4', name: 'Net 60', isActive: true } as any,
            { id: '5', name: 'Cash on Delivery', isActive: true } as any,
            { id: '6', name: 'Advance Payment', isActive: true } as any,
          ]);
        }
      })
      .catch(() => {
        setPaymentTermsList([
          { id: '1', name: 'Net 15', isActive: true } as any,
          { id: '2', name: 'Net 30', isActive: true } as any,
          { id: '3', name: 'Net 45', isActive: true } as any,
          { id: '4', name: 'Net 60', isActive: true } as any,
          { id: '5', name: 'Cash on Delivery', isActive: true } as any,
          { id: '6', name: 'Advance Payment', isActive: true } as any,
        ]);
      });

    companySettingsService.listPaymentPlans()
      .then((plans) => {
        if (plans && Array.isArray(plans)) {
          setCustomPlans(plans);
        }
      })
      .catch(() => {});

    companySettingsService.listUnits()
      .then((units) => {
        if (units && Array.isArray(units)) {
          setUnitsList(units.filter((u) => u.isActive !== false));
        }
      })
      .catch(() => {});
  }, []);

  // Auto-sync warehouse to pr if warehouse is selected or default exists but pr.shipToWarehouse is empty
  useEffect(() => {
    if (!pr || isReadOnly) return;
    if (selectedWarehouseId === '__custom__') return;
    if (warehouses.length > 0 && (!pr.shipToWarehouse || !pr.shipToWarehouse.trim())) {
      const defWh = warehouses.find(w => w.id === selectedWarehouseId) 
        || warehouses.find(w => w.isDefault && w.isActive) 
        || warehouses.find(w => w.isActive) 
        || warehouses[0];
      if (defWh) {
        setSelectedWarehouseId(defWh.id);
        const whLabel = defWh.code ? `${defWh.code} — ${defWh.name}` : defWh.name;
        const fullAddress = [defWh.address, defWh.city, defWh.country].filter(Boolean).join(', ');
        if (defWh.phone) {
          setShipToCountryCode(detectCountryCode(defWh.phone, '+91'));
        }
        setPr(prev => prev ? {
          ...prev,
          shipToWarehouse: whLabel,
          shipToAddress: fullAddress || prev.shipToAddress,
          shipToContact: defWh.contactPerson || prev.shipToContact,
          shipToPhone: defWh.phone || prev.shipToPhone,
        } : null);
      }
    }
  }, [warehouses, pr?.shipToWarehouse, selectedWarehouseId, isReadOnly]);

  const selectedCustomPlan = useMemo(() => {
    if (selectedPaymentPlanId) {
      return customPlans.find((p) => p.id === selectedPaymentPlanId) || null;
    }
    const snap = (pr as any)?.paymentPlanSnapshot;
    if (snap && Array.isArray(snap) && snap.length > 0) {
      return {
        id: 'snapshot',
        name: pr?.paymentTerms || 'Custom Payment Plan',
        milestones: snap.map((m: any, i: number) => ({ id: m.id || `ms_${i}`, title: m.title, percentage: m.percentage })),
      };
    }
    return null;
  }, [selectedPaymentPlanId, customPlans, pr?.paymentTerms, (pr as any)?.paymentPlanSnapshot]);

  // Fetch RFQ data on mount
  useEffect(() => {
    if (!rfqId) return;
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      try {
        // Try fetching existing PR first (only for non-contract PR view/edit)
        if (!contractId) {
          const existing = await purchaseRequisitionService.getByRfqId(rfqId);
          if (existing && existing.poNumber) {
            const items = sanitizePrItems(existing.items);
            const subtotal = items.reduce((s, i) => s + (i.quantity * i.unitPrice), 0);
            if ((existing as any).paymentPlanId) setSelectedPaymentPlanId((existing as any).paymentPlanId);
            if ((existing as any).paymentPlanSnapshot) {
              const snap = (existing as any).paymentPlanSnapshot;
              if (Array.isArray(snap) && snap.length > 0) {
                const planId = (existing as any).paymentPlanId || 'snapshot';
                setSelectedPaymentPlanId(planId);
                setCustomPlans((prev) => {
                  if (prev.some((p) => p.id === planId)) return prev;
                  return [{
                    id: planId,
                    name: existing.paymentTerms || 'Custom Payment Plan',
                    milestones: snap.map((m: any, idx: number) => ({ id: m.id || `ms_${idx}`, title: m.title, percentage: m.percentage })),
                  }, ...prev];
                });
              }
            }
            const hasLineTax = items.some(i => (Number(i.taxPercent) || 0) > 0);
            const initialTaxMode: 'NONE' | 'LINE_ITEM' | 'TOTAL_AMOUNT' = hasLineTax ? 'LINE_ITEM' : (Number((existing as any)?.taxTotal) > 0 ? 'TOTAL_AMOUNT' : 'NONE');
            setTaxMode(initialTaxMode);
            let initialTaxRate = 5;
            if (initialTaxMode === 'TOTAL_AMOUNT' && subtotal > 0) {
              initialTaxRate = Math.round(((Number((existing as any).taxTotal) / subtotal) * 100) * 10) / 10;
              setTotalTaxRate(initialTaxRate);
            }
            let initialTaxTotal = 0;
            if (initialTaxMode === 'LINE_ITEM') {
              initialTaxTotal = items.reduce((s, i) => s + ((Number(i.quantity) || 0) * (Number(i.unitPrice) || 0) * (Number(i.taxPercent) || 0)) / 100, 0);
            } else if (initialTaxMode === 'TOTAL_AMOUNT') {
              initialTaxTotal = (subtotal * initialTaxRate) / 100;
            }
            const grandTotal = Math.round((subtotal + initialTaxTotal) * 100) / 100;

            if (existing.shipToWarehouse) {
              const matchedWh = warehouses.find(w => `${w.code} — ${w.name}` === existing.shipToWarehouse || w.name === existing.shipToWarehouse);
              if (matchedWh) {
                setSelectedWarehouseId(matchedWh.id);
              } else {
                setSelectedWarehouseId('__custom__');
              }
            }

            setPr({
              ...existing,
              vendorFulfillmentAllowed: (existing as any)?.vendorFulfillmentAllowed || 'DISPATCH_AND_INVOICE',
              items: items.map(i => ({ ...i, total: calcItemTotal(i, initialTaxMode) })),
              subtotal,
              taxTotal: initialTaxTotal,
              discountTotal: Number(existing.discountTotal) || 0,
              shippingCharges: Number(existing.shippingCharges) || 0,
              otherCharges: Number(existing.otherCharges) || 0,
              grandTotal,
            });
            setLoading(false);
            return;
          }
        }

        // Fetch contract data if contractId provided or if RFQ is linked to a contract
        let contract: any = null;
        let resolvedContractId = contractId;

        if (!resolvedContractId && rfqId) {
          try {
            const listRes = await contractService.listContracts({ search: rfqId, limit: 10 });
            if (listRes.contracts && listRes.contracts.length > 0) {
              const matched = listRes.contracts.find(c => c.rfqId === rfqId || c.rfq?.id === rfqId);
              if (matched) resolvedContractId = matched.id;
            }
          } catch {}
        }

        if (resolvedContractId) {
          try {
            const contractResp = await contractService.getContract(resolvedContractId);
            contract = contractResp.contract;
            setContractData(contract);
            // Fetch contract balance for validation
            try {
              const balance = await contractService.getContractBalance(resolvedContractId);
              setContractBalance(balance);
            } catch {}
          } catch {}
        }

        // Fetch RFQ details to pre-fill (safely handle contract-only flow or missing RFQ)
        let rfqData: Record<string, any> = {};
        if (rfqId && !rfqId.startsWith('contract-')) {
          try {
            const rfq = await rfqService.getById(rfqId);
            if (rfq) rfqData = rfq as Record<string, any>;
          } catch {
            /* Fallback to contract details if RFQ load fails */
          }
        }

        // Fetch company profile
        let profile: Record<string, any> = {};
        try {
          profile = await companySettingsService.getCompanyProfile();
          setCompanyProfile(profile);
        } catch {
          if ((branding as any)?.profile) {
            profile = (branding as any).profile;
            setCompanyProfile(profile);
          }
        }

        // Build items from RFQ items + quotation items
        // Fetch the full quotation separately — RFQQuotationSummary doesn't include line items
        // Prefer the accepted/shortlisted quotation, fall back to first in array
        const quotationSummary = rfqData.quotations?.find(
          (q: any) => q.status === 'ACCEPTED' || q.status === 'SHORTLISTED'
        ) || rfqData.quotations?.[0];
        let quotation: Record<string, any> | null = quotationSummary || null;
        let quotItems: Array<Record<string, any>> = [];
        if (quotation?.id) {
          try {
            // Fetch full quotation with items — use apiRequest directly since
            // quotation IDs are MongoDB strings, not numbers
            const quot = await apiRequest<any>(`/quotations/${quotation.id}`);
            if (quot) {
              quotation = quot;
              quotItems = quot.items || [];
            }
          } catch {
            // Fallback: use whatever items we have from the summary
            quotItems = (quotation as any)?.items || [];
          }
        }
        const rfqItems = rfqData.lineItems || [];

        // Prefer contract items if available
        const useContractItems = contract?.items && contract.items.length > 0;
        let items: PurchaseRequisitionItem[] = useContractItems 
          ? contract.items.map((ci: any, idx: number) => {
              const name = ci.itemName || ci.name || `Item ${idx + 1}`;
              const desc = ci.description || '';
              return {
                itemNo: idx + 1,
                itemCode: ci.itemCode || `ITEM-00${idx + 1}`,
                itemName: name,
                description: desc,
                showDescription: Boolean(desc && desc.trim().length > 0),
                quantity: ci.quantity || 1,
                unit: ci.unit || 'Pcs',
                unitPrice: Number(ci.unitPrice) || 0,
                taxPercent: Number(ci.tax) > 0 ? Math.round((Number(ci.tax) / (Number(ci.unitPrice) * Number(ci.quantity))) * 100) : (contract?.taxPercentage || 0),
                discount: 0,
                total: 0,
              };
            })
          : rfqItems.map((ri: any, idx: number) => {
              const qi = quotItems.find((i: any) => i.rfqItemId === ri.id);
              const name = ri.itemName || ri.name || `Item ${idx + 1}`;
              const desc = ri.description || '';
              return {
                itemNo: idx + 1,
                itemCode: ri.itemCode || `ITEM-00${idx + 1}`,
                itemName: name,
                description: desc,
                showDescription: Boolean(desc && desc.trim().length > 0),
                quantity: ri.quantity || 0,
                unit: ri.unit || 'Pcs',
                unitPrice: qi ? Number(qi.unitPrice) : 0,
                taxPercent: 0,
                discount: 0,
                total: 0,
              };
            });

        // Fallback for contract POs with no pre-defined items array
        if (contract && items.length === 0 && (contract.contractValue || contractBalance?.remainingValue)) {
          const availValue = contractBalance?.remainingValue ?? contract.contractValue;
          items = [
            {
              itemNo: 1,
              itemCode: 'ITEM-001',
              itemName: contract.title || `Contract Items (${contract.contractNumber})`,
              description: '',
              showDescription: false,
              quantity: 1,
              unit: 'Lot',
              unitPrice: availValue,
              taxPercent: contract.taxPercentage || 0,
              discount: 0,
              total: 0,
            }
          ];
        }

        const hasLineTax = items.some(i => (Number(i.taxPercent) || 0) > 0);
        const initialTaxMode: 'NONE' | 'LINE_ITEM' | 'TOTAL_AMOUNT' = hasLineTax ? 'LINE_ITEM' : (Number((contract as any)?.taxPercentage) > 0 ? 'TOTAL_AMOUNT' : 'NONE');
        setTaxMode(initialTaxMode);
        let initialTaxRate = Number((contract as any)?.taxPercentage) || 5;
        if (initialTaxMode === 'TOTAL_AMOUNT') {
          setTotalTaxRate(initialTaxRate);
        }

        // Recalc totals
        items.forEach(i => { i.total = calcItemTotal(i, initialTaxMode); });

        const rawVendor = quotation?.vendor || rfqData.vendors?.[0] || contract?.vendor || {};
        const matchedVendorFromMaster = vendorsList.find((vl: any) =>
          vl.id === rawVendor.id ||
          vl.id === contract?.vendorId ||
          (rawVendor.name && vl.name?.toLowerCase().trim() === rawVendor.name?.toLowerCase().trim())
        );
        const vendor = matchedVendorFromMaster ? { ...matchedVendorFromMaster, ...rawVendor } : rawVendor;
        const resolvedVendorAddress = vendor?.address || (vendor as any)?.location || vendor?.registeredAddress || matchedVendorFromMaster?.address || matchedVendorFromMaster?.location || '';

        const subtotal = items.reduce((s, i) => s + (i.quantity * i.unitPrice), 0);
        let taxTotal = 0;
        if (initialTaxMode === 'LINE_ITEM') {
          taxTotal = items.reduce((s, i) => s + ((Number(i.quantity) || 0) * (Number(i.unitPrice) || 0) * (Number(i.taxPercent) || 0)) / 100, 0);
        } else if (initialTaxMode === 'TOTAL_AMOUNT') {
          taxTotal = (subtotal * initialTaxRate) / 100;
        }
        taxTotal = Math.round(taxTotal * 100) / 100;
        const discountTotal = 0;
        const grandTotal = Math.round((subtotal + taxTotal) * 100) / 100;

        // Build internal notes with contract reference
        const internalNotes = contract 
          ? `Purchase Order from Contract: ${contract.contractNumber}\nContract Value: ${contract.contractValue} ${contract.currency || ''}`
          : '';

        const compAddress = [
          profile?.companyAddress || (branding as any).companyAddress,
          profile?.companyCity || (branding as any).companyCity,
          profile?.companyState || (branding as any).companyState,
          profile?.companyCountry || (branding as any).companyCountry,
        ].filter(Boolean).join(', ') || profile?.companyAddress || (branding as any).companyAddress || '';

        const compWebsite = (branding as any).companyWebsite || profile?.companyWebsite || profile?.website || '';

        setPr({
          rfqId,
          poNumber: generatePONumber(),
          status: 'DRAFT',
          companyName: branding.companyName,
          companyAddress: compAddress,
          companyPhone: branding.companyPhone || profile?.phone || '',
          companyEmail: branding.companyEmail || profile?.email || '',
          companyWebsite: compWebsite,
          vendorName: vendor?.name || vendor?.companyName || contract?.vendor?.name || '',
          vendorAddress: resolvedVendorAddress,
          vendorContactPerson: vendor?.contactPerson || vendor?.name || contract?.vendor?.contactPerson || '',
          vendorPhone: vendor?.phone || vendor?.contactPhone || contract?.vendor?.phone || '',
          vendorEmail: vendor?.email || contract?.vendor?.email || '',
          vendorGstVat: vendor?.gstVat || vendor?.gstNumber || '',
          shipToCompany: branding.companyName,
          shipToWarehouse: (() => {
            const defWh = warehouses.find(w => w.id === selectedWarehouseId) || warehouses.find(w => w.isDefault && w.isActive) || warehouses.find(w => w.isActive) || warehouses[0];
            return defWh ? (defWh.code ? `${defWh.code} — ${defWh.name}` : defWh.name) : '';
          })(),
          shipToAddress: (() => {
            const defWh = warehouses.find(w => w.id === selectedWarehouseId) || warehouses.find(w => w.isDefault && w.isActive) || warehouses.find(w => w.isActive) || warehouses[0];
            return defWh ? ([defWh.address, defWh.city, defWh.country].filter(Boolean).join(', ') || compAddress) : compAddress;
          })(),
          shipToContact: (() => {
            const defWh = warehouses.find(w => w.id === selectedWarehouseId) || warehouses.find(w => w.isDefault && w.isActive) || warehouses.find(w => w.isActive) || warehouses[0];
            return defWh?.contactPerson || '';
          })(),
          shipToPhone: (() => {
            const defWh = warehouses.find(w => w.id === selectedWarehouseId) || warehouses.find(w => w.isDefault && w.isActive) || warehouses.find(w => w.isActive) || warehouses[0];
            return defWh?.phone || '';
          })(),
          poDate: new Date().toISOString().slice(0, 10),
          currency: contract?.currency || rfqData.currency || companyDefaultCurrency || 'KES',
          requisitioner: '',
          shipVia: 'Surface',
          fob: 'Destination',
          paymentTerms: contract?.paymentTerms || quotation?.paymentTerms || rfqData.paymentTerms || 'Net 30',
          paymentPlanId: (quotation as any)?.paymentPlanId || null,
          paymentPlanSnapshot: (quotation as any)?.paymentPlanSnapshot || null,
          deliveryDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
          shippingTerms: contract?.deliveryTerms || contract?.freightTerms || 'FOB Destination',
          vendorFulfillmentAllowed: (contract as any)?.vendorFulfillmentAllowed || 'DISPATCH_AND_INVOICE',
          items: items.length > 0 ? items : [
            { itemNo: 1, description: '', quantity: 1, unit: 'Pcs', unitPrice: 0, taxPercent: 0, discount: 0, total: 0 },
          ],
          shippingCharges: 0,
          otherCharges: 0,
          internalNotes,
          specialInstructions: '',
          subtotal,
          taxTotal,
          discountTotal: 0,
          grandTotal,
        });

        if ((quotation as any)?.paymentPlanSnapshot && Array.isArray((quotation as any).paymentPlanSnapshot) && (quotation as any).paymentPlanSnapshot.length > 0) {
          const snap = (quotation as any).paymentPlanSnapshot;
          const planId = (quotation as any).paymentPlanId || 'snapshot';
          setSelectedPaymentPlanId(planId);
          setCustomPlans((prev) => {
            if (prev.some((p) => p.id === planId)) return prev;
            return [{
              id: planId,
              name: quotation?.paymentTerms || 'Custom Payment Plan',
              milestones: snap.map((m: any, idx: number) => ({ id: m.id || `ms_${idx}`, title: m.title, percentage: m.percentage })),
            }, ...prev];
          });
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to load RFQ data');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [rfqId, contractId]);

  // SSE real-time updates — live sync when PR or linked PO is updated, approved, rejected, or deleted
  useEffect(() => {
    if (!rfqId) return;

    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const debouncedRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        purchaseRequisitionService.getByRfqId(rfqId).then((existing) => {
          if (existing && existing.poNumber) {
            setPr((prev) => ({
              ...existing,
              vendorFulfillmentAllowed: (existing as any)?.vendorFulfillmentAllowed || 'DISPATCH_AND_INVOICE',
              items: sanitizePrItems(existing.items),
            }));
          }
        }).catch(() => {});
      }, 200);
    };

    const isMatchingEvent = (payload: unknown): boolean => {
      if (!payload || typeof payload !== 'object') return true;
      const data = payload as Record<string, any>;
      const currId = pr?.id;
      const currRfq = rfqId || pr?.rfqId;
      const currPoNum = pr?.poNumber;
      const currPrNum = pr?.prNumber;

      if (data.prId && (data.prId === currId || data.prId === currRfq)) return true;
      if (Array.isArray(data.prIds) && (data.prIds.includes(currId) || data.prIds.includes(currRfq))) return true;
      if (Array.isArray(data.requisitionIds) && (data.requisitionIds.includes(currId) || data.requisitionIds.includes(currRfq))) return true;
      if (data.poNumber && (data.poNumber === currPoNum || data.poNumber === currRfq)) return true;
      if (Array.isArray(data.poNumbers) && (data.poNumbers.includes(currPoNum) || data.poNumbers.includes(currRfq))) return true;
      if (data.prNumber && (data.prNumber === currPrNum || data.prNumber === currPoNum || data.prNumber === currRfq)) return true;
      if (data.rfqId && (data.rfqId === currRfq || data.rfqId === currId)) return true;
      if (Array.isArray(data.rfqIds) && (data.rfqIds.includes(currRfq) || data.rfqIds.includes(currId))) return true;
      if (data.poId && (data.poId === currId || data.poId === (pr as any)?.convertedToPoId)) return true;
      if (Array.isArray(data.poIds) && (data.poIds.includes(currId) || data.poIds.includes((pr as any)?.convertedToPoId))) return true;
      if (data.referenceId && (data.referenceId === currId || data.referenceId === currPoNum || data.referenceId === currRfq)) return true;

      const hasSpecificId = Boolean(data.prId || data.prIds || data.poNumber || data.poNumbers || data.prNumber || data.rfqId || data.rfqIds || data.poId || data.poIds || data.referenceId || data.requisitionIds);
      return !hasSpecificId;
    };

    const handleUpdate = (payload: unknown) => {
      if (!isMatchingEvent(payload)) return;
      debouncedRefresh();
    };

    const handleDelete = (payload: unknown) => {
      if (!isMatchingEvent(payload)) return;
      setToast({
        message: 'This purchase requisition has been deleted.',
        type: 'error',
      });
      setTimeout(() => {
        navigate('/procurement/purchase-requisitions');
      }, 1500);
    };

    const unsubPrUpdated = sseClient.on('pr_updated', handleUpdate);
    const unsubPrStatus = sseClient.on('pr_status_changed', handleUpdate);
    const unsubPrDeleted = sseClient.on('pr_deleted', handleDelete);
    const unsubPoDeleted = sseClient.on('po_deleted', handleDelete);
    const unsubPoStatus = sseClient.on('po_status_changed', handleUpdate);
    const unsubPoCreated = sseClient.on('po_created', handleUpdate);
    const unsubPoUpdated = sseClient.on('po_updated', handleUpdate);
    const unsubApprovalUpdated = sseClient.on('approval_updated', handleUpdate);
    const unsubApprovalChain = sseClient.on('approval_chain_complete', handleUpdate);
    const unsubApprovalLevel = sseClient.on('approval_level_complete', handleUpdate);
    const unsubApprovalInit = sseClient.on('approval_initiated', handleUpdate);

    window.addEventListener('heliflow:pr-updated', debouncedRefresh);
    window.addEventListener('heliflow:approval-updated', debouncedRefresh);
    window.addEventListener('heliflow:po-updated', debouncedRefresh);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('heliflow_sync');
      bc.onmessage = () => debouncedRefresh();
    } catch {}

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      unsubPrUpdated();
      unsubPrStatus();
      unsubPrDeleted();
      unsubPoDeleted();
      unsubPoStatus();
      unsubPoCreated();
      unsubPoUpdated();
      unsubApprovalUpdated();
      unsubApprovalChain();
      unsubApprovalLevel();
      unsubApprovalInit();
      window.removeEventListener('heliflow:pr-updated', debouncedRefresh);
      window.removeEventListener('heliflow:approval-updated', debouncedRefresh);
      window.removeEventListener('heliflow:po-updated', debouncedRefresh);
      if (bc) bc.close();
    };
  }, [rfqId, pr?.id, pr?.poNumber, pr?.prNumber, pr?.rfqId, navigate]);

  // Recalculate totals whenever items change
  const recalc = useCallback(
    (
      draft: PurchaseRequisition,
      mode: 'NONE' | 'LINE_ITEM' | 'TOTAL_AMOUNT' = taxMode,
      rate: number = totalTaxRate
    ): PurchaseRequisition => {
      const items = (draft.items || []).map((i) => ({
        ...i,
        total: calcItemTotal(i, mode),
      }));
      const subtotal = items.reduce(
        (s, i) => s + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0),
        0
      );
      const discountTotal = Number(draft.discountTotal) || 0;
      let taxTotal = 0;
      if (mode === 'LINE_ITEM') {
        taxTotal = items.reduce(
          (s, i) =>
            s +
            ((Number(i.quantity) || 0) *
              (Number(i.unitPrice) || 0) *
              (Number(i.taxPercent) || 0)) /
              100,
          0
        );
      } else if (mode === 'TOTAL_AMOUNT') {
        taxTotal = (subtotal * (Number(rate) || 0)) / 100;
      }
      taxTotal = Math.round(taxTotal * 100) / 100;
      const shipping = Number(draft.shippingCharges) || 0;
      const other = Number(draft.otherCharges) || 0;
      const grandTotal = Math.round((subtotal + taxTotal - discountTotal + shipping + other) * 100) / 100;
      return {
        ...draft,
        items,
        subtotal,
        taxTotal,
        discountTotal,
        grandTotal,
        shippingCharges: shipping,
        otherCharges: other,
      };
    },
    [taxMode, totalTaxRate]
  );

  const handleSelectTaxMode = useCallback(
    (newMode: 'NONE' | 'LINE_ITEM' | 'TOTAL_AMOUNT') => {
      setTaxMode(newMode);
      setTaxMenuOpen(false);
      if (!pr) return;

      if (newMode === 'LINE_ITEM') {
        const hasAnyTax = pr.items.some((i) => (Number(i.taxPercent) || 0) > 0);
        const updatedItems = pr.items.map((i) => ({
          ...i,
          taxPercent: hasAnyTax ? (Number(i.taxPercent) || 0) : 5,
        }));
        setPr(recalc({ ...pr, items: updatedItems }, 'LINE_ITEM', totalTaxRate));
      } else if (newMode === 'TOTAL_AMOUNT') {
        const effectiveRate = totalTaxRate > 0 ? totalTaxRate : 5;
        if (totalTaxRate === 0) setTotalTaxRate(5);
        setPr(recalc(pr, 'TOTAL_AMOUNT', effectiveRate));
      } else {
        setPr(recalc(pr, 'NONE', totalTaxRate));
      }
    },
    [pr, recalc, totalTaxRate]
  );

  const handleTotalTaxRateChange = useCallback(
    (newRate: number) => {
      const safeRate = Math.max(0, Math.min(100, Number(newRate) || 0));
      setTotalTaxRate(safeRate);
      if (pr) {
        setPr(recalc(pr, taxMode, safeRate));
      }
    },
    [pr, recalc, taxMode]
  );

  // Handle currency change with live/fallback exchange rate conversion
  const handleCurrencyChange = useCallback((newCurrency: string) => {
    if (!pr || isReadOnly || !newCurrency) return;
    const prevCurrency = pr.currency || companyDefaultCurrency || 'KES';
    if (newCurrency === prevCurrency) return;

    const convertedItems = (pr.items || []).map((item) => {
      const origPrice = Number(item.unitPrice) || 0;
      const convertedPrice = origPrice > 0
        ? Math.round(convert(origPrice, prevCurrency, newCurrency, { documentType: 'PR', documentId: pr.id }) * 100) / 100
        : origPrice;
      const updatedItem = { ...item, unitPrice: convertedPrice };
      return { ...updatedItem, total: calcItemTotal(updatedItem, taxMode) };
    });

    const draft: PurchaseRequisition = {
      ...pr,
      currency: newCurrency,
      items: convertedItems,
    };
    setPr(recalc(draft));
  }, [pr, isReadOnly, companyDefaultCurrency, convert, recalc, taxMode]);

  // Update a field
  const updateField = useCallback(<K extends keyof PurchaseRequisition>(key: K, value: PurchaseRequisition[K]) => {
    if (!pr || isReadOnly) return;
    if (key === 'currency') {
      handleCurrencyChange(String(value));
      return;
    }
    const draft = { ...pr, [key]: value };
    if (key === 'shippingCharges' || key === 'otherCharges') {
      setPr(recalc(draft));
    } else {
      setPr(draft);
    }
  }, [pr, recalc, isReadOnly, handleCurrencyChange]);

  // Handle Warehouse selection from Company Settings Master
  const handleWarehouseChange = useCallback((whId: string) => {
    if (!pr || isReadOnly) return;
    setSelectedWarehouseId(whId);
    if (whId === '__custom__') {
      setPr(prev => prev ? { ...prev, shipToWarehouse: '' } : null);
      return;
    }
    const wh = warehouses.find(w => w.id === whId);
    if (wh) {
      const whLabel = `${wh.code} — ${wh.name}`;
      const fullAddress = [wh.address, wh.city, wh.country].filter(Boolean).join(', ');
      if (wh.phone) {
        setShipToCountryCode(detectCountryCode(wh.phone, '+91'));
      }
      setPr(prev => prev ? {
        ...prev,
        shipToWarehouse: whLabel,
        shipToAddress: fullAddress || prev.shipToAddress,
        shipToContact: wh.contactPerson || prev.shipToContact,
        shipToPhone: wh.phone || prev.shipToPhone,
      } : null);
      clearFieldError('shipToPhone');
    } else {
      updateField('shipToWarehouse', '');
    }
  }, [pr, isReadOnly, warehouses, updateField, clearFieldError]);

  const [erpStockItems, setErpStockItems] = useState<ERPStockItem[]>([]);

  useEffect(() => {
    erpService.getStockCodes().then((list) => {
      if (Array.isArray(list) && list.length > 0) {
        setErpStockItems(list);
      }
    }).catch(() => {});
  }, []);

  // Update an item field
  const updateItem = useCallback((index: number, key: keyof PurchaseRequisitionItem, value: any) => {
    if (!pr || (isReadOnly && key !== 'taxPercent')) return;
    const items = [...pr.items];
    const currentItem = { ...items[index], [key]: value };
    items[index] = currentItem;

    if ((key === 'itemName' || key === 'description') && typeof value === 'string' && value.trim()) {
      const trimmed = value.trim();
      const matched = erpStockItems.find(
        (s) => s.stockCode.toLowerCase() === trimmed.toLowerCase() || s.description.toLowerCase() === trimmed.toLowerCase()
      );
      const stockCodeToLookup = matched ? matched.stockCode : trimmed;

      if (matched) {
        if (matched.description && !currentItem.description) {
          currentItem.description = matched.description;
          currentItem.showDescription = true;
        }
        if (matched.price && (!currentItem.unitPrice || currentItem.unitPrice === 0)) {
          currentItem.unitPrice = matched.price;
        }
        if (matched.taxRate !== undefined && (!currentItem.taxPercent || currentItem.taxPercent === 0)) {
          currentItem.taxPercent = matched.taxRate;
        }
        if (matched.unitOfMeasure) {
          currentItem.unit = matched.unitOfMeasure;
        }
      }

      // Async live pull from ERP if price or tax is not set yet
      if (!currentItem.unitPrice || currentItem.unitPrice === 0) {
        erpService.getItemPrice(stockCodeToLookup).then((priceRes) => {
          if (priceRes && priceRes.priceFound && priceRes.price > 0) {
            setPr((latest) => {
              if (!latest) return null;
              const nextItems = [...latest.items];
              if (nextItems[index] && (!nextItems[index].unitPrice || nextItems[index].unitPrice === 0)) {
                nextItems[index] = { ...nextItems[index], unitPrice: priceRes.price };
                return recalc({ ...latest, items: nextItems });
              }
              return latest;
            });
          }
        }).catch(() => {});
      }

      if (!currentItem.taxPercent || currentItem.taxPercent === 0) {
        erpService.getTaxRate(stockCodeToLookup).then((taxRes) => {
          if (taxRes && taxRes.taxRate !== undefined) {
            setPr((latest) => {
              if (!latest) return null;
              const nextItems = [...latest.items];
              if (nextItems[index] && (!nextItems[index].taxPercent || nextItems[index].taxPercent === 0)) {
                nextItems[index] = { ...nextItems[index], taxPercent: taxRes.taxRate };
                return recalc({ ...latest, items: nextItems });
              }
              return latest;
            });
          }
        }).catch(() => {});
      }
    }

    setPr(recalc({ ...pr, items }));
  }, [pr, recalc, isReadOnly, erpStockItems]);

  // Add item
  const addItem = useCallback(() => {
    if (!pr || isReadOnly) return;
    const items: PurchaseRequisitionItem[] = [...pr.items, {
      itemNo: pr.items.length + 1,
      itemCode: `ITEM-00${pr.items.length + 1}`,
      itemName: '',
      description: '',
      showDescription: false,
      quantity: 1,
      unit: 'Pcs',
      unitPrice: 0,
      taxPercent: 0,
      discount: 0,
      total: 0,
    }];
    setPr(recalc({ ...pr, items }));
  }, [pr, recalc, isReadOnly]);

  // Delete item
  const deleteItem = useCallback((index: number) => {
    if (!pr || pr.items.length <= 1 || isReadOnly) return;
    const items = pr.items.filter((_, i) => i !== index).map((item, i) => ({ ...item, itemNo: i + 1 }));
    setPr(recalc({ ...pr, items }));
  }, [pr, recalc, isReadOnly]);

  // ── Validation ──────────────────────────────────────────────

  const isValidEmail = (email?: string): boolean => {
    if (!email || !email.trim()) return true;
    return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email.trim());
  };

  const isValidPhone = (phone?: string): boolean => {
    if (!phone || !phone.trim()) return true;
    const trimmed = phone.trim();
    if (!/^[+]?[\d\s().-]{7,25}$/.test(trimmed)) return false;
    const digits = trimmed.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  };

  const handlePhoneChange = (field: 'companyPhone' | 'vendorPhone' | 'shipToPhone', rawValue: string) => {
    // Restrict input to numbers and standard phone formatting characters (+, -, (), space)
    const sanitized = rawValue.replace(/[^0-9+\-()\s]/g, '');
    updateField(field, sanitized);
    const trimmed = sanitized.trim();
    if (!trimmed) {
      clearFieldError(field);
    } else if (!isValidPhone(trimmed)) {
      setValidationErrors(prev => ({
        ...prev,
        [field]: 'Please enter a valid phone number (7 to 15 digits)',
      }));
    } else {
      clearFieldError(field);
    }
  };

  const handlePhoneBlur = (field: 'companyPhone' | 'vendorPhone' | 'shipToPhone', value?: string) => {
    const trimmed = (value || '').trim();
    if (!trimmed) {
      clearFieldError(field);
    } else if (!isValidPhone(trimmed)) {
      setValidationErrors(prev => ({
        ...prev,
        [field]: 'Please enter a valid phone number (7 to 15 digits)',
      }));
    } else {
      clearFieldError(field);
    }
  };

  const handleEmailChange = (field: 'companyEmail' | 'vendorEmail', value: string) => {
    updateField(field, value);
    const trimmed = value.trim();
    if (!trimmed) {
      clearFieldError(field);
    } else if (!isValidEmail(trimmed)) {
      setValidationErrors(prev => ({
        ...prev,
        [field]: 'Please enter a valid email address (e.g. name@domain.com)',
      }));
    } else {
      clearFieldError(field);
    }
  };

  const handleEmailBlur = (field: 'companyEmail' | 'vendorEmail', value?: string) => {
    const trimmed = (value || '').trim();
    if (!trimmed) {
      clearFieldError(field);
    } else if (!isValidEmail(trimmed)) {
      setValidationErrors(prev => ({
        ...prev,
        [field]: 'Please enter a valid email address (e.g. name@domain.com)',
      }));
    } else {
      clearFieldError(field);
    }
  };

  const validate = useCallback((): boolean => {
    if (!pr) return false;
    const errors: Record<string, string> = {};
    const itemErrors: Record<number, Record<string, string>> = {};

    if (!pr.vendorName.trim()) errors.vendorName = 'Vendor name is required';
    if (!pr.poDate) errors.poDate = 'PO date is required';

    // Email format validations
    if (pr.companyEmail && !isValidEmail(pr.companyEmail)) {
      errors.companyEmail = 'Please enter a valid email address (e.g. contact@company.com)';
    }
    if (pr.vendorEmail && !isValidEmail(pr.vendorEmail)) {
      errors.vendorEmail = 'Please enter a valid email address (e.g. vendor@domain.com)';
    }

    // Phone format validations
    if (pr.companyPhone && !isValidPhone(pr.companyPhone)) {
      errors.companyPhone = 'Please enter a valid phone number (7 to 15 digits)';
    }
    if (pr.vendorPhone && !isValidPhone(pr.vendorPhone)) {
      errors.vendorPhone = 'Please enter a valid phone number (7 to 15 digits)';
    }
    if (pr.shipToPhone && !isValidPhone(pr.shipToPhone)) {
      errors.shipToPhone = 'Please enter a valid phone number (7 to 15 digits)';
    }

    if (pr.items.length === 0) {
      errors.items = 'At least one item is required';
    } else {
      pr.items.forEach((item, idx) => {
        const iErr: Record<string, string> = {};
        if (!item.itemName?.trim() && !item.description?.trim()) iErr.itemName = 'Item name is required';
        if (item.quantity <= 0) iErr.quantity = 'Must be > 0';
        if (item.unitPrice <= 0) iErr.unitPrice = 'Must be > 0';
        if (Object.keys(iErr).length > 0) itemErrors[idx] = iErr;
      });
      if (Object.keys(itemErrors).length > 0) {
        errors.items = 'Some items have invalid values';
      }
    }

    // Contract balance validation: grand total cannot exceed remaining value
    if (contractBalance && pr.grandTotal > contractBalance.remainingValue) {
      errors.contractBalance = `Purchase Order amount (${formatCurrency(pr.grandTotal, pr.currency)}) exceeds the remaining contract value of ${formatCurrency(contractBalance.remainingValue, contractBalance.currency || pr.currency)}. Reduce item quantities or amounts.`;
    }

    setValidationErrors(errors);
    setItemValidationErrors(itemErrors);
    return Object.keys(errors).length === 0;
  }, [pr, contractBalance]);

  // Scroll to first error
  useEffect(() => {
    if (Object.keys(validationErrors).length > 0) {
      const firstErrEl = document.querySelector('.pr-field--error');
      firstErrEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [validationErrors]);

  // Save Draft
  const handleSave = async () => {
    if (!pr || isReadOnly) return;
    if (!validate()) {
      setToast({ message: 'Please fix the validation errors before saving.', type: 'error' });
      return;
    }
    setSaving(true);
    setSubmittingAction('draft');
    setError(null);
    try {
      // Include contractId in save payload so backend auto-creates a PurchaseOrder
      const payload = contractId ? { ...pr, contractId } : pr;
      const result = await purchaseRequisitionService.save(payload) as PurchaseRequisition & { createdPO?: { poNumber: string } };
      
      // Update PR state with returned data (includes the new id)
      if (result) {
        setPr({ ...result, items: sanitizePrItems(result.items) });
      }

      // Check if a PO was auto-created (backend returns createdPO)
      setPoCreated(false);
      if (result?.createdPO?.poNumber) {
        setToast({ 
          message: `Purchase Order ${result.createdPO.poNumber} saved as draft.`,
          type: 'success' 
        });
      } else {
        setToast({ message: 'Purchase Order saved as draft.', type: 'success' });
      }
      setValidationErrors({});
      setItemValidationErrors({});
    } catch (err: any) {
      setToast({ message: err?.message || 'Failed to save', type: 'error' });
    } finally {
      setSaving(false);
      setSubmittingAction(null);
    }
  };

  // Generate high-resolution PDF document instance
  const generatePdfDoc = async (): Promise<{ pdf: jsPDF; fileName: string } | null> => {
    if (!pr) return null;
    const element = printAreaRef.current;
    if (!element) throw new Error('Print area not available');

    // Temporarily bring element to (0, 0) behind viewport for high-quality DOM capture
    const prevPosition = element.style.position;
    const prevLeft = element.style.left;
    const prevTop = element.style.top;
    const prevZIndex = element.style.zIndex;
    const prevOpacity = element.style.opacity;
    const prevVisibility = element.style.visibility;
    const prevPointerEvents = element.style.pointerEvents;

    element.style.position = 'fixed';
    element.style.left = '0px';
    element.style.top = '0px';
    element.style.zIndex = '-9999';
    element.style.opacity = '1';
    element.style.visibility = 'visible';
    element.style.pointerEvents = 'none';

    await document.fonts?.ready;
    await new Promise(r => setTimeout(r, 120));

    let imgData = '';
    try {
      imgData = await toPng(element, {
        quality: 1,
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: '#ffffff',
      });
    } finally {
      // Guarantee original off-screen coordinates are restored
      element.style.position = prevPosition;
      element.style.left = prevLeft;
      element.style.top = prevTop;
      element.style.zIndex = prevZIndex;
      element.style.opacity = prevOpacity;
      element.style.visibility = prevVisibility;
      element.style.pointerEvents = prevPointerEvents;
    }

    const img = new Image();
    img.src = imgData;
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
    });

    const pdf = new jsPDF('p', 'mm', 'a4');
    const margin = 10; // mm
    const pageWidth = 210; // A4 width mm
    const pageHeight = 297; // A4 height mm
    const contentWidth = pageWidth - margin * 2; // 190 mm

    const imgWidth = contentWidth;
    let calculatedImgHeight = (img.naturalHeight * imgWidth) / img.naturalWidth;
    const usablePageHeight = pageHeight - margin * 2; // 277 mm

    // If document height fits within single page (or is within 25% of single page), scale it to fit perfectly on 1 page
    if (calculatedImgHeight <= usablePageHeight * 1.25) {
      pdf.addImage(imgData, 'PNG', margin, margin, imgWidth, Math.min(calculatedImgHeight, usablePageHeight), undefined, 'FAST');
    } else {
      let remainingHeight = calculatedImgHeight;
      let pageNum = 0;

      // 12mm threshold prevents accidental blank trailing page caused by margin/padding overflow
      while (remainingHeight > 12) {
        if (pageNum > 0) pdf.addPage();
        const yOffset = margin - pageNum * usablePageHeight;
        pdf.addImage(imgData, 'PNG', margin, yOffset, imgWidth, calculatedImgHeight, undefined, 'FAST');
        remainingHeight -= usablePageHeight;
        pageNum++;
      }
    }

    const fileName = pr.poNumber || `PO-${Date.now()}`;
    return { pdf, fileName };
  };

  // Print — uses the exact same high-resolution PDF document generated for Download PDF
  const handlePrint = async () => {
    if (!pr) return;
    if (!validate()) {
      setToast({ message: 'Please fix the validation errors before printing.', type: 'error' });
      return;
    }
    setPrinting(true);
    try {
      const result = await generatePdfDoc();
      if (!result) throw new Error('Could not generate document for printing');
      const blob = result.pdf.output('blob');
      const blobUrl = URL.createObjectURL(blob);

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.src = blobUrl;
      document.body.appendChild(iframe);

      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch (e) {
          const printWin = window.open(blobUrl, '_blank');
          if (printWin) {
            printWin.onload = () => printWin.print();
          }
        } finally {
          setTimeout(() => {
            if (document.body.contains(iframe)) {
              document.body.removeChild(iframe);
            }
            URL.revokeObjectURL(blobUrl);
          }, 60000);
        }
      };
    } catch (err: any) {
      console.error('PDF print failed, falling back to standard print:', err);
      window.print();
    } finally {
      setPrinting(false);
    }
  };

  // Download PDF — capture the React-rendered PO document as a PDF without flashing on screen
  const handleDownloadPdf = async () => {
    if (!pr) return;
    if (!validate()) {
      setToast({ message: 'Please fix the validation errors before downloading PDF.', type: 'error' });
      return;
    }
    setDownloadingPdf(true);
    try {
      const result = await generatePdfDoc();
      if (!result) throw new Error('Could not generate document for download');
      result.pdf.save(`${result.fileName}.pdf`);
      setToast({ message: `PDF downloaded: ${result.fileName}.pdf`, type: 'success' });
    } catch (err: any) {
      setToast({ message: err?.message || 'Failed to download PDF', type: 'error' });
    } finally {
      setDownloadingPdf(false);
    }
  };

  // Submit for Approval (saves + triggers approval workflow + redirects to approvals page)
  const handleSubmitForApproval = async () => {
    if (!pr || isReadOnly) return;
    if (!validate()) {
      setToast({ message: 'Please fix the validation errors before submitting for approval.', type: 'error' });
      return;
    }
    await executeSubmitForApproval(1);
  };

  const [showSendingOverlay, setShowSendingOverlay] = useState(false);

  const executeSubmitForApproval = async (startLevelNumber?: number) => {
    if (!pr) return;
    setSaving(true);
    setSubmittingAction('approval');
    setShowSendingOverlay(true);
    setError(null);
    try {
      const payload = {
        ...(contractId ? { ...pr, contractId } : pr),
        status: 'PENDING_APPROVAL' as const,
        startLevelNumber,
      };
      const result = await purchaseRequisitionService.save(payload) as PurchaseRequisition & { createdPO?: { poNumber: string } };
      
      const updatedPr = result 
        ? { ...result, status: 'PENDING_APPROVAL' as const } 
        : { ...pr, status: 'PENDING_APPROVAL' as const };
      setPr(updatedPr);
      setValidationErrors({});
      setItemValidationErrors({});

      // 🔔 Instant sync notification across open tabs and windows
      window.dispatchEvent(new CustomEvent('heliflow:po-created', { detail: { poNumber: result?.createdPO?.poNumber || pr.poNumber, status: 'PENDING_APPROVAL' } }));
      window.dispatchEvent(new CustomEvent('heliflow:approval-updated'));
      try {
        const bc = new BroadcastChannel('heliflow_sync');
        bc.postMessage({ type: 'APPROVAL_SUBMITTED', poNumber: result?.createdPO?.poNumber || pr.poNumber, timestamp: Date.now() });
        bc.close();
      } catch {}

      if (result?.createdPO?.poNumber) {
        setToast({
          message: `✅ Purchase Order ${result.createdPO.poNumber} submitted for approval. Redirecting to PO Creation page…`,
          type: 'success'
        });
      } else {
        setToast({ message: 'Purchase Requisition submitted for approval. Redirecting to PO Creation page…', type: 'success' });
      }

      setTimeout(() => {
        setShowSendingOverlay(false);
        navigate('/procurement/purchase-orders');
      }, 2200);
    } catch (err: any) {
      setShowSendingOverlay(false);
      setToast({ message: err?.message || 'Failed to submit for approval', type: 'error' });
    } finally {
      setSaving(false);
      setSubmittingAction(null);
    }
  };

  const handleSend = async () => {
    if (!pr?.id) return;
    setSending(true);
    try {
      await purchaseRequisitionService.sendToVendor(pr.id);
      setToast({ message: `Purchase Order sent to ${sendTo}`, type: 'success' });
      setShowSendModal(false);
    } catch (err: any) {
      setToast({ message: err?.message || 'Failed to send', type: 'error' });
    } finally {
      setSending(false);
    }
  };

  // ── Render ────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="pr-page">
        <DetailSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="pr-page">
        <div className="pr-page__error">
          <AlertTriangle size={32} />
          <p>{error}</p>
          <button className="pr-btn" onClick={() => navigate(-1)}>Go Back</button>
        </div>
      </div>
    );
  }

  if (!pr) return null;

  return (
    <div className="pr-page">
      {toast && (
        <MessageStrip type={toast.type} compact autoHideMs={toast.type === 'error' ? 8000 : 5000} onClose={() => setToast(null)}>
          {toast.message}
        </MessageStrip>
      )}

      {/* ── Validation Summary ── */}
      {Object.keys(validationErrors).length > 0 && (
        <div className="pr-validation-summary">
          <AlertTriangle size={16} />
          <span>Please fix the following errors before proceeding:</span>
          <ul>
            {validationErrors.vendorName && <li>Vendor name is required</li>}
            {validationErrors.poDate && <li>PO date is required</li>}
            {validationErrors.companyEmail && <li>Company Email: {validationErrors.companyEmail}</li>}
            {validationErrors.companyPhone && <li>Company Phone: {validationErrors.companyPhone}</li>}
            {validationErrors.vendorEmail && <li>Vendor Email: {validationErrors.vendorEmail}</li>}
            {validationErrors.vendorPhone && <li>Vendor Phone: {validationErrors.vendorPhone}</li>}
            {validationErrors.shipToPhone && <li>Ship-To Phone: {validationErrors.shipToPhone}</li>}
            {validationErrors.items && (
              <li>
                {validationErrors.items === 'Some items have invalid values'
                  ? 'Some items have quantity or unit price with invalid values'
                  : 'At least one item is required'}
              </li>
            )}
            {validationErrors.contractBalance && <li style={{ color: '#dc2626', fontWeight: 600 }}>{validationErrors.contractBalance}</li>}
          </ul>
          <button className="pr-validation-close" onClick={() => { setValidationErrors({}); setItemValidationErrors({}); }}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* ── Contract Balance Banner (SAP Fiori Enterprise Edition) ── */}
      {contractBalance && (() => {
        const consumedAfterPo = contractBalance.consumedValue + pr.grandTotal;
        const consumedPct = Math.min(100, (consumedAfterPo / contractBalance.contractValue) * 100);
        const isOver = pr.grandTotal > contractBalance.remainingValue;
        const remainingAfterThisPo = Math.max(0, contractBalance.remainingValue - (isOver ? 0 : pr.grandTotal));
        const maxPOAmount = Math.max(0, contractBalance.remainingValue);

        return (
          <div className={`pr-contract-balance ${isOver ? 'pr-contract-balance--exceeded' : ''}`}>
            <div className="pr-contract-balance__header">
              <div className="pr-contract-balance__header-title">
                <FileCheck size={18} className="pr-sap-header-icon" />
                <span>CONTRACT AGREEMENT</span>
                <span className="pr-contract-chip">{contractData?.contractNumber || 'N/A'}</span>
              </div>
              <div className="pr-contract-balance__header-limit">
                <ShieldAlert size={14} />
                <span>Max PO Limit: <strong>{formatAmount(maxPOAmount, contractBalance.currency || companyDefaultCurrency)}</strong></span>
              </div>
            </div>

            {/* ── Progress Bar ── */}
            <div className="pr-contract-balance__progress-section">
              <div className="pr-contract-balance__progress-labels">
                <span className="pr-contract-balance__progress-label">
                  CONSUMPTION (AFTER THIS PO): {formatAmount(consumedAfterPo, contractBalance.currency || companyDefaultCurrency)}
                </span>
                <span className="pr-contract-balance__progress-pct">
                  {Math.round(consumedPct)}%
                </span>
              </div>
              <div
                className="pr-contract-balance__progress-track"
                role="progressbar"
                aria-valuenow={Math.round(consumedPct)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="pr-contract-balance__progress-fill"
                  style={{
                    width: `${Math.min(100, consumedPct)}%`,
                  }}
                />
              </div>
              <div className="pr-contract-balance__progress-labels pr-contract-balance__progress-labels--sub">
                <span>TOTAL CONTRACT VALUE: {formatAmount(contractBalance.contractValue, contractBalance.currency || companyDefaultCurrency)}</span>
                <span>AVAILABLE REMAINING BALANCE: {formatAmount(remainingAfterThisPo, contractBalance.currency || companyDefaultCurrency)}</span>
              </div>
            </div>

            {/* ── 4 SAP Metric Cards ── */}
            <div className="pr-contract-balance__items">
              <div className="pr-contract-balance__item">
                <div className="pr-contract-balance__item-head">
                  <IndianRupee size={14} className="pr-cb-icon pr-cb-icon--total" />
                  <span className="pr-contract-balance__label">Contract Value</span>
                </div>
                <span className="pr-contract-balance__value">
                  {formatAmount(contractBalance.contractValue, contractBalance.currency || companyDefaultCurrency)}
                </span>
              </div>

              <div className="pr-contract-balance__item">
                <div className="pr-contract-balance__item-head">
                  <PieChart size={14} className="pr-cb-icon pr-cb-icon--consumed" />
                  <span className="pr-contract-balance__label">Already Consumed</span>
                </div>
                <span className="pr-contract-balance__value pr-contract-balance__value--consumed">
                  {formatAmount(contractBalance.consumedValue, contractBalance.currency || companyDefaultCurrency)}
                </span>
              </div>

              <div className="pr-contract-balance__item">
                <div className="pr-contract-balance__item-head">
                  <ShoppingCart size={14} className="pr-cb-icon pr-cb-icon--po" />
                  <span className="pr-contract-balance__label">This PO Amount</span>
                </div>
                <span className={`pr-contract-balance__value pr-contract-balance__value--po ${isOver ? 'pr-contract-balance__value--over' : ''}`}>
                  {formatAmount(pr.grandTotal, contractBalance.currency || companyDefaultCurrency)}
                </span>
              </div>

              <div className="pr-contract-balance__item">
                <div className="pr-contract-balance__item-head">
                  <CheckCircle2 size={14} className="pr-cb-icon pr-cb-icon--remaining" />
                  <span className="pr-contract-balance__label">Remaining Balance</span>
                </div>
                <span className={`pr-contract-balance__value pr-contract-balance__value--remaining ${remainingAfterThisPo <= 0 ? 'pr-contract-balance__value--exhausted' : ''}`}>
                  {formatAmount(remainingAfterThisPo, contractBalance.currency || companyDefaultCurrency)}
                </span>
              </div>
            </div>

            {/* Warnings */}
            {isOver && (
              <div className="pr-contract-balance__warning">
                <AlertCircle size={15} />
                <span>PO amount exceeds remaining contract value by {formatAmount(pr.grandTotal - contractBalance.remainingValue, contractBalance.currency || companyDefaultCurrency)}. Reduce PO items or amounts.</span>
              </div>
            )}
            {!isOver && consumedPct >= 80 && consumedPct < 100 && (
              <div className="pr-contract-balance__warning pr-contract-balance__warning--caution">
                <AlertCircle size={15} />
                <span>Warning: This PO will consume {Math.round(consumedPct)}% of the total contract value. Only {formatAmount(remainingAfterThisPo, contractBalance.currency || companyDefaultCurrency)} will remain.</span>
              </div>
            )}
            {contractBalance.remainingValue <= 0 && (
              <div className="pr-contract-balance__warning pr-contract-balance__warning--exhausted">
                <AlertCircle size={15} />
                <span>Contract value is fully consumed. No further purchase orders can be created from this contract.</span>
              </div>
            )}
          </div>
        );
      })()}

      {/* ── Top Toolbar ── */}
      <div className="pr-toolbar">
        <button className="pr-toolbar__back" onClick={() => navigate(-1)} title="Go Back" aria-label="Go Back">
          <ArrowLeft size={18} />
        </button>
        <div className="pr-toolbar__title">
          <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ShoppingCart size={18} />
          </div>
          <span className="pr-toolbar__title-text">PO Creation</span>
          {pr.poNumber && <span className="pr-toolbar__po-num">#{pr.poNumber}</span>}
          <span className={`pr-badge pr-badge--${pr.status}`}>{getStatusLabel(pr.status)}</span>
          {pr.priority && <PriorityBadge priority={pr.priority} size="md" />}
          {isReadOnly && (
            <span className="pr-badge pr-badge--view-only">
              <Eye size={13} /> VIEW ONLY
            </span>
          )}
        </div>
        <div className="pr-toolbar__actions">
          {!isReadOnly && (
            <button
              className="pr-btn pr-btn--outline"
              onClick={canCreatePO ? handleSave : undefined}
              disabled={saving || !canCreatePO || (contractBalance ? pr.grandTotal > contractBalance.remainingValue : false)}
              style={!canCreatePO ? { opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
              title={!canCreatePO ? "Admin has not allowed this action. You do not have permission to save draft POs." : undefined}
            >
              {contractBalance && pr.grandTotal > contractBalance.remainingValue ? 'Amount Exceeds Limit' : <><Save size={16} /> {submittingAction === 'draft' ? 'Saving…' : 'Save Draft'}</>}
            </button>
          )}
          <button className="pr-btn pr-btn--outline" onClick={() => setShowPreviewModal(true)}>
            <Eye size={16} /> Preview
          </button>
          <button className="pr-btn pr-btn--outline" onClick={handleDownloadPdf} disabled={downloadingPdf}>
            <Download size={16} /> {downloadingPdf ? 'Downloading…' : 'Download PDF'}
          </button>
          {!isReadOnly && (
            <button
              className="pr-btn pr-btn--primary"
              onClick={canCreatePO ? handleSubmitForApproval : undefined}
              disabled={saving || !canCreatePO || (contractBalance && pr.grandTotal > contractBalance.remainingValue)}
              style={!canCreatePO ? { opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
              title={!canCreatePO ? "Admin has not allowed this action. You do not have permission to submit POs." : undefined}
            >
              {contractBalance && pr.grandTotal > contractBalance.remainingValue
                ? 'PO Exceeds Contract Limit'
                : <><Send size={16} /> {submittingAction === 'approval' ? 'Submitting…' : ['RETURNED', 'RE_REVIEW', 'RETURN_FOR_RE_REVIEW', 'REVISION_REQUESTED'].includes(String(pr?.status || '').toUpperCase()) ? 'Resubmit for Re-Review' : 'Send for Approval'}</>}
            </button>
          )}
          {poCreated && !isReadOnly && (
            <button
              className="pr-btn pr-btn--outline"
              disabled={!canCreatePO}
              style={!canCreatePO ? { opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
              title={!canCreatePO ? "Admin has not allowed this action. You do not have permission to create POs." : undefined}
              onClick={() => {
                if (!canCreatePO) return;
                // Re-fetch balance and reset for another PO
                setPoCreated(false);
                if (contractId) {
                  contractService.getContractBalance(contractId).then(setContractBalance).catch(() => {});
                }
                setPr(prev => prev ? {
                  ...prev,
                  poNumber: generatePONumber(),
                  status: 'DRAFT',
                  // Reset items to one blank row — don't replicate previous PO items
                  items: [
                    { itemNo: 1, description: '', quantity: 1, unit: 'Pcs', unitPrice: 0, taxPercent: 0, discount: 0, total: 0 },
                  ],
                  subtotal: 0,
                  taxTotal: 0,
                  discountTotal: 0,
                  grandTotal: 0,
                  shippingCharges: 0,
                  otherCharges: 0,
                  internalNotes: `Previous PO ${prev.poNumber} already created. Creating another PO from remaining contract value.`,
                } : prev);
                setToast({ message: 'Ready to create another PO. Items are empty — add items as needed. Contract balance shown above.', type: 'success' });
              }}
            >
              <Plus size={16} /> Create Another PO
            </button>
          )}
        </div>
      </div>

      {/* ── SAP Fiori Key Metrics (KPI Bar) ── */}
      <div className="pr-kpi-summary">
        <div className="pr-kpi-card">
          <div className="pr-kpi-icon"><Hash size={20} /></div>
          <div className="pr-kpi-info">
            <span className="pr-kpi-label">Line Items</span>
            <span className="pr-kpi-value">{pr.items.length} Item{pr.items.length > 1 ? 's' : ''}</span>
          </div>
        </div>

        <div className="pr-kpi-card">
          <div className="pr-kpi-icon"><DollarSign size={20} /></div>
          <div className="pr-kpi-info">
            <span className="pr-kpi-label">Subtotal (Net)</span>
            <span className="pr-kpi-value">{formatAmount(pr.subtotal, pr.currency || companyDefaultCurrency)}</span>
          </div>
        </div>

        <div className="pr-kpi-card">
          <div className="pr-kpi-icon pr-kpi-icon--grand"><Calculator size={20} /></div>
          <div className="pr-kpi-info">
            <span className="pr-kpi-label">Grand Total</span>
            <span className="pr-kpi-value pr-kpi-value--grand">{formatAmount(pr.grandTotal, pr.currency || companyDefaultCurrency)}</span>
          </div>
        </div>
      </div>

      <div className="pr-content">
        {/* ── Company Details ── */}
        <section className="pr-section">
          <div className="pr-section__header"><Building2 size={16} /> Company Details</div>
          <div className="pr-section__grid pr-section__grid--2col">
            <div className="pr-field"><label>Company Name</label><input value={pr.companyName} disabled={isReadOnly} onChange={e => updateField('companyName', e.target.value)} /></div>
            <div className="pr-field"><label>Website</label><input value={pr.companyWebsite} disabled={isReadOnly} onChange={e => updateField('companyWebsite', e.target.value)} /></div>
            <div className="pr-field pr-field--wide"><label>Address</label><input value={pr.companyAddress} disabled={isReadOnly} onChange={e => updateField('companyAddress', e.target.value)} /></div>
            <div className={`pr-field ${validationErrors.companyPhone ? 'pr-field--error' : ''}`}>
              <label>Phone</label>
              <PhoneInput
                disabled={isReadOnly}
                countryCode={companyCountryCode}
                onCountryCodeChange={(code) => {
                  setCompanyCountryCode(code);
                  const num = getPhoneNumberOnly(pr.companyPhone, companyCountryCode);
                  const combined = num.trim() ? `${code} ${num.trim()}` : '';
                  handlePhoneChange('companyPhone', combined);
                }}
                value={getPhoneNumberOnly(pr.companyPhone, companyCountryCode)}
                onChange={(val) => {
                  const sanitized = val.replace(/[^0-9\s-()]/g, '');
                  const combined = sanitized.trim() ? `${companyCountryCode} ${sanitized.trim()}` : '';
                  handlePhoneChange('companyPhone', combined);
                }}
                hasError={Boolean(validationErrors.companyPhone)}
                placeholder="e.g. 9820112345"
              />
              {validationErrors.companyPhone && <span className="pr-field__error-msg">{validationErrors.companyPhone}</span>}
            </div>
            <div className={`pr-field ${validationErrors.companyEmail ? 'pr-field--error' : ''}`}>
              <label>Email</label>
              <input
                type="email"
                value={pr.companyEmail}
                disabled={isReadOnly}
                placeholder="e.g. company@domain.com"
                onChange={e => handleEmailChange('companyEmail', e.target.value)}
                onBlur={e => handleEmailBlur('companyEmail', e.target.value)}
              />
              {validationErrors.companyEmail && <span className="pr-field__error-msg">{validationErrors.companyEmail}</span>}
            </div>
          </div>
        </section>

        {/* ── Vendor Details ── */}
        <section className="pr-section">
          <div className="pr-section__header"><Building2 size={16} /> Vendor Details</div>
          {!isReadOnly && !rfqId && !contractId && !(pr as any)?.rfqId && !(pr as any)?.contractId && (
            <div className="pr-field pr-field--wide" style={{ marginBottom: 16 }}>
              <label>Select Registered Vendor from Master</label>
              <select
                className="pr-select"
                style={{ width: '100%' }}
                onChange={(e) => {
                  const v = vendorsList.find(item => item.id === e.target.value);
                  if (v) {
                    if (v.phone) {
                      setVendorCountryCode(detectCountryCode(v.phone, '+91'));
                    }
                    setPr(prev => prev ? {
                      ...prev,
                      vendorName: v.name,
                      vendorEmail: v.email || prev.vendorEmail,
                      vendorPhone: v.phone || prev.vendorPhone,
                      vendorContactPerson: v.contactPerson || prev.vendorContactPerson,
                      vendorAddress: v.address || prev.vendorAddress,
                      vendorGstVat: v.gstNumber || v.panNumber || prev.vendorGstVat,
                    } : prev);
                    clearFieldError('vendorName');
                    clearFieldError('vendorEmail');
                    clearFieldError('vendorPhone');
                  }
                }}
              >
                <option value="">-- Choose Vendor from Database Master --</option>
                {vendorsList.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} {v.email ? `(${v.email})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="pr-section__grid pr-section__grid--2col">
            <div className={`pr-field ${validationErrors.vendorName ? 'pr-field--error' : ''}`}>
              <label>Company Name {!isReadOnly && <span className="pr-required">*</span>}</label>
              <input value={pr.vendorName} disabled={isReadOnly} onChange={e => { updateField('vendorName', e.target.value); clearFieldError('vendorName'); }} />
              {validationErrors.vendorName && <span className="pr-field__error-msg">{validationErrors.vendorName}</span>}
            </div>
            <div className="pr-field"><label>Contact Person</label><input value={pr.vendorContactPerson} disabled={isReadOnly} onChange={e => updateField('vendorContactPerson', e.target.value)} /></div>
            <div className="pr-field pr-field--wide"><label>Address</label><input value={pr.vendorAddress} disabled={isReadOnly} onChange={e => updateField('vendorAddress', e.target.value)} /></div>
            <div className={`pr-field ${validationErrors.vendorPhone ? 'pr-field--error' : ''}`}>
              <label>Phone</label>
              <PhoneInput
                disabled={isReadOnly}
                countryCode={vendorCountryCode}
                onCountryCodeChange={(code) => {
                  setVendorCountryCode(code);
                  const num = getPhoneNumberOnly(pr.vendorPhone, vendorCountryCode);
                  const combined = num.trim() ? `${code} ${num.trim()}` : '';
                  handlePhoneChange('vendorPhone', combined);
                }}
                value={getPhoneNumberOnly(pr.vendorPhone, vendorCountryCode)}
                onChange={(val) => {
                  const sanitized = val.replace(/[^0-9\s-()]/g, '');
                  const combined = sanitized.trim() ? `${vendorCountryCode} ${sanitized.trim()}` : '';
                  handlePhoneChange('vendorPhone', combined);
                }}
                hasError={Boolean(validationErrors.vendorPhone)}
                placeholder="e.g. 9820112345"
              />
              {validationErrors.vendorPhone && <span className="pr-field__error-msg">{validationErrors.vendorPhone}</span>}
            </div>
            <div className={`pr-field ${validationErrors.vendorEmail ? 'pr-field--error' : ''}`}>
              <label>Email</label>
              <input
                type="email"
                value={pr.vendorEmail}
                disabled={isReadOnly}
                placeholder="e.g. vendor@domain.com"
                onChange={e => handleEmailChange('vendorEmail', e.target.value)}
                onBlur={e => handleEmailBlur('vendorEmail', e.target.value)}
              />
              {validationErrors.vendorEmail && <span className="pr-field__error-msg">{validationErrors.vendorEmail}</span>}
            </div>
            <div className="pr-field"><label>GST/VAT</label><input value={pr.vendorGstVat} disabled={isReadOnly} onChange={e => updateField('vendorGstVat', e.target.value)} /></div>
          </div>
        </section>

        {/* ── Ship To ── */}
        <section className="pr-section">
          <div className="pr-section__header"><Truck size={16} /> Ship To</div>
          <div className="pr-section__grid pr-section__grid--2col">
            <div className="pr-field"><label>Company</label><input value={pr.shipToCompany} disabled={isReadOnly} onChange={e => updateField('shipToCompany', e.target.value)} /></div>
            <div className="pr-field">
              <label>Warehouse</label>
              {!isReadOnly ? (
                <select
                  className="pr-select"
                  style={{ width: '100%' }}
                  value={
                    selectedWarehouseId === '__custom__'
                      ? '__custom__'
                      : (warehouses.find(w => `${w.code} — ${w.name}` === pr.shipToWarehouse || w.name === pr.shipToWarehouse)?.id || (selectedWarehouseId || ''))
                  }
                  onChange={e => handleWarehouseChange(e.target.value)}
                >
                  <option value="">-- Select Warehouse from Company Settings --</option>
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.code} — {wh.name} {wh.city ? `(${wh.city})` : ''} {wh.isDefault ? '★ Default' : ''}
                    </option>
                  ))}
                  <option value="__custom__">Custom / Other Location...</option>
                </select>
              ) : (
                <input
                  value={pr.shipToWarehouse}
                  disabled={true}
                  placeholder="No warehouse selected"
                />
              )}
              {!isReadOnly && (
                selectedWarehouseId === '__custom__' || 
                (warehouses.length > 0 && !warehouses.some(w => `${w.code} — ${w.name}` === pr.shipToWarehouse || w.name === pr.shipToWarehouse) && pr.shipToWarehouse)
              ) && (
                <input
                  style={{ marginTop: 6 }}
                  value={pr.shipToWarehouse}
                  placeholder="Enter custom warehouse name..."
                  onChange={e => updateField('shipToWarehouse', e.target.value)}
                  autoFocus
                />
              )}
            </div>
            <div className="pr-field pr-field--wide"><label>Address</label><input value={pr.shipToAddress} disabled={isReadOnly} onChange={e => updateField('shipToAddress', e.target.value)} /></div>
            <div className="pr-field"><label>Contact Person</label><input value={pr.shipToContact} disabled={isReadOnly} onChange={e => updateField('shipToContact', e.target.value)} /></div>
            <div className={`pr-field ${validationErrors.shipToPhone ? 'pr-field--error' : ''}`}>
              <label>Phone</label>
              <PhoneInput
                disabled={isReadOnly}
                countryCode={shipToCountryCode}
                onCountryCodeChange={(code) => {
                  setShipToCountryCode(code);
                  const num = getPhoneNumberOnly(pr.shipToPhone, shipToCountryCode);
                  const combined = num.trim() ? `${code} ${num.trim()}` : '';
                  handlePhoneChange('shipToPhone', combined);
                }}
                value={getPhoneNumberOnly(pr.shipToPhone, shipToCountryCode)}
                onChange={(val) => {
                  const sanitized = val.replace(/[^0-9\s-()]/g, '');
                  const combined = sanitized.trim() ? `${shipToCountryCode} ${sanitized.trim()}` : '';
                  handlePhoneChange('shipToPhone', combined);
                }}
                hasError={Boolean(validationErrors.shipToPhone)}
                placeholder="e.g. 9820112345"
              />
              {validationErrors.shipToPhone && <span className="pr-field__error-msg">{validationErrors.shipToPhone}</span>}
            </div>
          </div>
        </section>

        {/* ── PO Details ── */}
        <section className="pr-section">
          <div className="pr-section__header"><ClipboardList size={16} /> Purchase Order Details</div>
          <div className="pr-section__grid pr-section__grid--3col">
            <div className="pr-field"><label>PO Number</label><input value={pr.poNumber || ''} disabled={isReadOnly} onChange={e => updateField('poNumber', e.target.value)} className="pr-field--auto" title="Auto-generated. You can edit if needed." /></div>
            <div className={`pr-field ${validationErrors.poDate ? 'pr-field--error' : ''}`}>
              <label>PO Date {!isReadOnly && <span className="pr-required">*</span>}</label>
              <input type="date" value={pr.poDate ? String(pr.poDate).slice(0, 10) : ''} disabled={isReadOnly} onChange={e => { updateField('poDate', e.target.value); clearFieldError('poDate'); }} />
              {validationErrors.poDate && <span className="pr-field__error-msg">{validationErrors.poDate}</span>}
            </div>
            <div className="pr-field">
              <label>Currency</label>
              <CurrencySelector
                value={pr.currency}
                disabled={isReadOnly}
                onChange={handleCurrencyChange}
              />
            </div>
            <div className="pr-field"><label>Requisitioner</label><input value={pr.requisitioner} disabled={isReadOnly} onChange={e => updateField('requisitioner', e.target.value)} /></div>
            <div className="pr-field"><label>Ship Via</label>
              <select value={pr.shipVia} disabled={isReadOnly} onChange={e => updateField('shipVia', e.target.value)}>
                <option>Surface</option>
                <option>Air</option>
                <option>Sea</option>
                <option>Courier</option>
              </select>
            </div>
            <div className="pr-field"><label>FOB</label>
              <select value={pr.fob} disabled={isReadOnly} onChange={e => updateField('fob', e.target.value)}>
                <option>Origin</option>
                <option>Destination</option>
              </select>
            </div>
            <div className="pr-field pr-field--wide rfq-payment-field">
              <label>Payment Terms & Schedule</label>
              <div className="rfq-payment-controls" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <select
                  id="rfq-po-payment-terms"
                  disabled={isReadOnly || planSaving}
                  value={selectedPaymentPlanId ? `custom_${selectedPaymentPlanId}` : pr.paymentTerms}
                  onChange={(e) => {
                    const value = e.target.value;
                    setShowViewPlanModal(false);
                    setDeleteConfirmPlanId(null);
                    setShowCustomPlanModal(false);
                    if (value.startsWith('custom_')) {
                      const plan = customPlans.find((p) => p.id === value.slice(7));
                      if (plan) {
                        setSelectedPaymentPlanId(plan.id);
                        setPr((prev) => prev ? ({
                          ...prev,
                          paymentTerms: plan.name,
                          paymentPlanId: plan.id,
                          paymentPlanSnapshot: plan.milestones,
                        }) : null);
                      }
                    } else {
                      setSelectedPaymentPlanId(null);
                      setPr((prev) => prev ? ({
                        ...prev,
                        paymentTerms: value,
                        paymentPlanId: null,
                        paymentPlanSnapshot: null,
                      }) : null);
                    }
                  }}
                  style={{ flex: 1, minWidth: 200 }}
                >
                  {!pr.paymentTerms && <option value="">Select payment terms</option>}
                  <optgroup label="Standard Terms">
                    {paymentTermsList.map((term) => (
                      <option key={term.id} value={term.name}>
                        {term.name}
                      </option>
                    ))}
                  </optgroup>
                  {customPlans.length > 0 && (
                    <optgroup label="Custom Payment Plans">
                      {customPlans.map((plan) => (
                        <option key={plan.id} value={`custom_${plan.id}`}>
                          {plan.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>

                {selectedCustomPlan && (
                  <div className="rfq-plan-actions" style={{ display: 'flex', gap: 4 }}>
                    {!isReadOnly && (
                      <button
                        type="button"
                        className="rfq-icon-button"
                        disabled={planSaving}
                        title="Edit payment plan"
                        aria-label="Edit payment plan"
                        onClick={() => {
                          setEditPlan(selectedCustomPlan);
                          setShowCustomPlanModal(true);
                          setShowViewPlanModal(false);
                          setDeleteConfirmPlanId(null);
                        }}
                      >
                        <Pencil size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="rfq-icon-button"
                      disabled={planSaving}
                      title="View payment plan"
                      aria-label="View payment plan"
                      aria-expanded={showViewPlanModal}
                      onClick={() => {
                        setShowViewPlanModal(!showViewPlanModal);
                        setShowCustomPlanModal(false);
                        setDeleteConfirmPlanId(null);
                      }}
                    >
                      <Eye size={14} />
                    </button>
                    {!isReadOnly && (
                      <button
                        type="button"
                        className="rfq-icon-button rfq-icon-button--danger"
                        disabled={planSaving}
                        title="Delete payment plan"
                        aria-label="Delete payment plan"
                        onClick={() => {
                          setDeleteConfirmPlanId(selectedCustomPlan.id);
                          setShowCustomPlanModal(false);
                          setShowViewPlanModal(false);
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                )}

                {!isReadOnly && (
                  <button
                    type="button"
                    className="rfq-secondary-action text-xs"
                    disabled={planSaving}
                    aria-expanded={showCustomPlanModal}
                    onClick={() => {
                      setEditPlan(null);
                      setShowCustomPlanModal(true);
                      setShowViewPlanModal(false);
                      setDeleteConfirmPlanId(null);
                    }}
                    style={{ padding: '6px 10px', fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <Plus size={14} /> Create Custom Payment Plan
                  </button>
                )}
              </div>

              {/* Custom Payment Plan Modal */}
              {showCustomPlanModal && (
                <CustomPaymentPlanModal
                  key={editPlan?.id || 'new'}
                  embedded
                  onSavingChange={setPlanSaving}
                  editPlan={editPlan}
                  onSavePlan={async (name, milestones, editPlanId) => {
                    if (editPlanId && !editPlanId.startsWith('snap')) {
                      const updated = await companySettingsService.updatePaymentPlan(editPlanId, { name, milestones });
                      return updated;
                    } else {
                      const created = await companySettingsService.createPaymentPlan(name, milestones);
                      return created;
                    }
                  }}
                  onClose={() => {
                    setShowCustomPlanModal(false);
                    setEditPlan(null);
                  }}
                  onSaved={(plan) => {
                    setCustomPlans((plans) =>
                      plans.some((p) => p.id === plan.id)
                        ? plans.map((p) => (p.id === plan.id ? plan : p))
                        : [plan, ...plans]
                    );
                    setSelectedPaymentPlanId(plan.id);
                    setPr((prev) => prev ? ({
                      ...prev,
                      paymentTerms: plan.name,
                      paymentPlanId: plan.id,
                      paymentPlanSnapshot: plan.milestones,
                    }) : null);
                  }}
                />
              )}

              {/* View Plan Modal / Section */}
              {showViewPlanModal && selectedCustomPlan && (
                <section className="rfq-read-section" aria-label="Payment plan details" style={{ marginTop: 8 }}>
                  <div className="rfq-read-section__body" style={{ padding: 12 }}>
                    <div className="rfq-section-heading" style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong className="vquot-modal__label">{selectedCustomPlan.name}</strong>
                      <button
                        type="button"
                        className="rfq-icon-button"
                        aria-label="Close payment plan details"
                        onClick={() => setShowViewPlanModal(false)}
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <ol className="rfq-payment-milestones text-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                      {selectedCustomPlan.milestones.map((m) => (
                        <li key={m.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                          <span>{m.title}</span>
                          <strong>
                            {m.percentage}% ({formatAmount((pr.grandTotal * Number(m.percentage)) / 100, pr.currency)})
                          </strong>
                        </li>
                      ))}
                    </ol>
                  </div>
                </section>
              )}

              {/* Delete Confirmation */}
              {deleteConfirmPlanId && (
                <section className="rfq-delete-confirm text-sm" aria-label="Delete payment plan confirmation" style={{ marginTop: 8, padding: 12, border: '1px solid var(--danger-300)', borderRadius: 8 }}>
                  <strong>Delete {selectedCustomPlan?.name}?</strong>
                  <span className="rfq-muted" style={{ display: 'block', margin: '4px 0' }}>This removes the saved plan from your company account and cannot be undone.</span>
                  {deletePlanError && <p className="rfq-error" role="alert">{deletePlanError}</p>}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                    <button
                      type="button"
                      className="pr-btn"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      disabled={isDeletingPlan}
                      onClick={() => setDeleteConfirmPlanId(null)}
                    >
                      Keep plan
                    </button>
                    <button
                      type="button"
                      className="pr-btn"
                      style={{ padding: '4px 10px', fontSize: 12, background: 'var(--danger-600)', color: '#fff' }}
                      disabled={isDeletingPlan}
                      onClick={async () => {
                        setIsDeletingPlan(true);
                        setDeletePlanError(null);
                        try {
                          if (!deleteConfirmPlanId.startsWith('snap')) {
                            await companySettingsService.deletePaymentPlan(deleteConfirmPlanId);
                          }
                          setCustomPlans((plans) => plans.filter((p) => p.id !== deleteConfirmPlanId));
                          setSelectedPaymentPlanId(null);
                          setPr((prev) => prev ? ({
                            ...prev,
                            paymentTerms: paymentTermsList[0]?.name || 'Net 30',
                            paymentPlanId: null,
                            paymentPlanSnapshot: null,
                          }) : null);
                          setDeleteConfirmPlanId(null);
                        } catch (e) {
                          setDeletePlanError(e instanceof Error ? e.message : 'Failed to delete payment plan');
                        } finally {
                          setIsDeletingPlan(false);
                        }
                      }}
                    >
                      {isDeletingPlan ? 'Deleting…' : 'Delete plan'}
                    </button>
                  </div>
                </section>
              )}

              {/* Inline Milestone Breakdown Table when custom plan is selected */}
              {selectedCustomPlan && selectedCustomPlan.milestones && selectedCustomPlan.milestones.length > 0 && (
                <div style={{ marginTop: 12, background: 'var(--surface-elevated)', borderRadius: 8, border: '1px solid var(--border)', padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    Milestone Schedule ({selectedCustomPlan.milestones.length} Milestones · 100% Total)
                  </div>
                  <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
                        <th style={{ textAlign: 'left', padding: '6px 4px' }}>Milestone</th>
                        <th style={{ textAlign: 'right', padding: '6px 4px' }}>Allocation</th>
                        <th style={{ textAlign: 'right', padding: '6px 4px' }}>Calculated Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedCustomPlan.milestones.map((m, idx) => (
                        <tr key={m.id || idx} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td style={{ padding: '6px 4px', color: 'var(--text-primary)' }}>{m.title}</td>
                          <td style={{ textAlign: 'right', padding: '6px 4px', fontWeight: 600, color: 'var(--text-primary)' }}>{m.percentage}%</td>
                          <td style={{ textAlign: 'right', padding: '6px 4px', color: 'var(--text-primary)' }}>
                            {formatAmount((pr.grandTotal * Number(m.percentage)) / 100, pr.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="pr-field"><label>Delivery Date</label><input type="date" value={pr.deliveryDate ? String(pr.deliveryDate).slice(0, 10) : ''} disabled={isReadOnly} onChange={e => updateField('deliveryDate', e.target.value)} /></div>
            <div className="pr-field"><label>Shipping Terms</label>
              <select value={pr.shippingTerms} disabled={isReadOnly} onChange={e => updateField('shippingTerms', e.target.value)}>
                <option>FOB Origin</option>
                <option>FOB Destination</option>
                <option>CIF</option>
                <option>CIP</option>
                <option>DDP</option>
              </select>
            </div>
            <div className="pr-field">
              <label>Vendor Fulfillment Permission</label>
              <select
                value={pr.vendorFulfillmentAllowed || 'DISPATCH_AND_INVOICE'}
                disabled={isReadOnly}
                onChange={e => updateField('vendorFulfillmentAllowed', e.target.value as any)}
              >
                <option value="DISPATCH_AND_INVOICE">🚚 Dispatch Note + 🧾 Invoice (Standard)</option>
                <option value="DISPATCH_ONLY">🚚 Dispatch Note Only (Invoice created internally after GRN)</option>
                <option value="INVOICE_ONLY">🧾 Vendor Invoice Only (Direct Invoicing)</option>
              </select>
            </div>
          </div>
        </section>

        {/* ── Items Table ── */}
        <section className="pr-section">
          <div className="pr-section__header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Hash size={16} /> Items
            </div>
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
              {/* Tax Selection Dropdown */}
              <div className="pr-tax-menu-container" ref={taxMenuRef}>
                <button
                  type="button"
                  className={`pr-tax-trigger-btn ${taxMode !== 'NONE' ? 'pr-tax-trigger-btn--active' : ''}`}
                  onClick={() => setTaxMenuOpen(prev => !prev)}
                  title="Configure Tax options for items"
                >
                  <Receipt size={14} style={{ color: 'var(--primary-500, #0a6ed1)' }} />
                  <span className="pr-tax-trigger-label">
                    Tax: {taxMode === 'LINE_ITEM' ? 'Line Item Tax' : taxMode === 'TOTAL_AMOUNT' ? `Tax on Total (${totalTaxRate}%)` : 'None'}
                  </span>
                  <ChevronDown size={14} className={`pr-tax-chevron ${taxMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {taxMenuOpen && (
                  <div className="pr-tax-dropdown-menu">
                    <div className="pr-tax-dropdown-header">
                      <span>Select Tax Method</span>
                    </div>

                    {/* Option 1: Line Item Tax */}
                    <button
                      type="button"
                      className={`pr-tax-dropdown-item ${taxMode === 'LINE_ITEM' ? 'pr-tax-dropdown-item--selected' : ''}`}
                      onClick={() => handleSelectTaxMode('LINE_ITEM')}
                    >
                      <div className="pr-tax-item-icon">
                        <Layers size={16} />
                      </div>
                      <div className="pr-tax-item-content">
                        <div className="pr-tax-item-title">
                          <span>Line Item Tax</span>
                          {taxMode === 'LINE_ITEM' && <Check size={14} className="pr-tax-item-check" />}
                        </div>
                        <div className="pr-tax-item-desc">
                          Adds individual tax % column for each item in the table
                        </div>
                      </div>
                    </button>

                    {/* Option 2: Tax on Total Amount */}
                    <div className={`pr-tax-dropdown-item pr-tax-dropdown-item--total ${taxMode === 'TOTAL_AMOUNT' ? 'pr-tax-dropdown-item--selected' : ''}`}>
                      <div
                        className="pr-tax-item-clickable"
                        onClick={() => handleSelectTaxMode('TOTAL_AMOUNT')}
                      >
                        <div className="pr-tax-item-icon">
                          <Calculator size={16} />
                        </div>
                        <div className="pr-tax-item-content">
                          <div className="pr-tax-item-title">
                            <span>Tax on Total Amount</span>
                            {taxMode === 'TOTAL_AMOUNT' && <Check size={14} className="pr-tax-item-check" />}
                          </div>
                          <div className="pr-tax-item-desc">
                            Flat tax rate applied across order subtotal
                          </div>
                        </div>
                      </div>
                      {taxMode === 'TOTAL_AMOUNT' && (
                        <div className="pr-tax-rate-presets">
                          <span className="pr-tax-rate-label">Rate:</span>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={totalTaxRate}
                            onChange={(e) => handleTotalTaxRateChange(Number(e.target.value) || 0)}
                            className="pr-tax-rate-quick-input"
                          />
                          <span className="pr-tax-rate-pct">%</span>
                          <div className="pr-tax-preset-buttons">
                            {[5, 10, 18].map(p => (
                              <button
                                key={p}
                                type="button"
                                className={`pr-tax-preset-chip ${totalTaxRate === p ? 'pr-tax-preset-chip--active' : ''}`}
                                onClick={() => handleTotalTaxRateChange(p)}
                              >
                                {p}%
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Option 3: No Tax */}
                    <button
                      type="button"
                      className={`pr-tax-dropdown-item ${taxMode === 'NONE' ? 'pr-tax-dropdown-item--selected' : ''}`}
                      onClick={() => handleSelectTaxMode('NONE')}
                    >
                      <div className="pr-tax-item-icon">
                        <X size={16} />
                      </div>
                      <div className="pr-tax-item-content">
                        <div className="pr-tax-item-title">
                          <span>No Tax</span>
                          {taxMode === 'NONE' && <Check size={14} className="pr-tax-item-check" />}
                        </div>
                        <div className="pr-tax-item-desc">
                          No tax applied to this purchase order
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>

              {!isReadOnly && (
                <button
                  className="pr-btn pr-btn--sm pr-btn--ghost"
                  onClick={canCreatePO ? addItem : undefined}
                  disabled={!canCreatePO}
                  style={!canCreatePO ? { opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
                  title={!canCreatePO ? "Admin has not allowed this action. You do not have permission to add items." : undefined}
                >
                  <Plus size={14} /> Add Item
                </button>
              )}
            </div>
          </div>
          <div className="pr-items-table-wrap">
            <table className="pr-items-table">
              <colgroup>
                <col className="pr-col--no" />
                <col className="pr-col--desc" />
                <col className="pr-col--num" />
                <col className="pr-col--unit" />
                <col className="pr-col--price" />
                {taxMode === 'LINE_ITEM' && <col className="pr-col--tax" />}
                <col className="pr-col--total" />
                {!isReadOnly && <col className="pr-col--action" />}
              </colgroup>
              <thead>
                <tr>
                  <th className="pr-th--no">#</th>
                  <th className="pr-th--desc">Item Name / Description {!isReadOnly && <span className="pr-required">*</span>}</th>
                  <th className="pr-th--num">Qty {!isReadOnly && <span className="pr-required">*</span>}</th>
                  <th className="pr-th--unit">Unit</th>
                  <th className="pr-th--price">Unit Price {!isReadOnly && <span className="pr-required">*</span>}</th>
                  {taxMode === 'LINE_ITEM' && <th className="pr-th--tax">Tax (%)</th>}
                  <th className="pr-th--total">Total</th>
                  {!isReadOnly && <th className="pr-th--action"></th>}
                </tr>
              </thead>
              <tbody>
                {pr.items.map((item, idx) => (
                  <tr key={idx} className={itemValidationErrors[idx] ? 'pr-item--error-row' : ''}>
                    <td className="pr-td--no">{item.itemNo}</td>
                    <td className={`pr-td--desc ${itemValidationErrors[idx]?.itemName ? 'pr-item__cell--error' : ''}`}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <input
                          type="text"
                          value={item.itemName ?? ''}
                          disabled={isFormDisabled}
                          list="po-erp-stock-codes"
                          onChange={e => {
                            updateItem(idx, 'itemName', e.target.value);
                            clearItemError(idx, 'itemName');
                          }}
                          placeholder="Item Name *"
                          style={{
                            fontWeight: 600,
                          }}
                        />
                        <input
                          type="text"
                          value={item.description || ''}
                          disabled={isFormDisabled}
                          onChange={e => updateItem(idx, 'description', e.target.value)}
                          placeholder="Description / Specs"
                          className="cpo-table__input--sub"
                        />
                      </div>
                      {itemValidationErrors[idx]?.itemName && (
                        <span className="pr-field__error-msg">{itemValidationErrors[idx].itemName}</span>
                      )}
                    </td>
                    <td className={`pr-td--num ${itemValidationErrors[idx]?.quantity ? 'pr-item__cell--error' : ''}`}>
                      <input type="number" min="1" value={item.quantity === 0 ? '' : item.quantity} disabled={isFormDisabled}
                        onWheel={e => e.currentTarget.blur()}
                        onChange={e => { updateItem(idx, 'quantity', e.target.value === '' ? 0 : Math.max(0, Number(e.target.value))); clearItemError(idx, 'quantity'); }}
                      />
                      {itemValidationErrors[idx]?.quantity && <span className="pr-field__error-msg">{itemValidationErrors[idx].quantity}</span>}
                    </td>
                    <td className="pr-td--unit">
                      <select value={item.unit} disabled={isFormDisabled} onChange={e => updateItem(idx, 'unit', e.target.value)}>
                        {unitOptions.map((u) => (
                          <option key={u} value={u}>{u}</option>
                        ))}
                        {item.unit && !unitOptions.some(uo => uo.toLowerCase() === item.unit.toLowerCase()) && (
                          <option value={item.unit}>{item.unit}</option>
                        )}
                      </select>
                    </td>
                    <td className={`pr-td--num ${itemValidationErrors[idx]?.unitPrice ? 'pr-item__cell--error' : ''}`}>
                      <input type="number" min="0" step="any" placeholder="0" value={item.unitPrice === 0 ? '' : item.unitPrice} disabled={isFormDisabled}
                        onWheel={e => e.currentTarget.blur()}
                        onChange={e => { updateItem(idx, 'unitPrice', e.target.value === '' ? 0 : Math.max(0, Number(e.target.value))); clearItemError(idx, 'unitPrice'); }}
                      />
                      {itemValidationErrors[idx]?.unitPrice && <span className="pr-field__error-msg">{itemValidationErrors[idx].unitPrice}</span>}
                    </td>
                    {taxMode === 'LINE_ITEM' && (
                      <td className="pr-td--tax">
                        <div className="pr-tax-input-wrap">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={item.taxPercent === undefined || item.taxPercent === null ? '' : item.taxPercent}
                            onWheel={(e) => e.currentTarget.blur()}
                            onChange={(e) => {
                              const val = e.target.value === '' ? 0 : Math.max(0, Math.min(100, Number(e.target.value)));
                              updateItem(idx, 'taxPercent', val);
                            }}
                            className="pr-tax-cell-input"
                          />
                          <span className="pr-tax-input-suffix">%</span>
                        </div>
                        {Number(item.taxPercent) > 0 && (
                          <span className="pr-tax-cell-hint">
                            +{formatCurrency(((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0) * Number(item.taxPercent)) / 100, pr.currency)}
                          </span>
                        )}
                      </td>
                    )}
                    <td className="pr-td--total">{formatCurrency(item.total, pr.currency)}</td>
                    {!isReadOnly && (
                      <td className="pr-td--action">
                        <button
                          className="pr-item__delete"
                          onClick={canCreatePO ? () => deleteItem(idx) : undefined}
                          disabled={pr.items.length <= 1 || !canCreatePO}
                          style={!canCreatePO ? { opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
                          title={!canCreatePO ? "Admin has not allowed this action. You do not have permission to delete items." : undefined}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            <datalist id="po-erp-stock-codes">
              {erpStockItems.map((s) => (
                <option key={s.stockCode} value={s.stockCode}>
                  {s.description ? `${s.description} — Price: ${s.price ?? 'N/A'}` : s.stockCode}
                </option>
              ))}
            </datalist>
          </div>
        </section>

        {/* ── Notes & Totals Split Grid ── */}
        <div className="pr-bottom-grid">
          {/* ── Notes ── */}
          <section className="pr-section">
            <div className="pr-section__header"><FileText size={16} /> Notes</div>
            <div className="pr-section__grid pr-section__grid--1col">
              <div className="pr-field pr-field--wide">
                <label>Internal Notes</label>
                <textarea rows={3} value={pr.internalNotes} disabled={isReadOnly} onChange={e => updateField('internalNotes', e.target.value)} placeholder="Internal notes for procurement team..." />
              </div>
              <div className="pr-field pr-field--wide">
                <label>Special Instructions</label>
                <textarea rows={3} value={pr.specialInstructions} disabled={isReadOnly} onChange={e => updateField('specialInstructions', e.target.value)} placeholder="Special instructions for vendor..." />
              </div>
              <DataEntryFlexiFields
                formKey="purchase_requisition"
                formLabel="Purchase Requisition (PR)"
                fields={normalizeFlexiFieldList(pr.flexiFields)}
                onChange={(next) => updateField('flexiFields', next)}
                disabled={isFormDisabled}
                compact
              />
            </div>
          </section>

          {/* ── Totals ── */}
          <section className="pr-section pr-section--totals">
            <div className="pr-section__header"><Calculator size={16} /> Totals</div>
            <div className="pr-totals">
              {/* Document Currency Selector in Totals */}
              <div className="pr-totals__currency-bar">
                <span className="pr-totals__currency-label">
                  <Globe size={13} /> PO Currency
                </span>
                <CurrencySelector
                  value={pr.currency}
                  disabled={isReadOnly}
                  onChange={handleCurrencyChange}
                  size="sm"
                  className="pr-totals__currency-selector"
                />
              </div>

              <div className="pr-totals__grid">
                <div className="pr-total-row"><span>Subtotal</span><span>{formatCurrency(pr.subtotal, pr.currency)}</span></div>

                {taxMode === 'LINE_ITEM' && pr.taxTotal > 0 && (
                  <div className="pr-total-row pr-total-row--tax">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Layers size={13} style={{ color: 'var(--primary-500, #0a6ed1)' }} />
                      <span>Line Item Taxes</span>
                    </span>
                    <span style={{ fontWeight: 600, color: '#059669' }}>
                      +{formatCurrency(pr.taxTotal, pr.currency)}
                    </span>
                  </div>
                )}

                {taxMode === 'TOTAL_AMOUNT' && (
                  <div className="pr-total-row pr-total-row--tax">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Calculator size={13} style={{ color: 'var(--primary-500, #0a6ed1)' }} />
                      <span>Tax on Total</span>
                      <div className="pr-totals-tax-rate-wrap" title="Tax Rate (click to edit)">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={totalTaxRate}
                          onChange={(e) => handleTotalTaxRateChange(Number(e.target.value) || 0)}
                          className="pr-totals-tax-input"
                        />
                        <span className="pr-totals-tax-pct">%</span>
                      </div>
                    </span>
                    <span style={{ fontWeight: 600, color: '#059669' }}>
                      +{formatCurrency(pr.taxTotal, pr.currency)}
                    </span>
                  </div>
                )}
                <div className={`pr-total-row pr-total-row--grand ${contractBalance && pr.grandTotal > contractBalance.remainingValue ? 'pr-total-row--exceeded' : ''}`}>
                  <span>
                    Grand Total
                    {contractBalance && pr.grandTotal > contractBalance.remainingValue && (
                      <span className="pr-total-row__limit-warning" style={{ display: 'block', fontSize: 12, fontWeight: 400, color: '#dc2626', marginTop: 2 }}>
                        Exceeds remaining value by {formatCurrency(pr.grandTotal - contractBalance.remainingValue, contractBalance.currency || pr.currency)}
                      </span>
                    )}
                  </span>
                  <span>
                    {formatCurrency(pr.grandTotal, pr.currency)}
                    {contractBalance && (
                      <span style={{ display: 'block', fontSize: 12, fontWeight: 400, color: (contractBalance.remainingValue - pr.grandTotal) >= 0 ? '#059669' : '#dc2626', marginTop: 2 }}>
                        Remaining: {formatCurrency(Math.max(0, contractBalance.remainingValue - (pr.grandTotal > contractBalance.remainingValue ? 0 : pr.grandTotal)), contractBalance.currency || pr.currency)}
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* ── Send to Vendor Modal ── */}
      {/* ── Hidden Background Print / PDF Area ── */}
      <div
        ref={printAreaRef}
        className="po-print-area"
        style={{
          position: 'fixed',
          left: '-9999px',
          top: 0,
          width: '794px',
          background: '#ffffff',
          zIndex: -9999,
          opacity: 1,
          pointerEvents: 'none',
          padding: '24px 32px',
        }}
      >
        {pr && <PurchaseOrderDocument pr={pr} />}
      </div>

      {/* ── Send to Vendor Modal (only after approval) ── */}
      {showSendModal && (
        <div className="pr-modal-backdrop" onClick={() => !sending && setShowSendModal(false)}>
          <div className="pr-send-modal" onClick={e => e.stopPropagation()}>
            <div className="pr-send-modal__header">
              <span><Send size={18} /> Send to Vendor</span>
              <button className="pr-send-modal__close" onClick={() => setShowSendModal(false)} disabled={sending}><X size={18} /></button>
            </div>
            <div className="pr-send-modal__body">
              <div className="pr-field"><label>To</label><input value={sendTo} onChange={e => setSendTo(e.target.value)} /></div>
              <div className="pr-field"><label>CC</label><input value={sendCc} onChange={e => setSendCc(e.target.value)} placeholder="Optional" /></div>
              <div className="pr-field"><label>Subject</label><input value={sendSubject} onChange={e => setSendSubject(e.target.value)} /></div>
              <div className="pr-field pr-field--wide"><label>Message</label><textarea rows={5} value={sendMessage} onChange={e => setSendMessage(e.target.value)} /></div>
              <p className="pr-send-modal__note">
                The professional Purchase Order PDF will be automatically attached when sent. Make sure to save your changes first.
              </p>
            </div>
            <div className="pr-send-modal__footer">
              <button className="pr-btn pr-btn--outline" onClick={() => setShowSendModal(false)} disabled={sending}>Cancel</button>
              <button className="pr-btn pr-btn--primary" onClick={handleSend} disabled={sending || !sendTo.trim()}>
                {sending ? 'Sending…' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Purchase Order Preview Modal ── */}
      {showPreviewModal && pr && (
        <div className="pr-modal-backdrop" onClick={() => setShowPreviewModal(false)}>
          <div
            className="pr-preview-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="pr-preview-modal__header">
              <div className="pr-preview-modal__title-wrap">
                <div className="pr-preview-modal__icon">
                  <Eye size={18} />
                </div>
                <div>
                  <div className="pr-preview-modal__title">Purchase Order Preview</div>
                  <div className="pr-preview-modal__subtitle">
                    Official Document Format {pr.poNumber ? `(#${pr.poNumber})` : ''}
                  </div>
                </div>
              </div>
              <div className="pr-preview-modal__actions">
                <button
                  className="pr-btn pr-btn--outline"
                  onClick={handlePrint}
                  disabled={printing || downloadingPdf}
                  title="Print this Purchase Order"
                >
                  <Printer size={15} /> {printing ? 'Preparing…' : 'Print'}
                </button>
                <button
                  className="pr-btn pr-btn--primary"
                  onClick={handleDownloadPdf}
                  disabled={downloadingPdf || printing}
                  title="Download Official PDF"
                >
                  <Download size={15} /> {downloadingPdf ? 'Downloading…' : 'Download PDF'}
                </button>
                <button
                  className="pr-preview-modal__close-btn"
                  onClick={() => setShowPreviewModal(false)}
                  aria-label="Close Preview"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="pr-preview-modal__body">
              <div className="pr-preview-modal__sheet">
                <PurchaseOrderDocument pr={pr} />
              </div>
            </div>
          </div>
        </div>
      )}
      <ActionSendingOverlay
        isOpen={showSendingOverlay}
        docType="po"
        docNumber={pr?.poNumber}
        vendorName={pr?.vendorName}
        amount={pr?.grandTotal}
        currency={pr?.currency || companyDefaultCurrency || 'KES'}
        mode="approval"
      />
    </div>
  );
}
