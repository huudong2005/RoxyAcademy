import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { getStoredUser } from '../utils/authStorage';
import ConfirmModal from '../components/ConfirmModal';
import {
  Badge,
  Card,
  CustomSelect,
  IconButton,
  InputPill,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
} from '../components/ui';
import {
  AlertTriangleIcon,
  CheckIcon,
  CloseIcon,
  CoursesIcon,
  EditIcon,
  InfoCircleIcon,
  LeaveRequestIcon,
  LinkIcon,
  LockIcon,
  PaperclipIcon,
  PlusIcon,
  SparklesIcon,
  XCircleIcon,
} from '../components/RoxyIcons';

const ALLOWED_ROLES = ['SuperAdmin', 'BranchManager', 'Teacher'];
const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_UPLOAD_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
];
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
const ACCEPT_UPLOAD_ATTR = ALLOWED_UPLOAD_EXTENSIONS.join(',');

function isImageUrl(url) {
  if (!url) return false;
  const cleanUrl = url.split('?')[0].split('#')[0].toLowerCase();
  return IMAGE_EXTENSIONS.some((ext) => cleanUrl.endsWith(ext));
}

function getFileNameFromUrl(url) {
  if (!url) return '';
  try {
    const parsed = new URL(url, window.location.origin);
    const segment = parsed.pathname.split('/').filter(Boolean).pop() || '';
    return decodeURIComponent(segment) || 'Tệp đính kèm';
  } catch {
    const clean = url.split('?')[0].split('#')[0];
    const segment = clean.split('/').filter(Boolean).pop() || '';
    return segment || 'Tệp đính kèm';
  }
}

function isValidHttpUrl(value) {
  const trimmed = (value || '').trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function formatDateTime(isoValue) {
  if (!isoValue) return '';
  const d = new Date(isoValue);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export default function CourseCurriculum() {
  const { courseId: courseIdParam } = useParams();
  const navigate = useNavigate();
  const numericCourseId = Number(courseIdParam);
  const isValidCourseId = Number.isInteger(numericCourseId) && numericCourseId > 0;

  const [currentUser] = useState(() => getStoredUser());
  const canAccess = ALLOWED_ROLES.includes(currentUser.role);
  const isSuperAdmin = currentUser.role === 'SuperAdmin';
  const isTeacher = currentUser.role === 'Teacher';
  const isReadOnly = !isSuperAdmin;

  // Danh sách khóa học được phép xem (cho bộ chọn chuyển nhanh)
  const [courses, setCourses] = useState([]);
  const [coursesLoaded, setCoursesLoaded] = useState(false);

  // Danh sách bài học của khóa hiện tại
  const [lessons, setLessons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [forbidden, setForbidden] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Bộ lọc
  const [searchTerm, setSearchTerm] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  // Toast
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showToast = (message, type = 'success') => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Modals
  const [detailLesson, setDetailLesson] = useState(null);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [formMode, setFormMode] = useState('CREATE'); // 'CREATE' | 'EDIT'
  const [editingLesson, setEditingLesson] = useState(null);
  const [hidingLesson, setHidingLesson] = useState(null);
  const [hideSubmitting, setHideSubmitting] = useState(false);

  // 1. Tải danh sách khóa học trong phạm vi quyền
  useEffect(() => {
    if (!canAccess) return undefined;

    let ignore = false;
    const fetchCourses = async () => {
      try {
        const res = await axiosClient.get('/curriculum-lessons/courses');
        if (!ignore) {
          setCourses(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi khi tải danh sách khóa học giáo trình:', err);
        }
      } finally {
        if (!ignore) {
          setCoursesLoaded(true);
        }
      }
    };

    fetchCourses();
    return () => {
      ignore = true;
    };
  }, [canAccess, reloadKey]);

  // 2. Tải danh sách bài học của khóa hiện tại
  useEffect(() => {
    if (!canAccess || !isValidCourseId) return undefined;

    let ignore = false;
    const fetchLessons = async () => {
      setLoading(true);
      setError('');
      setForbidden(false);
      try {
        const res = await axiosClient.get('/curriculum-lessons', {
          params: {
            courseId: numericCourseId,
            includeInactive: isSuperAdmin && showInactive,
          },
        });
        if (!ignore) {
          const list = Array.isArray(res.data) ? res.data : [];
          list.sort((a, b) => (a.lessonNumber - b.lessonNumber) || (a.id - b.id));
          setLessons(list);
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi khi tải giáo trình khóa học:', err);
          if (err.response?.status === 403) {
            setForbidden(true);
            setLessons([]);
          } else {
            setError(
              err.response?.data?.message ||
                'Không thể tải danh sách bài học giáo trình. Vui lòng kiểm tra kết nối và thử lại.'
            );
          }
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    fetchLessons();
    return () => {
      ignore = true;
    };
  }, [canAccess, isValidCourseId, numericCourseId, isSuperAdmin, showInactive, reloadKey]);

  const currentCourse = useMemo(() => {
    const matched = courses.find((c) => Number(c.id) === numericCourseId);
    if (matched) return matched;
    if (lessons.length > 0) {
      return {
        id: numericCourseId,
        courseCode: null,
        courseName: lessons[0].courseName,
        totalSessions: null,
        isActive: true,
      };
    }
    return null;
  }, [courses, numericCourseId, lessons]);

  const courseSelectOptions = useMemo(() => {
    return courses.map((c) => ({
      value: String(c.id),
      label: c.courseCode ? `${c.courseCode} — ${c.courseName}` : c.courseName,
    }));
  }, [courses]);

  const activeLessons = useMemo(
    () => lessons.filter((l) => l.isActive),
    [lessons]
  );

  const suggestedLessonNumber = useMemo(() => {
    if (activeLessons.length === 0) return 1;
    const maxNum = activeLessons.reduce(
      (max, item) => Math.max(max, Number(item.lessonNumber) || 0),
      0
    );
    return maxNum + 1;
  }, [activeLessons]);

  const filteredLessons = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return lessons;
    return lessons.filter((lesson) => {
      const buổiLabel = `buổi ${lesson.lessonNumber}`;
      return (
        buổiLabel.includes(term) ||
        String(lesson.lessonNumber).includes(term) ||
        (lesson.title && lesson.title.toLowerCase().includes(term)) ||
        (lesson.homeworkTitle && lesson.homeworkTitle.toLowerCase().includes(term)) ||
        (lesson.content && lesson.content.toLowerCase().includes(term))
      );
    });
  }, [lessons, searchTerm]);

  if (!canAccess) {
    return <Navigate to="/dashboard" replace />;
  }

  const backPath = isTeacher ? '/curriculum' : '/courses';
  const backLabel = isTeacher ? '← Danh sách giáo trình' : '← Quản lý Khóa học';

  if (!isValidCourseId) {
    return <Navigate to={backPath} replace />;
  }

  const handleSwitchCourse = (nextId) => {
    if (!nextId || Number(nextId) === numericCourseId) return;
    setSearchTerm('');
    setDetailLesson(null);
    setFormModalOpen(false);
    setHidingLesson(null);
    navigate(`/courses/${nextId}/curriculum`);
  };

  const handleOpenCreate = () => {
    if (!isSuperAdmin) return;
    setFormMode('CREATE');
    setEditingLesson(null);
    setFormModalOpen(true);
  };

  const handleOpenEdit = (lesson) => {
    if (!isSuperAdmin) return;
    setDetailLesson(null);
    setFormMode('EDIT');
    setEditingLesson(lesson);
    setFormModalOpen(true);
  };

  const handleConfirmHide = async () => {
    if (!isSuperAdmin || !hidingLesson || hideSubmitting) return;
    setHideSubmitting(true);
    try {
      await axiosClient.delete(`/curriculum-lessons/${hidingLesson.id}`);
      showToast(`Đã ẩn "Buổi ${hidingLesson.lessonNumber}: ${hidingLesson.title}".`);
      setHidingLesson(null);
      setReloadKey((prev) => prev + 1);
    } catch (err) {
      console.error('Lỗi khi ẩn bài học giáo trình:', err);
      showToast(
        err.response?.data?.message || 'Không thể ẩn bài học này. Vui lòng thử lại.',
        'error'
      );
      setHidingLesson(null);
    } finally {
      setHideSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* TOAST THÔNG BÁO */}
      {toast && (
        <div
          role="status"
          className={`toast-panel fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-full shadow-modal text-sm font-medium ${
            toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-teal text-white'
          }`}
        >
          {toast.type === 'error' ? (
            <XCircleIcon className="h-4 w-4 shrink-0" />
          ) : (
            <CheckIcon className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* HEADER TRANG GIÁO TRÌNH */}
      <PageHeader
        eyebrow={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={backPath}
              className="inline-flex items-center gap-1 text-teal hover:text-gold-active transition-colors normal-case tracking-normal font-semibold text-xs"
            >
              {backLabel}
            </Link>
            <span className="text-line-strong">/</span>
            <span>Giáo trình khóa học</span>
          </div>
        }
        title={
          <span className="inline-flex items-center gap-2.5 flex-wrap">
            <span>
              {currentCourse?.courseName || (coursesLoaded ? `Khóa học #${numericCourseId}` : 'Đang tải khóa học...')}
            </span>
            {currentCourse?.courseCode && (
              <span className="inline-block rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-ink border border-line font-mono tracking-normal">
                {currentCourse.courseCode}
              </span>
            )}
            {!forbidden && (
              <Badge variant="gold">{activeLessons.length} bài đang áp dụng</Badge>
            )}
          </span>
        }
        description={
          currentCourse?.totalSessions
            ? `Thời lượng chuẩn: ${currentCourse.totalSessions} ${currentCourse.durationUnit?.trim() || 'buổi'} • Quản lý nội dung bài học và bài tập mẫu theo từng buổi.`
            : 'Nội dung bài học và bài tập mẫu sắp xếp theo thứ tự từng buổi.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
            {courseSelectOptions.length > 0 && (
              <CustomSelect
                aria-label="Chuyển nhanh khóa học"
                value={
                  courseSelectOptions.some((o) => o.value === String(numericCourseId))
                    ? String(numericCourseId)
                    : ''
                }
                placeholder="Chuyển nhanh khóa học..."
                onChange={handleSwitchCourse}
                options={courseSelectOptions}
                wrapperClassName="w-full sm:w-64"
              />
            )}
            {isSuperAdmin && !forbidden && (
              <PrimaryButton type="button" onClick={handleOpenCreate}>
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 4v16m8-8H4" />
                </svg>
                <span>Thêm bài học</span>
              </PrimaryButton>
            )}
          </div>
        }
      />

      {/* THÔNG BÁO CHẾ ĐỘ CHỈ ĐỌC CHO BRANCH MANAGER & TEACHER */}
      {isReadOnly && !forbidden && (
        <div className="rounded-card border border-gold/40 bg-gold-soft/60 px-4 py-3 text-xs md:text-sm text-teal flex items-start gap-2.5">
          <InfoCircleIcon className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            <strong>Chế độ chỉ đọc:</strong> Bạn có thể xem chi tiết nội dung từng buổi học, tải tệp đính kèm và mở liên kết bài tập mẫu. Chỉ Quản trị cấp cao mới có quyền thêm, sửa hoặc ẩn bài học.
          </span>
        </div>
      )}

      {/* TRẠNG THÁI 403 FORBIDDEN (VD: TEACHER TRUY CẬP KHÓA KHÔNG DẠY) */}
      {forbidden ? (
        <Card className="p-8 md:p-12 text-center flex flex-col items-center justify-center">
          <div className="w-16 h-16 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mb-4">
            <LockIcon className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-bold text-ink">
            Bạn không có quyền xem giáo trình khóa học này
          </h2>
          <p className="mt-2 text-xs md:text-sm text-ink-secondary max-w-md leading-relaxed">
            Tài khoản giáo viên chỉ có thể xem giáo trình của các khóa học thuộc lớp bạn đang phụ trách giảng dạy, phụ giảng hoặc dạy thay.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <SecondaryButton as={Link} to={backPath}>
              {backLabel}
            </SecondaryButton>
          </div>
        </Card>
      ) : (
        <>
          {/* THANH TÌM KIẾM & TÙY CHỌN HIỂN THỊ BÀI ĐÃ ẨN */}
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[220px]">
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
                    placeholder="Tìm theo số buổi, tên bài học hoặc bài tập mẫu..."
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

              {isSuperAdmin && (
                <label className="inline-flex items-center gap-2.5 rounded-full border border-line bg-surface-subtle px-4 py-2 text-xs font-semibold text-ink cursor-pointer select-none hover:border-line-strong transition-colors">
                  <input
                    type="checkbox"
                    checked={showInactive}
                    onChange={(e) => setShowInactive(e.target.checked)}
                    className="h-4 w-4 accent-teal rounded cursor-pointer"
                  />
                  <span>Hiển thị bài đã ẩn</span>
                </label>
              )}
            </div>
          </Card>

          {/* DANH SÁCH BÀI HỌC */}
          <Card className="overflow-hidden">
            {error && (
              <div className="p-4 bg-rose-50 border-b border-rose-200 text-xs md:text-sm text-rose-700 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertTriangleIcon className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
                <SecondaryButton
                  type="button"
                  onClick={() => setReloadKey((prev) => prev + 1)}
                  className="px-3.5 py-1.5 text-xs"
                >
                  Thử lại
                </SecondaryButton>
              </div>
            )}

            {loading ? (
              <div className="flex flex-col items-center justify-center py-16 text-ink-muted">
                <div className="w-8 h-8 border-3 border-teal border-t-transparent rounded-full animate-spin mb-3" />
                <p className="text-sm font-medium">Đang tải danh sách bài học...</p>
              </div>
            ) : filteredLessons.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                <div className="w-16 h-16 rounded-full bg-surface-subtle border border-line flex items-center justify-center mb-3 text-teal">
                  <CoursesIcon className="h-7 w-7" />
                </div>
                <h3 className="text-base font-bold text-ink">
                  {searchTerm
                    ? 'Không tìm thấy bài học phù hợp'
                    : 'Khóa học này chưa có bài học nào trong giáo trình'}
                </h3>
                <p className="text-xs md:text-sm text-ink-secondary mt-1 max-w-md">
                  {searchTerm
                    ? 'Thử đổi từ khóa tìm kiếm hoặc bỏ lọc để xem toàn bộ giáo trình.'
                    : isSuperAdmin
                    ? 'Bấm "Thêm bài học" để bắt đầu soạn buổi 1 và bài tập mẫu cho khóa học này.'
                    : 'Quản trị cấp cao chưa cập nhật bài học cho khóa học này.'}
                </p>
                {isSuperAdmin && !searchTerm && (
                  <div className="mt-4">
                    <PrimaryButton type="button" onClick={handleOpenCreate}>
                      <PlusIcon className="h-4 w-4 shrink-0" />
                      <span>Thêm bài học đầu tiên</span>
                    </PrimaryButton>
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* DESKTOP TABLE */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs md:text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-line bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        <th className="px-3 py-3 whitespace-nowrap">Số buổi</th>
                        <th className="px-3 py-3">Tên bài học</th>
                        <th className="px-3 py-3">Bài tập mẫu</th>
                        <th className="px-3 py-3 whitespace-nowrap">File / Link</th>
                        <th className="px-3 py-3 text-center whitespace-nowrap">Trạng thái</th>
                        <th
                          scope="col"
                          className="px-3 py-3 text-center whitespace-nowrap sticky right-0 z-20 bg-surface-subtle shadow-[-4px_0_8px_-4px_rgba(30,46,43,0.08)]"
                        >
                          Thao tác
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {filteredLessons.map((lesson) => (
                        <tr
                          key={lesson.id}
                          className={`hover:bg-mint-canvas/60 transition-colors ${
                            !lesson.isActive ? 'bg-surface-subtle/60 opacity-80' : ''
                          }`}
                        >
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className="inline-flex items-center rounded-full border border-gold/40 bg-gold-soft px-3 py-1 text-xs font-bold text-teal tabular-nums">
                              Buổi {lesson.lessonNumber}
                            </span>
                          </td>

                          <td className="px-3 py-3 max-w-xs">
                            <button
                              type="button"
                              onClick={() => setDetailLesson(lesson)}
                              className="text-left font-semibold text-ink hover:text-teal transition-colors cursor-pointer"
                            >
                              {lesson.title}
                            </button>
                            {lesson.content && (
                              <p className="text-xs text-ink-muted line-clamp-1 mt-0.5">
                                {lesson.content}
                              </p>
                            )}
                          </td>

                          <td className="px-3 py-3 max-w-xs">
                            {lesson.homeworkTitle ? (
                              <div>
                                <p className="font-medium text-ink">{lesson.homeworkTitle}</p>
                                {lesson.homeworkDescription && (
                                  <p className="text-xs text-ink-muted line-clamp-1 mt-0.5">
                                    {lesson.homeworkDescription}
                                  </p>
                                )}
                              </div>
                            ) : (
                              <span className="text-ink-muted italic text-xs">Chưa có bài tập mẫu</span>
                            )}
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            {(lesson.contentFileUrl || lesson.contentLink || lesson.homeworkFileUrl || lesson.homeworkLink) ? (
                              <div className="space-y-1.5">
                                {(lesson.contentFileUrl || lesson.contentLink) && (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                                      Bài học:
                                    </span>
                                    {lesson.contentFileUrl && (
                                      <a
                                        href={lesson.contentFileUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Mở/tải file nội dung: ${getFileNameFromUrl(lesson.contentFileUrl)}`}
                                        className="inline-flex items-center gap-1 rounded-full border border-teal/30 bg-teal/5 px-2.5 py-0.5 text-xs font-semibold text-teal hover:bg-teal/10 transition-colors"
                                      >
                                        <LeaveRequestIcon className="h-3.5 w-3.5 shrink-0" />
                                        <span>File nội dung</span>
                                      </a>
                                    )}
                                    {lesson.contentLink && (
                                      <a
                                        href={lesson.contentLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Mở link nội dung: ${lesson.contentLink}`}
                                        className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors"
                                      >
                                        <LinkIcon className="h-3.5 w-3.5 shrink-0" />
                                        <span>Link nội dung</span>
                                      </a>
                                    )}
                                  </div>
                                )}
                                {(lesson.homeworkFileUrl || lesson.homeworkLink) && (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                                      Bài tập:
                                    </span>
                                    {lesson.homeworkFileUrl && (
                                      <a
                                        href={lesson.homeworkFileUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Mở/tải file bài tập: ${getFileNameFromUrl(lesson.homeworkFileUrl)}`}
                                        className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-semibold text-teal hover:bg-gold-soft hover:border-gold/50 transition-colors"
                                      >
                                        <PaperclipIcon className="h-3.5 w-3.5 shrink-0" />
                                        <span>File bài tập</span>
                                      </a>
                                    )}
                                    {lesson.homeworkLink && (
                                      <a
                                        href={lesson.homeworkLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Mở link bài tập: ${lesson.homeworkLink}`}
                                        className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
                                      >
                                        <LinkIcon className="h-3.5 w-3.5 shrink-0" />
                                        <span>Link bài tập</span>
                                      </a>
                                    )}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-ink-muted">—</span>
                            )}
                          </td>

                          <td className="px-3 py-3 text-center whitespace-nowrap">
                            {lesson.isActive ? (
                              <Badge variant="emerald">Đang áp dụng</Badge>
                            ) : (
                              <Badge variant="neutral">Đã ẩn</Badge>
                            )}
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap text-center sticky right-0 z-10 bg-surface shadow-[-4px_0_8px_-4px_rgba(30,46,43,0.08)]">
                            <div className="inline-flex items-center justify-center gap-1.5">
                              <SecondaryButton
                                type="button"
                                onClick={() => setDetailLesson(lesson)}
                                className="px-3 py-1.5 text-xs"
                              >
                                Xem chi tiết
                              </SecondaryButton>

                              {isSuperAdmin && (
                                <>
                                  <IconButton
                                    variant="neutral"
                                    onClick={() => handleOpenEdit(lesson)}
                                    title="Chỉnh sửa bài học"
                                    aria-label="Chỉnh sửa bài học"
                                  >
                                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                      <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        strokeWidth={1.8}
                                        d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                                      />
                                    </svg>
                                  </IconButton>

                                  {lesson.isActive && (
                                    <IconButton
                                      variant="danger"
                                      onClick={() => setHidingLesson(lesson)}
                                      title="Ẩn bài học (xóa mềm)"
                                      aria-label="Ẩn bài học"
                                    >
                                      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                        <path
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          strokeWidth={1.8}
                                          d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
                                        />
                                      </svg>
                                    </IconButton>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* MOBILE CARDS VIEW */}
                <div className="block md:hidden divide-y divide-line/60">
                  {filteredLessons.map((lesson) => (
                    <div
                      key={lesson.id}
                      className={`p-4 space-y-3 ${!lesson.isActive ? 'bg-surface-subtle/60 opacity-85' : ''}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <span className="inline-flex items-center rounded-full border border-gold/40 bg-gold-soft px-2.5 py-0.5 text-[11px] font-bold text-teal tabular-nums">
                            Buổi {lesson.lessonNumber}
                          </span>
                          <h3 className="font-bold text-ink text-sm leading-snug">
                            {lesson.title}
                          </h3>
                        </div>
                        <div className="shrink-0">
                          {lesson.isActive ? (
                            <Badge variant="emerald">Đang áp dụng</Badge>
                          ) : (
                            <Badge variant="neutral">Đã ẩn</Badge>
                          )}
                        </div>
                      </div>

                      {lesson.content && (
                        <p className="text-xs text-ink-secondary line-clamp-2 leading-relaxed">
                          {lesson.content}
                        </p>
                      )}

                      {(lesson.contentFileUrl || lesson.contentLink) && (
                        <div className="rounded-xl border border-teal/25 bg-teal/5 p-2.5 space-y-1.5 text-xs">
                          <div className="text-teal font-semibold">Tài liệu nội dung bài học</div>
                          <div className="flex flex-wrap items-center gap-2">
                            {lesson.contentFileUrl && (
                              <a
                                href={lesson.contentFileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-teal/30 bg-surface px-2.5 py-1 text-xs font-semibold text-teal"
                              >
                                <LeaveRequestIcon className="h-3.5 w-3.5 shrink-0" />
                                <span>File nội dung</span>
                              </a>
                            )}
                            {lesson.contentLink && (
                              <a
                                href={lesson.contentLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700"
                              >
                                <LinkIcon className="h-3.5 w-3.5 shrink-0" />
                                <span>Link nội dung</span>
                              </a>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="rounded-xl border border-line/70 bg-surface-subtle p-2.5 space-y-1.5 text-xs">
                        <div className="text-ink-muted font-medium">
                          Bài tập mẫu:{' '}
                          <span className="text-ink font-semibold">
                            {lesson.homeworkTitle || 'Chưa có'}
                          </span>
                        </div>
                        {(lesson.homeworkFileUrl || lesson.homeworkLink) && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {lesson.homeworkFileUrl && (
                              <a
                                href={lesson.homeworkFileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-teal"
                              >
                                <PaperclipIcon className="h-3.5 w-3.5 shrink-0" />
                                <span>File bài tập</span>
                              </a>
                            )}
                            {lesson.homeworkLink && (
                              <a
                                href={lesson.homeworkLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700"
                              >
                                <LinkIcon className="h-3.5 w-3.5 shrink-0" />
                                <span>Link bài tập</span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <SecondaryButton
                          type="button"
                          onClick={() => setDetailLesson(lesson)}
                          className="px-3.5 py-1.5 text-xs"
                        >
                          Xem chi tiết
                        </SecondaryButton>

                        {isSuperAdmin && (
                          <>
                            <SecondaryButton
                              type="button"
                              onClick={() => handleOpenEdit(lesson)}
                              className="px-3.5 py-1.5 text-xs"
                            >
                              Sửa
                            </SecondaryButton>
                            {lesson.isActive && (
                              <button
                                type="button"
                                onClick={() => setHidingLesson(lesson)}
                                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-full hover:bg-rose-100 active:scale-95 transition-[transform,background-color,border-color] duration-150 ease-out cursor-pointer"
                              >
                                Ẩn bài
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>
        </>
      )}

      {/* MODAL XEM CHI TIẾT BÀI HỌC */}
      {detailLesson && (
        <LessonDetailModal
          lesson={detailLesson}
          isSuperAdmin={isSuperAdmin}
          onClose={() => setDetailLesson(null)}
          onEdit={() => handleOpenEdit(detailLesson)}
        />
      )}

      {/* MODAL THÊM / SỬA BÀI HỌC (CHỈ SUPERADMIN) */}
      {isSuperAdmin && formModalOpen && (
        <LessonFormModal
          mode={formMode}
          courseId={numericCourseId}
          courseName={currentCourse?.courseName || `Khóa học #${numericCourseId}`}
          lesson={editingLesson}
          suggestedLessonNumber={suggestedLessonNumber}
          onClose={() => setFormModalOpen(false)}
          onSuccess={(message) => {
            setFormModalOpen(false);
            showToast(message);
            setReloadKey((prev) => prev + 1);
          }}
        />
      )}

      {/* MODAL XÁC NHẬN ẨN BÀI HỌC (XÓA MỀM - CHỈ SUPERADMIN) */}
      <ConfirmModal
        open={Boolean(isSuperAdmin && hidingLesson)}
        title="Xác nhận ẩn bài học"
        tone="danger"
        confirmText={hideSubmitting ? 'Đang ẩn...' : 'Xác nhận ẩn'}
        cancelText="Hủy bỏ"
        message={
          hidingLesson
            ? `Bạn có chắc muốn ẩn "Buổi ${hidingLesson.lessonNumber}: ${hidingLesson.title}"?\n\nBài học sẽ được chuyển sang trạng thái Đã ẩn (xóa mềm) để không làm mất liên kết với các bài tập đã giao trước đó. Bạn có thể bật "Hiển thị bài đã ẩn" để xem lại hoặc kích hoạt lại sau.`
            : ''
        }
        onConfirm={handleConfirmHide}
        onCancel={() => {
          if (!hideSubmitting) setHidingLesson(null);
        }}
      />
    </div>
  );
}

// ==================== COMPONENT HIỂN THỊ TỆP ĐÍNH KÈM TRONG CHI TIẾT ====================
function FileAttachmentCard({ url, emptyText, icon = <PaperclipIcon className="h-3.5 w-3.5 shrink-0" /> }) {
  if (!url) {
    return <p className="text-xs text-ink-muted italic">{emptyText}</p>;
  }

  const fileIsImage = isImageUrl(url);
  const fileName = getFileNameFromUrl(url);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-line bg-surface-subtle p-3">
      {fileIsImage && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0"
        >
          <img
            src={url}
            alt={fileName}
            className="h-16 w-16 rounded-lg border border-line object-cover bg-surface"
          />
        </a>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-ink truncate" title={fileName}>
          {icon} {fileName}
        </p>
        <p className="text-[11px] text-ink-muted truncate" title={url}>
          {url}
        </p>
      </div>
      <SecondaryButton
        as="a"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="px-3.5 py-1.5 text-xs shrink-0"
      >
        Mở / Tải file ↗
      </SecondaryButton>
    </div>
  );
}

// ==================== MODAL XEM CHI TIẾT BÀI HỌC ====================
function LessonDetailModal({ lesson, isSuperAdmin, onClose, onEdit }) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop overflow-y-auto">
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lesson-detail-title"
        className="relative z-10 w-full max-w-2xl bg-surface rounded-card-lg shadow-modal border border-line/60 overflow-hidden my-8 modal-panel"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-line/60 bg-surface-subtle">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-gold/40 bg-gold-soft px-3 py-0.5 text-xs font-bold text-teal tabular-nums">
                Buổi {lesson.lessonNumber}
              </span>
              {lesson.isActive ? (
                <Badge variant="emerald">Đang áp dụng</Badge>
              ) : (
                <Badge variant="neutral">Đã ẩn</Badge>
              )}
              {lesson.updatedAt && (
                <span className="text-[11px] text-ink-muted">
                  Cập nhật: {formatDateTime(lesson.updatedAt)}
                </span>
              )}
            </div>
            <h2 id="lesson-detail-title" className="text-lg font-bold text-ink leading-snug">
              {lesson.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-ink-muted hover:bg-surface hover:text-ink cursor-pointer"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[calc(85vh-140px)] overflow-y-auto">
          {/* Nội dung bài học */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-teal">
              Nội dung bài học
            </h3>
            <div className="rounded-card border border-line/70 bg-surface p-4 space-y-3">
              <div className="rounded-xl border border-line/60 bg-surface-subtle p-3.5 text-sm text-ink leading-relaxed whitespace-pre-line">
                {lesson.content || (
                  <span className="text-ink-muted italic">Chưa cập nhật nội dung chi tiết cho buổi học này.</span>
                )}
              </div>

              {(lesson.contentFileUrl || lesson.contentLink) && (
                <>
                  {/* Tệp nội dung bài học */}
                  {lesson.contentFileUrl && (
                    <div className="pt-2 border-t border-line/60 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        Tệp nội dung bài học
                      </p>
                      <FileAttachmentCard
                        url={lesson.contentFileUrl}
                        emptyText="Không có tệp nội dung bài học."
                        icon={<LeaveRequestIcon className="h-3.5 w-3.5 shrink-0" />}
                      />
                    </div>
                  )}

                  {/* Link nội dung bài học */}
                  {lesson.contentLink && (
                    <div className="pt-2 border-t border-line/60 space-y-1.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        Link nội dung bài học
                      </p>
                      <a
                        href={lesson.contentLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs md:text-sm font-medium text-teal hover:text-gold-active underline underline-offset-2 break-all"
                      >
                        <LinkIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>{lesson.contentLink}</span>
                        <span aria-hidden="true">↗</span>
                      </a>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>

          {/* Bài tập mẫu */}
          <section className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Bài tập mẫu
            </h3>
            <div className="rounded-card border border-line/70 bg-surface p-4 space-y-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Tiêu đề bài tập
                </p>
                <p className="mt-1 text-sm font-semibold text-ink">
                  {lesson.homeworkTitle || (
                    <span className="font-normal text-ink-muted italic">Chưa đặt tiêu đề bài tập mẫu</span>
                  )}
                </p>
              </div>

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Mô tả / Hướng dẫn bài tập
                </p>
                <div className="mt-1 text-sm text-ink-secondary leading-relaxed whitespace-pre-line">
                  {lesson.homeworkDescription || (
                    <span className="text-ink-muted italic">Chưa có mô tả bài tập mẫu.</span>
                  )}
                </div>
              </div>

              {/* Tệp đính kèm */}
              <div className="pt-2 border-t border-line/60 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Tệp đính kèm bài tập mẫu
                </p>
                <FileAttachmentCard
                  url={lesson.homeworkFileUrl}
                  emptyText="Không có tệp đính kèm."
                  icon={<PaperclipIcon className="h-3.5 w-3.5 shrink-0" />}
                />
              </div>

              {/* Link tham khảo */}
              <div className="pt-2 border-t border-line/60 space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Link tham khảo bài tập mẫu
                </p>
                {lesson.homeworkLink ? (
                  <a
                    href={lesson.homeworkLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs md:text-sm font-medium text-teal hover:text-gold-active underline underline-offset-2 break-all"
                  >
                    <LinkIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>{lesson.homeworkLink}</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                ) : (
                  <p className="text-xs text-ink-muted italic">Không có link tham khảo.</p>
                )}
              </div>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-line/60 bg-surface-subtle">
          <SecondaryButton type="button" onClick={onClose}>
            Đóng
          </SecondaryButton>
          {isSuperAdmin && (
            <PrimaryButton type="button" onClick={onEdit}>
              Chỉnh sửa bài học
            </PrimaryButton>
          )}
        </div>
      </div>
    </div>
  );
}

// ==================== FIELD UPLOAD FILE DÙNG CHUNG ====================
function FileUploadField({
  label,
  fileUrl,
  uploadedFileName,
  uploading,
  uploadError,
  disabled,
  icon = <PaperclipIcon className="h-3.5 w-3.5 shrink-0" />,
  uploadButtonText = 'Tải tệp đính kèm',
  onUploadFile,
  onRemoveFile,
}) {
  const inputRef = useRef(null);

  const handleChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onUploadFile(file);
    }
  };

  return (
    <div>
      <label className="block text-xs font-semibold text-ink mb-1.5">
        {label}
      </label>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_UPLOAD_ATTR}
        onChange={handleChange}
        disabled={uploading || disabled}
        className="hidden"
      />

      <div className="flex flex-wrap items-center gap-2.5">
        <SecondaryButton
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading || disabled}
          className="px-4 py-2 text-xs"
        >
          {uploading ? (
            <>
              <span className="h-3.5 w-3.5 rounded-full border-2 border-teal border-t-transparent animate-spin" />
              <span>Đang tải lên...</span>
            </>
          ) : (
            <>
              <span aria-hidden="true">{icon}</span>
              <span>{fileUrl ? 'Chọn tệp khác' : uploadButtonText}</span>
            </>
          )}
        </SecondaryButton>
        <span className="text-[11px] text-ink-muted">
          Ảnh (JPG, PNG, GIF, WEBP) hoặc PDF, DOC, DOCX, XLS, XLSX • Tối đa 5 MB
        </span>
      </div>

      {uploadError && (
        <p className="mt-1.5 text-xs font-medium text-rose-600">{uploadError}</p>
      )}

      {fileUrl && (
        <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-2.5">
          <div className="min-w-0 flex-1">
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-teal hover:text-gold-active underline underline-offset-2 truncate block"
              title={fileUrl}
            >
              {icon} {uploadedFileName || getFileNameFromUrl(fileUrl)}
            </a>
          </div>
          <button
            type="button"
            onClick={onRemoveFile}
            disabled={uploading || disabled}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
          >
            <CloseIcon className="h-3.5 w-3.5" />
            <span>Gỡ file</span>
          </button>
        </div>
      )}
    </div>
  );
}

function extractApiErrorMessage(err, fallback) {
  const data = err?.response?.data;
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message;
  }
  if (data?.errors && typeof data.errors === 'object') {
    const firstKey = Object.keys(data.errors)[0];
    const firstErr = firstKey ? data.errors[firstKey] : null;
    if (Array.isArray(firstErr) && firstErr[0]) {
      return firstErr[0];
    }
    if (typeof firstErr === 'string' && firstErr.trim()) {
      return firstErr;
    }
  }
  return fallback;
}

// ==================== MODAL THÊM / SỬA BÀI HỌC (CHỈ SUPERADMIN) ====================
function LessonFormModal({
  mode,
  courseId,
  courseName,
  lesson,
  suggestedLessonNumber,
  onClose,
  onSuccess,
}) {
  const isEdit = mode === 'EDIT';

  // Phần 1: Nội dung bài học
  const [lessonNumber, setLessonNumber] = useState(
    isEdit ? String(lesson?.lessonNumber ?? 1) : String(suggestedLessonNumber || 1)
  );
  const [title, setTitle] = useState(lesson?.title || '');
  const [content, setContent] = useState(lesson?.content || '');
  const [contentFileUrl, setContentFileUrl] = useState(lesson?.contentFileUrl || '');
  const [uploadedContentFileName, setUploadedContentFileName] = useState(
    lesson?.contentFileUrl ? getFileNameFromUrl(lesson.contentFileUrl) : ''
  );
  const [contentLink, setContentLink] = useState(lesson?.contentLink || '');
  const [uploadingContentFile, setUploadingContentFile] = useState(false);
  const [contentFileUploadError, setContentFileUploadError] = useState('');

  // Phần 2: Bài tập mẫu
  const [homeworkTitle, setHomeworkTitle] = useState(lesson?.homeworkTitle || '');
  const [homeworkDescription, setHomeworkDescription] = useState(
    lesson?.homeworkDescription || ''
  );
  const [homeworkFileUrl, setHomeworkFileUrl] = useState(lesson?.homeworkFileUrl || '');
  const [uploadedHomeworkFileName, setUploadedHomeworkFileName] = useState(
    lesson?.homeworkFileUrl ? getFileNameFromUrl(lesson.homeworkFileUrl) : ''
  );
  const [homeworkLink, setHomeworkLink] = useState(lesson?.homeworkLink || '');
  const [uploadingHomeworkFile, setUploadingHomeworkFile] = useState(false);
  const [homeworkFileUploadError, setHomeworkFileUploadError] = useState('');

  const [isActive, setIsActive] = useState(lesson?.isActive ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const isUploadingAny = uploadingContentFile || uploadingHomeworkFile;

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting && !isUploadingAny) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submitting, isUploadingAny]);

  const uploadGeneralFile = async (
    file,
    { setUploading, setErrorMsg, setFileUrl, setFileName }
  ) => {
    setErrorMsg('');

    const lowerName = (file.name || '').toLowerCase();
    const hasValidExt = ALLOWED_UPLOAD_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!hasValidExt) {
      setErrorMsg(
        'Định dạng tệp không hợp lệ. Chỉ chấp nhận ảnh (JPG, JPEG, PNG, GIF, WEBP) hoặc tài liệu (PDF, DOC, DOCX, XLS, XLSX).'
      );
      return;
    }

    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      setErrorMsg('Dung lượng tệp vượt quá 5 MB. Vui lòng chọn tệp nhỏ hơn.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', 'general');

    setUploading(true);
    try {
      const res = await axiosClient.post('/uploads/image?folder=general', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = res.data?.url;
      if (url) {
        setFileUrl(url);
        setFileName(file.name);
      } else {
        setErrorMsg('Không nhận được đường dẫn tệp từ máy chủ. Vui lòng thử lại.');
      }
    } catch (err) {
      console.error('Lỗi khi tải tệp lên:', err);
      setErrorMsg(
        extractApiErrorMessage(
          err,
          'Tải tệp lên thất bại. Vui lòng kiểm tra kết nối máy chủ và thử lại.'
        )
      );
    } finally {
      setUploading(false);
    }
  };

  const handleUploadContentFile = (file) =>
    uploadGeneralFile(file, {
      setUploading: setUploadingContentFile,
      setErrorMsg: setContentFileUploadError,
      setFileUrl: setContentFileUrl,
      setFileName: setUploadedContentFileName,
    });

  const handleRemoveContentFile = () => {
    if (uploadingContentFile || submitting) return;
    setContentFileUrl('');
    setUploadedContentFileName('');
    setContentFileUploadError('');
  };

  const handleUploadHomeworkFile = (file) =>
    uploadGeneralFile(file, {
      setUploading: setUploadingHomeworkFile,
      setErrorMsg: setHomeworkFileUploadError,
      setFileUrl: setHomeworkFileUrl,
      setFileName: setUploadedHomeworkFileName,
    });

  const handleRemoveHomeworkFile = () => {
    if (uploadingHomeworkFile || submitting) return;
    setHomeworkFileUrl('');
    setUploadedHomeworkFileName('');
    setHomeworkFileUploadError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const parsedLessonNumber = Number(lessonNumber);
    if (!Number.isInteger(parsedLessonNumber) || parsedLessonNumber < 1) {
      setFormError('Số buổi phải là số nguyên lớn hơn hoặc bằng 1.');
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Vui lòng nhập tên bài học.');
      return;
    }

    const trimmedContentLink = contentLink.trim();
    if (trimmedContentLink && !isValidHttpUrl(trimmedContentLink)) {
      setFormError('Link nội dung bài học phải là URL hợp lệ bắt đầu bằng http:// hoặc https://.');
      return;
    }

    const trimmedHomeworkLink = homeworkLink.trim();
    if (trimmedHomeworkLink && !isValidHttpUrl(trimmedHomeworkLink)) {
      setFormError('Link tham khảo bài tập mẫu phải là URL hợp lệ bắt đầu bằng http:// hoặc https://.');
      return;
    }

    setSubmitting(true);
    try {
      const basePayload = {
        lessonNumber: parsedLessonNumber,
        title: trimmedTitle,
        content: content.trim() || null,
        contentFileUrl: contentFileUrl.trim() || null,
        contentLink: trimmedContentLink || null,
        homeworkTitle: homeworkTitle.trim() || null,
        homeworkDescription: homeworkDescription.trim() || null,
        homeworkFileUrl: homeworkFileUrl.trim() || null,
        homeworkLink: trimmedHomeworkLink || null,
      };

      if (isEdit) {
        await axiosClient.put(`/curriculum-lessons/${lesson.id}`, {
          ...basePayload,
          isActive: Boolean(isActive),
        });
        onSuccess(`Đã cập nhật Buổi ${parsedLessonNumber}: "${trimmedTitle}".`);
      } else {
        await axiosClient.post('/curriculum-lessons', {
          courseId,
          ...basePayload,
        });
        onSuccess(`Đã thêm Buổi ${parsedLessonNumber}: "${trimmedTitle}".`);
      }
    } catch (err) {
      console.error('Lỗi khi lưu bài học giáo trình:', err);
      if (err.response?.status === 409) {
        setFormError(
          extractApiErrorMessage(
            err,
            `Khóa học này đã có bài học số ${parsedLessonNumber} đang hoạt động. Vui lòng chọn số buổi khác.`
          )
        );
      } else {
        setFormError(
          extractApiErrorMessage(
            err,
            'Không thể lưu bài học. Vui lòng kiểm tra kết nối máy chủ và thử lại.'
          )
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop overflow-y-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lesson-form-title"
        className="relative w-full max-w-2xl bg-surface rounded-card-lg shadow-modal border border-line/60 overflow-hidden my-8 modal-panel"
      >
        <form onSubmit={handleSubmit}>
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-line/60 bg-surface-subtle">
            <div>
              <h2 id="lesson-form-title" className="text-base font-bold text-ink flex items-center gap-1.5">
                {isEdit ? (
                  <EditIcon className="h-4 w-4 text-teal shrink-0" />
                ) : (
                  <SparklesIcon className="h-4 w-4 text-teal shrink-0" />
                )}
                <span>{isEdit ? 'Chỉnh sửa bài học giáo trình' : 'Thêm bài học mới'}</span>
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Khóa học: <strong className="text-ink">{courseName}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting || isUploadingAny}
              aria-label="Đóng hộp thoại"
              className="w-9 h-9 rounded-full flex items-center justify-center text-ink-muted hover:bg-surface hover:text-ink cursor-pointer disabled:opacity-50"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-6 space-y-5 max-h-[calc(85vh-135px)] overflow-y-auto">
            {formError && (
              <div
                role="alert"
                className="p-3.5 bg-rose-50 border border-rose-200 rounded-card text-xs md:text-sm text-rose-800 flex items-start gap-2"
              >
                <AlertTriangleIcon className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* PHẦN 1: NỘI DUNG BÀI HỌC */}
            <div className="rounded-card border border-teal/25 bg-teal/[0.03] p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-teal/15">
                <h3 className="text-xs font-bold uppercase tracking-wider text-teal">
                  Phần 1: Nội dung bài học
                </h3>
                <span className="text-[11px] text-ink-muted">Thông tin chính của buổi học</span>
              </div>

              {/* Số buổi + Tên bài */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="lesson-number-input" className="block text-xs font-semibold text-ink mb-1.5">
                    Số buổi <span className="text-rose-600">*</span>
                  </label>
                  <InputPill
                    id="lesson-number-input"
                    type="number"
                    required
                    min={1}
                    step={1}
                    value={lessonNumber}
                    onChange={(e) => setLessonNumber(e.target.value)}
                    className="font-mono"
                  />
                  <p className="mt-1 text-[11px] text-ink-muted">
                    {isEdit
                      ? 'Đổi số buổi để sắp xếp lại thứ tự bài.'
                      : `Tự động gợi ý buổi tiếp theo (${suggestedLessonNumber}).`}
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="lesson-title-input" className="block text-xs font-semibold text-ink mb-1.5">
                    Tên bài học <span className="text-rose-600">*</span>
                  </label>
                  <InputPill
                    id="lesson-title-input"
                    type="text"
                    required
                    placeholder="VD: Làm quen nét cơ bản, Tư duy phân loại..."
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
              </div>

              {/* Nội dung chính */}
              <div>
                <label htmlFor="lesson-content-input" className="block text-xs font-semibold text-ink mb-1.5">
                  Nội dung chính <span className="text-ink-muted font-normal">(tùy chọn)</span>
                </label>
                <textarea
                  id="lesson-content-input"
                  rows={4}
                  placeholder="Mục tiêu buổi học, kiến thức trọng tâm, hoạt động trên lớp..."
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full p-3.5 text-xs md:text-sm bg-surface border border-line rounded-2xl text-ink focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/25 placeholder:text-ink-muted"
                />
              </div>

              {/* File nội dung bài học */}
              <FileUploadField
                label="File nội dung bài học"
                fileUrl={contentFileUrl}
                uploadedFileName={uploadedContentFileName}
                uploading={uploadingContentFile}
                uploadError={contentFileUploadError}
                disabled={submitting}
                icon={<LeaveRequestIcon className="h-3.5 w-3.5 shrink-0" />}
                uploadButtonText="Tải file nội dung"
                onUploadFile={handleUploadContentFile}
                onRemoveFile={handleRemoveContentFile}
              />

              {/* Link nội dung bài học */}
              <div>
                <label htmlFor="content-link-input" className="block text-xs font-semibold text-ink mb-1.5">
                  Link nội dung bài học
                </label>
                <InputPill
                  id="content-link-input"
                  type="url"
                  placeholder="https://..."
                  value={contentLink}
                  onChange={(e) => setContentLink(e.target.value)}
                />
                <p className="mt-1 text-[11px] text-ink-muted">
                  Nhập đường dẫn bắt đầu bằng http:// hoặc https:// (slide bài giảng, Google Drive, video...).
                </p>
              </div>
            </div>

            {/* PHẦN 2: BÀI TẬP MẪU */}
            <div className="rounded-card border border-line/80 bg-surface-subtle/60 p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-line/60">
                <h3 className="text-xs font-bold uppercase tracking-wider text-teal">
                  Phần 2: Bài tập mẫu
                </h3>
                <span className="text-[11px] text-ink-muted">Tùy chọn</span>
              </div>

              {/* Tiêu đề bài tập */}
              <div>
                <label htmlFor="homework-title-input" className="block text-xs font-semibold text-ink mb-1.5">
                  Tiêu đề bài tập
                </label>
                <InputPill
                  id="homework-title-input"
                  type="text"
                  placeholder="VD: Phiếu luyện tập buổi 1..."
                  value={homeworkTitle}
                  onChange={(e) => setHomeworkTitle(e.target.value)}
                />
              </div>

              {/* Mô tả bài tập */}
              <div>
                <label htmlFor="homework-desc-input" className="block text-xs font-semibold text-ink mb-1.5">
                  Mô tả bài tập
                </label>
                <textarea
                  id="homework-desc-input"
                  rows={3}
                  placeholder="Hướng dẫn chi tiết cho học viên và phụ huynh cách làm bài..."
                  value={homeworkDescription}
                  onChange={(e) => setHomeworkDescription(e.target.value)}
                  className="w-full p-3.5 text-xs md:text-sm bg-surface border border-line rounded-2xl text-ink focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/25 placeholder:text-ink-muted"
                />
              </div>

              {/* Đính file bài tập mẫu */}
              <FileUploadField
                label="Đính tệp bài tập mẫu"
                fileUrl={homeworkFileUrl}
                uploadedFileName={uploadedHomeworkFileName}
                uploading={uploadingHomeworkFile}
                uploadError={homeworkFileUploadError}
                disabled={submitting}
                icon={<PaperclipIcon className="h-3.5 w-3.5 shrink-0" />}
                uploadButtonText="Tải tệp đính kèm"
                onUploadFile={handleUploadHomeworkFile}
                onRemoveFile={handleRemoveHomeworkFile}
              />

              {/* Link tham khảo */}
              <div>
                <label htmlFor="homework-link-input" className="block text-xs font-semibold text-ink mb-1.5">
                  Link tham khảo bài tập mẫu
                </label>
                <InputPill
                  id="homework-link-input"
                  type="url"
                  placeholder="https://..."
                  value={homeworkLink}
                  onChange={(e) => setHomeworkLink(e.target.value)}
                />
                <p className="mt-1 text-[11px] text-ink-muted">
                  Nhập đường dẫn bắt đầu bằng http:// hoặc https:// (Google Drive, YouTube, Quizizz...).
                </p>
              </div>
            </div>

            {/* Trạng thái áp dụng khi chỉnh sửa */}
            {isEdit && (
              <div className="pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-4 h-4 accent-teal rounded cursor-pointer"
                  />
                  <span className="text-xs font-semibold text-ink">
                    Đang áp dụng (bỏ chọn để ẩn bài học khỏi giáo trình)
                  </span>
                </label>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-line/60 bg-surface-subtle">
            <SecondaryButton
              type="button"
              onClick={onClose}
              disabled={submitting || isUploadingAny}
            >
              Hủy
            </SecondaryButton>
            <PrimaryButton
              type="submit"
              disabled={submitting || isUploadingAny}
            >
              {submitting ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Thêm bài học'}
            </PrimaryButton>
          </div>
        </form>
      </div>
    </div>
  );
}
