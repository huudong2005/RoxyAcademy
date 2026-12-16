import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchClassMonthlyStars,
  fetchStudentMonthlyStars,
  fetchTeacherClasses,
} from '@/api/academicApi';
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
import {
  formatDateDdMmYyyy,
  formatTimeRange,
  type ClassDto,
  type ClassStudentMonthlyStarsDto,
  type StudentMonthlyStarsResponse,
} from '@/types/academic';

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

function getCurrentVnYearMonth(): { year: number; month: number } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year =
    Number(parts.find((p) => p.type === 'year')?.value) || now.getFullYear();
  const month =
    Number(parts.find((p) => p.type === 'month')?.value) || now.getMonth() + 1;
  return { year, month };
}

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

function formatAverage(val?: number | null): string {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : 0;
  return num.toFixed(1);
}

export default function TeacherEvaluationsPage() {
  const currentVn = useMemo(() => getCurrentVnYearMonth(), []);
  const [year, setYear] = useState(currentVn.year);
  const [month, setMonth] = useState(currentVn.month);

  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [classesLoading, setClassesLoading] = useState(true);
  const [classesError, setClassesError] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);

  const [students, setStudents] = useState<ClassStudentMonthlyStarsDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Chi tiết 1 học viên trong tháng
  const [selectedStudent, setSelectedStudent] =
    useState<ClassStudentMonthlyStarsDto | null>(null);
  const [studentDetail, setStudentDetail] =
    useState<StudentMonthlyStarsResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    setClassesLoading(true);
    setClassesError(null);
    try {
      const list = await fetchTeacherClasses();
      setClasses(list);
      setSelectedClassId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list.length > 0 ? list[0].id : null;
      });
    } catch (err: any) {
      setClassesError(
        extractApiErrorMessage(err, 'Không thể tải danh sách lớp dạy.')
      );
    } finally {
      setClassesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const loadClassMonthlyStars = useCallback(async () => {
    if (!selectedClassId) {
      setStudents([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchClassMonthlyStars(selectedClassId, year, month);
      const sorted = [...data.students].sort((a, b) => {
        if (b.totalStars !== a.totalStars) return b.totalStars - a.totalStars;
        if (b.averageStars !== a.averageStars) {
          return b.averageStars - a.averageStars;
        }
        return (a.studentName || '').localeCompare(b.studentName || '', 'vi');
      });
      setStudents(sorted);
    } catch (err: any) {
      setError(
        extractApiErrorMessage(
          err,
          'Không thể tải bảng tổng sao học viên của lớp.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [selectedClassId, year, month]);

  useEffect(() => {
    if (selectedClassId) {
      loadClassMonthlyStars();
    }
  }, [selectedClassId, loadClassMonthlyStars]);

  const loadStudentDetail = useCallback(
    async (stu: ClassStudentMonthlyStarsDto) => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const data = await fetchStudentMonthlyStars(stu.studentId, year, month);
        setStudentDetail(data);
      } catch (err: any) {
        setDetailError(
          extractApiErrorMessage(
            err,
            'Không thể tải chi tiết sao từng buổi của học viên.'
          )
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [year, month]
  );

  useEffect(() => {
    if (selectedStudent) {
      loadStudentDetail(selectedStudent);
    }
  }, [selectedStudent, loadStudentDetail]);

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

  const selectedClass = classes.find((c) => c.id === selectedClassId) || null;
  const monthLabel = `${String(month).padStart(2, '0')}/${year}`;

  // ==================== CHI TIẾT SAO TỪNG BUỔI CỦA 1 HỌC VIÊN ====================
  if (selectedStudent) {
    const sessions = studentDetail?.sessions || [];
    return (
      <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedStudent(null);
              setStudentDetail(null);
              setDetailError(null);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
          >
            <ChevronLeftOutlineIcon className="h-4 w-4" />
            <span>Quay lại bảng tổng sao</span>
          </button>

          <button
            type="button"
            onClick={() => loadStudentDetail(selectedStudent)}
            disabled={detailLoading}
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
          >
            <RefreshOutlineIcon
              className={`h-3.5 w-3.5 ${detailLoading ? 'animate-spin' : ''}`}
            />
            Làm mới
          </button>
        </div>

        <Card large className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                CHI TIẾT SAO THÁNG {monthLabel}
              </p>
              <h2 className="mt-1 text-lg font-bold text-ink truncate">
                {selectedStudent.studentName}
              </h2>
              {selectedClass && (
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Lớp: {selectedClass.className}
                </p>
              )}
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-[#D9A441]">
              <StarIcon filled className="h-5 w-5" />
            </div>
          </div>

          {/* 3 chỉ số tổng kết tháng */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-card border border-gold/40 bg-gold-soft/50 p-3 text-center">
              <p className="text-[11px] font-medium text-teal">Tổng sao</p>
              <p className="mt-1 text-base font-bold text-teal tabular-nums">
                {studentDetail?.totalStars ?? selectedStudent.totalStars}
              </p>
            </div>
            <div className="rounded-card border border-line/80 bg-surface-subtle p-3 text-center">
              <p className="text-[11px] font-medium text-ink-muted">Số buổi</p>
              <p className="mt-1 text-base font-bold text-ink tabular-nums">
                {studentDetail?.evaluatedSessions ??
                  selectedStudent.evaluatedSessions}
              </p>
            </div>
            <div className="rounded-card border border-line/80 bg-surface-subtle p-3 text-center">
              <p className="text-[11px] font-medium text-ink-muted">Trung bình</p>
              <p className="mt-1 text-base font-bold text-ink tabular-nums">
                {formatAverage(
                  studentDetail?.averageStars ?? selectedStudent.averageStars
                )}
              </p>
            </div>
          </div>
        </Card>

        {detailLoading ? (
          <div className="space-y-2.5 animate-pulse">
            <Card className="p-4 space-y-2">
              <div className="h-4 w-1/2 rounded bg-surface-subtle" />
              <div className="h-3 w-full rounded bg-surface-subtle" />
            </Card>
            <Card className="p-4 space-y-2">
              <div className="h-4 w-2/5 rounded bg-surface-subtle" />
              <div className="h-3 w-4/5 rounded bg-surface-subtle" />
            </Card>
          </div>
        ) : detailError ? (
          <Card className="p-5 text-center">
            <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
            <p className="mt-2 text-sm font-semibold text-ink">
              Không tải được chi tiết buổi học
            </p>
            <p className="mt-1 text-xs text-ink-secondary">{detailError}</p>
            <SecondaryButton
              onClick={() => loadStudentDetail(selectedStudent)}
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
                      <span className="inline-flex items-center gap-1 tabular-nums">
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

                {/* Hàng 5 sao */}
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

                {s.comment && (
                  <p className="whitespace-pre-line rounded-xl border border-line/70 bg-surface-subtle p-3 text-xs leading-relaxed text-ink">
                    {s.comment}
                  </p>
                )}

                {s.teacherName && (
                  <p className="text-[11px] text-ink-muted">
                    Giáo viên chấm: <strong className="text-ink-secondary">{s.teacherName}</strong>
                  </p>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ==================== BẢNG TỔNG SAO HỌC VIÊN THEO LỚP & THÁNG ====================
  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      <Card large className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              ĐÁNH GIÁ SAO TỪNG BUỔI
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink">
              Tổng sao học viên
            </h2>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
            <AwardOutlineIcon className="h-5 w-5" />
          </div>
        </div>

        {/* Chọn lớp */}
        <div>
          <label
            htmlFor="stars-class-select"
            className="mb-1 block text-xs font-semibold text-ink-secondary"
          >
            Chọn lớp học
          </label>
          {classesError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <p>{classesError}</p>
              <button
                type="button"
                onClick={loadClasses}
                className="mt-1.5 inline-flex items-center gap-1 font-semibold underline cursor-pointer"
              >
                <RefreshOutlineIcon className="h-3.5 w-3.5" />
                Thử lại
              </button>
            </div>
          ) : (
            <select
              id="stars-class-select"
              value={selectedClassId ?? ''}
              disabled={classesLoading || classes.length === 0}
              onChange={(e) => {
                const val = Number(e.target.value);
                setSelectedClassId(Number.isInteger(val) && val > 0 ? val : null);
              }}
              className="w-full min-h-[42px] rounded-xl border border-line bg-surface-subtle px-3.5 py-2 text-xs font-medium text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:opacity-60"
            >
              {classesLoading ? (
                <option value="">Đang tải danh sách lớp...</option>
              ) : classes.length === 0 ? (
                <option value="">Chưa có lớp phụ trách</option>
              ) : (
                classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.className}
                  </option>
                ))
              )}
            </select>
          )}
        </div>

        {/* Chọn tháng/năm */}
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
      </Card>

      {/* Danh sách học viên */}
      {classesLoading || loading ? (
        <div className="space-y-2.5 animate-pulse">
          <Card className="p-4">
            <div className="h-5 w-1/2 rounded bg-surface-subtle" />
          </Card>
          <Card className="p-4">
            <div className="h-5 w-2/3 rounded bg-surface-subtle" />
          </Card>
        </div>
      ) : error ? (
        <Card className="p-5 text-center">
          <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không tải được bảng tổng sao
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{error}</p>
          <SecondaryButton
            onClick={loadClassMonthlyStars}
            className="mt-4 min-h-[38px] px-4 py-1.5 text-xs"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            Thử lại
          </SecondaryButton>
        </Card>
      ) : !selectedClassId ? (
        <Card className="p-8 text-center">
          <AwardOutlineIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Bạn chưa phụ trách lớp học nào
          </p>
        </Card>
      ) : students.length === 0 ? (
        <Card className="p-8 text-center">
          <UserOutlineIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Chưa có học viên nào trong lớp này
          </p>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {students.map((stu, idx) => (
            <Card
              key={stu.studentId}
              interactive
              role="button"
              tabIndex={0}
              onClick={() => setSelectedStudent(stu)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedStudent(stu);
                }
              }}
              className="flex items-center justify-between gap-3 p-4 cursor-pointer"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                    idx === 0 && stu.totalStars > 0
                      ? 'bg-[#D9A441] text-white'
                      : 'bg-teal/10 text-teal'
                  }`}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-ink">
                    {stu.studentName}
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-secondary tabular-nums">
                    {stu.evaluatedSessions} buổi chấm • TB{' '}
                    <strong className="text-ink">
                      {formatAverage(stu.averageStars)}
                    </strong>{' '}
                    sao
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-pill border border-gold/40 bg-gold-soft px-2.5 py-1 text-xs font-bold text-teal tabular-nums">
                  <StarIcon filled className="h-3.5 w-3.5 text-[#D9A441]" />
                  {stu.totalStars}
                </span>
                <ChevronRightOutlineIcon className="h-4 w-4 text-ink-muted" />
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
