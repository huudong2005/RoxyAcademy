import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import ConfirmModal from '../components/ConfirmModal';
import { getStoredUser } from '../utils/authStorage';
import { getLocalTodayISO } from '../utils/formatters';
import {
  PageHeader,
  Card,
  PrimaryButton,
  SecondaryButton,
  IconButton,
  CustomSelect,
  Badge,
} from '../components/ui';

export default function Schedules() {
  const navigate = useNavigate();

  // Thông tin user đăng nhập
  const [currentUser] = useState(() => getStoredUser());

  const isSuperAdmin = currentUser.role === 'SuperAdmin';
  const isBranchManager = currentUser.role === 'BranchManager';
  const canDelete = isSuperAdmin || isBranchManager;
  const canCreateEdit = canDelete;
  const isStaffManager = isSuperAdmin || isBranchManager;

  // Xử lý ngày / tuần (Thứ Hai -> Chủ Nhật), dùng múi giờ VN làm chuẩn cho "Hôm nay"
  const parseISODate = (isoStr) => {
    if (!isoStr) return new Date();
    const [y, m, d] = isoStr.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  };

  const formatDateISO = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const addDaysISO = (isoStr, deltaDays) => {
    const d = parseISODate(isoStr);
    d.setDate(d.getDate() + deltaDays);
    return formatDateISO(d);
  };

  const getMonday = (d) => {
    const date = new Date(d);
    const day = date.getDay();
    const diff = date.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(date.setDate(diff));
    monday.setHours(0, 0, 0, 0);
    return monday;
  };

  const todayVnISO = useMemo(() => getLocalTodayISO(), []);

  // Chế độ xem: mặc định xem theo Ngày hôm nay
  const [viewMode, setViewMode] = useState('day');
  const [selectedDate, setSelectedDate] = useState(() => todayVnISO);
  const [currentMonday, setCurrentMonday] = useState(() => getMonday(parseISODate(todayVnISO)));

  // 7 ngày trong tuần (dùng cho chế độ Xem Tuần)
  const weekDays = useMemo(() => {
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(currentMonday);
      d.setDate(currentMonday.getDate() + i);
      days.push(d);
    }
    return days;
  }, [currentMonday]);

  const weekFromDate = useMemo(() => formatDateISO(weekDays[0]), [weekDays]);
  const weekToDate = useMemo(() => formatDateISO(weekDays[6]), [weekDays]);

  // Tham số ngày gọi API: xem Ngày chỉ gọi đúng 1 ngày (fromDate = toDate = selectedDate)
  const apiFromDate = viewMode === 'day' ? selectedDate : weekFromDate;
  const apiToDate = viewMode === 'day' ? selectedDate : weekToDate;

  // Bộ lọc & tìm nhanh
  const [branchFilter, setBranchFilter] = useState(() => {
    if (isBranchManager && currentUser.branchId) {
      return String(currentUser.branchId);
    }
    return '';
  });
  const [classFilter, setClassFilter] = useState('');
  const [teacherFilter, setTeacherFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Dữ liệu danh mục
  const [branches, setBranches] = useState([]);
  const [classes, setClasses] = useState([]);
  const [teachers, setTeachers] = useState([]);

  // Dữ liệu lịch học
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Modal Sửa buổi học
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  const [formData, setFormData] = useState({
    classId: '',
    studyDate: todayVnISO,
    startTime: '08:00',
    endTime: '09:30',
    room: '',
    substituteTeacherId: '',
    status: 'Scheduled',
    note: '',
  });

  // Tải danh mục bổ trợ
  useEffect(() => {
    let ignore = false;
    const fetchMetadata = async () => {
      try {
        const [branchRes, classRes, teacherRes] = await Promise.allSettled([
          axiosClient.get('/Branches'),
          axiosClient.get('/Classes'),
          axiosClient.get('/Users?role=Teacher&pageSize=100'),
        ]);

        if (!ignore) {
          if (branchRes.status === 'fulfilled') setBranches(branchRes.value.data || []);
          if (classRes.status === 'fulfilled') setClasses(classRes.value.data || []);
          if (teacherRes.status === 'fulfilled') {
            const tData = teacherRes.value.data;
            setTeachers(tData.items || tData || []);
          }
        }
      } catch (err) {
        console.warn('Lỗi tải danh mục bổ trợ cho Schedules:', err);
      }
    };
    fetchMetadata();
    return () => {
      ignore = true;
    };
  }, []);

  // Tải danh sách Schedules
  useEffect(() => {
    let ignore = false;

    const loadSchedules = async () => {
      setLoading(true);
      setError('');
      try {
        const params = {
          fromDate: apiFromDate,
          toDate: apiToDate,
        };
        if (branchFilter) params.branchId = branchFilter;
        if (classFilter) params.classId = classFilter;
        if (teacherFilter) params.teacherId = teacherFilter;

        const res = await axiosClient.get('/Schedules', { params });
        if (!ignore) {
          setSchedules(res.data || []);
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi tải lịch học:', err);
          if (err.response?.status === 403) {
            setError('Bạn không có quyền truy cập lịch học này.');
          } else {
            setError('Không thể tải dữ liệu lịch học. Vui lòng thử lại.');
          }
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    loadSchedules();

    return () => {
      ignore = true;
    };
  }, [apiFromDate, apiToDate, branchFilter, classFilter, teacherFilter, reloadKey]);

  // Lọc nhanh phía client theo tên lớp, giáo viên, phòng, chi nhánh
  const filteredSchedules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return schedules;
    return schedules.filter((item) => {
      const fields = [
        item.className,
        item.mainTeacherName,
        item.assistantTeacherName,
        item.substituteTeacherName,
        item.room,
        item.branchName,
      ];
      return fields.some((f) => f && String(f).toLowerCase().includes(q));
    });
  }, [schedules, searchQuery]);

  // Gom lịch học theo ngày (dùng cho Xem Tuần): { "YYYY-MM-DD": [s1, s2] }
  const schedulesByDate = useMemo(() => {
    const map = {};
    weekDays.forEach((d) => {
      map[formatDateISO(d)] = [];
    });
    filteredSchedules.forEach((item) => {
      const dateKey = item.studyDate?.split('T')[0];
      if (map[dateKey]) {
        map[dateKey].push(item);
      } else {
        map[dateKey] = [item];
      }
    });

    // Sắp xếp các buổi học trong ngày theo giờ bắt đầu
    Object.keys(map).forEach((k) => {
      map[k].sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    });
    return map;
  }, [weekDays, filteredSchedules]);

  // Format giờ từ "08:30:00" -> "08:30"
  const formatTime = (timeStr) => {
    if (!timeStr) return '';
    return timeStr.slice(0, 5);
  };

  // Danh sách buổi học của ngày đang chọn (Xem Ngày)
  const daySchedules = useMemo(() => {
    return filteredSchedules
      .filter((item) => (item.studyDate?.split('T')[0] || '') === selectedDate)
      .sort((a, b) => {
        const startCmp = (a.startTime || '').localeCompare(b.startTime || '');
        if (startCmp !== 0) return startCmp;
        const endCmp = (a.endTime || '').localeCompare(b.endTime || '');
        if (endCmp !== 0) return endCmp;
        return (a.className || '').localeCompare(b.className || '', 'vi');
      });
  }, [filteredSchedules, selectedDate]);

  // Thống kê đầu danh sách cho Xem Ngày
  const dayStats = useMemo(() => {
    const total = daySchedules.length;
    const cancelled = daySchedules.filter((s) => s.status === 'Cancelled').length;
    const unmarkedAttendance = daySchedules.filter(
      (s) => s.status !== 'Cancelled' && !s.hasAttendance
    ).length;
    return { total, cancelled, unmarkedAttendance };
  }, [daySchedules]);

  // Nhóm theo Chi nhánh -> Khung giờ (Xem Ngày)
  const groupedDaySchedules = useMemo(() => {
    const branchMap = new Map();
    daySchedules.forEach((item) => {
      const branchKey = item.branchName || 'Chưa gắn chi nhánh';
      if (!branchMap.has(branchKey)) {
        branchMap.set(branchKey, {
          branchName: branchKey,
          totalCount: 0,
          slotsMap: new Map(),
        });
      }
      const branchGroup = branchMap.get(branchKey);
      branchGroup.totalCount += 1;

      const start = formatTime(item.startTime) || '--:--';
      const end = formatTime(item.endTime) || '--:--';
      const slotKey = `${start} - ${end}`;
      if (!branchGroup.slotsMap.has(slotKey)) {
        branchGroup.slotsMap.set(slotKey, {
          slotLabel: slotKey,
          sortKey: `${item.startTime || ''}|${item.endTime || ''}`,
          items: [],
        });
      }
      branchGroup.slotsMap.get(slotKey).items.push(item);
    });

    return Array.from(branchMap.values())
      .sort((a, b) => a.branchName.localeCompare(b.branchName, 'vi'))
      .map((branchGroup) => ({
        branchName: branchGroup.branchName,
        totalCount: branchGroup.totalCount,
        slots: Array.from(branchGroup.slotsMap.values()).sort((a, b) =>
          a.sortKey.localeCompare(b.sortKey)
        ),
      }));
  }, [daySchedules]);

  // Chuyển chế độ xem Ngày / Tuần (giữ nguyên bộ lọc & ngày đang chọn)
  const handleSwitchViewMode = (mode) => {
    if (mode === viewMode) return;
    if (mode === 'week') {
      setCurrentMonday(getMonday(parseISODate(selectedDate)));
    }
    setViewMode(mode);
  };

  // Điều hướng ngày (Xem Ngày)
  const handlePrevDay = () => {
    setSelectedDate((prev) => addDaysISO(prev, -1));
  };
  const handleNextDay = () => {
    setSelectedDate((prev) => addDaysISO(prev, 1));
  };
  const handleTodayDay = () => {
    setSelectedDate(todayVnISO);
  };

  // Điều hướng tuần (Xem Tuần)
  const handlePrevWeek = () => {
    const newMonday = new Date(currentMonday.getTime() - 7 * 24 * 60 * 60 * 1000);
    setCurrentMonday(newMonday);
    setSelectedDate(formatDateISO(newMonday));
  };
  const handleNextWeek = () => {
    const newMonday = new Date(currentMonday.getTime() + 7 * 24 * 60 * 60 * 1000);
    setCurrentMonday(newMonday);
    setSelectedDate(formatDateISO(newMonday));
  };
  const handleTodayWeek = () => {
    const newMonday = getMonday(parseISODate(todayVnISO));
    setCurrentMonday(newMonday);
    setSelectedDate(todayVnISO);
  };

  // Định dạng ngày hiển thị tiếng Việt
  const formatHeaderDate = (d) => {
    const day = d.getDate();
    const month = d.getMonth() + 1;
    return `${day}/${month}`;
  };

  const formatFullVietnameseDate = (isoStr) => {
    const d = parseISODate(isoStr);
    const dayNames = [
      'Chủ Nhật',
      'Thứ Hai',
      'Thứ Ba',
      'Thứ Tư',
      'Thứ Năm',
      'Thứ Sáu',
      'Thứ Bảy',
    ];
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dayNames[d.getDay()]}, ${dd}/${mm}/${yyyy}`;
  };

  const getDayOfWeekName = (index) => {
    const names = [
      'Thứ Hai',
      'Thứ Ba',
      'Thứ Tư',
      'Thứ Năm',
      'Thứ Sáu',
      'Thứ Bảy',
      'Chủ Nhật',
    ];
    return names[index];
  };

  const getShortDayName = (index) => {
    const names = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    return names[index];
  };

  // Mở modal Sửa
  const handleOpenEditModal = (schedule) => {
    setEditingSchedule(schedule);
    setModalError('');
    setFormData({
      classId: schedule.classId || '',
      studyDate: schedule.studyDate ? schedule.studyDate.split('T')[0] : todayVnISO,
      startTime: schedule.startTime ? schedule.startTime.slice(0, 5) : '08:00',
      endTime: schedule.endTime ? schedule.endTime.slice(0, 5) : '09:30',
      room: schedule.room || '',
      substituteTeacherId: schedule.substituteTeacherId || '',
      status: schedule.status || 'Scheduled',
      note: schedule.note || '',
    });
    setModalOpen(true);
  };

  const [confirmModal, setConfirmModal] = useState(null);
  const [detailSchedule, setDetailSchedule] = useState(null);

  const handleOpenDetail = (schedule) => {
    setDetailSchedule(schedule);
  };

  const handleCloseDetail = () => {
    setDetailSchedule(null);
  };

  // Hủy buổi học (chuyển status -> Cancelled, giữ nguyên các trường khác)
  const handleCancelSchedule = (item) => {
    if (!item || item.status === 'Cancelled' || item.hasAttendance) return;
    setConfirmModal({
      mode: 'confirm',
      title: 'Xác nhận hủy buổi học',
      message: `Bạn có chắc chắn muốn hủy buổi học lớp "${item.className}" (${formatTime(item.startTime)} – ${formatTime(item.endTime)}) không?`,
      onConfirm: async () => {
        try {
          const normStart =
            item.startTime && item.startTime.length === 5
              ? `${item.startTime}:00`
              : item.startTime || '08:00:00';
          const normEnd =
            item.endTime && item.endTime.length === 5
              ? `${item.endTime}:00`
              : item.endTime || '09:30:00';

          await axiosClient.put(`/Schedules/${item.id}`, {
            studyDate: item.studyDate ? item.studyDate.split('T')[0] : selectedDate,
            startTime: normStart,
            endTime: normEnd,
            room: item.room || null,
            substituteTeacherId: item.substituteTeacherId || null,
            status: 'Cancelled',
            note: item.note || null,
          });
          setReloadKey((k) => k + 1);
        } catch (err) {
          console.error('Lỗi khi hủy buổi học:', err);
          const msg =
            err.response?.data?.message ||
            err.response?.data ||
            'Không thể hủy buổi học. Vui lòng kiểm tra lại.';
          setConfirmModal({
            mode: 'alert',
            title: 'Không thể hủy buổi học',
            message: typeof msg === 'string' ? msg : JSON.stringify(msg),
          });
        }
      },
    });
  };

  // Xóa buổi học
  const handleDeleteSchedule = (id) => {
    setConfirmModal({
      mode: 'confirm',
      title: 'Xác nhận xóa buổi học',
      message: 'Bạn có chắc chắn muốn xóa buổi học này không?',
      onConfirm: async () => {
        try {
          await axiosClient.delete(`/Schedules/${id}`);
          setReloadKey((k) => k + 1);
        } catch (err) {
          console.error('Lỗi khi xóa buổi học:', err);
          const msg =
            err.response?.data?.message ||
            err.response?.data ||
            'Không thể xóa buổi học. Vui lòng kiểm tra lại.';
          setConfirmModal({
            mode: 'alert',
            title: 'Không thể xóa buổi học',
            message: typeof msg === 'string' ? msg : JSON.stringify(msg),
          });
        }
      },
    });
  };

  // Submit modal (chỉ chỉnh sửa buổi học)
  const handleModalSubmit = async (e) => {
    e.preventDefault();
    setModalError('');

    if (!editingSchedule) return;

    if (!formData.studyDate) {
      setModalError('Vui lòng chọn ngày học.');
      return;
    }

    if (!formData.startTime || !formData.endTime) {
      setModalError('Vui lòng nhập đầy đủ giờ bắt đầu và kết thúc.');
      return;
    }

    // Kiểm tra endTime > startTime
    if (formData.endTime <= formData.startTime) {
      setModalError('Giờ kết thúc phải diễn ra sau giờ bắt đầu.');
      return;
    }

    setModalSubmitting(true);

    try {
      // Chuẩn hóa giờ HH:mm -> HH:mm:ss nếu cần
      const normStart =
        formData.startTime.length === 5 ? `${formData.startTime}:00` : formData.startTime;
      const normEnd =
        formData.endTime.length === 5 ? `${formData.endTime}:00` : formData.endTime;

      // Cập nhật buổi học (PUT /api/Schedules/{id})
      const updatePayload = {
        studyDate: formData.studyDate,
        startTime: normStart,
        endTime: normEnd,
        room: formData.room?.trim() || null,
        substituteTeacherId: formData.substituteTeacherId
          ? Number(formData.substituteTeacherId)
          : null,
        status: formData.status,
        note: formData.note?.trim() || null,
      };
      await axiosClient.put(`/Schedules/${editingSchedule.id}`, updatePayload);

      setModalOpen(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      console.error('Lỗi khi lưu buổi học:', err);
      const msg =
        err.response?.data?.message ||
        err.response?.data ||
        'Không thể lưu buổi học. Vui lòng kiểm tra lại.';
      setModalError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setModalSubmitting(false);
    }
  };

  // Badge trạng thái buổi học
  const renderStatusBadge = (status) => {
    switch (status) {
      case 'Completed':
        return (
          <Badge variant="emerald">
            <span className="bg-emerald-500 w-1.5 h-1.5 rounded-full" />
            Đã hoàn thành
          </Badge>
        );
      case 'Cancelled':
        return (
          <Badge variant="rose" className="line-through">
            <span className="bg-rose-500 w-1.5 h-1.5 rounded-full" />
            Đã hủy
          </Badge>
        );
      case 'Scheduled':
      default:
        return (
          <Badge variant="blue">
            <span className="bg-blue-500 w-1.5 h-1.5 rounded-full" />
            Đã lên lịch
          </Badge>
        );
    }
  };

  // Nhãn trạng thái điểm danh giáo viên trên thẻ buổi học (chỉ SuperAdmin & BranchManager)
  const renderTeacherAttendanceBadge = (item) => {
    if (!isStaffManager) return null;
    if (item.hasTeacherAttendance) {
      return (
        <Badge variant="emerald" className="text-[10px]">
          Đã điểm danh
        </Badge>
      );
    }
    if (item.status === 'Cancelled') return null;
    const studyDateKey = item.studyDate?.split('T')[0] || '';
    if (studyDateKey && studyDateKey <= todayVnISO) {
      return (
        <Badge variant="neutral" className="text-[10px]">
          Chưa điểm danh
        </Badge>
      );
    }
    return null;
  };

  // Nhãn điểm danh học sinh (Xem Ngày & Chi tiết)
  const renderStudentAttendanceBadge = (item) => {
    if (item.hasAttendance) {
      return (
        <Badge variant="emerald" className="text-[10px]">
          Đã điểm danh HS
        </Badge>
      );
    }
    return (
      <Badge variant={item.status === 'Cancelled' ? 'neutral' : 'amber'} className="text-[10px]">
        Chưa điểm danh HS
      </Badge>
    );
  };

  // Dòng gọn một buổi học (Xem Ngày) — 1 dòng trên desktop, khối gọn trên mobile
  const renderDayScheduleRow = (item) => {
    const isCancelled = item.status === 'Cancelled';
    const isAttendanceLocked = Boolean(item.hasAttendance);

    return (
      <div
        key={item.id}
        onClick={() => handleOpenDetail(item)}
        title="Nhấn để xem chi tiết buổi học"
        className={`px-3.5 sm:px-4 py-2.5 transition-colors duration-150 ease-out hover:bg-mint-canvas/40 cursor-pointer flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-3 ${
          isCancelled ? 'opacity-60 bg-surface-subtle/50' : ''
        }`}
      >
        {/* Hàng trên trên mobile / Cột 1 trên desktop: Giờ học + Badges trên mobile */}
        <div className="flex items-center justify-between gap-2 lg:w-[96px] lg:shrink-0">
          <span className="text-xs font-semibold text-ink tabular-nums whitespace-nowrap">
            {formatTime(item.startTime)} – {formatTime(item.endTime)}
          </span>
          <div className="flex items-center gap-1 flex-wrap justify-end lg:hidden">
            {renderStatusBadge(item.status)}
            {renderStudentAttendanceBadge(item)}
          </div>
        </div>

        {/* Cột 2: Tên lớp (bấm mở điểm danh HS) */}
        <div className="min-w-0 lg:w-[21%] lg:shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/attendance?scheduleId=${item.id}`);
            }}
            title="Nhấn để điểm danh học sinh"
            className="text-left font-semibold text-sm text-teal hover:text-gold-active hover:underline cursor-pointer break-words lg:truncate lg:block lg:max-w-full"
          >
            {item.className}
          </button>
        </div>

        {/* Cột 3: Phòng học */}
        <div className="text-xs text-ink-secondary lg:w-[115px] lg:shrink-0 lg:truncate">
          <span className="text-ink-muted">🚪</span> {item.room || 'Chưa xếp phòng'}
        </div>

        {/* Cột 4: Giáo viên chính, Phụ giảng, Dạy thay */}
        <div className="flex-1 min-w-0 text-xs text-ink-secondary flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="break-words">
            <span className="text-ink-muted">GV:</span>{' '}
            <span className="font-medium text-ink">{item.mainTeacherName || 'Chưa phân công'}</span>
          </span>
          {item.assistantTeacherName && (
            <span className="text-[11px] text-ink-muted break-words">
              • Phụ giảng: {item.assistantTeacherName}
            </span>
          )}
          {item.substituteTeacherName && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
              Dạy thay: {item.substituteTeacherName}
            </span>
          )}
          {!item.substituteTeacherName &&
            item.note &&
            item.note.includes('CẦN GIÁO VIÊN DẠY THAY') && (
              <Badge variant="amber" className="text-[10px]">
                ⚠️ Cần GV dạy thay
              </Badge>
            )}
        </div>

        {/* Cột 5 (Desktop): Trạng thái buổi + Nhãn điểm danh HS */}
        <div className="hidden lg:flex items-center gap-1.5 shrink-0">
          {renderStatusBadge(item.status)}
          {renderStudentAttendanceBadge(item)}
        </div>

        {/* Cột 6: Đủ thao tác (Điểm danh HS, Xem chi tiết, Sửa, Hủy buổi, Xóa buổi) */}
        <div
          className="flex items-center justify-end gap-1 shrink-0 pt-2 border-t border-line/50 lg:pt-0 lg:border-t-0"
          onClick={(e) => e.stopPropagation()}
        >
          <IconButton
            variant="neutral"
            onClick={() => navigate(`/attendance?scheduleId=${item.id}`)}
            title="Điểm danh học sinh"
            className="!h-8 !w-8 !bg-emerald-50 !border-emerald-200 !text-emerald-700 hover:!bg-emerald-100"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </IconButton>

          <IconButton
            variant="neutral"
            onClick={() => handleOpenDetail(item)}
            title="Xem chi tiết buổi học"
            className="!h-8 !w-8"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </IconButton>

          {canCreateEdit && (
            <>
              <IconButton
                variant="neutral"
                onClick={() => handleOpenEditModal(item)}
                title="Sửa buổi học"
                className="!h-8 !w-8"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
                </svg>
              </IconButton>

              {!isCancelled && (
                <IconButton
                  variant="neutral"
                  disabled={isAttendanceLocked}
                  onClick={() => handleCancelSchedule(item)}
                  title={
                    isAttendanceLocked
                      ? 'Buổi học đã có điểm danh, không thể hủy'
                      : 'Hủy buổi học'
                  }
                  className="!h-8 !w-8 !bg-amber-50 !border-amber-200 !text-amber-700 hover:!bg-amber-100"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                  </svg>
                </IconButton>
              )}

              {canDelete && (
                <IconButton
                  variant="danger"
                  onClick={() => handleDeleteSchedule(item.id)}
                  title="Xóa buổi học"
                  className="!h-8 !w-8"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </IconButton>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  // Schedule Card Component (Xem Tuần)
  const renderScheduleCard = (item) => (
    <div
      key={item.id}
      onClick={() => handleOpenDetail(item)}
      title="Nhấn để xem chi tiết buổi học"
      className="bg-surface rounded-card p-3 border border-line/80 shadow-card hover:border-teal/40 hover:shadow-card-hover transition-[transform,box-shadow,border-color,background-color] duration-150 ease-out flex flex-col gap-1.5 text-left cursor-pointer"
    >
      {/* Hàng 1: Giờ học + Badge trạng thái */}
      <div className="flex items-center justify-between gap-1 flex-wrap">
        <span className="text-xs font-semibold text-ink flex items-center gap-1">
          🕒 {formatTime(item.startTime)} – {formatTime(item.endTime)}
        </span>
        <div className="flex items-center gap-1 flex-wrap">
          {renderStatusBadge(item.status)}
          {renderTeacherAttendanceBadge(item)}
          {item.note && item.note.includes('CẦN GIÁO VIÊN DẠY THAY') && (
            <Badge variant="amber" className="text-[10px]">
              ⚠️ Cần GV dạy thay
            </Badge>
          )}
        </div>
      </div>

      {/* Hàng 2: Tên lớp */}
      <h4
        onClick={(e) => {
          e.stopPropagation();
          navigate(`/attendance?scheduleId=${item.id}`);
        }}
        title="Nhấn để điểm danh"
        className="font-semibold text-teal text-sm leading-snug hover:text-gold-active hover:underline cursor-pointer"
      >
        {item.className}
      </h4>

      {/* Hàng 3: Phòng & Cơ sở */}
      <div className="text-xs text-ink-secondary flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>🚪 {item.room || 'Chưa xếp phòng'}</span>
        {item.branchName && (
          <>
            <span>•</span>
            <span className="break-words">🏢 {item.branchName}</span>
          </>
        )}
      </div>

      {/* Hàng 4: Giáo viên chính, Phụ giảng & Giáo viên dạy thay */}
      <div className="text-xs text-ink-secondary flex flex-col gap-0.5">
        <span>👩‍🏫 GV: {item.mainTeacherName || 'Chưa phân công'}</span>
        {item.assistantTeacherName && (
          <span className="text-[11px] text-ink-muted">
            Phụ giảng: {item.assistantTeacherName}
          </span>
        )}
      </div>

      {item.substituteTeacherName && (
        <div className="bg-amber-50 text-amber-800 border border-amber-200 rounded-lg px-2 py-0.5 text-[11px] font-medium flex items-center gap-1">
          <span>⚠️ Dạy thay: {item.substituteTeacherName}</span>
        </div>
      )}

      {/* Ghi chú nếu có (tối đa 2 dòng, nhấn vào thẻ để xem đủ) */}
      {item.note && (
        <p className="text-[11px] text-ink-secondary italic bg-surface-subtle rounded-lg px-2 py-1 border border-line/60 line-clamp-2">
          💬 {item.note}
        </p>
      )}

      {/* Hàng 5: Action Buttons (gọn dạng icon có tooltip) */}
      <div
        className="mt-1 pt-2 border-t border-line/60 flex items-center justify-end gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        <IconButton
          variant="neutral"
          onClick={() => navigate(`/attendance?scheduleId=${item.id}`)}
          title="Điểm danh buổi học này"
          className="!h-8 !w-8 !bg-emerald-50 !border-emerald-200 !text-emerald-700 hover:!bg-emerald-100"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        </IconButton>

        {canCreateEdit && (
          <>
            <IconButton
              variant="neutral"
              onClick={() => handleOpenEditModal(item)}
              title="Chỉnh sửa buổi học"
              className="!h-8 !w-8"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
              </svg>
            </IconButton>
            {canDelete && (
              <IconButton
                variant="danger"
                onClick={() => handleDeleteSchedule(item.id)}
                title="Xóa buổi học"
                className="!h-8 !w-8"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </IconButton>
            )}
          </>
        )}
      </div>
    </div>
  );

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      classFilter ||
      teacherFilter ||
      (isSuperAdmin && branchFilter)
  );

  return (
    <div className="space-y-4 max-w-full">
      {/* HEADER TRANG & CHUYỂN CHẾ ĐỘ NGÀY / TUẦN */}
      <PageHeader
        eyebrow="Thời khóa biểu"
        title="Lịch học"
        description="Quản lý lịch giảng dạy theo ngày hoặc tuần, theo chi nhánh và phân công giáo viên"
        actions={
          <div
            role="tablist"
            aria-label="Chế độ xem lịch học"
            className="inline-flex items-center rounded-full border border-line bg-surface-subtle p-1 shadow-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'day'}
              onClick={() => handleSwitchViewMode('day')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 ease-out cursor-pointer ${
                viewMode === 'day'
                  ? 'bg-teal text-gold shadow-xs'
                  : 'text-ink-secondary hover:text-teal'
              }`}
            >
              Ngày
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'week'}
              onClick={() => handleSwitchViewMode('week')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-[background-color,color,box-shadow] duration-150 ease-out cursor-pointer ${
                viewMode === 'week'
                  ? 'bg-teal text-gold shadow-xs'
                  : 'text-ink-secondary hover:text-teal'
              }`}
            >
              Tuần
            </button>
          </div>
        }
      />

      {/* THANH CÔNG CỤ: ĐIỀU HƯỚNG NGÀY/TUẦN + BỘ LỌC + TÌM NHANH */}
      <Card className="p-4 space-y-3">
        {/* Hàng 1: Điều hướng Ngày hoặc Tuần */}
        {viewMode === 'day' ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevDay}
                className="px-3 py-1.5 rounded-full border border-line bg-surface hover:bg-mint-canvas text-teal text-xs font-medium active:scale-95 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out cursor-pointer"
                title="Ngày trước"
              >
                ← Ngày trước
              </button>
              <button
                type="button"
                onClick={handleTodayDay}
                className="px-3.5 py-1.5 rounded-full bg-gold-soft border border-gold/40 text-teal hover:bg-gold-soft/80 text-xs font-semibold active:scale-95 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out cursor-pointer"
                title="Về ngày hôm nay"
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={handleNextDay}
                className="px-3 py-1.5 rounded-full border border-line bg-surface hover:bg-mint-canvas text-teal text-xs font-medium active:scale-95 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out cursor-pointer"
                title="Ngày sau"
              >
                Ngày sau →
              </button>
              <input
                type="date"
                aria-label="Chọn ngày xem lịch học"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="h-8 rounded-full border border-line bg-surface px-3 text-xs font-medium text-ink transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none cursor-pointer"
              />
            </div>

            <div className="text-xs md:text-sm font-semibold text-teal flex items-center gap-1.5 flex-wrap">
              <span>📅</span>
              <span>{formatFullVietnameseDate(selectedDate)}</span>
              {selectedDate === todayVnISO && (
                <Badge variant="gold" className="text-[10px]">
                  Hôm nay
                </Badge>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevWeek}
                className="px-3 py-1.5 rounded-full border border-line bg-surface hover:bg-mint-canvas text-teal text-xs font-medium active:scale-95 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out cursor-pointer"
                title="Tuần trước"
              >
                ← Tuần trước
              </button>
              <button
                type="button"
                onClick={handleTodayWeek}
                className="px-3.5 py-1.5 rounded-full bg-gold-soft border border-gold/40 text-teal hover:bg-gold-soft/80 text-xs font-semibold active:scale-95 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out cursor-pointer"
                title="Về tuần hôm nay"
              >
                Hôm nay
              </button>
              <button
                type="button"
                onClick={handleNextWeek}
                className="px-3 py-1.5 rounded-full border border-line bg-surface hover:bg-mint-canvas text-teal text-xs font-medium active:scale-95 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out cursor-pointer"
                title="Tuần sau"
              >
                Tuần sau →
              </button>
            </div>

            <div className="text-xs md:text-sm font-semibold text-teal flex items-center gap-1.5">
              <span>📅</span>
              <span>
                Tuần: {formatHeaderDate(weekDays[0])} – {formatHeaderDate(weekDays[6])} /{' '}
                {weekDays[6].getFullYear()}
              </span>
            </div>
          </div>
        )}

        {/* Hàng 2: Bộ lọc (Chi nhánh, Lớp, Giáo viên) + Ô tìm nhanh */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-line/60 text-xs">
          {/* Lọc Chi nhánh */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1">
              Chi nhánh:
            </label>
            <CustomSelect
              disabled={isBranchManager}
              value={branchFilter}
              onChange={(v) => setBranchFilter(v)}
              aria-label="Lọc theo chi nhánh"
              options={[
                ...(isSuperAdmin ? [{ value: '', label: '-- Tất cả chi nhánh --' }] : []),
                ...branches.map((b) => ({ value: String(b.id), label: b.branchName })),
              ]}
            />
          </div>

          {/* Lọc Lớp học */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1">
              Lớp học:
            </label>
            <CustomSelect
              value={classFilter}
              onChange={(v) => setClassFilter(v)}
              aria-label="Lọc theo lớp học"
              options={[
                { value: '', label: '-- Tất cả lớp học --' },
                ...classes.map((c) => ({ value: String(c.id), label: c.className })),
              ]}
            />
          </div>

          {/* Lọc Giáo viên */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1">
              Giáo viên:
            </label>
            <CustomSelect
              value={teacherFilter}
              onChange={(v) => setTeacherFilter(v)}
              aria-label="Lọc theo giáo viên"
              options={[
                { value: '', label: '-- Tất cả giáo viên --' },
                ...teachers.map((t) => ({ value: String(t.id), label: t.fullName })),
              ]}
            />
          </div>

          {/* Ô tìm nhanh */}
          <div>
            <label
              htmlFor="schedule-quick-search"
              className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1"
            >
              Tìm nhanh:
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-ink-muted"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </span>
              <input
                id="schedule-quick-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Lớp, giáo viên, phòng, cơ sở..."
                className="w-full h-10 rounded-full border border-line bg-surface pl-9 pr-8 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm nhanh"
                  title="Xóa từ khóa"
                  className="absolute inset-y-0 right-2.5 flex items-center text-ink-muted hover:text-ink cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* THÔNG BÁO LỖI HOẶC LOADING */}
      {error && (
        <div className="rounded-card border border-rose-200 bg-rose-50 p-4 text-xs md:text-sm text-rose-700 flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="text-xs font-semibold underline text-rose-800 hover:text-rose-900 cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      )}

      {loading ? (
        <Card className="p-12 text-center text-ink-secondary flex flex-col items-center justify-center gap-3">
          <div className="w-8 h-8 border-3 border-teal border-t-transparent rounded-full animate-spin" />
          <p className="text-xs md:text-sm">Đang tải lịch học...</p>
        </Card>
      ) : viewMode === 'day' ? (
        /* ==================== CHẾ ĐỘ XEM NGÀY ==================== */
        <div className="space-y-3">
          {/* Thống kê gọn đầu danh sách */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <Card className="px-4 py-3 border-l-4 border-l-teal flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Tổng số buổi
                </p>
                <p className="text-xs text-ink-secondary mt-0.5">Trong ngày đã chọn</p>
              </div>
              <span className="text-2xl font-bold text-teal tabular-nums">
                {dayStats.total}
              </span>
            </Card>

            <Card className="px-4 py-3 border-l-4 border-l-amber-500 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Chưa điểm danh HS
                </p>
                <p className="text-xs text-ink-secondary mt-0.5">Không tính buổi đã hủy</p>
              </div>
              <span
                className={`text-2xl font-bold tabular-nums ${
                  dayStats.unmarkedAttendance > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {dayStats.unmarkedAttendance}
              </span>
            </Card>

            <Card className="px-4 py-3 border-l-4 border-l-rose-400 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Buổi đã hủy
                </p>
                <p className="text-xs text-ink-secondary mt-0.5">Trạng thái Đã hủy</p>
              </div>
              <span
                className={`text-2xl font-bold tabular-nums ${
                  dayStats.cancelled > 0 ? 'text-rose-700' : 'text-ink-muted'
                }`}
              >
                {dayStats.cancelled}
              </span>
            </Card>
          </div>

          {/* Danh sách nhóm theo Chi nhánh -> Khung giờ */}
          {groupedDaySchedules.length === 0 ? (
            <Card className="border-dashed p-10 text-center space-y-2.5">
              <div className="text-3xl" aria-hidden="true">
                📅
              </div>
              <p className="text-sm font-semibold text-ink">
                {hasActiveFilters
                  ? 'Không tìm thấy buổi học phù hợp với bộ lọc hiện tại.'
                  : `Không có buổi học nào trong ngày ${selectedDate.split('-').reverse().join('/')}.`}
              </p>
              <p className="text-xs text-ink-secondary">
                {hasActiveFilters
                  ? 'Thử xóa từ khóa tìm nhanh hoặc đổi điều kiện lọc chi nhánh, lớp học, giáo viên.'
                  : 'Bạn có thể chọn ngày khác hoặc chuyển sang chế độ xem Tuần để xem toàn cảnh.'}
              </p>
              {hasActiveFilters && (
                <div className="pt-1">
                  <SecondaryButton
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setClassFilter('');
                      setTeacherFilter('');
                      if (isSuperAdmin) setBranchFilter('');
                    }}
                    className="!px-4 !py-1.5 !text-xs"
                  >
                    Xóa bộ lọc
                  </SecondaryButton>
                </div>
              )}
            </Card>
          ) : (
            <div className="space-y-3">
              {groupedDaySchedules.map((branchGroup) => (
                <Card key={branchGroup.branchName} className="overflow-hidden">
                  {/* Header nhóm chi nhánh */}
                  <div className="bg-mint-canvas/80 border-b border-line/80 px-4 py-2.5 flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-teal flex items-center gap-1.5 min-w-0">
                      <span aria-hidden="true">🏢</span>
                      <span className="truncate">{branchGroup.branchName}</span>
                    </h2>
                    <Badge variant="gold" className="shrink-0 tabular-nums">
                      {branchGroup.totalCount} buổi
                    </Badge>
                  </div>

                  {/* Các nhóm khung giờ bên trong chi nhánh */}
                  <div>
                    {branchGroup.slots.map((slot) => (
                      <div key={slot.slotLabel} className="border-b border-line/60 last:border-b-0">
                        {/* Header nhóm khung giờ */}
                        <div className="bg-surface-subtle/90 border-b border-line/60 px-4 py-1.5 flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-ink tabular-nums flex items-center gap-1.5">
                            <span aria-hidden="true">🕒</span>
                            <span>{slot.slotLabel}</span>
                          </span>
                          <span className="text-[11px] font-semibold text-ink-muted tabular-nums">
                            {slot.items.length} buổi
                          </span>
                        </div>

                        {/* Danh sách từng buổi học trong khung giờ */}
                        <div className="divide-y divide-line/60">
                          {slot.items.map((item) => renderDayScheduleRow(item))}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* ==================== CHẾ ĐỘ XEM TUẦN (GIỮ NGUYÊN) ==================== */
        <>
          {/* 1. GIAO DIỆN DESKTOP (lg: >= 1024px) - LƯỚI 7 CỘT CUỘN NGANG KHI THIẾU CHỖ */}
          <div className="hidden lg:block overflow-x-auto pb-2">
            <div className="grid grid-cols-7 gap-2 xl:gap-3 items-start w-full">
              {weekDays.map((dayObj, index) => {
                const dateKey = formatDateISO(dayObj);
                const isToday = dateKey === todayVnISO;
                const dayList = schedulesByDate[dateKey] || [];

                return (
                  <div
                    key={dateKey}
                    className={`min-w-0 rounded-card border flex flex-col min-h-[480px] transition-colors ${
                    isToday
                      ? 'border-teal bg-mint-canvas/70 border-t-4 border-t-teal shadow-card'
                      : 'border-line/80 bg-surface-subtle/60'
                  }`}
                >
                  {/* Header cột ngày */}
                  <div className="p-2.5 text-center border-b border-line/60 bg-surface rounded-t-card">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      {getDayOfWeekName(index)}
                    </p>
                    <div className="mt-1 flex items-center justify-center">
                      {isToday ? (
                        <span className="bg-gold text-teal w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-bold">
                          {dayObj.getDate()}
                        </span>
                      ) : (
                        <span className="text-sm font-bold text-ink">
                          {dayObj.getDate()}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Danh sách thẻ buổi học trong ngày */}
                  <div className="p-2 space-y-2.5 flex-1 flex flex-col">
                    {dayList.length === 0 ? (
                      <div className="flex-1 min-h-[140px] rounded-lg border border-dashed border-line bg-surface-subtle/50 flex flex-col items-center justify-center p-2 text-center text-xs text-ink-muted">
                        <span>Trống lịch</span>
                      </div>
                    ) : (
                      dayList.map((s) => renderScheduleCard(s))
                    )}
                  </div>
                </div>
              );
            })}
            </div>
          </div>

          {/* 2. GIAO DIỆN MOBILE & TABLET (< lg) - DAY PICKER PILL TABS + VERTICAL LIST */}
          <div className="lg:hidden space-y-3">
            {/* Thanh Day Picker Pill Tabs (cuộn ngang) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 px-0.5 no-scrollbar">
              {weekDays.map((dayObj, index) => {
                const dateKey = formatDateISO(dayObj);
                const isSelected = dateKey === selectedDate;
                const isToday = dateKey === todayVnISO;
                const hasSchedules = (schedulesByDate[dateKey] || []).length > 0;

                return (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => setSelectedDate(dateKey)}
                    className={`flex-1 min-w-[52px] py-2 px-1 rounded-xl text-center active:scale-95 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out flex flex-col items-center justify-center cursor-pointer ${
                      isSelected
                        ? 'bg-teal text-gold font-semibold shadow-card'
                        : isToday
                        ? 'bg-gold-soft text-teal border border-gold/40'
                        : 'bg-surface text-ink-secondary border border-line'
                    }`}
                  >
                    <span className="text-[10px] uppercase font-medium">
                      {getShortDayName(index)}
                    </span>
                    <span className="text-sm font-bold">{dayObj.getDate()}</span>

                    {/* Dot có lịch */}
                    <span
                      className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                        hasSchedules
                          ? isSelected
                            ? 'bg-gold'
                            : 'bg-teal'
                          : 'opacity-0'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Tiêu đề ngày đang xem trên mobile */}
            <div className="flex items-center justify-between pt-1">
              <h3 className="text-xs md:text-sm font-bold text-ink">
                Lịch học ngày:{' '}
                {weekDays.find((d) => formatDateISO(d) === selectedDate)
                  ? `${getDayOfWeekName(
                      weekDays.findIndex((d) => formatDateISO(d) === selectedDate)
                    )}, ${selectedDate.split('-').reverse().join('/')}`
                  : selectedDate}
              </h3>
            </div>

            {/* Danh sách thẻ buổi học của ngày đang chọn */}
            <div className="space-y-2.5">
              {(schedulesByDate[selectedDate] || []).length === 0 ? (
                <Card className="border-dashed p-8 text-center text-xs text-ink-muted space-y-2">
                  <p>Không có buổi học nào được lên lịch trong ngày này.</p>
                </Card>
              ) : (
                schedulesByDate[selectedDate].map((s) => renderScheduleCard(s))
              )}
            </div>
          </div>
        </>
      )}

      {/* MODAL SỬA BUỔI HỌC (SCHEDULE MODAL) */}
      {modalOpen && editingSchedule && (() => {
        const isAttendanceLocked = Boolean(editingSchedule.hasAttendance);
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop Scrim */}
          <div
            className="fixed inset-0 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
            onClick={() => !modalSubmitting && setModalOpen(false)}
          />

          <div className="relative z-10 w-full max-w-lg rounded-card-lg bg-surface border border-line/60 p-5 md:p-6 shadow-modal modal-panel max-h-[92vh] overflow-y-auto">
            {/* Header Modal */}
            <div className="flex items-center justify-between border-b border-line/60 pb-3 mb-4">
              <h3 className="text-base md:text-lg font-bold text-ink">
                Chỉnh sửa buổi học
              </h3>
              <IconButton
                variant="neutral"
                disabled={modalSubmitting}
                onClick={() => setModalOpen(false)}
                title="Đóng"
                className="!h-8 !w-8"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </IconButton>
            </div>

            {/* Báo lỗi modal nếu có */}
            {modalError && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleModalSubmit} className="space-y-3.5 text-xs md:text-sm">
              {isAttendanceLocked && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 leading-relaxed">
                  <span className="font-semibold">⚠️ Buổi học đã có dữ liệu điểm danh:</span> Không thể thay đổi ngày học, giờ học hoặc trạng thái buổi học. Bạn chỉ có thể cập nhật phòng học, giáo viên dạy thay hoặc ghi chú.
                </div>
              )}

              {/* 1. Lớp học */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Lớp học
                </label>
                <div className="w-full h-10 rounded-full border border-line bg-surface-subtle px-4 flex items-center text-ink-secondary font-medium">
                  {editingSchedule.className}
                </div>
              </div>

              {/* 2. Ngày học */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Ngày học <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  disabled={isAttendanceLocked}
                  value={formData.studyDate}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, studyDate: e.target.value }))
                  }
                  className="w-full h-10 rounded-full border border-line bg-surface px-4 text-sm text-ink transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed"
                />
              </div>

              {/* 3. Giờ bắt đầu & Giờ kết thúc (BẮT BUỘC) */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Giờ bắt đầu <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="time"
                    required
                    disabled={isAttendanceLocked}
                    value={formData.startTime}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, startTime: e.target.value }))
                    }
                    className="w-full h-10 rounded-full border border-line bg-surface px-4 text-sm text-ink transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Giờ kết thúc <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="time"
                    required
                    disabled={isAttendanceLocked}
                    value={formData.endTime}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, endTime: e.target.value }))
                    }
                    className="w-full h-10 rounded-full border border-line bg-surface px-4 text-sm text-ink transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {/* 4. Phòng học */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Phòng học
                </label>
                <input
                  type="text"
                  maxLength={50}
                  placeholder="VD: Phòng 101, Phòng Vẽ B..."
                  value={formData.room}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, room: e.target.value }))
                  }
                  className="w-full h-10 rounded-full border border-line bg-surface px-4 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                />
              </div>

              {/* 5. Giáo viên dạy thay (Tùy chọn) */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Giáo viên dạy thay (Tùy chọn)
                </label>
                <CustomSelect
                  value={formData.substituteTeacherId}
                  onChange={(v) =>
                    setFormData((prev) => ({
                      ...prev,
                      substituteTeacherId: v,
                    }))
                  }
                  options={[
                    { value: '', label: '-- Không có (Giáo viên chính phụ trách) --' },
                    ...teachers.map((t) => ({
                      value: t.id,
                      label: `👩‍🏫 ${t.fullName} (${t.phoneNumber || 'Không có SĐT'})`,
                    })),
                  ]}
                />
                <p className="mt-1 text-[11px] text-ink-muted">
                  Chỉ chọn khi giáo viên chính bận việc hoặc nghỉ phép đột xuất.
                </p>
              </div>

              {/* 6. Trạng thái buổi học */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Trạng thái buổi học
                </label>
                <CustomSelect
                  disabled={isAttendanceLocked}
                  value={formData.status}
                  onChange={(v) =>
                    setFormData((prev) => ({ ...prev, status: v }))
                  }
                  options={[
                    { value: 'Scheduled', label: 'Đã lên lịch (Scheduled)' },
                    { value: 'Completed', label: 'Đã hoàn thành / Đã điểm danh (Completed)' },
                    { value: 'Cancelled', label: 'Đã hủy (Cancelled)' },
                  ]}
                />
              </div>

              {/* 7. Ghi chú buổi học */}
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Ghi chú dặn dò
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  placeholder="Dặn dò chuẩn bị bài vở, dụng cụ học tập..."
                  value={formData.note}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, note: e.target.value }))
                  }
                  className="w-full rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                />
              </div>

              {/* Footer modal */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-line/60">
                <SecondaryButton
                  type="button"
                  disabled={modalSubmitting}
                  onClick={() => setModalOpen(false)}
                >
                  Hủy
                </SecondaryButton>
                <PrimaryButton
                  type="submit"
                  disabled={modalSubmitting}
                >
                  {modalSubmitting ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-teal border-t-transparent rounded-full animate-spin" />
                      <span>Đang lưu...</span>
                    </>
                  ) : (
                    <span>Cập nhật</span>
                  )}
                </PrimaryButton>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* MODAL XEM CHI TIẾT BUỔI HỌC */}
      {detailSchedule && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-detail-title"
        >
          <div
            className="fixed inset-0 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
            onClick={handleCloseDetail}
          />
          <div className="relative z-10 w-full max-w-md rounded-card-lg bg-surface border border-line/60 p-6 shadow-modal modal-panel space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-line/60 pb-3">
              <div>
                <h3 id="schedule-detail-title" className="text-base font-bold text-ink">
                  {detailSchedule.className}
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5">
                  📅 {detailSchedule.studyDate} • 🕒 {formatTime(detailSchedule.startTime)} –{' '}
                  {formatTime(detailSchedule.endTime)}
                </p>
              </div>
              <IconButton
                variant="neutral"
                onClick={handleCloseDetail}
                title="Đóng"
                className="!h-8 !w-8 shrink-0"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </IconButton>
            </div>

            <div className="space-y-2.5 text-xs md:text-sm text-ink">
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-secondary">Trạng thái:</span>
                {renderStatusBadge(detailSchedule.status)}
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-secondary">Điểm danh học sinh:</span>
                {renderStudentAttendanceBadge(detailSchedule)}
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-ink-secondary shrink-0">Cơ sở:</span>
                <span className="font-medium text-right break-words">
                  {detailSchedule.branchName || '—'}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-ink-secondary shrink-0">Phòng học:</span>
                <span className="font-medium text-right">
                  {detailSchedule.room || 'Chưa xếp phòng'}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-ink-secondary shrink-0">Giáo viên chính:</span>
                <span className="font-medium text-right">
                  {detailSchedule.mainTeacherName || 'Chưa phân công'}
                </span>
              </div>
              {detailSchedule.assistantTeacherName && (
                <div className="flex items-start justify-between gap-3">
                  <span className="text-ink-secondary shrink-0">Phụ giảng:</span>
                  <span className="font-medium text-right">
                    {detailSchedule.assistantTeacherName}
                  </span>
                </div>
              )}
              {detailSchedule.substituteTeacherName && (
                <div className="flex items-start justify-between gap-3">
                  <span className="text-ink-secondary shrink-0">Giáo viên dạy thay:</span>
                  <span className="font-medium text-amber-700 text-right">
                    {detailSchedule.substituteTeacherName}
                  </span>
                </div>
              )}
              {isStaffManager && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-line/60">
                  <span className="text-ink-secondary shrink-0">Điểm danh giáo viên:</span>
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {detailSchedule.hasTeacherAttendance ? (
                      <>
                        <Badge variant="emerald">Đã điểm danh</Badge>
                        {(detailSchedule.teacherPresentCount > 0 ||
                          detailSchedule.teacherAbsentCount > 0) && (
                          <span className="text-[11px] text-ink-muted tabular-nums">
                            ({detailSchedule.teacherPresentCount ?? 0} có mặt
                            {detailSchedule.teacherAbsentCount > 0
                              ? `, ${detailSchedule.teacherAbsentCount} vắng`
                              : ''}
                            )
                          </span>
                        )}
                      </>
                    ) : (
                      <Badge variant="neutral">Chưa điểm danh</Badge>
                    )}
                  </div>
                </div>
              )}
              <div className="pt-2 border-t border-line/60">
                <p className="text-xs font-semibold text-ink-secondary mb-1">Ghi chú buổi học</p>
                <p className="whitespace-pre-line rounded-xl border border-line bg-surface-subtle p-3 text-xs leading-relaxed text-ink">
                  {detailSchedule.note || 'Không có ghi chú.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line/60 pt-3">
              <SecondaryButton
                type="button"
                onClick={handleCloseDetail}
              >
                Đóng
              </SecondaryButton>
              {canCreateEdit && (
                <SecondaryButton
                  type="button"
                  onClick={() => {
                    const target = detailSchedule;
                    setDetailSchedule(null);
                    handleOpenEditModal(target);
                  }}
                >
                  Sửa buổi học
                </SecondaryButton>
              )}
              <PrimaryButton
                type="button"
                onClick={() => {
                  const id = detailSchedule.id;
                  setDetailSchedule(null);
                  navigate(`/attendance?scheduleId=${id}`);
                }}
              >
                Điểm danh buổi này
              </PrimaryButton>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmModal)}
        mode={confirmModal?.mode || 'confirm'}
        title={confirmModal?.title}
        message={confirmModal?.message}
        onConfirm={() => {
          const action = confirmModal?.onConfirm;
          setConfirmModal(null);
          action?.();
        }}
        onCancel={() => setConfirmModal(null)}
      />
    </div>
  );
}
