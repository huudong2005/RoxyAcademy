import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BellOutlineIcon,
  GraduationCapOutlineIcon,
  HomeOutlineIcon,
  NewspaperOutlineIcon,
} from '@/components/icons';
import { useAccountBadge } from '@/context/badgeContext';

const TOP_NAV_ITEMS: Array<{
  path: '/today' | '/newsfeed' | '/courses' | '/notifications';
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { path: '/today', label: 'Trang chủ', Icon: HomeOutlineIcon },
  { path: '/newsfeed', label: 'Bảng tin', Icon: NewspaperOutlineIcon },
  { path: '/courses', label: 'Khóa học', Icon: GraduationCapOutlineIcon },
  { path: '/notifications', label: 'Thông báo', Icon: BellOutlineIcon },
];

function isTopNavActive(
  itemPath: '/today' | '/newsfeed' | '/courses' | '/notifications',
  pathname: string
): boolean {
  if (itemPath === '/today') {
    return pathname === '/' || pathname === '/today';
  }
  return pathname === itemPath;
}

export default function TodayTopBar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { unreadNotificationsCount } = useAccountBadge();

  return (
    <nav
      aria-label="Điều hướng nhanh"
      className="grid grid-cols-4 gap-1.5 rounded-card border border-line/80 bg-surface p-1.5 shadow-card"
    >
      {TOP_NAV_ITEMS.map(({ path, label, Icon }) => {
        const isActive = isTopNavActive(path, pathname);
        return (
          <button
            key={path}
            type="button"
            onClick={() => navigate(path)}
            aria-label={label}
            aria-current={isActive ? 'page' : undefined}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.96] cursor-pointer ${
              isActive
                ? 'bg-teal text-white shadow-xs'
                : 'text-ink-secondary hover:bg-mint-canvas hover:text-teal'
            }`}
          >
            <span className="relative inline-flex items-center justify-center">
              <Icon className="h-5 w-5" />
              {path === '/notifications' && unreadNotificationsCount > 0 && (
                <span
                  aria-label={`${unreadNotificationsCount} thông báo chưa đọc`}
                  className="absolute -right-2.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-pill bg-rose-500 px-1 py-0.5 text-[10px] font-bold leading-none text-white shadow-xs tabular-nums"
                >
                  {unreadNotificationsCount > 99
                    ? '99+'
                    : unreadNotificationsCount}
                </span>
              )}
            </span>
            <span className="max-w-full truncate whitespace-nowrap text-[10px] font-semibold leading-tight">
              {label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
