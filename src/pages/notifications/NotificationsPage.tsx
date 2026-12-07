import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useServiceData } from '../../hooks/useServiceData';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { notificationService } from '../../services/notificationService';
import { sseClient } from '../../services/sseClient';
import type { NotificationRow } from '../../types/viewModels';
import { getNotificationTargetUrl } from '../../lib/notificationRouter';
import {
  getNotificationBucketInfo,
  formatTimeAgo,
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
  type NotificationBucketInfo,
} from '../../lib/notificationBuckets';
import {
  Bell, BellOff, Search, CheckCheck, Trash2,
  ShoppingCart, FileText, CheckSquare, AlertTriangle, Clock,
  Users, Shield, ChevronLeft, ChevronRight, MailOpen, Mail, ExternalLink,
} from 'lucide-react';
import { MessageStrip } from '../../components/shared/MessageStrip';
import { getPaginationPages } from '../../components/shared/TablePagination';
import { PageFrame, PageLead, MetricCard, EmptyState } from '../../components/ui/product';
import { Card } from '../../components/ui/card';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { cn } from '../../lib/utils';

type NotiType = 'APPROVAL' | 'ORDER' | 'RFQ' | 'SYSTEM' | 'VENDOR' | 'ALERT';

interface EnrichedNotification extends NotificationRow {
  bucket: NotificationBucketInfo;
}

const TYPE_ICONS: Record<NotiType, React.ReactNode> = {
  APPROVAL: <CheckSquare size={16} />,
  ORDER: <ShoppingCart size={16} />,
  RFQ: <FileText size={16} />,
  SYSTEM: <Shield size={16} />,
  VENDOR: <Users size={16} />,
  ALERT: <AlertTriangle size={16} />,
};

const TYPE_TONES: Record<NotiType, string> = {
  APPROVAL: 'bg-emerald-500/10 text-emerald-600 ring-emerald-500/15 dark:text-emerald-300',
  ORDER: 'bg-sky-500/10 text-sky-600 ring-sky-500/15 dark:text-sky-300',
  RFQ: 'bg-violet-500/10 text-violet-600 ring-violet-500/15 dark:text-violet-300',
  SYSTEM: 'bg-primary/10 text-primary ring-primary/15',
  VENDOR: 'bg-cyan-500/10 text-cyan-700 ring-cyan-500/15 dark:text-cyan-300',
  ALERT: 'bg-rose-500/10 text-rose-600 ring-rose-500/15 dark:text-rose-300',
};

const STATUS_FILTERS: ('ALL' | 'UNREAD' | 'READ')[] = ['ALL', 'UNREAD', 'READ'];

export default function NotificationsPage() {
  const navigate = useNavigate();
  const { data: notis, error, reload } = useServiceData(
    () => notificationService.list(),
    [] as NotificationRow[]
  );

  const [localNotis, setLocalNotis] = useState<NotificationRow[]>([]);
  const initialized = useRef(false);
  useEffect(() => {
    if (notis.length > 0 || initialized.current) {
      initialized.current = true;
      setLocalNotis(notis);
    }
  }, [notis]);
  const displayNotis = initialized.current ? localNotis : notis;

  const pollingRef = useRef<ReturnType<typeof setInterval>>();
  useEffect(() => {
    pollingRef.current = setInterval(() => reload(), 4000);
    return () => { clearInterval(pollingRef.current); };
  }, [reload]);

  useEffect(() => {
    const handleRefresh = () => reload();
    const unsubNotification = sseClient.on('notification', handleRefresh);
    const unsubAny = typeof sseClient.onAny === 'function' ? sseClient.onAny(handleRefresh) : undefined;

    window.addEventListener('heliflow:notification-updated', handleRefresh);
    window.addEventListener('heliflow:approval-updated', handleRefresh);
    window.addEventListener('storage', handleRefresh);

    return () => {
      unsubNotification();
      if (typeof unsubAny === 'function') unsubAny();
      window.removeEventListener('heliflow:notification-updated', handleRefresh);
      window.removeEventListener('heliflow:approval-updated', handleRefresh);
      window.removeEventListener('storage', handleRefresh);
    };
  }, [reload]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNREAD' | 'READ'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<NotificationCategory>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [detail, setDetail] = useState<EnrichedNotification | null>(null);
  useBodyScrollLock(!!detail);
  const perPage = 8;

  // Enrich notifications with category bucket information
  const enrichedList: EnrichedNotification[] = useMemo(() => {
    return displayNotis.map((n) => ({
      ...n,
      bucket: getNotificationBucketInfo(n.title, n.message, n.linkedRef),
    }));
  }, [displayNotis]);

  const summary = useMemo(() => ({
    total: displayNotis.length,
    unread: displayNotis.filter((n) => !n.isRead).length,
    read: displayNotis.filter((n) => n.isRead).length,
  }), [displayNotis]);

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts: Record<NotificationCategory, number> = {
      ALL: enrichedList.length,
      APPROVALS: 0,
      RFQS: 0,
      ORDERS: 0,
      PAYMENTS: 0,
      VENDORS: 0,
      SYSTEM: 0,
    };
    enrichedList.forEach((n) => {
      n.bucket.matchedCategories.forEach((cat) => {
        if (cat !== 'ALL') counts[cat] = (counts[cat] || 0) + 1;
      });
    });
    return counts;
  }, [enrichedList]);

  const filtered = useMemo(() => {
    let list = enrichedList;

    // Filter by read/unread status
    if (statusFilter === 'UNREAD') list = list.filter((n) => !n.isRead);
    if (statusFilter === 'READ') list = list.filter((n) => n.isRead);

    // Filter by Category Bucket
    if (categoryFilter !== 'ALL') {
      list = list.filter((n) => n.bucket.matchedCategories.includes(categoryFilter));
    }

    // Filter by search text
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.message.toLowerCase().includes(q) ||
          n.bucket.headline.toLowerCase().includes(q) ||
          n.bucket.subtitle.toLowerCase().includes(q) ||
          n.linkedRef.toLowerCase().includes(q)
      );
    }
    return list;
  }, [enrichedList, statusFilter, categoryFilter, search]);

  const totalPages = Math.ceil(filtered.length / perPage);
  const paginated = filtered.slice((currentPage - 1) * perPage, currentPage * perPage);

  const markRead = useCallback((id: string | number) => {
    setLocalNotis((prev) => prev.map((n) => (String(n.id) === String(id) ? { ...n, isRead: true } : n)));
    void notificationService.markRead(id).catch(() => {});
    window.dispatchEvent(new CustomEvent('heliflow:notification-updated'));
  }, []);

  const markAllRead = useCallback(() => {
    setLocalNotis([]);
    void notificationService.deleteAll().catch(() => {
      void notificationService.markAllRead().catch(() => {});
    });
    window.dispatchEvent(new CustomEvent('heliflow:notification-updated'));
  }, []);

  const deleteNoti = useCallback((id: string | number) => {
    setLocalNotis((prev) => prev.filter((n) => String(n.id) !== String(id)));
    void notificationService.deleteNotification(id).catch(() => {});
    window.dispatchEvent(new CustomEvent('heliflow:notification-updated'));
  }, []);

  const formatDateTime = (d: string) => {
    const date = new Date(d);
    return `${date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}, ${date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;
  };

  return (
    <PageFrame>
      {error && <MessageStrip type="error" className="mb-4">{error}</MessageStrip>}

      {/* Header */}
      <PageLead
        title="Notifications"
        description="Stay updated with approvals, orders, and system alerts organized into category buckets"
        actions={
          displayNotis.length > 0 ? (
            <Button onClick={markAllRead} variant="outline" size="sm">
              <CheckCheck className="mr-2 size-4" /> Mark All Read
            </Button>
          ) : undefined
        }
      />

      {/* Metric Cards */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <MetricCard icon={Bell} label="Total Notifications" value={summary.total} tone="primary" aria-pressed={true} />
        <MetricCard icon={Mail} label="Unread Notifications" value={summary.unread} tone="warning" />
        <MetricCard icon={MailOpen} label="Read Notifications" value={summary.read} tone="success" />
      </div>

      {/* Category Buckets Tabs Strip */}
      <Card className="mb-4 p-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none sm:pb-0">
          <span className="text-xs font-semibold text-muted-foreground mr-1 shrink-0">Buckets:</span>
          {NOTIFICATION_CATEGORIES.map((cat) => {
            const count = categoryCounts[cat.id] || 0;
            const isSelected = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  setCategoryFilter(cat.id);
                  setCurrentPage(1);
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all shrink-0',
                  isSelected
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground border border-border/50'
                )}
              >
                <span>{cat.label}</span>
                {count > 0 && (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.2 text-[10.5px]',
                      isSelected ? 'bg-white/20 text-white' : 'bg-background/80 text-muted-foreground'
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Toolbar */}
      <Card className="mb-6 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f}
                onClick={() => {
                  setStatusFilter(f);
                  setCurrentPage(1);
                }}
                className={cn(
                  'inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                  statusFilter === f
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {f === 'ALL' ? 'All Status' : f === 'UNREAD' ? 'Unread' : 'Read'}
                <span
                  className={cn(
                    'rounded-md px-1.5 py-0.5 text-[11px]',
                    statusFilter === f
                      ? 'bg-primary-foreground/20 text-primary-foreground'
                      : 'bg-background/80 text-muted-foreground'
                  )}
                >
                  {f === 'ALL' ? summary.total : f === 'UNREAD' ? summary.unread : summary.read}
                </span>
              </button>
            ))}
          </div>
          <div className="relative min-w-0 flex-1 max-w-xs">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search notifications..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="pl-9"
            />
          </div>
        </div>
      </Card>

      {/* Notifications List (Matching Screenshot 2 Bucket Format) */}
      <Card className="overflow-hidden">
        {paginated.length > 0 ? (
          <div className="divide-y divide-border/50">
            {paginated.map((n) => {
              const targetUrl = getNotificationTargetUrl(n.title, n.message, n.linkedRef);
              return (
                <div
                  key={n.id}
                  onClick={() => {
                    markRead(n.id);
                    navigate(targetUrl);
                  }}
                  className={cn(
                    'group flex cursor-pointer items-start gap-4 p-4 transition-colors hover:bg-muted/40',
                    !n.isRead && 'bg-sky-50/40 dark:bg-sky-950/20'
                  )}
                >
                  <div
                    className={cn(
                      'grid size-9 shrink-0 place-items-center rounded-lg ring-1 mt-0.5',
                      TYPE_TONES[n.type]
                    )}
                  >
                    {TYPE_ICONS[n.type]}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      {/* Bucket Action Headline in Screenshot 2 Link Format */}
                      <h4
                        className={cn(
                          'text-sm font-semibold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 underline underline-offset-2 truncate cursor-pointer',
                          !n.isRead && 'font-bold'
                        )}
                      >
                        {n.bucket.headline}
                      </h4>
                      <span className="flex shrink-0 items-center gap-1 text-[12px] text-muted-foreground">
                        <Clock className="size-3" /> {formatTimeAgo(n.createdAt)}
                      </span>
                    </div>

                    {/* Subtitle description */}
                    <p className="mt-1 text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                      {n.bucket.subtitle}
                    </p>

                    {/* Metadata pills */}
                    <div className="mt-2.5 flex items-center gap-2 text-[12px]">
                      <Badge variant="outline" className={cn('text-[11px] font-semibold border', n.bucket.badgeTone)}>
                        {n.bucket.badgeLabel}
                      </Badge>
                      {n.bucket.entityRef && (
                        <Badge variant="outline" className="font-mono text-[11px]">
                          #{n.bucket.entityRef}
                        </Badge>
                      )}
                      {n.linkedRef !== '-' && n.linkedRef !== n.bucket.entityRef && (
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {n.linkedRef}
                        </Badge>
                      )}
                      {n.from && (
                        <span className="text-muted-foreground">
                          from <strong className="text-foreground">{n.from}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 px-2 text-xs font-semibold text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950/40"
                      title="Open page"
                      onClick={() => {
                        markRead(n.id);
                        navigate(targetUrl);
                      }}
                    >
                      <ExternalLink className="size-3.5" />
                      <span>Open</span>
                    </Button>
                    {!n.isRead && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0"
                        title="Mark read"
                        onClick={() => markRead(n.id)}
                      >
                        <CheckCheck className="size-4" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                      title="Delete"
                      onClick={() => deleteNoti(n.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={BellOff}
            title="No notifications"
            description={
              categoryFilter !== 'ALL'
                ? `No notifications found in ${categoryFilter.toLowerCase()} category.`
                : search
                ? 'Try adjusting your search criteria.'
                : "You're all caught up!"
            }
          />
        )}

        {filtered.length > perPage && (
          <div className="flex items-center justify-between border-t border-border/60 px-5 py-3 text-xs text-muted-foreground">
            <span>
              Showing {(currentPage - 1) * perPage + 1}–{Math.min(currentPage * perPage, filtered.length)} of{' '}
              {filtered.length}
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => p - 1)}
                className="h-8 w-8 p-0"
              >
                <ChevronLeft className="size-4" />
              </Button>
              {getPaginationPages(currentPage, totalPages).map((p, idx) =>
                typeof p === 'number' ? (
                  <Button
                    key={p}
                    variant={currentPage === p ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setCurrentPage(p)}
                    className="h-8 w-8 p-0"
                  >
                    {p}
                  </Button>
                ) : (
                  <span key={`ellipsis-${idx}`} className="px-1.5 text-xs text-muted-foreground select-none">
                    …
                  </span>
                )
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => p + 1)}
                className="h-8 w-8 p-0"
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Detail Dialog */}
      <Dialog open={!!detail} onOpenChange={() => setDetail(null)}>
        {detail && (
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Bell className="size-5 text-primary" /> Notification Details
              </DialogTitle>
              <DialogDescription>Full message and metadata.</DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2">
              <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-muted/30 p-3">
                <div className={cn('grid size-10 shrink-0 place-items-center rounded-xl ring-1', TYPE_TONES[detail.type])}>
                  {TYPE_ICONS[detail.type]}
                </div>
                <div>
                  <Badge variant="outline" className="font-semibold">
                    {detail.bucket.badgeLabel}
                  </Badge>
                </div>
              </div>

              <div>
                <h3 className="text-base font-semibold text-sky-600 dark:text-sky-400">
                  {detail.bucket.headline}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground bg-card p-3 rounded-lg border border-border/50">
                  {detail.bucket.subtitle}
                </p>
                {detail.message && detail.message !== detail.bucket.subtitle && (
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground bg-muted/30 p-2.5 rounded-lg border border-border/40 font-mono">
                    {detail.message}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-border/50 bg-card p-3">
                  <div className="text-muted-foreground">Reference</div>
                  <div className="mt-1 font-semibold font-mono text-foreground">
                    {detail.bucket.entityRef || (detail.linkedRef !== '-' ? detail.linkedRef : '—')}
                  </div>
                </div>
                <div className="rounded-lg border border-border/50 bg-card p-3">
                  <div className="text-muted-foreground">From</div>
                  <div className="mt-1 font-semibold text-foreground">{detail.from || 'System'}</div>
                </div>
                <div className="rounded-lg border border-border/50 bg-card p-3">
                  <div className="text-muted-foreground">Time</div>
                  <div className="mt-1 font-semibold text-foreground">{formatDateTime(detail.createdAt)}</div>
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2 sm:justify-between">
              <Button
                variant="default"
                onClick={() => {
                  const targetUrl = getNotificationTargetUrl(detail.title, detail.message, detail.linkedRef);
                  setDetail(null);
                  navigate(targetUrl);
                }}
                className="gap-1.5"
              >
                <ExternalLink className="size-4" /> Open Record / Page
              </Button>
              <Button variant="outline" onClick={() => setDetail(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </PageFrame>
  );
}
