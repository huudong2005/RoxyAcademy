import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { formatDate, formatDateTime } from '../utils/formatters';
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
  if (!name) return 'HV';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[parts.length - 2].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function formatTimeShort(t) {
  if (!t) return '';
  return String(t).slice(0, 5);
}

function extractApiError(err, fallback) {
  if (!err?.response) {
    return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.';
  }
  const data = err.response.data;
  if (typeof data === 'string' && data.trim()) return data;
  if (data?.message) return data.message;
  if (err.response.status === 403) {
    return 'Bạn không có quyền truy cập dữ liệu tổng sao của lớp này.';
  }
  return fallback;
}

function StarRowDisplay({ stars = 0, size = 'h-4 w-4' }) {
  const count = Number(stars) || 0;
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${count} trên 5 sao`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg
          key={i}
          className={`${size} ${i <= count ? 'text-gold' : 'text-slate-300'}`}
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
        </svg>
      ))}
    </div>
  );
}

export default function Evaluations() {
  const [searchParams] = useSearchParams();
  const vnNow = useMemo(() => getVnCurrentYearMonth(), []);

  const initialClassId = searchParams.get('classId') || '';
  const initialYear = Number(searchParams.get('year')) || vnNow.year;
  const initialMonth = Number(searchParams.get('month')) || vnNow.month;

  const [classes, setClasses] = useState([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [selectedClassId, setSelectedClassId] = useState(initialClassId);
  const [selectedYear, setSelectedYear] = useState(initialYear);
  const [selectedMonth, setSelectedMonth] = useState(initialMonth);

  const [monthlyData, setMonthlyData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Modal chi tiết sao theo từng buổi của 1 học viên
  const [selectedStudent, setSelectedStudent] = useState(null);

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

  // Tải danh sách lớp học
  useEffect(() => {
    let ignore = false;
    const fetchClasses = async () => {
      setLoadingClasses(true);
      try {
        const res = await axiosClient.get('/Classes');
        if (!ignore) {
          const list = Array.isArray(res.data) ? res.data : [];
          setClasses(list);
          setSelectedClassId((prev) => {
            if (prev && list.some((c) => String(c.id) === String(prev))) return prev;
            return list.length > 0 ? String(list[0].id) : '';
          });
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi tải danh sách lớp:', err);
          setClasses([]);
        }
      } finally {
        if (!ignore) setLoadingClasses(false);
      }
    };
    fetchClasses();
    return () => {
      ignore = true;
    };
  }, []);

  // Tải tổng sao học viên theo lớp + tháng/năm
  useEffect(() => {
    if (!selectedClassId) {
      return undefined;
    }

    let ignore = false;
    const fetchMonthlyStars = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await axiosClient.get(
          `/session-evaluations/class/${selectedClassId}/monthly`,
          {
            params: { year: selectedYear, month: selectedMonth },
          }
        );
        if (!ignore) {
          setMonthlyData(res.data || null);
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi tải tổng sao học viên:', err);
          setMonthlyData(null);
          setError(extractApiError(err, 'Không thể tải bảng tổng sao học viên.'));
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    fetchMonthlyStars();
    return () => {
      ignore = true;
    };
  }, [selectedClassId, selectedYear, selectedMonth, reloadKey]);

  const activeMonthlyData = selectedClassId ? monthlyData : null;

  // Sắp xếp học viên theo tổng sao giảm dần, rồi sao trung bình giảm dần, rồi tên
  const sortedStudents = useMemo(() => {
    const raw = Array.isArray(activeMonthlyData?.students) ? activeMonthlyData.students : [];
    return [...raw].sort((a, b) => {
      const diffTotal = (b.totalStars || 0) - (a.totalStars || 0);
      if (diffTotal !== 0) return diffTotal;
      const diffAvg = (b.averageStars || 0) - (a.averageStars || 0);
      if (diffAvg !== 0) return diffAvg;
      return (a.studentName || '').localeCompare(b.studentName || '', 'vi');
    });
  }, [activeMonthlyData]);

  const summary = useMemo(() => {
    const totalStudents = sortedStudents.length;
    const totalStars = sortedStudents.reduce((acc, s) => acc + (s.totalStars || 0), 0);
    const evaluatedStudents = sortedStudents.filter((s) => (s.evaluatedSessions || 0) > 0).length;
    return { totalStudents, totalStars, evaluatedStudents };
  }, [sortedStudents]);

  const renderRankBadge = (idx, totalStars) => {
    if (totalStars > 0) {
      if (idx === 0) return <span className="text-lg" title="Hạng 1">🥇</span>;
      if (idx === 1) return <span className="text-lg" title="Hạng 2">🥈</span>;
      if (idx === 2) return <span className="text-lg" title="Hạng 3">🥉</span>;
    }
    return (
      <span className="font-mono text-xs font-semibold text-ink-muted tabular-nums">
        {String(idx + 1).padStart(2, '0')}
      </span>
    );
  };

  return (
    <div className="space-y-5 max-w-full">
      <PageHeader
        eyebrow="Thi đua & Khen thưởng"
        title={
          <span className="inline-flex items-center gap-2.5 flex-wrap">
            <span>Tổng sao học viên</span>
            {activeMonthlyData?.className && (
              <Badge variant="gold">{activeMonthlyData.className}</Badge>
            )}
          </span>
        }
        description="Bảng tổng hợp sao khen thưởng theo tháng của từng lớp — xếp hạng từ cao đến thấp để giáo viên dễ dàng trao quà."
      />

      {/* Bộ lọc Lớp + Tháng + Năm */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="sm:col-span-2 lg:col-span-6">
            <label
              htmlFor="eval-filter-class"
              className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
            >
              Lớp học
            </label>
            <CustomSelect
              id="eval-filter-class"
              value={selectedClassId}
              disabled={loadingClasses || classes.length === 0}
              onChange={(v) => setSelectedClassId(v)}
              className="min-h-[44px]"
              options={
                classes.length === 0
                  ? [
                      {
                        value: '',
                        label: loadingClasses ? 'Đang tải danh sách lớp...' : '-- Không có lớp học --',
                      },
                    ]
                  : classes.map((c) => ({
                      value: String(c.id),
                      label: `${c.className}${c.branchName ? ` • ${c.branchName}` : ''}`,
                    }))
              }
            />
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="eval-filter-month"
              className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
            >
              Tháng
            </label>
            <CustomSelect
              id="eval-filter-month"
              value={String(selectedMonth)}
              onChange={(v) => setSelectedMonth(Number(v))}
              className="min-h-[44px]"
              options={monthOptions}
            />
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="eval-filter-year"
              className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
            >
              Năm
            </label>
            <CustomSelect
              id="eval-filter-year"
              value={String(selectedYear)}
              onChange={(v) => setSelectedYear(Number(v))}
              className="min-h-[44px]"
              options={yearOptions}
            />
          </div>
        </div>
      </Card>

      {/* Lỗi */}
      {error && (
        <div className="rounded-card border border-rose-200 bg-rose-50 p-4 text-rose-800 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <span>⚠️ {error}</span>
          <SecondaryButton
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="min-h-[40px] !text-xs shrink-0"
          >
            Thử lại
          </SecondaryButton>
        </div>
      )}

      {/* Đang tải */}
      {loading && (
        <Card className="p-4 space-y-2">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="animate-pulse bg-surface-subtle rounded-lg h-12 w-full" />
          ))}
        </Card>
      )}

      {/* Chưa chọn lớp */}
      {!loading && !error && !selectedClassId && (
        <Card className="px-6 py-12 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gold-soft text-2xl">
            🌟
          </div>
          <h3 className="text-base font-bold text-ink">
            Vui lòng chọn lớp học để xem tổng sao học viên
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
            Chọn lớp học và tháng/năm ở bộ lọc phía trên để xem bảng xếp hạng sao của học viên.
          </p>
        </Card>
      )}

      {/* Lớp không có học viên */}
      {!loading && !error && selectedClassId && sortedStudents.length === 0 && (
        <Card className="px-6 py-12 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gold-soft text-2xl">
            🌟
          </div>
          <h3 className="text-base font-bold text-ink">
            Chưa có dữ liệu học viên trong lớp này
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
            Lớp chưa có học viên đang theo học hoặc chưa có buổi chấm sao nào trong tháng{' '}
            {selectedMonth}/{selectedYear}.
          </p>
        </Card>
      )}

      {/* Bảng xếp hạng tổng sao học viên */}
      {!loading && !error && sortedStudents.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 font-medium text-ink">
              Học viên: <strong className="tabular-nums">{summary.totalStudents}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold-soft px-3 py-1 font-semibold text-teal">
              ★ Tổng sao lớp: <strong className="tabular-nums">{summary.totalStars}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
              Đã chấm sao: <strong className="tabular-nums">{summary.evaluatedStudents}</strong>
            </span>
            <span className="text-[11px] text-ink-muted ml-auto">
              Bấm vào từng học viên để xem chi tiết sao theo buổi
            </span>
          </div>

          {/* Bảng Desktop */}
          <Card className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th className="py-3.5 px-4 w-20 text-center">Hạng</th>
                    <th className="py-3.5 px-4">Học viên</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Tổng sao</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Số buổi được chấm</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap">Sao trung bình</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60 text-sm">
                  {sortedStudents.map((stu, idx) => (
                    <tr
                      key={stu.studentId}
                      tabIndex={0}
                      onClick={() => setSelectedStudent(stu)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedStudent(stu);
                        }
                      }}
                      className="hover:bg-mint-canvas/70 focus-visible:bg-mint-canvas/80 focus-visible:outline-none transition-colors cursor-pointer"
                      title="Bấm để xem chi tiết sao từng buổi trong tháng"
                    >
                      <td className="py-3.5 px-4 text-center">
                        {renderRankBadge(idx, stu.totalStars || 0)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold-soft border border-gold/40 text-xs font-bold text-teal">
                            {getInitials(stu.studentName)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-ink truncate">{stu.studentName}</p>
                            <p className="text-[11px] font-mono text-ink-muted">
                              #STU-{stu.studentId}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center tabular-nums">
                        <span className="inline-flex items-center gap-1 rounded-full bg-gold-soft border border-gold/40 px-3 py-1 text-sm font-bold text-teal">
                          <span className="text-gold">★</span>
                          <span>{stu.totalStars ?? 0}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center font-medium text-ink tabular-nums">
                        {stu.evaluatedSessions ?? 0} buổi
                      </td>
                      <td className="py-3.5 px-4 text-center tabular-nums">
                        {(stu.evaluatedSessions || 0) > 0 ? (
                          <div className="inline-flex items-center gap-1.5 font-semibold text-ink">
                            <span className="text-gold">★</span>
                            <span>{Number(stu.averageStars || 0).toFixed(1)} / 5</span>
                          </div>
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Cards Mobile */}
          <div className="md:hidden space-y-3">
            {sortedStudents.map((stu, idx) => (
              <Card
                key={stu.studentId}
                interactive
                onClick={() => setSelectedStudent(stu)}
                className="p-4 space-y-3 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 text-center shrink-0">
                      {renderRankBadge(idx, stu.totalStars || 0)}
                    </div>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-soft border border-gold/40 text-xs font-bold text-teal">
                      {getInitials(stu.studentName)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink truncate">{stu.studentName}</p>
                      <p className="text-[11px] font-mono text-ink-muted">#STU-{stu.studentId}</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-gold-soft border border-gold/40 px-2.5 py-1 text-sm font-bold text-teal shrink-0 tabular-nums">
                    <span className="text-gold">★</span>
                    <span>{stu.totalStars ?? 0}</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-line/60 text-xs">
                  <div className="rounded-xl bg-surface-subtle px-3 py-2 border border-line/70 flex items-center justify-between">
                    <span className="text-ink-muted">Buổi chấm</span>
                    <strong className="text-ink tabular-nums">{stu.evaluatedSessions ?? 0}</strong>
                  </div>
                  <div className="rounded-xl bg-surface-subtle px-3 py-2 border border-line/70 flex items-center justify-between">
                    <span className="text-ink-muted">Trung bình</span>
                    <strong className="text-teal tabular-nums">
                      {(stu.evaluatedSessions || 0) > 0
                        ? `${Number(stu.averageStars || 0).toFixed(1)} ★`
                        : '—'}
                    </strong>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      {/* Modal chi tiết sao theo từng buổi của học viên */}
      {selectedStudent && (
        <StudentStarsDetailModal
          key={`${selectedStudent.studentId}-${selectedYear}-${selectedMonth}`}
          student={selectedStudent}
          year={selectedYear}
          month={selectedMonth}
          onClose={() => setSelectedStudent(null)}
        />
      )}
    </div>
  );
}

function StudentStarsDetailModal({ student, year, month, onClose }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let ignore = false;
    const loadDetail = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await axiosClient.get(
          `/session-evaluations/student/${student.studentId}`,
          { params: { year, month } }
        );
        if (!ignore) {
          setDetail(res.data || null);
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi tải chi tiết sao học viên:', err);
          setError(extractApiError(err, 'Không thể tải chi tiết đánh giá sao của học viên.'));
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };
    loadDetail();
    return () => {
      ignore = true;
    };
  }, [student.studentId, year, month]);

  const sessions = Array.isArray(detail?.sessions) ? detail.sessions : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="student-stars-detail-title"
        className="relative w-full sm:max-w-2xl max-h-[90vh] flex flex-col bg-surface rounded-t-card-lg sm:rounded-card-lg border border-line/60 shadow-modal overflow-hidden modal-panel pb-[env(safe-area-inset-bottom,0px)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-line bg-surface-subtle/70 shrink-0">
          <div className="min-w-0">
            <h2
              id="student-stars-detail-title"
              className="text-base sm:text-lg font-bold text-ink truncate"
            >
              {detail?.studentName || student.studentName}
            </h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Chi tiết sao đánh giá theo buổi — Tháng <strong className="text-teal">{month}/{year}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-mint-canvas hover:text-ink transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Tóm tắt tháng */}
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-card border border-gold/40 bg-gold-soft px-3 py-2.5">
              <p className="text-[11px] font-semibold text-teal">Tổng sao tháng</p>
              <p className="text-xl font-bold text-teal tabular-nums mt-0.5">
                <span className="text-gold mr-1">★</span>
                {detail?.totalStars ?? student.totalStars ?? 0}
              </p>
            </div>
            <div className="rounded-card border border-line bg-surface-subtle px-3 py-2.5">
              <p className="text-[11px] font-semibold text-ink-muted">Buổi được chấm</p>
              <p className="text-xl font-bold text-ink tabular-nums mt-0.5">
                {detail?.evaluatedSessions ?? student.evaluatedSessions ?? 0}
              </p>
            </div>
            <div className="rounded-card border border-line bg-surface-subtle px-3 py-2.5">
              <p className="text-[11px] font-semibold text-ink-muted">Trung bình</p>
              <p className="text-xl font-bold text-teal tabular-nums mt-0.5">
                {(detail?.evaluatedSessions ?? student.evaluatedSessions ?? 0) > 0
                  ? Number(detail?.averageStars ?? student.averageStars ?? 0).toFixed(1)
                  : '—'}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-10 text-ink-muted">
              <div className="w-7 h-7 border-3 border-teal border-t-transparent rounded-full animate-spin mb-2" />
              <p className="text-xs font-medium">Đang tải danh sách buổi đã chấm sao...</p>
            </div>
          ) : error ? (
            <div className="rounded-card border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              ⚠️ {error}
            </div>
          ) : sessions.length === 0 ? (
            <div className="rounded-card border border-dashed border-line bg-surface-subtle p-8 text-center">
              <p className="text-sm font-semibold text-ink">
                Chưa có buổi học nào được chấm sao trong tháng {month}/{year}.
              </p>
              <p className="text-xs text-ink-muted mt-1">
                Giáo viên có thể chấm sao trực tiếp khi điểm danh từng buổi học.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {sessions.map((s) => (
                <div
                  key={s.id || s.scheduleId}
                  className="rounded-card border border-line/80 bg-surface p-4 space-y-2 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold font-mono text-ink tabular-nums">
                          📅 {formatDate(s.studyDate)}
                        </span>
                        {(s.startTime || s.endTime) && (
                          <span className="text-[11px] font-mono font-semibold text-teal bg-gold-soft px-2 py-0.5 rounded-full tabular-nums">
                            {formatTimeShort(s.startTime)} – {formatTimeShort(s.endTime)}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-teal mt-1 truncate">
                        {s.className || `Lớp #${s.classId}`}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-0.5 shrink-0">
                      <StarRowDisplay stars={s.stars} size="h-4 w-4" />
                      <span className="text-[11px] font-bold text-teal tabular-nums">
                        {s.stars} / 5 sao
                      </span>
                    </div>
                  </div>

                  {s.comment && s.comment.trim() ? (
                    <p className="text-xs sm:text-sm text-ink bg-surface-subtle rounded-xl px-3 py-2 border border-line/60 leading-relaxed whitespace-pre-wrap">
                      {s.comment}
                    </p>
                  ) : (
                    <p className="text-xs text-ink-muted italic">Không có nhận xét kèm theo.</p>
                  )}

                  <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted pt-1">
                    <span>Giáo viên chấm: <strong className="text-ink-secondary">{s.teacherName || '—'}</strong></span>
                    {s.updatedAt && (
                      <span className="tabular-nums">{formatDateTime(s.updatedAt)}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end px-5 sm:px-6 py-3.5 border-t border-line bg-surface-subtle/60 shrink-0">
          <SecondaryButton type="button" onClick={onClose}>
            Đóng
          </SecondaryButton>
        </div>
      </div>
    </div>
  );
}
