import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchStudentMonthlyStars } from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  AwardOutlineIcon,
  CalendarOutlineIcon,
  ChevronLeftOutlineIcon,
  ChevronRightOutlineIcon,
  ClockOutlineIcon,
  RefreshOutlineIcon,
  StarIcon,
  UserOutlineIcon,
} from '@/components/icons';
import { Badge, Card, SecondaryButton } from '@/components/ui';
import { useAuth } from '@/context/authContext';
import {
  formatDateDdMmYyyy,
  formatTimeRange,
  getCurrentVnYearMonth,
  type StudentMonthlyStarsResponse,
} from '@/types/academic';

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

function extractApiErrorMessage(err: any, fallback: string): string {
  const apiMsg = err?.response?.data?.message;
  if (typeof apiMsg === 'string' && apiMsg.trim()) {
    return apiMsg.trim();
  }
  return fallback;
}

function formatAverage(val?: number | null): string {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : 0;
  return num.toFixed(1);
}

export default function EvaluationsPage() {
  const navigate = useNavigate();
  const { activeStudent, studentsLoading } = useAuth();
  const currentVn = useMemo(() => getCurrentVnYearMonth(), []);

  const [year, setYear] = useState<number>(currentVn.year);
  const [month, setMonth] = useState<number>(currentVn.month);
  const [data, setData] = useState<StudentMonthlyStarsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);

  const studentId = activeStudent?.id;

  const loadStars = useCallback(async () => {
    const requestId = ++requestIdRef.current;

    if (!studentId) {
      setData(null);
      setError('');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await fetchStudentMonthlyStars(studentId, year, month);
      if (requestId !== requestIdRef.current) return;
      setData(res);
    } catch (err: any) {
      if (requestId !== requestIdRef.current) return;
      setError(
        extractApiErrorMessage(
          err,
          'Không thể tải đánh giá sao của bé. Vui lòng thử lại.'
        )
      );
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [studentId, year, month]);

  useEffect(() => {
    setData(null);
    setError('');
    if (!studentsLoading && studentId) {
      loadStars();
    }
  }, [studentsLoading, studentId, loadStars]);

  const handlePrevMonth = () => {
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  if (studentsLoading) {
    return (
      <div className="tab-content mx-auto w-full max-w-lg space-y-4 px-4 pt-4 pb-28">
        <Card large className="p-5 animate-pulse space-y-3">
          <div className="h-3 w-28 rounded bg-line" />
          <div className="h-6 w-48 rounded bg-line" />
          <div className="h-10 w-full rounded-card bg-surface-subtle" />
        </Card>
        <Card className="p-5 animate-pulse space-y-3">
          <div className="h-4 w-40 rounded bg-line" />
          <div className="h-24 w-full rounded-card bg-surface-subtle" />
        </Card>
      </div>
    );
  }

  if (!activeStudent) {
    return (
      <div className="tab-content mx-auto w-full max-w-lg space-y-4 px-4 pt-4 pb-28">
        <button
          type="button"
          onClick={() => navigate('/today')}
          aria-label="Quay lại hôm nay"
          title="Quay lại hôm nay"
          className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-line bg-surface text-teal shadow-xs hover:border-line-strong hover:bg-mint-canvas active:scale-95 transition-[transform,background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/30 cursor-pointer"
        >
          <ChevronLeftOutlineIcon className="h-5 w-5" />
        </button>

        <Card large className="p-6 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
            <UserOutlineIcon className="h-6 w-6" />
          </div>
          <Badge variant="neutral">Chưa liên kết học viên</Badge>
          <h2 className="text-base font-bold text-ink">
            Tài khoản chưa liên kết hồ sơ học viên
          </h2>
          <p className="mx-auto max-w-xs text-xs leading-relaxed text-ink-secondary">
            Vui lòng liên hệ bộ phận giáo vụ Roxy Academy (Hotline: 0326 538 824) để liên kết số điện thoại Zalo với hồ sơ học tập của bé.
          </p>
        </Card>
      </div>
    );
  }

  const monthLabel = `${String(month).padStart(2, '0')}/${year}`;
  const sessions = data?.sessions || [];

  return (
    <div className="tab-content mx-auto w-full max-w-lg space-y-4 px-4 pt-4 pb-28">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('/today')}
          aria-label="Quay lại hôm nay"
          title="Quay lại hôm nay"
          className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-line bg-surface text-teal shadow-xs hover:border-line-strong hover:bg-mint-canvas active:scale-95 transition-[transform,background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/30 cursor-pointer"
        >
          <ChevronLeftOutlineIcon className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={loadStars}
          disabled={loading}
          aria-label="Làm mới"
          title="Làm mới"
          className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-line bg-surface text-teal shadow-xs hover:border-line-strong hover:bg-mint-canvas active:scale-95 transition-[transform,background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/30 disabled:opacity-60 disabled:pointer-events-none cursor-pointer"
        >
          <RefreshOutlineIcon
            className={`h-5 w-5 ${loading ? 'animate-spin' : ''}`}
          />
        </button>
      </div>

      {/* Header + Chọn tháng/năm + Tổng kết sao tháng */}
      <Card large className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              ĐÁNH GIÁ SAO CỦA BÉ
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink truncate">
              {activeStudent.fullName}
            </h2>
            <p className="mt-0.5 text-xs text-ink-secondary">
              Tổng hợp sao và nhận xét giáo viên từng buổi học trong tháng.
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
            <AwardOutlineIcon className="h-5 w-5" />
          </div>
        </div>

        {/* Bộ chuyển tháng/năm */}
        <div className="flex items-center justify-between gap-2 rounded-card border border-line bg-surface-subtle p-1.5">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Tháng trước"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-teal hover:bg-surface active:scale-95 transition-transform cursor-pointer"
          >
            <ChevronLeftOutlineIcon className="h-4 w-4" />
          </button>

          <p className="text-xs font-bold text-ink tabular-nums">
            Tháng {monthLabel}
          </p>

          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Tháng sau"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-teal hover:bg-surface active:scale-95 transition-transform cursor-pointer"
          >
            <ChevronRightOutlineIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Thẻ tổng kết tháng: Tổng sao tháng, Số buổi được chấm, Sao trung bình */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-card border border-gold/40 bg-gold-soft/50 p-3 text-center">
            <p className="text-[11px] font-medium text-teal">Tổng sao tháng</p>
            <p className="mt-1 inline-flex items-center justify-center gap-1 text-base font-bold text-teal tabular-nums">
              <StarIcon filled className="h-4 w-4 text-[#D9A441]" />
              {loading ? '—' : data?.totalStars ?? 0}
            </p>
          </div>

          <div className="rounded-card border border-line/80 bg-surface-subtle p-3 text-center">
            <p className="text-[11px] font-medium text-ink-muted">
              Buổi được chấm
            </p>
            <p className="mt-1 text-base font-bold text-ink tabular-nums">
              {loading ? '—' : data?.evaluatedSessions ?? 0}
            </p>
          </div>

          <div className="rounded-card border border-line/80 bg-surface-subtle p-3 text-center">
            <p className="text-[11px] font-medium text-ink-muted">
              Sao trung bình
            </p>
            <p className="mt-1 text-base font-bold text-ink tabular-nums">
              {loading ? '—' : formatAverage(data?.averageStars)}
            </p>
          </div>
        </div>
      </Card>

      {/* Danh sách đánh giá từng buổi trong tháng */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          <Card className="p-4 space-y-2.5">
            <div className="h-4 w-1/2 rounded bg-surface-subtle" />
            <div className="h-3 w-1/3 rounded bg-surface-subtle" />
            <div className="h-12 w-full rounded-xl bg-surface-subtle" />
          </Card>
          <Card className="p-4 space-y-2.5">
            <div className="h-4 w-2/5 rounded bg-surface-subtle" />
            <div className="h-3 w-1/4 rounded bg-surface-subtle" />
          </Card>
        </div>
      ) : error ? (
        <Card className="p-5 text-center">
          <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không thể tải đánh giá sao
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{error}</p>
          <SecondaryButton
            onClick={loadStars}
            className="mt-4 min-h-[38px] px-4 py-1.5 text-xs"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            Thử lại
          </SecondaryButton>
        </Card>
      ) : sessions.length === 0 ? (
        <Card className="p-8 text-center">
          <StarIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Chưa có buổi học nào được chấm sao trong tháng {monthLabel}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Khi giáo viên chấm sao sau buổi học, kết quả và nhận xét sẽ hiển thị tại đây.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {sessions.map((s) => (
            <Card key={s.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-teal truncate">
                    {s.className}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary">
                    <span className="inline-flex items-center gap-1 font-medium text-ink tabular-nums">
                      <CalendarOutlineIcon className="h-3.5 w-3.5 text-teal" />
                      {formatDateDdMmYyyy(s.studyDate)}
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <ClockOutlineIcon className="h-3.5 w-3.5 text-teal" />
                      {formatTimeRange(s.startTime, s.endTime)}
                    </span>
                  </div>
                </div>
                <Badge variant="gold" className="shrink-0 tabular-nums">
                  {s.stars}/5 sao
                </Badge>
              </div>

              {/* Hàng 5 sao gold */}
              <div
                className="flex items-center gap-1"
                aria-label={`${s.stars} trên 5 sao`}
              >
                {STAR_VALUES.map((v) => {
                  const filled = v <= s.stars;
                  return (
                    <StarIcon
                      key={v}
                      filled={filled}
                      className={`h-4 w-4 ${
                        filled ? 'text-[#D9A441]' : 'text-gray-300'
                      }`}
                    />
                  );
                })}
              </div>

              {/* Nhận xét của giáo viên (luôn hiển thị rõ ngay dưới buổi học) */}
              {s.comment && s.comment.trim() ? (
                <div className="rounded-xl border border-line/70 bg-surface-subtle p-3 space-y-1">
                  <p className="text-[11px] font-semibold text-teal">
                    Nhận xét của giáo viên
                  </p>
                  <p className="whitespace-pre-line text-xs leading-relaxed text-ink">
                    {s.comment.trim()}
                  </p>
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-line/80 bg-surface-subtle/60 px-3 py-2.5 text-xs italic text-ink-muted">
                  Giáo viên chưa nhận xét
                </p>
              )}

              {s.teacherName && (
                <p className="text-[11px] text-ink-muted">
                  Giáo viên chấm:{' '}
                  <strong className="text-ink-secondary">{s.teacherName}</strong>
                </p>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
