import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { formatDate, formatDateTime } from '../utils/formatters';
import { getStoredUser } from '../utils/authStorage';
import {
  PageHeader,
  Card,
  SecondaryButton,
  CustomSelect,
  Badge,
} from '../components/ui';
import {
  AlertTriangleIcon,
  CalendarIcon,
  CloseIcon,
  StarIcon,
  TrophyIcon,
} from '../components/RoxyIcons';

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
    return 'Bạn không có quyền truy cập dữ liệu tổng sao này.';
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
  const [searchParams, setSearchParams] = useSearchParams();
  const [currentUser] = useState(() => getStoredUser());
  const vnNow = useMemo(() => getVnCurrentYearMonth(), []);

  const isSuperAdmin = currentUser?.role === 'SuperAdmin';
  const isBranchLocked = !isSuperAdmin;
  const userBranchId = currentUser?.branchId ? String(currentUser.branchId) : '';

  const rawClassId = searchParams.get('classId') || '';
  const initialClassId = /^\d+$/.test(rawClassId) ? rawClassId : '';
  const rawBranchId = searchParams.get('branchId') || '';
  const initialBranchId = isBranchLocked
    ? userBranchId
    : /^\d+$/.test(rawBranchId)
      ? rawBranchId
      : '';
  const initialYear = Number(searchParams.get('year')) || vnNow.year;
  const initialMonth = Number(searchParams.get('month')) || vnNow.month;

  // Bộ lọc dùng chung cho Tầng 1 & giữ nguyên khi quay lại từ Tầng 2
  const [branches, setBranches] = useState([]);
  const [loadingBranches, setLoadingBranches] = useState(true);
  const [selectedBranchId, setSelectedBranchId] = useState(initialBranchId);
  const [selectedYear, setSelectedYear] = useState(initialYear);
  const [selectedMonth, setSelectedMonth] = useState(initialMonth);

  // Tầng 1: Tổng quan các lớp
  const [overviewData, setOverviewData] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState('');
  const [sortDirection, setSortDirection] = useState('desc'); // 'desc' | 'asc'

  // Tầng 2: Chi tiết xếp hạng học viên của lớp
  const [selectedClassId, setSelectedClassId] = useState(initialClassId);
  const [selectedClassMeta, setSelectedClassMeta] = useState(null);
  const [monthlyData, setMonthlyData] = useState(null);
  const [loadingClassDetail, setLoadingClassDetail] = useState(false);
  const [classDetailError, setClassDetailError] = useState('');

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

  // Tải danh sách cơ sở (lọc chặt theo vai trò: BranchManager/Teacher không lộ cơ sở ngoài phạm vi)
  useEffect(() => {
    let ignore = false;
    const fetchBranches = async () => {
      setLoadingBranches(true);
      try {
        const res = await axiosClient.get('/Branches');
        if (!ignore) {
          const allBranches = Array.isArray(res.data) ? res.data : [];
          if (isSuperAdmin) {
            setBranches(allBranches);
          } else if (userBranchId) {
            const own = allBranches.filter((b) => String(b.id) === userBranchId);
            setBranches(own);
          } else {
            setBranches([]);
          }
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi tải danh sách cơ sở:', err);
          setBranches([]);
        }
      } finally {
        if (!ignore) setLoadingBranches(false);
      }
    };
    fetchBranches();
    return () => {
      ignore = true;
    };
  }, [isSuperAdmin, userBranchId]);

  const branchOptions = useMemo(() => {
    if (isSuperAdmin) {
      return [
        { value: '', label: 'Tất cả cơ sở' },
        ...branches.map((b) => ({
          value: String(b.id),
          label: b.branchName || `Cơ sở #${b.id}`,
        })),
      ];
    }

    if (userBranchId) {
      const matched = branches.find((b) => String(b.id) === userBranchId);
      const label =
        matched?.branchName ||
        currentUser?.branchName ||
        (loadingBranches ? 'Đang tải cơ sở...' : `Cơ sở #${userBranchId}`);
      return [{ value: userBranchId, label }];
    }

    return [{ value: '', label: 'Cơ sở được phân công' }];
  }, [isSuperAdmin, branches, userBranchId, currentUser?.branchName, loadingBranches]);

  const effectiveBranchId = isBranchLocked ? userBranchId : selectedBranchId;

  // Tầng 1: Tải tổng quan các lớp theo Chi nhánh + Tháng/Năm
  useEffect(() => {
    if (selectedClassId) return undefined;

    let ignore = false;
    const fetchOverview = async () => {
      setLoadingOverview(true);
      setOverviewError('');
      try {
        const params = {
          year: selectedYear,
          month: selectedMonth,
        };
        if (effectiveBranchId) {
          params.branchId = Number(effectiveBranchId);
        }
        const res = await axiosClient.get('/session-evaluations/monthly-overview', {
          params,
        });
        if (!ignore) {
          setOverviewData(res.data || null);
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi tải tổng quan sao các lớp:', err);
          setOverviewData(null);
          setOverviewError(
            extractApiError(err, 'Không thể tải bảng tổng quan sao các lớp.')
          );
        }
      } finally {
        if (!ignore) setLoadingOverview(false);
      }
    };

    fetchOverview();
    return () => {
      ignore = true;
    };
  }, [selectedClassId, effectiveBranchId, selectedYear, selectedMonth, reloadKey]);

  // Tầng 2: Tải tổng sao học viên theo lớp + tháng/năm
  useEffect(() => {
    if (!selectedClassId) return undefined;

    let ignore = false;
    const fetchMonthlyStars = async () => {
      setLoadingClassDetail(true);
      setClassDetailError('');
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
          setClassDetailError(
            extractApiError(err, 'Không thể tải bảng tổng sao học viên.')
          );
        }
      } finally {
        if (!ignore) setLoadingClassDetail(false);
      }
    };

    fetchMonthlyStars();
    return () => {
      ignore = true;
    };
  }, [selectedClassId, selectedYear, selectedMonth, reloadKey]);

  // Sắp xếp danh sách lớp ở Tầng 1 theo tổng sao (tăng/giảm dần)
  const sortedOverviewClasses = useMemo(() => {
    const raw = Array.isArray(overviewData?.classes) ? overviewData.classes : [];
    return [...raw].sort((a, b) => {
      const aStars = Number(a.totalStars || 0);
      const bStars = Number(b.totalStars || 0);
      if (aStars !== bStars) {
        return sortDirection === 'desc' ? bStars - aStars : aStars - bStars;
      }
      const aAvg = Number(a.averageStars || 0);
      const bAvg = Number(b.averageStars || 0);
      if (aAvg !== bAvg) {
        return sortDirection === 'desc' ? bAvg - aAvg : aAvg - bAvg;
      }
      return (a.className || '').localeCompare(b.className || '', 'vi');
    });
  }, [overviewData, sortDirection]);

  const overviewSummary = useMemo(() => {
    const totalClasses = sortedOverviewClasses.length;
    const evaluatedClasses = sortedOverviewClasses.filter(
      (c) => (c.evaluatedSessionCount || 0) > 0 && (c.totalStars || 0) > 0
    ).length;
    const totalStars = sortedOverviewClasses.reduce(
      (acc, c) => acc + Number(c.totalStars || 0),
      0
    );
    return { totalClasses, evaluatedClasses, totalStars };
  }, [sortedOverviewClasses]);

  const activeMonthlyData = selectedClassId ? monthlyData : null;

  // Sắp xếp học viên ở Tầng 2 theo tổng sao giảm dần, rồi sao trung bình giảm dần, rồi tên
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

  const studentSummary = useMemo(() => {
    const totalStudents = sortedStudents.length;
    const totalStars = sortedStudents.reduce((acc, s) => acc + (s.totalStars || 0), 0);
    const evaluatedStudents = sortedStudents.filter((s) => (s.evaluatedSessions || 0) > 0).length;
    return { totalStudents, totalStars, evaluatedStudents };
  }, [sortedStudents]);

  const handleOpenClassDetail = (cls) => {
    setSelectedClassMeta(cls);
    setSelectedClassId(String(cls.classId));
    setMonthlyData(null);
    setClassDetailError('');
    setSelectedStudent(null);
  };

  const handleBackToOverview = () => {
    setSelectedClassId('');
    setSelectedClassMeta(null);
    setMonthlyData(null);
    setClassDetailError('');
    setSelectedStudent(null);
    if (searchParams.has('classId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('classId');
      setSearchParams(next, { replace: true });
    }
  };

  const toggleSortDirection = () => {
    setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
  };

  const renderRankBadge = (idx, totalStars) => {
    if (totalStars > 0) {
      if (idx === 0) {
        return (
          <span className="inline-flex items-center justify-center text-amber-500" title="Hạng 1">
            <TrophyIcon className="h-5 w-5" />
          </span>
        );
      }
      if (idx === 1) {
        return (
          <span className="inline-flex items-center justify-center text-slate-400" title="Hạng 2">
            <TrophyIcon className="h-5 w-5" />
          </span>
        );
      }
      if (idx === 2) {
        return (
          <span className="inline-flex items-center justify-center text-amber-700" title="Hạng 3">
            <TrophyIcon className="h-5 w-5" />
          </span>
        );
      }
    }
    return (
      <span className="font-mono text-xs font-semibold text-ink-muted tabular-nums">
        {String(idx + 1).padStart(2, '0')}
      </span>
    );
  };

  const activeClassName =
    activeMonthlyData?.className ||
    selectedClassMeta?.className ||
    (selectedClassId ? `Lớp #${selectedClassId}` : '');

  return (
    <div className="space-y-5 max-w-full">
      <PageHeader
        eyebrow="Thi đua & Khen thưởng"
        title={
          <span className="inline-flex items-center gap-2.5 flex-wrap">
            <span>{selectedClassId ? 'Xếp hạng sao học viên' : 'Tổng sao theo lớp'}</span>
            {selectedClassId && activeClassName && (
              <Badge variant="gold">{activeClassName}</Badge>
            )}
          </span>
        }
        description={
          selectedClassId
            ? 'Bảng tổng hợp sao khen thưởng theo tháng của từng học viên trong lớp — bấm vào học viên để xem chi tiết từng buổi.'
            : 'Tổng quan điểm sao khen thưởng theo từng lớp trong tháng — bấm vào một lớp để xem bảng xếp hạng học viên.'
        }
        actions={
          selectedClassId ? (
            <SecondaryButton
              type="button"
              onClick={handleBackToOverview}
              className="min-h-[40px] !px-4"
            >
              ← Quay lại tổng quan
            </SecondaryButton>
          ) : null
        }
      />

      {/* Bộ lọc Chi nhánh + Tháng + Năm */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="sm:col-span-2 lg:col-span-6">
            <label
              htmlFor="eval-filter-branch"
              className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
            >
              Cơ sở
            </label>
            <CustomSelect
              id="eval-filter-branch"
              value={effectiveBranchId}
              disabled={isBranchLocked || (loadingBranches && isSuperAdmin)}
              onChange={(v) => {
                if (isBranchLocked) return;
                setSelectedBranchId(v);
                if (selectedClassId) {
                  handleBackToOverview();
                }
              }}
              className="min-h-[44px]"
              options={branchOptions}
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

      {/* ==================== TẦNG 1: TỔNG QUAN CÁC LỚP ==================== */}
      {!selectedClassId && (
        <>
          {overviewError && (
            <div className="rounded-card border border-rose-200 bg-rose-50 p-4 text-rose-800 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <span className="inline-flex items-center gap-2">
                <AlertTriangleIcon className="h-4 w-4 shrink-0" />
                <span>{overviewError}</span>
              </span>
              <SecondaryButton
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="min-h-[40px] !text-xs shrink-0"
              >
                Thử lại
              </SecondaryButton>
            </div>
          )}

          {loadingOverview && (
            <Card className="p-4 space-y-2">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="animate-pulse bg-surface-subtle rounded-lg h-12 w-full" />
              ))}
            </Card>
          )}

          {!loadingOverview && !overviewError && sortedOverviewClasses.length === 0 && (
            <Card className="px-6 py-12 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gold-soft text-teal">
                <StarIcon className="h-7 w-7" />
              </div>
              <h3 className="text-base font-bold text-ink">
                Chưa có lớp học nào trong phạm vi lọc
              </h3>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
                Không tìm thấy lớp học phù hợp cho tháng {selectedMonth}/{selectedYear}. Thử chọn cơ sở hoặc thời gian khác.
              </p>
            </Card>
          )}

          {!loadingOverview && !overviewError && sortedOverviewClasses.length > 0 && (
            <>
              {/* Tóm tắt nhanh & nút sắp xếp */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 font-medium text-ink">
                    Tổng số lớp: <strong className="tabular-nums">{overviewSummary.totalClasses}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
                    Lớp đã chấm sao: <strong className="tabular-nums">{overviewSummary.evaluatedClasses}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold-soft px-3 py-1 font-semibold text-teal">
                    <StarIcon className="h-3.5 w-3.5 text-gold-active shrink-0" />
                    <span>Tổng sao toàn bộ:</span>
                    <strong className="tabular-nums">{overviewSummary.totalStars}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={toggleSortDirection}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-teal hover:bg-mint-canvas transition-colors cursor-pointer"
                  aria-label="Đổi thứ tự sắp xếp theo tổng sao"
                >
                  <span>Sắp xếp tổng sao:</span>
                  <span>{sortDirection === 'desc' ? 'Cao → Thấp ↓' : 'Thấp → Cao ↑'}</span>
                </button>
              </div>

              {/* Bảng Desktop */}
              <Card className="hidden md:block overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-line bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        <th className="py-3.5 px-4">Tên lớp</th>
                        <th className="py-3.5 px-4">Cơ sở</th>
                        <th className="py-3.5 px-4">Giáo viên chính</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap">Sĩ số</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap">Buổi đã chấm</th>
                        <th
                          className="py-3.5 px-4 text-center whitespace-nowrap"
                          aria-sort={sortDirection === 'desc' ? 'descending' : 'ascending'}
                        >
                          <button
                            type="button"
                            onClick={toggleSortDirection}
                            className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider text-teal hover:underline cursor-pointer"
                            title="Bấm để đổi thứ tự sắp xếp theo tổng sao"
                          >
                            <span>Tổng sao</span>
                            <span aria-hidden="true">{sortDirection === 'desc' ? '↓' : '↑'}</span>
                          </button>
                        </th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap">Sao TB</th>
                        <th className="py-3.5 px-4">Học viên cao sao nhất</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60 text-sm">
                      {sortedOverviewClasses.map((cls) => {
                        const hasNoStars =
                          (cls.evaluatedSessionCount || 0) === 0 || (cls.totalStars || 0) === 0;
                        const hasTopStudent =
                          Boolean(cls.topStudentName) && (cls.topStudentStars || 0) > 0;

                        return (
                          <tr
                            key={cls.classId}
                            tabIndex={0}
                            onClick={() => handleOpenClassDetail(cls)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleOpenClassDetail(cls);
                              }
                            }}
                            className="hover:bg-mint-canvas/70 focus-visible:bg-mint-canvas/80 focus-visible:outline-none transition-colors cursor-pointer"
                            title="Bấm để xem xếp hạng học viên của lớp"
                          >
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-ink">{cls.className}</p>
                            </td>
                            <td className="py-3.5 px-4 text-ink-secondary">
                              {cls.branchName || (cls.branchId ? `Cơ sở #${cls.branchId}` : '—')}
                            </td>
                            <td className="py-3.5 px-4 text-ink-secondary">
                              {cls.teacherName || 'Chưa phân công'}
                            </td>
                            <td className="py-3.5 px-4 text-center font-medium text-ink tabular-nums">
                              {cls.studentCount ?? 0}
                            </td>
                            <td className="py-3.5 px-4 text-center font-medium text-ink tabular-nums">
                              {cls.evaluatedSessionCount ?? 0} buổi
                            </td>
                            <td className="py-3.5 px-4 text-center tabular-nums">
                              {hasNoStars ? (
                                <Badge variant="neutral">Chưa có sao</Badge>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-gold-soft border border-gold/40 px-3 py-1 text-sm font-bold text-teal">
                                  <StarIcon className="h-3.5 w-3.5 text-gold-active shrink-0" />
                                  <span>{cls.totalStars}</span>
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-center tabular-nums">
                              {(cls.evaluatedSessionCount || 0) > 0 && !hasNoStars ? (
                                <div className="inline-flex items-center gap-1 font-semibold text-ink">
                                  <StarIcon className="h-3.5 w-3.5 text-gold-active shrink-0" />
                                  <span>{Number(cls.averageStars || 0).toFixed(1)}</span>
                                </div>
                              ) : (
                                <span className="text-xs text-ink-muted">—</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              {hasTopStudent ? (
                                <div className="flex items-center justify-between gap-2 min-w-0">
                                  <span className="inline-flex items-center gap-1.5 font-medium text-ink truncate">
                                    <TrophyIcon className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                                    <span className="truncate">{cls.topStudentName}</span>
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-teal tabular-nums shrink-0">
                                    <StarIcon className="h-3 w-3 text-gold-active shrink-0" />
                                    <span>{cls.topStudentStars}</span>
                                  </span>
                                </div>
                              ) : (
                                <span className="text-xs text-ink-muted">Chưa có</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Cards Mobile */}
              <div className="md:hidden space-y-3">
                {sortedOverviewClasses.map((cls) => {
                  const hasNoStars =
                    (cls.evaluatedSessionCount || 0) === 0 || (cls.totalStars || 0) === 0;
                  const hasTopStudent =
                    Boolean(cls.topStudentName) && (cls.topStudentStars || 0) > 0;

                  return (
                    <Card
                      key={cls.classId}
                      interactive
                      onClick={() => handleOpenClassDetail(cls)}
                      className="p-4 space-y-3 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-ink truncate">{cls.className}</p>
                          <p className="text-xs text-ink-secondary mt-0.5 truncate">
                            {cls.branchName || (cls.branchId ? `Cơ sở #${cls.branchId}` : '—')} •{' '}
                            {cls.teacherName || 'Chưa phân công'}
                          </p>
                        </div>
                        {hasNoStars ? (
                          <Badge variant="neutral" className="shrink-0">
                            Chưa có sao
                          </Badge>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-gold-soft border border-gold/40 px-2.5 py-1 text-sm font-bold text-teal shrink-0 tabular-nums">
                            <StarIcon className="h-3.5 w-3.5 text-gold-active shrink-0" />
                            <span>{cls.totalStars}</span>
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-line/60 text-xs">
                        <div className="rounded-xl bg-surface-subtle px-2.5 py-2 border border-line/70 text-center">
                          <span className="block text-[10px] text-ink-muted">Sĩ số</span>
                          <strong className="text-ink tabular-nums">{cls.studentCount ?? 0}</strong>
                        </div>
                        <div className="rounded-xl bg-surface-subtle px-2.5 py-2 border border-line/70 text-center">
                          <span className="block text-[10px] text-ink-muted">Buổi chấm</span>
                          <strong className="text-ink tabular-nums">
                            {cls.evaluatedSessionCount ?? 0}
                          </strong>
                        </div>
                        <div className="rounded-xl bg-surface-subtle px-2.5 py-2 border border-line/70 text-center">
                          <span className="block text-[10px] text-ink-muted">Sao TB</span>
                          <strong className="inline-flex items-center justify-center gap-1 text-teal tabular-nums">
                            {(cls.evaluatedSessionCount || 0) > 0 && !hasNoStars ? (
                              <>
                                <span>{Number(cls.averageStars || 0).toFixed(1)}</span>
                                <StarIcon className="h-3 w-3 text-gold-active shrink-0" />
                              </>
                            ) : (
                              '—'
                            )}
                          </strong>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs pt-1">
                        <span className="text-ink-secondary truncate">
                          {hasTopStudent ? (
                            <span className="inline-flex items-center gap-1 truncate">
                              <TrophyIcon className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                              <strong className="text-ink truncate">{cls.topStudentName}</strong>
                              <span className="inline-flex items-center gap-0.5 shrink-0">
                                (<StarIcon className="h-3 w-3 text-gold-active" /> {cls.topStudentStars})
                              </span>
                            </span>
                          ) : (
                            <span className="text-ink-muted">Chưa có học viên nổi bật</span>
                          )}
                        </span>
                        <span className="text-teal font-semibold shrink-0">Chi tiết →</span>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      {/* ==================== TẦNG 2: CHI TIẾT XẾP HẠNG HỌC VIÊN CỦA LỚP ==================== */}
      {selectedClassId && (
        <>
          {/* Thanh thông tin lớp & nút quay lại */}
          <Card className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-surface-subtle/60">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Lớp đang xem:
                </span>
                <span className="text-sm font-bold text-teal truncate">{activeClassName}</span>
                {selectedClassMeta?.branchName && (
                  <Badge variant="neutral">{selectedClassMeta.branchName}</Badge>
                )}
              </div>
              {selectedClassMeta?.teacherName && (
                <p className="text-xs text-ink-secondary mt-0.5">
                  Giáo viên chính: <strong className="text-ink">{selectedClassMeta.teacherName}</strong>
                </p>
              )}
            </div>

            <SecondaryButton
              type="button"
              onClick={handleBackToOverview}
              className="min-h-[40px] !px-4 shrink-0 self-start sm:self-auto"
            >
              ← Quay lại tổng quan
            </SecondaryButton>
          </Card>

          {classDetailError && (
            <div className="rounded-card border border-rose-200 bg-rose-50 p-4 text-rose-800 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <span className="inline-flex items-center gap-2">
                <AlertTriangleIcon className="h-4 w-4 shrink-0" />
                <span>{classDetailError}</span>
              </span>
              <SecondaryButton
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="min-h-[40px] !text-xs shrink-0"
              >
                Thử lại
              </SecondaryButton>
            </div>
          )}

          {loadingClassDetail && (
            <Card className="p-4 space-y-2">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="animate-pulse bg-surface-subtle rounded-lg h-12 w-full" />
              ))}
            </Card>
          )}

          {!loadingClassDetail && !classDetailError && sortedStudents.length === 0 && (
            <Card className="px-6 py-12 text-center">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gold-soft text-teal">
                <StarIcon className="h-7 w-7" />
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

          {!loadingClassDetail && !classDetailError && sortedStudents.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 font-medium text-ink">
                  Học viên: <strong className="tabular-nums">{studentSummary.totalStudents}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold-soft px-3 py-1 font-semibold text-teal">
                  <StarIcon className="h-3.5 w-3.5 text-gold-active shrink-0" />
                  <span>Tổng sao lớp:</span>
                  <strong className="tabular-nums">{studentSummary.totalStars}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
                  Đã chấm sao: <strong className="tabular-nums">{studentSummary.evaluatedStudents}</strong>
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
                              <StarIcon className="h-3.5 w-3.5 text-gold-active shrink-0" />
                              <span>{stu.totalStars ?? 0}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center font-medium text-ink tabular-nums">
                            {stu.evaluatedSessions ?? 0} buổi
                          </td>
                          <td className="py-3.5 px-4 text-center tabular-nums">
                            {(stu.evaluatedSessions || 0) > 0 ? (
                              <div className="inline-flex items-center gap-1.5 font-semibold text-ink">
                                <StarIcon className="h-3.5 w-3.5 text-gold-active shrink-0" />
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
                        <StarIcon className="h-3.5 w-3.5 text-gold-active shrink-0" />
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
                        <strong className="inline-flex items-center gap-1 text-teal tabular-nums">
                          {(stu.evaluatedSessions || 0) > 0 ? (
                            <>
                              <span>{Number(stu.averageStars || 0).toFixed(1)}</span>
                              <StarIcon className="h-3 w-3 text-gold-active shrink-0" />
                            </>
                          ) : (
                            '—'
                          )}
                        </strong>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </>
          )}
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
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Tóm tắt tháng */}
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-card border border-gold/40 bg-gold-soft px-3 py-2.5">
              <p className="text-[11px] font-semibold text-teal">Tổng sao tháng</p>
              <p className="inline-flex items-center justify-center gap-1 text-xl font-bold text-teal tabular-nums mt-0.5">
                <StarIcon className="h-4 w-4 text-gold-active shrink-0" />
                <span>{detail?.totalStars ?? student.totalStars ?? 0}</span>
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
            <div className="flex items-start gap-2 rounded-card border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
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
                        <span className="inline-flex items-center gap-1 text-xs font-bold font-mono text-ink tabular-nums">
                          <CalendarIcon className="h-3.5 w-3.5 text-teal shrink-0" />
                          <span>{formatDate(s.studyDate)}</span>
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
