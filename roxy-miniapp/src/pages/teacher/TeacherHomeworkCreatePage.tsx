import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  assignHomeworkFromCurriculum,
  createHomework,
  fetchClassCurriculumOptions,
  fetchTeacherClasses,
  uploadHomeworkFile,
} from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  BookOutlineIcon,
  CheckOutlineIcon,
  ChevronLeftOutlineIcon,
  ClockOutlineIcon,
  CloseOutlineIcon,
  ExternalLinkOutlineIcon,
  FileTextOutlineIcon,
  LinkOutlineIcon,
  RefreshOutlineIcon,
  UploadOutlineIcon,
} from '@/components/icons';
import {
  Badge,
  Card,
  PrimaryButton,
  SecondaryButton,
} from '@/components/ui';
import {
  formatDateTimeLocalVn,
  type ClassCurriculumLessonOptionDto,
  type ClassCurriculumOptionsDto,
  type ClassDto,
  type DuplicateCurriculumHomeworkResponse,
} from '@/types/academic';

type CreateMode = 'curriculum' | 'manual';

interface HomeworkCreateLocationState {
  mode?: CreateMode;
  classId?: string;
  scheduleId?: number;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT = /\.(jpg|jpeg|png|webp|pdf|doc|docx|xls|xlsx)$/i;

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

function toEndOfDayVnIso(dateStr: string): string | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const parsed = new Date(`${trimmed}T23:59:59+07:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export default function TeacherHomeworkCreatePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as HomeworkCreateLocationState | null;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<CreateMode>(
    locationState?.mode === 'manual' ? 'manual' : 'curriculum'
  );
  const initialScheduleId =
    typeof locationState?.scheduleId === 'number' &&
    locationState.scheduleId > 0
      ? locationState.scheduleId
      : null;

  // ==================== DANH SÁCH LỚP ====================
  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [classesLoading, setClassesLoading] = useState(true);
  const [classesError, setClassesError] = useState<string | null>(null);
  const [classId, setClassId] = useState<string>(
    locationState?.classId ? String(locationState.classId) : ''
  );

  // ==================== STATE GIAO TỪ GIÁO TRÌNH ====================
  const [curriculumData, setCurriculumData] =
    useState<ClassCurriculumOptionsDto | null>(null);
  const [curriculumLoading, setCurriculumLoading] = useState(false);
  const [curriculumError, setCurriculumError] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);
  const [curriculumDueDate, setCurriculumDueDate] = useState('');
  const [extraNote, setExtraNote] = useState('');
  const [curriculumSubmitting, setCurriculumSubmitting] = useState(false);
  const [curriculumSubmitError, setCurriculumSubmitError] = useState<
    string | null
  >(null);
  const [duplicateConflict, setDuplicateConflict] =
    useState<DuplicateCurriculumHomeworkResponse | null>(null);

  // ==================== STATE TẠO TỰ SOẠN (GIỮ NGUYÊN) ====================
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');

  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    setClassesLoading(true);
    setClassesError(null);
    try {
      const list = await fetchTeacherClasses();
      setClasses(list);
      setClassId((prev) => {
        if (prev && list.some((c) => String(c.id) === prev)) {
          return prev;
        }
        if (list.length === 1) {
          return String(list[0].id);
        }
        return prev;
      });
    } catch (err: any) {
      setClassesError(
        extractApiErrorMessage(err, 'Không tải được danh sách lớp dạy.')
      );
    } finally {
      setClassesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const loadCurriculumOptions = useCallback(async (targetClassId: number) => {
    setCurriculumLoading(true);
    setCurriculumError(null);
    setCurriculumSubmitError(null);
    setDuplicateConflict(null);
    try {
      const data = await fetchClassCurriculumOptions(targetClassId);
      setCurriculumData(data);
      if (data.suggestedLessonId) {
        setSelectedLessonId(data.suggestedLessonId);
      } else {
        const firstSuggested = data.lessons.find((l) => l.isSuggested);
        setSelectedLessonId(firstSuggested ? firstSuggested.id : null);
      }
    } catch (err: any) {
      setCurriculumData(null);
      setSelectedLessonId(null);
      setCurriculumError(
        extractApiErrorMessage(
          err,
          'Không tải được danh sách bài giáo trình của lớp.'
        )
      );
    } finally {
      setCurriculumLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode !== 'curriculum') return;
    const parsedClassId = Number(classId);
    if (!Number.isInteger(parsedClassId) || parsedClassId <= 0) {
      setCurriculumData(null);
      setSelectedLessonId(null);
      setCurriculumError(null);
      return;
    }
    loadCurriculumOptions(parsedClassId);
  }, [mode, classId, loadCurriculumOptions]);

  const selectedLesson: ClassCurriculumLessonOptionDto | null = useMemo(() => {
    if (!curriculumData || selectedLessonId == null) return null;
    return (
      curriculumData.lessons.find((l) => l.id === selectedLessonId) || null
    );
  }, [curriculumData, selectedLessonId]);

  // ==================== HANDLER GIAO TỪ GIÁO TRÌNH ====================
  const submitCurriculumAssignment = async (confirmDuplicate: boolean) => {
    setCurriculumSubmitError(null);

    const parsedClassId = Number(classId);
    if (!Number.isInteger(parsedClassId) || parsedClassId <= 0) {
      setCurriculumSubmitError('Vui lòng chọn lớp cần giao bài tập.');
      return;
    }
    if (!selectedLessonId) {
      setCurriculumSubmitError('Vui lòng chọn một bài học trong giáo trình.');
      return;
    }
    if (extraNote.trim().length > 500) {
      setCurriculumSubmitError('Ghi chú thêm không được vượt quá 500 ký tự.');
      return;
    }

    setCurriculumSubmitting(true);
    try {
      const created = await assignHomeworkFromCurriculum({
        classId: parsedClassId,
        curriculumLessonId: selectedLessonId,
        scheduleId: initialScheduleId,
        dueDate: toEndOfDayVnIso(curriculumDueDate),
        extraNote: extraNote.trim() || null,
        confirmDuplicate,
      });

      setDuplicateConflict(null);
      navigate('/teacher/homeworks', {
        replace: true,
        state: {
          createSuccess: `Đã giao bài tập "${created.title}" từ giáo trình cho lớp ${created.className}!`,
        },
      });
    } catch (err: any) {
      const status = err?.response?.status;
      const data = err?.response?.data;
      if (status === 409 && !confirmDuplicate) {
        setDuplicateConflict({
          message:
            typeof data?.message === 'string' && data.message.trim()
              ? data.message.trim()
              : 'Bài học này đã từng được giao cho lớp trước đó. Bạn có chắc muốn giao lại không?',
          isDuplicate: Boolean(data?.isDuplicate ?? true),
          previousAssignedAt: data?.previousAssignedAt ?? null,
          previousHomeworkId: data?.previousHomeworkId ?? null,
        });
        return;
      }

      setDuplicateConflict(null);
      setCurriculumSubmitError(
        extractApiErrorMessage(
          err,
          'Không thể giao bài tập từ giáo trình. Vui lòng thử lại.'
        )
      );
    } finally {
      setCurriculumSubmitting(false);
    }
  };

  const handleCurriculumSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitCurriculumAssignment(false);
  };

  // ==================== HANDLER TẠO TỰ SOẠN ====================
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    if (!ALLOWED_EXT.test(file.name || '')) {
      setUploadError(
        'Định dạng tệp không hợp lệ. Chỉ chấp nhận ảnh (JPG, PNG, WEBP) hoặc tài liệu (PDF, DOC, DOCX, XLS, XLSX).'
      );
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError('Dung lượng tệp tối đa 5MB.');
      return;
    }

    setUploading(true);
    try {
      const url = await uploadHomeworkFile(file);
      setAttachmentUrl(url);
      setAttachmentName(file.name);
    } catch (err: any) {
      setUploadError(
        extractApiErrorMessage(err, 'Tải tệp đính kèm thất bại.')
      );
    } finally {
      setUploading(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const parsedClassId = Number(classId);
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();

    if (!Number.isInteger(parsedClassId) || parsedClassId <= 0) {
      setSubmitError('Vui lòng chọn lớp cần giao bài tập.');
      return;
    }
    if (!trimmedTitle) {
      setSubmitError('Vui lòng nhập tiêu đề bài tập.');
      return;
    }
    if (trimmedTitle.length > 200) {
      setSubmitError('Tiêu đề bài tập không được vượt quá 200 ký tự.');
      return;
    }
    if (trimmedDesc.length > 1000) {
      setSubmitError('Mô tả bài tập không được vượt quá 1000 ký tự.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createHomework({
        classId: parsedClassId,
        scheduleId: initialScheduleId,
        title: trimmedTitle,
        description: trimmedDesc || null,
        attachmentUrl: attachmentUrl || null,
        dueDate: toEndOfDayVnIso(dueDate),
      });

      navigate('/teacher/homeworks', {
        replace: true,
        state: {
          createSuccess:
            res?.message || 'Tạo bài tập thành công và đã giao cho học viên!',
        },
      });
    } catch (err: any) {
      setSubmitError(
        extractApiErrorMessage(
          err,
          'Không thể tạo bài tập. Vui lòng thử lại.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isBusy = submitting || curriculumSubmitting;

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      <button
        type="button"
        onClick={() => navigate('/teacher/homeworks')}
        className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
      >
        <ChevronLeftOutlineIcon className="h-4 w-4" />
        <span>Quay lại danh sách bài tập</span>
      </button>

      <div>
        <h2 className="text-lg font-bold text-ink">
          {mode === 'curriculum'
            ? 'Giao bài tập từ giáo trình'
            : 'Tạo bài tập tự soạn'}
        </h2>
        <p className="mt-0.5 text-xs text-ink-secondary">
          Bài tập sẽ được tự động giao cho toàn bộ học viên đang học trong lớp.
        </p>
      </div>

      {/* Chuyển đổi chế độ: Từ giáo trình | Tự soạn */}
      <div
        role="tablist"
        aria-label="Chọn hình thức giao bài tập"
        className="grid grid-cols-2 gap-1.5 rounded-pill border border-line bg-surface-subtle p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'curriculum'}
          disabled={isBusy}
          onClick={() => {
            setMode('curriculum');
            setSubmitError(null);
          }}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-pill px-3 py-1.5 text-xs font-semibold transition-all duration-150 cursor-pointer disabled:opacity-60 ${
            mode === 'curriculum'
              ? 'bg-teal text-white shadow-xs'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          <BookOutlineIcon className="h-3.5 w-3.5 shrink-0" />
          <span>Từ giáo trình</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'manual'}
          disabled={isBusy}
          onClick={() => {
            setMode('manual');
            setCurriculumSubmitError(null);
          }}
          className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-pill px-3 py-1.5 text-xs font-semibold transition-all duration-150 cursor-pointer disabled:opacity-60 ${
            mode === 'manual'
              ? 'bg-teal text-white shadow-xs'
              : 'text-ink-secondary hover:text-ink'
          }`}
        >
          <FileTextOutlineIcon className="h-3.5 w-3.5 shrink-0" />
          <span>Tự soạn</span>
        </button>
      </div>

      {/* ==================== CHẾ ĐỘ 1: GIAO TỪ GIÁO TRÌNH ==================== */}
      {mode === 'curriculum' && (
        <Card className="p-4">
          <form onSubmit={handleCurriculumSubmit} className="space-y-4">
            {/* Chọn lớp */}
            <div>
              <label
                htmlFor="curriculum-hw-class"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Lớp học <span className="text-rose-600">*</span>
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
                    Tải lại danh sách lớp
                  </button>
                </div>
              ) : (
                <select
                  id="curriculum-hw-class"
                  required
                  value={classId}
                  onChange={(e) => {
                    setClassId(e.target.value);
                    setCurriculumSubmitError(null);
                  }}
                  disabled={classesLoading || curriculumSubmitting}
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
                >
                  <option value="">
                    {classesLoading
                      ? 'Đang tải danh sách lớp...'
                      : '-- Chọn lớp học --'}
                  </option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={String(cls.id)}>
                      {cls.className}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Danh sách bài giáo trình của lớp */}
            {classId && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-ink-secondary">
                      Chọn bài giáo trình <span className="text-rose-600">*</span>
                    </p>
                    {curriculumData?.courseName && (
                      <p className="mt-0.5 text-[11px] font-medium text-teal">
                        Khóa học: {curriculumData.courseName}
                      </p>
                    )}
                  </div>
                  {curriculumData && (
                    <span className="text-[11px] font-medium text-ink-muted tabular-nums">
                      {curriculumData.lessons.length} bài
                    </span>
                  )}
                </div>

                {curriculumLoading ? (
                  <div className="space-y-2 animate-pulse">
                    <div className="h-16 w-full rounded-xl bg-surface-subtle" />
                    <div className="h-16 w-full rounded-xl bg-surface-subtle" />
                  </div>
                ) : curriculumError ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 space-y-2">
                    <p>{curriculumError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = Number(classId);
                        if (Number.isInteger(parsed) && parsed > 0) {
                          loadCurriculumOptions(parsed);
                        }
                      }}
                      className="inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                    >
                      <RefreshOutlineIcon className="h-3.5 w-3.5" />
                      Thử lại
                    </button>
                  </div>
                ) : !curriculumData || curriculumData.lessons.length === 0 ? (
                  <div className="rounded-xl border border-line bg-surface-subtle p-4 text-center space-y-2">
                    <p className="text-xs font-semibold text-ink">
                      Khóa học này chưa có bài giáo trình nào
                    </p>
                    <p className="text-[11px] text-ink-secondary">
                      Bạn có thể chuyển sang tab &quot;Tự soạn&quot; để tạo bài tập thủ công cho lớp.
                    </p>
                  </div>
                ) : (
                  <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
                    {curriculumData.lessons.map((lesson) => {
                      const isSelected = selectedLessonId === lesson.id;
                      const isSuggested =
                        lesson.isSuggested ||
                        curriculumData.suggestedLessonId === lesson.id;

                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          disabled={curriculumSubmitting}
                          onClick={() => {
                            setSelectedLessonId(lesson.id);
                            setCurriculumSubmitError(null);
                          }}
                          className={`w-full rounded-xl border p-3 text-left transition-all cursor-pointer disabled:opacity-60 ${
                            isSelected
                              ? 'border-teal bg-mint-canvas ring-2 ring-teal/20'
                              : isSuggested
                              ? 'border-gold/70 bg-gold-soft/35 hover:border-gold'
                              : 'border-line bg-surface hover:border-line-strong'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-bold text-ink">
                                  Bài {lesson.lessonNumber}: {lesson.title}
                                </span>
                              </div>
                              {lesson.homeworkTitle && (
                                <p className="mt-0.5 truncate text-[11px] text-ink-secondary">
                                  BT mẫu: {lesson.homeworkTitle}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-col items-end gap-1 shrink-0">
                              {isSuggested && (
                                <Badge variant="gold">Gợi ý tiếp theo</Badge>
                              )}
                              {lesson.alreadyAssigned && (
                                <Badge variant="emerald">
                                  {lesson.assignedCount > 1
                                    ? `Đã giao (${lesson.assignedCount} lần)`
                                    : 'Đã giao'}
                                </Badge>
                              )}
                            </div>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
                            {lesson.alreadyAssigned && lesson.lastAssignedAt && (
                              <span className="inline-flex items-center gap-1">
                                <ClockOutlineIcon className="h-3 w-3" />
                                Giao gần nhất:{' '}
                                {formatDateTimeLocalVn(lesson.lastAssignedAt)}
                              </span>
                            )}
                            {lesson.homeworkFileUrl && (
                              <span className="inline-flex items-center gap-1 font-medium text-teal">
                                <FileTextOutlineIcon className="h-3 w-3" />
                                Có tệp mẫu
                              </span>
                            )}
                            {lesson.homeworkLink && (
                              <span className="inline-flex items-center gap-1 font-medium text-blue-700">
                                <LinkOutlineIcon className="h-3 w-3" />
                                Có link mẫu
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Xem nhanh nội dung bài giáo trình đã chọn */}
            {selectedLesson && (
              <div className="rounded-xl border border-teal/25 bg-mint-canvas/70 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-teal">
                    Xem nhanh bài tập mẫu
                  </span>
                  <Badge variant="blue" className="normal-case tracking-normal">
                    Bài {selectedLesson.lessonNumber}
                  </Badge>
                </div>

                <p className="font-bold text-ink leading-snug">
                  {selectedLesson.homeworkTitle?.trim() || selectedLesson.title}
                </p>

                {(selectedLesson.homeworkDescription?.trim() ||
                  selectedLesson.content?.trim()) && (
                  <p className="whitespace-pre-line text-ink-secondary leading-relaxed">
                    {selectedLesson.homeworkDescription?.trim() ||
                      selectedLesson.content?.trim()}
                  </p>
                )}

                {(selectedLesson.homeworkFileUrl ||
                  selectedLesson.homeworkLink) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {selectedLesson.homeworkFileUrl && (
                      <a
                        href={selectedLesson.homeworkFileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-pill border border-teal/30 bg-surface px-3 py-1.5 text-[11px] font-semibold text-teal hover:bg-gold-soft"
                      >
                        <FileTextOutlineIcon className="h-3.5 w-3.5" />
                        <span>Mở tệp mẫu</span>
                        <ExternalLinkOutlineIcon className="h-3 w-3" />
                      </a>
                    )}
                    {selectedLesson.homeworkLink && (
                      <a
                        href={selectedLesson.homeworkLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-pill border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        <LinkOutlineIcon className="h-3.5 w-3.5" />
                        <span>Mở link tham khảo</span>
                        <ExternalLinkOutlineIcon className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Hạn nộp */}
            <div>
              <label
                htmlFor="curriculum-hw-due-date"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Hạn nộp{' '}
                <span className="font-normal text-ink-muted">(tùy chọn)</span>
              </label>
              <input
                id="curriculum-hw-due-date"
                type="date"
                value={curriculumDueDate}
                onChange={(e) => {
                  setCurriculumDueDate(e.target.value);
                  setCurriculumSubmitError(null);
                }}
                disabled={curriculumSubmitting}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              />
            </div>

            {/* Ghi chú thêm */}
            <div>
              <label
                htmlFor="curriculum-hw-extra-note"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Ghi chú thêm của giáo viên{' '}
                <span className="font-normal text-ink-muted">(tùy chọn)</span>
              </label>
              <textarea
                id="curriculum-hw-extra-note"
                rows={3}
                maxLength={500}
                value={extraNote}
                onChange={(e) => {
                  setExtraNote(e.target.value);
                  setCurriculumSubmitError(null);
                }}
                placeholder="Ví dụ: Các con luyện thêm phần đọc to 2 lần cùng phụ huynh..."
                disabled={curriculumSubmitting}
                className="w-full resize-none rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              />
            </div>

            {curriculumSubmitError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
              >
                <AlertTriangleOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{curriculumSubmitError}</span>
              </div>
            )}

            <PrimaryButton
              type="submit"
              disabled={
                curriculumSubmitting ||
                classesLoading ||
                curriculumLoading ||
                !classId ||
                !selectedLessonId
              }
              className="w-full"
            >
              {curriculumSubmitting
                ? 'Đang giao bài tập...'
                : 'Giao bài từ giáo trình'}
            </PrimaryButton>
          </form>
        </Card>
      )}

      {/* ==================== CHẾ ĐỘ 2: TẠO TỰ SOẠN (GIỮ NGUYÊN) ==================== */}
      {mode === 'manual' && (
        <Card className="p-4">
          <form onSubmit={handleManualSubmit} className="space-y-3.5">
            {/* Chọn lớp */}
            <div>
              <label
                htmlFor="hw-class"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Lớp học <span className="text-rose-600">*</span>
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
                    Tải lại danh sách lớp
                  </button>
                </div>
              ) : (
                <select
                  id="hw-class"
                  required
                  value={classId}
                  onChange={(e) => {
                    setClassId(e.target.value);
                    setSubmitError(null);
                  }}
                  disabled={classesLoading || submitting}
                  className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
                >
                  <option value="">
                    {classesLoading
                      ? 'Đang tải danh sách lớp...'
                      : '-- Chọn lớp học --'}
                  </option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={String(cls.id)}>
                      {cls.className}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Tiêu đề */}
            <div>
              <label
                htmlFor="hw-title"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Tiêu đề bài tập <span className="text-rose-600">*</span>
              </label>
              <input
                id="hw-title"
                type="text"
                maxLength={200}
                required
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setSubmitError(null);
                }}
                placeholder="Ví dụ: Luyện viết chữ nhóm nét cong tròn"
                disabled={submitting}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              />
            </div>

            {/* Mô tả */}
            <div>
              <label
                htmlFor="hw-desc"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Mô tả / Yêu cầu{' '}
                <span className="font-normal text-ink-muted">(tùy chọn)</span>
              </label>
              <textarea
                id="hw-desc"
                rows={4}
                maxLength={1000}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setSubmitError(null);
                }}
                placeholder="Nhập hướng dẫn làm bài cho học viên..."
                disabled={submitting}
                className="w-full resize-none rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              />
            </div>

            {/* Hạn nộp */}
            <div>
              <label
                htmlFor="hw-due-date"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Hạn nộp{' '}
                <span className="font-normal text-ink-muted">(tùy chọn)</span>
              </label>
              <input
                id="hw-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  setSubmitError(null);
                }}
                disabled={submitting}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              />
            </div>

            {/* Đính kèm file */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                Tệp đính kèm{' '}
                <span className="font-normal text-ink-muted">(tùy chọn)</span>
              </label>

              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx"
                onChange={handleFileChange}
                className="hidden"
              />

              {attachmentUrl ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-800">
                  <div className="flex min-w-0 items-center gap-2">
                    <CheckOutlineIcon className="h-4 w-4 shrink-0 text-emerald-600" />
                    <FileTextOutlineIcon className="h-4 w-4 shrink-0 text-teal" />
                    <span className="truncate font-medium">
                      {attachmentName || 'Đã tải lên tệp đính kèm'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachmentUrl(null);
                      setAttachmentName(null);
                    }}
                    aria-label="Xóa tệp đính kèm"
                    disabled={submitting}
                    className="shrink-0 p-1 text-emerald-700 hover:text-rose-600 cursor-pointer"
                  >
                    <CloseOutlineIcon className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <SecondaryButton
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || submitting}
                  className="w-full min-h-[40px] py-2 text-xs"
                >
                  <UploadOutlineIcon className="h-4 w-4" />
                  <span>
                    {uploading ? 'Đang tải tệp lên...' : 'Chọn tệp đính kèm'}
                  </span>
                </SecondaryButton>
              )}

              <p className="mt-1 text-[11px] text-ink-muted">
                Hỗ trợ ảnh (JPG, PNG, WEBP) hoặc tài liệu (PDF, DOC, DOCX, XLS, XLSX), tối đa 5MB.
              </p>

              {uploadError && (
                <p className="mt-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {uploadError}
                </p>
              )}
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
              disabled={submitting || uploading || classesLoading}
              className="w-full"
            >
              {submitting ? 'Đang tạo bài tập...' : 'Tạo bài tập'}
            </PrimaryButton>
          </form>
        </Card>
      )}

      {/* ==================== MODAL XÁC NHẬN GIAO TRÙNG (409 CONFLICT) ==================== */}
      {duplicateConflict && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="duplicate-curriculum-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-teal-deep/45 backdrop-blur-[2px] p-0 sm:p-4"
          onClick={() => {
            if (!curriculumSubmitting) setDuplicateConflict(null);
          }}
        >
          <div
            className="modal-panel w-full max-w-md rounded-t-card-lg sm:rounded-card-lg border border-line bg-surface p-5 shadow-modal space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-amber-200 bg-amber-50 text-amber-700">
                <AlertTriangleOutlineIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="duplicate-curriculum-title"
                  className="text-base font-bold text-ink"
                >
                  Xác nhận giao lại bài học
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  {duplicateConflict.message}
                </p>
                {duplicateConflict.previousAssignedAt && (
                  <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800">
                    <ClockOutlineIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Đã giao gần nhất:{' '}
                      {formatDateTimeLocalVn(
                        duplicateConflict.previousAssignedAt
                      )}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <SecondaryButton
                type="button"
                disabled={curriculumSubmitting}
                onClick={() => setDuplicateConflict(null)}
                className="flex-1 min-h-[42px] py-2 text-xs"
              >
                Hủy
              </SecondaryButton>
              <PrimaryButton
                type="button"
                disabled={curriculumSubmitting}
                onClick={() => submitCurriculumAssignment(true)}
                className="flex-1 min-h-[42px] py-2 text-xs"
              >
                {curriculumSubmitting ? 'Đang giao lại...' : 'Vẫn giao lại'}
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
