import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import axiosClient from '../api/axiosClient';
import { getStoredUser } from '../utils/authStorage';
import { formatDate, formatDateTime } from '../utils/formatters';
import { POSITION_OPTIONS, getPositionMeta } from '../utils/personnelPositions';
import { buildAttendancePdfFallbackName, downloadPdfFromApi } from '../utils/pdfExport';
import StaffDailyAttendanceModal from '../components/StaffDailyAttendanceModal';
import {
  PageHeader,
  Card,
  PrimaryButton,
  SecondaryButton,
  IconButton,
  CustomSelect,
  Badge,
} from '../components/ui';
import {
  AlertTriangleIcon,
  BranchBuildingIcon,
  CalendarIcon,
  CheckIcon,
  CloseIcon,
  DoorIcon,
  MessagesIcon,
  StaffUsersIcon,
  TeacherAttendanceIcon,
  TimeclockIcon,
  XCircleIcon,
} from '../components/RoxyIcons';

const SESSION_ROLE_META = {
  Main: { label: 'Dạy chính', variant: 'gold' },
  Assistant: { label: 'Phụ giảng', variant: 'blue' },
  Substitute: { label: 'Hỗ trợ / Dạy thay', variant: 'amber' },
};

function formatTimeShort(timeStr) {
  if (!timeStr) return '';
  return String(timeStr).slice(0, 5);
}

const POSITION_FILTER_OPTIONS = [
  { value: 'ALL', label: 'Tất cả chức vụ' },
  ...POSITION_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label })),
];

function getVnCurrentYearMonth() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    year: Number(map.year),
    month: Number(map.month),
  };
}

function getInitials(name, fallback = 'NS') {
  if (!name) return fallback;
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[parts.length - 2].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function extractApiError(err, fallback) {
  if (!err?.response) {
    return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.';
  }
  const data = err.response.data;
  if (typeof data === 'string' && data.trim()) return data;
  if (data?.message) return data.message;
  if (data?.errors && typeof data.errors === 'object') {
    const firstKey = Object.keys(data.errors)[0];
    const msgs = firstKey ? data.errors[firstKey] : null;
    if (Array.isArray(msgs) && msgs.length > 0) return msgs[0];
  }
  if (err.response.status === 403) {
    return 'Bạn không có quyền truy cập dữ liệu chấm công.';
  }
  return fallback;
}

export default function TeacherAttendances() {
  const [currentUser] = useState(() => getStoredUser());
  const isSuperAdmin = currentUser?.role === 'SuperAdmin';

  const vnNow = useMemo(() => getVnCurrentYearMonth(), []);
  const [selectedYear, setSelectedYear] = useState(vnNow.year);
  const [selectedMonth, setSelectedMonth] = useState(vnNow.month);
  const [selectedPosition, setSelectedPosition] = useState('ALL');
  const [selectedBranchId, setSelectedBranchId] = useState('');

  const [branches, setBranches] = useState([]);

  // Dữ liệu bảng Giáo viên (theo buổi dạy)
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Dữ liệu bảng Nhân sự & Admin chi nhánh (theo ngày công)
  const [staffRows, setStaffRows] = useState([]);
  const [staffLoading, setStaffLoading] = useState(true);
  const [staffError, setStaffError] = useState('');
  const [staffReloadKey, setStaffReloadKey] = useState(0);

  // Modal lịch chấm công nhân sự
  const [selectedStaff, setSelectedStaff] = useState(null);

  // Modal chi tiết chấm công tháng của 1 giáo viên
  const [selectedTeacherRow, setSelectedTeacherRow] = useState(null);
  const [teacherDetail, setTeacherDetail] = useState(null);
  const [teacherDetailLoading, setTeacherDetailLoading] = useState(false);
  const [teacherDetailError, setTeacherDetailError] = useState('');

  // Trạng thái xuất PDF
  const [exportingBranchPdf, setExportingBranchPdf] = useState(false);
  const [exportingTeacherPdf, setExportingTeacherPdf] = useState(false);
  const [teacherPdfError, setTeacherPdfError] = useState('');

  // Toast thông báo
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showTeacherSection = selectedPosition === 'ALL' || selectedPosition === 'Teacher';
  const showStaffSection = selectedPosition !== 'Teacher';

  const yearOptions = useMemo(() => {
    const startYear = Math.min(2024, vnNow.year - 2);
    const list = [];
    for (let y = vnNow.year + 1; y >= startYear; y -= 1) {
      list.push({ value: String(y), label: `Năm ${y}` });
    }
    return list;
  }, [vnNow.year]);

  const monthOptions = useMemo(
    () =>
      Array.from({ length: 12 }, (_, idx) => {
        const m = idx + 1;
        return { value: String(m), label: `Tháng ${m}` };
      }),
    []
  );

  // Tải danh sách chi nhánh cho SuperAdmin
  useEffect(() => {
    if (!isSuperAdmin) return undefined;
    let ignore = false;
    const fetchBranches = async () => {
      try {
        const res = await axiosClient.get('/Branches');
        if (!ignore) {
          setBranches(Array.isArray(res.data) ? res.data : []);
        }
      } catch {
        // Không chặn trang nếu danh mục chi nhánh lỗi
      }
    };
    fetchBranches();
    return () => {
      ignore = true;
    };
  }, [isSuperAdmin]);

  // 1. Tải bảng tổng hợp chấm công giáo viên theo buổi dạy
  useEffect(() => {
    if (!showTeacherSection) return undefined;
    let ignore = false;
    const fetchSummary = async () => {
      setLoading(true);
      setError('');
      try {
        const params = { year: selectedYear, month: selectedMonth };
        if (isSuperAdmin && selectedBranchId) {
          params.branchId = Number(selectedBranchId);
        }
        const res = await axiosClient.get('/teacher-attendances/summary', { params });
        if (!ignore) {
          setRows(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        if (!ignore) {
          setRows([]);
          setError(extractApiError(err, 'Không thể tải bảng tổng hợp chấm công giáo viên.'));
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };
    fetchSummary();
    return () => {
      ignore = true;
    };
  }, [showTeacherSection, selectedYear, selectedMonth, isSuperAdmin, selectedBranchId, reloadKey]);

  const handleOpenTeacherDetail = (row) => {
    setSelectedTeacherRow(row);
    setTeacherDetail(null);
    setTeacherDetailError('');
    setTeacherPdfError('');
    setTeacherDetailLoading(true);
  };

  const handleCloseTeacherDetail = () => {
    setSelectedTeacherRow(null);
    setTeacherDetail(null);
    setTeacherDetailError('');
    setTeacherPdfError('');
    setTeacherDetailLoading(false);
  };

  // 1b. Tải chi tiết các buổi dạy trong tháng của 1 giáo viên khi bấm vào dòng
  useEffect(() => {
    if (!selectedTeacherRow) return undefined;
    let ignore = false;
    const fetchTeacherDetail = async () => {
      try {
        const res = await axiosClient.get(
          `/teacher-attendances/teacher/${selectedTeacherRow.teacherId}`,
          { params: { year: selectedYear, month: selectedMonth } }
        );
        if (!ignore) {
          setTeacherDetail(res.data || null);
        }
      } catch (err) {
        if (!ignore) {
          setTeacherDetail(null);
          setTeacherDetailError(
            extractApiError(err, 'Không thể tải chi tiết buổi dạy của giáo viên.')
          );
        }
      } finally {
        if (!ignore) {
          setTeacherDetailLoading(false);
        }
      }
    };
    fetchTeacherDetail();
    return () => {
      ignore = true;
    };
  }, [selectedTeacherRow, selectedYear, selectedMonth]);

  // 2. Tải bảng tổng hợp chấm ngày công nhân sự & Admin chi nhánh
  useEffect(() => {
    if (!showStaffSection) return undefined;
    let ignore = false;
    const fetchStaffSummary = async () => {
      setStaffLoading(true);
      setStaffError('');
      try {
        const params = {
          year: selectedYear,
          month: selectedMonth,
        };
        if (selectedPosition !== 'ALL') {
          params.position = selectedPosition;
        }
        if (isSuperAdmin && selectedBranchId) {
          params.branchId = Number(selectedBranchId);
        }

        const res = await axiosClient.get('/staff-daily-attendances/summary', { params });
        if (!ignore) {
          setStaffRows(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        if (!ignore) {
          setStaffRows([]);
          setStaffError(
            extractApiError(err, 'Không thể tải bảng tổng hợp chấm ngày công nhân sự.')
          );
        }
      } finally {
        if (!ignore) {
          setStaffLoading(false);
        }
      }
    };
    fetchStaffSummary();
    return () => {
      ignore = true;
    };
  }, [
    showStaffSection,
    selectedYear,
    selectedMonth,
    selectedPosition,
    isSuperAdmin,
    selectedBranchId,
    staffReloadKey,
  ]);

  const branchOptions = useMemo(() => {
    return [
      { value: '', label: '-- Tất cả cơ sở --' },
      ...branches
        .slice()
        .sort((a, b) => (a.branchName || '').localeCompare(b.branchName || '', 'vi'))
        .map((b) => ({ value: String(b.id), label: b.branchName })),
    ];
  }, [branches]);

  const selectedBranchObj = useMemo(
    () => branches.find((b) => String(b.id) === String(selectedBranchId)) || null,
    [branches, selectedBranchId]
  );

  const handleExportBranchPdf = async () => {
    if (exportingBranchPdf) return;
    setExportingBranchPdf(true);
    try {
      const params = {
        year: selectedYear,
        month: selectedMonth,
      };
      if (isSuperAdmin && selectedBranchId) {
        params.branchId = Number(selectedBranchId);
      }
      if (selectedPosition && selectedPosition !== 'ALL') {
        params.position = selectedPosition;
      }

      await downloadPdfFromApi('/attendance-export/branch/pdf', {
        params,
        fallbackFilename: buildAttendancePdfFallbackName(
          selectedYear,
          selectedMonth,
          selectedBranchObj?.branchName || 'ChiNhanh'
        ),
        fallbackError: 'Không thể xuất file PDF chấm công chi nhánh.',
      });
      showToast('Đã xuất file PDF chấm công.', 'success');
    } catch (err) {
      showToast(err?.message || 'Không thể xuất file PDF chấm công chi nhánh.', 'error');
    } finally {
      setExportingBranchPdf(false);
    }
  };

  const handleExportTeacherPdf = async () => {
    if (!selectedTeacherRow?.teacherId || exportingTeacherPdf) return;
    setExportingTeacherPdf(true);
    setTeacherPdfError('');
    try {
      await downloadPdfFromApi(`/attendance-export/user/${selectedTeacherRow.teacherId}/pdf`, {
        params: {
          year: selectedYear,
          month: selectedMonth,
        },
        fallbackFilename: buildAttendancePdfFallbackName(
          selectedYear,
          selectedMonth,
          selectedTeacherRow.teacherName || 'GiaoVien'
        ),
        fallbackError: 'Không thể xuất file PDF chấm công giáo viên.',
      });
      showToast('Đã xuất file PDF chấm công giáo viên.', 'success');
    } catch (err) {
      setTeacherPdfError(err?.message || 'Không thể xuất file PDF chấm công giáo viên.');
    } finally {
      setExportingTeacherPdf(false);
    }
  };

  const filteredTeacherRows = useMemo(() => {
    if (!isSuperAdmin || !selectedBranchId) return rows;
    return rows.filter((r) => {
      if (r.branchId != null) return String(r.branchId) === String(selectedBranchId);
      return selectedBranchObj ? r.branchName === selectedBranchObj.branchName : true;
    });
  }, [rows, isSuperAdmin, selectedBranchId, selectedBranchObj]);

  const teacherTotals = useMemo(() => {
    return filteredTeacherRows.reduce(
      (acc, r) => {
        const mainSessions = r.mainSessions ?? r.taughtMain ?? 0;
        const assistantSessions = r.assistantSessions ?? 0;
        const substituteSessions = r.substituteSessions ?? r.taughtSubstitute ?? 0;
        const totalPresent =
          r.totalPresent ?? mainSessions + assistantSessions + substituteSessions;
        return {
          teachers: acc.teachers + 1,
          mainSessions: acc.mainSessions + mainSessions,
          assistantSessions: acc.assistantSessions + assistantSessions,
          substituteSessions: acc.substituteSessions + substituteSessions,
          totalPresent: acc.totalPresent + totalPresent,
          absent: acc.absent + (r.absent || 0),
          unmarked: acc.unmarked + (r.unmarked || 0),
          totalScheduled: acc.totalScheduled + (r.totalScheduled || 0),
        };
      },
      {
        teachers: 0,
        mainSessions: 0,
        assistantSessions: 0,
        substituteSessions: 0,
        totalPresent: 0,
        absent: 0,
        unmarked: 0,
        totalScheduled: 0,
      }
    );
  }, [filteredTeacherRows]);

  const staffTotals = useMemo(() => {
    return staffRows.reduce(
      (acc, r) => ({
        count: acc.count + 1,
        presentDays: acc.presentDays + (r.presentDays || 0),
        excusedAbsentDays: acc.excusedAbsentDays + (r.excusedAbsentDays || 0),
        unexcusedAbsentDays: acc.unexcusedAbsentDays + (r.unexcusedAbsentDays || 0),
      }),
      {
        count: 0,
        presentDays: 0,
        excusedAbsentDays: 0,
        unexcusedAbsentDays: 0,
      }
    );
  }, [staffRows]);

  return (
    <div className="space-y-6 max-w-full">
      {/* Toast thông báo */}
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

      <PageHeader
        eyebrow="Quản lý nhân sự & đào tạo"
        title="Chấm Công"
        description="Tổng hợp buổi dạy của giáo viên và chấm ngày công theo tháng cho nhân sự, quản lý chi nhánh."
        actions={
          <PrimaryButton
            type="button"
            onClick={handleExportBranchPdf}
            disabled={exportingBranchPdf}
            className="w-full sm:w-auto"
          >
            {exportingBranchPdf ? (
              <>
                <span className="w-4 h-4 border-2 border-teal border-t-transparent rounded-full animate-spin" />
                <span>Đang xuất PDF...</span>
              </>
            ) : (
              <>
                <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span>Xuất PDF</span>
              </>
            )}
          </PrimaryButton>
        }
      />

      {/* Bộ lọc tháng, năm, chức vụ & chi nhánh */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className={isSuperAdmin ? 'lg:col-span-2' : 'lg:col-span-4'}>
            <label
              htmlFor="ta-filter-month"
              className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
            >
              Tháng
            </label>
            <CustomSelect
              id="ta-filter-month"
              value={String(selectedMonth)}
              onChange={(v) => setSelectedMonth(Number(v))}
              className="min-h-[44px]"
              options={monthOptions}
            />
          </div>

          <div className={isSuperAdmin ? 'lg:col-span-2' : 'lg:col-span-4'}>
            <label
              htmlFor="ta-filter-year"
              className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
            >
              Năm
            </label>
            <CustomSelect
              id="ta-filter-year"
              value={String(selectedYear)}
              onChange={(v) => setSelectedYear(Number(v))}
              className="min-h-[44px]"
              options={yearOptions}
            />
          </div>

          <div className={isSuperAdmin ? 'lg:col-span-4' : 'lg:col-span-4'}>
            <label
              htmlFor="ta-filter-position"
              className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
            >
              Chức vụ
            </label>
            <CustomSelect
              id="ta-filter-position"
              value={selectedPosition}
              onChange={(v) => setSelectedPosition(v)}
              className="min-h-[44px]"
              options={POSITION_FILTER_OPTIONS}
            />
          </div>

          {isSuperAdmin && (
            <div className="lg:col-span-4">
              <label
                htmlFor="ta-filter-branch"
                className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
              >
                Cơ sở
              </label>
              <CustomSelect
                id="ta-filter-branch"
                value={selectedBranchId}
                onChange={(v) => setSelectedBranchId(v)}
                className="min-h-[44px]"
                options={branchOptions}
              />
            </div>
          )}
        </div>
      </Card>

      {/* ============================================================
          PHẦN 1: CHẤM CÔNG GIÁO VIÊN (THEO BUỔI DẠY)
          ============================================================ */}
      {showTeacherSection && (
        <section className="space-y-4">
          {selectedPosition === 'ALL' && (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-base font-bold text-ink flex items-center gap-2">
                  <TeacherAttendanceIcon className="h-5 w-5 text-teal shrink-0" />
                  <span>Giáo viên — Chấm công theo buổi dạy</span>
                </h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Tổng hợp buổi dạy chính, phụ giảng và hỗ trợ đột xuất từ điểm danh giáo viên. Bấm vào từng giáo viên để xem chi tiết buổi trong tháng.
                </p>
              </div>
            </div>
          )}

          {/* Lỗi & nút tải lại */}
          {error && (
            <div className="rounded-card border border-rose-200 bg-rose-50 p-4 text-rose-800 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <span className="inline-flex items-center gap-2">
                <AlertTriangleIcon className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </span>
              <SecondaryButton
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="min-h-[44px] !text-xs shrink-0"
              >
                Thử lại
              </SecondaryButton>
            </div>
          )}

          {/* Đang tải */}
          {loading && (
            <Card className="p-4 space-y-2">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="animate-pulse bg-surface-subtle rounded-lg h-12 w-full"
                />
              ))}
            </Card>
          )}

          {/* Trạng thái rỗng */}
          {!loading && !error && filteredTeacherRows.length === 0 && (
            <Card className="px-6 py-10 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gold-soft text-teal">
                <TimeclockIcon className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-ink">
                Chưa có buổi học nào trong tháng này.
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
                Không có dữ liệu lịch dạy hoặc chấm công giáo viên cho tháng {selectedMonth}/
                {selectedYear}
                {isSuperAdmin && selectedBranchObj ? ` tại ${selectedBranchObj.branchName}` : ''}.
              </p>
            </Card>
          )}

          {/* Dữ liệu tổng hợp giáo viên */}
          {!loading && !error && filteredTeacherRows.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 font-medium text-ink">
                  Giáo viên: <strong className="tabular-nums">{teacherTotals.teachers}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
                  Dạy chính: <strong className="tabular-nums">{teacherTotals.mainSessions}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 font-medium text-blue-700">
                  Phụ giảng: <strong className="tabular-nums">{teacherTotals.assistantSessions}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-medium text-amber-800">
                  Hỗ trợ / Dạy thay:{' '}
                  <strong className="tabular-nums">{teacherTotals.substituteSessions}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-teal/30 bg-gold-soft px-3 py-1 font-semibold text-teal">
                  Tổng công: <strong className="tabular-nums">{teacherTotals.totalPresent}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 font-medium text-rose-700">
                  Vắng: <strong className="tabular-nums">{teacherTotals.absent}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 font-medium text-slate-600">
                  Chưa chấm: <strong className="tabular-nums">{teacherTotals.unmarked}</strong>
                </span>
              </div>

              {/* Bảng Desktop (>= md) */}
              <Card className="hidden md:block overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-line bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        <th className="py-3.5 px-4">Giáo viên</th>
                        <th className="py-3.5 px-4">Cơ sở</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Dạy chính</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Phụ giảng</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Hỗ trợ / Dạy thay</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Tổng công</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Vắng</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap">Chưa chấm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60 text-sm">
                      {filteredTeacherRows.map((row) => {
                        const mainSessions = row.mainSessions ?? row.taughtMain ?? 0;
                        const assistantSessions = row.assistantSessions ?? 0;
                        const substituteSessions =
                          row.substituteSessions ?? row.taughtSubstitute ?? 0;
                        const totalPresent =
                          row.totalPresent ??
                          mainSessions + assistantSessions + substituteSessions;

                        return (
                          <tr
                            key={row.teacherId}
                            tabIndex={0}
                            onClick={() => handleOpenTeacherDetail(row)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleOpenTeacherDetail(row);
                              }
                            }}
                            title="Bấm để xem chi tiết các buổi dạy trong tháng"
                            className="hover:bg-mint-canvas/70 focus-visible:bg-mint-canvas/80 focus-visible:outline-none transition-colors cursor-pointer"
                          >
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold-soft border border-gold/40 text-xs font-bold text-teal">
                                  {getInitials(row.teacherName, 'GV')}
                                </div>
                                <span className="font-semibold text-ink truncate">
                                  {row.teacherName}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-ink-secondary">
                              {row.branchName || '—'}
                            </td>
                            <td className="py-3.5 px-3 text-center tabular-nums">
                              <Badge variant="emerald">{mainSessions}</Badge>
                            </td>
                            <td className="py-3.5 px-3 text-center tabular-nums">
                              <Badge variant={assistantSessions > 0 ? 'blue' : 'neutral'}>
                                {assistantSessions}
                              </Badge>
                            </td>
                            <td className="py-3.5 px-3 text-center tabular-nums">
                              <Badge variant={substituteSessions > 0 ? 'amber' : 'neutral'}>
                                {substituteSessions}
                              </Badge>
                            </td>
                            <td className="py-3.5 px-3 text-center font-bold text-teal tabular-nums">
                              <Badge variant="teal">{totalPresent}</Badge>
                            </td>
                            <td className="py-3.5 px-3 text-center tabular-nums">
                              <Badge variant={(row.absent ?? 0) > 0 ? 'rose' : 'neutral'}>
                                {row.absent ?? 0}
                              </Badge>
                            </td>
                            <td className="py-3.5 px-4 text-center tabular-nums">
                              <Badge variant={(row.unmarked ?? 0) > 0 ? 'gold' : 'neutral'}>
                                {row.unmarked ?? 0}
                              </Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Danh sách thẻ Mobile (< md) */}
              <div className="md:hidden space-y-3">
                {filteredTeacherRows.map((row) => {
                  const mainSessions = row.mainSessions ?? row.taughtMain ?? 0;
                  const assistantSessions = row.assistantSessions ?? 0;
                  const substituteSessions =
                    row.substituteSessions ?? row.taughtSubstitute ?? 0;
                  const totalPresent =
                    row.totalPresent ??
                    mainSessions + assistantSessions + substituteSessions;

                  return (
                    <Card
                      key={row.teacherId}
                      interactive
                      onClick={() => handleOpenTeacherDetail(row)}
                      className="p-4 space-y-3 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-soft border border-gold/40 text-xs font-bold text-teal">
                            {getInitials(row.teacherName, 'GV')}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-ink truncate">
                              {row.teacherName}
                            </p>
                            <p className="flex items-center gap-1 text-xs text-ink-secondary truncate">
                              <BranchBuildingIcon className="h-3.5 w-3.5 shrink-0 text-teal" />
                              <span className="truncate">{row.branchName || '—'}</span>
                            </p>
                          </div>
                        </div>
                        <Badge variant="teal" className="shrink-0 tabular-nums">
                          Công: {totalPresent}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-line/60 text-xs">
                        <div className="flex items-center justify-between rounded-xl bg-emerald-50/70 px-3 py-2 border border-emerald-200/70">
                          <span className="text-emerald-800 font-medium">Dạy chính</span>
                          <strong className="text-emerald-700 tabular-nums">{mainSessions}</strong>
                        </div>
                        <div className="flex items-center justify-between rounded-xl bg-blue-50/70 px-3 py-2 border border-blue-200/70">
                          <span className="text-blue-800 font-medium">Phụ giảng</span>
                          <strong className="text-blue-700 tabular-nums">{assistantSessions}</strong>
                        </div>
                        <div className="flex items-center justify-between rounded-xl bg-amber-50/70 px-3 py-2 border border-amber-200/70">
                          <span className="text-amber-900 font-medium">Hỗ trợ / Thay</span>
                          <strong className="text-amber-800 tabular-nums">{substituteSessions}</strong>
                        </div>
                        <div className="flex items-center justify-between rounded-xl bg-rose-50/70 px-3 py-2 border border-rose-200/70">
                          <span className="text-rose-800 font-medium">Vắng</span>
                          <strong className="text-rose-700 tabular-nums">{row.absent ?? 0}</strong>
                        </div>
                        <div className="col-span-2 flex items-center justify-between rounded-xl bg-surface-subtle px-3 py-2 border border-line">
                          <span className="text-ink-secondary font-medium">Chưa chấm</span>
                          <strong className="text-ink tabular-nums">{row.unmarked ?? 0}</strong>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* ============================================================
          PHẦN 2: CHẤM NGÀY CÔNG NHÂN SỰ & ADMIN CHI NHÁNH
          ============================================================ */}
      {showStaffSection && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base font-bold text-ink flex items-center gap-2">
                <StaffUsersIcon className="h-5 w-5 text-teal shrink-0" />
                <span>
                  {selectedPosition === 'ALL'
                    ? 'Nhân sự & Admin chi nhánh — Chấm công theo ngày'
                    : `${getPositionMeta(selectedPosition).label} — Chấm công theo ngày`}
                </span>
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Bấm vào từng nhân sự để mở lịch tháng và chấm ngày công, nghỉ có phép, nghỉ không phép.
              </p>
            </div>
          </div>

          {/* Lỗi & nút thử lại */}
          {staffError && (
            <div className="rounded-card border border-rose-200 bg-rose-50 p-4 text-rose-800 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <span className="inline-flex items-center gap-2">
                <AlertTriangleIcon className="h-4 w-4 shrink-0" />
                <span>{staffError}</span>
              </span>
              <SecondaryButton
                type="button"
                onClick={() => setStaffReloadKey((k) => k + 1)}
                className="min-h-[44px] !text-xs shrink-0"
              >
                Thử lại
              </SecondaryButton>
            </div>
          )}

          {/* Đang tải */}
          {staffLoading && (
            <Card className="p-4 space-y-2">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="animate-pulse bg-surface-subtle rounded-lg h-12 w-full"
                />
              ))}
            </Card>
          )}

          {/* Trạng thái rỗng */}
          {!staffLoading && !staffError && staffRows.length === 0 && (
            <Card className="px-6 py-10 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gold-soft text-teal">
                <StaffUsersIcon className="h-6 w-6" />
              </div>
              <h3 className="text-base font-bold text-ink">
                Không có nhân sự phù hợp với bộ lọc.
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
                Chưa có nhân sự thuộc chức vụ đã chọn
                {isSuperAdmin && selectedBranchObj ? ` tại ${selectedBranchObj.branchName}` : ''}.
              </p>
            </Card>
          )}

          {/* Dữ liệu tổng hợp ngày công nhân sự */}
          {!staffLoading && !staffError && staffRows.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 font-medium text-ink">
                  Nhân sự: <strong className="tabular-nums">{staffTotals.count}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
                  Ngày công: <strong className="tabular-nums">{staffTotals.presentDays}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-medium text-amber-800">
                  Nghỉ có phép:{' '}
                  <strong className="tabular-nums">{staffTotals.excusedAbsentDays}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 font-medium text-rose-700">
                  Nghỉ không phép:{' '}
                  <strong className="tabular-nums">{staffTotals.unexcusedAbsentDays}</strong>
                </span>
              </div>

              {/* Bảng Desktop (>= md) */}
              <Card className="hidden md:block overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-line bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        <th className="py-3.5 px-4">Họ tên</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">Chức vụ</th>
                        <th className="py-3.5 px-4">Chi nhánh</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Ngày công</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Nghỉ có phép</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap">Nghỉ không phép</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60 text-sm">
                      {staffRows.map((row) => {
                        const posMeta = getPositionMeta(row.position);
                        const isSelf = Number(row.userId) === Number(currentUser?.id);
                        return (
                          <tr
                            key={row.userId}
                            tabIndex={0}
                            onClick={() => setSelectedStaff(row)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedStaff(row);
                              }
                            }}
                            className="hover:bg-mint-canvas/70 focus-visible:bg-mint-canvas/80 focus-visible:outline-none transition-colors cursor-pointer"
                            title="Bấm để mở lịch chấm công tháng"
                          >
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold-soft border border-gold/40 text-xs font-bold text-teal">
                                  {getInitials(row.fullName, 'NS')}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-ink truncate">
                                      {row.fullName}
                                    </span>
                                    {isSelf && (
                                      <span className="rounded-full bg-gold-soft border border-gold/40 px-1.5 py-0.5 text-[10px] font-bold text-teal">
                                        Bạn
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs font-mono text-ink-muted tabular-nums">
                                    {row.phoneNumber || '—'}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <Badge variant={posMeta.badgeVariant}>{posMeta.label}</Badge>
                            </td>
                            <td className="py-3.5 px-4 text-ink-secondary">
                              {row.branchName || '—'}
                            </td>
                            <td className="py-3.5 px-3 text-center tabular-nums">
                              <Badge variant="emerald">{row.presentDays ?? 0}</Badge>
                            </td>
                            <td className="py-3.5 px-3 text-center tabular-nums">
                              <Badge
                                variant={(row.excusedAbsentDays ?? 0) > 0 ? 'amber' : 'neutral'}
                              >
                                {row.excusedAbsentDays ?? 0}
                              </Badge>
                            </td>
                            <td className="py-3.5 px-4 text-center tabular-nums">
                              <Badge
                                variant={(row.unexcusedAbsentDays ?? 0) > 0 ? 'rose' : 'neutral'}
                              >
                                {row.unexcusedAbsentDays ?? 0}
                              </Badge>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Danh sách thẻ Mobile (< md) */}
              <div className="md:hidden space-y-3">
                {staffRows.map((row) => {
                  const posMeta = getPositionMeta(row.position);
                  const isSelf = Number(row.userId) === Number(currentUser?.id);
                  return (
                    <Card
                      key={row.userId}
                      interactive
                      onClick={() => setSelectedStaff(row)}
                      className="p-4 space-y-3 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-soft border border-gold/40 text-xs font-bold text-teal">
                            {getInitials(row.fullName, 'NS')}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-sm font-bold text-ink truncate">{row.fullName}</p>
                              {isSelf && (
                                <span className="rounded-full bg-gold-soft border border-gold/40 px-1.5 py-0.5 text-[10px] font-bold text-teal">
                                  Bạn
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-mono text-ink-muted tabular-nums">
                              {row.phoneNumber || '—'}
                            </p>
                          </div>
                        </div>
                        <Badge variant={posMeta.badgeVariant} className="shrink-0">
                          {posMeta.label}
                        </Badge>
                      </div>

                      <p className="flex items-center gap-1 text-xs text-ink-secondary">
                        <BranchBuildingIcon className="h-3.5 w-3.5 shrink-0 text-teal" />
                        <span>{row.branchName || '—'}</span>
                      </p>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-line/60 text-xs text-center">
                        <div className="rounded-xl bg-emerald-50/70 px-2 py-2 border border-emerald-200/70">
                          <p className="text-[10px] text-emerald-800 font-medium">Ngày công</p>
                          <strong className="text-sm text-emerald-700 tabular-nums">
                            {row.presentDays ?? 0}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-amber-50/70 px-2 py-2 border border-amber-200/70">
                          <p className="text-[10px] text-amber-900 font-medium">Có phép</p>
                          <strong className="text-sm text-amber-800 tabular-nums">
                            {row.excusedAbsentDays ?? 0}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-rose-50/70 px-2 py-2 border border-rose-200/70">
                          <p className="text-[10px] text-rose-800 font-medium">Không phép</p>
                          <strong className="text-sm text-rose-700 tabular-nums">
                            {row.unexcusedAbsentDays ?? 0}
                          </strong>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* Modal Chi tiết buổi dạy trong tháng của 1 giáo viên */}
      {selectedTeacherRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="teacher-attendance-detail-title"
        >
          <div
            className="fixed inset-0 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
            onClick={handleCloseTeacherDetail}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl rounded-card-lg border border-line/60 bg-surface shadow-modal modal-panel flex flex-col max-h-[88vh] overflow-hidden">
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4 bg-surface-subtle">
              <div className="min-w-0">
                <h3
                  id="teacher-attendance-detail-title"
                  className="text-base md:text-lg font-bold text-ink truncate"
                >
                  Chi tiết chấm công — {selectedTeacherRow.teacherName}
                </h3>
                <p className="flex items-center gap-1.5 text-xs text-ink-secondary mt-0.5 flex-wrap">
                  <span>Tháng {selectedMonth}/{selectedYear}</span>
                  {selectedTeacherRow.branchName && (
                    <span className="inline-flex items-center gap-1">
                      <span>•</span>
                      <BranchBuildingIcon className="h-3.5 w-3.5 shrink-0 text-teal" />
                      <span>{selectedTeacherRow.branchName}</span>
                    </span>
                  )}
                </p>
              </div>
              <IconButton
                variant="neutral"
                onClick={handleCloseTeacherDetail}
                title="Đóng"
                className="!h-8 !w-8 shrink-0"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </IconButton>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {teacherDetailLoading ? (
                <div className="py-10 text-center text-xs text-ink-secondary flex flex-col items-center gap-2">
                  <span className="w-6 h-6 border-2 border-teal border-t-transparent rounded-full animate-spin" />
                  <span>Đang tải chi tiết buổi dạy...</span>
                </div>
              ) : teacherDetailError ? (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-700">
                  <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{teacherDetailError}</span>
                </div>
              ) : teacherDetail ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs text-center">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-2.5 py-2">
                      <p className="text-[10px] font-medium text-emerald-800">Dạy chính</p>
                      <strong className="text-sm text-emerald-700 tabular-nums">
                        {teacherDetail.mainSessions ?? 0}
                      </strong>
                    </div>
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-2.5 py-2">
                      <p className="text-[10px] font-medium text-blue-800">Phụ giảng</p>
                      <strong className="text-sm text-blue-700 tabular-nums">
                        {teacherDetail.assistantSessions ?? 0}
                      </strong>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-2.5 py-2">
                      <p className="text-[10px] font-medium text-amber-900">Hỗ trợ / Thay</p>
                      <strong className="text-sm text-amber-800 tabular-nums">
                        {teacherDetail.substituteSessions ?? 0}
                      </strong>
                    </div>
                    <div className="rounded-xl border border-teal/30 bg-gold-soft px-2.5 py-2">
                      <p className="text-[10px] font-semibold text-teal">Tổng công</p>
                      <strong className="text-sm text-teal tabular-nums">
                        {teacherDetail.totalPresent ?? 0}
                      </strong>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-2.5 py-2 col-span-2 sm:col-span-1">
                      <p className="text-[10px] font-medium text-rose-800">Vắng</p>
                      <strong className="text-sm text-rose-700 tabular-nums">
                        {teacherDetail.absent ?? 0}
                      </strong>
                    </div>
                  </div>

                  {!teacherDetail.sessions || teacherDetail.sessions.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-line bg-surface-subtle p-8 text-center text-xs text-ink-muted">
                      Không có buổi dạy chi tiết nào trong tháng này.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {teacherDetail.sessions.map((s) => {
                        const roleMeta = SESSION_ROLE_META[s.roleInSession] || {
                          label: s.roleInSession,
                          variant: 'neutral',
                        };
                        return (
                          <div
                            key={`${s.scheduleId}-${s.roleInSession}`}
                            className="rounded-2xl border border-line/80 bg-surface p-3.5 space-y-1.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-teal">{s.className}</span>
                                <Badge
                                  variant={roleMeta.variant}
                                  className="normal-case tracking-normal text-[10px]"
                                >
                                  {roleMeta.label}
                                </Badge>
                              </div>
                              <Badge
                                variant={
                                  s.status === 'Present'
                                    ? 'emerald'
                                    : s.status === 'Absent'
                                      ? 'rose'
                                      : 'neutral'
                                }
                                className="normal-case tracking-normal text-[11px]"
                              >
                                {s.status === 'Present' ? (
                                  <>
                                    <CheckIcon className="h-3 w-3 shrink-0" />
                                    <span>Có mặt</span>
                                  </>
                                ) : s.status === 'Absent' ? (
                                  <>
                                    <CloseIcon className="h-3 w-3 shrink-0" />
                                    <span>Vắng</span>
                                  </>
                                ) : (
                                  'Chưa chấm'
                                )}
                              </Badge>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-ink-secondary">
                              <span className="inline-flex items-center gap-1">
                                <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-teal" />
                                <span>{formatDate(s.scheduleDate)}</span>
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <TimeclockIcon className="h-3.5 w-3.5 shrink-0 text-teal" />
                                <span>{formatTimeShort(s.startTime)} – {formatTimeShort(s.endTime)}</span>
                              </span>
                              {s.room && (
                                <span className="inline-flex items-center gap-1">
                                  <DoorIcon className="h-3.5 w-3.5 shrink-0 text-teal" />
                                  <span>{s.room}</span>
                                </span>
                              )}
                            </div>

                            {s.note && (
                              <p className="flex items-start gap-1.5 rounded-xl bg-surface-subtle border border-line/60 px-2.5 py-1.5 text-ink-secondary">
                                <MessagesIcon className="h-3.5 w-3.5 shrink-0 mt-0.5 text-ink-muted" />
                                <span>{s.note}</span>
                              </p>
                            )}

                            {s.markedByName && (
                              <p className="text-[11px] text-ink-muted">
                                Chấm bởi <strong className="text-ink-secondary">{s.markedByName}</strong>
                                {s.markedAt ? ` lúc ${formatDateTime(s.markedAt)}` : ''}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : null}
            </div>

            {teacherPdfError && (
              <div className="mx-5 mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2">
                <XCircleIcon className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{teacherPdfError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line px-5 py-3 bg-surface-subtle">
              <SecondaryButton
                type="button"
                onClick={handleCloseTeacherDetail}
                disabled={exportingTeacherPdf}
                className="!px-4 !py-2 !text-xs"
              >
                Đóng
              </SecondaryButton>
              <PrimaryButton
                type="button"
                onClick={handleExportTeacherPdf}
                disabled={exportingTeacherPdf || teacherDetailLoading}
                className="!px-4 !py-2 !text-xs"
              >
                {exportingTeacherPdf ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-teal border-t-transparent rounded-full animate-spin" />
                    <span>Đang xuất PDF...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    <span>Xuất PDF</span>
                  </>
                )}
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}

      {/* Modal Lịch tháng chấm công nhân sự */}
      {selectedStaff && (
        <StaffDailyAttendanceModal
          key={`${selectedStaff.userId}-${selectedYear}-${selectedMonth}`}
          staff={selectedStaff}
          year={selectedYear}
          month={selectedMonth}
          onClose={() => setSelectedStaff(null)}
          onSaved={(msg) => {
            setSelectedStaff(null);
            showToast(msg, 'success');
            setStaffReloadKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}
