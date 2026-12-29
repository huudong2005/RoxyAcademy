import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import axiosClient from '../api/axiosClient';
import { getStoredUser } from '../utils/authStorage';
import { formatDate, formatDateTime, getLocalTodayISO } from '../utils/formatters';
import {
  PageHeader,
  Card,
  PrimaryButton,
  SecondaryButton,
  CustomSelect,
  Badge,
} from '../components/ui';
import {
  AlertTriangleIcon,
  BranchBuildingIcon,
  CalendarIcon,
  CheckIcon,
  CloseIcon,
  DoorIcon,
  EyeIcon,
  LockIcon,
  MessagesIcon,
  PlusIcon,
  TeacherAttendanceIcon,
  TimeclockIcon,
  XCircleIcon,
} from '../components/RoxyIcons';

const ROLE_META = {
  Main: { label: 'Giáo viên chính', variant: 'gold' },
  Assistant: { label: 'Phụ giảng', variant: 'blue' },
  Substitute: { label: 'Hỗ trợ đột xuất', variant: 'amber' },
};

function formatTimeShort(timeStr) {
  if (!timeStr) return '';
  return String(timeStr).slice(0, 5);
}

function shiftDateISO(dateStr, deltaDays) {
  if (!dateStr) return getLocalTodayISO();
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return getLocalTodayISO();
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getInitials(name, fallback = 'GV') {
  if (!name) return fallback;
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
    return 'Bạn không có quyền thực hiện thao tác này.';
  }
  return fallback;
}

function buildSessionDraft(session) {
  return {
    teachers: (session.teachers || []).map((t) => ({
      teacherId: t.teacherId,
      teacherName: t.teacherName,
      roleInSession: t.roleInSession || 'Main',
      status: t.status ?? null,
      note: t.note ?? '',
      isExpected: Boolean(t.isExpected),
    })),
    selectedSubTeacherId: '',
    saving: false,
    error: '',
    dirty: false,
  };
}

export default function DailyTeacherAttendance() {
  const [currentUser] = useState(() => getStoredUser());
  const isSuperAdmin = currentUser?.role === 'SuperAdmin';
  const isBranchManager = currentUser?.role === 'BranchManager';

  const todayISO = useMemo(() => getLocalTodayISO(), []);
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [selectedBranchId, setSelectedBranchId] = useState('');

  const [branches, setBranches] = useState([]);
  const [branchTeachers, setBranchTeachers] = useState([]);

  const [dailyData, setDailyData] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Toast thông báo
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Tải danh sách chi nhánh cho SuperAdmin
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
        // Không chặn trang nếu danh mục chi nhánh lỗi
      }
    };
    fetchBranches();
    return () => {
      ignore = true;
    };
  }, [isSuperAdmin]);

  // Tải danh sách giáo viên đang hoạt động cùng chi nhánh cho BranchManager (để thêm GV hỗ trợ đột xuất)
  useEffect(() => {
    if (!isBranchManager) return undefined;
    let ignore = false;
    const fetchTeachers = async () => {
      try {
        const res = await axiosClient.get('/Users?role=Teacher&pageSize=100');
        const list = res.data?.items || res.data || [];
        if (!ignore) {
          const activeSameBranch = list.filter((t) => {
            if (t.isActive === false) return false;
            if (currentUser?.branchId != null && t.branchId != null) {
              return Number(t.branchId) === Number(currentUser.branchId);
            }
            return true;
          });
          setBranchTeachers(activeSameBranch);
        }
      } catch {
        // Không chặn trang nếu danh sách giáo viên bổ trợ lỗi
      }
    };
    fetchTeachers();
    return () => {
      ignore = true;
    };
  }, [isBranchManager, currentUser?.branchId]);

  // Tải danh sách buổi học & điểm danh giáo viên theo ngày
  useEffect(() => {
    let ignore = false;
    const fetchDaily = async () => {
      setLoading(true);
      setError('');
      try {
        const params = { date: selectedDate };
        if (isSuperAdmin && selectedBranchId) {
          params.branchId = Number(selectedBranchId);
        }
        const res = await axiosClient.get('/teacher-attendances/daily', { params });
        if (!ignore) {
          const payload = res.data || { date: selectedDate, today: todayISO, canMark: false, sessions: [] };
          setDailyData(payload);
          const nextDrafts = {};
          (payload.sessions || []).forEach((s) => {
            nextDrafts[s.scheduleId] = buildSessionDraft(s);
          });
          setDrafts(nextDrafts);
        }
      } catch (err) {
        if (!ignore) {
          setDailyData(null);
          setDrafts({});
          setError(
            extractApiError(err, 'Không thể tải danh sách điểm danh giáo viên trong ngày.')
          );
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    fetchDaily();
    return () => {
      ignore = true;
    };
  }, [selectedDate, selectedBranchId, isSuperAdmin, todayISO, reloadKey]);

  const branchOptions = useMemo(() => {
    return [
      { value: '', label: '-- Tất cả cơ sở --' },
      ...branches
        .slice()
        .sort((a, b) => (a.branchName || '').localeCompare(b.branchName || '', 'vi'))
        .map((b) => ({ value: String(b.id), label: b.branchName })),
    ];
  }, [branches]);

  const sessions = useMemo(() => dailyData?.sessions || [], [dailyData]);

  // Nhóm các buổi học theo ca / khung giờ bắt đầu-kết thúc (sắp xếp theo startTime)
  const groupedByShift = useMemo(() => {
    const sorted = sessions.slice().sort((a, b) => {
      const startCmp = (a.startTime || '').localeCompare(b.startTime || '');
      if (startCmp !== 0) return startCmp;
      const endCmp = (a.endTime || '').localeCompare(b.endTime || '');
      if (endCmp !== 0) return endCmp;
      return (a.className || '').localeCompare(b.className || '', 'vi');
    });

    const groups = [];
    const map = new Map();
    sorted.forEach((session) => {
      const slotKey = `${formatTimeShort(session.startTime)} – ${formatTimeShort(session.endTime)}`;
      if (!map.has(slotKey)) {
        const grp = { slotKey, startTime: session.startTime, sessions: [] };
        map.set(slotKey, grp);
        groups.push(grp);
      }
      map.get(slotKey).sessions.push(session);
    });
    return groups;
  }, [sessions]);

  const summaryStats = useMemo(() => {
    const total = sessions.length;
    const marked = sessions.filter((s) => s.isMarked).length;
    return {
      total,
      marked,
      unmarked: Math.max(0, total - marked),
    };
  }, [sessions]);

  const updateTeacherRow = (scheduleId, teacherId, patch) => {
    setDrafts((prev) => {
      const current = prev[scheduleId];
      if (!current) return prev;
      return {
        ...prev,
        [scheduleId]: {
          ...current,
          error: '',
          dirty: true,
          teachers: current.teachers.map((t) =>
            Number(t.teacherId) === Number(teacherId) ? { ...t, ...patch } : t
          ),
        },
      };
    });
  };

  const handleSelectSubTeacher = (scheduleId, value) => {
    setDrafts((prev) => {
      const current = prev[scheduleId];
      if (!current) return prev;
      return {
        ...prev,
        [scheduleId]: {
          ...current,
          selectedSubTeacherId: value,
          error: '',
        },
      };
    });
  };

  const handleAddSubstituteTeacher = (scheduleId) => {
    const draft = drafts[scheduleId];
    if (!draft || !draft.selectedSubTeacherId) return;
    const teacherObj = branchTeachers.find(
      (t) => String(t.id) === String(draft.selectedSubTeacherId)
    );
    if (!teacherObj) return;

    const alreadyExists = draft.teachers.some(
      (t) => Number(t.teacherId) === Number(teacherObj.id)
    );
    if (alreadyExists) return;

    setDrafts((prev) => {
      const current = prev[scheduleId];
      if (!current) return prev;
      return {
        ...prev,
        [scheduleId]: {
          ...current,
          selectedSubTeacherId: '',
          error: '',
          dirty: true,
          teachers: [
            ...current.teachers,
            {
              teacherId: teacherObj.id,
              teacherName: teacherObj.fullName,
              roleInSession: 'Substitute',
              status: 'Present',
              note: '',
              isExpected: false,
            },
          ],
        },
      };
    });
  };

  const handleRemoveSubstituteTeacher = (scheduleId, teacherId) => {
    setDrafts((prev) => {
      const current = prev[scheduleId];
      if (!current) return prev;
      return {
        ...prev,
        [scheduleId]: {
          ...current,
          error: '',
          dirty: true,
          teachers: current.teachers.filter(
            (t) => Number(t.teacherId) !== Number(teacherId)
          ),
        },
      };
    });
  };

  const handleSaveSession = async (session) => {
    if (!isBranchManager) return;
    const scheduleId = session.scheduleId;
    const draft = drafts[scheduleId];
    if (!draft || draft.saving) return;

    if (!draft.teachers.length) {
      setDrafts((prev) => ({
        ...prev,
        [scheduleId]: {
          ...prev[scheduleId],
          error: 'Buổi học chưa có giáo viên nào để lưu điểm danh.',
        },
      }));
      return;
    }

    const hasUnselected = draft.teachers.some(
      (t) => t.status !== 'Present' && t.status !== 'Absent'
    );
    if (hasUnselected) {
      setDrafts((prev) => ({
        ...prev,
        [scheduleId]: {
          ...prev[scheduleId],
          error: 'Vui lòng chọn Có mặt hoặc Vắng cho tất cả giáo viên trước khi lưu.',
        },
      }));
      return;
    }

    setDrafts((prev) => ({
      ...prev,
      [scheduleId]: {
        ...prev[scheduleId],
        saving: true,
        error: '',
      },
    }));

    try {
      const payload = {
        scheduleId,
        items: draft.teachers.map((t) => ({
          teacherId: Number(t.teacherId),
          roleInSession: t.roleInSession,
          status: t.status,
          note: t.note?.trim() || null,
        })),
      };

      const res = await axiosClient.post('/teacher-attendances/bulk', payload);
      const updatedSession = res.data;

      setDailyData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          sessions: (prev.sessions || []).map((s) =>
            s.scheduleId === scheduleId ? updatedSession : s
          ),
        };
      });

      setDrafts((prev) => ({
        ...prev,
        [scheduleId]: buildSessionDraft(updatedSession),
      }));

      showToast(`Đã lưu điểm danh giáo viên cho lớp ${session.className}.`, 'success');
    } catch (err) {
      const msg = extractApiError(err, 'Không thể lưu điểm danh giáo viên. Vui lòng thử lại.');
      setDrafts((prev) => ({
        ...prev,
        [scheduleId]: {
          ...prev[scheduleId],
          saving: false,
          error: msg,
        },
      }));
    }
  };

  const isFutureLocked = isBranchManager && dailyData != null && !dailyData.canMark;

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Toast thông báo */}
      {toast && (
        <div
          role="status"
          className={`toast-panel fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-full shadow-modal text-sm font-medium ${
            toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-teal text-white'
          }`}
        >
          {toast.type === 'error' ? (
            <XCircleIcon className="h-4 w-4 shrink-0" />
          ) : (
            <CheckIcon className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      <PageHeader
        eyebrow="Hằng ngày"
        title="Điểm danh giáo viên"
        description={
          isSuperAdmin
            ? 'Theo dõi tình hình điểm danh giáo viên chính, phụ giảng và giáo viên hỗ trợ theo từng buổi học.'
            : 'Điểm danh giáo viên chính, phụ giảng và ghi nhận giáo viên hỗ trợ đột xuất theo từng ca học.'
        }
      />

      {/* Ghi chú phân quyền SuperAdmin */}
      {isSuperAdmin && (
        <div className="rounded-card border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs md:text-sm text-amber-900 flex items-start gap-2.5">
          <EyeIcon className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <span className="font-semibold">Chế độ chỉ xem:</span> Quản trị cấp cao theo dõi dữ liệu điểm danh giáo viên toàn hệ thống. Quản lý chi nhánh trực tiếp thực hiện điểm danh.
          </div>
        </div>
      )}

      {/* Thanh chọn ngày & lọc chi nhánh */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label
                htmlFor="dta-date-input"
                className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
              >
                Ngày điểm danh
              </label>
              <input
                id="dta-date-input"
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="h-10 rounded-full border border-line bg-surface px-4 text-sm text-ink focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedDate((d) => shiftDateISO(d, -1))}
                className="h-10 px-3.5 rounded-full border border-line bg-surface hover:bg-mint-canvas text-teal text-xs font-medium active:scale-95 transition-[transform,background-color] duration-150 cursor-pointer"
              >
                ← Hôm trước
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayISO)}
                className="h-10 px-3.5 rounded-full bg-gold-soft border border-gold/40 text-teal hover:bg-gold-soft/80 text-xs font-semibold active:scale-95 transition-[transform,background-color] duration-150 cursor-pointer"
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate((d) => shiftDateISO(d, 1))}
                className="h-10 px-3.5 rounded-full border border-line bg-surface hover:bg-mint-canvas text-teal text-xs font-medium active:scale-95 transition-[transform,background-color] duration-150 cursor-pointer"
              >
                Hôm sau →
              </button>
            </div>
          </div>

          {isSuperAdmin && (
            <div className="w-full md:w-64">
              <label
                htmlFor="dta-branch-filter"
                className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
              >
                Cơ sở
              </label>
              <CustomSelect
                id="dta-branch-filter"
                value={selectedBranchId}
                onChange={(v) => setSelectedBranchId(v)}
                options={branchOptions}
              />
            </div>
          )}
        </div>

        {/* Tóm tắt nhanh trong ngày */}
        {!loading && !error && (
          <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-line/60 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-subtle px-3 py-1 font-medium text-ink">
              <CalendarIcon className="h-3.5 w-3.5 text-teal shrink-0" />
              <span>Ngày: <strong>{formatDate(selectedDate)}</strong></span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 font-medium text-ink">
              Tổng buổi: <strong className="tabular-nums">{summaryStats.total}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
              Đã điểm danh: <strong className="tabular-nums">{summaryStats.marked}</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-medium text-amber-800">
              Chưa điểm danh: <strong className="tabular-nums">{summaryStats.unmarked}</strong>
            </span>
          </div>
        )}
      </Card>

      {/* Cảnh báo ngày tương lai cho BranchManager */}
      {isFutureLocked && (
        <div className="rounded-card border border-amber-200 bg-amber-50 px-4 py-3 text-xs md:text-sm text-amber-900 flex items-start gap-2.5">
          <LockIcon className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
          <div>
            <span className="font-semibold">Chưa tới ngày học:</span> Chỉ có thể chấm điểm danh giáo viên cho các buổi học hôm nay ({formatDate(dailyData?.today || todayISO)}) hoặc các ngày đã qua.
          </div>
        </div>
      )}

      {/* Báo lỗi tải dữ liệu */}
      {error && (
        <div className="rounded-card border border-rose-200 bg-rose-50 p-4 text-rose-800 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <AlertTriangleIcon className="h-4 w-4 shrink-0" />
            <span>{error}</span>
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

      {/* Trạng thái đang tải */}
      {loading && (
        <Card className="p-5 space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="animate-pulse rounded-2xl bg-surface-subtle h-28 w-full"
            />
          ))}
        </Card>
      )}

      {/* Trạng thái rỗng */}
      {!loading && !error && groupedByShift.length === 0 && (
        <Card className="px-6 py-12 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gold-soft text-teal">
            <TeacherAttendanceIcon className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-ink">
            Không có buổi học nào trong ngày {formatDate(selectedDate)}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs md:text-sm text-ink-secondary">
            Chọn ngày khác hoặc kiểm tra lại bộ lọc cơ sở để xem lịch giảng dạy.
          </p>
        </Card>
      )}

      {/* Danh sách buổi học nhóm theo ca / khung giờ */}
      {!loading && !error && groupedByShift.length > 0 && (
        <div className="space-y-6">
          {groupedByShift.map((group) => (
            <section key={group.slotKey} className="space-y-3">
              {/* Header nhóm ca */}
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal px-3.5 py-1 text-xs font-bold text-white shadow-xs">
                  <TimeclockIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>Ca {group.slotKey}</span>
                </span>
                <span className="text-xs font-medium text-ink-muted">
                  {group.sessions.length} buổi học
                </span>
                <div className="h-px flex-1 bg-line" />
              </div>

              {/* Các thẻ buổi học trong ca */}
              <div className="space-y-4">
                {group.sessions.map((session) => {
                  const draft = drafts[session.scheduleId] || buildSessionDraft(session);
                  const canEditSession =
                    isBranchManager && Boolean(dailyData?.canMark) && Boolean(session.canMark);

                  const existingTeacherIds = new Set(
                    draft.teachers.map((t) => Number(t.teacherId))
                  );
                  const availableSubTeachers = branchTeachers.filter(
                    (t) => !existingTeacherIds.has(Number(t.id))
                  );

                  return (
                    <Card key={session.scheduleId} className="overflow-hidden">
                      {/* Header buổi học */}
                      <div className="border-b border-line/70 bg-surface-subtle/70 px-4 py-3.5 md:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm md:text-base font-bold text-teal">
                              {session.className}
                            </h3>
                            {session.isMarked ? (
                              <Badge variant="emerald" className="normal-case tracking-normal text-[11px]">
                                <CheckIcon className="h-3 w-3 shrink-0" />
                                <span>Đã điểm danh</span>
                              </Badge>
                            ) : (
                              <Badge variant="neutral" className="normal-case tracking-normal text-[11px]">
                                Chưa điểm danh
                              </Badge>
                            )}
                            {draft.dirty && canEditSession && (
                              <Badge variant="amber" className="normal-case tracking-normal text-[11px]">
                                Chưa lưu
                              </Badge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary">
                            <span className="inline-flex items-center gap-1">
                              <TimeclockIcon className="h-3.5 w-3.5 shrink-0 text-teal" />
                              <span>{formatTimeShort(session.startTime)} – {formatTimeShort(session.endTime)}</span>
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <DoorIcon className="h-3.5 w-3.5 shrink-0 text-teal" />
                              <span>{session.room || 'Chưa xếp phòng'}</span>
                            </span>
                            {isSuperAdmin && session.branchName && (
                              <span className="inline-flex items-center gap-1">
                                <BranchBuildingIcon className="h-3.5 w-3.5 shrink-0 text-teal" />
                                <span>{session.branchName}</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {session.isMarked && session.markedByName && (
                          <div className="text-[11px] text-ink-muted sm:text-right shrink-0">
                            <p>
                              Người chấm:{' '}
                              <span className="font-semibold text-ink-secondary">
                                {session.markedByName}
                              </span>
                            </p>
                            {session.markedAt && (
                              <p className="tabular-nums">{formatDateTime(session.markedAt)}</p>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Danh sách giáo viên của buổi học */}
                      <div className="p-4 md:p-5 space-y-3">
                        {draft.teachers.length === 0 ? (
                          <p className="text-xs text-ink-muted italic">
                            Chưa có giáo viên nào được phân công trong buổi học này.
                          </p>
                        ) : (
                          <div className="divide-y divide-line/60">
                            {draft.teachers.map((teacher) => {
                              const roleMeta = ROLE_META[teacher.roleInSession] || {
                                label: teacher.roleInSession,
                                variant: 'neutral',
                              };
                              const isPresent = teacher.status === 'Present';
                              const isAbsent = teacher.status === 'Absent';

                              return (
                                <div
                                  key={`${session.scheduleId}-${teacher.teacherId}`}
                                  className="py-3 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-center gap-3"
                                >
                                  {/* Thông tin giáo viên */}
                                  <div className="flex items-center gap-2.5 lg:w-64 shrink-0 min-w-0">
                                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-soft border border-gold/40 text-xs font-bold text-teal">
                                      {getInitials(teacher.teacherName)}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-ink truncate">
                                        {teacher.teacherName}
                                      </p>
                                      <div className="mt-0.5 flex items-center gap-1.5">
                                        <Badge
                                          variant={roleMeta.variant}
                                          className="normal-case tracking-normal text-[10px] px-2 py-0"
                                        >
                                          {roleMeta.label}
                                        </Badge>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Nút chọn Có mặt / Vắng hoặc Badge chỉ xem */}
                                  <div className="flex items-center gap-2 shrink-0">
                                    {canEditSession ? (
                                      <div
                                        className="inline-flex items-center gap-1.5"
                                        role="group"
                                        aria-label={`Điểm danh ${teacher.teacherName}`}
                                      >
                                        <button
                                          type="button"
                                          disabled={draft.saving}
                                          onClick={() =>
                                            updateTeacherRow(
                                              session.scheduleId,
                                              teacher.teacherId,
                                              { status: 'Present' }
                                            )
                                          }
                                          className={`inline-flex items-center gap-1 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                                            isPresent
                                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                              : 'bg-surface text-ink-secondary border-line hover:border-emerald-400 hover:text-emerald-700'
                                          }`}
                                        >
                                          <CheckIcon className="h-3.5 w-3.5 shrink-0" />
                                          <span>Có mặt</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={draft.saving}
                                          onClick={() =>
                                            updateTeacherRow(
                                              session.scheduleId,
                                              teacher.teacherId,
                                              { status: 'Absent' }
                                            )
                                          }
                                          className={`inline-flex items-center gap-1 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                                            isAbsent
                                              ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                              : 'bg-surface text-ink-secondary border-line hover:border-rose-400 hover:text-rose-700'
                                          }`}
                                        >
                                          <CloseIcon className="h-3.5 w-3.5 shrink-0" />
                                          <span>Vắng</span>
                                        </button>
                                      </div>
                                    ) : (
                                      <Badge
                                        variant={
                                          isPresent
                                            ? 'emerald'
                                            : isAbsent
                                              ? 'rose'
                                              : 'neutral'
                                        }
                                        className="normal-case tracking-normal text-xs"
                                      >
                                        {isPresent ? (
                                          <>
                                            <CheckIcon className="h-3 w-3 shrink-0" />
                                            <span>Có mặt</span>
                                          </>
                                        ) : isAbsent ? (
                                          <>
                                            <CloseIcon className="h-3 w-3 shrink-0" />
                                            <span>Vắng</span>
                                          </>
                                        ) : (
                                          'Chưa chấm'
                                        )}
                                      </Badge>
                                    )}
                                  </div>

                                  {/* Ô ghi chú tùy chọn + Nút xóa GV đột xuất */}
                                  <div className="flex flex-1 items-center gap-2 min-w-0">
                                    {canEditSession ? (
                                      <input
                                        type="text"
                                        maxLength={500}
                                        disabled={draft.saving}
                                        placeholder="Ghi chú (tùy chọn)..."
                                        value={teacher.note}
                                        onChange={(e) =>
                                          updateTeacherRow(
                                            session.scheduleId,
                                            teacher.teacherId,
                                            { note: e.target.value }
                                          )
                                        }
                                        className="w-full h-9 rounded-full border border-line bg-surface px-3.5 text-xs text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle"
                                      />
                                    ) : teacher.note ? (
                                      <p className="flex items-start gap-1.5 text-xs text-ink-secondary bg-surface-subtle rounded-xl px-3 py-1.5 border border-line/60 w-full">
                                        <MessagesIcon className="h-3.5 w-3.5 shrink-0 mt-0.5 text-ink-muted" />
                                        <span>{teacher.note}</span>
                                      </p>
                                    ) : (
                                      <span className="text-xs text-ink-muted">—</span>
                                    )}

                                    {canEditSession && teacher.roleInSession === 'Substitute' && (
                                      <button
                                        type="button"
                                        disabled={draft.saving}
                                        onClick={() =>
                                          handleRemoveSubstituteTeacher(
                                            session.scheduleId,
                                            teacher.teacherId
                                          )
                                        }
                                        title="Xóa giáo viên hỗ trợ này"
                                        aria-label={`Xóa giáo viên hỗ trợ ${teacher.teacherName}`}
                                        className="h-9 px-3 rounded-full border border-rose-200 bg-rose-50 text-rose-600 text-xs font-semibold hover:bg-rose-100 shrink-0 cursor-pointer disabled:opacity-50"
                                      >
                                        Xóa
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Khu vực thêm giáo viên hỗ trợ đột xuất & nút Lưu (chỉ BranchManager khi được chấm) */}
                        {canEditSession && (
                          <div className="pt-3 border-t border-line/60 space-y-3">
                            {draft.error && (
                              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                                <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                                <span>{draft.error}</span>
                              </div>
                            )}

                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                              {/* Thêm giáo viên hỗ trợ đột xuất */}
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 max-w-md">
                                <CustomSelect
                                  disabled={draft.saving || availableSubTeachers.length === 0}
                                  value={draft.selectedSubTeacherId}
                                  onChange={(v) =>
                                    handleSelectSubTeacher(session.scheduleId, v)
                                  }
                                  wrapperClassName="flex-1"
                                  aria-label="Chọn giáo viên hỗ trợ đột xuất"
                                  options={[
                                    {
                                      value: '',
                                      label:
                                        availableSubTeachers.length === 0
                                          ? '-- Không còn giáo viên cùng cơ sở --'
                                          : '-- Thêm giáo viên hỗ trợ đột xuất --',
                                    },
                                    ...availableSubTeachers.map((t) => ({
                                      value: String(t.id),
                                      label: `${t.fullName}${t.phoneNumber ? ` (${t.phoneNumber})` : ''}`,
                                    })),
                                  ]}
                                />
                                <SecondaryButton
                                  type="button"
                                  disabled={draft.saving || !draft.selectedSubTeacherId}
                                  onClick={() =>
                                    handleAddSubstituteTeacher(session.scheduleId)
                                  }
                                  className="!px-4 !py-2 !text-xs shrink-0"
                                >
                                  <PlusIcon className="h-3.5 w-3.5 shrink-0" />
                                  <span>Thêm hỗ trợ</span>
                                </SecondaryButton>
                              </div>

                              {/* Nút Lưu điểm danh buổi học */}
                              <PrimaryButton
                                type="button"
                                disabled={draft.saving || draft.teachers.length === 0}
                                onClick={() => handleSaveSession(session)}
                                className="!px-5 !py-2.5 !text-xs md:!text-sm shrink-0 self-end md:self-auto"
                              >
                                {draft.saving ? (
                                  <>
                                    <span className="w-3.5 h-3.5 border-2 border-teal border-t-transparent rounded-full animate-spin" />
                                    <span>Đang lưu...</span>
                                  </>
                                ) : session.isMarked ? (
                                  <span>Cập nhật điểm danh</span>
                                ) : (
                                  <span>Lưu điểm danh</span>
                                )}
                              </PrimaryButton>
                            </div>
                          </div>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
