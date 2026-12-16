import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  cancelLeaveRequest,
  fetchTeacherLeaveRequests,
} from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  CalendarOutlineIcon,
  CheckOutlineIcon,
  ChevronLeftOutlineIcon,
  ClockOutlineIcon,
  CloseOutlineIcon,
  RefreshOutlineIcon,
} from '@/components/icons';
import {
  Badge,
  Card,
  PrimaryButton,
  SecondaryButton,
} from '@/components/ui';
import {
  formatDateDdMmYyyy,
  formatRelativeTimeVi,
  getLeaveRequestStatusMeta,
  type LeaveRequestDto,
} from '@/types/academic';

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

export default function TeacherLeaveRequestsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as { createSuccess?: string } | null;

  const [successBanner, setSuccessBanner] = useState<string | null>(
    locationState?.createSuccess || null
  );
  const [actionError, setActionError] = useState<string | null>(null);

  const [requests, setRequests] = useState<LeaveRequestDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  useEffect(() => {
    if (locationState?.createSuccess) {
      setSuccessBanner(locationState.createSuccess);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [locationState?.createSuccess, location.pathname, navigate]);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchTeacherLeaveRequests();
      setRequests(list);
    } catch (err: any) {
      setError(
        extractApiErrorMessage(err, 'Không tải được danh sách đơn xin nghỉ.')
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const handleConfirmCancel = async (id: number) => {
    setActionError(null);
    setSuccessBanner(null);
    setCancellingId(id);
    try {
      const res = await cancelLeaveRequest(id);
      setConfirmCancelId(null);
      setSuccessBanner(res?.message || 'Đã hủy đơn xin nghỉ phép.');
      await loadRequests();
    } catch (err: any) {
      setActionError(
        extractApiErrorMessage(err, 'Không thể hủy đơn xin nghỉ. Vui lòng thử lại.')
      );
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('/teacher/account')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
        >
          <ChevronLeftOutlineIcon className="h-4 w-4" />
          <span>Quay lại tài khoản</span>
        </button>

        <button
          type="button"
          onClick={loadRequests}
          disabled={loading}
          className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
        >
          <RefreshOutlineIcon
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
          />
          Làm mới
        </button>
      </div>

      {/* Header + nút Tạo đơn */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-ink">Đơn xin nghỉ phép</h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Quản lý các đơn xin nghỉ phép của bạn tại trung tâm.
          </p>
        </div>
        <PrimaryButton
          type="button"
          onClick={() => navigate('/teacher/leave-requests/create')}
          className="min-h-[38px] shrink-0 px-3.5 py-1.5 text-xs"
        >
          + Tạo đơn
        </PrimaryButton>
      </div>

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

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-card border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-700"
        >
          <AlertTriangleOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Danh sách đơn */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          <Card className="p-4 space-y-2">
            <div className="h-4 w-1/3 rounded bg-surface-subtle" />
            <div className="h-3 w-full rounded bg-surface-subtle" />
          </Card>
          <Card className="p-4 space-y-2">
            <div className="h-4 w-1/4 rounded bg-surface-subtle" />
            <div className="h-3 w-4/5 rounded bg-surface-subtle" />
          </Card>
        </div>
      ) : error ? (
        <Card className="p-5 text-center">
          <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không tải được danh sách đơn
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{error}</p>
          <SecondaryButton
            onClick={loadRequests}
            className="mt-4 min-h-[38px] px-4 py-1.5 text-xs"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            Thử lại
          </SecondaryButton>
        </Card>
      ) : requests.length === 0 ? (
        <Card className="p-8 text-center">
          <CalendarOutlineIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Chưa có đơn xin nghỉ phép nào
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Nhấn "+ Tạo đơn" để gửi đơn xin nghỉ phép đến quản lý cơ sở.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {requests.map((req) => {
            const statusMeta = getLeaveRequestStatusMeta(req.status);
            const isPending = req.status === 'Pending';
            const isConfirming = confirmCancelId === req.id;
            const isCancelling = cancellingId === req.id;

            return (
              <Card key={req.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-sm font-bold text-ink tabular-nums">
                    <CalendarOutlineIcon className="h-4 w-4 text-teal" />
                    <span>Ngày nghỉ: {formatDateDdMmYyyy(req.leaveDate)}</span>
                  </div>
                  <Badge variant={statusMeta.variant} className="shrink-0">
                    {statusMeta.label}
                  </Badge>
                </div>

                <p className="whitespace-pre-line text-xs leading-relaxed text-ink-secondary">
                  <strong className="text-ink">Lý do:</strong> {req.reason}
                </p>

                {req.reviewNote && (
                  <div className="rounded-xl border border-line/80 bg-surface-subtle px-3 py-2 text-xs text-ink-secondary">
                    <span className="font-semibold text-ink">
                      Ghi chú duyệt{req.reviewedByName ? ` (${req.reviewedByName})` : ''}:{' '}
                    </span>
                    <span>{req.reviewNote}</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 border-t border-line/60 pt-2 text-[11px] text-ink-muted">
                  <span className="inline-flex items-center gap-1">
                    <ClockOutlineIcon className="h-3 w-3" />
                    Gửi {formatRelativeTimeVi(req.createdAt)}
                  </span>

                  {isPending && !isConfirming && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmCancelId(req.id);
                        setActionError(null);
                      }}
                      className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      Hủy đơn
                    </button>
                  )}
                </div>

                {/* Hộp thoại xác nhận hủy đơn inline */}
                {isPending && isConfirming && (
                  <div
                    role="dialog"
                    aria-label="Xác nhận hủy đơn xin nghỉ phép"
                    className="space-y-2.5 rounded-xl border border-rose-200 bg-rose-50/80 p-3"
                  >
                    <p className="text-xs font-medium text-rose-900">
                      Bạn có chắc chắn muốn hủy đơn xin nghỉ ngày{' '}
                      <strong>{formatDateDdMmYyyy(req.leaveDate)}</strong>?
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <SecondaryButton
                        type="button"
                        disabled={isCancelling}
                        onClick={() => setConfirmCancelId(null)}
                        className="min-h-[36px] py-1.5 text-xs"
                      >
                        Không
                      </SecondaryButton>
                      <button
                        type="button"
                        disabled={isCancelling}
                        onClick={() => handleConfirmCancel(req.id)}
                        className="inline-flex min-h-[36px] items-center justify-center rounded-pill bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                      >
                        {isCancelling ? 'Đang hủy...' : 'Xác nhận hủy'}
                      </button>
                    </div>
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
