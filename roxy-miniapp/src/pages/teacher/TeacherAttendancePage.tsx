import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  bulkMarkAttendance,
  bulkSaveSessionEvaluations,
  fetchScheduleAttendances,
  fetchScheduleById,
  fetchScheduleSessionEvaluations,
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
  StarIcon,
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
  getAttendanceBadgeMeta,
  getScheduleStatusMeta,
  type AttendanceDto,
  type AttendanceMarkStatus,
  type ScheduleDto,
  type SessionEvaluationItemDto,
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

const STAR_VALUES = [1, 2, 3, 4, 5] as const;

function isAbsentStatus(status: AttendanceMarkStatus | null): boolean {
  return status === 'ExcusedAbsent' || status === 'UnexcusedAbsent';
}

interface StudentAttendanceRow {
  studentId: number;
  studentName: string;
  status: AttendanceMarkStatus | null;
  note: string;
  stars: number | null;
  comment: string;
  hadSavedStars: boolean;
}

function normalizeStatus(raw?: string | null): AttendanceMarkStatus | null {
  if (raw && VALID_STATUSES.has(raw)) {
    return raw as AttendanceMarkStatus;
  }
  return null;
}

function normalizeStars(raw?: number | null): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 5) {
    return raw;
  }
  return null;
}

function getTodayVnYyyyMmDd(): string {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback UTC+7 nếu môi trường không hỗ trợ IANA timeZone
  }
  const vnDate = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const year = vnDate.getUTCFullYear();
  const month = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vnDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeStudyDateYyyyMmDd(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const datePart = dateStr.trim().split('T')[0];
  return /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? datePart : null;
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

function mergeAttendanceAndEvaluations(
  attendanceList: AttendanceDto[],
  evalList: SessionEvaluationItemDto[]
): StudentAttendanceRow[] {
  const evalMap = new Map<number, SessionEvaluationItemDto>();
  for (const ev of evalList) {
    if (ev && typeof ev.studentId === 'number') {
      evalMap.set(ev.studentId, ev);
    }
  }

  return attendanceList.map((item) => {
    const status = normalizeStatus(item.status);
    const ev = evalMap.get(item.studentId);
    const savedStars = normalizeStars(ev?.stars);
    const absent = isAbsentStatus(status);
    return {
      studentId: item.studentId,
      studentName: item.studentName?.trim() || `Học viên #${item.studentId}`,
      status,
      note: item.note || '',
      stars: absent ? null : savedStars,
      comment: absent ? '' : ev?.comment || '',
      hadSavedStars: savedStars !== null,
    };
  });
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
      const [schedData, attendanceList, evalList] = await Promise.all([
        fetchScheduleById(scheduleId),
        fetchScheduleAttendances(scheduleId),
        fetchScheduleSessionEvaluations(scheduleId).catch(
          () => [] as SessionEvaluationItemDto[]
        ),
      ]);

      setSchedule(schedData);
      setRows(mergeAttendanceAndEvaluations(attendanceList, evalList));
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

  const isFutureSession = useMemo(() => {
    const studyDate = normalizeStudyDateYyyyMmDd(schedule?.studyDate);
    if (!studyDate) return false;
    return studyDate > getTodayVnYyyyMmDd();
  }, [schedule?.studyDate]);

  const markedCount = useMemo(
    () => rows.filter((r) => r.status !== null).length,
    [rows]
  );

  const handleSelectStatus = (
    studentId: number,
    status: AttendanceMarkStatus
  ) => {
    if (isFutureSession) return;
    const absent = isAbsentStatus(status);
    setRows((prev) =>
      prev.map((row) =>
        row.studentId === studentId
          ? {
              ...row,
              status,
              // Học viên chọn vắng: tự động xóa sao & nhận xét
              stars: absent ? null : row.stars,
              comment: absent ? '' : row.comment,
            }
          : row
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
    if (isFutureSession) return;
    setRows((prev) =>
      prev.map((row) => (row.studentId === studentId ? { ...row, note } : row))
    );
    setSaveSuccess(null);
  };

  const handleSelectStar = (studentId: number, starValue: number) => {
    if (isFutureSession) return;
    setRows((prev) =>
      prev.map((row) => {
        if (row.studentId !== studentId || isAbsentStatus(row.status)) {
          return row;
        }
        // Bấm lại đúng sao đang chọn -> bỏ chấm về null
        const nextStars = row.stars === starValue ? null : starValue;
        return {
          ...row,
          stars: nextStars,
        };
      })
    );
    setSaveError(null);
    setSaveSuccess(null);
  };

  const handleCommentChange = (studentId: number, comment: string) => {
    if (isFutureSession) return;
    setRows((prev) =>
      prev.map((row) =>
        row.studentId === studentId && !isAbsentStatus(row.status)
          ? { ...row, comment }
          : row
      )
    );
    setSaveSuccess(null);
  };

  const handleMarkAllPresent = () => {
    if (isFutureSession) return;
    // Chỉ đổi trạng thái điểm danh sang Có mặt, KHÔNG tự chấm sao
    setRows((prev) => prev.map((row) => ({ ...row, status: 'Present' })));
    setMissingStudentIds(new Set());
    setSaveError(null);
    setSaveSuccess(null);
  };

  const handleSave = async () => {
    if (isFutureSession) return;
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
      // Bước 1: Lưu điểm danh trước
      const attRes = await bulkMarkAttendance({
        scheduleId,
        records: rows.map((r) => ({
          studentId: r.studentId,
          status: r.status as AttendanceMarkStatus,
          note: r.note.trim() ? r.note.trim() : null,
        })),
      });

      // Bước 2: Lưu đánh giá sao cho các học viên có chấm sao hoặc từng có sao nay xóa/đổi sang vắng
      const starItemsToSave = rows
        .filter((r) => r.stars !== null || r.hadSavedStars)
        .map((r) => ({
          studentId: r.studentId,
          stars: isAbsentStatus(r.status) ? null : r.stars,
          comment:
            !isAbsentStatus(r.status) && r.stars !== null && r.comment.trim()
              ? r.comment.trim()
              : null,
        }));

      let starErrorMessage: string | null = null;
      if (starItemsToSave.length > 0) {
        try {
          await bulkSaveSessionEvaluations({
            scheduleId,
            items: starItemsToSave,
          });
        } catch (starErr: any) {
          starErrorMessage = extractApiErrorMessage(
            starErr,
            'Không thể lưu đánh giá sao.'
          );
        }
      }

      // Đồng bộ lại dữ liệu từ server
      const [freshSched, freshAtt, freshEval] = await Promise.all([
        fetchScheduleById(scheduleId).catch(() => null),
        fetchScheduleAttendances(scheduleId).catch(() => null),
        fetchScheduleSessionEvaluations(scheduleId).catch(() => null),
      ]);
      if (freshSched) setSchedule(freshSched);
      if (freshAtt && !starErrorMessage) {
        setRows(mergeAttendanceAndEvaluations(freshAtt, freshEval || []));
      } else if (freshAtt && starErrorMessage) {
        // Giữ nguyên phần sao giáo viên vừa nhập để dễ bấm lưu lại, chỉ đồng bộ trạng thái điểm danh đã lưu
        const evalMap = new Map<number, SessionEvaluationItemDto>();
        (freshEval || []).forEach((ev) => evalMap.set(ev.studentId, ev));
        setRows((prev) =>
          prev.map((row) => {
            const matchedAtt = freshAtt.find(
              (a) => a.studentId === row.studentId
            );
            const matchedEval = evalMap.get(row.studentId);
            return {
              ...row,
              status: matchedAtt ? normalizeStatus(matchedAtt.status) : row.status,
              note: matchedAtt?.note ?? row.note,
              hadSavedStars: normalizeStars(matchedEval?.stars) !== null,
            };
          })
        );
      }

      if (starErrorMessage) {
        setSaveSuccess('Điểm danh đã lưu thành công.');
        setSaveError(
          `Điểm danh đã lưu thành công, nhưng phần đánh giá sao bị lỗi: ${starErrorMessage}`
        );
      } else {
        setSaveSuccess(
          starItemsToSave.length > 0
            ? 'Đã lưu điểm danh và đánh giá sao thành công!'
            : attRes?.message || 'Lưu điểm danh thành công!'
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
                ĐIỂM DANH &amp; ĐÁNH GIÁ SAO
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

      {/* Ghi chú khi buổi học chưa diễn ra */}
      {isFutureSession && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-card border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs font-medium text-amber-800"
        >
          <ClockOutlineIcon className="h-4 w-4 shrink-0 text-amber-600" />
          <p className="leading-relaxed">Buổi học chưa diễn ra.</p>
        </div>
      )}

      {/* Nội dung điểm danh & chấm sao */}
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
                {isFutureSession
                  ? `Danh sách học viên (${rows.length} học viên)`
                  : `Danh sách học viên (${markedCount}/${rows.length} đã chọn)`}
              </span>
            </div>
            {!isFutureSession && (
              <SecondaryButton
                type="button"
                onClick={handleMarkAllPresent}
                disabled={saving}
                className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold"
              >
                <CheckOutlineIcon className="h-3.5 w-3.5" />
                Tất cả có mặt
              </SecondaryButton>
            )}
          </div>

          {/* Danh sách thẻ học viên */}
          <div className="space-y-3">
            {rows.map((row, index) => {
              const isMissing = !isFutureSession && missingStudentIds.has(row.studentId);
              const absent = isAbsentStatus(row.status);
              const statusMeta = getAttendanceBadgeMeta(
                row.status,
                row.status !== null
              );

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
                    {isFutureSession ? (
                      <Badge variant={statusMeta.variant} className="shrink-0">
                        {statusMeta.label}
                      </Badge>
                    ) : (
                      isMissing && <Badge variant="rose">Chưa chọn</Badge>
                    )}
                  </div>

                  {isFutureSession ? (
                    <>
                      {row.note.trim() && (
                        <p className="rounded-xl border border-line/70 bg-surface-subtle px-3 py-2 text-xs text-ink-secondary">
                          <span className="font-semibold text-ink">Ghi chú: </span>
                          {row.note.trim()}
                        </p>
                      )}

                      {/* Đánh giá sao buổi học (chỉ xem) */}
                      <div className="rounded-xl border border-line/70 bg-surface-subtle/60 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-ink-secondary">
                            Đánh giá sao buổi học
                          </span>
                          <span className="text-[11px] font-semibold text-ink-muted tabular-nums">
                            {absent
                              ? 'Vắng — không chấm sao'
                              : row.stars !== null
                              ? `${row.stars}/5 sao`
                              : 'Chưa chấm sao'}
                          </span>
                        </div>

                        <div
                          aria-label={
                            row.stars !== null && !absent
                              ? `${row.stars} trên 5 sao cho ${row.studentName}`
                              : `Chưa chấm sao cho ${row.studentName}`
                          }
                          className="flex items-center gap-1.5"
                        >
                          {STAR_VALUES.map((starVal) => {
                            const isFilled =
                              !absent && row.stars !== null && starVal <= row.stars;
                            return (
                              <span
                                key={starVal}
                                className={`flex h-8 w-8 items-center justify-center ${
                                  isFilled ? 'text-[#D9A441]' : 'text-gray-300'
                                }`}
                              >
                                <StarIcon filled={isFilled} className="h-5 w-5" />
                              </span>
                            );
                          })}
                        </div>

                        {!absent && row.comment.trim() && (
                          <p className="whitespace-pre-line rounded-xl border border-line/70 bg-surface px-3 py-2 text-xs text-ink-secondary">
                            {row.comment.trim()}
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      {/* 4 nút chọn trạng thái điểm danh */}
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

                      {/* Ghi chú điểm danh */}
                      <input
                        type="text"
                        maxLength={300}
                        value={row.note}
                        disabled={saving}
                        onChange={(e) =>
                          handleNoteChange(row.studentId, e.target.value)
                        }
                        placeholder="Ghi chú điểm danh (tùy chọn)..."
                        aria-label={`Ghi chú điểm danh cho ${row.studentName}`}
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
                      />

                      {/* Đánh giá sao buổi học */}
                      <div
                        className={`rounded-xl border border-line/70 p-3 space-y-2 ${
                          absent ? 'bg-surface-subtle/60 opacity-60' : 'bg-mint-canvas/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-ink-secondary">
                            Đánh giá sao buổi học
                          </span>
                          <span className="text-[11px] font-semibold text-teal tabular-nums">
                            {absent
                              ? 'Vắng — không chấm sao'
                              : row.stars !== null
                              ? `${row.stars}/5 sao`
                              : 'Chưa chấm sao'}
                          </span>
                        </div>

                        <div
                          role="group"
                          aria-label={`Chấm sao cho ${row.studentName}`}
                          className="flex items-center gap-1.5"
                        >
                          {STAR_VALUES.map((starVal) => {
                            const isFilled =
                              !absent && row.stars !== null && starVal <= row.stars;
                            return (
                              <button
                                key={starVal}
                                type="button"
                                disabled={saving || absent}
                                onClick={() =>
                                  handleSelectStar(row.studentId, starVal)
                                }
                                aria-label={`${starVal} sao cho ${row.studentName}`}
                                aria-pressed={row.stars === starVal}
                                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-transform duration-150 ${
                                  absent
                                    ? 'cursor-not-allowed text-gray-300'
                                    : isFilled
                                    ? 'text-[#D9A441] active:scale-90 cursor-pointer'
                                    : 'text-gray-300 hover:text-[#D9A441]/70 active:scale-90 cursor-pointer'
                                }`}
                              >
                                <StarIcon filled={isFilled} className="h-6 w-6" />
                              </button>
                            );
                          })}
                        </div>

                        <input
                          type="text"
                          maxLength={1000}
                          value={row.comment}
                          disabled={saving || absent}
                          onChange={(e) =>
                            handleCommentChange(row.studentId, e.target.value)
                          }
                          placeholder={
                            absent
                              ? 'Học viên vắng không chấm nhận xét'
                              : 'Nhận xét ngắn buổi học (tùy chọn)...'
                          }
                          aria-label={`Nhận xét đánh giá sao cho ${row.studentName}`}
                          className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:cursor-not-allowed disabled:bg-surface-subtle"
                        />
                      </div>
                    </>
                  )}
                </Card>
              );
            })}
          </div>

          {!isFutureSession && (
            <>
              {/* Thông báo lỗi / thành công */}
              {saveSuccess && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-card border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-emerald-700"
                >
                  <CheckOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <p className="leading-relaxed">{saveSuccess}</p>
                </div>
              )}

              {saveError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-card border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-700"
                >
                  <AlertTriangleOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <p className="leading-relaxed">{saveError}</p>
                </div>
              )}

              <PrimaryButton
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="w-full"
              >
                {saving ? 'Đang lưu...' : 'Lưu điểm danh & đánh giá'}
              </PrimaryButton>
            </>
          )}
        </>
      )}
    </div>
  );
}
