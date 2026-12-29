import { useEffect, useMemo, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { formatDate } from '../utils/formatters';
import {
  Badge,
  CustomSelect,
  IconButton,
  PrimaryButton,
  SecondaryButton,
} from './ui';
import {
  AlertTriangleIcon,
  CheckIcon,
  InfoCircleIcon,
  LinkIcon,
  PaperclipIcon,
  SparklesIcon,
} from './RoxyIcons';

export default function AssignCurriculumHomeworkModal({
  open,
  classes = [],
  initialClassId = '',
  onClose,
  onSuccess,
}) {
  if (!open) return null;

  return (
    <AssignCurriculumHomeworkModalContent
      classes={classes}
      initialClassId={initialClassId}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

function AssignCurriculumHomeworkModalContent({
  classes,
  initialClassId,
  onClose,
  onSuccess,
}) {
  const [classId, setClassId] = useState(() => {
    const hasInitial =
      initialClassId && classes.some((c) => String(c.id) === String(initialClassId));
    if (hasInitial) return String(initialClassId);
    return classes.length > 0 ? String(classes[0].id) : '';
  });
  const [scheduleId, setScheduleId] = useState('');
  const [schedules, setSchedules] = useState([]);

  const [curriculumData, setCurriculumData] = useState(null);
  const [loadingOptions, setLoadingOptions] = useState(() => Boolean(classId));
  const [optionsError, setOptionsError] = useState('');

  const [selectedLessonId, setSelectedLessonId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [extraNote, setExtraNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [duplicateConfirm, setDuplicateConfirm] = useState(null);

  // Tải danh sách bài giáo trình và buổi học mỗi khi đổi lớp
  useEffect(() => {
    if (!classId) return;

    let ignore = false;

    const fetchClassData = async () => {
      try {
        const [optionsRes, schedulesRes] = await Promise.allSettled([
          axiosClient.get(`/Homeworks/class/${classId}/curriculum-options`),
          axiosClient.get(`/Schedules?classId=${classId}`),
        ]);

        if (ignore) return;

        if (optionsRes.status === 'fulfilled') {
          const data = optionsRes.value.data;
          setCurriculumData(data || null);
          setOptionsError('');
          if (data?.suggestedLessonId) {
            setSelectedLessonId(String(data.suggestedLessonId));
          } else {
            setSelectedLessonId('');
          }
        } else {
          const err = optionsRes.reason;
          setCurriculumData(null);
          setOptionsError(
            err?.response?.data?.message ||
              'Không thể tải danh sách bài giáo trình của lớp này.'
          );
        }

        if (schedulesRes.status === 'fulfilled') {
          setSchedules(schedulesRes.value.data || []);
        } else {
          setSchedules([]);
        }
      } finally {
        if (!ignore) {
          setLoadingOptions(false);
        }
      }
    };

    fetchClassData();
    return () => {
      ignore = true;
    };
  }, [classId]);

  const handleClassChange = (val) => {
    const nextClassId = String(val);
    setClassId(nextClassId);
    setScheduleId('');
    setSchedules([]);
    setCurriculumData(null);
    setSelectedLessonId('');
    setOptionsError('');
    setSubmitError('');
    setDuplicateConfirm(null);
    setLoadingOptions(Boolean(nextClassId));
  };

  const lessons = useMemo(() => curriculumData?.lessons || [], [curriculumData]);

  const selectedLesson = useMemo(() => {
    if (!selectedLessonId) return null;
    return lessons.find((l) => String(l.id) === String(selectedLessonId)) || null;
  }, [lessons, selectedLessonId]);

  const assignedCountTotal = useMemo(
    () => lessons.filter((l) => l.alreadyAssigned).length,
    [lessons]
  );

  const handleSetQuickDueDate = (type) => {
    const now = new Date();
    if (type === 'plus2days') {
      now.setDate(now.getDate() + 2);
      now.setHours(21, 0, 0, 0);
    } else if (type === 'nextSunday') {
      const currentDay = now.getDay();
      const distance = (7 - currentDay) % 7 || 7;
      now.setDate(now.getDate() + distance);
      now.setHours(21, 0, 0, 0);
    }

    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const h = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    setDueDate(`${y}-${m}-${d}T${h}:${min}`);
  };

  const submitAssign = async (confirmDuplicate) => {
    setSubmitError('');

    if (!classId) {
      setSubmitError('Vui lòng chọn lớp học cần giao bài.');
      return;
    }

    if (!selectedLessonId) {
      setSubmitError('Vui lòng chọn một bài học trong giáo trình.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        classId: Number(classId),
        curriculumLessonId: Number(selectedLessonId),
        scheduleId: scheduleId ? Number(scheduleId) : null,
        dueDate: dueDate ? new Date(`${dueDate}+07:00`).toISOString() : null,
        extraNote: extraNote.trim() || null,
        confirmDuplicate,
      };

      const res = await axiosClient.post('/Homeworks/from-curriculum', payload);
      setDuplicateConfirm(null);
      onSuccess?.(res.data);
    } catch (err) {
      const status = err.response?.status;
      const data = err.response?.data;

      if (status === 409) {
        setDuplicateConfirm({
          message:
            data?.message ||
            'Bài học này đã được giao cho lớp trước đó. Bạn có muốn giao lại không?',
          previousAssignedAt: data?.previousAssignedAt || null,
          previousHomeworkId: data?.previousHomeworkId || null,
        });
      } else {
        const detail =
          data?.message ||
          (data?.errors ? Object.values(data.errors).flat().join(' ') : '') ||
          'Không thể giao bài tập từ giáo trình. Vui lòng thử lại.';
        setSubmitError(detail);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitAssign(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div
        className="fixed inset-0 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
        onClick={() => !submitting && onClose?.()}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="assign-curriculum-title"
        className="relative z-10 w-full max-w-2xl rounded-card-lg bg-surface border border-line/60 p-5 sm:p-6 shadow-modal modal-panel max-h-[92vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line/60 pb-3.5 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="gold">Giáo trình chuẩn</Badge>
            </div>
            <h3
              id="assign-curriculum-title"
              className="mt-1.5 text-base md:text-lg font-bold text-ink"
            >
              Giao bài tập từ giáo trình
            </h3>
            <p className="text-xs text-ink-secondary mt-0.5">
              Chọn lớp và bài giáo trình cuối buổi học để tự động điền đề bài, file mẫu và link tham khảo
            </p>
          </div>
          <IconButton
            variant="neutral"
            disabled={submitting}
            onClick={() => onClose?.()}
            title="Đóng"
            className="!h-8 !w-8 shrink-0"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </IconButton>
        </div>

        {submitError && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 flex items-start gap-2"
          >
            <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{submitError}</span>
          </div>
        )}

        {classes.length === 0 ? (
          <div className="rounded-card border border-line bg-surface-subtle p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-ink">
              Chưa có lớp học nào thuộc phạm vi phụ trách
            </p>
            <p className="text-xs text-ink-secondary">
              Bạn cần được phân công làm giáo viên chính, phụ giảng hoặc quản lý chi nhánh của lớp để giao bài từ giáo trình.
            </p>
            <div className="pt-2">
              <SecondaryButton type="button" onClick={() => onClose?.()}>
                Đóng lại
              </SecondaryButton>
            </div>
          </div>
        ) : (
          <form onSubmit={handleFormSubmit} className="space-y-4 text-xs md:text-sm">
            {/* Bước 1: Chọn lớp học */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Lớp học áp dụng <span className="text-rose-500">*</span>
                </label>
                <CustomSelect
                  disabled={submitting}
                  value={classId}
                  aria-label="Chọn lớp học để giao bài từ giáo trình"
                  onChange={handleClassChange}
                  options={[
                    { value: '', label: '-- Chọn lớp học --' },
                    ...classes.map((c) => ({
                      value: String(c.id),
                      label: `${c.className}${c.branchName ? ` (${c.branchName})` : ''}`,
                    })),
                  ]}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Buổi học liên kết <span className="text-ink-muted font-normal">(Tùy chọn)</span>
                </label>
                <CustomSelect
                  disabled={submitting || !classId}
                  value={scheduleId}
                  aria-label="Chọn buổi học liên kết"
                  onChange={(val) => setScheduleId(String(val))}
                  options={[
                    { value: '', label: '-- Toàn khóa (Không gắn buổi) --' },
                    ...schedules.map((s) => ({
                      value: String(s.id),
                      label: `${formatDate(s.studyDate)} (${s.startTime?.slice(0, 5)} - ${s.endTime?.slice(0, 5)})`,
                    })),
                  ]}
                />
              </div>
            </div>

            {/* Bước 2: Danh sách bài giáo trình của khóa */}
            <div className="rounded-card border border-line bg-surface-subtle/60 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-ink">
                    Chọn bài học trong giáo trình <span className="text-rose-500">*</span>
                  </span>
                  {curriculumData?.courseName && (
                    <p className="text-[11px] text-ink-secondary mt-0.5">
                      Khóa học: <strong className="text-teal">{curriculumData.courseName}</strong>
                    </p>
                  )}
                </div>
                {curriculumData && lessons.length > 0 && (
                  <div className="flex items-center gap-1.5 text-[11px] text-ink-secondary">
                    <span className="px-2 py-0.5 rounded-full bg-surface border border-line font-medium">
                      Đã giao {assignedCountTotal}/{lessons.length} bài
                    </span>
                  </div>
                )}
              </div>

              {loadingOptions ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-ink-muted">
                  <svg className="h-4 w-4 animate-spin text-teal" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  <span>Đang tải giáo trình của lớp...</span>
                </div>
              ) : optionsError ? (
                <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                  <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{optionsError}</span>
                </div>
              ) : !classId ? (
                <div className="py-6 text-center text-xs text-ink-muted">
                  Vui lòng chọn lớp học để xem danh sách bài giáo trình.
                </div>
              ) : lessons.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line bg-surface p-5 text-center space-y-1">
                  <p className="text-xs font-semibold text-ink">
                    Khóa học này chưa có bài giáo trình nào đang hoạt động
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    Bạn có thể thêm bài trong mục Giáo trình hoặc dùng nút &quot;Giao bài tự soạn&quot;.
                  </p>
                </div>
              ) : (
                <>
                  {!curriculumData?.suggestedLessonId && (
                    <div className="flex items-start gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
                      <InfoCircleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>Tất cả các bài giáo trình của khóa này đều đã từng được giao cho lớp. Bạn vẫn có thể chọn một bài bên dưới nếu muốn giao lại.</span>
                    </div>
                  )}

                  <div
                    role="radiogroup"
                    aria-label="Danh sách bài học trong giáo trình"
                    className="max-h-60 overflow-y-auto space-y-2 pr-1"
                  >
                    {lessons.map((lesson) => {
                      const isSelected = String(lesson.id) === String(selectedLessonId);
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          disabled={submitting}
                          onClick={() => {
                            setSelectedLessonId(String(lesson.id));
                            setDuplicateConfirm(null);
                            setSubmitError('');
                          }}
                          className={`w-full text-left rounded-xl border p-3 transition-[border-color,background-color,box-shadow] duration-150 cursor-pointer min-h-[44px] ${
                            isSelected
                              ? 'border-teal bg-mint-canvas/85 ring-1 ring-teal/30 shadow-xs'
                              : lesson.isSuggested
                                ? 'border-gold/70 bg-gold-soft/45 hover:bg-gold-soft/75'
                                : 'border-line bg-surface hover:border-line-strong hover:bg-surface-subtle'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-teal/10 text-teal text-[11px] font-bold">
                                  Buổi {lesson.lessonNumber}
                                </span>
                                <span className="font-semibold text-xs sm:text-sm text-ink break-words">
                                  {lesson.title}
                                </span>
                              </div>
                              {lesson.homeworkTitle && (
                                <p className="mt-1 text-[11px] text-ink-secondary line-clamp-1">
                                  Bài tập mẫu: <span className="font-medium text-ink">{lesson.homeworkTitle}</span>
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {lesson.isSuggested && (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gold text-teal text-[10px] font-bold uppercase tracking-wide">
                                  <SparklesIcon className="h-3 w-3" />
                                  Gợi ý tiếp theo
                                </span>
                              )}
                              {lesson.alreadyAssigned ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-semibold">
                                  <CheckIcon className="h-3 w-3" />
                                  Đã giao
                                  {lesson.assignedCount > 1 ? ` (${lesson.assignedCount} lần)` : ''}
                                  {lesson.lastAssignedAt ? ` • ${formatDate(lesson.lastAssignedAt)}` : ''}
                                </span>
                              ) : (
                                !lesson.isSuggested && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-subtle text-ink-muted border border-line text-[10px] font-medium">
                                    Chưa giao
                                  </span>
                                )
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {/* Bước 3: Tóm tắt bài giáo trình đang chọn */}
            {selectedLesson && (
              <div className="rounded-card border border-teal/25 bg-mint-canvas/45 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-teal">
                    Tóm tắt bài tập sẽ giao
                  </span>
                  <span className="text-[11px] text-ink-secondary">
                    Buổi {selectedLesson.lessonNumber}: {selectedLesson.title}
                  </span>
                </div>

                <div>
                  <p className="text-xs sm:text-sm font-bold text-ink">
                    {selectedLesson.homeworkTitle || selectedLesson.title}
                  </p>
                  <p className="mt-1 text-xs text-ink-secondary whitespace-pre-line leading-relaxed">
                    {selectedLesson.homeworkDescription ||
                      selectedLesson.content ||
                      'Không có mô tả chi tiết trong giáo trình.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {selectedLesson.homeworkFileUrl ? (
                    <a
                      href={selectedLesson.homeworkFileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gold-soft/80 hover:bg-gold-soft border border-gold/40 text-[11px] font-semibold text-teal"
                    >
                      <PaperclipIcon className="h-3.5 w-3.5" />
                      <span>File mẫu đính kèm</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface border border-line text-[11px] text-ink-muted">
                      Không có file mẫu
                    </span>
                  )}

                  {selectedLesson.homeworkLink ? (
                    <a
                      href={selectedLesson.homeworkLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[11px] font-semibold text-blue-700"
                    >
                      <LinkIcon className="h-3.5 w-3.5" />
                      <span>Link tham khảo</span>
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface border border-line text-[11px] text-ink-muted">
                      Không có link tham khảo
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Bước 4: Hạn nộp & Ghi chú thêm */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-ink">
                  Hạn nộp bài <span className="text-ink-muted font-normal">(Tùy chọn)</span>
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSetQuickDueDate('plus2days')}
                    className="text-[11px] font-medium text-teal bg-gold-soft/70 border border-gold/40 hover:bg-gold-soft px-2.5 py-0.5 rounded-full cursor-pointer transition-colors"
                  >
                    +2 ngày (21:00)
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSetQuickDueDate('nextSunday')}
                    className="text-[11px] font-medium text-teal bg-gold-soft/70 border border-gold/40 hover:bg-gold-soft px-2.5 py-0.5 rounded-full cursor-pointer transition-colors"
                  >
                    Tối Chủ Nhật
                  </button>
                </div>
              </div>
              <input
                type="datetime-local"
                disabled={submitting}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full h-10 rounded-full border border-line bg-surface px-4 text-sm text-ink transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink mb-1">
                Ghi chú thêm của giáo viên <span className="text-ink-muted font-normal">(Tùy chọn)</span>
              </label>
              <textarea
                rows={3}
                disabled={submitting}
                placeholder="VD: Các con nhớ luyện thêm trang 5, ba mẹ chụp ảnh rõ nét giúp cô nhé..."
                value={extraNote}
                onChange={(e) => setExtraNote(e.target.value)}
                className="w-full rounded-2xl border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle"
              />
            </div>

            {/* Hộp thoại xác nhận khi API trả 409 Conflict (Giao trùng) */}
            {duplicateConfirm && (
              <div
                role="alertdialog"
                aria-labelledby="duplicate-confirm-title"
                className="rounded-card border-2 border-amber-300 bg-amber-50 p-4 space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangleIcon className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                  <div className="space-y-1">
                    <h4
                      id="duplicate-confirm-title"
                      className="text-xs sm:text-sm font-bold text-amber-900"
                    >
                      Xác nhận giao lại bài giáo trình
                    </h4>
                    <p className="text-xs text-amber-900 leading-relaxed">
                      {duplicateConfirm.message}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <SecondaryButton
                    type="button"
                    disabled={submitting}
                    onClick={() => setDuplicateConfirm(null)}
                    className="!px-4 !py-2 !text-xs"
                  >
                    Hủy, không giao lại
                  </SecondaryButton>
                  <PrimaryButton
                    type="button"
                    disabled={submitting}
                    onClick={() => submitAssign(true)}
                    className="!px-4 !py-2 !text-xs"
                  >
                    {submitting ? 'Đang giao lại...' : 'Đồng ý giao lại'}
                  </PrimaryButton>
                </div>
              </div>
            )}

            {/* Footer nút hành động chính */}
            {!duplicateConfirm && (
              <div className="mt-5 flex flex-wrap justify-end gap-2.5 border-t border-line/60 pt-4">
                <SecondaryButton
                  type="button"
                  disabled={submitting}
                  onClick={() => onClose?.()}
                >
                  Hủy bỏ
                </SecondaryButton>
                <PrimaryButton
                  type="submit"
                  disabled={submitting || loadingOptions || !selectedLessonId}
                >
                  {submitting ? 'Đang giao bài...' : 'Xác nhận giao bài'}
                </PrimaryButton>
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
