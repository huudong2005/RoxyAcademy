import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { fetchMyNotifications, fetchNewsfeeds } from '@/api/academicApi';
import { useAuth } from '@/context/authContext';
import type { NewsfeedDto } from '@/types/academic';

export const LAST_SEEN_NEWS_ID_KEY = 'roxy_miniapp_last_seen_news_id';

interface BadgeContextValue {
  hasNewBadge: boolean;
  refreshBadge: () => Promise<void>;
  markNewsfeedsSeen: (newsfeeds?: NewsfeedDto[]) => Promise<void>;
}

const BadgeContext = createContext<BadgeContextValue | null>(null);

function getMaxNewsfeedId(list: NewsfeedDto[]): number {
  let maxId = 0;
  for (const item of list) {
    if (item && typeof item.id === 'number' && Number.isFinite(item.id) && item.id > maxId) {
      maxId = item.id;
    }
  }
  return maxId;
}

function readSavedNewsWatermark(): number | null {
  try {
    const raw = window.localStorage.getItem(LAST_SEEN_NEWS_ID_KEY);
    if (raw === null) return null;
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeSavedNewsWatermark(id: number): void {
  try {
    window.localStorage.setItem(LAST_SEEN_NEWS_ID_KEY, String(id));
  } catch {
    // Bỏ qua nếu localStorage bị khóa hoặc hết dung lượng
  }
}

export function BadgeProvider({ children }: { children: React.ReactNode }) {
  const { initializing, isAuthenticated } = useAuth();
  const [hasUnreadNotifications, setHasUnreadNotifications] = useState(false);
  const [hasNewNewsfeed, setHasNewNewsfeed] = useState(false);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (!isAuthenticated) {
      requestSeqRef.current += 1;
      setHasUnreadNotifications(false);
      setHasNewNewsfeed(false);
    }
  }, [isAuthenticated]);

  const refreshBadge = useCallback(async () => {
    if (initializing || !isAuthenticated) return;

    const seq = ++requestSeqRef.current;
    const [notifResult, newsResult] = await Promise.all([
      fetchMyNotifications(true)
        .then((value) => ({ ok: true as const, value }))
        .catch(() => ({ ok: false as const })),
      fetchNewsfeeds()
        .then((value) => ({ ok: true as const, value }))
        .catch(() => ({ ok: false as const })),
    ]);

    if (seq !== requestSeqRef.current) return;

    if (notifResult.ok) {
      setHasUnreadNotifications(notifResult.value.length > 0);
    }

    if (newsResult.ok) {
      const maxId = getMaxNewsfeedId(newsResult.value);
      if (maxId <= 0) {
        setHasNewNewsfeed(false);
      } else {
        const saved = readSavedNewsWatermark();
        if (saved === null) {
          // Lần đầu (hoặc giá trị cũ không hợp lệ): lưu mốc hiện tại và không bật chấm
          writeSavedNewsWatermark(maxId);
          setHasNewNewsfeed(false);
        } else {
          setHasNewNewsfeed(maxId > saved);
        }
      }
    }
  }, [initializing, isAuthenticated]);

  const markNewsfeedsSeen = useCallback(
    async (newsfeeds?: NewsfeedDto[]) => {
      if (newsfeeds && newsfeeds.length > 0) {
        const maxId = getMaxNewsfeedId(newsfeeds);
        if (maxId > 0) {
          const saved = readSavedNewsWatermark() ?? 0;
          writeSavedNewsWatermark(Math.max(saved, maxId));
        }
      }
      await refreshBadge();
    },
    [refreshBadge]
  );

  const hasNewBadge = isAuthenticated && (hasUnreadNotifications || hasNewNewsfeed);

  return (
    <BadgeContext.Provider
      value={{
        hasNewBadge,
        refreshBadge,
        markNewsfeedsSeen,
      }}
    >
      {children}
    </BadgeContext.Provider>
  );
}

export function useAccountBadge(): BadgeContextValue {
  const ctx = useContext(BadgeContext);
  if (!ctx) {
    throw new Error('useAccountBadge must be used within BadgeProvider');
  }
  return ctx;
}
