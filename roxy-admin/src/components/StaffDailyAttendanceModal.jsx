import { useState, useEffect, useMemo } from 'react';
import axiosClient from '../api/axiosClient';
import { getLocalTodayISO } from '../utils/formatters';
import { getPositionMeta } from '../utils/personnelPositions';
import { buildAttendancePdfFallbackName, downloadPdfFromApi } from '../utils/pdfExport';
import { PrimaryButton, SecondaryButton, Badge } from './ui';
import {
  AlertTriangleIcon,
  CalendarIcon,
  CheckIcon,
  CloseIcon,
  LeaveRequestIcon,
  LockIcon,
  RefreshIcon,
  XCircleIcon,
} from './RoxyIcons';

const WEEKDAY_HEADERS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

const STATUS_OPTIONS = [
  {
    value: 'Present',
    label: 'Có mặt',
    shortLabel: 'Có mặt',
    icon: <CheckIcon className="h-3.5 w-3.5" />,
    cellClass: 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100/80',
    dotClass: 'bg-emerald-500',
    btnActiveClass: 'bg-emerald-600 border-emerald-600 text-white shadow-xs',
    btnIdleClass: 'bg-surface border-line text-ink-secondary hover:border-emerald-300 hover:bg-emerald-50/60',
  },
  {
    value: 'ExcusedAbsent',
    label: 'Nghỉ có phép',
    shortLabel: 'Có phép',
    icon: <LeaveRequestIcon className="h-3.5 w-3.5" />,
    cellClass: 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100/80',
    dotClass: 'bg-amber-500',
    btnActiveClass: 'bg-amber-500 border-amber-500 text-white shadow-xs',
    btnIdleClass: 'bg-surface border-line text-ink-secondary hover:border-amber-300 hover:bg-amber-50/60',
  },
  {
    value: 'UnexcusedAbsent',
    label: 'Nghỉ không phép',
    shortLabel: 'Không phép',
    icon: <CloseIcon className="h-3.5 w-3.5" />,
    cellClass: 'bg-rose-50 border-rose-300 text-rose-900 hover:bg-rose-100/80',
    dotClass: 'bg-rose-500',
    btnActiveClass: 'bg-rose-600 border-rose-600 text-white shadow-xs',
    btnIdleClass: 'bg-surface border-line text-ink-secondary hover:border-rose-300 hover:bg-rose-50/60',
  },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function buildDateISO(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function formatVietnameseDate(dateISO) {
  if (!dateISO) return '';
  const [y, m, d] = dateISO.split('-').map(Number);
  if (!y || !m || !d) return dateISO;
  const dt = new Date(y, m - 1, d);
  const weekdays = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  return `${weekdays[dt.getDay()]}, ${pad2(d)}/${pad2(m)}/${y}`;
}

function extractApiError(err, fallback) {
  if (!err?.response) {
    return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.';
  }
  const data = err.response.data;
  if (typeof data === 'string' && data.trim()) return data;
  if (data?.message) return data.message;
  if (data?.errors && typeof data.errors === 'object') {
    const msgs = Object.values(data.errors).flat().filter(Boolean);
    if (msgs.length > 0) return msgs.join(' ');
  }
  return fallback;
}

export default function StaffDailyAttendanceModal({
  staff,
  year,
  month,
  onClose,
  onSaved,
}) {
  const todayISO = useMemo(() => getLocalTodayISO(), []);
  const daysInMonth = useMemo(() => new Date(year, month, 0).getDate(), [year, month]);
  const startOffset = useMemo(() => {
    const firstDay = new Date(year, month - 1, 1).getDay();
    return (firstDay + 6) % 7; // T2 = 0 ... CN = 6
  }, [year, month]);

  const firstDateOfMonth = useMemo(() => buildDateISO(year, month, 1), [year, month]);
  const isEntireMonthFuture = firstDateOfMonth > todayISO;

  const defaultSelectedDate = useMemo(() => {
    const prefix = `${year}-${pad2(month)}-`;
    if (todayISO.startsWith(prefix)) return todayISO;
    if (firstDateOfMonth > todayISO) return null;
    return firstDateOfMonth;
  }, [year, month, todayISO, firstDateOfMonth]);

  const [selectedDate, setSelectedDate] = useState(defaultSelectedDate);
  const [initialMap, setInitialMap] = useState({});
  const [draftMap, setDraftMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfError, setPdfError] = useState('');

  // Tải lịch chấm công trong tháng của nhân sự
  useEffect(() => {
    let ignore = false;
    const loadRecords = async () => {
      setLoading(true);
      setLoadError('');
      setSaveError('');
      try {
        const res = await axiosClient.get(
          `/staff-daily-attendances/user/${staff.userId}`,
          { params: { year, month } }
        );
        if (ignore) return;
        const records = Array.isArray(res.data?.records) ? res.data.records : [];
        const map = {};
        records.forEach((r) => {
          const dateKey = r.workDate ? String(r.workDate).slice(0, 10) : '';
          if (dateKey && r.status) {
            map[dateKey] = {
              status: r.status,
              note: r.note || '',
            };
          }
        });
        setInitialMap(map);
        setDraftMap(map);
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi tải chấm công nhân sự:', err);
          setLoadError(
            extractApiError(err, 'Không thể tải dữ liệu chấm công chi tiết của nhân sự.')
          );
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    loadRecords();
    return () => {
      ignore = true;
    };
  }, [staff.userId, year, month]);

  // Đóng bằng phím Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [saving, onClose]);

  const allDatesInMonth = useMemo(
    () => Array.from({ length: daysInMonth }, (_, i) => buildDateISO(year, month, i + 1)),
    [year, month, daysInMonth]
  );

  // Danh sách các ngày có thay đổi so với dữ liệu gốc từ server (chỉ tính hôm nay và ngày đã qua)
  const changedItems = useMemo(() => {
    const list = [];
    allDatesInMonth.forEach((dateStr) => {
      if (dateStr > todayISO) return;
      const init = initialMap[dateStr];
      const curr = draftMap[dateStr];
      const initStatus = init?.status || null;
      const currStatus = curr?.status || null;
      const initNote = initStatus ? (init?.note || '').trim() : '';
      const currNote = currStatus ? (curr?.note || '').trim() : '';

      if (initStatus !== currStatus || initNote !== currNote) {
        list.push({
          workDate: dateStr,
          status: currStatus,
          note: currStatus ? (currNote || null) : null,
        });
      }
    });
    return list;
  }, [allDatesInMonth, todayISO, initialMap, draftMap]);

  const changedDateSet = useMemo(
    () => new Set(changedItems.map((i) => i.workDate)),
    [changedItems]
  );

  // Thống kê live theo bản nháp
  const draftCounts = useMemo(() => {
    const counts = { Present: 0, ExcusedAbsent: 0, UnexcusedAbsent: 0 };
    allDatesInMonth.forEach((dateStr) => {
      const st = draftMap[dateStr]?.status;
      if (st && counts[st] !== undefined) {
        counts[st] += 1;
      }
    });
    return counts;
  }, [allDatesInMonth, draftMap]);

  const isSelectedDateFuture = !selectedDate || selectedDate > todayISO;
  const currentDayEntry =
    selectedDate && draftMap[selectedDate]
      ? draftMap[selectedDate]
      : { status: null, note: '' };
  const posMeta = getPositionMeta(staff.position);

  const handleSelectStatus = (nextStatus) => {
    if (!selectedDate || selectedDate > todayISO) return;
    setSaveError('');
    setDraftMap((prev) => {
      if (!nextStatus) {
        const next = { ...prev };
        delete next[selectedDate];
        return next;
      }
      return {
        ...prev,
        [selectedDate]: {
          status: nextStatus,
          note: prev[selectedDate]?.note || '',
        },
      };
    });
  };

  const handleNoteChange = (nextNote) => {
    if (!selectedDate || selectedDate > todayISO) return;
    setSaveError('');
    setDraftMap((prev) => {
      const existing = prev[selectedDate];
      if (!existing?.status) return prev;
      return {
        ...prev,
        [selectedDate]: {
          ...existing,
          note: nextNote,
        },
      };
    });
  };

  const handleSave = async () => {
    if (saving || changedItems.length === 0) return;
    setSaving(true);
    setSaveError('');
    try {
      const res = await axiosClient.post('/staff-daily-attendances', {
        userId: staff.userId,
        items: changedItems,
      });
      onSaved(
        res.data?.message ||
          `Đã lưu chấm công tháng ${month}/${year} cho ${staff.fullName}.`
      );
    } catch (err) {
      console.error('Lỗi lưu chấm công nhân sự:', err);
      setSaveError(extractApiError(err, 'Không thể lưu chấm công. Vui lòng thử lại.'));
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    const targetUserId = staff?.userId ?? staff?.id;
    if (!targetUserId || exportingPdf) return;
    setExportingPdf(true);
    setPdfError('');
    try {
      await downloadPdfFromApi(`/attendance-export/user/${targetUserId}/pdf`, {
        params: { year, month },
        fallbackFilename: buildAttendancePdfFallbackName(
          year,
          month,
          staff?.fullName || 'NhanSu'
        ),
        fallbackError: 'Không thể xuất file PDF chấm công nhân sự.',
      });
    } catch (err) {
      setPdfError(err?.message || 'Không thể xuất file PDF chấm công nhân sự.');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="staff-attendance-modal-title"
        className="relative w-full sm:max-w-2xl max-h-[92vh] flex flex-col bg-surface rounded-t-card-lg sm:rounded-card-lg border border-line/60 shadow-modal overflow-hidden modal-panel pb-[env(safe-area-inset-bottom,0px)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-line bg-surface-subtle/70 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                id="staff-attendance-modal-title"
                className="text-base sm:text-lg font-bold text-ink truncate"
              >
                {staff.fullName}
              </h2>
              <Badge variant={posMeta.badgeVariant}>{posMeta.label}</Badge>
            </div>
            <p className="text-xs text-ink-secondary mt-1">
              Chấm ngày công tháng <strong className="text-teal">{month}/{year}</strong>
              {staff.branchName ? ` • ${staff.branchName}` : ''}
              {staff.phoneNumber ? ` • ${staff.phoneNumber}` : ''}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Đóng lịch chấm công"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-mint-canvas hover:text-ink transition-colors cursor-pointer disabled:opacity-50"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-14 text-ink-muted">
              <div className="w-8 h-8 border-3 border-teal border-t-transparent rounded-full animate-spin mb-3" />
              <p className="text-sm font-medium">Đang tải lịch chấm công tháng {month}/{year}...</p>
            </div>
          ) : loadError ? (
            <div className="flex items-start gap-2 rounded-card border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{loadError}</span>
            </div>
          ) : (
            <>
              {/* Thống kê nhanh tháng đang chỉnh */}
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-card border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                  <p className="text-[11px] font-semibold text-emerald-800">Ngày công</p>
                  <p className="text-lg font-bold text-emerald-700 tabular-nums">
                    {draftCounts.Present}
                  </p>
                </div>
                <div className="rounded-card border border-amber-200 bg-amber-50/70 px-3 py-2">
                  <p className="text-[11px] font-semibold text-amber-900">Nghỉ có phép</p>
                  <p className="text-lg font-bold text-amber-800 tabular-nums">
                    {draftCounts.ExcusedAbsent}
                  </p>
                </div>
                <div className="rounded-card border border-rose-200 bg-rose-50/70 px-3 py-2">
                  <p className="text-[11px] font-semibold text-rose-800">Nghỉ không phép</p>
                  <p className="text-lg font-bold text-rose-700 tabular-nums">
                    {draftCounts.UnexcusedAbsent}
                  </p>
                </div>
              </div>

              {/* Lưới lịch tháng T2–CN */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="text-xs text-ink-muted">
                    Chỉ chấm công cho hôm nay và các ngày đã qua.
                  </p>
                  {isEntireMonthFuture && (
                    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                      Tháng chưa tới
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  {WEEKDAY_HEADERS.map((wd) => (
                    <div key={wd} className="py-1">
                      {wd}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {Array.from({ length: startOffset }).map((_, idx) => (
                    <div key={`empty-${idx}`} className="h-12 sm:h-14 rounded-xl bg-surface-subtle/40" />
                  ))}

                  {allDatesInMonth.map((dateStr, idx) => {
                    const dayNum = idx + 1;
                    const isFuture = dateStr > todayISO;
                    const entry = draftMap[dateStr];
                    const statusOpt = STATUS_OPTIONS.find((o) => o.value === entry?.status);
                    const isSelected = !isFuture && selectedDate === dateStr;
                    const isToday = todayISO === dateStr;
                    const isChanged = !isFuture && changedDateSet.has(dateStr);
                    const hasNote = Boolean(entry?.status && entry?.note?.trim());

                    return (
                      <button
                        key={dateStr}
                        type="button"
                        disabled={isFuture}
                        aria-disabled={isFuture}
                        onClick={() => {
                          if (isFuture) return;
                          setSelectedDate(dateStr);
                        }}
                        className={`relative h-12 sm:h-14 rounded-xl border p-1.5 flex flex-col items-center justify-center transition-[background-color,border-color,transform] duration-150 ${
                          isFuture
                            ? 'bg-surface-subtle/60 border-line/60 text-ink-muted opacity-40 cursor-not-allowed'
                            : `active:scale-[0.97] cursor-pointer ${
                                statusOpt
                                  ? statusOpt.cellClass
                                  : 'bg-surface border-line text-ink hover:bg-mint-canvas/60'
                              }`
                        } ${isSelected ? 'ring-2 ring-teal border-teal z-10' : ''}`}
                        title={
                          isFuture
                            ? `${formatVietnameseDate(dateStr)} — Chưa tới ngày (chỉ chấm công cho hôm nay và các ngày đã qua)`
                            : `${formatVietnameseDate(dateStr)}${statusOpt ? ` — ${statusOpt.label}` : ' — Chưa chấm'}`
                        }
                      >
                        <span
                          className={`text-xs sm:text-sm font-bold tabular-nums leading-none ${
                            isToday ? 'underline decoration-gold decoration-2 underline-offset-2' : ''
                          }`}
                        >
                          {dayNum}
                        </span>

                        {statusOpt ? (
                          <span className="mt-1 flex items-center gap-1">
                            <span className={`h-1.5 w-1.5 rounded-full ${statusOpt.dotClass}`} />
                            <span className="hidden sm:inline text-[10px] font-semibold leading-none truncate max-w-[54px]">
                              {statusOpt.shortLabel}
                            </span>
                          </span>
                        ) : (
                          <span className="mt-1 text-[10px] text-ink-muted/60 leading-none">—</span>
                        )}

                        {isChanged && (
                          <span
                            className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-gold"
                            title="Chưa lưu"
                          />
                        )}
                        {hasNote && (
                          <span
                            className="absolute top-0.5 left-1 text-[9px] leading-none"
                            aria-label="Có ghi chú"
                          >
                            •
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Panel chấm công cho ngày đang chọn */}
              {isSelectedDateFuture ? (
                <div className="flex items-center justify-center gap-2 rounded-card border border-line bg-surface-subtle/70 p-4 text-center text-xs sm:text-sm text-ink-secondary">
                  <LockIcon className="h-4 w-4 shrink-0 text-ink-muted" />
                  <span>Tháng {month}/{year} chưa tới. Chỉ chấm công cho hôm nay và các ngày đã qua.</span>
                </div>
              ) : (
                <div className="rounded-card border border-line bg-mint-canvas/50 p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
                      <CalendarIcon className="h-4 w-4 text-teal shrink-0" />
                      <span>{formatVietnameseDate(selectedDate)}</span>
                    </p>
                    {currentDayEntry.status ? (
                      <Badge
                        variant={
                          currentDayEntry.status === 'Present'
                            ? 'emerald'
                            : currentDayEntry.status === 'ExcusedAbsent'
                              ? 'amber'
                              : 'rose'
                        }
                      >
                        {STATUS_OPTIONS.find((o) => o.value === currentDayEntry.status)?.label}
                      </Badge>
                    ) : (
                      <Badge variant="neutral">Chưa chấm</Badge>
                    )}
                  </div>

                  {/* 4 nút chọn trạng thái */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {STATUS_OPTIONS.map((opt) => {
                      const active = currentDayEntry.status === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={saving}
                          onClick={() => handleSelectStatus(opt.value)}
                          className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] cursor-pointer disabled:opacity-60 ${
                            active ? opt.btnActiveClass : opt.btnIdleClass
                          }`}
                        >
                          <span>{opt.icon}</span>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      disabled={saving || !currentDayEntry.status}
                      onClick={() => handleSelectStatus(null)}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-line bg-surface text-xs font-semibold text-ink-secondary hover:bg-surface-subtle hover:border-line-strong active:scale-[0.98] transition-[background-color,border-color,transform] duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5"
                    >
                      <RefreshIcon className="h-3.5 w-3.5" />
                      <span>Xóa chấm</span>
                    </button>
                  </div>

                  {/* Ghi chú cho ngày đang chọn */}
                  <div>
                    <label
                      htmlFor="staff-daily-note"
                      className="block text-xs font-semibold text-ink-secondary mb-1"
                    >
                      Ghi chú ngày {selectedDate.slice(8, 10)}/{selectedDate.slice(5, 7)}{' '}
                      <span className="font-normal text-ink-muted">(tùy chọn)</span>
                    </label>
                    <input
                      id="staff-daily-note"
                      type="text"
                      maxLength={500}
                      disabled={saving || !currentDayEntry.status}
                      value={currentDayEntry.note || ''}
                      onChange={(e) => handleNoteChange(e.target.value)}
                      placeholder={
                        currentDayEntry.status
                          ? 'VD: Nghỉ khám bệnh, trực sự kiện cơ sở...'
                          : 'Chọn trạng thái chấm công trước để nhập ghi chú'
                      }
                      className="w-full rounded-full border border-line bg-surface px-4 py-2 text-xs sm:text-sm text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              )}

              {saveError && (
                <div className="rounded-card border border-rose-200 bg-rose-50 p-3 text-xs sm:text-sm text-rose-800 flex items-start gap-2">
                  <XCircleIcon className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                  <span>{saveError}</span>
                </div>
              )}
            </>
          )}
        </div>

        {pdfError && (
          <div className="mx-5 sm:mx-6 mb-3 rounded-card border border-rose-200 bg-rose-50 p-3 text-xs sm:text-sm text-rose-800 flex items-start gap-2 shrink-0">
            <XCircleIcon className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            <span>{pdfError}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-5 sm:px-6 py-4 border-t border-line bg-surface-subtle/60 shrink-0">
          <div className="text-xs text-ink-secondary">
            {changedItems.length > 0 ? (
              <span>
                Có <strong className="text-teal tabular-nums">{changedItems.length}</strong> ngày
                thay đổi chưa lưu.
              </span>
            ) : (
              <span className="text-ink-muted">Chưa có thay đổi mới.</span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <SecondaryButton type="button" onClick={onClose} disabled={saving || exportingPdf}>
              Đóng
            </SecondaryButton>
            <SecondaryButton
              type="button"
              onClick={handleExportPdf}
              disabled={loading || saving || exportingPdf}
            >
              {exportingPdf ? (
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
            </SecondaryButton>
            <PrimaryButton
              type="button"
              onClick={handleSave}
              disabled={loading || saving || exportingPdf || changedItems.length === 0}
            >
              {saving ? 'Đang lưu...' : 'Lưu chấm công'}
            </PrimaryButton>
          </div>
        </div>
      </div>
    </div>
  );
}
