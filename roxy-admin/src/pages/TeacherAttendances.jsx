import { useState, useEffect, useMemo } from 'react';
import axiosClient from '../api/axiosClient';
import { getStoredUser } from '../utils/authStorage';
import {
  PageHeader,
  Card,
  SecondaryButton,
  CustomSelect,
  Badge,
} from '../components/ui';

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

function getInitials(name) {
  if (!name) return 'GV';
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
    return 'Bạn không có quyền truy cập dữ liệu chấm công giáo viên.';
  }
  return fallback;
}

export default function TeacherAttendances() {
  const [currentUser] = useState(() => getStoredUser());
  const isSuperAdmin = currentUser?.role === 'SuperAdmin';

  const vnNow = useMemo(() => getVnCurrentYearMonth(), []);
  const [selectedYear, setSelectedYear] = useState(vnNow.year);
  const [selectedMonth, setSelectedMonth] = useState(vnNow.month);
  const [selectedBranchName, setSelectedBranchName] = useState('');

  const [branches, setBranches] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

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

  // Tải danh sách chi nhánh cho SuperAdmin lọc ở client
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
        // Không chặn trang nếu danh mục chi nhánh lỗi; có thể suy ra từ dữ liệu summary
      }
    };
    fetchBranches();
    return () => {
      ignore = true;
    };
  }, [isSuperAdmin]);

  // Tải bảng tổng hợp chấm công giáo viên theo tháng/năm
  useEffect(() => {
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
  }, [selectedYear, selectedMonth, reloadKey]);

  const branchOptions = useMemo(() => {
    const names = new Set();
    branches.forEach((b) => {
      if (b?.branchName) names.add(b.branchName);
    });
    rows.forEach((r) => {
      if (r?.branchName) names.add(r.branchName);
    });
    return [
      { value: '', label: '-- Tất cả cơ sở --' },
      ...Array.from(names)
        .sort((a, b) => a.localeCompare(b, 'vi'))
        .map((name) => ({ value: name, label: name })),
    ];
  }, [branches, rows]);

  const filteredRows = useMemo(() => {
    if (!isSuperAdmin || !selectedBranchName) return rows;
    return rows.filter((r) => r.branchName === selectedBranchName);
  }, [rows, isSuperAdmin, selectedBranchName]);

  const totals = useMemo(() => {
    return filteredRows.reduce(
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
  }, [filteredRows]);

  return (
    <div className="space-y-5 max-w-full">
      <PageHeader
        eyebrow="Nghiệp vụ đào tạo"
        title="Chấm công giáo viên"
        description="Tổng hợp số buổi dạy chính, dạy thay, nghỉ và chưa chấm công theo tháng."
      />

      {/* Bộ lọc tháng, năm & chi nhánh */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className={isSuperAdmin ? 'lg:col-span-3' : 'lg:col-span-6'}>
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

          <div className={isSuperAdmin ? 'lg:col-span-3' : 'lg:col-span-6'}>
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

          {isSuperAdmin && (
            <div className="sm:col-span-2 lg:col-span-6">
              <label
                htmlFor="ta-filter-branch"
                className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
              >
                Cơ sở
              </label>
              <CustomSelect
                id="ta-filter-branch"
                value={selectedBranchName}
                onChange={(v) => setSelectedBranchName(v)}
                className="min-h-[44px]"
                options={branchOptions}
              />
            </div>
          )}
        </div>
      </Card>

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
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="animate-pulse bg-surface-subtle rounded-lg h-12 w-full"
            />
          ))}
        </Card>
      )}

      {/* Trạng thái rỗng */}
      {!loading && !error && filteredRows.length === 0 && (
        <Card className="px-6 py-12 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gold-soft text-2xl">
            🕒
          </div>
          <h3 className="text-base font-bold text-ink">
            Chưa có buổi học nào trong tháng này.
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
            Không có dữ liệu lịch dạy hoặc chấm công giáo viên cho tháng {selectedMonth}/{selectedYear}
            {isSuperAdmin && selectedBranchName ? ` tại ${selectedBranchName}` : ''}.
          </p>
        </Card>
      )}

      {/* Dữ liệu tổng hợp */}
      {!loading && !error && filteredRows.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 font-medium text-ink">
              Giáo viên: <strong className="tabular-nums">{totals.teachers}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
              Dạy chính: <strong className="tabular-nums">{totals.taughtMain}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-medium text-amber-800">
              Dạy thay: <strong className="tabular-nums">{totals.taughtSubstitute}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 font-medium text-rose-700">
              Nghỉ: <strong className="tabular-nums">{totals.absent}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 font-medium text-slate-600">
              Chưa chấm: <strong className="tabular-nums">{totals.unmarked}</strong>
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
                  {filteredRows.map((row) => (
                    <tr
                      key={row.teacherId}
                      className="hover:bg-mint-canvas/50 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold-soft border border-gold/40 text-xs font-bold text-teal">
                            {getInitials(row.teacherName)}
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
            {filteredRows.map((row) => (
              <Card key={row.teacherId} className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-soft border border-gold/40 text-xs font-bold text-teal">
                      {getInitials(row.teacherName)}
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
    </div>
  );
}
