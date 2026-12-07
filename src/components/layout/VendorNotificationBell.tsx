import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check } from 'lucide-react';
import { vendorPortalService, type VendorNotification } from '../../services/vendorPortalService';
import { sseClient } from '../../services/sseClient';
import { USE_MOCK } from '../../config/mock';
import { getVendorNotificationTargetUrl } from '../../lib/notificationRouter';
import {
  getNotificationBucketInfo,
  formatTimeAgo,
  type NotificationBucketInfo,
} from '../../lib/notificationBuckets';
import FloatingMenu from '../shared/FloatingMenu';
import './VendorNotificationBell.css';

interface EnrichedVendorNotification extends VendorNotification {
  bucket: NotificationBucketInfo;
}

export default function VendorNotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<VendorNotification[]>([]);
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
      const data = await vendorPortalService.listNotifications();
      const rawNotifications = data.notifications || [];
      const seen = new Set<string>();
      const deduplicated = rawNotifications.filter((n) => {
        const key = n.id ? String(n.id) : `${n.title}_${n.message}_${n.createdAt || ''}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setNotifications(deduplicated);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      if (!silent) setNotifications([]);
      setUnreadCount(0);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void load(false);
    }, 0);

    const onFocus = () => void load(true);
    window.addEventListener('focus', onFocus);

    const triggerBounce = () => {
      setBouncing(true);
      clearTimeout(bounceTimer.current);
      bounceTimer.current = setTimeout(() => setBouncing(false), 600);

      clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => {
        void load(true);
      }, 500);
    };

    const unsubscribe = sseClient.on('vendor_notification', triggerBounce);
    const unsubscribeGeneric = sseClient.on('notification', triggerBounce);
    const unsubAny = typeof sseClient.onAny === 'function' ? sseClient.onAny(triggerBounce) : undefined;

    window.addEventListener('heliflow:notification-updated', triggerBounce);
    window.addEventListener('heliflow:approval-updated', triggerBounce);
    window.addEventListener('storage', triggerBounce);

    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('focus', onFocus);
      clearTimeout(bounceTimer.current);
      clearTimeout(refreshTimer.current);
      unsubscribe();
      unsubscribeGeneric();
      if (typeof unsubAny === 'function') unsubAny();
      window.removeEventListener('heliflow:notification-updated', triggerBounce);
      window.removeEventListener('heliflow:approval-updated', triggerBounce);
      window.removeEventListener('storage', triggerBounce);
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

  const openRfq = (n: EnrichedVendorNotification) => {
    setOpen(false);
    if (!n.isRead) {
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
      void vendorPortalService.markNotificationRead(n.id).catch(() => {});
    }
    const rfqId = n.metadata?.rfqId || n.metadata?.rfqNumber || (n.metadata as any)?.referenceId;
    const companyCode = (n.metadata as any)?.companyCode;
    const targetUrl = getVendorNotificationTargetUrl(n.title, n.message || '', rfqId, companyCode);
    navigate(targetUrl);
  };

  const markAllRead = async () => {
    setNotifications([]);
    setUnreadCount(0);
    try {
      await vendorPortalService.deleteAllNotifications();
    } catch {
      await vendorPortalService.markAllNotificationsRead().catch(() => {});
    }
    window.dispatchEvent(new CustomEvent('heliflow:notification-updated'));
  };

  // Enrich notifications with bucket categorization
  const enrichedList: EnrichedVendorNotification[] = useMemo(() => {
    return notifications.map((n) => {
      const refId = n.metadata?.rfqNumber || n.metadata?.rfqId || (n.metadata as any)?.referenceId || '';
      return {
        ...n,
        bucket: getNotificationBucketInfo(n.title, n.message || '', String(refId)),
      };
    });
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
          {unreadCount > 0 && (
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
              onClick={() => openRfq(n)}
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
            navigate('/vendor/notifications');
          }}
        >
          View all notifications
        </button>
      </FloatingMenu>
    </div>
  );
}
