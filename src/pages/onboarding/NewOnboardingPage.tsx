import { findVendorWithPhone } from '../../services/vendorPhoneService';
import { normalizeVendorPhone } from '../../utils/vendorPhone';
import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import DOMPurify from 'dompurify';
import { useNavigate } from 'react-router-dom';
import { useServiceData } from '../../hooks/useServiceData';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { procurementService, type VendorInvitationRow, type VendorSearchResult } from '../../services/procurementService';
import { companySettingsService, type RequiredDocument, type DocumentTemplate, type Category, type FormFieldConfig, type SupplierClass } from '../../services/companySettingsService';
import PhoneInput from '../../components/shared/PhoneInput';
import VendorSuggestDropdown from '../../components/shared/VendorSuggestDropdown';
import VendorDetailModal from '../../components/shared/VendorDetailModal';
import VendorDuplicateModal from '../../components/shared/VendorDuplicateModal';
import { sseClient } from '../../services/sseClient';
import {
  Send,
  Building2,
  Mail,
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ArrowRight,
  Copy,
  Trash2,
  Info,
  Users,
  Plus,
  X,
  Package,
  Hash,
  Maximize2,
  Minimize2,
  ExternalLink,
  List,
  FileText,
  Eye,
  EyeOff,
  ShieldCheck,
  AlertTriangle,
  Tag,
  ChevronDown,
  Globe,
} from 'lucide-react';
import { MessageStrip } from '../../components/shared/MessageStrip';
import DesktopWindow from '../../components/shared/DesktopWindow';
import { useAuth } from '../../hooks/useAuth';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card } from '../../components/ui/card';
import { Input, Select, Textarea } from '../../components/ui/input';
import OnboardingFieldSelector, { type OnboardingField } from './OnboardingFieldSelector';
import { EmptyState, MetricCard, PageFrame, PageLead } from '../../components/ui/product';
import { cn } from '../../lib/utils';
import './NewOnboardingPage.css';

// Heliflow — New Onboarding Page (Exact Phone Match)
type InviteStatus = VendorInvitationRow['status'];

const statusConfig: Record<InviteStatus, { label: string; cls: string; icon: React.ReactNode }> = {
  pending:   { label: 'Waiting for user response', cls: 'pending',  icon: <Clock size={12} /> },
  in_queue:  { label: 'In Approval Queue', cls: 'accepted', icon: <CheckCircle2 size={12} /> },
  approved:  { label: 'Approved',          cls: 'accepted', icon: <CheckCircle2 size={12} /> },
  expired:   { label: 'Expired',           cls: 'expired',  icon: <XCircle size={12} /> },
  declined:  { label: 'Declined',          cls: 'declined', icon: <XCircle size={12} /> },
};

function getStatusTone(status: InviteStatus): 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info' {
  switch (status) {
    case 'approved':
    case 'in_queue':
      return 'success';
    case 'pending':
      return 'warning';
    case 'expired':
    case 'declined':
      return 'danger';
    default:
      return 'neutral';
  }
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const matrix = Array.from({ length: a.length + 1 }, () => new Int32Array(b.length + 1));
  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,       // deletion
        matrix[i][j - 1] + 1,       // insertion
        matrix[i - 1][j - 1] + cost // substitution
      );
    }
  }
  return matrix[a.length][b.length];
}

function calculateFuzzyNameMatchScore(s1: string, s2: string): number {
  const norm = (str?: string) =>
    (str || '')
      .toLowerCase()
      .trim()
      .replace(/[,\-_&/\\()]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/\b(pvt|private|ltd|limited|llc|inc|corporation|co)\b\.?/gi, '')
      .trim();
  const n1 = norm(s1);
  const n2 = norm(s2);

  if (!n1 || !n2) return 0;
  if (n1 === n2) return 100;

  const words1 = n1.split(' ').filter(Boolean);
  const words2 = n2.split(' ').filter(Boolean);
  if (words1.length === 0 || words2.length === 0) return 0;

  const wordSim = (w1: string, w2: string) => {
    if (w1 === w2) return 100;

    const prefixSim = (shorter: string, longer: string) => {
      const ratio = shorter.length / longer.length;
      if (shorter.length <= 1) return Math.round(ratio * 30);
      if (shorter.length === 2) return Math.round(ratio * 85);
      if (ratio >= 0.8) return Math.round(75 + ratio * 25);
      if (ratio >= 0.6) return Math.round(60 + (ratio - 0.6) * 75);
      return Math.round(35 + ratio * 40);
    };

    if (w2.startsWith(w1)) return prefixSim(w1, w2);
    if (w1.startsWith(w2)) return prefixSim(w2, w1);
    const maxL = Math.max(w1.length, w2.length);
    const d = levenshteinDistance(w1, w2);
    if (d === 1 && maxL >= 4) return Math.max(75, Math.round(((maxL - d) / maxL) * 100));
    if (d <= 2 && maxL >= 7) return Math.max(70, Math.round(((maxL - d) / maxL) * 100));
    return 0;
  };

  // Rule 1: First word must match first word
  const w1Score = wordSim(words1[0], words2[0]);
  if (w1Score === 0) return 0;

  // Single word query
  if (words1.length === 1) {
    if (words2.length === 1) return w1Score;
    const penalty = Math.min(15, (words2.length - 1) * 3);
    return Math.max(0, w1Score - penalty);
  }

  // Rule 2: Multi-word query (evaluates Word 1 then Word 2)
  const w2Score = words2.length > 1 ? wordSim(words1[1], words2[1]) : 0;
  const combined = Math.round(w1Score * 0.6 + w2Score * 0.4);
  return combined;
}

export default function NewOnboardingPage() {
  const navigate = useNavigate();
  const { hasPermission, roles } = useAuth();
  const isSuperAdmin = (roles || []).some((r: any) => {
    const roleStr = typeof r === 'string' ? r : (r?.roleName || r?.name || '');
    const clean = roleStr.toLowerCase().trim();
    return clean === 'super admin' || clean === 'superadmin' || clean === 'administrator' || clean === 'admin';
  });
  const canCreateOnboarding = hasPermission('New Onboarding', 'canCreate');
  const { data: invitations, loading, error, reload } = useServiceData(
    () => isSuperAdmin ? procurementService.listInvitations() : Promise.resolve([]),
    [] as VendorInvitationRow[],
    [isSuperAdmin],
    { cacheKey: 'onboarding:invitations' }
  );

  // SSE listener — auto-refresh when vendor accepts invitation
  // SSE connection is managed centrally by AppLayout
  useEffect(() => {
    const unsubscribe = sseClient.on('notification', (data: unknown) => {
      const event = data as { type?: string } | undefined;
      // Reload on any vendor-related notification (accept, document upload, etc.)
      if (!event?.type || event.type === 'vendor_accepted') {
        reload();
      }
    });
    const unsubDeleted = sseClient.on('vendor_deleted', () => reload());
    const unsubQueueUpdated = sseClient.on('vendor_queue_updated', () => reload());
    return () => {
      unsubscribe();
      unsubDeleted();
      unsubQueueUpdated();
    };
  }, [reload]);

  // ── Periodic auto-refresh ────────────────────────────────────────────
  // Refreshes every 30 seconds so that expired/deleted invitations are
  // picked up without manual reload. The backend deletes expired vendors
  // on-the-spot during listing, so this keeps the UI in sync.
  useEffect(() => {
    const interval = setInterval(() => {
      reload();
    }, 30_000);
    return () => clearInterval(interval);
  }, [reload]);

  const [companyName, setCompanyName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [contactCountryCode, setContactCountryCode] = useState('+254');
  const [contactPhone, setContactPhone] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [supplierClasses, setSupplierClasses] = useState<SupplierClass[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [supplierType, setSupplierType] = useState('');

  // Load supplier classes and vendor categories from Company Settings
  useEffect(() => {
    let mounted = true;
    const loadClassesAndCategories = async () => {
      try {
        const [cats, sClasses] = await Promise.all([
          companySettingsService.listCategories().catch(() => [] as Category[]),
          companySettingsService.listSupplierClasses(false).catch(() => [] as SupplierClass[]),
        ]);
        if (!mounted) return;
        setCategories((cats || []).filter((c) => c.isActive !== false));
        setSupplierClasses((sClasses || []).filter((c) => c.isActive !== false));
      } catch {
        // ignore
      }
    };
    loadClassesAndCategories();

    const onClassesChanged = () => {
      companySettingsService.listSupplierClasses(false).then((sc) => {
        if (mounted) setSupplierClasses((sc || []).filter((c) => c.isActive !== false));
      }).catch(() => {});
    };
    window.addEventListener('supplierClassesChanged', onClassesChanged);

    return () => {
      mounted = false;
      window.removeEventListener('supplierClassesChanged', onClassesChanged);
    };
  }, []);

  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<Array<{ itemCode: string; itemName: string }>>([]);

  // Selected configured fields become requirements on the supplier registration form.
  const [onboardingFlexiFields, setOnboardingFlexiFields] = useState<OnboardingField[]>([]);
  const { data: preconfiguredOnboardingFields, loading: fieldsLoading, error: fieldsError, reload: reloadFields } = useServiceData(
    () => companySettingsService.listFormFieldConfigs('vendor_onboarding'),
    [] as FormFieldConfig[],
    [],
    { cacheKey: 'form-configs:vendor_onboarding', cacheTtlMs: 0 }
  );

  const [sending, setSending] = useState(false);
  const [sentSuccess, setSentSuccess] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [isInviteExpanded, setIsInviteExpanded] = useState(false);
  const [isSentExpanded, setIsSentExpanded] = useState(false);
  const [showItemsPopup, setShowItemsPopup] = useState(false);
  const [itemsMinimized, setItemsMinimized] = useState(false);
  const itemsBarBtnRef = useRef<HTMLButtonElement>(null);

  // ── Optimistic delete tracking ──
  const [deletingIds, setDeletingIds] = useState<Set<string | number>>(new Set());

  // ── Document Selection ──
  const [availableDocs, setAvailableDocs] = useState<RequiredDocument[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [showDocsPopup, setShowDocsPopup] = useState(false);
  const [docsMinimized, setDocsMinimized] = useState(false);
  const docsBarBtnRef = useRef<HTMLButtonElement>(null);
  const [docsLoading, setDocsLoading] = useState(false);

  // ── Separate NDA, MNDA & Any Other Legal Docs Required ──
  const [ndaRequired, setNdaRequired] = useState(false);
  const [mndaRequired, setMndaRequired] = useState(false);
  const [anyOtherRequired, setAnyOtherRequired] = useState(false);
  const [ndaTemplateId, setNdaTemplateId] = useState<string | null>(null);
  const [mndaTemplateId, setMndaTemplateId] = useState<string | null>(null);
  const [anyOtherTemplateId, setAnyOtherTemplateId] = useState<string | null>(null);
  const [showNdaTemplateModal, setShowNdaTemplateModal] = useState(false);
  const [showMndaTemplateModal, setShowMndaTemplateModal] = useState(false);
  const [showAnyOtherTemplateModal, setShowAnyOtherTemplateModal] = useState(false);
  const [legalDocsOpen, setLegalDocsOpen] = useState(false);
  const [ndaTemplates, setNdaTemplates] = useState<DocumentTemplate[]>([]);
  const [mndaTemplates, setMndaTemplates] = useState<DocumentTemplate[]>([]);
  const [anyOtherTemplates, setAnyOtherTemplates] = useState<DocumentTemplate[]>([]);
  const [ndaTemplatesLoading, setNdaTemplatesLoading] = useState(false);

  // ── Template Preview ──
  const [previewTemplate, setPreviewTemplate] = useState<DocumentTemplate | null>(null);
  const [showTemplatePreview, setShowTemplatePreview] = useState(false);
  const templatePreviewBodyRef = useRef<HTMLDivElement>(null);
  const templatePreviewContainerRef = useRef<HTMLDivElement>(null);

  // Automatically focus template preview body and enable zero-lag capture-phase wheel scroll
  useEffect(() => {
    if (!showTemplatePreview) return;

    const raf = requestAnimationFrame(() => {
      templatePreviewBodyRef.current?.focus();
    });

    const handleWheelCapture = (e: WheelEvent) => {
      const bodyEl = templatePreviewBodyRef.current;
      const container = templatePreviewContainerRef.current;
      if (!bodyEl) return;

      const target = e.target as Node | null;
      if (
        (container && target && container.contains(target)) ||
        (target && (target as Element).classList?.contains('onb-template-preview-overlay'))
      ) {
        bodyEl.scrollTop += e.deltaY;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };

    window.addEventListener('wheel', handleWheelCapture, { capture: true, passive: false });

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('wheel', handleWheelCapture, { capture: true });
    };
  }, [showTemplatePreview]);

  // ── Required Document Preview ──
  const [previewDoc, setPreviewDoc] = useState<RequiredDocument | null>(null);

  // ── Vendor Search / Duplicate Detection ──
  const [searchResults, setSearchResults] = useState<VendorSearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [selectedSearchVendor, setSelectedSearchVendor] = useState<VendorSearchResult | null>(null);
  const [showVendorDetail, setShowVendorDetail] = useState(false);
  const [showDuplicateAlert, setShowDuplicateAlert] = useState(false);
  const companyNameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasShownDuplicateRef = useRef(false);
  const continuedAsNewRef = useRef(false);
  const [continuedAsNew, setContinuedAsNew] = useState(false);

  // Debounced vendor search
  useEffect(() => {
    const q = companyName.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setShowSuggestions(false);
      setHasSearched(false);
      return;
    }

    if (continuedAsNewRef.current) {
      setSearchResults([]);
      setShowSuggestions(false);
      return;
    }

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    debounceRef.current = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const results = await procurementService.searchVendors(q);
        if (!continuedAsNewRef.current) {
          setSearchResults(results);
          setShowSuggestions(true); // Always show dropdown (results or empty state)
          setHasSearched(true);
        }
      } catch {
        if (!continuedAsNewRef.current) {
          setSearchResults([]);
          setShowSuggestions(true);
          setHasSearched(true);
        }
      } finally {
        setSearchLoading(false);
      }
    }, 400);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [companyName]);

  // ── Invitation Detail Popup ──
  const [detailInvitation, setDetailInvitation] = useState<VendorInvitationRow | null>(null);

  // ── Dedicated Eye View Popup Modal ──
  const [eyeViewModal, setEyeViewModal] = useState<{
    type: 'items' | 'documents' | 'flexiFields';
    companyName: string;
    items?: Array<{ itemCode: string; itemName: string }>;
    docNames?: string[];
    flexiFields?: Array<{ fieldKey?: string; label: string; fieldType: string; options?: string[]; validationRules?: import('../../services/companySettingsService').FlexiFieldValidationRules | null }>;
    flexiFieldValues?: Record<string, any>;
  } | null>(null);

  // ── Pre-Send Predictive Match Confidence Modal ──
  const [showPreSendConfidenceModal, setShowPreSendConfidenceModal] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditResult, setAuditResult] = useState<{
    score: number;
    duplicationRisk: 'LOW' | 'MEDIUM' | 'HIGH';
    matchedVendor: { name: string; email: string; score: number } | null;
    isMultiVendorMatch?: boolean;
    multiVendorSummary?: string;
    breakdown?: {
      nameScore: number;
      nameVendor?: string;
      emailScore: number;
      emailVendor?: string;
      personScore: number;
      personVendor?: string;
      phoneScore: number;
      phoneVendor?: string;
    };
  } | null>(null);

  // ── SAP Style Invitation Sent Success Modal ──
  const [sentSuccessModal, setSentSuccessModal] = useState<{
    companyName: string;
    contactEmail: string;
    inviteCode: string;
    expiresAt: string;
    itemsCount: number;
    documentsCount: number;
  } | null>(null);

  // ── Resend Invitation Success Modal ──
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [resentSuccessModal, setResentSuccessModal] = useState<VendorInvitationRow | null>(null);

  // Load available documents from Company Settings
  useEffect(() => {
    (async () => {
      setDocsLoading(true);
      try {
        const docs = await companySettingsService.listRequiredDocuments();
        setAvailableDocs(docs);
      } catch {
        // ignore
      } finally {
        setDocsLoading(false);
      }
    })();
  }, []);

  // Load NDA/MNDA document templates from Company Settings
  useEffect(() => {
    (async () => {
      setNdaTemplatesLoading(true);
      try {
        const templates = await companySettingsService.listDocumentTemplates();
        setNdaTemplates(templates.filter(t => t.type === 'NDA'));
        setMndaTemplates(templates.filter(t => t.type === 'MNDA'));
      } catch {
        // ignore
      } finally {
        setNdaTemplatesLoading(false);
      }
    })();
  }, []);

  // Handle template preview
  const handlePreviewTemplate = useCallback((template: DocumentTemplate) => {
    setPreviewTemplate(template);
    setShowTemplatePreview(true);
  }, []);

  // Handle NDA/MNDA template selection
  const handleOpenNdaTemplateModal = useCallback(() => {
    setNdaTemplatesLoading(true);
    companySettingsService.listDocumentTemplates().then(templates => {
      setNdaTemplates(templates.filter(t => t.type === 'NDA'));
      setMndaTemplates(templates.filter(t => t.type === 'MNDA'));
      setAnyOtherTemplates(templates.filter(t => t.type === 'ANY_OTHER'));
    }).catch(() => {}).finally(() => { setNdaTemplatesLoading(false); });
    setShowNdaTemplateModal(true);
  }, []);

  const handleOpenMndaTemplateModal = useCallback(() => {
    setNdaTemplatesLoading(true);
    companySettingsService.listDocumentTemplates().then(templates => {
      setNdaTemplates(templates.filter(t => t.type === 'NDA'));
      setMndaTemplates(templates.filter(t => t.type === 'MNDA'));
      setAnyOtherTemplates(templates.filter(t => t.type === 'ANY_OTHER'));
    }).catch(() => {}).finally(() => { setNdaTemplatesLoading(false); });
    setShowMndaTemplateModal(true);
  }, []);

  const handleOpenAnyOtherTemplateModal = useCallback(() => {
    setNdaTemplatesLoading(true);
    companySettingsService.listDocumentTemplates().then(templates => {
      setNdaTemplates(templates.filter(t => t.type === 'NDA'));
      setMndaTemplates(templates.filter(t => t.type === 'MNDA'));
      setAnyOtherTemplates(templates.filter(t => t.type === 'ANY_OTHER'));
    }).catch(() => {}).finally(() => { setNdaTemplatesLoading(false); });
    setShowAnyOtherTemplateModal(true);
  }, []);

  const handleSelectNdaTemplate = useCallback((templateId: string) => {
    setNdaTemplateId(templateId);
  }, []);

  const handleSelectMndaTemplate = useCallback((templateId: string) => {
    setMndaTemplateId(templateId);
  }, []);

  const handleSelectAnyOtherTemplate = useCallback((templateId: string) => {
    setAnyOtherTemplateId(templateId);
  }, []);

  const handleOpenDocsPopup = useCallback(async () => {
    // Refresh documents list from Company Settings so newly added docs appear
    setDocsLoading(true);
    try {
      const docs = await companySettingsService.listRequiredDocuments();
      setAvailableDocs(docs);
    } catch {
      // ignore
    } finally {
      setDocsLoading(false);
    }
    setShowDocsPopup(true);
  }, []);

  const mandatoryDocs = availableDocs.filter(d => (d.documentCategory || 'mandatory') === 'mandatory');
  const optionalDocs = availableDocs.filter(d => d.documentCategory === 'optional');
  const anyOtherDocs = availableDocs.filter(d => d.documentCategory === 'any_other');

  const toggleDocSelection = useCallback((docId: string) => {
    setSelectedDocIds(prev =>
      prev.includes(docId) ? prev.filter(id => id !== docId) : [...prev, docId]
    );
  }, []);

  const selectedDocNames = useMemo(() => {
    return availableDocs
      .filter(d => selectedDocIds.includes(d.id))
      .map(d => d.name);
  }, [availableDocs, selectedDocIds]);

  // Resolve document names from IDs for the detail modal
  const detailDocNames = useMemo(() => {
    if (!detailInvitation?.documentIds || detailInvitation.documentIds.length === 0) return [];
    return detailInvitation.documentIds.map(id => {
      const doc = availableDocs.find(d => d.id === id);
      return doc?.name || id;
    });
  }, [detailInvitation, availableDocs]);

  const visibleInvitations = useMemo(
    () => invitations.filter((inv) => !deletingIds.has(inv.id)),
    [invitations, deletingIds]
  );

  const pendingCount = useMemo(() => visibleInvitations.filter((i) => i.status === 'pending').length, [visibleInvitations]);
  const inQueueCount = useMemo(() => visibleInvitations.filter((i) => i.status === 'in_queue').length, [visibleInvitations]);
  const sentCount = useMemo(() => visibleInvitations.length, [visibleInvitations]);

  const isPhoneInvalid = useMemo(() => {
    if (!contactPhone.trim()) return false;
    const digits = normalizeVendorPhone(contactPhone, contactCountryCode).replace(/\D/g, '');
    return digits.length < 7 || digits.length > 15;
  }, [contactPhone, contactCountryCode]);

  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [checkingPhone, setCheckingPhone] = useState(false);
  const phoneCheckVersion = useRef(0);
  const verifyPhone = useCallback(async () => {
    if (!contactPhone.trim()) return;
    const match = await findVendorWithPhone(contactPhone, contactCountryCode);
    if (match) throw new Error(`This phone number is already used by ${match.name}. Enter a unique vendor phone number.`);
  }, [contactPhone, contactCountryCode]);

  useEffect(() => {
    const version = ++phoneCheckVersion.current;
    setPhoneError(null);
    setCheckingPhone(false);
    if (!contactPhone.trim() || isPhoneInvalid) return;
    setCheckingPhone(true);
    const timer = setTimeout(() => {
      verifyPhone().catch(err => {
        if (version === phoneCheckVersion.current) setPhoneError(err instanceof Error ? err.message : 'Unable to verify the phone number. Please try again.');
      }).finally(() => {
        if (version === phoneCheckVersion.current) setCheckingPhone(false);
      });
    }, 450);
    return () => { clearTimeout(timer); phoneCheckVersion.current += 1; };
  }, [contactPhone, isPhoneInvalid, verifyPhone]);

  const isEmailInvalid = useMemo(() => {
    if (!contactEmail.trim()) return false;
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return !emailRegex.test(contactEmail.trim());
  }, [contactEmail]);

  useBodyScrollLock(isInviteExpanded);
  useBodyScrollLock(isSentExpanded);
  useBodyScrollLock(!!showVendorDetail);
  useBodyScrollLock(!!showDuplicateAlert);
  useBodyScrollLock(showTemplatePreview);
  useBodyScrollLock(!!sentSuccessModal);
  useBodyScrollLock(!!resentSuccessModal);
  useBodyScrollLock(!!eyeViewModal);
  useBodyScrollLock(showPreSendConfidenceModal);
  useBodyScrollLock(!!previewDoc);

  // Escape key closes expanded modals, template preview, success modal, eye view modal, pre-send modal and doc preview
  useEffect(() => {
    if (!isInviteExpanded && !isSentExpanded && !showTemplatePreview && !sentSuccessModal && !resentSuccessModal && !eyeViewModal && !showPreSendConfidenceModal && !previewDoc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsInviteExpanded(false);
        setIsSentExpanded(false);
        setShowTemplatePreview(false);
        setSentSuccessModal(null);
        setResentSuccessModal(null);
        setEyeViewModal(null);
        setShowPreSendConfidenceModal(false);
        setPreviewDoc(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isInviteExpanded, isSentExpanded, showTemplatePreview, sentSuccessModal, resentSuccessModal, eyeViewModal, showPreSendConfidenceModal, previewDoc]);



  // Navigate to onboarding queue (clicking a vendor)
  const goToQueue = useCallback(() => {
    navigate('/onboarding/queue');
  }, [navigate]);

  const addItem = useCallback(() => {
    setItems(prev => [...prev, { itemCode: '', itemName: '' }]);
  }, []);

  const removeItem = useCallback((index: number) => {
    setItems(prev => prev.filter((_, i) => i !== index));
  }, []);

  const updateItem = useCallback((index: number, field: 'itemCode' | 'itemName', value: string) => {
    setItems(prev => prev.map((item, i) => i === index ? { ...item, [field]: value } : item));
  }, []);

  // ── Vendor Search Handlers ──

  const handleSelectSearchResult = useCallback((vendor: VendorSearchResult) => {
    setSelectedSearchVendor(vendor);
    setShowSuggestions(false);
    setShowVendorDetail(true);
    hasShownDuplicateRef.current = false;
  }, []);

  const handleCloseSuggestions = useCallback(() => {
    setShowSuggestions(false);
  }, []);

  const handleCloseVendorDetail = useCallback(() => {
    setShowVendorDetail(false);
    setSelectedSearchVendor(null);
  }, []);

  const handleContinueNewFromDetail = useCallback(() => {
    setShowVendorDetail(false);
    setSelectedSearchVendor(null);
    setShowDuplicateAlert(false);
    hasShownDuplicateRef.current = true;
    continuedAsNewRef.current = true;
    setContinuedAsNew(true);
    setShowSuggestions(false);
    setSearchResults([]);
  }, []);

  const handleViewExistingVendor = useCallback(() => {
    // Navigate to vendors page with the vendor's name for easy finding
    navigate('/vendors');
    setShowVendorDetail(false);
    setShowDuplicateAlert(false);
    setSelectedSearchVendor(null);
  }, [navigate]);

  const handleDuplicateCancel = useCallback(() => {
    setShowDuplicateAlert(false);
    // Do NOT set continuedAsNew = true;
    // Keeps warning user until they explicitly click "Create New Anyway"
  }, []);

  const handleDuplicateCreateAnyway = useCallback(() => {
    setShowDuplicateAlert(false);
    setSelectedSearchVendor(null);
    setShowVendorDetail(false);
    continuedAsNewRef.current = true;
    setContinuedAsNew(true);
    setShowSuggestions(false);
    setSearchResults([]);
  }, []);

  // When company name changes
  const handleCompanyNameChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newVal = e.target.value;
    setCompanyName(newVal);
  }, []);

  // Helper to trigger potential duplicate alert modal (persists until user clicks Create New Anyway)
  const checkAndShowDuplicateAlert = useCallback(() => {
    if (continuedAsNew || continuedAsNewRef.current) return;
    if (
      companyName.trim().length >= 2 &&
      !showVendorDetail &&
      !showDuplicateAlert
    ) {
      const bestMatch = searchResults.find((v) => v.score >= 50) || searchResults[0];
      if (bestMatch && bestMatch.score >= 50) {
        setSelectedSearchVendor(bestMatch);
        setShowDuplicateAlert(true);
      }
    }
  }, [companyName, searchResults, showVendorDetail, showDuplicateAlert, continuedAsNew]);

  // Handle blur on company name field — if there's an exact/high match, show duplicate alert
  const handleCompanyNameBlur = useCallback(() => {
    if (continuedAsNew || continuedAsNewRef.current) return;
    // Delay to let the suggestion click handler fire first
    setTimeout(() => {
      checkAndShowDuplicateAlert();
    }, 150);
  }, [checkAndShowDuplicateAlert, continuedAsNew]);

  const handleSendInviteClick = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!companyName.trim() || !contactEmail.trim() || !emailRegex.test(contactEmail.trim())) {
      setFormError('Please enter a valid Company Name and complete Email address (e.g. name@domain.com)');
      return;
    }
    if (contactPhone.trim()) {
      const digits = normalizeVendorPhone(contactPhone, contactCountryCode).replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) {
        setFormError('Please enter a valid phone number (7 to 15 digits)');
        return;
      }
    }
    setFormError(null);
    if (contactPhone.trim()) {
      setCheckingPhone(true);
      try {
        await verifyPhone();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to verify the phone number. Please try again.';
        setPhoneError(message);
        setFormError(message);
        return;
      } finally {
        setCheckingPhone(false);
      }
    }
    setShowPreSendConfidenceModal(true);
    setAuditLoading(true);

    try {
      // Search DB by company name, email, phone, and contact person
      const [byName, byEmail, byPhone, byPerson] = await Promise.all([
        procurementService.searchVendors(companyName.trim()).catch(() => []),
        contactEmail.trim() ? procurementService.searchVendors(contactEmail.trim()).catch(() => []) : Promise.resolve([]),
        contactPhone.trim() ? procurementService.searchVendors(contactPhone.trim()).catch(() => []) : Promise.resolve([]),
        contactPerson.trim() ? procurementService.searchVendors(contactPerson.trim()).catch(() => []) : Promise.resolve([]),
      ]);

      const dbResults = [...byName, ...byEmail, ...byPhone, ...byPerson];

      // Combine DB results with local invitations to find candidate matches
      const candidates: Array<{ companyName: string; contactEmail: string; contactPerson?: string; contactPhone?: string }> = [
        ...invitations.map(i => ({ companyName: i.companyName, contactEmail: i.contactEmail, contactPerson: i.contactPerson || undefined, contactPhone: i.contactPhone || undefined })),
        ...dbResults.map(v => ({ companyName: v.name, contactEmail: v.email, contactPerson: v.contactPerson || undefined, contactPhone: v.phone || v.contactPhone || undefined })),
      ];

      const formatPhoneWithCountryCode = (code: string, phone: string) => {
        const p = phone.trim();
        if (!p) return '';
        if (p.startsWith('+')) return p;
        const c = code.startsWith('+') ? code : `+${code}`;
        return `${c}${p.replace(/^0+/, '')}`;
      };

      const currentInput = {
        companyName: companyName.trim(),
        contactEmail: contactEmail.trim(),
        contactPerson: contactPerson.trim(),
        contactPhone: formatPhoneWithCountryCode(contactCountryCode, contactPhone),
      };

      const norm = (str?: string) => (str || '').trim().toLowerCase();

      // Priority Weights:
      // High Priority (Main): Company Name (40%), Vendor Email (40%)
      // Lower Priority: Contact Person (10%), Phone Number (10%)
      const WEIGHTS = {
        name: 0.40,
        email: 0.40,
        person: 0.10,
        phone: 0.10,
      };

      let bestNameMatch: { name: string; email: string; score: number } | null = null;
      let bestEmailMatch: { name: string; email: string; score: number } | null = null;
      let bestPersonMatch: { name: string; email: string; score: number } | null = null;
      let bestPhoneMatch: { name: string; email: string; score: number } | null = null;
      let bestSingleVendor: { name: string; email: string; score: number } | null = null;
      let bestSingleScore = 0;

      candidates.forEach((cand) => {
        // 1. Company Name Match (Main Priority · 40% - Rule 1 & 2: Positional Word 1 then Word 2)
        const nameScore = calculateFuzzyNameMatchScore(currentInput.companyName, cand.companyName);
        if (nameScore > (bestNameMatch?.score || 0)) {
          bestNameMatch = { name: cand.companyName, email: cand.contactEmail, score: nameScore };
        }

        // 2. Email Match (Main Priority · 40% - Rule 3: Validate @ se pehle and @ k baad me e.g. jai@helical.com vs jai@syspro.com)
        const inEmail = norm(currentInput.contactEmail);
        const exEmail = norm(cand.contactEmail);
        let emailScore = 0;
        if (inEmail && exEmail) {
          if (inEmail === exEmail) {
            emailScore = 100;
          } else {
            const [inUser, inDomain] = inEmail.split('@');
            const [exUser, exDomain] = exEmail.split('@');
            const genericDomains = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'live.com', 'rediffmail.com'];
            const isUserMatch = Boolean(inUser && exUser && inUser === exUser);
            const isDomainMatch = Boolean(inDomain && exDomain && inDomain === exDomain && !genericDomains.includes(inDomain));

            if (isUserMatch && isDomainMatch) {
              emailScore = 100;
            } else if (isUserMatch) {
              // @ se pehle matches! (e.g. jai@helical.com vs jai@syspro.com)
              emailScore = 75;
            } else if (isDomainMatch) {
              // @ k baad me matches (corporate domain)
              emailScore = 60;
            }
          }
        }
        if (emailScore > (bestEmailMatch?.score || 0)) {
          bestEmailMatch = { name: cand.companyName, email: cand.contactEmail, score: emailScore };
        }

        // 3. Contact Person Match (Lower Priority · 10%)
        const inPerson = norm(currentInput.contactPerson);
        const exPerson = norm(cand.contactPerson);
        let personScore = 0;
        if (inPerson && exPerson) {
          if (inPerson === exPerson) {
            personScore = 100;
          } else if (inPerson.includes(exPerson) || exPerson.includes(inPerson)) {
            personScore = 75;
          } else {
            const inWords = inPerson.split(/\s+/).filter(Boolean);
            const exWords = exPerson.split(/\s+/).filter(Boolean);
            if (inWords.some(w => exWords.includes(w) && w.length >= 3)) {
              personScore = 50;
            } else {
              const pDist = levenshteinDistance(inPerson, exPerson);
              const maxPL = Math.max(inPerson.length, exPerson.length);
              if (pDist <= 2 && maxPL >= 5) {
                personScore = Math.max(60, Math.round(((maxPL - pDist) / maxPL) * 100));
              }
            }
          }
        }
        if (personScore > (bestPersonMatch?.score || 0)) {
          bestPersonMatch = { name: cand.companyName, email: cand.contactEmail, score: personScore };
        }

        // 4. Phone Match (Lower Priority · 10% - Rule 4: Match phone numbers with country code e.g. +254755809333 vs +91755809333)
        const inPhoneDigits = (currentInput.contactPhone || '').replace(/\D/g, '');
        const exPhoneDigits = (cand.contactPhone || '').replace(/\D/g, '');
        let phoneScore = 0;
        if (inPhoneDigits && exPhoneDigits) {
          if (inPhoneDigits === exPhoneDigits) {
            phoneScore = 100;
          } else if (inPhoneDigits.endsWith(exPhoneDigits) || exPhoneDigits.endsWith(inPhoneDigits)) {
            phoneScore = 100;
          } else if (inPhoneDigits.length >= 7 && exPhoneDigits.length >= 7) {
            const minLen = Math.min(9, inPhoneDigits.length, exPhoneDigits.length);
            if (inPhoneDigits.slice(-minLen) === exPhoneDigits.slice(-minLen)) {
              // Same subscriber digits across country codes (e.g. +254755809333 vs +91755809333)
              phoneScore = 85;
            }
          }
        }
        if (phoneScore > (bestPhoneMatch?.score || 0)) {
          bestPhoneMatch = { name: cand.companyName, email: cand.contactEmail, score: phoneScore };
        }

        // Single candidate composite score
        const candTotal = Math.round(
          nameScore * WEIGHTS.name +
          emailScore * WEIGHTS.email +
          personScore * WEIGHTS.person +
          phoneScore * WEIGHTS.phone
        );

        if (candTotal > bestSingleScore) {
          bestSingleScore = candTotal;
          bestSingleVendor = { name: cand.companyName, email: cand.contactEmail, score: candTotal };
        }
      });

      const nameScore = bestNameMatch?.score || 0;
      const emailScore = bestEmailMatch?.score || 0;
      const personScore = bestPersonMatch?.score || 0;
      const phoneScore = bestPhoneMatch?.score || 0;

      // Priority-weighted comprehensive duplication score across DB matches
      const multiFieldScore = Math.round(
        nameScore * WEIGHTS.name +
        emailScore * WEIGHTS.email +
        personScore * WEIGHTS.person +
        phoneScore * WEIGHTS.phone
      );

      const finalScore = Math.max(bestSingleScore, multiFieldScore);

      let risk: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
      if (finalScore >= 60) risk = 'HIGH';
      else if (finalScore >= 25) risk = 'MEDIUM';

      // Detect if key fields matched different vendors (e.g. Name matched Ajabu Consulting, Email matched Embedded)
      const isMultiVendor = Boolean(
        bestNameMatch &&
        nameScore >= 40 &&
        bestEmailMatch &&
        emailScore >= 50 &&
        norm(bestNameMatch.name) !== norm(bestEmailMatch.name)
      );

      let multiSummary = '';
      if (isMultiVendor && bestNameMatch && bestEmailMatch) {
        multiSummary = `${bestNameMatch.name} (Name ${nameScore}%) & ${bestEmailMatch.name} (Email ${emailScore}%)`;
      }

      const primaryMatchedVendor = isMultiVendor
        ? (bestSingleVendor || bestNameMatch)
        : (bestSingleVendor || bestNameMatch || bestEmailMatch || bestPersonMatch || bestPhoneMatch);

      setAuditResult({
        score: finalScore,
        duplicationRisk: risk,
        matchedVendor: finalScore > 0 && primaryMatchedVendor ? primaryMatchedVendor : null,
        isMultiVendorMatch: isMultiVendor,
        multiVendorSummary: multiSummary,
        breakdown: {
          nameScore,
          nameVendor: bestNameMatch && nameScore > 0 ? bestNameMatch.name : undefined,
          emailScore,
          emailVendor: bestEmailMatch && emailScore > 0 ? bestEmailMatch.name : undefined,
          personScore,
          personVendor: bestPersonMatch && personScore > 0 ? bestPersonMatch.name : undefined,
          phoneScore,
          phoneVendor: bestPhoneMatch && phoneScore > 0 ? bestPhoneMatch.name : undefined,
        },
      });
    } catch {
      setAuditResult({
        score: 0,
        duplicationRisk: 'LOW',
        matchedVendor: null,
      });
    } finally {
      setAuditLoading(false);
    }
  }, [companyName, contactEmail, contactPerson, contactPhone, contactCountryCode, invitations, verifyPhone]);

  const executeSendInvite = useCallback(async () => {
    setShowPreSendConfidenceModal(false);
    setSending(true);
    setFormError(null);
    setSentSuccess('');
    try {
      // Recheck immediately before sending, even when an advisory name match was dismissed.
      await verifyPhone();
      const validItems = items
        .map((it) => ({ itemCode: it.itemCode.trim(), itemName: it.itemName.trim() }))
        .filter((it) => it.itemCode && it.itemName);
      const { invitation: inv, emailSent, message } = await procurementService.sendInvitation({
        companyName: companyName.trim(),
        contactEmail: contactEmail.trim(),
        contactPerson: contactPerson.trim() || undefined,
        contactPhone: contactPhone.trim() ? normalizeVendorPhone(contactPhone, contactCountryCode) : undefined,
        category: selectedCategory.trim() || undefined,
        categoryId: selectedCategoryId || undefined,
        supplierType: supplierType.trim() || undefined,
        notes: notes.trim() || undefined,
        documentIds: selectedDocIds.length > 0 ? selectedDocIds : undefined,
        flexiFields: onboardingFlexiFields.length > 0
          ? onboardingFlexiFields.map((f) => ({
              fieldKey: f.fieldKey || '',
              label: f.label,
              fieldType: f.fieldType,
              options: f.options,
              validationRules: f.validationRules ?? undefined,
            }))
          : undefined,
        ndaMndaRequired: (ndaRequired && mndaRequired) || undefined,
        ndaRequired: ndaRequired || undefined,
        mndaRequired: mndaRequired || undefined,
        anyOtherRequired: anyOtherRequired || undefined,
        ndaTemplateId: ndaTemplateId || undefined,
        mndaTemplateId: mndaTemplateId || undefined,
        anyOtherTemplateId: anyOtherTemplateId || undefined,
      });
      setCompanyName('');
      setContactEmail('');
      setContactPerson('');
      setContactPhone('');
      setSelectedCategory('');
      setSelectedCategoryId(null);
      setSupplierType('');
      setNotes('');
      setItems([]);
      setSelectedDocIds([]);
      setOnboardingFlexiFields([]);
      setNdaRequired(false);
      setMndaRequired(false);
      setAnyOtherRequired(false);
      setNdaTemplateId(null);
      setMndaTemplateId(null);
      setAnyOtherTemplateId(null);
      setSelectedSearchVendor(null);
      hasShownDuplicateRef.current = false;
      continuedAsNewRef.current = false;
      setContinuedAsNew(false);
      reload();
      if (!emailSent) {
        setFormError(
          message ||
            `Vendor saved in queue but email was NOT sent to ${inv.contactEmail}. Check backend terminal for "Email failed" and verify Gmail App Password in .env`
        );
        setSentSuccess('');
      } else {
        setFormError(null);
        setSentSuccess(message || `Invitation email sent to ${inv.contactEmail} (Accept / Decline).`);
        setSentSuccessModal({
          companyName: inv.companyName,
          contactEmail: inv.contactEmail,
          inviteCode: inv.inviteCode,
          expiresAt: inv.expiresAt,
          itemsCount: validItems.length,
          documentsCount: selectedDocIds.length,
        });
      }
      setTimeout(() => setSentSuccess(''), 6000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to send invitation');
    } finally {
      setSending(false);
    }
  }, [companyName, contactEmail, contactPerson, contactPhone, contactCountryCode, notes, items, selectedCategory, selectedCategoryId, supplierType, selectedDocIds, onboardingFlexiFields, ndaRequired, mndaRequired, anyOtherRequired, ndaTemplateId, mndaTemplateId, anyOtherTemplateId, reload, verifyPhone]);

  const handleCopyCode = useCallback((code: string) => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  }, []);

  const handleResend = useCallback(async (inv: VendorInvitationRow) => {
    setFormError(null);
    setResendingId(inv.id);
    try {
      await procurementService.resendInvitation(inv.id);
      reload();
      setResentSuccessModal(inv);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to resend invitation');
    } finally {
      setResendingId(null);
    }
  }, [reload]);

  const handleDelete = useCallback(async (id: number) => {
    setFormError(null);
    // Optimistic: hide from UI immediately
    setDeletingIds(prev => new Set(prev).add(id));
    try {
      await procurementService.deleteInvitation(id);
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to delete invitation');
      // Restore on failure
      setDeletingIds(prev => { const next = new Set(prev); next.delete(id); return next; });
    }
  }, [reload]);

  const renderInvitationCard = (inv: VendorInvitationRow, _compact: boolean) => {
    const st = statusConfig[inv.status];

    return (
      <div
        key={inv.id}
        className="group relative rounded-xl border border-border/65 bg-card p-4 transition-all hover:border-primary/40 hover:shadow-xs"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span
                className="cursor-pointer font-semibold text-foreground hover:text-primary transition-colors flex items-center gap-1.5"
                onClick={goToQueue}
              >
                {inv.companyName}
                {(inv.status === 'in_queue' || inv.status === 'approved') && (
                  <ExternalLink size={12} className="text-muted-foreground" />
                )}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <Mail size={12} /> {inv.contactEmail}
              </span>
              {inv.contactPerson && (
                <span className="flex items-center gap-1">
                  <Users size={12} /> {inv.contactPerson}
                </span>
              )}
              {inv.category && (
                <span className="flex items-center gap-1 font-medium text-primary">
                  <Tag size={12} /> {inv.category}
                </span>
              )}
              {inv.supplierType && (
                <span className="flex items-center gap-1 font-medium text-muted-foreground">
                  <Globe size={12} /> {inv.supplierType}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <Badge tone={getStatusTone(inv.status)}>
              <span className="size-1.5 rounded-full bg-current mr-1" />
              {st.label}
            </Badge>
            <span className="text-[11px] text-muted-foreground">Sent: {inv.sentAt}</span>
          </div>
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-border/50 pt-3">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-lg bg-muted/60 px-2.5 py-1 text-xs font-mono font-medium text-foreground hover:bg-muted transition-colors"
            onClick={(e) => { e.stopPropagation(); handleCopyCode(inv.inviteCode); }}
            title="Click to copy invite code"
          >
            <span>{inv.inviteCode}</span>
            {copiedCode === inv.inviteCode ? (
              <CheckCircle2 size={12} className="text-emerald-500" />
            ) : (
              <Copy size={12} className="text-muted-foreground" />
            )}
          </button>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={(e) => { e.stopPropagation(); setDetailInvitation(inv); }}
              title="View full invitation details"
            >
              <FileText className="size-3.5 mr-1" /> Details
            </Button>

            {(inv.status === 'expired' || inv.status === 'pending') && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={(e) => { e.stopPropagation(); if (canCreateOnboarding) handleResend(inv); }}
                disabled={!canCreateOnboarding || resendingId === inv.id}
                title={!canCreateOnboarding ? 'Admin has not allowed this action. You do not have permission to resend invitations.' : 'Resend Email'}
              >
                <RefreshCw className={cn("size-3.5 mr-1", resendingId === inv.id && "animate-spin")} />
                {resendingId === inv.id ? 'Resending…' : 'Resend'}
              </Button>
            )}

            {inv.status !== 'approved' && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                onClick={(e) => { e.stopPropagation(); if (canCreateOnboarding) handleDelete(inv.id); }}
                disabled={!canCreateOnboarding}
                title={!canCreateOnboarding ? 'Admin has not allowed this action. You do not have permission to delete invitations.' : 'Delete Invitation'}
              >
                <Trash2 className="size-3.5" />
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const sentInvitationsContent = loading ? (
    <div className="p-8 text-center text-sm text-muted-foreground">Loading invitations…</div>
  ) : visibleInvitations.length === 0 ? (
    <EmptyState
      className="m-2 min-h-64 border-0 shadow-none"
      icon={Send}
      title="No invitations sent yet"
      description="Use the form to invite a supplier to register."
    />
  ) : (
    <div className="space-y-3">
      {visibleInvitations.map((inv) => renderInvitationCard(inv, true))}
      {/* Show deleting items with reduced opacity */}
      {invitations.filter((inv) => deletingIds.has(inv.id)).map((inv) => (
        <div key={inv.id} className="rounded-xl border border-border/50 bg-card p-4 opacity-35 pointer-events-none">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold text-foreground">{inv.companyName}</p>
              <p className="text-xs text-muted-foreground">{inv.contactEmail}</p>
            </div>
            <span className="text-xs text-muted-foreground">Deleting…</span>
          </div>
        </div>
      ))}
    </div>
  );

  if (!isSuperAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 max-w-lg mx-auto text-center space-y-4">
        <div className="inline-flex p-4 rounded-2xl bg-destructive/10 text-destructive mb-2">
          <ShieldCheck size={40} />
        </div>
        <h2 className="text-2xl font-bold text-foreground">Access Restricted to Super Admin</h2>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Vendor Onboarding is managed centrally for the entire organization. Only Super Administrators are authorized to invite and onboard new suppliers.
        </p>
        <Button onClick={() => navigate('/vendors')}>Go to Vendors Directory</Button>
      </div>
    );
  }

  return (
    <PageFrame className="new-onboarding-workspace">
      {(error || formError) && (
        <MessageStrip type="error" onClose={() => setFormError(null)}>
          {formError || error}
        </MessageStrip>
      )}

      <PageLead
        title="Vendor Onboarding"
        description="Send invitations to suppliers — they register and enter the approval queue."
        actions={
          <Button variant="outline" onClick={() => navigate('/onboarding/queue')}>
            View Onboarding Queue <ArrowRight className="size-4 ml-1.5" />
          </Button>
        }
      />

      {/* KPI Cards */}
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { icon: Send, tone: 'primary' as const, value: sentCount, label: 'Invitations Sent', detail: 'All sent invitations' },
          { icon: Clock, tone: 'warning' as const, value: pendingCount, label: 'Waiting for user response', detail: 'Pending vendor response' },
          { icon: CheckCircle2, tone: 'success' as const, value: inQueueCount, label: 'In Approval Queue', detail: 'Ready for approval' },
        ].map((c) => (
          <MetricCard
            key={c.label}
            icon={c.icon}
            tone={c.tone}
            value={c.value}
            label={c.label}
            detail={c.detail}
            className="select-none outline-none focus-visible:ring-2 focus-visible:ring-ring/50 transition-all duration-200"
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left Column (60%): Grouped Form Sections */}
        <div className="lg:col-span-7">
          <form onSubmit={handleSendInviteClick} noValidate className="space-y-5">
            {sentSuccess && (
              <MessageStrip type="success" compact onClose={() => setSentSuccess('')} autoHideMs={4000}>
                {sentSuccess}
              </MessageStrip>
            )}

            {/* 1. Supplier Details Section */}
            <Card className="p-5 border-border/70 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-border/60 pb-3 text-sm font-semibold text-foreground">
                <Building2 className="size-4 text-primary" />
                <span>Supplier Details</span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Company Name */}
                <div className="sm:col-span-2 onb-form-field">
                  <label className="onb-form-field__label" htmlFor="onb-company">
                    Company Name <span className="onb-required" aria-hidden="true">*</span>
                    {searchLoading && <span className="onb-search-spinner" />}
                  </label>
                  <div className="onb-form-field__input-wrap">
                    <Building2 size={16} className="onb-form-field__icon" />
                    <Input
                      id="onb-company"
                      ref={companyNameRef}
                      type="text"
                      value={companyName}
                      onChange={handleCompanyNameChange}
                      onFocus={() => {
                        if (searchResults.length > 0 && companyName.trim().length >= 2 && !continuedAsNewRef.current) {
                          setShowSuggestions(true);
                        }
                      }}
                      onBlur={handleCompanyNameBlur}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          setShowSuggestions(false);
                          emailRef.current?.focus();
                        }
                      }}
                      placeholder="e.g. Aztech Components Ltd"
                      required
                      autoComplete="off"
                      className="onb-form-field__input"
                    />
                  </div>
                  <VendorSuggestDropdown
                    query={companyName}
                    results={searchResults}
                    loading={searchLoading}
                    hasSearched={hasSearched}
                    onSelect={handleSelectSearchResult}
                    onClose={handleCloseSuggestions}
                    anchorRef={companyNameRef}
                    visible={showSuggestions}
                  />
                </div>

                {/* Vendor Email */}
                <div className="sm:col-span-2 onb-form-field">
                  <label className="onb-form-field__label" htmlFor="onb-email">Vendor Email <span className="onb-required" aria-hidden="true">*</span></label>
                  <div className="onb-form-field__input-wrap">
                    <Mail size={16} className="onb-form-field__icon" />
                    <Input
                      id="onb-email"
                      ref={emailRef}
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      onFocus={() => {
                        checkAndShowDuplicateAlert();
                      }}
                      placeholder="vendor@company.com"
                      required
                      className={`onb-form-field__input ${isEmailInvalid ? 'onb-form-field__input--error' : ''}`}
                      aria-invalid={isEmailInvalid}
                      aria-describedby={isEmailInvalid ? "onb-email-error" : undefined}
                    />
                  </div>
                  {isEmailInvalid && (
                    <span id="onb-email-error" className="onb-field-error" role="alert">
                      Please enter a valid email address with domain extension (e.g. name@domain.com)
                    </span>
                  )}
                </div>

                {/* Contact Person */}
                <div className="onb-form-field">
                  <label className="onb-form-field__label" htmlFor="onb-contact">Contact Person</label>
                  <div className="onb-form-field__input-wrap">
                    <Users size={16} className="onb-form-field__icon" />
                    <Input
                      id="onb-contact"
                      type="text"
                      value={contactPerson}
                      onChange={(e) => setContactPerson(e.target.value)}
                      onFocus={() => {
                        checkAndShowDuplicateAlert();
                      }}
                      placeholder="Full name"
                      className="onb-form-field__input"
                    />
                  </div>
                </div>

                {/* Phone Number */}
                <div className="onb-form-field">
                  <label className="onb-form-field__label" htmlFor="onb-phone">Phone Number</label>
                  <PhoneInput
                    id="onb-phone"
                    countryCode={contactCountryCode}
                    onCountryCodeChange={setContactCountryCode}
                    value={contactPhone}
                    onChange={setContactPhone}
                    hasError={isPhoneInvalid || !!phoneError}
                    placeholder="Type your mobile number"
                  />
                  {checkingPhone && <span className="text-xs text-muted-foreground" role="status">Checking phone number…</span>}
                  {phoneError && <span className="onb-field-error" role="alert">{phoneError}</span>}
                  {isPhoneInvalid && (
                    <span className="onb-field-error" role="alert">
                      Please enter a valid phone number (7 to 15 digits)
                    </span>
                  )}
                </div>
              </div>
            </Card>

            {/* 2. Supplier Information Section */}
            <Card className="p-5 border-border/70 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-border/60 pb-3 text-sm font-semibold text-foreground">
                <Tag className="size-4 text-primary" />
                <span>Supplier Information</span>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* Supplier Class / Vendor Category */}
                  <div className="onb-form-field">
                    <label className="onb-form-field__label" htmlFor="onb-category">Supplier Class</label>
                    <div className="onb-form-field__input-wrap">
                      <Tag size={16} className="onb-form-field__icon" />
                      <Select
                        id="onb-category"
                        value={
                          selectedCategoryId ||
                          (supplierClasses.find((sc) => sc.name === selectedCategory)?.id ||
                           categories.find((c) => c.name === selectedCategory)?.id ||
                           '')
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          const classObj = supplierClasses.find((sc) => sc.id === val);
                          if (classObj) {
                            setSelectedCategory(classObj.name);
                            setSelectedCategoryId(classObj.id);
                          } else {
                            const catObj = categories.find((c) => c.id === val);
                            if (catObj) {
                              setSelectedCategory(catObj.name);
                              setSelectedCategoryId(catObj.id);
                            } else {
                              setSelectedCategory('');
                              setSelectedCategoryId(null);
                            }
                          }
                        }}
                        className="onb-form-field__input"
                        style={{ cursor: 'pointer' }}
                      >
                        <option value="">Select Supplier Class (optional)</option>
                        {supplierClasses.length > 0 ? (
                          supplierClasses.map((sc) => (
                            <option key={sc.id} value={sc.id}>
                              {sc.name}{sc.code ? ` (${sc.code})` : ''}
                            </option>
                          ))
                        ) : (
                          categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))
                        )}
                      </Select>
                    </div>
                  </div>

                  {/* Supplier Type */}
                  <div className="onb-form-field">
                    <label className="onb-form-field__label" htmlFor="onb-supplier-type">Supplier Type</label>
                    <div className="onb-form-field__input-wrap">
                      <Globe size={16} className="onb-form-field__icon" />
                      <Select
                        id="onb-supplier-type"
                        value={supplierType}
                        onChange={(e) => setSupplierType(e.target.value)}
                        className="onb-form-field__input"
                        style={{ cursor: 'pointer' }}
                      >
                        <option value="">Select Supplier Type (optional)</option>
                        <option value="Domestic Supplier">Domestic Supplier</option>
                        <option value="Overseas Supplier">Overseas Supplier</option>
                        <option value="International Supplier">International Supplier</option>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* Notes */}
                <div className="onb-form-field">
                  <label className="onb-form-field__label" htmlFor="onb-notes">Notes</label>
                  <Textarea
                    id="onb-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={2}
                    placeholder="e.g. Preferred IT hardware supplier..."
                    className="onb-form-field__textarea"
                  />
                </div>

                <OnboardingFieldSelector
                  fields={preconfiguredOnboardingFields}
                  selected={onboardingFlexiFields}
                  onChange={setOnboardingFlexiFields}
                  loading={fieldsLoading}
                  error={fieldsError}
                  onRetry={reloadFields}
                  disabled={!canCreateOnboarding || sending}
                />
              </div>
            </Card>

            {/* 3. Requirements Section */}
            <Card className="p-5 border-border/70 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-border/60 pb-3 text-sm font-semibold text-foreground">
                <Package className="size-4 text-primary" />
                <span>Requirements</span>
              </div>

              <div className="space-y-4">
                {/* Items — Compact Summary + Popup Trigger */}
                <div className="onb-items-bar">
                  <div className="onb-items-bar__left">
                    <Package size={15} />
                    <span className="onb-items-bar__label">Required Items</span>
                    {items.length > 0 && (
                      <span className="onb-items-bar__count">{items.length}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="onb-items-bar__btn"
                    ref={itemsBarBtnRef}
                    onClick={() => setShowItemsPopup(true)}
                  >
                    <Plus size={14} />
                    {items.length === 0 ? 'Add Items' : `Edit Items (${items.length})`}
                  </button>
                </div>

                {items.length > 0 && (
                  <div className="onb-items-preview">
                    {items.slice(0, 4).map((item, idx) => (
                      <span key={idx} className="onb-items-preview__chip">
                        <span className="onb-items-preview__code">{item.itemCode || '?'}</span>
                        <span className="onb-items-preview__name">{item.itemName || 'Unnamed'}</span>
                      </span>
                    ))}
                    {items.length > 4 && (
                      <span className="onb-items-preview__more">+{items.length - 4} more</span>
                    )}
                  </div>
                )}

                {/* Legal Documents Section (NDA & MNDA) */}
                {(() => {
                  const legalOpen = [ndaRequired, mndaRequired, anyOtherRequired];
                  const selectedCount = legalOpen.filter(Boolean).length;
                  return (
                    <div className="onb-legal-docs-section">
                      <button
                        type="button"
                        className="onb-legal-docs-section__header onb-legal-docs-section__header--btn"
                        onClick={() => setLegalDocsOpen(o => !o)}
                        aria-expanded={legalDocsOpen}
                      >
                        <ShieldCheck size={15} className="onb-legal-docs-section__header-icon" />
                        <span className="onb-legal-docs-section__header-title">Legal Documents</span>
                        {selectedCount > 0 && (
                          <span className="onb-legal-docs-section__count-badge">{selectedCount} selected</span>
                        )}
                        <ChevronDown
                          size={15}
                          className={`onb-legal-docs-section__chevron ${legalDocsOpen ? 'onb-legal-docs-section__chevron--open' : ''}`}
                        />
                      </button>

                      {legalDocsOpen && (
                        <div className="onb-legal-docs-dropdown">
                          {/* NDA Row */}
                          <div className={`onb-legal-doc-row ${ndaRequired ? 'onb-legal-doc-row--active' : ''}`}>
                            <div className="onb-legal-doc-row__left">
                              <label className="onb-legal-doc-row__toggle">
                                <input
                                  type="checkbox"
                                  checked={ndaRequired}
                                  onChange={(e) => {
                                    setNdaRequired(e.target.checked);
                                    if (e.target.checked) {
                                      setNdaTemplateId(null);
                                      handleOpenNdaTemplateModal();
                                    } else {
                                      setNdaTemplateId(null);
                                    }
                                  }}
                                  className="onb-nda-checkbox"
                                />
                                <div className="onb-legal-doc-row__info">
                                  <span className="onb-legal-doc-row__name">NDA Agreement</span>
                                  <span className="onb-legal-doc-row__desc">Non-Disclosure Agreement</span>
                                </div>
                              </label>
                            </div>
                            <div className="onb-legal-doc-row__right">
                              {ndaRequired && (
                                <>
                                  {ndaTemplateId ? (
                                    <span className="onb-legal-doc-row__selected-badge">
                                      <FileText size={11} />
                                      {ndaTemplates.find(t => t.id === ndaTemplateId)?.name || 'Template Selected'}
                                    </span>
                                  ) : (
                                    <span className="onb-legal-doc-row__warn">No template selected</span>
                                  )}
                                  <button
                                    type="button"
                                    className="onb-legal-doc-row__choose-btn"
                                    onClick={handleOpenNdaTemplateModal}
                                  >
                                    {ndaTemplateId ? 'Change' : 'Choose Template'}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {/* MNDA Row */}
                          <div className={`onb-legal-doc-row ${mndaRequired ? 'onb-legal-doc-row--active' : ''}`}>
                            <div className="onb-legal-doc-row__left">
                              <label className="onb-legal-doc-row__toggle">
                                <input
                                  type="checkbox"
                                  checked={mndaRequired}
                                  onChange={(e) => {
                                    setMndaRequired(e.target.checked);
                                    if (e.target.checked) {
                                      setMndaTemplateId(null);
                                      handleOpenMndaTemplateModal();
                                    } else {
                                      setMndaTemplateId(null);
                                    }
                                  }}
                                  className="onb-nda-checkbox"
                                />
                                <div className="onb-legal-doc-row__info">
                                  <span className="onb-legal-doc-row__name">MNDA Agreement</span>
                                  <span className="onb-legal-doc-row__desc">Mutual Non-Disclosure Agreement</span>
                                </div>
                              </label>
                            </div>
                            <div className="onb-legal-doc-row__right">
                              {mndaRequired && (
                                <>
                                  {mndaTemplateId ? (
                                    <span className="onb-legal-doc-row__selected-badge">
                                      <FileText size={11} />
                                      {mndaTemplates.find(t => t.id === mndaTemplateId)?.name || 'Template Selected'}
                                    </span>
                                  ) : (
                                    <span className="onb-legal-doc-row__warn">No template selected</span>
                                  )}
                                  <button
                                    type="button"
                                    className="onb-legal-doc-row__choose-btn"
                                    onClick={handleOpenMndaTemplateModal}
                                  >
                                    {mndaTemplateId ? 'Change' : 'Choose Template'}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Any Other Row */}
                          <div className={`onb-legal-doc-row ${anyOtherRequired ? 'onb-legal-doc-row--active' : ''}`}>
                            <div className="onb-legal-doc-row__left">
                              <label className="onb-legal-doc-row__toggle">
                                <input
                                  type="checkbox"
                                  checked={anyOtherRequired}
                                  onChange={(e) => {
                                    setAnyOtherRequired(e.target.checked);
                                    if (e.target.checked) {
                                      setAnyOtherTemplateId(null);
                                      handleOpenAnyOtherTemplateModal();
                                    } else {
                                      setAnyOtherTemplateId(null);
                                    }
                                  }}
                                  className="onb-nda-checkbox"
                                />
                                <div className="onb-legal-doc-row__info">
                                  <span className="onb-legal-doc-row__name">Any Other Agreement</span>
                                  <span className="onb-legal-doc-row__desc">Other legal / compliance document</span>
                                </div>
                              </label>
                            </div>
                            <div className="onb-legal-doc-row__right">
                              {anyOtherRequired && (
                                <>
                                  {anyOtherTemplateId ? (
                                    <span className="onb-legal-doc-row__selected-badge">
                                      <FileText size={11} />
                                      {anyOtherTemplates.find(t => t.id === anyOtherTemplateId)?.name || 'Template Selected'}
                                    </span>
                                  ) : (
                                    <span className="onb-legal-doc-row__warn">No template selected</span>
                                  )}
                                  <button
                                    type="button"
                                    className="onb-legal-doc-row__choose-btn"
                                    onClick={handleOpenAnyOtherTemplateModal}
                                  >
                                    {anyOtherTemplateId ? 'Change' : 'Choose Template'}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Documents — Compact Summary + Popup Trigger */}
                <div className="onb-items-bar">
                  <div className="onb-items-bar__left">
                    <FileText size={15} />
                    <span className="onb-items-bar__label">Required Documents</span>
                    {selectedDocIds.length > 0 && (
                      <span className="onb-items-bar__count">{selectedDocIds.length}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="onb-items-bar__btn"
                    ref={docsBarBtnRef}
                    onClick={handleOpenDocsPopup}
                  >
                    <Plus size={14} />
                    {selectedDocIds.length === 0 ? 'Select Documents' : `Edit (${selectedDocIds.length})`}
                  </button>
                </div>

                {selectedDocNames.length > 0 && (
                  <div className="onb-items-preview">
                    {selectedDocNames.slice(0, 6).map((name, idx) => (
                      <span key={idx} className="onb-items-preview__chip">
                        <FileText size={12} style={{ opacity: 0.6, flexShrink: 0 }} />
                        <span className="onb-items-preview__name">{name}</span>
                      </span>
                    ))}
                    {selectedDocNames.length > 6 && (
                      <span className="onb-items-preview__more">+{selectedDocNames.length - 6} more</span>
                    )}
                  </div>
                )}
              </div>
            </Card>

            {/* 4. Send Invitation Section */}
            <Card className="p-5 border-border/70 shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-border/60 pb-3 text-sm font-semibold text-foreground">
                <Send className="size-4 text-primary" />
                <span>Send Invitation</span>
              </div>

              <div className="onb-form-info">
                <Info size={16} className="onb-form-info__icon" />
                <p>
                  Vendor receives a professional invitation email with <strong>Accept</strong> and{' '}
                  <strong>Decline</strong> buttons.{items.length > 0 && ' Items will be included in the email and as a downloadable Excel attachment.'} After they accept, they appear in{' '}
                  <strong>Onboarding Queue</strong> for your approval.
                </p>
              </div>

              {formError && (
                <MessageStrip type="error" compact onClose={() => setFormError(null)}>
                  {formError}
                </MessageStrip>
              )}

              <button
                type="submit"
                disabled={sending || checkingPhone || auditLoading || !canCreateOnboarding}
                title={!canCreateOnboarding ? 'Admin has not allowed this action. You do not have permission to send onboarding invitations.' : 'Send Invitation Email'}
                style={!canCreateOnboarding ? { opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
                className={`onb-form-submit ${!canCreateOnboarding ? 'onb-form-submit--disabled' : ''}`}
              >
                {sending ? (
                  <span className="onb-form-submit__pulse">Sending...</span>
                ) : checkingPhone ? (
                  <span className="onb-form-submit__pulse">Verifying Phone...</span>
                ) : (
                  <><Send size={16} /> Send Invitation Email</>
                )}
              </button>
            </Card>
          </form>
        </div>

        {/* Right Column (40%): Sticky Summary + Sent Invitations */}
        <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-6">
          {/* Invitation Summary Card */}
          <Card className="p-5 border-border/70 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3 text-sm font-semibold text-foreground">
              <div className="flex items-center gap-2">
                <FileText className="size-4 text-primary" />
                <span>Invitation Summary</span>
              </div>
              <Badge tone={companyName.trim() ? 'primary' : 'neutral'}>
                {companyName.trim() ? 'Draft In Progress' : 'New Invitation'}
              </Badge>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Supplier</span>
                <span className="font-semibold text-foreground truncate max-w-[180px]">
                  {companyName.trim() || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Email</span>
                <span className="font-medium text-foreground truncate max-w-[180px]">
                  {contactEmail.trim() || '—'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Supplier Class</span>
                <span className="font-medium text-foreground">
                  {selectedCategory || 'Not specified'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Supplier Type</span>
                <span className="font-medium text-foreground">
                  {supplierType || 'Not specified'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Required Items</span>
                <Badge tone={items.length > 0 ? 'info' : 'neutral'}>
                  {items.length} {items.length === 1 ? 'item' : 'items'}
                </Badge>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Legal Agreements</span>
                <Badge tone={([ndaRequired, mndaRequired, anyOtherRequired].filter(Boolean).length) > 0 ? 'info' : 'neutral'}>
                  {[ndaRequired, mndaRequired, anyOtherRequired].filter(Boolean).length} selected
                </Badge>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Required Documents</span>
                <Badge tone={selectedDocIds.length > 0 ? 'info' : 'neutral'}>
                  {selectedDocIds.length} {selectedDocIds.length === 1 ? 'document' : 'documents'}
                </Badge>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">Custom Flexi Fields</span>
                <Badge tone={onboardingFlexiFields.length > 0 ? 'info' : 'neutral'}>
                  {onboardingFlexiFields.length} {onboardingFlexiFields.length === 1 ? 'field' : 'fields'}
                </Badge>
              </div>
            </div>
          </Card>

          {/* Sent Invitations Card */}
          <Card className="overflow-hidden border-border/70 shadow-xs transition-all duration-200">
            <div className="flex items-center justify-between border-b border-border/60 bg-muted/40 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <List className="size-4.5 text-muted-foreground" />
                <h2 className="text-base font-semibold text-foreground">
                  Sent Invitations <span className="ml-1 text-sm font-normal text-muted-foreground">({invitations.length})</span>
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => navigate('/onboarding/queue')}>
                  View Onboarding Queue <ArrowRight className="size-3.5 ml-1" />
                </Button>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => setIsSentExpanded(true)} title="Expand">
                  <Maximize2 className="size-4" />
                </Button>
              </div>
            </div>

            <div className="p-4 sm:p-5">
              {sentInvitationsContent}
            </div>
          </Card>

          {isSentExpanded && createPortal(
            <div
              className="fixed inset-0 z-[10500] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 sm:p-6"
              onClick={() => setIsSentExpanded(false)}
            >
              <Card
                className="flex flex-col w-full max-w-5xl max-h-[calc(100vh-48px)] overflow-hidden bg-card border-border shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-border/60 bg-muted/40 px-5 py-4 shrink-0">
                  <div className="flex items-center gap-2.5">
                    <List className="size-4.5 text-muted-foreground" />
                    <h2 className="text-base font-semibold text-foreground">
                      Sent Invitations <span className="ml-1 text-sm font-normal text-muted-foreground">({invitations.length})</span>
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => { setIsSentExpanded(false); navigate('/onboarding/queue'); }}>
                      View Onboarding Queue <ArrowRight className="size-3.5 ml-1" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon-sm" onClick={() => setIsSentExpanded(false)} title="Minimize">
                      <Minimize2 className="size-4" />
                    </Button>
                  </div>
                </div>
                <div className="p-4 sm:p-5 overflow-y-auto flex-1 min-h-0">
                  {sentInvitationsContent}
                </div>
              </Card>
            </div>,
            document.body
          )}
        </div>
      </div>

          {/* ── Desktop-style Required Items Window ── */}
          <DesktopWindow
            open={showItemsPopup}
            onClose={() => { setShowItemsPopup(false); setItemsMinimized(false); }}
            onMinimize={() => setItemsMinimized(true)}
            minimized={itemsMinimized}
            onRestore={() => setItemsMinimized(false)}
            title="Required Items"
            icon={<Package size={16} />}
            defaultWidth={760}
            defaultHeight={560}
            minWidth={480}
            minHeight={320}
            hasUnsavedChanges={items.some(item => item.itemCode.trim() || item.itemName.trim())}
            confirmMessage="You have items with data entered. Discard changes?"
            restoreFocusRef={itemsBarBtnRef}
            footer={
              <>
                <button type="button" className="onb-popup-add-btn" onClick={addItem}>
                  <Plus size={14} /> Add Item
                </button>
                <button
                  type="button"
                  className="onb-popup-done-btn"
                  onClick={() => { setShowItemsPopup(false); setItemsMinimized(false); }}
                >
                  Done ({items.length})
                </button>
              </>
            }
          >
            {items.length > 0 ? (
              <>
                <div className="onb-popup-table">
                  <div className="onb-popup-table__head">
                    <span className="onb-popup-table__col onb-popup-table__col--code">Item Code</span>
                    <span className="onb-popup-table__col onb-popup-table__col--name">Item Name</span>
                    <span className="onb-popup-table__col onb-popup-table__col--action"></span>
                  </div>
                  {items.map((item, idx) => (
                    <div key={idx} className="onb-popup-table__row">
                      <div className="onb-popup-table__col onb-popup-table__col--code">
                        <div className="onb-popup-input-wrap">
                          <Hash size={13} className="onb-popup-input-icon" />
                          <input
                            type="text"
                            value={item.itemCode}
                            onChange={(e) => updateItem(idx, 'itemCode', e.target.value)}
                            placeholder="e.g. MAT-001"
                            className="onb-popup-input"
                            autoFocus={idx === items.length - 1}
                          />
                        </div>
                      </div>
                      <div className="onb-popup-table__col onb-popup-table__col--name">
                        <div className="onb-popup-input-wrap">
                          <Package size={13} className="onb-popup-input-icon" />
                          <input
                            type="text"
                            value={item.itemName}
                            onChange={(e) => updateItem(idx, 'itemName', e.target.value)}
                            placeholder="e.g. Steel Rod 10mm"
                            className="onb-popup-input"
                          />
                        </div>
                      </div>
                      <div className="onb-popup-table__col onb-popup-table__col--action">
                        <button
                          type="button"
                          className="onb-popup-remove-btn"
                          onClick={() => removeItem(idx)}
                          title="Remove item"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className="onb-popup-body-add-btn"
                  onClick={addItem}
                >
                  <Plus size={14} /> Add Another Item
                </button>
              </>
            ) : (
              <div className="onb-popup-empty">
                <Package size={28} />
                <p className="onb-popup-empty__title">No items added</p>
                <p className="onb-popup-empty__desc">Start by adding your first required item.</p>
                <button
                  type="button"
                  className="onb-popup-body-add-btn onb-popup-body-add-btn--centered"
                  onClick={addItem}
                >
                  <Plus size={16} /> Add First Item
                </button>
              </div>
            )}
          </DesktopWindow>

          {/* ── Desktop-style Document Selection Window ── */}
          <DesktopWindow
            open={showDocsPopup}
            onClose={() => { setShowDocsPopup(false); setDocsMinimized(false); }}
            onMinimize={() => setDocsMinimized(true)}
            minimized={docsMinimized}
            onRestore={() => setDocsMinimized(false)}
            title="Select Required Documents"
            icon={<FileText size={16} />}
            defaultWidth={640}
            defaultHeight={520}
            minWidth={400}
            minHeight={300}
            hasUnsavedChanges={selectedDocIds.length > 0}
            confirmMessage="Discard document selection?"
            restoreFocusRef={docsBarBtnRef}
            footer={
              <button
                type="button"
                className="onb-popup-done-btn"
                onClick={() => { setShowDocsPopup(false); setDocsMinimized(false); }}
              >
                Done ({selectedDocIds.length} selected)
              </button>
            }
          >
            {docsLoading ? (
              <div className="onb-popup-empty">
                <p className="onb-popup-empty__desc">Loading documents...</p>
              </div>
            ) : availableDocs.length === 0 ? (
              <div className="onb-popup-empty">
                <FileText size={28} />
                <p className="onb-popup-empty__title">No documents configured</p>
                <p className="onb-popup-empty__desc">Add Required and Optional documents in Company Settings first.</p>
              </div>
            ) : (
              <div className="onb-doc-select">
                {/* Mandatory Documents */}
                {mandatoryDocs.length > 0 && (
                  <>
                    <div className="onb-doc-select__group-label">
                      <span className="onb-doc-select__badge onb-doc-select__badge--required">Mandatory</span>
                      {mandatoryDocs.length} document{mandatoryDocs.length !== 1 ? 's' : ''}
                    </div>
                    {mandatoryDocs.map(doc => (
                      <div key={doc.id} className={`onb-doc-select__item ${selectedDocIds.includes(doc.id) ? 'onb-doc-select__item--selected' : ''}`}>
                        <label className="onb-doc-select__item-label" onClick={() => toggleDocSelection(doc.id)}>
                          <input
                            type="checkbox"
                            checked={selectedDocIds.includes(doc.id)}
                            onChange={() => toggleDocSelection(doc.id)}
                            className="onb-doc-select__checkbox"
                            onClick={(e) => e.stopPropagation()}
                          />
                          <FileText size={15} className="onb-doc-select__icon" />
                          <div className="onb-doc-select__name-wrap">
                            <span className="onb-doc-select__name">{doc.name}</span>
                            {doc.description && (
                              <span className="onb-doc-select__desc">{doc.description}</span>
                            )}
                            {doc.acceptedFileTypes && (
                              <span className="onb-doc-select__filetypes">{doc.acceptedFileTypes}</span>
                            )}
                          </div>
                        </label>
                        <button
                          type="button"
                          className="onb-template-preview-btn"
                          onClick={(e) => { e.stopPropagation(); setPreviewDoc(doc); }}
                          title="Preview document info"
                        >
                          <Eye size={12} /> Preview
                        </button>
                      </div>
                    ))}
                  </>
                )}

                {/* Optional Documents */}
                {optionalDocs.length > 0 && (
                  <>
                    <div className="onb-doc-select__group-label" style={{ marginTop: 16 }}>
                      <span className="onb-doc-select__badge onb-doc-select__badge--optional">Optional</span>
                      {optionalDocs.length} document{optionalDocs.length !== 1 ? 's' : ''}
                    </div>
                    {optionalDocs.map(doc => (
                      <div key={doc.id} className={`onb-doc-select__item ${selectedDocIds.includes(doc.id) ? 'onb-doc-select__item--selected' : ''}`}>
                        <label className="onb-doc-select__item-label" onClick={() => toggleDocSelection(doc.id)}>
                          <input
                            type="checkbox"
                            checked={selectedDocIds.includes(doc.id)}
                            onChange={() => toggleDocSelection(doc.id)}
                            className="onb-doc-select__checkbox"
                            onClick={(e) => e.stopPropagation()}
                          />
                          <FileText size={15} className="onb-doc-select__icon" />
                          <div className="onb-doc-select__name-wrap">
                            <span className="onb-doc-select__name">{doc.name}</span>
                            {doc.description && (
                              <span className="onb-doc-select__desc">{doc.description}</span>
                            )}
                            {doc.acceptedFileTypes && (
                              <span className="onb-doc-select__filetypes">{doc.acceptedFileTypes}</span>
                            )}
                          </div>
                        </label>
                        <button
                          type="button"
                          className="onb-template-preview-btn"
                          onClick={(e) => { e.stopPropagation(); setPreviewDoc(doc); }}
                          title="Preview document info"
                        >
                          <Eye size={12} /> Preview
                        </button>
                      </div>
                    ))}
                  </>
                )}

                {/* Any Other Documents */}
                {anyOtherDocs.length > 0 && (
                  <>
                    <div className="onb-doc-select__group-label" style={{ marginTop: 16 }}>
                      <span className="onb-doc-select__badge onb-doc-select__badge--optional">Any Other</span>
                      {anyOtherDocs.length} document{anyOtherDocs.length !== 1 ? 's' : ''}
                    </div>
                    {anyOtherDocs.map(doc => (
                      <div key={doc.id} className={`onb-doc-select__item ${selectedDocIds.includes(doc.id) ? 'onb-doc-select__item--selected' : ''}`}>
                        <label className="onb-doc-select__item-label" onClick={() => toggleDocSelection(doc.id)}>
                          <input
                            type="checkbox"
                            checked={selectedDocIds.includes(doc.id)}
                            onChange={() => toggleDocSelection(doc.id)}
                            className="onb-doc-select__checkbox"
                            onClick={(e) => e.stopPropagation()}
                          />
                          <FileText size={15} className="onb-doc-select__icon" />
                          <div className="onb-doc-select__name-wrap">
                            <span className="onb-doc-select__name">{doc.name}</span>
                            {doc.description && (
                              <span className="onb-doc-select__desc">{doc.description}</span>
                            )}
                            {doc.acceptedFileTypes && (
                              <span className="onb-doc-select__filetypes">{doc.acceptedFileTypes}</span>
                            )}
                          </div>
                        </label>
                        <button
                          type="button"
                          className="onb-template-preview-btn"
                          onClick={(e) => { e.stopPropagation(); setPreviewDoc(doc); }}
                          title="Preview document info"
                        >
                          <Eye size={12} /> Preview
                        </button>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
          </DesktopWindow>

          {/* ── Desktop-style NDA Template Selection Window ── */}
          <DesktopWindow
            open={showNdaTemplateModal}
            onClose={() => { setShowNdaTemplateModal(false); if (!ndaTemplateId) setNdaRequired(false); }}
            title="Select NDA Template"
            icon={<FileText size={16} />}
            defaultWidth={540}
            defaultHeight={420}
            minWidth={380}
            minHeight={280}
            footer={
              <button
                type="button"
                className="onb-popup-done-btn"
                onClick={() => { setShowNdaTemplateModal(false); if (!ndaTemplateId) setNdaRequired(false); }}
              >
                {ndaTemplateId ? 'Done' : 'Cancel'}
              </button>
            }
          >
            {ndaTemplatesLoading ? (
              <div className="onb-popup-empty">
                <p className="onb-popup-empty__desc">Loading templates...</p>
              </div>
            ) : ndaTemplates.length === 0 ? (
              <div className="onb-popup-empty">
                <FileText size={28} />
                <p className="onb-popup-empty__title">No NDA templates configured</p>
                <p className="onb-popup-empty__desc">Add NDA templates in Company Settings first.</p>
              </div>
            ) : (
              <div className="onb-doc-select">
                {ndaTemplates.map(template => {
                  const isSelected = ndaTemplateId === template.id;
                  return (
                    <label
                      key={template.id}
                      className={`onb-doc-select__item ${isSelected ? 'onb-doc-select__item--selected' : ''}`}
                      onClick={() => handleSelectNdaTemplate(template.id)}
                    >
                      <input
                        type="radio"
                        name="ndaTemplate"
                        checked={isSelected}
                        onChange={() => handleSelectNdaTemplate(template.id)}
                        className="onb-doc-select__checkbox"
                      />
                      <FileText size={15} className="onb-doc-select__icon" />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="onb-doc-select__name">{template.name}</div>
                        {template.fileUrl && (
                          <div style={{ fontSize: 12, color: '#9ea4a9', marginTop: 2 }}>
                            Uploaded document available
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="onb-template-preview-btn"
                        onClick={(e) => { e.stopPropagation(); e.preventDefault(); handlePreviewTemplate(template); }}
                        title="Preview template content"
                      >
                        Preview
                      </button>
                    </label>
                  );
                })}
              </div>
            )}
          </DesktopWindow>

          {/* ── Desktop-style MNDA Template Selection Window ── */}
          <DesktopWindow
            open={showMndaTemplateModal}
            onClose={() => { setShowMndaTemplateModal(false); if (!mndaTemplateId) setMndaRequired(false); }}
            title="Select MNDA Template"
            icon={<FileText size={16} />}
            defaultWidth={540}
            defaultHeight={420}
            minWidth={380}
            minHeight={280}
            footer={
              <button
                type="button"
                className="onb-popup-done-btn"
                onClick={() => { setShowMndaTemplateModal(false); if (!mndaTemplateId) setMndaRequired(false); }}
              >
                {mndaTemplateId ? 'Done' : 'Cancel'}
              </button>
            }
          >
            {ndaTemplatesLoading ? (
              <div className="onb-popup-empty">
                <p className="onb-popup-empty__desc">Loading templates...</p>
              </div>
            ) : mndaTemplates.length === 0 ? (
              <div className="onb-popup-empty">
                <FileText size={28} />
                <p className="onb-popup-empty__title">No MNDA templates configured</p>
                <p className="onb-popup-empty__desc">Add MNDA templates in Company Settings first.</p>
              </div>
            ) : (
              <div className="onb-doc-select">
                {mndaTemplates.map(template => {
                  const isSelected = mndaTemplateId === template.id;
                  return (
                    <label
                      key={template.id}
                      className={`onb-doc-select__item ${isSelected ? 'onb-doc-select__item--selected' : ''}`}
                      onClick={() => handleSelectMndaTemplate(template.id)}
                    >
                      <input
                        type="radio"
                        name="mndaTemplate"
                        checked={isSelected}
                        onChange={() => handleSelectMndaTemplate(template.id)}
                        className="onb-doc-select__checkbox"
                      />
                      <FileText size={15} className="onb-doc-select__icon" />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="onb-doc-select__name">{template.name}</div>
                        {template.fileUrl && (
                          <div style={{ fontSize: 12, color: '#9ea4a9', marginTop: 2 }}>
                            Uploaded document available
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="onb-template-preview-btn"
                        onClick={(e) => { e.stopPropagation(); e.preventDefault(); handlePreviewTemplate(template); }}
                        title="Preview template content"
                      >
                        Preview
                      </button>
                    </label>
                  );
                })}
              </div>
            )}
          </DesktopWindow>

          {/* ── Desktop-style Any Other Template Selection Window ── */}
          <DesktopWindow
            open={showAnyOtherTemplateModal}
            onClose={() => { setShowAnyOtherTemplateModal(false); if (!anyOtherTemplateId) setAnyOtherRequired(false); }}
            title="Select Any Other Agreement Template"
            icon={<FileText size={16} />}
            defaultWidth={540}
            defaultHeight={420}
            minWidth={380}
            minHeight={280}
            footer={
              <button
                type="button"
                className="onb-popup-done-btn"
                onClick={() => { setShowAnyOtherTemplateModal(false); if (!anyOtherTemplateId) setAnyOtherRequired(false); }}
              >
                {anyOtherTemplateId ? 'Done' : 'Cancel'}
              </button>
            }
          >
            {ndaTemplatesLoading ? (
              <div className="onb-popup-empty">
                <p className="onb-popup-empty__desc">Loading templates...</p>
              </div>
            ) : anyOtherTemplates.length === 0 ? (
              <div className="onb-popup-empty">
                <FileText size={28} />
                <p className="onb-popup-empty__title">No "Any Other" templates configured</p>
                <p className="onb-popup-empty__desc">Add Any Other templates in Company Settings first.</p>
              </div>
            ) : (
              <div className="onb-doc-select">
                {anyOtherTemplates.map(template => {
                  const isSelected = anyOtherTemplateId === template.id;
                  return (
                    <label
                      key={template.id}
                      className={`onb-doc-select__item ${isSelected ? 'onb-doc-select__item--selected' : ''}`}
                      onClick={() => handleSelectAnyOtherTemplate(template.id)}
                    >
                      <input
                        type="radio"
                        name="anyOtherTemplate"
                        checked={isSelected}
                        onChange={() => handleSelectAnyOtherTemplate(template.id)}
                        className="onb-doc-select__checkbox"
                      />
                      <FileText size={15} className="onb-doc-select__icon" />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="onb-doc-select__name">{template.name}</div>
                        {template.fileUrl && (
                          <div style={{ fontSize: 12, color: '#9ea4a9', marginTop: 2 }}>
                            Uploaded document available
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="onb-template-preview-btn"
                        onClick={(e) => { e.stopPropagation(); e.preventDefault(); handlePreviewTemplate(template); }}
                        title="Preview template content"
                      >
                        Preview
                      </button>
                    </label>
                  );
                })}
              </div>
            )}
          </DesktopWindow>

          {/* ── Template Preview Overlay ── */}
          {showTemplatePreview && previewTemplate && createPortal(
            <div
              className="onb-template-preview-overlay"
              onClick={() => setShowTemplatePreview(false)}
              onWheel={(e) => {
                if (
                  templatePreviewBodyRef.current &&
                  e.target !== templatePreviewBodyRef.current &&
                  !templatePreviewBodyRef.current.contains(e.target as Node)
                ) {
                  templatePreviewBodyRef.current.scrollTop += e.deltaY;
                }
              }}
            >
              <div
                ref={templatePreviewContainerRef}
                className="onb-template-preview-card"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="onb-template-preview-header">
                  <div className="onb-template-preview-header__left">
                    <FileText size={18} />
                    <div>
                      <div className="onb-template-preview-header__title">{previewTemplate.name}</div>
                      <div className="onb-template-preview-header__sub">
                        {previewTemplate.type} Template · v{previewTemplate.version}
                        {previewTemplate.fileName && ` · ${previewTemplate.fileName}`}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="onb-template-preview-close"
                    onClick={() => setShowTemplatePreview(false)}
                    aria-label="Close preview"
                  >
                    <X size={20} />
                  </button>
                </div>
                <div
                  ref={templatePreviewBodyRef}
                  tabIndex={-1}
                  className="onb-template-preview-body"
                >
                  {previewTemplate.content ? (
                    <div className="onb-template-preview-canvas">
                      <div
                        className="onb-template-preview-content"
                        dangerouslySetInnerHTML={{
                          __html: DOMPurify.sanitize(previewTemplate.content, {
                            ADD_ATTR: ['style', 'target', 'data-sig-container'],
                          }),
                        }}
                      />
                    </div>
                  ) : (
                    <div className="onb-popup-empty">
                      <FileText size={28} />
                      <p className="onb-popup-empty__title">No content available</p>
                      <p className="onb-popup-empty__desc">This template has no content defined.</p>
                    </div>
                  )}
                </div>
                <div className="onb-template-preview-footer">
                  <button
                    type="button"
                    className="onb-popup-done-btn"
                    onClick={() => setShowTemplatePreview(false)}
                  >
                    Close Preview
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}

      {/* ── Required Document Preview Modal ── */}
      {previewDoc && createPortal(
        <div
          className="onb-template-preview-overlay"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="onb-template-preview-card"
            style={{ maxWidth: 1100, width: '95vw' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="onb-template-preview-header">
              <div className="onb-template-preview-header__left">
                <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.12)', color: 'var(--primary-500)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <FileText size={22} />
                </div>
                <div>
                  <div className="onb-template-preview-header__title" style={{ fontSize: 17 }}>{previewDoc.name}</div>
                  <div className="onb-template-preview-header__sub">
                    {previewDoc.documentCategory === 'mandatory' ? '🔴 Mandatory Compliance Document' : previewDoc.documentCategory === 'optional' ? '🟡 Optional Compliance Document' : '🔵 Additional Document'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="onb-template-preview-close"
                onClick={() => setPreviewDoc(null)}
                aria-label="Close preview"
              >
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div className="onb-template-preview-body" style={{ minHeight: 320, maxHeight: '72vh', overflowY: 'auto' }}>
              
              {/* If a real fileUrl exists, embed file iframe/image */}
              {(previewDoc as any).fileUrl ? (
                <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border)', background: '#000', marginBottom: 16 }}>
                  {(previewDoc as any).fileUrl.endsWith('.pdf') ? (
                    <iframe src={(previewDoc as any).fileUrl} width="100%" height="380px" style={{ border: 'none' }} title={previewDoc.name} />
                  ) : (
                    <img src={(previewDoc as any).fileUrl} alt={previewDoc.name} style={{ width: '100%', maxHeight: 380, objectFit: 'contain' }} />
                  )}
                </div>
              ) : (
                /* Authentic Visual Sample Document Rendering */
                <div style={{ marginBottom: 16 }}>
                  {(() => {
                    const docNameUpper = previewDoc.name.toUpperCase();

                    // 1. PAN CARD VISUAL PREVIEW
                    if (docNameUpper.includes('PAN')) {
                      return (
                        <div style={{
                          background: 'linear-gradient(135deg, #eef2ff 0%, #e0e7ff 100%)',
                          border: '2px solid #6366f1',
                          borderRadius: 12,
                          padding: 20,
                          color: '#1e1b4b',
                          boxShadow: '0 8px 24px rgba(99, 102, 241, 0.15)',
                          position: 'relative',
                          overflow: 'hidden'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px dashed #818cf8', paddingBottom: 10, marginBottom: 14 }}>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '1px', color: '#4338ca', textTransform: 'uppercase' }}>INCOME TAX DEPARTMENT</div>
                              <div style={{ fontSize: 14, fontWeight: 800, color: '#1e1b4b' }}>GOVT. OF INDIA · PERMANENT ACCOUNT NUMBER</div>
                            </div>
                            <div style={{ fontSize: 11, fontWeight: 700, background: '#4338ca', color: '#fff', padding: '3px 8px', borderRadius: 4 }}>
                              SAMPLE CARD PREVIEW
                            </div>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px', gap: 14, alignItems: 'center' }}>
                            <div>
                              <div style={{ fontSize: 11, color: '#475569', fontWeight: 700 }}>CARD HOLDER NAME / VENDOR</div>
                              <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a', marginBottom: 8 }}>SAMPLE SUPPLIER COMPANY PVT LTD</div>

                              <div style={{ fontSize: 11, color: '#475569', fontWeight: 700 }}>PERMANENT ACCOUNT NUMBER (PAN)</div>
                              <div style={{ fontSize: 19, fontWeight: 900, fontFamily: 'monospace', letterSpacing: '2px', color: '#4338ca', marginBottom: 8 }}>ABCDE1234F</div>

                              <div style={{ display: 'flex', gap: 16 }}>
                                <div>
                                  <div style={{ fontSize: 10, color: '#475569', fontWeight: 700 }}>DATE OF ISSUE</div>
                                  <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a' }}>15 / 01 / 2022</div>
                                </div>
                                <div>
                                  <div style={{ fontSize: 10, color: '#475569', fontWeight: 700 }}>ISSUING AUTHORITY</div>
                                  <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a' }}>INCOME TAX DEPT</div>
                                </div>
                              </div>
                            </div>
                            <div style={{ textAlign: 'center' }}>
                              <div style={{ width: 80, height: 90, background: '#cbd5e1', border: '1px solid #94a3b8', borderRadius: 6, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', margin: '0 auto 6px' }}>
                                <FileText size={24} style={{ color: '#64748b' }} />
                                <span style={{ fontSize: 10, color: '#64748b', fontWeight: 700 }}>PHOTO / SEAL</span>
                              </div>
                              <div style={{ fontSize: 9, fontWeight: 800, color: '#4338ca' }}>GOVT VERIFIED</div>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    // 2. TRADE LICENSE VISUAL PREVIEW
                    if (docNameUpper.includes('TRADE') || docNameUpper.includes('LICENSE')) {
                      return (
                        <div style={{
                          background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)',
                          border: '2px solid #10b981',
                          borderRadius: 12,
                          padding: 20,
                          color: '#064e3b',
                          boxShadow: '0 8px 24px rgba(16, 185, 129, 0.15)',
                          position: 'relative'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px dashed #34d399', paddingBottom: 10, marginBottom: 14 }}>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '1px', color: '#047857', textTransform: 'uppercase' }}>DEPARTMENT OF ECONOMIC DEVELOPMENT</div>
                              <div style={{ fontSize: 15, fontWeight: 800, color: '#064e3b' }}>COMMERCIAL TRADE LICENSE CERTIFICATE</div>
                            </div>
                            <div style={{ fontSize: 11, fontWeight: 700, background: '#047857', color: '#fff', padding: '3px 8px', borderRadius: 4 }}>
                              LICENSE PREVIEW
                            </div>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 10 }}>
                            <div>
                              <div style={{ fontSize: 10, color: '#047857', fontWeight: 700 }}>TRADE NAME</div>
                              <div style={{ fontSize: 14, fontWeight: 800, color: '#064e3b' }}>PROCNEX GLOBAL VENDORS LLC</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 10, color: '#047857', fontWeight: 700 }}>LICENSE NUMBER</div>
                              <div style={{ fontSize: 14, fontWeight: 800, fontFamily: 'monospace', color: '#047857' }}>CN-1029384-UAE</div>
                            </div>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, background: 'rgba(255,255,255,0.7)', padding: 10, borderRadius: 8, border: '1px solid #a7f3d0' }}>
                            <div>
                              <div style={{ fontSize: 10, color: '#047857', fontWeight: 700 }}>ISSUE DATE</div>
                              <div style={{ fontSize: 12, fontWeight: 700, color: '#064e3b' }}>01 / 01 / 2024</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 10, color: '#047857', fontWeight: 700 }}>EXPIRATION DATE</div>
                              <div style={{ fontSize: 12, fontWeight: 800, color: '#d97706' }}>31 / 12 / 2026</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 10, color: '#047857', fontWeight: 700 }}>AUTHORITY</div>
                              <div style={{ fontSize: 12, fontWeight: 700, color: '#064e3b' }}>DED / GOVT</div>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    // 3. VAT / TAX CERTIFICATE VISUAL PREVIEW
                    if (docNameUpper.includes('VAT') || docNameUpper.includes('TAX') || docNameUpper.includes('GST')) {
                      return (
                        <div style={{
                          background: 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)',
                          border: '2px solid #f97316',
                          borderRadius: 12,
                          padding: 20,
                          color: '#7c2d12',
                          boxShadow: '0 8px 24px rgba(249, 115, 22, 0.15)'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px dashed #fb923c', paddingBottom: 10, marginBottom: 14 }}>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '1px', color: '#c2410c', textTransform: 'uppercase' }}>FEDERAL TAX AUTHORITY / TAX REGISTRATION</div>
                              <div style={{ fontSize: 15, fontWeight: 800, color: '#7c2d12' }}>VALUE ADDED TAX (VAT) CERTIFICATE</div>
                            </div>
                            <div style={{ fontSize: 11, fontWeight: 700, background: '#c2410c', color: '#fff', padding: '3px 8px', borderRadius: 4 }}>
                              VAT PREVIEW
                            </div>
                          </div>
                          <div style={{ marginBottom: 10 }}>
                            <div style={{ fontSize: 10, color: '#c2410c', fontWeight: 700 }}>REGISTERED LEGAL ENTITY</div>
                            <div style={{ fontSize: 14, fontWeight: 800, color: '#7c2d12' }}>PROCNEX GLOBAL VENDOR ENTERPRISES</div>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, background: 'rgba(255,255,255,0.7)', padding: 10, borderRadius: 8, border: '1px solid #fed7aa' }}>
                            <div>
                              <div style={{ fontSize: 10, color: '#c2410c', fontWeight: 700 }}>TAX REGISTRATION NO. (TRN)</div>
                              <div style={{ fontSize: 14, fontWeight: 900, fontFamily: 'monospace', color: '#ea580c' }}>100293847500003</div>
                            </div>
                            <div>
                              <div style={{ fontSize: 10, color: '#c2410c', fontWeight: 700 }}>EFFECTIVE DATE</div>
                              <div style={{ fontSize: 13, fontWeight: 700, color: '#7c2d12' }}>01 / 04 / 2023</div>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    // 4. EMIRATES ID VISUAL PREVIEW
                    if (docNameUpper.includes('EMIRATES') || docNameUpper.includes('ID') || docNameUpper.includes('PASSPORT')) {
                      return (
                        <div style={{
                          background: 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)',
                          border: '2px solid #0284c7',
                          borderRadius: 12,
                          padding: 20,
                          color: '#0c4a6e',
                          boxShadow: '0 8px 24px rgba(2, 132, 199, 0.15)'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px dashed #38bdf8', paddingBottom: 10, marginBottom: 14 }}>
                            <div>
                              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '1px', color: '#0369a1', textTransform: 'uppercase' }}>UNITED ARAB EMIRATES · FEDERAL AUTHORITY</div>
                              <div style={{ fontSize: 15, fontWeight: 800, color: '#0c4a6e' }}>EMIRATES IDENTIFICATION CARD</div>
                            </div>
                            <div style={{ fontSize: 11, fontWeight: 700, background: '#0369a1', color: '#fff', padding: '3px 8px', borderRadius: 4 }}>
                              EIDA PREVIEW
                            </div>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: 12, alignItems: 'center' }}>
                            <div>
                              <div style={{ fontSize: 10, color: '#0369a1', fontWeight: 700 }}>ID NUMBER</div>
                              <div style={{ fontSize: 16, fontWeight: 900, fontFamily: 'monospace', color: '#0284c7', marginBottom: 6 }}>784 - 1990 - 1234567 - 1</div>

                              <div style={{ fontSize: 10, color: '#0369a1', fontWeight: 700 }}>CARD HOLDER NAME</div>
                              <div style={{ fontSize: 13, fontWeight: 800, color: '#0c4a6e', marginBottom: 6 }}>AUTHORIZED VENDOR REPRESENTATIVE</div>

                              <div style={{ display: 'flex', gap: 16 }}>
                                <div>
                                  <div style={{ fontSize: 9, color: '#0369a1', fontWeight: 700 }}>ISSUE DATE</div>
                                  <div style={{ fontSize: 11, fontWeight: 700 }}>10 / 02 / 2023</div>
                                </div>
                                <div>
                                  <div style={{ fontSize: 9, color: '#0369a1', fontWeight: 700 }}>EXPIRATION DATE</div>
                                  <div style={{ fontSize: 11, fontWeight: 800, color: '#d97706' }}>09 / 02 / 2026</div>
                                </div>
                              </div>
                            </div>
                            <div style={{ width: 70, height: 80, background: '#bae6fd', borderRadius: 6, border: '1px solid #7dd3fc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <FileText size={22} style={{ color: '#0284c7' }} />
                            </div>
                          </div>
                        </div>
                      );
                    }

                    // DEFAULT DOCUMENT SPEC SHEET VISUAL PREVIEW
                    return (
                      <div style={{
                        background: 'var(--surface)',
                        border: '2px solid var(--primary-500)',
                        borderRadius: 12,
                        padding: 20,
                        boxShadow: '0 8px 24px rgba(0,0,0,0.06)'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: 10, marginBottom: 12 }}>
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-placeholder)', textTransform: 'uppercase' }}>FORMAL COMPLIANCE DOCUMENT</div>
                            <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-primary)' }}>{previewDoc.name}</div>
                          </div>
                          <span style={{ fontSize: 11, fontWeight: 700, background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.1)', color: 'var(--primary-500)', padding: '4px 10px', borderRadius: 12 }}>
                            {previewDoc.documentCategory.toUpperCase()}
                          </span>
                        </div>
                        <p style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                          {previewDoc.description || 'Standard vendor onboarding compliance document. Supplier must attach a clean, legible PDF or image copy upon invitation acceptance.'}
                        </p>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* Requirements & Tracking Rules Box */}
              <div style={{ background: 'var(--surface-hover, rgba(0,0,0,0.02))', padding: 14, borderRadius: 10, border: '1px solid var(--border)', marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-placeholder)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 8 }}>
                  Required Fields & Tracking Configuration
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-placeholder)' }}>Issue Date</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: previewDoc.trackIssueDate !== false ? '#10b981' : 'var(--text-secondary)' }}>
                      {previewDoc.trackIssueDate !== false ? '✓ Required from Vendor' : 'Optional'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-placeholder)' }}>Expiration Date</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: previewDoc.trackExpirationDate !== false ? '#10b981' : 'var(--text-secondary)' }}>
                      {previewDoc.trackExpirationDate !== false ? '✓ Required & Tracked' : 'Not Tracked'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-placeholder)' }}>Issuing Authority</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: previewDoc.trackIssuingAuthority !== false ? '#10b981' : 'var(--text-secondary)' }}>
                      {previewDoc.trackIssuingAuthority !== false ? '✓ Required from Vendor' : 'Optional'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-placeholder)' }}>Expiry Alert Window</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: '#f59e0b' }}>
                      {previewDoc.expirationAlertDays || 30} Days Notice
                    </div>
                  </div>
                </div>
              </div>

              {/* Selection Checkbox Bar */}
              <div
                style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '12px 16px', borderRadius: 'var(--radius-md)',
                  background: selectedDocIds.includes(previewDoc.id)
                    ? 'rgba(16,185,129,0.08)' : 'var(--surface-elevated)',
                  border: `1px solid ${
                    selectedDocIds.includes(previewDoc.id) ? 'rgba(16,185,129,0.3)' : 'var(--border)'
                  }`,
                  cursor: 'pointer'
                }}
                onClick={() => toggleDocSelection(previewDoc.id)}
              >
                <input
                  type="checkbox"
                  checked={selectedDocIds.includes(previewDoc.id)}
                  onChange={() => toggleDocSelection(previewDoc.id)}
                  onClick={(e) => e.stopPropagation()}
                  style={{ width: 18, height: 18, accentColor: 'var(--primary-500)', cursor: 'pointer' }}
                />
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {selectedDocIds.includes(previewDoc.id) ? '✓ Included in Onboarding Invitation' : 'Include this document in Invitation'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {selectedDocIds.includes(previewDoc.id)
                      ? 'Vendor will be required to upload this document when accepting the invitation.'
                      : 'Click to select this document for vendor onboarding.'}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="onb-template-preview-footer" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, color: 'var(--text-placeholder)' }}>
                Category: <strong style={{ color: 'var(--text-secondary)' }}>
                  {previewDoc.documentCategory === 'mandatory' ? 'Mandatory' : previewDoc.documentCategory === 'optional' ? 'Optional' : 'Any Other'}
                </strong>
              </span>
              <button
                type="button"
                className="onb-popup-done-btn"
                onClick={() => setPreviewDoc(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Invitation Detail Popup ── */}
      {detailInvitation && createPortal(
        <div
          className="onb-detail-backdrop"
          onClick={() => setDetailInvitation(null)}
        >
          <div
            className="onb-detail-modal"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="onb-detail-header">
              <div className="onb-detail-header__icon">
                <FileText size={22} />
              </div>
              <div className="onb-detail-header__copy">
                <h3 className="onb-detail-header__title">
                  {detailInvitation.companyName}
                </h3>
                <p className="onb-detail-header__sub">
                  Invitation Details
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailInvitation(null)}
                className="onb-detail-close-btn"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div className="onb-detail-body">
              {/* Status & Dates */}
              <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
                <span className={`onb-invite-badge onb-invite-badge--${statusConfig[detailInvitation.status].cls}`}>
                  {statusConfig[detailInvitation.status].icon} {statusConfig[detailInvitation.status].label}
                </span>
                <span style={{ fontSize: 13, color: 'var(--text-placeholder)' }}>
                  Sent: {detailInvitation.sentAt}
                </span>
                <span style={{ fontSize: 13, color: 'var(--text-placeholder)' }}>
                  Expires: {detailInvitation.expiresAt}
                </span>
              </div>

              {/* Company Info */}
              <div className="onb-detail-section">
                <div className="onb-detail-section__label">
                  Contact Information
                </div>
                <div className="onb-detail-info-grid">
                  <div>
                    <div className="onb-detail-info-grid__label">Email</div>
                    <div className="onb-detail-info-grid__value">{detailInvitation.contactEmail}</div>
                  </div>
                  {detailInvitation.contactPerson && (
                    <div>
                      <div className="onb-detail-info-grid__label">Contact Person</div>
                      <div className="onb-detail-info-grid__value">{detailInvitation.contactPerson}</div>
                    </div>
                  )}
                  {detailInvitation.category && (
                    <div>
                      <div className="onb-detail-info-grid__label">Supplier Class</div>
                      <div className="onb-detail-info-grid__value">{detailInvitation.category}</div>
                    </div>
                  )}
                  {detailInvitation.supplierType && (
                    <div>
                      <div className="onb-detail-info-grid__label">Supplier Type</div>
                      <div className="onb-detail-info-grid__value">{detailInvitation.supplierType}</div>
                    </div>
                  )}
                  <div>
                    <div className="onb-detail-info-grid__label">Invite Code</div>
                    <div className="onb-detail-info-grid__value onb-detail-info-grid__value--mono">{detailInvitation.inviteCode}</div>
                  </div>
                </div>
              </div>

              {/* Items */}
              {detailInvitation.items && detailInvitation.items.length > 0 && (
                <div className="onb-detail-section">
                  <div className="onb-detail-items-header" style={{ justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Package size={14} />
                      <span className="onb-detail-items-header__title">
                        Items ({detailInvitation.items.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      className="onb-eye-view-btn"
                      onClick={() => setEyeViewModal({
                        type: 'items',
                        companyName: detailInvitation.companyName,
                        items: detailInvitation.items || [],
                      })}
                      title="Open preview popup window"
                    >
                      <Eye size={13} />
                      <span>Eye View</span>
                    </button>
                  </div>

                  <div
                    className="onb-eye-view-placeholder"
                    onClick={() => setEyeViewModal({
                      type: 'items',
                      companyName: detailInvitation.companyName,
                      items: detailInvitation.items || [],
                    })}
                  >
                    <Eye size={14} />
                    <span>Click Eye View to open {detailInvitation.items.length} item(s) in preview popup</span>
                  </div>
                </div>
              )}

              {/* Documents */}
              {detailInvitation.documentIds && detailInvitation.documentIds.length > 0 && (
                <div className="onb-detail-section">
                  <div className="onb-detail-items-header" style={{ justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <FileText size={14} />
                      <span className="onb-detail-items-header__title">
                        Required Documents ({detailInvitation.documentIds.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      className="onb-eye-view-btn"
                      onClick={() => setEyeViewModal({
                        type: 'documents',
                        companyName: detailInvitation.companyName,
                        docNames: detailDocNames,
                      })}
                      title="Open preview popup window"
                    >
                      <Eye size={13} />
                      <span>Eye View</span>
                    </button>
                  </div>

                  <div
                    className="onb-eye-view-placeholder"
                    onClick={() => setEyeViewModal({
                      type: 'documents',
                      companyName: detailInvitation.companyName,
                      docNames: detailDocNames,
                    })}
                  >
                    <Eye size={14} />
                    <span>Click Eye View to open {detailInvitation.documentIds.length} document(s) in preview popup</span>
                  </div>
                </div>
              )}

              {/* Custom Flexi Fields */}
              {detailInvitation.flexiFields && detailInvitation.flexiFields.length > 0 && (
                <div className="onb-detail-section">
                  <div className="onb-detail-items-header" style={{ justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <List size={14} />
                      <span className="onb-detail-items-header__title">
                        Custom Fields ({detailInvitation.flexiFields.length})
                      </span>
                    </div>
                    <button
                      type="button"
                      className="onb-eye-view-btn"
                      onClick={() => setEyeViewModal({
                        type: 'flexiFields',
                        companyName: detailInvitation.companyName,
                        flexiFields: detailInvitation.flexiFields || [],
                      })}
                      title="Open preview popup window"
                    >
                      <Eye size={13} />
                      <span>Eye View</span>
                    </button>
                  </div>

                  {/* Clickable Eye View Placeholder Box */}
                  <div
                    className="onb-eye-view-placeholder"
                    onClick={() => setEyeViewModal({
                      type: 'flexiFields',
                      companyName: detailInvitation.companyName,
                      flexiFields: detailInvitation.flexiFields || [],
                      flexiFieldValues: detailInvitation.flexiFieldValues,
                    })}
                  >
                    <Eye size={14} />
                    <span>Click Eye View to open {detailInvitation.flexiFields.length} custom field(s) in preview popup</span>
                  </div>
                </div>
              )}

              {/* Notes */}
              {detailInvitation.notes && (
                <div className="onb-detail-section">
                  <div className="onb-detail-section__label">
                    Notes
                  </div>
                  <p className="onb-detail-notes-text">{detailInvitation.notes}</p>
                </div>
              )}

              {!detailInvitation.items?.length && (!detailInvitation.documentIds || detailInvitation.documentIds.length === 0) && (!detailInvitation.flexiFields || detailInvitation.flexiFields.length === 0) && !detailInvitation.notes && (
                <div className="onb-detail-empty">
                  <FileText size={36} />
                  <p>No items, documents, custom fields, or notes were added to this invitation.</p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="onb-detail-footer">
              <button
                type="button"
                onClick={() => setDetailInvitation(null)}
                className="onb-detail-close-footer-btn"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Vendor Detail Modal (from suggestion click) ── */}
      {showVendorDetail && selectedSearchVendor && (
        <VendorDetailModal
          vendor={selectedSearchVendor}
          onClose={handleCloseVendorDetail}
          onContinueNew={handleContinueNewFromDetail}
          onViewVendor={handleViewExistingVendor}
        />
      )}

      {/* ── Duplicate Alert Modal ── */}
      {showDuplicateAlert && selectedSearchVendor && (
        <VendorDuplicateModal
          companyName={companyName}
          matchedVendor={{
            name: selectedSearchVendor.name,
            email: selectedSearchVendor.email,
            contactPerson: selectedSearchVendor.contactPerson,
          }}
          onViewExisting={handleViewExistingVendor}
          onCreateNew={handleDuplicateCreateAnyway}
          onCancel={handleDuplicateCancel}
        />
      )}

      {/* ── SAP Style Invitation Sent Success Modal ── */}
      {sentSuccessModal && createPortal(
        <div className="onb-modal-backdrop" onClick={() => setSentSuccessModal(null)}>
          <div className="onb-modal onb-modal--sap-success" onClick={(e) => e.stopPropagation()}>
            <div className="onb-modal__header onb-modal__header--blue">
              <div className="onb-modal__title">
                <CheckCircle2 size={20} />
                <span>Vendor Invitation Sent</span>
              </div>
              <button
                type="button"
                className="onb-modal__close-btn"
                onClick={() => setSentSuccessModal(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="onb-modal__body">
              <div className="onb-modal__success-banner">
                <CheckCircle2 size={24} className="onb-modal__success-icon" />
                <div>
                  <h4 className="onb-modal__success-title">Invitation Dispatched!</h4>
                  <p className="onb-modal__success-text">
                    An onboarding invitation email has been sent to <strong>{sentSuccessModal.contactEmail}</strong>.
                  </p>
                </div>
              </div>

              <div className="onb-modal__summary">
                <div className="onb-modal__summary-row">
                  <span className="onb-modal__summary-label">Company Name</span>
                  <span className="onb-modal__summary-value">{sentSuccessModal.companyName}</span>
                </div>
                <div className="onb-modal__summary-row">
                  <span className="onb-modal__summary-label">Invite Code</span>
                  <span className="onb-modal__summary-value onb-modal__summary-value--code">{sentSuccessModal.inviteCode}</span>
                </div>
                <div className="onb-modal__summary-row">
                  <span className="onb-modal__summary-label">Expires At</span>
                  <span className="onb-modal__summary-value">{sentSuccessModal.expiresAt}</span>
                </div>
                {sentSuccessModal.itemsCount > 0 && (
                  <div className="onb-modal__summary-row">
                    <span className="onb-modal__summary-label">Items Attached</span>
                    <span className="onb-modal__summary-value">{sentSuccessModal.itemsCount} item(s)</span>
                  </div>
                )}
                {sentSuccessModal.documentsCount > 0 && (
                  <div className="onb-modal__summary-row">
                    <span className="onb-modal__summary-label">Required Documents</span>
                    <span className="onb-modal__summary-value">{sentSuccessModal.documentsCount} doc(s)</span>
                  </div>
                )}
              </div>

              <div className="onb-modal__question-box">
                <p className="onb-modal__question-text">
                  Do you want to add another vendor?
                </p>
              </div>
            </div>

            <div className="onb-modal__footer">
              <button
                type="button"
                className="onb-modal__btn onb-modal__btn--secondary"
                onClick={() => {
                  setSentSuccessModal(null);
                  navigate('/onboarding/queue');
                }}
              >
                View Onboarding Queue
              </button>
              <button
                type="button"
                className="onb-modal__btn onb-modal__btn--primary"
                onClick={() => {
                  setSentSuccessModal(null);
                  setTimeout(() => companyNameRef.current?.focus(), 100);
                }}
              >
                <Plus size={15} /> Add Another Vendor
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Invitation Resent Success Modal ── */}
      {resentSuccessModal && createPortal(
        <div className="onb-modal-backdrop" onClick={() => setResentSuccessModal(null)}>
          <div className="onb-modal onb-modal--sap-success" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="onb-modal__header onb-modal__header--blue">
              <div className="onb-modal__title">
                <CheckCircle2 size={20} />
                <span>Invitation Resent</span>
              </div>
              <button
                type="button"
                className="onb-modal__close-btn"
                onClick={() => setResentSuccessModal(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="onb-modal__body">
              <div className="onb-modal__success-banner">
                <CheckCircle2 size={24} className="onb-modal__success-icon" />
                <div>
                  <h4 className="onb-modal__success-title">Invitation Email Resent!</h4>
                  <p className="onb-modal__success-text">
                    A fresh invitation has been resent to <strong>{resentSuccessModal.contactEmail}</strong>.
                  </p>
                </div>
              </div>

              <div className="onb-modal__summary">
                <div className="onb-modal__summary-row">
                  <span className="onb-modal__summary-label">Company Name</span>
                  <span className="onb-modal__summary-value">{resentSuccessModal.companyName}</span>
                </div>
                {resentSuccessModal.contactPerson && (
                  <div className="onb-modal__summary-row">
                    <span className="onb-modal__summary-label">Contact Person</span>
                    <span className="onb-modal__summary-value">{resentSuccessModal.contactPerson}</span>
                  </div>
                )}
                <div className="onb-modal__summary-row">
                  <span className="onb-modal__summary-label">Invite Code</span>
                  <span className="onb-modal__summary-value onb-modal__summary-value--code">{resentSuccessModal.inviteCode}</span>
                </div>
                <div className="onb-modal__summary-row">
                  <span className="onb-modal__summary-label">Status</span>
                  <span className="onb-modal__summary-value" style={{ color: '#e9730c', fontWeight: 600 }}>Waiting for user response</span>
                </div>
                {resentSuccessModal.expiresAt && (
                  <div className="onb-modal__summary-row">
                    <span className="onb-modal__summary-label">Expires At</span>
                    <span className="onb-modal__summary-value">{resentSuccessModal.expiresAt}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="onb-modal__footer" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="onb-modal__btn onb-modal__btn--primary"
                onClick={() => setResentSuccessModal(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Eye View Popup Modal (Dedicated Preview Window) ── */}
      {eyeViewModal && createPortal(
        <div className="onb-detail-backdrop" style={{ zIndex: 12000 }} onClick={() => setEyeViewModal(null)}>
          <div className="onb-modal onb-modal--sap-success" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540 }}>
            {/* Header */}
            <div className="onb-modal__header onb-modal__header--blue">
              <div className="onb-modal__title">
                {eyeViewModal.type === 'items' ? (
                  <Package size={20} />
                ) : eyeViewModal.type === 'documents' ? (
                  <FileText size={20} />
                ) : (
                  <List size={20} />
                )}
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>
                    {eyeViewModal.type === 'items'
                      ? 'Attached Required Items'
                      : eyeViewModal.type === 'documents'
                      ? 'Configured Required Documents'
                      : 'Assigned Custom Flexi Fields'}
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 500, opacity: 0.85 }}>
                    {eyeViewModal.companyName}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="onb-modal__close-btn"
                onClick={() => setEyeViewModal(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="onb-modal__body" style={{ maxHeight: '60vh', overflowY: 'auto', padding: '20px 24px', scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
              {eyeViewModal.type === 'items' && eyeViewModal.items && (
                <div className="onb-popup-table">
                  <div className="onb-popup-table__head" style={{ gridTemplateColumns: '120px 1fr' }}>
                    <span>Item Code</span>
                    <span>Item Name</span>
                  </div>
                  {eyeViewModal.items.map((it, idx) => (
                    <div key={idx} className="onb-popup-table__row" style={{ gridTemplateColumns: '120px 1fr', padding: '10px 12px' }}>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--primary-500)' }}>
                        {it.itemCode || '—'}
                      </span>
                      <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                        {it.itemName}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {eyeViewModal.type === 'documents' && eyeViewModal.docNames && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {eyeViewModal.docNames.map((name, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '12px 14px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--surface-elevated)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <FileText size={16} style={{ color: 'var(--primary-500)', flexShrink: 0 }} />
                      <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{name}</span>
                    </div>
                  ))}
                </div>
              )}

              {eyeViewModal.type === 'flexiFields' && eyeViewModal.flexiFields && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {eyeViewModal.flexiFields.map((f, idx) => {
                    const fieldKey = f.fieldKey || f.label;
                    const value = eyeViewModal.flexiFieldValues?.[fieldKey];
                    return (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                          padding: '12px 14px',
                          borderRadius: 'var(--radius-md)',
                          background: 'var(--surface-elevated)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <List size={16} style={{ color: 'var(--primary-500)', flexShrink: 0 }} />
                            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{f.label}</span>
                          </div>
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              color: 'var(--primary-500)',
                              background: 'rgba(var(--primary-rgb, 10, 110, 209), 0.12)',
                              padding: '3px 9px',
                              borderRadius: 10,
                              textTransform: 'capitalize',
                            }}
                          >
                            {f.fieldType}
                          </span>
                        </div>
                        {value !== undefined && (
                          <div style={{ fontSize: 13, color: 'var(--text-secondary)', paddingTop: 6, marginTop: 2, borderTop: '1px dashed var(--border)' }}>
                            <strong>Filled Value:</strong>{' '}
                            {(f.fieldType === 'attachment' || f.fieldType === 'file') && typeof value === 'string' && (value.startsWith('http') || value.startsWith('/')) ? (
                              <a
                                href={value}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: 'var(--primary-500)', fontWeight: 600, textDecoration: 'underline' }}
                              >
                                View Attachment
                              </a>
                            ) : f.fieldType === 'checkbox' ? (
                              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                                {f.options && f.options.length > 1
                                  ? (String(value || '').trim() || 'None selected')
                                  : (value === 'Yes' || value === 'true' || value === true
                                      ? `✓ Yes${f.options?.[0] ? ` (${f.options[0]})` : ''}`
                                      : `✗ No${f.options?.[0] ? ` (${f.options[0]})` : ''}`)}
                              </span>
                            ) : f.fieldType === 'date' && typeof value === 'string' && value && !isNaN(new Date(value).getTime()) ? (
                              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                                {new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{String(value) || 'Not filled'}</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="onb-modal__footer">
              <button
                type="button"
                className="onb-modal__btn onb-modal__btn--primary"
                style={{ marginLeft: 'auto' }}
                onClick={() => setEyeViewModal(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Pre-Send Predictive Match Confidence Modal ── */}
      {showPreSendConfidenceModal && createPortal(
        <div className="onb-modal-backdrop" style={{ zIndex: 10500 }} onClick={() => setShowPreSendConfidenceModal(false)}>
          <div
            className="onb-modal onb-modal--sap-success"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 540,
              maxHeight: 'calc(100vh - 40px)',
              height: 'auto',
              display: 'flex',
              flexDirection: 'column',
              margin: 'auto',
              boxSizing: 'border-box',
            }}
          >
            {/* Header */}
            <div className="onb-modal__header onb-modal__header--blue">
              <div className="onb-modal__title">
                <ShieldCheck size={20} />
                <div>
                  <div style={{ fontSize: 17, fontWeight: 700 }}>Predictive Match Confidence Audit</div>
                  <div style={{ fontSize: 12, fontWeight: 500, opacity: 0.85 }}>Live Database Vendor Duplication Scan</div>
                </div>
              </div>
              <button
                type="button"
                className="onb-modal__close-btn"
                onClick={() => setShowPreSendConfidenceModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div
              className="onb-modal__body"
              style={{
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
                overflowY: 'auto',
                flex: 1,
                minHeight: 0,
                scrollbarWidth: 'none',
                msOverflowStyle: 'none',
              }}
            >
              {auditLoading ? (
                <div style={{ padding: '32px 16px', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                  <div className="onb-search-spinner" style={{ width: 28, height: 28, borderWidth: 3 }} />
                  <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>Scanning database for vendor duplication...</div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Comparing company name, email, and contact credentials</div>
                </div>
              ) : (
                <>
                  {/* Score Badge Card */}
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '16px 20px',
                    borderRadius: 'var(--radius-lg)',
                    background: auditResult?.matchedVendor
                      ? auditResult.duplicationRisk === 'HIGH'
                        ? 'rgba(239, 68, 68, 0.08)'
                        : 'rgba(245, 158, 11, 0.08)'
                      : 'linear-gradient(135deg, rgba(var(--primary-rgb, 10, 110, 209), 0.12), rgba(99, 102, 241, 0.08))',
                    border: auditResult?.matchedVendor
                      ? auditResult.duplicationRisk === 'HIGH'
                        ? '1px solid rgba(239, 68, 68, 0.25)'
                        : '1px solid rgba(245, 158, 11, 0.25)'
                      : '1px solid rgba(var(--primary-rgb, 10, 110, 209), 0.25)',
                  }}>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        {auditResult?.matchedVendor ? 'Vendor Duplication Match' : 'Duplication Risk Rating'}
                      </div>
                      <div style={{
                        fontSize: 27,
                        fontWeight: 800,
                        color: auditResult?.matchedVendor
                          ? auditResult.duplicationRisk === 'HIGH'
                            ? '#ef4444'
                            : '#f59e0b'
                          : '#10b981',
                        marginTop: 2,
                      }}>
                        {auditResult?.score}%
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>
                        {auditResult?.matchedVendor
                          ? auditResult.isMultiVendorMatch && auditResult.multiVendorSummary
                            ? `Duplicate Vendor Records: ${auditResult.multiVendorSummary}`
                            : `Duplicate Vendor Record: ${auditResult.matchedVendor.name}`
                          : '0% Duplication Risk · Unique Vendor Entry'}
                      </div>
                    </div>
                    <div style={{
                      width: 48,
                      height: 48,
                      borderRadius: '50%',
                      background: auditResult?.matchedVendor ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: auditResult?.matchedVendor ? (auditResult.duplicationRisk === 'HIGH' ? '#ef4444' : '#f59e0b') : '#10b981',
                    }}>
                      {auditResult?.matchedVendor ? <AlertTriangle size={24} /> : <ShieldCheck size={26} />}
                    </div>
                  </div>


                  {/* Cross-Vendor Duplicate Alert (if name and email matched different vendors) */}
                  {auditResult?.isMultiVendorMatch && (
                    <div style={{
                      display: 'flex',
                      gap: 10,
                      alignItems: 'center',
                      padding: '10px 14px',
                      borderRadius: 'var(--radius-md)',
                      background: 'rgba(239, 68, 68, 0.08)',
                      border: '1px solid rgba(239, 68, 68, 0.25)',
                      fontSize: 12.5,
                      color: 'var(--text-primary)',
                    }}>
                      <AlertTriangle size={16} style={{ color: '#ef4444', flexShrink: 0 }} />
                      <div>
                        <strong>Cross-Vendor Match:</strong> Company Name matches <strong>"{auditResult.breakdown?.nameVendor}" ({auditResult.breakdown?.nameScore}%)</strong>, while Vendor Email matches <strong>"{auditResult.breakdown?.emailVendor}" ({auditResult.breakdown?.emailScore}%)</strong>.
                      </div>
                    </div>
                  )}

                  {/* Audit Summary Details & Priority-Weighted Breakdown */}
                  <div className="onb-modal__summary">
                    <div className="onb-modal__summary-row" style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8, marginBottom: 4 }}>
                      <span className="onb-modal__summary-label" style={{ fontWeight: 700 }}>Weighted Duplication Risk:</span>
                      <span className="onb-modal__summary-value" style={{
                        fontWeight: 800,
                        color: auditResult?.duplicationRisk === 'HIGH' ? '#ef4444' : auditResult?.duplicationRisk === 'MEDIUM' ? '#f59e0b' : '#10b981'
                      }}>
                        {auditResult?.matchedVendor
                          ? `${auditResult.duplicationRisk} RISK (${auditResult.score}% match in DB)`
                          : 'LOW RISK (0 Matches in Database)'}
                      </span>
                    </div>

                    {/* Priority-Weighted Breakdown Grid */}
                    {auditResult?.breakdown && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 14px', padding: '6px 0 10px', borderBottom: '1px dashed var(--border)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                          <div>
                            <span style={{ color: 'var(--text-secondary)' }}>Company Name</span>
                            {auditResult.breakdown.nameVendor && auditResult.breakdown.nameScore > 0 && (
                              <span style={{ fontSize: 10.5, color: 'var(--text-placeholder)', marginLeft: 4 }}>
                                (vs {auditResult.breakdown.nameVendor})
                              </span>
                            )}
                            <span style={{ fontSize: 10, marginLeft: 6, padding: '1px 5px', borderRadius: 4, background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', fontWeight: 600 }}>Main · 40%</span>
                          </div>
                          <span style={{ fontWeight: 700, color: auditResult.breakdown.nameScore > 0 ? (auditResult.breakdown.nameScore >= 70 ? '#ef4444' : '#f59e0b') : '#10b981' }}>
                            {auditResult.breakdown.nameScore}%
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                          <div>
                            <span style={{ color: 'var(--text-secondary)' }}>Vendor Email</span>
                            {auditResult.breakdown.emailVendor && auditResult.breakdown.emailScore > 0 && (
                              <span style={{ fontSize: 10.5, color: 'var(--text-placeholder)', marginLeft: 4 }}>
                                (vs {auditResult.breakdown.emailVendor})
                              </span>
                            )}
                            <span style={{ fontSize: 10, marginLeft: 6, padding: '1px 5px', borderRadius: 4, background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', fontWeight: 600 }}>Main · 40%</span>
                          </div>
                          <span style={{ fontWeight: 700, color: auditResult.breakdown.emailScore > 0 ? (auditResult.breakdown.emailScore >= 70 ? '#ef4444' : '#f59e0b') : '#10b981' }}>
                            {auditResult.breakdown.emailScore}%
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                          <div>
                            <span style={{ color: 'var(--text-secondary)' }}>Contact Person</span>
                            {auditResult.breakdown.personVendor && auditResult.breakdown.personScore > 0 && (
                              <span style={{ fontSize: 10.5, color: 'var(--text-placeholder)', marginLeft: 4 }}>
                                (vs {auditResult.breakdown.personVendor})
                              </span>
                            )}
                            <span style={{ fontSize: 10, marginLeft: 6, padding: '1px 5px', borderRadius: 4, background: 'rgba(107, 114, 128, 0.18)', color: 'var(--text-secondary)', fontWeight: 600 }}>Low · 10%</span>
                          </div>
                          <span style={{ fontWeight: 700, color: auditResult.breakdown.personScore > 0 ? (auditResult.breakdown.personScore >= 70 ? '#ef4444' : '#f59e0b') : '#10b981' }}>
                            {auditResult.breakdown.personScore}%
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                          <div>
                            <span style={{ color: 'var(--text-secondary)' }}>Phone Number</span>
                            {auditResult.breakdown.phoneVendor && auditResult.breakdown.phoneScore > 0 && (
                              <span style={{ fontSize: 10.5, color: 'var(--text-placeholder)', marginLeft: 4 }}>
                                (vs {auditResult.breakdown.phoneVendor})
                              </span>
                            )}
                            <span style={{ fontSize: 10, marginLeft: 6, padding: '1px 5px', borderRadius: 4, background: 'rgba(107, 114, 128, 0.18)', color: 'var(--text-secondary)', fontWeight: 600 }}>Low · 10%</span>
                          </div>
                          <span style={{ fontWeight: 700, color: auditResult.breakdown.phoneScore > 0 ? (auditResult.breakdown.phoneScore >= 70 ? '#ef4444' : '#f59e0b') : '#10b981' }}>
                            {auditResult.breakdown.phoneScore}%
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="onb-modal__summary-row" style={{ paddingTop: 4 }}>
                      <span className="onb-modal__summary-label">Data Validation:</span>
                      <span className="onb-modal__summary-value" style={{ color: '#10b981' }}>
                        ✓ Email & Phone Format Verified
                      </span>
                    </div>
                    <div className="onb-modal__summary-row">
                      <span className="onb-modal__summary-label">Items Attached:</span>
                      <span className="onb-modal__summary-value">
                        {items.filter((it) => it.itemCode.trim() && it.itemName.trim()).length} item(s)
                      </span>
                    </div>
                    <div className="onb-modal__summary-row">
                      <span className="onb-modal__summary-label">Required Documents:</span>
                      <span className="onb-modal__summary-value">
                        {selectedDocIds.length} document(s)
                      </span>
                    </div>
                  </div>

                  {/* Vendor Briefing Box */}
                  <div style={{
                    padding: '12px 16px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--surface-elevated)',
                    border: '1px solid var(--border)',
                  }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-placeholder)', textTransform: 'uppercase', marginBottom: 4 }}>
                      Target Vendor
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                      {companyName}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {contactEmail} {contactPerson ? `· ${contactPerson}` : ''} {contactPhone ? `· ${contactCountryCode}${contactPhone}` : ''}
                    </div>
                  </div>

                  <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: 0, textAlign: 'center' }}>
                    Send the onboarding invitation email to <strong>{contactEmail}</strong>?
                  </p>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="onb-modal__footer">
              <button
                type="button"
                className="onb-modal__btn onb-modal__btn--secondary"
                onClick={() => setShowPreSendConfidenceModal(false)}
              >
                Back to Edit
              </button>
              <button
                type="button"
                className="onb-modal__btn onb-modal__btn--primary"
                onClick={executeSendInvite}
                disabled={sending || auditLoading || !canCreateOnboarding}
                title={!canCreateOnboarding ? 'Admin has not allowed this action. You do not have permission to send onboarding invitations.' : 'Confirm & Send Invitation'}
                style={!canCreateOnboarding ? { opacity: 0.5, cursor: 'not-allowed', pointerEvents: 'auto' } : undefined}
              >
                {sending ? 'Sending...' : 'Confirm & Send Invitation'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

    </PageFrame>
  );
}
