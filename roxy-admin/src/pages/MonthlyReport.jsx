import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { getStoredUser } from '../utils/authStorage';
import { formatCurrency } from '../utils/formatters';
import { downloadPdfFromApi } from '../utils/pdfExport';
import { getBlockBadgeVariant, UNASSIGNED_BLOCK_CODE } from '../constants/blocks';
import { useBlocks } from '../context/blocksContext';
import { getStudentStatusMeta } from '../constants/studentStatuses';
import {
  Badge,
  Card,
  CustomSelect,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  StatCard,
} from '../components/ui';
import {
  AlertTriangleIcon,
  CheckIcon,
  CoinsIcon,
  LeaveRequestIcon,
  StudentsIcon,
} from '../components/RoxyIcons';

function getCurrentMonthVn() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}`;
}

const MISSING_FIELD_LABELS = {
  parentPhone: 'SĐT phụ huynh',
  ParentPhone: 'SĐT phụ huynh',
  dateOfBirth: 'Ngày sinh',
  DateOfBirth: 'Ngày sinh',
  dob: 'Ngày sinh',
  registrationDate: 'Ngày đăng ký',
  RegistrationDate: 'Ngày đăng ký',
};

function formatMissingFieldLabel(field) {
  if (!field) return 'Thiếu thông tin';
  return MISSING_FIELD_LABELS[field] || String(field);
}

function ReportSkeleton() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto animate-pulse" aria-busy="true" aria-label="Đang tải báo cáo tháng">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-card border border-line/80 bg-surface p-5 shadow-card space-y-3">
            <div className="h-3.5 w-28 rounded bg-line/60" />
            <div className="h-8 w-20 rounded bg-line/60" />
            <div className="h-3 w-36 rounded bg-mint-canvas" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-card border border-line/80 bg-surface p-5 shadow-card space-y-3">
            <div className="h-5 w-40 rounded bg-line/60" />
            <div className="h-36 rounded-xl bg-mint-canvas" />
          </div>
        ))}
      </div>
      <div className="rounded-card border border-line/80 bg-surface p-5 shadow-card space-y-3">
        <div className="h-5 w-48 rounded bg-line/60" />
        <div className="h-44 rounded-xl bg-mint-canvas" />
      </div>
    </div>
  );
}

export default function MonthlyReport() {
  const navigate = useNavigate();
  const { getBlockLabel } = useBlocks();
  const [currentUser] = useState(() => getStoredUser({ role: '', branchId: null }));
  const isBranchManager = currentUser.role === 'BranchManager';

  const [month, setMonth] = useState(() => getCurrentMonthVn());
  const [branchId, setBranchId] = useState(() =>
    isBranchManager && currentUser.branchId ? String(currentUser.branchId) : ''
  );
  const [branches, setBranches] = useState([]);

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportError, setExportError] = useState('');

  // Tải danh sách cơ sở cho bộ lọc
  useEffect(() => {
    let ignore = false;
    async function loadBranches() {
      try {
        const res = await axiosClient.get('/Branches');
        if (!ignore) {
          setBranches(Array.isArray(res.data) ? res.data : []);
        }
      } catch {
        // Không chặn trang nếu không tải được danh mục cơ sở
      }
    }
    loadBranches();
    return () => {
      ignore = true;
    };
  }, []);

  // Tải dữ liệu báo cáo tháng
  useEffect(() => {
    const controller = new AbortController();

    async function loadReport() {
      setLoading(true);
      setError('');
      try {
        const params = { month };
        if (branchId) params.branchId = branchId;

        const res = await axiosClient.get('/Dashboard/monthly-report', {
          params,
          signal: controller.signal,
        });
        setReport(res.data);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        const msg =
          err?.response?.data?.message ||
          err?.response?.data?.title ||
          'Không thể tải dữ liệu thống kê tháng. Vui lòng thử lại.';
        setError(msg);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    if (month) {
      loadReport();
    }

    return () => {
      controller.abort();
    };
  }, [month, branchId, reloadKey]);

  const branchOptions = useMemo(() => {
    const list = branches.map((b) => ({
      value: String(b.id),
      label: b.branchName,
    }));
    if (isBranchManager) {
      return list.length > 0
        ? list
        : branchId
        ? [{ value: branchId, label: report?.branchScopeLabel || `Cơ sở #${branchId}` }]
        : [];
    }
    return [{ value: '', label: 'Tất cả cơ sở' }, ...list];
  }, [branches, isBranchManager, branchId, report?.branchScopeLabel]);

  const buildStudentsUrl = (extraParams = {}, { includeMonth = true, overrideBranchId } = {}) => {
    const qs = new URLSearchParams();
    const resolvedBranch = overrideBranchId !== undefined ? overrideBranchId : branchId;
    if (includeMonth && month) qs.set('month', month);
    if (resolvedBranch) qs.set('branchId', String(resolvedBranch));
    Object.entries(extraParams).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v) !== '') {
        qs.set(k, String(v));
      }
    });
    const query = qs.toString();
    return `/students${query ? `?${query}` : ''}`;
  };

  const handleExportPdf = async () => {
    if (!month || exportingPdf) return;
    setExportingPdf(true);
    setExportError('');
    try {
      const params = { month };
      if (branchId) params.branchId = branchId;
      const scopeSuffix = branchId ? `CoSo-${branchId}` : 'TatCaCoSo';
      await downloadPdfFromApi('/Dashboard/monthly-report/export-pdf', {
        params,
        fallbackFilename: `BaoCao-Thang-${month}-${scopeSuffix}.pdf`,
        fallbackError: 'Không thể xuất file PDF báo cáo tháng. Vui lòng thử lại.',
      });
    } catch (err) {
      setExportError(err?.message || 'Không thể xuất file PDF báo cáo tháng.');
    } finally {
      setExportingPdf(false);
    }
  };

  const activeStudents = report?.activeStudents || {};
  const byBlock = Array.isArray(activeStudents.byBlock) ? activeStudents.byBlock : [];
  const byTeacher = Array.isArray(activeStudents.byTeacher) ? activeStudents.byTeacher : [];
  const byShift = Array.isArray(activeStudents.byShift) ? activeStudents.byShift : [];

  const movements = report?.movements || {};
  const revenue = report?.revenue || {};
  const byFeeType = Array.isArray(revenue.byFeeType) ? revenue.byFeeType : [];
  const missingData = report?.missingData || {};
  const missingDataStudents = Array.isArray(missingData.missingDataStudents)
    ? missingData.missingDataStudents
    : [];

  const movementCards = [
    {
      label: 'Đăng ký mới',
      value: movements.newRegistrationsCount ?? 0,
      to: buildStudentsUrl({ movementType: 'newRegistration' }),
      accent: 'border-l-teal',
      hint: 'Xem DS đăng ký mới →',
    },
    {
      label: 'Học thử mới',
      value: movements.newTrialCount ?? 0,
      to: buildStudentsUrl({ movementType: 'newTrial' }),
      accent: 'border-l-amber-500',
      hint: 'Xem DS học thử →',
    },
    {
      label: 'Chuyển chính thức',
      value: movements.convertedToOfficialCount ?? 0,
      to: buildStudentsUrl({ movementType: 'convertedToOfficial' }),
      accent: 'border-l-emerald-600',
      hint: 'Xem DS chuyển chính thức →',
    },
    {
      label: 'Tỉ lệ chuyển đổi',
      value: `${Number(movements.trialConversionRate ?? 0).toFixed(1)}%`,
      to: null,
      accent: 'border-l-gold',
      hint: 'Chính thức / Học thử',
    },
    {
      label: 'Bảo lưu',
      value: movements.reservedCount ?? 0,
      to: buildStudentsUrl({ movementType: 'reserved' }),
      accent: 'border-l-amber-500',
      hint: 'Xem DS bảo lưu →',
    },
    {
      label: 'Nghỉ học',
      value: movements.droppedCount ?? 0,
      to: buildStudentsUrl({ movementType: 'dropped' }),
      accent: 'border-l-rose-500',
      hint: 'Xem DS nghỉ học →',
    },
    {
      label: 'Cuối tháng đang học',
      value: movements.endOfMonthActiveCount ?? 0,
      to: buildStudentsUrl({ movementType: 'endOfMonthActive' }),
      accent: 'border-l-teal',
      hint: 'Xem DS cuối tháng →',
    },
  ];

  const missingSummaryCards = [
    {
      label: 'Tổng HV thiếu dữ liệu',
      value: missingData.totalStudentsWithMissingData ?? 0,
      to: buildStudentsUrl({ missingField: 'any' }, { includeMonth: false }),
      tone: 'border-rose-200 bg-rose-50/70 text-rose-800 hover:bg-rose-50',
    },
    {
      label: 'Thiếu SĐT phụ huynh',
      value: missingData.missingParentPhoneCount ?? 0,
      to: buildStudentsUrl({ missingField: 'parentPhone' }, { includeMonth: false }),
      tone: 'border-amber-200 bg-amber-50/70 text-amber-900 hover:bg-amber-50',
    },
    {
      label: 'Thiếu ngày sinh',
      value: missingData.missingDateOfBirthCount ?? 0,
      to: buildStudentsUrl({ missingField: 'dateOfBirth' }, { includeMonth: false }),
      tone: 'border-amber-200 bg-amber-50/70 text-amber-900 hover:bg-amber-50',
    },
    {
      label: 'Thiếu ngày đăng ký',
      value: missingData.missingRegistrationDateCount ?? 0,
      to: buildStudentsUrl({ missingField: 'registrationDate' }, { includeMonth: false }),
      tone: 'border-amber-200 bg-amber-50/70 text-amber-900 hover:bg-amber-50',
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <PageHeader
        eyebrow={`BÁO CÁO QUẢN TRỊ · ${report?.branchScopeLabel || (branchId ? `CƠ SỞ #${branchId}` : 'TOÀN TRUNG TÂM')}`}
        title="Thống kê tổng hợp tháng"
        description={
          report?.generatedAtVn
            ? `Số liệu tháng ${report.month || month} · Tổng hợp lúc ${report.generatedAtVn}`
            : 'Theo dõi sĩ số đang học, biến động học viên, doanh thu và cảnh báo thiếu dữ liệu theo tháng.'
        }
        actions={
          <>
            <SecondaryButton
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              className="px-4 py-2 text-xs md:text-sm"
            >
              <span>Làm mới</span>
            </SecondaryButton>
            <PrimaryButton
              onClick={handleExportPdf}
              disabled={exportingPdf || loading || !month}
              className="px-4 py-2 text-xs md:text-sm"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
              <span>{exportingPdf ? 'Đang xuất PDF...' : 'Xuất PDF'}</span>
            </PrimaryButton>
          </>
        }
      />

      {/* Bộ lọc tháng & cơ sở */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2.5">
            <label htmlFor="report-month" className="text-xs font-semibold text-ink-secondary shrink-0">
              Tháng báo cáo:
            </label>
            <input
              id="report-month"
              type="month"
              value={month}
              onChange={(e) => {
                if (e.target.value) setMonth(e.target.value);
              }}
              className="rounded-full border border-line bg-surface px-4 py-2 text-sm font-medium text-ink focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2.5 sm:min-w-[240px]">
            <label className="text-xs font-semibold text-ink-secondary shrink-0">
              Cơ sở:
            </label>
            <CustomSelect
              value={branchId}
              onChange={setBranchId}
              disabled={isBranchManager}
              aria-label="Chọn cơ sở"
              wrapperClassName="w-full sm:w-56"
              options={branchOptions}
            />
          </div>

          <p className="text-xs text-ink-muted sm:ml-auto">
            Bấm vào từng số liệu hoặc dòng bảng để mở danh sách học viên tương ứng.
          </p>
        </div>
      </Card>

      {exportError && (
        <div className="rounded-card bg-rose-50 border border-rose-200 p-4 text-xs md:text-sm text-rose-700 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <AlertTriangleIcon className="h-4 w-4 shrink-0" />
            <span>{exportError}</span>
          </span>
          <button
            type="button"
            onClick={() => setExportError('')}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-card bg-rose-50 border border-rose-200 p-4 text-xs md:text-sm text-rose-700 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <AlertTriangleIcon className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </span>
          <SecondaryButton
            onClick={() => setReloadKey((k) => k + 1)}
            className="px-3.5 py-1.5 text-xs"
          >
            Thử lại
          </SecondaryButton>
        </div>
      )}

      {loading ? (
        <ReportSkeleton />
      ) : report ? (
        <div className="space-y-6">
          {/* 1. Tổng quan nhanh */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Học viên đang học"
              value={activeStudents.totalActiveDistinctStudents ?? 0}
              note="Tổng học viên distinct trong tháng"
              icon={<StudentsIcon className="h-4 w-4" />}
              accent="teal"
              to={buildStudentsUrl({ status: 'Active' })}
              ctaLabel="Xem danh sách →"
            />
            <StatCard
              title="Đăng ký mới"
              value={movements.newRegistrationsCount ?? 0}
              note={`Học thử mới: ${movements.newTrialCount ?? 0}`}
              icon={<LeaveRequestIcon className="h-4 w-4" />}
              accent="emerald"
              to={buildStudentsUrl({ movementType: 'newRegistration' })}
              ctaLabel="Xem danh sách →"
            />
            <StatCard
              title="Doanh thu đã thu"
              value={formatCurrency(revenue.paidAmount ?? 0)}
              note={`Còn phải thu: ${formatCurrency(revenue.remainingAmount ?? 0)}`}
              icon={<CoinsIcon className="h-4 w-4" />}
              accent="gold"
              to={buildStudentsUrl({ tuitionStatus: 'unpaid' })}
              ctaLabel="DS chưa đóng →"
            />
            <StatCard
              title="Thiếu dữ liệu"
              value={missingData.totalStudentsWithMissingData ?? 0}
              note="Hồ sơ cần bổ sung thông tin"
              icon={<AlertTriangleIcon className="h-4 w-4" />}
              accent="amber"
              to={buildStudentsUrl({ missingField: 'any' }, { includeMonth: false })}
              ctaLabel="Bổ sung ngay →"
            />
          </div>

          {/* 2. Học viên đang học (Theo khối, Theo giáo viên, Theo ca học) */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base md:text-lg font-bold text-ink">
                1. Học viên đang học ({activeStudents.totalActiveDistinctStudents ?? 0} học viên)
              </h2>
              <Link
                to={buildStudentsUrl({ status: 'Active' })}
                className="text-xs font-semibold text-teal hover:text-gold-active hover:underline"
              >
                Mở toàn bộ học viên đang học →
              </Link>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Theo khối */}
              <Card className="overflow-hidden flex flex-col">
                <div className="border-b border-line bg-surface-subtle px-4 py-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">Theo khối</h3>
                  <span className="text-xs text-ink-muted">{byBlock.length} nhóm</span>
                </div>
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-line text-[11px] uppercase tracking-wider text-ink-muted">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Khối</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Học viên</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {byBlock.length === 0 ? (
                        <tr>
                          <td colSpan={2} className="px-4 py-6 text-center text-xs text-ink-muted">
                            Chưa có dữ liệu theo khối
                          </td>
                        </tr>
                      ) : (
                        byBlock.map((row) => {
                          const code = row.blockCode || UNASSIGNED_BLOCK_CODE;
                          const url = buildStudentsUrl({ blockCode: code });
                          return (
                            <tr
                              key={code}
                              onClick={() => navigate(url)}
                              className="hover:bg-gold-soft/40 cursor-pointer transition-colors"
                            >
                              <td className="px-4 py-2.5">
                                <Badge variant={getBlockBadgeVariant(row.blockCode)}>
                                  {getBlockLabel(row.blockCode, row.blockName)}
                                </Badge>
                              </td>
                              <td className="px-4 py-2.5 text-right font-bold text-teal tabular-nums">
                                {row.studentCount ?? 0}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Theo giáo viên */}
              <Card className="overflow-hidden flex flex-col">
                <div className="border-b border-line bg-surface-subtle px-4 py-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">Theo giáo viên</h3>
                  <span className="text-xs text-ink-muted">{byTeacher.length} giáo viên</span>
                </div>
                <div className="overflow-x-auto flex-1 max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-line text-[11px] uppercase tracking-wider text-ink-muted sticky top-0 bg-surface">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Giáo viên</th>
                        <th className="px-3 py-2.5 font-semibold text-right">Lớp</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Học viên</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {byTeacher.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="px-4 py-6 text-center text-xs text-ink-muted">
                            Chưa có dữ liệu theo giáo viên
                          </td>
                        </tr>
                      ) : (
                        byTeacher.map((row) => {
                          const url = buildStudentsUrl({ teacherId: row.teacherId });
                          return (
                            <tr
                              key={row.teacherId ?? row.teacherName}
                              onClick={() => row.teacherId && navigate(url)}
                              className="hover:bg-gold-soft/40 cursor-pointer transition-colors"
                            >
                              <td className="px-4 py-2.5 font-medium text-ink">
                                {row.teacherName || `GV #${row.teacherId}`}
                              </td>
                              <td className="px-3 py-2.5 text-right text-xs text-ink-secondary tabular-nums">
                                {row.classCount ?? 0}
                              </td>
                              <td className="px-4 py-2.5 text-right font-bold text-teal tabular-nums">
                                {row.studentCount ?? 0}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Theo ca học */}
              <Card className="overflow-hidden flex flex-col">
                <div className="border-b border-line bg-surface-subtle px-4 py-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">Theo ca học</h3>
                  <span className="text-xs text-ink-muted">{byShift.length} ca</span>
                </div>
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-line text-[11px] uppercase tracking-wider text-ink-muted">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Ca học</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Học viên</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {byShift.length === 0 ? (
                        <tr>
                          <td colSpan={2} className="px-4 py-6 text-center text-xs text-ink-muted">
                            Chưa có dữ liệu theo ca học
                          </td>
                        </tr>
                      ) : (
                        byShift.map((row) => {
                          const url = buildStudentsUrl({ shiftCode: row.shiftCode });
                          return (
                            <tr
                              key={row.shiftCode}
                              onClick={() => row.shiftCode && navigate(url)}
                              className="hover:bg-gold-soft/40 cursor-pointer transition-colors"
                            >
                              <td className="px-4 py-2.5">
                                <div className="font-semibold text-ink">
                                  {row.shiftCode} — {row.shiftName}
                                </div>
                                {(row.timeRange || row.shiftCode === 'C1') && (
                                  <div className="text-xs text-ink-muted">
                                    {row.shiftCode === 'C1' ? '14:30–16:00' : row.timeRange}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-2.5 text-right font-bold text-teal tabular-nums">
                                {row.studentCount ?? 0}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          </section>

          {/* 3. Biến động tháng */}
          <section className="space-y-3">
            <h2 className="text-base md:text-lg font-bold text-ink">2. Biến động tháng</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
              {movementCards.map((item) => {
                const inner = (
                  <>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      {item.label}
                    </div>
                    <div className="mt-2 text-2xl font-bold text-teal tabular-nums">
                      {item.value}
                    </div>
                    <div className="mt-1 text-[11px] font-medium text-ink-secondary">
                      {item.hint}
                    </div>
                  </>
                );

                if (!item.to) {
                  return (
                    <div
                      key={item.label}
                      className={`rounded-card border border-line/80 border-l-4 ${item.accent} bg-surface p-4 shadow-card`}
                    >
                      {inner}
                    </div>
                  );
                }

                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    className={`block rounded-card border border-line/80 border-l-4 ${item.accent} bg-surface p-4 shadow-card hover:bg-mint-canvas/50 hover:border-line-strong hover:shadow-card-hover active:scale-[0.99] transition-[transform,box-shadow,border-color,background-color] duration-150`}
                  >
                    {inner}
                  </Link>
                );
              })}
            </div>
          </section>

          {/* 4. Doanh thu theo tháng */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base md:text-lg font-bold text-ink">3. Doanh thu theo tháng</h2>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={buildStudentsUrl({ tuitionStatus: 'paid' })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
                >
                  <span className="inline-flex items-center gap-1">
                    <CheckIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>Đã đóng:</span>
                  </span>
                  <span className="font-bold tabular-nums">{revenue.paidStudentCount ?? 0} HV</span>
                </Link>
                <Link
                  to={buildStudentsUrl({ tuitionStatus: 'unpaid' })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 transition-colors"
                >
                  <span>! Chưa đóng:</span>
                  <span className="font-bold tabular-nums">{revenue.unpaidStudentCount ?? 0} HV</span>
                </Link>
              </div>
            </div>

            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line bg-surface-subtle text-[11px] uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Loại khoản thu</th>
                      <th className="px-4 py-3 font-semibold text-right">Số khoản</th>
                      <th className="px-4 py-3 font-semibold text-right">Tổng phải thu</th>
                      <th className="px-4 py-3 font-semibold text-right">Đã thu</th>
                      <th className="px-4 py-3 font-semibold text-right">Còn phải thu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {byFeeType.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-xs text-ink-muted">
                          Chưa có dữ liệu doanh thu trong tháng này
                        </td>
                      </tr>
                    ) : (
                      byFeeType.map((row) => (
                        <tr key={row.feeType || row.feeTypeName} className="hover:bg-mint-canvas/40">
                          <td className="px-4 py-3 font-semibold text-ink">
                            {row.feeTypeName || row.feeType}
                          </td>
                          <td className="px-4 py-3 text-right text-ink-secondary tabular-nums">
                            {row.count ?? 0}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-ink tabular-nums">
                            {formatCurrency(row.totalAmount ?? 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-emerald-700 tabular-nums">
                            {formatCurrency(row.paidAmount ?? 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-rose-700 tabular-nums">
                            {formatCurrency(row.remainingAmount ?? 0)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="border-t-2 border-line bg-gold-soft/40 font-bold text-ink">
                    <tr>
                      <td className="px-4 py-3">Tổng cộng</td>
                      <td className="px-4 py-3 text-right tabular-nums">{revenue.totalCount ?? 0}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(revenue.totalAmount ?? 0)}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-800 tabular-nums">
                        {formatCurrency(revenue.paidAmount ?? 0)}
                      </td>
                      <td className="px-4 py-3 text-right text-rose-800 tabular-nums">
                        {formatCurrency(revenue.remainingAmount ?? 0)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Card>
          </section>

          {/* 5. Cảnh báo thiếu dữ liệu */}
          <section className="space-y-3">
            <h2 className="text-base md:text-lg font-bold text-ink">
              4. Cảnh báo thiếu dữ liệu
            </h2>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {missingSummaryCards.map((item) => (
                <Link
                  key={item.label}
                  to={item.to}
                  className={`rounded-card border p-4 shadow-xs transition-colors ${item.tone}`}
                >
                  <div className="text-xs font-semibold">{item.label}</div>
                  <div className="mt-1.5 flex items-baseline justify-between">
                    <span className="text-2xl font-bold tabular-nums">{item.value}</span>
                    <span className="text-[11px] font-semibold underline">Mở DS →</span>
                  </div>
                </Link>
              ))}
            </div>

            <Card className="overflow-hidden">
              <div className="border-b border-line bg-surface-subtle px-4 py-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-ink">
                  Danh sách học viên cần bổ sung ({missingDataStudents.length})
                </h3>
                <Link
                  to={buildStudentsUrl({ missingField: 'any' }, { includeMonth: false })}
                  className="text-xs font-semibold text-teal hover:underline"
                >
                  Xem tất cả →
                </Link>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line text-[11px] uppercase tracking-wider text-ink-muted">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Học viên</th>
                      <th className="px-4 py-2.5 font-semibold">Cơ sở</th>
                      <th className="px-4 py-2.5 font-semibold">Trạng thái</th>
                      <th className="px-4 py-2.5 font-semibold">Trường đang thiếu</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {missingDataStudents.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-xs text-emerald-700 font-medium">
                          <span className="inline-flex items-center justify-center gap-1.5">
                            <CheckIcon className="h-4 w-4 shrink-0" />
                            <span>Tất cả học viên đã có đầy đủ SĐT phụ huynh, ngày sinh và ngày đăng ký.</span>
                          </span>
                        </td>
                      </tr>
                    ) : (
                      missingDataStudents.map((stu) => {
                        const statusMeta = getStudentStatusMeta(stu.status);
                        const fields = Array.isArray(stu.missingFields) ? stu.missingFields : [];
                        const targetUrl = buildStudentsUrl(
                          { studentId: stu.studentId, missingField: 'any' },
                          {
                            includeMonth: false,
                            overrideBranchId: stu.branchId ?? branchId,
                          }
                        );
                        return (
                          <tr
                            key={stu.studentId}
                            onClick={() => navigate(targetUrl)}
                            className="hover:bg-gold-soft/40 cursor-pointer transition-colors"
                          >
                            <td className="px-4 py-2.5">
                              <div className="font-semibold text-ink">{stu.fullName}</div>
                              <div className="text-[11px] text-ink-muted">#{stu.studentId}</div>
                            </td>
                            <td className="px-4 py-2.5 text-xs text-ink-secondary">
                              {stu.branchName || '—'}
                            </td>
                            <td className="px-4 py-2.5">
                              <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex flex-wrap gap-1.5">
                                {fields.map((f) => (
                                  <Badge key={f} variant="amber">
                                    {formatMissingFieldLabel(f)}
                                  </Badge>
                                ))}
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <span className="text-xs font-semibold text-teal hover:underline">
                                Bổ sung →
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </section>
        </div>
      ) : null}
    </div>
  );
}
