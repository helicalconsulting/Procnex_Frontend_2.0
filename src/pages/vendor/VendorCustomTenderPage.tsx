import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Globe,
  Layers,
  Lock,
  Printer,
  Send,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { vendorPortalService, type PaymentPlan } from '../../services/vendorPortalService';
import { companySettingsService, type PaymentTerm } from '../../services/companySettingsService';
import { COUNTRY_CODES } from '../../config/countryCodes';
import { useBranding } from '../../context/BrandingContext';
import { CurrencySelector, useCurrency } from '../../components/shared/CurrencyMaster';
import CustomPaymentPlanModal from '../../components/vendor/CustomPaymentPlanModal';
import {
  PrintTenderTemplateModal,
  type PrintableTenderData,
} from '../../components/admin/company-settings/PrintTenderTemplateModal';
import { Button } from '../../components/ui/button';
import { Input, Select, Textarea } from '../../components/ui/input';
import procnexLogo from '../../assets/procnex.png';

export default function VendorCustomTenderPage() {
  const { companyCode = '', slug = '' } = useParams<{ companyCode: string; slug: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const branding = useBranding();
  const { companyDefaultCurrency, convert } = useCurrency();

  const [loading, setLoading] = useState(true);
  const [accessDeniedMsg, setAccessDeniedMsg] = useState<string | null>(null);
  const [notFoundMsg, setNotFoundMsg] = useState<string | null>(null);
  const [rfq, setRfq] = useState<any>(null);
  const [loggedInVendor, setLoggedInVendor] = useState<{ id: string; name: string; email: string } | null>(null);
  const [companyInfo, setCompanyInfo] = useState<any>(null);
  const [bidderName, setBidderName] = useState('');
  const [bidderEmail, setBidderEmail] = useState('');
  const [bidderCountryCode, setBidderCountryCode] = useState('+254');
  const [bidderPhone, setBidderPhone] = useState('');
  const [paymentTermsList, setPaymentTermsList] = useState<PaymentTerm[]>([]);
  const [customPlans, setCustomPlans] = useState<PaymentPlan[]>([]);
  const [selectedPaymentPlanId, setSelectedPaymentPlanId] = useState<string | null>(null);
  const [showCustomPlanModal, setShowCustomPlanModal] = useState(false);

  // Interactive Tender Evaluation Parameter responses (keyed by subParameter.id)
  const [evalParamValues, setEvalParamValues] = useState<Record<string, string>>({});
  const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set());

  // Commercial / Line item inputs
  const [quoteCurrency, setQuoteCurrency] = useState(companyDefaultCurrency || 'KES');
  const [unitPrices, setUnitPrices] = useState<Record<string, string>>({});
  const [leadTimeDays, setLeadTimeDays] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [vendorQuotationNumber, setVendorQuotationNumber] = useState('');
  const [quotNotes, setQuotNotes] = useState('');
  const [attachments, setAttachments] = useState<File[]>([]);

  // Bid Security & Bid Bond fields (matching Vendor Portal)
  const [bidSecValueType, setBidSecValueType] = useState<'FIXED_AMOUNT' | 'PERCENTAGE'>('FIXED_AMOUNT');
  const [bidSecValue, setBidSecValue] = useState('');
  const [bidSecCurrency, setBidSecCurrency] = useState(companyDefaultCurrency || 'KES');
  const [bidSecIssueDate, setBidSecIssueDate] = useState('');
  const [bidSecExpiryDate, setBidSecExpiryDate] = useState('');
  const [bidSecValidity, setBidSecValidity] = useState('');
  const [bidSecBondNumber, setBidSecBondNumber] = useState('');
  const [bidSecIssuer, setBidSecIssuer] = useState('');
  const [bidSecFile, setBidSecFile] = useState<File | null>(null);

  const [bidBondNumber, setBidBondNumber] = useState('');
  const [bidBondIssuer, setBidBondIssuer] = useState('');
  const [bidBondAmount, setBidBondAmount] = useState('');
  const [bidBondCurrency, setBidBondCurrency] = useState(companyDefaultCurrency || 'KES');
  const [bidBondIssueDate, setBidBondIssueDate] = useState('');
  const [bidBondExpiryDate, setBidBondExpiryDate] = useState('');
  const [bidBondValidity, setBidBondValidity] = useState('');
  const [bidBondFile, setBidBondFile] = useState<File | null>(null);

  const addDaysToDateStr = (dateStr: string, days: number): string => {
    if (!dateStr || !Number.isFinite(days)) return '';
    const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
    if (!y || !m || !d) return '';
    const utcDate = new Date(Date.UTC(y, m - 1, d + days));
    if (Number.isNaN(utcDate.getTime())) return '';
    return utcDate.toISOString().slice(0, 10);
  };

  const getDaysBetweenDateStrs = (startStr: string, endStr: string): number | null => {
    if (!startStr || !endStr) return null;
    const [sy, sm, sd] = startStr.slice(0, 10).split('-').map(Number);
    const [ey, em, ed] = endStr.slice(0, 10).split('-').map(Number);
    if (!sy || !sm || !sd || !ey || !em || !ed) return null;
    const sUtc = Date.UTC(sy, sm - 1, sd);
    const eUtc = Date.UTC(ey, em - 1, ed);
    return Math.round((eUtc - sUtc) / (1000 * 60 * 60 * 24));
  };

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [printData, setPrintData] = useState<PrintableTenderData | null>(null);

  const loadTender = useCallback(async () => {
    const token =
      localStorage.getItem('heliflow_vendor_token') ||
      localStorage.getItem('heliflow_token');

    setLoading(true);
    setAccessDeniedMsg(null);
    setNotFoundMsg(null);
    try {
      const [res, terms, plans] = await Promise.all([
        vendorPortalService.getTenderByCustomSlug(slug, companyCode || undefined),
        token ? companySettingsService.listPaymentTerms().catch(() => []) : Promise.resolve([]),
        token ? vendorPortalService.listPaymentPlans().catch(() => []) : Promise.resolve([]),
      ]);
      setRfq(res.rfq);
      setLoggedInVendor(res.loggedInVendor || null);
      if (res.loggedInVendor) {
        setBidderName(res.loggedInVendor.name || '');
        setBidderEmail(res.loggedInVendor.email || '');
      }
      setCompanyInfo(res.companyBranding);
      const effectiveTerms = (terms && terms.length > 0) ? terms : ((res as any).paymentTerms || []);
      setPaymentTermsList(effectiveTerms.filter((t: any) => t.isActive !== false));
      setCustomPlans(plans || []);
      if (res.rfq?.currency) setQuoteCurrency(res.rfq.currency);
      if (res.rfq?.bidSecurityValueType === 'PERCENTAGE') setBidSecValueType('PERCENTAGE');
      if (res.rfq?.bidSecurityMinCurrency) setBidSecCurrency(res.rfq.bidSecurityMinCurrency);
      if (res.rfq?.bidBondMinCurrency) setBidBondCurrency(res.rfq.bidBondMinCurrency);
      setExpandedCats(new Set());

      if (res.rfq?.hasSubmittedQuotation) {
        setSubmittedSuccess(true);
        const lq = res.rfq?.latestQuotation;
        if (lq) {
          if (lq.currency) setQuoteCurrency(lq.currency);
          if (lq.leadTimeDays != null) setLeadTimeDays(String(lq.leadTimeDays));
          if (lq.paymentTerms) setPaymentTerms(String(lq.paymentTerms));
          if (lq.vendorQuotationNumber) setVendorQuotationNumber(String(lq.vendorQuotationNumber));
          if (lq.notes) setQuotNotes(String(lq.notes));
          if (Array.isArray(lq.items)) {
            const pMap: Record<string, string> = {};
            for (const qi of lq.items) {
              if (qi.rfqItemId && qi.unitPrice != null) pMap[qi.rfqItemId] = String(qi.unitPrice);
            }
            setUnitPrices(pMap);
          }
          if (lq.customFieldValues && typeof lq.customFieldValues === 'object') {
            const eMap: Record<string, string> = {};
            for (const [k, v] of Object.entries(lq.customFieldValues as Record<string, unknown>)) {
              if (k.startsWith('eval_') && v != null) {
                eMap[k.slice(5)] = String(v);
              }
            }
            if (Object.keys(eMap).length > 0) setEvalParamValues(eMap);
          }
        }
      }
    } catch (err: any) {
      const status = err?.status || err?.statusCode;
      const code = err?.code;
      const msg = err instanceof Error ? err.message : 'Unable to load tender';
      if (status === 401 || code === 'UNAUTHORIZED') {
        const target = companyCode
          ? `/v/${encodeURIComponent(companyCode)}/login?redirect=${encodeURIComponent(location.pathname)}`
          : `/vendor/login?redirect=${encodeURIComponent(location.pathname)}`;
        navigate(target, { replace: true });
        return;
      }
      if (status === 403 || code === 'INVITED_ONLY') {
        setAccessDeniedMsg(msg || 'Access denied: This tender link is restricted to invited vendors only.');
      } else {
        setNotFoundMsg(msg || 'Tender link not found.');
      }
    } finally {
      setLoading(false);
    }
  }, [companyCode, slug, location.pathname, navigate]);

  useEffect(() => {
    void loadTender();
  }, [loadTender]);

  const items: Array<{
    id: string;
    itemCode?: string;
    itemName: string;
    description?: string;
    quantity: number;
    unit?: string;
    expectedDate?: string;
  }> = useMemo(() => (Array.isArray(rfq?.items) ? rfq.items : []), [rfq]);

  const enabledCategories = useMemo(
    () => (Array.isArray(rfq?.evaluationCategories) ? rfq.evaluationCategories : []).filter((c: any) => c.enabled !== false),
    [rfq]
  );

  const paramStats = useMemo(() => {
    let total = 0;
    let filled = 0;
    let requiredTotal = 0;
    for (const cat of enabledCategories) {
      for (const sp of (cat.subParameters || []).filter((s: any) => s.enabled !== false)) {
        total += 1;
        if (sp.required) requiredTotal += 1;
        if ((evalParamValues[sp.id] || '').trim() !== '') filled += 1;
      }
    }
    return { total, filled, requiredTotal };
  }, [enabledCategories, evalParamValues]);

  const totalPrice = useMemo(
    () =>
      items.reduce((sum, item) => {
        const up = Number(unitPrices[item.id] || 0);
        return sum + (Number.isFinite(up) ? up * (Number(item.quantity) || 1) : 0);
      }, 0),
    [items, unitPrices]
  );

  const toggleCategory = (key: string) => {
    setExpandedCats((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleOpenPrint = () => {
    if (!rfq) return;
    const mappedCats = (rfq.evaluationCategories || []).map((cat: any, cIdx: number) => ({
      id: String(cat.id || `ct-cat-${cIdx}`),
      name: cat.name,
      weightage: Number(cat.weightage) || 0,
      enabled: cat.enabled ?? true,
      expanded: false,
      subParameters: (cat.subParameters || []).map((sp: any, pIdx: number) => ({
        id: String(sp.id || `ct-sp-${cIdx}-${pIdx}`),
        name: sp.name,
        source: 'custom' as const,
        enabled: sp.enabled ?? true,
        required: sp.required ?? false,
        weightage: Number(sp.weightage) || 0,
        maxScore: sp.maxScore,
        description: sp.description,
      })),
    }));

    const selectedPlanName = selectedPaymentPlanId
      ? customPlans.find((p) => p.id === selectedPaymentPlanId)?.name
      : undefined;

    setPrintData({
      name: rfq.title,
      rfqNumber: rfq.rfqNumber,
      status: submittedSuccess ? 'SUBMITTED' : rfq.status,
      department: rfq.department,
      buyerCompany: companyInfo?.companyName || rfq.buyerCompany,
      deadline: rfq.closingDate,
      createdAt: rfq.createdAt,
      businessRequirements: rfq.description || null,
      items: items.map((it) => {
        const up = Number(unitPrices[it.id] || 0);
        const qty = Number(it.quantity) || 1;
        return {
          itemCode: it.itemCode,
          name: it.itemName,
          description: it.description,
          quantity: qty,
          unit: it.unit || 'EA',
          expectedDate: it.expectedDate,
          unitPrice: up > 0 ? up : undefined,
          lineTotal: up > 0 ? up * qty : undefined,
        };
      }),
      vendorResponses: evalParamValues,
      commercialQuote: {
        currency: quoteCurrency,
        totalPrice,
        vendorQuotationNumber: vendorQuotationNumber.trim() || undefined,
        leadTimeDays: leadTimeDays.trim() || undefined,
        paymentTerms: selectedPlanName || paymentTerms.trim() || undefined,
        notes: quotNotes.trim() || undefined,
      },
      evaluationCategories: mappedCats,
    });
  };

  const handleSubmitQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rfq) return;
    setSubmitError(null);

    // Validate mandatory evaluation sub-parameters
    const missingRequired: string[] = [];
    for (const cat of enabledCategories) {
      for (const sp of (cat.subParameters || []).filter((s: any) => s.enabled !== false && s.required)) {
        const val = evalParamValues[sp.id];
        if (!val || val.trim() === '') {
          missingRequired.push(`${sp.name} (${cat.name})`);
        }
      }
    }
    if (missingRequired.length > 0) {
      setSubmitError(
        `Please complete mandatory tender parameters: ${missingRequired.slice(0, 3).join(', ')}${missingRequired.length > 3 ? ` (+${missingRequired.length - 3} more)` : ''}`
      );
      return;
    }

    if (rfq.isOpenToAll && !loggedInVendor) {
      if (!bidderName.trim()) {
        setSubmitError('Please enter your Company / Bidder Name.');
        return;
      }
      if (!bidderEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(bidderEmail.trim())) {
        setSubmitError('Please enter a valid Email Address.');
        return;
      }
      if (bidderPhone.trim()) {
        const phoneDigits = bidderPhone.replace(/\D/g, '');
        if (phoneDigits.length < 7 || phoneDigits.length > 15) {
          setSubmitError('Please enter a valid Phone Number (7–15 digits).');
          return;
        }
      }
    }

    const missingPrice = items.some((it) => !(Number(unitPrices[it.id]) > 0));
    if (missingPrice || totalPrice <= 0) {
      setSubmitError('Please enter a valid unit price (> 0) for all tender items.');
      return;
    }

    const activeQuoteCurr = quoteCurrency || rfq.currency || companyDefaultCurrency || 'KES';
    const rawMinSecValueReq = rfq.bidSecurityMinValue ?? rfq.bidSecurityValue ?? null;
    const rfqSecCurr = rfq.bidSecurityCurrency || rfq.bidSecurityMinCurrency || rfq.currency || companyDefaultCurrency || 'KES';
    const minSecValueReq =
      rawMinSecValueReq != null && bidSecValueType !== 'PERCENTAGE' && rfqSecCurr !== activeQuoteCurr
        ? Number(convert(Number(rawMinSecValueReq), rfqSecCurr, activeQuoteCurr).toFixed(2))
        : rawMinSecValueReq != null
        ? Number(rawMinSecValueReq)
        : null;
    const minSecValidityReq = rfq.bidSecurityMinValidity ?? rfq.bidSecurityValidityValue ?? null;
    if (rfq.bidSecurityRequired) {
      if (!bidSecValue || !(parseFloat(bidSecValue) > 0)) {
        setSubmitError('Bid Security Value is required and must be greater than zero.');
        return;
      }
      if (minSecValueReq != null && parseFloat(bidSecValue) < minSecValueReq) {
        setSubmitError(
          `Bid Security Value must not be less than ${minSecValueReq}${bidSecValueType === 'PERCENTAGE' ? '%' : ` ${activeQuoteCurr}`}.`
        );
        return;
      }
      if (!bidSecIssueDate) {
        setSubmitError('Bid Security Issue Date is required.');
        return;
      }
      if (!bidSecExpiryDate) {
        setSubmitError('Bid Security Expiry Date is required.');
        return;
      }
      if (new Date(bidSecExpiryDate) <= new Date(bidSecIssueDate)) {
        setSubmitError('Bid Security Expiry Date must be after the Issue Date.');
        return;
      }
      const secDaysFromDates = getDaysBetweenDateStrs(bidSecIssueDate, bidSecExpiryDate);
      const effectiveSecDays = secDaysFromDates ?? (bidSecValidity ? parseInt(bidSecValidity, 10) : null);
      if (minSecValidityReq != null && effectiveSecDays != null && effectiveSecDays < Number(minSecValidityReq)) {
        setSubmitError(
          `Bid Security Validity must not be less than ${minSecValidityReq} days (currently ${effectiveSecDays} days).`
        );
        return;
      }
    }

    const rawMinBondValueReq = rfq.bidBondMinValue ?? null;
    const rfqBondCurr = rfq.bidBondMinCurrency || rfq.bidBondCurrency || rfq.currency || companyDefaultCurrency || 'KES';
    const minBondValueReq =
      rawMinBondValueReq != null && rfqBondCurr !== activeQuoteCurr
        ? Number(convert(Number(rawMinBondValueReq), rfqBondCurr, activeQuoteCurr).toFixed(2))
        : rawMinBondValueReq != null
        ? Number(rawMinBondValueReq)
        : null;
    const minBondValidityReq = rfq.bidBondMinValidity ?? null;
    if (rfq.bidBondRequired) {
      if (!bidBondNumber.trim()) {
        setSubmitError('Bid Bond Number is required.');
        return;
      }
      if (!bidBondIssuer.trim()) {
        setSubmitError('Bid Bond Issuer / Bank is required.');
        return;
      }
      if (!bidBondAmount || !(parseFloat(bidBondAmount) > 0)) {
        setSubmitError('Bid Bond Amount is required and must be greater than zero.');
        return;
      }
      if (minBondValueReq != null && parseFloat(bidBondAmount) < minBondValueReq) {
        setSubmitError(
          `Bid Bond Amount must not be less than ${minBondValueReq} ${activeQuoteCurr}.`
        );
        return;
      }
      if (!bidBondIssueDate) {
        setSubmitError('Bid Bond Issue Date is required.');
        return;
      }
      if (!bidBondExpiryDate) {
        setSubmitError('Bid Bond Expiry Date is required.');
        return;
      }
      if (new Date(bidBondExpiryDate) <= new Date(bidBondIssueDate)) {
        setSubmitError('Bid Bond Expiry Date must be after the Issue Date.');
        return;
      }
      const bondDaysFromDates = getDaysBetweenDateStrs(bidBondIssueDate, bidBondExpiryDate);
      const effectiveBondDays = bondDaysFromDates ?? (bidBondValidity ? parseInt(bidBondValidity, 10) : null);
      if (minBondValidityReq != null && effectiveBondDays != null && effectiveBondDays < Number(minBondValidityReq)) {
        setSubmitError(
          `Bid Bond Validity must not be less than ${minBondValidityReq} days (currently ${effectiveBondDays} days).`
        );
        return;
      }
    }

    const evalPayload = Object.fromEntries(
      Object.entries(evalParamValues)
        .filter(([, v]) => v.trim() !== '')
        .map(([key, val]) => [`eval_${key}`, val.trim()])
    );

    setSubmitting(true);
    try {
      const bidDocFile = bidBondFile || bidSecFile || undefined;
      const commonPayload = {
        totalPrice,
        currency: quoteCurrency || rfq.currency || 'KES',
        leadTimeDays: leadTimeDays ? Number(leadTimeDays) : undefined,
        paymentTerms: selectedPaymentPlanId ? undefined : paymentTerms.trim() || undefined,
        paymentPlanId: selectedPaymentPlanId || undefined,
        vendorQuotationNumber: vendorQuotationNumber.trim() || undefined,
        notes: quotNotes.trim() || undefined,
        customFieldValues: Object.keys(evalPayload).length > 0 ? evalPayload : undefined,
        ...(rfq.bidSecurityRequired
          ? {
              bidSecurityValueType: bidSecValueType,
              bidSecurityValue: bidSecValue ? parseFloat(bidSecValue) : undefined,
              bidSecurityCurrency: activeQuoteCurr,
              bidSecurityIssueDate: bidSecIssueDate || undefined,
              bidSecurityExpiryDate: bidSecExpiryDate || undefined,
              bidSecurityValidityValue: bidSecValidity ? parseInt(bidSecValidity, 10) : undefined,
              bidSecurityValidityUnit: bidSecValidity ? 'DAYS' : undefined,
              bidSecurityBondNumber: bidSecBondNumber.trim() || undefined,
              bidSecurityIssuer: bidSecIssuer.trim() || undefined,
            }
          : {}),
        ...(rfq.bidBondRequired
          ? {
              bidBondNumber: bidBondNumber.trim() || undefined,
              bidBondIssuer: bidBondIssuer.trim() || undefined,
              bidBondAmount: bidBondAmount ? parseFloat(bidBondAmount) : undefined,
              bidBondCurrency: activeQuoteCurr,
              bidBondIssueDate: bidBondIssueDate || undefined,
              bidBondExpiryDate: bidBondExpiryDate || undefined,
              bidBondValidityValue: bidBondValidity ? parseInt(bidBondValidity, 10) : undefined,
              bidBondValidityUnit: bidBondValidity ? 'DAYS' : undefined,
            }
          : {}),
        items: items.map((it) => {
          const up = Number(unitPrices[it.id] || 0);
          const qty = Number(it.quantity) || 1;
          return {
            rfqItemId: it.id,
            unitPrice: up,
            totalPrice: up * qty,
          };
        }),
      };

      if (rfq.isOpenToAll) {
        await vendorPortalService.submitPublicTenderQuotation(
          slug,
          {
            ...commonPayload,
            bidderName: bidderName.trim() || loggedInVendor?.name,
            bidderEmail: bidderEmail.trim() || loggedInVendor?.email,
            bidderPhone: bidderPhone.trim() ? `${bidderCountryCode} ${bidderPhone.trim()}` : undefined,
          } as any,
          attachments.length > 0 ? attachments : undefined,
          bidDocFile
        );
      } else {
        await vendorPortalService.submitQuotation(
          rfq.id,
          commonPayload as any,
          attachments.length > 0 ? attachments : undefined,
          bidDocFile
        );
      }
      setSubmittedSuccess(true);
      setRfq((prev: any) => (prev ? { ...prev, hasSubmittedQuotation: true } : prev));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit quotation');
    } finally {
      setSubmitting(false);
    }
  };

  const brandColor = companyInfo?.primaryColor || branding.primaryColor || '#0a6ed1';
  const resolvedLogo = companyInfo?.logoUrl || branding.logoUrl || procnexLogo;
  const displayCompanyName = companyInfo?.companyName || branding.companyName || companyCode;
  const resolvedCode = companyInfo?.companyCode || companyCode;
  const portalRfqsPath = resolvedCode ? `/v/${encodeURIComponent(resolvedCode)}/rfqs` : '/vendor/rfqs';
  const portalLoginPath = resolvedCode
    ? `/v/${encodeURIComponent(resolvedCode)}/login?redirect=${encodeURIComponent(location.pathname)}`
    : `/vendor/login?redirect=${encodeURIComponent(location.pathname)}`;

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', padding: 24 }}>
        <div style={{ fontSize: 14, color: '#475569' }}>Verifying invited vendor access &amp; loading tender...</div>
      </div>
    );
  }

  if (accessDeniedMsg || notFoundMsg) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f1f5f9', padding: 24 }}>
        <div style={{ maxWidth: 480, width: '100%', background: '#fff', borderRadius: 16, padding: 32, border: '1px solid #e2e8f0', boxShadow: '0 10px 30px rgba(15, 23, 42, 0.06)', textAlign: 'center' }}>
          <div style={{ width: 52, height: 52, borderRadius: 26, margin: '0 auto 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: accessDeniedMsg ? '#fef2f2' : '#fffbeb', color: accessDeniedMsg ? '#dc2626' : '#d97706' }}>
            {accessDeniedMsg ? <Lock size={24} /> : <AlertTriangle size={24} />}
          </div>
          <h2 style={{ fontSize: 19, fontWeight: 700, margin: '0 0 8px', color: '#0f172a' }}>
            {accessDeniedMsg ? 'Invited Vendors Only' : 'Tender Not Found'}
          </h2>
          <p style={{ fontSize: 13.5, color: '#475569', margin: '0 0 22px', lineHeight: 1.55 }}>
            {accessDeniedMsg || notFoundMsg}
          </p>
          <Button type="button" onClick={() => navigate(portalRfqsPath)}>
            <ArrowLeft size={14} /> Go to Vendor Portal RFQs
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(180deg, #f8fafc 0%, #eef2f6 100%)', padding: '28px 16px 48px' }}>
      <div style={{ maxWidth: 1020, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Multi-Tenant Branded Hero Header */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: 16,
            padding: '24px 28px',
            border: '1px solid #e2e8f0',
            borderTop: `5px solid ${brandColor}`,
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.05)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <div
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: 12,
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 6,
                  flexShrink: 0,
                }}
              >
                <img
                  src={resolvedLogo}
                  alt={displayCompanyName}
                  onError={(e) => { (e.currentTarget as HTMLImageElement).src = procnexLogo; }}
                  style={{ maxHeight: 46, maxWidth: 46, objectFit: 'contain' }}
                />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: brandColor }}>{displayCompanyName}</span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '2px 9px',
                      borderRadius: 12,
                      background: submittedSuccess ? 'rgba(16, 126, 62, 0.12)' : `${brandColor}15`,
                      color: submittedSuccess ? '#107e3e' : brandColor,
                    }}
                  >
                    {submittedSuccess
                      ? 'SUBMITTED'
                      : rfq.isOpenToAll
                      ? 'OPEN TO ALL VENDORS'
                      : 'INVITED TENDER'}
                  </span>
                </div>
                <h1 style={{ fontSize: 22, fontWeight: 800, margin: '4px 0 6px', color: '#0f172a', letterSpacing: '-0.01em' }}>
                  {rfq.title}
                </h1>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12.5, color: '#64748b' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <FileText size={13} /> <strong>{rfq.rfqNumber}</strong>
                  </span>
                  {rfq.customUrl && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Globe size={13} /> {rfq.customUrl}
                    </span>
                  )}
                  {rfq.closingDate && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Calendar size={13} /> Closing: {new Date(rfq.closingDate).toLocaleDateString()}
                    </span>
                  )}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#107e3e', fontWeight: 600 }}>
                    <ShieldCheck size={13} />{' '}
                    {rfq.isOpenToAll ? 'Open Tender (1 Bid per Email)' : 'Verified Invited Vendor'}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button type="button" variant="outline" size="sm" onClick={handleOpenPrint}>
                <Printer size={14} /> Print Tender
              </Button>
              {loggedInVendor ? (
                <Button type="button" variant="outline" size="sm" onClick={() => navigate(portalRfqsPath)}>
                  <ArrowLeft size={14} /> Vendor Portal
                </Button>
              ) : (
                <Button type="button" variant="outline" size="sm" onClick={() => navigate(portalLoginPath)}>
                  <Lock size={14} /> Registered Vendor Sign In
                </Button>
              )}
            </div>
          </div>

          {rfq.description && (
            <div style={{ marginTop: 16, padding: '12px 14px', borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 13, color: '#334155', whiteSpace: 'pre-line', lineHeight: 1.55 }}>
              {rfq.description}
            </div>
          )}
        </div>

        {/* Submitted Banner */}
        {submittedSuccess && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, padding: '16px 20px', borderRadius: 12, background: 'rgba(16, 126, 62, 0.1)', border: '1px solid rgba(16, 126, 62, 0.3)', color: '#107e3e' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 600 }}>
              <CheckCircle2 size={20} style={{ flexShrink: 0 }} />
              {loggedInVendor ? (
                <span>Your tender bid for {rfq.rfqNumber} has been submitted and synced in real-time with your Vendor Portal.</span>
              ) : (
                <span>
                  Thank you! Your quotation for {rfq.rfqNumber} has been submitted to {displayCompanyName} for evaluation. If selected, you will receive an award email at {bidderEmail || 'your email'} with next steps.
                </span>
              )}
            </div>
            {loggedInVendor ? (
              <Button type="button" size="sm" onClick={() => navigate(portalRfqsPath)}>
                View in Vendor Portal
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={handleOpenPrint}>
                <Printer size={14} /> Print Submitted Tender
              </Button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmitQuotation} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Logged-in Registered Vendor Banner */}
          {loggedInVendor && !submittedSuccess && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: '12px 18px', borderRadius: 12, background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', fontSize: 13 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldCheck size={16} />
                <span>
                  Bidding as Registered Vendor: <strong>{loggedInVendor.name}</strong> ({loggedInVendor.email})
                </span>
              </div>
              <span style={{ fontSize: 12, fontWeight: 600 }}>Auto-synced with {displayCompanyName} Vendor Portal</span>
            </div>
          )}

          {/* Public Bidder Identification (when Open to All Vendors & not logged in) */}
          {rfq.isOpenToAll && !loggedInVendor && !submittedSuccess && (
            <div style={{ background: '#ffffff', borderRadius: 16, padding: '20px 26px', border: '1px solid #e2e8f0', boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                <div>
                  <div style={{ fontSize: 15.5, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>
                    Bidder / Company Information
                  </div>
                  <p style={{ fontSize: 12.5, color: '#64748b', margin: 0 }}>
                    New vendor? Enter your details below. Already registered with {displayCompanyName}? Sign in to bid as your registered vendor account.
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => navigate(portalLoginPath)}>
                  <Lock size={13} /> Sign in as Registered Vendor
                </Button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#334155' }}>
                    Company / Bidder Name *
                  </label>
                  <Input
                    required
                    value={bidderName}
                    onChange={(e) => setBidderName(e.target.value)}
                    placeholder="e.g. Acme Supplies Ltd"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#334155' }}>
                    Email Address *
                  </label>
                  <Input
                    type="email"
                    required
                    value={bidderEmail}
                    onChange={(e) => setBidderEmail(e.target.value)}
                    placeholder="vendor@company.com"
                  />
                  {bidderEmail.trim() !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(bidderEmail.trim()) && (
                    <div style={{ marginTop: 4, fontSize: 11.5, fontWeight: 600, color: '#dc2626' }}>
                      Enter a valid email address (e.g. name@company.com)
                    </div>
                  )}
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#334155' }}>
                    Phone Number
                  </label>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <Select
                      value={bidderCountryCode}
                      onChange={(e) => setBidderCountryCode(e.target.value)}
                      style={{ width: 140, flexShrink: 0 }}
                      aria-label="Country code"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={`${c.code}-${c.dial}`} value={c.dial}>
                          {c.flag} {c.dial} ({c.code})
                        </option>
                      ))}
                    </Select>
                    <Input
                      type="tel"
                      value={bidderPhone}
                      onChange={(e) => setBidderPhone(e.target.value.replace(/[^\d\s-]/g, ''))}
                      placeholder="Type your mobile number"
                    />
                  </div>
                  {bidderPhone.trim() !== '' && (() => {
                    const digits = bidderPhone.replace(/\D/g, '');
                    return digits.length < 7 || digits.length > 15;
                  })() && (
                    <div style={{ marginTop: 4, fontSize: 11.5, fontWeight: 600, color: '#dc2626' }}>
                      Enter a valid phone number (7–15 digits)
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Interactive Tender Parameters & Evaluation Criteria Form */}
          {enabledCategories.length > 0 && (
            <div style={{ background: '#ffffff', borderRadius: 16, padding: '22px 26px', border: '1px solid #e2e8f0', boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
                    <Layers size={18} style={{ color: brandColor }} />
                    <span>Tender Requirements &amp; Evaluation Parameters</span>
                  </div>
                  <p style={{ fontSize: 12.5, color: '#64748b', margin: '3px 0 0' }}>
                    Expand each category and fill in your company&apos;s response for every applicable parameter.
                  </p>
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 600, padding: '5px 12px', borderRadius: 14, background: '#f1f5f9', color: '#334155' }}>
                  {paramStats.filled} / {paramStats.total} filled
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {enabledCategories.map((cat: any, cIdx: number) => {
                  const catKey = String(cat.id || cat.name || cIdx);
                  const isOpen = expandedCats.has(catKey);
                  const isBiz = String(cat.name || '').trim().toLowerCase() === 'business requirements';
                  const activeParams = (cat.subParameters || []).filter((sp: any) => sp.enabled !== false);
                  const catFilledCount = activeParams.filter((sp: any) => (evalParamValues[sp.id] || '').trim() !== '').length;

                  return (
                    <div
                      key={catKey}
                      style={{
                        border: '1px solid #e2e8f0',
                        borderRadius: 12,
                        overflow: 'hidden',
                        background: '#ffffff',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleCategory(catKey)}
                        style={{
                          width: '100%',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 12,
                          padding: '13px 16px',
                          background: isOpen ? '#f8fafc' : '#ffffff',
                          border: 'none',
                          borderBottom: isOpen ? '1px solid #e2e8f0' : 'none',
                          cursor: 'pointer',
                          textAlign: 'left',
                          fontFamily: 'inherit',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {isOpen ? <ChevronDown size={16} color="#475569" /> : <ChevronRight size={16} color="#475569" />}
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a' }}>{cat.name}</div>
                            <div style={{ fontSize: 12, color: '#64748b' }}>
                              {activeParams.length} parameter{activeParams.length === 1 ? '' : 's'} &middot; {catFilledCount}/{activeParams.length} answered
                            </div>
                          </div>
                        </div>
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            padding: '3px 10px',
                            borderRadius: 12,
                            background: isBiz ? '#e0f2fe' : `${brandColor}15`,
                            color: isBiz ? '#0369a1' : brandColor,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {isBiz ? 'Informational Only' : `${cat.weightage}% Weight`}
                        </span>
                      </button>

                      {isOpen && (
                        <div style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                          {activeParams.length === 0 ? (
                            <div style={{ fontSize: 12.5, color: '#64748b' }}>No parameters in this category.</div>
                          ) : (
                            activeParams.map((sp: any) => (
                              <div
                                key={sp.id}
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: 'minmax(220px, 1fr) minmax(260px, 1.4fr)',
                                  gap: 12,
                                  alignItems: 'start',
                                  paddingBottom: 12,
                                  borderBottom: '1px solid #f1f5f9',
                                }}
                              >
                                <div>
                                  <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>
                                    {sp.name}
                                    {sp.required && <span style={{ color: '#dc2626', marginLeft: 4 }}>*</span>}
                                  </div>
                                  {sp.description && (
                                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{sp.description}</div>
                                  )}
                                </div>
                                <Input
                                  disabled={submittedSuccess}
                                  required={Boolean(sp.required) && !submittedSuccess}
                                  placeholder={`Enter response for ${sp.name}...`}
                                  value={evalParamValues[sp.id] ?? ''}
                                  onChange={(e) =>
                                    setEvalParamValues((prev) => ({ ...prev, [sp.id]: e.target.value }))
                                  }
                                />
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Commercial Quote & Line Items Card */}
          {!submittedSuccess && (
            <div style={{ background: '#ffffff', borderRadius: 16, padding: '22px 26px', border: '1px solid #e2e8f0', boxShadow: '0 4px 16px rgba(15, 23, 42, 0.04)', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <strong style={{ fontSize: 16, color: '#0f172a' }}>
                  Commercial Bid &amp; Line Items ({quoteCurrency})
                </strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>Currency:</span>
                    <CurrencySelector value={quoteCurrency} onChange={setQuoteCurrency} size="sm" />
                  </div>
                  <span style={{ fontSize: 12, color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Clock size={13} /> Submitting here syncs automatically to Vendor Portal
                  </span>
                </div>
              </div>

              {submitError && (
                <div style={{ padding: '10px 14px', borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', fontSize: 13 }}>
                  {submitError}
                </div>
              )}

              <div style={{ overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 10 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                      <th style={{ textAlign: 'left', padding: '10px 12px', color: '#475569' }}>Item / Deliverable</th>
                      <th style={{ textAlign: 'right', padding: '10px 12px', width: 80, color: '#475569' }}>Qty</th>
                      <th style={{ textAlign: 'left', padding: '10px 12px', width: 80, color: '#475569' }}>UOM</th>
                      <th style={{ textAlign: 'left', padding: '10px 12px', width: 170, color: '#475569' }}>
                        Unit Price ({quoteCurrency}) *
                      </th>
                      <th style={{ textAlign: 'right', padding: '10px 12px', width: 140, color: '#475569' }}>Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it) => {
                      const up = Number(unitPrices[it.id] || 0);
                      const lineTotal = up * (Number(it.quantity) || 1);
                      return (
                        <tr key={it.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '10px 12px' }}>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>
                              {it.itemCode ? `${it.itemCode} — ` : ''}
                              {it.itemName}
                            </div>
                            {it.description && <div style={{ fontSize: 11.5, color: '#64748b' }}>{it.description}</div>}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 500 }}>{it.quantity}</td>
                          <td style={{ padding: '10px 12px' }}>{it.unit || 'EA'}</td>
                          <td style={{ padding: '10px 12px' }}>
                            <Input
                              type="number"
                              min={0.01}
                              step="any"
                              required
                              placeholder="0.00"
                              value={unitPrices[it.id] ?? ''}
                              onChange={(e) => setUnitPrices((prev) => ({ ...prev, [it.id]: e.target.value }))}
                            />
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                            {lineTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#334155' }}>
                    Vendor Quotation #
                  </label>
                  <Input
                    value={vendorQuotationNumber}
                    onChange={(e) => setVendorQuotationNumber(e.target.value)}
                    placeholder="Optional reference #"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#334155' }}>
                    Lead Time (Days)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    value={leadTimeDays}
                    onChange={(e) => setLeadTimeDays(e.target.value)}
                    placeholder="e.g. 14"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#334155' }}>
                    Payment Terms / Custom Plan
                  </label>
                  <Select
                    value={selectedPaymentPlanId ? `custom_${selectedPaymentPlanId}` : paymentTerms}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__create_custom__') {
                        setShowCustomPlanModal(true);
                        return;
                      }
                      if (val.startsWith('custom_')) {
                        setSelectedPaymentPlanId(val.replace('custom_', ''));
                        setPaymentTerms('');
                      } else {
                        setSelectedPaymentPlanId(null);
                        setPaymentTerms(val);
                      }
                    }}
                  >
                    <option value="">Select Payment Terms</option>
                    {paymentTermsList.map((pt) => (
                      <option key={pt.id} value={pt.name}>
                        {pt.name}
                      </option>
                    ))}
                    {customPlans.length > 0 && (
                      <optgroup label="Saved Custom Payment Plans">
                        {customPlans.map((plan) => (
                          <option key={plan.id} value={`custom_${plan.id}`}>
                            {plan.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <option value="__create_custom__">+ Create Custom Payment Plan...</option>
                  </Select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#334155' }}>
                    Supporting Documents (Optional)
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <label
                      style={{
                        flex: 1,
                        height: 44,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        padding: '0 14px',
                        borderRadius: 12,
                        border: '1.5px dashed #94a3b8',
                        background: attachments.length > 0 ? 'rgba(10, 110, 209, 0.06)' : '#f8fafc',
                        color: attachments.length > 0 ? brandColor : '#334155',
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: 'pointer',
                        overflow: 'hidden',
                        whiteSpace: 'nowrap',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      <Upload size={15} style={{ flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {attachments.length > 0
                          ? `${attachments.length} file${attachments.length > 1 ? 's' : ''} selected`
                          : 'Upload Files'}
                      </span>
                      <input
                        type="file"
                        multiple
                        style={{ display: 'none' }}
                        onChange={(e) => setAttachments(Array.from(e.target.files || []))}
                      />
                    </label>
                    {attachments.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAttachments([])}
                        title="Clear files"
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 8,
                          border: '1px solid #e2e8f0',
                          background: '#fff',
                          color: '#64748b',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {showCustomPlanModal && (
                <div style={{ border: '1px solid #cbd5e1', borderRadius: 10, padding: 14, background: '#f8fafc' }}>
                  <CustomPaymentPlanModal
                    embedded
                    onClose={() => setShowCustomPlanModal(false)}
                    onSaved={(plan) => {
                      setCustomPlans((prev) => [...prev.filter((p) => p.id !== plan.id), plan]);
                      setSelectedPaymentPlanId(plan.id);
                      setShowCustomPlanModal(false);
                    }}
                  />
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4, color: '#334155' }}>
                  Notes / Remarks
                </label>
                <Textarea
                  rows={2}
                  value={quotNotes}
                  onChange={(e) => setQuotNotes(e.target.value)}
                  placeholder="Any additional notes, conditions, or remarks..."
                />
              </div>

              {/* Bid Security Section (when required by RFQ) */}
              {rfq.bidSecurityRequired && (() => {
                const rawMinSecVal = rfq.bidSecurityMinValue ?? rfq.bidSecurityValue ?? null;
                const minSecDays = rfq.bidSecurityMinValidity ?? rfq.bidSecurityValidityValue ?? null;
                const secCurr = quoteCurrency || rfq.currency || companyDefaultCurrency || 'KES';
                const rfqSecCurr = rfq.bidSecurityCurrency || rfq.bidSecurityMinCurrency || rfq.currency || companyDefaultCurrency || 'KES';
                const minSecVal =
                  rawMinSecVal != null && bidSecValueType !== 'PERCENTAGE' && rfqSecCurr !== secCurr
                    ? Number(convert(Number(rawMinSecVal), rfqSecCurr, secCurr).toFixed(2))
                    : rawMinSecVal != null
                    ? Number(rawMinSecVal)
                    : null;
                const belowMinSecVal = minSecVal != null && bidSecValue !== '' && parseFloat(bidSecValue) < minSecVal;
                const belowMinSecDays = minSecDays != null && bidSecValidity !== '' && parseInt(bidSecValidity, 10) < Number(minSecDays);
                return (
                <div style={{ padding: 14, borderRadius: 10, border: '1px solid #fde68a', background: '#fffbeb', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 13.5, color: '#92400e' }}>Bid Security Details</strong>
                    {(minSecVal != null || minSecDays != null) && (
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: '#92400e', background: '#fef3c7', padding: '3px 8px', borderRadius: 6, border: '1px solid #fcd34d' }}>
                        {minSecVal != null ? `Min. Value: ${minSecVal}${bidSecValueType === 'PERCENTAGE' ? '%' : ` ${secCurr}`}` : ''}
                        {minSecVal != null && minSecDays != null ? ' · ' : ''}
                        {minSecDays != null ? `Min. Validity: ${minSecDays} days` : ''}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>
                        Value ({bidSecValueType === 'PERCENTAGE' ? '%' : secCurr})
                      </label>
                      <Input type="number" step="any" value={bidSecValue} onChange={(e) => setBidSecValue(e.target.value)} placeholder={minSecVal != null ? String(minSecVal) : 'Amount'} />
                      {belowMinSecVal && (
                        <div style={{ marginTop: 4, fontSize: 11.5, fontWeight: 600, color: '#b45309' }}>
                          ⚠ Warning: Minimum bid security value is {minSecVal}{bidSecValueType === 'PERCENTAGE' ? '%' : ` ${secCurr}`}. Your value ({parseFloat(bidSecValue)}) must not be less than company requirement.
                        </div>
                      )}
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Issue Date *</label>
                      <Input
                        type="date"
                        value={bidSecIssueDate}
                        onChange={(e) => {
                          const newIssue = e.target.value;
                          setBidSecIssueDate(newIssue);
                          const days = parseInt(bidSecValidity, 10) || (minSecDays ? Number(minSecDays) : 0);
                          if (newIssue && days > 0) {
                            setBidSecExpiryDate(addDaysToDateStr(newIssue, days));
                            if (!bidSecValidity) setBidSecValidity(String(days));
                          } else if (!newIssue) {
                            setBidSecExpiryDate('');
                          }
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Expiry Date *</label>
                      <Input
                        type="date"
                        min={bidSecIssueDate ? addDaysToDateStr(bidSecIssueDate, 1) : undefined}
                        value={bidSecExpiryDate}
                        onChange={(e) => {
                          const newExpiry = e.target.value;
                          setBidSecExpiryDate(newExpiry);
                          if (bidSecIssueDate && newExpiry) {
                            const diff = getDaysBetweenDateStrs(bidSecIssueDate, newExpiry);
                            if (diff !== null) setBidSecValidity(String(Math.max(0, diff)));
                          }
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Validity (Days) *</label>
                      <Input
                        type="number"
                        value={bidSecValidity}
                        onChange={(e) => {
                          const newVal = e.target.value;
                          setBidSecValidity(newVal);
                          const days = parseInt(newVal, 10);
                          if (bidSecIssueDate && days > 0) {
                            setBidSecExpiryDate(addDaysToDateStr(bidSecIssueDate, days));
                          }
                        }}
                        placeholder={minSecDays != null ? String(minSecDays) : 'e.g. 90'}
                      />
                      {belowMinSecDays && (
                        <div style={{ marginTop: 4, fontSize: 11.5, fontWeight: 600, color: '#b45309' }}>
                          ⚠ Warning: Minimum validity is {minSecDays} days (entered: {parseInt(bidSecValidity, 10)} days).
                        </div>
                      )}
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Bond / Ref #</label>
                      <Input value={bidSecBondNumber} onChange={(e) => setBidSecBondNumber(e.target.value)} placeholder="Reference #" />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Issuer</label>
                      <Input value={bidSecIssuer} onChange={(e) => setBidSecIssuer(e.target.value)} placeholder="Bank / Insurer" />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Security Document</label>
                      <label
                        style={{
                          height: 44,
                          display: 'inline-flex',
                          width: '100%',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          padding: '0 10px',
                          borderRadius: 12,
                          border: '1.5px dashed #d97706',
                          background: '#fff',
                          color: '#92400e',
                          fontSize: 12.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                          overflow: 'hidden',
                        }}
                      >
                        <Upload size={14} style={{ flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {bidSecFile ? bidSecFile.name : 'Upload Document'}
                        </span>
                        <input type="file" style={{ display: 'none' }} onChange={(e) => setBidSecFile(e.target.files?.[0] || null)} />
                      </label>
                    </div>
                  </div>
                </div>
                );
              })()}

              {/* Bid Bond Section (when required by RFQ) */}
              {rfq.bidBondRequired && (() => {
                const rawMinBondVal = rfq.bidBondMinValue ?? null;
                const minBondDays = rfq.bidBondMinValidity ?? null;
                const bondCurr = quoteCurrency || rfq.currency || companyDefaultCurrency || 'KES';
                const rfqBondCurr = rfq.bidBondMinCurrency || rfq.bidBondCurrency || rfq.currency || companyDefaultCurrency || 'KES';
                const minBondVal =
                  rawMinBondVal != null && rfqBondCurr !== bondCurr
                    ? Number(convert(Number(rawMinBondVal), rfqBondCurr, bondCurr).toFixed(2))
                    : rawMinBondVal != null
                    ? Number(rawMinBondVal)
                    : null;
                const belowMinBondVal = minBondVal != null && bidBondAmount !== '' && parseFloat(bidBondAmount) < minBondVal;
                const belowMinBondDays = minBondDays != null && bidBondValidity !== '' && parseInt(bidBondValidity, 10) < Number(minBondDays);
                return (
                <div style={{ padding: 14, borderRadius: 10, border: '1px solid #cbd5e1', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 13.5, color: '#0f172a' }}>Bid Bond Details</strong>
                    {(minBondVal != null || minBondDays != null) && (
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: '#334155', background: '#e2e8f0', padding: '3px 8px', borderRadius: 6 }}>
                        {minBondVal != null ? `Min. Amount: ${minBondVal} ${bondCurr}` : ''}
                        {minBondVal != null && minBondDays != null ? ' · ' : ''}
                        {minBondDays != null ? `Min. Validity: ${minBondDays} days` : ''}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Bond Number</label>
                      <Input value={bidBondNumber} onChange={(e) => setBidBondNumber(e.target.value)} placeholder="Bond #" />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Issuer</label>
                      <Input value={bidBondIssuer} onChange={(e) => setBidBondIssuer(e.target.value)} placeholder="Bank / Insurer" />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Bond Amount ({bondCurr})</label>
                      <Input type="number" step="any" value={bidBondAmount} onChange={(e) => setBidBondAmount(e.target.value)} placeholder={minBondVal != null ? String(minBondVal) : 'Amount'} />
                      {belowMinBondVal && (
                        <div style={{ marginTop: 4, fontSize: 11.5, fontWeight: 600, color: '#b45309' }}>
                          ⚠ Warning: Minimum bid bond amount is {minBondVal} {bondCurr}. Your value ({parseFloat(bidBondAmount)}) must not be less than company requirement.
                        </div>
                      )}
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Issue Date *</label>
                      <Input
                        type="date"
                        value={bidBondIssueDate}
                        onChange={(e) => {
                          const newIssue = e.target.value;
                          setBidBondIssueDate(newIssue);
                          const days = parseInt(bidBondValidity, 10) || (minBondDays ? Number(minBondDays) : 0);
                          if (newIssue && days > 0) {
                            setBidBondExpiryDate(addDaysToDateStr(newIssue, days));
                            if (!bidBondValidity) setBidBondValidity(String(days));
                          } else if (!newIssue) {
                            setBidBondExpiryDate('');
                          }
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Expiry Date *</label>
                      <Input
                        type="date"
                        min={bidBondIssueDate ? addDaysToDateStr(bidBondIssueDate, 1) : undefined}
                        value={bidBondExpiryDate}
                        onChange={(e) => {
                          const newExpiry = e.target.value;
                          setBidBondExpiryDate(newExpiry);
                          if (bidBondIssueDate && newExpiry) {
                            const diff = getDaysBetweenDateStrs(bidBondIssueDate, newExpiry);
                            if (diff !== null) setBidBondValidity(String(Math.max(0, diff)));
                          }
                        }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Validity (Days) *</label>
                      <Input
                        type="number"
                        value={bidBondValidity}
                        onChange={(e) => {
                          const newVal = e.target.value;
                          setBidBondValidity(newVal);
                          const days = parseInt(newVal, 10);
                          if (bidBondIssueDate && days > 0) {
                            setBidBondExpiryDate(addDaysToDateStr(bidBondIssueDate, days));
                          }
                        }}
                        placeholder={minBondDays != null ? String(minBondDays) : 'e.g. 90'}
                      />
                      {belowMinBondDays && (
                        <div style={{ marginTop: 4, fontSize: 11.5, fontWeight: 600, color: '#b45309' }}>
                          ⚠ Warning: Minimum validity is {minBondDays} days (entered: {parseInt(bidBondValidity, 10)} days).
                        </div>
                      )}
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>Bond Document</label>
                      <label
                        style={{
                          height: 44,
                          display: 'inline-flex',
                          width: '100%',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          padding: '0 10px',
                          borderRadius: 12,
                          border: '1.5px dashed #94a3b8',
                          background: '#fff',
                          color: '#334155',
                          fontSize: 12.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                          overflow: 'hidden',
                        }}
                      >
                        <Upload size={14} style={{ flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {bidBondFile ? bidBondFile.name : 'Upload Document'}
                        </span>
                        <input type="file" style={{ display: 'none' }} onChange={(e) => setBidBondFile(e.target.files?.[0] || null)} />
                      </label>
                    </div>
                  </div>
                </div>
                );
              })()}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, paddingTop: 12, borderTop: '1px solid #e2e8f0' }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
                  Total Quote: {quoteCurrency}{' '}
                  {totalPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <Button type="submit" disabled={submitting} style={{ background: brandColor }}>
                  <Send size={14} /> {submitting ? 'Submitting Tender...' : 'Submit Tender Quotation'}
                </Button>
              </div>
            </div>
          )}
        </form>
      </div>

      <PrintTenderTemplateModal
        open={Boolean(printData)}
        onClose={() => setPrintData(null)}
        data={printData}
      />
    </div>
  );
}
