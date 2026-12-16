import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BuildingOutlineIcon,
  CalendarOutlineIcon,
  ChevronRightOutlineIcon,
  LogoutOutlineIcon,
  MailOutlineIcon,
  PhoneOutlineIcon,
} from '@/components/icons';
import { Badge, Card, SecondaryButton } from '@/components/ui';
import { useAuth } from '@/context/authContext';

function getInitials(name?: string | null): string {
  if (!name) return 'GV';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function TeacherAccountPage() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogoutConfirm = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
      setConfirmLogoutOpen(false);
    }
  };

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      {/* Thẻ hồ sơ giáo viên */}
      <Card large className="p-5">
        <div className="flex items-center gap-3.5">
          {user?.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.fullName}
              className="h-14 w-14 shrink-0 rounded-full border border-line object-cover"
            />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-base font-bold text-teal">
              {getInitials(user?.fullName)}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-bold text-ink">
                {user?.fullName || 'Giáo viên'}
              </h2>
              <Badge variant="gold">Giáo viên</Badge>
            </div>
            <p className="mt-1 text-xs text-ink-secondary truncate">
              {user?.branchName || 'Roxy Academy'}
            </p>
          </div>
        </div>
      </Card>

      {/* Thông tin cá nhân chi tiết */}
      <Card className="p-4 space-y-3">
        <h3 className="text-sm font-bold text-ink">Thông tin cá nhân</h3>

        <div className="divide-y divide-line/60 text-xs">
          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="inline-flex items-center gap-2 text-ink-secondary">
              <PhoneOutlineIcon className="h-4 w-4 shrink-0 text-teal" />
              Số điện thoại
            </span>
            <span className="font-semibold text-ink tabular-nums">
              {user?.phoneNumber || 'Chưa cập nhật'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="inline-flex items-center gap-2 text-ink-secondary">
              <MailOutlineIcon className="h-4 w-4 shrink-0 text-teal" />
              Email
            </span>
            <span className="truncate font-semibold text-ink">
              {user?.email || 'Chưa cập nhật'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="inline-flex items-center gap-2 text-ink-secondary">
              <BuildingOutlineIcon className="h-4 w-4 shrink-0 text-teal" />
              Cơ sở
            </span>
            <span className="truncate font-semibold text-ink">
              {user?.branchName || 'Chưa phân công cơ sở'}
            </span>
          </div>
        </div>
      </Card>

      {/* Xin nghỉ phép */}
      <Card
        interactive
        role="button"
        tabIndex={0}
        onClick={() => navigate('/teacher/leave-requests')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            navigate('/teacher/leave-requests');
          }
        }}
        className="p-4 cursor-pointer"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
              <CalendarOutlineIcon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-ink">Xin nghỉ phép</h3>
              <p className="mt-0.5 text-xs text-ink-secondary truncate">
                Xem danh sách và gửi đơn xin nghỉ phép của bạn
              </p>
            </div>
          </div>
          <ChevronRightOutlineIcon className="h-4 w-4 shrink-0 text-ink-muted" />
        </div>
      </Card>

      {/* Đăng xuất (2 bước inline) */}
      <Card className="p-4">
        {!confirmLogoutOpen ? (
          <SecondaryButton
            type="button"
            onClick={() => setConfirmLogoutOpen(true)}
            className="w-full border-rose-200 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
          >
            <LogoutOutlineIcon className="h-4 w-4" />
            Đăng xuất
          </SecondaryButton>
        ) : (
          <div className="space-y-3">
            <p className="text-center text-xs font-medium text-ink-secondary">
              Bạn có chắc chắn muốn đăng xuất khỏi tài khoản giáo viên?
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <SecondaryButton
                type="button"
                disabled={loggingOut}
                onClick={() => setConfirmLogoutOpen(false)}
                className="w-full"
              >
                Hủy
              </SecondaryButton>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogoutConfirm}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-pill bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
              >
                <LogoutOutlineIcon className="h-4 w-4" />
                {loggingOut ? 'Đang thoát...' : 'Xác nhận'}
              </button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
