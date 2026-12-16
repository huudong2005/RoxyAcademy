import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  bulkMarkAttendance,
  fetchScheduleAttendances,
  fetchScheduleById,
} from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  BuildingOutlineIcon,
  CalendarOutlineIcon,
  CheckOutlineIcon,
  ChevronLeftOutlineIcon,
  ClipboardCheckOutlineIcon,
  ClockOutlineIcon,
  MapPinOutlineIcon,
  RefreshOutlineIcon,
  UserOutlineIcon,
} from '@/components/icons';
import {
  Badge,
  Card,
  PrimaryButton,
  SecondaryButton,
} from '@/components/ui';
import {
  formatDateDdMmYyyy,
  formatTimeRange,
  getScheduleStatusMeta,
  type AttendanceDto,
  type AttendanceMarkStatus,
  type ScheduleDto,
} from '@/types/academic';

const ATTENDANCE_OPTIONS: ReadonlyArray<{
  value: AttendanceMarkStatus;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'Present',
    label: 'Có mặt',
    activeClass: 'border-emerald-600 bg-emerald-600 text-white shadow-xs',
  },
  {
    value: 'Late',
    label: 'Đi muộn',
    activeClass: 'border-amber-500 bg-amber-500 text-white shadow-xs',
  },
  {
    value: 'ExcusedAbsent',
    label: 'Vắng có phép',
    activeClass: 'border-blue-600 bg-blue-600 text-white shadow-xs',
  },
  {
    value: 'UnexcusedAbsent',
    label: 'Vắng không phép',
    activeClass: 'border-rose-600 bg-rose-600 text-white shadow-xs',
  },
];

const VALID_STATUSES = new Set<string>([
  'Present',
  'Late',
  'ExcusedAbsent',
  'UnexcusedAbsent',
]);

interface StudentAttendanceRow {
  studentId: number;
  studentName: string;
  status: AttendanceMarkStatus | null;
  note: string;
}

function normalizeStatus(raw?: string | null): AttendanceMarkStatus | null {
  if (raw && VALID_STATUSES.has(raw)) {
    return raw as AttendanceMarkStatus;
  }
  return null;
}

function extractApiErrorMessage(err: any, fallback: string): string {
  const data = err?.response?.data;
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message.trim();
  }
  if (data?.errors && typeof data.errors === 'object') {
    const firstKey = Object.keys(data.errors)[0];
    const firstVal = firstKey ? data.errors[firstKey] : null;
    if (Array.isArray(firstVal) && typeof firstVal[0] === 'string') {
      return firstVal[0];
    }
  }
  if (typeof err?.message === 'string' && err.message.trim()) {
    return err.message.trim();
  }
  return fallback;
}

export default function TeacherAttendancePage() {
  const { scheduleId: rawScheduleId } = useParams<{ scheduleId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as {
    schedule?: ScheduleDto;
    from?: string;
  } | null;

  const scheduleId = Number(rawScheduleId);
  const backTarget = locationState?.from || '/teacher/today';

  const [schedule, setSchedule] = useState<ScheduleDto | null>(
    locationState?.schedule && locationState.schedule.id === scheduleId
      ? locationState.schedule
      : null
  );
  const [rows, setRows] = useState<StudentAttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [missingStudentIds, setMissingStudentIds] = useState<Set<number>>(
    () => new Set()
  );

  const loadData = useCallback(async () => {
    if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
      setError('Mã buổi học không hợp lệ.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setSaveError(null);

    try {
      const [schedData, attendanceList] = await Promise.all([
        fetchScheduleById(scheduleId),
        fetchScheduleAttendances(scheduleId),
      ]);

      setSchedule(schedData);
      const mapped: StudentAttendanceRow[] = attendanceList.map(
        (item: AttendanceDto) => ({
          studentId: item.studentId,
          studentName: item.studentName?.trim() || `Học viên #${item.studentId}`,
          status: normalizeStatus(item.status),
          note: item.note || '',
        })
      );
      setRows(mapped);
      setMissingStudentIds(new Set());
    } catch (err: any) {
      setError(
        extractApiErrorMessage(
          err,
          'Không thể tải danh sách điểm danh của buổi học này.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [scheduleId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const markedCount = useMemo(
    () => rows.filter((r) => r.status !== null).length,
    [rows]
  );

  const handleSelectStatus = (
    studentId: number,
    status: AttendanceMarkStatus
  ) => {
    setRows((prev) =>
      prev.map((row) =>
        row.studentId === studentId ? { ...row, status } : row
      )
    );
    setMissingStudentIds((prev) => {
      if (!prev.has(studentId)) return prev;
      const next = new Set(prev);
      next.delete(studentId);
      return next;
    });
    setSaveError(null);
    setSaveSuccess(null);
  };

  const handleNoteChange = (studentId: number, note: string) => {
    setRows((prev) =>
      prev.map((row) => (row.studentId === studentId ? { ...row, note } : row))
    );
    setSaveSuccess(null);
  };

  const handleMarkAllPresent = () => {
    setRows((prev) => prev.map((row) => ({ ...row, status: 'Present' })));
    setMissingStudentIds(new Set());
    setSaveError(null);
    setSaveSuccess(null);
  };

  const handleSave = async () => {
    setSaveError(null);
    setSaveSuccess(null);

    if (rows.length === 0) {
      setSaveError('Lớp học chưa có học viên đang học để điểm danh.');
      return;
    }

    const missingRows = rows.filter((r) => r.status === null);
    if (missingRows.length > 0) {
      setMissingStudentIds(new Set(missingRows.map((r) => r.studentId)));
      const missingNames = missingRows.map((r) => r.studentName).join(', ');
      setSaveError(
        `Vui lòng chọn trạng thái điểm danh cho tất cả học viên. Còn thiếu (${missingRows.length}): ${missingNames}.`
      );
      return;
    }

    setSaving(true);
    try {
      const res = await bulkMarkAttendance({
        scheduleId,
        records: rows.map((r) => ({
          studentId: r.studentId,
          status: r.status as AttendanceMarkStatus,
          note: r.note.trim() ? r.note.trim() : null,
        })),
      });
      setSaveSuccess(res?.message || 'Lưu điểm danh thành công!');
      // Tải lại từ server để đồng bộ trạng thái buổi học (Scheduled -> Completed) và dữ liệu đã lưu
      const [freshSched, freshList] = await Promise.all([
        fetchScheduleById(scheduleId).catch(() => null),
        fetchScheduleAttendances(scheduleId).catch(() => null),
      ]);
      if (freshSched) setSchedule(freshSched);
      if (freshList) {
        setRows(
          freshList.map((item) => ({
            studentId: item.studentId,
            studentName:
              item.studentName?.trim() || `Học viên #${item.studentId}`,
            status: normalizeStatus(item.status),
            note: item.note || '',
          }))
        );
      }
    } catch (err: any) {
      setSaveError(
        extractApiErrorMessage(
          err,
          'Không thể lưu điểm danh. Vui lòng thử lại.'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const schedStatusMeta = schedule
    ? getScheduleStatusMeta(schedule.status)
    : null;

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate(backTarget)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
        >
          <ChevronLeftOutlineIcon className="h-4 w-4" />
          <span>Quay lại</span>
        </button>

        <button
          type="button"
          onClick={loadData}
          disabled={loading || saving}
          className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
        >
          <RefreshOutlineIcon
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
          />
          Làm mới
        </button>
      </div>

      {/* Thông tin buổi học */}
      {schedule ? (
        <Card large className="p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                ĐIỂM DANH BUỔI DẠY
              </p>
              <h2 className="mt-1 text-lg font-bold leading-snug text-ink">
                {schedule.className}
              </h2>
            </div>
            {schedStatusMeta && (
              <Badge variant={schedStatusMeta.variant} className="shrink-0">
                {schedStatusMeta.label}
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-ink-secondary">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink tabular-nums">
              <CalendarOutlineIcon className="h-3.5 w-3.5 text-teal" />
              {formatDateDdMmYyyy(schedule.studyDate)}
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-ink tabular-nums">
              <ClockOutlineIcon className="h-3.5 w-3.5 text-teal" />
              {formatTimeRange(schedule.startTime, schedule.endTime)}
            </span>
            {schedule.room && (
              <span className="inline-flex items-center gap-1.5">
                <MapPinOutlineIcon className="h-3.5 w-3.5 text-teal" />
                {schedule.room}
              </span>
            )}
          </div>

          {schedule.branchName && (
            <div className="flex items-center gap-1.5 border-t border-line/60 pt-2.5 text-xs text-ink-secondary">
              <BuildingOutlineIcon className="h-3.5 w-3.5 shrink-0 text-teal" />
              <span className="truncate">{schedule.branchName}</span>
            </div>
          )}
        </Card>
      ) : loading ? (
        <Card large className="p-5 animate-pulse space-y-2.5">
          <div className="h-3 w-28 rounded bg-surface-subtle" />
          <div className="h-5 w-2/3 rounded bg-surface-subtle" />
          <div className="h-4 w-1/2 rounded bg-surface-subtle" />
        </Card>
      ) : null}

      {/* Nội dung điểm danh */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          <Card className="p-4 space-y-2.5">
            <div className="h-4 w-40 rounded bg-surface-subtle" />
            <div className="grid grid-cols-2 gap-2">
              <div className="h-9 rounded-pill bg-surface-subtle" />
              <div className="h-9 rounded-pill bg-surface-subtle" />
            </div>
          </Card>
          <Card className="p-4 space-y-2.5">
            <div className="h-4 w-36 rounded bg-surface-subtle" />
            <div className="grid grid-cols-2 gap-2">
              <div className="h-9 rounded-pill bg-surface-subtle" />
              <div className="h-9 rounded-pill bg-surface-subtle" />
            </div>
          </Card>
        </div>
      ) : error ? (
        <Card className="p-5 text-center">
          <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không thể tải dữ liệu điểm danh
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{error}</p>
          <SecondaryButton
            onClick={loadData}
            className="mt-4 min-h-[38px] px-4 py-1.5 text-xs"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            Thử lại
          </SecondaryButton>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="p-8 text-center">
          <UserOutlineIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Chưa có học viên đang học trong lớp này
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Danh sách học viên đang học (Active) của lớp sẽ hiển thị tại đây để bạn điểm danh.
          </p>
        </Card>
      ) : (
        <>
          {/* Thanh tóm tắt + nút Tất cả có mặt */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheckOutlineIcon className="h-4 w-4 text-teal" />
              <span className="text-xs font-bold text-ink">
                Danh sách học viên ({markedCount}/{rows.length} đã chọn)
              </span>
            </div>
            <SecondaryButton
              type="button"
              onClick={handleMarkAllPresent}
              disabled={saving}
              className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold"
            >
              <CheckOutlineIcon className="h-3.5 w-3.5" />
              Tất cả có mặt
            </SecondaryButton>
          </div>

          {/* Danh sách thẻ học viên */}
          <div className="space-y-3">
            {rows.map((row, index) => {
              const isMissing = missingStudentIds.has(row.studentId);
              return (
                <Card
                  key={row.studentId}
                  className={`p-4 space-y-3 ${
                    isMissing ? 'border-rose-400 ring-1 ring-rose-300' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal/10 text-[11px] font-bold text-teal tabular-nums">
                        {index + 1}
                      </span>
                      <h3 className="truncate text-sm font-bold text-ink">
                        {row.studentName}
                      </h3>
                    </div>
                    {isMissing && (
                      <Badge variant="rose">Chưa chọn</Badge>
                    )}
                  </div>

                  {/* 4 nút chọn trạng thái */}
                  <div
                    role="radiogroup"
                    aria-label={`Trạng thái điểm danh của ${row.studentName}`}
                    className="grid grid-cols-2 gap-2"
                  >
                    {ATTENDANCE_OPTIONS.map((opt) => {
                      const selected = row.status === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={saving}
                          onClick={() =>
                            handleSelectStatus(row.studentId, opt.value)
                          }
                          className={`min-h-[38px] rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                            selected
                              ? opt.activeClass
                              : 'border-line bg-surface-subtle text-ink-secondary hover:border-line-strong hover:text-ink'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Ghi chú riêng từng học viên */}
                  <input
                    type="text"
                    maxLength={300}
                    value={row.note}
                    disabled={saving}
                    onChange={(e) =>
                      handleNoteChange(row.studentId, e.target.value)
                    }
                    placeholder="Ghi chú riêng (tùy chọn)..."
                    aria-label={`Ghi chú cho ${row.studentName}`}
                    className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
                  />
                </Card>
              );
            })}
          </div>

          {/* Thông báo lỗi / thành công */}
          {saveError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-card border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-700"
            >
              <AlertTriangleOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <p className="leading-relaxed">{saveError}</p>
            </div>
          )}

          {saveSuccess && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-card border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-emerald-700"
            >
              <CheckOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <p className="leading-relaxed">{saveSuccess}</p>
            </div>
          )}

          <PrimaryButton
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="w-full"
          >
            {saving ? 'Đang lưu điểm danh...' : 'Lưu điểm danh'}
          </PrimaryButton>
        </>
      )}
    </div>
  );
}
