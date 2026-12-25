import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  fetchMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  BellOutlineIcon,
  CheckOutlineIcon,
  RefreshOutlineIcon,
} from '@/components/icons';
import TeacherTopBar from '@/components/TeacherTopBar';
import TodayTopBar from '@/components/TodayTopBar';
import { Badge, Card, SecondaryButton } from '@/components/ui';
import { useAccountBadge } from '@/context/badgeContext';
import {
  formatRelativeTimeVi,
  getNotificationTypeMeta,
  type NotificationDto,
} from '@/types/academic';

type NotificationFilterType = 'all' | 'unread';

function extractApiErrorMessage(err: any, fallback: string): string {
  const data = err?.response?.data;
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message.trim();
  }
  if (typeof err?.message === 'string' && err.message.trim()) {
    return err.message.trim();
  }
  return fallback;
}

interface NotificationsPageProps {
  topBar?: 'parent' | 'teacher';
}

export default function NotificationsPage({
  topBar = 'parent',
}: NotificationsPageProps) {
  const navigate = useNavigate();
  const { refreshBadge } = useAccountBadge();

  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notifFilter, setNotifFilter] = useState<NotificationFilterType>('all');
  const [unreadCount, setUnreadCount] = useState(0);
  const [markingAll, setMarkingAll] = useState(false);
  const [markingId, setMarkingId] = useState<number | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchMyNotifications(false);
      setNotifications(list);
      setUnreadCount(list.filter((n) => !n.isRead).length);
    } catch (err: any) {
      setError(
        extractApiErrorMessage(err, 'Không tải được danh sách thông báo.')
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkOneRead = async (notif: NotificationDto) => {
    if (notif.isRead || markingId === notif.id) return;
    setMarkingId(notif.id);
    try {
      await markNotificationRead(notif.id);
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notif.id
            ? { ...item, isRead: true, readAt: new Date().toISOString() }
            : item
        )
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      void refreshBadge();
    } catch {
      // Giữ nguyên trạng thái chưa đọc nếu lỗi mạng
    } finally {
      setMarkingId(null);
    }
  };

  const handleNotificationClick = (notif: NotificationDto) => {
    if (!notif.isRead) {
      void handleMarkOneRead(notif);
    }
    if (
      topBar === 'parent' &&
      (notif.type === 'Tuition' || notif.type === 'Payment')
    ) {
      navigate('/tuitions');
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((item) =>
          item.isRead ? item : { ...item, isRead: true, readAt: nowIso }
        )
      );
      setUnreadCount(0);
      void refreshBadge();
    } catch (err: any) {
      setError(
        extractApiErrorMessage(err, 'Không thể đánh dấu đã đọc tất cả.')
      );
    } finally {
      setMarkingAll(false);
    }
  };

  const visibleNotifications = useMemo(() => {
    if (notifFilter === 'unread') {
      return notifications.filter((n) => !n.isRead);
    }
    return notifications;
  }, [notifications, notifFilter]);

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-3 px-4 pb-28 pt-4">
      {topBar === 'teacher' ? <TeacherTopBar /> : <TodayTopBar />}

      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">Thông báo</h2>

        <button
          type="button"
          onClick={loadNotifications}
          disabled={loading}
          className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
        >
          <RefreshOutlineIcon
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
          />
          Làm mới
        </button>
      </div>

      {/* Thanh lọc + Đánh dấu đã đọc tất cả */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setNotifFilter('all')}
            className={`rounded-pill border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              notifFilter === 'all'
                ? 'border-teal bg-teal text-white'
                : 'border-line bg-surface text-ink-secondary hover:border-line-strong'
            }`}
          >
            Tất cả
          </button>
          <button
            type="button"
            onClick={() => setNotifFilter('unread')}
            className={`rounded-pill border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              notifFilter === 'unread'
                ? 'border-teal bg-teal text-white'
                : 'border-line bg-surface text-ink-secondary hover:border-line-strong'
            }`}
          >
            Chưa đọc ({unreadCount})
          </button>
        </div>

        <button
          type="button"
          onClick={handleMarkAllRead}
          disabled={unreadCount === 0 || markingAll || loading}
          className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-40 disabled:no-underline cursor-pointer"
        >
          <CheckOutlineIcon className="h-3.5 w-3.5" />
          {markingAll ? 'Đang xử lý...' : 'Đánh dấu đã đọc tất cả'}
        </button>
      </div>

      {loading ? (
        <div className="space-y-2.5 animate-pulse">
          <Card className="p-4 space-y-2">
            <div className="h-4 w-24 rounded bg-surface-subtle" />
            <div className="h-4 w-3/4 rounded bg-surface-subtle" />
            <div className="h-3 w-full rounded bg-surface-subtle" />
          </Card>
          <Card className="p-4 space-y-2">
            <div className="h-4 w-20 rounded bg-surface-subtle" />
            <div className="h-4 w-2/3 rounded bg-surface-subtle" />
            <div className="h-3 w-5/6 rounded bg-surface-subtle" />
          </Card>
        </div>
      ) : error ? (
        <Card className="p-5 text-center">
          <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không tải được thông báo
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{error}</p>
          <SecondaryButton
            onClick={loadNotifications}
            className="mt-4 min-h-[38px] px-4 py-1.5 text-xs"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            Thử lại
          </SecondaryButton>
        </Card>
      ) : visibleNotifications.length === 0 ? (
        <Card className="p-8 text-center">
          <BellOutlineIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            {notifFilter === 'unread'
              ? 'Không có thông báo chưa đọc'
              : 'Chưa có thông báo nào'}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {notifFilter === 'unread'
              ? 'Bạn đã xem hết tất cả thông báo.'
              : 'Các cập nhật về điểm danh, bài tập, học phí sẽ hiển thị tại đây.'}
          </p>
        </Card>
      ) : (
        visibleNotifications.map((notif) => {
          const typeMeta = getNotificationTypeMeta(notif.type);
          const isTuitionNotif =
            topBar === 'parent' &&
            (notif.type === 'Tuition' || notif.type === 'Payment');
          return (
            <Card
              key={notif.id}
              interactive={!notif.isRead || isTuitionNotif}
              onClick={() => handleNotificationClick(notif)}
              className={`p-4 ${
                !notif.isRead
                  ? 'border-teal/40 bg-mint-canvas/70 cursor-pointer'
                  : isTuitionNotif
                    ? 'opacity-90 cursor-pointer'
                    : 'opacity-90'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant={typeMeta.variant}>{typeMeta.label}</Badge>
                  {!notif.isRead && (
                    <span
                      aria-label="Chưa đọc"
                      className="h-2.5 w-2.5 rounded-full bg-teal"
                    />
                  )}
                </div>
                <span className="text-[11px] text-ink-muted">
                  {formatRelativeTimeVi(notif.createdAt)}
                </span>
              </div>

              <h3
                className={`mt-2 text-sm leading-snug ${
                  !notif.isRead
                    ? 'font-bold text-ink'
                    : 'font-semibold text-ink-secondary'
                }`}
              >
                {notif.title}
              </h3>

              {notif.body && (
                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-ink-secondary">
                  {notif.body}
                </p>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
}
