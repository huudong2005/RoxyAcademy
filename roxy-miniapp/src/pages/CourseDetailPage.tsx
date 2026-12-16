import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { fetchCourseById } from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  ChevronLeftOutlineIcon,
  ClockOutlineIcon,
  GraduationCapOutlineIcon,
  RefreshOutlineIcon,
  WalletOutlineIcon,
} from '@/components/icons';
import {
  Badge,
  Card,
  PrimaryButton,
  SecondaryButton,
} from '@/components/ui';
import { formatVnd, type CourseDto } from '@/types/academic';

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

export default function CourseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const stateCourse = (location.state as { course?: CourseDto } | null)?.course;

  const courseId = Number(id);
  const [course, setCourse] = useState<CourseDto | null>(
    stateCourse && stateCourse.id === courseId ? stateCourse : null
  );
  const [loading, setLoading] = useState(!course);
  const [error, setError] = useState<string | null>(null);

  const loadCourse = useCallback(async () => {
    if (!Number.isInteger(courseId) || courseId <= 0) {
      setError('Mã khóa học không hợp lệ.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await fetchCourseById(courseId);
      setCourse(data);
    } catch (err: any) {
      setError(
        extractApiErrorMessage(err, 'Không tải được thông tin khóa học.')
      );
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      <button
        type="button"
        onClick={() => navigate('/courses')}
        className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
      >
        <ChevronLeftOutlineIcon className="h-4 w-4" />
        <span>Quay lại danh sách khóa học</span>
      </button>

      {loading && !course ? (
        <Card large className="p-5 animate-pulse space-y-3">
          <div className="h-4 w-24 rounded bg-surface-subtle" />
          <div className="h-6 w-3/4 rounded bg-surface-subtle" />
          <div className="grid grid-cols-2 gap-3 pt-2">
            <div className="h-16 rounded-card bg-surface-subtle" />
            <div className="h-16 rounded-card bg-surface-subtle" />
          </div>
          <div className="h-24 w-full rounded-card bg-surface-subtle" />
        </Card>
      ) : error && !course ? (
        <Card className="p-5 text-center">
          <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không thể hiển thị khóa học
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{error}</p>
          <SecondaryButton
            onClick={loadCourse}
            className="mt-4 min-h-[38px] px-4 py-1.5 text-xs"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            Thử lại
          </SecondaryButton>
        </Card>
      ) : course ? (
        <>
          <Card large className="p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
                <GraduationCapOutlineIcon className="h-6 w-6" />
              </div>
              <div className="min-w-0 flex-1">
                {course.courseCode && (
                  <Badge variant="gold" className="mb-1.5">
                    {course.courseCode}
                  </Badge>
                )}
                <h2 className="text-lg font-bold leading-snug text-ink">
                  {course.courseName}
                </h2>
              </div>
            </div>

            {/* Thông số chính: Số buổi & Học phí */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-card border border-line/80 bg-surface-subtle p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                  <ClockOutlineIcon className="h-3.5 w-3.5 text-teal" />
                  <span>Thời lượng</span>
                </div>
                <p className="mt-1 text-sm font-bold text-ink tabular-nums">
                  {course.totalSessions != null
                    ? `${course.totalSessions} buổi`
                    : 'Liên hệ'}
                </p>
              </div>

              <div className="rounded-card border border-gold/40 bg-gold-soft/50 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-teal">
                  <WalletOutlineIcon className="h-3.5 w-3.5 text-gold-active" />
                  <span>Học phí</span>
                </div>
                <p className="mt-1 text-sm font-bold text-teal tabular-nums">
                  {course.defaultFee != null
                    ? formatVnd(course.defaultFee)
                    : 'Liên hệ'}
                </p>
              </div>
            </div>

            {/* Mô tả chi tiết */}
            <div className="border-t border-line/70 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Mô tả khóa học
              </h3>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-secondary">
                {course.description?.trim()
                  ? course.description
                  : 'Chưa có mô tả chi tiết cho khóa học này. Phụ huynh vui lòng nhấn "Đăng ký" để trung tâm tư vấn cụ thể.'}
              </p>
            </div>
          </Card>

          <PrimaryButton
            type="button"
            onClick={() =>
              navigate(`/courses/${course.id}/register`, {
                state: { course },
              })
            }
            className="w-full"
          >
            Đăng ký
          </PrimaryButton>
        </>
      ) : null}
    </div>
  );
}
