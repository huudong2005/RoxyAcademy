import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { fetchBranches, fetchCourses } from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  BuildingOutlineIcon,
  CheckOutlineIcon,
  ChevronRightOutlineIcon,
  ClockOutlineIcon,
  CloseOutlineIcon,
  GraduationCapOutlineIcon,
  MapPinOutlineIcon,
  PhoneOutlineIcon,
  RefreshOutlineIcon,
  WalletOutlineIcon,
} from '@/components/icons';
import CourseCoverImage from '@/components/CourseCoverImage';
import TodayTopBar from '@/components/TodayTopBar';
import { Badge, Card, SecondaryButton } from '@/components/ui';
import {
  formatCourseDuration,
  formatVnd,
  hasCourseFee,
  type BranchDto,
  type CourseDto,
} from '@/types/academic';

const HOTLINE_DISPLAY = '0326 538 824';
const HOTLINE_TEL = '0326538824';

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

export default function CoursesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as { registrationSuccess?: string } | null;

  const [successBanner, setSuccessBanner] = useState<string | null>(
    locationState?.registrationSuccess || null
  );

  const [courses, setCourses] = useState<CourseDto[]>([]);
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [coursesError, setCoursesError] = useState<string | null>(null);

  const [branches, setBranches] = useState<BranchDto[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(true);
  const [branchesError, setBranchesError] = useState<string | null>(null);

  useEffect(() => {
    if (locationState?.registrationSuccess) {
      setSuccessBanner(locationState.registrationSuccess);
      // Xóa state trong history để khi quay lại không hiện lại banner cũ
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [locationState?.registrationSuccess, location.pathname, navigate]);

  const loadCourses = useCallback(async () => {
    setCoursesLoading(true);
    setCoursesError(null);
    try {
      const list = await fetchCourses();
      setCourses(list);
    } catch (err: any) {
      setCoursesError(
        extractApiErrorMessage(err, 'Không tải được danh sách khóa học.')
      );
    } finally {
      setCoursesLoading(false);
    }
  }, []);

  const loadBranches = useCallback(async () => {
    setBranchesLoading(true);
    setBranchesError(null);
    try {
      const list = await fetchBranches();
      setBranches(list);
    } catch (err: any) {
      setBranchesError(
        extractApiErrorMessage(err, 'Không tải được danh sách cơ sở.')
      );
    } finally {
      setBranchesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCourses();
    loadBranches();
  }, [loadCourses, loadBranches]);

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      <TodayTopBar />

      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-ink">Khóa học Roxy Academy</h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Chọn khóa học để xem chi tiết và đăng ký tư vấn cho bé.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {!coursesLoading && !coursesError && (
            <Badge variant="gold">{courses.length} khóa</Badge>
          )}
          <button
            type="button"
            onClick={loadCourses}
            disabled={coursesLoading}
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
          >
            <RefreshOutlineIcon
              className={`h-3.5 w-3.5 ${coursesLoading ? 'animate-spin' : ''}`}
            />
            Làm mới
          </button>
        </div>
      </div>

      {/* Banner thông báo đăng ký thành công */}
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

      {/* Danh sách khóa học */}
      {coursesLoading ? (
        <div className="space-y-3 animate-pulse">
          <Card className="overflow-hidden">
            <div className="aspect-[16/9] w-full bg-surface-subtle" />
            <div className="p-4 space-y-2.5">
              <div className="h-4 w-2/3 rounded bg-surface-subtle" />
              <div className="h-3 w-full rounded bg-surface-subtle" />
              <div className="h-3 w-4/5 rounded bg-surface-subtle" />
              <div className="flex justify-between gap-2 pt-2">
                <div className="h-5 w-20 rounded-pill bg-surface-subtle" />
                <div className="h-5 w-28 rounded-pill bg-surface-subtle" />
              </div>
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="aspect-[16/9] w-full bg-surface-subtle" />
            <div className="p-4 space-y-2.5">
              <div className="h-4 w-1/2 rounded bg-surface-subtle" />
              <div className="h-3 w-full rounded bg-surface-subtle" />
              <div className="flex justify-between gap-2 pt-2">
                <div className="h-5 w-20 rounded-pill bg-surface-subtle" />
                <div className="h-5 w-28 rounded-pill bg-surface-subtle" />
              </div>
            </div>
          </Card>
        </div>
      ) : coursesError ? (
        <Card className="p-5 text-center">
          <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không tải được danh sách khóa học
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{coursesError}</p>
          <SecondaryButton
            onClick={loadCourses}
            className="mt-4 min-h-[38px] px-4 py-1.5 text-xs"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            Thử lại
          </SecondaryButton>
        </Card>
      ) : courses.length === 0 ? (
        <Card className="p-8 text-center">
          <GraduationCapOutlineIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Hiện chưa có khóa học nào đang mở
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Vui lòng liên hệ trung tâm Roxy Academy để được tư vấn trực tiếp.
          </p>
        </Card>
      ) : (
        <div className="flex flex-col gap-3.5">
          {courses.map((course) => {
            const shortIntro =
              course.introduction?.trim() || course.description?.trim() || '';
            const durationText = formatCourseDuration(
              course.totalSessions,
              course.durationUnit
            );
            const showFee = hasCourseFee(course.defaultFee);

            return (
              <Card
                key={course.id}
                interactive
                role="button"
                tabIndex={0}
                onClick={() =>
                  navigate(`/courses/${course.id}`, { state: { course } })
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(`/courses/${course.id}`, { state: { course } });
                  }
                }}
                className="overflow-hidden cursor-pointer"
              >
                <div className="relative border-b border-line/60">
                  <CourseCoverImage
                    imageUrl={course.imageUrl}
                    courseName={course.courseName}
                    variant="card"
                  />
                  {course.courseCode && (
                    <span className="absolute left-3 top-3 inline-flex items-center rounded-pill border border-gold/50 bg-surface/95 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal shadow-xs backdrop-blur-xs">
                      {course.courseCode}
                    </span>
                  )}
                </div>

                <div className="p-4">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[15px] font-bold text-ink leading-snug">
                        {course.courseName}
                      </h3>
                      {shortIntro && (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-ink-secondary">
                          {shortIntro}
                        </p>
                      )}
                    </div>
                    <ChevronRightOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                  </div>

                  {(durationText || showFee) && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2.5 text-xs">
                      {durationText && (
                        <span className="inline-flex items-center gap-1.5 font-medium text-ink-secondary">
                          <ClockOutlineIcon className="h-3.5 w-3.5 text-teal" />
                          {durationText}
                        </span>
                      )}
                      {showFee && (
                        <span className="inline-flex items-center gap-1.5 font-bold text-teal tabular-nums">
                          <WalletOutlineIcon className="h-3.5 w-3.5 text-gold-active" />
                          {formatVnd(course.defaultFee)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Footer: Thông tin trung tâm & danh sách cơ sở (dời từ AccountPage) */}
      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BuildingOutlineIcon className="h-4 w-4 text-teal" />
            <h3 className="text-sm font-bold text-ink">
              Thông tin trung tâm Roxy Academy
            </h3>
          </div>
          <a
            href={`tel:${HOTLINE_TEL}`}
            className="inline-flex items-center gap-1 rounded-pill border border-gold/50 bg-gold-soft px-3 py-1 text-xs font-semibold text-teal hover:border-gold"
          >
            <PhoneOutlineIcon className="h-3.5 w-3.5" />
            {HOTLINE_DISPLAY}
          </a>
        </div>

        {branchesLoading ? (
          <div className="space-y-2.5 animate-pulse">
            <div className="h-16 rounded-xl bg-surface-subtle" />
            <div className="h-16 rounded-xl bg-surface-subtle" />
          </div>
        ) : branchesError ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            <p>{branchesError}</p>
            <button
              type="button"
              onClick={loadBranches}
              className="mt-2 inline-flex items-center gap-1 font-semibold underline cursor-pointer"
            >
              <RefreshOutlineIcon className="h-3.5 w-3.5" />
              Thử lại
            </button>
          </div>
        ) : branches.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Chưa có thông tin cơ sở đang hoạt động.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {branches.map((branch) => (
              <li
                key={branch.id}
                className="rounded-xl border border-line/70 bg-mint-canvas/50 p-3"
              >
                <p className="text-sm font-semibold text-ink">
                  {branch.branchName}
                </p>
                <p className="mt-1 flex items-start gap-1.5 text-xs text-ink-secondary">
                  <MapPinOutlineIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" />
                  <span>{branch.address}</span>
                </p>
                {branch.phone && (
                  <a
                    href={`tel:${branch.phone.replace(/\s+/g, '')}`}
                    className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-teal hover:underline"
                  >
                    <PhoneOutlineIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>{branch.phone}</span>
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
