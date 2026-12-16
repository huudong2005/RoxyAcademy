import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { fetchMessages, markMessageAsRead } from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  CheckOutlineIcon,
  ClockOutlineIcon,
  CloseOutlineIcon,
  MessageCircleOutlineIcon,
  RefreshOutlineIcon,
} from '@/components/icons';
import TeacherTopBar from '@/components/TeacherTopBar';
import {
  Badge,
  Card,
  PrimaryButton,
  SecondaryButton,
} from '@/components/ui';
import {
  formatRelativeTimeVi,
  type MessageBoxType,
  type MessageDto,
} from '@/types/academic';

const MESSAGE_TABS: ReadonlyArray<{ key: MessageBoxType; label: string }> = [
  { key: 'inbox', label: 'Hộp thư đến' },
  { key: 'outbox', label: 'Đã gửi' },
  { key: 'class', label: 'Thông báo lớp' },
];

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

export default function TeacherMessagesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as {
    sendSuccess?: string;
    initialTab?: MessageBoxType;
  } | null;

  const [activeTab, setActiveTab] = useState<MessageBoxType>(
    locationState?.initialTab || 'inbox'
  );
  const [successBanner, setSuccessBanner] = useState<string | null>(
    locationState?.sendSuccess || null
  );

  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<number | null>(null);

  useEffect(() => {
    if (locationState?.sendSuccess || locationState?.initialTab) {
      if (locationState.sendSuccess) {
        setSuccessBanner(locationState.sendSuccess);
      }
      if (locationState.initialTab) {
        setActiveTab(locationState.initialTab);
      }
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [
    locationState?.sendSuccess,
    locationState?.initialTab,
    location.pathname,
    navigate,
  ]);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchMessages(activeTab);
      setMessages(list);
    } catch (err: any) {
      setError(extractApiErrorMessage(err, 'Không tải được danh sách tin nhắn.'));
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  const handleMarkRead = async (msg: MessageDto) => {
    if (activeTab !== 'inbox' || msg.isRead || markingId === msg.id) return;
    setMarkingId(msg.id);
    try {
      await markMessageAsRead(msg.id);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? { ...m, isRead: true, readAt: new Date().toISOString() }
            : m
        )
      );
    } catch {
      // Giữ nguyên trạng thái nếu lỗi mạng tạm thời
    } finally {
      setMarkingId(null);
    }
  };

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-3.5 px-4 pb-28 pt-4">
      <TeacherTopBar />

      {/* Header + nút Soạn tin */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">Tin nhắn</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadMessages}
            disabled={loading}
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
          >
            <RefreshOutlineIcon
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            />
            Làm mới
          </button>
          <PrimaryButton
            type="button"
            onClick={() => navigate('/teacher/messages/compose')}
            className="min-h-[36px] px-3.5 py-1.5 text-xs"
          >
            Soạn tin
          </PrimaryButton>
        </div>
      </div>

      {/* Banner thành công */}
      {successBanner && (
        <div
          role="status"
          className="flex items-start justify-between gap-2.5 rounded-card border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 shadow-xs"
        >
          <div className="flex items-start gap-2 min-w-0">
            <CheckOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <p className="font-medium leading-relaxed">{successBanner}</p>
          </div>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            aria-label="Đóng thông báo"
            className="shrink-0 p-0.5 text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <CloseOutlineIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 3 tab: Hộp thư đến | Đã gửi | Thông báo lớp */}
      <div
        role="tablist"
        aria-label="Hộp thư tin nhắn"
        className="grid grid-cols-3 gap-1 rounded-pill border border-line bg-surface p-1 shadow-xs"
      >
        {MESSAGE_TABS.map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.key)}
              className={`min-h-[38px] rounded-pill px-2 text-xs font-semibold transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-teal text-white shadow-xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Danh sách tin nhắn */}
      {loading ? (
        <div className="space-y-2.5 animate-pulse">
          <Card className="p-4 space-y-2">
            <div className="h-4 w-1/2 rounded bg-surface-subtle" />
            <div className="h-3 w-full rounded bg-surface-subtle" />
            <div className="h-3 w-4/5 rounded bg-surface-subtle" />
          </Card>
          <Card className="p-4 space-y-2">
            <div className="h-4 w-1/3 rounded bg-surface-subtle" />
            <div className="h-3 w-full rounded bg-surface-subtle" />
          </Card>
        </div>
      ) : error ? (
        <Card className="p-5 text-center">
          <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không tải được tin nhắn
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{error}</p>
          <SecondaryButton
            onClick={loadMessages}
            className="mt-4 min-h-[38px] px-4 py-1.5 text-xs"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            Thử lại
          </SecondaryButton>
        </Card>
      ) : messages.length === 0 ? (
        <Card className="p-8 text-center">
          <MessageCircleOutlineIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Chưa có tin nhắn nào
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {activeTab === 'inbox'
              ? 'Tin nhắn gửi đến bạn sẽ hiển thị tại đây.'
              : activeTab === 'outbox'
              ? 'Các tin nhắn bạn đã gửi sẽ hiển thị tại đây.'
              : 'Thông báo chung của các lớp bạn phụ trách sẽ hiển thị tại đây.'}
          </p>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {messages.map((msg) => {
            const isInboxUnread = activeTab === 'inbox' && !msg.isRead;

            return (
              <Card
                key={msg.id}
                interactive={isInboxUnread}
                onClick={() => handleMarkRead(msg)}
                className={`p-4 space-y-2 ${
                  isInboxUnread
                    ? 'border-teal/50 bg-mint-canvas/80 cursor-pointer'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {activeTab === 'inbox' && (
                      <span
                        className={`truncate text-xs ${
                          isInboxUnread
                            ? 'font-bold text-ink'
                            : 'font-semibold text-ink-secondary'
                        }`}
                      >
                        Từ: {msg.senderName || 'Người dùng'}
                      </span>
                    )}
                    {activeTab === 'outbox' && (
                      <span className="truncate text-xs font-semibold text-ink">
                        Đến:{' '}
                        {msg.className
                          ? `Lớp ${msg.className}`
                          : msg.receiverName || 'Người nhận'}
                      </span>
                    )}
                    {activeTab === 'class' && (
                      <>
                        {msg.className && (
                          <Badge variant="gold">{msg.className}</Badge>
                        )}
                        <span className="truncate text-xs font-semibold text-ink-secondary">
                          {msg.senderName || 'Giáo viên'}
                        </span>
                      </>
                    )}

                    {isInboxUnread && (
                      <span
                        aria-label="Chưa đọc"
                        className="h-2.5 w-2.5 shrink-0 rounded-full bg-teal"
                      />
                    )}
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-ink-muted">
                    <ClockOutlineIcon className="h-3 w-3" />
                    {formatRelativeTimeVi(msg.createdAt)}
                  </span>
                </div>

                <p
                  className={`whitespace-pre-line text-sm leading-relaxed ${
                    isInboxUnread ? 'font-medium text-ink' : 'text-ink-secondary'
                  }`}
                >
                  {msg.content}
                </p>

                {activeTab === 'inbox' && (
                  <div className="flex items-center justify-between pt-1 text-[11px]">
                    <span
                      className={
                        isInboxUnread
                          ? 'font-semibold text-teal'
                          : 'text-ink-muted'
                      }
                    >
                      {isInboxUnread
                        ? markingId === msg.id
                          ? 'Đang đánh dấu đã đọc...'
                          : 'Chạm để đánh dấu đã đọc'
                        : 'Đã đọc'}
                    </span>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
