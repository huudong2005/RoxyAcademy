import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  fetchTeacherClasses,
  fetchTeacherHomeworks,
} from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  BookOutlineIcon,
  CalendarOutlineIcon,
  CheckOutlineIcon,
  ClockOutlineIcon,
  CloseOutlineIcon,
  ExternalLinkOutlineIcon,
  FileTextOutlineIcon,
  LinkOutlineIcon,
  RefreshOutlineIcon,
} from '@/components/icons';
import {
  Badge,
  Card,
  PrimaryButton,
  SecondaryButton,
} from '@/components/ui';
import {
  formatRelativeTimeVi,
  formatUtcDateDdMmYyyyVn,
  type ClassDto,
  type HomeworkDto,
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

export default function TeacherHomeworksPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as { createSuccess?: string } | null;

  const [successBanner, setSuccessBanner] = useState<string | null>(
    locationState?.createSuccess || null
  );

  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [classesLoading, setClassesLoading] = useState(true);
  const [selectedClassId, setSelectedClassId] = useState<string>('');

  const [homeworks, setHomeworks] = useState<HomeworkDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (locationState?.createSuccess) {
      setSuccessBanner(locationState.createSuccess);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [locationState?.createSuccess, location.pathname, navigate]);

  const loadClasses = useCallback(async () => {
    setClassesLoading(true);
    try {
      const list = await fetchTeacherClasses();
      setClasses(list);
    } catch {
      // Vẫn cho phép tải danh sách bài tập kể cả khi dropdown lớp lỗi tạm thời
    } finally {
      setClassesLoading(false);
    }
  }, []);

  const loadHomeworks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const classIdNum = selectedClassId ? Number(selectedClassId) : null;
      const list = await fetchTeacherHomeworks(
        classIdNum && Number.isInteger(classIdNum) ? classIdNum : null
      );
      setHomeworks(list);
    } catch (err: any) {
      setError(
        extractApiErrorMessage(err, 'Không thể tải danh sách bài tập.')
      );
    } finally {
      setLoading(false);
    }
  }, [selectedClassId]);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    loadHomeworks();
  }, [loadHomeworks]);

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      {/* Header + CTA Tạo bài tập */}
      <Card large className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              QUẢN LÝ BÀI TẬP
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink">
              Bài tập các lớp dạy
            </h2>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
            <BookOutlineIcon className="h-5 w-5" />
          </div>
        </div>

        {/* Bộ lọc lớp + nút Giao từ giáo trình / Tự soạn */}
        <div className="space-y-2.5">
          <div>
            <label htmlFor="teacher-hw-class-filter" className="sr-only">
              Lọc theo lớp
            </label>
            <select
              id="teacher-hw-class-filter"
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              disabled={classesLoading}
              className="w-full min-h-[42px] rounded-xl border border-line bg-surface-subtle px-3.5 py-2 text-xs font-medium text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:opacity-60"
            >
              <option value="">
                {classesLoading ? 'Đang tải danh sách lớp...' : 'Tất cả các lớp'}
              </option>
              {classes.map((cls) => (
                <option key={cls.id} value={String(cls.id)}>
                  {cls.className}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <PrimaryButton
              type="button"
              onClick={() =>
                navigate('/teacher/homeworks/create', {
                  state: {
                    mode: 'curriculum',
                    classId: selectedClassId || undefined,
                  },
                })
              }
              className="min-h-[42px] px-3 py-2 text-xs"
            >
              <BookOutlineIcon className="h-4 w-4 shrink-0" />
              <span>Giao từ giáo trình</span>
            </PrimaryButton>

            <SecondaryButton
              type="button"
              onClick={() =>
                navigate('/teacher/homeworks/create', {
                  state: {
                    mode: 'manual',
                    classId: selectedClassId || undefined,
                  },
                })
              }
              className="min-h-[42px] px-3 py-2 text-xs"
            >
              + Tạo tự soạn
            </SecondaryButton>
          </div>
        </div>
      </Card>

      {/* Banner thông báo tạo bài tập thành công */}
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

      {/* Thanh tiêu đề danh sách + Làm mới */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-ink-secondary">
          {loading ? 'Đang tải...' : `${homeworks.length} bài tập`}
        </span>
        <button
          type="button"
          onClick={loadHomeworks}
          disabled={loading}
          className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
        >
          <RefreshOutlineIcon
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
          />
          Làm mới
        </button>
      </div>

      {/* Danh sách bài tập */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          <Card className="p-4 space-y-2.5">
            <div className="h-4 w-28 rounded-pill bg-surface-subtle" />
            <div className="h-4 w-3/4 rounded bg-surface-subtle" />
            <div className="h-3 w-full rounded bg-surface-subtle" />
          </Card>
          <Card className="p-4 space-y-2.5">
            <div className="h-4 w-24 rounded-pill bg-surface-subtle" />
            <div className="h-4 w-2/3 rounded bg-surface-subtle" />
            <div className="h-3 w-5/6 rounded bg-surface-subtle" />
          </Card>
        </div>
      ) : error ? (
        <Card className="p-5 text-center">
          <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không tải được danh sách bài tập
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{error}</p>
          <SecondaryButton
            onClick={loadHomeworks}
            className="mt-4 min-h-[38px] px-4 py-1.5 text-xs"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            Thử lại
          </SecondaryButton>
        </Card>
      ) : homeworks.length === 0 ? (
        <Card className="p-8 text-center">
          <BookOutlineIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Chưa có bài tập nào
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {selectedClassId
              ? 'Lớp này chưa có bài tập nào được giao.'
              : 'Nhấn "Tạo bài tập" để giao bài tập mới cho lớp của bạn.'}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {homeworks.map((hw) => {
            const hasCurriculumLabel =
              hw.curriculumLessonNumber != null ||
              Boolean(hw.curriculumLessonTitle?.trim());
            const curriculumLabel =
              hw.curriculumLessonNumber != null &&
              hw.curriculumLessonTitle?.trim()
                ? `Bài ${hw.curriculumLessonNumber}: ${hw.curriculumLessonTitle.trim()}`
                : hw.curriculumLessonTitle?.trim()
                ? hw.curriculumLessonTitle.trim()
                : hw.curriculumLessonNumber != null
                ? `Bài ${hw.curriculumLessonNumber}`
                : '';

            return (
              <Card key={hw.id} className="p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <Badge variant="gold">{hw.className}</Badge>
                    {hasCurriculumLabel && (
                      <Badge
                        variant="blue"
                        className="normal-case tracking-normal max-w-full"
                      >
                        <BookOutlineIcon className="h-3 w-3 shrink-0" />
                        <span className="truncate">{curriculumLabel}</span>
                      </Badge>
                    )}
                  </div>
                  {hw.createdAt && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted shrink-0">
                      <ClockOutlineIcon className="h-3 w-3" />
                      {formatRelativeTimeVi(hw.createdAt)}
                    </span>
                  )}
                </div>

                <h3 className="text-sm font-bold leading-snug text-ink">
                  {hw.title}
                </h3>

                {hw.description && (
                  <p className="line-clamp-3 whitespace-pre-line text-xs leading-relaxed text-ink-secondary">
                    {hw.description}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink-secondary">
                    <CalendarOutlineIcon className="h-3.5 w-3.5 text-teal" />
                    Hạn nộp:{' '}
                    <strong className="text-ink tabular-nums">
                      {hw.dueDate
                        ? formatUtcDateDdMmYyyyVn(hw.dueDate)
                        : 'Không giới hạn'}
                    </strong>
                  </span>

                  {(hw.attachmentUrl || hw.referenceLink) && (
                    <div className="flex flex-wrap items-center gap-3">
                      {hw.attachmentUrl && (
                        <a
                          href={hw.attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-teal hover:underline"
                        >
                          <FileTextOutlineIcon className="h-3.5 w-3.5" />
                          <span>Tệp đính kèm</span>
                          <ExternalLinkOutlineIcon className="h-3 w-3" />
                        </a>
                      )}
                      {hw.referenceLink && (
                        <a
                          href={hw.referenceLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                        >
                          <LinkOutlineIcon className="h-3.5 w-3.5" />
                          <span>Link tham khảo</span>
                          <ExternalLinkOutlineIcon className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
