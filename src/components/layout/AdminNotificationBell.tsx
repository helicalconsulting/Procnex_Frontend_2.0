import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check } from 'lucide-react';
import { notificationService } from '../../services/notificationService';
import { sseClient } from '../../services/sseClient';
import { USE_MOCK } from '../../config/mock';
import type { NotificationRow } from '../../types/viewModels';
import { getNotificationTargetUrl } from '../../lib/notificationRouter';
import {
  getNotificationBucketInfo,
  formatTimeAgo,
  type NotificationBucketInfo,
} from '../../lib/notificationBuckets';
import FloatingMenu from '../shared/FloatingMenu';
import './VendorNotificationBell.css';

interface EnrichedNotification extends NotificationRow {
  bucket: NotificationBucketInfo;
}

export default function AdminNotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [bouncing, setBouncing] = useState(false);
  const bounceTimer = useRef<ReturnType<typeof setTimeout>>();
  const refreshTimer = useRef<ReturnType<typeof setTimeout>>();
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const load = useCallback(async (silent = false) => {
    if (USE_MOCK) return;
    if (!silent) setLoading(true);
    try {
      const [list, count] = await Promise.all([
        notificationService.list() as Promise<NotificationRow[]>,
        notificationService.unreadCount() as Promise<number>,
      ]);
      const seen = new Set<string>();
      const deduplicated = (list || []).filter((n) => {
        const key = n.id ? String(n.id) : `${n.title}_${n.message}_${n.createdAt || ''}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setNotifications(deduplicated);
      setUnreadCount(count);
    } catch {
      if (!silent) setNotifications([]);
      setUnreadCount(0);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial load
    void load(false);

    // Window focus refresh
    const onFocus = () => void load(true);
    window.addEventListener('focus', onFocus);

    const triggerRefresh = () => {
      setBouncing(true);
      clearTimeout(bounceTimer.current);
      bounceTimer.current = setTimeout(() => setBouncing(false), 600);

      clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => {
        void load(true);
      }, 500);
    };

    // SSE real-time listeners for instant notification delivery
    const unsubNotification = sseClient.on('notification', triggerRefresh);
    const unsubApprovalReq = sseClient.on('approval_required', triggerRefresh);
    const unsubApprovalChain = sseClient.on('approval_chain_complete', triggerRefresh);
    const unsubApprovalLevel = sseClient.on('approval_level_complete', triggerRefresh);
    const unsubPoCreated = sseClient.on('po_created', triggerRefresh);
    const unsubPoStatus = sseClient.on('po_status_changed', triggerRefresh);
    const unsubQuotation = sseClient.on('quotation_received', triggerRefresh);
    const unsubRfq = sseClient.on('rfq_status_changed', triggerRefresh);
    const unsubAny = typeof sseClient.onAny === 'function' ? sseClient.onAny(triggerRefresh) : undefined;

    // Window event listeners for instant local synchronization
    window.addEventListener('heliflow:notification-updated', triggerRefresh);
    window.addEventListener('heliflow:approval-updated', triggerRefresh);
    window.addEventListener('heliflow:payment-updated', triggerRefresh);
    window.addEventListener('storage', triggerRefresh);

    return () => {
      window.removeEventListener('focus', onFocus);
      clearTimeout(bounceTimer.current);
      clearTimeout(refreshTimer.current);
      unsubNotification();
      unsubApprovalReq();
      unsubApprovalChain();
      unsubApprovalLevel();
      unsubPoCreated();
      unsubPoStatus();
      unsubQuotation();
      unsubRfq();
      if (typeof unsubAny === 'function') unsubAny();
      window.removeEventListener('heliflow:notification-updated', triggerRefresh);
      window.removeEventListener('heliflow:approval-updated', triggerRefresh);
      window.removeEventListener('heliflow:payment-updated', triggerRefresh);
      window.removeEventListener('storage', triggerRefresh);
    };
  }, [load]);

  const handleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    void load(true);
  };

  const openNotification = (n: EnrichedNotification) => {
    setOpen(false);
    setNotifications((prev) => prev.filter((x) => x.id !== n.id));
    setUnreadCount((c) => Math.max(0, c - 1));
    const targetUrl = getNotificationTargetUrl(n.title, n.message, n.linkedRef);
    navigate(targetUrl);

    void notificationService.markRead(n.id).catch(() => {});
    window.dispatchEvent(new CustomEvent('heliflow:notification-updated'));
  };

  const markAllRead = async () => {
    setNotifications([]);
    setUnreadCount(0);
    try {
      await notificationService.deleteAll();
    } catch {
      await notificationService.markAllRead().catch(() => {});
    }
    window.dispatchEvent(new CustomEvent('heliflow:notification-updated'));
  };

  // Enrich notifications with bucket categorization
  const enrichedList: EnrichedNotification[] = useMemo(() => {
    return notifications.map((n) => ({
      ...n,
      bucket: getNotificationBucketInfo(n.title, n.message, n.linkedRef),
    }));
  }, [notifications]);

  return (
    <div className="vnotif relative inline-flex items-center" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        className="group relative inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:scale-[0.97]"
        title="Notifications"
        onClick={handleOpen}
        aria-expanded={open}
      >
        <div className="relative inline-flex items-center justify-center">
          <Bell size={19} className="transition-transform group-hover:scale-105" />
          {unreadCount > 0 && (
            <span
              className={`vnotif-badge topbar__notif-badge${bouncing ? ' vnotif-badge--bounce topbar__notif-badge--bounce' : ''}`}
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </div>
      </button>

      {/* Notification panel — using FloatingMenu */}
      <FloatingMenu
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={triggerRef}
        className="vnotif__panel"
        options={{ placement: 'bottom-end', offset: 8, viewportPadding: 8 }}
        width={380}
        animation="slide"
      >
        <div className="vnotif__header">
          <span className="vnotif__title">Notifications</span>
          {notifications.length > 0 && (
            <button type="button" className="vnotif__mark-all" onClick={markAllRead}>
              <Check size={14} /> Mark all read
            </button>
          )}
        </div>

        {/* Notification List (Clean Screenshot 2 Format) */}
        <div className="vnotif__list">
          {loading && notifications.length === 0 && <p className="vnotif__empty">Loading…</p>}
          {!loading && enrichedList.length === 0 && (
            <p className="vnotif__empty">No notifications yet.</p>
          )}
          {enrichedList.slice(0, 25).map((n) => (
            <button
              key={n.id}
              type="button"
              className={`vnotif__item ${n.isRead ? '' : 'vnotif__item--unread'}`}
              onClick={() => openNotification(n)}
            >
              <div className="vnotif__item-header">
                <span className="vnotif__item-headline">{n.bucket.headline}</span>
                <span className="vnotif__item-time">{formatTimeAgo(n.createdAt)}</span>
              </div>
              <p className="vnotif__item-subtitle">{n.bucket.subtitle}</p>
            </button>
          ))}
        </div>

        <button
          type="button"
          className="vnotif__footer-link"
          onClick={() => {
            setOpen(false);
            navigate('/notifications');
          }}
        >
          View all notifications
        </button>
      </FloatingMenu>
    </div>
  );
}
