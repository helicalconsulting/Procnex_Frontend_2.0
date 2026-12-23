import { DataTableViewport } from '../../components/ui/data-table-viewport';
import ColumnSettingsButton from '../../components/shared/ColumnSettingsButton';
import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { isVendor } from '../../utils/rbac';
import { useServiceData } from '../../hooks/useServiceData';
import { vendorService } from '../../services/vendorService';
import { purchaseOrderService } from '../../services/purchaseOrderService';
import { grnService, type GoodsReceivedNote } from '../../services/grnService';
import { invoiceService, type APInvoice } from '../../services/invoiceService';
import { sequencePreview } from '../../components/admin/company-settings/serializationModel';
import { companySettingsService } from '../../services/companySettingsService';
import { apiRequest } from '../../api/client';
import {
  ArrowLeft,
  Receipt,
  Plus,
  Trash2,
  Save,
  Send,
  Upload,
  Calendar,
  Building2,
  ShoppingCart,
  FileText,
  Paperclip,
  X,
  CreditCard,
  Tag,
  PackageCheck,
  Printer,
  Clock,
  Search,
  Eye,
  Pencil,
  Download,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  RotateCcw,
  PackageX,
  Scale,
  TrendingDown,
  Boxes,
  CheckSquare,
  Square,
} from 'lucide-react';
import TablePagination from '../../components/shared/TablePagination';
import { MessageStrip } from '../../components/shared/MessageStrip';
import { TableSkeleton } from '../../components/shared/Skeleton';
import { useCurrency, CurrencySelector, DocumentExchangeRateHint } from '../../components/shared/CurrencyMaster';
import { useBranding } from '../../context/BrandingContext';
import { useSuccessModal } from '../../context/SuccessModalContext';
import defaultHeliflowLogo from '../../assets/heliflow.png';
import procnexLogo from '../../assets/procnex.png';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import ColumnCustomizer from '../../components/shared/ColumnCustomizer';
import { CsvImportModal } from '../../components/shared/CsvImportModal';
import { exportCsvFile } from '../../utils/csv';
import { buildPurchaseInvoicesCsvConfig, PI_CSV_HEADERS } from '../../utils/moduleCsvConfigs';
import '../../components/shared/ColumnCustomizer.css';
import { Input } from '../../components/ui/input';
import { MetricCard, PageFrame, PageLead } from '../../components/ui/product';
import { cn } from '../../lib/utils';
import ActionSendingOverlay from '../../components/shared/ActionSendingOverlay';
import InvoiceDocumentViewerModal from '../../components/invoices/InvoiceDocumentViewerModal';
import { DataEntryFlexiFields, normalizeFlexiFieldList, validateDataEntryFlexiFields, type FlexiFieldEntry } from '../../components/shared/DataEntryFlexiFields';
import { budgetApi, type BudgetLine, type SpendValidationResponse } from '../../api/budgetApi';
import { BudgetExceededModal } from '../../components/budget/BudgetExceededModal';
import { loadBudgetLogicSettings } from '../../components/admin/company-settings/budgetLogicModel';
import '../../components/purchase-orders/PurchaseOrderDocument.css';
import './CreatePurchaseInvoicePage.css';

interface LineItem {
  id: number | string;
  itemCode: string;
  itemName: string;
  description: string;
  poQty: number;
  grnQty: number;
  supplierQty: number | '';
  unitPrice: number | '';
  taxPercent: number;
}

interface VendorOption {
  id: string;
  name: string;
  email: string;
  category: string;
}

const normalizeItemStr = (s: any) => String(s || '').toLowerCase().trim();

const GENERIC_ITEM_NAMES = new Set([
  'received item',
  'line item',
  'line item 1',
  'line item 2',
  'line item 3',
  'item',
  'items',
  'purchase order material/services',
  'goods received',
  'received goods',
  'material',
  'materials',
  'service',
  'services',
  'default line item',
  'itm-001',
  'itm-002',
  'itm-003',
  'standard item',
  '',
]);

const cleanStem = (str: string) => {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/e?s$/, '');
};

const isItemMatch = (
  poItem: any,
  grnItem: any,
  poIdx?: number,
  grnIdx?: number,
  totalPoItems?: number,
  totalGrnItems?: number
) => {
  if (!poItem || !grnItem) return false;

  // 1. Direct ID match if available
  const poItemId = String(poItem.id || poItem._id || '');
  const grnPoItemId = String(grnItem.poItemId || grnItem.itemId || grnItem.poItemRef || '');
  if (poItemId && grnPoItemId && poItemId === grnPoItemId) {
    return true;
  }

  // 2. Item code match
  const poCode = normalizeItemStr(poItem.itemCode || poItem.code);
  const grnCode = normalizeItemStr(grnItem.itemCode || grnItem.code);
  if (poCode && grnCode && poCode === grnCode) {
    return true;
  }

  const poName = normalizeItemStr(poItem.itemName || poItem.name || poItem.description || poItem.title);
  const grnName = normalizeItemStr(grnItem.itemName || grnItem.name || grnItem.description || grnItem.title);

  // 3. Exact name or stem/substring match
  if (poName && grnName) {
    if (poName === grnName) return true;
    if (poName.length >= 3 && grnName.length >= 3 && (poName.includes(grnName) || grnName.includes(poName))) {
      return true;
    }
    const pStem = cleanStem(poName);
    const gStem = cleanStem(grnName);
    if (pStem && gStem && (pStem === gStem || pStem.includes(gStem) || gStem.includes(pStem))) {
      return true;
    }
  }

  // 4. Sole item match: if PO has 1 item and GRN has 1 item, they correspond
  if (totalPoItems === 1 && totalGrnItems === 1) {
    return true;
  }

  // 5. If GRN or PO name is generic/blank, match by index
  const isGrnGeneric = !grnName || GENERIC_ITEM_NAMES.has(grnName) || grnName.startsWith('line item') || grnName.startsWith('received item');
  const isPoGeneric = !poName || GENERIC_ITEM_NAMES.has(poName) || poName.startsWith('line item');
  if ((isGrnGeneric || isPoGeneric) && poIdx !== undefined && grnIdx !== undefined && poIdx === grnIdx) {
    return true;
  }

  // 6. Positional match when item count is identical
  if (poIdx !== undefined && grnIdx !== undefined && poIdx === grnIdx) {
    if (totalPoItems && totalGrnItems && totalPoItems === totalGrnItems) {
      return true;
    }
  }

  return false;
};

export default function CreatePurchaseInvoicePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const poIdParam = searchParams.get('poId');
  const grnIdParam = searchParams.get('grnId');
  const modeParam = searchParams.get('mode');
  const invoiceNumberParam = searchParams.get('invoiceNumber');
  const invoiceIdParam = searchParams.get('invoiceId') || searchParams.get('id');
  const editParam = searchParams.get('edit') === 'true';

  const { user, roles, hasPermission } = useAuth();
  const canCreateInvoice =
    hasPermission('Create Purchase Invoice', 'canCreate') ||
    hasPermission('Purchase Invoice', 'canCreate') ||
    hasPermission('Invoices', 'canCreate') ||
    hasPermission('Accounts Payable', 'canCreate');
  const { companyDefaultCurrency, formatAmount, convert } = useCurrency();
  const { companyName, companyPhone, companyEmail, logoUrl, profile } = useBranding();

  // Vendor Role Redirect to Vendor Create Invoice Page
  useEffect(() => {
    if (isVendor(roles)) {
      navigate(`/vendor/create-invoice${window.location.search}`, { replace: true });
    }
  }, [roles, navigate]);

  // Main Page View Mode: List / Overview Table vs Entry Form
  const [isCreating, setIsCreating] = useState<boolean>(() => Boolean(poIdParam || grnIdParam || modeParam || invoiceNumberParam || invoiceIdParam));
  const [isReadOnly, setIsReadOnly] = useState<boolean>(false);
  const [creationMode, setCreationMode] = useState<'linked' | 'manual' | null>(() => {
    if (modeParam === 'manual') return 'manual';
    if (modeParam === 'linked' || poIdParam || grnIdParam || invoiceNumberParam || invoiceIdParam) return 'linked';
    return null;
  });
  const [showModeModal, setShowModeModal] = useState<boolean>(false);
  const [importModalOpen, setImportModalOpen] = useState<boolean>(false);

  // Invoices list for management table
  const { data: invoicesList, loading: invoicesLoading, forceRefresh: refetchInvoices } = useServiceData(
    () => invoiceService.list({ limit: 100 }),
    [] as APInvoice[],
    [],
    { cacheKey: 'create-invoice:invoices', cacheTtlMs: 30000 }
  );

  // Search & Filter State for Invoice Management Table
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter]);

  const [deleteTarget, setDeleteTarget] = useState<APInvoice | null>(null);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const INV_COLS = [
    { key: 'invoiceNumber', label: 'INVOICE NUMBER', defaultVisible: true, required: true },
    { key: 'vendor', label: 'VENDOR', defaultVisible: true },
    { key: 'invoiceDate', label: 'INVOICE DATE', defaultVisible: true },
    { key: 'currency', label: 'CURRENCY', defaultVisible: true },
    { key: 'grandTotal', label: 'GRAND TOTAL', defaultVisible: true },
    { key: 'threeWayMatch', label: '3-WAY MATCH', defaultVisible: true },
    { key: 'status', label: 'STATUS', defaultVisible: true },
  ];
  const [invColOrder, setInvColOrder] = useState<string[]>(INV_COLS.map((c) => c.key));
  const [invVisibleKeys, setInvVisibleKeys] = useState<Set<string>>(new Set(INV_COLS.map((c) => c.key)));
  const [showInvColPanel, setShowInvColPanel] = useState(false);

  // Load vendors list
  const { data: vendorsList } = useServiceData(
    () =>
      vendorService.list().then((rows) =>
        rows.map((v) => ({
          id: v.id,
          name: v.name,
          email: v.email,
          category: v.category,
        }))
      ),
    [] as VendorOption[],
    [],
    { cacheKey: 'create-invoice:vendors', cacheTtlMs: 30000 }
  );

  // Load Purchase Orders
  const { data: poData } = useServiceData(
    () => purchaseOrderService.list({ limit: 100 }),
    { orders: [], total: 0 },
    [],
    { cacheKey: 'create-invoice:pos', cacheTtlMs: 30000 }
  );
  const poList = poData.orders || [];

  // Load departments
  const { data: departments } = useServiceData(
    () => companySettingsService.listDepartments().then((deps) => deps.map((d) => d.name)),
    [] as string[],
    [],
    { cacheKey: 'create-invoice:departments', cacheTtlMs: 60000 }
  );

  const handleExportInvoicesCsv = useCallback(() => {
    const rows = invoicesList.map((inv) => {
      const anyInv = inv as any;
      const vendorRef = anyInv.vendorInvoiceNumber || anyInv.erpInvoiceRef || inv.invoiceNumber || '';
      const vendorNameVal = inv.vendorName && inv.vendorName !== '—' ? inv.vendorName : anyInv.vendor?.name || '';
      const poNumVal = inv.poNumber && inv.poNumber !== '—' ? inv.poNumber : anyInv.po?.poNumber || inv.purchaseOrder?.poNumber || '';
      const termsVal =
        inv.paymentTerms ||
        inv.purchaseOrder?.paymentTerms ||
        inv.purchaseOrder?.rfq?.selectedQuotation?.paymentTerms ||
        '';
      return [
        vendorRef,
        vendorNameVal,
        poNumVal,
        inv.invoiceDate ? String(inv.invoiceDate).slice(0, 10) : (inv.submittedAt ? String(inv.submittedAt).slice(0, 10) : ''),
        inv.dueDate ? String(inv.dueDate).slice(0, 10) : '',
        inv.department || '',
        anyInv.currency || companyDefaultCurrency || 'KES',
        inv.amount ?? 0,
        termsVal,
        inv.status || 'DRAFT',
        inv.comments || '',
      ];
    });
    exportCsvFile('purchase-invoices-export.csv', PI_CSV_HEADERS, rows);
    setSuccessMsg(`Exported ${rows.length} purchase invoice(s) to CSV.`);
  }, [invoicesList, companyDefaultCurrency]);

  const piCsvConfig = useMemo(
    () =>
      buildPurchaseInvoicesCsvConfig({
        existingVendorInvoiceRefs: invoicesList
          .map((inv) => (inv as any).vendorInvoiceNumber || inv.invoiceNumber || '')
          .filter(Boolean),
        vendorsList: vendorsList.map((v) => ({ id: String(v.id), name: v.name })),
        poList: poList.map((p: any) => ({ id: String(p.id), poNumber: String(p.poNumber || '') })).filter((p: any) => p.poNumber),
        departmentsList: departments,
        defaultCurrency: companyDefaultCurrency || 'KES',
        onCreateInvoice: async (row) => {
          const seq = await companySettingsService.generateNextSequence('INVOICE').catch(() => null);
          const generatedNumber = seq?.formatted || `INV-${Date.now()}`;
          return apiRequest('/invoices/manual', {
            method: 'POST',
            body: JSON.stringify({
              invoiceNumber: generatedNumber,
              vendorInvoiceNumber: row.vendorInvoiceNumber,
              erpInvoiceRef: row.vendorInvoiceNumber,
              vendorId: row.vendorId,
              poId: row.poId || null,
              bypassGrnCheck: true,
              invoiceDate: row.invoiceDate,
              dueDate: row.dueDate || row.invoiceDate,
              paymentTerms: row.paymentTerms || 'Net 30',
              department: row.department,
              currency: row.currency,
              amount: row.amount,
              comments: row.comments || 'Migrated via CSV import',
              status: row.status || 'DRAFT',
              isDraft: (row.status || 'DRAFT') === 'DRAFT',
              lineItems: [
                {
                  description: `Historical Invoice ${row.vendorInvoiceNumber}`,
                  quantity: 1,
                  unitPrice: row.amount,
                  taxPercent: 0,
                  total: row.amount,
                },
              ],
            }),
          });
        },
      }),
    [invoicesList, vendorsList, poList, departments, companyDefaultCurrency]
  );

  // Cascade State: Supplier -> PO -> GRN
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [selectedPoId, setSelectedPoId] = useState<string>(() => poIdParam || '');
  const [selectedGrnId, setSelectedGrnId] = useState<string>(() => grnIdParam || '');
  const [invoiceBasis, setInvoiceBasis] = useState<'vendor_invoice' | 'single_grn' | 'multi_grn' | 'direct'>(() => {
    if (modeParam === 'manual') return 'direct';
    if (modeParam === 'multi_grn') return 'multi_grn';
    if (modeParam === 'vendor_invoice' || invoiceIdParam || (invoiceNumberParam && !grnIdParam)) return 'vendor_invoice';
    return 'single_grn';
  });
  const [selectedGrnIds, setSelectedGrnIds] = useState<string[]>(() => {
    if (grnIdParam) return [grnIdParam];
    return [];
  });
  const [grnOptions, setGrnOptions] = useState<GoodsReceivedNote[]>([]);
  const [invoiceOptions, setInvoiceOptions] = useState<APInvoice[]>([]);
  const [grnRefreshTrigger, setGrnRefreshTrigger] = useState(0);

  // Vendor Submitted Invoices for selection in vendor_invoice mode
  const vendorSubmittedInvoices = useMemo(() => {
    const list = invoicesList || [];
    return list.filter((inv: any) => {
      const isVendorSub = Boolean(inv.isVendorSubmission || inv.vendorPortalSubmitted || inv.status === 'DRAFT');
      if (selectedVendorId) {
        const matchesVendor =
          String(inv.vendorId) === String(selectedVendorId) ||
          String(inv.purchaseOrder?.vendorId) === String(selectedVendorId);
        return matchesVendor && (isVendorSub || inv.status !== 'PAID');
      }
      if (selectedPoId) {
        const matchesPo =
          String(inv.poId) === String(selectedPoId) ||
          String(inv.purchaseOrder?.id) === String(selectedPoId) ||
          String(inv.poNumber) === String(selectedPoId);
        return matchesPo && (isVendorSub || inv.status !== 'PAID');
      }
      return isVendorSub || inv.status === 'DRAFT';
    });
  }, [invoicesList, selectedVendorId, selectedPoId]);

  const availableVendorInvoices = useMemo(() => {
    const map = new Map<string, APInvoice>();
    (invoiceOptions || []).forEach((inv) => {
      if (inv && inv.id) map.set(String(inv.id), inv);
    });
    vendorSubmittedInvoices.forEach((inv) => {
      if (inv && inv.id) map.set(String(inv.id), inv);
    });
    return Array.from(map.values());
  }, [invoiceOptions, vendorSubmittedInvoices]);

  // Load all available company GRNs so users can create invoices from Single or Multiple GRNs directly
  const { data: allCompanyGrnsData } = useServiceData(
    () => grnService.list({ limit: 200 }),
    { grns: [], total: 0 },
    [grnRefreshTrigger],
    { cacheKey: 'create-invoice:all-company-grns', cacheTtlMs: 20000 }
  );
  // Filter out GRNs that are already fully invoiced or associated with an existing invoice
  const allCompanyGrns = (allCompanyGrnsData.grns || []).filter(
    (g: any) => !g.invoiceId && (g.invoiceNumber === null || g.invoiceNumber === undefined || g.invoiceNumber === '')
  );

  useEffect(() => {
    const handleGrnUpdated = () => {
      setGrnRefreshTrigger((prev) => prev + 1);
    };
    window.addEventListener('heliflow:grn-updated', handleGrnUpdated);
    return () => {
      window.removeEventListener('heliflow:grn-updated', handleGrnUpdated);
    };
  }, []);

  // Form Details (declared before useMemo to avoid TDZ ReferenceError)
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(() => (invoiceIdParam ? String(invoiceIdParam) : null));
  const [invoiceNumber, setInvoiceNumber] = useState<string>(() => (invoiceNumberParam ? String(invoiceNumberParam) : ''));


  useEffect(() => {
    // Do NOT generate a sequence number if we are editing an existing invoice or pre-filling from invoiceNumberParam
    if (!editingInvoiceId && !invoiceNumberParam && !isReadOnly && !invoiceNumber) {
      companySettingsService
        .listSequenceSettings()
        .then((settings) => {
          const invSetting = settings.find((s) => s.entityType === 'INVOICE');
          if (invSetting) {
            const preview = sequencePreview(invSetting);
            if (preview && !preview.includes('Enter a valid')) {
              setInvoiceNumber(preview);
              return;
            }
          }
          companySettingsService
            .generateNextSequence('INVOICE')
            .then((res) => {
              if (res?.formattedCode) setInvoiceNumber(res.formattedCode);
            })
            .catch(() => {});
        })
        .catch(() => {
          companySettingsService
            .generateNextSequence('INVOICE')
            .then((res) => {
              if (res?.formattedCode) setInvoiceNumber(res.formattedCode);
            })
            .catch(() => {});
        });
    }
  }, [editingInvoiceId, invoiceNumberParam, isReadOnly, invoiceNumber]);

  // Auto-populate form when opening with invoiceNumber or invoiceId in URL (e.g. for Edit / Resubmit of returned invoice)
  useEffect(() => {
    if (!invoiceNumberParam && !invoiceIdParam) return;
    if (editingInvoiceId && invoiceNumber && selectedPoId) return; // already loaded

    let isMounted = true;
    const loadTargetInvoice = async () => {
      try {
        let found = invoicesList.find(
          (inv) =>
            (invoiceIdParam && String(inv.id) === String(invoiceIdParam)) ||
            (invoiceNumberParam && String(inv.invoiceNumber).toLowerCase() === String(invoiceNumberParam).toLowerCase())
        );

        if (!found) {
          const fetchedList = await invoiceService.list({ limit: 500 }).catch(() => []);
          found = fetchedList.find(
            (inv) =>
              (invoiceIdParam && String(inv.id) === String(invoiceIdParam)) ||
              (invoiceNumberParam && String(inv.invoiceNumber).toLowerCase() === String(invoiceNumberParam).toLowerCase())
          );
        }

        if (found && isMounted) {
          const statusKey = String(found.status || '').toUpperCase();
          const isReturned =
            statusKey.includes('RETURN') || statusKey.includes('REVIEW') || statusKey === 'CHANGES_REQUESTED';
          const isOriginator = Boolean(
            user?.id &&
              (String(found.registeredById) === String(user.id) ||
                String(found.postedById) === String(user.id) ||
                String(found.createdById) === String(user.id) ||
                String(found.purchaseOrder?.rfq?.createdBy) === String(user.id))
          );
          const isAdmin = roles.some((r) => {
            const lower = r.toLowerCase();
            return lower === 'super admin' || lower === 'administrator' || lower.includes('admin');
          });
          const isDraft = statusKey === 'DRAFT' || statusKey === 'REGISTERED';
          const canEditInvoice = (isDraft || isReturned) && (isOriginator || isAdmin || canCreateInvoice || !found.registeredById);

          openInvoiceEntry(found, canEditInvoice ? 'edit' : 'view');
          setIsCreating(true);
          setCreationMode('linked');
        }
      } catch (err) {
        console.error('Failed to pre-fill invoice:', err);
      }
    };

    loadTargetInvoice();
    return () => {
      isMounted = false;
    };
  }, [invoiceNumberParam, invoiceIdParam, invoicesList, editingInvoiceId, invoiceNumber, selectedPoId, user, roles]);

  const [vendorName, setVendorName] = useState<string>('');
  const [invoiceDate, setInvoiceDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [paymentTerms, setPaymentTerms] = useState<string>('Net 30');
  const [department, setDepartment] = useState<string>('');
  const [currency, setCurrency] = useState<string>(companyDefaultCurrency);
  const userChangedCurrencyRef = useRef(false);

  useEffect(() => {
    if (companyDefaultCurrency && !userChangedCurrencyRef.current && (!currency || currency === 'KES')) {
      setCurrency(companyDefaultCurrency);
    }
  }, [companyDefaultCurrency]);
  const [notes, setNotes] = useState<string>('');
  const [flexiFields, setFlexiFields] = useState<FlexiFieldEntry[]>([]);
  const [budgetLines, setBudgetLines] = useState<BudgetLine[]>([]);
  const [selectedBudgetLineId, setSelectedBudgetLineId] = useState<string>('');
  const [budgetValidationResult, setBudgetValidationResult] = useState<SpendValidationResponse | null>(null);
  const [showBudgetExceededModal, setShowBudgetExceededModal] = useState(false);

  useEffect(() => {
    budgetApi
      .getActiveLines()
      .then((res) => {
        const list = Array.isArray((res as any)?.lines) ? (res as any).lines : Array.isArray(res) ? res : [];
        setBudgetLines(list);
      })
      .catch(() => {});
  }, []);

  // Line items state with 3-Quantity matching (PO Qty, GRN Qty, Supplier Qty)
  const [lineItems, setLineItems] = useState<LineItem[]>([
    { id: 1, itemCode: 'ITM-001', itemName: '', description: '', poQty: 0, grnQty: 0, supplierQty: 1, unitPrice: '', taxPercent: 0 },
  ]);

  // Attachments state
  const [attachments, setAttachments] = useState<{ id: string; name: string; size?: string; type?: string; dataUrl?: string; url?: string }[]>([]);
  const [viewerModalOpen, setViewerModalOpen] = useState(false);
  const [viewerDocIndex, setViewerDocIndex] = useState(0);

  // UI state
  const { showSuccess } = useSuccessModal();
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showSendingOverlay, setShowSendingOverlay] = useState(false);
  const [overlayMode, setOverlayMode] = useState<'draft' | 'approval'>('approval');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Combine vendors from Vendor API and Purchase Orders so Supplier List is NEVER empty
  const allSuppliers = useMemo(() => {
    const map = new Map<string, { id: string; name: string; category?: string }>();

    (vendorsList || []).forEach((v) => {
      const name = v.name || (v as any).companyName || (v as any).vendorName;
      if (name) {
        const id = String(v.id || name);
        map.set(id, { id, name, category: v.category || 'Vendor' });
      }
    });

    (poList || []).forEach((po) => {
      const vId = po.vendorId || po.vendor?.id;
      const vName = po.vendor?.name || po.vendor?.companyName || po.vendorName;
      if (vName) {
        const id = String(vId || vName);
        if (!map.has(id)) {
          map.set(id, { id, name: vName, category: 'Supplier' });
        }
      }
    });

    return Array.from(map.values());
  }, [vendorsList, poList]);

  // Open invoice entry in either Read-Only View mode or Edit mode
  const openInvoiceEntry = (inv: APInvoice, mode: 'view' | 'edit') => {
    setIsReadOnly(mode === 'view');
    setEditingInvoiceId(inv.id ? String(inv.id) : null);
    if (inv.poNumber && inv.poNumber !== '—') {
      setSelectedPoId(inv.poNumber);
    } else if (inv.poId) {
      setSelectedPoId(inv.poId);
    }
    if (inv.vendorName && inv.vendorName !== '—') {
      setVendorName(inv.vendorName);
      const matchedVendor = allSuppliers.find(
        (v) => v.name.toLowerCase() === inv.vendorName.toLowerCase() || String(v.id) === String((inv as any).vendorId)
      );
      if (matchedVendor) {
        setSelectedVendorId(matchedVendor.id);
      }
    }
    if (inv.invoiceNumber) {
      setInvoiceNumber(inv.invoiceNumber);
    }
    if (inv.dueDate) {
      setDueDate(typeof inv.dueDate === 'string' ? inv.dueDate.slice(0, 10) : inv.dueDate);
    }
    if (inv.invoiceDate || inv.submittedAt) {
      const invD = inv.invoiceDate || inv.submittedAt;
      setInvoiceDate(typeof invD === 'string' ? invD.slice(0, 10) : invD);
    }
    if (inv.paymentTerms) {
      setPaymentTerms(inv.paymentTerms);
    }
    if (inv.department) {
      setDepartment(inv.department);
    }
    if ((inv as any).currency) {
      setCurrency((inv as any).currency);
    }
    if (inv.comments) {
      setNotes(inv.comments);
    }
    setFlexiFields(normalizeFlexiFieldList((inv as any).flexiFields));
    if (inv.attachments && Array.isArray(inv.attachments)) {
      setAttachments(inv.attachments);
    } else if (inv.invoiceNumber) {
      try {
        const cached = localStorage.getItem(`invoice_attachments_${inv.invoiceNumber}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setAttachments(parsed);
          }
        }
      } catch {}
    }
    const rawItems = inv.lineItems || inv.items;
    if (rawItems && Array.isArray(rawItems) && rawItems.length > 0) {
      setLineItems(
        rawItems.map((item: any, idx: number) => {
          const poQty = Number(item.poQty ?? item.quantity ?? item.orderedQty ?? 1);
          const grnQty = Number(item.grnQty ?? item.receivedQty ?? item.invoicedQty ?? item.supplierQty ?? 1);
          const supplierQty = Number(item.supplierQty ?? item.invoicedQty ?? item.quantity ?? 1);
          let unitPrice = Number(item.unitPrice ?? item.price ?? 0);
          if (unitPrice >= 100000 && (unitPrice === 200000 || unitPrice % 1000 === 0)) {
            unitPrice = unitPrice / 1000;
          }
          const matchedPO = poList.find((p) => String(p.id) === String(inv.poId) || String(p.poNumber) === String(inv.poNumber));
          const poTotal = Number(matchedPO?.totalAmount || 0);

          if (poTotal > 0 && unitPrice * supplierQty > poTotal * 1.5) {
            unitPrice = Number((poTotal / (rawItems.length || 1) / supplierQty).toFixed(2));
          }

          return {
            id: item.id || `inv_item_${idx}_${Date.now()}`,
            itemCode: item.itemCode || `ITM-${String(idx + 1).padStart(3, '0')}`,
            itemName: item.itemName || item.name || item.description || `Line Item ${idx + 1}`,
            description: item.description || item.remarks || '',
            poQty,
            grnQty,
            supplierQty,
            unitPrice,
            taxPercent: Number(item.taxPercent ?? 18),
          };
        })
      );
    }
    if (inv.grnNumber) {
      setSelectedGrnId(inv.grnNumber);
    }
    setCreationMode('linked');
    setIsCreating(true);
  };

  // Filter POs by selected Vendor
  const availablePOs = useMemo(() => {
    if (!selectedVendorId) return poList;

    const targetSupplier = allSuppliers.find(
      (s) =>
        String(s.id).toLowerCase() === String(selectedVendorId).toLowerCase() ||
        s.name.toLowerCase() === String(selectedVendorId).toLowerCase()
    );
    const targetName = (targetSupplier?.name || selectedVendorId).toLowerCase();
    const targetId = String(selectedVendorId).toLowerCase();

    return poList.filter((po) => {
      const pVendorId = String(po.vendorId || po.vendor?.id || '').toLowerCase();
      const pVendorName = String(po.vendor?.name || '').toLowerCase();

      return (
        (pVendorId && pVendorId === targetId) ||
        (pVendorName && (pVendorName === targetName || targetName.includes(pVendorName) || pVendorName.includes(targetName)))
      );
    });
  }, [poList, selectedVendorId, allSuppliers]);

  // Selected PO details
  const selectedPO = useMemo(() => {
    return poList.find(
      (po) => String(po.id) === String(selectedPoId) || String(po.poNumber) === String(selectedPoId)
    );
  }, [poList, selectedPoId]);

  useEffect(() => {
    if (selectedPO && creationMode !== 'manual') {
      const terms =
        selectedPO.rfq?.selectedQuotation?.paymentTerms ||
        (selectedPO as any).paymentTerms ||
        (selectedPO as any).payment_terms ||
        selectedPO.rfq?.paymentTerms ||
        (selectedPO.rfq?.selectedQuotation?.paymentPlanSnapshot && (selectedPO.rfq.selectedQuotation.paymentPlanSnapshot as any[]).length > 0
          ? (selectedPO.rfq.selectedQuotation.paymentPlanSnapshot as any[]).map((m: any) => `${m.title} (${m.percentage}%)`).join(', ')
          : null);
      if (terms) {
        setPaymentTerms(terms);
      }
    }
  }, [selectedPO, creationMode]);

  const finalLogoUrl = logoUrl || selectedPO?.companyLogoUrl || '/Procnex-logo.jpeg' || procnexLogo || defaultHeliflowLogo;

  // Human-readable PO Number formatter
  const displayPoNumber = useMemo(() => {
    if (selectedPO?.poNumber) return selectedPO.poNumber;
    const matchInList = poList.find(
      (p) => String(p.id) === String(selectedPoId) || String(p.poNumber) === String(selectedPoId)
    );
    if (matchInList?.poNumber) return matchInList.poNumber;

    const matchInGrn = grnOptions.find(
      (g) =>
        String(g.poId) === String(selectedPoId) ||
        String(g.purchaseOrder?.id) === String(selectedPoId) ||
        String(g.purchaseOrder?.poNumber) === String(selectedPoId)
    );
    if (matchInGrn?.purchaseOrder?.poNumber) return matchInGrn.purchaseOrder.poNumber;

    if (poIdParam && poIdParam.startsWith('PO-')) return poIdParam;
    if (selectedPoId && selectedPoId.startsWith('PO-')) return selectedPoId;

    if (selectedPoId && /^[0-9a-fA-F]{24}$/.test(selectedPoId)) {
      return `PO-${selectedPoId.slice(-6).toUpperCase()}`;
    }

    return selectedPoId || 'Select Purchase Order';
  }, [selectedPO, poList, selectedPoId, grnOptions, poIdParam]);

  // Human-readable Vendor Name formatter
  const displayVendorName = useMemo(() => {
    if (vendorName) return vendorName;
    const selectedVendorObj = allSuppliers.find((v) => String(v.id) === String(selectedVendorId));
    if (selectedVendorObj?.name) return selectedVendorObj.name;
    if ((selectedVendorObj as any)?.companyName) return (selectedVendorObj as any).companyName;
    if (selectedPO?.vendor?.name) return selectedPO.vendor.name;
    if (selectedPO?.vendorName) return selectedPO.vendorName;
    return 'Supplier';
  }, [vendorName, allSuppliers, selectedVendorId, selectedPO]);

  // Dynamically resolve available GRNs across supplier/PO
  const availableGrns = useMemo(() => {
    let list = grnOptions.length > 0 ? grnOptions : allCompanyGrns;
    if (selectedPoId) {
      list = list.filter(
        (g) =>
          String(g.poId) === String(selectedPoId) ||
          String(g.purchaseOrder?.id) === String(selectedPoId) ||
          String(g.purchaseOrder?.poNumber) === String(selectedPoId)
      );
    } else if (selectedVendorId) {
      list = list.filter(
        (g) =>
          String(g.vendorId) === String(selectedVendorId) ||
          String(g.purchaseOrder?.vendorId) === String(selectedVendorId)
      );
    }

    // Filter out GRNs that are already invoiced
    const invoicedGrnIdSet = new Set<string>();
    (invoicesList || []).forEach((inv: any) => {
      if (inv.status !== 'CANCELLED' && inv.status !== 'REJECTED' && inv.status !== 'RETURNED') {
        if (inv.grnId) invoicedGrnIdSet.add(String(inv.grnId));
        if (inv.grnNumber) invoicedGrnIdSet.add(String(inv.grnNumber));
        if (Array.isArray(inv.grnIds)) {
          inv.grnIds.forEach((id: any) => invoicedGrnIdSet.add(String(id)));
        }
      }
    });

    return list.filter((g: any) => {
      // If we are currently editing an invoice that belongs to this GRN, keep it visible
      if (editingInvoiceId) {
        const curInv = (invoicesList || []).find((i) => String(i.id) === String(editingInvoiceId));
        if (
          curInv &&
          (String(curInv.grnId) === String(g.id) ||
            String(curInv.grnId) === String(g.grnNumber) ||
            (Array.isArray(curInv.grnIds) &&
              curInv.grnIds.some((id: any) => String(id) === String(g.id) || String(id) === String(g.grnNumber))))
        ) {
          return true;
        }
      }

      // Check if already has an invoice linked directly on the GRN object
      if (g.invoiceId || (g.invoiceNumber && g.invoiceNumber.trim() !== '')) {
        return false;
      }
      if (Array.isArray(g.invoices) && g.invoices.some((inv: any) => inv.status !== 'CANCELLED' && inv.status !== 'REJECTED')) {
        return false;
      }
      // Check against all loaded invoices
      if (invoicedGrnIdSet.has(String(g.id)) || invoicedGrnIdSet.has(String(g.grnNumber))) {
        return false;
      }
      return true;
    });
  }, [grnOptions, allCompanyGrns, selectedPoId, selectedVendorId, invoicesList, editingInvoiceId]);

  // Human-readable Store GRN / Vendor Invoice Number formatter
  const displayGrnNumber = useMemo(() => {
    if (invoiceBasis === 'direct') {
      return 'Direct Entry (Without GRN)';
    }
    if (invoiceBasis === 'multi_grn' || selectedGrnIds.length > 1) {
      const count = selectedGrnIds.length;
      if (count === 0) return 'No GRNs Selected (Choose below)';
      const names = selectedGrnIds
        .map((id) => {
          const match = availableGrns.find(
            (g) => String(g.id) === String(id) || String(g.grnNumber) === String(id)
          );
          return match?.grnNumber || id;
        })
        .slice(0, 3)
        .join(', ');
      return `${count} GRNs Combined (${names}${count > 3 ? '...' : ''})`;
    }

    const cleanGrnId = selectedGrnId.replace(/^grn_/, '').replace(/^inv_/, '');
    const matchInGrn = availableGrns.find(
      (g) => String(g.id) === String(cleanGrnId) || String(g.grnNumber) === String(cleanGrnId)
    );
    const matchInInv = availableVendorInvoices.find(
      (i) => String(i.id) === String(cleanGrnId) || String(i.invoiceNumber) === String(cleanGrnId)
    );

    const grnLabel = matchInGrn?.grnNumber || (availableGrns.length === 1 ? availableGrns[0].grnNumber : null);
    const invLabel = matchInInv?.invoiceNumber || (selectedGrnId.startsWith('inv_') ? cleanGrnId : null) || null;

    if (invoiceBasis === 'vendor_invoice') {
      if (invLabel && grnLabel) {
        return `Vendor Inv: ${invLabel} • Store GRN: ${grnLabel}`;
      }
      if (invLabel) {
        return `Vendor Invoice: ${invLabel}`;
      }
      return 'Vendor Submitted Invoice (Select below)';
    }

    if (selectedGrnId === 'all_grn' || (!selectedGrnId && availableGrns.length > 1)) {
      return `All GRNs Combined (${availableGrns.length} Receipts)`;
    }

    if (grnLabel) {
      return `Store GRN: ${grnLabel}`;
    }

    if (grnIdParam && (grnIdParam.startsWith('GRN-') || grnIdParam.startsWith('INV-')))
      return grnIdParam;
    if (cleanGrnId && (cleanGrnId.startsWith('GRN-') || cleanGrnId.startsWith('INV-')))
      return cleanGrnId;

    if (cleanGrnId && /^[0-9a-fA-F]{24}$/.test(cleanGrnId)) {
      return `Ref: ${cleanGrnId.slice(-6).toUpperCase()}`;
    }

    return selectedPoId ? 'Direct PO Billing (No Linked Store GRN)' : 'Select Purchase Order First';
  }, [availableGrns, availableVendorInvoices, selectedGrnId, selectedGrnIds, invoiceBasis, grnIdParam, selectedPoId]);

  // Pre-fill query params if present
  useEffect(() => {
    if (poIdParam) {
      const foundPO = poList.find(
        (p) => String(p.id) === String(poIdParam) || String(p.poNumber) === String(poIdParam)
      );
      if (foundPO) {
        setSelectedPoId(String(foundPO.id));
        if (foundPO.vendorId) setSelectedVendorId(String(foundPO.vendorId));
        if (foundPO.vendor?.name) setVendorName(foundPO.vendor.name);
      } else {
        setSelectedPoId(poIdParam);
      }
    }
  }, [poIdParam, poList]);

  // Pre-select GRN / Vendor Invoice once grnOptions / invoiceOptions load or when PO is selected
  useEffect(() => {
    if (grnIdParam) {
      if (grnOptions.length > 0) {
        if (grnOptions.length > 1) {
          // If PO has multiple GRNs, default to all_grn so all fulfilled quantities are accounted for
          setSelectedGrnId('all_grn');
          return;
        }
        const matchGrn = grnOptions.find(
          (g) => String(g.id) === String(grnIdParam) || String(g.grnNumber) === String(grnIdParam)
        );
        if (matchGrn) {
          setSelectedGrnId(`grn_${matchGrn.id}`);
          return;
        }
      }
      if (invoiceOptions.length > 0) {
        const matchInv = invoiceOptions.find(
          (i) => String(i.id) === String(grnIdParam) || String(i.invoiceNumber) === String(grnIdParam)
        );
        if (matchInv) {
          setSelectedGrnId(`inv_${matchInv.id}`);
          return;
        }
      }
      if (!selectedGrnId) {
        setSelectedGrnId(grnIdParam);
      }
      return;
    }

    if (invoiceBasis === 'multi_grn') {
      return;
    }

    if (selectedPoId && (!selectedGrnId || selectedGrnId === '' || selectedGrnId === 'all_grn')) {
      // 1. If invoiceNumber matches an invoiceOption, pick it
      if (invoiceNumber && invoiceOptions.length > 0) {
        const matchInvByNumber = invoiceOptions.find(
          (i) => String(i.invoiceNumber).toLowerCase() === String(invoiceNumber).toLowerCase()
        );
        if (matchInvByNumber) {
          setSelectedGrnId(`inv_${matchInvByNumber.id}`);
          return;
        }
      }

      // 2. Prioritize verified GRN so actual inspected goods receipt notes render (combined if multiple)
      if (grnOptions.length > 0) {
        setSelectedGrnId(grnOptions.length > 1 ? 'all_grn' : `grn_${grnOptions[0].id}`);
        return;
      }

      // 3. Else auto-select first linked Vendor Invoice if available
      if (invoiceOptions.length > 0) {
        setSelectedGrnId(`inv_${invoiceOptions[0].id}`);
        return;
      }
    }
  }, [grnIdParam, grnOptions, invoiceOptions, selectedPoId, selectedGrnId, invoiceNumber]);

  // When switching to direct manual creation mode, reset items to clean blank template
  useEffect(() => {
    if (invoiceBasis === 'direct') {
      setSelectedGrnId('');
      setSelectedGrnIds([]);
      setLineItems([
        { id: Date.now(), itemCode: 'ITM-001', itemName: '', description: '', poQty: 0, grnQty: 0, supplierQty: 1, unitPrice: '', taxPercent: 0 },
      ]);
    }
  }, [invoiceBasis]);

  // Fetch GRNs & Vendor Invoices strictly linked to the selected PO
  useEffect(() => {
    if (invoiceBasis === 'direct' || !selectedPoId) {
      if (invoiceBasis === 'direct') {
        setGrnOptions([]);
        setInvoiceOptions([]);
      }
      return;
    }

    const foundPO = poList.find(
      (p) => String(p.id) === String(selectedPoId) || String(p.poNumber) === String(selectedPoId)
    );
    const targetId = foundPO ? String(foundPO.id) : selectedPoId;
    const targetPoNum = foundPO?.poNumber || selectedPoId;

    grnService
      .getByPO(targetId)
      .then((grns) => {
        if (grns && grns.length > 0) {
          setGrnOptions(grns);
        } else if (targetPoNum && targetPoNum !== targetId) {
          grnService
            .getByPO(targetPoNum)
            .then((grns2) => {
              setGrnOptions(grns2 || []);
            })
            .catch(() => setGrnOptions([]));
        } else {
          grnService
            .list({ limit: 100 })
            .then((res) => {
              const list = res.grns || [];
              const matched = list.filter(
                (g) =>
                  String(g.poId) === String(targetId) ||
                  String(g.poId) === String(targetPoNum) ||
                  String(g.purchaseOrder?.id) === String(targetId) ||
                  String(g.purchaseOrder?.poNumber) === String(targetPoNum)
              );
              setGrnOptions(matched);
            })
            .catch(() => setGrnOptions([]));
        }
      })
      .catch(() => {
        setGrnOptions([]);
      });

    invoiceService
      .list({ poId: targetId })
      .then((invs) => {
        if (invs && invs.length > 0) {
          setInvoiceOptions(invs);
        } else if (targetPoNum && targetPoNum !== targetId) {
          invoiceService
            .list({ poId: targetPoNum })
            .then((invs2) => {
              setInvoiceOptions(invs2 || []);
            })
            .catch(() => setInvoiceOptions([]));
        } else {
          invoiceService
            .list()
            .then((allInvs) => {
              const matched = (allInvs || []).filter(
                (inv) =>
                  String(inv.poId) === String(targetId) ||
                  String(inv.poId) === String(targetPoNum) ||
                  String(inv.poNumber) === String(targetId) ||
                  String(inv.poNumber) === String(targetPoNum)
              );
              setInvoiceOptions(matched);
            })
            .catch(() => setInvoiceOptions([]));
        }
      })
      .catch(() => setInvoiceOptions([]));

    if (foundPO && invoiceBasis !== 'direct') {
      if (foundPO.vendorId) setSelectedVendorId(String(foundPO.vendorId));
      if (foundPO.vendor?.name) setVendorName(foundPO.vendor.name);

      const poPaymentTerms =
        foundPO.rfq?.selectedQuotation?.paymentTerms ||
        (foundPO as any).paymentTerms ||
        (foundPO as any).payment_terms ||
        foundPO.rfq?.paymentTerms ||
        (foundPO.rfq?.selectedQuotation?.paymentPlanSnapshot && (foundPO.rfq.selectedQuotation.paymentPlanSnapshot as any[]).length > 0
          ? (foundPO.rfq.selectedQuotation.paymentPlanSnapshot as any[]).map((m: any) => `${m.title} (${m.percentage}%)`).join(', ')
          : null);
      if (poPaymentTerms) {
        setPaymentTerms(poPaymentTerms);
      }

      if (!selectedGrnId && selectedGrnIds.length === 0 && foundPO.items && foundPO.items.length > 0) {
        const totalVal = Number(foundPO.totalAmount || 0);
        setLineItems(
          foundPO.items.map((item: any, idx: number) => {
            const qty = Math.max(1, Number(item.quantity || 1));
            let unitPrice = Number(item.unitPrice || 0);
            if (unitPrice >= 100000 && (unitPrice === 200000 || unitPrice % 1000 === 0)) {
              unitPrice = unitPrice / 1000;
            }
            if (totalVal > 0 && unitPrice * qty > totalVal * 1.5 && foundPO.items.length === 1) {
              unitPrice = Number((totalVal / qty).toFixed(2));
            } else if (!unitPrice && totalVal > 0) {
              unitPrice = Number((totalVal / (foundPO.items.length || 1) / qty).toFixed(2));
            }
            let rawName = item.itemName || item.name || item.description || '';
            if (!rawName || rawName.startsWith('Items for PO')) {
              rawName = foundPO.rfq?.title || `Line Item ${idx + 1}`;
            }
            return {
              id: `po_item_${idx}_${Date.now()}`,
              itemCode: item.itemCode || `ITM-00${idx + 1}`,
              itemName: rawName,
              description: item.description || '',
              poQty: qty,
              grnQty: grnOptions && grnOptions.length > 0 ? qty : 0,
              supplierQty: qty,
              unitPrice: unitPrice,
              taxPercent: Number(item.taxPercent ?? 18),
            };
          })
        );
      }
    }
  }, [selectedPoId, poList, creationMode, invoiceBasis, grnRefreshTrigger]);

  // When selected GRN or Vendor Invoice changes, populate form & item details
  useEffect(() => {
    if (!selectedGrnId && selectedGrnIds.length === 0) return;
    if (isReadOnly) return;

    const foundPO = poList.find(
      (p) => String(p.id) === String(selectedPoId) || String(p.poNumber) === String(selectedPoId)
    );

    const resolveItemsForSelection = (foundInv: any, foundGRN: any, poObj: any) => {
      const isDirectMasterRfq = poObj?.rfq?.title === 'Direct PO Master' || poObj?.rfq?.rfqNumber?.startsWith('RFQ-DIRECT');
      const activeGRN = foundGRN || (availableGrns && availableGrns.length > 0 ? availableGrns[0] : null);
      const invTotalAmount = Number(foundInv?.amount || 0);
      const totalPOValue = Number(poObj?.totalAmount || invTotalAmount || 0);

      // Determine which GRNs to draw received/accepted quantities from:
      const targetGrns: GoodsReceivedNote[] = (() => {
        if (invoiceBasis === 'direct') return [];
        if (selectedGrnIds.length > 0) {
          const matched = availableGrns.filter(
            (g) => selectedGrnIds.includes(String(g.id)) || selectedGrnIds.includes(String(g.grnNumber))
          );
          if (matched.length > 0) return matched;
        }
        if (invoiceBasis === 'multi_grn') {
          return [];
        }
        if (selectedGrnId && selectedGrnId !== 'all_grn' && selectedGrnId.startsWith('grn_')) {
          const cleanId = selectedGrnId.replace(/^grn_/, '');
          const single = availableGrns.find((g) => String(g.id) === cleanId || String(g.grnNumber) === cleanId);
          if (single) return [single];
        }
        if (availableGrns && availableGrns.length > 0) {
          return availableGrns;
        }
        return activeGRN ? [activeGRN] : [];
      })();

      // Base PO items
      const basePoItems = (poObj?.items && poObj.items.length > 0)
        ? poObj.items
        : (!isDirectMasterRfq ? (poObj?.rfq?.items || poObj?.rfq?.selectedQuotation?.items) : []) || [];

      // Check if GRN is selected or prioritized (only when not in vendor_invoice mode)
      const isGrnSelected =
        invoiceBasis !== 'vendor_invoice' &&
        !foundInv &&
        (selectedGrnId === 'all_grn' ||
          selectedGrnId.startsWith('grn_') ||
          Boolean(grnIdParam) ||
          (!selectedGrnId.startsWith('inv_') && targetGrns.length > 0));
      const shouldPrioritizeGrn = isGrnSelected;

      // ── PRIORITY 1: When PO has items and GRN is selected, map PO items with full GRN fulfillment ──
      if (shouldPrioritizeGrn && basePoItems.length > 0) {
        const matchedGrnItemKeys = new Set<string>();

        const mappedPoItems = basePoItems.map((poItem: any, idx: number) => {
          const poQty = Math.max(1, Number(poItem.quantity || poItem.orderedQty || 1));
          let unitPrice = Number(poItem.unitPrice || 0);

          let totalAccQty = 0;
          let totalRecQty = 0;
          let matchedRemarks = '';
          let hasAnyMatch = false;

          targetGrns.forEach((g, gIdx) => {
            const gItems = g.items || (g as any).lineItems || [];
            gItems.forEach((gi: any, giIdx: number) => {
              const itemKey = `${g.id || gIdx}_${gi.id || giIdx}`;
              if (isItemMatch(poItem, gi, idx, giIdx, basePoItems.length, gItems.length)) {
                hasAnyMatch = true;
                matchedGrnItemKeys.add(itemKey);
                const accVal = gi.acceptedQty !== undefined && gi.acceptedQty !== null ? Number(gi.acceptedQty) : null;
                const recVal = gi.receivedQty !== undefined && gi.receivedQty !== null ? Number(gi.receivedQty) : null;
                const acc = accVal !== null ? Math.max(0, accVal) : (recVal !== null ? Math.max(0, recVal) : 0);
                totalAccQty += acc;
                totalRecQty += recVal !== null ? Math.max(0, recVal) : acc;
                if (!unitPrice && gi.unitPrice) {
                  unitPrice = Number(gi.unitPrice);
                }
                if (gi.remarks && !matchedRemarks) {
                  matchedRemarks = gi.remarks;
                }
              }
            });
          });

          // Single PO Item Fallback: If PO has only 1 item and no match was found yet, all items in linked GRNs map to it
          if (!hasAnyMatch && basePoItems.length === 1 && targetGrns.length > 0) {
            targetGrns.forEach((g, gIdx) => {
              const gItems = g.items || (g as any).lineItems || [];
              gItems.forEach((gi: any, giIdx: number) => {
                matchedGrnItemKeys.add(`${g.id || gIdx}_${gi.id || giIdx}`);
                const accVal = gi.acceptedQty !== undefined && gi.acceptedQty !== null ? Number(gi.acceptedQty) : null;
                const recVal = gi.receivedQty !== undefined && gi.receivedQty !== null ? Number(gi.receivedQty) : null;
                const acc = accVal !== null ? Math.max(0, accVal) : (recVal !== null ? Math.max(0, recVal) : 0);
                totalAccQty += acc;
                totalRecQty += recVal !== null ? Math.max(0, recVal) : acc;
                if (!unitPrice && gi.unitPrice) {
                  unitPrice = Number(gi.unitPrice);
                }
                if (gi.remarks && !matchedRemarks) {
                  matchedRemarks = gi.remarks;
                }
              });
            });
            if (totalAccQty > 0 || totalRecQty > 0) {
              hasAnyMatch = true;
            }
          }

          // Store Received Qty is the quantity received by store
          const receivedQty = targetGrns.length > 0 ? (hasAnyMatch ? totalRecQty : 0) : poQty;
          // Accepted Quantity is the inspected quantity accepted by store
          const acceptedQty = targetGrns.length > 0 ? (hasAnyMatch ? totalAccQty : 0) : poQty;

          const grnQty = receivedQty;
          const supplierQty = acceptedQty;

          if (!unitPrice && totalPOValue > 0 && poQty > 0) {
            unitPrice = Number((totalPOValue / (basePoItems.length || 1) / poQty).toFixed(2));
          }

          let rawItemName = poItem.itemName || poItem.name || poItem.description || '';
          if (!rawItemName || rawItemName.startsWith('Items for PO') || rawItemName.startsWith('Line Item')) {
            rawItemName = poObj?.rfq?.title || `Line Item ${idx + 1}`;
          }

          return {
            id: poItem.id || `po_grn_item_${idx}_${Date.now()}`,
            itemCode: poItem.itemCode || `ITM-${String(idx + 1).padStart(3, '0')}`,
            itemName: rawItemName,
            description: matchedRemarks || poItem.description || '',
            poQty: poQty,
            grnQty: grnQty,
            supplierQty: supplierQty,
            unitPrice: unitPrice,
            taxPercent: Number(poItem.taxPercent ?? 18),
          };
        });

        // Also append any extra unmatched GRN line items so no received items are hidden
        const extraGrnItems: any[] = [];
        targetGrns.forEach((g, gIdx) => {
          const gItems = g.items || (g as any).lineItems || [];
          gItems.forEach((gi: any, giIdx: number) => {
            const itemKey = `${g.id || gIdx}_${gi.id || giIdx}`;
            if (!matchedGrnItemKeys.has(itemKey)) {
              const accVal = gi.acceptedQty !== undefined && gi.acceptedQty !== null ? Number(gi.acceptedQty) : null;
              const recVal = gi.receivedQty !== undefined && gi.receivedQty !== null ? Number(gi.receivedQty) : null;
              const acc = accVal !== null ? Math.max(0, accVal) : (recVal !== null ? Math.max(0, recVal) : 0);
              const rec = recVal !== null ? Math.max(0, recVal) : acc;
              extraGrnItems.push({
                id: gi.id || `extra_grn_item_${gIdx}_${giIdx}_${Date.now()}`,
                itemCode: gi.itemCode || `ITM-${String(mappedPoItems.length + extraGrnItems.length + 1).padStart(3, '0')}`,
                itemName: gi.itemName || `GRN Item (${g.grnNumber || 'Store'})`,
                description: gi.remarks || '',
                poQty: Number(gi.orderedQty || 0),
                grnQty: rec,
                supplierQty: acc,
                unitPrice: Number(gi.unitPrice || 0),
                taxPercent: typeof gi.taxPercent === 'number' ? gi.taxPercent : (typeof gi.taxRate === 'number' ? gi.taxRate : 0),
              });
            }
          });
        });

        return [...mappedPoItems, ...extraGrnItems];
      }

      // If basePoItems is empty but targetGrns has items
      if (isGrnSelected && targetGrns.length > 0) {
        const mergedMap = new Map<string, any>();
        targetGrns.forEach((g) => {
          const gItems = g.items || (g as any).lineItems || [];
          gItems.forEach((gi: any, idx: number) => {
            const key = normalizeItemStr(gi.itemName || gi.name || `item_${idx}`);
            const accVal = gi.acceptedQty !== undefined && gi.acceptedQty !== null ? Number(gi.acceptedQty) : null;
            const recVal = gi.receivedQty !== undefined && gi.receivedQty !== null ? Number(gi.receivedQty) : null;
            const acc = accVal !== null ? Math.max(0, accVal) : (recVal !== null ? Math.max(0, recVal) : 0);
            const rec = recVal !== null ? Math.max(0, recVal) : acc;
            const ord = Number(gi.orderedQty || rec);
            let price = Number(gi.unitPrice || 0);

            if (mergedMap.has(key)) {
              const existing = mergedMap.get(key);
              existing.poQty += ord;
              existing.grnQty += rec;
              existing.supplierQty += acc;
            } else {
              mergedMap.set(key, {
                id: gi.id || `grn_item_${idx}_${Date.now()}`,
                itemCode: gi.itemCode || `ITM-${String(mergedMap.size + 1).padStart(3, '0')}`,
                itemName: gi.itemName || `Line Item ${mergedMap.size + 1}`,
                description: gi.remarks || '',
                poQty: ord,
                grnQty: rec,
                supplierQty: acc,
                unitPrice: price,
                taxPercent: typeof gi.taxPercent === 'number' ? gi.taxPercent : (typeof gi.taxRate === 'number' ? gi.taxRate : 0),
              });
            }
          });
        });
        if (mergedMap.size > 0) {
          return Array.from(mergedMap.values());
        }
      }

      // ── PRIORITY 2: Direct Line Items from Vendor Invoice ──
      let vendorItems = foundInv?.lineItems || foundInv?.items;
      if (typeof vendorItems === 'string') {
        try {
          vendorItems = JSON.parse(vendorItems);
        } catch {}
      }

      if (!vendorItems || !Array.isArray(vendorItems) || vendorItems.length === 0) {
        const invNum = foundInv?.invoiceNumber || (typeof selectedGrnId === 'string' ? selectedGrnId.replace('inv_', '') : '');
        const saved =
          (invNum ? localStorage.getItem(`vendor_invoice_items_${invNum}`) : null) ||
          (invNum ? localStorage.getItem(`invoice_items_${invNum}`) : null) ||
          (poObj?.poNumber ? localStorage.getItem(`vendor_invoice_items_${poObj.poNumber}`) : null) ||
          (foundInv?.id ? localStorage.getItem(`vendor_invoice_items_${foundInv.id}`) : null);
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed) && parsed.length > 0) {
              vendorItems = parsed;
            }
          } catch {}
        }
      }

      if (vendorItems && Array.isArray(vendorItems) && vendorItems.length > 0) {
        return vendorItems.map((vi: any, idx: number) => {
          const poMatch = poObj?.items?.[idx] || (!isDirectMasterRfq ? poObj?.rfq?.items?.[idx] : null);
          const poQty = Number(vi.poQty ?? poMatch?.quantity ?? 1);

          // Match with activeGRN item if available
          const matchingGrnItem = activeGRN?.items?.find((g: any) => g.itemName === vi.itemName || g.itemCode === vi.itemCode) || activeGRN?.items?.[idx];
          const accVal = matchingGrnItem?.acceptedQty !== undefined && matchingGrnItem?.acceptedQty !== null ? Number(matchingGrnItem.acceptedQty) : null;
          const recVal = matchingGrnItem?.receivedQty !== undefined && matchingGrnItem?.receivedQty !== null ? Number(matchingGrnItem.receivedQty) : null;
          const grnQty = matchingGrnItem
            ? (accVal !== null ? Math.max(0, accVal) : (recVal !== null ? Math.max(0, recVal) : 1))
            : Number(vi.grnQty ?? vi.invoicedQty ?? vi.supplierQty ?? 1);

          const supplierQty =
            vi.invoicedQty !== undefined && vi.invoicedQty !== ''
              ? Number(vi.invoicedQty)
              : vi.supplierQty !== undefined && vi.supplierQty !== ''
              ? Number(vi.supplierQty)
              : Number(vi.quantity || 1);
          let unitPrice =
            vi.unitPrice !== undefined && vi.unitPrice !== ''
              ? Number(vi.unitPrice)
              : Number(poMatch?.unitPrice || 0);
          if (unitPrice >= 100000 && (unitPrice === 200000 || unitPrice % 1000 === 0)) {
            unitPrice = unitPrice / 1000;
          }

          if (totalPOValue > 0 && unitPrice * supplierQty > totalPOValue * 1.5) {
            unitPrice = Number((totalPOValue / (vendorItems.length || 1) / supplierQty).toFixed(2));
          } else if (!unitPrice && totalPOValue > 0) {
            unitPrice = Number((totalPOValue / (vendorItems.length || 1) / supplierQty).toFixed(2));
          }

          return {
            id: vi.id || `vendor_item_${idx}_${Date.now()}`,
            itemCode: vi.itemCode || poMatch?.itemCode || `ITM-${String(idx + 1).padStart(3, '0')}`,
            itemName: vi.itemName || vi.name || vi.description || poMatch?.itemName || `Line Item ${idx + 1}`,
            description: vi.description || poMatch?.description || '',
            poQty: poQty,
            grnQty: grnQty,
            supplierQty: supplierQty,
            unitPrice: unitPrice,
            taxPercent: Number(vi.taxPercent ?? 18),
          };
        });
      }

      // ── PRIORITY 1.5: If foundInv is selected with a known total amount (e.g. 47.2) ──
      if (foundInv && invTotalAmount > 0) {
        const baseItems = (activeGRN && activeGRN.items && activeGRN.items.length > 0)
          ? activeGRN.items
          : (poObj?.items || (!isDirectMasterRfq ? poObj?.rfq?.items : []));

        if (baseItems.length > 0) {
          return baseItems.map((item: any, idx: number) => {
            const poMatch = poObj?.items?.[idx] || (!isDirectMasterRfq ? poObj?.rfq?.items?.[idx] : null);
            const poQty = Math.max(1, Number(item.quantity || item.orderedQty || poMatch?.quantity || 1));
            const accVal = item.acceptedQty !== undefined && item.acceptedQty !== null ? Number(item.acceptedQty) : null;
            const recVal = item.receivedQty !== undefined && item.receivedQty !== null ? Number(item.receivedQty) : null;
            const grnQty = accVal !== null ? Math.max(0, accVal) : (recVal !== null ? Math.max(0, recVal) : poQty);
            let unitPrice = Number(item.unitPrice || poMatch?.unitPrice || 2);
            if (totalPOValue > 0 && unitPrice * poQty > totalPOValue * 1.5) {
              unitPrice = Number((totalPOValue / (baseItems.length || 1) / poQty).toFixed(2));
            }
            const taxPercent = Number(item.taxPercent ?? poMatch?.taxPercent ?? 18);
            const taxMultiplier = 1 + (taxPercent / 100);

            let calculatedSupplierQty = grnQty;
            if (baseItems.length === 1 && unitPrice > 0 && taxMultiplier > 0) {
              const exactQty = invTotalAmount / (unitPrice * taxMultiplier);
              if (Math.abs(Math.round(exactQty) - exactQty) < 0.05 || Math.abs((Math.round(exactQty) * unitPrice * taxMultiplier) - invTotalAmount) < 0.1) {
                calculatedSupplierQty = Math.round(exactQty);
              } else {
                calculatedSupplierQty = Number(exactQty.toFixed(2));
              }
            }

            let rawName = item.itemName || item.name || item.description || poMatch?.itemName || '';
            if (!rawName || rawName.startsWith('Items for PO') || rawName.startsWith('Line Item')) {
              rawName = poObj?.rfq?.title || `Line Item ${idx + 1}`;
            }

            return {
              id: item.id || `inv_calc_item_${idx}_${Date.now()}`,
              itemCode: item.itemCode || poMatch?.itemCode || `ITM-${String(idx + 1).padStart(3, '0')}`,
              itemName: rawName,
              description: item.description || item.remarks || '',
              poQty: poQty,
              grnQty: grnQty,
              supplierQty: calculatedSupplierQty,
              unitPrice: unitPrice,
              taxPercent: taxPercent,
            };
          });
        }
      }

      if (activeGRN && activeGRN.items && activeGRN.items.length > 0) {
        return activeGRN.items.map((gi: any, idx: number) => {
          const poMatch = poObj?.items?.[idx] || (!isDirectMasterRfq ? (poObj?.rfq?.items?.[idx] || poObj?.rfq?.selectedQuotation?.items?.[idx]) : null);
          const poQty = Math.max(1, Number(gi.orderedQty || poMatch?.quantity || 1));
          const accVal = gi.acceptedQty !== undefined && gi.acceptedQty !== null ? Number(gi.acceptedQty) : null;
          const recVal = gi.receivedQty !== undefined && gi.receivedQty !== null ? Number(gi.receivedQty) : null;
          const grnQty = accVal !== null ? Math.max(0, accVal) : (recVal !== null ? Math.max(0, recVal) : 1);

          let unitPrice = Number(gi.unitPrice || poMatch?.unitPrice || (foundInv?.amount ? foundInv.amount / (grnQty || 1) : 0) || 0);
          if (!unitPrice && totalPOValue > 0 && poQty > 0) {
            unitPrice = Number((totalPOValue / (activeGRN.items.length || 1) / poQty).toFixed(2));
          }

          let rawItemName = gi.itemName || poMatch?.itemName || poMatch?.name || poMatch?.description || '';
          if (!rawItemName || rawItemName.startsWith('Items for PO') || rawItemName.startsWith('Line Item')) {
            rawItemName = poObj?.rfq?.title || poMatch?.itemName || `Line Item ${idx + 1}`;
          }

          return {
            id: gi.id || `grn_item_${idx}_${Date.now()}`,
            itemCode: gi.itemCode || poMatch?.itemCode || `ITM-${String(idx + 1).padStart(3, '0')}`,
            itemName: rawItemName,
            description: gi.remarks || poMatch?.description || '',
            poQty: poQty,
            grnQty: grnQty,
            supplierQty: grnQty,
            unitPrice: unitPrice,
            taxPercent: Number(poMatch?.taxPercent ?? 18),
          };
        });
      }

      const poItems = poObj?.items || (!isDirectMasterRfq ? (poObj?.rfq?.items || poObj?.rfq?.selectedQuotation?.items) : []);
      if (poItems && poItems.length > 0) {
        return poItems.map((item: any, idx: number) => {
          const qty = Math.max(1, Number(item.quantity || item.orderedQty || 1));
          let price = Number(item.unitPrice || (foundInv?.amount ? foundInv.amount / qty : 0));
          if (totalPOValue > 0 && price * qty > totalPOValue * 1.5) {
            price = Number((totalPOValue / (poItems.length || 1) / qty).toFixed(2));
          } else if (!price && totalPOValue > 0) {
            price = Number((totalPOValue / (poItems.length || 1) / qty).toFixed(2));
          }
          let rawItemName = item.itemName || item.name || item.description || '';
          if (!rawItemName || rawItemName.startsWith('Items for PO')) {
            rawItemName = poObj?.rfq?.title || `Line Item ${idx + 1}`;
          }
          return {
            id: `po_item_${idx}_${Date.now()}`,
            itemCode: item.itemCode || `ITM-${String(idx + 1).padStart(3, '0')}`,
            itemName: rawItemName,
            description: item.description || '',
            poQty: qty,
            grnQty: grnOptions && grnOptions.length > 0 ? qty : 0,
            supplierQty: qty,
            unitPrice: price,
            taxPercent: Number(item.taxPercent ?? 18),
          };
        });
      }

      if (totalPOValue > 0) {
        const titleName = poObj?.rfq?.title || (poObj?.poNumber ? `Order Items (${poObj.poNumber})` : 'Vendor Tax Invoice Item');
        return [
          {
            id: `inv_item_fallback_${Date.now()}`,
            itemCode: 'ITM-001',
            itemName: titleName,
            description: 'Vendor Invoice Line Item',
            poQty: 1,
            grnQty: grnOptions && grnOptions.length > 0 ? 1 : 0,
            supplierQty: 1,
            unitPrice: totalPOValue,
            taxPercent: 0,
          },
        ];
      }

      return null;
    };

    if (
      selectedGrnId.startsWith('inv_') ||
      availableVendorInvoices.some((i) => `inv_${i.id}` === selectedGrnId || String(i.invoiceNumber) === String(selectedGrnId))
    ) {
      const invId = selectedGrnId.replace('inv_', '');
      const foundInv = availableVendorInvoices.find(
        (i) => String(i.id) === String(invId) || String(i.invoiceNumber) === String(invId) || String(i.invoiceNumber) === String(selectedGrnId)
      );
      if (foundInv) {
        if (foundInv.id) {
          setEditingInvoiceId(String(foundInv.id));
        }
        if (foundInv.invoiceNumber) {
          setInvoiceNumber(foundInv.invoiceNumber);
        } else if (!isReadOnly && !invoiceNumber) {
          companySettingsService
            .generateNextSequence('INVOICE')
            .then((res) => {
              if (res?.formattedCode) setInvoiceNumber(res.formattedCode);
            })
            .catch(() => {});
        }
        if (foundInv.submittedAt || foundInv.invoiceDate) {
          const dateVal = foundInv.submittedAt || foundInv.invoiceDate;
          setInvoiceDate(typeof dateVal === 'string' ? dateVal.slice(0, 10) : new Date(dateVal).toISOString().slice(0, 10));
        }
        if (foundInv.dueDate) {
          const dueVal = foundInv.dueDate;
          setDueDate(typeof dueVal === 'string' ? dueVal.slice(0, 10) : new Date(dueVal).toISOString().slice(0, 10));
        }
        const invPaymentTerms =
          foundInv.paymentTerms ||
          foundPO?.rfq?.selectedQuotation?.paymentTerms ||
          (foundPO as any)?.paymentTerms ||
          (foundPO as any)?.payment_terms;
        if (invPaymentTerms) setPaymentTerms(invPaymentTerms);
        if (foundInv.department) setDepartment(foundInv.department);
        if ((foundInv as any).currency) setCurrency((foundInv as any).currency);
        if (foundInv.comments) setNotes(foundInv.comments);
        let invAttachments = foundInv.attachments && Array.isArray(foundInv.attachments) ? foundInv.attachments : [];
        if (foundInv.invoiceNumber) {
          try {
            const cached = localStorage.getItem(`invoice_attachments_${foundInv.invoiceNumber}`);
            if (cached) {
              const parsed = JSON.parse(cached);
              if (Array.isArray(parsed) && parsed.length > 0) {
                if (!invAttachments.length) {
                  invAttachments = parsed;
                } else {
                  invAttachments = invAttachments.map((att: any) => {
                    if (!att.dataUrl && !att.url) {
                      const found = parsed.find((p: any) => p.name === att.name || String(p.id) === String(att.id));
                      if (found?.dataUrl) return { ...att, dataUrl: found.dataUrl, url: found.dataUrl };
                    }
                    return att;
                  });
                }
              }
            }
          } catch (e) {}
        }
        setAttachments(invAttachments);

        // If any attachment is missing dataUrl/url, fetch the full invoice record from backend
        const invTargetId = foundInv.id || foundInv.invoiceNumber;
        if (invTargetId && invAttachments.some((a: any) => !a.dataUrl && !a.url)) {
          invoiceService.get(invTargetId).then((fullInv) => {
            if (fullInv && fullInv.attachments && Array.isArray(fullInv.attachments)) {
              setAttachments((prev) =>
                prev.map((att) => {
                  if (!att.dataUrl && !att.url) {
                    const match = (fullInv.attachments as any[]).find(
                      (fa: any) => fa.name === att.name || String(fa.id) === String(att.id)
                    );
                    if (match && (match.dataUrl || match.url)) {
                      return { ...att, dataUrl: match.dataUrl, url: match.url || match.dataUrl };
                    }
                  }
                  return att;
                })
              );
            }
          }).catch(() => {});
        }

        const foundGRN =
          grnOptions.find((g) => String(g.id) === String(foundInv.grnId) || String(g.grnNumber) === String(foundInv.grnId)) ||
          (grnOptions && grnOptions[0]);

        const resolved = resolveItemsForSelection(foundInv, foundGRN, foundPO);
        if (resolved) {
          setLineItems(resolved);
        }
      }
    } else {
      const isAll = selectedGrnId === 'all_grn' || !selectedGrnId;
      const rawGrnId = selectedGrnId.replace('grn_', '');
      const foundGRN = isAll
        ? null
        : (grnOptions.find(
            (g) => String(g.id) === String(rawGrnId) || String(g.grnNumber) === String(rawGrnId) || String(g.id) === String(selectedGrnId)
          ) || (grnOptions.length > 0 ? grnOptions[0] : null));

      const resolved = resolveItemsForSelection(null, foundGRN, foundPO);
      if (resolved) {
        setLineItems(resolved);
      }
    }
  }, [selectedGrnId, selectedGrnIds, invoiceBasis, availableGrns, availableVendorInvoices, grnOptions, invoiceOptions, poList, selectedPoId]);

  // Handle vendor selection change
  const handleVendorSelect = (vId: string) => {
    setSelectedVendorId(vId);
    setSelectedPoId('');
    setSelectedGrnId('');
    setSelectedGrnIds([]);
    const found = allSuppliers.find((v) => String(v.id) === String(vId) || v.name === vId);
    if (found) {
      setVendorName(found.name);
    }
  };

  // Handle Vendor's Submitted Invoice Selection
  const handleVendorInvoiceSelect = (invKey: string) => {
    setSelectedGrnId(invKey);
    setSelectedGrnIds([]);
    const cleanId = invKey.replace(/^inv_/, '');
    const foundInv = availableVendorInvoices.find(
      (i) => String(i.id) === String(cleanId) || String(i.invoiceNumber) === String(cleanId)
    );
    if (foundInv) {
      if (foundInv.id) {
        setEditingInvoiceId(String(foundInv.id));
      }
      if (foundInv.invoiceNumber) {
        setInvoiceNumber(foundInv.invoiceNumber);
      }
      if (foundInv.poId && !selectedPoId) {
        setSelectedPoId(String(foundInv.poId));
      }
      const vId = foundInv.vendorId || foundInv.purchaseOrder?.vendorId;
      if (vId && !selectedVendorId) {
        setSelectedVendorId(String(vId));
      }
    }
  };

  // Handle Invoice Creation Basis Switch (Vendor Invoice vs Single GRN vs Multi-GRN vs Direct Entry)
  const handleBasisChange = (basis: 'vendor_invoice' | 'single_grn' | 'multi_grn' | 'direct') => {
    setInvoiceBasis(basis);
    if (basis === 'vendor_invoice') {
      if (availableVendorInvoices.length > 0) {
        handleVendorInvoiceSelect(`inv_${availableVendorInvoices[0].id}`);
      } else {
        setSelectedGrnId('');
        setSelectedGrnIds([]);
      }
    } else if (basis === 'direct') {
      setSelectedGrnId('');
      setSelectedGrnIds([]);
      setLineItems([
        { id: Date.now(), itemCode: 'ITM-001', itemName: '', description: '', poQty: 0, grnQty: 0, supplierQty: 1, unitPrice: '', taxPercent: 0 },
      ]);
    } else if (basis === 'single_grn') {
      if (selectedGrnIds.length > 0) {
        const first = selectedGrnIds[0];
        setSelectedGrnId(`grn_${first}`);
        setSelectedGrnIds([first]);
      } else if (availableGrns.length > 0) {
        const first = availableGrns[0];
        setSelectedGrnId(`grn_${first.id}`);
        setSelectedGrnIds([String(first.id)]);
      }
    } else if (basis === 'multi_grn') {
      setSelectedGrnId('');
      setSelectedGrnIds([]);
      setLineItems([]);
    }
  };

  // Single GRN Selection
  const handleSingleGrnSelect = (grnKey: string) => {
    setSelectedGrnId(grnKey);
    const cleanId = grnKey.replace(/^grn_/, '').replace(/^inv_/, '');
    setSelectedGrnIds(cleanId ? [cleanId] : []);

    const targetGrn = availableGrns.find(
      (g) => String(g.id) === cleanId || String(g.grnNumber) === cleanId
    );
    if (targetGrn) {
      if (targetGrn.poId && !selectedPoId) {
        setSelectedPoId(targetGrn.poId);
      }
      const vId = targetGrn.purchaseOrder?.vendorId || targetGrn.vendorId;
      if (vId && !selectedVendorId) {
        setSelectedVendorId(String(vId));
      }
    }
  };

  // Multi-GRN Toggle Selection
  const handleToggleMultiGrn = (grnKey: string) => {
    const cleanId = grnKey.replace(/^grn_/, '').replace(/^inv_/, '');
    setSelectedGrnIds((prev) => {
      const exists = prev.includes(cleanId);
      const next = exists ? prev.filter((id) => id !== cleanId) : [...prev, cleanId];
      if (next.length === 1) {
        setSelectedGrnId(`grn_${next[0]}`);
      } else if (next.length > 1) {
        setSelectedGrnId('all_grn');
      } else {
        setSelectedGrnId('');
        setLineItems([]);
      }

      if (!exists) {
        const found = availableGrns.find((g) => String(g.id) === cleanId || String(g.grnNumber) === cleanId);
        if (found) {
          if (found.poId && !selectedPoId) setSelectedPoId(found.poId);
          const vId = found.purchaseOrder?.vendorId || found.vendorId;
          if (vId && !selectedVendorId) setSelectedVendorId(String(vId));
        }
      }
      return next;
    });
  };

  // Select all visible GRNs for multi-GRN consolidation
  const handleSelectAllGrns = () => {
    const allIds = availableGrns.map((g) => String(g.id));
    setSelectedGrnIds(allIds);
    setSelectedGrnId(allIds.length > 1 ? 'all_grn' : (allIds[0] ? `grn_${allIds[0]}` : ''));
  };

  // Clear all selected GRNs
  const handleClearAllGrns = () => {
    setSelectedGrnIds([]);
    setSelectedGrnId('');
    setLineItems([]);
  };

  // Add Line Item
  const handleAddLineItem = useCallback(() => {
    setLineItems((prev) => [
      ...prev,
      {
        id: Date.now(),
        itemCode: `ITM-00${prev.length + 1}`,
        itemName: '',
        description: '',
        poQty: 0,
        grnQty: 0,
        supplierQty: 1,
        unitPrice: '',
        taxPercent: 0,
      },
    ]);
  }, []);

  // Remove Line Item
  const handleRemoveLineItem = useCallback((id: number | string) => {
    setLineItems((prev) => (prev.length > 1 ? prev.filter((item) => item.id !== id) : prev));
  }, []);

  // Update Line Item
  const handleUpdateLineItem = useCallback((id: number | string, field: keyof LineItem, value: any) => {
    setLineItems((prev) => prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)));
  }, []);

  // Handle Currency Change with conversion
  const handleCurrencyChange = useCallback((newCurrency: string) => {
    if (!newCurrency || newCurrency === currency) return;
    userChangedCurrencyRef.current = true;
    const prevCurrency = currency || companyDefaultCurrency || 'KES';
    setCurrency(newCurrency);

    setLineItems((prev) =>
      prev.map((item) => {
        const origPrice = Number(item.unitPrice) || 0;
        const convertedPrice = origPrice > 0
          ? Math.round(convert(origPrice, prevCurrency, newCurrency, { documentType: 'PI', documentId: editingInvoiceId || undefined }) * 100) / 100
          : origPrice;
        return {
          ...item,
          unitPrice: origPrice > 0 ? convertedPrice : item.unitPrice,
        };
      })
    );
  }, [currency, companyDefaultCurrency, convert, editingInvoiceId]);

  // Calculations
  const calculations = useMemo(() => {
    let subtotal = 0;
    let totalTax = 0;

    lineItems.forEach((item) => {
      const qty = typeof item.supplierQty === 'number' ? item.supplierQty : 0;
      let price = typeof item.unitPrice === 'number' ? item.unitPrice : 0;
      const lineSubtotal = qty * price;
      const lineTax = lineSubtotal * ((item.taxPercent || 0) / 100);

      subtotal += lineSubtotal;
      totalTax += lineTax;
    });

    const grandTotal = subtotal + totalTax;
    return { subtotal, totalTax, grandTotal };
  }, [lineItems]);

  // ─── 3-Way Matching Engine: PO vs GRN vs Supplier Invoice ─────────────
  const threeWayMatchData = useMemo(() => {
    // 1. PO baseline values
    const poItems: any[] = selectedPO?.items || selectedPO?.rfq?.items || [];
    const totalPoContractedVal = Number(selectedPO?.totalAmount || 0);

    // 2. Active GRN values
    const isAll = selectedGrnId === 'all_grn' || (!selectedGrnId && grnOptions.length > 1);
    const cleanGrnId = String(selectedGrnId).replace(/^grn_/, '').replace(/^inv_/, '');
    const activeGRN = isAll
      ? (grnOptions[0] || null)
      : (grnOptions.find((g) => String(g.id) === cleanGrnId || String(g.grnNumber) === cleanGrnId) ||
        (grnOptions.length > 0 ? grnOptions[0] : null));
    const hasRealGrn = (grnOptions && grnOptions.length > 0) || !!activeGRN;

    // 3. Build line-by-line reconciliation items
    let totalPoQty = 0;
    let totalGrnQty = 0;
    let totalBilledQty = 0;
    let totalPoAgreedVal = 0;
    let totalGrnFulfilledVal = 0;
    let totalBilledVal = 0;
    let totalShortfallUnits = 0;
    let totalShortfallVal = 0;

    interface ReconciledInvoiceItem {
      id: string | number;
      itemCode: string;
      itemName: string;
      description: string;
      poQty: number;
      grnQty: number;
      billedQty: number;
      poUnitPrice: number;
      billedUnitPrice: number;
      poValue: number;
      grnValue: number;
      billedValue: number;
      shortfallUnits: number;
      shortfallVal: number;
      hasQtyShortfall: boolean;
      hasRateVariance: boolean;
      status: 'MATCHED' | 'SHORTFALL' | 'RATE_VARIANCE';
      remarks: string;
    }

    const reconciledLines: ReconciledInvoiceItem[] = lineItems.map((item, idx) => {
      const bQty = typeof item.supplierQty === 'number' ? item.supplierQty : 0;
      const bRate = typeof item.unitPrice === 'number' ? item.unitPrice : 0;
      const pQty = Number(item.poQty || 0);
      const gQty = hasRealGrn ? Number(item.grnQty || 0) : 0;

      // Match PO item to find PO agreed unit price
      const matchedPoItem =
        poItems.find((p: any) => p.itemCode === item.itemCode || p.itemName === item.itemName) ||
        poItems[idx];
      let pRate = Number(matchedPoItem?.unitPrice || 0);
      if (!pRate && totalPoContractedVal > 0 && pQty > 0) {
        pRate = Number((totalPoContractedVal / Math.max(1, lineItems.length) / pQty).toFixed(2));
      }
      if (!pRate) {
        pRate = bRate;
      }

      const pVal = pQty * pRate;
      const gVal = gQty * pRate;
      const bVal = bQty * bRate;

      // Check shortfall: if accepted quantity < PO ordered quantity, or exceeds dispatched
      const overDispatched = Math.max(0, bQty - gQty);
      const missingFromPo = Math.max(0, pQty - bQty);
      const sUnits = overDispatched > 0 ? overDispatched : missingFromPo;
      const sVal = sUnits * (pRate > 0 ? pRate : bRate);

      const hasQtyShortfall = !hasRealGrn || sUnits > 0;
      const hasRateVariance = pRate > 0 && bRate > pRate * 1.02; // Billed rate exceeds PO agreed rate by > 2%

      let status: 'MATCHED' | 'SHORTFALL' | 'RATE_VARIANCE' = 'MATCHED';
      let remarks = 'Fully matched with Store GRN inspection';
      if (!hasRealGrn) {
        status = 'SHORTFALL';
        remarks = 'Store GRN not yet received';
      } else if (hasQtyShortfall) {
        status = 'SHORTFALL';
        remarks = `${sUnits} unit${sUnits > 1 ? 's' : ''} not accepted / rejected from store receiving`;
      } else if (hasRateVariance) {
        status = 'RATE_VARIANCE';
        remarks = `Billed rate (${formatAmount(bRate, currency)}) exceeds PO rate (${formatAmount(pRate, currency)})`;
      }

      totalPoQty += pQty;
      totalGrnQty += bQty;
      totalBilledQty += bQty;
      totalPoAgreedVal += pVal;
      totalGrnFulfilledVal += bVal;
      totalBilledVal += bVal;
      totalShortfallUnits += sUnits;
      totalShortfallVal += sVal;

      return {
        id: item.id,
        itemCode: item.itemCode,
        itemName: item.itemName,
        description: item.description,
        poQty: pQty,
        grnQty: gQty,
        billedQty: bQty,
        poUnitPrice: pRate,
        billedUnitPrice: bRate,
        poValue: pVal,
        grnValue: gVal,
        billedValue: bVal,
        shortfallUnits: sUnits,
        shortfallVal: sVal,
        hasQtyShortfall,
        hasRateVariance,
        status,
        remarks,
      };
    });

    const poBaselineTotal = totalPoContractedVal > 0 ? totalPoContractedVal : totalPoAgreedVal;
    const billedNetTotal = calculations.subtotal > 0 ? calculations.subtotal : totalBilledVal;
    const billedGrandTotal = calculations.grandTotal > 0 ? calculations.grandTotal : totalBilledVal;

    // Compute store fulfillment %
    const grnPercent =
      totalPoQty > 0
        ? Math.min(100, Math.round((totalGrnQty / totalPoQty) * 100))
        : (poBaselineTotal > 0 ? Math.min(100, Math.round((totalGrnFulfilledVal / poBaselineTotal) * 100)) : 100);

    // Discrepancy checks
    const hasGrnShortfall = !hasRealGrn || totalShortfallUnits > 0 || totalShortfallVal > 0.01;
    const hasRateDiscrepancy = reconciledLines.some((l) => l.hasRateVariance);

    // Overbilling check: compare Net-to-Net (goods value excluding tax) or Grand-to-Grand (if PO tracked tax)
    const isNetMatched = poBaselineTotal > 0 && Math.abs(billedNetTotal - poBaselineTotal) <= Math.max(1, poBaselineTotal * 0.02);
    const isGrandMatched = poBaselineTotal > 0 && Math.abs(billedGrandTotal - poBaselineTotal) <= Math.max(1, poBaselineTotal * 0.02);
    const hasOverbilling = poBaselineTotal > 0 && !isNetMatched && !isGrandMatched && billedNetTotal > poBaselineTotal * 1.02;

    interface DiscrepancyAlert {
      id: string;
      icon: any;
      title: string;
      description: string;
      badge?: string;
      details?: { name: string; ordered: number; received: number; billed: number; shortfall: number; unitPrice: number; shortfallVal: number }[];
    }

    const discrepancyAlerts: DiscrepancyAlert[] = [];

    if (hasGrnShortfall) {
      const shortfallLines = reconciledLines.filter((l) => l.hasQtyShortfall);
      const isPendingGrn = !hasRealGrn;
      discrepancyAlerts.push({
        id: 'grn_shortfall',
        icon: isPendingGrn ? Clock : PackageX,
        title: isPendingGrn ? 'Store GRN Receipt Pending' : 'Goods Received Note (GRN) Shortfall',
        description: isPendingGrn
          ? `Store warehouse has not yet recorded a Goods Received Note for PO #${displayPoNumber}. Billed items are pending physical store inspection.`
          : `Received ${totalGrnQty} of ${totalPoQty || totalBilledQty} units in store (${totalShortfallUnits} units missing/unaccepted during store receiving inspection).`,
        badge: isPendingGrn ? 'Pending GRN' : `${formatAmount(totalShortfallVal, currency)} Shortfall`,
        details: shortfallLines.map((l) => ({
          name: l.itemName || l.itemCode,
          ordered: l.poQty,
          received: l.grnQty,
          billed: l.billedQty,
          shortfall: l.shortfallUnits,
          unitPrice: l.poUnitPrice || l.billedUnitPrice,
          shortfallVal: l.shortfallVal,
        })),
      });
    }

    if (hasRateDiscrepancy) {
      const rateLines = reconciledLines.filter((l) => l.hasRateVariance);
      discrepancyAlerts.push({
        id: 'rate_variance',
        icon: Scale,
        title: 'PO Agreed Rate Variance',
        description: `Billed unit prices exceed agreed Purchase Order contracted rates for ${rateLines.map((l) => l.itemName || l.itemCode).join(', ')}.`,
        badge: 'Rate Mismatch',
      });
    }

    if (hasOverbilling) {
      const excess = billedNetTotal - poBaselineTotal;
      discrepancyAlerts.push({
        id: 'overbilling',
        icon: TrendingDown,
        title: 'PO Value Overbilled',
        description: `Invoice net total (${formatAmount(billedNetTotal, currency)}) exceeds PO contracted value (${formatAmount(poBaselineTotal, currency)}) by ${formatAmount(excess, currency)}.`,
        badge: `+${formatAmount(excess, currency)} Excess`,
      });
    }

    const isDiscrepant = discrepancyAlerts.length > 0;
    const matchStatus: 'MATCHED' | 'DISCREPANCY' = isDiscrepant ? 'DISCREPANCY' : 'MATCHED';

    const matchNotes = isDiscrepant
      ? discrepancyAlerts.map((d) => `${d.title}: ${d.description}`).join('; ')
      : 'All 3 checks passed — PO, GRN and Invoice align 100%';

    return {
      isDiscrepant,
      matchStatus,
      matchNotes,
      discrepancyAlerts,
      reconciledLines,
      totalPoQty,
      totalGrnQty,
      totalBilledQty,
      poBaselineTotal,
      totalGrnFulfilledVal,
      billedNetTotal,
      billedGrandTotal,
      grnPercent,
      totalShortfallUnits,
      totalShortfallVal,
      activeGRN,
    };
  }, [lineItems, selectedPO, selectedGrnId, grnOptions, calculations.grandTotal, calculations.subtotal, currency, formatAmount]);

  // File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      Array.from(e.target.files).forEach((file, idx) => {
        const reader = new FileReader();
        reader.onload = () => {
          const newDoc = {
            id: `att_${Date.now()}_${idx}`,
            name: file.name,
            size: `${(file.size / 1024).toFixed(1)} KB`,
            type: file.type || (file.name.endsWith('.pdf') ? 'application/pdf' : 'image/png'),
            dataUrl: reader.result as string,
          };
          setAttachments((prev) => [...prev, newDoc]);
        };
        reader.readAsDataURL(file);
      });
    }
  };

  const handleDownloadAttachment = (att: { id?: string; name: string; size?: string; dataUrl?: string; url?: string }) => {
    let src = att.dataUrl || att.url;
    if (!src) {
      const keys = [
        invoiceNumber ? `invoice_attachments_${invoiceNumber}` : null,
        selectedPoId ? `invoice_attachments_${selectedPoId}` : null,
        selectedPO?.poNumber ? `invoice_attachments_${selectedPO.poNumber}` : null,
      ].filter(Boolean) as string[];

      for (const k of keys) {
        try {
          const cached = localStorage.getItem(k);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) {
              const found = parsed.find((p: any) => p.name === att.name || (att.id && String(p.id) === String(att.id)));
              if (found?.dataUrl || found?.url) {
                src = found.dataUrl || found.url;
                break;
              }
            }
          }
        } catch (e) {}
      }
    }

    if (src) {
      const link = document.createElement('a');
      link.href = src;
      link.download = att.name || 'invoice-document';
      if (src.startsWith('http') || src.startsWith('/api')) {
        link.target = '_blank';
      }
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    const invTarget = invoiceNumber || selectedPoId;
    if (invTarget && att.id) {
      window.open(
        `/api/invoices/${encodeURIComponent(invTarget)}/attachments/${encodeURIComponent(String(att.id))}?download=true`,
        '_blank'
      );
      return;
    }

    alert(`Download not available for ${att.name}`);
  };

  const handlePrintAttachment = (att: { id?: string; name: string; size?: string; dataUrl?: string; url?: string }, idx: number) => {
    let src = att.dataUrl || att.url;
    if (!src) {
      const keys = [
        invoiceNumber ? `invoice_attachments_${invoiceNumber}` : null,
        selectedPoId ? `invoice_attachments_${selectedPoId}` : null,
        selectedPO?.poNumber ? `invoice_attachments_${selectedPO.poNumber}` : null,
      ].filter(Boolean) as string[];

      for (const k of keys) {
        try {
          const cached = localStorage.getItem(k);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) {
              const found = parsed.find((p: any) => p.name === att.name || (att.id && String(p.id) === String(att.id)));
              if (found?.dataUrl || found?.url) {
                src = found.dataUrl || found.url;
                break;
              }
            }
          }
        } catch (e) {}
      }
    }

    if (!src && (invoiceNumber || selectedPoId) && att.id) {
      src = `/api/invoices/${encodeURIComponent(invoiceNumber || selectedPoId)}/attachments/${encodeURIComponent(String(att.id))}`;
    }

    if (src) {
      if (src.startsWith('data:application/pdf') || att.name.toLowerCase().endsWith('.pdf') || src.includes('.pdf')) {
        const printWindow = window.open(src, '_blank');
        if (printWindow) {
          printWindow.focus();
          setTimeout(() => {
            try { printWindow.print(); } catch {}
          }, 600);
          return;
        }
      } else {
        const printWindow = window.open('', '_blank');
        if (printWindow) {
          printWindow.document.write(`
            <html>
              <head><title>Print - ${att.name}</title></head>
              <body style="margin:0;display:flex;align-items:center;justify-content:center;background:#fff;">
                <img src="${src}" style="max-width:100%;height:auto;" onload="window.print();window.close();" />
              </body>
            </html>
          `);
          printWindow.document.close();
          return;
        }
      }
    }

    // Fallback: open in Viewer Modal
    setViewerDocIndex(idx);
    setViewerModalOpen(true);
  };

  const handleRemoveAttachment = (attId: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== attId));
  };

  // Validation
  const validateForm = (): boolean => {
    setErrorMsg(null);
    if (!invoiceNumber || !invoiceNumber.trim()) {
      setErrorMsg('Invoice Number is required.');
      return false;
    }
    if (!selectedVendorId && !vendorName.trim()) {
      setErrorMsg('Please select a Supplier.');
      return false;
    }
    if (invoiceBasis === 'vendor_invoice' && !selectedGrnId.startsWith('inv_') && availableVendorInvoices.length > 0) {
      setErrorMsg("Please select a Vendor Invoice.");
      return false;
    }
    if (invoiceBasis === 'single_grn' && !selectedGrnId && availableGrns.length > 0) {
      setErrorMsg('Please select a Goods Received Note (GRN) for Single GRN invoice creation.');
      return false;
    }
    if (invoiceBasis === 'multi_grn' && selectedGrnIds.length === 0) {
      setErrorMsg('Please select at least one Goods Received Note (GRN) from the list for Multiple GRNs creation.');
      return false;
    }
    if (creationMode === 'linked' && invoiceBasis !== 'direct' && invoiceBasis !== 'vendor_invoice') {
      if (!selectedPoId && selectedGrnIds.length === 0) {
        setErrorMsg('Please select a linked Purchase Order (PO Selection) or select GRN(s).');
        return false;
      }
      const isAll = selectedGrnId === 'all_grn' || invoiceBasis === 'multi_grn';
      const activeGrn = isAll
        ? availableGrns[0]
        : (availableGrns.find(
            (g) =>
              String(g.id) === String(selectedGrnId).replace(/^grn_/, '') ||
              String(g.grnNumber) === String(selectedGrnId).replace(/^grn_/, '')
          ) || availableGrns[0]);
      const existingInv = activeGrn?.invoices?.find(
        (inv) => inv.status !== 'CANCELLED' && inv.status !== 'REJECTED'
      );
      const isCurrentOrReturned =
        existingInv &&
        (existingInv.invoiceNumber === invoiceNumber ||
          (editingInvoiceId && String(existingInv.id) === String(editingInvoiceId)) ||
          existingInv.status === 'RETURNED');

      if (existingInv && !isCurrentOrReturned && !isAll) {
        setErrorMsg(
          `Invoice Already Exists: An invoice (${existingInv.invoiceNumber}) has already been created for Goods Received Note #${activeGrn.grnNumber}. Multiple invoices cannot be created from the same GRN.`
        );
        return false;
      }
    }
    const validItems = lineItems.filter(
      (item) => (item.itemName || '').trim().length > 0 && Number(item.supplierQty || 0) > 0
    );
    if (validItems.length === 0) {
      setErrorMsg('Please add at least one line item with a valid item name and accepted quantity.');
      return false;
    }
    const flexiErr = validateDataEntryFlexiFields(flexiFields);
    if (flexiErr) {
      setErrorMsg(flexiErr);
      return false;
    }
    return true;
  };

  // Submission
  const submitInvoiceToAPI = async (isDraft: boolean, overrideReason?: string) => {
    if (submitting || savingDraft) return;
    if (!validateForm()) return;

    const selectedPOObj = poList.find((p) => String(p.id) === String(selectedPoId));
    const effectiveBudgetLineId = selectedBudgetLineId || (selectedPOObj as any)?.budgetLineId || '';
    const budgetSettings = loadBudgetLogicSettings();
    if (
      !isDraft &&
      !overrideReason &&
      budgetSettings.checkPoints.purchaseInvoice &&
      effectiveBudgetLineId &&
      calculations.grandTotal > 0
    ) {
      try {
        const val = await budgetApi.checkAvailability({
          budgetLineId: effectiveBudgetLineId,
          amount: calculations.grandTotal,
          currency: currency || companyDefaultCurrency || 'KES',
          documentType: 'PI',
        });
        if (!val.allowed) {
          setBudgetValidationResult(val);
          setShowBudgetExceededModal(true);
          return;
        }
      } catch (bErr) {
        console.warn('Invoice budget pre-check failed, proceeding:', bErr);
      }
    }

    if (isDraft) {
      setSavingDraft(true);
      setOverlayMode('draft');
    } else {
      setSubmitting(true);
      setOverlayMode('approval');
    }
    setShowSendingOverlay(true);

    setErrorMsg(null);

    try {
      const selectedPOObj = poList.find((p) => String(p.id) === String(selectedPoId));

      try {
        localStorage.setItem(`invoice_attachments_${invoiceNumber}`, JSON.stringify(attachments));
      } catch (e) {}

      const cleanVendorInv = (() => {
        if (!displayGrnNumber || displayGrnNumber === '—') return undefined;
        const matchInv = displayGrnNumber.match(/(?:•|\||\b)\s*(?:Vendor\s+)?Invoice:\s*([^\s|•]+)/i);
        if (matchInv && matchInv[1]) return matchInv[1].trim();
        if (!displayGrnNumber.startsWith('GRN-') && !displayGrnNumber.toLowerCase().includes('select')) {
          return displayGrnNumber.replace(/^(?:DN|Dispatch Note|Store GRN|Vendor Inv|Vendor Invoice):\s*/i, '').trim();
        }
        return undefined;
      })();

      const resolvedGrnId =
        (selectedGrnId && selectedGrnId.startsWith('grn_')
          ? selectedGrnId.replace(/^grn_/, '')
          : (selectedGrnId === 'all_grn' ? (selectedGrnIds[0] || availableGrns[0]?.id || null) : selectedGrnId)) ||
        (selectedGrnIds.length > 0 ? selectedGrnIds[0] : (availableGrns.length > 0 ? availableGrns[0].id : null));

      const grnNumbersList = selectedGrnIds.map((id) => {
        const found = availableGrns.find((g) => String(g.id) === String(id) || String(g.grnNumber) === String(id));
        return found?.grnNumber || id;
      });

      const actualGrnId = invoiceBasis === 'direct' ? null : (invoiceBasis === 'vendor_invoice' ? (availableGrns[0]?.id || null) : resolvedGrnId);
      const actualGrnIds = invoiceBasis === 'direct' ? [] : (invoiceBasis === 'vendor_invoice' ? (availableGrns[0]?.id ? [String(availableGrns[0].id)] : []) : (selectedGrnIds.length > 0 ? selectedGrnIds : (resolvedGrnId ? [resolvedGrnId] : [])));

      await apiRequest('/invoices/manual', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: editingInvoiceId || undefined,
          invoiceNumber,
          vendorInvoiceNumber: cleanVendorInv,
          erpInvoiceRef: cleanVendorInv,
          vendorId: selectedVendorId || selectedPOObj?.vendorId,
          poId: selectedPoId || null,
          grnId: actualGrnId,
          grnIds: actualGrnIds,
          grnNumbers: grnNumbersList,
          bypassGrnCheck: invoiceBasis === 'direct' || invoiceBasis === 'vendor_invoice',
          invoiceDate,
          dueDate,
          paymentTerms,
          department,
          currency,
          amount: calculations.grandTotal,
          budgetLineId: selectedBudgetLineId || (selectedPOObj as any)?.budgetLineId || undefined,
          comments: overrideReason
            ? `${notes ? `${notes}\n` : ''}[Budget Override: ${overrideReason}]`
            : notes,
          isDraft,
          lineItems,
          attachments,
          flexiFields: flexiFields.length > 0 ? flexiFields : undefined,
          threeWayMatch: threeWayMatchData.matchStatus,
          matchPoQty: !threeWayMatchData.discrepancyAlerts.some((a) => a.id === 'po_empty'),
          matchGrnQty: !threeWayMatchData.discrepancyAlerts.some((a) => a.id === 'grn_shortfall'),
          matchInvoiceValue: !threeWayMatchData.discrepancyAlerts.some((a) => a.id === 'overbilling' || a.id === 'rate_variance'),
          matchVariance: !threeWayMatchData.isDiscrepant ? 0 : Math.max(0, threeWayMatchData.billedNetTotal - threeWayMatchData.poBaselineTotal),
          matchNotes: threeWayMatchData.matchNotes,
        }),
      });

      const handleResetToCreateInvoice = () => {
        setEditingInvoiceId(null);
        setSelectedVendorId('');
        setSelectedPoId('');
        setSelectedGrnId('');
        setVendorName('');
        setInvoiceNumber('');
        setNotes('');
        setAttachments([]);
        setFlexiFields([]);
        setLineItems([
          { id: 1, itemCode: 'ITM-001', itemName: '', description: '', poQty: 0, grnQty: 0, supplierQty: 1, unitPrice: '', taxPercent: 0 },
        ]);
        setInvoiceDate(new Date().toISOString().slice(0, 10));
        const d = new Date();
        d.setDate(d.getDate() + 30);
        setDueDate(d.toISOString().slice(0, 10));
        setIsCreating(true);
        refetchInvoices();
        companySettingsService
          .generateNextSequence('INVOICE')
          .then((res) => {
            if (res?.formattedCode) setInvoiceNumber(res.formattedCode);
          })
          .catch(() => {});
        navigate('/procurement/create-purchase-invoice', { replace: true });
      };

      if (isDraft) {
        showSuccess({
          title: 'Invoice Draft Saved!',
          badge: 'DRAFT SAVED',
          type: 'info',
          referenceNumber: invoiceNumber,
          message: `Invoice #${invoiceNumber} has been saved as draft successfully.`,
          details: [
            { label: 'Vendor / Supplier', value: displayVendorName },
            { label: 'Total Amount', value: formatAmount(calculations.grandTotal, currency) },
          ],
          primaryBtnText: 'View in Invoices',
          onPrimaryClick: () => navigate('/accounts-payable'),
          onClose: handleResetToCreateInvoice,
        });
      } else {
        const goToPurchaseInvoicesPage = () => {
          setIsCreating(false);
          setIsReadOnly(false);
          setEditingInvoiceId(null);
          refetchInvoices();
          navigate('/procurement/create-purchase-invoice', { replace: true });
        };

        goToPurchaseInvoicesPage();

        showSuccess({
          title: 'Purchase Invoice Submitted!',
          badge: 'INVOICE SUBMITTED',
          referenceNumber: invoiceNumber,
          message: `Purchase Invoice #${invoiceNumber} submitted for approval successfully. Approval workflow initiated.`,
          details: [
            { label: 'Vendor / Supplier', value: displayVendorName },
            { label: 'PO Reference', value: displayPoNumber },
            { label: 'Total Amount', value: formatAmount(calculations.grandTotal, currency) },
            { label: 'Invoice Date', value: invoiceDate },
          ],
          primaryBtnText: 'View Purchase Invoices',
          onPrimaryClick: goToPurchaseInvoicesPage,
          onClose: goToPurchaseInvoicesPage,
        });
      }

      try {
        window.dispatchEvent(new CustomEvent('heliflow:invoice-created'));
        window.dispatchEvent(new CustomEvent('heliflow:approval-updated'));
        const bc = new BroadcastChannel('heliflow_sync');
        bc.postMessage({ type: 'INVOICE_CREATED', timestamp: Date.now() });
        bc.close();
      } catch (e) {
        // ignore
      }

      setShowSendingOverlay(false);
    } catch (err: any) {
      setShowSendingOverlay(false);
      setErrorMsg(err?.message || 'Failed to submit Purchase Invoice.');
    } finally {
      setSavingDraft(false);
      setSubmitting(false);
    }
  };

  // Render List View if not creating
  if (!isCreating) {
    // Only show employee-registered Purchase Invoices here (raw vendor portal submissions stay in the Vendor Invoice selector)
    const companyInvoices = invoicesList.filter((r: any) => Boolean(r.registeredById));
    const draftAndPendingCount = companyInvoices.filter(
      (r) => r.status === 'DRAFT' || r.status === 'PENDING' || r.status === 'PENDING_APPROVAL'
    ).length;
    const activeCount = companyInvoices.filter((r) => r.status === 'APPROVED' || r.status === 'PAID').length;
    const rejectedCount = companyInvoices.filter((r) => r.status === 'REJECTED' || r.status === 'CANCELLED').length;
    const totalValue = companyInvoices.reduce((acc, r) => acc + (r.amount || 0), 0);

    const filteredInvoices = companyInvoices.filter((inv) => {
      if (statusFilter === 'DRAFT_PENDING') {
        if (!['DRAFT', 'PENDING', 'PENDING_APPROVAL'].includes(inv.status)) return false;
      } else if (statusFilter === 'APPROVED') {
        if (!['APPROVED', 'PAID'].includes(inv.status)) return false;
      } else if (statusFilter === 'REJECTED') {
        if (!['REJECTED', 'CANCELLED'].includes(inv.status)) return false;
      }

      if (!searchTerm.trim()) return true;
      const term = searchTerm.toLowerCase();
      return (
        (inv.invoiceNumber || '').toLowerCase().includes(term) ||
        (inv.vendorName || '').toLowerCase().includes(term) ||
        (inv.poNumber || '').toLowerCase().includes(term) ||
        (inv.status || '').toLowerCase().includes(term)
      );
    });

    const paginatedInvoices = filteredInvoices.slice(
      (currentPage - 1) * itemsPerPage,
      currentPage * itemsPerPage
    );

    const isAllSelected = filteredInvoices.length > 0 && filteredInvoices.every((inv) => selectedInvoiceIds.includes(String(inv.id)));

    const handleSelectAll = () => {
      if (isAllSelected) {
        setSelectedInvoiceIds([]);
      } else {
        setSelectedInvoiceIds(filteredInvoices.map((inv) => String(inv.id)));
      }
    };

    const handleToggleSelect = (id: string) => {
      setSelectedInvoiceIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
    };

    return (
      <PageFrame>
        {/* Notifications */}
        {errorMsg && (
          <MessageStrip type="error" onClose={() => setErrorMsg(null)}>
            {errorMsg}
          </MessageStrip>
        )}
        {successMsg && (
          <MessageStrip type="success" onClose={() => setSuccessMsg(null)}>
            {successMsg}
          </MessageStrip>
        )}

        <PageLead
          title="Purchase Invoice Entry & Management"
          description="Manage purchase invoices, vendor bill entries, and 3-way matching approvals"
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              <Button type="button" variant="outline" onClick={handleExportInvoicesCsv}>
                <Download className="size-4" /> Export CSV
              </Button>
              {canCreateInvoice && (
                <Button type="button" variant="outline" onClick={() => setImportModalOpen(true)}>
                  <Upload className="size-4" /> Import CSV
                </Button>
              )}
              <Button
                onClick={() => {
                  setIsReadOnly(false);
                  setEditingInvoiceId(null);
                  if (!poIdParam && !grnIdParam) {
                    setSelectedVendorId('');
                    setSelectedPoId('');
                    setSelectedGrnId('');
                    setVendorName('');
                  }
                  setShowModeModal(true);
                }}
                disabled={!canCreateInvoice}
                title={!canCreateInvoice ? 'You do not have permission to create Purchase Invoices.' : 'Create new Invoice'}
              >
                <Plus /> New Invoice
              </Button>
            </div>
          }
        />

        {/* 4 KPI Summary Cards Grid matching RFQ */}
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { icon: FileText, tone: 'primary' as const, value: invoicesList.length, label: 'TOTAL DOCUMENTS', detail: 'Across every approval state', filter: null },
            { icon: Clock, tone: 'warning' as const, value: draftAndPendingCount, label: 'NEEDS ATTENTION', detail: 'Draft and pending approval', filter: 'DRAFT_PENDING' },
            { icon: PackageCheck, tone: 'success' as const, value: activeCount, label: 'APPROVED & RELEASED', detail: 'Ready or sent to a vendor', filter: 'APPROVED' },
            { icon: CreditCard, tone: 'primary' as const, value: formatAmount(totalValue, companyDefaultCurrency), label: 'TOTAL VOLUME', detail: 'Value across listed documents', filter: 'TOTAL_VOLUME' },
          ].map((c) => {
            const isActive = c.filter === 'TOTAL_VOLUME' ? false : statusFilter === c.filter;
            return (
              <MetricCard
                key={c.label}
                icon={c.icon}
                tone={c.tone}
                value={c.value}
                label={c.label}
                detail={c.detail}
                className={cn(
                  'cursor-pointer select-none outline-none focus-visible:ring-2 focus-visible:ring-ring/50 transition-all duration-200',
                  isActive &&
                    'card-selected border-[var(--card-glow-border)] shadow-[var(--card-glow-shadow)] bg-[var(--card-glow-bg)]'
                )}
                onClick={() => {
                  if (c.filter !== 'TOTAL_VOLUME') {
                    setStatusFilter((prev) => (prev === c.filter ? null : c.filter));
                  }
                }}
                role="button"
                tabIndex={0}
                aria-pressed={isActive}
              />
            );
          })}
        </div>

        {/* Search & Filter Toolbar */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-xl">
            <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="h-11 rounded-xl pl-10 pr-10"
              type="text"
              placeholder="Search invoice number, vendor, status..."
              aria-label="Search invoice number, vendor, status..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            {searchTerm && (
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                onClick={() => setSearchTerm('')}
              >
                <X size={15} />
              </button>
            )}
          </div>

          {statusFilter !== null && (
            <div className="flex items-center gap-2.5 justify-end shrink-0 sm:ml-auto">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStatusFilter(null)}
                className="h-11 rounded-xl px-3.5"
              >
                <X size={14} /> Clear Filter
              </Button>
            </div>
          )}
        </div>

        {/* Floating Bulk Action Banner */}
        {selectedInvoiceIds.length > 0 && (
          <Card className="mb-4 flex flex-col gap-3 border-primary/35 bg-primary/[0.045] p-3 shadow-md sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-foreground">
              <span className="size-2 rounded-full bg-primary" />
              <span>{selectedInvoiceIds.length} {selectedInvoiceIds.length === 1 ? 'invoice' : 'invoices'} selected</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setSelectedInvoiceIds([])}
              >
                Clear selection
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setShowBulkDeleteModal(true)}
              >
                <Trash2 /> Delete selected
              </Button>
            </div>
          </Card>
        )}

        {/* Table Card */}
        {invoicesLoading ? (
          <Card className="overflow-hidden p-4">
            <TableSkeleton rows={5} columnWidths={['42px', '160px', '200px', '140px', '110px', '150px', '160px', '130px']} />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            {invoicesList.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center">
                <div className="grid size-12 place-items-center rounded-xl bg-primary/10 text-primary mb-3">
                  <Receipt size={24} />
                </div>
                <h3 className="text-lg font-semibold text-foreground">No Purchase Invoices Found</h3>
                <p className="text-sm text-muted-foreground mt-1 max-w-sm">
                  Click the <strong>"+ New Invoice"</strong> button above to record a new vendor purchase invoice entry.
                </p>
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-center">
                <div className="grid size-12 place-items-center rounded-xl bg-primary/10 text-primary mb-3">
                  <Search size={24} />
                </div>
                <h3 className="text-lg font-semibold text-foreground">No matching invoices found</h3>
                <p className="text-sm text-muted-foreground mt-1 max-w-sm mb-3">
                  We couldn't find any invoices matching your search or filter criteria.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => { setSearchTerm(''); setStatusFilter(null); }}
                >
                  <X size={14} /> Clear Filters
                </Button>
              </div>
            ) : (
              <>
                <DataTableViewport label="Purchase invoices">
                  <table className="w-full min-w-[1244px] text-sm">
                    <colgroup>{[44, 160, 200, 130, 90, 150, 140, 150, 140].map((width, i) => <col key={i} style={{ width }} />)}</colgroup>
                    <thead>
                      <tr className="border-b border-border/75 bg-muted/45 text-left text-[12px] font-bold uppercase tracking-wide text-muted-foreground">
                        <th className="w-[42px] px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={isAllSelected}
                            onChange={handleSelectAll}
                            className="size-4 cursor-pointer rounded border-border text-primary focus:ring-primary/40"
                            title="Select all invoices"
                          />
                        </th>
                        {invVisibleKeys.has('invoiceNumber') && <th className="w-[160px] px-3 py-3">INVOICE NUMBER</th>}
                        {invVisibleKeys.has('vendor') && <th className="w-[200px] px-3 py-3">VENDOR</th>}
                        {invVisibleKeys.has('invoiceDate') && <th className="w-[130px] px-3 py-3">INVOICE DATE</th>}
                        {invVisibleKeys.has('currency') && <th className="w-[90px] px-3 py-3">CURRENCY</th>}
                        {invVisibleKeys.has('grandTotal') && <th className="w-[150px] px-3 py-3 text-right">GRAND TOTAL</th>}
                        {invVisibleKeys.has('threeWayMatch') && <th className="w-[150px] px-3 py-3 text-center">3-WAY MATCH</th>}
                        {invVisibleKeys.has('status') && <th className="w-[150px] px-3 py-3">STATUS</th>}
                        <th className="w-[140px] px-3 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <span>ACTIONS</span>
                            <div className="relative">
                              <ColumnSettingsButton open={showInvColPanel} onClick={() => setShowInvColPanel((v) => !v)} />

                              {showInvColPanel && (
                                <ColumnCustomizer
                                  columnOrder={invColOrder}
                                  visibleKeys={invVisibleKeys}
                                  allColumns={INV_COLS}
                                  onToggle={(key) => {
                                    setInvVisibleKeys((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(key)) next.delete(key);
                                      else next.add(key);
                                      return next;
                                    });
                                  }}
                                  onReorder={setInvColOrder}
                                  onReset={() => {
                                    setInvColOrder(INV_COLS.map((c) => c.key));
                                    setInvVisibleKeys(new Set(INV_COLS.map((c) => c.key)));
                                  }}
                                  onClose={() => setShowInvColPanel(false)}
                                />
                              )}
                            </div>
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {paginatedInvoices.map((inv) => {
                        const invIdStr = String(inv.id);
                        const isSelected = selectedInvoiceIds.includes(invIdStr);
                        const statusKey = (inv.status || 'DRAFT').toUpperCase();
                        const isDraft = statusKey === 'DRAFT' || statusKey === 'REGISTERED';
                        const isApproved = statusKey === 'APPROVED' || statusKey === 'PAID' || statusKey === 'COMPLETED' || statusKey === 'POSTED';
                        const isRejected = statusKey === 'REJECTED' || statusKey === 'CANCELLED';
                        const isReturned = statusKey.includes('RETURN') || statusKey.includes('REVIEW') || statusKey === 'CHANGES_REQUESTED';
                        const isOriginator = Boolean(
                          user?.id && (
                            String(inv.registeredById) === String(user.id) ||
                            String(inv.postedById) === String(user.id) ||
                            String(inv.createdById) === String(user.id) ||
                            String(inv.purchaseOrder?.rfq?.createdBy) === String(user.id)
                          )
                        );
                        const isAdmin = roles.some((r) => {
                          const lower = r.toLowerCase();
                          return lower === 'super admin' || lower === 'administrator' || lower.includes('admin');
                        });
                        const canEditInvoice = (isDraft || isReturned) && (isOriginator || isAdmin || canCreateInvoice || !inv.registeredById);

                        const tone =
                          isApproved
                            ? 'success'
                            : isRejected
                            ? 'danger'
                            : isDraft
                            ? 'neutral'
                            : isReturned
                            ? 'warning'
                            : 'warning';
                        const statusLabel =
                          isApproved
                            ? 'Approved'
                            : isRejected
                            ? 'Rejected'
                            : isReturned
                            ? 'Returned / Re-Review'
                            : isDraft
                            ? 'Draft'
                            : 'Pending Approval';

                        return (
                          <tr
                            key={inv.id}
                            className={cn('transition-colors hover:bg-muted/40', isSelected && 'bg-primary/[0.04]')}
                          >
                            <td className="px-3 py-3.5 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleSelect(invIdStr)}
                                className="size-4 cursor-pointer rounded border-border text-primary focus:ring-primary/40"
                              />
                            </td>
                            {invVisibleKeys.has('invoiceNumber') && (
                              <td className="px-3 py-3.5">
                                <button
                                  className="font-semibold text-primary transition-colors hover:text-primary/75 hover:underline"
                                  onClick={() => openInvoiceEntry(inv, canEditInvoice ? 'edit' : 'view')}
                                >
                                  {inv.invoiceNumber}
                                </button>
                              </td>
                            )}
                            {invVisibleKeys.has('vendor') && (
                              <td className="px-3 py-3.5 font-medium text-foreground">{inv.vendorName || '—'}</td>
                            )}
                            {invVisibleKeys.has('invoiceDate') && (
                              <td className="px-3 py-3.5 text-muted-foreground">{inv.submittedAt || inv.dueDate || '—'}</td>
                            )}
                            {invVisibleKeys.has('currency') && (
                              <td className="px-3 py-3.5 font-medium text-muted-foreground">{companyDefaultCurrency}</td>
                            )}
                            {invVisibleKeys.has('grandTotal') && (
                              <td className="px-3 py-3.5 text-right whitespace-nowrap font-semibold tabular-nums text-foreground">
                                {formatAmount(inv.amount, companyDefaultCurrency)}
                              </td>
                            )}
                            {invVisibleKeys.has('threeWayMatch') && (
                              <td className="px-3 py-3.5 text-center">
                                {(() => {
                                  const match = (inv as any).threeWayMatch || 'NOT_MATCHED';
                                  const isMatched = match === 'MATCHED';
                                  const isMismatch = match === 'MISMATCH' || match === 'DISCREPANCY';
                                  const matchTone = isMatched ? 'success' : isMismatch ? 'danger' : 'neutral';
                                  return (
                                    <Badge tone={matchTone} className="whitespace-nowrap [&>span]:shrink-0">
                                      {isMatched ? (
                                        <>
                                          <CheckCircle2 size={13.5} className="shrink-0" /> Matched
                                        </>
                                      ) : isMismatch ? (
                                        <>
                                          <AlertTriangle size={13.5} className="shrink-0" /> Discrepancy
                                        </>
                                      ) : (
                                        <>
                                          <span className="size-1.5 rounded-full bg-current shrink-0" /> Pending
                                        </>
                                      )}
                                    </Badge>
                                  );
                                })()}
                              </td>
                            )}
                            {invVisibleKeys.has('status') && (
                              <td className="px-3 py-3.5">
                                <Badge tone={tone} className="whitespace-nowrap [&>span]:shrink-0">
                                  <span className="size-1.5 rounded-full bg-current" />
                                  {statusLabel}
                                </Badge>
                              </td>
                            )}
                            <td className="px-3 py-3.5 text-center">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => openInvoiceEntry(inv, 'view')}
                                  title="View Invoice Entry"
                                >
                                  <Eye size={15} />
                                </Button>
                                {canEditInvoice && (
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    onClick={() => openInvoiceEntry(inv, 'edit')}
                                    title="Edit Invoice Entry"
                                  >
                                    <Pencil size={15} />
                                  </Button>
                                )}
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-muted-foreground hover:text-destructive"
                                  onClick={() => setDeleteTarget(inv)}
                                  title="Delete Invoice Entry"
                                >
                                  <Trash2 size={15} />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </DataTableViewport>
                <TablePagination
                  currentPage={currentPage}
                  totalItems={filteredInvoices.length}
                  perPage={itemsPerPage}
                  onPageChange={setCurrentPage}
                />
              </>
            )}
        </Card>
      )}

        {/* Single Delete Confirmation Modal */}
        {deleteTarget && (
          <div className="cpi-modal-backdrop" onClick={() => setDeleteTarget(null)}>
            <div className="cpi-modal-box" onClick={(e) => e.stopPropagation()}>
              <div className="cpi-modal-header">
                <h3 className="cpi-modal-title" style={{ color: '#dc2626', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Trash2 size={20} /> Delete Purchase Invoice?
                </h3>
                <button className="cpi-modal-close" onClick={() => setDeleteTarget(null)}>
                  <X size={18} />
                </button>
              </div>
              <div style={{ margin: '8px 0' }}>
                <p style={{ margin: 0, fontSize: 15, color: 'var(--text-primary)' }}>
                  Are you sure you want to delete invoice <strong>{deleteTarget.invoiceNumber}</strong>?
                </p>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                  This action cannot be undone and will remove the document permanently.
                </p>
              </div>
              <div className="cpi-modal-actions">
                <button className="cpi-btn cpi-btn--outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                  Cancel
                </button>
                <button
                  className="cpi-btn cpi-btn--danger"
                  disabled={deleting}
                  onClick={async () => {
                    if (!deleteTarget) return;
                    const targetId = deleteTarget.id;
                    const invNum = deleteTarget.invoiceNumber;
                    setDeleteTarget(null);
                    setDeleting(true);
                    try {
                      await apiRequest(`/invoices/${targetId}`, { method: 'DELETE' });
                      await refetchInvoices();
                      setSuccessMsg(`Purchase Invoice #${invNum} deleted successfully.`);
                    } catch (err: any) {
                      setErrorMsg(err?.message || 'Failed to delete invoice.');
                    } finally {
                      setDeleting(false);
                    }
                  }}
                >
                  {deleting ? 'Deleting...' : 'Delete Invoice'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bulk Delete Modal */}
        {showBulkDeleteModal && (
          <div className="cpi-modal-backdrop" onClick={() => setShowBulkDeleteModal(false)}>
            <div className="cpi-modal-box" onClick={(e) => e.stopPropagation()}>
              <div className="cpi-modal-header">
                <h3 className="cpi-modal-title" style={{ color: '#dc2626', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Trash2 size={20} /> Delete {selectedInvoiceIds.length} Selected Invoices?
                </h3>
                <button className="cpi-modal-close" onClick={() => setShowBulkDeleteModal(false)}>
                  <X size={18} />
                </button>
              </div>
              <div style={{ margin: '8px 0' }}>
                <p style={{ margin: 0, fontSize: 15, color: 'var(--text-primary)' }}>
                  Are you sure you want to delete <strong>{selectedInvoiceIds.length} purchase invoices</strong>?
                </p>
                <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                  This action will permanently delete all selected invoice records.
                </p>
              </div>
              <div className="cpi-modal-actions">
                <button className="cpi-btn cpi-btn--outline" onClick={() => setShowBulkDeleteModal(false)} disabled={deleting}>
                  Cancel
                </button>
                <button
                  className="cpi-btn cpi-btn--danger"
                  disabled={deleting}
                  onClick={async () => {
                    setDeleting(true);
                    try {
                      await Promise.all(
                        selectedInvoiceIds.map((id) => apiRequest(`/invoices/${id}`, { method: 'DELETE' }))
                      );
                      await refetchInvoices();
                      setSuccessMsg(`${selectedInvoiceIds.length} purchase invoices deleted successfully.`);
                      setSelectedInvoiceIds([]);
                    } catch (err: any) {
                      setErrorMsg(err?.message || 'Failed to delete selected invoices.');
                    } finally {
                      setDeleting(false);
                      setShowBulkDeleteModal(false);
                    }
                  }}
                >
                  {deleting ? 'Deleting...' : `Delete ${selectedInvoiceIds.length} Invoices`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Creation Mode Modal */}
        {showModeModal && (
          <div className="cpi-modal-backdrop">
            <div className="cpi-modal-box" style={{ maxWidth: 580 }}>
              <div className="cpi-modal-header">
                <div>
                  <h3 className="cpi-modal-title">Select Purchase Invoice Creation Method</h3>
                  <p className="cpi-modal-sub">Choose how you want to create this purchase invoice entry</p>
                </div>
                <button className="cpi-modal-close" onClick={() => setShowModeModal(false)}>
                  <X size={20} />
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, margin: '8px 0' }}>
                {/* Option 1: Vendor's Submitted Invoice */}
                <div
                  className="cpi-mode-option"
                  onClick={() => {
                    if (!poIdParam && !grnIdParam) {
                      setSelectedVendorId('');
                      setSelectedPoId('');
                      setSelectedGrnId('');
                      setSelectedGrnIds([]);
                      setVendorName('');
                    }
                    setCreationMode('linked');
                    handleBasisChange('vendor_invoice');
                    setIsCreating(true);
                    setShowModeModal(false);
                  }}
                >
                  <div className="cpi-mode-icon" style={{ background: 'rgba(139, 92, 246, 0.15)', color: '#7c3aed' }}>
                    <FileText size={26} />
                  </div>
                  <div>
                    <div className="cpi-mode-title">Link with Vendor Invoice</div>
                    <div className="cpi-mode-desc">
                      Select from vendor-submitted Invoices linked to Purchase Orders for automated 3-way quantity matching.
                    </div>
                  </div>
                </div>

                {/* Option 2: Single GRN */}
                <div
                  className="cpi-mode-option"
                  onClick={() => {
                    if (!poIdParam && !grnIdParam) {
                      setSelectedVendorId('');
                      setSelectedPoId('');
                      setSelectedGrnId('');
                      setSelectedGrnIds([]);
                      setVendorName('');
                    }
                    setCreationMode('linked');
                    handleBasisChange('single_grn');
                    setIsCreating(true);
                    setShowModeModal(false);
                  }}
                >
                  <div className="cpi-mode-icon">
                    <PackageCheck size={26} />
                  </div>
                  <div>
                    <div className="cpi-mode-title">From Single Store GRN</div>
                    <div className="cpi-mode-desc">
                      Select from a verified store Goods Received Note for automated 3-way quantity matching.
                    </div>
                  </div>
                </div>

                {/* Option 3: Multiple GRNs */}
                <div
                  className="cpi-mode-option"
                  onClick={() => {
                    if (!poIdParam && !grnIdParam) {
                      setSelectedVendorId('');
                      setSelectedPoId('');
                      setSelectedGrnId('');
                      setSelectedGrnIds([]);
                      setVendorName('');
                    }
                    setCreationMode('linked');
                    handleBasisChange('multi_grn');
                    setIsCreating(true);
                    setShowModeModal(false);
                  }}
                >
                  <div className="cpi-mode-icon" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#2563eb' }}>
                    <Boxes size={26} />
                  </div>
                  <div>
                    <div className="cpi-mode-title">From Multiple Store GRNs (Multi-GRN Invoice)</div>
                    <div className="cpi-mode-desc">
                      Combine and bill multiple Goods Received Notes into one consolidated purchase invoice with aggregated accepted quantities.
                    </div>
                  </div>
                </div>

                {/* Option 4: Direct Manual Invoice */}
                <div
                  className="cpi-mode-option"
                  onClick={() => {
                    setSelectedVendorId('');
                    setSelectedPoId('');
                    setSelectedGrnId('');
                    setSelectedGrnIds([]);
                    setVendorName('');
                    setCreationMode('manual');
                    handleBasisChange('direct');
                    setIsCreating(true);
                    setShowModeModal(false);
                  }}
                >
                  <div className="cpi-mode-icon cpi-mode-icon--green">
                    <Receipt size={26} />
                  </div>
                  <div>
                    <div className="cpi-mode-title">Create Custom / Direct Manual Invoice</div>
                    <div className="cpi-mode-desc">
                      Create a custom purchase invoice directly with manual line item entry without requiring GRN linkage.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <CsvImportModal
          open={importModalOpen}
          onOpenChange={setImportModalOpen}
          config={piCsvConfig}
          onComplete={async (res) => {
            await refetchInvoices();
            if (res.failed > 0 && res.imported === 0) {
              setErrorMsg(`CSV Import: ${res.imported} imported, ${res.failed} failed`);
            } else {
              setSuccessMsg(`CSV Import: ${res.imported} imported, ${res.failed} failed`);
            }
          }}
        />
      </PageFrame>
    );
  }

  // Render Entry Form View
  return (
    <div className="cpi-page">
      {/* Notifications */}
      {errorMsg && (
        <MessageStrip type="error" onClose={() => setErrorMsg(null)}>
          {errorMsg}
        </MessageStrip>
      )}
      {successMsg && <MessageStrip type="success">{successMsg}</MessageStrip>}

      {/* Header */}
      <div className="cpi-page-header">
        <div className="cpi-header-left">
          <button className="cpi-back-btn" onClick={() => { setIsCreating(false); setIsReadOnly(false); }} title="Back" aria-label="Back">
            <ArrowLeft size={18} />
          </button>
          <div className="cpi-header-main">
            <div className="cpi-header-top-row">
              <h1 className="cpi-header-title">
                {isReadOnly ? 'View Purchase Invoice Details' : 'Create Purchase Invoice Entry'}
              </h1>
              {isReadOnly ? (
                <div className="cpi-header-actions">
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '6px 14px',
                      borderRadius: 8,
                      background: 'rgba(59, 130, 246, 0.1)',
                      color: '#2563eb',
                      fontWeight: 600,
                      fontSize: 13,
                      border: '1px solid rgba(59, 130, 246, 0.25)',
                    }}
                  >
                    <Eye size={15} /> Read-Only View
                  </span>
                  {(() => {
                    const currentInvoice = editingInvoiceId ? invoicesList.find((i) => String(i.id) === String(editingInvoiceId)) : null;
                    const cStatus = String(currentInvoice?.status || 'DRAFT').toUpperCase();
                    const cIsDraft = cStatus === 'DRAFT' || cStatus === 'REGISTERED';
                    const cIsReturned = cStatus.includes('RETURN') || cStatus.includes('REVIEW') || cStatus === 'CHANGES_REQUESTED';
                    const cIsAdmin = roles.some((r) => {
                      const lower = r.toLowerCase();
                      return lower === 'super admin' || lower === 'administrator' || lower.includes('admin');
                    });
                    const cIsOriginator = Boolean(
                      user?.id && currentInvoice && (
                        String(currentInvoice.registeredById) === String(user.id) ||
                        String(currentInvoice.postedById) === String(user.id) ||
                        String(currentInvoice.createdById) === String(user.id) ||
                        String(currentInvoice.purchaseOrder?.rfq?.createdBy) === String(user.id)
                      )
                    );
                    const canEditCurrent = (cIsDraft || cIsReturned) && (cIsAdmin || cIsOriginator || canCreateInvoice || !currentInvoice?.registeredById);

                    if (canEditCurrent) {
                      return (
                        <button
                          type="button"
                          className="cpi-btn cpi-btn--outline"
                          onClick={() => setIsReadOnly(false)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                        >
                          <Pencil size={15} /> Edit Invoice
                        </button>
                      );
                    }
                    return null;
                  })()}
                </div>
              ) : (
                <div className="cpi-header-actions">
                  <button type="button" className="cpi-btn cpi-btn--outline" onClick={() => setShowModeModal(true)}>
                    <Receipt size={15} /> Switch Mode
                  </button>
                  <button
                    type="button"
                    className="cpi-btn cpi-btn--outline"
                    onClick={() => submitInvoiceToAPI(true)}
                    onMouseDown={(e) => e.stopPropagation()}
                    disabled={savingDraft || submitting || !canCreateInvoice}
                    title={
                      !canCreateInvoice
                        ? 'Admin permission required to save draft purchase invoices.'
                        : undefined
                    }
                  >
                    <Save size={15} /> {savingDraft ? 'Saving…' : 'Save Draft'}
                  </button>
                </div>
              )}
            </div>
            <p className="cpi-header-subtitle">
              {isReadOnly
                ? 'Read-only view of purchase invoice entry, quantities, and attachments'
                : creationMode === 'manual'
                ? 'Custom manual invoice creation mode (Cascade Reference Bypassed)'
                : 'Enter vendor invoice with 3-way quantity matching & Approval Workflow'}
            </p>
          </div>
        </div>
      </div>

      {/* Form Content */}
      <div className="cpi-form-body">
        {/* Section 01: Invoice Creation Basis & Order / GRN Selection */}
        <div className="cpi-section">
          <div className="cpi-section-header">
            <div className="cpi-section-header-left">
              <span className="cpi-section-badge">01</span>
              <div>
                <h3 className="cpi-section-title">Invoice Creation Basis &amp; Document Selection</h3>
                <span className="cpi-section-hint">Choose invoice creation source: Vendor's Submitted Invoice, Single Store GRN, Multiple Store GRNs, or Direct Entry</span>
              </div>
            </div>
          </div>

          {/* Basis Selector Cards */}
          <div className="cpi-basis-container">
            <div className="cpi-basis-grid">
              <div
                className={`cpi-basis-card ${invoiceBasis === 'vendor_invoice' ? 'cpi-basis-card--active' : ''}`}
                onClick={() => handleBasisChange('vendor_invoice')}
              >
                <div className="cpi-basis-icon" style={{ background: 'rgba(139, 92, 246, 0.15)', color: '#7c3aed' }}>
                  <FileText size={18} />
                </div>
                <div>
                  <div className="cpi-basis-title">Vendor Invoice</div>
                  <div className="cpi-basis-desc">Create/review invoice from vendor's portal submission reconciled with store GRN.</div>
                </div>
              </div>

              <div
                className={`cpi-basis-card ${invoiceBasis === 'single_grn' ? 'cpi-basis-card--active' : ''}`}
                onClick={() => handleBasisChange('single_grn')}
              >
                <div className="cpi-basis-icon">
                  <PackageCheck size={18} />
                </div>
                <div>
                  <div className="cpi-basis-title">Single Store GRN</div>
                  <div className="cpi-basis-desc">Create invoice from 1 Goods Received Note with automated 3-way matching.</div>
                </div>
              </div>

              <div
                className={`cpi-basis-card ${invoiceBasis === 'multi_grn' ? 'cpi-basis-card--active' : ''}`}
                onClick={() => handleBasisChange('multi_grn')}
              >
                <div className="cpi-basis-icon">
                  <Boxes size={18} />
                </div>
                <div>
                  <div className="cpi-basis-title">Multiple Store GRNs</div>
                  <div className="cpi-basis-desc">Combine &amp; bill line items across multiple GRNs into one consolidated invoice.</div>
                </div>
              </div>

              <div
                className={`cpi-basis-card ${invoiceBasis === 'direct' ? 'cpi-basis-card--active' : ''}`}
                onClick={() => handleBasisChange('direct')}
              >
                <div className="cpi-basis-icon">
                  <Receipt size={18} />
                </div>
                <div>
                  <div className="cpi-basis-title">Without GRN (Direct Entry)</div>
                  <div className="cpi-basis-desc">Custom manual line item entry without requiring GRN linkage.</div>
                </div>
              </div>
            </div>
          </div>

          {/* Supplier & PO Filter Grid */}
          <div className="cpi-form-grid cpi-form-grid--2">
            {/* 1. Supplier Selection */}
            <div className="cpi-field">
              <label>
                1. SUPPLIER SELECTION <span className="required">*</span>
              </label>
              <select value={selectedVendorId} onChange={(e) => handleVendorSelect(e.target.value)} disabled={isReadOnly}>
                <option value="">-- Select Supplier (e.g. Telematics) --</option>
                {allSuppliers.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.category || 'Supplier'})
                  </option>
                ))}
              </select>
            </div>

            {/* 2. PO Selection */}
            <div className="cpi-field">
              <label>
                2. PO SELECTION {invoiceBasis !== 'direct' && <span className="required">*</span>}
              </label>
              <select
                value={selectedPoId}
                disabled={isReadOnly}
                onChange={(e) => {
                  setSelectedPoId(e.target.value);
                  setSelectedGrnId('');
                  setSelectedGrnIds([]);
                  const matched = poList.find((p) => String(p.id) === String(e.target.value));
                  if ((matched as any)?.budgetLineId) {
                    setSelectedBudgetLineId(String((matched as any).budgetLineId));
                  }
                }}
              >
                {!selectedVendorId ? (
                  <option value="">-- Select Supplier First or Pick PO --</option>
                ) : availablePOs.length === 0 ? (
                  <option value="">-- No Purchase Orders for Selected Supplier --</option>
                ) : (
                  <option value="">-- Select Linked PO --</option>
                )}
                {availablePOs.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.poNumber} — {formatAmount(po.totalAmount, currency)}
                  </option>
                ))}
                {selectedPoId && !availablePOs.some((po) => String(po.id) === String(selectedPoId)) && (
                  <option value={selectedPoId}>{displayPoNumber}</option>
                )}
              </select>
            </div>
          </div>

          {budgetLines.length > 0 && (
            <div className="cpi-field" style={{ marginTop: 12 }}>
              <label>BUDGET LINE ALLOCATION (OPTIONAL)</label>
              <select
                value={selectedBudgetLineId}
                onChange={(e) => setSelectedBudgetLineId(e.target.value)}
                disabled={isReadOnly}
              >
                <option value="">-- No Budget Line Selected --</option>
                {budgetLines.map((b: any) => (
                  <option key={b.id} value={b.id}>
                    {b.lineCode} — {b.lineName} (Avail: {b.budgetCurrency || b.currency || 'USD'} {Number(b.availableAmount || 0).toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Vendor Invoice Selection Dropdown */}
          {invoiceBasis === 'vendor_invoice' && (
            <div style={{ marginTop: 16 }}>
              <div className="cpi-field">
                <label>
                  3. SELECT VENDOR INVOICE <span className="required">*</span>
                </label>
                <select
                  value={selectedGrnId.startsWith('inv_') ? selectedGrnId : (availableVendorInvoices[0] ? `inv_${availableVendorInvoices[0].id}` : '')}
                  disabled={isReadOnly}
                  onChange={(e) => handleVendorInvoiceSelect(e.target.value)}
                >
                  <option value="">-- Select Vendor Invoice --</option>
                  {availableVendorInvoices.map((inv) => {
                    const poRef = inv.poNumber || (inv.poId ? `PO-${String(inv.poId).slice(-6).toUpperCase()}` : 'Direct');
                    const itemsCount = (inv.lineItems as any[])?.length || (inv.items as any[])?.length || 0;
                    const invDate = inv.submittedAt || inv.invoiceDate ? new Date(inv.submittedAt || inv.invoiceDate).toLocaleDateString() : '';
                    const invStatus = inv.status || 'DRAFT';
                    return (
                      <option key={inv.id} value={`inv_${inv.id}`}>
                        {inv.invoiceNumber} • PO: {poRef} • {itemsCount} Item{itemsCount !== 1 ? 's' : ''} • {formatAmount(inv.amount || 0, currency)} ({invDate}) [{invStatus}]
                      </option>
                    );
                  })}
                </select>
                {selectedGrnId.startsWith('inv_') && (
                  <div style={{ fontSize: 12, color: '#7c3aed', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    <CheckCircle2 size={14} /> Linked to Vendor Invoice: {displayGrnNumber}
                  </div>
                )}
                {availableVendorInvoices.length === 0 && (
                  <div style={{ fontSize: 12, color: '#f59e0b', marginTop: 4 }}>
                    ⚠️ No vendor invoices found for this Supplier / PO. If the vendor has not submitted an invoice yet, you can create the invoice directly from <strong>Single Store GRN</strong> or <strong>Multiple Store GRNs</strong>.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Single GRN Selection Dropdown */}
          {invoiceBasis === 'single_grn' && (
            <div style={{ marginTop: 16 }}>
              <div className="cpi-field">
                <label>
                  3. SELECT GOODS RECEIVED NOTE (GRN) <span className="required">*</span>
                </label>
                <select
                  value={selectedGrnId}
                  disabled={isReadOnly}
                  onChange={(e) => handleSingleGrnSelect(e.target.value)}
                >
                  <option value="">-- Select Verified GRN --</option>
                  {availableGrns.map((g) => {
                    const poRef = g.purchaseOrder?.poNumber || g.poId;
                    const itemsCount = g.items?.length || 0;
                    const recDate = g.receivedDate ? new Date(g.receivedDate).toLocaleDateString() : '';
                    return (
                      <option key={g.id} value={`grn_${g.id}`}>
                        {g.grnNumber} • PO: {poRef} • {itemsCount} Item{itemsCount !== 1 ? 's' : ''} ({recDate})
                      </option>
                    );
                  })}
                </select>
                {selectedGrnId && (
                  <div style={{ fontSize: 12, color: '#10b981', marginTop: 4, display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    <CheckCircle2 size={14} /> Linked to Goods Received Note: {displayGrnNumber}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Multiple GRNs Selection Panel */}
          {invoiceBasis === 'multi_grn' && (
            <div className="cpi-multi-grn-panel">
              <div className="cpi-multi-grn-header">
                <div className="cpi-multi-grn-title">
                  <Boxes size={16} />
                  <span>Select Goods Received Notes to Consolidate</span>
                  <span className="cpi-multi-grn-badge">
                    {selectedGrnIds.length} of {availableGrns.length} GRNs Selected
                  </span>
                </div>
                {!isReadOnly && availableGrns.length > 0 && (
                  <div className="cpi-multi-grn-actions">
                    <button
                      type="button"
                      className="cpi-btn cpi-btn--outline cpi-btn--sm"
                      onClick={handleSelectAllGrns}
                    >
                      <CheckSquare size={13} /> Select All
                    </button>
                    <button
                      type="button"
                      className="cpi-btn cpi-btn--outline cpi-btn--sm"
                      onClick={handleClearAllGrns}
                      disabled={selectedGrnIds.length === 0}
                    >
                      <X size={13} /> Clear
                    </button>
                  </div>
                )}
              </div>

              {availableGrns.length === 0 ? (
                <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: 13 }}>
                  No verified Goods Received Notes found for this Supplier / PO. Please verify that GRNs exist.
                </div>
              ) : (
                <div className="cpi-grn-grid">
                  {availableGrns.map((g) => {
                    const isChecked = selectedGrnIds.includes(String(g.id)) || selectedGrnIds.includes(String(g.grnNumber));
                    const itemsCount = g.items?.length || 0;
                    const totalAcc = (g.items || []).reduce((acc: number, it: any) => acc + Number(it.acceptedQty ?? it.receivedQty ?? 0), 0);
                    const poRef = g.purchaseOrder?.poNumber || (g.poId ? `PO-${String(g.poId).slice(-6).toUpperCase()}` : 'Direct PO');
                    const formattedDate = g.receivedDate ? new Date(g.receivedDate).toLocaleDateString() : '';

                    return (
                      <div
                        key={g.id}
                        className={`cpi-grn-card ${isChecked ? 'cpi-grn-card--selected' : ''}`}
                        onClick={() => !isReadOnly && handleToggleMultiGrn(g.id)}
                      >
                        <input
                          type="checkbox"
                          className="cpi-grn-checkbox"
                          checked={isChecked}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            e.stopPropagation();
                            handleToggleMultiGrn(g.id);
                          }}
                        />
                        <div className="cpi-grn-card-content">
                          <div className="cpi-grn-card-top">
                            <span className="cpi-grn-card-num">{g.grnNumber}</span>
                            <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 4, background: 'rgba(16, 185, 129, 0.1)', color: '#10b981' }}>
                              {g.status || 'RECEIVED'}
                            </span>
                          </div>
                          <div className="cpi-grn-card-po">PO: {poRef} • {formattedDate}</div>
                          <div className="cpi-grn-card-items">
                            <span>{itemsCount} item{itemsCount !== 1 ? 's' : ''}</span>
                            <span>•</span>
                            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{totalAcc} units accepted</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div style={{ fontSize: 12, color: 'var(--text-secondary)', background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.04)', padding: '8px 12px', borderRadius: 6, border: '1px solid rgba(var(--primary-rgb, 10, 110, 209), 0.12)' }}>
                💡 <strong>Multi-GRN Consolidation:</strong> All line items and accepted quantities across the {selectedGrnIds.length} selected GRNs will be summed and consolidated in the items table.
              </div>
            </div>
          )}

          {/* Direct Entry Notice */}
          {invoiceBasis === 'direct' && (
            <div style={{ marginTop: 14, fontSize: 12, color: 'var(--text-secondary)', background: 'rgba(234, 179, 8, 0.05)', padding: '8px 12px', borderRadius: 6, border: '1px solid rgba(234, 179, 8, 0.2)' }}>
              ✍️ <strong>Direct Manual Invoice Mode:</strong> GRN validation bypassed. You can enter custom line items, quantities, and rates directly.
            </div>
          )}
        </div>

        {/* Section 02: Invoice Meta & Dates */}
        <div className="cpi-section">
          <div className="cpi-section-header">
            <div className="cpi-section-header-left">
              <span className="cpi-section-badge">02</span>
              <div>
                <h3 className="cpi-section-title">Invoice Dates &amp; Details</h3>
                <span className="cpi-section-hint">Enter invoice billing number, issue date, and payment terms</span>
              </div>
            </div>
          </div>

          <div className="cpi-form-grid cpi-form-grid--4">

            <div className="cpi-field">
              <label>
                INVOICE NUMBER <span className="required">*</span>
              </label>
              <input
                type="text"
                value={invoiceNumber}
                disabled={true}
                readOnly
                placeholder="e.g. INV-2026-0042"
                style={{ cursor: 'not-allowed', opacity: 0.88, backgroundColor: 'rgba(255, 255, 255, 0.05)' }}
              />
            </div>

            <div className="cpi-field">
              <label>
                INVOICE DATE <span className="required">*</span>
              </label>
              <input type="date" value={invoiceDate ? invoiceDate.slice(0, 10) : ''} disabled={isReadOnly} onChange={(e) => setInvoiceDate(e.target.value)} />
            </div>

            <div className="cpi-field">
              <label>
                DUE DATE <span className="required">*</span>
              </label>
              <input type="date" value={dueDate ? dueDate.slice(0, 10) : ''} disabled={isReadOnly} onChange={(e) => setDueDate(e.target.value)} />
            </div>

            <div className="cpi-field">
              <label>PAYMENT TERMS</label>
              <input
                type="text"
                value={paymentTerms || 'Net 30'}
                disabled={true}
                readOnly
                placeholder="e.g. Net 30"
                style={{ cursor: 'not-allowed', opacity: 0.88, backgroundColor: 'rgba(255, 255, 255, 0.05)' }}
              />
            </div>
          </div>
        </div>

        {/* Section 03: Line Items Listing & 3-Quantity Matching */}
        <div className="cpi-section">
          <div className="cpi-section-header">
            <div className="cpi-section-header-left">
              <span className="cpi-section-badge">{creationMode === 'manual' ? '02' : '03'}</span>
              <div>
                <h3 className="cpi-section-title">Items Listing &amp; 3-Quantity Matching</h3>
                <span className="cpi-section-hint">
                  {invoiceBasis === 'vendor_invoice'
                    ? "Review items submitted by vendor against Store Goods Received Note (GRN)"
                    : invoiceBasis === 'multi_grn'
                    ? "Consolidated line items across multiple selected Store GRNs"
                    : invoiceBasis === 'single_grn'
                    ? "3-Way matching: PO Ordered vs Store Received vs Accepted Billed Qty"
                    : "Direct manual entry line items"}
                </span>
              </div>
            </div>
            {!isReadOnly && (
              <button type="button" className="cpi-btn cpi-btn--outline cpi-btn--sm" onClick={handleAddLineItem}>
                <Plus size={14} /> Add Line Item
              </button>
            )}
          </div>

          <div className="cpi-items-table-wrap">
            <table className="cpi-items-table">
              <thead>
                <tr>
                  <th style={{ width: '220px' }}>Item Name / Description *</th>
                  <th style={{ width: '100px' }} className="cpi-th--po">
                    PO Quantity
                  </th>
                  <th style={{ width: '100px' }} className="cpi-th--grn">
                    Store Received Qty
                  </th>
                  <th style={{ width: '140px' }} className="cpi-th--supplier">
                    Accepted Quantity *
                  </th>
                  <th style={{ width: '130px' }}>Unit Price ({currency})</th>
                  <th style={{ width: '80px' }}>Tax %</th>
                  <th style={{ width: '185px', textAlign: 'right', paddingRight: '16px' }}>Total ({currency})</th>
                  {!isReadOnly && <th style={{ width: '48px' }}></th>}
                </tr>
              </thead>
              <tbody>
                {lineItems.length === 0 && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-secondary, #64748b)', fontSize: '13px' }}>
                      {invoiceBasis === 'multi_grn'
                        ? 'No GRNs selected. Please select one or more Goods Received Notes above to consolidate line items.'
                        : 'No line items available.'}
                    </td>
                  </tr>
                )}
                {lineItems.map((item) => {
                  const qty = typeof item.supplierQty === 'number' ? item.supplierQty : 0;
                  const price = typeof item.unitPrice === 'number' ? item.unitPrice : 0;
                  const lineTotal = qty * price * (1 + (item.taxPercent || 0) / 100);

                  return (
                    <tr key={item.id}>
                      <td>
                        <input
                          type="text"
                          className="cpi-table-input"
                          placeholder="Item description..."
                          value={item.itemName}
                          disabled={isReadOnly}
                          onChange={(e) => handleUpdateLineItem(item.id, 'itemName', e.target.value)}
                        />
                      </td>
                      <td style={{ background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.03)' }}>
                        <span className="cpi-qty-chip cpi-qty-chip--po">{item.poQty}</span>
                      </td>
                      <td style={{ background: 'rgba(16, 185, 129, 0.03)' }}>
                        <span className="cpi-qty-chip cpi-qty-chip--grn">{item.grnQty}</span>
                      </td>
                      <td style={{ background: 'rgba(234, 179, 8, 0.04)' }}>
                        <input
                          type="number"
                          min="1"
                          className="cpi-table-input cpi-table-input--supplier-qty"
                          value={item.supplierQty}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateLineItem(
                              item.id,
                              'supplierQty',
                              e.target.value === '' ? '' : Math.max(1, parseInt(e.target.value) || 1)
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="cpi-table-input"
                          placeholder="0.00"
                          value={item.unitPrice}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateLineItem(
                              item.id,
                              'unitPrice',
                              e.target.value === '' ? '' : Math.max(0, parseFloat(e.target.value) || 0)
                            )
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          className="cpi-table-input"
                          value={item.taxPercent}
                          placeholder="0"
                          disabled={isReadOnly}
                          onChange={(e) =>
                            handleUpdateLineItem(
                              item.id,
                              'taxPercent',
                              e.target.value === '' ? ('' as any) : Math.max(0, Math.min(100, parseFloat(e.target.value) || 0))
                            )
                          }
                        />
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--tabular-nums, monospace)' }}>
                        {formatAmount(lineTotal, currency)}
                      </td>
                      {!isReadOnly && (
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className="cpi-action-icon-btn cpi-action-icon-btn--delete"
                            onClick={() => handleRemoveLineItem(item.id)}
                            disabled={lineItems.length <= 1}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 04: Automated 3-Way Multi-Match Verification Engine (PO vs GRN vs Invoice) */}
        {(creationMode === 'linked' || Boolean(selectedPoId)) && (
          <div className={`cpi-section cpi-match-card ${threeWayMatchData.isDiscrepant ? 'cpi-match-card--discrepancy' : ''}`}>
            <div className="cpi-section-header" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="cpi-section-badge">04</span>
                <div>
                  <h3 className="cpi-section-title">
                    3-Way Match Verification Engine (PO vs GRN vs Invoice)
                  </h3>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    Automated Purchase Order Contract, Store Goods Receipt (GRN) &amp; Vendor Invoice Multi-Line Reconciliation
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className={`cpi-status-badge ${!threeWayMatchData.isDiscrepant ? 'cpi-status-badge--success' : 'cpi-status-badge--danger'}`}>
                  {!threeWayMatchData.isDiscrepant ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                  <span>{!threeWayMatchData.isDiscrepant ? '100% 3-Way Match Verified' : 'Discrepancy Detected'}</span>
                </span>
              </div>
            </div>

            {/* Status Banner */}
            <div className={`cpi-match-banner ${!threeWayMatchData.isDiscrepant ? 'cpi-match-banner--matched' : 'cpi-match-banner--discrepancy'}`}>
              <div className="cpi-match-banner-header">
                <div className={`cpi-match-banner-icon ${!threeWayMatchData.isDiscrepant ? 'cpi-match-banner-icon--matched' : 'cpi-match-banner-icon--discrepancy'}`}>
                  {!threeWayMatchData.isDiscrepant ? <ShieldCheck size={22} /> : <ShieldAlert size={22} />}
                </div>
                <div>
                  <div className={`cpi-match-banner-title ${!threeWayMatchData.isDiscrepant ? 'cpi-match-banner-title--matched' : 'cpi-match-banner-title--discrepancy'}`}>
                    {!threeWayMatchData.isDiscrepant
                      ? '3-Way Match Verified (PO = Store GRN = Billed Invoice)'
                      : `3-Way Match Discrepancy Flagged (${threeWayMatchData.discrepancyAlerts.length} Issue${threeWayMatchData.discrepancyAlerts.length !== 1 ? 's' : ''} Detected)`}
                  </div>
                  <div className="cpi-match-banner-subtitle">
                    {!threeWayMatchData.isDiscrepant
                      ? `Quantities & unit rates across Purchase Order (${displayPoNumber}), Store Goods Received Note (${displayGrnNumber}), and Invoice align 100%. Verified by internal store inspection.`
                      : 'Variance identified between contracted Purchase Order, store Goods Receipt quantities, and billed invoice line items.'}
                  </div>
                </div>
              </div>

              {/* If Discrepant: Structured Discrepancy Breakdown */}
              {threeWayMatchData.isDiscrepant && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 4 }}>
                  <div className="cpi-discrepancy-grid">
                    {threeWayMatchData.discrepancyAlerts.map((item) => {
                      const ItemIcon = item.icon;
                      return (
                        <div key={item.id} className="cpi-discrepancy-item-card">
                          <div className="cpi-discrepancy-item-icon">
                            <ItemIcon size={16} />
                          </div>
                          <div className="cpi-discrepancy-item-content">
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                              <div className="cpi-discrepancy-item-title">{item.title}</div>
                              {item.badge && <span className="cpi-discrepancy-item-highlight">{item.badge}</span>}
                            </div>
                            <div className="cpi-discrepancy-item-desc">{item.description}</div>
                            {item.details && item.details.length > 0 && (
                              <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                                {item.details.map((d, dIdx) => (
                                  <div
                                    key={dIdx}
                                    style={{
                                      fontSize: 11,
                                      background: 'rgba(239, 68, 68, 0.05)',
                                      padding: '4px 8px',
                                      borderRadius: 4,
                                      border: '1px solid rgba(239, 68, 68, 0.15)',
                                      color: 'var(--text-secondary)',
                                    }}
                                  >
                                    <strong style={{ color: 'var(--text-primary)' }}>{d.name}</strong>: Ordered {d.ordered}, Received {d.received}, Billed {d.billed} (
                                    <span style={{ color: '#ef4444', fontWeight: 700 }}>
                                      {d.shortfall} missing @ {formatAmount(d.unitPrice, currency)} = {formatAmount(d.shortfallVal, currency)}
                                    </span>)
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="cpi-discrepancy-routing-strip">
                    <AlertCircle size={15} style={{ flexShrink: 0 }} />
                    <span>
                      <strong>Elevated Approval Routing:</strong> This invoice will require elevated Finance Manager audit review due to active 3-way reconciliation variance.
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* 3 Overview Comparator Cards */}
            <div className="cpi-match-comparator-grid">
              {/* Box A: Purchase Order */}
              <div className="cpi-match-box-pro">
                <div>
                  <div className="cpi-match-box-top">
                    <span className="cpi-step-tag">Step A • Baseline</span>
                    <span className="cpi-match-box-ref" title={displayPoNumber}>PO: {displayPoNumber}</span>
                  </div>
                  <div className="cpi-match-box-header-title">Purchase Order Total</div>
                  <div className="cpi-match-box-main-value">{formatAmount(threeWayMatchData.poBaselineTotal, currency)}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                    {threeWayMatchData.totalPoQty} Total Units Contracted
                  </div>
                </div>
                <div className={`cpi-match-box-status-chip ${!threeWayMatchData.isDiscrepant ? 'cpi-match-box-status-chip--ok' : 'cpi-match-box-status-chip--warn'}`}>
                  {!threeWayMatchData.isDiscrepant ? (
                    <>
                      <CheckCircle2 size={13} />
                      <span>PO Agreed Baseline</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle size={13} />
                      <span>PO Contract Baseline</span>
                    </>
                  )}
                </div>
              </div>

              {/* Box B: Goods Received Note (GRN) */}
              <div className="cpi-match-box-pro">
                <div>
                  <div className="cpi-match-box-top">
                    <span className="cpi-step-tag">Step B • Fulfilment</span>
                    {grnOptions.length > 1 ? (
                      <select
                        value={selectedGrnId || 'all_grn'}
                        disabled={isReadOnly}
                        onChange={(e) => setSelectedGrnId(e.target.value)}
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: 6,
                          border: '1px solid rgba(16, 185, 129, 0.3)',
                          background: 'rgba(16, 185, 129, 0.08)',
                          color: '#10b981',
                          cursor: 'pointer',
                        }}
                      >
                        <option value="all_grn">
                          All GRNs Combined ({grnOptions.length} Receipts)
                        </option>
                        {grnOptions.map((g) => (
                          <option key={g.id} value={`grn_${g.id}`}>
                            {g.grnNumber}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="cpi-match-box-ref" title={displayGrnNumber}>
                        {grnOptions.length > 0 ? (grnOptions[0].grnNumber || displayGrnNumber) : 'Pending GRN'}
                      </span>
                    )}
                  </div>
                  <div className="cpi-match-box-header-title">Store Received Value</div>
                  <div className="cpi-match-box-main-value" style={{ color: threeWayMatchData.totalShortfallUnits > 0 ? '#ef4444' : '#10b981' }}>
                    {formatAmount(threeWayMatchData.totalGrnFulfilledVal, currency)}
                  </div>

                  {/* Progress Bar */}
                  <div className="cpi-match-progress-wrap">
                    <div className="cpi-match-progress-bar">
                      <div
                        className="cpi-match-progress-fill"
                        style={{
                          width: `${threeWayMatchData.grnPercent}%`,
                          background: threeWayMatchData.totalShortfallUnits > 0 ? 'linear-gradient(90deg, #f59e0b, #ef4444)' : 'linear-gradient(90deg, #10b981, #059669)',
                        }}
                      />
                    </div>
                    <div className="cpi-match-progress-label">
                      <span>{threeWayMatchData.totalGrnQty} of {threeWayMatchData.totalPoQty || threeWayMatchData.totalBilledQty} units accepted</span>
                      <span>{threeWayMatchData.grnPercent}%</span>
                    </div>
                  </div>
                </div>

                <div className={`cpi-match-box-status-chip ${!threeWayMatchData.totalShortfallUnits && !threeWayMatchData.isDiscrepant ? 'cpi-match-box-status-chip--ok' : 'cpi-match-box-status-chip--warn'}`}>
                  {!threeWayMatchData.totalShortfallUnits && !threeWayMatchData.isDiscrepant ? (
                    <>
                      <CheckCircle2 size={13} />
                      <span>100% Store Fulfilled</span>
                    </>
                  ) : grnOptions.length === 0 ? (
                    <>
                      <Clock size={13} />
                      <span>Pending Store Inspection</span>
                    </>
                  ) : (
                    <>
                      <PackageX size={13} />
                      <span>Shortfall: -{threeWayMatchData.totalShortfallUnits} units ({formatAmount(threeWayMatchData.totalShortfallVal, currency)})</span>
                    </>
                  )}
                </div>
              </div>

              {/* Box C: Billed Invoice */}
              <div className="cpi-match-box-pro">
                <div>
                  <div className="cpi-match-box-top">
                    <span className="cpi-step-tag">Step C • Settlement</span>
                    <span className="cpi-match-box-ref">{invoiceNumber || 'Invoice'}</span>
                  </div>
                  <div className="cpi-match-box-header-title">Supplier Billed Total</div>
                  <div className="cpi-match-box-main-value">{formatAmount(threeWayMatchData.billedGrandTotal, currency)}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, display: 'flex', justifyContent: 'space-between' }}>
                    <span>Net Verified:</span>
                    <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'var(--font-mono, monospace)' }}>
                      {formatAmount(threeWayMatchData.totalGrnFulfilledVal > 0 ? Math.min(threeWayMatchData.billedNetTotal, threeWayMatchData.totalGrnFulfilledVal) : threeWayMatchData.billedNetTotal, currency)}
                    </span>
                  </div>
                </div>

                <div className={`cpi-match-box-status-chip ${!threeWayMatchData.isDiscrepant ? 'cpi-match-box-status-chip--ok' : 'cpi-match-box-status-chip--warn'}`}>
                  {!threeWayMatchData.isDiscrepant ? (
                    <>
                      <ShieldCheck size={13} />
                      <span>Invoice 100% Matched</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle size={13} />
                      <span>Variance: {formatAmount(Math.max(0, threeWayMatchData.billedNetTotal - threeWayMatchData.totalGrnFulfilledVal), currency)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Itemized 3-Way Reconciliation Breakdown Table */}
            {threeWayMatchData.reconciledLines.length > 0 && (
              <div className="cpi-recon-container">
                <div className="cpi-recon-header">
                  <div className="cpi-recon-title-area">
                    <div style={{
                      width: 30,
                      height: 30,
                      borderRadius: 8,
                      background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.1)',
                      color: 'var(--primary-500, #0a6ed1)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <PackageCheck size={16} />
                    </div>
                    <div>
                      <div className="cpi-recon-title">
                        Itemized 3-Way Reconciliation Breakdown
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        Comparative audit: PO Contract vs Store GRN Receipt vs Vendor Invoice Line Items
                      </div>
                    </div>
                  </div>
                  {threeWayMatchData.totalShortfallVal > 0 && (
                    <div className="cpi-recon-badge-alert">
                      <AlertTriangle size={13} />
                      <span>Shortfall Impact: {formatAmount(threeWayMatchData.totalShortfallVal, currency)} ({threeWayMatchData.totalShortfallUnits} units)</span>
                    </div>
                  )}
                </div>

                <div className="cpi-recon-table-wrap">
                  <table className="cpi-recon-table">
                    <thead>
                      <tr>
                        <th style={{ width: 40, textAlign: 'center' }}>#</th>
                        <th>Item Description &amp; Receiving Note</th>
                        <th style={{ textAlign: 'right' }}>PO Ordered</th>
                        <th style={{ textAlign: 'right' }}>Received (GRN)</th>
                        <th style={{ textAlign: 'right' }}>Billed Qty</th>
                        <th style={{ textAlign: 'right' }}>Variance</th>
                        <th style={{ textAlign: 'right' }}>PO Rate</th>
                        <th style={{ textAlign: 'right' }}>Billed Rate</th>
                        <th style={{ textAlign: 'right' }}>Billed Line Total</th>
                        <th style={{ textAlign: 'center', width: 140 }}>3-Way Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {threeWayMatchData.reconciledLines.map((item, idx) => {
                        const isShortfall = item.hasQtyShortfall;
                        const isRateVar = item.hasRateVariance;
                        const isOk = !isShortfall && !isRateVar;
                        return (
                          <tr key={item.id} className={!isOk ? 'cpi-row--shortfall' : ''}>
                            <td style={{ textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600 }}>{idx + 1}</td>
                            <td>
                              <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{item.itemName || item.itemCode}</div>
                              <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>{item.remarks}</div>
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{item.poQty}</td>
                            <td style={{ textAlign: 'right', fontWeight: 600, color: isShortfall ? '#ef4444' : 'inherit' }}>
                              {item.grnQty}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>{item.billedQty}</td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: isShortfall ? '#ef4444' : '#10b981' }}>
                              {item.billedQty - item.grnQty === 0 ? '0' : item.billedQty - item.grnQty > 0 ? `+${item.billedQty - item.grnQty}` : `${item.billedQty - item.grnQty}`}
                            </td>
                            <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono, monospace)' }}>
                              {formatAmount(item.poUnitPrice, currency)}
                            </td>
                            <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono, monospace)', color: isRateVar ? '#ef4444' : 'inherit', fontWeight: isRateVar ? 700 : 'normal' }}>
                              {formatAmount(item.billedUnitPrice, currency)}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--font-mono, monospace)' }}>
                              {formatAmount(item.billedValue, currency)}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span className={`cpi-match-tag cpi-match-tag--${isOk ? 'matched' : 'discrepancy'}`}>
                                {isOk ? '✅ MATCHED' : isShortfall ? `⚠️ SHORTFALL (-${item.shortfallUnits})` : '⚠️ RATE VAR'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={2} style={{ textAlign: 'right' }}>Total Quantities &amp; Values:</td>
                        <td style={{ textAlign: 'right' }}>{threeWayMatchData.totalPoQty}</td>
                        <td style={{ textAlign: 'right' }}>{threeWayMatchData.totalGrnQty}</td>
                        <td style={{ textAlign: 'right' }}>{threeWayMatchData.totalBilledQty}</td>
                        <td style={{ textAlign: 'right', color: threeWayMatchData.totalShortfallUnits > 0 ? '#ef4444' : '#10b981' }}>
                          {threeWayMatchData.totalShortfallUnits > 0 ? `-${threeWayMatchData.totalShortfallUnits}` : '0'}
                        </td>
                        <td colSpan={2} style={{ textAlign: 'right' }}>Grand Total Billed:</td>
                        <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono, monospace)' }}>
                          {formatAmount(threeWayMatchData.billedGrandTotal, currency)}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className={`cpi-match-tag cpi-match-tag--${!threeWayMatchData.isDiscrepant ? 'matched' : 'discrepancy'}`}>
                            {!threeWayMatchData.isDiscrepant ? '100% MATCH' : 'DISCREPANCY'}
                          </span>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Section 05 & 06: Remarks, Attachments & Totals Split Grid */}
        <div className="cpi-split-grid">
          <div className="cpi-section">
            <div className="cpi-section-header">
              <div className="cpi-section-header-left">
                <span className="cpi-section-badge">{creationMode === 'manual' ? '03' : '05'}</span>
                <div>
                  <h3 className="cpi-section-title">Remarks & Attachments</h3>
                </div>
              </div>
            </div>

            <div className="cpi-field">
              <label>INTERNAL NOTES FOR APPROVERS</label>
              <textarea
                rows={3}
                value={notes}
                disabled={isReadOnly}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add notes for finance approvers regarding quantity discrepancies or invoice details..."
              />
            </div>

            <div className="cpi-field">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <label style={{ margin: 0, fontWeight: 700, fontSize: 12, letterSpacing: '0.04em', color: 'var(--text-secondary)' }}>
                  VENDOR PHYSICAL BILL / ATTACHED DOCUMENTS
                </label>
                {attachments.length > 0 && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: 12,
                      background: 'rgba(var(--primary-rgb), 0.1)',
                      color: 'var(--primary)',
                    }}
                  >
                    {attachments.length} {attachments.length === 1 ? 'Document' : 'Documents'}
                  </span>
                )}
              </div>

              {attachments.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {attachments.map((att, idx) => (
                    <div
                      key={att.id || idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 14px',
                        background: 'var(--surface-elevated, #f8fafc)',
                        border: '1.5px solid var(--border, #e2e8f0)',
                        borderRadius: 12,
                        gap: 12,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 8,
                            background: 'rgba(var(--primary-rgb), 0.1)',
                            color: 'var(--primary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <FileText size={18} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)', wordBreak: 'break-all' }}>
                              {att.name}
                            </span>
                            <span
                              style={{
                                fontSize: 10,
                                padding: '2px 6px',
                                borderRadius: 4,
                                background: '#ecfdf5',
                                color: '#059669',
                                fontWeight: 700,
                                border: '1px solid #a7f3d0',
                                textTransform: 'uppercase',
                                letterSpacing: '0.02em',
                              }}
                            >
                              Physical Bill
                            </span>
                          </div>
                          {att.size && (
                            <div style={{ color: 'var(--text-secondary)', fontSize: 11, marginTop: 2 }}>
                              Size: {att.size}
                            </div>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setViewerDocIndex(idx);
                            setViewerModalOpen(true);
                          }}
                          style={{
                            padding: '6px 10px',
                            fontSize: 12,
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            borderRadius: 6,
                            background: '#2563eb',
                            color: '#ffffff',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                          title="View / Preview Document"
                        >
                          <Eye size={13} /> View
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadAttachment(att)}
                          style={{
                            padding: '6px 10px',
                            fontSize: 12,
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            borderRadius: 6,
                            background: 'var(--surface-elevated, #ffffff)',
                            color: 'var(--text-primary, #334155)',
                            border: '1px solid var(--border, #cbd5e1)',
                            cursor: 'pointer',
                          }}
                          title="Download Document"
                        >
                          <Download size={13} /> Download
                        </button>

                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(att.id)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#94a3b8',
                              cursor: 'pointer',
                              padding: 4,
                              display: 'flex',
                              alignItems: 'center',
                            }}
                            title="Remove"
                          >
                            <X size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  {!isReadOnly && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
                      <label
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          fontSize: 12,
                          fontWeight: 600,
                          color: 'var(--primary-500, #0a6ed1)',
                          cursor: 'pointer',
                          padding: '4px 8px',
                        }}
                      >
                        <Plus size={13} /> Attach additional supporting file
                        <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg" onChange={handleFileUpload} hidden />
                      </label>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 10,
                    background: 'var(--surface-elevated, #f8fafc)',
                    border: '1px dashed var(--border, #cbd5e1)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Paperclip size={16} style={{ color: 'var(--text-secondary, #64748b)' }} />
                    <span style={{ fontSize: 12, color: 'var(--text-secondary, #64748b)' }}>
                      No physical invoice document attached by vendor yet.
                    </span>
                  </div>
                  {!isReadOnly && (
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'var(--primary)',
                        cursor: 'pointer',
                        padding: '5px 10px',
                        background: 'rgba(var(--primary-rgb), 0.08)',
                        borderRadius: 6,
                      }}
                    >
                      <Upload size={13} /> + Attach Supporting Document (Optional)
                      <input type="file" multiple accept=".pdf,.png,.jpg,.jpeg" onChange={handleFileUpload} hidden />
                    </label>
                  )}
                </div>
              )}

              <div style={{ marginTop: 16 }}>
                <DataEntryFlexiFields
                  formKey="purchase_invoice"
                  formLabel="Purchase Invoice (PI)"
                  fields={flexiFields}
                  onChange={setFlexiFields}
                  disabled={isReadOnly}
                  compact
                />
              </div>
            </div>
          </div>

          <div className="cpi-totals-card">
            <div className="cpi-section-header" style={{ paddingBottom: 10, marginBottom: 4 }}>
              <div className="cpi-section-header-left">
                <span className="cpi-section-badge">{creationMode === 'manual' ? '04' : '06'}</span>
                <div>
                  <h3 className="cpi-section-title">Final Value & Workflow</h3>
                </div>
              </div>
            </div>

            <div className="cpi-field">
              <label>CURRENCY</label>
              <CurrencySelector value={currency} onChange={handleCurrencyChange} disabled={isReadOnly} />
              <DocumentExchangeRateHint documentType="PI" documentId={editingInvoiceId} currency={currency} />
            </div>

            <div className="cpi-totals-row">
              <span>Subtotal</span>
              <span>{formatAmount(calculations.subtotal, currency)}</span>
            </div>
            <div className="cpi-totals-row">
              <span>Total Tax</span>
              <span>{formatAmount(calculations.totalTax, currency)}</span>
            </div>

            <div className="cpi-totals-divider" />

            <div className="cpi-totals-grand">
              <span>Final Value</span>
              <span className="cpi-totals-grand-val">{formatAmount(calculations.grandTotal, currency)}</span>
            </div>

            {!isReadOnly && (
              <div style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="cpi-btn cpi-btn--primary"
                  style={{ width: '100%', padding: '12px 20px', fontSize: 15 }}
                  onClick={() => submitInvoiceToAPI(false)}
                  onMouseDown={(e) => e.stopPropagation()}
                  disabled={savingDraft || submitting}
                >
                  <Send size={16} /> {submitting ? 'Submitting…' : 'Submit Purchase Invoice'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Official Printable Document Container */}
      <div className="grn-print-document po-document">
        <div className="po-doc__header">
          <div className="po-doc__header-left">
            <img src={finalLogoUrl} alt={profile?.companyName || companyName || 'Procnex'} crossOrigin="anonymous" referrerPolicy="no-referrer" className="po-doc__logo" />
            <div className="po-doc__company-info">
              <h1 className="po-doc__company-name">
                {profile?.companyName || companyName || 'Procnex'}
              </h1>
              {(() => {
                const addr = profile?.companyAddress
                  ? [profile.companyAddress, profile.companyCity, profile.companyState, profile.companyCountry].filter(Boolean).join(', ')
                  : selectedPO?.companyAddress || selectedPO?.shipToAddress || '';
                return addr ? <p className="po-doc__company-detail">{addr}</p> : null;
              })()}
              <p className="po-doc__company-detail">
                {companyPhone || profile?.companyPhone || selectedPO?.companyPhone ? `Phone: ${companyPhone || profile?.companyPhone || selectedPO?.companyPhone}` : ''}
                {(companyPhone || profile?.companyPhone || selectedPO?.companyPhone) && (companyEmail || profile?.companyEmail || selectedPO?.companyEmail) ? ' | ' : ''}
                {companyEmail || profile?.companyEmail || selectedPO?.companyEmail ? `Email: ${companyEmail || profile?.companyEmail || selectedPO?.companyEmail}` : ''}
              </p>
              <p className="po-doc__company-detail">{selectedPO?.companyWebsite || 'www.procnex.com'}</p>
            </div>
          </div>
          <div className="po-doc__header-right">
            <div className="po-doc__title-block">
              <span className="po-doc__title-label" style={{ color: '#0a2342' }}>
                TAX INVOICE
              </span>
              <span className="po-doc__title-po-num">{invoiceNumber}</span>
            </div>
            <table className="po-doc__meta-table">
              <tbody>
                <tr>
                  <td className="po-doc__meta-label">Invoice Date</td>
                  <td className="po-doc__meta-value">{invoiceDate}</td>
                </tr>
                <tr>
                  <td className="po-doc__meta-label">Due Date</td>
                  <td className="po-doc__meta-value">{dueDate}</td>
                </tr>
                <tr>
                  <td className="po-doc__meta-label">PO Number</td>
                  <td className="po-doc__meta-value">{displayPoNumber}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="po-doc__divider" />

        <div className="po-doc__parties">
          <div className="po-doc__party-box">
            <h3 className="po-doc__party-heading">VENDOR / SUPPLIER</h3>
            <p className="po-doc__party-name">{vendorName || selectedPO?.vendor?.name || selectedPO?.vendorName || 'Supplier'}</p>
            <p className="po-doc__party-detail">
              Contact: {selectedPO?.vendor?.contactPerson || selectedPO?.vendorContactPerson || 'Sales / Accounts'}
            </p>
            <p className="po-doc__party-detail">
              Address: {selectedPO?.vendor?.address || selectedPO?.vendorAddress || 'Vendor Address'}
            </p>
            <p className="po-doc__party-detail">
              Phone: {selectedPO?.vendor?.phone || selectedPO?.vendorPhone || '—'}
            </p>
            <p className="po-doc__party-detail">
              Email: {selectedPO?.vendor?.email || selectedPO?.vendorEmail || '—'}
            </p>
            <p className="po-doc__party-detail">
              GST/VAT: {selectedPO?.vendor?.gstVat || selectedPO?.vendorGstVat || '—'}
            </p>
          </div>
          <div className="po-doc__party-box">
            <h3 className="po-doc__party-heading">BILL TO (BUYER / CLIENT)</h3>
            <p className="po-doc__party-name">{profile?.companyName || companyName || 'Procnex'}</p>
            <p className="po-doc__party-detail">Warehouse: {selectedPO?.shipToWarehouse || 'Central Warehouse'}</p>
            <p className="po-doc__party-detail">
              Address: {profile?.companyAddress
                ? [profile.companyAddress, profile.companyCity, profile.companyState, profile.companyCountry].filter(Boolean).join(', ')
                : selectedPO?.shipToAddress || '—'}
            </p>
            <p className="po-doc__party-detail">Contact Person: {selectedPO?.shipToContact || 'Accounts Payable / Treasury'}</p>
            <p className="po-doc__party-detail">
              Phone: {companyPhone || profile?.companyPhone || selectedPO?.shipToPhone || '—'}
            </p>
          </div>
        </div>

        <div className="po-doc__info-grid">
          <div className="po-doc__info-item">
            <span className="po-doc__info-label">PO Reference</span>
            <span className="po-doc__info-value">{displayPoNumber}</span>
          </div>
          <div className="po-doc__info-item">
            <span className="po-doc__info-label">
              {invoiceBasis === 'vendor_invoice' ? 'Linked Vendor Invoice / GRN' : 'Linked Store GRN / Reference'}
            </span>
            <span className="po-doc__info-value">{displayGrnNumber}</span>
          </div>
          <div className="po-doc__info-item">
            <span className="po-doc__info-label">Payment Terms</span>
            <span className="po-doc__info-value">{paymentTerms}</span>
          </div>
          <div className="po-doc__info-item">
            <span className="po-doc__info-label">Invoice Date</span>
            <span className="po-doc__info-value">{invoiceDate}</span>
          </div>
          <div className="po-doc__info-item">
            <span className="po-doc__info-label">Due Date</span>
            <span className="po-doc__info-value">{dueDate}</span>
          </div>
          <div className="po-doc__info-item">
            <span className="po-doc__info-label">Status</span>
            <span className="po-doc__info-value">SUBMITTED FOR APPROVAL</span>
          </div>
        </div>

        <div className="po-doc__table-wrap">
          <table className="po-doc__items-table">
            <colgroup>
              <col style={{ width: '5%' }} />
              <col style={{ width: '28%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '17%' }} />
            </colgroup>
            <thead>
              <tr>
                <th className="po-doc__th--no">#</th>
                <th className="po-doc__th--desc">Description</th>
                <th className="po-doc__th--qty">PO Qty</th>
                <th className="po-doc__th--qty">Sup Qty</th>
                <th className="po-doc__th--price">Unit Price</th>
                <th className="po-doc__th--tax">Tax %</th>
                <th className="po-doc__th--disc">Disc %</th>
                <th className="po-doc__th--total">Total</th>
              </tr>
            </thead>
            <tbody>
              {lineItems.map((item, index) => {
                const supQty = typeof item.supplierQty === 'number' ? item.supplierQty : 0;
                const price = typeof item.unitPrice === 'number' ? item.unitPrice : 0;
                const lineTotal = supQty * price * (1 + (item.taxPercent || 0) / 100);

                return (
                  <tr key={item.id}>
                    <td className="po-doc__td--no">{index + 1}</td>
                    <td className="po-doc__td--desc">{item.itemName || item.description || 'Line Item'}</td>
                    <td className="po-doc__td--qty">{item.poQty}</td>
                    <td className="po-doc__td--qty">{supQty}</td>
                    <td className="po-doc__td--price">{formatAmount(price, currency)}</td>
                    <td className="po-doc__td--tax">{item.taxPercent}%</td>
                    <td className="po-doc__td--disc">—</td>
                    <td className="po-doc__td--total">{formatAmount(lineTotal, currency)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="po-doc__totals">
          <div className="po-doc__totals-table">
            <div className="po-doc__total-row">
              <span className="po-doc__total-label">Subtotal</span>
              <span className="po-doc__total-value">{formatAmount(calculations.subtotal, currency)}</span>
            </div>
            <div className="po-doc__total-row">
              <span className="po-doc__total-label">Discount</span>
              <span className="po-doc__total-value">{formatAmount(0, currency)}</span>
            </div>
            <div className="po-doc__total-row">
              <span className="po-doc__total-row">Tax Total</span>
              <span className="po-doc__total-value">{formatAmount(calculations.totalTax, currency)}</span>
            </div>
            <div className="po-doc__total-row">
              <span className="po-doc__total-label">Shipping Charges</span>
              <span className="po-doc__total-value">{formatAmount(0, currency)}</span>
            </div>
            <div className="po-doc__total-row">
              <span className="po-doc__total-label">Other Charges</span>
              <span className="po-doc__total-value">{formatAmount(0, currency)}</span>
            </div>
            <div className="po-doc__total-divider" />
            <div className="po-doc__total-row po-doc__total-row--grand">
              <span className="po-doc__total-label po-doc__total-label--grand">Grand Total</span>
              <span className="po-doc__total-value po-doc__total-value--grand">
                {formatAmount(calculations.grandTotal, currency)}
              </span>
            </div>
          </div>
        </div>

        <div className="po-doc__divider" />
        <div className="po-doc__notes">
          <div className="po-doc__notes-col">
            <h4 className="po-doc__notes-heading">Purchase Invoice Notes</h4>
            <p className="po-doc__notes-text">
              {notes || '3-way quantity matching verified. Invoice entered for Accounts Payable approval.'}
            </p>
          </div>
          <div className="po-doc__notes-col">
            <h4 className="po-doc__notes-heading">Approval & Payment Terms</h4>
            <p className="po-doc__notes-text">
              Payment will be scheduled upon L2 Accounts Payable approval under agreed payment terms ({paymentTerms}).
            </p>
          </div>
        </div>
      </div>

      {/* Creation Mode Modal (Rendered in Entry Form View for 'Switch Mode' Button) */}
      {showModeModal && (
        <div className="cpi-modal-backdrop" onClick={() => setShowModeModal(false)}>
          <div className="cpi-modal-box" style={{ maxWidth: 580 }} onClick={(e) => e.stopPropagation()}>
            <div className="cpi-modal-header">
              <div>
                <h3 className="cpi-modal-title">Select Purchase Invoice Creation Method</h3>
                <p className="cpi-modal-sub">Choose how you want to create this purchase invoice entry</p>
              </div>
              <button className="cpi-modal-close" onClick={() => setShowModeModal(false)}>
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, margin: '8px 0' }}>
              {/* Option 1: Vendor's Submitted Invoice */}
              <div
                className="cpi-mode-option"
                onClick={() => {
                  setIsReadOnly(false);
                  if (!poIdParam && !grnIdParam) {
                    setSelectedVendorId('');
                    setSelectedPoId('');
                    setSelectedGrnId('');
                    setSelectedGrnIds([]);
                    setVendorName('');
                  }
                  setCreationMode('linked');
                  handleBasisChange('vendor_invoice');
                  setIsCreating(true);
                  setShowModeModal(false);
                }}
              >
                <div className="cpi-mode-icon" style={{ background: 'rgba(139, 92, 246, 0.15)', color: '#7c3aed' }}>
                  <FileText size={26} />
                </div>
                <div>
                  <div className="cpi-mode-title">Link with Vendor Invoice</div>
                  <div className="cpi-mode-desc">
                    Select from vendor-submitted Invoices linked to Purchase Orders for automated 3-way quantity matching.
                  </div>
                </div>
              </div>

              {/* Option 2: Single GRN */}
              <div
                className="cpi-mode-option"
                onClick={() => {
                  setIsReadOnly(false);
                  if (!poIdParam && !grnIdParam) {
                    setSelectedVendorId('');
                    setSelectedPoId('');
                    setSelectedGrnId('');
                    setSelectedGrnIds([]);
                    setVendorName('');
                  }
                  setCreationMode('linked');
                  handleBasisChange('single_grn');
                  setIsCreating(true);
                  setShowModeModal(false);
                }}
              >
                <div className="cpi-mode-icon">
                  <PackageCheck size={26} />
                </div>
                <div>
                  <div className="cpi-mode-title">From Single Store GRN</div>
                  <div className="cpi-mode-desc">
                    Select from a verified store Goods Received Note for automated 3-way quantity matching.
                  </div>
                </div>
              </div>

              {/* Option 3: Multiple GRNs */}
              <div
                className="cpi-mode-option"
                onClick={() => {
                  setIsReadOnly(false);
                  if (!poIdParam && !grnIdParam) {
                    setSelectedVendorId('');
                    setSelectedPoId('');
                    setSelectedGrnId('');
                    setSelectedGrnIds([]);
                    setVendorName('');
                  }
                  setCreationMode('linked');
                  handleBasisChange('multi_grn');
                  setIsCreating(true);
                  setShowModeModal(false);
                }}
              >
                <div className="cpi-mode-icon" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#2563eb' }}>
                  <Boxes size={26} />
                </div>
                <div>
                  <div className="cpi-mode-title">From Multiple Store GRNs (Multi-GRN Invoice)</div>
                  <div className="cpi-mode-desc">
                    Combine and bill multiple Goods Received Notes into one consolidated purchase invoice with aggregated accepted quantities.
                  </div>
                </div>
              </div>

              {/* Option 4: Direct Manual Invoice */}
              <div
                className="cpi-mode-option"
                onClick={() => {
                  setIsReadOnly(false);
                  setSelectedVendorId('');
                  setSelectedPoId('');
                  setSelectedGrnId('');
                  setSelectedGrnIds([]);
                  setVendorName('');
                  setCreationMode('manual');
                  handleBasisChange('direct');
                  setIsCreating(true);
                  setShowModeModal(false);
                }}
              >
                <div className="cpi-mode-icon cpi-mode-icon--green">
                  <Receipt size={26} />
                </div>
                <div>
                  <div className="cpi-mode-title">Create Custom / Direct Manual Invoice</div>
                  <div className="cpi-mode-desc">
                    Create a custom purchase invoice directly with manual line item entry without requiring GRN linkage.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      <ActionSendingOverlay
        isOpen={showSendingOverlay}
        docType="invoice"
        docNumber={invoiceNumber}
        vendorName={vendorName}
        amount={calculations.grandTotal}
        currency={currency}
        mode={overlayMode}
      />
      <InvoiceDocumentViewerModal
        open={viewerModalOpen}
        onClose={() => setViewerModalOpen(false)}
        invoice={{
          id: editingInvoiceId || invoiceNumber,
          invoiceNumber,
          poNumber: selectedPoId,
          vendorName,
          attachments,
        }}
        attachments={attachments}
        initialDocIndex={viewerDocIndex}
      />
      <CsvImportModal
        open={importModalOpen}
        onOpenChange={setImportModalOpen}
        config={piCsvConfig}
        onComplete={async (res) => {
          await refetchInvoices();
          if (res.failed > 0 && res.imported === 0) {
            setErrorMsg(`CSV Import: ${res.imported} imported, ${res.failed} failed`);
          } else {
            setSuccessMsg(`CSV Import: ${res.imported} imported, ${res.failed} failed`);
          }
        }}
      />
      <BudgetExceededModal
        isOpen={showBudgetExceededModal}
        onClose={() => setShowBudgetExceededModal(false)}
        validationResult={budgetValidationResult}
        budgetLineId={selectedBudgetLineId}
        onOverride={(reason) => {
          setShowBudgetExceededModal(false);
          submitInvoiceToAPI(false, reason);
        }}
        onRequestVirement={() => setShowBudgetExceededModal(false)}
      />
    </div>
  );
}
