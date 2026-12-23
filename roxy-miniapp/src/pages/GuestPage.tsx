import React, { useCallback, useEffect, useState } from 'react';
import { fetchNewsfeeds, fetchPublicCourses } from '@/api/academicApi';
import logo from '@/assets/logo-roxy-v2.svg';
import CourseCoverImage from '@/components/CourseCoverImage';
import {
  AlertTriangleOutlineIcon,
  AwardOutlineIcon,
  BellOutlineIcon,
  BookOutlineIcon,
  CalendarOutlineIcon,
  CheckOutlineIcon,
  ChevronDownOutlineIcon,
  ClockOutlineIcon,
  GraduationCapOutlineIcon,
  LockOutlineIcon,
  MapPinOutlineIcon,
  NewspaperOutlineIcon,
  PhoneOutlineIcon,
  PinOutlineIcon,
  RefreshOutlineIcon,
  UserOutlineIcon,
  WalletOutlineIcon,
} from '@/components/icons';
import { Badge, Card, PrimaryButton, SecondaryButton } from '@/components/ui';
import {
  formatCourseDuration,
  formatRelativeTimeVi,
  type NewsfeedDto,
  type PublicCourseDto,
} from '@/types/academic';

const HOTLINE_DISPLAY = '0326 538 824';
const HOTLINE_TEL = '0326538824';

interface GuestPageProps {
  onRequestLogin: (reason?: string) => void;
}

const PRIVATE_FEATURES = [
  {
    key: 'schedules',
    label: 'Lịch học',
    icon: CalendarOutlineIcon,
    reason: 'Vui lòng đăng nhập để xem lịch học của bé.',
  },
  {
    key: 'attendance',
    label: 'Điểm danh',
    icon: CheckOutlineIcon,
    reason: 'Vui lòng đăng nhập để theo dõi chuyên cần và điểm danh của bé.',
  },
  {
    key: 'homeworks',
    label: 'Bài tập',
    icon: BookOutlineIcon,
    reason: 'Vui lòng đăng nhập để xem và nộp bài tập của bé.',
  },
  {
    key: 'stars',
    label: 'Sao & Đánh giá',
    icon: AwardOutlineIcon,
    reason: 'Vui lòng đăng nhập để xem sao thưởng và nhận xét của giáo viên.',
  },
  {
    key: 'tuitions',
    label: 'Học phí',
    icon: WalletOutlineIcon,
    reason: 'Vui lòng đăng nhập để xem thông tin học phí và thanh toán.',
  },
  {
    key: 'notifications',
    label: 'Thông báo',
    icon: BellOutlineIcon,
    reason: 'Vui lòng đăng nhập để xem thông báo riêng từ trung tâm.',
  },
] as const;

export default function GuestPage({ onRequestLogin }: GuestPageProps) {
  const [courses, setCourses] = useState<PublicCourseDto[]>([]);
  const [coursesLoading, setCoursesLoading] = useState(true);
  const [coursesError, setCoursesError] = useState<string | null>(null);
  const [expandedCourseIds, setExpandedCourseIds] = useState<Set<number>>(
    () => new Set()
  );

  const [newsfeeds, setNewsfeeds] = useState<NewsfeedDto[]>([]);
  const [newsLoading, setNewsLoading] = useState(true);
  const [newsError, setNewsError] = useState<string | null>(null);
  const [expandedNewsIds, setExpandedNewsIds] = useState<Set<number>>(
    () => new Set()
  );

  const loadCourses = useCallback(async () => {
    setCoursesLoading(true);
    setCoursesError(null);
    try {
      const list = await fetchPublicCourses();
      setCourses(list);
    } catch {
      setCoursesError('Không tải được danh sách khóa học. Vui lòng thử lại.');
    } finally {
      setCoursesLoading(false);
    }
  }, []);

  const loadNewsfeeds = useCallback(async () => {
    setNewsLoading(true);
    setNewsError(null);
    try {
      const list = await fetchNewsfeeds();
      setNewsfeeds(list);
    } catch {
      setNewsError('Không tải được bản tin công khai. Vui lòng thử lại.');
    } finally {
      setNewsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCourses();
    void loadNewsfeeds();
  }, [loadCourses, loadNewsfeeds]);

  const toggleCourseExpand = (id: number) => {
    setExpandedCourseIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleNewsExpand = (id: number) => {
    setExpandedNewsIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div
      className="min-h-dvh bg-mint-canvas text-ink"
      style={{ paddingTop: 'var(--roxy-screen-safe-top)' }}
    >
      <div className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 pb-10 pt-4">
        {/* 1. Giới thiệu Học viện Roxy Academy + Nút đăng nhập */}
        <Card large className="overflow-hidden p-5 sm:p-6">
          <div className="flex items-center gap-3.5">
            <img
              src={logo}
              alt="Học viện Roxy Academy"
              className="h-14 w-auto shrink-0"
            />
            <div className="min-w-0">
              <Badge variant="gold">Gần 20 năm đồng hành</Badge>
              <h1 className="mt-1.5 text-xl font-bold tracking-[-0.02em] text-ink">
                Học viện Roxy Academy
              </h1>
            </div>
          </div>

          <p className="mt-3.5 text-xs leading-relaxed text-ink-secondary">
            Trung tâm giáo dục trẻ em chuyên sâu các chương trình Tiền tiểu học,
            Luyện chữ đẹp, Tư duy logic, Gia sư cấp 1-2-3, Lớp vẽ, Kỹ năng sống,
            Giáo dục giới tính và Dạy trẻ phổ tự kỷ tại 2 cơ sở P. Bình Trưng,
            TP.HCM.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-ink-secondary">
            <span className="inline-flex items-center gap-1 rounded-pill bg-surface-subtle px-2.5 py-1">
              <MapPinOutlineIcon className="h-3.5 w-3.5 text-teal" />
              P. Bình Trưng, TP.HCM
            </span>
            <a
              href={`tel:${HOTLINE_TEL}`}
              className="inline-flex items-center gap-1 rounded-pill bg-gold-soft/80 px-2.5 py-1 font-semibold text-teal hover:bg-gold-soft"
            >
              <PhoneOutlineIcon className="h-3.5 w-3.5 text-teal" />
              Hotline: {HOTLINE_DISPLAY}
            </a>
          </div>

          <div className="mt-5">
            <PrimaryButton
              onClick={() => onRequestLogin()}
              className="w-full py-3 text-sm"
            >
              <UserOutlineIcon className="h-4 w-4 text-teal" />
              <span>Đăng nhập dành cho phụ huynh &amp; giáo viên</span>
            </PrimaryButton>
          </div>
        </Card>

        {/* 2. Tính năng dành riêng cho phụ huynh & giáo viên (yêu cầu đăng nhập) */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-bold text-ink">
              Tiện ích phụ huynh &amp; học viên
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
              <LockOutlineIcon className="h-3 w-3" />
              Cần đăng nhập
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {PRIVATE_FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onRequestLogin(item.reason)}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-card border border-line/80 bg-surface p-3 text-center shadow-xs transition hover:border-line-strong hover:bg-surface-subtle active:scale-[0.98] cursor-pointer"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-mint-canvas text-teal">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-semibold text-ink">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Danh sách khóa học công khai */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div>
              <h2 className="text-base font-bold text-ink">
                Khóa học tại Roxy Academy
              </h2>
              <p className="text-[11px] text-ink-secondary">
                Thông tin chương trình học dành cho học viên
              </p>
            </div>
            <button
              type="button"
              onClick={loadCourses}
              disabled={coursesLoading}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
            >
              <RefreshOutlineIcon
                className={`h-3.5 w-3.5 ${coursesLoading ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>
          </div>

          {coursesLoading ? (
            <div className="space-y-3 animate-pulse">
              <Card className="p-4 space-y-2.5">
                <div className="h-36 rounded-xl bg-surface-subtle" />
                <div className="h-4 w-2/3 rounded bg-surface-subtle" />
                <div className="h-3 w-full rounded bg-surface-subtle" />
              </Card>
            </div>
          ) : coursesError ? (
            <Card className="p-5 text-center">
              <AlertTriangleOutlineIcon className="mx-auto h-7 w-7 text-rose-500" />
              <p className="mt-2 text-xs text-ink-secondary">{coursesError}</p>
              <SecondaryButton
                onClick={loadCourses}
                className="mt-3 min-h-[36px] px-4 py-1.5 text-xs"
              >
                <RefreshOutlineIcon className="h-3.5 w-3.5" />
                <span>Thử lại</span>
              </SecondaryButton>
            </Card>
          ) : courses.length === 0 ? (
            <Card className="p-5 text-center">
              <GraduationCapOutlineIcon className="mx-auto h-8 w-8 text-ink-muted" />
              <p className="mt-2 text-xs text-ink-secondary">
                Hiện chưa có khóa học công khai nào.
              </p>
            </Card>
          ) : (
            <div className="space-y-3">
              {courses.map((course) => {
                const isExpanded = expandedCourseIds.has(course.id);
                const hasMoreDetails = Boolean(
                  course.introduction?.trim() || course.content?.trim()
                );
                const durationText = formatCourseDuration(
                  course.totalSessions,
                  course.durationUnit
                );

                return (
                  <Card key={course.id} className="overflow-hidden">
                    {course.imageUrl && (
                      <CourseCoverImage
                        imageUrl={course.imageUrl}
                        courseName={course.courseName}
                        className="aspect-[16/9] w-full object-cover"
                      />
                    )}
                    <div className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-bold text-ink leading-snug">
                          {course.courseName}
                        </h3>
                        {durationText && (
                          <Badge variant="gold" className="shrink-0">
                            <ClockOutlineIcon className="h-3 w-3" />
                            {durationText}
                          </Badge>
                        )}
                      </div>

                      {course.description && (
                        <p className="text-xs leading-relaxed text-ink-secondary">
                          {course.description}
                        </p>
                      )}

                      {isExpanded && hasMoreDetails && (
                        <div className="space-y-2 rounded-xl bg-surface-subtle p-3 text-xs text-ink-secondary">
                          {course.introduction && (
                            <div>
                              <p className="font-semibold text-ink">
                                Giới thiệu khóa học
                              </p>
                              <p className="mt-0.5 whitespace-pre-line leading-relaxed">
                                {course.introduction}
                              </p>
                            </div>
                          )}
                          {course.content && (
                            <div>
                              <p className="font-semibold text-ink">
                                Nội dung chương trình
                              </p>
                              <p className="mt-0.5 whitespace-pre-line leading-relaxed">
                                {course.content}
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        {hasMoreDetails ? (
                          <button
                            type="button"
                            onClick={() => toggleCourseExpand(course.id)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline cursor-pointer"
                          >
                            <span>
                              {isExpanded ? 'Thu gọn' : 'Xem giới thiệu & nội dung'}
                            </span>
                            <ChevronDownOutlineIcon
                              className={`h-3.5 w-3.5 transition-transform ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>
                        ) : (
                          <span />
                        )}

                        <SecondaryButton
                          onClick={() =>
                            onRequestLogin(
                              `Vui lòng đăng nhập để đăng ký tư vấn khóa học "${course.courseName}".`
                            )
                          }
                          className="min-h-[36px] px-3.5 py-1.5 text-xs"
                        >
                          Đăng ký khóa học
                        </SecondaryButton>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. Bản tin công khai */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div>
              <h2 className="text-base font-bold text-ink">
                Bảng tin Roxy Academy
              </h2>
              <p className="text-[11px] text-ink-secondary">
                Hoạt động và thông báo chung từ trung tâm
              </p>
            </div>
            <button
              type="button"
              onClick={loadNewsfeeds}
              disabled={newsLoading}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
            >
              <RefreshOutlineIcon
                className={`h-3.5 w-3.5 ${newsLoading ? 'animate-spin' : ''}`}
              />
              <span>Làm mới</span>
            </button>
          </div>

          {newsLoading ? (
            <div className="space-y-3 animate-pulse">
              <Card className="p-4 space-y-2">
                <div className="h-4 w-3/4 rounded bg-surface-subtle" />
                <div className="h-3 w-full rounded bg-surface-subtle" />
                <div className="h-3 w-5/6 rounded bg-surface-subtle" />
              </Card>
            </div>
          ) : newsError ? (
            <Card className="p-5 text-center">
              <AlertTriangleOutlineIcon className="mx-auto h-7 w-7 text-rose-500" />
              <p className="mt-2 text-xs text-ink-secondary">{newsError}</p>
              <SecondaryButton
                onClick={loadNewsfeeds}
                className="mt-3 min-h-[36px] px-4 py-1.5 text-xs"
              >
                <RefreshOutlineIcon className="h-3.5 w-3.5" />
                <span>Thử lại</span>
              </SecondaryButton>
            </Card>
          ) : newsfeeds.length === 0 ? (
            <Card className="p-5 text-center">
              <NewspaperOutlineIcon className="mx-auto h-8 w-8 text-ink-muted" />
              <p className="mt-2 text-xs text-ink-secondary">
                Chưa có bản tin nào được đăng.
              </p>
            </Card>
          ) : (
            <div className="space-y-3">
              {newsfeeds.map((item) => {
                const isExpanded = expandedNewsIds.has(item.id);
                const content = item.content || '';
                const isLong = content.length > 180;

                return (
                  <Card key={item.id} className="overflow-hidden p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.isPinned && (
                        <Badge variant="gold">
                          <PinOutlineIcon className="h-3 w-3" />
                          Ghim
                        </Badge>
                      )}
                      {item.branchName && (
                        <Badge variant="neutral">{item.branchName}</Badge>
                      )}
                      <span className="ml-auto text-[11px] text-ink-muted">
                        {formatRelativeTimeVi(item.createdAt)}
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-ink leading-snug">
                      {item.title}
                    </h3>

                    {item.imageUrl && (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="aspect-[16/9] w-full rounded-xl object-cover bg-surface-subtle"
                        loading="lazy"
                      />
                    )}

                    <p
                      className={`whitespace-pre-line text-xs leading-relaxed text-ink-secondary ${
                        !isExpanded && isLong ? 'line-clamp-3' : ''
                      }`}
                    >
                      {content}
                    </p>

                    {isLong && (
                      <button
                        type="button"
                        onClick={() => toggleNewsExpand(item.id)}
                        className="text-xs font-semibold text-teal hover:underline cursor-pointer"
                      >
                        {isExpanded ? 'Thu gọn' : 'Xem thêm'}
                      </button>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        {/* 5. Footer liên hệ */}
        <div className="border-t border-line/70 pt-4 text-center text-[11px] text-ink-muted space-y-1">
          <p className="font-medium text-ink-secondary">
            Học viện Roxy Academy • P. Bình Trưng, TP.HCM
          </p>
          <p>
            Hotline tư vấn &amp; hỗ trợ:{' '}
            <a
              href={`tel:${HOTLINE_TEL}`}
              className="font-semibold text-teal hover:underline"
            >
              {HOTLINE_DISPLAY}
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
