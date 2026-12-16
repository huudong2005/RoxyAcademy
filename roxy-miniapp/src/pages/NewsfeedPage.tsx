import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchNewsfeeds } from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  ChevronLeftOutlineIcon,
  ClockOutlineIcon,
  NewspaperOutlineIcon,
  PinOutlineIcon,
  RefreshOutlineIcon,
} from '@/components/icons';
import { Badge, Card, SecondaryButton } from '@/components/ui';
import { useAccountBadge } from '@/context/badgeContext';
import { formatRelativeTimeVi, type NewsfeedDto } from '@/types/academic';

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

export default function NewsfeedPage() {
  const navigate = useNavigate();
  const { markNewsfeedsSeen } = useAccountBadge();

  const [newsfeeds, setNewsfeeds] = useState<NewsfeedDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedNewsIds, setExpandedNewsIds] = useState<Set<number>>(
    () => new Set()
  );

  const loadNewsfeeds = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchNewsfeeds();
      setNewsfeeds(list);
      void markNewsfeedsSeen(list);
    } catch (err: any) {
      setError(extractApiErrorMessage(err, 'Không tải được bảng tin.'));
    } finally {
      setLoading(false);
    }
  }, [markNewsfeedsSeen]);

  useEffect(() => {
    loadNewsfeeds();
  }, [loadNewsfeeds]);

  const toggleNewsExpand = (id: number) => {
    setExpandedNewsIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-3 px-4 pb-28 pt-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('/today')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
        >
          <ChevronLeftOutlineIcon className="h-4 w-4" />
          <span>Quay lại hôm nay</span>
        </button>

        <button
          type="button"
          onClick={loadNewsfeeds}
          disabled={loading}
          className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
        >
          <RefreshOutlineIcon
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
          />
          Làm mới
        </button>
      </div>

      <h2 className="text-base font-bold text-ink">Bảng tin trung tâm</h2>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          <Card className="p-4 space-y-2.5">
            <div className="h-4 w-3/4 rounded bg-surface-subtle" />
            <div className="h-3 w-1/2 rounded bg-surface-subtle" />
            <div className="h-36 rounded-xl bg-surface-subtle" />
            <div className="h-3 w-full rounded bg-surface-subtle" />
            <div className="h-3 w-5/6 rounded bg-surface-subtle" />
          </Card>
          <Card className="p-4 space-y-2.5">
            <div className="h-4 w-2/3 rounded bg-surface-subtle" />
            <div className="h-3 w-1/3 rounded bg-surface-subtle" />
            <div className="h-3 w-full rounded bg-surface-subtle" />
          </Card>
        </div>
      ) : error ? (
        <Card className="p-5 text-center">
          <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không tải được bảng tin
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{error}</p>
          <SecondaryButton
            onClick={loadNewsfeeds}
            className="mt-4 min-h-[38px] px-4 py-1.5 text-xs"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            Thử lại
          </SecondaryButton>
        </Card>
      ) : newsfeeds.length === 0 ? (
        <Card className="p-8 text-center">
          <NewspaperOutlineIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Chưa có bản tin nào
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Các thông báo và tin tức mới từ Roxy Academy sẽ hiển thị tại đây.
          </p>
        </Card>
      ) : (
        newsfeeds.map((item) => {
          const isExpanded = expandedNewsIds.has(item.id);
          const isLong = item.content.length > 140;
          return (
            <Card
              key={item.id}
              interactive
              onClick={() => toggleNewsExpand(item.id)}
              className="overflow-hidden p-4 cursor-pointer"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {item.isPinned && (
                  <Badge variant="gold">
                    <PinOutlineIcon className="h-3 w-3" />
                    Đã ghim
                  </Badge>
                )}
                {item.branchName && (
                  <Badge variant="neutral">{item.branchName}</Badge>
                )}
              </div>

              <h3 className="mt-2 text-base font-bold text-ink leading-snug">
                {item.title}
              </h3>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                {item.createdByName && <span>{item.createdByName}</span>}
                {item.createdByName && <span>•</span>}
                <span className="inline-flex items-center gap-1">
                  <ClockOutlineIcon className="h-3.5 w-3.5" />
                  {formatRelativeTimeVi(item.createdAt)}
                </span>
              </div>

              {item.imageUrl && (
                <div className="mt-3 overflow-hidden rounded-xl border border-line/70 bg-surface-subtle">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    loading="lazy"
                    className="max-h-60 w-full object-cover"
                  />
                </div>
              )}

              <p
                className={`mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-secondary ${
                  isExpanded ? '' : 'line-clamp-3'
                }`}
              >
                {item.content}
              </p>

              {isLong && (
                <span className="mt-2 inline-block text-xs font-semibold text-teal">
                  {isExpanded ? 'Thu gọn' : 'Xem thêm'}
                </span>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
}
