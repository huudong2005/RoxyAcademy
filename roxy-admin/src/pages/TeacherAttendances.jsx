import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import axiosClient from '../api/axiosClient';
import { getStoredUser } from '../utils/authStorage';
import { POSITION_OPTIONS, getPositionMeta } from '../utils/personnelPositions';
import StaffDailyAttendanceModal from '../components/StaffDailyAttendanceModal';
import {
  PageHeader,
  Card,
  SecondaryButton,
  CustomSelect,
  Badge,
} from '../components/ui';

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

  // 1. Tải bảng tổng hợp chấm công giáo viên theo buổi dạy (giữ nguyên endpoint cũ)
  useEffect(() => {
    if (!showTeacherSection) return undefined;
    let ignore = false;
    const fetchSummary = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await axiosClient.get('/teacher-attendances/summary', {
          params: { year: selectedYear, month: selectedMonth },
        });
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
  }, [showTeacherSection, selectedYear, selectedMonth, reloadKey]);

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

  const filteredTeacherRows = useMemo(() => {
    if (!isSuperAdmin || !selectedBranchId) return rows;
    return rows.filter((r) => {
      if (r.branchId != null) return String(r.branchId) === String(selectedBranchId);
      return selectedBranchObj ? r.branchName === selectedBranchObj.branchName : true;
    });
  }, [rows, isSuperAdmin, selectedBranchId, selectedBranchObj]);

  const teacherTotals = useMemo(() => {
    return filteredTeacherRows.reduce(
      (acc, r) => ({
        teachers: acc.teachers + 1,
        taughtMain: acc.taughtMain + (r.taughtMain || 0),
        taughtSubstitute: acc.taughtSubstitute + (r.taughtSubstitute || 0),
        absent: acc.absent + (r.absent || 0),
        unmarked: acc.unmarked + (r.unmarked || 0),
        totalScheduled: acc.totalScheduled + (r.totalScheduled || 0),
      }),
      {
        teachers: 0,
        taughtMain: 0,
        taughtSubstitute: 0,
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
          <span>{toast.type === 'error' ? '❌' : '✓'}</span>
          <span>{toast.message}</span>
        </div>
      )}

      <PageHeader
        eyebrow="Quản lý nhân sự & đào tạo"
        title="Chấm Công"
        description="Tổng hợp buổi dạy của giáo viên và chấm ngày công theo tháng cho nhân sự, quản lý chi nhánh."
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
                  <span>👩‍🏫</span>
                  <span>Giáo viên — Chấm công theo buổi dạy</span>
                </h2>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Tổng hợp tự động từ lịch dạy chính, dạy thay và điểm danh giáo viên theo buổi.
                </p>
              </div>
            </div>
          )}

          {/* Lỗi & nút tải lại */}
          {error && (
            <div className="rounded-card border border-rose-200 bg-rose-50 p-4 text-rose-800 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <span>⚠️ {error}</span>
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
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gold-soft text-2xl">
                🕒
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
                  Dạy chính: <strong className="tabular-nums">{teacherTotals.taughtMain}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-medium text-amber-800">
                  Dạy thay: <strong className="tabular-nums">{teacherTotals.taughtSubstitute}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 font-medium text-rose-700">
                  Nghỉ: <strong className="tabular-nums">{teacherTotals.absent}</strong>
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
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Dạy thay</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Nghỉ</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Chưa chấm</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap">Tổng buổi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60 text-sm">
                      {filteredTeacherRows.map((row) => (
                        <tr
                          key={row.teacherId}
                          className="hover:bg-mint-canvas/50 transition-colors"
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
                            <Badge variant="emerald">{row.taughtMain}</Badge>
                          </td>
                          <td className="py-3.5 px-3 text-center tabular-nums">
                            <Badge variant="amber">{row.taughtSubstitute}</Badge>
                          </td>
                          <td className="py-3.5 px-3 text-center tabular-nums">
                            <Badge variant={row.absent > 0 ? 'rose' : 'neutral'}>
                              {row.absent}
                            </Badge>
                          </td>
                          <td className="py-3.5 px-3 text-center tabular-nums">
                            <Badge variant={row.unmarked > 0 ? 'blue' : 'neutral'}>
                              {row.unmarked}
                            </Badge>
                          </td>
                          <td className="py-3.5 px-4 text-center font-bold text-teal tabular-nums">
                            {row.totalScheduled}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Danh sách thẻ Mobile (< md) */}
              <div className="md:hidden space-y-3">
                {filteredTeacherRows.map((row) => (
                  <Card key={row.teacherId} className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-soft border border-gold/40 text-xs font-bold text-teal">
                          {getInitials(row.teacherName, 'GV')}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-ink truncate">
                            {row.teacherName}
                          </p>
                          <p className="text-xs text-ink-secondary truncate">
                            🏢 {row.branchName || '—'}
                          </p>
                        </div>
                      </div>
                      <Badge variant="teal" className="shrink-0 tabular-nums">
                        Tổng: {row.totalScheduled}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-line/60 text-xs">
                      <div className="flex items-center justify-between rounded-xl bg-emerald-50/70 px-3 py-2 border border-emerald-200/70">
                        <span className="text-emerald-800 font-medium">Dạy chính</span>
                        <strong className="text-emerald-700 tabular-nums">{row.taughtMain}</strong>
                      </div>
                      <div className="flex items-center justify-between rounded-xl bg-amber-50/70 px-3 py-2 border border-amber-200/70">
                        <span className="text-amber-900 font-medium">Dạy thay</span>
                        <strong className="text-amber-800 tabular-nums">{row.taughtSubstitute}</strong>
                      </div>
                      <div className="flex items-center justify-between rounded-xl bg-rose-50/70 px-3 py-2 border border-rose-200/70">
                        <span className="text-rose-800 font-medium">Nghỉ</span>
                        <strong className="text-rose-700 tabular-nums">{row.absent}</strong>
                      </div>
                      <div className="flex items-center justify-between rounded-xl bg-surface-subtle px-3 py-2 border border-line">
                        <span className="text-ink-secondary font-medium">Chưa chấm</span>
                        <strong className="text-ink tabular-nums">{row.unmarked}</strong>
                      </div>
                    </div>
                  </Card>
                ))}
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
                <span>👥</span>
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
              <span>⚠️ {staffError}</span>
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
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gold-soft text-2xl">
                👥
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

                      <p className="text-xs text-ink-secondary">
                        🏢 {row.branchName || '—'}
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
