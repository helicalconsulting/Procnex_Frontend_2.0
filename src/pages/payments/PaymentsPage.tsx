import ColumnSettingsButton from '../../components/shared/ColumnSettingsButton';
import React, { useCallback, useMemo, useState, useEffect, useRef, type KeyboardEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Ban,
  Banknote,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  FileText,
  MessageSquare,
  Paperclip,
  Pencil,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ThumbsUp,
  X,
  XCircle,
  Filter,
} from 'lucide-react';
import { useCurrency } from '../../components/shared/CurrencyMaster';
import { MessageStrip } from '../../components/shared/MessageStrip';
import { TableSkeleton } from '../../components/shared/Skeleton';
import ColumnCustomizer from '../../components/shared/ColumnCustomizer';
import type { ColumnDef } from '../../hooks/columnPreferences';
import BankPaymentVoucherModal from '../../components/payments/BankPaymentVoucherModal';
import InvoiceDocumentViewerModal, { type DocumentAttachment } from '../../components/invoices/InvoiceDocumentViewerModal';
import { isRoleMatching } from '../../utils/roleMatcher';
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
import { useServiceData } from '../../hooks/useServiceData';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { cn } from '../../lib/utils';
import { localDataService, type Payment as ServicePayment } from '../../services/localDataService';
import { approvalService } from '../../services/approvalService';
import { procurementService } from '../../services/procurementService';
import { vendorService } from '../../services/vendorService';
import { useAuth } from '../../context/AuthContext';
import { sseClient } from '../../services/sseClient';
import { DigitalSignatureApprovalModal } from '../../components/shared/DigitalSignatureApprovalModal';
import ActionSuccessModal, { type ActionSuccessModalData } from '../../components/shared/ActionSuccessModal';
import { signatureService } from '../../services/signatureService';
import { apiRequest, invalidateApiCache } from '../../api/client';
import '../../components/shared/ColumnCustomizer.css';

type PaymentStatus = 'DRAFT' | 'COMPLETED' | 'PENDING' | 'PROCESSING' | 'FAILED' | 'CONFIRMED' | 'CANCELLED' | 'RETRIED' | 'RETURNED' | 'RE_REVIEW';
type PaymentMethod = 'NEFT' | 'RTGS' | 'IMPS' | 'Cheque' | 'UPI';
type ActionType = 'confirm' | 'cancel' | 'retry' | 'return';
type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';

interface Payment {
  id: number;
  approvalId?: string;
  paymentNumber: string;
  invoiceRef: string;
  vendorName: string;
  vendorInitials: string;
  amount: number;
  method: PaymentMethod;
  date: string;
  status: PaymentStatus;
  approvedBy: string;
  remarks: string;
  comments?: string;
  currentLevel?: number;
  totalLevels?: number;
  requiredRole?: string;
  canAct?: boolean;
  hasApprovedPriorLevel?: boolean;
  attachments?: DocumentAttachment[];
  items?: any[];
  invoices?: any[];
  poNumbers?: string[];
  grnNumbers?: string[];
}

const STATUS_CONFIG: Record<PaymentStatus, { label: string; tone: Tone; icon: typeof Clock }> = {
  DRAFT: { label: 'Draft', tone: 'neutral', icon: Clock },
  COMPLETED: { label: 'Approved', tone: 'success', icon: CheckCircle2 },
  PENDING: { label: 'Pending', tone: 'warning', icon: Clock },
  PROCESSING: { label: 'Processing', tone: 'info', icon: RefreshCw },
  FAILED: { label: 'Failed', tone: 'danger', icon: XCircle },
  CONFIRMED: { label: 'Approved', tone: 'success', icon: CheckCircle2 },
  CANCELLED: { label: 'Cancelled', tone: 'danger', icon: X },
  RETRIED: { label: 'Retried', tone: 'neutral', icon: RotateCcw },
  RETURNED: { label: 'Returned', tone: 'warning', icon: RotateCcw },
  RE_REVIEW: { label: 'Returned (Re-Review)', tone: 'warning', icon: RotateCcw },
};

const ACTIONABLE: PaymentStatus[] = ['PENDING', 'PROCESSING', 'RETURNED', 'RE_REVIEW'];



function resolvePaymentAttachments(paymentId?: string, invoiceRef?: string, rawAttachments?: any[]): DocumentAttachment[] {
  let list: DocumentAttachment[] = [];
  if (Array.isArray(rawAttachments) && rawAttachments.length > 0) {
    list = [...rawAttachments];
  } else if (typeof rawAttachments === 'string') {
    try {
      const parsed = JSON.parse(rawAttachments);
      if (Array.isArray(parsed)) list = [...parsed];
    } catch {}
  }

  if (list.length === 0) {
    const keys = [
      paymentId ? `payment_attachments_${paymentId}` : null,
      invoiceRef ? `invoice_attachments_${invoiceRef}` : null,
      invoiceRef ? `invoice_attachments_${invoiceRef.split('|')[0]?.trim()}` : null,
    ].filter(Boolean) as string[];
    for (const k of keys) {
      try {
        const saved = localStorage.getItem(k);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            list = parsed;
            break;
          }
        }
      } catch {}
    }
  }
  return list;
}

function cleanRemarks(text?: string): string {
  if (!text) return '';
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const bankLines = lines.filter((l) => l.startsWith('Bank:'));
  const otherLines = lines.filter((l) => !l.startsWith('Bank:'));
  const result: string[] = [];
  if (bankLines.length > 0) {
    bankLines.sort((a, b) => b.length - a.length);
    result.push(bankLines[0]);
  }
  for (const line of otherLines) {
    if (!result.includes(line)) result.push(line);
  }
  return result.join('\n');
}

function mapPayment(payment: ServicePayment): Payment {
  const statusMap: Record<string, PaymentStatus> = {
    DRAFT: 'DRAFT',
    COMPLETED: 'COMPLETED',
    SCHEDULED: 'PENDING',
    PENDING: 'PENDING',
    PENDING_APPROVAL: 'PENDING',
    APPROVED: 'CONFIRMED',
    PROCESSING: 'PROCESSING',
    FAILED: 'FAILED',
    CANCELLED: 'CANCELLED',
    RETURNED: 'RETURNED',
    RE_REVIEW: 'RE_REVIEW',
  };
  const atts = resolvePaymentAttachments(payment.paymentId, payment.invoiceRef, payment.attachments || (payment as any).attachments);
  const rawStatus = String(payment.status || '').toUpperCase();
  const resolvedStatus: PaymentStatus =
    statusMap[rawStatus] || (rawStatus === 'DRAFT' ? 'DRAFT' : rawStatus === 'RETURNED' ? 'RETURNED' : 'PENDING');

  let resolvedAmount = Number(payment.amount || 0);
  if (Array.isArray(payment.invoices) && payment.invoices.length > 0) {
    const invTotal = payment.invoices.reduce((sum: number, inv: any) => sum + (Number(inv.amount) || 0), 0);
    if (invTotal > 0) {
      const tds = Number(payment.tdsAmount || 0);
      const expectedNet = Number(Math.max(0, invTotal - tds).toFixed(2));
      if (resolvedAmount > invTotal || resolvedAmount <= 0) {
        resolvedAmount = expectedNet;
      }
    }
  }

  return {
    id: payment.id,
    paymentNumber: payment.paymentId,
    invoiceRef: payment.invoiceRef,
    vendorName: payment.vendor,
    vendorInitials: payment.vendor.split(' ').map((word) => word[0]).join('').slice(0, 2).toUpperCase(),
    amount: resolvedAmount,
    method: (payment.method as PaymentMethod) || 'NEFT',
    date: payment.paidAt,
    status: resolvedStatus,
    approvedBy: payment.approvedBy || '—',
    remarks: cleanRemarks(payment.remarks || ''),
    attachments: atts.length > 0 ? atts : undefined,
    items: payment.items,
    invoices: payment.invoices,
    invoiceIds: payment.invoiceIds,
    poNumbers: (payment as any).poNumbers,
    grnNumbers: (payment as any).grnNumbers,
    grossAmount: payment.grossAmount,
    tdsAmount: payment.tdsAmount,
    branchId: (payment as any).branchId,
    branchCode: (payment as any).branchCode,
    branchName: (payment as any).branchName,
    branch: (payment as any).branch,
  } as Payment;
}

function StatusBadge({
  status,
  currentLevel,
  hasApprovedPriorLevel,
  canAct,
}: {
  status: PaymentStatus;
  currentLevel?: number;
  hasApprovedPriorLevel?: boolean;
  canAct?: boolean;
}) {
  if (status === 'RETURNED' || status === 'RE_REVIEW') {
    if (canAct) {
      return (
        <Badge tone="warning">
          <RotateCcw className="size-3" />
          Returned (Re-Review)
        </Badge>
      );
    }
    return (
      <Badge tone="warning">
        <RotateCcw className="size-3" />
        Returned
      </Badge>
    );
  }
  if (status === 'PENDING') {
    if (canAct) {
      return (
        <Badge tone="warning">
          <Clock className="size-3" />
          Pending
        </Badge>
      );
    }
    if (hasApprovedPriorLevel) {
      return (
        <Badge tone="success">
          <CheckCircle2 className="size-3" />
          Approved
        </Badge>
      );
    }
    if (canAct === false) {
      return (
        <Badge tone="neutral" className="bg-muted text-muted-foreground border border-border/60">
          <Clock className="size-3" />
          Pending L{currentLevel || 1}
        </Badge>
      );
    }
    return (
      <Badge tone="warning">
        <Clock className="size-3" />
        Pending
      </Badge>
    );
  }
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.PENDING;
  const Icon = config.icon;
  return (
    <Badge tone={config.tone}>
      <Icon className={cn('size-3', status === 'PROCESSING' && 'animate-spin')} />
      {config.label}
    </Badge>
  );
}

const ALL_COLUMNS: ColumnDef[] = [
  { key: 'paymentNumber', label: 'Payment #', defaultVisible: true, required: true },
  { key: 'vendorName', label: 'Vendor', defaultVisible: true, required: true },
  { key: 'invoiceRef', label: 'Invoice Ref', defaultVisible: true },
  { key: 'amount', label: 'Amount', defaultVisible: true },
  { key: 'method', label: 'Method', defaultVisible: true },
  { key: 'date', label: 'Date', defaultVisible: true },
  { key: 'status', label: 'Status', defaultVisible: true },
];

export default function PaymentsPage() {
  const { user, roles: authRoles, hasPermission } = useAuth();
  const isAdmin = useMemo(() => {
    if (!authRoles || authRoles.length === 0) return false;
    return authRoles.some((r) => r === 'Super Admin' || r === 'Administrator' || r.toLowerCase().includes('admin'));
  }, [authRoles]);

  const [configuredPaymentLevels, setConfiguredPaymentLevels] = useState<any[]>([]);

  const canApprovePayment =
    isAdmin ||
    hasPermission('Payments', 'canApprove') ||
    hasPermission('Payments', 'canCreate') ||
    hasPermission('Accounts Payable', 'canApprove') ||
    configuredPaymentLevels.some((l) => isRoleMatching(l.requiredRole, authRoles)) ||
    authRoles.some((r) => isRoleMatching(r, ['Purchase Manager', 'Purchase Clerk', 'Analyst', 'Developer', 'Finance Head', 'CFO']));

  const [paymentsList, setPaymentsList] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isInitialLoadRef = useRef(true);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchPaymentsData = useCallback(async (options?: { silent?: boolean; force?: boolean }) => {
    try {
      if (!options?.silent && isInitialLoadRef.current) {
        setLoading(true);
      }
      setError(null);
      invalidateApiCache('/approvals');
      invalidateApiCache('/payments');

      const [rawPayments, approvalRowsPay, allLevelsRes] = await Promise.all([
        localDataService.getPayments({ force: true }).catch(() => []),
        approvalService.listTable({ module: 'Payments' }).catch(() => [] as any[]),
        approvalService.getLevels().catch(() => [] as any[]),
      ]);

      const paymentLevels = (allLevelsRes || [])
        .filter((l: any) => {
          const mod = String(l.module || '').toLowerCase().replace(/[\s_-]+/g, '');
          return mod === 'payments' || mod === 'payment' || mod === 'paymentvoucher';
        })
        .sort((a: any, b: any) => (a.levelNumber || 0) - (b.levelNumber || 0));

      setConfiguredPaymentLevels(paymentLevels);
      const dynamicDefaultTotalLevels = paymentLevels.length > 0 ? paymentLevels.length : 1;
      const dynamicL1Role = paymentLevels[0]?.requiredRole || 'Purchase Manager';

      const approvalRows = approvalRowsPay;
      const normalize = (str?: string | number) =>
        String(str || '')
          .toLowerCase()
          .replace(/[\s_-]+/g, '');

      const approvalGroups = new Map<string, any[]>();
      approvalRows.forEach((a) => {
        const rawKeys = [
          String(a.referenceId || ''),
          String(a.referenceNumber || ''),
          String(a.id || ''),
        ].filter(Boolean);

        rawKeys.forEach((key) => {
          if (!approvalGroups.has(key)) approvalGroups.set(key, []);
          if (!approvalGroups.get(key)!.includes(a)) {
            approvalGroups.get(key)!.push(a);
          }
          const norm = normalize(key);
          if (norm && norm !== key) {
            if (!approvalGroups.has(norm)) approvalGroups.set(norm, []);
            if (!approvalGroups.get(norm)!.includes(a)) {
              approvalGroups.get(norm)!.push(a);
            }
          }
        });
      });

      const mapped = rawPayments.map((p) => {
        const base = mapPayment(p);
        if (base.status === 'DRAFT') {
          return {
            ...base,
            status: 'DRAFT' as PaymentStatus,
            currentLevel: 1,
            totalLevels: dynamicDefaultTotalLevels,
            requiredRole: dynamicL1Role,
            canAct: false,
            hasApprovedPriorLevel: false,
          };
        }

        const pIdNorm = normalize(p.id);
        const payIdNorm = normalize(p.paymentId);
        const pNumNorm = normalize((p as any).paymentNumber);

        let rows =
          approvalGroups.get(String(p.id)) ||
          (pIdNorm ? approvalGroups.get(pIdNorm) : undefined) ||
          approvalGroups.get(p.paymentId) ||
          (payIdNorm ? approvalGroups.get(payIdNorm) : undefined) ||
          ((p as any).paymentNumber ? approvalGroups.get((p as any).paymentNumber) : undefined) ||
          (pNumNorm ? approvalGroups.get(pNumNorm) : undefined) ||
          [];

        if (rows.length === 0) {
          const matchByTitle = approvalRows.find((a) => {
            const aNum = normalize(a.referenceNumber);
            const aRef = normalize(a.referenceId);
            const aTitle = normalize(a.title);

            return (
              (payIdNorm && (aNum === payIdNorm || aRef === payIdNorm || (aTitle && aTitle.includes(payIdNorm)))) ||
              (pNumNorm && (aNum === pNumNorm || aRef === pNumNorm || (aTitle && aTitle.includes(pNumNorm)))) ||
              (pIdNorm && (aNum === pIdNorm || aRef === pIdNorm))
            );
          });
          if (matchByTitle) {
            rows = [matchByTitle];
          }
        }

        const pendingRow = rows.find(
          (r) =>
            r.status === 'PENDING' ||
            (r as any).workflowStatus === 'PENDING' ||
            ((r.status === 'RETURNED' || (r as any).isReturned) && r.canAct)
        );
        const rejectedRow = rows.find((r) => r.status === 'REJECTED');
        const returnedRow = rows.find((r) => r.status === 'RETURNED');
        const activeApp = pendingRow || rejectedRow || returnedRow || rows[rows.length - 1];

        const currentLevel = (pendingRow ? (pendingRow.currentLevel || pendingRow.level?.levelNumber) : activeApp?.currentLevel || activeApp?.level?.levelNumber) || 1;
        const calculatedMax = rows.length > 0 ? Math.max(...rows.map((r: any) => Number(r.currentLevel || r.levelNumber || r.level?.levelNumber || 1))) : 1;
        const totalLevels = activeApp?.totalLevels || (calculatedMax > 1 ? calculatedMax : (configuredPaymentLevels.length > 0 ? configuredPaymentLevels.length : 2));
        const configuredLevelRole = configuredPaymentLevels.find((l) => l.levelNumber === currentLevel)?.requiredRole;
        const rawRole = pendingRow ? pendingRow.requiredRole : activeApp?.requiredRole;
        const reqRole =
          rawRole && rawRole !== 'Approver'
            ? rawRole
            : (activeApp?.level as any)?.requiredRole || configuredLevelRole || (currentLevel === 1 ? 'Purchase Manager' : 'Purchase Clerk');
        const allApproved = rows.length > 0 && rows.every((r) => r.status === 'APPROVED');

        // Check if current user has already approved an earlier level than currentLevel
        const hasApprovedPriorLevel =
          allApproved ||
          rows.some((r) => {
            if (r.status !== 'APPROVED') return false;
            const rLevel = Number(r.currentLevel || r.levelNumber || r.level?.levelNumber) || 1;
            if (rLevel >= currentLevel) return false;
            return (
              (user?.id && r.approverId && String(r.approverId) === String(user.id)) ||
              ((user as any)?._id && r.approverId && String(r.approverId) === String((user as any)._id)) ||
              (user?.name && r.approverName && r.approverName.toLowerCase() === user.name.toLowerCase()) ||
              (user?.email && (r as any).approverEmail && (r as any).approverEmail.toLowerCase() === user.email.toLowerCase()) ||
              isRoleMatching(r.requiredRole, authRoles)
            );
          });

        const isUserMatchingPendingStep = pendingRow
          ? Boolean(
              !hasApprovedPriorLevel &&
              (
                isRoleMatching(reqRole, authRoles) ||
                (user?.id && pendingRow.approverId && String(pendingRow.approverId) === String(user.id)) ||
                ((user as any)?._id && pendingRow.approverId && String(pendingRow.approverId) === String((user as any)._id)) ||
                (user?.name && pendingRow.approverName && pendingRow.approverName.toLowerCase() === user.name.toLowerCase()) ||
                (user?.email && (pendingRow as any).approverEmail && (pendingRow as any).approverEmail.toLowerCase() === user.email.toLowerCase()) ||
                (!reqRole && isAdmin)
              )
            )
          : false;

        const userReturnedRecord = rows.find(
          (r) =>
            r.status === 'RETURNED' &&
            (
              isRoleMatching(r.requiredRole, authRoles) ||
              (user?.id && r.approverId && String(r.approverId) === String(user.id)) ||
              (user?.name && r.approverName && r.approverName.toLowerCase() === user.name.toLowerCase())
            )
        );
        const returnedLevel = Number(userReturnedRecord?.currentLevel || userReturnedRecord?.levelNumber || (userReturnedRecord as any)?.level?.levelNumber) || 0;
        const returnedByMe = Boolean(userReturnedRecord && !isUserMatchingPendingStep && currentLevel <= returnedLevel);

        const canAct =
          !allApproved &&
          !hasApprovedPriorLevel &&
          !returnedByMe &&
          Boolean(pendingRow) &&
          isUserMatchingPendingStep;

        if (activeApp) {
          let status: PaymentStatus;
          if (rejectedRow) {
            status = 'CANCELLED';
          } else if (allApproved || (rows.length > 0 && (base.status === 'COMPLETED' || base.status === 'CONFIRMED' || base.status === 'APPROVED'))) {
            status = 'CONFIRMED';
          } else if (pendingRow || activeApp.status === 'PENDING') {
            if (isUserMatchingPendingStep) {
              status = returnedRow ? 'RETURNED' : 'PENDING';
            } else if (returnedByMe) {
              status = 'RETURNED';
            } else if (hasApprovedPriorLevel) {
              status = 'CONFIRMED';
            } else {
              status = 'PENDING';
            }
          } else if (activeApp.status === 'APPROVED' && allApproved) {
            status = 'CONFIRMED';
          } else if (returnedRow || returnedByMe) {
            status = 'RETURNED';
          } else {
            status = base.status;
          }

          return {
            ...base,
            approvalId: pendingRow ? pendingRow.id : activeApp.id,
            status: status as PaymentStatus,
            currentLevel: (status === 'CONFIRMED' && allApproved) ? totalLevels : currentLevel,
            totalLevels,
            requiredRole: (status === 'CONFIRMED' && allApproved) ? '' : reqRole,
            canAct: (status === 'CONFIRMED' || returnedByMe) ? false : canAct,
            hasApprovedPriorLevel,
          };
        }

        const isL1User = dynamicL1Role
          ? isRoleMatching(dynamicL1Role, authRoles)
          : (paymentLevels.length === 0 && isAdmin);
        const canActFallback = base.status === 'PENDING' && isL1User;

        return {
          ...base,
          currentLevel: 1,
          totalLevels: dynamicDefaultTotalLevels,
          requiredRole: dynamicL1Role,
          canAct: canActFallback,
          hasApprovedPriorLevel: false,
        };
      });

      const seenP = new Set<string>();
      const dedupedMapped = mapped.filter((p) => {
        const k = String(p.paymentNumber || p.id || '').trim().toLowerCase();
        if (!k || seenP.has(k)) return false;
        seenP.add(k);
        return true;
      });

      setPaymentsList(dedupedMapped);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payments');
    } finally {
      setLoading(false);
      isInitialLoadRef.current = false;
    }
  }, [authRoles, canApprovePayment, isAdmin]);

  const debouncedRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      fetchPaymentsData({ silent: true });
    }, 300);
  }, [fetchPaymentsData]);

  useEffect(() => {
    fetchPaymentsData({ force: true });
    window.addEventListener('heliflow:approval-updated', debouncedRefresh);
    window.addEventListener('heliflow:payment-updated', debouncedRefresh);

    const unsubLevel = sseClient.on('approval_level_complete', debouncedRefresh);
    const unsubChain = sseClient.on('approval_chain_complete', debouncedRefresh);
    const unsubUpdated = sseClient.on('approval_updated', debouncedRefresh);
    const unsubReq = sseClient.on('approval_required', debouncedRefresh);
    const unsubInit = sseClient.on('approval_initiated', debouncedRefresh);
    const unsubForwarded = sseClient.on('approval_auto_forwarded', debouncedRefresh);
    const unsubNotif = sseClient.on('notification', debouncedRefresh);
    const unsubPayCreated = sseClient.on('PAYMENT_CREATED', debouncedRefresh);
    const unsubPayUpdated = sseClient.on('PAYMENT_UPDATED', debouncedRefresh);
    const unsubPayStatus = sseClient.on('PAYMENT_STATUS_CHANGED', debouncedRefresh);
    const unsubPayResub = sseClient.on('PAYMENT_RESUBMITTED', debouncedRefresh);
    const unsubPayDel = sseClient.on('PAYMENT_DELETED', debouncedRefresh);
    const unsubAny = sseClient.onAny((data: any) => {
      const mod = String(data?.module || data?.entityType || '').toLowerCase();
      const type = String(data?.type || '').toLowerCase();
      if (
        mod.includes('payment') ||
        mod.includes('approval') ||
        type.includes('payment') ||
        type.includes('approval') ||
        Boolean(data?.paymentNumber)
      ) {
        debouncedRefresh();
      }
    });

    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      window.removeEventListener('heliflow:approval-updated', debouncedRefresh);
      window.removeEventListener('heliflow:payment-updated', debouncedRefresh);
      unsubLevel();
      unsubChain();
      unsubUpdated();
      unsubReq();
      unsubInit();
      unsubForwarded();
      unsubNotif();
      unsubPayCreated();
      unsubPayUpdated();
      unsubPayStatus();
      unsubPayResub();
      unsubPayDel();
      unsubAny();
    };
  }, [fetchPaymentsData, debouncedRefresh]);

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState<string>(() => searchParams.get('search') || searchParams.get('q') || '');

  useEffect(() => {
    const q = searchParams.get('search') || searchParams.get('q');
    if (q !== null && q !== undefined) {
      setSearch(q);
    }
  }, [searchParams]);

  const [pendingActions, setPendingActions] = useState<Record<number, Payment>>({});
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | 'ALL'>(() => {
    const s = searchParams.get('status')?.toUpperCase();
    if (s && ['DRAFT', 'COMPLETED', 'PENDING', 'PROCESSING', 'FAILED', 'CONFIRMED', 'CANCELLED', 'RETRIED', 'RETURNED', 'RE_REVIEW'].includes(s)) {
      return s as PaymentStatus;
    }
    return 'ALL';
  });

  useEffect(() => {
    const s = searchParams.get('status')?.toUpperCase();
    if (s && ['DRAFT', 'COMPLETED', 'PENDING', 'PROCESSING', 'FAILED', 'CONFIRMED', 'CANCELLED', 'RETRIED', 'RETURNED', 'RE_REVIEW'].includes(s)) {
      setStatusFilter(s as PaymentStatus);
    } else if (s === 'ALL') {
      setStatusFilter('ALL');
    }
  }, [searchParams]);
  const [actionModal, setActionModal] = useState<{ payment: Payment; action: ActionType } | null>(null);
  const [actionComment, setActionComment] = useState('');
  const [actionReturnTarget, setActionReturnTarget] = useState<string>('ORIGINATOR');
  const [detailPayment, setDetailPayment] = useState<Payment | null>(null);
  const [selectedPrintVoucher, setSelectedPrintVoucher] = useState<Payment | null>(null);
  const [voucherApprovers, setVoucherApprovers] = useState<any[] | null>(null);
  const [vendorBankDetails, setVendorBankDetails] = useState<{ bankName?: string; accountNumber?: string; ifscCode?: string } | null>(null);
  const [chainModal, setChainModal] = useState<{ module: string; referenceId: string } | null>(null);
  const [actionSuccessData, setActionSuccessData] = useState<ActionSuccessModalData | null>(null);
  const [viewerOpen, setViewerOpen] = useState<boolean>(false);
  const [viewerAttachments, setViewerAttachments] = useState<DocumentAttachment[]>([]);
  const [viewerIndex, setViewerIndex] = useState<number>(0);
  const [viewerDocContext, setViewerDocContext] = useState<any>(null);

  const { formatAmount, companyDefaultCurrency } = useCurrency();

  useBodyScrollLock(!!(actionModal || detailPayment || selectedPrintVoucher || chainModal || viewerOpen));

  useEffect(() => {
    if (!selectedPrintVoucher) {
      setVoucherApprovers(null);
      setVendorBankDetails(null);
      return;
    }
    let isMounted = true;
    vendorService.listTyped().then((vendors) => {
      if (!isMounted) return;
      const matched = vendors.find((v) => v.name.toLowerCase() === selectedPrintVoucher.vendorName.toLowerCase());
      if (matched && (matched.bankName || matched.bankAccountNumber)) {
        setVendorBankDetails({
          bankName: matched.bankName || undefined,
          accountNumber: matched.bankAccountNumber || undefined,
          ifscCode: matched.bankIfscCode || undefined,
        });
      } else {
        setVendorBankDetails(null);
      }
    }).catch(() => {
      if (isMounted) setVendorBankDetails(null);
    });
    const fetchApprovalChain = async () => {
      try {
        const pNo = selectedPrintVoucher.paymentNumber;
        const invRef = selectedPrintVoucher.invoiceRef;

        const [resPay, resAP, docSigsPayP, docSigsPayInv, docSigsAPP, docSigsAPInv, savedSigs] = await Promise.all([
          approvalService.getChain('Payments', pNo).catch(() => null),
          approvalService.getChain('AccountsPayable', invRef || pNo).catch(() => null),
          signatureService.getDocumentSignatures('Payments', pNo).catch(() => []),
          invRef ? signatureService.getDocumentSignatures('Payments', invRef).catch(() => []) : Promise.resolve([]),
          signatureService.getDocumentSignatures('AccountsPayable', pNo).catch(() => []),
          invRef ? signatureService.getDocumentSignatures('AccountsPayable', invRef).catch(() => []) : Promise.resolve([]),
          signatureService.list().catch(() => []),
        ]);
        if (!isMounted) return;

        const allRawDocSigs = [...docSigsPayP, ...docSigsPayInv, ...docSigsAPP, ...docSigsAPInv];
        
        // Deduplicate signatures by unique signer ID so each user only has one canonical signature
        const signerMap = new Map<string, any>();
        for (const s of allRawDocSigs) {
          const signerKey = s.signedById || s.signatureId || s.id || (s.signature?.dataUrl || s.dataUrl);
          if (!signerKey) continue;
          if (!signerMap.has(signerKey) || (!signerMap.get(signerKey).dataUrl && (s.dataUrl || s.signature?.dataUrl))) {
            signerMap.set(signerKey, s);
          }
        }
        const uniqueDocSigs = Array.from(signerMap.values()).sort((a: any, b: any) => {
          const levA = Number(a.levelNumber) || 0;
          const levB = Number(b.levelNumber) || 0;
          if (levA && levB) return levA - levB;
          const timeA = a.signedAt ? new Date(a.signedAt).getTime() : 0;
          const timeB = b.signedAt ? new Date(b.signedAt).getTime() : 0;
          return timeA - timeB;
        });

        const res = resPay?.levels?.length ? resPay : resAP?.levels?.length ? resAP : (resPay || resAP);
        const rawLevels = res?.levels && res.levels.length > 0 ? res.levels : [];

        // Deduplicate levels strictly by levelNumber so we only have Level 1, Level 2, etc.
        const seenLevelNums = new Set<number>();
        const uniqueLevels = rawLevels.filter((item: any) => {
          const num = Number(item.levelNumber) || 0;
          if (num && seenLevelNums.has(num)) return false;
          if (num) seenLevelNums.add(num);
          return true;
        });

        const defaultSigUrl = savedSigs.find((s) => s.isDefault)?.dataUrl || savedSigs[0]?.dataUrl;
        const currentLvl = selectedPrintVoucher.currentLevel || 1;
        const isVoucherConfirmed = ['CONFIRMED', 'COMPLETED', 'APPROVED'].includes(selectedPrintVoucher.status);

        const getSigForLevel = (lvlNum: number, approverId?: string | null, approverName?: string | null) => {
          // 1. Direct match by approverId
          if (approverId) {
            const byId = uniqueDocSigs.find((d: any) => d.signedById && String(d.signedById) === String(approverId));
            if (byId) return byId.dataUrl || byId.signature?.dataUrl;
          }
          // 2. Match by explicit levelNumber
          const byLevel = uniqueDocSigs.find((d: any) => Number(d.levelNumber || d.level) === Number(lvlNum));
          if (byLevel) return byLevel.dataUrl || byLevel.signature?.dataUrl;

          // 3. Match by approverName
          if (approverName && approverName !== '—' && !approverName.toLowerCase().includes('pending') && !approverName.toLowerCase().includes('authorized')) {
            const cleanName = approverName.toLowerCase().trim();
            const byName = uniqueDocSigs.find((d: any) => {
              const sName = d.signedBy?.fullName || d.signedByName || d.signature?.name;
              return sName && (sName.toLowerCase().trim() === cleanName || sName.toLowerCase().includes(cleanName));
            });
            if (byName) return byName.dataUrl || byName.signature?.dataUrl;
          }

          return undefined;
        };

        if (uniqueLevels && uniqueLevels.length > 0) {
          const mapped = uniqueLevels.map((item: any, idx: number) => {
            const levelNum = Number(item.levelNumber) || idx + 1;
            const roleName = item.requiredRole
              ? item.requiredRole.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())
              : levelNum === 1 ? 'Purchase Manager' : 'Purchase Clerk';
            const isApproved = item.status === 'APPROVED' || item.status === 'AUTO_FORWARDED' || (levelNum === 1 && (currentLvl > 1 || isVoucherConfirmed));
            const name =
              item.approverName ||
              (item.status === 'AUTO_FORWARDED'
                ? 'Auto-Approved (System)'
                : isApproved
                ? (levelNum === 1 && selectedPrintVoucher.approvedBy !== '—'
                  ? selectedPrintVoucher.approvedBy
                  : roleName)
                : 'Pending Approval');
            const comments =
              item.comments ||
              (isApproved
                ? 'Approved & Digitally Signed'
                : item.status === 'AUTO_FORWARDED'
                ? 'Auto-approved by system deadline'
                : `Awaiting Level ${levelNum} Approval`);
            const date = item.actionAt ? new Date(item.actionAt).toISOString().slice(0, 10) : selectedPrintVoucher.date;

            const foundSig = isApproved ? (getSigForLevel(levelNum, item.approverId, name) || item.signatureUrl) : undefined;
            const signatureUrl = isApproved
              ? (foundSig || (levelNum === 1 && uniqueDocSigs.length === 0 ? defaultSigUrl : undefined))
              : undefined;

            return {
              level: `Level ${levelNum}`,
              name,
              role: roleName,
              date,
              status: isApproved ? ('APPROVED' as const) : ('PENDING' as const),
              comments,
              signatureUrl,
              branchId: item.approverBranchId || null,
              branchCode: item.approverBranchCode || null,
              branchName: item.approverBranchName || null,
              branch: item.approverBranch || null,
            };
          });
          setVoucherApprovers(mapped);
        } else {
          const approversToRender = configuredPaymentLevels.length > 0 ? configuredPaymentLevels : [
            { levelNumber: 1, requiredRole: 'Purchase Manager' },
          ];
          const mappedFallback = approversToRender.map((lvl: any, idx: number) => {
            const levelNum = Number(lvl.levelNumber) || idx + 1;
            const isApproved = currentLvl > levelNum || isVoucherConfirmed;
            const sig = getSigForLevel(levelNum, null, isApproved ? selectedPrintVoucher.approvedBy : undefined) ||
              (isApproved && levelNum === 1 && uniqueDocSigs.length === 0 ? defaultSigUrl : undefined);
            const roleName = lvl.requiredRole
              ? lvl.requiredRole.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())
              : `Level ${levelNum} Approver`;

            return {
              level: `Level ${levelNum}`,
              name: isApproved
                ? (levelNum === 1 && selectedPrintVoucher.approvedBy !== '—' ? selectedPrintVoucher.approvedBy : roleName)
                : 'Pending Approval',
              role: roleName,
              date: selectedPrintVoucher.date,
              status: isApproved ? ('APPROVED' as const) : ('PENDING' as const),
              comments: isApproved ? 'Approved & Digitally Signed' : `Awaiting Level ${levelNum} Approval`,
              signatureUrl: isApproved ? sig : undefined,
            };
          });
          setVoucherApprovers(mappedFallback);
        }
      } catch (_err) {
        if (isMounted) setVoucherApprovers(null);
      }
    };

    fetchApprovalChain();
    return () => {
      isMounted = false;
    };
  }, [selectedPrintVoucher]);

  // Column Customizer State
  const defaultOrder = useMemo(() => ALL_COLUMNS.map((c) => c.key), []);
  const defaultVisible = useMemo(() => new Set(ALL_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key)), []);
  const [columnOrder, setColumnOrder] = useState<string[]>(defaultOrder);
  const [visibleKeys, setVisibleKeys] = useState<Set<string>>(defaultVisible);
  const [showColPanel, setShowColPanel] = useState(false);
  const colBtnRef = useRef<HTMLButtonElement>(null);

  const visibleColumns = useMemo(
    () => columnOrder.map((k) => ALL_COLUMNS.find((c) => c.key === k)!).filter((c) => c && visibleKeys.has(c.key)),
    [columnOrder, visibleKeys]
  );

  const payments = useMemo(() => {
    const list = paymentsList.map((payment) => pendingActions[payment.id] ?? payment);
    const seen = new Set<string>();
    return list.filter((p) => {
      // Role-based visibility for sequential multi-level approval:
      // If payment is PENDING:
      // - Admins always see it
      // - Users who can act on it (their turn) see it
      // - Users who have already approved a prior level see it
      // Other approvers (e.g. Approver 2 while Approver 1 hasn't approved yet) MUST NOT see it!
      if (!isAdmin && p.status === 'PENDING') {
        const isActionableForMe = Boolean(p.canAct);
        const didIApprovePrior = Boolean(p.hasApprovedPriorLevel);
        if (!isActionableForMe && !didIApprovePrior) {
          return false;
        }
      }

      const key = (p.invoiceRef && p.invoiceRef !== '—')
        ? `${p.invoiceRef}_${p.amount}`
        : p.paymentNumber;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [paymentsList, pendingActions, isAdmin, canApprovePayment]);

  const summary = useMemo(
    () => ({
      totalPaid: payments
        .filter((payment) => ['COMPLETED', 'CONFIRMED'].includes(payment.status))
        .reduce((sum, payment) => sum + payment.amount, 0),
      pending: payments.filter(
        (payment) => payment.status === 'PENDING'
      ).length,
      completed: payments.filter((payment) => ['COMPLETED', 'CONFIRMED'].includes(payment.status)).length,
      failed: payments.filter((payment) => ['FAILED', 'CANCELLED'].includes(payment.status)).length,
    }),
    [payments]
  );

  const [currentPage, setCurrentPage] = useState(1);
  const perPage = 8;

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return payments.filter((payment) => {
      const matchesStatus =
        statusFilter === 'ALL' ||
        payment.status === statusFilter ||
        (statusFilter === 'COMPLETED' && ['COMPLETED', 'CONFIRMED'].includes(payment.status)) ||
        (statusFilter === 'CONFIRMED' && ['COMPLETED', 'CONFIRMED'].includes(payment.status)) ||
        (statusFilter === 'FAILED' && ['FAILED', 'CANCELLED'].includes(payment.status)) ||
        (statusFilter === 'CANCELLED' && ['FAILED', 'CANCELLED'].includes(payment.status));

      if (!matchesStatus) return false;

      return (
        !query ||
        [payment.paymentNumber, payment.vendorName, payment.invoiceRef].some((field) =>
          (field || '').toLowerCase().includes(query)
        )
      );
    });
  }, [payments, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const amount = (value: number) => formatAmount(value, companyDefaultCurrency);
  const formatDate = (date: string) =>
    date ? new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

  const openAction = useCallback((payment: Payment, action: ActionType) => {
    setActionModal({ payment, action });
    setActionComment('');
    const curLvl = payment.currentLevel || 1;
    if (action === 'return') {
      setActionReturnTarget(curLvl > 1 ? `LEVEL_${curLvl - 1}` : 'ORIGINATOR');
    }
  }, []);

  const handleAction = useCallback(async () => {
    if (!actionModal) return;
    const target = actionModal.payment;
    const act = actionModal.action;
    const comment = actionComment.trim() || undefined;
    const levelNum = target.currentLevel || 1;
    const totalLevels = target.totalLevels || 1;
    const isLastLevel = levelNum >= totalLevels;
    const returnTarget = (target.currentLevel || 1) > 1 ? actionReturnTarget : 'ORIGINATOR';
    const targetLevelMatch = returnTarget.match(/(?:LEVEL|APPROVER)[_\s]*(\d+)/i);
    const targetLevelNum = targetLevelMatch ? parseInt(targetLevelMatch[1], 10) : null;

    const optimisticStatus: PaymentStatus = act === 'confirm'
      ? (!isLastLevel ? 'PENDING' : 'CONFIRMED')
      : act === 'cancel' ? 'CANCELLED' : act === 'return' ? 'RETURNED' : 'RETRIED';

    const updatedPayment: Payment = {
      ...target,
      status: optimisticStatus,
      currentLevel: act === 'return'
        ? (targetLevelNum || 1)
        : (!isLastLevel ? levelNum + 1 : target.currentLevel),
      canAct: false,
      hasApprovedPriorLevel: act === 'confirm',
      comments: comment || target.comments,
    };

    // ⚡ INSTANT 0ms Optimistic UI in paymentsList, pendingActions & Success Modal
    setPaymentsList((prev) =>
      prev.map((p) => (p.id === target.id || (target.paymentNumber && p.paymentNumber === target.paymentNumber) ? updatedPayment : p))
    );
    setPendingActions((current) => ({
      ...current,
      [target.id]: updatedPayment,
    }));
    setActionModal(null);
    setActionComment('');

    setActionSuccessData({
      actionType: act === 'confirm' ? 'approve' : act === 'cancel' ? 'reject' : 'return',
      module: 'Payment Voucher',
      referenceNumber: target.paymentNumber || String(target.id),
      title: `Payment Voucher for ${target.vendorName}`,
      message: act === 'confirm'
        ? 'Payment Voucher approved successfully.'
        : act === 'cancel'
        ? 'Payment Voucher rejected successfully.'
        : targetLevelNum
        ? `Payment Voucher returned to Approver ${targetLevelNum} (Level ${targetLevelNum}) successfully.`
        : 'Payment Voucher returned to Originator/Admin for revision successfully.',
      comment: comment,
      details: [
        { label: 'Vendor / Beneficiary', value: target.vendorName },
        { label: 'Net Disbursement', value: amount(target.amount) },
        { label: 'Payment Method', value: target.method || 'NEFT' },
      ],
    });

    (async () => {
      let approvalIdToUse = target.approvalId;
      if (!approvalIdToUse) {
        try {
          const [rowsPay, rowsAP] = await Promise.all([
            approvalService.listTable({ module: 'Payments' }).catch(() => []),
            approvalService.listTable({ module: 'AccountsPayable' }).catch(() => []),
          ]);
          const approvalRows = [...rowsPay, ...rowsAP];
          const normalize = (str?: string | number) =>
            String(str || '')
              .toLowerCase()
              .replace(/[\s_-]+/g, '');
          const targetIdNorm = normalize(target.id);
          const targetNumNorm = normalize(target.paymentNumber);
          const targetInvNorm = normalize(target.invoiceRef);

          const matched = approvalRows.find((a) => {
            const aNum = normalize(a.referenceNumber);
            const aRef = normalize(a.referenceId);
            const aTitle = normalize(a.title);

            return (
              (targetNumNorm && (aNum === targetNumNorm || aRef === targetNumNorm || aTitle.includes(targetNumNorm))) ||
              (targetIdNorm && (aNum === targetIdNorm || aRef === targetIdNorm)) ||
              (targetInvNorm && targetInvNorm !== '—' && (aNum === targetInvNorm || aRef === targetInvNorm || aTitle.includes(targetInvNorm)))
            );
          });

          if (matched) {
            approvalIdToUse = matched.id;
          }
        } catch (_e) {
          // ignore
        }
      }

      let actionSucceeded = false;
      if (approvalIdToUse) {
        try {
          if (act === 'confirm') {
            await approvalService.approve(approvalIdToUse, comment);
          } else if (act === 'cancel') {
            await approvalService.reject(approvalIdToUse, comment);
          } else {
            await approvalService.return(approvalIdToUse, comment, returnTarget);
          }
          actionSucceeded = true;
        } catch (err) {
          console.warn('Payment voucher approval action via approvalService failed, trying status endpoint:', err);
        }
      }

      if (!actionSucceeded) {
        try {
          const isLastLevel = (target.currentLevel || 1) >= (target.totalLevels || 1);
          const statusMap: Record<ActionType, string> = {
            confirm: !isLastLevel ? 'PENDING_APPROVAL' : 'APPROVED',
            cancel: 'CANCELLED',
            retry: 'PENDING_APPROVAL',
            return: 'RETURNED',
          };
          await apiRequest(`/payments/${target.paymentNumber || target.id}/status`, {
            method: 'PUT',
            body: JSON.stringify({
              status: statusMap[act] || 'APPROVED',
              comments: comment,
              returnTarget: act === 'return' ? returnTarget : undefined,
            }),
          });
        } catch (statusErr) {
          console.error('Payment status update fallback failed:', statusErr);
        }
      }

      invalidateApiCache('/approvals');
      invalidateApiCache('/payments');
      window.dispatchEvent(new CustomEvent('heliflow:approval-updated'));
      debouncedRefresh();
    })();
  }, [actionComment, actionModal, actionReturnTarget, debouncedRefresh, amount]);

  const handleSignatureConfirm = useCallback(
    async (signatureDataUrl: string, comment?: string) => {
      if (!actionModal) return;
      const target = actionModal.payment;

      const levelNum = target.currentLevel || 1;
      const totalLevels = target.totalLevels || 1;
      const isLastLevel = levelNum >= totalLevels;

      const updatedPayment: Payment = {
        ...target,
        status: !isLastLevel ? 'PENDING' : 'CONFIRMED',
        currentLevel: !isLastLevel ? levelNum + 1 : target.currentLevel,
        canAct: false,
        hasApprovedPriorLevel: true,
        comments: comment || target.comments,
      };

      // ⚡ INSTANT 0ms Optimistic UI in paymentsList, pendingActions & Success Modal
      setPaymentsList((prev) =>
        prev.map((p) => (p.id === target.id || (target.paymentNumber && p.paymentNumber === target.paymentNumber) ? updatedPayment : p))
      );
      setPendingActions((current) => ({
        ...current,
        [target.id]: updatedPayment,
      }));
      setActionModal(null);
      setActionComment('');

      setActionSuccessData({
        actionType: 'approve',
        module: 'Payment Voucher',
        referenceNumber: target.paymentNumber || String(target.id),
        title: `Payment Voucher for ${target.vendorName}`,
        message: 'Payment Voucher approved successfully with digital signature.',
        comment: comment,
        details: [
          { label: 'Vendor / Beneficiary', value: target.vendorName },
          { label: 'Net Disbursement', value: amount(target.amount) },
          { label: 'Payment Method', value: target.method || 'NEFT' },
        ],
      });

      // Background concurrent API execution
      (async () => {
        try {
          const sigPromises = [
            signatureService.signDocument({
              module: 'Payments',
              referenceId: target.paymentNumber || String(target.id),
              signatureId: 'digital_signature',
              dataUrl: signatureDataUrl,
              levelNumber: levelNum,
              comments: comment,
            }).catch((sigErr) => console.warn('Digital signature recording warning:', sigErr)),
          ];

          if (target.invoiceRef && target.invoiceRef !== target.paymentNumber) {
            sigPromises.push(
              signatureService.signDocument({
                module: 'Payments',
                referenceId: target.invoiceRef,
                signatureId: 'digital_signature',
                dataUrl: signatureDataUrl,
                levelNumber: levelNum,
                comments: comment,
              }).catch(() => {})
            );
          }

          let approvalIdToUse = target.approvalId;
          if (!approvalIdToUse) {
            try {
              const [rowsPay, rowsAP] = await Promise.all([
                approvalService.listTable({ module: 'Payments' }).catch(() => []),
                approvalService.listTable({ module: 'AccountsPayable' }).catch(() => []),
              ]);
              const approvalRows = [...rowsPay, ...rowsAP];
              const normalize = (str?: string | number) =>
                String(str || '')
                  .toLowerCase()
                  .replace(/[\s_-]+/g, '');
              const targetIdNorm = normalize(target.id);
              const targetNumNorm = normalize(target.paymentNumber);
              const targetInvNorm = normalize(target.invoiceRef);

              const matched = approvalRows.find((a) => {
                const aNum = normalize(a.referenceNumber);
                const aRef = normalize(a.referenceId);
                const aTitle = normalize(a.title);

                return (
                  (targetNumNorm && (aNum === targetNumNorm || aRef === targetNumNorm || aTitle.includes(targetNumNorm))) ||
                  (targetIdNorm && (aNum === targetIdNorm || aRef === targetIdNorm)) ||
                  (targetInvNorm && targetInvNorm !== '—' && (aNum === targetInvNorm || aRef === targetInvNorm || aTitle.includes(targetInvNorm)))
                );
              });

              if (matched) {
                approvalIdToUse = matched.id;
              }
            } catch (_e) {
              // ignore
            }
          }

          let signActionSucceeded = false;
          if (approvalIdToUse) {
            try {
              await approvalService.approve(approvalIdToUse, comment);
              signActionSucceeded = true;
            } catch (err) {
              console.warn('Payment voucher digital signature approval action failed, trying status endpoint:', err);
            }
          }

          if (!signActionSucceeded) {
            try {
              const isLastLevel = (target.currentLevel || 1) >= (target.totalLevels || 1);
              await apiRequest(`/payments/${target.paymentNumber || target.id}/status`, {
                method: 'PUT',
                body: JSON.stringify({ status: !isLastLevel ? 'PENDING_APPROVAL' : 'APPROVED', comments: comment }),
              });
            } catch (statusErr) {
              console.error('Payment status update fallback after digital signature failed:', statusErr);
            }
          }

          await Promise.all(sigPromises);
          invalidateApiCache('/signatures');
          invalidateApiCache('/approvals');
          invalidateApiCache('/payments');
          window.dispatchEvent(new CustomEvent('heliflow:approval-updated'));
          debouncedRefresh();
        } catch (err) {
          console.error('Background payment signature processing error:', err);
        }
      })();
    },
    [actionModal, debouncedRefresh, amount]
  );

  const cardProps = (filter: PaymentStatus | 'ALL') => {
    const isActive = statusFilter === filter;
    return {
      role: 'button',
      tabIndex: 0,
      'aria-pressed': isActive,
      onClick: () => setStatusFilter((current) => (current === filter && filter !== 'ALL' ? 'ALL' : filter)),
      onKeyDown: (event: React.KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') setStatusFilter(filter);
      },
      className: cn(
        'cursor-pointer select-none outline-none focus-visible:ring-2 focus-visible:ring-ring/50 transition-all duration-200',
        isActive &&
          'card-selected border-[var(--card-glow-border)] shadow-[var(--card-glow-shadow)] bg-[var(--card-glow-bg)]'
      ),
    };
  };

  const actionTitle =
    actionModal?.action === 'confirm'
      ? 'Confirm payment'
      : actionModal?.action === 'cancel'
      ? 'Cancel payment'
      : actionModal?.action === 'return'
      ? 'Return payment voucher'
      : 'Retry payment';
  const destructive = actionModal?.action !== 'confirm';

  return (
    <PageFrame>
      <PageLead title="Payment approvals" description="Review payment vouchers and track vendor disbursements." />
      {error && <MessageStrip type="error">{error}</MessageStrip>}

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard {...cardProps('ALL')} label="Total paid" value={amount(summary.totalPaid)} detail="Completed payments" icon={Banknote} tone="success" />
        <MetricCard {...cardProps('PENDING')} label="Pending" value={summary.pending} detail="Awaiting confirmation" icon={Clock} tone="warning" />
        <MetricCard {...cardProps('COMPLETED')} label="Approved" value={summary.completed} detail="Approved transactions" icon={CheckCircle2} />
        <MetricCard {...cardProps('FAILED')} label="Failed / cancelled" value={summary.failed} detail="Needs attention" icon={XCircle} tone="danger" />
      </div>

      {/* Search & Filter Toolbar matching RFQ */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-xl">
          <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-11 rounded-xl pl-10 pr-10"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search payment, vendor, or invoice"
            aria-label="Search payments"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-accent"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5 justify-end shrink-0 sm:ml-auto">
          {/* Status Filter Dropdown */}
          <div className="relative min-w-[190px]">
            <Filter size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <select
              className="h-11 w-full appearance-none rounded-xl border border-input bg-card pl-10 pr-9 text-sm font-medium text-foreground shadow-xs transition-colors hover:bg-accent/50 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any);
                setCurrentPage(1);
              }}
              aria-label="Filter by status"
            >
              <option value="ALL">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PENDING">Pending Approval</option>
              <option value="PROCESSING">Processing</option>
              <option value="COMPLETED">Approved / Completed</option>
              <option value="RETURNED">Returned for Re-Review</option>
              <option value="FAILED">Failed / Cancelled</option>
            </select>
          </div>

          {(statusFilter !== 'ALL' || search) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setStatusFilter('ALL');
                setSearch('');
                setCurrentPage(1);
              }}
              className="h-11 rounded-xl px-3.5"
            >
              Reset filters
            </Button>
          )}
        </div>
      </div>

      {loading && paymentsList.length === 0 ? (
        <Card className="p-4">
          <TableSkeleton rows={5} columns={visibleColumns.length + 1} />
        </Card>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Banknote}
          title="No payments found"
          description={
            search || statusFilter !== 'ALL'
              ? 'Try clearing the search or status filter.'
              : 'Payment vouchers will appear here when created.'
          }
          action={
            search || statusFilter !== 'ALL' ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <Card className="hidden overflow-hidden border border-border/60 shadow-xs lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead className="border-b border-border/75 bg-muted/45 text-[12px] font-bold uppercase tracking-wide text-muted-foreground">
                  <tr>
                    {visibleColumns.map((col) => (
                      <th
                        key={col.key}
                        className={cn('px-4 py-3', col.key === 'amount' && 'text-right')}
                      >
                        {col.label}
                      </th>
                    ))}
                    <th className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <span>Actions</span>
                        <div className="relative">
                          <ColumnSettingsButton ref={colBtnRef} open={showColPanel} onClick={() => setShowColPanel((v) => !v)} />

                          {showColPanel && (
                            <ColumnCustomizer
                              columnOrder={columnOrder}
                              visibleKeys={visibleKeys}
                              allColumns={ALL_COLUMNS}
                              onToggle={(key) => {
                                setVisibleKeys((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(key)) next.delete(key);
                                  else next.add(key);
                                  return next;
                                });
                              }}
                              onReorder={setColumnOrder}
                              onReset={() => {
                                setColumnOrder(ALL_COLUMNS.map((c) => c.key));
                                setVisibleKeys(new Set(ALL_COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key)));
                              }}
                              onClose={() => setShowColPanel(false)}
                              anchorRef={colBtnRef}
                            />
                          )}
                        </div>
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {paginated.map((payment) => (
                    <tr
                      key={payment.id}
                      className="transition-colors hover:bg-accent/35 cursor-pointer"
                      onClick={() => setDetailPayment(payment)}
                    >
                      {visibleColumns.map((col) => {
                        if (col.key === 'paymentNumber') {
                          return (
                            <td key="paymentNumber" className="px-4 py-3.5 font-semibold text-primary">
                              {payment.paymentNumber}
                            </td>
                          );
                        }
                        if (col.key === 'vendorName') {
                          return (
                            <td key="vendorName" className="px-4 py-3.5">
                              <div className="flex items-center gap-2.5">
                                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary ring-1 ring-primary/15">
                                  {payment.vendorInitials}
                                </span>
                                <span className="font-medium text-foreground">{payment.vendorName}</span>
                              </div>
                            </td>
                          );
                        }
                        if (col.key === 'invoiceRef') {
                          return (
                            <td key="invoiceRef" className="px-4 py-3.5 text-sm font-medium text-foreground">
                              {payment.invoiceRef}
                            </td>
                          );
                        }
                        if (col.key === 'amount') {
                          return (
                            <td key="amount" className="px-4 py-3.5 text-right font-semibold tabular-nums">
                              {amount(payment.amount)}
                            </td>
                          );
                        }
                        if (col.key === 'method') {
                          return <td key="method" className="px-4 py-3.5"><Badge>{payment.method}</Badge></td>;
                        }
                        if (col.key === 'date') {
                          return <td key="date" className="px-4 py-3.5 text-sm text-muted-foreground">{formatDate(payment.date)}</td>;
                        }
                        if (col.key === 'status') {
                          return (
                            <td key="status" className="px-4 py-3.5">
                              <StatusBadge
                                status={payment.status}
                                currentLevel={payment.currentLevel}
                                hasApprovedPriorLevel={payment.hasApprovedPriorLevel}
                                canAct={payment.canAct}
                              />
                            </td>
                          );
                        }
                        return <td key={col.key} className="px-4 py-3.5">-</td>;
                      })}
                      <td className="px-4 py-3.5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-1 items-center">
                          {(() => {
                            const atts = resolvePaymentAttachments(payment.paymentNumber, payment.invoiceRef, payment.attachments);
                            if (atts.length > 0) {
                              return (
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-primary hover:bg-primary/10 relative"
                                  onClick={() => {
                                    setViewerAttachments(atts);
                                    setViewerIndex(0);
                                    setViewerDocContext({
                                      paymentNumber: payment.paymentNumber,
                                      vendorName: payment.vendorName,
                                      amount: payment.amount,
                                      invoiceNumber: payment.invoiceRef,
                                    });
                                    setViewerOpen(true);
                                  }}
                                  aria-label={`View attachments for ${payment.paymentNumber}`}
                                  title={`View ${atts.length} Attached Document(s)`}
                                >
                                  <Paperclip className="size-4" />
                                  <span className="absolute -top-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground px-0.5">
                                    {atts.length}
                                  </span>
                                </Button>
                              );
                            }
                            return null;
                          })()}
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setDetailPayment(payment)}
                            aria-label={`View ${payment.paymentNumber}`}
                            title="View Details"
                          >
                            <Eye className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setSelectedPrintVoucher(payment)}
                            aria-label={`Print ${payment.paymentNumber}`}
                            title="Print Bank Voucher"
                          >
                            <Printer className="size-4" />
                          </Button>
                          {ACTIONABLE.includes(payment.status) && payment.canAct ? (
                            <>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-emerald-600 hover:bg-emerald-500/10 hover:text-emerald-700"
                                onClick={() => openAction(payment, 'confirm')}
                                aria-label={`Confirm ${payment.paymentNumber}`}
                                title="Confirm payment"
                              >
                                <ThumbsUp className="size-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                onClick={() => openAction(payment, 'cancel')}
                                aria-label={`Cancel ${payment.paymentNumber}`}
                                title="Cancel payment"
                              >
                                <Ban className="size-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => openAction(payment, 'return')}
                                aria-label={`Return ${payment.paymentNumber}`}
                                title="Return payment"
                              >
                                <RotateCcw className="size-4" />
                              </Button>
                            </>
                          ) : payment.status === 'PENDING' ? (
                            <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                              L{payment.currentLevel} ({payment.requiredRole})
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-3 lg:hidden">
            {paginated.map((payment) => (
              <Card key={payment.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-primary">{payment.paymentNumber}</div>
                    <div className="mt-1 truncate text-sm font-medium">{payment.vendorName}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{payment.invoiceRef}</div>
                  </div>
                  <StatusBadge
                    status={payment.status}
                    currentLevel={payment.currentLevel}
                    hasApprovedPriorLevel={payment.hasApprovedPriorLevel}
                    canAct={payment.canAct}
                  />
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-secondary/45 p-3 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Amount</dt>
                    <dd className="mt-1 font-semibold">{amount(payment.amount)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Method</dt>
                    <dd className="mt-1 font-medium">{payment.method}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Date</dt>
                    <dd className="mt-1 font-medium">{formatDate(payment.date)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Approved by</dt>
                    <dd className="mt-1 font-medium">{payment.approvedBy}</dd>
                  </div>
                </dl>
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/60 pt-3">
                  {(() => {
                    const atts = resolvePaymentAttachments(payment.paymentNumber, payment.invoiceRef, payment.attachments);
                    if (atts.length > 0) {
                      return (
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1 text-primary"
                          onClick={() => {
                            setViewerAttachments(atts);
                            setViewerIndex(0);
                            setViewerDocContext({
                              paymentNumber: payment.paymentNumber,
                              vendorName: payment.vendorName,
                              amount: payment.amount,
                              invoiceNumber: payment.invoiceRef,
                            });
                            setViewerOpen(true);
                          }}
                        >
                          <Paperclip className="size-3.5" /> Docs ({atts.length})
                        </Button>
                      );
                    }
                    return null;
                  })()}
                  <Button variant="ghost" size="sm" onClick={() => setDetailPayment(payment)}>
                    <Eye /> Details
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setSelectedPrintVoucher(payment)}>
                    <Printer /> Print
                  </Button>
                  {ACTIONABLE.includes(payment.status) && payment.canAct && (
                    <>
                      <Button size="sm" onClick={() => openAction(payment, 'confirm')}>
                        <ThumbsUp /> Confirm
                      </Button>
                      <Button variant="ghost" size="sm" className="text-destructive" onClick={() => openAction(payment, 'cancel')}>
                        <Ban /> Cancel
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => openAction(payment, 'return')}>
                        <RotateCcw /> Return
                      </Button>
                    </>
                  )}
                </div>
              </Card>
            ))}
          </div>

          <TablePagination
            currentPage={safePage}
            totalItems={filtered.length}
            perPage={perPage}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      {/* Action Dialog */}
      {actionModal && actionModal.action === 'confirm' ? (
        <DigitalSignatureApprovalModal
          open={!!actionModal}
          onClose={() => setActionModal(null)}
          onConfirm={handleSignatureConfirm}
          docTitle={`Payment Voucher ${actionModal.payment.paymentNumber}`}
          docDetails={[
            { label: 'Payment Voucher', value: actionModal.payment.paymentNumber },
            { label: 'Vendor Name', value: actionModal.payment.vendorName },
            { label: 'Amount', value: amount(actionModal.payment.amount) },
            { label: 'Invoice Ref', value: actionModal.payment.invoiceRef },
          ]}
        />
      ) : (
        <Dialog open={!!actionModal} onOpenChange={(open) => { if (!open) setActionModal(null); }}>
          {actionModal && (
            <DialogContent className="sm:max-w-[500px] p-6 gap-4">
              <DialogHeader className="space-y-0 pb-1">
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      'grid size-10 shrink-0 place-items-center rounded-xl',
                      actionModal.action === 'cancel'
                        ? 'bg-destructive/10 text-destructive border border-destructive/20'
                        : actionModal.action === 'return'
                        ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20'
                        : 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                    )}
                  >
                    {actionModal.action === 'cancel' ? (
                      <Ban className="size-5" />
                    ) : (
                      <RotateCcw className="size-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <DialogTitle className="text-base font-bold text-foreground">
                      {actionModal.action === 'cancel'
                        ? 'Cancel Payment'
                        : actionModal.action === 'return'
                        ? 'Return Payment Voucher'
                        : actionTitle}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                      Review payment voucher details before returning
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              {/* Clean Structured Payment Voucher Summary */}
              <div className="rounded-xl border border-border/70 bg-card/60 dark:bg-muted/10 p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                      Vendor / Beneficiary
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-foreground truncate block">
                      {actionModal.payment.vendorName}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                      Disbursement Amount
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {amount(actionModal.payment.amount)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-border/50 text-[11px] text-muted-foreground">
                  <span>Voucher: <strong className="text-foreground font-semibold">{actionModal.payment.paymentNumber}</strong></span>
                  <span>Method: <strong className="text-foreground font-semibold">{actionModal.payment.method || 'NEFT'}</strong></span>
                  {actionModal.payment.invoiceRef && actionModal.payment.invoiceRef !== '—' && (
                    <span>Invoice: <strong className="text-foreground font-semibold">{actionModal.payment.invoiceRef}</strong></span>
                  )}
                </div>
              </div>

              {actionModal.action === 'return' && (() => {
                const currentLvl = actionModal.payment.currentLevel || 1;
                if (currentLvl <= 1) {
                  return (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 dark:bg-amber-500/15 p-3.5 flex items-start gap-3">
                      <RotateCcw className="size-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-0.5 text-xs">
                        <div className="font-bold text-amber-900 dark:text-amber-200">
                          Return Destination: Originator / Admin
                        </div>
                        <p className="text-amber-800/90 dark:text-amber-300/80 leading-relaxed text-[11px]">
                          As Approver 1 (Level 1), returning this payment voucher will send it back to the <strong>Originator / Admin</strong> for modification and revision.
                        </p>
                      </div>
                    </div>
                  );
                }

                // Build dynamic list of prior approvers: Approver 1 .. Approver (currentLvl - 1), followed by Originator / Admin
                const options: { key: string; label: string; description: string }[] = [];

                for (let i = 1; i < currentLvl; i++) {
                  const matchedLevel = configuredPaymentLevels.find((l) => l.levelNumber === i);
                  const roleName = matchedLevel?.requiredRole;
                  options.push({
                    key: `LEVEL_${i}`,
                    label: `Approver ${i} (Level ${i})${roleName ? ` — Role: ${roleName}` : ''}`,
                    description: `Restart approval workflow at Level ${i} (Approver ${i})`,
                  });
                }

                // Add Originator / Admin option
                options.push({
                  key: 'ORIGINATOR',
                  label: 'Originator / Admin (Voucher Creator)',
                  description: 'Send back to creator for revision & edits',
                });

                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <RotateCcw className="size-3.5 text-amber-500" />
                        <span>Return Destination <span className="text-destructive">*</span></span>
                      </label>
                      <span className="text-[11px] text-muted-foreground font-medium">
                        Approver {currentLvl}
                      </span>
                    </div>

                    <div className="relative">
                      <select
                        className="h-10 w-full appearance-none rounded-xl border border-input bg-card/60 px-3.5 pr-10 text-xs sm:text-sm font-medium text-foreground outline-none transition-all hover:bg-muted/30 focus:border-amber-500/80 focus:ring-2 focus:ring-amber-500/20 cursor-pointer"
                        value={actionReturnTarget}
                        onChange={(e) => setActionReturnTarget(e.target.value)}
                        aria-label="Select return destination"
                      >
                        {options.map((opt) => (
                          <option key={opt.key} value={opt.key} className="bg-popover text-popover-foreground py-1">
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                    </div>
                  </div>
                );
              })()}

              {/* Comments Field */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <MessageSquare className="size-3.5 text-muted-foreground" />
                  Reason for {actionModal.action === 'return' ? 'Return' : 'Cancellation'} {destructive && <span className="text-destructive">*</span>}
                </label>
                <textarea
                  className="w-full min-h-[90px] rounded-xl border border-input bg-card/60 px-3.5 py-2.5 text-xs sm:text-sm font-normal outline-none focus:border-amber-500/70 focus:ring-2 focus:ring-amber-500/20 transition-all placeholder:text-muted-foreground/60 resize-none"
                  value={actionComment}
                  onChange={(event) => setActionComment(event.target.value)}
                  placeholder={
                    actionModal.action === 'return'
                      ? (actionModal.payment.currentLevel || 1) > 1 && actionReturnTarget === 'LEVEL_1'
                        ? 'Explain why this payment voucher is being sent back to Level 1…'
                        : 'Explain what changes the originator needs to make…'
                      : destructive
                      ? 'Provide a reason…'
                      : 'Optional comments…'
                  }
                />
              </div>

              <DialogFooter className="flex flex-row justify-end items-center gap-2.5 pt-2">
                <Button
                  variant="outline"
                  className="rounded-xl h-9 px-4 text-xs font-medium cursor-pointer"
                  onClick={() => setActionModal(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant={actionModal.action === 'cancel' ? 'destructive' : 'default'}
                  className={cn(
                    "rounded-xl h-9 px-5 text-xs font-semibold shadow-xs transition-all cursor-pointer flex items-center gap-1.5",
                    actionModal.action === 'return'
                      ? "bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white shadow-amber-600/20"
                      : ""
                  )}
                  disabled={destructive && !actionComment.trim()}
                  onClick={handleAction}
                >
                  {actionModal.action === 'return' ? (
                    <>
                      <RotateCcw className="size-3.5" />
                      <span>
                        {(actionModal.payment.currentLevel || 1) > 1
                          ? actionReturnTarget.startsWith('LEVEL_')
                            ? `Return to Approver ${actionReturnTarget.replace('LEVEL_', '')}`
                            : 'Return to Originator'
                          : 'Return to Originator'}
                      </span>
                    </>
                  ) : (
                    actionTitle
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          )}
        </Dialog>
      )}

      {/* Detail Dialog */}
      <Dialog open={!!detailPayment} onOpenChange={(open) => { if (!open) setDetailPayment(null); }}>
        {detailPayment && (
          <DialogContent className="max-w-xl p-6 sm:p-7">
            <DialogHeader className="space-y-1 pr-8">
              <div className="flex items-center gap-2.5">
                <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
                  {detailPayment.paymentNumber}
                </DialogTitle>
                <StatusBadge
                  status={detailPayment.status}
                  currentLevel={detailPayment.currentLevel}
                  hasApprovedPriorLevel={detailPayment.hasApprovedPriorLevel}
                  canAct={detailPayment.canAct}
                />
              </div>
              <DialogDescription className="text-sm font-medium text-muted-foreground">
                {detailPayment.vendorName} · {amount(detailPayment.amount)}
              </DialogDescription>
            </DialogHeader>

            <div className="mt-4 space-y-4">
              <div className="border-t border-border/60 pt-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                  Payment details
                </h4>

                <div className="divide-y divide-border/40 text-sm">
                  {/* Row 1: Invoice Reference & Amount */}
                  <div className="grid grid-cols-1 gap-4 py-3 sm:grid-cols-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Invoice Reference
                      </div>
                      <div className="mt-1 font-medium text-foreground break-words">
                        {detailPayment.invoiceRef}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Amount
                      </div>
                      <div className="mt-1 text-base font-bold text-foreground">
                        {amount(detailPayment.amount)}
                      </div>
                    </div>
                  </div>

                  {/* Row 2: Method & Date */}
                  <div className="grid grid-cols-1 gap-4 py-3 sm:grid-cols-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Method
                      </div>
                      <div className="mt-1 font-medium text-foreground">
                        {detailPayment.method}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Date
                      </div>
                      <div className="mt-1 font-medium text-foreground">
                        {formatDate(detailPayment.date)}
                      </div>
                    </div>
                  </div>

                  {/* Row 3: Approved By (Workflow state) */}
                  <div className="py-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Approved By
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 font-medium text-foreground">
                      <span className="inline-block size-2 rounded-full bg-amber-500/80" />
                      {detailPayment.approvedBy}
                    </div>
                  </div>

                  {/* Row 4: Remarks (Full Width) */}
                  <div className="py-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Remarks
                    </div>
                    <div className="mt-1 font-normal text-muted-foreground break-words leading-relaxed whitespace-pre-line">
                      {cleanRemarks(detailPayment.remarks) || '—'}
                    </div>
                  </div>
                </div>
              </div>

              {detailPayment.comments && (
                <div className="rounded-xl border border-border/60 bg-muted/30 p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Comments
                  </div>
                  <p className="mt-1.5 text-sm text-foreground">{detailPayment.comments}</p>
                </div>
              )}

              {/* Attached Documents & Bank Advice */}
              {(() => {
                const atts = resolvePaymentAttachments(detailPayment.paymentNumber, detailPayment.invoiceRef, detailPayment.attachments);
                return (
                  <div className="rounded-xl border border-border/70 bg-secondary/35 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-foreground">
                        <Paperclip className="size-3.5 text-primary" />
                        <span>Attached Documents & Bank Advice ({atts.length})</span>
                      </div>
                      {atts.length > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs px-2.5 gap-1.5 text-primary border-primary/30 hover:bg-primary/10"
                          onClick={() => {
                            setViewerAttachments(atts);
                            setViewerIndex(0);
                            setViewerDocContext({
                              paymentNumber: detailPayment.paymentNumber,
                              vendorName: detailPayment.vendorName,
                              amount: detailPayment.amount,
                              invoiceNumber: detailPayment.invoiceRef,
                            });
                            setViewerOpen(true);
                          }}
                        >
                          <Eye className="size-3" /> View All ({atts.length})
                        </Button>
                      )}
                    </div>

                    {atts.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        {atts.map((att, idx) => (
                          <div
                            key={att.id || idx}
                            className="flex items-center justify-between gap-2 p-2 rounded-lg border border-border/60 bg-background/80 hover:bg-background transition-colors text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="size-4 text-primary shrink-0" />
                              <div className="min-w-0">
                                <div className="font-semibold text-foreground truncate max-w-[130px]" title={att.name}>
                                  {att.name}
                                </div>
                                {att.size && <div className="text-[10px] text-muted-foreground">{att.size}</div>}
                              </div>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              className="size-7 text-primary hover:bg-primary/10 rounded-md shrink-0"
                              title="Preview Document"
                              onClick={() => {
                                setViewerAttachments(atts);
                                setViewerIndex(idx);
                                setViewerDocContext({
                                  paymentNumber: detailPayment.paymentNumber,
                                  vendorName: detailPayment.vendorName,
                                  amount: detailPayment.amount,
                                  invoiceNumber: detailPayment.invoiceRef,
                                });
                                setViewerOpen(true);
                              }}
                            >
                              <Eye className="size-3.5" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 rounded-lg border border-dashed border-border/70 p-3 text-xs text-muted-foreground bg-background/50">
                        <FileText className="size-4 text-muted-foreground/60" />
                        <span>No physical or digital documents attached</span>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <DialogFooter className="mt-6 flex flex-col gap-3 border-t border-border/60 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  variant="outline"
                  className="gap-2 rounded-full px-4"
                  onClick={() => setChainModal({ module: 'Payments', referenceId: detailPayment.paymentNumber || detailPayment.invoiceRef })}
                >
                  <Clock className="size-4" /> View Approval Chain
                </Button>
                <Button
                  variant="outline"
                  className="gap-2 rounded-full px-4"
                  onClick={() => {
                    const target = detailPayment;
                    setDetailPayment(null);
                    setSelectedPrintVoucher(target);
                  }}
                >
                  <Printer className="size-4 text-primary" /> Print Voucher
                </Button>
                {(detailPayment.status === 'RETURNED' || detailPayment.status === 'DRAFT') && (
                  <Button
                    variant="outline"
                    className="gap-2 rounded-full px-4 text-amber-600 hover:text-amber-700 border-amber-500/30 hover:bg-amber-500/10"
                    onClick={() => {
                      const target = detailPayment;
                      setDetailPayment(null);
                      navigate(`/payments/create-voucher?edit=${encodeURIComponent(target.paymentNumber || String(target.id))}`);
                    }}
                  >
                    <Pencil className="size-4" /> Edit & Resubmit Voucher
                  </Button>
                )}
              </div>

              {ACTIONABLE.includes(detailPayment.status) && detailPayment.canAct && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-amber-600 hover:text-amber-700 border-amber-500/30 hover:bg-amber-500/10 rounded-full px-3.5"
                    onClick={() => {
                      const target = detailPayment;
                      setDetailPayment(null);
                      openAction(target, 'return');
                    }}
                  >
                    <RotateCcw className="size-3.5 mr-1" /> Return
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    className="rounded-full px-3.5"
                    onClick={() => {
                      const target = detailPayment;
                      setDetailPayment(null);
                      openAction(target, 'cancel');
                    }}
                  >
                    <Ban className="size-3.5 mr-1" /> Reject
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-full px-4"
                    onClick={() => {
                      const target = detailPayment;
                      setDetailPayment(null);
                      openAction(target, 'confirm');
                    }}
                  >
                    <ThumbsUp className="size-3.5 mr-1" /> Confirm
                  </Button>
                </div>
              )}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* Official Printable Bank Payment Voucher Modal */}
      {selectedPrintVoucher && (
        <BankPaymentVoucherModal
          data={{
            voucherNumber: selectedPrintVoucher.paymentNumber,
            voucherDate: selectedPrintVoucher.date,
            paymentMethod: selectedPrintVoucher.method,
            vendorName: selectedPrintVoucher.vendorName,
            beneficiaryName: selectedPrintVoucher.vendorName,
            bankName: vendorBankDetails?.bankName,
            accountNumber: vendorBankDetails?.accountNumber,
            ifscCode: vendorBankDetails?.ifscCode,
            invoiceRef: selectedPrintVoucher.invoiceRef,
            subtotal: ((selectedPrintVoucher as any).subtotal && Number((selectedPrintVoucher as any).subtotal) < selectedPrintVoucher.amount) ? (selectedPrintVoucher as any).subtotal : undefined,
            taxPercent: (selectedPrintVoucher as any).taxPercent !== undefined ? (selectedPrintVoucher as any).taxPercent : 18,
            taxAmount: (selectedPrintVoucher as any).taxAmount || 0,
            grossAmount: selectedPrintVoucher.amount,
            tdsAmount: (selectedPrintVoucher as any).tdsAmount || 0,
            netAmount: selectedPrintVoucher.amount,
            currency: companyDefaultCurrency,
            matchStatus: selectedPrintVoucher.remarks.toLowerCase().includes('discrepancy') ? 'DISCREPANCY' : 'MATCHED',
            discrepancyReason: selectedPrintVoucher.remarks,
            items: selectedPrintVoucher.items,
            invoices: selectedPrintVoucher.invoices,
            poNumbers: selectedPrintVoucher.poNumbers,
            grnNumbers: selectedPrintVoucher.grnNumbers,
            attachments: resolvePaymentAttachments(selectedPrintVoucher.paymentNumber, selectedPrintVoucher.invoiceRef, selectedPrintVoucher.attachments),
            branchId: (selectedPrintVoucher as any).branchId,
            branchCode: (selectedPrintVoucher as any).branchCode,
            branchName: (selectedPrintVoucher as any).branchName,
            branch: (selectedPrintVoucher as any).branch,
            approvers: voucherApprovers || undefined,
          }}
          onClose={() => setSelectedPrintVoucher(null)}
        />
      )}

      {/* Approval Chain Modal */}
      {chainModal && (
        <ApprovalChainView
          module={chainModal.module}
          referenceId={chainModal.referenceId}
          onClose={() => setChainModal(null)}
        />
      )}

      {/* Success Modal */}
      {actionSuccessData && (
        <ActionSuccessModal
          data={actionSuccessData}
          onClose={() => setActionSuccessData(null)}
        />
      )}

      {/* Invoice & Payment Document Viewer Modal */}
      {viewerOpen && (
        <InvoiceDocumentViewerModal
          open={viewerOpen}
          onClose={() => setViewerOpen(false)}
          invoice={viewerDocContext}
          attachments={viewerAttachments}
          initialDocIndex={viewerIndex}
        />
      )}
    </PageFrame>
  );
}

function ApprovalChainView({ module, referenceId, onClose }: { module: string; referenceId: string; onClose: () => void }) {
  const [chainData, setChainData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const fetchChain = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await approvalService.getChain(module, referenceId);
        if (!cancelled) setChainData(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load approval chain');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchChain();
    return () => {
      cancelled = true;
    };
  }, [module, referenceId]);

  const itemsToDisplay = chainData?.history && chainData.history.length > 0
    ? chainData.history
    : chainData?.timeline && chainData.timeline.length > 0
    ? chainData.timeline
    : chainData?.levels || [];

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Approval history & timeline</DialogTitle>
          <DialogDescription>{module} · {referenceId}</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">Loading approval chain…</div>
        ) : error ? (
          <div className="py-8 text-center text-sm text-destructive">{error}</div>
        ) : itemsToDisplay.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">No approval history available.</div>
        ) : (
          <div className="space-y-4 py-2">
            {itemsToDisplay.map((item: any, idx: number) => (
              <div key={idx} className="flex gap-3 rounded-xl border border-border/70 bg-secondary/40 p-3.5 text-sm">
                <div className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                  {item.levelNumber || idx + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {item.requiredRole ? item.requiredRole.replace(/_/g, ' ') : `Level ${idx + 1}`}
                    </span>
                    <Badge tone={item.status === 'APPROVED' ? 'success' : item.status === 'REJECTED' ? 'danger' : 'warning'}>
                      {item.status}
                    </Badge>
                  </div>
                  {item.approverName && <p className="mt-1 text-xs text-muted-foreground">By: {item.approverName}</p>}
                  {item.comments && <p className="mt-1 rounded-lg bg-background p-2 text-xs italic">{item.comments}</p>}
                </div>
              </div>
            ))}
          </div>
        )}

      </DialogContent>
    </Dialog>
  );
}
