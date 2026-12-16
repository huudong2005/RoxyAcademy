import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  BellOutlineIcon,
  HomeOutlineIcon,
  MessageCircleOutlineIcon,
  NewspaperOutlineIcon,
} from '@/components/icons';
import { useAccountBadge } from '@/context/badgeContext';

type TeacherTopPath =
  | '/teacher/today'
  | '/teacher/newsfeed'
  | '/teacher/messages'
  | '/teacher/notifications';

const TEACHER_TOP_NAV_ITEMS: Array<{
  path: TeacherTopPath;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { path: '/teacher/today', label: 'Trang chủ', Icon: HomeOutlineIcon },
  { path: '/teacher/newsfeed', label: 'Bản tin', Icon: NewspaperOutlineIcon },
  {
    path: '/teacher/messages',
    label: 'Tin nhắn',
    Icon: MessageCircleOutlineIcon,
  },
  {
    path: '/teacher/notifications',
    label: 'Thông báo',
    Icon: BellOutlineIcon,
  },
];

export default function TeacherTopBar() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { unreadNotificationsCount } = useAccountBadge();

  return (
    <nav
      aria-label="Điều hướng nhanh giáo viên"
      className="grid grid-cols-4 gap-1.5 rounded-card border border-line/80 bg-surface p-1.5 shadow-card"
    >
      {TEACHER_TOP_NAV_ITEMS.map(({ path, label, Icon }) => {
        const isActive = pathname === path;
        return (
          <button
            key={path}
            type="button"
            onClick={() => navigate(path)}
            aria-label={label}
            aria-current={isActive ? 'page' : undefined}
            className={`flex min-h-[44px] items-center justify-center rounded-xl transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.96] cursor-pointer ${
              isActive
                ? 'bg-teal text-white shadow-xs'
                : 'text-ink-secondary hover:bg-mint-canvas hover:text-teal'
            }`}
          >
            <span className="relative inline-flex items-center justify-center">
              <Icon className="h-5 w-5" />
              {path === '/teacher/notifications' &&
                unreadNotificationsCount > 0 && (
                  <span
                    aria-label={`${unreadNotificationsCount} thông báo chưa đọc`}
                    className="absolute -right-2.5 -top-2 inline-flex min-w-[18px] items-center justify-center rounded-pill bg-rose-500 px-1 py-0.5 text-[10px] font-bold leading-none text-white shadow-xs tabular-nums"
                  >
                    {unreadNotificationsCount > 99
                      ? '99+'
                      : unreadNotificationsCount}
                  </span>
                )}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
