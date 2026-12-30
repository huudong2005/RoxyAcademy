import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, Navigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { formatCurrency, numberToVietnameseWords } from '../utils/formatters';
import { getStoredUser } from '../utils/authStorage';
import {
  UNASSIGNED_BLOCK_CODE,
  getBlockBadgeVariant,
  normalizeBlockCode,
} from '../constants/blocks';
import { useBlocks } from '../context/blocksContext';
import {
  PageHeader,
  Card,
  Badge,
  PrimaryButton,
  SecondaryButton,
  IconButton,
  InputPill,
  CustomSelect,
  ComboInput,
} from '../components/ui';
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  CheckIcon,
  CloseIcon,
  CoursesIcon,
  CurriculumIcon,
  EditIcon,
  PauseCircleIcon,
  SparklesIcon,
  XCircleIcon,
} from '../components/RoxyIcons';

const DURATION_UNIT_SUGGESTIONS = ['buổi/tháng', 'buổi', 'phút/case', 'ngày/tuần'];

function formatCourseFee(fee) {
  if (fee === null || fee === undefined || fee === '' || Number(fee) <= 0 || Number.isNaN(Number(fee))) {
    return <span className="text-ink-muted italic font-sans font-normal">Chưa công bố</span>;
  }
  return formatCurrency(fee);
}

function formatCourseDuration(totalSessions, durationUnit) {
  if (!totalSessions || Number(totalSessions) <= 0) return '—';
  const unit = (durationUnit || '').trim() || 'buổi';
  return `${totalSessions} ${unit}`;
}

const COURSE_IMAGE_ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
const COURSE_IMAGE_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/gif',
  'image/webp',
];
const COURSE_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5MB

function CourseThumbnail({ src, alt, className = 'h-12 w-16' }) {
  const [failedUrl, setFailedUrl] = useState('');
  const showImage = Boolean(src && failedUrl !== src);

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-xl border border-line bg-surface-subtle flex items-center justify-center ${className}`}
    >
      {showImage ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onError={() => setFailedUrl(src)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center bg-gold-soft/50 text-teal/60"
          aria-hidden="true"
        >
          <svg
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            strokeWidth={1.7}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
        </div>
      )}
    </div>
  );
}

export default function Courses() {
  // 1. Phân quyền truy cập: Chỉ SuperAdmin và BranchManager
  const [currentUser] = useState(() => getStoredUser());

  const isStaff = currentUser.role === 'SuperAdmin' || currentUser.role === 'BranchManager';

  // State dữ liệu
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const { getBlockFilterOptions } = useBlocks();

  // Bộ lọc
  const [searchTerm, setSearchTerm] = useState('');
  const [blockFilter, setBlockFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL', 'ACTIVE', 'INACTIVE'

  // Toast thông báo
  const [toastMessage, setToastMessage] = useState(null);
  const showToast = (message, type = 'success') => {
    setToastMessage({ message, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // State Modals
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('CREATE'); // 'CREATE' | 'EDIT'
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [detailCourse, setDetailCourse] = useState(null);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingCourse, setDeletingCourse] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  // 2. Tải danh sách khóa học
  useEffect(() => {
    if (!isStaff) return;

    let ignore = false;
    const fetchCourses = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await axiosClient.get('/Courses');
        if (!ignore) {
          setCourses(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi khi tải danh sách khóa học:', err);
          setError(err.response?.data?.message || 'Không thể tải danh sách khóa học.');
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    fetchCourses();
    return () => {
      ignore = true;
    };
  }, [isStaff, reloadKey]);

  // 3. Thống kê KPI
  const stats = useMemo(() => {
    const total = courses.length;
    const active = courses.filter((c) => c.isActive).length;
    const inactive = total - active;
    return { total, active, inactive };
  }, [courses]);

  // 4. Lọc dữ liệu theo tìm kiếm và trạng thái
  const filteredCourses = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return courses.filter((c) => {
      // Tìm theo tên hoặc mã khóa
      const matchSearch =
        !term ||
        (c.courseName && c.courseName.toLowerCase().includes(term)) ||
        (c.courseCode && c.courseCode.toLowerCase().includes(term));

      // Lọc theo trạng thái
      const matchStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && c.isActive) ||
        (statusFilter === 'INACTIVE' && !c.isActive);

      // Lọc theo khối
      let matchBlock = true;
      if (blockFilter) {
        const courseBlock = normalizeBlockCode(c.blockCode);
        if (blockFilter === UNASSIGNED_BLOCK_CODE) {
          matchBlock = courseBlock === null;
        } else {
          matchBlock = courseBlock === blockFilter;
        }
      }

      return matchSearch && matchStatus && matchBlock;
    });
  }, [courses, searchTerm, statusFilter, blockFilter]);

  // Điều hướng nếu không có quyền
  if (!isStaff) {
    return <Navigate to="/dashboard" replace />;
  }

  // 5. Thao tác Mở Modal Xem chi tiết / Thêm / Sửa / Xóa
  const handleOpenDetail = (course) => {
    setDetailCourse(course);
  };

  const handleOpenCreate = () => {
    setModalMode('CREATE');
    setSelectedCourse(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (course) => {
    setModalMode('EDIT');
    setSelectedCourse(course);
    setModalOpen(true);
  };

  const handleOpenDelete = (course) => {
    setDeletingCourse(course);
    setDeleteError('');
    setDeleteModalOpen(true);
  };

  // Xác nhận Xóa
  const handleConfirmDelete = async () => {
    if (!deletingCourse) return;
    setDeleteSubmitting(true);
    setDeleteError('');
    try {
      await axiosClient.delete(`/Courses/${deletingCourse.id}`);
      showToast(`Đã xóa thành công khóa học "${deletingCourse.courseName}".`);
      setDeleteModalOpen(false);
      setDeletingCourse(null);
      setReloadKey((prev) => prev + 1);
    } catch (err) {
      console.error('Lỗi khi xóa khóa học:', err);
      // Xử lý thông báo lỗi nghiệp vụ rõ ràng (VD: có lớp đang mở)
      const msg =
        err.response?.data?.message ||
        'Không thể xóa khóa học này do đang có lớp học hoặc dữ liệu liên kết.';
      setDeleteError(msg);
    } finally {
      setDeleteSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* TOAST THÔNG BÁO TỨC THÌ */}
      {toastMessage && (
        <div
          role="status"
          className={`toast-panel fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-full shadow-modal text-sm font-medium ${
            toastMessage.type === 'error'
              ? 'bg-rose-600 text-white'
              : 'bg-teal text-white'
          }`}
        >
          {toastMessage.type === 'error' ? (
            <XCircleIcon className="h-4 w-4 shrink-0" />
          ) : (
            <CheckIcon className="h-4 w-4 shrink-0" />
          )}
          <span>{toastMessage.message}</span>
        </div>
      )}

      {/* HEADER & TIÊU ĐỀ TRANG */}
      <PageHeader
        eyebrow="Chương trình đào tạo"
        title={
          <span className="inline-flex items-center gap-2.5 flex-wrap">
            <span>Quản lý Khóa học</span>
            <Badge variant="gold">{stats.total} khóa học</Badge>
          </span>
        }
        description="Danh mục chương trình đào tạo, số buổi tiêu chuẩn và học phí định mức tại Roxy Academy."
        actions={
          <PrimaryButton type="button" onClick={handleOpenCreate}>
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 4v16m8-8H4" />
            </svg>
            <span>Thêm khóa học mới</span>
          </PrimaryButton>
        }
      />

      {/* THẺ THỐNG KÊ KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">Tổng số khóa học</p>
            <p className="text-2xl font-bold text-teal mt-1 tabular-nums">{stats.total}</p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gold-soft text-teal">
            <CoursesIcon className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">Đang kích hoạt</p>
            <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{stats.active}</p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <CheckCircleIcon className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">Tạm ngưng</p>
            <p className="text-2xl font-bold text-ink-muted mt-1 tabular-nums">{stats.inactive}</p>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-subtle text-ink-muted">
            <PauseCircleIcon className="h-5 w-5" />
          </div>
        </Card>
      </div>

      {/* THANH TÌM KIẾM VÀ BỘ LỌC */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Ô Tìm kiếm */}
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-ink-muted">
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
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

          {/* Select lọc khối */}
          <CustomSelect
            aria-label="Lọc theo khối"
            value={blockFilter}
            onChange={(v) => setBlockFilter(v)}
            wrapperClassName="w-full md:w-auto md:min-w-[195px]"
            options={getBlockFilterOptions()}
          />

          {/* Select lọc trạng thái */}
          <CustomSelect
            aria-label="Lọc trạng thái khóa học"
            value={statusFilter}
            onChange={(v) => setStatusFilter(v)}
            wrapperClassName="w-full md:w-auto md:min-w-[175px]"
            options={[
              { value: 'ALL', label: `Tất cả (${stats.total})` },
              { value: 'ACTIVE', label: `Đang kích hoạt (${stats.active})` },
              { value: 'INACTIVE', label: `Tạm ngưng (${stats.inactive})` },
            ]}
          />

          <SecondaryButton
            type="button"
            onClick={() => {
              setSearchTerm('');
              setBlockFilter('');
              setStatusFilter('ALL');
            }}
          >
            Đặt lại
          </SecondaryButton>
        </div>
      </Card>

      {/* BẢNG DỮ LIỆU & MOBILE CARDS */}
      <Card className="overflow-hidden">
        {error && (
          <div className="p-4 bg-rose-50 border-b border-rose-200 text-xs text-rose-700 flex items-center gap-2">
            <AlertTriangleIcon className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 text-ink-muted">
            <div className="w-8 h-8 border-3 border-teal border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-sm font-medium">Đang tải danh sách khóa học...</p>
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-16 h-16 rounded-full bg-surface-subtle border border-line flex items-center justify-center mb-3 text-teal">
              <CurriculumIcon className="h-7 w-7" />
            </div>
            <h3 className="text-base font-bold text-ink">Không tìm thấy khóa học nào</h3>
            <p className="text-xs text-ink-secondary mt-1 max-w-sm">
              {searchTerm || statusFilter !== 'ALL'
                ? 'Không có kết quả khớp với bộ lọc hiện tại. Thử đổi từ khóa hoặc bộ lọc.'
                : 'Chưa có khóa học nào được tạo trong hệ thống. Bấm "Thêm khóa học mới" để bắt đầu.'}
            </p>
          </div>
        ) : (
          <>
            {/* DESKTOP TABLE */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs md:text-sm border-collapse">
                <thead>
                  <tr className="border-b border-line bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-2.5 whitespace-nowrap">Mã khóa</th>
                    <th className="px-4 py-2.5">Khóa học</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Thời lượng</th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">Học phí chuẩn</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Trạng thái</th>
                    <th scope="col" className="px-4 py-2.5 text-center whitespace-nowrap sticky right-0 z-20 bg-surface-subtle shadow-[-4px_0_8px_-4px_rgba(30,46,43,0.08)]">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {filteredCourses.map((c) => (
                      <tr key={c.id} className="hover:bg-mint-canvas/60 transition-colors">
                        <td className="px-4 py-2.5 font-mono font-medium text-ink whitespace-nowrap">
                          {c.courseCode ? (
                            <span className="inline-block rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-ink border border-line">
                              {c.courseCode}
                            </span>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-3 min-w-[240px]">
                            <CourseThumbnail
                              src={c.imageUrl}
                              alt={c.courseName || 'Ảnh khóa học'}
                              className="h-11 w-16"
                            />
                            <button
                              type="button"
                              onClick={() => handleOpenDetail(c)}
                              className="text-left font-semibold text-ink hover:text-teal hover:underline leading-snug cursor-pointer transition-colors"
                              title="Xem chi tiết khóa học"
                            >
                              {c.courseName}
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-center font-medium text-ink tabular-nums whitespace-nowrap">
                          {formatCourseDuration(c.totalSessions, c.durationUnit)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold text-teal font-mono tabular-nums whitespace-nowrap">
                          {formatCourseFee(c.defaultFee)}
                        </td>
                        <td className="px-4 py-2.5 text-center whitespace-nowrap">
                          {c.isActive ? (
                            <Badge variant="emerald">Đang mở</Badge>
                          ) : (
                            <Badge variant="neutral">Tạm ngưng</Badge>
                          )}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-center sticky right-0 z-10 bg-surface shadow-[-4px_0_8px_-4px_rgba(30,46,43,0.08)]">
                          <div className="inline-flex items-center justify-center gap-1.5">
                            <Link
                              to={`/courses/${c.id}/curriculum`}
                              title="Xem giáo trình khóa học"
                              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-gold/40 bg-gold-soft/75 px-3 text-xs font-semibold text-teal hover:bg-gold-soft hover:border-gold/60 active:scale-95 transition-[transform,background-color,border-color] duration-150"
                            >
                              <CurriculumIcon className="h-3.5 w-3.5 shrink-0" />
                              <span>Giáo trình</span>
                            </Link>
                            <IconButton
                              variant="neutral"
                              onClick={() => handleOpenDetail(c)}
                              title="Xem chi tiết khóa học"
                              aria-label="Xem chi tiết khóa học"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                              </svg>
                            </IconButton>
                            <IconButton
                              variant="neutral"
                              onClick={() => handleOpenEdit(c)}
                              title="Chỉnh sửa khóa học"
                              aria-label="Chỉnh sửa khóa học"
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
                            <IconButton
                              variant="danger"
                              onClick={() => handleOpenDelete(c)}
                              title="Xóa khóa học"
                              aria-label="Xóa khóa học"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={1.8}
                                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                />
                              </svg>
                            </IconButton>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {/* MOBILE CARDS VIEW */}
            <div className="block md:hidden divide-y divide-line/60">
              {filteredCourses.map((c) => (
                  <div key={c.id} className="p-4 space-y-2.5">
                    <div className="flex items-start gap-3">
                      <CourseThumbnail
                        src={c.imageUrl}
                        alt={c.courseName || 'Ảnh khóa học'}
                        className="h-14 w-20"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            {c.courseCode && (
                              <span className="inline-block rounded-full bg-surface-subtle px-2.5 py-0.5 text-[11px] font-semibold text-ink border border-line mb-1 font-mono">
                                {c.courseCode}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenDetail(c)}
                              className="block text-left font-bold text-ink hover:text-teal text-sm leading-snug cursor-pointer"
                            >
                              {c.courseName}
                            </button>
                          </div>
                          <div className="shrink-0">
                            {c.isActive ? (
                              <Badge variant="emerald">Đang mở</Badge>
                            ) : (
                              <Badge variant="neutral">Tạm ngưng</Badge>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1 border-t border-line/60">
                      <span className="text-ink-muted">
                        Thời lượng: <strong className="text-ink">{formatCourseDuration(c.totalSessions, c.durationUnit)}</strong>
                      </span>
                      <span className="font-bold text-teal font-mono tabular-nums">
                        {formatCourseFee(c.defaultFee)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                      <Link
                        to={`/courses/${c.id}/curriculum`}
                        className="mr-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-gold/40 bg-gold-soft/75 px-3.5 py-1.5 text-xs font-semibold text-teal hover:bg-gold-soft active:scale-95 transition-[transform,background-color,border-color] duration-150"
                      >
                        <CurriculumIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>Giáo trình</span>
                      </Link>
                      <SecondaryButton
                        type="button"
                        onClick={() => handleOpenDetail(c)}
                        className="px-3.5 py-1.5 text-xs"
                      >
                        Chi tiết
                      </SecondaryButton>
                      <SecondaryButton
                        type="button"
                        onClick={() => handleOpenEdit(c)}
                        className="px-3.5 py-1.5 text-xs"
                      >
                        Sửa
                      </SecondaryButton>
                      <button
                        type="button"
                        onClick={() => handleOpenDelete(c)}
                        className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-full hover:bg-rose-100 active:scale-95 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </>
        )}
      </Card>

      {/* MODAL XEM CHI TIẾT KHÓA HỌC */}
      {detailCourse && (
        <CourseDetailModal
          course={detailCourse}
          onClose={() => setDetailCourse(null)}
          onEdit={() => {
            const target = detailCourse;
            setDetailCourse(null);
            handleOpenEdit(target);
          }}
        />
      )}

      {/* MODAL THÊM / SỬA KHÓA HỌC */}
      {modalOpen && (
        <CourseFormModal
          mode={modalMode}
          course={selectedCourse}
          onClose={() => setModalOpen(false)}
          onSuccess={(msg) => {
            setModalOpen(false);
            showToast(msg);
            setReloadKey((prev) => prev + 1);
          }}
        />
      )}

      {/* MODAL XÁC NHẬN XÓA KHÓA HỌC */}
      {deleteModalOpen && deletingCourse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop">
          <div
            role="dialog"
            aria-modal="true"
            className="relative w-full max-w-md bg-surface rounded-card-lg shadow-modal border border-line/60 p-6 overflow-hidden modal-panel"
          >
            <div className="flex items-center gap-3.5 mb-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <AlertTriangleIcon className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-ink">Xác nhận xóa khóa học</h3>
                <p className="text-xs text-ink-secondary mt-0.5">Hành động này sẽ vô hiệu hóa khóa học trong hệ thống.</p>
              </div>
            </div>

            <p className="text-xs md:text-sm text-ink-secondary leading-relaxed mb-4">
              Bạn có chắc chắn muốn xóa khóa học{' '}
              <strong className="text-ink font-semibold">{deletingCourse.courseName}</strong> (Mã:{' '}
              {deletingCourse.courseCode || '—'})?
            </p>

            {deleteError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-card text-xs text-rose-800 flex items-start gap-2">
                <XCircleIcon className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <SecondaryButton
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                disabled={deleteSubmitting}
              >
                Hủy bỏ
              </SecondaryButton>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleteSubmitting}
                className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 active:scale-95 rounded-full shadow-xs transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out cursor-pointer disabled:opacity-50"
              >
                {deleteSubmitting ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== MODAL THÊM / SỬA KHÓA HỌC ====================
function CourseFormModal({ mode, course, onClose, onSuccess }) {
  const isEdit = mode === 'EDIT';
  const fileInputRef = useRef(null);
  const { getBlockSelectOptions } = useBlocks();

  const [courseName, setCourseName] = useState(course?.courseName || '');
  const [courseCode, setCourseCode] = useState(course?.courseCode || '');
  const [blockCode, setBlockCode] = useState(normalizeBlockCode(course?.blockCode) || '');
  const [imageUrl, setImageUrl] = useState(course?.imageUrl || null);
  const [introduction, setIntroduction] = useState(course?.introduction || '');
  const [content, setContent] = useState(course?.content || '');
  const [description, setDescription] = useState(course?.description || '');
  const [totalSessions, setTotalSessions] = useState(
    course ? (course.totalSessions != null ? String(course.totalSessions) : '') : '12'
  );
  const [durationUnit, setDurationUnit] = useState(
    course?.durationUnit?.trim() || 'buổi'
  );
  const [defaultFee, setDefaultFee] = useState(
    course?.defaultFee != null ? String(course.defaultFee) : ''
  );
  const [isActive, setIsActive] = useState(course?.isActive ?? true);

  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState('');
  const [previewFailedUrl, setPreviewFailedUrl] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const trimmedFee = defaultFee.trim();
  const parsedFee = trimmedFee === '' ? null : Number(trimmedFee);
  const hasPreviewError = Boolean(imageUrl && previewFailedUrl === imageUrl);

  const handleImageFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImageError('');

    const fileName = (file.name || '').toLowerCase();
    const hasValidExt = COURSE_IMAGE_ALLOWED_EXTENSIONS.some((ext) => fileName.endsWith(ext));
    const hasValidMime =
      !file.type || COURSE_IMAGE_ALLOWED_MIME_TYPES.includes(file.type.toLowerCase());

    if (!hasValidExt || !hasValidMime) {
      setImageError('Chỉ chấp nhận ảnh định dạng JPG, JPEG, PNG, GIF hoặc WEBP.');
      return;
    }

    if (file.size > COURSE_IMAGE_MAX_BYTES) {
      setImageError('Dung lượng ảnh vượt quá 5MB. Vui lòng chọn ảnh nhỏ hơn.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    setUploadingImage(true);
    try {
      const res = await axiosClient.post('/uploads/image?folder=courses', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const uploadedUrl = res.data?.url;
      if (uploadedUrl) {
        setPreviewFailedUrl('');
        setImageUrl(uploadedUrl);
      } else {
        setImageError('Không nhận được đường dẫn ảnh từ máy chủ. Vui lòng thử lại.');
      }
    } catch (err) {
      console.error('Lỗi khi tải ảnh khóa học:', err);
      setImageError(
        err.response?.data?.message ||
          'Tải ảnh lên thất bại. Vui lòng kiểm tra kết nối máy chủ và thử lại.'
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRemoveImage = () => {
    if (uploadingImage || submitting) return;
    setImageError('');
    setPreviewFailedUrl('');
    setImageUrl(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (uploadingImage) {
      setFormError('Vui lòng đợi ảnh khóa học tải lên hoàn tất.');
      return;
    }
    if (!courseName.trim()) {
      setFormError('Vui lòng nhập tên khóa học.');
      return;
    }
    if (courseName.trim().length > 150) {
      setFormError('Tên khóa học không được vượt quá 150 ký tự.');
      return;
    }
    if (courseCode.trim().length > 30) {
      setFormError('Mã khóa học không được vượt quá 30 ký tự.');
      return;
    }
    if (introduction.trim().length > 1000) {
      setFormError('Giới thiệu ngắn không được vượt quá 1000 ký tự.');
      return;
    }
    if (description.trim().length > 500) {
      setFormError('Mô tả chương trình không được vượt quá 500 ký tự.');
      return;
    }
    const trimmedSessions = totalSessions.trim();
    const parsedSessions = trimmedSessions === '' ? null : Number(trimmedSessions);
    if (
      parsedSessions !== null &&
      (!Number.isInteger(parsedSessions) || parsedSessions <= 0 || parsedSessions > 365)
    ) {
      setFormError('Số buổi học phải là số nguyên từ 1 đến 365 (hoặc để trống).');
      return;
    }

    const trimmedUnit = durationUnit.trim();
    if (trimmedUnit.length > 50) {
      setFormError('Đơn vị số buổi không được vượt quá 50 ký tự.');
      return;
    }

    if (parsedFee !== null && (Number.isNaN(parsedFee) || parsedFee <= 0)) {
      setFormError('Học phí tiêu chuẩn phải lớn hơn 0 (hoặc để trống nếu chưa công bố).');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        courseName: courseName.trim(),
        courseCode: courseCode.trim() || null,
        blockCode: normalizeBlockCode(blockCode),
        imageUrl: imageUrl && imageUrl.trim() ? imageUrl.trim() : null,
        introduction: introduction.trim() || null,
        content: content.trim() || null,
        description: description.trim() || null,
        totalSessions: parsedSessions,
        durationUnit: trimmedUnit || 'buổi',
        defaultFee: parsedFee,
        isActive: isEdit ? Boolean(isActive) : true,
      };

      if (isEdit) {
        await axiosClient.put(`/Courses/${course.id}`, payload);
        onSuccess(`Cập nhật khóa học "${payload.courseName}" thành công!`);
      } else {
        await axiosClient.post('/Courses', payload);
        onSuccess(`Thêm mới khóa học "${payload.courseName}" thành công!`);
      }
    } catch (err) {
      console.error('Lỗi khi lưu khóa học:', err);
      if (err.response?.status === 409) {
        setFormError('Mã khóa học này đã tồn tại trong hệ thống, vui lòng chọn mã khác.');
      } else {
        setFormError(
          err.response?.data?.message ||
            'Không thể lưu thông tin khóa học. Vui lòng kiểm tra kết nối máy chủ.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-4xl max-h-[92vh] flex flex-col bg-surface rounded-card-lg shadow-modal border border-line/60 overflow-hidden modal-panel"
      >
        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          {/* Header */}
          <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-line/60 bg-surface-subtle shrink-0">
            <div className="min-w-0 pr-3">
              <h2 className="text-base sm:text-lg font-bold text-ink flex items-center gap-2">
                {isEdit ? (
                  <EditIcon className="h-4 w-4 text-teal shrink-0" />
                ) : (
                  <SparklesIcon className="h-4 w-4 text-teal shrink-0" />
                )}
                <span className="truncate">{isEdit ? 'Chỉnh sửa Khóa học' : 'Thêm Khóa học mới'}</span>
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5 truncate">
                {isEdit
                  ? `Cập nhật thông tin, hình ảnh và nội dung cho khóa "${course?.courseName}"`
                  : 'Thiết lập chương trình đào tạo và thông tin giới thiệu hiển thị cho phụ huynh'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting || uploadingImage}
              aria-label="Đóng hộp thoại"
              className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-ink-muted hover:bg-surface hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 sm:p-6 space-y-6 overflow-y-auto flex-1 min-h-0">
            {formError && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-card text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangleIcon className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* PHÂN KHU 1: ẢNH KHÓA HỌC & THÔNG TIN CƠ BẢN */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Cột trái: Ảnh khóa học */}
              <div className="lg:col-span-5 space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-ink">
                    Ảnh khóa học <span className="text-ink-muted font-normal">(tùy chọn)</span>
                  </label>
                  <p className="text-[11px] text-ink-muted mt-0.5">
                    Hiển thị ở danh sách và trang chi tiết khóa học trên Mini App phụ huynh.
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".jpg,.jpeg,.png,.gif,.webp"
                  onChange={handleImageFileChange}
                  disabled={uploadingImage || submitting}
                  className="hidden"
                />

                {imageUrl ? (
                  <div className="overflow-hidden rounded-card border border-line bg-surface-subtle">
                    <div className="relative aspect-[16/10] w-full bg-surface-subtle flex items-center justify-center overflow-hidden">
                      {hasPreviewError ? (
                        <div className="flex flex-col items-center justify-center px-4 text-center text-ink-muted">
                          <svg
                            className="h-8 w-8 mb-1.5 text-ink-muted/70"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                            strokeWidth={1.6}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
                            />
                          </svg>
                          <p className="text-xs font-medium">Không thể tải ảnh xem trước</p>
                          <p className="text-[11px] mt-0.5">Bạn có thể đổi ảnh khác hoặc xóa ảnh này.</p>
                        </div>
                      ) : (
                        <img
                          src={imageUrl}
                          alt="Xem trước ảnh khóa học"
                          onError={() => setPreviewFailedUrl(imageUrl)}
                          className="h-full w-full object-cover"
                        />
                      )}
                      {uploadingImage && (
                        <div className="absolute inset-0 bg-teal-deep/45 backdrop-blur-[1px] flex flex-col items-center justify-center text-white gap-2">
                          <span className="h-6 w-6 rounded-full border-2 border-white border-t-transparent animate-spin" />
                          <span className="text-xs font-medium">Đang tải ảnh lên...</span>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingImage || submitting}
                    className="group w-full aspect-[16/10] rounded-card border-2 border-dashed border-line-strong bg-surface-subtle hover:border-gold hover:bg-gold-soft/30 transition-[border-color,background-color] duration-150 flex flex-col items-center justify-center px-4 text-center cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {uploadingImage ? (
                      <>
                        <span className="h-7 w-7 rounded-full border-2 border-teal border-t-transparent animate-spin mb-2" />
                        <span className="text-xs font-semibold text-teal">Đang tải ảnh lên...</span>
                      </>
                    ) : (
                      <>
                        <div className="h-11 w-11 rounded-full bg-gold-soft/80 text-teal flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform duration-150">
                          <svg
                            className="h-5 w-5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                            />
                          </svg>
                        </div>
                        <span className="text-xs font-semibold text-teal">
                          Bấm để chọn ảnh khóa học
                        </span>
                        <span className="text-[11px] text-ink-muted mt-1">
                          JPG, JPEG, PNG, GIF, WEBP • Tối đa 5MB
                        </span>
                      </>
                    )}
                  </button>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <SecondaryButton
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingImage || submitting}
                    className="px-3.5 py-2 text-xs"
                  >
                    <svg
                      className="h-3.5 w-3.5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      strokeWidth={2}
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
                      />
                    </svg>
                    <span>
                      {uploadingImage ? 'Đang tải...' : imageUrl ? 'Đổi ảnh' : 'Tải ảnh'}
                    </span>
                  </SecondaryButton>

                  {imageUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveImage}
                      disabled={uploadingImage || submitting}
                      className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50/70 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 active:scale-[0.98] transition-[transform,background-color,border-color] duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <CloseIcon className="h-3.5 w-3.5" />
                      <span>Xóa ảnh</span>
                    </button>
                  )}
                </div>

                {imageError && (
                  <p className="text-xs font-medium text-rose-600">{imageError}</p>
                )}
              </div>

              {/* Cột phải: Thông tin cơ bản */}
              <div className="lg:col-span-7 space-y-4">
                {/* Tên khóa học */}
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Tên khóa học <span className="text-rose-600">*</span>
                  </label>
                  <InputPill
                    type="text"
                    required
                    maxLength={150}
                    placeholder="VD: Luyện chữ đẹp, Tiền tiểu học..."
                    value={courseName}
                    onChange={(e) => setCourseName(e.target.value)}
                  />
                  <div className="flex justify-end mt-1">
                    <span className="text-[11px] text-ink-muted tabular-nums">{courseName.length}/150</span>
                  </div>
                </div>

                {/* Khối chương trình */}
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Khối chương trình <span className="text-ink-muted font-normal">(không bắt buộc)</span>
                  </label>
                  <CustomSelect
                    aria-label="Khối chương trình"
                    value={blockCode}
                    onChange={(v) => setBlockCode(v)}
                    options={getBlockSelectOptions(course?.blockCode, course?.blockName)}
                  />
                </div>

                {/* Mã khóa học, Số buổi học & Đơn vị */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                  <div className="sm:col-span-5">
                    <label className="block text-xs font-semibold text-ink mb-1.5">
                      Mã khóa học <span className="text-ink-muted font-normal">(tùy chọn)</span>
                    </label>
                    <InputPill
                      type="text"
                      maxLength={30}
                      placeholder="VD: LCD-01, TTH-24..."
                      value={courseCode}
                      onChange={(e) => setCourseCode(e.target.value.toUpperCase())}
                      className="font-mono uppercase"
                    />
                  </div>

                  <div className="sm:col-span-7 grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5">
                        Số buổi <span className="text-ink-muted font-normal">(tùy chọn)</span>
                      </label>
                      <InputPill
                        type="number"
                        min={1}
                        max={365}
                        placeholder="VD: 12"
                        value={totalSessions}
                        onChange={(e) => setTotalSessions(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5">
                        Đơn vị
                      </label>
                      <ComboInput
                        aria-label="Đơn vị số buổi"
                        maxLength={50}
                        placeholder="VD: buổi, buổi/tháng..."
                        value={durationUnit}
                        onChange={setDurationUnit}
                        suggestions={DURATION_UNIT_SUGGESTIONS}
                      />
                    </div>
                  </div>
                </div>

                {/* Học phí tiêu chuẩn */}
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Học phí tiêu chuẩn (VNĐ){' '}
                    <span className="text-ink-muted font-normal">(tùy chọn — để trống nếu chưa công bố)</span>
                  </label>
                  <InputPill
                    type="number"
                    min={0}
                    step={1}
                    placeholder="Để trống nếu chưa công bố học phí"
                    value={defaultFee}
                    onChange={(e) => setDefaultFee(e.target.value)}
                    className="font-mono"
                  />
                  {parsedFee !== null && !Number.isNaN(parsedFee) && parsedFee > 0 && (
                    <p className="mt-1.5 text-xs text-teal bg-gold-soft/70 border border-gold/40 rounded-card p-2.5 italic leading-relaxed">
                      Bằng chữ: <strong>{numberToVietnameseWords(parsedFee)}</strong>
                    </p>
                  )}
                </div>

                {/* Trạng thái Kích hoạt (khi chỉnh sửa) */}
                {isEdit && (
                  <div className="pt-1">
                    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none rounded-card border border-line/80 bg-surface-subtle px-3.5 py-2.5">
                      <input
                        type="checkbox"
                        checked={isActive}
                        onChange={(e) => setIsActive(e.target.checked)}
                        className="w-4 h-4 accent-teal rounded cursor-pointer"
                      />
                      <span className="text-xs font-semibold text-ink">
                        Kích hoạt khóa học (cho phép mở lớp và hiển thị trên Mini App)
                      </span>
                    </label>
                  </div>
                )}
              </div>
            </div>

            {/* PHÂN KHU 2: NỘI DUNG HIỂN THỊ CHO PHỤ HUYNH (MINI APP) */}
            <div className="border-t border-line/70 pt-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-teal">
                  Nội dung hiển thị cho phụ huynh (Mini App)
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Thông tin giới thiệu và nội dung chi tiết giúp phụ huynh hiểu rõ chương trình khi xem khóa học trên Zalo Mini App.
                </p>
              </div>

              {/* Giới thiệu ngắn */}
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-semibold text-ink">
                    Giới thiệu ngắn <span className="text-ink-muted font-normal">(tùy chọn)</span>
                  </label>
                  <span className="text-[11px] text-ink-muted tabular-nums">
                    {introduction.length}/1000
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={1000}
                  placeholder="Tóm tắt ngắn gọn điểm nổi bật, độ tuổi phù hợp và kết quả mong đợi — phần này sẽ hiển thị cho phụ huynh ngay ở danh sách khóa học..."
                  value={introduction}
                  onChange={(e) => setIntroduction(e.target.value)}
                  className="w-full p-3.5 text-xs md:text-sm bg-surface border border-line rounded-2xl text-ink leading-relaxed focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/25 placeholder:text-ink-muted"
                />
                <p className="mt-1 text-[11px] text-ink-muted">
                  Gợi ý: Viết 2–3 câu súc tích để phụ huynh dễ đọc ở danh sách khóa học (tối đa 1000 ký tự).
                </p>
              </div>

              {/* Nội dung khóa học */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">
                  Nội dung khóa học <span className="text-ink-muted font-normal">(tùy chọn)</span>
                </label>
                <textarea
                  rows={7}
                  placeholder={'Nhập nội dung chi tiết hiển thị cho phụ huynh trong Mini App:\n- Đối tượng học viên & độ tuổi phù hợp\n- Mục tiêu đầu ra & phương pháp giảng dạy\n- Lộ trình học tập & kỹ năng đạt được...'}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full p-3.5 text-xs md:text-sm bg-surface border border-line rounded-2xl text-ink leading-relaxed focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/25 placeholder:text-ink-muted"
                />
                <p className="mt-1 text-[11px] text-ink-muted">
                  Phần này hiển thị đầy đủ ở trang chi tiết khóa học trên Zalo Mini App dành cho phụ huynh.
                </p>
              </div>
            </div>

            {/* PHÂN KHU 3: MÔ TẢ CHƯƠNG TRÌNH (NỘI BỘ) */}
            <div className="border-t border-line/70 pt-5">
              <div className="flex items-baseline justify-between gap-2 mb-1.5">
                <label className="block text-xs font-semibold text-ink">
                  Mô tả chương trình <span className="text-ink-muted font-normal">(tùy chọn • ghi chú nội bộ)</span>
                </label>
                <span className="text-[11px] text-ink-muted tabular-nums">{description.length}/500</span>
              </div>
              <textarea
                rows={2}
                maxLength={500}
                placeholder="Ghi chú thêm về mục tiêu đầu ra, giáo cụ hoặc đặc điểm chương trình cho đội ngũ quản lý..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full p-3.5 text-xs md:text-sm bg-surface border border-line rounded-2xl text-ink leading-relaxed focus:outline-none focus:border-gold focus:ring-2 focus:ring-gold/25 placeholder:text-ink-muted"
              />
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 px-5 sm:px-6 py-4 border-t border-line/60 bg-surface-subtle shrink-0">
            <SecondaryButton
              type="button"
              onClick={onClose}
              disabled={submitting || uploadingImage}
            >
              Hủy
            </SecondaryButton>
            <PrimaryButton
              type="submit"
              disabled={submitting || uploadingImage}
            >
              {submitting ? 'Đang lưu...' : isEdit ? 'Cập nhật' : 'Thêm mới'}
            </PrimaryButton>
          </div>
        </form>
      </div>
    </div>
  );
}

// ==================== MODAL XEM CHI TIẾT KHÓA HỌC ====================
function CourseDetailModal({ course, onClose, onEdit }) {
  const { getBlockLabel } = useBlocks();
  if (!course) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-2xl max-h-[90vh] flex flex-col bg-surface rounded-card-lg shadow-modal border border-line/60 overflow-hidden modal-panel"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-line/60 bg-surface-subtle shrink-0">
          <div className="min-w-0 pr-3">
            <div className="flex flex-wrap items-center gap-2">
              {course.courseCode && (
                <span className="inline-block rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-ink border border-line font-mono">
                  {course.courseCode}
                </span>
              )}
              {course.isActive ? (
                <Badge variant="emerald">Đang mở</Badge>
              ) : (
                <Badge variant="neutral">Tạm ngưng</Badge>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-bold text-ink mt-1 truncate">
              {course.courseName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết khóa học"
            className="w-9 h-9 shrink-0 rounded-full flex items-center justify-center text-ink-muted hover:bg-surface hover:text-ink transition-colors cursor-pointer"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1 min-h-0">
          <div className="flex flex-col sm:flex-row gap-4 items-start">
            <CourseThumbnail
              src={course.imageUrl}
              alt={course.courseName || 'Ảnh khóa học'}
              className="h-32 w-full sm:w-48 shrink-0"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 w-full text-xs">
              <div className="sm:col-span-2 rounded-2xl bg-surface-subtle border border-line/60 p-3">
                <span className="text-ink-muted block mb-1">Khối</span>
                <Badge variant={getBlockBadgeVariant(course.blockCode)}>
                  {getBlockLabel(course.blockCode, course.blockName)}
                </Badge>
              </div>
              <div className="rounded-2xl bg-surface-subtle border border-line/60 p-3">
                <span className="text-ink-muted block">Thời lượng</span>
                <span className="font-semibold text-ink tabular-nums">
                  {formatCourseDuration(course.totalSessions, course.durationUnit)}
                </span>
              </div>
              <div className="rounded-2xl bg-surface-subtle border border-line/60 p-3">
                <span className="text-ink-muted block">Học phí chuẩn</span>
                <span className="font-bold text-teal font-mono tabular-nums">
                  {formatCourseFee(course.defaultFee)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-surface-subtle border border-line/60 p-3.5 text-xs md:text-sm">
            <span className="text-ink-muted block text-xs font-semibold mb-1">Giới thiệu ngắn</span>
            {course.introduction ? (
              <p className="text-ink leading-relaxed whitespace-pre-line">{course.introduction}</p>
            ) : (
              <p className="text-ink-muted italic">Chưa có giới thiệu ngắn.</p>
            )}
          </div>

          {course.content && (
            <div className="rounded-2xl bg-surface-subtle border border-line/60 p-3.5 text-xs md:text-sm">
              <span className="text-ink-muted block text-xs font-semibold mb-1">Nội dung khóa học</span>
              <p className="text-ink leading-relaxed whitespace-pre-line">{course.content}</p>
            </div>
          )}

          {course.description && (
            <div className="rounded-2xl bg-surface-subtle border border-line/60 p-3.5 text-xs md:text-sm">
              <span className="text-ink-muted block text-xs font-semibold mb-1">
                Mô tả chương trình (nội bộ)
              </span>
              <p className="text-ink-secondary leading-relaxed whitespace-pre-line">
                {course.description}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 sm:px-6 py-4 border-t border-line/60 bg-surface-subtle shrink-0">
          <Link
            to={`/courses/${course.id}/curriculum`}
            className="mr-auto inline-flex h-9 items-center gap-1.5 rounded-full border border-gold/40 bg-gold-soft/75 px-3.5 text-xs font-semibold text-teal hover:bg-gold-soft hover:border-gold/60 transition-colors"
          >
            <CurriculumIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Giáo trình</span>
          </Link>
          <SecondaryButton type="button" onClick={onClose}>
            Đóng
          </SecondaryButton>
          <PrimaryButton type="button" onClick={onEdit}>
            <EditIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Chỉnh sửa</span>
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}
