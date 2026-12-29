import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { getStoredUser } from '../utils/authStorage';
import {
  Badge,
  Card,
  InputPill,
  PageHeader,
  SecondaryButton,
} from '../components/ui';
import {
  AlertTriangleIcon,
  CloseIcon,
  CurriculumIcon,
  InfoCircleIcon,
} from '../components/RoxyIcons';

const ALLOWED_ROLES = ['SuperAdmin', 'BranchManager', 'Teacher'];

export default function Curriculum() {
  const [currentUser] = useState(() => getStoredUser());
  const canAccess = ALLOWED_ROLES.includes(currentUser.role);
  const isSuperAdmin = currentUser.role === 'SuperAdmin';
  const isTeacher = currentUser.role === 'Teacher';

  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!canAccess) return undefined;

    let ignore = false;
    const fetchAccessibleCourses = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await axiosClient.get('/curriculum-lessons/courses');
        if (!ignore) {
          setCourses(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi khi tải danh sách khóa học giáo trình:', err);
          setError(
            err.response?.data?.message ||
              'Không thể tải danh sách khóa học. Vui lòng kiểm tra kết nối máy chủ và thử lại.'
          );
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    fetchAccessibleCourses();
    return () => {
      ignore = true;
    };
  }, [canAccess, reloadKey]);

  const filteredCourses = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return courses;
    return courses.filter(
      (c) =>
        (c.courseName && c.courseName.toLowerCase().includes(term)) ||
        (c.courseCode && c.courseCode.toLowerCase().includes(term)) ||
        (c.description && c.description.toLowerCase().includes(term))
    );
  }, [courses, searchTerm]);

  if (!canAccess) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Chương trình đào tạo"
        title={
          <span className="inline-flex items-center gap-2.5 flex-wrap">
            <span>Giáo trình</span>
            <Badge variant="gold">{courses.length} khóa học</Badge>
          </span>
        }
        description={
          isTeacher
            ? 'Danh sách giáo trình các khóa học bạn đang phụ trách giảng dạy (chế độ chỉ đọc).'
            : isSuperAdmin
            ? 'Chọn một khóa học để soạn, sắp xếp bài học và đính kèm bài tập mẫu.'
            : 'Xem nội dung giáo trình và bài tập mẫu của các khóa học tại trung tâm (chế độ chỉ đọc).'
        }
        actions={
          !isTeacher && (
            <SecondaryButton as={Link} to="/courses">
              ← Quản lý Khóa học
            </SecondaryButton>
          )
        }
      />

      {!isSuperAdmin && (
        <div className="rounded-card border border-gold/40 bg-gold-soft/60 px-4 py-3 text-xs md:text-sm text-teal flex items-start gap-2.5">
          <InfoCircleIcon className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            <strong>Chế độ chỉ đọc:</strong> Bạn có thể xem chi tiết nội dung bài học, tải tệp đính kèm và mở liên kết bài tập mẫu. Chỉ Quản trị cấp cao mới có quyền soạn hoặc chỉnh sửa giáo trình.
          </span>
        </div>
      )}

      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-ink-muted">
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z"
                />
              </svg>
            </span>
            <InputPill
              type="text"
              placeholder="Tìm theo tên hoặc mã khóa học..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-9"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="absolute inset-y-0 right-3 flex items-center text-ink-muted hover:text-ink cursor-pointer"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            )}
          </div>
          {searchTerm && (
            <SecondaryButton type="button" onClick={() => setSearchTerm('')}>
              Đặt lại
            </SecondaryButton>
          )}
        </div>
      </Card>

      {error && (
        <Card className="p-5 border-rose-200 bg-rose-50/70">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5 text-sm text-rose-800">
              <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            <SecondaryButton
              type="button"
              onClick={() => setReloadKey((prev) => prev + 1)}
              className="shrink-0"
            >
              Thử lại
            </SecondaryButton>
          </div>
        </Card>
      )}

      {loading ? (
        <Card className="flex flex-col items-center justify-center py-16 text-ink-muted">
          <div className="w-8 h-8 border-3 border-teal border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-sm font-medium">Đang tải danh sách khóa học...</p>
        </Card>
      ) : filteredCourses.length === 0 ? (
        <Card className="flex flex-col items-center justify-center py-16 px-4 text-center">
          <div className="w-16 h-16 rounded-full bg-surface-subtle border border-line flex items-center justify-center mb-3 text-teal">
            <CurriculumIcon className="h-7 w-7" />
          </div>
          <h3 className="text-base font-bold text-ink">
            {searchTerm ? 'Không tìm thấy khóa học phù hợp' : 'Chưa có khóa học nào trong phạm vi xem'}
          </h3>
          <p className="text-xs md:text-sm text-ink-secondary mt-1 max-w-md">
            {searchTerm
              ? 'Thử thay đổi từ khóa tìm kiếm để xem các khóa học khác.'
              : isTeacher
              ? 'Bạn hiện chưa được phân công giảng dạy lớp học nào có giáo trình.'
              : 'Chưa có khóa học nào được thiết lập trong hệ thống.'}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCourses.map((course) => (
            <Card
              key={course.id}
              interactive
              className="p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {course.courseCode && (
                      <span className="inline-block rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-ink border border-line font-mono">
                        {course.courseCode}
                      </span>
                    )}
                    {course.isActive ? (
                      <Badge variant="emerald">Đang mở</Badge>
                    ) : (
                      <Badge variant="neutral">Tạm ngưng</Badge>
                    )}
                  </div>
                  <Badge variant="gold">
                    {course.activeLessonCount ?? 0} bài học
                  </Badge>
                </div>

                <div>
                  <h2 className="text-base font-bold text-ink leading-snug">
                    {course.courseName}
                  </h2>
                  <p className="mt-1 text-xs text-ink-secondary line-clamp-2 leading-relaxed">
                    {course.description || 'Chưa có mô tả cho khóa học này.'}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-line/60 flex items-center justify-between gap-3">
                <span className="text-xs text-ink-muted tabular-nums">
                  Chuẩn:{' '}
                  <strong className="text-ink">
                    {course.totalSessions
                      ? `${course.totalSessions} ${course.durationUnit?.trim() || 'buổi'}`
                      : '—'}
                  </strong>
                </span>
                <SecondaryButton
                  as={Link}
                  to={`/courses/${course.id}/curriculum`}
                  className="px-4 py-2 text-xs"
                >
                  <span>{isSuperAdmin ? 'Quản lý giáo trình' : 'Xem giáo trình'}</span>
                  <span aria-hidden="true">→</span>
                </SecondaryButton>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
