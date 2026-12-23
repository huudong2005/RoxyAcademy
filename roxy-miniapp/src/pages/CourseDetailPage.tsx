import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { fetchCourseById } from '@/api/academicApi';
import CourseCoverImage from '@/components/CourseCoverImage';
import {
  AlertTriangleOutlineIcon,
  ChevronLeftOutlineIcon,
  ClockOutlineIcon,
  RefreshOutlineIcon,
  WalletOutlineIcon,
} from '@/components/icons';
import {
  Badge,
  Card,
  PrimaryButton,
  SecondaryButton,
} from '@/components/ui';
import {
  formatCourseDuration,
  formatVnd,
  hasCourseFee,
  type CourseDto,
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
        <Card large className="overflow-hidden animate-pulse">
          <div className="aspect-[16/10] w-full bg-surface-subtle" />
          <div className="p-5 space-y-3">
            <div className="h-4 w-24 rounded bg-surface-subtle" />
            <div className="h-6 w-3/4 rounded bg-surface-subtle" />
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="h-16 rounded-card bg-surface-subtle" />
              <div className="h-16 rounded-card bg-surface-subtle" />
            </div>
            <div className="h-24 w-full rounded-card bg-surface-subtle" />
          </div>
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
        (() => {
          const introText =
            course.introduction?.trim() || course.description?.trim() || '';
          const contentText = course.content?.trim() || '';
          const hasAnyDetail = Boolean(introText || contentText);
          const durationText = formatCourseDuration(
            course.totalSessions,
            course.durationUnit
          );
          const showFee = hasCourseFee(course.defaultFee);

          return (
            <>
              <Card large className="overflow-hidden">
                {/* Ảnh lớn khóa học (fallback thương hiệu Roxy Academy) */}
                <div className="border-b border-line/60">
                  <CourseCoverImage
                    imageUrl={course.imageUrl}
                    courseName={course.courseName}
                    variant="hero"
                  />
                </div>

                <div className="p-5 space-y-4">
                  <div>
                    {course.courseCode && (
                      <Badge variant="gold" className="mb-2">
                        {course.courseCode}
                      </Badge>
                    )}
                    <h2 className="text-lg font-bold leading-snug text-ink">
                      {course.courseName}
                    </h2>
                  </div>

                  {/* Thông số chính: Số buổi & Học phí */}
                  {(durationText || showFee) && (
                    <div
                      className={`grid gap-3 ${
                        durationText && showFee ? 'grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {durationText && (
                        <div className="rounded-card border border-line/80 bg-surface-subtle p-3.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                            <ClockOutlineIcon className="h-3.5 w-3.5 text-teal" />
                            <span>Thời lượng</span>
                          </div>
                          <p className="mt-1 text-sm font-bold text-ink tabular-nums">
                            {durationText}
                          </p>
                        </div>
                      )}

                      {showFee && (
                        <div className="rounded-card border border-gold/40 bg-gold-soft/50 p-3.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-medium text-teal">
                            <WalletOutlineIcon className="h-3.5 w-3.5 text-gold-active" />
                            <span>Học phí</span>
                          </div>
                          <p className="mt-1 text-sm font-bold text-teal tabular-nums">
                            {formatVnd(course.defaultFee)}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Giới thiệu khóa học (ưu tiên introduction, fallback description) */}
                  {introText && (
                    <div className="border-t border-line/70 pt-4">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                        Giới thiệu khóa học
                      </h3>
                      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-secondary">
                        {introText}
                      </p>
                    </div>
                  )}

                  {/* Nội dung khóa học đầy đủ */}
                  {contentText && (
                    <div className="border-t border-line/70 pt-4">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                        Nội dung khóa học
                      </h3>
                      <div className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-secondary">
                        {contentText}
                      </div>
                    </div>
                  )}

                  {/* Fallback khi khóa cũ chưa có cả giới thiệu lẫn nội dung */}
                  {!hasAnyDetail && (
                    <div className="border-t border-line/70 pt-4">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                        Thông tin khóa học
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                        Chưa có mô tả chi tiết cho khóa học này. Phụ huynh vui
                        lòng nhấn &quot;Đăng ký&quot; để trung tâm tư vấn cụ
                        thể.
                      </p>
                    </div>
                  )}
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
          );
        })()
      ) : null}
    </div>
  );
}
