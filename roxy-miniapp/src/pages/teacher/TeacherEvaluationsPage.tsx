import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchClassEvaluations,
  fetchTeacherClasses,
  upsertEvaluation,
} from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  AwardOutlineIcon,
  CheckOutlineIcon,
  ChevronLeftOutlineIcon,
  ChevronRightOutlineIcon,
  RefreshOutlineIcon,
  UserOutlineIcon,
} from '@/components/icons';
import {
  Badge,
  Card,
  PrimaryButton,
  SecondaryButton,
} from '@/components/ui';
import {
  formatDateTimeLocalVn,
  type ClassDto,
  type ClassStudentEvaluationDto,
} from '@/types/academic';

const MAX_EVAL_LEN = 2000;

function getCurrentVnYearMonth(): { year: number; month: number } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')?.value) || now.getFullYear();
  const month = Number(parts.find((p) => p.type === 'month')?.value) || now.getMonth() + 1;
  return { year, month };
}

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

function getEvalStatusMeta(item: ClassStudentEvaluationDto) {
  if (!item.evaluation) {
    return { label: 'Chưa viết', variant: 'neutral' as const };
  }
  if (item.evaluation.status === 'Submitted') {
    return { label: 'Đã gửi', variant: 'emerald' as const };
  }
  return { label: 'Nháp', variant: 'amber' as const };
}

export default function TeacherEvaluationsPage() {
  const currentVn = useMemo(() => getCurrentVnYearMonth(), []);
  const [year, setYear] = useState(currentVn.year);
  const [month, setMonth] = useState(currentVn.month);

  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [classesLoading, setClassesLoading] = useState(true);
  const [classesError, setClassesError] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);

  const [items, setItems] = useState<ClassStudentEvaluationDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Chi tiết đánh giá học viên đang mở
  const [activeItem, setActiveItem] =
    useState<ClassStudentEvaluationDto | null>(null);
  const [achievements, setAchievements] = useState('');
  const [improvements, setImprovements] = useState('');
  const [savingMode, setSavingMode] = useState<'draft' | 'submit' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);

  const isAtCurrentMonth =
    year > currentVn.year ||
    (year === currentVn.year && month >= currentVn.month);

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

  const loadEvaluations = useCallback(async () => {
    if (!selectedClassId) {
      setItems([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const list = await fetchClassEvaluations(selectedClassId, year, month);
      setItems(list);
    } catch (err: any) {
      setError(
        extractApiErrorMessage(err, 'Không thể tải danh sách đánh giá tháng.')
      );
    } finally {
      setLoading(false);
    }
  }, [selectedClassId, year, month]);

  useEffect(() => {
    if (selectedClassId) {
      loadEvaluations();
    }
  }, [selectedClassId, loadEvaluations]);

  const handlePrevMonth = () => {
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (isAtCurrentMonth) return;
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const openStudentForm = (item: ClassStudentEvaluationDto) => {
    setActiveItem(item);
    setAchievements(item.evaluation?.achievements || '');
    setImprovements(item.evaluation?.improvements || '');
    setFormError(null);
    setFormSuccess(null);
    setConfirmSubmitOpen(false);
  };

  const closeStudentForm = () => {
    setActiveItem(null);
    setFormError(null);
    setFormSuccess(null);
    setConfirmSubmitOpen(false);
  };

  const handleSaveEvaluation = async (submit: boolean) => {
    if (!activeItem) return;
    setFormError(null);
    setFormSuccess(null);

    const trimmedAch = achievements.trim();
    const trimmedImp = improvements.trim();

    if (submit && !trimmedAch && !trimmedImp) {
      setFormError(
        'Vui lòng nhập ít nhất Thành tựu hoặc Cần cải thiện trước khi gửi đánh giá.'
      );
      setConfirmSubmitOpen(false);
      return;
    }

    setSavingMode(submit ? 'submit' : 'draft');
    try {
      const updatedEval = await upsertEvaluation({
        studentClassId: activeItem.studentClassId,
        year,
        month,
        achievements: trimmedAch || null,
        improvements: trimmedImp || null,
        submit,
      });

      const updatedItem: ClassStudentEvaluationDto = {
        ...activeItem,
        evaluation: updatedEval,
      };
      setActiveItem(updatedItem);
      setItems((prev) =>
        prev.map((it) =>
          it.studentClassId === activeItem.studentClassId ? updatedItem : it
        )
      );
      setConfirmSubmitOpen(false);
      setFormSuccess(
        submit
          ? 'Đã gửi đánh giá thành công! Phụ huynh đã có thể xem nhận xét này.'
          : 'Đã lưu nháp đánh giá thành công.'
      );
    } catch (err: any) {
      setConfirmSubmitOpen(false);
      setFormError(
        extractApiErrorMessage(
          err,
          submit
            ? 'Không thể gửi đánh giá. Vui lòng thử lại.'
            : 'Không thể lưu nháp đánh giá. Vui lòng thử lại.'
        )
      );
    } finally {
      setSavingMode(null);
    }
  };

  const handleRequestSubmit = () => {
    setFormError(null);
    setFormSuccess(null);
    if (!achievements.trim() && !improvements.trim()) {
      setFormError(
        'Vui lòng nhập ít nhất Thành tựu hoặc Cần cải thiện trước khi gửi đánh giá.'
      );
      return;
    }
    setConfirmSubmitOpen(true);
  };

  const selectedClass = classes.find((c) => c.id === selectedClassId) || null;

  // ==================== CHẾ ĐỘ CHI TIẾT / FORM ĐÁNH GIÁ ====================
  if (activeItem) {
    const isSubmitted = activeItem.evaluation?.status === 'Submitted';
    const statusMeta = getEvalStatusMeta(activeItem);

    return (
      <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
        <button
          type="button"
          onClick={closeStudentForm}
          className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
        >
          <ChevronLeftOutlineIcon className="h-4 w-4" />
          <span>Quay lại danh sách lớp</span>
        </button>

        <Card large className="p-5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                ĐÁNH GIÁ THÁNG {String(month).padStart(2, '0')}/{year}
              </p>
              <h2 className="mt-1 text-lg font-bold text-ink">
                {activeItem.studentName}
              </h2>
              {selectedClass && (
                <p className="mt-0.5 text-xs text-ink-secondary">
                  Lớp: {selectedClass.className}
                </p>
              )}
            </div>
            <Badge variant={statusMeta.variant} className="shrink-0">
              {statusMeta.label}
            </Badge>
          </div>
          {activeItem.evaluation?.updatedAt && (
            <p className="text-[11px] text-ink-muted">
              Cập nhật lúc: {formatDateTimeLocalVn(activeItem.evaluation.updatedAt)}
            </p>
          )}
        </Card>

        {isSubmitted ? (
          <Card className="p-5 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              Đánh giá này đã được gửi đến phụ huynh và đang ở chế độ chỉ xem (không thể chỉnh sửa).
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-teal">
                Thành tựu
              </h3>
              <p className="mt-1.5 whitespace-pre-line rounded-xl border border-line/70 bg-surface-subtle p-3.5 text-sm leading-relaxed text-ink">
                {activeItem.evaluation?.achievements?.trim() || 'Không có ghi nhận.'}
              </p>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-teal">
                Cần cải thiện
              </h3>
              <p className="mt-1.5 whitespace-pre-line rounded-xl border border-line/70 bg-surface-subtle p-3.5 text-sm leading-relaxed text-ink">
                {activeItem.evaluation?.improvements?.trim() || 'Không có ghi nhận.'}
              </p>
            </div>

            {formSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-700"
              >
                <CheckOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{formSuccess}</span>
              </div>
            )}
          </Card>
        ) : (
          <Card className="p-4 space-y-4">
            {/* Thành tựu */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="eval-achievements"
                  className="text-xs font-semibold text-ink-secondary"
                >
                  Thành tựu
                </label>
                <span className="text-[11px] text-ink-muted tabular-nums">
                  {achievements.length}/{MAX_EVAL_LEN}
                </span>
              </div>
              <textarea
                id="eval-achievements"
                rows={4}
                maxLength={MAX_EVAL_LEN}
                value={achievements}
                disabled={savingMode !== null}
                onChange={(e) => {
                  setAchievements(e.target.value);
                  setFormError(null);
                  setFormSuccess(null);
                }}
                placeholder="Ghi nhận điểm mạnh, tiến bộ nổi bật của học viên trong tháng..."
                className="w-full resize-none rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              />
            </div>

            {/* Cần cải thiện */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label
                  htmlFor="eval-improvements"
                  className="text-xs font-semibold text-ink-secondary"
                >
                  Cần cải thiện
                </label>
                <span className="text-[11px] text-ink-muted tabular-nums">
                  {improvements.length}/{MAX_EVAL_LEN}
                </span>
              </div>
              <textarea
                id="eval-improvements"
                rows={4}
                maxLength={MAX_EVAL_LEN}
                value={improvements}
                disabled={savingMode !== null}
                onChange={(e) => {
                  setImprovements(e.target.value);
                  setFormError(null);
                  setFormSuccess(null);
                }}
                placeholder="Ghi nhận kỹ năng, thói quen học tập cần rèn luyện thêm..."
                className="w-full resize-none rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              />
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700"
              >
                <AlertTriangleOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}

            {formSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-700"
              >
                <CheckOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{formSuccess}</span>
              </div>
            )}

            {/* Hộp thoại xác nhận trước khi gửi đánh giá */}
            {confirmSubmitOpen ? (
              <div
                role="dialog"
                aria-label="Xác nhận gửi đánh giá"
                className="space-y-3 rounded-card border border-amber-300 bg-gold-soft/80 p-4"
              >
                <div className="flex items-start gap-2 text-xs text-ink">
                  <AlertTriangleOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-bold text-teal">
                      Xác nhận gửi đánh giá cho {activeItem.studentName}?
                    </p>
                    <p className="mt-1 leading-relaxed text-ink-secondary">
                      Gửi đánh giá là <strong>phụ huynh sẽ thấy ngay</strong> và{' '}
                      <strong>không thể sửa lại được</strong>. Bạn có chắc chắn muốn gửi?
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <SecondaryButton
                    type="button"
                    disabled={savingMode !== null}
                    onClick={() => setConfirmSubmitOpen(false)}
                    className="w-full min-h-[40px] py-2 text-xs"
                  >
                    Hủy
                  </SecondaryButton>
                  <PrimaryButton
                    type="button"
                    disabled={savingMode !== null}
                    onClick={() => handleSaveEvaluation(true)}
                    className="w-full min-h-[40px] py-2 text-xs"
                  >
                    {savingMode === 'submit' ? 'Đang gửi...' : 'Xác nhận gửi'}
                  </PrimaryButton>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <SecondaryButton
                  type="button"
                  disabled={savingMode !== null}
                  onClick={() => handleSaveEvaluation(false)}
                  className="w-full text-xs font-semibold"
                >
                  {savingMode === 'draft' ? 'Đang lưu...' : 'Lưu nháp'}
                </SecondaryButton>
                <PrimaryButton
                  type="button"
                  disabled={savingMode !== null}
                  onClick={handleRequestSubmit}
                  className="w-full text-xs"
                >
                  Gửi đánh giá
                </PrimaryButton>
              </div>
            )}
          </Card>
        )}
      </div>
    );
  }

  // ==================== DANH SÁCH HỌC VIÊN THEO LỚP & THÁNG ====================
  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      <Card large className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              ĐÁNH GIÁ ĐỊNH KỲ
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink">
              Đánh giá tháng
            </h2>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
            <AwardOutlineIcon className="h-5 w-5" />
          </div>
        </div>

        {/* Chọn lớp */}
        <div>
          <label
            htmlFor="eval-class-select"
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
              id="eval-class-select"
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
            Tháng {String(month).padStart(2, '0')} / {year}
          </p>

          <button
            type="button"
            onClick={handleNextMonth}
            disabled={isAtCurrentMonth}
            aria-label="Tháng sau"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-teal hover:bg-surface active:scale-95 transition-transform disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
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
            Không tải được danh sách đánh giá
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{error}</p>
          <SecondaryButton
            onClick={loadEvaluations}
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
      ) : items.length === 0 ? (
        <Card className="p-8 text-center">
          <UserOutlineIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Chưa có học viên đang học trong lớp này
          </p>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {items.map((item, idx) => {
            const meta = getEvalStatusMeta(item);
            return (
              <Card
                key={item.studentClassId}
                interactive
                role="button"
                tabIndex={0}
                onClick={() => openStudentForm(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openStudentForm(item);
                  }
                }}
                className="flex items-center justify-between gap-3 p-4 cursor-pointer"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal/10 text-xs font-bold text-teal tabular-nums">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">
                      {item.studentName}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {item.evaluation?.status === 'Submitted'
                        ? 'Nhấn để xem đánh giá đã gửi'
                        : item.evaluation
                        ? 'Nhấn để tiếp tục viết & gửi'
                        : 'Nhấn để viết đánh giá'}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant={meta.variant}>{meta.label}</Badge>
                  <ChevronRightOutlineIcon className="h-4 w-4 text-ink-muted" />
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
