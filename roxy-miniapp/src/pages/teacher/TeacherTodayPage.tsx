import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchTeacherSchedules } from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  BuildingOutlineIcon,
  CalendarOutlineIcon,
  ChevronRightOutlineIcon,
  ClockOutlineIcon,
  HomeOutlineIcon,
  MapPinOutlineIcon,
  RefreshOutlineIcon,
} from '@/components/icons';
import TeacherTopBar from '@/components/TeacherTopBar';
import { Badge, Card, SecondaryButton } from '@/components/ui';
import { useAuth } from '@/context/authContext';
import {
  formatDateDdMmYyyy,
  formatTimeRange,
  getScheduleStatusMeta,
  toLocalYyyyMmDd,
  type ScheduleDto,
} from '@/types/academic';

function extractApiErrorMessage(err: any, fallback: string): string {
  const apiMsg = err?.response?.data?.message;
  if (typeof apiMsg === 'string' && apiMsg.trim()) {
    return apiMsg.trim();
  }
  return fallback;
}

export default function TeacherTodayPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [schedules, setSchedules] = useState<ScheduleDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const todayStr = toLocalYyyyMmDd(new Date());
  const todayDisplay = formatDateDdMmYyyy(todayStr);

  const loadTodaySchedules = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchTeacherSchedules({
        fromDate: todayStr,
        toDate: todayStr,
      });
      setSchedules(list);
    } catch (err: any) {
      setError(
        extractApiErrorMessage(
          err,
          'Không thể tải lịch dạy hôm nay. Vui lòng kiểm tra kết nối và thử lại.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [todayStr]);

  useEffect(() => {
    loadTodaySchedules();
  }, [loadTodaySchedules]);

  return (
    <div className="tab-content mx-auto w-full max-w-lg space-y-4 px-4 pt-4 pb-28">
      <TeacherTopBar />

      {/* Khối chào giáo viên */}
      <Card large className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              LỊCH DẠY HÔM NAY • {todayDisplay}
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink">
              Xin chào, {user?.fullName || 'Giáo viên'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
              Tổng hợp các buổi dạy trong ngày hôm nay của bạn tại Roxy Academy.
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
            <HomeOutlineIcon className="h-5 w-5" />
          </div>
        </div>

        {user?.branchName && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-card border border-line/80 bg-surface-subtle px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <BuildingOutlineIcon className="h-4 w-4 shrink-0 text-teal" />
              <div className="min-w-0">
                <p className="text-[11px] text-ink-muted">Cơ sở công tác</p>
                <p className="truncate text-xs font-semibold text-ink">
                  {user.branchName}
                </p>
              </div>
            </div>
            <Badge variant="gold">Giáo viên</Badge>
          </div>
        )}
      </Card>

      {/* Thông báo lỗi nếu có */}
      {error && (
        <Card className="border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangleOutlineIcon className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-rose-900">
                Không thể đồng bộ lịch dạy
              </p>
              <p className="mt-0.5 leading-relaxed">{error}</p>
            </div>
          </div>
          <SecondaryButton
            onClick={loadTodaySchedules}
            disabled={loading}
            className="w-full min-h-[38px] py-2 text-xs border-rose-200 text-rose-700 hover:bg-rose-100"
          >
            <RefreshOutlineIcon className="h-3.5 w-3.5" />
            <span>Thử lại</span>
          </SecondaryButton>
        </Card>
      )}

      {/* Danh sách buổi dạy hôm nay */}
      <Card className="p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2 border-b border-line/70 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gold-soft border border-gold/30 text-teal">
              <CalendarOutlineIcon className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">
                Buổi dạy hôm nay
              </h3>
              <p className="text-[11px] text-ink-muted">Ngày {todayDisplay}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!loading && !error && (
              <Badge variant="gold">{schedules.length} buổi</Badge>
            )}
            <button
              type="button"
              onClick={loadTodaySchedules}
              disabled={loading}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal hover:underline disabled:opacity-60 cursor-pointer"
            >
              <RefreshOutlineIcon
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              Làm mới
            </button>
          </div>
        </div>

        {loading ? (
          <div className="space-y-2.5 py-2 animate-pulse">
            <div className="h-20 w-full rounded-card bg-surface-subtle" />
            <div className="h-20 w-full rounded-card bg-surface-subtle" />
          </div>
        ) : schedules.length === 0 ? (
          <div className="rounded-card border border-dashed border-line bg-surface-subtle px-4 py-7 text-center space-y-1.5">
            <CalendarOutlineIcon className="mx-auto h-7 w-7 text-ink-muted" />
            <p className="text-sm font-semibold text-ink">
              Hôm nay bạn không có buổi dạy nào
            </p>
            <p className="text-xs text-ink-muted">
              Bạn có thể xem lịch dạy cả tuần ở mục Lịch dạy bên dưới.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {schedules.map((sched) => {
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
                      state: { schedule: sched, from: '/teacher/today' },
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      navigate(`/teacher/attendance/${sched.id}`, {
                        state: { schedule: sched, from: '/teacher/today' },
                      });
                    }
                  }}
                  className="rounded-card border border-line/80 bg-surface-subtle p-3.5 space-y-2.5 transition-[transform,border-color,background-color] duration-150 hover:border-teal/40 hover:bg-mint-canvas/70 active:scale-[0.99] cursor-pointer"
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
                          <span className="truncate">{sched.branchName}</span>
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
        )}
      </Card>
    </div>
  );
}
