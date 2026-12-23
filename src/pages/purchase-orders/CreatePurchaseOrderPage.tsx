import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import {
  ShoppingCart, ArrowLeft, Plus, Trash2, Download, Save, Send,
  Building2, FileText, Calendar, IndianRupee, Tag, UserCheck, ShieldCheck,
  CheckCircle2, AlertCircle, Clock, Search, X, Pencil, Eye, RotateCcw,
  ArrowLeftRight, Globe, Wallet, Receipt, Check, ChevronDown, Layers, Calculator
} from 'lucide-react';
import { itemMasterService, type ItemMaster } from '../../services/itemMasterService';
import { purchaseRequisitionService } from '../../services/purchaseRequisitionService';
import { contractService } from '../../services/contractService';
import { companySettingsService, type Warehouse, type PaymentTerm, type PaymentPlan } from '../../services/companySettingsService';
import { approvalService } from '../../services/approvalService';
import { budgetApi, type SpendValidationResponse } from '../../api/budgetApi';
import { BudgetIndicatorBadge } from '../../components/budget/BudgetIndicatorBadge';
import { BudgetExceededModal } from '../../components/budget/BudgetExceededModal';
import CustomPaymentPlanModal from '../../components/vendor/CustomPaymentPlanModal';
import '../../components/vendor/vendor-rfq-workspace.css';
import { apiRequest } from '../../api/client';
import { downloadPurchaseOrderAsPdf } from '../../utils/pdfDownload';
import { useCurrency, CurrencySelector, DocumentExchangeRateHint } from '../../components/shared/CurrencyMaster';
import { useBranding } from '../../context/BrandingContext';
import { MessageStrip } from '../../components/shared/MessageStrip';
import { useAuth } from '../../context/AuthContext';
import ActionSendingOverlay from '../../components/shared/ActionSendingOverlay';
import PhoneInput from '../../components/shared/PhoneInput';
import { COUNTRY_CODES } from '../../config/countryCodes';
import InventoryItemCombobox from '../../components/shared/InventoryItemCombobox';
import { consolidateLineItems } from '../../utils/consolidation';
import { DataEntryFlexiFields, normalizeFlexiFieldList, validateDataEntryFlexiFields, type FlexiFieldEntry } from '../../components/shared/DataEntryFlexiFields';
import './CreatePurchaseOrderPage.css';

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

interface VendorOption {
  id: string;
  name: string;
  email: string;
  supplierCode?: string;
  phone?: string;
  contactPerson?: string;
  category?: string;
  address?: string;
  gstNumber?: string;
  panNumber?: string;
}

interface POItem {
  id: string;
  itemCode: string;
  itemName: string;
  description: string;
  showDescription?: boolean;
  quantity: number | string;
  unit: string;
  unitPrice: number | string;
  taxPercent: number | string;
  itemClass?: string;
  category?: string;
  preferredSupplierId?: string;
  preferredSupplierName?: string;
}

function normalizeMatch(str: string = ''): string {
  return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function vendorMatchesItemClass(
  vendor: VendorOption,
  itemClassName: string,
  itemClassesList: Array<{ id: string; name: string; supplierClassName?: string }>
): boolean {
  if (!itemClassName || !itemClassName.trim()) return true;

  const targetNorm = normalizeMatch(itemClassName);
  if (!targetNorm) return true;

  // Find linked supplierClassName if configured for this item class
  const matchedItemClassObj = itemClassesList.find(
    (ic) => normalizeMatch(ic.name) === targetNorm || normalizeMatch(ic.name).includes(targetNorm) || targetNorm.includes(normalizeMatch(ic.name))
  );
  const linkedSupplierClassNorm = matchedItemClassObj?.supplierClassName
    ? normalizeMatch(matchedItemClassObj.supplierClassName)
    : '';

  // Gather all category / class strings for this vendor
  const vendorFields: string[] = [
    vendor.category || '',
    (vendor as any).categoryName || '',
    (vendor as any).supplierType || '',
    (vendor as any).categoryRef?.name || '',
    (vendor as any).categoryRef?.department?.name || '',
    (vendor as any).customFields?.supplierClass || '',
    (vendor as any).customFields?.category || '',
  ];

  if (Array.isArray((vendor as any).customFields?.itemClasses)) {
    vendorFields.push(...(vendor as any).customFields.itemClasses);
  }
  if (typeof (vendor as any).customFields?.itemClasses === 'string') {
    vendorFields.push((vendor as any).customFields.itemClasses);
  }

  return vendorFields.some((field) => {
    if (!field || !field.trim()) return false;
    const fNorm = normalizeMatch(field);
    if (!fNorm) return false;

    // Direct match with item class name
    if (fNorm === targetNorm || fNorm.includes(targetNorm) || targetNorm.includes(fNorm)) {
      return true;
    }

    // Match with linked supplier class name
    if (linkedSupplierClassNorm && (fNorm === linkedSupplierClassNorm || fNorm.includes(linkedSupplierClassNorm) || linkedSupplierClassNorm.includes(fNorm))) {
      return true;
    }

    return false;
  });
}

export default function CreatePurchaseOrderPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canCreatePO = hasPermission('PO Creation', 'canCreate') || hasPermission('Purchase Orders', 'canCreate') || hasPermission('PO', 'canCreate');
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const [sourceRequisitionIds, setSourceRequisitionIds] = useState<string[]>([]);
  const editId = searchParams.get('id');
  const queryContractId = searchParams.get('contractId') || searchParams.get('contractNo');
  const queryRfqId = searchParams.get('rfqId') || searchParams.get('rfqNo');
  const queryVendorId = searchParams.get('vendorId');
  const { formatAmount, companyDefaultCurrency, convert } = useCurrency();
  const { companyName: brandingCompanyName, companyPhone: brandingPhone, companyEmail: brandingEmail, profile } = useBranding();

  // ── Company / Buyer Details State ──
  const [companyName, setCompanyName] = useState(brandingCompanyName || 'Organization');
  const [companyAddress, setCompanyAddress] = useState('');
  const [companyWebsite, setCompanyWebsite] = useState('');
  const [companyPhone, setCompanyPhone] = useState(brandingPhone || '');
  const [companyEmail, setCompanyEmail] = useState(brandingEmail || '');

  // Auto-populate company address and website from Branding / Settings
  useEffect(() => {
    if (brandingCompanyName && (!companyName || companyName === 'Organization')) {
      setCompanyName(brandingCompanyName);
    }
    if (brandingPhone && !companyPhone) setCompanyPhone(brandingPhone);
    if (brandingEmail && !companyEmail) setCompanyEmail(brandingEmail);

    const compAddress = [
      profile?.companyAddress || (profile as any)?.address,
      profile?.companyCity,
      profile?.companyState,
      profile?.companyCountry,
    ].filter(Boolean).join(', ') || profile?.companyAddress || '';

    if (compAddress && !companyAddress) {
      setCompanyAddress(compAddress);
    }

    const compWeb = (profile as any)?.companyWebsite || (profile as any)?.website || '';
    if (compWeb && !companyWebsite) {
      setCompanyWebsite(compWeb);
    }
  }, [profile, brandingCompanyName, brandingPhone, brandingEmail]);

  // ── Ship-To & Warehouse Master State ──
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loadingWarehouses, setLoadingWarehouses] = useState(false);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('');
  const [shipToCompany, setShipToCompany] = useState(brandingCompanyName || 'Company Warehouse');
  const [shipToWarehouse, setShipToWarehouse] = useState('Central Warehouse');
  const [shipToAddress, setShipToAddress] = useState('Central Depot');
  const [shipToContact, setShipToContact] = useState('Warehouse Manager');
  const [shipToPhone, setShipToPhone] = useState(brandingPhone || '');
  const [shipToCountryCode, setShipToCountryCode] = useState('+91');
  const [shipToPhoneError, setShipToPhoneError] = useState<string | null>(null);

  // ── Fetch Warehouses dynamically from Company Settings DB ──
  useEffect(() => {
    setLoadingWarehouses(true);
    companySettingsService.listWarehouses(true)
      .then((whs) => {
        const list = whs || [];
        setWarehouses(list);
        if (list.length > 0) {
          const defWh = list.find((w) => w.isDefault && w.isActive) || list.find((w) => w.isActive) || list[0];
          if (defWh) {
            setShipToWarehouse((prevWh) => {
              if (prevWh && prevWh !== 'Central Warehouse') {
                const matched = list.find(w => `${w.code} — ${w.name}` === prevWh || w.name === prevWh);
                if (matched) {
                  setSelectedWarehouseId(matched.id);
                } else {
                  setSelectedWarehouseId('__custom__');
                }
                return prevWh;
              }
              setSelectedWarehouseId(defWh.id);
              const fullAddress = [defWh.address, defWh.city, defWh.country].filter(Boolean).join(', ');
              setShipToAddress(fullAddress || 'Central Depot');
              if (defWh.contactPerson) setShipToContact(defWh.contactPerson);
              if (defWh.phone) {
                setShipToCountryCode(detectCountryCode(defWh.phone, '+91'));
                setShipToPhone(defWh.phone);
              }
              return `${defWh.code} — ${defWh.name}`;
            });
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoadingWarehouses(false));
  }, []);

  const handleWarehouseSelect = (whId: string) => {
    setSelectedWarehouseId(whId);
    if (whId === '__custom__') {
      setShipToWarehouse('');
      setShipToAddress('');
      setShipToContact('');
      setShipToPhone('');
      setShipToPhoneError(null);
      return;
    }
    const wh = warehouses.find((w) => w.id === whId);
    if (wh) {
      setShipToWarehouse(`${wh.code} — ${wh.name}`);
      const fullAddress = [wh.address, wh.city, wh.country].filter(Boolean).join(', ');
      setShipToAddress(fullAddress || '');
      setShipToContact(wh.contactPerson || '');
      if (wh.phone) {
        setShipToCountryCode(detectCountryCode(wh.phone, '+91'));
        setShipToPhone(wh.phone);
      } else {
        setShipToPhone('');
      }
      setShipToPhoneError(null);
    } else {
      setShipToWarehouse('');
    }
  };

  // ── Form State ──
  const [poNumber, setPoNumber] = useState('');
  const [poNumberLoading, setPoNumberLoading] = useState(!editId); // only load for new POs
  const [revisionNo, setRevisionNo] = useState('0');
  const [poDate, setPoDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<string>('Draft');
  const isEditable = !status || ['Draft', 'DRAFT', 'Returned', 'RETURNED', 'RE_REVIEW', 'RETURN_FOR_RE_REVIEW', 'REVISION_REQUESTED'].includes(status);
  const isReadOnly = searchParams.get('mode') === 'view' || (Boolean(editId) && !isEditable);

  // Auto-generate PO number from sequence (new PO only)
  useEffect(() => {
    if (editId) return; // editing existing PO — don't overwrite
    let cancelled = false;
    setPoNumberLoading(true);
    companySettingsService.generateNextSequence('PURCHASE_ORDER')
      .then(({ formattedCode }) => {
        if (!cancelled && formattedCode) setPoNumber(formattedCode);
      })
      .catch(() => {
        if (!cancelled) {
          setPoNumber(`PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`);
        }
      })
      .finally(() => { if (!cancelled) setPoNumberLoading(false); });
    return () => { cancelled = true; };
  }, [editId]);


  // Supplier & Item Class Info
  const [vendors, setVendors] = useState<VendorOption[]>([]);
  const [loadingVendors, setLoadingVendors] = useState(false);
  const [selectedItemClass, setSelectedItemClass] = useState<string>('');
  const [itemClasses, setItemClasses] = useState<Array<{ id: string; name: string; supplierClassName?: string }>>([]);
  const [isItemClassFilterActive, setIsItemClassFilterActive] = useState<boolean>(true);
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [supplierCode, setSupplierCode] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const isVendorManuallySetRef = useRef(false);
  const [categoriesList, setCategoriesList] = useState<string[]>([]);
  const [supplierType, setSupplierType] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [supplierTaxId, setSupplierTaxId] = useState('');
  const [supplierRating, setSupplierRating] = useState('A - Preferred');
  const [contactPerson, setContactPerson] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactCountryCode, setContactCountryCode] = useState('+91');
  const [contactEmailError, setContactEmailError] = useState<string | null>(null);
  const [contactPhoneError, setContactPhoneError] = useState<string | null>(null);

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

  // Predictive Vendor Search State & Ref
  const [vendorSearchQuery, setVendorSearchQuery] = useState('');
  const [isVendorDropdownOpen, setIsVendorDropdownOpen] = useState(false);
  const vendorSearchRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (vendorSearchRef.current && !vendorSearchRef.current.contains(e.target as Node)) {
        setIsVendorDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // ── Fetch Item Classes & Supplier Classes dynamically from Company Settings DB ──
  useEffect(() => {
    companySettingsService
      .listItemClasses(false)
      .then((classes) => {
        if (Array.isArray(classes)) {
          setItemClasses(classes);
        }
      })
      .catch(() => {});

    companySettingsService
      .listSupplierClasses(false)
      .then((classes) => {
        const names = (classes || []).map((c) => c.name).filter(Boolean);
        if (names.length > 0) {
          setCategoriesList(names);
          setSupplierType(names[0]);
          return;
        }
        return apiRequest<{ categories?: Array<{ id: string; name: string }>; data?: Array<{ id: string; name: string }> }>('/company-settings/categories')
          .then((res) => {
            const list = res.categories || res.data || [];
            const n = list.map((c) => c.name).filter(Boolean);
            setCategoriesList(n);
            if (n.length > 0) setSupplierType(n[0]);
          });
      })
      .catch(() => {});
  }, []);

  // Source References
  const [prNo, setPrNo] = useState('');
  const [contractNo, setContractNo] = useState('');
  const [rfqNo, setRfqNo] = useState('');
  const [tenderNo, setTenderNo] = useState('');
  const [supplierQuotationNo, setSupplierQuotationNo] = useState('');
  const [quotationDate, setQuotationDate] = useState('');
  const [blanketOrderNo, setBlanketOrderNo] = useState('');
  const [frameworkAgreement, setFrameworkAgreement] = useState('');

  // Commercial Terms - Currency
  const [currency, setCurrency] = useState(companyDefaultCurrency || 'KES');
  const userChangedCurrencyRef = useRef(false);

  useEffect(() => {
    if (companyDefaultCurrency && !userChangedCurrencyRef.current && (!currency || currency === 'KES')) {
      setCurrency(companyDefaultCurrency);
    }
  }, [companyDefaultCurrency]);

  // Items Grid
  const [items, setItems] = useState<POItem[]>([
    { id: '1', itemCode: '', itemName: '', description: '', quantity: 1, unit: 'pcs', unitPrice: 0, taxPercent: 0 },
  ]);
  const [inventoryItems, setInventoryItems] = useState<ItemMaster[]>([]);

  useEffect(() => {
    itemMasterService.list({ limit: 1000 }).then((res) => {
      const list = res.items || [];
      setInventoryItems(list);
      // Backfill unitPrice and unit from Inventory Master if any items have 0 or missing price
      const poCurr = (currency || companyDefaultCurrency || 'USD').trim().toUpperCase();
      setItems((prev) =>
        prev.map((item) => {
          if (item.unitPrice && Number(item.unitPrice) > 0) return item;
          const code = item.itemCode?.trim().toLowerCase();
          const name = item.itemName?.trim().toLowerCase();
          const matched = list.find(
            (inv) =>
              (code && inv.itemCode && inv.itemCode.toLowerCase() === code) ||
              (name && inv.itemName && inv.itemName.toLowerCase() === name)
          );
          if (matched && matched.standardPrice !== undefined) {
            const itemCurr = (matched.currency || companyDefaultCurrency || 'AED').trim().toUpperCase();
            const basePrice = Number(matched.standardPrice);
            let finalPrice = basePrice;
            if (itemCurr && poCurr && itemCurr !== poCurr) {
              const convertedVal = convert(basePrice, itemCurr, poCurr, { documentType: 'PO', documentId: editId || undefined });
              finalPrice = Math.round(convertedVal * 100) / 100;
            }
            return {
              ...item,
              unitPrice: finalPrice,
              unit: item.unit || matched.uom || 'pcs',
            };
          }
          return item;
        })
      );
    }).catch(() => {});
  }, [currency, companyDefaultCurrency, convert]);

  // ── Prefill from Requisition Consolidation Workbench ──
  useEffect(() => {
    if (editId) return;

    let prefill = (location.state as any) || null;
    if (!prefill?.fromConsolidation) {
      try {
        const stored = sessionStorage.getItem('heliflow_consolidation_po');
        if (stored) prefill = JSON.parse(stored);
      } catch {}
    }

    if (prefill?.fromConsolidation) {
      if (prefill.currency) {
        setCurrency(prefill.currency);
        userChangedCurrencyRef.current = true;
      }
      if (prefill.prNumbers) setPrNo(prefill.prNumbers);
      const incomingClass = prefill.itemClass || prefill.supplierType || (prefill.items?.[0] as any)?.itemClass || (prefill.items?.[0] as any)?.category || '';
      if (incomingClass) {
        setSelectedItemClass(incomingClass);
        setIsItemClassFilterActive(true);
        setSupplierType(incomingClass);
      }
      const incomingSupplier = prefill.supplierName || prefill.preferredSupplier || (prefill.items?.[0] as any)?.preferredSupplier || (prefill.items?.[0] as any)?.preferredSupplierName || '';
      if (incomingSupplier) {
        setSupplierName(incomingSupplier);
        setVendorSearchQuery(incomingSupplier);
        isVendorManuallySetRef.current = true;
      }
      if (prefill.vendorId) {
        setSelectedVendorId(prefill.vendorId);
        isVendorManuallySetRef.current = true;
      }
      if (Array.isArray(prefill.requisitionIds)) {
        setSourceRequisitionIds(prefill.requisitionIds);
      }
      if (Array.isArray(prefill.items) && prefill.items.length > 0) {
        const poCurr = (prefill.currency || currency || companyDefaultCurrency || 'USD').trim().toUpperCase();
        const mappedItems = prefill.items.map((it: any, idx: number) => {
          let price = Number(it.unitPrice) || 0;
          let unit = it.unit || 'pcs';
          if (!price && inventoryItems.length > 0) {
            const code = (it.itemCode || '').trim().toLowerCase();
            const name = (it.itemName || '').trim().toLowerCase();
            const matched = inventoryItems.find(
              (inv) =>
                (code && inv.itemCode && inv.itemCode.toLowerCase() === code) ||
                (name && inv.itemName && inv.itemName.toLowerCase() === name)
            );
            if (matched && matched.standardPrice !== undefined) {
              const itemCurr = (matched.currency || companyDefaultCurrency || 'AED').trim().toUpperCase();
              const basePrice = Number(matched.standardPrice);
              if (itemCurr && poCurr && itemCurr !== poCurr) {
                const convertedVal = convert(basePrice, itemCurr, poCurr, { documentType: 'PO', documentId: editId || undefined });
                price = Math.round(convertedVal * 100) / 100;
              } else {
                price = basePrice;
              }
              if (matched.uom && !it.unit) unit = matched.uom;
            }
          }
          return {
            id: String(idx + 1),
            itemCode: it.itemCode || `ITEM-${String(idx + 1).padStart(3, '0')}`,
            itemName: it.itemName || '',
            description: it.description || '',
            showDescription: Boolean(it.description && it.description.trim()),
            quantity: Number(it.quantity) || 1,
            unit,
            unitPrice: price,
            taxPercent: Number(it.taxPercent) || 0,
            itemClass: it.itemClass || it.category || incomingClass || '',
            preferredSupplierId: it.preferredSupplierId || undefined,
            preferredSupplierName: it.preferredSupplierName || it.preferredSupplier || incomingSupplier || undefined,
          };
        });
        setItems(consolidateLineItems(mappedItems));
      }
      try {
        sessionStorage.removeItem('heliflow_consolidation_po');
      } catch {}
    }
  }, [editId, location.state]);

  // Tax Mode state: 'NONE' | 'LINE_ITEM' | 'TOTAL_AMOUNT'
  const [taxMode, setTaxMode] = useState<'NONE' | 'LINE_ITEM' | 'TOTAL_AMOUNT'>('NONE');
  const [totalTaxRate, setTotalTaxRate] = useState<number>(5);
  const [taxMenuOpen, setTaxMenuOpen] = useState(false);
  const taxMenuRef = useRef<HTMLDivElement>(null);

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

  // Commercial Terms
  const [paymentTerms, setPaymentTerms] = useState('Net 30');
  const [paymentTermsList, setPaymentTermsList] = useState<PaymentTerm[]>([]);
  const [customPlans, setCustomPlans] = useState<PaymentPlan[]>([]);
  const [selectedPaymentPlanId, setSelectedPaymentPlanId] = useState<string | null>(null);
  const [paymentPlanSnapshot, setPaymentPlanSnapshot] = useState<Array<{ id?: string; title: string; percentage: number }> | null>(null);
  const [showCustomPlanModal, setShowCustomPlanModal] = useState(false);
  const [editPlan, setEditPlan] = useState<PaymentPlan | null>(null);
  const [showViewPlanModal, setShowViewPlanModal] = useState(false);
  const [deleteConfirmPlanId, setDeleteConfirmPlanId] = useState<string | null>(null);
  const [isDeletingPlan, setIsDeletingPlan] = useState(false);
  const [deletePlanError, setDeletePlanError] = useState<string | null>(null);
  const [planSaving, setPlanSaving] = useState(false);
  const [planSaveMessage, setPlanSaveMessage] = useState('');

  const [deliveryDate, setDeliveryDate] = useState(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  const [shippingTerms, setShippingTerms] = useState('FOB Destination');
  const [shippingCharges, setShippingCharges] = useState(0);
  const [otherCharges, setOtherCharges] = useState(0);
  const [internalNotes, setInternalNotes] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [flexiFields, setFlexiFields] = useState<FlexiFieldEntry[]>([]);
  const [vendorFulfillmentAllowed, setVendorFulfillmentAllowed] = useState<'DISPATCH_AND_INVOICE' | 'DISPATCH_ONLY' | 'INVOICE_ONLY'>('DISPATCH_AND_INVOICE');

  // Actions state
  const [submittingAction, setSubmittingAction] = useState<'draft' | 'submit' | null>(null);
  const [showSendingOverlay, setShowSendingOverlay] = useState(false);
  const [overlayMode, setOverlayMode] = useState<'draft' | 'approval'>('approval');
  const submittingRef = React.useRef(false); // Hard guard against concurrent submits
  const [msg, setMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // ── Budget Management & Spend Gatekeeper Integration ──
  const [budgetLines, setBudgetLines] = useState<Array<any>>([]);
  const [selectedBudgetLineId, setSelectedBudgetLineId] = useState<string>('');
  const [budgetLoading, setBudgetLoading] = useState(false);
  const [budgetValidation, setBudgetValidation] = useState<SpendValidationResponse | null>(null);
  const [showBudgetExceededModal, setShowBudgetExceededModal] = useState(false);

  useEffect(() => {
    setBudgetLoading(true);
    budgetApi.getActiveLines()
      .then((res) => {
        if (res?.lines && Array.isArray(res.lines)) {
          setBudgetLines(res.lines);
        }
      })
      .catch(() => {})
      .finally(() => setBudgetLoading(false));
  }, []);

  const selectedBudgetLine = useMemo(() => {
    return budgetLines.find((l) => l.id === selectedBudgetLineId);
  }, [budgetLines, selectedBudgetLineId]);

  // ── Fetch Payment Terms & Custom Payment Plans ──

  useEffect(() => {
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
  }, []);

  const selectedCustomPlan = useMemo(() => {
    if (selectedPaymentPlanId) {
      return customPlans.find((p) => p.id === selectedPaymentPlanId) || null;
    }
    if (paymentPlanSnapshot && paymentPlanSnapshot.length > 0) {
      return {
        id: 'snapshot',
        name: paymentTerms || 'Custom Plan',
        milestones: paymentPlanSnapshot.map((m, i) => ({ id: m.id || `ms_${i}`, title: m.title, percentage: m.percentage })),
      };
    }
    return null;
  }, [selectedPaymentPlanId, customPlans, paymentPlanSnapshot, paymentTerms]);

  // ── Fetch Vendors dynamically from DB Master ──
  useEffect(() => {
    setLoadingVendors(true);
    apiRequest<{ vendors?: VendorOption[]; data?: VendorOption[] }>('/vendors')
      .then((res) => {
        const list = res.vendors || res.data || [];
        setVendors(list);
      })
      .catch(() => {})
      .finally(() => setLoadingVendors(false));
  }, []);

  // ── Match linked supplier class from company settings ──
  const matchedSupplierClass = useMemo(() => {
    if (!selectedItemClass) return '';
    const norm = normalizeMatch(selectedItemClass);
    const found = itemClasses.find(
      (ic) => normalizeMatch(ic.name) === norm || normalizeMatch(ic.name).includes(norm) || norm.includes(normalizeMatch(ic.name))
    );
    return found?.supplierClassName || '';
  }, [selectedItemClass, itemClasses]);

  // ── Filter Vendors by Item Class (and linked Supplier Class) ──
  const filteredVendors = useMemo(() => {
    if (!selectedItemClass || !isItemClassFilterActive) {
      return vendors;
    }
    return vendors.filter((v) => vendorMatchesItemClass(v, selectedItemClass, itemClasses));
  }, [vendors, selectedItemClass, isItemClassFilterActive, itemClasses]);

  // ── Predictive Vendor Filter (by Code, Name, Email, Phone, Category within filteredVendors) ──
  const searchedVendors = useMemo(() => {
    if (!vendorSearchQuery.trim()) return filteredVendors;
    const q = vendorSearchQuery.toLowerCase().trim();
    return filteredVendors.filter((v) => {
      const name = (v.name || '').toLowerCase();
      const code = ((v as any).supplierCode || (v as any).code || `SUP-${v.id.slice(-5).toUpperCase()}`).toLowerCase();
      const email = (v.email || '').toLowerCase();
      const phone = (v.phone || '').toLowerCase();
      const cat = ((v as any).category || (v as any).categoryName || (v as any).supplierType || '').toLowerCase();
      return name.includes(q) || code.includes(q) || email.includes(q) || phone.includes(q) || cat.includes(q);
    });
  }, [filteredVendors, vendorSearchQuery]);

  const handleSelectVendorOption = (v: VendorOption, isManual = true) => {
    if (isManual) {
      isVendorManuallySetRef.current = true;
    }
    const code = (v as any).supplierCode || (v as any).code || `SUP-${v.id.slice(-5).toUpperCase()}`;
    const resolvedAddress = v.address || (v as any).location || (v as any).registeredAddress || '';
    setSelectedVendorId(v.id);
    setSupplierCode(code);
    setSupplierName(v.name);
    setSupplierAddress(resolvedAddress);
    setSupplierTaxId(v.gstNumber || v.panNumber || '');
    setContactPerson(v.contactPerson || '');
    setContactEmail(v.email || '');
    setContactPhone(v.phone || '');
    if (v.phone) {
      setContactCountryCode(detectCountryCode(v.phone, '+91'));
    }
    if ((v as any).category || (v as any).categoryName || (v as any).supplierType) {
      setSupplierType((v as any).category || (v as any).categoryName || (v as any).supplierType);
    }
    setVendorSearchQuery(`${code} — ${v.name}`);
    setIsVendorDropdownOpen(false);
  };

  const autoSelectVendorFromItem = useCallback((itm: ItemMaster) => {
    // If supplier was already manually chosen or filled by user, do NOT override
    if (isVendorManuallySetRef.current) return;

    const pId = itm.preferredSupplierId?.trim();
    const pName = itm.preferredSupplierName?.trim();
    if (!pId && !pName) return;

    const matchedVendor = vendors.find(
      (v) =>
        (pId && String(v.id) === String(pId)) ||
        (pName && v.name.trim().toLowerCase() === pName.toLowerCase())
    );

    if (matchedVendor) {
      handleSelectVendorOption(matchedVendor, false);
    } else if (pName) {
      setSelectedVendorId(pId || '');
      setSupplierCode(pId ? `SUP-${pId.slice(-5).toUpperCase()}` : 'SUP-00000');
      setSupplierName(pName);
      setVendorSearchQuery(pName);
      if (itm.productClass) {
        setSupplierType(itm.productClass);
      }
    }
  }, [vendors]);

  // ── Sync Vendor Search Input when Vendor is selected or in Edit mode ──
  useEffect(() => {
    if (selectedVendorId && vendors.length > 0) {
      const v = vendors.find((vendor) => vendor.id === selectedVendorId);
      if (v) {
        const code = (v as any).supplierCode || (v as any).code || `SUP-${v.id.slice(-5).toUpperCase()}`;
        setVendorSearchQuery(`${code} — ${v.name}`);
      }
    }
  }, [selectedVendorId, vendors]);

  // ── Load Contract, RFQ, or Vendor if passed in URL query params ──
  useEffect(() => {
    if (editId) return;

    if (queryVendorId && vendors.length > 0 && !selectedVendorId) {
      const v = vendors.find((item) => item.id === queryVendorId);
      if (v) {
        handleSelectVendorOption(v);
      }
    }

    if (queryContractId) {
      setContractNo(queryContractId);
      contractService.getContract(queryContractId)
        .then((resp) => {
          const ctr = resp?.contract;
          if (ctr) {
            if (ctr.contractNumber) setContractNo(ctr.contractNumber);
            if (ctr.rfqId) setRfqNo(ctr.rfqId);
            if (ctr.currency) setCurrency(ctr.currency);
            if (ctr.paymentTerms) setPaymentTerms(ctr.paymentTerms);
            if (ctr.vendor) {
              const v = ctr.vendor;
              setSelectedVendorId(v.id || ctr.vendorId || '');
              setSupplierName(v.name || '');
              const addr = v.address || v.location || v.registeredAddress || '';
              if (addr) setSupplierAddress(addr);
              if (v.email) setContactEmail(v.email);
              if (v.phone) {
                setContactPhone(v.phone);
                setContactCountryCode(detectCountryCode(v.phone, '+91'));
              }
              if (v.contactPerson) setContactPerson(v.contactPerson);
              if (v.gstNumber || v.panNumber) setSupplierTaxId(v.gstNumber || v.panNumber);
            }
            if (ctr.items && Array.isArray(ctr.items) && ctr.items.length > 0) {
              setItems(ctr.items.map((ci: any, idx: number) => ({
                id: String(idx + 1),
                itemCode: `ITEM-00${idx + 1}`,
                itemName: ci.itemName || `Item ${idx + 1}`,
                description: ci.description || '',
                showDescription: !!(ci.description || '').trim(),
                quantity: Number(ci.quantity) || 1,
                unit: ci.unit || 'pcs',
                unitPrice: Number(ci.unitPrice) || 0,
                taxPercent: Number(ci.tax) || ctr.taxPercentage || 0,
              })));
            }
          }
        })
        .catch(() => {});
    }

    if (queryRfqId) {
      setRfqNo(queryRfqId);
      apiRequest<any>(`/rfqs/${queryRfqId}`)
        .then((rfqResp) => {
          const rfq = rfqResp?.rfq || rfqResp;
          if (rfq) {
            if (rfq.currency) setCurrency(rfq.currency);
            if (rfq.paymentTerms) setPaymentTerms(rfq.paymentTerms);
            if ((rfq as any).itemClass) {
              setSelectedItemClass((rfq as any).itemClass);
              setIsItemClassFilterActive(true);
            }
            const awardedQuotation = rfq.quotations?.find((q: any) => q.status === 'ACCEPTED' || q.status === 'SHORTLISTED') || rfq.quotations?.[0];
            const awardedVendor = awardedQuotation?.vendor || rfq.vendors?.[0];
            if (awardedVendor) {
              setSelectedVendorId(awardedVendor.id || '');
              setSupplierName(awardedVendor.name || '');
              const addr = awardedVendor.address || awardedVendor.location || awardedVendor.registeredAddress || '';
              if (addr) setSupplierAddress(addr);
              if (awardedVendor.email) setContactEmail(awardedVendor.email);
              if (awardedVendor.phone) {
                setContactPhone(awardedVendor.phone);
                setContactCountryCode(detectCountryCode(awardedVendor.phone, '+91'));
              }
              if (awardedVendor.contactPerson) setContactPerson(awardedVendor.contactPerson);
              if (awardedVendor.gstNumber || awardedVendor.panNumber) setSupplierTaxId(awardedVendor.gstNumber || awardedVendor.panNumber);
            }
            if (rfq.lineItems && Array.isArray(rfq.lineItems) && rfq.lineItems.length > 0) {
              setItems(rfq.lineItems.map((ri: any, idx: number) => ({
                id: String(idx + 1),
                itemCode: `ITEM-00${idx + 1}`,
                itemName: ri.itemName || `Item ${idx + 1}`,
                description: ri.description || '',
                showDescription: !!(ri.description || '').trim(),
                quantity: Number(ri.quantity) || 1,
                unit: ri.unit || 'pcs',
                unitPrice: Number(ri.targetPrice) || 0,
                taxPercent: 0,
              })));
            }
          }
        })
        .catch(() => {});
    }
  }, [editId, queryContractId, queryRfqId, queryVendorId, vendors]);

  // ── Load Existing PO Data if editId is provided in URL ──
  useEffect(() => {
    if (!editId) return;
    const loadExisting = async () => {
      try {
        let existing: any = null;
        try {
          existing = await purchaseRequisitionService.getById(editId);
        } catch {}

        if (!existing) {
          try {
            existing = await purchaseRequisitionService.getByRfqId(editId);
          } catch {}
        }

        if (!existing) {
          try {
            existing = await purchaseOrderService.getById(editId);
          } catch {}
        }

        if (existing) {
          const loadedPoNum = existing.poNumber || (existing as any).po_number;
          if (loadedPoNum) {
            setPoNumber(loadedPoNum);
          } else if (typeof editId === 'string' && editId.startsWith('PO-')) {
            setPoNumber(editId);
          }

          if (existing.poDate) {
            setPoDate(String(existing.poDate).slice(0, 10));
          } else if (existing.createdAt) {
            setPoDate(String(existing.createdAt).slice(0, 10));
          }

          if ((existing as any).revisionNo !== undefined && (existing as any).revisionNo !== null) {
            setRevisionNo(String((existing as any).revisionNo));
          }
          if ((existing as any).budgetLineId) {
            setSelectedBudgetLineId((existing as any).budgetLineId);
          }
          if (existing.companyName) setCompanyName(existing.companyName);
          if (existing.companyAddress) setCompanyAddress(existing.companyAddress);
          if (existing.companyWebsite) setCompanyWebsite(existing.companyWebsite);
          if (existing.companyPhone) setCompanyPhone(existing.companyPhone);
          if (existing.companyEmail) setCompanyEmail(existing.companyEmail);

          if (existing.status) {
            const rawStatus = String(existing.status).toUpperCase();
            if (rawStatus === 'APPROVED' || rawStatus === 'PO_ISSUED' || rawStatus === 'COMPLETED' || rawStatus === 'SENT_TO_VENDOR' || rawStatus === 'INVOICED') {
              setStatus('Approved');
            } else if (rawStatus === 'PENDING_APPROVAL' || rawStatus === 'PENDING') {
              setStatus('Pending Approval');
            } else if (rawStatus === 'RETURNED') {
              setStatus('Returned');
            } else if (rawStatus === 'REJECTED') {
              setStatus('Rejected');
            } else {
              setStatus('Draft');
            }
          }

          if ((existing as any).supplierType) setSupplierType((existing as any).supplierType);
          if ((existing as any).supplierCode) setSupplierCode((existing as any).supplierCode);
          if ((existing as any).selectedVendorId || (existing as any).vendorId) {
            setSelectedVendorId((existing as any).selectedVendorId || (existing as any).vendorId);
          }
          if (existing.vendorName || existing.vendor?.name) setSupplierName(existing.vendorName || existing.vendor?.name);
          if (existing.vendorAddress || existing.vendor?.address) setSupplierAddress(existing.vendorAddress || existing.vendor?.address);
          if (existing.vendorContactPerson || existing.vendor?.contactPerson) setContactPerson(existing.vendorContactPerson || existing.vendor?.contactPerson);
          if (existing.vendorPhone || existing.vendor?.phone) {
            const p = existing.vendorPhone || existing.vendor?.phone;
            setContactPhone(p);
            setContactCountryCode(detectCountryCode(p, '+91'));
          }
          if (existing.vendorEmail || existing.vendor?.email) setContactEmail(existing.vendorEmail || existing.vendor?.email);
          if (existing.vendorGstVat || existing.vendor?.gstNumber || existing.vendor?.panNumber) {
            setSupplierTaxId(existing.vendorGstVat || existing.vendor?.gstNumber || existing.vendor?.panNumber);
          }

          if (existing.currency) setCurrency(existing.currency);
          setPaymentTerms(existing.paymentTerms || 'Net 30');

          if ((existing as any).paymentPlanId) setSelectedPaymentPlanId((existing as any).paymentPlanId);
          if ((existing as any).paymentPlanSnapshot) {
            const snap = (existing as any).paymentPlanSnapshot;
            if (Array.isArray(snap) && snap.length > 0) {
              setPaymentPlanSnapshot(snap);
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

          if (existing.deliveryDate) {
            setDeliveryDate(String(existing.deliveryDate).slice(0, 10));
          } else {
            const baseD = existing.poDate || existing.createdAt || new Date();
            setDeliveryDate(new Date(new Date(baseD).getTime() + 14 * 86400000).toISOString().slice(0, 10));
          }

          setShippingTerms(existing.shippingTerms || 'FOB Destination');
          if (existing.shippingCharges !== undefined) setShippingCharges(existing.shippingCharges);
          if (existing.otherCharges !== undefined) setOtherCharges(existing.otherCharges);
          if (existing.internalNotes) setInternalNotes(existing.internalNotes);
          if (existing.specialInstructions) setSpecialInstructions(existing.specialInstructions);
          if (Array.isArray((existing as any).flexiFields)) {
            setFlexiFields(normalizeFlexiFieldList((existing as any).flexiFields));
          }

          if (existing.shipToCompany) setShipToCompany(existing.shipToCompany);
          if (existing.shipToWarehouse) {
            setShipToWarehouse(existing.shipToWarehouse);
            const matched = warehouses.find(w => `${w.code} — ${w.name}` === existing.shipToWarehouse || w.name === existing.shipToWarehouse);
            if (matched) {
              setSelectedWarehouseId(matched.id);
            } else {
              setSelectedWarehouseId('__custom__');
            }
          }
          if (existing.shipToAddress) setShipToAddress(existing.shipToAddress);
          if (existing.shipToContact) setShipToContact(existing.shipToContact);
          if (existing.shipToPhone) {
            setShipToPhone(existing.shipToPhone);
            setShipToCountryCode(detectCountryCode(existing.shipToPhone, '+91'));
          }

          const isInternalDummyRfq = Boolean(
            !existing.rfqId ||
            (existing as any).isStandalone ||
            existing.rfqId.startsWith('rfq-direct') ||
            existing.rfqId.startsWith('direct') ||
            existing.rfqId.includes('direct') ||
            /^[0-9a-fA-F]{24}$/.test(existing.rfqId)
          );
          const userRfq = (existing as any).sourceReferences?.rfqNo || (existing as any).rfqNo;
          if (userRfq) {
            setRfqNo(userRfq);
          } else if (!isInternalDummyRfq) {
            setRfqNo(existing.rfqId);
          } else {
            setRfqNo('');
          }

          if ((existing as any).sourceReferences) {
            const sr = (existing as any).sourceReferences;
            if (sr.prNo) setPrNo(sr.prNo);
            if (sr.contractNo) setContractNo(sr.contractNo);
            if (sr.rfqNo && !sr.rfqNo.includes('direct') && !/^[0-9a-fA-F]{24}$/.test(sr.rfqNo)) setRfqNo(sr.rfqNo);
            if (sr.tenderNo) setTenderNo(sr.tenderNo);
            if (sr.supplierQuotationNo) setSupplierQuotationNo(sr.supplierQuotationNo);
            if (sr.quotationDate) setQuotationDate(sr.quotationDate);
            if (sr.blanketOrderNo) setBlanketOrderNo(sr.blanketOrderNo);
            if (sr.frameworkAgreement) setFrameworkAgreement(sr.frameworkAgreement);
          }

          // Tax configuration
          if (existing.taxTotal && Number(existing.taxTotal) > 0) {
            setTaxMode('TOTAL_AMOUNT');
            const sub = Number(existing.subtotal || existing.grandTotal || 0);
            if (sub > 0) {
              setTotalTaxRate(Math.round((Number(existing.taxTotal) / sub) * 100));
            }
          } else if (existing.items && existing.items.some((it: any) => Number(it.taxPercent) > 0)) {
            setTaxMode('LINE_ITEM');
          }

          // Items loading with automatic fallback reconstruction
          if (existing.items && existing.items.length > 0) {
            setItems(existing.items.map((item: any, idx: number) => {
              const itemName = item.itemName || item.name || '';
              const description = item.description || '';
              return {
                id: String(idx + 1),
                itemCode: item.itemCode || `ITEM-00${idx + 1}`,
                itemName,
                description,
                showDescription: !!description.trim(),
                quantity: item.quantity || 1,
                unit: item.unit || 'pcs',
                unitPrice: Number(item.unitPrice || 0),
                taxPercent: Number(item.taxPercent || 0),
              };
            }));
          } else {
            const fallbackAmount = Number(existing.grandTotal || existing.subtotal || existing.totalAmount || 0);
            if (fallbackAmount > 0) {
              setItems([{
                id: '1',
                itemCode: 'ITEM-001',
                itemName: loadedPoNum ? `Order Items (${loadedPoNum})` : 'Order Items',
                description: existing.vendorName ? `Supplied by ${existing.vendorName}` : 'Procurement Goods & Services',
                showDescription: false,
                quantity: 1,
                unit: 'pcs',
                unitPrice: fallbackAmount,
                taxPercent: 0,
              }]);
            }
          }

          // Vendor details fallback from loaded vendors list
          const vId = (existing as any).selectedVendorId || (existing as any).vendorId;
          const vName = existing.vendorName;
          const matchedVendor = vendors.find(v => (vId && v.id === vId) || (vName && v.name === vName));
          if (matchedVendor) {
            if (!existing.vendorAddress) setSupplierAddress(matchedVendor.address || (matchedVendor as any).location || '');
            if (!existing.vendorPhone && matchedVendor.phone) {
              setContactPhone(matchedVendor.phone);
              setContactCountryCode(detectCountryCode(matchedVendor.phone, '+91'));
            }
            if (!existing.vendorEmail && matchedVendor.email) setContactEmail(matchedVendor.email);
            if (!existing.vendorContactPerson && matchedVendor.contactPerson) setContactPerson(matchedVendor.contactPerson);
            if (!existing.vendorGstVat && ((matchedVendor as any).gstNumber || (matchedVendor as any).panNumber)) {
              setSupplierTaxId((matchedVendor as any).gstNumber || (matchedVendor as any).panNumber);
            }
            if (!(existing as any).supplierCode && (matchedVendor as any).supplierCode) {
              setSupplierCode((matchedVendor as any).supplierCode);
            }
          }
        }
      } catch (err) {
        console.error('Failed to load existing PO:', err);
      }
    };
    loadExisting();
  }, [editId, vendors]);

  // ── Sync Vendor and Category when Vendors load or Edit mode ──
  useEffect(() => {
    if (vendors.length === 0) return;
    if (selectedVendorId) {
      const matchedVendor = vendors.find((v) => v.id === selectedVendorId);
      if (matchedVendor) {
        const cat = (matchedVendor as any).category || (matchedVendor as any).categoryName || (matchedVendor as any).supplierType || '';
        if (!supplierType && cat) setSupplierType(cat);
        const code = matchedVendor.supplierCode || (matchedVendor as any).code || `SUP-${matchedVendor.id.slice(-5).toUpperCase()}`;
        if (!supplierCode) setSupplierCode(code);
        if (!supplierAddress) {
          const addr = matchedVendor.address || (matchedVendor as any).location || (matchedVendor as any).registeredAddress || '';
          if (addr) setSupplierAddress(addr);
        }
      }
    } else if (supplierName) {
      const matchedVendor = vendors.find(
        (v) => v.name.toLowerCase().trim() === supplierName.toLowerCase().trim() || (contactEmail && v.email === contactEmail)
      );
      if (matchedVendor) {
        setSelectedVendorId(matchedVendor.id);
        const cat = (matchedVendor as any).category || (matchedVendor as any).categoryName || (matchedVendor as any).supplierType || '';
        if (!supplierType && cat) setSupplierType(cat);
        const code = matchedVendor.supplierCode || (matchedVendor as any).code || `SUP-${matchedVendor.id.slice(-5).toUpperCase()}`;
        if (!supplierCode) setSupplierCode(code);
        if (!supplierAddress) {
          const addr = matchedVendor.address || (matchedVendor as any).location || (matchedVendor as any).registeredAddress || '';
          if (addr) setSupplierAddress(addr);
        }
      }
    }
  }, [vendors, selectedVendorId, supplierName, contactEmail, supplierType, supplierCode, supplierAddress]);

  // ── Vendor Select Handler ──
  const handleVendorSelect = (id: string) => {
    setSelectedVendorId(id);
    const v = vendors.find((vendor) => vendor.id === id);
    if (v) {
      const code = v.supplierCode || (v as any).code || `SUP-${v.id.slice(-5).toUpperCase()}`;
      setSupplierCode(code);
      setSupplierName(v.name);
      setSupplierAddress(v.address || (v as any).location || (v as any).registeredAddress || '');
      setSupplierTaxId(v.gstNumber || v.panNumber || '');
      setContactPerson(v.contactPerson || '');
      setContactEmail(v.email);
      setContactPhone(v.phone || '');
    }
  };

  // ── Items Handlers ──
  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        itemCode: `ITEM-00${prev.length + 1}`,
        itemName: '',
        description: '',
        quantity: 1,
        unit: 'pcs',
        unitPrice: 0,
        taxPercent: 0,
      },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const handleSelectInventoryItem = (id: string, itm: ItemMaster) => {
    setItems((prev) =>
      prev.map((i) => {
        if (i.id !== id) return i;
        const updated: POItem = {
          ...i,
          itemCode: itm.itemCode,
          itemName: itm.itemName,
          description: itm.description || i.description || '',
          preferredSupplierId: itm.preferredSupplierId || undefined,
          preferredSupplierName: itm.preferredSupplierName || undefined,
          itemClass: itm.productClass || i.itemClass || '',
        };
        if (itm.standardPrice !== undefined) {
          const itemCurrency = itm.currency || companyDefaultCurrency || 'AED';
          const poCurrency = currency || companyDefaultCurrency || 'USD';
          if (itemCurrency && poCurrency && itemCurrency.toUpperCase() !== poCurrency.toUpperCase()) {
            const converted = convert(Number(itm.standardPrice), itemCurrency, poCurrency, { documentType: 'PO', documentId: editId || undefined });
            updated.unitPrice = Math.round(converted * 100) / 100;
          } else {
            updated.unitPrice = itm.standardPrice;
          }
        }
        if (itm.uom) updated.unit = itm.uom;
        return updated;
      })
    );

    // Auto-select preferred supplier above if user hasn't manually chosen/filled one
    autoSelectVendorFromItem(itm);
  };

  const handleItemChange = (id: string, field: keyof POItem, value: any) => {
    setItems((prev) =>
      prev.map((i) => {
        if (i.id !== id) return i;
        const updated = { ...i, [field]: value };
        if (field === 'itemCode' && value.trim()) {
          const matched = inventoryItems.find((itm) => itm.itemCode?.toLowerCase() === value.trim().toLowerCase());
          if (matched) {
            updated.itemName = matched.itemName;
            updated.description = matched.description || '';
            updated.preferredSupplierId = matched.preferredSupplierId || undefined;
            updated.preferredSupplierName = matched.preferredSupplierName || undefined;
            updated.itemClass = matched.productClass || updated.itemClass || '';
            if (matched.standardPrice !== undefined) {
              const itemCurrency = matched.currency || companyDefaultCurrency || 'AED';
              const poCurrency = currency || companyDefaultCurrency || 'USD';
              if (itemCurrency && poCurrency && itemCurrency.toUpperCase() !== poCurrency.toUpperCase()) {
                const converted = convert(Number(matched.standardPrice), itemCurrency, poCurrency, { documentType: 'PO', documentId: editId || undefined });
                updated.unitPrice = Math.round(converted * 100) / 100;
              } else {
                updated.unitPrice = matched.standardPrice;
              }
            }
            if (matched.uom) updated.unit = matched.uom;
            autoSelectVendorFromItem(matched);
          }
        } else if (field === 'itemName' && value.trim()) {
          const matched = inventoryItems.find((itm) => itm.itemName?.toLowerCase() === value.trim().toLowerCase());
          if (matched) {
            updated.itemCode = matched.itemCode;
            updated.description = matched.description || '';
            updated.preferredSupplierId = matched.preferredSupplierId || undefined;
            updated.preferredSupplierName = matched.preferredSupplierName || undefined;
            updated.itemClass = matched.productClass || updated.itemClass || '';
            if (matched.standardPrice !== undefined) {
              const itemCurrency = matched.currency || companyDefaultCurrency || 'AED';
              const poCurrency = currency || companyDefaultCurrency || 'USD';
              if (itemCurrency && poCurrency && itemCurrency.toUpperCase() !== poCurrency.toUpperCase()) {
                const converted = convert(Number(matched.standardPrice), itemCurrency, poCurrency, { documentType: 'PO', documentId: editId || undefined });
                updated.unitPrice = Math.round(converted * 100) / 100;
              } else {
                updated.unitPrice = matched.standardPrice;
              }
            }
            if (matched.uom) updated.unit = matched.uom;
            autoSelectVendorFromItem(matched);
          }
        }
        return updated;
      })
    );
  };

  // ── Auto-select vendor from items' preferred supplier if not manually set ──
  useEffect(() => {
    if (isVendorManuallySetRef.current || supplierName.trim()) return;
    if (vendors.length === 0) return;

    const itemWithPref = items.find((i) => i.preferredSupplierName?.trim() || i.preferredSupplierId?.trim());
    if (!itemWithPref) return;

    const pName = itemWithPref.preferredSupplierName?.trim();
    const pId = itemWithPref.preferredSupplierId?.trim();
    if (!pName && !pId) return;

    const matchedVendor = vendors.find(
      (v) =>
        (pId && String(v.id) === String(pId)) ||
        (pName && v.name.trim().toLowerCase() === pName.toLowerCase())
    );

    if (matchedVendor) {
      handleSelectVendorOption(matchedVendor, false);
    } else if (pName) {
      setSelectedVendorId(pId || '');
      setSupplierCode(pId ? `SUP-${pId.slice(-5).toUpperCase()}` : 'SUP-00000');
      setSupplierName(pName);
      setVendorSearchQuery(pName);
      if (itemWithPref.itemClass) {
        setSupplierType(itemWithPref.itemClass);
      }
    }
  }, [items, vendors, supplierName]);

  const handleCurrencyChange = (newCurrency: string) => {
    if (!newCurrency || newCurrency === currency) return;
    userChangedCurrencyRef.current = true;
    const prevCurrency = currency || companyDefaultCurrency || 'KES';
    setCurrency(newCurrency);

    setItems((prevItems) =>
      prevItems.map((item) => {
        const origPrice = Number(item.unitPrice) || 0;
        const convertedPrice = origPrice > 0
          ? Math.round(convert(origPrice, prevCurrency, newCurrency, { documentType: 'PO', documentId: editId || undefined }) * 100) / 100
          : origPrice;
        return {
          ...item,
          unitPrice: convertedPrice,
        };
      })
    );
  };

  // ── Financial Calculations ──
  const subtotal = useMemo(
    () => items.reduce((acc, i) => acc + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0), 0),
    [items]
  );

  const taxTotal = useMemo(() => {
    if (taxMode === 'LINE_ITEM') {
      const total = items.reduce((acc, i) => {
        const lineSub = (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0);
        return acc + (lineSub * (Number(i.taxPercent) || 0)) / 100;
      }, 0);
      return Math.round(total * 100) / 100;
    }
    if (taxMode === 'TOTAL_AMOUNT') {
      return Math.round(((subtotal * (Number(totalTaxRate) || 0)) / 100) * 100) / 100;
    }
    return 0;
  }, [items, taxMode, totalTaxRate, subtotal]);

  const grandTotal = useMemo(
    () => Math.round((subtotal + taxTotal) * 100) / 100,
    [subtotal, taxTotal]
  );

  const handleSelectTaxMode = (newMode: 'NONE' | 'LINE_ITEM' | 'TOTAL_AMOUNT') => {
    setTaxMode(newMode);
    setTaxMenuOpen(false);
    if (newMode === 'LINE_ITEM') {
      const hasAnyTax = items.some((i) => (Number(i.taxPercent) || 0) > 0);
      if (!hasAnyTax) {
        setItems(prev => prev.map(i => ({ ...i, taxPercent: 5 })));
      }
    } else if (newMode === 'TOTAL_AMOUNT') {
      if (totalTaxRate === 0) setTotalTaxRate(5);
    }
  };


  // ── Submit / Save Draft Handler ──
  const handleSubmit = async (targetStatus: 'Draft' | 'Pending Approval') => {
    // Hard guard: prevent duplicate submissions from double-click or fast re-renders
    if (submittingRef.current) return;

    if (!supplierName.trim()) {
      setMsg({ text: 'Please select or enter Supplier Name.', type: 'error' });
      return;
    }
    if (!selectedVendorId) {
      setMsg({ text: 'Please select a Vendor from the Database Master dropdown. Vendor ID is required to create a Purchase Order.', type: 'error' });
      return;
    }
    if (items.some((i) => !i.itemName.trim())) {
      setMsg({ text: 'Please fill in Item Name for all row items.', type: 'error' });
      return;
    }
    if (items.some((i) => Number(i.unitPrice) <= 0)) {
      setMsg({ text: 'Please enter a valid Unit Price (greater than 0) for all items.', type: 'error' });
      return;
    }

    if (contactEmail && !isValidEmail(contactEmail)) {
      setContactEmailError('Please enter a valid email address (e.g. name@supplier.com)');
      setMsg({ text: 'Please enter a valid Contact Email address (e.g. name@supplier.com).', type: 'error' });
      return;
    }
    if (contactPhone && !isValidPhone(contactPhone)) {
      setContactPhoneError('Please enter a valid phone number (7 to 15 digits)');
      setMsg({ text: 'Please enter a valid Contact Phone number (7 to 15 digits).', type: 'error' });
      return;
    }
    if (shipToPhone && !isValidPhone(shipToPhone)) {
      setShipToPhoneError('Please enter a valid phone number (7 to 15 digits)');
      setMsg({ text: 'Please enter a valid Receiving Contact Phone number (7 to 15 digits).', type: 'error' });
      return;
    }
    if (targetStatus === 'Pending Approval') {
      const flexiErr = validateDataEntryFlexiFields(flexiFields);
      if (flexiErr) {
        setMsg({ text: flexiErr, type: 'error' });
        return;
      }
    }

    // ── Live Budget Availability Gatekeeper ──
    if (selectedBudgetLineId && targetStatus === 'Pending Approval') {
      try {
        const val = await budgetApi.checkAvailability({
          budgetLineId: selectedBudgetLineId,
          amount: grandTotal,
          currency,
          documentType: 'PO',
        });
        if (!val.allowed) {
          setBudgetValidation(val);
          setShowBudgetExceededModal(true);
          return;
        }
      } catch (err: any) {
        console.warn('Budget availability pre-check error:', err);
      }
    }

    submittingRef.current = true;
    setSubmittingAction(targetStatus === 'Draft' ? 'draft' : 'submit');
    setOverlayMode(targetStatus === 'Draft' ? 'draft' : 'approval');
    setShowSendingOverlay(true);
    setMsg(null);

    const statusPayload = targetStatus === 'Pending Approval' ? 'PENDING_APPROVAL' : 'DRAFT';

    try {
      // ── Build standalone PO payload (used for both Draft and Submit for Approval) ──
      const standalonePayload = {
        vendorId: selectedVendorId || undefined,
        vendorName: supplierName,
        poNumber: poNumber,
        poDate: poDate,
        totalAmount: grandTotal,
        budgetLineId: selectedBudgetLineId || undefined,
        notes: internalNotes,
        paymentTerms,
        paymentPlanId: selectedPaymentPlanId || undefined,
        paymentPlanSnapshot: paymentPlanSnapshot || (selectedCustomPlan ? selectedCustomPlan.milestones : undefined),
        deliveryDate,
        currency,
        status: statusPayload,
        requisitionIds: sourceRequisitionIds.length > 0 ? sourceRequisitionIds : undefined,
        supplierType: supplierType || selectedItemClass,
        itemClass: selectedItemClass || supplierType || undefined,
        supplierCode,
        supplierAddress,
        supplierTaxId,
        contactPerson,
        contactEmail,
        contactPhone,
        subtotal,
        taxTotal,
        shippingCharges: Number(shippingCharges) || 0,
        otherCharges: Number(otherCharges) || 0,
        grandTotal,
        internalNotes,
        specialInstructions,
        vendorFulfillmentAllowed,
        flexiFields: flexiFields.length > 0 ? flexiFields : undefined,
        items: items.map((i) => {
          const qty = Number(i.quantity) || 1;
          const price = Number(i.unitPrice) || 0;
          const tax = Number(i.taxPercent) || 0;
          return {
            itemCode: i.itemCode,
            itemName: i.itemName,
            description: i.description,
            quantity: qty,
            unit: i.unit,
            unitPrice: price,
            taxPercent: tax,
            totalPrice: qty * price * (1 + tax / 100),
            itemClass: (i as any).itemClass || selectedItemClass || undefined,
          };
        }),
        companyName: companyName || brandingCompanyName || 'Organization',
        companyAddress: companyAddress || ([profile?.companyAddress, profile?.companyCity, profile?.companyState, profile?.companyCountry].filter(Boolean).join(', ')) || '',
        companyWebsite: companyWebsite || '',
        companyPhone: companyPhone || brandingPhone || '',
        companyEmail: companyEmail || brandingEmail || '',
        sourceReferences: {
          prNo,
          contractNo,
          rfqNo,
          tenderNo,
          supplierQuotationNo,
          quotationDate,
          blanketOrderNo,
          frameworkAgreement,
        },
      };

      // Create or update in the PO and PR tables and initiate approval in a single unified backend transaction
      const createdPO = await purchaseOrderService.createStandalonePO(standalonePayload);
      const finalPoNumber = createdPO?.poNumber || poNumber;

      // 🔔 Instant sync notification across open tabs and windows
      window.dispatchEvent(new CustomEvent('heliflow:po-created', { detail: { poNumber: finalPoNumber, status: statusPayload } }));
      window.dispatchEvent(new CustomEvent('heliflow:approval-updated'));
      try {
        const bc = new BroadcastChannel('heliflow_sync');
        bc.postMessage({ type: 'PO_CREATED', poNumber: finalPoNumber, status: statusPayload, timestamp: Date.now() });
        bc.close();
      } catch {}

      setMsg({
        text: targetStatus === 'Draft'
          ? `Purchase Order ${finalPoNumber} saved successfully as Draft!`
          : `Purchase Order ${finalPoNumber} submitted successfully for approval!`,
        type: 'success',
      });
      setTimeout(() => {
        setShowSendingOverlay(false);
        // Redirect to PO Creation & Orders list page
        navigate('/procurement/purchase-orders');
      }, 350);
    } catch (err) {
      setShowSendingOverlay(false);
      setMsg({
        text: err instanceof Error ? err.message : 'Failed to save Purchase Order',
        type: 'error',
      });
    } finally {
      submittingRef.current = false; // Always reset so button works again
      setSubmittingAction(null);
    }
  };

  // ── Download PDF Handler ──
  const handleDownloadPdf = () => {
    const compAddress = companyAddress || (profile?.companyAddress
      ? [profile.companyAddress, profile.companyCity, profile.companyState, profile.companyCountry].filter(Boolean).join(', ')
      : '');

    const poData = {
      poNumber,
      revisionNo,
      orderDate: poDate,
      companyName: companyName || brandingCompanyName || 'Company',
      companyAddress: compAddress,
      companyPhone: companyPhone || brandingPhone || '',
      companyEmail: companyEmail || brandingEmail || '',
      companyWebsite: companyWebsite || '',
      vendorName: supplierName || 'Supplier',
      supplierCode: supplierCode || undefined,
      supplierType: supplierType || undefined,
      vendorContactPerson: contactPerson || undefined,
      vendorAddress: supplierAddress || undefined,
      vendorPhone: contactPhone || undefined,
      vendorEmail: contactEmail || undefined,
      vendorGstVat: supplierTaxId || undefined,
      shipToCompany: shipToCompany || brandingCompanyName || 'Company Warehouse',
      shipToWarehouse: shipToWarehouse || 'Central Warehouse',
      shipToAddress: shipToAddress || 'Central Depot',
      shipToContact: shipToContact || 'Warehouse Manager',
      shipToPhone: shipToPhone || brandingPhone || '',
      requisitioner: 'Procurement Officer',
      shipVia: 'Surface',
      fob: 'Destination',
      paymentTerms,
      expectedDelivery: deliveryDate,
      shippingTerms,
      items: items.map((i) => {
        const qty = Number(i.quantity) || 1;
        const price = Number(i.unitPrice) || 0;
        const tax = Number(i.taxPercent) || 0;
        return {
          itemCode: i.itemCode,
          name: i.itemName,
          description: i.description,
          quantity: qty,
          unit: i.unit,
          unitPrice: price,
          taxPercent: tax,
          total: qty * price,
        };
      }),
      subtotal,
      taxTotal,
      shippingCharges,
      otherCharges,
      grandTotal,
      internalNotes,
      specialInstructions,
    };

    downloadPurchaseOrderAsPdf(poData, formatAmount, currency);
  };

  return (
    <div className="cpo-page">
      {msg && (
        <MessageStrip type={msg.type} onClose={() => setMsg(null)}>
          {msg.text}
        </MessageStrip>
      )}

      {/* Top Header */}
      <div className="cpo-header">
        <div className="cpo-header__left">
          <button className="cpo-back-btn" onClick={() => navigate(-1)} title="Back" aria-label="Back">
            <ArrowLeft size={18} />
          </button>
          <div className="cpo-header__title-wrap">
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <h1>
                {editId
                  ? `Purchase Order ${poNumber ? (poNumber.startsWith('PO') ? poNumber : `#${poNumber}`) : (editId.startsWith('PO-') ? editId : '')}`
                  : 'Create Direct Purchase Order'}
              </h1>
              {status === 'Approved' && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 10px', background: 'rgba(16, 126, 62, 0.15)', color: '#107e3e', border: '1px solid rgba(16, 126, 62, 0.3)', borderRadius: 16, fontSize: 13, fontWeight: 700, marginLeft: 10 }}>
                  <CheckCircle2 size={13} /> Approved
                </span>
              )}
              {status === 'Pending Approval' && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 10px', background: 'rgba(217, 119, 6, 0.15)', color: '#d97706', border: '1px solid rgba(217, 119, 6, 0.3)', borderRadius: 16, fontSize: 13, fontWeight: 700, marginLeft: 10 }}>
                  Pending Approval
                </span>
              )}
              {(status === 'Returned' || status === 'RE_REVIEW') && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 10px', background: 'rgba(217, 119, 6, 0.15)', color: '#d97706', border: '1px solid rgba(217, 119, 6, 0.3)', borderRadius: 16, fontSize: 13, fontWeight: 700, marginLeft: 10 }}>
                  <RotateCcw size={13} /> Returned for Re-Review
                </span>
              )}
            </div>
            <p>{isReadOnly ? 'Viewing purchase order details (Read-only mode)' : 'Generate individual PO, link vendor master, and submit for approval'}</p>
          </div>
        </div>
        <div className="cpo-header__actions">
          <button className="cpo-btn cpo-btn--secondary" onClick={handleDownloadPdf}>
            <Download size={15} /> Download PDF
          </button>
        </div>
      </div>

      {/* Form Content */}
      <div className="cpo-body">
        {/* ── Section 01: Identification ── */}
        <div className="cpo-section">
          <div className="cpo-section__header">
            <span className="cpo-section__num">01</span>
            <span className="cpo-section__title">Identification</span>
            <span className="cpo-section__hint">System-generated references</span>
          </div>
          <div className="cpo-grid cpo-grid--3">
            <div className="cpo-field">
              <label>PURCHASE ORDER NO.</label>
              <span className="cpo-field__sub">Auto-generated from sequence settings</span>
              <input
                type="text"
                value={poNumberLoading ? '' : (poNumber || (editId && editId.startsWith('PO-') ? editId : ''))}
                onChange={(e) => setPoNumber(e.target.value)}
                placeholder={poNumberLoading ? 'Loading PO...' : 'PO-00000'}
                disabled={isReadOnly || poNumberLoading}
                style={poNumberLoading ? { opacity: 0.5 } : undefined}
              />
            </div>
            <div className="cpo-field">
              <label>REVISION NO.</label>
              <span className="cpo-field__sub">PO revision / version</span>
              <input
                type="text"
                value={revisionNo}
                onChange={(e) => setRevisionNo(e.target.value)}
                placeholder="0"
                disabled={isReadOnly}
              />
            </div>
            <div className="cpo-field">
              <label>PO DATE</label>
              <span className="cpo-field__sub">Date of issue</span>
              <input type="date" value={poDate ? String(poDate).slice(0, 10) : ''} onChange={(e) => setPoDate(e.target.value)} disabled={isReadOnly} />
            </div>
          </div>

          <div className="cpo-grid cpo-grid--1" style={{ marginTop: 14 }}>
            <div className="cpo-field">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
                  <Wallet size={14} className="text-primary" /> BUDGET ALLOCATION LINE & COST CENTER
                </label>
                {selectedBudgetLine && (
                  <BudgetIndicatorBadge
                    lineCode={selectedBudgetLine.lineCode}
                    availableAmount={selectedBudgetLine.availableAmount}
                    currency={selectedBudgetLine.budgetCurrency || currency}
                    requestedAmount={grandTotal}
                  />
                )}
              </div>
              <span className="cpo-field__sub">Link this Purchase Order to an active organizational budget line for real-time spend tracking and gatekeeping</span>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <select
                  value={selectedBudgetLineId}
                  onChange={(e) => setSelectedBudgetLineId(e.target.value)}
                  className="cpo-select"
                  style={{ flex: 1 }}
                  disabled={isReadOnly}
                >
                  <option value="">-- No Budget Line Assigned (Unallocated) --</option>
                  {budgetLines.map((line) => (
                    <option key={line.id} value={line.id}>
                      [{line.budgetCode || 'BUDGET'}] {line.lineCode}: {line.lineName} — Available: {Number(line.availableAmount || 0).toLocaleString()} {line.budgetCurrency || companyDefaultCurrency || 'KES'}
                      {line.costCenterName ? ` (${line.costCenterName})` : ''}
                    </option>
                  ))}
                </select>
                {!isReadOnly && budgetLines.length === 0 && !budgetLoading && (
                  <button
                    type="button"
                    onClick={() => navigate('/procurement/budgets')}
                    className="cpo-btn cpo-btn--secondary"
                    style={{ whiteSpace: 'nowrap', fontSize: 12, padding: '7px 12px' }}
                    title="No active budgets exist yet. Click to configure organizational budgets."
                  >
                    + Create Budget
                  </button>
                )}
              </div>
              {budgetLines.length === 0 && !budgetLoading && (
                <p style={{ fontSize: 12, color: 'var(--muted-foreground, #64748b)', marginTop: 4 }}>
                  💡 No active budgets currently configured. You can create a budget in <strong>Procurement → Budget Management</strong> to enable automated spend limits.
                </p>
              )}
            </div>
          </div>
        </div>


        {/* ── Section 02: Source References ── */}
        <div className="cpo-section">
          <div className="cpo-section__header">
            <span className="cpo-section__num">02</span>
            <span className="cpo-section__title">Source References</span>
            <div className="cpo-section__hint-group">
              <span className="cpo-optional-pill">OPTIONAL</span>
              <span className="cpo-section__hint">Links to upstream procurement documents</span>
            </div>
          </div>
          <div className="cpo-grid cpo-grid--4">
            <div className="cpo-field">
              <label>PURCHASE REQUISITION NO.</label>
              <span className="cpo-field__sub">Source PR</span>
              <input type="text" value={prNo} onChange={(e) => setPrNo(e.target.value)} placeholder="PR-00000" disabled={isReadOnly} />
            </div>
            <div className="cpo-field">
              <label>CONTRACT NO.</label>
              <span className="cpo-field__sub">Linked contract</span>
              <input type="text" value={contractNo} onChange={(e) => setContractNo(e.target.value)} placeholder="CT-00000" disabled={isReadOnly} />
            </div>
            <div className="cpo-field">
              <label>RFQ NO.</label>
              <span className="cpo-field__sub">Reference RFQ</span>
              <input type="text" value={rfqNo} onChange={(e) => setRfqNo(e.target.value)} placeholder="RFQ-00000" disabled={isReadOnly} />
            </div>
            <div className="cpo-field">
              <label>TENDER NO.</label>
              <span className="cpo-field__sub">Tender reference</span>
              <input type="text" value={tenderNo} onChange={(e) => setTenderNo(e.target.value)} placeholder="TND-00000" disabled={isReadOnly} />
            </div>
          </div>

          <div className="cpo-grid cpo-grid--4" style={{ marginTop: 12 }}>
            <div className="cpo-field">
              <label>SUPPLIER QUOTATION NO.</label>
              <span className="cpo-field__sub">Vendor quotation ref</span>
              <input type="text" value={supplierQuotationNo} onChange={(e) => setSupplierQuotationNo(e.target.value)} placeholder="SQ-00000" disabled={isReadOnly} />
            </div>
            <div className="cpo-field">
              <label>QUOTATION DATE</label>
              <span className="cpo-field__sub">Date of quotation</span>
              <input type="date" value={quotationDate ? String(quotationDate).slice(0, 10) : ''} onChange={(e) => setQuotationDate(e.target.value)} disabled={isReadOnly} />
            </div>
            <div className="cpo-field">
              <label>BLANKET ORDER NO.</label>
              <span className="cpo-field__sub">Blanket order ref</span>
              <input type="text" value={blanketOrderNo} onChange={(e) => setBlanketOrderNo(e.target.value)} placeholder="BO-00000" disabled={isReadOnly} />
            </div>
            <div className="cpo-field">
              <label>FRAMEWORK AGREEMENT</label>
              <span className="cpo-field__sub">Agreement reference</span>
              <input type="text" value={frameworkAgreement} onChange={(e) => setFrameworkAgreement(e.target.value)} placeholder="FA-00000" disabled={isReadOnly} />
            </div>
          </div>
        </div>

        {/* ── Section 02B: Company Information (Buyer Organization) ── */}
        <div className="cpo-section">
          <div className="cpo-section__header">
            <span className="cpo-section__num">02B</span>
            <span className="cpo-section__title">Company Information (Buyer Organization)</span>
            <span className="cpo-section__hint">Auto-populated from Company Settings & Branding</span>
          </div>

          <div className="cpo-grid cpo-grid--4">
            <div className="cpo-field cpo-field--span-2">
              <label>COMPANY NAME</label>
              <input
                type="text"
                value={companyName}
                disabled={isReadOnly}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Acme Corp"
              />
            </div>
            <div className="cpo-field cpo-field--span-2">
              <label>COMPANY WEBSITE</label>
              <input
                type="url"
                value={companyWebsite}
                disabled={isReadOnly}
                onChange={(e) => setCompanyWebsite(e.target.value)}
                placeholder="https://www.example.com"
              />
            </div>
          </div>

          <div className="cpo-grid cpo-grid--1" style={{ marginTop: 12 }}>
            <div className="cpo-field">
              <label>REGISTERED COMPANY ADDRESS</label>
              <input
                type="text"
                value={companyAddress}
                disabled={isReadOnly}
                onChange={(e) => setCompanyAddress(e.target.value)}
                placeholder="Registered Street Address, City, State, Country"
              />
            </div>
          </div>

          <div className="cpo-grid cpo-grid--2" style={{ marginTop: 12 }}>
            <div className="cpo-field">
              <label>COMPANY PHONE</label>
              <input
                type="tel"
                value={companyPhone}
                disabled={isReadOnly}
                onChange={(e) => setCompanyPhone(e.target.value)}
                placeholder="+91 1234567890"
              />
            </div>
            <div className="cpo-field">
              <label>COMPANY EMAIL</label>
              <input
                type="email"
                value={companyEmail}
                disabled={isReadOnly}
                onChange={(e) => setCompanyEmail(e.target.value)}
                placeholder="info@company.com"
              />
            </div>
          </div>
        </div>

        {/* ── Section 03: Supplier Information ── */}
        <div className="cpo-section">
          <div className="cpo-section__header">
            <span className="cpo-section__num">03</span>
            <span className="cpo-section__title">Supplier Information</span>
            <span className="cpo-section__hint">Vendor Master Database</span>
          </div>

          {!isReadOnly && (
            <div className="cpo-vendor-picker-banner" style={{
            background: 'linear-gradient(135deg, rgba(var(--primary-rgb, 10, 110, 209), 0.12), rgba(16, 185, 129, 0.12))',
            border: '1px solid rgba(var(--primary-rgb, 10, 110, 209), 0.3)',
            borderRadius: '10px',
            padding: '16px 20px',
            marginBottom: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}>
            {selectedItemClass && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '8px',
                padding: '9px 13px',
                background: isItemClassFilterActive ? 'rgba(var(--primary-rgb, 10, 110, 209), 0.12)' : 'rgba(100, 116, 139, 0.12)',
                border: `1px solid ${isItemClassFilterActive ? 'var(--primary-500, #0a6ed1)' : 'rgba(100, 116, 139, 0.3)'}`,
                borderRadius: '8px',
                marginBottom: '4px',
                fontSize: '13px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <Layers size={16} style={{ color: isItemClassFilterActive ? 'var(--primary-500, #0a6ed1)' : 'var(--text-secondary)' }} />
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                    {isItemClassFilterActive ? (
                      <>
                        Filtered for Item Class: <strong style={{ color: 'var(--primary-500, #0a6ed1)' }}>{selectedItemClass}</strong>
                        {matchedSupplierClass ? (
                          <span style={{ color: 'var(--text-secondary)', marginLeft: '6px' }}>
                            (Linked Supplier Class: <strong>{matchedSupplierClass}</strong>)
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <span style={{ color: 'var(--text-secondary)' }}>
                        Showing all vendors (Item Class filter paused)
                      </span>
                    )}
                  </span>
                  <span style={{
                    fontSize: '11.5px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '12px',
                    background: isItemClassFilterActive ? 'var(--primary-500, #0a6ed1)' : 'rgba(100, 116, 139, 0.25)',
                    color: isItemClassFilterActive ? '#ffffff' : 'var(--text-secondary)'
                  }}>
                    {filteredVendors.length} vendor{filteredVendors.length === 1 ? '' : 's'} available
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setIsItemClassFilterActive(!isItemClassFilterActive)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--primary-500, #0a6ed1)',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      padding: 0
                    }}
                  >
                    {isItemClassFilterActive ? 'Show all vendors' : `Re-apply filter (${selectedItemClass})`}
                  </button>
                </div>
              </div>
            )}

            <label style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '13.5px',
              fontWeight: 800,
              letterSpacing: '0.6px',
              textTransform: 'uppercase',
              color: 'var(--primary-500, #0a6ed1)',
            }}>
              <Building2 size={18} />
              SEARCH & SELECT VENDOR (BY CODE OR NAME) *
            </label>

            <div ref={vendorSearchRef} style={{ position: 'relative', width: '100%' }}>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Search size={18} style={{ position: 'absolute', left: 14, color: 'var(--primary-500, #0a6ed1)', pointerEvents: 'none' }} />
                <input
                  type="text"
                  value={vendorSearchQuery}
                  onChange={(e) => {
                    if (e.target.value.trim()) isVendorManuallySetRef.current = true;
                    setVendorSearchQuery(e.target.value);
                    setIsVendorDropdownOpen(true);
                  }}
                  onFocus={() => setIsVendorDropdownOpen(true)}
                  placeholder="Search by Supplier Code (e.g. SUP-F472F), Vendor Name, or Email..."
                  style={{
                    width: '100%',
                    padding: '12px 40px 12px 42px',
                    borderRadius: '8px',
                    background: 'var(--surface-card, #ffffff)',
                    border: '2px solid var(--primary-500, #0a6ed1)',
                    color: 'var(--text-primary)',
                    fontSize: '16px',
                    fontWeight: 600,
                    outline: 'none',
                    boxShadow: '0 4px 12px rgba(var(--primary-rgb, 10, 110, 209), 0.15)'
                  }}
                />
                {vendorSearchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      isVendorManuallySetRef.current = false;
                      setVendorSearchQuery('');
                      setSelectedVendorId('');
                      setSupplierCode('');
                      setSupplierName('');
                      setSupplierAddress('');
                      setSupplierTaxId('');
                      setContactPerson('');
                      setContactEmail('');
                      setContactPhone('');
                      setIsVendorDropdownOpen(true);
                    }}
                    style={{
                      position: 'absolute',
                      right: 12,
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      padding: 4,
                      display: 'flex',
                      alignItems: 'center'
                    }}
                    title="Clear Selection"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              {/* Predictive Search Suggestions Dropdown */}
              {isVendorDropdownOpen && (
                <div style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  left: 0,
                  right: 0,
                  maxHeight: '280px',
                  overflowY: 'auto',
                  background: 'var(--surface-card, #1e293b)',
                  border: '1px solid var(--primary-500, #0a6ed1)',
                  borderRadius: '8px',
                  boxShadow: '0 10px 25px rgba(0,0,0,0.3)',
                  zIndex: 100,
                  padding: '6px 0'
                }}>
                  {loadingVendors ? (
                    <div style={{ padding: '12px 16px', color: 'var(--text-secondary)', fontSize: '14.5px' }}>
                      Loading vendors from master database...
                    </div>
                  ) : searchedVendors.length === 0 ? (
                    <div style={{ padding: '12px 16px', color: 'var(--text-secondary)', fontSize: '14.5px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <span>
                        {vendorSearchQuery
                          ? `No matching vendors found for "${vendorSearchQuery}"`
                          : selectedItemClass && isItemClassFilterActive
                          ? `No vendors found belonging to Item Class "${selectedItemClass}".`
                          : 'No matching vendors found.'}
                      </span>
                      {selectedItemClass && isItemClassFilterActive && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsItemClassFilterActive(false);
                          }}
                          style={{
                            alignSelf: 'flex-start',
                            background: 'none',
                            border: 'none',
                            color: 'var(--primary-500, #0a6ed1)',
                            fontSize: '13px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            textDecoration: 'underline',
                            padding: 0
                          }}
                        >
                          Show all vendors instead
                        </button>
                      )}
                    </div>
                  ) : (
                    searchedVendors.map((v) => {
                      const code = (v as any).supplierCode || (v as any).code || `SUP-${v.id.slice(-5).toUpperCase()}`;
                      const isSelected = v.id === selectedVendorId;
                      return (
                        <div
                          key={v.id}
                          onClick={() => handleSelectVendorOption(v)}
                          style={{
                            padding: '10px 16px',
                            cursor: 'pointer',
                            background: isSelected ? 'rgba(var(--primary-rgb, 10, 110, 209), 0.2)' : 'transparent',
                            borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '12px',
                            transition: 'background 0.15s ease'
                          }}
                          onMouseEnter={(e) => {
                            if (!isSelected) e.currentTarget.style.background = 'rgba(var(--primary-rgb, 10, 110, 209), 0.1)';
                          }}
                          onMouseLeave={(e) => {
                            if (!isSelected) e.currentTarget.style.background = 'transparent';
                          }}
                        >
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <span style={{ fontWeight: 700, fontSize: '15.5px', color: 'var(--text-primary)' }}>
                                {v.name}
                              </span>
                              <span style={{
                                padding: '2px 7px',
                                borderRadius: '4px',
                                background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.18)',
                                color: 'var(--primary-500, #0a6ed1)',
                                fontSize: '12.5px',
                                fontWeight: 800,
                                letterSpacing: '0.5px'
                              }}>
                                {code}
                              </span>
                            </div>
                            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                              {v.email || 'No email registered'} {v.phone ? `• ${v.phone}` : ''} {(v as any).category || (v as any).categoryName ? `• ${(v as any).category || (v as any).categoryName}` : ''}
                            </span>
                          </div>
                          {isSelected && (
                            <CheckCircle2 size={16} style={{ color: 'var(--primary-500, #0a6ed1)', flexShrink: 0 }} />
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
        )}

          <div className="cpo-grid cpo-grid--4">
            <div className="cpo-field">
              <label>SUPPLIER CODE</label>
              <input
                type="text"
                value={supplierCode}
                onChange={(e) => {
                  if (e.target.value.trim()) isVendorManuallySetRef.current = true;
                  setSupplierCode(e.target.value);
                }}
                placeholder="SUP-00000"
                disabled={isReadOnly}
              />
            </div>
            <div className="cpo-field cpo-field--span-2">
              <label>SUPPLIER NAME *</label>
              <input
                type="text"
                value={supplierName}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.trim()) {
                    isVendorManuallySetRef.current = true;
                  } else if (!selectedVendorId) {
                    isVendorManuallySetRef.current = false;
                  }
                  setSupplierName(val);
                }}
                placeholder="e.g. Acme Industrial Supplies Ltd."
                disabled={isReadOnly}
              />
            </div>
            <div className="cpo-field">
              <label>SUPPLIER RATING</label>
              <select value={supplierRating} onChange={(e) => setSupplierRating(e.target.value)} disabled={isReadOnly}>
                <option value="A - Preferred">A - Preferred</option>
                <option value="B - Approved">B - Approved</option>
                <option value="C - Conditional">C - Conditional</option>
              </select>
            </div>
          </div>

          <div className="cpo-grid cpo-grid--4" style={{ marginTop: 12 }}>
            <div className="cpo-field cpo-field--span-2">
              <label>SUPPLIER ADDRESS</label>
              <input
                type="text"
                value={supplierAddress}
                onChange={(e) => {
                  if (e.target.value.trim()) isVendorManuallySetRef.current = true;
                  setSupplierAddress(e.target.value);
                }}
                placeholder="Street, City, Country"
                disabled={isReadOnly}
              />
            </div>
            <div className="cpo-field cpo-field--span-2">
              <label>SUPPLIER TAX ID / VAT NO.</label>
              <input
                type="text"
                value={supplierTaxId}
                onChange={(e) => {
                  if (e.target.value.trim()) isVendorManuallySetRef.current = true;
                  setSupplierTaxId(e.target.value);
                }}
                placeholder="e.g. GB123456789 / GSTIN"
                disabled={isReadOnly}
              />
            </div>
          </div>

          <div className="cpo-grid cpo-grid--3" style={{ marginTop: 12 }}>
            <div className="cpo-field">
              <label>CONTACT PERSON</label>
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => {
                  if (e.target.value.trim()) isVendorManuallySetRef.current = true;
                  setContactPerson(e.target.value);
                }}
                placeholder="Full name"
                disabled={isReadOnly}
              />
            </div>
            <div className={`cpo-field ${contactEmailError ? 'cpo-field--error' : ''}`}>
              <label>CONTACT EMAIL</label>
              <input
                type="email"
                value={contactEmail}
                disabled={isReadOnly}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.trim()) isVendorManuallySetRef.current = true;
                  setContactEmail(val);
                  const trimmed = val.trim();
                  if (!trimmed) {
                    setContactEmailError(null);
                  } else if (!isValidEmail(trimmed)) {
                    setContactEmailError('Please enter a valid email address (e.g. name@supplier.com)');
                  } else {
                    setContactEmailError(null);
                  }
                }}
                onBlur={(e) => {
                  const trimmed = e.target.value.trim();
                  if (!trimmed) {
                    setContactEmailError(null);
                  } else if (!isValidEmail(trimmed)) {
                    setContactEmailError('Please enter a valid email address (e.g. name@supplier.com)');
                  } else {
                    setContactEmailError(null);
                  }
                }}
                placeholder="name@supplier.com"
              />
              {contactEmailError && <span className="cpo-field__error-msg">{contactEmailError}</span>}
            </div>
            <div className={`cpo-field ${contactPhoneError ? 'cpo-field--error' : ''}`}>
              <label>CONTACT PHONE</label>
              <PhoneInput
                disabled={isReadOnly}
                countryCode={contactCountryCode}
                onCountryCodeChange={(code) => {
                  setContactCountryCode(code);
                  const num = getPhoneNumberOnly(contactPhone, contactCountryCode);
                  const combined = num.trim() ? `${code} ${num.trim()}` : '';
                  setContactPhone(combined);
                  if (contactPhoneError && (!num.trim() || isValidPhone(combined))) {
                    setContactPhoneError(null);
                  }
                }}
                value={getPhoneNumberOnly(contactPhone, contactCountryCode)}
                onChange={(val) => {
                  const sanitized = val.replace(/[^0-9\s-()]/g, '');
                  if (sanitized.trim()) isVendorManuallySetRef.current = true;
                  const combined = sanitized.trim() ? `${contactCountryCode} ${sanitized.trim()}` : '';
                  setContactPhone(combined);
                  const trimmed = sanitized.trim();
                  if (!trimmed) {
                    setContactPhoneError(null);
                  } else if (!isValidPhone(combined)) {
                    setContactPhoneError('Please enter a valid phone number (7 to 15 digits)');
                  } else {
                    setContactPhoneError(null);
                  }
                }}
                hasError={Boolean(contactPhoneError)}
                placeholder="e.g. 9820112345"
              />
              {contactPhoneError && <span className="cpo-field__error-msg">{contactPhoneError}</span>}
            </div>
          </div>
        </div>

        {/* ── Section 03B: Ship-To & Warehouse Location Master ── */}
        <div className="cpo-section">
          <div className="cpo-section__header">
            <span className="cpo-section__num">03B</span>
            <span className="cpo-section__title">Ship-To & Warehouse Location</span>
            <span className="cpo-section__hint">Linked to Warehouse Master Database</span>
          </div>

          <div className="cpo-grid cpo-grid--3">
            <div className="cpo-field">
              <label>SHIP-TO WAREHOUSE MASTER *</label>
              <select
                value={selectedWarehouseId}
                onChange={(e) => handleWarehouseSelect(e.target.value)}
                style={{ fontWeight: 600 }}
                disabled={isReadOnly}
              >
                <option value="">-- Select Dynamic Warehouse --</option>
                {warehouses.map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.code} — {wh.name} {wh.isDefault ? '(Default Master)' : ''}
                  </option>
                ))}
                <option value="__custom__">+ Enter Custom Warehouse Manually...</option>
              </select>
              {selectedWarehouseId === '__custom__' && (
                <input
                  style={{ marginTop: 6 }}
                  type="text"
                  value={shipToWarehouse}
                  onChange={(e) => setShipToWarehouse(e.target.value)}
                  placeholder="Enter custom warehouse / location name..."
                  disabled={isReadOnly}
                />
              )}
            </div>
            <div className="cpo-field">
              <label>RECEIVING CONTACT PERSON</label>
              <input
                type="text"
                value={shipToContact}
                onChange={(e) => setShipToContact(e.target.value)}
                placeholder="Warehouse Manager / Store Incharge"
                disabled={isReadOnly}
              />
            </div>
            <div className={`cpo-field ${shipToPhoneError ? 'cpo-field--error' : ''}`}>
              <label>RECEIVING CONTACT PHONE</label>
              <PhoneInput
                disabled={isReadOnly}
                countryCode={shipToCountryCode}
                onCountryCodeChange={(code) => {
                  setShipToCountryCode(code);
                  const num = getPhoneNumberOnly(shipToPhone, shipToCountryCode);
                  const combined = num.trim() ? `${code} ${num.trim()}` : '';
                  setShipToPhone(combined);
                  if (shipToPhoneError && (!num.trim() || isValidPhone(combined))) {
                    setShipToPhoneError(null);
                  }
                }}
                value={getPhoneNumberOnly(shipToPhone, shipToCountryCode)}
                onChange={(val) => {
                  const sanitized = val.replace(/[^0-9\s-()]/g, '');
                  const combined = sanitized.trim() ? `${shipToCountryCode} ${sanitized.trim()}` : '';
                  setShipToPhone(combined);
                  const trimmed = sanitized.trim();
                  if (!trimmed) {
                    setShipToPhoneError(null);
                  } else if (!isValidPhone(combined)) {
                    setShipToPhoneError('Please enter a valid phone number (7 to 15 digits)');
                  } else {
                    setShipToPhoneError(null);
                  }
                }}
                hasError={Boolean(shipToPhoneError)}
                placeholder="e.g. 9820112345"
              />
              {shipToPhoneError && <span className="cpo-field__error-msg">{shipToPhoneError}</span>}
            </div>
          </div>

          <div className="cpo-grid cpo-grid--1" style={{ marginTop: 12 }}>
            <div className="cpo-field">
              <label>FULL SHIP-TO DELIVERY ADDRESS</label>
              <input
                type="text"
                value={shipToAddress}
                onChange={(e) => setShipToAddress(e.target.value)}
                placeholder="Central Depot, Industrial Zone..."
                disabled={isReadOnly}
              />
            </div>
          </div>
        </div>

        {/* ── Section 04: Line Items Table ── */}
        <div className="cpo-section">
          <div className="cpo-section__header cpo-section__header--flex">
            <div>
              <span className="cpo-section__num">04</span>
              <span className="cpo-section__title">Line Items & Pricing</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {/* Tax Selection Dropdown */}
              <div className="pr-tax-menu-container" ref={taxMenuRef}>
                <button
                  type="button"
                  className={`pr-tax-trigger-btn ${taxMode !== 'NONE' ? 'pr-tax-trigger-btn--active' : ''}`}
                  onClick={() => !isReadOnly && setTaxMenuOpen(prev => !prev)}
                  title={isReadOnly ? "Tax configuration (Locked)" : "Configure Tax options for items"}
                  disabled={isReadOnly}
                  style={isReadOnly ? { cursor: 'default' } : undefined}
                >
                  <Receipt size={14} style={{ color: 'var(--primary-500, #0a6ed1)' }} />
                  <span className="pr-tax-trigger-label">
                    Tax: {taxMode === 'LINE_ITEM' ? 'Line Item Tax' : taxMode === 'TOTAL_AMOUNT' ? `Tax on Total (${totalTaxRate}%)` : 'None'}
                  </span>
                  {!isReadOnly && <ChevronDown size={14} className={`pr-tax-chevron ${taxMenuOpen ? 'rotate-180' : ''}`} />}
                </button>

                {!isReadOnly && taxMenuOpen && (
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
                            onChange={(e) => setTotalTaxRate(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                            className="pr-tax-rate-quick-input"
                          />
                          <span className="pr-tax-rate-pct">%</span>
                          <div className="pr-tax-preset-buttons">
                            {[5, 10, 18].map(p => (
                              <button
                                key={p}
                                type="button"
                                className={`pr-tax-preset-chip ${totalTaxRate === p ? 'pr-tax-preset-chip--active' : ''}`}
                                onClick={() => setTotalTaxRate(p)}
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
                <button className="cpo-btn cpo-btn--secondary cpo-btn--sm" onClick={handleAddItem}>
                  <Plus size={14} /> Add Line Item
                </button>
              )}
            </div>
          </div>

          <div className="cpo-table-wrap">
            <table className="cpo-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>#</th>
                  <th style={{ width: '190px', minWidth: '180px' }}>Item Code</th>
                  <th>Item Name / Description *</th>
                  <th style={{ width: '90px' }}>Qty</th>
                  <th style={{ width: '100px' }}>Unit</th>
                  <th style={{ width: '130px' }}>Unit Price ({currency})</th>
                  {taxMode === 'LINE_ITEM' && <th style={{ width: '110px', textAlign: 'center' }}>Tax (%)</th>}
                  <th style={{ width: '180px', textAlign: 'right', paddingRight: '16px' }}>Total</th>
                  {!isReadOnly && <th style={{ width: '50px' }}></th>}
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => {
                  const lineTotal = taxMode === 'LINE_ITEM' && (Number(item.taxPercent) || 0) > 0
                    ? (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0) * (1 + (Number(item.taxPercent) || 0) / 100)
                    : (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
                  return (
                    <tr key={item.id}>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{index + 1}</td>
                      <td style={{ minWidth: '180px' }}>
                        <InventoryItemCombobox
                          mode="code"
                          value={item.itemCode || ''}
                          items={inventoryItems}
                          disabled={isReadOnly}
                          placeholder="e.g. AST-00001"
                          onChange={(val) => handleItemChange(item.id, 'itemCode', val)}
                          onSelect={(itm) => handleSelectInventoryItem(item.id, itm)}
                        />
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <InventoryItemCombobox
                            mode="name"
                            value={item.itemName || ''}
                            items={inventoryItems}
                            disabled={isReadOnly}
                            placeholder="Item Name *"
                            required
                            onChange={(val) => handleItemChange(item.id, 'itemName', val)}
                            onSelect={(itm) => handleSelectInventoryItem(item.id, itm)}
                          />
                          <input
                            type="text"
                            className="cpo-table__input cpo-table__input--sub"
                            placeholder="Description / Specs"
                            value={item.description}
                            disabled={isReadOnly}
                            onChange={(e) => handleItemChange(item.id, 'description', e.target.value)}
                          />
                        </div>
                      </td>
                      <td>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          placeholder="1"
                          className="cpo-table__input"
                          value={item.quantity === 0 || item.quantity === '0' || item.quantity === '' ? '' : item.quantity}
                          disabled={isReadOnly}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            let val = e.target.value.replace(/\D/g, '');
                            if (val.length > 1) {
                              val = val.replace(/^0+/, '') || '0';
                            }
                            handleItemChange(item.id, 'quantity', val === '' ? '' : Number(val));
                          }}
                          onBlur={() => {
                            if (!item.quantity || Number(item.quantity) <= 0) {
                              handleItemChange(item.id, 'quantity', 1);
                            }
                          }}
                        />
                      </td>
                      <td style={{ width: '100px' }}>
                        <input
                          type="text"
                          className="cpo-table__input"
                          value={item.unit}
                          disabled={isReadOnly}
                          onChange={(e) => handleItemChange(item.id, 'unit', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="0"
                          className="cpo-table__input"
                          value={item.unitPrice === 0 || item.unitPrice === '0' || item.unitPrice === '' ? '' : item.unitPrice}
                          disabled={isReadOnly}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            let val = e.target.value.replace(/[^0-9.]/g, '');
                            const parts = val.split('.');
                            if (parts.length > 2) {
                              val = parts[0] + '.' + parts.slice(1).join('');
                            }
                            if (/^0[0-9]/.test(val)) {
                              val = val.replace(/^0+/, '');
                            }
                            handleItemChange(item.id, 'unitPrice', val);
                          }}
                          onBlur={() => {
                            const num = Number(item.unitPrice);
                            handleItemChange(item.id, 'unitPrice', isNaN(num) || num < 0 ? 0 : num);
                          }}
                        />
                      </td>
                      {taxMode === 'LINE_ITEM' && (
                        <td style={{ textAlign: 'center' }}>
                          <div className="pr-tax-input-wrap">
                            <input
                              type="text"
                              inputMode="decimal"
                              className="pr-tax-cell-input"
                              value={item.taxPercent === 0 || item.taxPercent === '0' || item.taxPercent === '' || item.taxPercent === undefined || item.taxPercent === null ? '' : item.taxPercent}
                              placeholder="0"
                              disabled={isReadOnly}
                              onFocus={(e) => e.target.select()}
                              onChange={(e) => {
                                let val = e.target.value.replace(/[^0-9.]/g, '');
                                const parts = val.split('.');
                                if (parts.length > 2) {
                                  val = parts[0] + '.' + parts.slice(1).join('');
                                }
                                if (/^0[0-9]/.test(val)) {
                                  val = val.replace(/^0+/, '');
                                }
                                const num = Number(val);
                                if (!isNaN(num) && num > 100) val = '100';
                                handleItemChange(item.id, 'taxPercent', val);
                              }}
                              onBlur={() => {
                                const num = Number(item.taxPercent);
                                handleItemChange(item.id, 'taxPercent', isNaN(num) || num < 0 ? 0 : Math.min(100, num));
                              }}
                            />
                            <span className="pr-tax-input-suffix">%</span>
                          </div>
                          {Number(item.taxPercent) > 0 && (
                            <span className="pr-tax-cell-hint">
                              +{formatAmount(((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0) * Number(item.taxPercent)) / 100, currency)}
                            </span>
                          )}
                        </td>
                      )}
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {formatAmount(lineTotal, currency)}
                      </td>
                      {!isReadOnly && (
                        <td style={{ textAlign: 'center' }}>
                          <button
                            className="cpo-trash-btn"
                            onClick={() => handleRemoveItem(item.id)}
                            disabled={items.length <= 1}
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

        {/* ── Section 05: Terms & Commercial Totals ── */}
        <div className="cpo-grid cpo-grid--split">
          <div className="cpo-section">
            <div className="cpo-section__header">
              <span className="cpo-section__num">05</span>
              <span className="cpo-section__title">Commercial Terms & Instructions</span>
            </div>

            <div className="cpo-grid cpo-grid--2">
              <div className="cpo-field">
                <label>CURRENCY</label>
                <CurrencySelector value={currency} onChange={handleCurrencyChange} disabled={isReadOnly} />
                <DocumentExchangeRateHint documentType="PO" documentId={editId} currency={currency} />
              </div>
              <div className="cpo-field rfq-payment-field" style={{ gridColumn: 'span 2' }}>
                <label>PAYMENT TERMS & SCHEDULE</label>
                <div className="rfq-payment-controls" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <select
                    id="po-payment-terms"
                    disabled={isReadOnly || planSaving}
                    value={selectedPaymentPlanId ? `custom_${selectedPaymentPlanId}` : paymentTerms}
                    onChange={(e) => {
                      const value = e.target.value;
                      setShowViewPlanModal(false);
                      setDeleteConfirmPlanId(null);
                      setShowCustomPlanModal(false);
                      if (value.startsWith('custom_')) {
                        const plan = customPlans.find((p) => p.id === value.slice(7));
                        if (plan) {
                          setSelectedPaymentPlanId(plan.id);
                          setPaymentTerms(plan.name);
                          setPaymentPlanSnapshot(plan.milestones);
                        }
                      } else {
                        setSelectedPaymentPlanId(null);
                        setPaymentTerms(value);
                        setPaymentPlanSnapshot(null);
                      }
                    }}
                    style={{ flex: 1, minWidth: 220 }}
                  >
                    {!paymentTerms && <option value="">Select payment terms</option>}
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
                        setPlanSaveMessage('');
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

                {planSaveMessage && <div role="status" className="my-3 flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={18} />{planSaveMessage}</div>}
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
                      setPlanSaveMessage(`Payment plan “${plan.name}” saved and applied to this purchase order.`);
                      setCustomPlans((plans) =>
                        plans.some((p) => p.id === plan.id)
                          ? plans.map((p) => (p.id === plan.id ? plan : p))
                          : [plan, ...plans]
                      );
                      setSelectedPaymentPlanId(plan.id);
                      setPaymentTerms(plan.name);
                      setPaymentPlanSnapshot(plan.milestones);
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
                              {m.percentage}% ({formatAmount((grandTotal * Number(m.percentage)) / 100, currency)})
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
                        className="cpo-btn cpo-btn--outline"
                        style={{ padding: '4px 10px', fontSize: 12 }}
                        disabled={isDeletingPlan}
                        onClick={() => setDeleteConfirmPlanId(null)}
                      >
                        Keep plan
                      </button>
                      <button
                        type="button"
                        className="cpo-btn"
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
                            setPaymentPlanSnapshot(null);
                            setPaymentTerms(paymentTermsList[0]?.name || 'Net 30');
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
                              {formatAmount((grandTotal * Number(m.percentage)) / 100, currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <div className="cpo-field">
                <label>EXPECTED DELIVERY DATE</label>
                <input type="date" value={deliveryDate ? String(deliveryDate).slice(0, 10) : ''} onChange={(e) => setDeliveryDate(e.target.value)} disabled={isReadOnly} />
              </div>
              <div className="cpo-field">
                <label>SHIPPING TERMS</label>
                <input type="text" value={shippingTerms} onChange={(e) => setShippingTerms(e.target.value)} placeholder="e.g. FOB Destination" disabled={isReadOnly} />
              </div>
              <div className="cpo-field">
                <label>VENDOR FULFILLMENT PERMISSION</label>
                <select
                  value={vendorFulfillmentAllowed}
                  onChange={(e) => setVendorFulfillmentAllowed(e.target.value as any)}
                  className="cpo-select"
                  disabled={isReadOnly}
                >
                  <option value="DISPATCH_AND_INVOICE">🚚 Dispatch Note + 🧾 Invoice (Standard)</option>
                  <option value="DISPATCH_ONLY">🚚 Dispatch Note Only (Invoice created internally after GRN)</option>
                  <option value="INVOICE_ONLY">🧾 Vendor Invoice Only (Direct Invoicing)</option>
                </select>
              </div>
            </div>

            <div className="cpo-field" style={{ marginTop: 12 }}>
              <label>SPECIAL INSTRUCTIONS / REMARKS</label>
              <textarea
                rows={3}
                value={specialInstructions}
                onChange={(e) => setSpecialInstructions(e.target.value)}
                placeholder="Specific delivery notes, packaging instructions, etc."
                disabled={isReadOnly}
              />
            </div>

            <div style={{ marginTop: 16 }}>
              <DataEntryFlexiFields
                formKey="purchase_order"
                formLabel="Purchase Order (PO)"
                fields={flexiFields}
                onChange={setFlexiFields}
                disabled={isReadOnly}
                compact
              />
            </div>
          </div>

          <div className="cpo-section cpo-totals-card">
            <div className="cpo-section__header">
              <span className="cpo-section__title">Financial Summary</span>
            </div>

            {/* Document Currency Selector in Totals */}
            <div className="pr-totals__currency-bar">
              <span className="pr-totals__currency-label">
                <Globe size={13} /> PO Currency
              </span>
              <CurrencySelector
                value={currency}
                onChange={handleCurrencyChange}
                disabled={isReadOnly}
                size="sm"
                className="pr-totals__currency-selector"
              />
            </div>

            {selectedBudgetLine && (
              <div style={{ margin: '10px 0 12px 0', padding: '10px 12px', background: 'var(--muted, rgba(241, 245, 249, 0.5))', borderRadius: 10, border: '1px solid var(--border, #e2e8f0)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--foreground, #0f172a)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Wallet size={13} className="text-primary" /> Budget Balance
                  </span>
                  <BudgetIndicatorBadge
                    lineCode={selectedBudgetLine.lineCode}
                    availableAmount={selectedBudgetLine.availableAmount}
                    currency={selectedBudgetLine.budgetCurrency || currency}
                    requestedAmount={grandTotal}
                  />
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted-foreground, #64748b)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {selectedBudgetLine.lineCode}: {selectedBudgetLine.lineName}
                </div>
              </div>
            )}

            <div className="cpo-totals">
              <div className="cpo-totals__row">
                <span>Subtotal</span>
                <span>{formatAmount(subtotal, currency)}</span>
              </div>
              {taxMode === 'LINE_ITEM' && taxTotal > 0 && (
                <div className="cpo-totals__row" style={{ color: 'var(--text-primary)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Layers size={13} style={{ color: 'var(--primary-500, #0a6ed1)' }} />
                    <span>Line Item Taxes</span>
                  </span>
                  <span style={{ fontWeight: 600, color: '#059669' }}>+{formatAmount(taxTotal, currency)}</span>
                </div>
              )}
              {taxMode === 'TOTAL_AMOUNT' && (
                <div className="cpo-totals__row" style={{ color: 'var(--text-primary)' }}>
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
                        disabled={isReadOnly}
                        onChange={(e) => setTotalTaxRate(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                        className="pr-totals-tax-input"
                      />
                      <span className="pr-totals-tax-pct">%</span>
                    </div>
                  </span>
                  <span style={{ fontWeight: 600, color: '#059669' }}>+{formatAmount(taxTotal, currency)}</span>
                </div>
              )}
              <div className="cpo-totals__divider" />
              <div className="cpo-totals__grand">
                <span>Grand Total</span>
                <span>{formatAmount(grandTotal, currency)}</span>
              </div>
            </div>

            <div className="cpo-action-panel">
              {isReadOnly ? (
                <>
                  <div className="cpo-viewmode-banner" style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 14px',
                    background: 'rgba(16, 126, 62, 0.1)',
                    border: '1px solid rgba(16, 126, 62, 0.3)',
                    borderRadius: 8,
                    color: '#107e3e',
                    fontWeight: 600,
                    fontSize: 13,
                    marginBottom: 8
                  }}>
                    <CheckCircle2 size={18} />
                    <span>Purchase Order is locked ({status || 'Approved'}). Viewing read-only details.</span>
                  </div>
                  <button
                    type="button"
                    className="cpo-btn cpo-btn--primary cpo-btn--full"
                    onClick={handleDownloadPdf}
                  >
                    <Download size={16} /> Download PO (PDF)
                  </button>
                  <button
                    type="button"
                    className="cpo-btn cpo-btn--outline cpo-btn--full"
                    onClick={() => navigate('/procurement/purchase-orders')}
                  >
                    <ArrowLeft size={16} /> Back to Purchase Orders
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="cpo-btn cpo-btn--primary cpo-btn--full"
                    onClick={() => handleSubmit('Pending Approval')}
                    disabled={submittingAction !== null || !canCreatePO}
                    style={!canCreatePO ? { opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
                    title={!canCreatePO ? "Admin has not allowed this action. You do not have permission to submit POs." : undefined}
                  >
                    <Send size={16} /> {submittingAction === 'submit' ? 'Submitting PO for Approval…' : (status === 'Returned' || status === 'RE_REVIEW') ? 'Resubmit for Re-Review' : 'Submit PO for Approval'}
                  </button>
                  <button
                    className="cpo-btn cpo-btn--outline cpo-btn--full"
                    onClick={() => handleSubmit('Draft')}
                    disabled={submittingAction !== null || !canCreatePO}
                    style={!canCreatePO ? { opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
                    title={!canCreatePO ? "Admin has not allowed this action. You do not have permission to save draft POs." : undefined}
                  >
                    <Save size={16} /> {submittingAction === 'draft' ? 'Saving as Draft…' : 'Save as Draft'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      <ActionSendingOverlay
        isOpen={showSendingOverlay}
        docType="po"
        docNumber={poNumber}
        vendorName={supplierName}
        amount={grandTotal}
        currency={currency}
        mode={overlayMode}
      />
      <BudgetExceededModal
        isOpen={showBudgetExceededModal}
        onClose={() => setShowBudgetExceededModal(false)}
        validationData={budgetValidation}
        onSubmitExceptionRequest={async (justification) => {
          setShowBudgetExceededModal(false);
          setInternalNotes((prev) => `${prev ? `${prev}\n\n` : ''}[BUDGET EXCEPTION OVERRIDE]: ${justification}`);
          setTimeout(() => handleSubmit('Pending Approval'), 100);
        }}
        onRequestVirement={() => {
          setShowBudgetExceededModal(false);
          navigate(budgetValidation?.budgetId ? `/budget/${budgetValidation.budgetId}` : '/budget');
        }}
      />
    </div>
  );
}
