import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { formatDateTime } from '../utils/formatters';
import { getStoredUser } from '../utils/authStorage';
import ConfirmModal from '../components/ConfirmModal';
import {
  PageHeader,
  Card,
  PrimaryButton,
  SecondaryButton,
  IconButton,
  CustomSelect,
} from '../components/ui';

const MAX_TEXT_LENGTH = 2000;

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

function isFutureYearMonth(year, month, vnNow) {
  return year > vnNow.year || (year === vnNow.year && month > vnNow.month);
}

function getInitials(name) {
  if (!name) return 'HV';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[parts.length - 2].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function sanitizeFileSegment(raw) {
  if (!raw) return 'Lop';
  const cleaned = String(raw)
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/__+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'Lop';
}

function parseFilenameFromContentDisposition(header) {
  if (!header) return null;
  const utf8Match = header.match(/filename\*=UTF-8''([^;\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ''));
    } catch {
      return utf8Match[1].trim().replace(/^"|"$/g, '');
    }
  }
  const simpleMatch = header.match(/filename=([^;\n]+)/i);
  if (simpleMatch?.[1]) {
    return simpleMatch[1].trim().replace(/^"|"$/g, '');
  }
  return null;
}

async function extractApiError(err, fallback) {
  if (!err?.response) {
    return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.';
  }
  let data = err.response.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (typeof data === 'string' && data.trim()) return data;
  if (data?.message) return data.message;
  if (data?.errors && typeof data.errors === 'object') {
    const firstKey = Object.keys(data.errors)[0];
    const msgs = firstKey ? data.errors[firstKey] : null;
    if (Array.isArray(msgs) && msgs.length > 0) return msgs[0];
  }
  if (err.response.status === 403) {
    return 'Bạn không có quyền thực hiện thao tác này.';
  }
  return fallback;
}

function EvaluationStatusBadge({ evaluation }) {
  if (!evaluation) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 whitespace-nowrap">
        <span className="h-1.5 w-1.5 rounded-full bg-slate-400" aria-hidden="true" />
        <span>Chưa đánh giá</span>
      </span>
    );
  }
  if (evaluation.status === 'Draft') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 whitespace-nowrap">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
        <span>Nháp</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
      <span>Đã gửi</span>
    </span>
  );
}

export default function Evaluations() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [currentUser] = useState(() => getStoredUser());
  const role = currentUser?.role || '';
  const isTeacher = role === 'Teacher';

  const vnNow = useMemo(() => getVnCurrentYearMonth(), []);

  const [classes, setClasses] = useState([]);
  const [loadingClasses, setLoadingClasses] = useState(true);

  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedYear, setSelectedYear] = useState(vnNow.year);
  const [selectedMonth, setSelectedMonth] = useState(vnNow.month);

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadedFilterKey, setLoadedFilterKey] = useState('');
  const [pendingDeepLink, setPendingDeepLink] = useState(null);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [exporting, setExporting] = useState(false);

  // Modal state
  const [activeRow, setActiveRow] = useState(null);
  const [achievements, setAchievements] = useState('');
  const [improvements, setImprovements] = useState('');
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);

  const yearOptions = useMemo(() => {
    const startYear = Math.min(2024, vnNow.year - 2);
    const list = [];
    for (let y = vnNow.year; y >= startYear; y -= 1) {
      list.push({ value: String(y), label: `Năm ${y}` });
    }
    return list;
  }, [vnNow.year]);

  const monthOptions = useMemo(() => {
    return Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      const disabled = isFutureYearMonth(selectedYear, m, vnNow);
      return {
        value: String(m),
        label: disabled ? `Tháng ${m} (Tương lai)` : `Tháng ${m}`,
        disabled,
      };
    });
  }, [selectedYear, vnNow]);

  const selectedClassObj = useMemo(
    () => classes.find((c) => String(c.id) === String(selectedClassId)) || null,
    [classes, selectedClassId]
  );

  // Tự ẩn thông báo thành công sau 4 giây
  useEffect(() => {
    if (!successMessage) return undefined;
    const timer = setTimeout(() => setSuccessMessage(''), 4000);
    return () => clearTimeout(timer);
  }, [successMessage]);

  // Đóng modal bằng phím Escape
  useEffect(() => {
    if (!activeRow) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !saving && !confirmSubmitOpen) {
        setActiveRow(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeRow, saving, confirmSubmitOpen]);

  // Tải danh sách lớp học (Backend đã lọc theo vai trò)
  useEffect(() => {
    let ignore = false;
    const fetchClasses = async () => {
      setLoadingClasses(true);
      try {
        const res = await axiosClient.get('/Classes');
        if (!ignore) {
          setClasses(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        if (!ignore) {
          setError(await extractApiError(err, 'Không thể tải danh sách lớp học.'));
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

  // Tải danh sách đánh giá theo lớp + tháng/năm
  useEffect(() => {
    if (!selectedClassId || isFutureYearMonth(selectedYear, selectedMonth, vnNow)) {
      return undefined;
    }

    let ignore = false;
    const fetchEvaluations = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await axiosClient.get(`/Evaluations/class/${selectedClassId}`, {
          params: { year: selectedYear, month: selectedMonth },
        });
        if (!ignore) {
          setRows(Array.isArray(res.data) ? res.data : []);
          setLoadedFilterKey(`${selectedClassId}|${selectedYear}|${selectedMonth}`);
        }
      } catch (err) {
        if (!ignore) {
          setRows([]);
          setError(await extractApiError(err, 'Không thể tải danh sách đánh giá tháng.'));
          setLoadedFilterKey(`${selectedClassId}|${selectedYear}|${selectedMonth}`);
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    fetchEvaluations();
    return () => {
      ignore = true;
    };
  }, [selectedClassId, selectedYear, selectedMonth, vnNow, reloadKey]);

  const handleClassChange = (val) => {
    setSelectedClassId(val);
    if (!val) {
      setRows([]);
      setLoadedFilterKey('');
      setError('');
      setLoading(false);
    }
  };

  const handleYearChange = (val) => {
    const nextYear = Number(val);
    setSelectedYear(nextYear);
    if (isFutureYearMonth(nextYear, selectedMonth, vnNow)) {
      setSelectedMonth(vnNow.month);
    }
  };

  const handleMonthChange = (val) => {
    const nextMonth = Number(val);
    if (isFutureYearMonth(selectedYear, nextMonth, vnNow)) {
      setError('Không thể chọn tháng trong tương lai.');
      return;
    }
    setError('');
    setSelectedMonth(nextMonth);
  };

  const openModalForRow = useCallback((row) => {
    setActiveRow(row);
    setAchievements(row.evaluation?.achievements ?? '');
    setImprovements(row.evaluation?.improvements ?? '');
    setModalError('');
    setConfirmSubmitOpen(false);
  }, []);

  // Áp dụng bộ lọc từ query params (?classId=&year=&month=&evaluationId=) sau khi danh sách lớp đã tải
  useEffect(() => {
    if (loadingClasses) return undefined;

    const paramClassId = searchParams.get('classId')?.trim() || '';
    const paramYear = searchParams.get('year')?.trim() || '';
    const paramMonth = searchParams.get('month')?.trim() || '';
    const paramEvaluationId = searchParams.get('evaluationId')?.trim() || '';

    if (!paramClassId && !paramYear && !paramMonth && !paramEvaluationId) {
      return undefined;
    }

    const timer = setTimeout(() => {
      const isValidClass =
        Boolean(paramClassId) &&
        (classes.some((c) => String(c.id) === String(paramClassId)) ||
          /^\d+$/.test(paramClassId));
      const parsedYear = Number(paramYear);
      const parsedMonth = Number(paramMonth);
      const isValidDate =
        Boolean(paramYear) &&
        Boolean(paramMonth) &&
        Number.isInteger(parsedYear) &&
        parsedYear >= 2000 &&
        Number.isInteger(parsedMonth) &&
        parsedMonth >= 1 &&
        parsedMonth <= 12 &&
        !isFutureYearMonth(parsedYear, parsedMonth, vnNow);

      if (!isValidClass || !isValidDate) {
        setPendingDeepLink(null);
        setSearchParams({}, { replace: true });
        return;
      }

      setSelectedClassId(String(paramClassId));
      setSelectedYear(parsedYear);
      setSelectedMonth(parsedMonth);

      if (paramEvaluationId) {
        setPendingDeepLink({
          classId: String(paramClassId),
          year: parsedYear,
          month: parsedMonth,
          evaluationId: paramEvaluationId,
        });
      } else {
        setPendingDeepLink(null);
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [loadingClasses, classes, searchParams, vnNow, setSearchParams]);

  // Tự động mở modal chi tiết đánh giá khi danh sách của lớp/tháng/năm tương ứng đã tải xong
  useEffect(() => {
    if (!pendingDeepLink || loading) return undefined;
    const expectedKey = `${pendingDeepLink.classId}|${pendingDeepLink.year}|${pendingDeepLink.month}`;
    if (loadedFilterKey !== expectedKey) return undefined;

    const timer = setTimeout(() => {
      const matchedRow = rows.find(
        (row) => String(row.evaluation?.id) === String(pendingDeepLink.evaluationId)
      );
      if (matchedRow) {
        openModalForRow(matchedRow);
      }
      setPendingDeepLink(null);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('evaluationId');
          return next;
        },
        { replace: true }
      );
    }, 0);

    return () => clearTimeout(timer);
  }, [pendingDeepLink, loading, loadedFilterKey, rows, openModalForRow, setSearchParams]);

  const closeModal = () => {
    if (saving) return;
    setActiveRow(null);
    setModalError('');
    setConfirmSubmitOpen(false);
  };

  const submitEvaluation = async (shouldSubmit) => {
    if (!activeRow || !isTeacher) return;

    if (isFutureYearMonth(selectedYear, selectedMonth, vnNow)) {
      setModalError('Không thể đánh giá cho tháng trong tương lai.');
      return;
    }

    const trimmedAchievements = achievements.trim();
    const trimmedImprovements = improvements.trim();

    if (shouldSubmit && !trimmedAchievements && !trimmedImprovements) {
      setModalError('Vui lòng nhập ít nhất Thành tựu hoặc Cần cải thiện trước khi gửi đánh giá.');
      return;
    }

    setSaving(true);
    setModalError('');
    try {
      let res;
      if (activeRow.evaluation?.id) {
        res = await axiosClient.put(`/Evaluations/${activeRow.evaluation.id}`, {
          achievements: trimmedAchievements || null,
          improvements: trimmedImprovements || null,
          submit: shouldSubmit,
        });
      } else {
        res = await axiosClient.post('/Evaluations', {
          studentClassId: activeRow.studentClassId,
          year: selectedYear,
          month: selectedMonth,
          achievements: trimmedAchievements || null,
          improvements: trimmedImprovements || null,
          submit: shouldSubmit,
        });
      }

      const savedEval = res.data;
      setRows((prev) =>
        prev.map((r) =>
          r.studentClassId === activeRow.studentClassId
            ? { ...r, evaluation: savedEval }
            : r
        )
      );
      setConfirmSubmitOpen(false);
      setActiveRow(null);
      setSuccessMessage(
        shouldSubmit
          ? `Đã gửi đánh giá tháng ${selectedMonth}/${selectedYear} cho học viên ${activeRow.studentName}.`
          : `Đã lưu nháp đánh giá cho học viên ${activeRow.studentName}.`
      );
    } catch (err) {
      setConfirmSubmitOpen(false);
      setModalError(await extractApiError(err, 'Không thể lưu đánh giá. Vui lòng thử lại.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRequestSubmit = () => {
    if (isFutureYearMonth(selectedYear, selectedMonth, vnNow)) {
      setModalError('Không thể đánh giá cho tháng trong tương lai.');
      return;
    }
    if (!achievements.trim() && !improvements.trim()) {
      setModalError('Vui lòng nhập ít nhất Thành tựu hoặc Cần cải thiện trước khi gửi đánh giá.');
      return;
    }
    setModalError('');
    setConfirmSubmitOpen(true);
  };

  const handleExportExcel = async () => {
    if (!selectedClassId || exporting) return;
    if (isFutureYearMonth(selectedYear, selectedMonth, vnNow)) {
      setError('Không thể xuất đánh giá cho tháng trong tương lai.');
      return;
    }

    setExporting(true);
    setError('');
    try {
      const res = await axiosClient.get('/Evaluations/export', {
        params: {
          classId: selectedClassId,
          year: selectedYear,
          month: selectedMonth,
        },
        responseType: 'blob',
      });

      const fallbackCode = sanitizeFileSegment(
        selectedClassObj?.courseCode || selectedClassObj?.className || `Lop_${selectedClassId}`
      );
      const fallbackFilename = `DanhGia_${fallbackCode}_${selectedYear}_${selectedMonth}.xlsx`;
      const headerFilename = parseFilenameFromContentDisposition(
        res.headers?.['content-disposition']
      );
      const fileName = headerFilename || fallbackFilename;

      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(await extractApiError(err, 'Không thể xuất file Excel. Vui lòng thử lại.'));
    } finally {
      setExporting(false);
    }
  };

  const isModalReadOnly = !isTeacher || activeRow?.evaluation?.status === 'Submitted';

  const summary = useMemo(() => {
    const total = rows.length;
    const submitted = rows.filter((r) => r.evaluation?.status === 'Submitted').length;
    const draft = rows.filter((r) => r.evaluation?.status === 'Draft').length;
    const pending = total - submitted - draft;
    return { total, submitted, draft, pending };
  }, [rows]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Nghiệp vụ đào tạo"
        title="Đánh giá hàng tháng"
        description={
          isTeacher
            ? 'Ghi nhận thành tựu và điểm cần cải thiện hàng tháng cho học viên các lớp bạn phụ trách.'
            : 'Theo dõi tình trạng và xem chi tiết đánh giá hàng tháng của học viên theo từng lớp.'
        }
        actions={
          selectedClassId ? (
            <PrimaryButton
              type="button"
              onClick={handleExportExcel}
              disabled={exporting}
              className="min-h-[44px]"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              <span>{exporting ? 'Đang xuất...' : 'Xuất Excel'}</span>
            </PrimaryButton>
          ) : null
        }
      />

      {/* Bộ lọc lớp học, tháng & năm */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-6">
            <label
              htmlFor="eval-filter-class"
              className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
            >
              Lớp học
            </label>
            <CustomSelect
              id="eval-filter-class"
              value={selectedClassId}
              disabled={loadingClasses}
              onChange={handleClassChange}
              className="min-h-[44px]"
              options={[
                {
                  value: '',
                  label: loadingClasses ? 'Đang tải danh sách lớp...' : '-- Chọn lớp học --',
                },
                ...classes.map((c) => ({
                  value: String(c.id),
                  label: `${c.className}${c.branchName ? ` - ${c.branchName}` : ''}`,
                })),
              ]}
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
              onChange={handleMonthChange}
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
              onChange={handleYearChange}
              className="min-h-[44px]"
              options={yearOptions}
            />
          </div>
        </div>
      </Card>

      {/* Thông báo thành công */}
      {successMessage && (
        <div className="rounded-card border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 flex items-center justify-between gap-3">
          <span>✅ {successMessage}</span>
          <button
            type="button"
            onClick={() => setSuccessMessage('')}
            className="text-emerald-700 hover:text-emerald-900 text-xs font-semibold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Lỗi */}
      {error && (
        <div className="rounded-card border border-rose-200 bg-rose-50 p-4 text-rose-800 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <span>⚠️ {error}</span>
          {selectedClassId && !isFutureYearMonth(selectedYear, selectedMonth, vnNow) && (
            <SecondaryButton
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="min-h-[44px] !text-xs"
            >
              Thử lại
            </SecondaryButton>
          )}
        </div>
      )}

      {/* Chưa chọn lớp */}
      {!selectedClassId && !error && (
        <Card className="px-6 py-12 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gold-soft text-2xl">
            🌟
          </div>
          <h3 className="text-base font-bold text-ink">
            Vui lòng chọn lớp học để xem đánh giá hàng tháng
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
            Chọn một lớp học và tháng/năm ở thanh lọc phía trên để xem danh sách học viên đang học và trạng thái đánh giá.
          </p>
        </Card>
      )}

      {/* Đang tải */}
      {selectedClassId && loading && (
        <Card className="p-4 space-y-2">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="animate-pulse bg-surface-subtle rounded-lg h-12 w-full"
            />
          ))}
        </Card>
      )}

      {/* Lớp chưa có học viên đang học */}
      {selectedClassId && !loading && !error && rows.length === 0 && (
        <Card className="px-6 py-12 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-surface-subtle text-2xl">
            🎓
          </div>
          <h3 className="text-base font-bold text-ink">
            Lớp chưa có học viên đang theo học
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
            Không có học viên nào ở trạng thái đang học trong lớp này để đánh giá cho tháng {selectedMonth}/{selectedYear}.
          </p>
        </Card>
      )}

      {/* Tóm tắt nhanh & Danh sách học viên */}
      {selectedClassId && !loading && !error && rows.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 font-medium text-ink">
              Tổng: <strong className="tabular-nums">{summary.total}</strong> học viên
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
              Đã gửi: <strong className="tabular-nums">{summary.submitted}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-medium text-amber-800">
              Nháp: <strong className="tabular-nums">{summary.draft}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 font-medium text-slate-600">
              Chưa đánh giá: <strong className="tabular-nums">{summary.pending}</strong>
            </span>
          </div>

          {/* Bảng Desktop (>= 1024px) */}
          <Card className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th className="py-3.5 px-4">Họ tên</th>
                    <th className="py-3.5 px-4">Trạng thái</th>
                    <th className="py-3.5 px-4">Giáo viên đánh giá</th>
                    <th className="py-3.5 px-4">Cập nhật lúc</th>
                    <th className="py-3.5 px-4 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60 text-sm">
                  {rows.map((row) => {
                    const ev = row.evaluation;
                    return (
                      <tr
                        key={row.studentClassId}
                        className="hover:bg-mint-canvas/60 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold-soft text-xs font-bold text-teal border border-gold/30">
                              {getInitials(row.studentName)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-ink text-sm truncate">
                                {row.studentName}
                              </p>
                              <p className="text-[11px] text-ink-muted font-mono">
                                #STU-{row.studentId}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <EvaluationStatusBadge evaluation={ev} />
                        </td>
                        <td className="py-3.5 px-4 text-ink-secondary">
                          {ev?.teacherName || '—'}
                        </td>
                        <td className="py-3.5 px-4 text-ink-secondary tabular-nums">
                          {ev?.updatedAt ? formatDateTime(ev.updatedAt) : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {isTeacher ? (
                            !ev ? (
                              <PrimaryButton
                                type="button"
                                onClick={() => openModalForRow(row)}
                                className="!px-4 !py-1.5 !text-xs min-h-[36px]"
                              >
                                Viết đánh giá
                              </PrimaryButton>
                            ) : ev.status === 'Draft' ? (
                              <SecondaryButton
                                type="button"
                                onClick={() => openModalForRow(row)}
                                className="!px-4 !py-1.5 !text-xs min-h-[36px]"
                              >
                                Sửa nháp
                              </SecondaryButton>
                            ) : (
                              <SecondaryButton
                                type="button"
                                onClick={() => openModalForRow(row)}
                                className="!px-4 !py-1.5 !text-xs min-h-[36px]"
                              >
                                Xem chi tiết
                              </SecondaryButton>
                            )
                          ) : ev ? (
                            <SecondaryButton
                              type="button"
                              onClick={() => openModalForRow(row)}
                              className="!px-4 !py-1.5 !text-xs min-h-[36px]"
                            >
                              Xem chi tiết
                            </SecondaryButton>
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

          {/* Danh sách Mobile / Tablet (< 1024px) */}
          <div className="lg:hidden space-y-3">
            {rows.map((row) => {
              const ev = row.evaluation;
              return (
                <Card key={row.studentClassId} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-soft text-xs font-bold text-teal border border-gold/30">
                        {getInitials(row.studentName)}
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-ink text-sm truncate">
                          {row.studentName}
                        </p>
                        <p className="text-[11px] text-ink-muted font-mono">
                          #STU-{row.studentId}
                        </p>
                      </div>
                    </div>
                    <EvaluationStatusBadge evaluation={ev} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-ink-secondary border-t border-line/60 pt-2.5">
                    <div>
                      <span className="block text-[11px] text-ink-muted">Giáo viên</span>
                      <span className="font-medium text-ink">{ev?.teacherName || '—'}</span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-ink-muted">Cập nhật lúc</span>
                      <span className="font-medium text-ink tabular-nums">
                        {ev?.updatedAt ? formatDateTime(ev.updatedAt) : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-1">
                    {isTeacher ? (
                      !ev ? (
                        <PrimaryButton
                          type="button"
                          onClick={() => openModalForRow(row)}
                          className="w-full min-h-[44px]"
                        >
                          Viết đánh giá
                        </PrimaryButton>
                      ) : ev.status === 'Draft' ? (
                        <SecondaryButton
                          type="button"
                          onClick={() => openModalForRow(row)}
                          className="w-full min-h-[44px]"
                        >
                          Sửa nháp
                        </SecondaryButton>
                      ) : (
                        <SecondaryButton
                          type="button"
                          onClick={() => openModalForRow(row)}
                          className="w-full min-h-[44px]"
                        >
                          Xem chi tiết
                        </SecondaryButton>
                      )
                    ) : ev ? (
                      <SecondaryButton
                        type="button"
                        onClick={() => openModalForRow(row)}
                        className="w-full min-h-[44px]"
                      >
                        Xem chi tiết
                      </SecondaryButton>
                    ) : (
                      <p className="text-center text-xs text-ink-muted py-2">
                        Giáo viên chưa viết đánh giá tháng này
                      </p>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Modal Viết / Xem chi tiết đánh giá */}
      {activeRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <div
            className="fixed inset-0 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
            onClick={closeModal}
            aria-hidden="true"
          />

          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Đánh giá tháng ${selectedMonth}/${selectedYear} - ${activeRow.studentName}`}
            className="relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-card-lg bg-surface border border-line/60 shadow-modal modal-panel"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-line/60 px-5 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base md:text-lg font-bold text-ink truncate">
                    {activeRow.studentName}
                  </h2>
                  <EvaluationStatusBadge evaluation={activeRow.evaluation} />
                </div>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {selectedClassObj?.className || `Lớp #${selectedClassId}`} • Tháng {selectedMonth}/{selectedYear}
                </p>
              </div>
              <IconButton
                variant="neutral"
                onClick={closeModal}
                disabled={saving}
                title="Đóng"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </IconButton>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {modalError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
                  ⚠️ {modalError}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="eval-achievements"
                    className="block text-xs font-semibold text-ink"
                  >
                    Thành tựu của bé
                  </label>
                  <span className="text-[11px] text-ink-muted tabular-nums">
                    {achievements.length}/{MAX_TEXT_LENGTH}
                  </span>
                </div>
                <textarea
                  id="eval-achievements"
                  rows={4}
                  maxLength={MAX_TEXT_LENGTH}
                  readOnly={isModalReadOnly}
                  disabled={isModalReadOnly}
                  placeholder={
                    isModalReadOnly
                      ? 'Không có nội dung'
                      : 'Ghi nhận những tiến bộ, điểm mạnh, sự tích cực của bé trong tháng...'
                  }
                  value={achievements}
                  onChange={(e) => {
                    setAchievements(e.target.value);
                    if (modalError) setModalError('');
                  }}
                  className="w-full rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:text-ink-secondary disabled:cursor-default"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="eval-improvements"
                    className="block text-xs font-semibold text-ink"
                  >
                    Bé cần cải thiện
                  </label>
                  <span className="text-[11px] text-ink-muted tabular-nums">
                    {improvements.length}/{MAX_TEXT_LENGTH}
                  </span>
                </div>
                <textarea
                  id="eval-improvements"
                  rows={4}
                  maxLength={MAX_TEXT_LENGTH}
                  readOnly={isModalReadOnly}
                  disabled={isModalReadOnly}
                  placeholder={
                    isModalReadOnly
                      ? 'Không có nội dung'
                      : 'Gợi ý những kỹ năng, thói quen hoặc nội dung bé cần rèn luyện thêm...'
                  }
                  value={improvements}
                  onChange={(e) => {
                    setImprovements(e.target.value);
                    if (modalError) setModalError('');
                  }}
                  className="w-full rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:text-ink-secondary disabled:cursor-default"
                />
              </div>

              {activeRow.evaluation && (
                <div className="rounded-xl border border-line/60 bg-surface-subtle/70 px-4 py-3 text-xs text-ink-secondary space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-ink-muted">Giáo viên đánh giá:</span>
                    <span className="font-medium text-ink">
                      {activeRow.evaluation.teacherName || '—'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-ink-muted">Cập nhật lần cuối:</span>
                    <span className="font-medium text-ink tabular-nums">
                      {formatDateTime(activeRow.evaluation.updatedAt)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line/60 px-5 py-4 bg-surface-subtle/60">
              <SecondaryButton
                type="button"
                onClick={closeModal}
                disabled={saving}
                className="min-h-[44px]"
              >
                Đóng
              </SecondaryButton>

              {!isModalReadOnly && (
                <>
                  <SecondaryButton
                    type="button"
                    onClick={() => submitEvaluation(false)}
                    disabled={saving}
                    className="min-h-[44px]"
                  >
                    {saving ? 'Đang lưu...' : 'Lưu nháp'}
                  </SecondaryButton>
                  <PrimaryButton
                    type="button"
                    onClick={handleRequestSubmit}
                    disabled={saving}
                    className="min-h-[44px]"
                  >
                    {saving ? 'Đang gửi...' : 'Gửi đánh giá'}
                  </PrimaryButton>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal xác nhận trước khi gửi đánh giá */}
      <ConfirmModal
        open={confirmSubmitOpen}
        title="Xác nhận gửi đánh giá"
        message={
          activeRow
            ? `Sau khi gửi đánh giá tháng ${selectedMonth}/${selectedYear} cho học viên ${activeRow.studentName}, bạn sẽ không thể chỉnh sửa lại nội dung này.\n\nBạn có chắc chắn muốn gửi ngay?`
            : ''
        }
        confirmText={saving ? 'Đang gửi...' : 'Xác nhận gửi'}
        cancelText="Quay lại"
        onConfirm={() => submitEvaluation(true)}
        onCancel={() => !saving && setConfirmSubmitOpen(false)}
      />
    </div>
  );
}
