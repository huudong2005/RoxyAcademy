import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createTeacherLeaveRequest } from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  ChevronLeftOutlineIcon,
} from '@/components/icons';
import { Card, PrimaryButton } from '@/components/ui';
import { toLocalYyyyMmDd } from '@/types/academic';

const MAX_REASON_LEN = 500;

function extractApiErrorMessage(err: any, fallback: string): string {
  const data = err?.response?.data;
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message.trim();
  }
  if (data?.errors && typeof data.errors === 'object') {
    const firstKey = Object.keys(data.errors)[0];
    const firstVal = firstKey ? data.errors[firstKey] : null;
    if (Array.isArray(firstVal) && typeof firstVal[0] === 'string') {
      return firstVal[0];
    }
  }
  if (typeof err?.message === 'string' && err.message.trim()) {
    return err.message.trim();
  }
  return fallback;
}

export default function TeacherLeaveRequestCreatePage() {
  const navigate = useNavigate();
  const todayStr = toLocalYyyyMmDd(new Date());

  const [leaveDate, setLeaveDate] = useState(todayStr);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const trimmedDate = leaveDate.trim();
    const trimmedReason = reason.trim();

    if (!trimmedDate) {
      setSubmitError('Vui lòng chọn ngày xin nghỉ.');
      return;
    }
    if (!trimmedReason) {
      setSubmitError('Vui lòng nhập lý do xin nghỉ.');
      return;
    }
    if (trimmedReason.length > MAX_REASON_LEN) {
      setSubmitError(
        `Lý do xin nghỉ không được vượt quá ${MAX_REASON_LEN} ký tự.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await createTeacherLeaveRequest({
        leaveDate: trimmedDate,
        reason: trimmedReason,
      });
      navigate('/teacher/leave-requests', {
        replace: true,
        state: {
          createSuccess:
            res?.message || 'Đã gửi đơn xin nghỉ phép thành công!',
        },
      });
    } catch (err: any) {
      setSubmitError(
        extractApiErrorMessage(
          err,
          'Không thể gửi đơn xin nghỉ phép. Vui lòng thử lại.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      <button
        type="button"
        onClick={() => navigate('/teacher/leave-requests')}
        className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
      >
        <ChevronLeftOutlineIcon className="h-4 w-4" />
        <span>Quay lại đơn xin nghỉ phép</span>
      </button>

      <div>
        <h2 className="text-lg font-bold text-ink">Tạo đơn xin nghỉ phép</h2>
        <p className="mt-0.5 text-xs text-ink-secondary">
          Đơn sẽ được gửi đến quản lý cơ sở để duyệt và sắp xếp giáo viên dạy thay nếu cần.
        </p>
      </div>

      <Card className="p-4">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="teacher-leave-date"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Ngày xin nghỉ <span className="text-rose-600">*</span>
            </label>
            <input
              id="teacher-leave-date"
              type="date"
              required
              value={leaveDate}
              disabled={submitting}
              onChange={(e) => {
                setLeaveDate(e.target.value);
                setSubmitError(null);
              }}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="teacher-leave-reason"
                className="text-xs font-semibold text-ink-secondary"
              >
                Lý do xin nghỉ <span className="text-rose-600">*</span>
              </label>
              <span className="text-[11px] text-ink-muted tabular-nums">
                {reason.length}/{MAX_REASON_LEN}
              </span>
            </div>
            <textarea
              id="teacher-leave-reason"
              rows={4}
              maxLength={MAX_REASON_LEN}
              required
              value={reason}
              disabled={submitting}
              onChange={(e) => {
                setReason(e.target.value);
                setSubmitError(null);
              }}
              placeholder="Nhập lý do xin nghỉ phép..."
              className="w-full resize-none rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            />
          </div>

          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            >
              <AlertTriangleOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{submitError}</span>
            </div>
          )}

          <PrimaryButton
            type="submit"
            disabled={submitting}
            className="w-full"
          >
            {submitting ? 'Đang gửi đơn...' : 'Gửi đơn xin nghỉ'}
          </PrimaryButton>
        </form>
      </Card>
    </div>
  );
}
