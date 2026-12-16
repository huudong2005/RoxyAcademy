import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchTeacherSchedules } from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  BuildingOutlineIcon,
  CalendarOutlineIcon,
  ChevronLeftOutlineIcon,
  ChevronRightOutlineIcon,
  ClockOutlineIcon,
  MapPinOutlineIcon,
  RefreshOutlineIcon,
} from '@/components/icons';
import { Badge, Card, SecondaryButton } from '@/components/ui';
import { useAuth } from '@/context/authContext';
import {
  addDays,
  formatDateDdMmYyyy,
  formatDateShortDdMm,
  formatTimeRange,
  getMondayOfWeek,
  getScheduleStatusMeta,
  toLocalYyyyMmDd,
  type ScheduleDto,
} from '@/types/academic';

const WEEKDAY_LABELS = [
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
  'Chủ nhật',
] as const;

function extractApiErrorMessage(err: any, fallback: string): string {
  const apiMsg = err?.response?.data?.message;
  if (typeof apiMsg === 'string' && apiMsg.trim()) {
    return apiMsg.trim();
  }
  return fallback;
}

export default function TeacherSchedulesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [weekMonday, setWeekMonday] = useState<Date>(() =>
    getMondayOfWeek(new Date())
  );
  const [schedules, setSchedules] = useState<ScheduleDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const todayStr = toLocalYyyyMmDd(new Date());
  const currentWeekMondayStr = toLocalYyyyMmDd(getMondayOfWeek(new Date()));

  const weekStartStr = useMemo(
    () => toLocalYyyyMmDd(weekMonday),
    [weekMonday]
  );
  const weekEndStr = useMemo(
    () => toLocalYyyyMmDd(addDays(weekMonday, 6)),
    [weekMonday]
  );
  const isCurrentWeek = weekStartStr === currentWeekMondayStr;

  const weekDays = useMemo(() => {
    return WEEKDAY_LABELS.map((label, idx) => {
      const dateObj = addDays(weekMonday, idx);
      const dateStr = toLocalYyyyMmDd(dateObj);
      return {
        label,
        dateStr,
        displayDate: formatDateDdMmYyyy(dateStr),
        isToday: dateStr === todayStr,
      };
    });
  }, [weekMonday, todayStr]);

  const loadWeekSchedules = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchTeacherSchedules({
        fromDate: weekStartStr,
        toDate: weekEndStr,
      });
      setSchedules(list);
    } catch (err: any) {
      setError(
        extractApiErrorMessage(
          err,
          'Không thể tải lịch dạy tuần này. Vui lòng thử lại.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [weekStartStr, weekEndStr]);

  useEffect(() => {
    loadWeekSchedules();
  }, [loadWeekSchedules]);

  const schedulesByDate = useMemo(() => {
    const map = new Map<string, ScheduleDto[]>();
    for (const item of schedules) {
      const key = (item.studyDate || '').trim().split('T')[0];
      if (!key) continue;
      const arr = map.get(key) || [];
      arr.push(item);
      map.set(key, arr);
    }
    return map;
  }, [schedules]);

  const activeDaysWithSchedules = useMemo(
    () => weekDays.filter((d) => (schedulesByDate.get(d.dateStr)?.length ?? 0) > 0),
    [weekDays, schedulesByDate]
  );

  return (
    <div className="tab-content mx-auto w-full max-w-lg space-y-4 px-4 pt-4 pb-28">
      {/* Header + Điều hướng tuần */}
      <Card large className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              THỜI KHÓA BIỂU GIÁO VIÊN
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink">
              Lịch dạy theo tuần
            </h2>
          </div>
          {!loading && !error && (
            <Badge variant="gold">{schedules.length} buổi</Badge>
          )}
        </div>

        {/* Bộ chuyển tuần */}
        <div className="flex items-center justify-between gap-2 rounded-card border border-line bg-surface-subtle p-1.5">
          <button
            type="button"
            onClick={() => setWeekMonday((prev) => addDays(prev, -7))}
            aria-label="Tuần trước"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-teal hover:bg-surface active:scale-95 transition-transform cursor-pointer"
          >
            <ChevronLeftOutlineIcon className="h-4 w-4" />
          </button>

          <div className="min-w-0 flex-1 text-center">
            <p className="text-xs font-bold text-ink tabular-nums">
              {formatDateShortDdMm(weekStartStr)} –{' '}
              {formatDateDdMmYyyy(weekEndStr)}
            </p>
            {!isCurrentWeek ? (
              <button
                type="button"
                onClick={() => setWeekMonday(getMondayOfWeek(new Date()))}
                className="mt-0.5 text-[11px] font-semibold text-teal hover:underline cursor-pointer"
              >
                Về tuần hiện tại
              </button>
            ) : (
              <p className="mt-0.5 text-[11px] font-medium text-ink-muted">
                Tuần hiện tại
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setWeekMonday((prev) => addDays(prev, 7))}
            aria-label="Tuần sau"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-teal hover:bg-surface active:scale-95 transition-transform cursor-pointer"
          >
            <ChevronRightOutlineIcon className="h-4 w-4" />
          </button>
        </div>
      </Card>

      {/* Trạng thái tải / lỗi / trống / dữ liệu */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          <Card className="p-4 space-y-2.5">
            <div className="h-4 w-36 rounded bg-surface-subtle" />
            <div className="h-20 rounded-card bg-surface-subtle" />
          </Card>
          <Card className="p-4 space-y-2.5">
            <div className="h-4 w-32 rounded bg-surface-subtle" />
            <div className="h-20 rounded-card bg-surface-subtle" />
          </Card>
        </div>
      ) : error ? (
        <Card className="p-5 text-center">
          <AlertTriangleOutlineIcon className="mx-auto h-8 w-8 text-rose-500" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không tải được lịch dạy
          </p>
          <p className="mt-1 text-xs text-ink-secondary">{error}</p>
          <SecondaryButton
            onClick={loadWeekSchedules}
            className="mt-4 min-h-[38px] px-4 py-1.5 text-xs"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            Thử lại
          </SecondaryButton>
        </Card>
      ) : activeDaysWithSchedules.length === 0 ? (
        <Card className="p-8 text-center">
          <CalendarOutlineIcon className="mx-auto h-9 w-9 text-ink-muted" />
          <p className="mt-2 text-sm font-semibold text-ink">
            Không có buổi dạy nào trong tuần này
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Bạn có thể chuyển sang tuần trước hoặc tuần sau để xem lịch dạy khác.
          </p>
        </Card>
      ) : (
        <div className="space-y-3.5">
          {activeDaysWithSchedules.map((day) => {
            const daySchedules = schedulesByDate.get(day.dateStr) || [];
            return (
              <Card
                key={day.dateStr}
                className={`p-4 space-y-3 ${
                  day.isToday ? 'border-gold/60 ring-1 ring-gold/25' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-line/70 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-ink">
                      {day.label}
                    </span>
                    <span className="text-xs font-medium text-ink-secondary tabular-nums">
                      {day.displayDate}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {day.isToday && <Badge variant="gold">Hôm nay</Badge>}
                    <Badge variant="neutral">{daySchedules.length} buổi</Badge>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {daySchedules.map((sched) => {
                    const isSubstitute =
                      user?.id != null &&
                      sched.substituteTeacherId != null &&
                      Number(sched.substituteTeacherId) === Number(user.id);
                    const schedStatus = getScheduleStatusMeta(sched.status);

                    return (
                      <div
                        key={sched.id}
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          navigate(`/teacher/attendance/${sched.id}`, {
                            state: {
                              schedule: sched,
                              from: '/teacher/schedules',
                            },
                          })
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            navigate(`/teacher/attendance/${sched.id}`, {
                              state: {
                                schedule: sched,
                                from: '/teacher/schedules',
                              },
                            });
                          }
                        }}
                        className="rounded-card border border-line/80 bg-surface-subtle p-3.5 space-y-2 transition-[transform,border-color,background-color] duration-150 hover:border-teal/40 hover:bg-mint-canvas/70 active:scale-[0.99] cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-teal truncate">
                              {sched.className}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary">
                              <span className="inline-flex items-center gap-1 font-semibold text-ink tabular-nums">
                                <ClockOutlineIcon className="h-3.5 w-3.5 text-teal" />
                                {formatTimeRange(sched.startTime, sched.endTime)}
                              </span>
                              {sched.room && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPinOutlineIcon className="h-3.5 w-3.5 text-teal" />
                                  {sched.room}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <Badge variant={schedStatus.variant}>
                              {schedStatus.label}
                            </Badge>
                            {isSubstitute && (
                              <Badge variant="blue">Dạy thay</Badge>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-line/60 pt-2 text-[11px] text-ink-secondary">
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            {sched.branchName && (
                              <>
                                <BuildingOutlineIcon className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                                <span className="truncate">
                                  {sched.branchName}
                                </span>
                              </>
                            )}
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-teal">
                            {sched.hasAttendance ? 'Xem điểm danh' : 'Điểm danh'}
                            <ChevronRightOutlineIcon className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
