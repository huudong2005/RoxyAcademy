import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchStudentEvaluations } from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  AwardOutlineIcon,
  ChevronLeftOutlineIcon,
  RefreshOutlineIcon,
  UserOutlineIcon,
} from '@/components/icons';
import { Badge, Card, SecondaryButton } from '@/components/ui';
import { useAuth } from '@/context/authContext';
import {
  formatUtcDateDdMmYyyyVn,
  type EvaluationDto,
} from '@/types/academic';

const MIN_EVALUATION_YEAR = 2024;

function getCurrentVnYear(): number {
  const vnYearStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
  }).format(new Date());
  const parsed = Number(vnYearStr);
  return Number.isFinite(parsed) && parsed >= MIN_EVALUATION_YEAR
    ? parsed
    : MIN_EVALUATION_YEAR;
}

function extractApiErrorMessage(err: any, fallback: string): string {
  const apiMsg = err?.response?.data?.message;
  if (typeof apiMsg === 'string' && apiMsg.trim()) {
    return apiMsg.trim();
  }
  return fallback;
}

export default function EvaluationsPage() {
  const navigate = useNavigate();
  const { activeStudent, studentsLoading } = useAuth();
  const currentVnYear = useMemo(() => getCurrentVnYear(), []);
  const yearOptions = useMemo(() => {
    const years: number[] = [];
    for (let y = currentVnYear; y >= MIN_EVALUATION_YEAR; y -= 1) {
      years.push(y);
    }
    return years;
  }, [currentVnYear]);

  const [selectedYear, setSelectedYear] = useState<number>(currentVnYear);
  const [evaluations, setEvaluations] = useState<EvaluationDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const studentId = activeStudent?.id;

  const loadEvaluations = useCallback(async () => {
    if (!studentId) {
      setEvaluations([]);
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const list = await fetchStudentEvaluations(studentId, selectedYear);
      setEvaluations(list);
    } catch (err: any) {
      setError(
        extractApiErrorMessage(
          err,
          'Không thể tải danh sách đánh giá tháng. Vui lòng thử lại.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [studentId, selectedYear]);

  useEffect(() => {
    if (!studentsLoading && studentId) {
      loadEvaluations();
    } else if (!studentsLoading && !studentId) {
      setEvaluations([]);
      setError('');
    }
  }, [studentsLoading, studentId, loadEvaluations]);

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
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
        >
          <ChevronLeftOutlineIcon className="h-4 w-4" />
          <span>Quay lại hôm nay</span>
        </button>

        <Card large className="p-6 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
            <UserOutlineIcon className="h-6 w-6" />
          </div>
          <Badge variant="neutral">Chưa liên kết học viên</Badge>
          <h2 className="text-base font-bold text-ink">
            Chưa có hồ sơ học viên để xem đánh giá
          </h2>
          <p className="mx-auto max-w-xs text-xs leading-relaxed text-ink-secondary">
            Vui lòng chọn hoặc liên kết hồ sơ học viên với bộ phận giáo vụ Roxy Academy (Hotline: 0326 538 824) để xem nhận xét hàng tháng của bé.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="tab-content mx-auto w-full max-w-lg space-y-4 px-4 pt-4 pb-28">
      <button
        type="button"
        onClick={() => navigate('/today')}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
      >
        <ChevronLeftOutlineIcon className="h-4 w-4" />
        <span>Quay lại hôm nay</span>
      </button>

      {/* Header & bộ lọc năm */}
      <Card large className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              NHẬN XÉT HỌC TẬP
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink">
              Đánh giá tháng của {activeStudent.fullName}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
              Tổng hợp nhận xét định kỳ hằng tháng từ giáo viên phụ trách lớp.
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
            <AwardOutlineIcon className="h-5 w-5" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
          <span className="text-xs font-semibold text-ink-secondary">
            Năm học:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {yearOptions.map((yearOption) => {
              const isSelected = yearOption === selectedYear;
              return (
                <button
                  key={yearOption}
                  type="button"
                  onClick={() => setSelectedYear(yearOption)}
                  className={`min-h-[34px] rounded-pill border px-3.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-teal bg-teal text-white shadow-xs'
                      : 'border-line bg-surface-subtle text-ink-secondary hover:border-line-strong hover:text-ink'
                  }`}
                >
                  Năm {yearOption}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Thông báo lỗi nếu có */}
      {error && (
        <Card className="border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangleOutlineIcon className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-rose-900">
                Không thể tải đánh giá tháng
              </p>
              <p className="mt-0.5 leading-relaxed">{error}</p>
            </div>
          </div>
          <SecondaryButton
            onClick={loadEvaluations}
            disabled={loading}
            className="w-full min-h-[38px] py-2 text-xs border-rose-200 text-rose-700 hover:bg-rose-100"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            <span>Thử lại</span>
          </SecondaryButton>
        </Card>
      )}

      {/* Danh sách đánh giá */}
      {loading ? (
        <div className="space-y-3">
          <Card className="p-5 animate-pulse space-y-3">
            <div className="h-4 w-48 rounded bg-line" />
            <div className="h-3 w-56 rounded bg-line" />
            <div className="h-20 w-full rounded-card bg-surface-subtle" />
          </Card>
          <Card className="p-5 animate-pulse space-y-3">
            <div className="h-4 w-44 rounded bg-line" />
            <div className="h-3 w-52 rounded bg-line" />
            <div className="h-20 w-full rounded-card bg-surface-subtle" />
          </Card>
        </div>
      ) : evaluations.length === 0 && !error ? (
        <Card className="p-6 text-center space-y-2">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface-subtle text-ink-muted">
            <AwardOutlineIcon className="h-5 w-5" />
          </div>
          <p className="text-xs font-medium text-ink-secondary">
            Chưa có đánh giá nào cho bé trong năm {selectedYear}.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {evaluations.map((item) => {
            const achievementsText = item.achievements?.trim() || '';
            const improvementsText = item.improvements?.trim() || '';

            return (
              <Card key={item.id} className="p-5 space-y-3.5">
                <div className="border-b border-line/70 pb-3">
                  <h3 className="text-sm font-bold text-teal">
                    Tháng {item.month}/{item.year} – Lớp {item.className}
                  </h3>
                  <p className="mt-1 text-xs text-ink-secondary">
                    Giáo viên: {item.teacherName} · Gửi ngày{' '}
                    {formatUtcDateDdMmYyyyVn(item.updatedAt)}
                  </p>
                </div>

                {achievementsText && (
                  <div className="rounded-card border border-emerald-200/80 bg-emerald-50/60 p-3.5 space-y-1.5">
                    <p className="text-xs font-bold text-emerald-800">
                      Thành tựu của bé
                    </p>
                    <p className="text-xs leading-relaxed text-ink whitespace-pre-line">
                      {achievementsText}
                    </p>
                  </div>
                )}

                {improvementsText && (
                  <div className="rounded-card border border-amber-200/80 bg-amber-50/60 p-3.5 space-y-1.5">
                    <p className="text-xs font-bold text-amber-800">
                      Bé cần cải thiện
                    </p>
                    <p className="text-xs leading-relaxed text-ink whitespace-pre-line">
                      {improvementsText}
                    </p>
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
