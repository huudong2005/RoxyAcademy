import React from 'react';
import {
  AwardOutlineIcon,
  BookOutlineIcon,
  CalendarOutlineIcon,
  HomeOutlineIcon,
  UserOutlineIcon,
} from '@/components/icons';

export type TeacherTabKey =
  | '/teacher/today'
  | '/teacher/schedules'
  | '/teacher/homeworks'
  | '/teacher/evaluations'
  | '/teacher/account';

interface TeacherBottomNavBarProps {
  activeTab: TeacherTabKey;
  onSelectTab: (tab: TeacherTabKey) => void;
}

const TEACHER_NAV_TABS: Array<{
  key: TeacherTabKey;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: '/teacher/today', label: 'Hôm nay', Icon: HomeOutlineIcon },
  { key: '/teacher/schedules', label: 'Lịch dạy', Icon: CalendarOutlineIcon },
  { key: '/teacher/homeworks', label: 'Bài tập', Icon: BookOutlineIcon },
  { key: '/teacher/evaluations', label: 'Đánh giá', Icon: AwardOutlineIcon },
  { key: '/teacher/account', label: 'Tài khoản', Icon: UserOutlineIcon },
];

export default function TeacherBottomNavBar({
  activeTab,
  onSelectTab,
}: TeacherBottomNavBarProps) {
  return (
    <nav
      aria-label="Điều hướng chính giáo viên"
      className="fixed bottom-0 left-0 right-0 z-30 border-t border-line bg-surface/95 backdrop-blur px-2 pt-1.5"
      style={{
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom, 0px))',
      }}
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 gap-1">
        {TEACHER_NAV_TABS.map(({ key, label, Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectTab(key)}
              aria-label={label}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-h-[48px] items-center justify-center rounded-xl px-1 py-2 transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.96] cursor-pointer ${
                isActive
                  ? 'bg-gold-soft/80 text-teal'
                  : 'text-ink-muted hover:text-ink-secondary'
              }`}
            >
              <Icon
                className={`h-6 w-6 transition-colors duration-150 ${
                  isActive ? 'text-teal' : 'text-ink-muted'
                }`}
              />
            </button>
          );
        })}
      </div>
    </nav>
  );
}
