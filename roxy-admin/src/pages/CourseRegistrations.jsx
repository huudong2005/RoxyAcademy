import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { formatDate, formatDateTime } from '../utils/formatters';
import { getStoredUser } from '../utils/authStorage';
import {
  PageHeader,
  Card,
  Badge,
  PrimaryButton,
  SecondaryButton,
  InputPill,
  CustomSelect,
} from '../components/ui';
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  CheckIcon,
  CloseIcon,
  PhoneIcon,
  RegistrationInboxIcon,
  SparklesIcon,
  XCircleIcon,
} from '../components/RoxyIcons';

const STATUS_META = {
  New: {
    label: 'Mới',
    variant: 'blue',
    description: 'Yêu cầu mới tiếp nhận, chưa liên hệ phụ huynh.',
  },
  Contacted: {
    label: 'Đã liên hệ',
    variant: 'amber',
    description: 'Đã tư vấn hoặc trao đổi với phụ huynh.',
  },
  Registered: {
    label: 'Đã đăng ký',
    variant: 'emerald',
    description: 'Phụ huynh đã hoàn tất đăng ký khóa học.',
  },
};

const STATUS_OPTIONS = ['New', 'Contacted', 'Registered'];

function getStatusMeta(status) {
  return (
    STATUS_META[status] || {
      label: status || 'Không xác định',
      variant: 'neutral',
      description: '',
    }
  );
}

function formatStudentGender(gender) {
  if (!gender || !String(gender).trim()) return 'Chưa cung cấp';
  const map = {
    Male: 'Nam',
    Female: 'Nữ',
    Other: 'Khác',
    Nam: 'Nam',
    Nữ: 'Nữ',
    Khác: 'Khác',
  };
  return map[String(gender).trim()] || String(gender).trim();
}

export default function CourseRegistrations() {
  const [currentUser] = useState(() => getStoredUser());
  const role = currentUser?.role || '';
  const isSuperAdmin = role === 'SuperAdmin';
  const isStaff = role === 'SuperAdmin' || role === 'BranchManager';

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const targetIdParam = searchParams.get('id');

  // Danh sách & trạng thái tải
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Thống kê tổng quan (cập nhật khi không lọc trạng thái hoặc khi đổi trạng thái)
  const [summaryCounts, setSummaryCounts] = useState({
    total: 0,
    New: 0,
    Contacted: 0,
    Registered: 0,
  });

  // Danh mục chi nhánh (chỉ SuperAdmin cần để lọc)
  const [branches, setBranches] = useState([]);

  // Bộ lọc
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [branchFilter, setBranchFilter] = useState('');

  // Modal chi tiết
  const [selectedRegistration, setSelectedRegistration] = useState(null);
  const [fetchedDeepLinkItem, setFetchedDeepLinkItem] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Toast phản hồi
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Tải danh sách chi nhánh cho SuperAdmin
  useEffect(() => {
    if (!isSuperAdmin) return;
    let ignore = false;
    const fetchBranches = async () => {
      try {
        const res = await axiosClient.get('/Branches');
        if (!ignore) {
          setBranches(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        console.warn('Không thể tải danh sách chi nhánh:', err);
      }
    };
    fetchBranches();
    return () => {
      ignore = true;
    };
  }, [isSuperAdmin]);

  // Tải danh sách đăng ký khóa học
  useEffect(() => {
    if (!isStaff) return;
    let ignore = false;

    const fetchRegistrations = async () => {
      setLoading(true);
      setError('');
      try {
        const params = {};
        if (statusFilter !== 'ALL') {
          params.status = statusFilter;
        }
        if (isSuperAdmin && branchFilter) {
          params.branchId = branchFilter;
        }

        const res = await axiosClient.get('/course-registrations', { params });
        if (!ignore) {
          const list = Array.isArray(res.data) ? res.data : [];
          setRegistrations(list);

          if (statusFilter === 'ALL') {
            const counts = { total: list.length, New: 0, Contacted: 0, Registered: 0 };
            list.forEach((item) => {
              if (counts[item.status] !== undefined) {
                counts[item.status] += 1;
              }
            });
            setSummaryCounts(counts);
          }
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi khi tải danh sách đăng ký khóa học:', err);
          if (err.response?.status === 403) {
            setError('Bạn không có quyền xem danh sách đăng ký khóa học.');
          } else {
            setError(
              err.response?.data?.message ||
                'Không thể tải danh sách đăng ký khóa học. Vui lòng thử lại.'
            );
          }
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    fetchRegistrations();
    return () => {
      ignore = true;
    };
  }, [isStaff, isSuperAdmin, statusFilter, branchFilter, reloadKey]);

  // Xóa query param ?id= khỏi URL để tránh tự mở lại khi đóng modal
  const clearIdParam = useCallback(() => {
    if (!searchParams.has('id')) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('id');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams]);

  // Mở chi tiết theo query param ?id= (từ NotificationBell)
  const targetId = useMemo(() => {
    if (!targetIdParam) return null;
    const parsed = Number(targetIdParam);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }, [targetIdParam]);

  const foundDeepLinkItem = useMemo(() => {
    if (!targetId) return null;
    return registrations.find((item) => Number(item.id) === targetId) || null;
  }, [targetId, registrations]);

  const lastFetchedDeepLinkIdRef = useRef(null);

  useEffect(() => {
    if (!isStaff) return;

    if (!targetIdParam) {
      lastFetchedDeepLinkIdRef.current = null;
      return;
    }

    if (!targetId) {
      clearIdParam();
      return;
    }

    if (foundDeepLinkItem) {
      lastFetchedDeepLinkIdRef.current = targetId;
      return;
    }

    // Chờ danh sách tải lần đầu xong; nếu không có trong list thì gọi API chi tiết
    if (loading || lastFetchedDeepLinkIdRef.current === targetId) {
      return;
    }

    let ignore = false;
    lastFetchedDeepLinkIdRef.current = targetId;

    const fetchDetailById = async () => {
      setDetailLoading(true);
      try {
        const res = await axiosClient.get(`/course-registrations/${targetId}`);
        if (!ignore && res.data) {
          setFetchedDeepLinkItem(res.data);
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi tải chi tiết đăng ký khóa học:', err);
          const msg =
            err.response?.status === 404
              ? 'Không tìm thấy yêu cầu đăng ký khóa học này.'
              : err.response?.status === 403
                ? 'Bạn không có quyền xem yêu cầu đăng ký này.'
                : err.response?.data?.message || 'Không thể tải chi tiết yêu cầu đăng ký.';
          showToast(msg, 'error');
          clearIdParam();
        }
      } finally {
        if (!ignore) {
          setDetailLoading(false);
        }
      }
    };

    fetchDetailById();
    return () => {
      ignore = true;
    };
  }, [isStaff, targetIdParam, targetId, foundDeepLinkItem, loading, clearIdParam, showToast]);

  const activeRegistration =
    selectedRegistration ||
    foundDeepLinkItem ||
    (fetchedDeepLinkItem && targetId && Number(fetchedDeepLinkItem.id) === targetId
      ? fetchedDeepLinkItem
      : null);

  // Lọc tìm kiếm nhanh client-side
  const filteredRegistrations = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return registrations;
    return registrations.filter((item) => {
      return (
        (item.parentName && item.parentName.toLowerCase().includes(term)) ||
        (item.parentPhone && item.parentPhone.toLowerCase().includes(term)) ||
        (item.studentName && item.studentName.toLowerCase().includes(term)) ||
        (item.studentGrade && item.studentGrade.toLowerCase().includes(term)) ||
        (item.courseName && item.courseName.toLowerCase().includes(term)) ||
        (item.branchName && item.branchName.toLowerCase().includes(term)) ||
        (item.note && item.note.toLowerCase().includes(term)) ||
        String(item.id).includes(term)
      );
    });
  }, [registrations, searchTerm]);

  if (!isStaff) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleOpenDetail = (item) => {
    setSelectedRegistration(item);
  };

  const handleCloseDetail = () => {
    setSelectedRegistration(null);
    setFetchedDeepLinkItem(null);
    clearIdParam();
  };

  const handleStatusUpdated = (updatedItem, previousStatus) => {
    setSelectedRegistration((prev) =>
      prev && prev.id === updatedItem.id ? updatedItem : prev
    );
    setFetchedDeepLinkItem((prev) =>
      prev && prev.id === updatedItem.id ? updatedItem : prev
    );

    setRegistrations((prev) => {
      const exists = prev.some((item) => item.id === updatedItem.id);
      if (!exists) return prev;
      if (statusFilter !== 'ALL' && updatedItem.status !== statusFilter) {
        return prev.filter((item) => item.id !== updatedItem.id);
      }
      return prev.map((item) => (item.id === updatedItem.id ? updatedItem : item));
    });

    if (previousStatus && previousStatus !== updatedItem.status) {
      setSummaryCounts((prev) => {
        const next = { ...prev };
        if (next[previousStatus] !== undefined) {
          next[previousStatus] = Math.max(0, next[previousStatus] - 1);
        }
        if (next[updatedItem.status] !== undefined) {
          next[updatedItem.status] += 1;
        }
        return next;
      });
    }

    const meta = getStatusMeta(updatedItem.status);
    if (updatedItem.status === 'Registered' && updatedItem.studentId) {
      if (updatedItem.studentCreated === true) {
        showToast('Đã chuyển sang "Đã đăng ký" và tạo hồ sơ học viên mới.', 'success');
      } else if (updatedItem.studentCreated === false) {
        showToast('Đã chuyển sang "Đã đăng ký" và liên kết hồ sơ học viên sẵn có.', 'success');
      } else {
        showToast(`Đã cập nhật trạng thái thành "${meta.label}".`, 'success');
      }
    } else {
      showToast(`Đã cập nhật trạng thái thành "${meta.label}".`, 'success');
    }
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('ALL');
    setBranchFilter('');
  };

  const hasActiveFilters = Boolean(searchTerm.trim() || statusFilter !== 'ALL' || branchFilter);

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

      {/* HEADER TRANG */}
      <PageHeader
        eyebrow="Tuyển sinh & Tư vấn"
        title={
          <span className="inline-flex items-center gap-2.5 flex-wrap">
            <span>DS đăng ký học</span>
            <Badge variant="gold">{summaryCounts.total} yêu cầu</Badge>
          </span>
        }
        description="Tiếp nhận, tra cứu thông tin và cập nhật trạng thái xử lý các yêu cầu đăng ký khóa học từ phụ huynh."
        actions={
          <SecondaryButton
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            disabled={loading}
          >
            <svg
              className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
            <span>Làm mới</span>
          </SecondaryButton>
        }
      />

      {/* THẺ THỐNG KÊ KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
              Tổng yêu cầu
            </p>
            <p className="text-2xl font-bold text-teal mt-1 tabular-nums">{summaryCounts.total}</p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold-soft text-teal">
            <RegistrationInboxIcon className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
              Mới
            </p>
            <p className="text-2xl font-bold text-blue-700 mt-1 tabular-nums">
              {summaryCounts.New}
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700">
            <SparklesIcon className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
              Đã liên hệ
            </p>
            <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
              {summaryCounts.Contacted}
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-700">
            <PhoneIcon className="h-5 w-5" />
          </div>
        </Card>

        <Card className="p-4 sm:p-5 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
              Đã đăng ký
            </p>
            <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
              {summaryCounts.Registered}
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <CheckCircleIcon className="h-5 w-5" />
          </div>
        </Card>
      </div>

      {/* THANH TÌM KIẾM & BỘ LỌC */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Tìm kiếm */}
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <span className="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-ink-muted">
              <svg
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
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
              placeholder="Tìm phụ huynh, SĐT, học viên, khóa học..."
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

          {/* Lọc trạng thái */}
          <CustomSelect
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(v) => setStatusFilter(v)}
            wrapperClassName="w-full sm:w-auto sm:min-w-[180px]"
            options={[
              { value: 'ALL', label: 'Tất cả trạng thái' },
              { value: 'New', label: 'Mới' },
              { value: 'Contacted', label: 'Đã liên hệ' },
              { value: 'Registered', label: 'Đã đăng ký' },
            ]}
          />

          {/* Lọc chi nhánh (chỉ SuperAdmin) */}
          {isSuperAdmin && (
            <CustomSelect
              aria-label="Lọc theo chi nhánh"
              value={branchFilter}
              onChange={(v) => setBranchFilter(v)}
              wrapperClassName="w-full sm:w-auto sm:min-w-[200px]"
              options={[
                { value: '', label: 'Tất cả chi nhánh' },
                ...branches.map((b) => ({
                  value: String(b.id),
                  label: b.branchName || b.name || `Chi nhánh #${b.id}`,
                })),
              ]}
            />
          )}

          {hasActiveFilters && (
            <SecondaryButton type="button" onClick={handleResetFilters}>
              Đặt lại
            </SecondaryButton>
          )}
        </div>
      </Card>

      {/* BẢNG DANH SÁCH (DESKTOP) & CARDS (MOBILE) */}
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
            <p className="text-sm font-medium">Đang tải danh sách đăng ký khóa học...</p>
          </div>
        ) : filteredRegistrations.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-16 h-16 rounded-full bg-surface-subtle border border-line flex items-center justify-center mb-3 text-ink-muted">
              <RegistrationInboxIcon className="h-7 w-7" />
            </div>
            <h3 className="text-base font-bold text-ink">Chưa có yêu cầu đăng ký nào</h3>
            <p className="text-xs text-ink-secondary mt-1 max-w-sm">
              {hasActiveFilters
                ? 'Không có yêu cầu nào khớp với bộ lọc hiện tại. Thử thay đổi từ khóa hoặc đặt lại bộ lọc.'
                : 'Khi phụ huynh gửi yêu cầu đăng ký khóa học mới, danh sách sẽ hiển thị tại đây.'}
            </p>
          </div>
        ) : (
          <>
            {/* DESKTOP TABLE */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs md:text-sm border-collapse">
                <thead>
                  <tr className="border-b border-line bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th className="px-4 py-3 whitespace-nowrap">Thời gian</th>
                    <th className="px-4 py-3">Phụ huynh &amp; SĐT</th>
                    <th className="px-4 py-3">Học viên &amp; Ngày sinh</th>
                    <th className="px-4 py-3 whitespace-nowrap">Khối lớp</th>
                    <th className="px-4 py-3">Khóa học</th>
                    <th className="px-4 py-3">Chi nhánh</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {filteredRegistrations.map((item) => {
                    const statusMeta = getStatusMeta(item.status);
                    return (
                      <tr
                        key={item.id}
                        tabIndex={0}
                        onClick={() => handleOpenDetail(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleOpenDetail(item);
                          }
                        }}
                        className="hover:bg-mint-canvas/70 focus-visible:bg-mint-canvas/80 focus-visible:outline-none transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3 whitespace-nowrap text-ink-secondary tabular-nums">
                          {formatDateTime(item.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-ink">
                            {item.parentName || '—'}
                          </div>
                          <div className="text-xs text-ink-muted tabular-nums mt-0.5">
                            {item.parentPhone || 'Chưa có SĐT'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-ink">
                            {item.studentName || '—'}
                          </div>
                          <div className="text-xs text-ink-muted tabular-nums mt-0.5">
                            {item.studentDob ? `SN: ${formatDate(item.studentDob)}` : 'Chưa có ngày sinh'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-ink-secondary whitespace-nowrap">
                          {item.studentGrade?.trim() || '—'}
                        </td>
                        <td className="px-4 py-3 font-medium text-teal">
                          {item.courseName || '—'}
                        </td>
                        <td className="px-4 py-3 text-ink-secondary">
                          {item.branchName || '—'}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* MOBILE CARDS VIEW */}
            <div className="block md:hidden divide-y divide-line/60">
              {filteredRegistrations.map((item) => {
                const statusMeta = getStatusMeta(item.status);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOpenDetail(item)}
                    className="w-full text-left p-4 space-y-2.5 hover:bg-mint-canvas/50 active:bg-mint-canvas/70 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-ink-muted tabular-nums">
                          {formatDateTime(item.createdAt)}
                        </p>
                        <h4 className="font-bold text-teal text-sm mt-0.5 truncate">
                          {item.courseName || 'Chưa rõ khóa học'}
                        </h4>
                      </div>
                      <Badge variant={statusMeta.variant} className="shrink-0">
                        {statusMeta.label}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-1 gap-1.5 text-xs pt-1 border-t border-line/60">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink-muted">Phụ huynh:</span>
                        <span className="font-semibold text-ink text-right">
                          {item.parentName || '—'}
                          {item.parentPhone ? ` · ${item.parentPhone}` : ''}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink-muted">Học viên:</span>
                        <span className="font-medium text-ink text-right">
                          {item.studentName || '—'}
                          {item.studentDob ? ` (${formatDate(item.studentDob)})` : ''}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink-muted">Khối lớp:</span>
                        <span className="font-medium text-ink text-right">
                          {item.studentGrade?.trim() || '—'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink-muted">Chi nhánh:</span>
                        <span className="text-ink-secondary text-right">
                          {item.branchName || '—'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </Card>

      {/* OVERLAY LOADING KHI MỞ DEEP LINK TỪ NOTIFICATION */}
      {detailLoading && !activeRegistration && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop">
          <div className="rounded-card-lg bg-surface border border-line/60 px-6 py-5 shadow-modal flex items-center gap-3 modal-panel">
            <div className="w-5 h-5 border-2 border-teal border-t-transparent rounded-full animate-spin" />
            <span className="text-sm font-medium text-ink">Đang tải chi tiết yêu cầu...</span>
          </div>
        </div>
      )}

      {/* MODAL CHI TIẾT & ĐỔI TRẠNG THÁI */}
      {activeRegistration && (
        <CourseRegistrationDetailModal
          key={activeRegistration.id}
          registration={activeRegistration}
          onClose={handleCloseDetail}
          onStatusUpdated={handleStatusUpdated}
          onOpenStudent={(studentId) =>
            navigate(`/students?studentId=${studentId}`, {
              state: { openStudentId: studentId },
            })
          }
        />
      )}
    </div>
  );
}

function CourseRegistrationDetailModal({
  registration,
  onClose,
  onStatusUpdated,
  onOpenStudent,
}) {
  const [selectedStatus, setSelectedStatus] = useState(registration.status || 'New');
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    setSelectedStatus(registration.status || 'New');
  }, [registration.status]);

  // Đóng bằng phím Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving]);

  const currentStatusMeta = getStatusMeta(registration.status);
  const hasStatusChanged = selectedStatus !== registration.status;

  const handleSaveStatus = async () => {
    if (!hasStatusChanged || saving) return;
    setSaving(true);
    setSubmitError('');

    const previousStatus = registration.status;
    try {
      const res = await axiosClient.patch(
        `/course-registrations/${registration.id}/status`,
        { status: selectedStatus }
      );
      const updated = res.data || { ...registration, status: selectedStatus };
      onStatusUpdated(updated, previousStatus);
    } catch (err) {
      console.error('Lỗi cập nhật trạng thái đăng ký khóa học:', err);
      const msg =
        err.response?.data?.message ||
        'Không thể cập nhật trạng thái. Vui lòng kiểm tra kết nối và thử lại.';
      setSubmitError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="course-reg-detail-title"
        className="relative w-full max-w-xl max-h-[90vh] flex flex-col bg-surface rounded-card-lg shadow-modal border border-line/60 overflow-hidden modal-panel"
      >
        {/* Header Modal */}
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-line bg-surface-subtle/70">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 id="course-reg-detail-title" className="text-base font-bold text-ink">
                Chi tiết đăng ký khóa học #{registration.id}
              </h3>
              <Badge variant={currentStatusMeta.variant}>{currentStatusMeta.label}</Badge>
            </div>
            <p className="text-xs text-ink-muted mt-1 tabular-nums">
              Gửi lúc: {formatDateTime(registration.createdAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Đóng chi tiết"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-mint-canvas hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Body Modal */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Thông tin phụ huynh & học viên */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-card border border-line/80 bg-surface-subtle/60 p-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Thông tin phụ huynh
              </p>
              <div>
                <p className="text-sm font-bold text-ink">
                  {registration.parentName || 'Chưa cung cấp'}
                </p>
                {registration.parentPhone ? (
                  <a
                    href={`tel:${registration.parentPhone}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal hover:underline mt-1 tabular-nums"
                  >
                    <PhoneIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>{registration.parentPhone}</span>
                  </a>
                ) : (
                  <p className="text-xs text-ink-muted mt-1">Chưa có số điện thoại</p>
                )}
              </div>
            </div>

            <div className="rounded-card border border-line/80 bg-surface-subtle/60 p-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Thông tin học viên
              </p>
              <div>
                <p className="text-sm font-bold text-ink">
                  {registration.studentName || 'Chưa cung cấp'}
                </p>
                <p className="text-xs text-ink-secondary mt-1 tabular-nums">
                  Ngày sinh:{' '}
                  <span className="font-medium text-ink">
                    {registration.studentDob ? formatDate(registration.studentDob) : 'Chưa cung cấp'}
                  </span>
                </p>
                <p className="text-xs text-ink-secondary mt-1">
                  Giới tính:{' '}
                  <span className="font-medium text-ink">
                    {formatStudentGender(registration.studentGender)}
                  </span>
                </p>
                <p className="text-xs text-ink-secondary mt-1">
                  Khối lớp:{' '}
                  <span className="font-medium text-ink">
                    {registration.studentGrade?.trim() || '—'}
                  </span>
                </p>
              </div>
            </div>
          </div>

          {/* Thông tin khóa học & chi nhánh */}
          <div className="rounded-card border border-line/80 bg-surface p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Khóa học quan tâm
              </p>
              <p className="text-sm font-bold text-teal mt-1">
                {registration.courseName || '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Chi nhánh
              </p>
              <p className="text-sm font-semibold text-ink mt-1">
                {registration.branchName || '—'}
              </p>
            </div>
          </div>

          {/* Ghi chú */}
          <div className="rounded-card border border-line/80 bg-surface p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
              Ghi chú từ phụ huynh
            </p>
            {registration.note && registration.note.trim() ? (
              <p className="text-sm text-ink whitespace-pre-wrap leading-relaxed">
                {registration.note}
              </p>
            ) : (
              <p className="text-xs text-ink-muted italic">Không có ghi chú.</p>
            )}
          </div>

          {/* Cập nhật trạng thái */}
          <div className="rounded-card border border-line bg-mint-canvas/50 p-4 space-y-3">
            <div>
              <p className="text-xs font-bold text-ink">Cập nhật trạng thái xử lý</p>
              <p className="text-[11px] text-ink-secondary mt-0.5">
                {getStatusMeta(selectedStatus).description}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Trạng thái xử lý">
              {STATUS_OPTIONS.map((statusKey) => {
                const meta = getStatusMeta(statusKey);
                const isSelected = selectedStatus === statusKey;
                return (
                  <button
                    key={statusKey}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    disabled={saving}
                    onClick={() => {
                      setSelectedStatus(statusKey);
                      setSubmitError('');
                    }}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] cursor-pointer disabled:opacity-60 ${
                      isSelected
                        ? 'border-teal bg-teal text-white shadow-xs'
                        : 'border-line bg-surface text-ink-secondary hover:border-line-strong hover:bg-surface-subtle'
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>

            {submitError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
                <XCircleIcon className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}
          </div>

          {registration.status === 'Registered' && registration.studentId && (
            <div className="rounded-card border border-emerald-200 bg-emerald-50/80 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-emerald-900">
                  {registration.studentCreated === true
                    ? 'Đã tạo hồ sơ học viên mới'
                    : registration.studentCreated === false
                      ? 'Đã liên kết hồ sơ học viên sẵn có'
                      : 'Đã liên kết hồ sơ học viên'}
                </p>
                <p className="text-xs text-emerald-800">
                  {registration.studentCreated === true
                    ? 'Hệ thống đã tự động tạo hồ sơ học viên từ đơn đăng ký này để bạn xếp lớp.'
                    : registration.studentCreated === false
                      ? 'Học viên đã có hồ sơ trước đó và đã được liên kết với đơn đăng ký này.'
                      : 'Bạn có thể mở ngay hồ sơ học viên để kiểm tra thông tin và xếp lớp.'}
                </p>
              </div>
              <PrimaryButton
                type="button"
                onClick={() => onOpenStudent(registration.studentId)}
                className="shrink-0"
              >
                Mở hồ sơ học viên
              </PrimaryButton>
            </div>
          )}
        </div>

        {/* Footer Modal */}
        <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-line bg-surface-subtle/60">
          <SecondaryButton type="button" onClick={onClose} disabled={saving}>
            Đóng
          </SecondaryButton>
          <PrimaryButton
            type="button"
            onClick={handleSaveStatus}
            disabled={!hasStatusChanged || saving}
          >
            {saving ? 'Đang lưu...' : 'Lưu trạng thái'}
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}
