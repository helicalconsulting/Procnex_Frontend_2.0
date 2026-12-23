import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateApiCache } from '../../api/client';
import { useServiceData } from '../../hooks/useServiceData';
import { rfqService, type CreateRfqPayload, type EvalCategoryDTO } from '../../services/rfqService';
import { itemMasterService, type ItemMaster } from '../../services/itemMasterService';
import { erpService, type ERPStockItem } from '../../services/erpService';
import { vendorService } from '../../services/vendorService';
import { companySettingsService, type Unit, type FormFieldConfig, type FlexiFieldValidationRules, type ItemClass, type CompanyTenderTemplate } from '../../services/companySettingsService';
import {
  DEFAULT_FLEXI_ALLOWED_FILE_TYPES,
  formatFlexiValidationSummary,
  isCheckboxOptionDisabled,
  resolveFlexiDateBounds,
  sanitizeFlexiFieldInput,
  toggleMultiCheckboxOption,
  validateFlexiFieldValue,
} from '../../utils/flexiFieldValidation';
import {
  ArrowLeft,
  FileText,
  Package,
  Users,
  Plus,
  Trash2,
  Save,
  Send,
  CalendarDays,
  Settings,
  Check,
  Edit3,
  Shield,
  ChevronDown,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import { approvalService } from '../../services/approvalService';
import { MessageStrip } from '../../components/shared/MessageStrip';
import { useCurrency, CurrencySelector } from '../../components/shared/CurrencyMaster';
import { useBranding } from '../../context/BrandingContext';
import { PageSkeleton, CardSkeleton } from '../../components/shared/Skeleton';
import { useAuth } from '../../context/AuthContext';
import { isL2OrHigherUser } from '../../utils/rbac';
import { CreatorLevelPromptModal } from '../../components/shared/CreatorLevelPromptModal';
import { RfqSendingOverlay } from '../../components/rfq/RfqSendingOverlay';
import InventoryItemCombobox from '../../components/shared/InventoryItemCombobox';
import { consolidateLineItems } from '../../utils/consolidation';
import './CreateRFQPage.css';

// ─── Types ──────────────────────────────────────────────────

interface LineItem {
  id: string | number;
  itemCode?: string;
  itemName: string;
  itemClass?: string;
  description: string;
  quantity: string;
  unit: string;
  expectedDate: string;
  preferredSupplierId?: string;
  preferredSupplierName?: string;
}

interface VendorOption {
  id: string;
  name: string;
  email: string;
  category: string;
  initials: string;
  avatarMod: string;
  overallScore?: number;
  avgQuality?: number;
  avgDelivery?: number;
}

interface DepartmentOption {
  id: number;
  name: string;
  categories: string[];
}

import type { EvalCategory } from '../../types/rfqEvaluation';
import { createCategory } from '../../types/rfqEvaluation';
import { PREDEFINED_EVAL_CATEGORIES } from '../../mocks/rfqEvaluation.mock';
import RfqEvaluationPanel from '../../components/rfq/RfqEvaluationPanel';

function normalizeMatchValue(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function vendorMatchesDepartment(vendor: VendorOption, department: DepartmentOption | null) {
  if (!department) return false;
  const category = normalizeMatchValue(vendor.category);
  const dept = normalizeMatchValue(department.name);
  const allowed = department.categories.length > 0 ? department.categories : [department.name];
  return allowed.some((entry) => {
    const expected = normalizeMatchValue(entry);
    return category === expected || category.includes(expected) || (dept.length > 2 && category.includes(dept));
  });
}

function vendorMatchesSupplierClass(vendor: VendorOption, targetClass: string | null) {
  if (!targetClass) return false;
  const vendorCat = normalizeMatchValue(vendor.category || '');
  const target = normalizeMatchValue(targetClass);
  if (!vendorCat || !target) return false;
  return vendorCat === target || vendorCat.includes(target) || target.includes(vendorCat);
}

function cloneCats(cats: EvalCategory[]): EvalCategory[] {
  return cats.map((c) => ({ ...c, subParameters: c.subParameters.map((sp) => ({ ...sp })) }));
}

function toEvalCategoryDTO(cats: EvalCategory[]): EvalCategoryDTO[] {
  return cats.map((cat) => ({
    name: cat.name,
    weightage: cat.weightage,
    enabled: cat.enabled,
    expanded: cat.expanded,
    sortOrder: cat.sortOrder,
    subParameters: cat.subParameters.map((sp) => ({
      name: sp.name,
      source: sp.source,
      enabled: sp.enabled,
      required: sp.required,
      weightage: sp.weightage,
      maxScore: sp.maxScore,
      description: sp.description,
      sortOrder: sp.sortOrder,
    })),
  }));
}

// ─── Component ──────────────────────────────────────────────

export default function CreateRFQPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { id: editId } = useParams<{ id: string }>();
  const location = useLocation();
  const [sourceRequisitionIds, setSourceRequisitionIds] = useState<string[]>([]);
  const isEditing = !!editId;
  const { user, roles = [], hasPermission } = useAuth();
  const isUserAdmin = Boolean(
    roles.some((r) => typeof r === 'string' && ['super admin', 'administrator', 'admin'].includes(r.trim().toLowerCase())) ||
    (user as any)?.roles?.some((r: any) => {
      const name = typeof r === 'string' ? r : r?.roleName || r?.name || '';
      return ['super admin', 'administrator', 'admin'].includes(name.trim().toLowerCase());
    }) ||
    (user as any)?.roleName?.toLowerCase()?.includes('admin') ||
    String(user?.id) === '1'
  );
  const canCreateRFQ = isUserAdmin || hasPermission('RFQ Management', 'canCreate') || hasPermission('RFQ', 'canCreate');
  const [loadingRfq, setLoadingRfq] = useState(false);
  const { data: availableVendors, loading: vendorsLoading } = useServiceData(
    () =>
      vendorService.list().then((rows) =>
        rows.map((v) => ({
          id: v.id,
          name: v.name,
          email: v.email,
          category: v.category,
          initials: v.initials,
          avatarMod: String(v.id.split('').reduce((s, c) => s + c.charCodeAt(0), 0) % 6 + 1),
          overallScore: v.overallScore,
          avgQuality: v.avgQuality,
          avgDelivery: v.avgDelivery,
        }))
      ),
    [] as VendorOption[],
    [],
    { cacheTtlMs: 30000 }
  );

  // Dynamic departments from backend
  const { data: departments } = useServiceData(
    () => companySettingsService.listDepartments().then((deps) =>
      deps.map((d) => ({
        id: d.id,
        name: d.name,
        categories: (d.categories || []).map((c: { name: string }) => c.name),
      }))
    ),
    [] as DepartmentOption[],
    [],
    { cacheTtlMs: 120000 }
  );

  // Dynamic supplier classes from backend
  const { data: supplierClasses } = useServiceData(
    () => companySettingsService.listSupplierClasses(false).then((classes) =>
      classes.map((c) => ({
        id: c.id,
        name: c.name,
        code: c.code,
      }))
    ),
    [] as { id: string; name: string; code?: string }[],
    [],
    { cacheTtlMs: 60000 }
  );
  // Dynamic item classes from backend
  const { data: itemClasses } = useServiceData(
    () => companySettingsService.listItemClasses(false),
    [] as ItemClass[],
    [],
    { cacheTtlMs: 60000 }
  );
  // Dynamic units from backend
  const { data: rawUnits } = useServiceData(
    () => companySettingsService.listUnits(),
    [] as Unit[],
    [],
    { cacheTtlMs: 120000 }
  );

  // Pre-configured RFQ Flexi Fields from Company Settings
  const { data: preconfiguredRfqFields } = useServiceData(
    () => companySettingsService.listFormFieldConfigs('rfq_information'),
    [] as FormFieldConfig[],
    [],
    { cacheKey: 'form-configs:rfq_information' }
  );

  // Derived structured unit options strictly from Company Settings
  const UNIT_OPTIONS = useMemo(() => {
    const seen = new Set<string>();
    const options: { value: string; label: string }[] = [];

    (rawUnits || [])
      .filter((u) => u && u.isActive !== false)
      .forEach((u) => {
        const name = u.name?.trim();
        if (!name) return;
        const abbr = u.abbreviation?.trim();
        const val = abbr || name;
        const label = abbr && abbr.toLowerCase() !== name.toLowerCase()
          ? `${name} (${abbr})`
          : name;

        if (!seen.has(val.toLowerCase())) {
          seen.add(val.toLowerCase());
          options.push({ value: val, label });
        }
      });

    return options;
  }, [rawUnits]);

  const findMatchingUnit = useCallback((uom?: string | null): string => {
    if (!uom?.trim()) return UNIT_OPTIONS[0]?.value || '';
    const target = uom.trim().toLowerCase();
    const found = UNIT_OPTIONS.find(
      (opt) =>
        opt.value.toLowerCase() === target ||
        opt.label.toLowerCase() === target ||
        opt.label.toLowerCase().includes(`(${target})`) ||
        opt.label.toLowerCase().startsWith(target)
    );
    return found ? found.value : (UNIT_OPTIONS[0]?.value || uom.trim());
  }, [UNIT_OPTIONS]);

  const [isEditLocked, setIsEditLocked] = useState(false);
  const [currentRfq, setCurrentRfq] = useState<any>(null);
  const [returnFeedback, setReturnFeedback] = useState<{ comment?: string; levelNumber?: number; approver?: string } | null>(null);

  // Load existing RFQ data when editing
  useEffect(() => {
    if (!editId) return;
    setLoadingRfq(true);
    Promise.all([
      rfqService.getById(editId),
      rfqService.getEvaluationCategories(editId).catch(() => null),
    ]).then(([rfq, evalCats]) => {
      if (!rfq) return;
      setCurrentRfq(rfq);

      const currentUserId = String(user?.id || (user as any)?._id || '');
      const creatorId = String((rfq as any).createdBy || (rfq as any).creatorId || (rfq as any).creator?.id || '');
      const userFullName = (user?.fullName || (user as any)?.name || (user as any)?.username || '').trim().toLowerCase();
      const rawCreator = typeof rfq.creator === 'string' ? rfq.creator : (rfq.creator as any)?.fullName || '';
      const rfqCreatorName = rawCreator.trim().toLowerCase();
      const isOriginator = Boolean(
        (creatorId && currentUserId && creatorId === currentUserId) ||
        (rfqCreatorName && userFullName && (rfqCreatorName === userFullName || userFullName.includes(rfqCreatorName) || rfqCreatorName.includes(userFullName)))
      );

      if ((rfq.status === 'PENDING_APPROVAL' || rfq.status === 'RETURNED' || rfq.status === 'RE_REVIEW' || rfq.status === 'RETURN_FOR_RE_REVIEW') && !isOriginator && !isUserAdmin) {
        setIsEditLocked(true);
        setSubmitError(`RFQ #${rfq.rfqNumber} was created by ${rawCreator || 'the originator'}. Only the creator or administrator can edit and resubmit it.`);
      }

      if (rfq.status === 'RETURNED' || rfq.status === 'RE_REVIEW' || rfq.status === 'RETURN_FOR_RE_REVIEW') {
        approvalService.getChain('RFQ', String(rfq.id)).then((chain) => {
          const retEntry = chain?.history?.slice().reverse().find((h: any) => h.status === 'RETURNED');
          const comment = (rfq as any).returnComments || (rfq as any).returnReason || retEntry?.comments;
          if (comment || retEntry) {
            setReturnFeedback({
              comment: comment || undefined,
              levelNumber: retEntry?.levelNumber,
              approver: retEntry?.approverName,
            });
          }
        }).catch(() => {});
      }

      setTitle(rfq.title);
      setDescription(rfq.description);
      setPriority(rfq.priority || 'Medium');
      const initialSupplierClass = (rfq as any).supplierClass || rfq.department || '';
      setSupplierClass(initialSupplierClass);
      if ((rfq as any).itemClass) {
        setSelectedItemClass((rfq as any).itemClass);
      }
      setDepartment(rfq.department || '');
      setClosingDate(rfq.closingDate || '');
      // Load Bid Security data
      const hasBidSec = Boolean((rfq as any).bidSecurityRequired);
      const secVal = (rfq as any).bidSecurityMinValue ?? (rfq as any).bidSecurityValue;
      if (hasBidSec || secVal != null) {
        if (hasBidSec) setBidSecurityEnabled(true);
        setBidSecurityExpanded(true);
        if (secVal != null && secVal !== '') setBidSecurityMinValue(String(secVal));
        const secCurr = (rfq as any).bidSecurityMinCurrency ?? (rfq as any).bidSecurityCurrency;
        if (secCurr) setBidSecurityMinCurrency(secCurr);
        const secVald = (rfq as any).bidSecurityMinValidity ?? (rfq as any).bidSecurityValidityValue;
        if (secVald != null && secVald !== '') setBidSecurityMinValidity(String(secVald));
      }

      // Load Bid Bond data
      const hasBidBond = Boolean((rfq as any).bidBondRequired);
      const bondVal = (rfq as any).bidBondMinValue ?? (rfq as any).bidBondValue;
      if (hasBidBond || bondVal != null) {
        if (hasBidBond) setBidBondEnabled(true);
        setBidSecurityExpanded(true);
        if (bondVal != null && bondVal !== '') setBidBondMinValue(String(bondVal));
        const bondCurr = (rfq as any).bidBondMinCurrency ?? (rfq as any).bidBondCurrency;
        if (bondCurr) setBidBondMinCurrency(bondCurr);
        const bondVald = (rfq as any).bidBondMinValidity ?? (rfq as any).bidBondValidityValue;
        if (bondVald != null && bondVald !== '') setBidBondMinValidity(String(bondVald));
      }

      if ((rfq as any).rfqApprovalStartPoint) setRfqApprovalStartPoint((rfq as any).rfqApprovalStartPoint);
      if ((rfq as any).quotationApprovalMode) setQuotationApprovalMode((rfq as any).quotationApprovalMode);
      if ((rfq as any).quotationXUserRole) setQuotationXUserRole((rfq as any).quotationXUserRole);
      setRfqMode(rfq.rfqType === 'TENDER' || rfq.rfqType === 'CUSTOM' ? 'TENDER' : 'RFQ');
      setIsOpenToAll(Boolean((rfq as any).isOpenToAll));
      if ((rfq as any).customSlug) {
        setCustomSlug(String((rfq as any).customSlug));
      }
      if (rfq.customFields && rfq.customFields.length > 0) {
        setCustomFields(rfq.customFields.map((cf: { id: string; fieldName: string; fieldType: string; required: boolean; weightage?: number }) => ({
          id: cf.id,
          fieldName: cf.fieldName,
          fieldType: cf.fieldType as 'number' | 'data' | 'attachment' | 'alphanumeric' | 'alphabetical',
          required: cf.required,
          weightage: (cf as any).weightage ?? 0,
        })));
      }
      if (Array.isArray((rfq as any).flexiFields) && (rfq as any).flexiFields.length > 0) {
        setInfoExtraFields(
          (rfq as any).flexiFields.map((f: any, idx: number) => ({
            id: `ief_loaded_${idx}_${Date.now()}`,
            fieldKey: String(f.fieldKey || ''),
            label: String(f.label || ''),
            fieldType: String(f.fieldType || 'alphanumeric'),
            value: String(f.value || ''),
            file: null,
            options: Array.isArray(f.options) ? f.options : undefined,
            validationRules: f.validationRules || undefined,
          }))
        );
      }

      // Load Simple RFQ weightages from evaluationParameters so edits persist on refresh
      if (rfq.rfqType !== 'TENDER' && rfq.rfqType !== 'CUSTOM') {
        const evalParams = ((rfq as any).evaluationParameters || []) as
          | Array<{ parameterName: string; parameterType: string; weightage: number; active: boolean; sortOrder: number }>;
        if (evalParams.length > 0) {
          const weightages: Record<string, { label: string; weightage: number }> = {};
          const sysKeys = ['price', 'vendorRating', 'delivery', 'compliance'];
          for (const ep of evalParams) {
            let matchedKey: string | null = null;
            if (ep.sortOrder >= 0 && ep.sortOrder < sysKeys.length) {
              matchedKey = sysKeys[ep.sortOrder];
            } else {
              const name = (ep.parameterName || '').toLowerCase();
              if (name.includes('price') || name.includes('commercial')) matchedKey = 'price';
              else if (name.includes('rating') || name.includes('vendor')) matchedKey = 'vendorRating';
              else if (name.includes('delivery') || name.includes('lead') || name.includes('time')) matchedKey = 'delivery';
              else if (name.includes('compliance') || name.includes('document')) matchedKey = 'compliance';
            }
            if (matchedKey) {
              weightages[matchedKey] = { label: ep.parameterName, weightage: Number(ep.weightage) || 0 };
            }
          }
          if (Object.keys(weightages).length > 0) {
            setSimpleWeightages((prev) => ({ ...prev, ...weightages }));
          }
        }
      }

      // Load Tender / Custom categories
      const existingCats = (evalCats && evalCats.length > 0) ? evalCats : ((rfq as any).evaluationCategories || []);
      if (existingCats.length > 0) {
        if (rfq.rfqType === 'TENDER' || rfq.rfqType === 'CUSTOM') {
          setRfqMode('TENDER');
        }
        setEvalCategories(existingCats.map((cat: import('../../services/rfqService').EvalCategoryDTO) => ({
          id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${cat.name}`,
          name: cat.name,
          weightage: cat.weightage,
          enabled: cat.enabled,
          expanded: false,
          subParameters: (cat.subParameters || []).map((sp: any) => ({
            id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${sp.name}`,
            name: sp.name,
            source: sp.source || 'custom',
            enabled: sp.enabled,
            required: sp.required,
            weightage: sp.weightage,
            maxScore: sp.maxScore,
            description: sp.description,
          })),
        })));
      }
      if (rfq.lineItems && rfq.lineItems.length > 0) {
        const rawBackendItems = Array.isArray((rfq as any).items) ? (rfq as any).items : [];
        setItems(rfq.lineItems.map((item, idx) => {
          const rawItem = rawBackendItems[idx] || rawBackendItems.find((ri: any) => String(ri.id) === String(item.id)) || {};
          const resolvedItemCode = (item as any).itemCode || (item as any).item_code || rawItem.itemCode || rawItem.item_code || '';
          return {
            id: item.id ? `${String(item.id)}_${idx}` : `item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            itemCode: resolvedItemCode,
            itemName: item.itemName,
            description: item.description,
            quantity: item.quantity,
            unit: item.unit,
            expectedDate: item.expectedDate || '',
          };
        }));
      }
      if (rfq.vendors.length > 0) {
        setSelectedVendors(rfq.vendors.map((v) => v.id));
      }
    }).catch((err) => {
      setSubmitError(err instanceof Error ? err.message : 'Failed to load RFQ');
    }).finally(() => {
      setLoadingRfq(false);
    });
  }, [editId]);

  const [savingDraft, setSavingDraft] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [showLevelPrompt, setShowLevelPrompt] = useState(false);
  const [pendingAction, setPendingAction] = useState<'draft' | 'submit' | null>(null);
  const [approvalSubmittedRfq, setApprovalSubmittedRfq] = useState<{ number: string; levelNumber: number; isApprovalChain?: boolean; vendorCount?: number } | null>(null);

  const [simpleWeightageError, setSimpleWeightageError] = useState<string | null>(null);

  // ── RFQ Mode: Simple vs Custom ──
  const [rfqMode, setRfqMode] = useState<'RFQ' | 'TENDER'>('RFQ');

  // ── Simple RFQ: Custom Fields (Additional Vendor Information) ──
  interface CustomField {
    id: string;
    fieldName: string;
    fieldType: 'number' | 'data' | 'attachment' | 'alphanumeric' | 'alphabetical';
    required: boolean;
    weightage: number;
  }

  const { companyDefaultCurrency } = useCurrency();
  const { profile: brandingProfile } = useBranding();
  const [customSlug, setCustomSlug] = useState('');
  const [isOpenToAll, setIsOpenToAll] = useState(false);
  const [copiedTenderLink, setCopiedTenderLink] = useState(false);

  const appOriginHost = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.host) {
      return window.location.host;
    }
    return 'srm.procnex.com';
  }, []);

  const normalizedCustomSlug = useMemo(
    () =>
      customSlug
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, ''),
    [customSlug]
  );

  // ── Bid Security State ────────────────────────────────
  const [bidSecurityEnabled, setBidSecurityEnabled] = useState(false);
  const [bidBondEnabled, setBidBondEnabled] = useState(false);
  const [bidSecurityExpanded, setBidSecurityExpanded] = useState(false);
  // Min value/validity — buyer sets requirements
  const [bidSecurityMinValue, setBidSecurityMinValue] = useState('');
  const [bidSecurityMinCurrency, setBidSecurityMinCurrency] = useState(companyDefaultCurrency);
  const [bidSecurityMinValidity, setBidSecurityMinValidity] = useState('');
  const [bidBondMinValue, setBidBondMinValue] = useState('');
  const [bidBondMinCurrency, setBidBondMinCurrency] = useState(companyDefaultCurrency);
  const [bidBondMinValidity, setBidBondMinValidity] = useState('');

  const userChangedBidSecCurrRef = useRef(false);
  const userChangedBidBondCurrRef = useRef(false);
  useEffect(() => {
    if (companyDefaultCurrency) {
      if (!userChangedBidSecCurrRef.current) setBidSecurityMinCurrency(companyDefaultCurrency);
      if (!userChangedBidBondCurrRef.current) setBidBondMinCurrency(companyDefaultCurrency);
    }
  }, [companyDefaultCurrency]);

  // ── Approval & Workflow Settings State ─────────────────
  const [rfqApprovalStartPoint, setRfqApprovalStartPoint] = useState<'ORIGINATOR' | 'L1_USER'>('L1_USER');
  const [quotationApprovalMode, setQuotationApprovalMode] = useState<'DIRECT_X_ONLY' | 'FULL_CHAIN'>('DIRECT_X_ONLY');
  const [quotationXUserRole, setQuotationXUserRole] = useState('L1 User');

  const [customFields, setCustomFields] = useState<CustomField[]>([]);

  const addCustomField = useCallback(() => {
    setCustomFields((prev) => [
      ...prev,
      { id: `cf_${Date.now()}`, fieldName: '', fieldType: 'text', required: false, weightage: 0 },
    ]);
  }, []);



  const removeCustomField = useCallback((id: string) => {
    setCustomFields((prev) => prev.filter((cf) => cf.id !== id));
  }, []);

  const updateCustomField = useCallback((id: string, field: Partial<CustomField>) => {
    setCustomFields((prev) => prev.map((cf) => {
      if (cf.id !== id) return cf;
      const updated = { ...cf, ...field };
      if (field.weightage !== undefined) {
        const w = Number(field.weightage);
        updated.weightage = isNaN(w) ? 0 : Math.max(0, Math.min(100, w));
      }
      return updated;
    }));
  }, []);

  // ── RFQ Info: Extra Fields from Settings (Flexi Fields) ──
  interface InfoExtraField {
    id: string;
    fieldKey: string;
    label: string;
    fieldType: string;
    value: string;
    file?: File | null;
    options?: string[];
    validationRules?: FlexiFieldValidationRules | null;
  }
  const [infoExtraFields, setInfoExtraFields] = useState<InfoExtraField[]>([]);
  const [showInfoFieldMenu, setShowInfoFieldMenu] = useState(false);

  const addInfoExtraField = useCallback((field: FormFieldConfig) => {
    setInfoExtraFields((prev) => [
      ...prev,
      {
        id: `ief_${Date.now()}`,
        fieldKey: field.fieldKey,
        label: field.label,
        fieldType: field.fieldType,
        value: '',
        file: null,
        options: field.options,
        validationRules: field.validationRules,
      },
    ]);
    setShowInfoFieldMenu(false);
  }, []);

  const removeInfoExtraField = useCallback((id: string) => {
    setInfoExtraFields((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const updateInfoExtraFieldValue = useCallback((id: string, value: string, file?: File | null) => {
    setInfoExtraFields((prev) =>
      prev.map((f) => (f.id === id ? { ...f, value, ...(file !== undefined ? { file } : {}) } : f))
    );
  }, []);

  const validateInfoExtraFields = useCallback((): string | null => {
    for (const ef of infoExtraFields) {
      const targetVal = ef.fieldType === 'file' || ef.fieldType === 'attachment' ? (ef.file ?? (ef.value || null)) : ef.value;
      const err = validateFlexiFieldValue(
        {
          label: ef.label,
          fieldType: ef.fieldType,
          options: ef.options,
          validationRules: ef.validationRules,
        },
        targetVal,
        { enforceRequired: true }
      );
      if (err) return err;
    }
    return null;
  }, [infoExtraFields]);

  // Close the Add Field menu when clicking outside
  useEffect(() => {
    if (!showInfoFieldMenu) return;
    const handler = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.create-rfq__add-field-container')) {
        setShowInfoFieldMenu(false);
      }
    };
    const timer = setTimeout(() => {
      document.addEventListener('click', handler);
    }, 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', handler);
    };
  }, [showInfoFieldMenu]);


  // ── Simple RFQ: Scoring Weightages ──
  const DEFAULT_SIMPLE_WEIGHTAGES = {
    price: { label: 'Pricing', weightage: 50 },
    vendorRating: { label: 'Quality', weightage: 20 },
    delivery: { label: 'Delivery Time', weightage: 15 },
    compliance: { label: 'Compliance', weightage: 15 },
  };

  const [simpleWeightages, setSimpleWeightages] = useState<Record<string, { label: string; weightage: number }>>(
    () => ({ ...DEFAULT_SIMPLE_WEIGHTAGES })
  );

  // Load saved weightage preferences from DB for new RFQ
  // Falls back to latest Simple RFQ parameters, then defaults
  useEffect(() => {
    if (isEditing) return;
    let cancelled = false;
    rfqService.getWeightagePreferences().then((prefs) => {
      if (cancelled) return;
      if (prefs && Object.keys(prefs).length > 0) {
        setSimpleWeightages(prefs);
        return;
      }
      // Fallback to latest Simple RFQ params
      rfqService.getLatestSimpleParams().then((params) => {
        if (cancelled || !params || params.length === 0) return;
        const weightages: Record<string, { label: string; weightage: number }> = {};
        const sysKeys = ['price', 'vendorRating', 'delivery', 'compliance'];
        for (const ep of params) {
          if (ep.sortOrder >= 0 && ep.sortOrder < sysKeys.length) {
            weightages[sysKeys[ep.sortOrder]] = { label: ep.parameterName, weightage: ep.weightage };
          }
        }
        if (Object.keys(weightages).length > 0) {
          setSimpleWeightages(weightages);
        }
      }).catch(() => {});
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [isEditing]);

  // ── Save weightage preferences to DB ──
  const [savingWeightages, setSavingWeightages] = useState(false);
  const [weightagesSaved, setWeightagesSaved] = useState(false);

  const handleSaveWeightages = useCallback(async () => {
    setSavingWeightages(true);
    setWeightagesSaved(false);
    try {
      await rfqService.saveWeightagePreferences(simpleWeightages);
      setWeightagesSaved(true);
      setTimeout(() => setWeightagesSaved(false), 2000);
    } catch {
      setSubmitError('Failed to save weightage preferences');
    } finally {
      setSavingWeightages(false);
    }
  }, [simpleWeightages]);

  // Also save weightage preferences when saving/submitting the full RFQ
  // (added inside handleSaveDraft and handleSubmit below)

  // ── Dynamic Category Addition (for Enterprise Evaluation) ──
  const addCategoryToEval = useCallback(() => {
    setEvalCategories((prev) => [
      ...prev,
      createCategory(`Category ${prev.length + 1}`),
    ]);
  }, []);



  const simpleWeightageTotal = useMemo(
    () =>
      Object.values(simpleWeightages).reduce((sum, p) => sum + p.weightage, 0) +
      customFields.filter((cf) => cf.fieldName.trim()).reduce((sum, cf) => sum + cf.weightage, 0),
    [simpleWeightages, customFields]
  );

  const updateSimpleWeightage = useCallback((key: string, weightage: number) => {
    setSimpleWeightages((prev) => ({
      ...prev,
      [key]: { ...prev[key], weightage: Math.max(0, Math.min(100, weightage)) },
    }));
  }, []);

  // ── Edit weightage label ──
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');

  const startEditWeightage = useCallback((key: string, label: string) => {
    setEditingKey(key);
    setEditingLabel(label);
  }, []);

  const saveEditWeightage = useCallback(() => {
    if (!editingKey || !editingLabel.trim()) return;
    setSimpleWeightages((prev) => ({
      ...prev,
      [editingKey]: { ...prev[editingKey], label: editingLabel.trim() },
    }));
    setEditingKey(null);
    setEditingLabel('');
  }, [editingKey, editingLabel]);

  const cancelEditWeightage = useCallback(() => {
    setEditingKey(null);
    setEditingLabel('');
  }, []);

  // ── Delete weightage ──
  const deleteWeightage = useCallback((key: string) => {
    setSimpleWeightages((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  // ── Reset weightages to defaults ──
  const resetSimpleWeightages = useCallback(() => {
    setSimpleWeightages({ ...DEFAULT_SIMPLE_WEIGHTAGES });
  }, []);

  // Form state — RFQ Details
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('Medium');
  const [supplierClass, setSupplierClass] = useState('');
  const [selectedItemClass, setSelectedItemClass] = useState('');
  const [department, setDepartment] = useState('');
  const [closingDate, setClosingDate] = useState('');

  // Form state — Line Items
  const [items, setItems] = useState<LineItem[]>([
    { id: 1, itemCode: '', itemName: '', itemClass: '', description: '', quantity: '', unit: '', expectedDate: '' },
  ]);

  const handleItemClassChange = useCallback((newClass: string) => {
    setSelectedItemClass(newClass);
    if (!newClass) {
      setSupplierClass('');
      setDepartment('');
      return;
    }
    const matched = itemClasses.find(
      (ic) => ic.name.toLowerCase() === newClass.trim().toLowerCase()
    );
    if (matched?.supplierClassName) {
      setSupplierClass(matched.supplierClassName);
      setDepartment(matched.supplierClassName);
    } else {
      setSupplierClass('');
      setDepartment('');
    }
  }, [itemClasses]);

  // ── Prefill from Requisition Consolidation Workbench ──
  useEffect(() => {
    if (editId) return;

    let prefill = (location.state as any) || null;
    if (!prefill?.fromConsolidation) {
      try {
        const stored = sessionStorage.getItem('heliflow_consolidation_rfq');
        if (stored) prefill = JSON.parse(stored);
      } catch {}
    }

    if (prefill?.fromConsolidation) {
      if (prefill.title) setTitle(prefill.title);
      if (prefill.department) {
        setDepartment(prefill.department);
      }
      if (prefill.supplierClass) {
        setSupplierClass(prefill.supplierClass);
      }
      const resolvedItemClass =
        prefill.itemClass ||
        prefill.items?.find((it: any) => it.itemClass)?.itemClass ||
        prefill.items?.find((it: any) => it.category)?.category ||
        prefill.supplierType ||
        '';

      if (resolvedItemClass) {
        const matched = itemClasses.find(
          (ic) => ic.name.toLowerCase() === resolvedItemClass.trim().toLowerCase()
        );
        if (matched) {
          setSelectedItemClass(matched.name);
          if (matched.supplierClassName) {
            setSupplierClass(matched.supplierClassName);
            setDepartment(matched.supplierClassName);
          }
        }
      }
      setDescription(prefill.description ? String(prefill.description).trim() : '');
      if (prefill.closingDate || prefill.deliveryDate || prefill.date) {
        const dStr = String(prefill.closingDate || prefill.deliveryDate || prefill.date).slice(0, 10);
        setClosingDate(dStr);
      }
      if (prefill.priority) {
        setPriority(prefill.priority);
      }
      if (Array.isArray(prefill.requisitionIds)) {
        setSourceRequisitionIds(prefill.requisitionIds);
      }
      if (Array.isArray(prefill.items) && prefill.items.length > 0) {
        const firstItemClass =
          prefill.items.find((it: any) => it.itemClass)?.itemClass ||
          prefill.items.find((it: any) => it.category)?.category ||
          resolvedItemClass;

        if (firstItemClass && !resolvedItemClass) {
          const matchedFirst = itemClasses.find(
            (ic) => ic.name.toLowerCase() === firstItemClass.trim().toLowerCase()
          );
          if (matchedFirst) {
            setSelectedItemClass(matchedFirst.name);
          }
        }
        const mappedItems = prefill.items.map((it: any, idx: number) => ({
          id: `item-${Date.now()}-${idx + 1}`,
          itemCode: it.itemCode || `ITEM-${String(idx + 1).padStart(3, '0')}`,
          itemName: it.itemName || '',
          itemClass: it.itemClass || it.category || firstItemClass || '',
          description: it.description || '',
          quantity: String(it.quantity || 1),
          unit: it.unit || 'pcs',
          expectedDate: it.expectedDate || '',
          preferredSupplierId: it.preferredSupplierId || undefined,
          preferredSupplierName: it.preferredSupplierName || it.preferredSupplier || undefined,
        }));
        setItems(consolidateLineItems(mappedItems));
      }
      try {
        sessionStorage.removeItem('heliflow_consolidation_rfq');
      } catch {}
    }
  }, [editId, location.state]);

  // When itemClasses are loaded or selectedItemClass is set, auto-match supplierClass if unselected or default
  useEffect(() => {
    if (!itemClasses || itemClasses.length === 0) return;

    // 1. If an Item Class is selected by user, auto-match and populate Supplier Class
    if (selectedItemClass) {
      const matched = itemClasses.find(
        (ic) => ic.name.toLowerCase() === selectedItemClass.trim().toLowerCase()
      );
      if (matched?.supplierClassName && (!supplierClass || supplierClass !== matched.supplierClassName)) {
        setSupplierClass(matched.supplierClassName);
        setDepartment(matched.supplierClassName);
      }
      return;
    }

    // 2. Only if RFQ was created from Requisition (sourceRequisitionIds):
    if (sourceRequisitionIds.length > 0) {
      const existingCls = items.find((it) => it.itemClass)?.itemClass;
      const matched = existingCls
        ? itemClasses.find((ic) => ic.name.toLowerCase() === existingCls.trim().toLowerCase())
        : null;

      if (matched) {
        setSelectedItemClass(matched.name);
        if (matched.supplierClassName) {
          setSupplierClass(matched.supplierClassName);
          setDepartment(matched.supplierClassName);
        }
      }
    }
  }, [selectedItemClass, supplierClass, itemClasses, sourceRequisitionIds.length, items]);

  const [inventoryItems, setInventoryItems] = useState<ItemMaster[]>([]);

  useEffect(() => {
    itemMasterService.list({ limit: 1000 }).then((res) => {
      const fetched = res.items || [];
      setInventoryItems(fetched);
      if (fetched.length > 0) {
        setItems((currentItems) =>
          currentItems.map((it) => {
            if (it.preferredSupplierName || it.preferredSupplierId) return it;
            const inv = fetched.find(
              (invItem) =>
                (it.itemCode && invItem.itemCode?.toLowerCase() === it.itemCode.trim().toLowerCase()) ||
                (it.itemName && invItem.itemName?.toLowerCase() === it.itemName.trim().toLowerCase())
            );
            if (inv && (inv.preferredSupplierName || inv.preferredSupplierId)) {
              return {
                ...it,
                preferredSupplierName: inv.preferredSupplierName || undefined,
                preferredSupplierId: inv.preferredSupplierId || undefined,
                itemClass: it.itemClass || inv.productClass || '',
              };
            }
            return it;
          })
        );
      }
    }).catch(() => {});
  }, []);

  const addItem = useCallback(() => {
    setItems((prev) => [
      ...prev,
      { id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, itemCode: '', itemName: '', description: '', quantity: '', unit: '', expectedDate: '' },
    ]);
  }, []);

  const removeItem = useCallback((id: number | string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((i) => i.id !== id) : prev));
  }, []);

  const updateItem = useCallback((id: number | string, field: keyof LineItem, value: string) => {
    setItems((prev) =>
      prev.map((i) => {
        if (i.id !== id) return i;
        const updated = { ...i, [field]: value };

        let matched: ItemMaster | undefined;
        if (field === 'itemCode' && value.trim()) {
          matched = inventoryItems.find(
            (s) => s.itemCode?.toLowerCase() === value.trim().toLowerCase()
          );
        } else if (field === 'itemName' && value.trim()) {
          matched = inventoryItems.find(
            (s) => s.itemName?.toLowerCase() === value.trim().toLowerCase()
          );
        }

        if (matched) {
          if (field === 'itemCode' && (!updated.itemName || updated.itemName === '')) {
            updated.itemName = matched.itemName;
          }
          if (field === 'itemName' && (!updated.itemCode || updated.itemCode === '')) {
            updated.itemCode = matched.itemCode;
          }
          if (!updated.description || updated.description === '') {
            updated.description = matched.description || '';
          }
          if (matched.productClass && (!updated.itemClass || updated.itemClass === '')) {
            updated.itemClass = matched.productClass;
          }
          if (matched.uom) {
            updated.unit = findMatchingUnit(matched.uom);
          }
          if (matched.preferredSupplierId) {
            updated.preferredSupplierId = matched.preferredSupplierId;
          }
          if (matched.preferredSupplierName) {
            updated.preferredSupplierName = matched.preferredSupplierName;
          }
        }
        return updated;
      })
    );
  }, [inventoryItems, findMatchingUnit]);

  const handleSelectInventoryItem = useCallback(
    (id: number | string, matched: ItemMaster) => {
      setItems((prev) =>
        prev.map((i) => {
          if (i.id !== id) return i;
          return {
            ...i,
            itemCode: matched.itemCode,
            itemName: matched.itemName,
            description: matched.description || i.description || '',
            unit: matched.uom ? findMatchingUnit(matched.uom) : i.unit || 'Pcs',
            itemClass: matched.productClass || i.itemClass || '',
            preferredSupplierId: matched.preferredSupplierId || undefined,
            preferredSupplierName: matched.preferredSupplierName || undefined,
          };
        })
      );
    },
    [findMatchingUnit]
  );

  // Form state — Vendors
  const [selectedVendors, setSelectedVendors] = useState<string[]>([]);
  const selectedDepartment = useMemo(
    () => departments.find((d) => d.name === department || d.name === supplierClass) || null,
    [departments, department, supplierClass]
  );

  // Collect all preferred suppliers from selected line items
  const preferredSuppliers = useMemo(() => {
    const list: { id?: string; name: string }[] = [];
    const seen = new Set<string>();

    items.forEach((it) => {
      let pName = it.preferredSupplierName?.trim();
      let pId = it.preferredSupplierId?.trim();

      // If not populated on line item directly, look up from inventoryItems
      if (!pName && !pId) {
        const inv = inventoryItems.find(
          (invItem) =>
            (it.itemCode && invItem.itemCode?.toLowerCase() === it.itemCode.trim().toLowerCase()) ||
            (it.itemName && invItem.itemName?.toLowerCase() === it.itemName.trim().toLowerCase())
        );
        if (inv?.preferredSupplierName?.trim() || inv?.preferredSupplierId?.trim()) {
          pName = inv.preferredSupplierName?.trim();
          pId = inv.preferredSupplierId?.trim();
        }
      }

      if (pName && !seen.has(pName.toLowerCase())) {
        seen.add(pName.toLowerCase());
        list.push({ id: pId, name: pName });
      } else if (pId && !seen.has(pId.toLowerCase())) {
        seen.add(pId.toLowerCase());
        list.push({ id: pId, name: '' });
      }
    });

    return list;
  }, [items, inventoryItems]);

  // Map preferred suppliers to VendorOption objects (using real vendor from availableVendors if present)
  const preferredVendorOptions = useMemo(() => {
    const result: VendorOption[] = [];
    const seenIds = new Set<string>();

    preferredSuppliers.forEach((ps) => {
      const pNameLower = ps.name ? ps.name.trim().toLowerCase() : '';
      const matched = availableVendors.find(
        (v) =>
          (ps.id && String(v.id).trim() === String(ps.id).trim()) ||
          (pNameLower && v.name.trim().toLowerCase() === pNameLower) ||
          (pNameLower && (v.name.toLowerCase().includes(pNameLower) || pNameLower.includes(v.name.toLowerCase())))
      );

      if (matched) {
        if (!seenIds.has(matched.id)) {
          seenIds.add(matched.id);
          result.push(matched);
        }
      } else if (ps.name) {
        const synthId = ps.id || `pref-${ps.name.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()}`;
        if (!seenIds.has(synthId)) {
          seenIds.add(synthId);
          result.push({
            id: synthId,
            name: ps.name,
            email: '',
            category: items.find((i) => i.preferredSupplierName === ps.name)?.itemClass || 'Preferred Supplier',
            initials: ps.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'PS',
            avatarMod: String(synthId.split('').reduce((s, c) => s + c.charCodeAt(0), 0) % 6 + 1),
            overallScore: undefined,
          });
        }
      }
    });

    return result;
  }, [preferredSuppliers, availableVendors, items]);

  // Auto-select newly added preferred supplier vendors
  const prevPreferredVendorIdsRef = useRef<string[]>([]);
  useEffect(() => {
    const currentPrefIds = preferredVendorOptions.map((v) => v.id);
    const prevPrefIds = prevPreferredVendorIdsRef.current;

    const newlyAdded = currentPrefIds.filter((id) => !prevPrefIds.includes(id));
    if (newlyAdded.length > 0) {
      setSelectedVendors((prev) => {
        const next = [...prev];
        newlyAdded.forEach((id) => {
          if (!next.includes(id)) {
            next.push(id);
          }
        });
        return next;
      });
    }

    prevPreferredVendorIdsRef.current = currentPrefIds;
  }, [preferredVendorOptions]);

  const departmentVendors = useMemo(() => {
    // ── ALWAYS include preferred vendors from line items ──
    const resultVendors: VendorOption[] = [...preferredVendorOptions];
    const seenIds = new Set<string>(resultVendors.map((v) => v.id));

    // ── "jb tak supplier class select naa kree tb tak sirf preffered supplier ka aana chaiye na vendor" ──
    // Only search and include vendors if supplierClass is chosen (or if user selected an item class in RFQ details)
    const targetSupplierClass = supplierClass?.trim();
    const targetItemClass = selectedItemClass?.trim();

    if (!targetSupplierClass && !targetItemClass) {
      return resultVendors;
    }

    availableVendors.forEach((vendor) => {
      if (!seenIds.has(vendor.id)) {
        const matchesSupplier = targetSupplierClass
          ? vendorMatchesSupplierClass(vendor, targetSupplierClass)
          : false;
        const matchesItem = targetItemClass
          ? vendorMatchesSupplierClass(vendor, targetItemClass)
          : false;

        if (matchesSupplier || matchesItem) {
          seenIds.add(vendor.id);
          resultVendors.push(vendor);
        }
      }
    });

    return resultVendors;
  }, [
    supplierClass,
    selectedItemClass,
    availableVendors,
    preferredVendorOptions,
  ]);

  useEffect(() => {
    const visibleVendorIds = new Set(departmentVendors.map((vendor) => vendor.id));
    setSelectedVendors((prev) => prev.filter((vendorId) => visibleVendorIds.has(vendorId)));
  }, [departmentVendors]);

  const toggleVendor = useCallback((vendorId: string) => {
    setSelectedVendors((prev) =>
      prev.includes(vendorId)
        ? prev.filter((id) => id !== vendorId)
        : [...prev, vendorId]
    );
  }, []);

  // ── Evaluation Categories ──
  const [evalCategories, setEvalCategories] = useState<EvalCategory[]>(() => cloneCats(PREDEFINED_EVAL_CATEGORIES));

  // ── Tender Templates (OCR-extracted from Company Settings) ──
  const [tenderTemplates, setTenderTemplates] = useState<CompanyTenderTemplate[]>([]);
  const [selectedTenderTemplateId, setSelectedTenderTemplateId] = useState<string>('');
  const [loadingTenderTemplates, setLoadingTenderTemplates] = useState(false);
  const tenderDefaultAppliedRef = useRef(false);

  const applyTenderTemplate = useCallback(
    (tpl: CompanyTenderTemplate, overwriteAll = false) => {
      setSelectedTenderTemplateId(tpl.id);

      const tplCats = Array.isArray(tpl.evaluationCategories) ? tpl.evaluationCategories : [];
      if (tplCats.length > 1) {
        setEvalCategories(
          tplCats.map((cat, cIdx) => ({
            id: `tender-cat-${Date.now()}-${cIdx}-${cat.name}`,
            name: cat.name,
            weightage: Number(cat.weightage) || 0,
            enabled: cat.enabled ?? true,
            expanded: false,
            subParameters: (cat.parameters || []).map((p, pIdx) => ({
              id: `tender-sp-${Date.now()}-${cIdx}-${pIdx}`,
              name: p.name,
              source: 'custom' as const,
              enabled: p.enabled ?? true,
              required: p.required ?? false,
              weightage: Number(p.weightage) || 0,
              maxScore: p.maxScore,
              description: p.description,
            })),
          }))
        );
        return;
      }

      const bizCat = tplCats.find(
        (c) => c.name.trim().toLowerCase() === 'business requirements'
      );

      let reqSubParams =
        bizCat && Array.isArray(bizCat.parameters) && bizCat.parameters.length > 0
          ? bizCat.parameters.map((p, pIdx) => ({
              id: `tender-biz-${Date.now()}-${pIdx}`,
              name: p.name,
              source: 'custom' as const,
              enabled: p.enabled ?? true,
              required: p.required ?? true,
              weightage: 0,
              maxScore: p.maxScore,
              description: p.description,
            }))
          : [];

      if (reqSubParams.length === 0 && tpl.businessRequirements?.trim()) {
        reqSubParams = tpl.businessRequirements
          .split(/\r?\n/)
          .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
          .filter((line) => line.length >= 3)
          .map((line, pIdx) => ({
            id: `tender-biz-${Date.now()}-${pIdx}`,
            name: line,
            source: 'custom' as const,
            enabled: true,
            required: true,
            weightage: 0,
            maxScore: undefined,
            description: undefined,
          }));
      }

      if (reqSubParams.length === 0) return;

      setEvalCategories((prev) => {
        const hasBiz = prev.some((c) => c.name.trim().toLowerCase() === 'business requirements');
        if (hasBiz) {
          return prev.map((c) => {
            if (c.name.trim().toLowerCase() !== 'business requirements') return c;
            const existingNames = new Set(c.subParameters.map((sp) => sp.name.trim().toLowerCase()));
            const merged = overwriteAll
              ? reqSubParams
              : [
                  ...c.subParameters,
                  ...reqSubParams.filter((sp) => !existingNames.has(sp.name.trim().toLowerCase())),
                ];
            return {
              ...c,
              enabled: true,
              expanded: false,
              subParameters: merged,
            };
          });
        }
        return [
          {
            id: `tender-cat-biz-${Date.now()}`,
            name: 'Business Requirements',
            weightage: 0,
            enabled: true,
            expanded: false,
            subParameters: reqSubParams,
          },
          ...prev,
        ];
      });
    },
    []
  );

  useEffect(() => {
    if (rfqMode !== 'TENDER') return;
    let cancelled = false;
    setLoadingTenderTemplates(true);
    companySettingsService
      .listTenderTemplates()
      .then((templates) => {
        if (cancelled) return;
        const active = (templates || []).filter((t) => t.isActive !== false);
        setTenderTemplates(active);
        if (!isEditing && !tenderDefaultAppliedRef.current && active.length > 0) {
          const def = active.find((t) => t.isDefault);
          if (def) {
            tenderDefaultAppliedRef.current = true;
            applyTenderTemplate(def, false);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingTenderTemplates(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rfqMode, isEditing, applyTenderTemplate]);

  const isBusinessReqs = (name: string) => name === 'Business Requirements';

  // ── Pure function: proportionally scale weightages to total 100% ──
  function normalizeCategoryWeightages(cats: EvalCategory[]): EvalCategory[] {
    const total = cats.reduce((sum, c) => {
      if (c.enabled && !isBusinessReqs(c.name)) return sum + c.weightage;
      return sum;
    }, 0);

    if (total === 0) return cats;

    const factor = 100 / total;
    const newCats = cats.map((c) => {
      if (!c.enabled || isBusinessReqs(c.name)) return c;
      return { ...c, weightage: Math.round(c.weightage * factor * 10) / 10 };
    });

    // Fix rounding so total is exactly 100
    const newTotal = newCats.reduce((sum, c) => {
      if (c.enabled && !isBusinessReqs(c.name)) return sum + c.weightage;
      return sum;
    }, 0);

    const diff = Math.round((100 - newTotal) * 10) / 10;
    if (Math.abs(diff) > 0.01) {
      const maxCat = newCats.reduce((max, c) =>
        c.enabled && !isBusinessReqs(c.name) && c.weightage > max.weightage ? c : max
      , newCats[0]);
      const maxIdx = newCats.findIndex((c) => c.id === maxCat.id);
      newCats[maxIdx] = { ...newCats[maxIdx], weightage: Math.round((newCats[maxIdx].weightage + diff) * 10) / 10 };
    }

    return newCats;
  }

  // Category-level weightage validation is intentionally skipped.
  // Backend computeEnterpriseEvaluation normalizes scores regardless of total.
  // Sub-parameter weightage validation is handled by RfqEvaluationPanel internally.

  const buildPayload = useCallback((
    startLevelNumber?: number,
    overrideStartPoint?: 'ORIGINATOR' | 'L1_USER',
    overrideQuotationMode?: 'DIRECT_X_ONLY' | 'FULL_CHAIN'
  ): CreateRfqPayload | null => {
    if (!title.trim()) return null;
    const validItems = items.filter((i) => i.itemName.trim() && i.quantity);
    if (!validItems.length) return null;
    if (validItems.some((i) => !i.unit.trim())) return null;

    const enabledCats = normalizeCategoryWeightages(
      evalCategories.filter((c) => c.enabled && c.weightage > 0)
    );

    const savedBranch = typeof window !== 'undefined' ? localStorage.getItem('heliflow_active_branch_id') : null;
    const branchId = savedBranch && savedBranch !== 'ALL' && savedBranch.trim() !== '' ? savedBranch.trim() : undefined;

    return {
      title: title.trim(),
      description: description.trim() || undefined,
      priority,
      branchId,
      requisitionIds: sourceRequisitionIds.length > 0 ? sourceRequisitionIds : undefined,
      department: supplierClass || department || undefined,
      departmentId: selectedDepartment?.id,
      supplierClass: supplierClass || undefined,
      itemClass: selectedItemClass || undefined,
      closingDate: closingDate || undefined,
      currency: companyDefaultCurrency,
      rfqType: rfqMode === 'TENDER' ? 'TENDER' : 'RFQ',
      isOpenToAll,
      customSlug: normalizedCustomSlug || undefined,
      customUrl: normalizedCustomSlug
        ? `${appOriginHost}/${normalizedCustomSlug}`
        : undefined,
      startLevelNumber,
      rfqApprovalStartPoint: overrideStartPoint || rfqApprovalStartPoint,
      quotationApprovalMode: overrideQuotationMode || quotationApprovalMode,
      quotationXUserRole,
      items: validItems.map((i) => ({
        itemCode: i.itemCode?.trim() || undefined,
        itemName: i.itemName.trim(),
        itemClass: i.itemClass || selectedItemClass || undefined,
        description: i.description.trim() || undefined,
        quantity: parseInt(i.quantity, 10) || 1,
        unit: i.unit,
        expectedDate: i.expectedDate || undefined,
      })),
      vendorIds: selectedVendors.length ? selectedVendors : undefined,
      customFields: rfqMode === 'RFQ' && customFields.length > 0
        ? customFields.filter((cf) => cf.fieldName.trim()).map((cf) => ({
            fieldName: cf.fieldName.trim(),
            fieldType: cf.fieldType,
            required: cf.required,
            weightage: cf.weightage,
          }))
        : undefined,


      evaluationParameters: (() => {
        if (rfqMode === 'RFQ') {
          return [
            ...Object.entries(simpleWeightages).map(([key, param]) => ({
              parameterName: param.label,
              parameterType: 'system' as const,
              weightage: param.weightage,
              active: true,
              sortOrder: ['price', 'vendorRating', 'delivery', 'compliance'].indexOf(key),
            })),
            ...customFields
              .filter((cf) => cf.fieldName.trim() && cf.weightage > 0)
              .map((cf, i) => ({
                parameterName: cf.fieldName.trim(),
                parameterType: 'custom' as const,
                weightage: cf.weightage,
                active: true,
                sortOrder: 10 + i,
              })),
          ];
        }

        if (rfqMode === 'TENDER' && enabledCats.length) {
          return enabledCats.flatMap((cat) =>
            cat.subParameters
              .filter((p) => p.enabled)
              .map((p) => ({
                parameterName: `${cat.name} > ${p.name}`,
                parameterType: p.source === 'predefined' ? 'system' : 'custom',
                weightage: cat.weightage,
                active: true,
              }))
          );
        }

        return undefined;
      })(),            evaluationCategories: rfqMode === 'TENDER' && enabledCats.length
        ? toEvalCategoryDTO(enabledCats)
        : undefined,
      // Bid Security — customer just says what's required, vendor fills details
      bidSecurityRequired: Boolean(bidSecurityEnabled),
      bidBondRequired: Boolean(bidBondEnabled),
      bidSecurityMinValue: bidSecurityEnabled && bidSecurityMinValue ? parseFloat(bidSecurityMinValue) : null,
      bidSecurityMinCurrency: bidSecurityEnabled && bidSecurityMinCurrency ? bidSecurityMinCurrency : null,
      bidSecurityMinValidity: bidSecurityEnabled && bidSecurityMinValidity ? parseInt(bidSecurityMinValidity, 10) : null,
      bidBondMinValue: bidBondEnabled && bidBondMinValue ? parseFloat(bidBondMinValue) : null,
      bidBondMinCurrency: bidBondEnabled && bidBondMinCurrency ? bidBondMinCurrency : null,
      bidBondMinValidity: bidBondEnabled && bidBondMinValidity ? parseInt(bidBondMinValidity, 10) : null,
      flexiFields: infoExtraFields.length > 0
        ? infoExtraFields.map((ef) => ({
            fieldKey: ef.fieldKey,
            label: ef.label,
            fieldType: ef.fieldType,
            value: ef.value || '',
            ...(ef.options && ef.options.length > 0 ? { options: ef.options } : {}),
            ...(ef.validationRules ? { validationRules: ef.validationRules } : {}),
          }))
        : undefined,
    };
  }, [title, description, priority, supplierClass, selectedItemClass, department, selectedDepartment, closingDate, companyDefaultCurrency, items, selectedVendors, evalCategories, rfqMode, customFields, infoExtraFields, simpleWeightages, bidSecurityMinValue, bidSecurityMinCurrency, bidSecurityMinValidity, bidBondMinValue, bidBondMinCurrency, bidBondMinValidity, rfqApprovalStartPoint, quotationApprovalMode, quotationXUserRole]);


  const saveEvalCategories = useCallback(async (rfqId: string) => {
    if (rfqMode === 'TENDER') {
      await rfqService.saveEvaluationCategories(rfqId, toEvalCategoryDTO(normalizeCategoryWeightages(evalCategories)));
    } else {
      await rfqService.saveEvaluationCategories(rfqId, []);
    }
  }, [evalCategories, rfqMode]);

  const syncVendors = async (rfqId: string, newVendorIds: string[]) => {
    const current = await rfqService.getById(rfqId);
    const currentIds = current?.vendors.map((v) => v.id) || [];
    const toRemove = currentIds.filter((id) => !newVendorIds.includes(id));
    const toAdd = newVendorIds.filter((id) => !currentIds.includes(id));
    for (const vid of toRemove) {
      await rfqService.removeVendor(rfqId, vid);
    }
    if (toAdd.length > 0) {
      await rfqService.addVendors(rfqId, toAdd);
    }
  };

  const validateSimpleWeightage = useCallback((): boolean => {
    if (Math.abs(simpleWeightageTotal - 100) > 0.01) {
      const diff = 100 - simpleWeightageTotal;
      const msg = simpleWeightageTotal > 100
        ? `RFQ weightage total is ${simpleWeightageTotal}% — exceeds 100%. Reduce some weightages.`
        : `RFQ weightage total is ${simpleWeightageTotal}% — needs to be exactly 100%. Distribute remaining ${diff.toFixed(0)}% among parameters.`;
      setSimpleWeightageError(msg);
      return false;
    }
    return true;
  }, [simpleWeightageTotal]);

  const handleSaveDraft = async () => {
    setPendingAction('draft');
    setShowLevelPrompt(true);
  };

  const executeSaveDraft = async (
    startLevelNumber?: number,
    startPoint?: 'ORIGINATOR' | 'L1_USER',
    mode?: 'DIRECT_X_ONLY' | 'FULL_CHAIN'
  ) => {
    setSimpleWeightageError(null);
    if (rfqMode === 'RFQ' && !validateSimpleWeightage()) return;
    const extraErr = validateInfoExtraFields();
    if (extraErr) {
      setSubmitError(extraErr);
      return;
    }
    const payload = buildPayload(startLevelNumber, startPoint, mode);
    if (!payload) {
      setSubmitError('Enter a title, unit, and at least one line item with quantity.');
      return;
    }
    setSavingDraft(true);
    setSubmitError(null);
    try {
      if (isEditing && editId) {
        await rfqService.update(editId, { ...payload, isDraft: true });
        await Promise.all([
          saveEvalCategories(editId),
          payload.vendorIds ? syncVendors(editId, payload.vendorIds) : Promise.resolve(),
          rfqService.saveWeightagePreferences(simpleWeightages).catch(() => {})
        ]);
        setSuccessMsg('RFQ draft updated successfully!');
      } else {
        const created = await rfqService.create({ ...payload, isDraft: true });
        const createdId = (created as { id?: string })?.id;
        if (createdId) {
          await Promise.all([
            saveEvalCategories(createdId),
            rfqService.saveWeightagePreferences(simpleWeightages).catch(() => {})
          ]);
        }
        setSuccessMsg('RFQ saved as draft successfully!');
      }
      invalidateApiCache('/rfqs');
      queryClient.invalidateQueries({ queryKey: ['svc'] });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('heliflow:rfq-updated'));
        window.dispatchEvent(new CustomEvent('heliflow:approval-updated'));
      }
      setTimeout(() => {
        invalidateApiCache('/rfqs');
        queryClient.invalidateQueries({ queryKey: ['svc'] });
        navigate('/rfq');
      }, 800);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save RFQ');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleSubmit = async () => {
    setPendingAction('submit');
    setShowLevelPrompt(true);
  };

  const executeSubmit = async (
    startLevelNumber?: number,
    startPoint?: 'ORIGINATOR' | 'L1_USER',
    mode?: 'DIRECT_X_ONLY' | 'FULL_CHAIN'
  ) => {
    setSimpleWeightageError(null);
    if (rfqMode === 'RFQ' && !validateSimpleWeightage()) return;
    const extraErr = validateInfoExtraFields();
    if (extraErr) {
      setSubmitError(extraErr);
      return;
    }
    const payload = buildPayload(startLevelNumber, startPoint, mode);
    if (!payload) {
      setSubmitError('Enter a title, unit, and at least one line item with quantity.');
      return;
    }
    if (!isOpenToAll && !selectedVendors.length) {
      setSubmitError('Select at least one vendor to send invitation emails, or enable "Open to All Vendors".');
      return;
    }
    setSendingEmail(true);
    setSubmitError(null);
    try {
      let rfqResult: any;
      if (isEditing && editId) {
        rfqResult = await rfqService.update(editId, { ...payload, vendorIds: selectedVendors, isDraft: false });
        await Promise.all([
          saveEvalCategories(editId),
          syncVendors(editId, selectedVendors),
          rfqService.saveWeightagePreferences(simpleWeightages).catch(() => {})
        ]);
      } else {
        rfqResult = await rfqService.create({ ...payload, vendorIds: selectedVendors, isDraft: false });
        const createdId = (rfqResult as { id?: string })?.id;
        if (!createdId) throw new Error('RFQ created but no id returned');
        await Promise.all([
          saveEvalCategories(createdId),
          rfqService.saveWeightagePreferences(simpleWeightages).catch(() => {})
        ]);
      }

      invalidateApiCache('/rfqs');
      queryClient.invalidateQueries({ queryKey: ['svc'] });

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('heliflow:rfq-updated'));
        window.dispatchEvent(new CustomEvent('heliflow:approval-updated'));
      }

      const rfqStatus = rfqResult?.status;
      const rfqNum = rfqResult?.rfqNumber || payload.rfqNumber || 'RFQ';
      const isOriginatorSkip = (startPoint || rfqApprovalStartPoint) === 'ORIGINATOR';

      // If internal approval workflow is active and RFQ is PENDING_APPROVAL and NOT ORIGINATOR skip
      if (rfqStatus === 'PENDING_APPROVAL' && !isOriginatorSkip) {
        setApprovalSubmittedRfq({
          number: rfqNum,
          levelNumber: startLevelNumber || 1,
          isApprovalChain: true,
        });
        return;
      }

      // If status is not already SENT (backend auto-dispatches on ORIGINATOR self-approval), send to vendors
      if (rfqStatus !== 'SENT') {
        const sendResult = await rfqService.send(rfqResult.id || editId).catch(() => null);
        if (sendResult?.emailFailures?.length) {
          setSubmitError(
            `RFQ created and sent, but some emails failed: ${sendResult.emailFailures.join('; ')}.`
          );
          return;
        }
      }

      setApprovalSubmittedRfq({
        number: rfqNum,
        levelNumber: 1,
        isApprovalChain: false,
        vendorCount: selectedVendors.length,
      });
    } catch (err) {
      const isOriginatorSkip = (startPoint || rfqApprovalStartPoint) === 'ORIGINATOR';
      const msg = err instanceof Error ? err.message : 'Failed to submit RFQ';
      if ((msg.includes('PENDING_APPROVAL') || msg.includes('APPROVAL_REQUIRED')) && !isOriginatorSkip) {
        setApprovalSubmittedRfq({
          number: payload.rfqNumber || 'RFQ',
          levelNumber: startLevelNumber || 1,
          isApprovalChain: true,
        });
      } else {
        setSubmitError(msg);
      }
    } finally {
      setSendingEmail(false);
    }
  };

  if (loadingRfq) {
    return <PageSkeleton />;
  }

  return (
    <div className="create-rfq">
      {/* ── Header ─────────────────────────────────────────── */}
      <div className="create-rfq__header">
        <button className="create-rfq__back" onClick={() => navigate('/rfq')}>
          <ArrowLeft size={18} />
        </button>
        <div className="create-rfq__header-text">
          <h1>{isEditing ? (currentRfq?.status === 'RETURNED' || currentRfq?.status === 'RE_REVIEW' || currentRfq?.status === 'RETURN_FOR_RE_REVIEW' ? 'Edit & Resubmit RFQ' : 'Edit RFQ') : 'Create New RFQ'}</h1>
          <p>{isEditing ? (currentRfq?.status === 'RETURNED' || currentRfq?.status === 'RE_REVIEW' || currentRfq?.status === 'RETURN_FOR_RE_REVIEW' ? 'Review feedback, update the RFQ details or items, and resubmit for approval' : 'Update the RFQ details, items, or vendors') : 'Fill in the details to create a new Request for Quotation'}</p>
        </div>

        {/* ── Mode Toggle ── */}
        <div className="create-rfq__mode-tabs">
          <button
            className={`create-rfq__mode-btn ${rfqMode === 'RFQ' ? 'create-rfq__mode-btn--active' : ''}`}
            onClick={() => setRfqMode('RFQ')}
          >
            <FileText size={14} />
            RFQ
          </button>
          <button
            className={`create-rfq__mode-btn ${rfqMode === 'TENDER' ? 'create-rfq__mode-btn--active' : ''}`}
            onClick={() => setRfqMode('TENDER')}
          >
            <Settings size={14} />
            Tender
          </button>
        </div>
      </div>

      {/* ── Returned for Revision Warning Banner ── */}
      {returnFeedback && (
        <div style={{
          margin: '0 0 16px',
          padding: '14px 16px',
          borderRadius: 8,
          background: 'rgba(217, 119, 6, 0.08)',
          border: '1px solid rgba(217, 119, 6, 0.3)',
          display: 'flex',
          alignItems: 'flex-start',
          gap: 12,
        }}>
          <RotateCcw size={20} style={{ color: '#d97706', marginTop: 2, flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#d97706', display: 'flex', alignItems: 'center', gap: 8 }}>
              Returned for Revision
              {returnFeedback.levelNumber && (
                <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 12, background: 'rgba(217, 119, 6, 0.15)', color: '#b45309' }}>
                  Level {returnFeedback.levelNumber}
                </span>
              )}
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary, #4b5563)' }}>
              This RFQ was returned by {returnFeedback.approver ? <strong>{returnFeedback.approver}</strong> : 'the approver'}. Please make the necessary revisions below and click Submit to resubmit for approval.
            </p>
            {returnFeedback.comment && (
              <div style={{
                marginTop: 8,
                padding: '8px 12px',
                borderRadius: 6,
                background: 'rgba(255, 255, 255, 0.7)',
                border: '1px solid rgba(217, 119, 6, 0.2)',
                fontSize: 13,
                fontStyle: 'italic',
                color: '#1f2937',
              }}>
                &ldquo;{returnFeedback.comment}&rdquo;
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── RFQ Details ──────────────────────────────────── */}
      <div className="create-rfq__card">
        <div className="create-rfq__card-header">
          <FileText size={18} />
          RFQ Information
        </div>
        <div className="create-rfq__card-body">
          <div className="create-rfq__form-grid">
            <div className="create-rfq__field create-rfq__field--full">
              <label className="create-rfq__label">
                Title <span className="create-rfq__label-required">*</span>
              </label>
              <input
                className="create-rfq__input"
                type="text"
                placeholder="e.g. Office Furniture Procurement — Q2 2024"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="create-rfq__field create-rfq__field--full">
              <label className="create-rfq__label">Description</label>
              <textarea
                className="create-rfq__textarea"
                placeholder="Provide a detailed description of the procurement requirement..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="create-rfq__field">
              <label className="create-rfq__label">
                Priority <span className="create-rfq__label-required">*</span>
              </label>
              <select
                className="create-rfq__select"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>

            <div className="create-rfq__field">
              <label className="create-rfq__label">
                Item Class
              </label>
              <select
                className="create-rfq__select"
                value={selectedItemClass}
                onChange={(e) => handleItemClassChange(e.target.value)}
              >
                <option value="">Select item class (optional)</option>
                {itemClasses.filter((ic) => ic.isActive).map((ic) => (
                  <option key={ic.id} value={ic.name}>
                    {ic.name}{ic.supplierClassName ? ` → (${ic.supplierClassName})` : ''}
                  </option>
                ))}
              </select>
              {selectedItemClass && (() => {
                const matched = itemClasses.find((ic) => ic.name.toLowerCase() === selectedItemClass.trim().toLowerCase());
                return matched?.supplierClassName ? (
                  <span className="create-rfq__hint text-xs text-primary font-medium mt-1">
                    ⚡ Auto-matched Supplier Class: <strong>{matched.supplierClassName}</strong>
                  </span>
                ) : null;
              })()}
            </div>

            <div className="create-rfq__field">
              <label className="create-rfq__label">
                Supplier Class <span className="create-rfq__label-required">*</span>
              </label>
              <select
                className="create-rfq__select"
                value={supplierClass}
                onChange={(e) => {
                  setSupplierClass(e.target.value);
                  setDepartment(e.target.value);
                }}
              >
                <option value="">Select supplier class</option>
                {supplierClasses.map((sc) => (
                  <option key={sc.id} value={sc.name}>
                    {sc.name} {sc.code ? `(${sc.code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="create-rfq__field">
              <label className="create-rfq__label">
                Closing Date <span className="create-rfq__label-required">*</span>
              </label>
              <input
                className="create-rfq__input"
                type="date"
                value={closingDate ? String(closingDate).slice(0, 10) : ''}
                onChange={(e) => setClosingDate(e.target.value)}
              />
              <span className="create-rfq__hint">Last date for vendors to submit quotations</span>
            </div>

            {/* ── Extra Fields from Settings ── */}
            {infoExtraFields.map((ef) => {
              const rules = ef.validationRules || {};
              const fieldTarget = ef.fieldType === 'file' || ef.fieldType === 'attachment' ? (ef.file ?? (ef.value || null)) : ef.value;
              const fieldError = (ef.value || ef.file)
                ? validateFlexiFieldValue(
                    { label: ef.label, fieldType: ef.fieldType, options: ef.options, validationRules: rules },
                    fieldTarget,
                    { enforceRequired: false }
                  )
                : null;
              const hints = formatFlexiValidationSummary(ef.fieldType, rules, ef.options);
              const dateBounds = ef.fieldType === 'date' ? resolveFlexiDateBounds(rules) : {};
              return (
              <div key={ef.id} className="create-rfq__field">
                <label className="create-rfq__label" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  {ef.label === '' ? (
                    <input
                      type="text"
                      autoFocus
                      placeholder="Field label..."
                      style={{
                        flex: 1,
                        padding: '2px 6px',
                        border: 'none',
                        borderBottom: '1px solid var(--primary-500)',
                        background: 'transparent',
                        color: 'var(--text-primary)',
                        fontSize: 14,
                        fontWeight: 600,
                        fontFamily: 'inherit',
                        outline: 'none',
                      }}
                      onChange={(e) =>
                        setInfoExtraFields((prev) =>
                          prev.map((f) => (f.id === ef.id ? { ...f, label: e.target.value } : f))
                        )
                      }
                    />
                  ) : (
                    <span>
                      {ef.label}
                      {rules.required === true && <span className="create-rfq__label-required"> *</span>}
                    </span>
                  )}
                  <button
                    onClick={() => removeInfoExtraField(ef.id)}
                    title="Remove field"
                    style={{
                      width: 20, height: 20, borderRadius: 'var(--radius-sm)',
                      border: 'none', background: 'transparent',
                      color: 'var(--text-placeholder)', cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      padding: 0, flexShrink: 0,
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.color = '#dc2626'}
                    onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-placeholder)'}
                  >
                    <Trash2 size={12} />
                  </button>
                </label>
                {ef.fieldType === 'file' || ef.fieldType === 'attachment' ? (
                  <input
                    className="create-rfq__input"
                    type="file"
                    accept={(rules.allowedFileTypes && rules.allowedFileTypes.length > 0 ? rules.allowedFileTypes : DEFAULT_FLEXI_ALLOWED_FILE_TYPES).join(',')}
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      updateInfoExtraFieldValue(ef.id, f?.name || '', f);
                    }}
                  />
                ) : ef.fieldType === 'number' || ef.fieldType === 'numerical' ? (
                  <input
                    className="create-rfq__input"
                    type="text"
                    inputMode={rules.allowDecimal ? 'decimal' : 'numeric'}
                    minLength={rules.minLength}
                    maxLength={rules.maxLength}
                    value={ef.value}
                    placeholder={`Enter ${ef.label.toLowerCase() || (rules.allowDecimal ? 'number' : 'numbers only')}`}
                    onChange={(e) => updateInfoExtraFieldValue(ef.id, sanitizeFlexiFieldInput('number', e.target.value, rules))}
                  />
                ) : ef.fieldType === 'alphabetical' || ef.fieldType === 'alphabetic' ? (
                  <input
                    className="create-rfq__input"
                    type="text"
                    minLength={rules.minLength}
                    maxLength={rules.maxLength}
                    value={ef.value}
                    placeholder={`Enter ${ef.label.toLowerCase() || 'letters only'}`}
                    onChange={(e) => updateInfoExtraFieldValue(ef.id, sanitizeFlexiFieldInput('alphabetical', e.target.value, rules))}
                  />
                ) : ef.fieldType === 'alphanumeric' ? (
                  <input
                    className="create-rfq__input"
                    type="text"
                    minLength={rules.minLength}
                    maxLength={rules.maxLength}
                    value={ef.value}
                    placeholder={`Enter ${ef.label.toLowerCase() || 'letters & numbers'}`}
                    onChange={(e) => updateInfoExtraFieldValue(ef.id, sanitizeFlexiFieldInput('alphanumeric', e.target.value, rules))}
                  />
                ) : ef.fieldType === 'dropdown' ? (
                  <select
                    className="create-rfq__input"
                    value={ef.value}
                    onChange={(e) => updateInfoExtraFieldValue(ef.id, e.target.value)}
                  >
                    <option value="">-- Select {ef.label || 'Option'} --</option>
                    {(ef.options || []).map((opt, optIdx) => (
                      <option key={optIdx} value={opt}>{opt}</option>
                    ))}
                  </select>
                ) : ef.fieldType === 'checkbox' ? (
                  ef.options && ef.options.length > 1 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, paddingTop: 6 }}>
                      {(() => {
                        const selectedList = ef.value ? ef.value.split(',').map((s) => s.trim()).filter(Boolean) : [];
                        return ef.options.map((opt, optIdx) => {
                          const isChecked = selectedList.includes(opt);
                          const optDisabled = isCheckboxOptionDisabled(selectedList.length, isChecked, rules);
                          return (
                            <label key={optIdx} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: optDisabled ? 'not-allowed' : 'pointer', opacity: optDisabled ? 0.5 : 1, fontSize: 14, color: 'var(--text-primary)' }}>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={optDisabled}
                                onChange={(e) => updateInfoExtraFieldValue(ef.id, toggleMultiCheckboxOption(ef.value, opt, e.target.checked, rules))}
                                style={{ width: 16, height: 16, cursor: optDisabled ? 'not-allowed' : 'pointer' }}
                              />
                              <span>{opt}</span>
                            </label>
                          );
                        });
                      })()}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 38 }}>
                      <input
                        type="checkbox"
                        id={`ief_chk_${ef.id}`}
                        checked={ef.value === 'Yes'}
                        onChange={(e) => updateInfoExtraFieldValue(ef.id, e.target.checked ? 'Yes' : 'No')}
                        style={{ width: 18, height: 18, cursor: 'pointer' }}
                      />
                      <label htmlFor={`ief_chk_${ef.id}`} style={{ cursor: 'pointer', fontSize: 14, color: 'var(--text-primary)' }}>
                        {ef.options?.[0] || ef.label || 'Checked'}
                      </label>
                    </div>
                  )
                ) : ef.fieldType === 'date' ? (
                  <input
                    className="create-rfq__input"
                    type="date"
                    min={dateBounds.minDate}
                    max={dateBounds.maxDate}
                    value={ef.value}
                    onChange={(e) => updateInfoExtraFieldValue(ef.id, e.target.value)}
                  />
                ) : (
                  <input
                    className="create-rfq__input"
                    type="text"
                    minLength={rules.minLength}
                    maxLength={rules.maxLength}
                    value={ef.value}
                    placeholder={`Enter ${ef.label.toLowerCase() || 'value'}`}
                    onChange={(e) => updateInfoExtraFieldValue(ef.id, sanitizeFlexiFieldInput(ef.fieldType, e.target.value, rules))}
                  />
                )}
                {fieldError ? (
                  <span className="create-rfq__hint" style={{ color: '#dc2626' }}>{fieldError}</span>
                ) : hints.length > 0 ? (
                  <span className="create-rfq__hint">{hints.join(' • ')}</span>
                ) : null}
              </div>
              );
            })}

            {/* ── Add Field Button (inside grid, full-width row) ── */}
            <div className="create-rfq__field create-rfq__field--full" style={{ paddingTop: 4 }}>
              <div className="create-rfq__add-field-container" style={{ position: 'relative', display: 'inline-block' }}>
                <button

                  onClick={(e) => { e.stopPropagation(); setShowInfoFieldMenu((v) => !v); }}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    padding: '6px 0', border: 'none', background: 'transparent',
                    color: 'var(--primary-500)', fontSize: 14, fontWeight: 600,
                    cursor: 'pointer', fontFamily: 'inherit', outline: 'none',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.75')}
                  onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
                >
                  <Plus size={14} />
                  Add Field
                </button>

                {showInfoFieldMenu && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      left: 0,
                      zIndex: 1000,
                      background: 'var(--surface-card, #1e2530)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-md)',
                      boxShadow: '0 12px 36px rgba(0,0,0,0.35)',
                      minWidth: 280,
                      maxHeight: 320,
                      overflowY: 'auto',
                    }}
                  >
                    {/* Case 1: No fields configured in Settings */}
                    {preconfiguredRfqFields.length === 0 && (
                      <div style={{
                        padding: '24px 18px',
                        textAlign: 'center',
                        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
                      }}>
                        <div style={{
                          width: 40, height: 40, borderRadius: '50%',
                          background: 'var(--surface-elevated, #1a2029)',
                          border: '1px solid var(--border)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          <Plus size={18} style={{ color: 'var(--text-placeholder)' }} />
                        </div>
                        <div>
                          <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                            No field is created yet
                          </p>
                          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                            Go to <strong>Settings → Form Fields</strong> to create fields for RFQ Information.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Case 2: Fields exist — list them */}
                    {preconfiguredRfqFields.length > 0 && (
                      <>
                        <div style={{
                          padding: '10px 14px 8px',
                          fontSize: 12, fontWeight: 700,
                          color: 'var(--text-placeholder)',
                          textTransform: 'uppercase', letterSpacing: '0.5px',
                          borderBottom: '1px solid var(--border)',
                        }}>
                          Form Settings Fields
                        </div>
                        {preconfiguredRfqFields
                          .filter((f) => f.isVisible !== false && !infoExtraFields.some((ef) => ef.fieldKey === f.fieldKey))
                          .map((f) => (
                            <button
                              key={f.fieldKey}
                              onClick={() => addInfoExtraField(f)}
                              style={{
                                display: 'flex', alignItems: 'center', gap: 10,
                                width: '100%', padding: '10px 14px',
                                border: 'none', borderBottom: '1px solid var(--border)',
                                background: 'transparent',
                                color: 'var(--text-primary)', fontSize: 14,
                                cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
                                transition: 'background 0.15s',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--surface-hover, rgba(255,255,255,0.06))')}
                              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                            >
                              <span style={{
                                width: 26, height: 26, borderRadius: 'var(--radius-sm)',
                                background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.12)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                              }}>
                                <Plus size={13} style={{ color: 'var(--primary-500)' }} />
                              </span>
                              <span style={{ flex: 1, fontWeight: 500 }}>{f.label}</span>
                              <span style={{
                                fontSize: 11, fontWeight: 600,
                                color: 'var(--primary-500)',
                                background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.12)',
                                padding: '2px 7px', borderRadius: 10,
                                textTransform: 'capitalize',
                              }}>{f.fieldType}</span>
                            </button>
                          ))}
                        {preconfiguredRfqFields.filter((f) => f.isVisible !== false && !infoExtraFields.some((ef) => ef.fieldKey === f.fieldKey)).length === 0 && (
                          <div style={{ padding: '14px', fontSize: 13, color: 'var(--text-secondary)', textAlign: 'center' }}>
                            All configured settings fields have been added.
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Custom Shareable URL (Normal RFQ & Tender) ─────── */}
      <div className="create-rfq__card">
        <div className="create-rfq__card-body" style={{ paddingTop: 16, paddingBottom: 16 }}>
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 'var(--radius-md)',
              background: 'rgba(16, 126, 62, 0.05)',
              border: '1px solid rgba(16, 126, 62, 0.22)',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>
              {rfqMode === 'TENDER' ? 'Custom Tender URL' : 'Custom RFQ URL'} (
              {isOpenToAll ? 'Open to All Vendors' : 'Restricted to Selected Vendors Only'})
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flex: '1 1 320px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  overflow: 'hidden',
                }}
              >
                <span
                  style={{
                    padding: '8px 10px',
                    background: 'rgba(15, 23, 42, 0.05)',
                    borderRight: '1px solid var(--border)',
                    fontSize: 13,
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {appOriginHost}/
                </span>
                <input
                  type="text"
                  value={customSlug}
                  onChange={(e) => setCustomSlug(e.target.value)}
                  placeholder={rfqMode === 'TENDER' ? 'Enter tender name' : 'Enter RFQ link name'}
                  style={{
                    flex: 1,
                    padding: '8px 10px',
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    color: 'var(--text-primary)',
                    fontSize: 13,
                    fontFamily: 'inherit',
                  }}
                />
              </div>
              {normalizedCustomSlug && (
                <button
                  type="button"
                  onClick={() => {
                    const shareUrl = `${window.location.origin}/${encodeURIComponent(normalizedCustomSlug)}`;
                    navigator.clipboard?.writeText(shareUrl);
                    setCopiedTenderLink(true);
                    setTimeout(() => setCopiedTenderLink(false), 2000);
                  }}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border)',
                    background: 'var(--surface)',
                    color: 'var(--text-primary)',
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {copiedTenderLink ? 'Copied Link!' : 'Copy Vendor Link'}
                </button>
              )}
            </div>
            {normalizedCustomSlug && (
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6 }}>
                Shareable URL: <strong>{appOriginHost}/{normalizedCustomSlug}</strong> &middot;{' '}
                {isOpenToAll
                  ? 'Open to all vendors (strictly 1 submission per email ID; syncs to Vendor Portal in real-time).'
                  : 'Multi-tenant & restricted to selected vendors only (syncs to Vendor Portal in real-time).'}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Enterprise Evaluation (Tender only) ─────── */}
      {rfqMode === 'TENDER' && (
        <div className="create-rfq__card">
          <div className="create-rfq__card-header">
            <Settings size={18} />
            Enterprise Evaluation
            <span style={{ marginLeft: 'auto', fontSize: 14, fontWeight: 500, color: 'var(--text-secondary)' }}>
              {evalCategories.length} categories
            </span>
          </div>
          <div className="create-rfq__card-body">

            {/* ── OCR Tender Template Selector (from Company Settings) ── */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 10,
                padding: '12px 14px',
                marginBottom: 16,
                borderRadius: 'var(--radius-md)',
                background: 'rgba(14, 165, 233, 0.06)',
                border: '1px solid rgba(14, 165, 233, 0.22)',
              }}
            >
              <FileText size={16} style={{ color: '#0284c7', flexShrink: 0 }} />
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                Tender Template (OCR):
              </div>
              {loadingTenderTemplates ? (
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Loading saved tender templates...</span>
              ) : tenderTemplates.length === 0 ? (
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  No Tender templates saved yet. Configure them in Company Settings &rarr; Tender Settings.
                </span>
              ) : (
                <>
                  <select
                    value={selectedTenderTemplateId}
                    onChange={(e) => setSelectedTenderTemplateId(e.target.value)}
                    style={{
                      flex: '1 1 240px',
                      maxWidth: 380,
                      padding: '7px 10px',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      color: 'var(--text-primary)',
                      fontSize: 13,
                      fontFamily: 'inherit',
                    }}
                  >
                    <option value="">-- Select a Tender Template --</option>
                    {tenderTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name}
                        {tpl.isDefault ? ' (Default)' : ''}
                        {tpl.sourceFileName ? ` — ${tpl.sourceFileName}` : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedTenderTemplateId}
                    onClick={() => {
                      const found = tenderTemplates.find((t) => t.id === selectedTenderTemplateId);
                      if (found) applyTenderTemplate(found, true);
                    }}
                    style={{
                      padding: '7px 14px',
                      borderRadius: 'var(--radius-md)',
                      border: 'none',
                      background: selectedTenderTemplateId ? '#0284c7' : 'var(--border)',
                      color: '#fff',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: selectedTenderTemplateId ? 'pointer' : 'not-allowed',
                      fontFamily: 'inherit',
                    }}
                  >
                    Populate Business Requirements
                  </button>
                </>
              )}
            </div>

            <RfqEvaluationPanel
              categories={evalCategories}
              onChange={setEvalCategories}
            />
            {/* ── Action Buttons ── */}
            <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
              <button
                onClick={addCategoryToEval}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 16px',
                  border: '1px dashed var(--border)',
                  borderRadius: 'var(--radius-md)',
                  background: 'transparent',
                  color: 'var(--primary-500)',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                <Plus size={15} />
                Add Category
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── RFQ: Info + Custom Fields ───────────── */}
      {rfqMode === 'RFQ' && (
        <div className="create-rfq__card">
          <div className="create-rfq__card-header">
            <FileText size={18} />
            RFQ
            <span style={{ marginLeft: 'auto', fontSize: 14, fontWeight: 500, color: 'var(--text-secondary)' }}>
              {customFields.length} custom field{customFields.length !== 1 ? 's' : ''}
            </span>
          </div>
          <div className="create-rfq__card-body">
            <div className="create-rfq__simple-hint" style={{ marginBottom: 20 }}>
              <FileText size={16} />
              <div>
                <strong>RFQ mode</strong> — Vendors will be evaluated based on standard criteria (price, delivery, compliance).
                You can add custom information fields that vendors must fill when submitting their quotation.
                {selectedVendors.length > 0 && (
                  <span style={{ display: 'block', marginTop: 4 }}>
                    Selected {selectedVendors.length} vendor{selectedVendors.length !== 1 ? 's' : ''} will receive a standard quotation request.
                  </span>
                )}
              </div>
            </div>

            {/* ── Scoring Weightages ── */}
            <div style={{ marginBottom: 20 }}>
              {simpleWeightageError && (
                <MessageStrip type="warning" compact style={{ marginBottom: 12 }} onClose={() => setSimpleWeightageError(null)}>
                  {simpleWeightageError}
                </MessageStrip>
              )}
              <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 12px' }}>
                Scoring Weightages
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {Object.entries(simpleWeightages).map(([key, param], idx) => {
                  const isEditing = editingKey === key;
                  const accentColor =
                    key === 'price' ? 'var(--primary-500, #0a6ed1)' :
                    key === 'vendorRating' ? '#107e3e' :
                    key === 'delivery' ? '#e9730c' :
                    key === 'compliance' ? '#8b5cf6' :
                    ['var(--primary-500, #0a6ed1)', '#107e3e', '#e9730c', '#8b5cf6', '#0891b2', '#ec4899'][idx % 6];
                  const fillPct = Math.min(100, Math.max(0, param.weightage));
                  const trackBackground = `linear-gradient(to right, ${accentColor} 0%, ${accentColor} ${fillPct}%, var(--border-strong) ${fillPct}%, var(--border-strong) 100%)`;
                  return (
                    <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      {isEditing ? (
                        <div style={{ flex: '1 1 180px', minWidth: 160, display: 'flex', gap: 4 }}>
                          <input
                            type="text"
                            value={editingLabel}
                            onChange={(e) => setEditingLabel(e.target.value)}
                            autoFocus
                            style={{
                              flex: 1,
                              minWidth: 0,
                              padding: '4px 6px',
                              border: '1px solid var(--primary-500)',
                              borderRadius: 'var(--radius-sm)',
                              background: 'var(--surface)',
                              color: 'var(--text-primary)',
                              fontSize: 13,
                              fontWeight: 500,
                              fontFamily: 'inherit',
                              outline: 'none',
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEditWeightage();
                              if (e.key === 'Escape') cancelEditWeightage();
                            }}
                          />
                          <button
                            onClick={saveEditWeightage}
                            title="Save"
                            style={{
                              width: 24, height: 24, borderRadius: 'var(--radius-sm)',
                              border: 'none', background: 'var(--primary-500)', color: '#fff',
                              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                            }}
                          >
                            <Check size={12} />
                          </button>
                          <button
                            onClick={cancelEditWeightage}
                            title="Cancel"
                            style={{
                              width: 24, height: 24, borderRadius: 'var(--radius-sm)',
                              border: '1px solid var(--border)', background: 'transparent',
                              color: 'var(--text-secondary)', cursor: 'pointer',
                              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                            }}
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                          </button>
                        </div>
                      ) : (
                        <span style={{
                          width: 120, minWidth: 120, fontSize: 14, fontWeight: 500,
                          color: 'var(--text-primary)', flexShrink: 0,
                        }}>
                          {param.label}
                        </span>
                      )}
                      <input
                        type="range"
                        className="create-rfq__range-slider"
                        min="0"
                        max="100"
                        value={param.weightage}
                        onChange={(e) => updateSimpleWeightage(key, parseInt(e.target.value, 10))}
                        style={{
                          flex: 1,
                          accentColor,
                          color: accentColor,
                          background: trackBackground,
                          height: 4,
                          cursor: 'pointer',
                        }}
                      />
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={param.weightage === 0 ? '' : param.weightage}
                        placeholder="0"
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            updateSimpleWeightage(key, 0);
                            return;
                          }
                          const cleaned = raw.replace(/^0+(?=\d)/, '');
                          const parsed = parseInt(cleaned, 10);
                          if (isNaN(parsed)) {
                            updateSimpleWeightage(key, 0);
                            return;
                          }
                          updateSimpleWeightage(key, Math.max(0, Math.min(100, parsed)));
                        }}
                        style={{
                          width: 58,
                          padding: '6px 8px',
                          border: '1px solid var(--border)',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--surface)',
                          color: 'var(--text-primary)',
                          fontSize: 14,
                          fontWeight: 700,
                          fontFamily: 'inherit',
                          textAlign: 'center',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                        title="Scoring weightage (%) — Max 100%"
                      />
                      <span style={{ fontSize: 13, color: 'var(--text-secondary)', width: 20 }}>%</span>
                      {/* Edit button */}
                      <button
                        onClick={() => startEditWeightage(key, param.label)}
                        title="Edit label"
                        style={{
                          width: 28, height: 28, borderRadius: 'var(--radius-sm)',
                          border: 'none', background: 'transparent',
                          color: 'var(--text-placeholder)', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                        }}
                      >
                        <Edit3 size={13} />
                      </button>
                      {/* Delete button */}
                      <button
                        onClick={() => deleteWeightage(key)}
                        title="Remove parameter"
                        style={{
                          width: 28, height: 28, borderRadius: 'var(--radius-sm)',
                          border: 'none', background: 'transparent',
                          color: 'var(--text-placeholder)', cursor: 'pointer',
                          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.color = '#dc2626'}
                        onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-placeholder)'}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })}

                {Object.keys(simpleWeightages).length === 0 && (
                  <div style={{ textAlign: 'center', padding: '16px 0', color: 'var(--text-secondary)', fontSize: 14 }}>
                    All weightage parameters have been removed. Reset to restore defaults.
                  </div>
                )}

                {/* Total bar + action buttons always visible */}
                <div className="create-rfq__weightage-bar">
                  <div className="create-rfq__weightage-actions">
                    <button
                      className="create-rfq__btn--weightage-reset"
                      onClick={resetSimpleWeightages}
                      title="Reset to system defaults"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="23 4 23 10 17 10"/>
                        <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
                      </svg>
                      Reset to Defaults
                    </button>
                    <button
                      className={`create-rfq__btn--weightage-save${weightagesSaved ? ' saved' : ''}`}
                      onClick={handleSaveWeightages}
                      disabled={savingWeightages}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
                        <polyline points="17 21 17 13 7 13 7 21"/>
                        <polyline points="7 3 7 8 15 8"/>
                      </svg>
                      {savingWeightages ? 'Saving...' : weightagesSaved ? 'Saved!' : 'Save Weightages'}
                    </button>
                  </div>
                  <div className="create-rfq__weightage-total">
                    <span>Total: {simpleWeightageTotal}%</span>
                    <span className={`create-rfq__weightage-total-status ${simpleWeightageTotal === 100 ? 'create-rfq__weightage-total-status--ok' : 'create-rfq__weightage-total-status--err'}`}>
                      {simpleWeightageTotal === 100 ? '✓ Total is 100%' : 'must total exactly 100%'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Custom Fields Section ── */}
            <div style={{ marginBottom: 12 }}>
              <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 12px' }}>
                Additional Scoring Weightages
              </p>

              {customFields.length === 0 && (
                <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 12 }}>
                  No custom fields added yet. Add fields to request specific information from vendors (e.g. warranty period, delivery terms).
                </p>
              )}

              {customFields.map((cf) => (
                <div
                  key={cf.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 14px',
                    marginBottom: 8,
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--surface-elevated)',
                  }}
                >
                  <input
                    type="text"
                    placeholder="Field name (e.g. Warranty Period)"
                    value={cf.fieldName}
                    onChange={(e) => updateCustomField(cf.id, { fieldName: e.target.value })}
                    style={{
                      flex: 1,
                      padding: '7px 10px',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--surface)',
                      color: 'var(--text-primary)',
                      fontSize: 14,
                      fontFamily: 'inherit',
                      outline: 'none',
                    }}
                  />

                  {/* Weightage Input */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={cf.weightage === 0 ? '' : cf.weightage}
                      placeholder="0"
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          updateCustomField(cf.id, { weightage: 0 });
                          return;
                        }
                        const cleaned = raw.replace(/^0+(?=\d)/, '');
                        const parsed = parseInt(cleaned, 10);
                        if (isNaN(parsed)) {
                          updateCustomField(cf.id, { weightage: 0 });
                          return;
                        }
                        const clamped = Math.max(0, Math.min(100, parsed));
                        updateCustomField(cf.id, { weightage: clamped });
                      }}
                      style={{
                        width: 58,
                        padding: '6px 8px',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--surface)',
                        color: 'var(--text-primary)',
                        fontSize: 14,
                        fontWeight: 700,
                        fontFamily: 'inherit',
                        textAlign: 'center',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                      title="Scoring weightage (%) — Max 100%"
                    />
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600, marginRight: 2 }}>%</span>
                  </div>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 13,
                      fontWeight: 600,
                      color: 'var(--text-secondary)',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={cf.required}
                      onChange={(e) => updateCustomField(cf.id, { required: e.target.checked })}
                      style={{ accentColor: 'var(--primary-500)' }}
                    />
                    Required
                  </label>
                  <button
                    onClick={() => removeCustomField(cf.id)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 'var(--radius-sm)',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--text-placeholder)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                    title="Remove field"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
                <button
                  onClick={addCustomField}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 0',
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--primary-500)',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.75')}
                  onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
                >
                  <Plus size={14} />
                  Add Custom Field
                </button>
              </div>
            </div>
          </div>
        </div>
      )}



      {/* ── Line Items ───────────────────────────────────── */}
        <div className="create-rfq__card">
          <div className="create-rfq__card-header">
            <Package size={18} />
            Line Items
            <span style={{ marginLeft: 'auto', fontSize: 14, fontWeight: 500, color: 'var(--text-secondary)' }}>
              {items.length} item{items.length !== 1 ? 's' : ''}
            </span>
          </div>
          <div className="create-rfq__card-body">
            <div style={{ overflowX: 'auto' }}>
              <table className="create-rfq__items-table">
                <thead>
                  <tr>
                    <th style={{ width: 44 }}>#</th>
                    <th style={{ width: 170, minWidth: 170 }}>Item Code</th>
                    <th style={{ width: 230 }}>Item Name *</th>
                    <th style={{ width: 180 }}>Description</th>
                    <th style={{ width: 110 }}>Qty *</th>
                    <th style={{ width: 140 }}>Unit</th>
                    <th style={{ width: 150 }}>Expected Date</th>
                    <th style={{ width: 44 }} />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => (
                    <tr key={item.id}>
                      <td>
                        <span className="create-rfq__row-num">{idx + 1}</span>
                      </td>
                      <td>
                        <InventoryItemCombobox
                          mode="code"
                          value={item.itemCode || ''}
                          items={inventoryItems}
                          placeholder="e.g. AST-00001"
                          onChange={(val) => updateItem(item.id, 'itemCode', val)}
                          onSelect={(itm) => handleSelectInventoryItem(item.id, itm)}
                        />
                      </td>
                      <td>
                        <InventoryItemCombobox
                          mode="name"
                          value={item.itemName || ''}
                          items={inventoryItems}
                          placeholder="Search / enter name *"
                          required
                          onChange={(val) => updateItem(item.id, 'itemName', val)}
                          onSelect={(itm) => handleSelectInventoryItem(item.id, itm)}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          placeholder="Brief description"
                          value={item.description}
                          onChange={(e) => updateItem(item.id, 'description', e.target.value)}
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          placeholder="0"
                          min="1"
                          value={item.quantity}
                          onChange={(e) => updateItem(item.id, 'quantity', e.target.value)}
                        />
                      </td>
                      <td>
                        <select
                          value={
                            UNIT_OPTIONS.find(
                              (opt) => opt.value.toLowerCase() === (item.unit || '').toLowerCase()
                            )?.value || item.unit
                          }
                          onChange={(e) => updateItem(item.id, 'unit', e.target.value)}
                        >
                          <option value="">— Select unit —</option>
                          {UNIT_OPTIONS.map((u) => (
                            <option key={u.value} value={u.value}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="date"
                          value={item.expectedDate ? String(item.expectedDate).slice(0, 10) : ''}
                          onChange={(e) => updateItem(item.id, 'expectedDate', e.target.value)}
                        />
                      </td>
                      <td>
                        <button
                          className="create-rfq__remove-row"
                          onClick={() => removeItem(item.id)}
                          title="Remove item"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <button className="create-rfq__add-row" onClick={addItem}>
              <Plus size={15} />
              Add Line Item
            </button>
          </div>
        </div>

      {/* ── Bid Security ────────────────────────────────── */}
        <div className="create-rfq__card">
          <div
            className="create-rfq__card-header"
            onClick={() => setBidSecurityExpanded((v) => !v)}
            style={{ cursor: 'pointer', userSelect: 'none' }}
          >
            <Shield size={18} />
            Bid Security & Bond
            <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ChevronDown
                size={16}
                style={{
                  color: 'var(--text-secondary)',
                  transition: 'transform 0.2s',
                  transform: bidSecurityExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                }}
              />
            </div>
          </div>

          {bidSecurityExpanded && (
            <div className="create-rfq__card-body">
              <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 16 }}>
                Select what is required. Vendors will provide the actual details when submitting their quotation.
              </p>
              <div className="create-rfq__form-grid" style={{ gridTemplateColumns: '1fr 1fr', maxWidth: 600 }}>
                {/* Bid Security Required */}
                <label
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '12px 16px',
                    border: `2px solid ${bidSecurityEnabled ? 'var(--primary-500)' : 'var(--border)'}`,
                    borderRadius: 'var(--radius-md)',
                    background: bidSecurityEnabled ? 'rgba(var(--primary-rgb, 10, 110, 209), 0.04)' : 'transparent',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    userSelect: 'none',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={bidSecurityEnabled}
                    onChange={(e) => setBidSecurityEnabled(e.target.checked)}
                    style={{ accentColor: 'var(--primary-500)', width: 18, height: 18 }}
                  />
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>Bid Security Required?</div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>Amount, type, validity & document</div>
                  </div>
                </label>

                {/* Bid Bond Required */}
                <label
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '12px 16px',
                    border: `2px solid ${bidBondEnabled ? 'var(--primary-500)' : 'var(--border)'}`,
                    borderRadius: 'var(--radius-md)',
                    background: bidBondEnabled ? 'rgba(var(--primary-rgb, 10, 110, 209), 0.04)' : 'transparent',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    userSelect: 'none',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={bidBondEnabled}
                    onChange={(e) => setBidBondEnabled(e.target.checked)}
                    style={{ accentColor: 'var(--primary-500)', width: 18, height: 18 }}
                  />
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>Bid Bond Required?</div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>Bond number, issuer, amount & document</div>
                  </div>
                </label>
              </div>

              {!bidSecurityEnabled && !bidBondEnabled && (
                <p style={{ fontSize: 14, color: 'var(--text-placeholder)', margin: '12px 0 0' }}>
                  No security requirements selected. Vendors will submit quotations without bid security or bond.
                </p>
              )}
              {/* ── Min Value & Validity Inputs ── */}
              {bidSecurityEnabled && (
                <div style={{
                  marginTop: 16,
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 18,
                }}>
                  <div className="create-rfq__field">
                    <label className="create-rfq__label">Min Bid Security Value</label>
                    <span className="create-rfq__hint" style={{ marginTop: -4 }}>Minimum amount vendor must provide</span>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input
                        className="create-rfq__input"
                        type="number"
                        min="0"
                        placeholder="e.g. 100000"
                        value={bidSecurityMinValue}
                        onChange={(e) => setBidSecurityMinValue(e.target.value)}
                        style={{ paddingRight: 160 }}
                      />
                      <div style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', display: 'flex', alignItems: 'center' }}>
                        <CurrencySelector
                          value={bidSecurityMinCurrency}
                          onChange={(c) => {
                            userChangedBidSecCurrRef.current = true;
                            setBidSecurityMinCurrency(c);
                          }}
                          size="sm"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="create-rfq__field">
                    <label className="create-rfq__label">Min Bid Security Validity</label>
                    <span className="create-rfq__hint" style={{ marginTop: -4 }}>Minimum validity period required</span>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input
                        className="create-rfq__input"
                        type="number"
                        min="1"
                        placeholder="e.g. 90"
                        value={bidSecurityMinValidity}
                        onChange={(e) => setBidSecurityMinValidity(e.target.value)}
                        style={{ paddingRight: 56 }}
                      />
                      <span style={{ position: 'absolute', right: 14, fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)', pointerEvents: 'none' }}>
                        Days
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {bidBondEnabled && (
                <div style={{
                  marginTop: 16,
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 18,
                }}>
                  <div className="create-rfq__field">
                    <label className="create-rfq__label">Min Bid Bond Value</label>
                    <span className="create-rfq__hint" style={{ marginTop: -4 }}>Minimum bond amount vendor must provide</span>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input
                        className="create-rfq__input"
                        type="number"
                        min="0"
                        placeholder="e.g. 500000"
                        value={bidBondMinValue}
                        onChange={(e) => setBidBondMinValue(e.target.value)}
                        style={{ paddingRight: 160 }}
                      />
                      <div style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', display: 'flex', alignItems: 'center' }}>
                        <CurrencySelector
                          value={bidBondMinCurrency}
                          onChange={(c) => {
                            userChangedBidBondCurrRef.current = true;
                            setBidBondMinCurrency(c);
                          }}
                          size="sm"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="create-rfq__field">
                    <label className="create-rfq__label">Min Bid Bond Validity</label>
                    <span className="create-rfq__hint" style={{ marginTop: -4 }}>Minimum validity period required</span>
                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                      <input
                        className="create-rfq__input"
                        type="number"
                        min="1"
                        placeholder="e.g. 120"
                        value={bidBondMinValidity}
                        onChange={(e) => setBidBondMinValidity(e.target.value)}
                        style={{ paddingRight: 56 }}
                      />
                      <span style={{ position: 'absolute', right: 14, fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)', pointerEvents: 'none' }}>
                        Days
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {(bidSecurityEnabled || bidBondEnabled) && (
                <div style={{
                  marginTop: 12,
                  padding: '10px 14px',
                  background: 'var(--surface-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: 14,
                  color: 'var(--text-secondary)',
                }}>
                  <strong style={{ color: 'var(--text-primary)' }}>✓ Requirements set:</strong>{' '}
                  {bidSecurityEnabled && 'Bid Security'}
                  {bidSecurityMinValue && ` (Min: ${bidSecurityMinValue})`}
                  {bidSecurityMinValidity && `, Validity: ${bidSecurityMinValidity}d`}
                  {bidSecurityEnabled && bidBondEnabled && ' & '}
                  {bidBondEnabled && 'Bid Bond'}
                  {bidBondMinValue && ` (Min: ${bidBondMinValue})`}
                  {bidBondMinValidity && `, Validity: ${bidBondMinValidity}d`}
                  {' — vendors will provide details when submitting their quotation.'}
                </div>
              )}
            </div>
          )}
        </div>

      {/* ── Select Vendors ──────────────────────────────── */}
        <div className="create-rfq__card">
          <div className="create-rfq__card-header">
            <Users size={18} />
            Select Vendors
            <span style={{ marginLeft: 'auto', fontSize: 14, fontWeight: 500, color: 'var(--text-secondary)' }}>
              {selectedVendors.length} selected
            </span>
          </div>
          <div className="create-rfq__card-body">
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                padding: '12px 14px',
                marginBottom: 16,
                borderRadius: 'var(--radius-md)',
                background: isOpenToAll ? 'rgba(10, 110, 209, 0.08)' : 'rgba(15, 23, 42, 0.03)',
                border: isOpenToAll ? '1px solid rgba(10, 110, 209, 0.35)' : '1px solid var(--border)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={isOpenToAll}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIsOpenToAll(checked);
                  if (checked) {
                    setSelectedVendors([]);
                  }
                }}
                style={{ marginTop: 3 }}
              />
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Open to All Vendors
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  Anyone with the Tender link can submit a quotation (strictly 1 submission per email ID). Registered vendors who submit will also see it in their Portal in real-time.
                </div>
              </div>
            </label>
            <p style={{ fontSize: 15, color: 'var(--text-secondary)', marginBottom: 20 }}>
              {isOpenToAll
                ? 'Vendor selection is disabled because this RFQ is Open to All Vendors.'
                : 'Select the vendors you want to invite for this RFQ. They will receive a notification to submit their quotation.'}
            </p>
            {vendorsLoading && <CardSkeleton count={2} />}
            {!vendorsLoading && !selectedItemClass && !supplierClass && !department && departmentVendors.length === 0 && (
              <p style={{ fontSize: 15, color: 'var(--text-secondary)' }}>
                Select an item class in RFQ Details or choose line items with preferred suppliers to see matching vendors.
              </p>
            )}
            {!vendorsLoading && (selectedItemClass || supplierClass || department) && availableVendors.length === 0 && (
              <p style={{ fontSize: 15, color: 'var(--text-secondary)' }}>
                No vendors in the system. Add vendors first, then create an RFQ.
              </p>
            )}
            {!vendorsLoading && (selectedItemClass || supplierClass || department) && availableVendors.length > 0 && departmentVendors.length === 0 && (
              <p style={{ fontSize: 15, color: 'var(--text-secondary)' }}>
                No vendors found for {selectedItemClass ? `item class "${selectedItemClass}"` : supplierClass || department}. Update supplier class on the Vendors page or choose another supplier class.
              </p>
            )}
            <div
              className="create-rfq__vendors-grid"
              aria-disabled={isOpenToAll}
              style={isOpenToAll ? { opacity: 0.5, pointerEvents: 'none', userSelect: 'none' } : undefined}
            >
              {departmentVendors.map((v) => {
                const selected = !isOpenToAll && selectedVendors.includes(v.id);
                const isPreferred = preferredVendorOptions.some(
                  (pv) => pv.id === v.id || pv.name.toLowerCase() === v.name.toLowerCase()
                );
                const hasScore = v.overallScore != null && v.overallScore > 0;
                const scoreValue = v.overallScore ?? 0;
                const scoreTone = !hasScore
                  ? 'neutral'
                  : scoreValue >= 80
                  ? 'success'
                  : scoreValue >= 60
                  ? 'warning'
                  : 'danger';

                return (
                  <div
                    key={v.id}
                    className={`create-rfq__vendor-card ${selected ? 'create-rfq__vendor-card--selected' : ''}`}
                    onClick={() => {
                      if (!isOpenToAll) toggleVendor(v.id);
                    }}
                    role="checkbox"
                    aria-checked={selected}
                    aria-disabled={isOpenToAll}
                    tabIndex={isOpenToAll ? -1 : 0}
                    onKeyDown={(e) => {
                      if (!isOpenToAll && (e.key === ' ' || e.key === 'Enter')) {
                        e.preventDefault();
                        toggleVendor(v.id);
                      }
                    }}
                  >
                    {/* Top Row: Checkbox + Avatar + Score Badge */}
                    <div className="create-rfq__vendor-card-top">
                      <div className="create-rfq__vendor-card-identity">
                        <span className="create-rfq__vendor-check">
                          {selected && <Check size={11} strokeWidth={3} />}
                        </span>
                        <span className={`create-rfq__vendor-avatar create-rfq__vendor-avatar--${v.avatarMod}`}>
                          {v.initials}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {isPreferred && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 9999,
                              background: 'var(--primary-50, #eff6ff)',
                              color: 'var(--primary-700, #1d4ed8)',
                              border: '1px solid var(--primary-200, #bfdbfe)',
                            }}
                            title="Preferred supplier for selected line items"
                          >
                            ★ Preferred
                          </span>
                        )}
                        <span
                          className={`create-rfq__vendor-score-pill create-rfq__vendor-score-pill--${scoreTone}`}
                          title={`Performance score: ${hasScore ? `${scoreValue}%` : 'Not yet rated'}`}
                        >
                          <span className="create-rfq__vendor-score-dot" />
                          {hasScore ? `${scoreValue}%` : 'New'}
                        </span>
                      </div>
                    </div>

                    {/* Middle: Vendor Name */}
                    <div className="create-rfq__vendor-name" title={v.name}>
                      {v.name}
                    </div>

                    {/* Bottom Metadata: Category Badge + Email */}
                    <div className="create-rfq__vendor-footer">
                      {v.category && (
                        <span className="create-rfq__vendor-category" title={v.category}>
                          {v.category}
                        </span>
                      )}
                      <span className="create-rfq__vendor-email" title={v.email}>
                        {v.email}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

      {successMsg && (
        <MessageStrip type="success" compact className="sap-message-strip--flush" style={{ margin: '0 0 12px' }} onClose={() => { setSuccessMsg(null); navigate('/rfq'); }}>
          {successMsg}
        </MessageStrip>
      )}
      {submitError && (
        <MessageStrip type="error" compact className="sap-message-strip--flush" style={{ margin: '0 0 12px' }} onClose={() => setSubmitError(null)}>
          {submitError}
        </MessageStrip>
      )}

      {/* ── Footer Actions ─────────────────────────────────── */}
      <div className="create-rfq__footer">
        <div className="create-rfq__footer-left">
          <button className="create-rfq__btn create-rfq__btn--ghost" onClick={() => navigate('/rfq')}>
            Cancel
          </button>
        </div>
        <div className="create-rfq__footer-right">
          <button
            className="create-rfq__btn create-rfq__btn--secondary"
            onClick={handleSaveDraft}
            disabled={savingDraft || sendingEmail || isEditLocked || !canCreateRFQ}
            style={!canCreateRFQ ? { opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
            title={!canCreateRFQ ? "Admin has not allowed this action. You do not have permission to save draft RFQs." : undefined}
          >
            <Save size={16} />
            {savingDraft ? 'Saving\u2026' : 'Save as Draft'}
          </button>
          <button
            className="create-rfq__btn create-rfq__btn--primary"
            onClick={handleSubmit}
            disabled={savingDraft || sendingEmail || isEditLocked || !canCreateRFQ}
            style={!canCreateRFQ ? { opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
            title={!canCreateRFQ ? "Admin has not allowed this action. You do not have permission to submit RFQs." : undefined}
          >
            <Send size={16} />
            {sendingEmail ? 'Sending\u2026' : 'Submit & Email Vendors'}
          </button>
        </div>
      </div>

      <CreatorLevelPromptModal
        isOpen={showLevelPrompt}
        title="Approval & Workflow Settings"
        initialRfqApprovalStartPoint={rfqApprovalStartPoint}
        initialQuotationApprovalMode={quotationApprovalMode}
        onConfirm={(startLevelNumber, startPoint, mode) => {
          if (startPoint) setRfqApprovalStartPoint(startPoint);
          if (mode) setQuotationApprovalMode(mode);
          setShowLevelPrompt(false);
          const act = pendingAction;
          setPendingAction(null);
          if (act === 'draft') {
            void executeSaveDraft(startLevelNumber, startPoint, mode);
          } else {
            void executeSubmit(startLevelNumber, startPoint, mode);
          }
        }}
        onCancel={() => {
          setShowLevelPrompt(false);
          setPendingAction(null);
        }}
      />

      <RfqSendingOverlay
        isOpen={sendingEmail}
        rfqNumber={editId ? undefined : undefined}
        vendorCount={selectedVendors.length}
        mode={rfqApprovalStartPoint === 'ORIGINATOR' ? 'send' : 'approval'}
      />

      <RfqSendingOverlay
        isOpen={savingDraft}
        mode="draft"
      />

      {approvalSubmittedRfq && (
        <div className="prompt-modal-backdrop" onClick={() => {
          setApprovalSubmittedRfq(null);
          invalidateApiCache('/rfqs');
          queryClient.invalidateQueries({ queryKey: ['svc'] });
          navigate('/rfq');
        }}>
          <div className="prompt-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460, textAlign: 'center', padding: '32px 28px' }}>
            <div style={{
              width: 60, height: 60, borderRadius: '50%', background: 'rgba(16, 185, 129, 0.12)',
              color: '#10b981', display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 20px', border: '1px solid rgba(16, 185, 129, 0.25)'
            }}>
              {approvalSubmittedRfq.isApprovalChain ? <CheckCircle2 size={32} /> : <Send size={30} />}
            </div>
            <h2 style={{ fontSize: 21, fontWeight: 700, margin: '0 0 10px', color: 'var(--text-primary)' }}>
              {approvalSubmittedRfq.isApprovalChain ? 'RFQ Sent for Internal Approval!' : 'RFQ Sent to Vendors!'}
            </h2>
            <p style={{ fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.6, margin: '0 0 24px' }}>
              {approvalSubmittedRfq.isApprovalChain ? (
                <>
                  RFQ <strong style={{ color: 'var(--text-primary)' }}>#{approvalSubmittedRfq.number}</strong> has been successfully created and sent to <strong>Approver Level {approvalSubmittedRfq.levelNumber || 1} (Approver 1)</strong> for internal approval.
                  <br/><br/>
                  Once internally approved, it will be automatically dispatched to vendors.
                </>
              ) : (
                <>
                  RFQ <strong style={{ color: 'var(--text-primary)' }}>#{approvalSubmittedRfq.number}</strong> has been successfully created and sent to vendors to submit their quotations.
                  <br/><br/>
                  Invited vendors can now access this RFQ and submit their proposals directly through the portal.
                </>
              )}
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
              <button
                className="create-rfq__btn create-rfq__btn--secondary"
                style={{ minWidth: 130, justifyContent: 'center' }}
                onClick={() => { setApprovalSubmittedRfq(null); window.location.reload(); }}
              >
                Create Another RFQ
              </button>
              <button
                className="create-rfq__btn create-rfq__btn--primary"
                style={{ minWidth: 130, justifyContent: 'center' }}
                onClick={() => {
                  setApprovalSubmittedRfq(null);
                  invalidateApiCache('/rfqs');
                  queryClient.invalidateQueries({ queryKey: ['svc'] });
                  navigate('/rfq');
                }}
              >
                Go to RFQ List
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
