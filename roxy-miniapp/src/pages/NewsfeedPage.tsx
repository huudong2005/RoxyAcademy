import React, { useCallback, useEffect, useRef, useState } from 'react';
import { fetchNewsfeeds } from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  ChevronLeftOutlineIcon,
  ChevronRightOutlineIcon,
  ClockOutlineIcon,
  NewspaperOutlineIcon,
  PinOutlineIcon,
  RefreshOutlineIcon,
} from '@/components/icons';
import TeacherTopBar from '@/components/TeacherTopBar';
import TodayTopBar from '@/components/TodayTopBar';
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

interface NewsfeedPageProps {
  topBar?: 'parent' | 'teacher';
}

export default function NewsfeedPage({ topBar = 'parent' }: NewsfeedPageProps) {
  const { markNewsfeedsSeen } = useAccountBadge();

  const [newsfeeds, setNewsfeeds] = useState<NewsfeedDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedNews, setSelectedNews] = useState<NewsfeedDto | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const savedScrollRef = useRef<{ windowY: number; mainTop: number }>({
    windowY: 0,
    mainTop: 0,
  });
  const shouldRestoreScrollRef = useRef(false);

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

  useEffect(() => {
    const mainEl = containerRef.current?.closest('main');
    if (selectedNews) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      if (mainEl) {
        mainEl.scrollTop = 0;
      }
      return;
    }

    if (shouldRestoreScrollRef.current) {
      shouldRestoreScrollRef.current = false;
      const { windowY, mainTop } = savedScrollRef.current;
      requestAnimationFrame(() => {
        window.scrollTo({ top: windowY, behavior: 'auto' });
        if (mainEl) {
          mainEl.scrollTop = mainTop;
        }
      });
    }
  }, [selectedNews]);

  const handleOpenDetail = (item: NewsfeedDto) => {
    const mainEl = containerRef.current?.closest('main');
    savedScrollRef.current = {
      windowY: window.scrollY || document.documentElement.scrollTop || 0,
      mainTop: mainEl ? mainEl.scrollTop : 0,
    };
    setSelectedNews(item);
  };

  const handleBackToList = () => {
    shouldRestoreScrollRef.current = true;
    setSelectedNews(null);
  };

  if (selectedNews) {
    return (
      <div
        ref={containerRef}
        className="tab-content mx-auto flex w-full max-w-lg flex-col gap-3 px-4 pb-28 pt-4"
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBackToList}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-pill border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-teal shadow-xs hover:bg-mint-canvas active:scale-[0.98] transition-transform cursor-pointer"
          >
            <ChevronLeftOutlineIcon className="h-4 w-4" />
            <span>Quay lại bảng tin</span>
          </button>
        </div>

        <Card large className="p-4 sm:p-5 space-y-4">
          {(selectedNews.isPinned || selectedNews.branchName) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedNews.isPinned && (
                <Badge variant="gold">
                  <PinOutlineIcon className="h-3 w-3" />
                  Đã ghim
                </Badge>
              )}
              {selectedNews.branchName && (
                <Badge variant="neutral">{selectedNews.branchName}</Badge>
              )}
            </div>
          )}

          <div className="space-y-2">
            <h1 className="text-lg font-bold text-ink leading-snug break-words">
              {selectedNews.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
              {selectedNews.createdByName && (
                <span>{selectedNews.createdByName}</span>
              )}
              {selectedNews.createdByName && <span>•</span>}
              <span className="inline-flex items-center gap-1">
                <ClockOutlineIcon className="h-3.5 w-3.5" />
                {formatRelativeTimeVi(selectedNews.createdAt)}
              </span>
            </div>
          </div>

          {selectedNews.imageUrl && (
            <div className="overflow-hidden rounded-xl border border-line/70 bg-surface-subtle">
              <img
                src={selectedNews.imageUrl}
                alt={selectedNews.title}
                className="w-full h-auto max-h-[75vh] object-contain"
              />
            </div>
          )}

          <div className="border-t border-line/60 pt-3">
            <p className="whitespace-pre-line break-words text-sm leading-relaxed text-ink-secondary">
              {selectedNews.content}
            </p>
          </div>
        </Card>

        <SecondaryButton
          onClick={handleBackToList}
          className="w-full min-h-[42px] text-xs"
        >
          <ChevronLeftOutlineIcon className="h-4 w-4" />
          <span>Quay lại danh sách bảng tin</span>
        </SecondaryButton>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="tab-content mx-auto flex w-full max-w-lg flex-col gap-3 px-4 pb-28 pt-4"
    >
      {topBar === 'teacher' ? <TeacherTopBar /> : <TodayTopBar />}

      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-ink">Bảng tin trung tâm</h2>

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
        newsfeeds.map((item) => (
          <Card
            key={item.id}
            interactive
            role="button"
            tabIndex={0}
            onClick={() => handleOpenDetail(item)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenDetail(item);
              }
            }}
            className="overflow-hidden p-4 cursor-pointer"
          >
            {(item.isPinned || item.branchName) && (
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
            )}

            <h3 className="mt-2 text-base font-bold text-ink leading-snug break-words">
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

            <p className="mt-3 line-clamp-3 whitespace-pre-line break-words text-sm leading-relaxed text-ink-secondary">
              {item.content}
            </p>

            <div className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-teal">
              <span>Đọc chi tiết</span>
              <ChevronRightOutlineIcon className="h-3.5 w-3.5" />
            </div>
          </Card>
        ))
      )}
    </div>
  );
}