import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import { formatClassType, formatDateTime, getLocalTodayISO, toVnDateInput } from '../utils/formatters';
import ConfirmModal from '../components/ConfirmModal';
import { getStoredUser } from '../utils/authStorage';
import {
  UNASSIGNED_BLOCK_CODE,
  getBlockBadgeVariant,
  normalizeBlockCode,
} from '../constants/blocks';
import { useBlocks } from '../context/blocksContext';
import {
  PrimaryButton,
  SecondaryButton,
  IconButton,
  InputPill,
  CustomSelect,
  ComboInput,
  Badge,
  Card,
  PageHeader,
} from '../components/ui';
import {
  AlertTriangleIcon,
  BanIcon,
  CheckIcon,
  CloseIcon,
  CurriculumIcon,
  EditIcon,
  InfoCircleIcon,
  LightbulbIcon,
  LockIcon,
  PlusIcon,
  SchoolIcon,
  StudentsIcon,
  TeacherAttendanceIcon,
  TrashIcon,
} from '../components/RoxyIcons';

const CLASS_TYPE_SUGGESTIONS = [
  'Lớp nhóm',
  'Kèm 1-1',
  'Lớp nhóm nhỏ',
  'Bán trú cả ngày',
  'Gia sư tại nhà',
  'Online/Offline',
  'Trị liệu chuyên sâu',
];

const SCHEDULE_DAY_OPTIONS = [
  { value: 1, label: 'T2' },
  { value: 2, label: 'T3' },
  { value: 3, label: 'T4' },
  { value: 4, label: 'T5' },
  { value: 5, label: 'T6' },
  { value: 6, label: 'T7' },
  { value: 7, label: 'CN' },
];

const DEFAULT_WEEKDAY_SHIFTS = [
  { code: 'T1', start: '17:30', end: '19:00', period: 'Tối' },
  { code: 'T2', start: '19:00', end: '20:30', period: 'Tối' },
];

const DEFAULT_WEEKEND_SHIFTS = [
  { code: 'C1', start: '14:30', end: '16:00', period: 'Chiều' },
  { code: 'C2', start: '16:00', end: '17:30', period: 'Chiều' },
  { code: 'T1', start: '17:30', end: '19:00', period: 'Tối' },
];

// Ca cũ chỉ giữ để hiển thị an toàn lịch sử / lớp cũ khi xem lại
const LEGACY_WEEKEND_SHIFTS = [
  { code: 'S1', start: '09:00', end: '10:30', period: 'Sáng' },
  { code: 'S2', start: '10:30', end: '12:00', period: 'Sáng' },
  { code: 'T2', start: '19:00', end: '20:30', period: 'Tối' },
];

const SHIFT_PERIOD_MAP = {
  S1: 'Sáng',
  S2: 'Sáng',
  C1: 'Chiều',
  C2: 'Chiều',
  T1: 'Tối',
  T2: 'Tối',
};

function parseScheduleDays(scheduleDaysStr) {
  if (!scheduleDaysStr) return [];
  return String(scheduleDaysStr)
    .split(',')
    .map((d) => Number(d.trim()))
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7)
    .sort((a, b) => a - b);
}

function formatShiftCode(code) {
  if (!code) return '';
  return String(code).trim();
}

function formatShiftTimeShort(t) {
  return t ? String(t).slice(0, 5) : '';
}

function formatShiftWithTime(code, shiftsList, includePeriod = false) {
  if (!code) return '';
  const normalizedCode = formatShiftCode(code);
  const found = shiftsList.find((s) => s.code === normalizedCode);
  const period = found?.period || SHIFT_PERIOD_MAP[normalizedCode];
  const prefix = includePeriod && period ? `${period} · ` : '';
  if (found && found.start && found.end) {
    return `${prefix}${normalizedCode} (${formatShiftTimeShort(found.start)}–${formatShiftTimeShort(found.end)})`;
  }
  return `${prefix}${normalizedCode}`;
}

function formatScheduleDaysText(scheduleDaysStr) {
  const days = parseScheduleDays(scheduleDaysStr);
  if (days.length === 0) return '';
  const labelMap = new Map(SCHEDULE_DAY_OPTIONS.map((o) => [o.value, o.label]));
  return days.map((d) => labelMap.get(d) || `T${d}`).join(', ');
}

function getClassShiftSummaryLines(cls, weekdayShifts, weekendShifts) {
  if (!cls) return [];
  const days = parseScheduleDays(cls.scheduleDays);
  const hasWeekday = days.some((d) => d >= 1 && d <= 5);
  const hasWeekend = days.some((d) => d === 6 || d === 7);
  const lines = [];

  if (hasWeekday && hasWeekend) {
    if (cls.scheduleShift) {
      lines.push(`Ngày thường: ${formatShiftWithTime(cls.scheduleShift, weekdayShifts)}`);
    }
    const effectiveWeekend = cls.weekendShift || cls.scheduleShift;
    if (effectiveWeekend) {
      lines.push(`Cuối tuần: ${formatShiftWithTime(effectiveWeekend, weekendShifts)}`);
    }
    return lines;
  }

  if (hasWeekday) {
    if (cls.scheduleShift) {
      lines.push(`Ngày thường: ${formatShiftWithTime(cls.scheduleShift, weekdayShifts)}`);
    }
    return lines;
  }

  if (hasWeekend) {
    const effectiveWeekend = cls.weekendShift || cls.scheduleShift;
    if (effectiveWeekend) {
      lines.push(`Cuối tuần: ${formatShiftWithTime(effectiveWeekend, weekendShifts)}`);
    }
    return lines;
  }

  // Fallback nếu không có scheduleDays nhưng vẫn có dữ liệu ca
  if (cls.scheduleShift) {
    lines.push(`Ngày thường: ${formatShiftWithTime(cls.scheduleShift, weekdayShifts)}`);
  }
  if (cls.weekendShift) {
    lines.push(`Cuối tuần: ${formatShiftWithTime(cls.weekendShift, weekendShifts)}`);
  }
  return lines;
}

export default function ClassList() {
  // Lấy quyền từ user đang đăng nhập
  const [currentUser] = useState(() => getStoredUser());

  const isSuperAdmin = currentUser.role === 'SuperAdmin';
  const isBranchManager = currentUser.role === 'BranchManager';
  const isTeacher = currentUser.role === 'Teacher';
  const canCreateClass = isSuperAdmin || (isBranchManager && Boolean(currentUser?.branchId));
  const canManageClass = useCallback(
    (cls) => {
      if (!cls) return false;
      if (isSuperAdmin) return true;
      if (isBranchManager) return Number(cls.branchId) === Number(currentUser.branchId);
      return false;
    },
    [isSuperAdmin, isBranchManager, currentUser.branchId]
  );

  // State danh sách lớp và trạng thái tải
  const { getBlockFilterOptions, getBlockSelectOptions, getBlockLabel, isBlockActive } = useBlocks();
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Danh mục bổ trợ
  const [courses, setCourses] = useState([]);
  const [branches, setBranches] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [shiftConfig, setShiftConfig] = useState({ weekday: [], weekend: [] });

  // Bộ lọc
  const [searchParams] = useSearchParams();
  const initialBranchId = searchParams.get('branchId');
  const initialStatus = searchParams.get('status');
  const initialBlockCode = searchParams.get('blockCode');
  const validStatuses = ['Upcoming', 'Ongoing', 'Finished'];
  const normalizedInitialBlock =
    initialBlockCode === UNASSIGNED_BLOCK_CODE
      ? UNASSIGNED_BLOCK_CODE
      : normalizeBlockCode(initialBlockCode) || '';
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState(
    (isBranchManager || isTeacher) && currentUser?.branchId
      ? String(currentUser.branchId)
      : isTeacher
      ? ''
      : initialBranchId && /^\d+$/.test(initialBranchId)
      ? initialBranchId
      : ''
  );
  const [courseFilter, setCourseFilter] = useState('');
  const [blockFilter, setBlockFilter] = useState(normalizedInitialBlock);
  const [statusFilter, setStatusFilter] = useState(
    initialStatus && validStatuses.includes(initialStatus) ? initialStatus : ''
  );

  // Phân trang Client-side (vì GET /api/Classes trả về Array)
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // State Modal Thêm / Sửa
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState(null); // null = Thêm mới, object = Sửa
  const [initialScheduleSnapshot, setInitialScheduleSnapshot] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // State Modal Xác nhận & Báo lỗi Đóng Lớp Học (Soft Delete)
  const [closeClassModal, setCloseClassModal] = useState(null); // { cls, submitting, errorMessage, reasons }

  const [formData, setFormData] = useState({
    className: '',
    courseId: '',
    blockCode: '',
    teacherId: '',
    assistantTeacherId: '',
    branchId: '',
    classType: 'Lớp nhóm',
    maxStudents: 15,
    startDate: '',
    endDate: '',
    scheduleDays: [],
    scheduleShift: '',
    weekendShift: '',
    room: '',
    tuitionFee: '',
    note: '',
    status: 'Upcoming',
    isOpenForRegistration: true,
  });

  // State Drawer Chi tiết Lớp học & Tiến độ bài học (Lesson Progress)
  const [selectedDetailClass, setSelectedDetailClass] = useState(null);
  const [detailTab, setDetailTab] = useState('students'); // 'students' | 'progress' | 'info'
  const [lessonProgresses, setLessonProgresses] = useState([]);
  const [loadingProgress, setLoadingProgress] = useState(false);
  const [progressError, setProgressError] = useState('');
  const [classSchedules, setClassSchedules] = useState([]);

  // State Ghi danh học viên trong lớp (StudentClasses)
  const [classEnrollments, setClassEnrollments] = useState([]);
  const [loadingEnrollments, setLoadingEnrollments] = useState(false);
  const [enrollmentError, setEnrollmentError] = useState('');
  const [branchStudents, setBranchStudents] = useState([]);
  const [loadingBranchStudents, setLoadingBranchStudents] = useState(false);
  const [showEnrollForm, setShowEnrollForm] = useState(false);
  const [enrollStudentId, setEnrollStudentId] = useState('');
  const [enrollRegisteredAt, setEnrollRegisteredAt] = useState(() => getLocalTodayISO());
  const [enrollNote, setEnrollNote] = useState('');
  const [enrollSubmitting, setEnrollSubmitting] = useState(false);
  const [enrollSubmitError, setEnrollSubmitError] = useState('');
  const [editingEnrollmentId, setEditingEnrollmentId] = useState(null);
  const [editingRegDate, setEditingRegDate] = useState('');
  const [editingRegSubmitting, setEditingRegSubmitting] = useState(false);
  const [editingRegError, setEditingRegError] = useState('');
  const [statusActionModal, setStatusActionModal] = useState(null); // { sc, targetStatus, note, submitting, error }

  // State Modal Thêm / Sửa Tiến độ bài học
  const [isProgressModalOpen, setIsProgressModalOpen] = useState(false);
  const [editingProgress, setEditingProgress] = useState(null);
  const [progressSubmitting, setProgressSubmitting] = useState(false);
  const [progressFormError, setProgressFormError] = useState('');
  const [progressFormData, setProgressFormData] = useState({
    scheduleId: '',
    lessonDate: '',
    title: '',
    content: '',
  });

  // Tải danh mục bổ trợ (Courses, Branches, Teachers)
  useEffect(() => {
    let ignore = false;

    const fetchMetadata = async () => {
      try {
        const [courseRes, branchRes, shiftRes] = await Promise.allSettled([
          axiosClient.get('/Courses'),
          axiosClient.get('/Branches'),
          axiosClient.get('/Schedules/shifts'),
        ]);

        if (!ignore) {
          if (courseRes.status === 'fulfilled') setCourses(courseRes.value.data || []);
          if (branchRes.status === 'fulfilled') setBranches(branchRes.value.data || []);
          if (shiftRes.status === 'fulfilled' && shiftRes.value.data) {
            setShiftConfig({
              weekday: Array.isArray(shiftRes.value.data.weekday) ? shiftRes.value.data.weekday : [],
              weekend: Array.isArray(shiftRes.value.data.weekend) ? shiftRes.value.data.weekend : [],
            });
          }
        }

        // Lấy danh sách Giáo viên
        try {
          const teacherRes = await axiosClient.get('/Users?role=Teacher&pageSize=100');
          if (!ignore) {
            setTeachers(teacherRes.data.items || teacherRes.data || []);
          }
        } catch (tErr) {
          console.warn('Không tải được danh sách giáo viên:', tErr);
        }
      } catch (err) {
        console.error('Lỗi tải danh mục bổ trợ:', err);
      }
    };

    fetchMetadata();

    return () => {
      ignore = true;
    };
  }, []);

  // Tải danh sách lớp học
  useEffect(() => {
    let ignore = false;

    const loadClasses = async () => {
      setLoading(true);
      setError('');
      try {
        const params = blockFilter ? { blockCode: blockFilter } : undefined;
        const response = await axiosClient.get('/Classes', { params });
        if (!ignore) {
          setClasses(response.data || []);
        }
      } catch (err) {
        if (!ignore) {
          if (err.response?.status === 403) {
            setError('Bạn không có quyền xem danh sách lớp học.');
          } else {
            setError('Không thể tải dữ liệu lớp học.');
          }
          console.error(err);
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    loadClasses();

    return () => {
      ignore = true;
    };
  }, [reloadKey, blockFilter]);

  // Lọc dữ liệu lớp học phía Client
  const filteredClasses = useMemo(() => {
    return classes.filter((cls) => {
      if (search.trim()) {
        const query = search.trim().toLowerCase();
        const nameMatch = cls.className?.toLowerCase().includes(query);
        const courseMatch = cls.courseName?.toLowerCase().includes(query);
        const teacherMatch = cls.teacherName?.toLowerCase().includes(query);
        const assistantMatch = cls.assistantTeacherName?.toLowerCase().includes(query);
        if (!nameMatch && !courseMatch && !teacherMatch && !assistantMatch) return false;
      }
      const effectiveBranchFilter =
        isTeacher && currentUser?.branchId ? String(currentUser.branchId) : branchFilter;
      if (effectiveBranchFilter && cls.branchId !== Number(effectiveBranchFilter)) return false;
      if (courseFilter && cls.courseId !== Number(courseFilter)) return false;
      if (blockFilter) {
        const clsBlock = normalizeBlockCode(cls.blockCode);
        if (blockFilter === UNASSIGNED_BLOCK_CODE) {
          if (clsBlock !== null) return false;
        } else if (clsBlock !== blockFilter) {
          return false;
        }
      }
      if (statusFilter && cls.status !== statusFilter) return false;
      return true;
    });
  }, [classes, search, branchFilter, courseFilter, blockFilter, statusFilter, isTeacher, currentUser?.branchId]);

  // Phân trang
  const totalPages = Math.max(1, Math.ceil(filteredClasses.length / pageSize));
  const paginatedClasses = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredClasses.slice(start, start + pageSize);
  }, [filteredClasses, currentPage, pageSize]);

  // Mở modal Thêm mới
  const handleOpenCreateModal = () => {
    if (!canCreateClass) return;
    setEditingClass(null);
    setInitialScheduleSnapshot(null);
    setSubmitError('');
    const activeCourses = courses.filter((c) => c.isActive !== false);
    const activeBranches = branches.filter((b) => b.isActive !== false);
    const defaultCourse = activeCourses.length > 0 ? activeCourses[0] : null;
    const defaultBranchId =
      isBranchManager && currentUser?.branchId
        ? Number(currentUser.branchId)
        : activeBranches.length > 0
          ? activeBranches[0].id
          : '';
    const defaultCourseBlock = normalizeBlockCode(defaultCourse?.blockCode);
    setFormData({
      className: '',
      courseId: defaultCourse ? defaultCourse.id : '',
      blockCode: defaultCourseBlock && isBlockActive(defaultCourseBlock) ? defaultCourseBlock : '',
      teacherId: '',
      assistantTeacherId: '',
      branchId: defaultBranchId,
      classType: 'Lớp nhóm',
      maxStudents: 15,
      startDate: '',
      endDate: '',
      scheduleDays: [],
      scheduleShift: '',
      weekendShift: '',
      room: '',
      tuitionFee: '',
      note: '',
      status: 'Upcoming',
      isOpenForRegistration: true,
    });
    setIsModalOpen(true);
  };

  // Mở modal Sửa
  const handleOpenEditModal = (cls) => {
    if (!canManageClass(cls)) return;
    setEditingClass(cls);
    setSubmitError('');
    const parsedDays = parseScheduleDays(cls.scheduleDays);
    const hasWeekday = parsedDays.some((d) => d >= 1 && d <= 5);
    const hasWeekend = parsedDays.some((d) => d === 6 || d === 7);
    const validWeekdayCodes = new Set(weekdayShifts.map((s) => s.code));
    const validWeekendCodes = new Set(weekendShifts.map((s) => s.code));
    const initialWeekdayShift =
      hasWeekday && validWeekdayCodes.has(cls.scheduleShift) ? cls.scheduleShift : '';
    const initialWeekendShift =
      hasWeekend && validWeekendCodes.has(cls.weekendShift) ? cls.weekendShift : '';
    const initialRoom = cls.room || '';
    const initialStartDate = cls.startDate ? cls.startDate.split('T')[0] : '';
    const initialEndDate = cls.endDate ? cls.endDate.split('T')[0] : '';

    setInitialScheduleSnapshot({
      scheduleDays: parsedDays,
      scheduleShift: initialWeekdayShift,
      weekendShift: initialWeekendShift,
      room: initialRoom,
      startDate: initialStartDate,
      endDate: initialEndDate,
    });

    const lockedBranchId =
      isBranchManager && currentUser?.branchId ? Number(currentUser.branchId) : (cls.branchId || '');

    setFormData({
      className: cls.className || '',
      courseId: cls.courseId || '',
      blockCode: normalizeBlockCode(cls.blockCode) || '',
      teacherId: cls.teacherId || '',
      assistantTeacherId: cls.assistantTeacherId || '',
      branchId: lockedBranchId,
      classType: formatClassType(cls.classType),
      maxStudents: cls.maxStudents || 15,
      startDate: initialStartDate,
      endDate: initialEndDate,
      scheduleDays: parsedDays,
      scheduleShift: initialWeekdayShift,
      weekendShift: initialWeekendShift,
      room: initialRoom,
      tuitionFee: cls.tuitionFee != null ? cls.tuitionFee : '',
      note: cls.note || '',
      status: cls.status || 'Upcoming',
      isOpenForRegistration: cls.isOpenForRegistration ?? true,
    });
    setIsModalOpen(true);
  };

  const weekdayShifts = useMemo(() => {
    const allowed = new Set(['T1', 'T2']);
    const configured = shiftConfig.weekday.filter((s) => allowed.has(s.code));
    return configured.length > 0 ? configured : DEFAULT_WEEKDAY_SHIFTS;
  }, [shiftConfig.weekday]);

  const weekendShifts = useMemo(() => {
    const defaultByCode = new Map(DEFAULT_WEEKEND_SHIFTS.map((s) => [s.code, s]));
    const configuredByCode = new Map(
      shiftConfig.weekend
        .filter((s) => defaultByCode.has(s.code))
        .map((s) => [s.code, s])
    );
    return DEFAULT_WEEKEND_SHIFTS.map((fallback) => {
      const configured = configuredByCode.get(fallback.code);
      // C1 cuối tuần luôn dùng khung giờ mới 14:30–16:00 kể cả khi API chưa cập nhật
      if (fallback.code === 'C1' || !configured) {
        return fallback;
      }
      return {
        ...fallback,
        ...configured,
        period: configured.period || fallback.period,
      };
    });
  }, [shiftConfig.weekend]);

  const weekendDisplayShifts = useMemo(
    () => [...weekendShifts, ...LEGACY_WEEKEND_SHIFTS],
    [weekendShifts]
  );

  // Xử lý chọn/bỏ chọn thứ trong tuần cho lịch học tự động
  const handleToggleScheduleDay = (dayValue) => {
    setFormData((prev) => {
      const exists = prev.scheduleDays.includes(dayValue);
      const nextDays = exists
        ? prev.scheduleDays.filter((d) => d !== dayValue)
        : [...prev.scheduleDays, dayValue].sort((a, b) => a - b);

      const nextHasWeekday = nextDays.some((d) => d >= 1 && d <= 5);
      const nextHasWeekend = nextDays.some((d) => d === 6 || d === 7);

      const nextScheduleShift =
        nextHasWeekday && weekdayShifts.some((s) => s.code === prev.scheduleShift)
          ? prev.scheduleShift
          : '';
      const nextWeekendShift =
        nextHasWeekend && weekendShifts.some((s) => s.code === prev.weekendShift)
          ? prev.weekendShift
          : '';

      return {
        ...prev,
        scheduleDays: nextDays,
        scheduleShift: nextScheduleShift,
        weekendShift: nextWeekendShift,
      };
    });
  };

  const hasWeekdaySelected = formData.scheduleDays.some((d) => d >= 1 && d <= 5);
  const hasWeekendSelected = formData.scheduleDays.some((d) => d === 6 || d === 7);

  const isScheduleTemplateChanged = useMemo(() => {
    if (!editingClass || !initialScheduleSnapshot) return false;
    const currentDays = [...formData.scheduleDays].sort((a, b) => a - b).join(',');
    const initialDays = initialScheduleSnapshot.scheduleDays.join(',');
    return (
      currentDays !== initialDays ||
      (formData.scheduleShift || '') !== (initialScheduleSnapshot.scheduleShift || '') ||
      (formData.weekendShift || '') !== (initialScheduleSnapshot.weekendShift || '') ||
      (formData.room || '').trim() !== (initialScheduleSnapshot.room || '').trim() ||
      (formData.startDate || '') !== (initialScheduleSnapshot.startDate || '') ||
      (formData.endDate || '') !== (initialScheduleSnapshot.endDate || '')
    );
  }, [
    editingClass,
    initialScheduleSnapshot,
    formData.scheduleDays,
    formData.scheduleShift,
    formData.weekendShift,
    formData.room,
    formData.startDate,
    formData.endDate,
  ]);

  // Danh sách giáo viên lọc theo đúng chi nhánh của lớp đang chọn
  const branchFilteredTeachers = useMemo(() => {
    if (!formData.branchId) return [];
    return teachers.filter((t) => {
      if (Number(t.branchId) !== Number(formData.branchId)) return false;
      return !editingClass
        ? t.isActive !== false
        : t.isActive !== false || String(t.id) === String(editingClass.teacherId);
    });
  }, [teachers, formData.branchId, editingClass]);

  // Danh sách phụ giảng: cùng chi nhánh, đang hoạt động (hoặc đang gán sẵn khi sửa) và không trùng giáo viên chính
  const assistantFilteredTeachers = useMemo(() => {
    if (!formData.branchId) return [];
    return teachers.filter((t) => {
      if (Number(t.branchId) !== Number(formData.branchId)) return false;
      if (formData.teacherId && String(t.id) === String(formData.teacherId)) return false;
      return !editingClass
        ? t.isActive !== false
        : t.isActive !== false || String(t.id) === String(editingClass.assistantTeacherId);
    });
  }, [teachers, formData.branchId, formData.teacherId, editingClass]);

  // Xử lý đổi chi nhánh trong form (SuperAdmin): tự động xóa giáo viên & phụ giảng nếu không thuộc chi nhánh mới
  const handleBranchChange = (newBranchId) => {
    if (isBranchManager) return;
    setFormData((prev) => {
      const currentTeacher = teachers.find((t) => String(t.id) === String(prev.teacherId));
      const keepTeacher =
        Boolean(currentTeacher) &&
        newBranchId !== '' &&
        Number(currentTeacher.branchId) === Number(newBranchId);
      const currentAssistant = teachers.find(
        (t) => String(t.id) === String(prev.assistantTeacherId)
      );
      const keepAssistant =
        Boolean(currentAssistant) &&
        newBranchId !== '' &&
        Number(currentAssistant.branchId) === Number(newBranchId);
      return {
        ...prev,
        branchId: newBranchId,
        teacherId: keepTeacher ? prev.teacherId : '',
        assistantTeacherId: keepAssistant ? prev.assistantTeacherId : '',
      };
    });
  };

  // Xử lý đổi khóa học trong form: khi tạo mới, tự động kế thừa nhãn khối từ khóa học (nếu khối đang hiện)
  const handleCourseChange = (newCourseId) => {
    const selectedCourse = courses.find((c) => String(c.id) === String(newCourseId));
    const inheritedBlock = normalizeBlockCode(selectedCourse?.blockCode);
    setFormData((prev) => ({
      ...prev,
      courseId: newCourseId,
      blockCode: !editingClass
        ? (inheritedBlock && isBlockActive(inheritedBlock) ? inheritedBlock : '')
        : prev.blockCode,
    }));
  };

  // Xử lý đổi giáo viên chính: nếu trùng với phụ giảng đang chọn thì tự xóa phụ giảng
  const handleMainTeacherChange = (newTeacherId) => {
    setFormData((prev) => ({
      ...prev,
      teacherId: newTeacherId,
      assistantTeacherId:
        newTeacherId !== '' && String(prev.assistantTeacherId) === String(newTeacherId)
          ? ''
          : prev.assistantTeacherId,
    }));
  };

  // Xử lý thay đổi input
  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]:
        type === 'checkbox'
          ? checked
          : type === 'number'
            ? value === ''
              ? ''
              : Number(value)
            : value,
    }));
  };

  // Submit Form Tạo / Sửa
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!formData.className.trim()) {
      setSubmitError('Tên lớp học là bắt buộc.');
      return;
    }
    if (!formData.courseId) {
      setSubmitError('Vui lòng chọn khóa học.');
      return;
    }
    const effectiveBranchId =
      isBranchManager && currentUser?.branchId ? Number(currentUser.branchId) : formData.branchId;

    if (!effectiveBranchId) {
      setSubmitError('Vui lòng chọn cơ sở.');
      return;
    }

    if (formData.teacherId) {
      const selectedTeacherObj = teachers.find((t) => String(t.id) === String(formData.teacherId));
      if (selectedTeacherObj && selectedTeacherObj.isActive === false) {
        setSubmitError('Không thể phân công giáo viên đã bị khóa tài khoản. Vui lòng chọn giáo viên đang hoạt động.');
        return;
      }
      if (selectedTeacherObj && Number(selectedTeacherObj.branchId) !== Number(effectiveBranchId)) {
        setSubmitError('Giáo viên phụ trách phải thuộc cùng cơ sở với lớp học.');
        return;
      }
    }

    if (formData.assistantTeacherId) {
      if (formData.teacherId && String(formData.assistantTeacherId) === String(formData.teacherId)) {
        setSubmitError('Phụ giảng không được trùng với giáo viên phụ trách.');
        return;
      }
      const selectedAssistantObj = teachers.find(
        (t) => String(t.id) === String(formData.assistantTeacherId)
      );
      if (selectedAssistantObj && selectedAssistantObj.isActive === false) {
        setSubmitError('Không thể phân công phụ giảng đã bị khóa tài khoản. Vui lòng chọn giáo viên đang hoạt động hoặc bỏ chọn phụ giảng.');
        return;
      }
      if (selectedAssistantObj && Number(selectedAssistantObj.branchId) !== Number(effectiveBranchId)) {
        setSubmitError('Phụ giảng phải thuộc cùng cơ sở với lớp học.');
        return;
      }
    }

    if (editingClass) {
      const currentActiveCount = editingClass.activeStudentsCount ?? 0;
      if (formData.maxStudents && Number(formData.maxStudents) < currentActiveCount) {
        setSubmitError(
          `Không thể hạ sĩ số tối đa xuống dưới số học viên đang theo học hiện tại (${currentActiveCount} học viên).`
        );
        return;
      }
    }

    if ((formData.classType || '').trim().length > 100) {
      setSubmitError('Hình thức lớp học không được vượt quá 100 ký tự.');
      return;
    }

    if (editingClass && formData.startDate && formData.endDate && formData.endDate < formData.startDate) {
      setSubmitError('Ngày kết thúc không được trước ngày khai giảng.');
      return;
    }

    if (formData.scheduleDays.length > 0) {
      if (hasWeekdaySelected && !formData.scheduleShift) {
        setSubmitError('Vui lòng chọn ca ngày thường (T2–T6) cho lịch học tự động.');
        return;
      }
      if (hasWeekendSelected && !formData.weekendShift) {
        setSubmitError('Vui lòng chọn ca cuối tuần (T7–CN) cho lịch học tự động.');
        return;
      }
      if (!formData.startDate) {
        setSubmitError('Vui lòng nhập ngày khai giảng khi xếp lịch tự động.');
        return;
      }
    }

    setSubmitting(true);

    try {
      const sortedScheduleDays = [...formData.scheduleDays].sort((a, b) => a - b);
      const payload = {
        className: formData.className.trim(),
        courseId: Number(formData.courseId),
        blockCode: normalizeBlockCode(formData.blockCode),
        teacherId: formData.teacherId ? Number(formData.teacherId) : null,
        assistantTeacherId: formData.assistantTeacherId
          ? Number(formData.assistantTeacherId)
          : null,
        branchId: Number(effectiveBranchId),
        classType: (formData.classType || '').trim() || 'Lớp nhóm',
        maxStudents: formData.maxStudents ? Number(formData.maxStudents) : null,
        startDate: formData.startDate?.trim() || null,
        endDate: editingClass ? (formData.endDate?.trim() || null) : null,
        scheduleDays: sortedScheduleDays.length ? sortedScheduleDays.join(',') : null,
        scheduleShift:
          hasWeekdaySelected && formData.scheduleShift ? formData.scheduleShift : null,
        weekendShift:
          hasWeekendSelected && formData.weekendShift ? formData.weekendShift : null,
        room: formData.room.trim() || null,
        tuitionFee: formData.tuitionFee !== '' ? Number(formData.tuitionFee) : null,
        note: formData.note.trim() || null,
      };

      if (editingClass) {
        // Cập nhật lớp (PUT /api/Classes/{id})
        await axiosClient.put(`/Classes/${editingClass.id}`, {
          ...payload,
          status: formData.status,
          isOpenForRegistration: formData.isOpenForRegistration,
        });
      } else {
        // Tạo lớp mới (POST /api/Classes)
        await axiosClient.post('/Classes', payload);
      }

      setIsModalOpen(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      const data = err.response?.data;
      const detail =
        data?.message ||
        (data?.errors ? Object.values(data.errors).flat().join(' ') : '') ||
        'Có lỗi xảy ra khi lưu lớp học.';
      setSubmitError(detail);
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  // Đóng lớp học / Xóa mềm (DELETE /api/Classes/{id})
  const handleCloseClass = (cls) => {
    if (!canManageClass(cls)) return;
    setCloseClassModal({
      cls,
      submitting: false,
      errorMessage: '',
      reasons: [],
    });
  };

  const handleConfirmCloseClass = async () => {
    if (!closeClassModal?.cls) return;
    setCloseClassModal((prev) => ({ ...prev, submitting: true, errorMessage: '', reasons: [] }));

    try {
      await axiosClient.delete(`/Classes/${closeClassModal.cls.id}`);
      setCloseClassModal(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      const data = err.response?.data;
      const msg = data?.message || 'Không thể đóng lớp học do còn ràng buộc nghiệp vụ.';
      let reasonsList = Array.isArray(data?.reasons) ? data.reasons : [];
      if (reasonsList.length === 0 && typeof data?.message === 'string' && data.message.includes('vì:')) {
        const afterVi = data.message.split('vì:')[1]?.split('. Vui lòng')[0] || '';
        reasonsList = afterVi
          .split(';')
          .map((r) => r.trim())
          .filter(Boolean);
      }
      setCloseClassModal((prev) => ({
        ...prev,
        submitting: false,
        errorMessage: msg,
        reasons: reasonsList,
      }));
      console.error(err);
    }
  };

  // Helper format ngày
  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      const clean = dateStr.split('T')[0];
      const [y, m, d] = clean.split('-');
      if (y && m && d) return `${d}/${m}/${y}`;
      return dateStr;
    } catch {
      return dateStr;
    }
  };

  // Helper format học phí
  const formatFee = (fee) => {
    if (fee == null || fee === '') return 'Theo khóa học';
    return `${Number(fee).toLocaleString('vi-VN')} đ`;
  };

  // Helper badge trạng thái lớp
  const renderStatusBadge = (status) => {
    switch (status) {
      case 'Upcoming':
        return (
          <Badge variant="blue" className="normal-case tracking-normal text-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
            Sắp mở
          </Badge>
        );
      case 'Ongoing':
      case 'Active':
        return (
          <Badge variant="emerald" className="normal-case tracking-normal text-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Đang học
          </Badge>
        );
      case 'Finished':
        return (
          <Badge variant="neutral" className="normal-case tracking-normal text-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-ink-muted" />
            Đã kết thúc
          </Badge>
        );
      default:
        return (
          <Badge variant="neutral" className="normal-case tracking-normal text-xs">
            {status}
          </Badge>
        );
    }
  };

  // ==========================================
  // LOGIC TIẾN ĐỘ BÀI HỌC (LESSON PROGRESS) & DRAWER CHI TIẾT
  // ==========================================
  const canManageProgress = useCallback((cls) => {
    if (!cls) return false;
    if (isSuperAdmin) return true;
    if (currentUser.role === 'BranchManager') return cls.branchId === currentUser.branchId;
    if (currentUser.role === 'Teacher') return cls.teacherId === currentUser.id;
    return false;
  }, [isSuperAdmin, currentUser.role, currentUser.branchId, currentUser.id]);

  // Chỉ SuperAdmin hoặc BranchManager (đúng chi nhánh) được thêm/duyệt ghi danh; Teacher chỉ xem
  const canManageEnrollments = useCallback((cls) => {
    if (!cls) return false;
    if (isSuperAdmin) return true;
    if (currentUser.role === 'BranchManager') return cls.branchId === currentUser.branchId;
    return false;
  }, [isSuperAdmin, currentUser.role, currentUser.branchId]);

  const loadClassEnrollments = useCallback(async (classId) => {
    setLoadingEnrollments(true);
    setEnrollmentError('');
    try {
      const res = await axiosClient.get(`/StudentClasses?classId=${classId}`);
      setClassEnrollments(res.data || []);
    } catch (err) {
      setEnrollmentError(err.response?.data?.message || 'Không thể tải danh sách ghi danh của lớp.');
    } finally {
      setLoadingEnrollments(false);
    }
  }, []);

  const loadBranchStudents = useCallback(async (branchId) => {
    if (!branchId) return;
    setLoadingBranchStudents(true);
    try {
      const res = await axiosClient.get(`/Students?branchId=${branchId}&status=Active&pageSize=100`);
      setBranchStudents(res.data?.items || res.data || []);
    } catch (err) {
      console.warn('Không tải được danh sách học viên cùng chi nhánh:', err);
      setBranchStudents([]);
    } finally {
      setLoadingBranchStudents(false);
    }
  }, []);

  const loadLessonProgresses = useCallback(async (classId) => {
    setLoadingProgress(true);
    setProgressError('');
    try {
      const res = await axiosClient.get(`/LessonProgresses?classId=${classId}`);
      setLessonProgresses(res.data || []);
    } catch (err) {
      setProgressError(err.response?.data?.message || 'Không thể tải tiến độ bài học của lớp.');
    } finally {
      setLoadingProgress(false);
    }
  }, []);

  const loadClassSchedules = useCallback(async (classId) => {
    try {
      const res = await axiosClient.get(`/Schedules?classId=${classId}`);
      setClassSchedules(res.data || []);
    } catch (err) {
      console.warn('Lỗi tải danh sách buổi học:', err);
      setClassSchedules([]);
    }
  }, []);

  const handleOpenDetail = (cls) => {
    setSelectedDetailClass(cls);
    setDetailTab('students');
    setShowEnrollForm(false);
    setEnrollStudentId('');
    setEnrollRegisteredAt(getLocalTodayISO());
    setEnrollNote('');
    setEnrollSubmitError('');
    setEditingEnrollmentId(null);
    setEditingRegDate('');
    setEditingRegError('');
    loadClassEnrollments(cls.id);
    if (canManageEnrollments(cls)) {
      loadBranchStudents(cls.branchId);
    } else {
      setBranchStudents([]);
    }
    loadLessonProgresses(cls.id);
    loadClassSchedules(cls.id);
  };

  const handleEnrollSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDetailClass) return;
    setEnrollSubmitError('');
    if (!enrollStudentId) {
      setEnrollSubmitError('Vui lòng chọn học viên cần ghi danh.');
      return;
    }
    const today = getLocalTodayISO();
    if (!enrollRegisteredAt) {
      setEnrollSubmitError('Vui lòng chọn ngày đăng ký.');
      return;
    }
    if (enrollRegisteredAt > today) {
      setEnrollSubmitError('Ngày đăng ký không được lớn hơn ngày hôm nay.');
      return;
    }

    setEnrollSubmitting(true);
    try {
      await axiosClient.post('/StudentClasses', {
        studentId: Number(enrollStudentId),
        classId: selectedDetailClass.id,
        registeredAt: enrollRegisteredAt,
        note: enrollNote.trim() || null,
      });
      setEnrollStudentId('');
      setEnrollRegisteredAt(getLocalTodayISO());
      setEnrollNote('');
      setShowEnrollForm(false);
      await loadClassEnrollments(selectedDetailClass.id);
      setReloadKey((k) => k + 1);
    } catch (err) {
      const data = err.response?.data;
      setEnrollSubmitError(data?.message || 'Không thể ghi danh học viên vào lớp.');
    } finally {
      setEnrollSubmitting(false);
    }
  };

  const handleStartEditEnrollmentDate = (sc) => {
    setEditingEnrollmentId(sc.id);
    setEditingRegDate(toVnDateInput(sc.registeredAt) || getLocalTodayISO());
    setEditingRegError('');
  };

  const handleCancelEditEnrollmentDate = () => {
    setEditingEnrollmentId(null);
    setEditingRegDate('');
    setEditingRegError('');
  };

  const handleSaveEnrollmentDate = async (sc) => {
    if (!selectedDetailClass) return;
    const today = getLocalTodayISO();
    if (!editingRegDate) {
      setEditingRegError('Vui lòng chọn ngày đăng ký.');
      return;
    }
    if (editingRegDate > today) {
      setEditingRegError('Ngày đăng ký không được lớn hơn ngày hôm nay.');
      return;
    }

    setEditingRegSubmitting(true);
    setEditingRegError('');
    try {
      await axiosClient.put(`/StudentClasses/${sc.id}/status`, {
        status: sc.status,
        note: sc.note ?? null,
        registeredAt: editingRegDate,
      });
      setEditingEnrollmentId(null);
      setEditingRegDate('');
      await loadClassEnrollments(selectedDetailClass.id);
    } catch (err) {
      const data = err.response?.data;
      const detail =
        data?.message ||
        (data?.errors ? Object.values(data.errors).flat().join(' ') : '') ||
        'Không thể cập nhật ngày đăng ký.';
      setEditingRegError(detail);
    } finally {
      setEditingRegSubmitting(false);
    }
  };

  const handleEnrollmentStatusSubmit = async (e) => {
    e.preventDefault();
    if (!statusActionModal || !selectedDetailClass) return;
    setStatusActionModal((prev) => ({ ...prev, submitting: true, error: '' }));
    try {
      await axiosClient.put(`/StudentClasses/${statusActionModal.sc.id}/status`, {
        status: statusActionModal.targetStatus,
        note: statusActionModal.note.trim() || null,
      });
      setStatusActionModal(null);
      await loadClassEnrollments(selectedDetailClass.id);
      setReloadKey((k) => k + 1);
    } catch (err) {
      const data = err.response?.data;
      setStatusActionModal((prev) => ({
        ...prev,
        submitting: false,
        error: data?.message || 'Không thể cập nhật trạng thái ghi danh.',
      }));
    }
  };

  const handleOpenCreateProgress = () => {
    setEditingProgress(null);
    setProgressFormError('');
    const today = getLocalTodayISO();
    setProgressFormData({
      scheduleId: '',
      lessonDate: today,
      title: '',
      content: '',
    });
    setIsProgressModalOpen(true);
  };

  const handleOpenEditProgress = (lp) => {
    setEditingProgress(lp);
    setProgressFormError('');
    setProgressFormData({
      scheduleId: lp.scheduleId ? String(lp.scheduleId) : '',
      lessonDate: lp.lessonDate || '',
      title: lp.title || '',
      content: lp.content || '',
    });
    setIsProgressModalOpen(true);
  };

  const handleProgressSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDetailClass) return;
    if (!progressFormData.lessonDate) {
      setProgressFormError('Vui lòng chọn ngày diễn ra buổi học.');
      return;
    }
    if (!progressFormData.content.trim()) {
      setProgressFormError('Nội dung bài giảng và tình hình học tập là bắt buộc.');
      return;
    }

    setProgressSubmitting(true);
    setProgressFormError('');

    try {
      const payload = {
        scheduleId: progressFormData.scheduleId ? Number(progressFormData.scheduleId) : null,
        lessonDate: progressFormData.lessonDate,
        title: progressFormData.title.trim() || null,
        content: progressFormData.content.trim(),
      };

      if (editingProgress) {
        await axiosClient.put(`/LessonProgresses/${editingProgress.id}`, payload);
      } else {
        await axiosClient.post('/LessonProgresses', {
          ...payload,
          classId: selectedDetailClass.id,
        });
      }

      setIsProgressModalOpen(false);
      loadLessonProgresses(selectedDetailClass.id);
    } catch (err) {
      const data = err.response?.data;
      const detail =
        data?.message ||
        (data?.errors ? Object.values(data.errors).flat().join(' ') : '') ||
        'Có lỗi xảy ra khi lưu tiến độ bài học.';
      setProgressFormError(detail);
    } finally {
      setProgressSubmitting(false);
    }
  };

  const [confirmModal, setConfirmModal] = useState(null);

  const handleDeleteProgress = (lp) => {
    setConfirmModal({
      mode: 'confirm',
      title: 'Xác nhận xóa tiến độ',
      message: `Bạn có chắc chắn muốn xóa ghi nhận tiến độ ngày ${formatDate(lp.lessonDate)}?`,
      onConfirm: async () => {
        try {
          await axiosClient.delete(`/LessonProgresses/${lp.id}`);
          if (selectedDetailClass) {
            loadLessonProgresses(selectedDetailClass.id);
          }
        } catch (err) {
          setConfirmModal({
            mode: 'alert',
            title: 'Lỗi',
            message: err.response?.data?.message || 'Không thể xóa tiến độ bài học.',
          });
        }
      },
    });
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* 1. Header Trang & Phân Quyền Nút Thao Tác */}
      <PageHeader
        eyebrow="Quản lý đào tạo"
        title={
          <span className="inline-flex flex-wrap items-center gap-2.5">
            <span>Quản lý lớp học</span>
            <Badge variant="gold">Tổng số: {classes.length} lớp</Badge>
          </span>
        }
        description="Quản lý kế hoạch mở lớp, phân công giáo viên và theo dõi quy mô sĩ số"
        actions={
          canCreateClass && (
            <PrimaryButton onClick={handleOpenCreateModal}>
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              <span>Tạo lớp học mới</span>
            </PrimaryButton>
          )
        }
      />

      {/* 2. Thanh Công Cụ Tìm Kiếm & Lọc */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Ô Tìm kiếm */}
          <div className="relative flex-1 min-w-[240px]">
            <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-ink-muted">
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <InputPill
              type="text"
              placeholder="Tìm theo tên lớp, khóa, giáo viên..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              className="pl-9"
            />
          </div>

          {/* Lọc theo Cơ sở (ẩn với Giáo viên) */}
          {!isTeacher && (
            <CustomSelect
              value={branchFilter}
              onChange={(v) => {
                setBranchFilter(v);
                setCurrentPage(1);
              }}
              disabled={isBranchManager}
              wrapperClassName="w-full sm:w-auto sm:min-w-[165px]"
              aria-label="Lọc theo cơ sở"
              options={[
                ...(!isBranchManager ? [{ value: '', label: 'Tất cả cơ sở' }] : []),
                ...branches.map((b) => ({ value: String(b.id), label: b.branchName })),
              ]}
            />
          )}

          {/* Lọc theo Khóa học */}
          <CustomSelect
            value={courseFilter}
            onChange={(v) => {
              setCourseFilter(v);
              setCurrentPage(1);
            }}
            wrapperClassName="w-full sm:w-auto sm:min-w-[165px]"
            aria-label="Lọc theo khóa học"
            options={[
              { value: '', label: 'Tất cả khóa học' },
              ...courses.map((c) => ({ value: String(c.id), label: c.courseName })),
            ]}
          />

          {/* Lọc theo Khối */}
          <CustomSelect
            value={blockFilter}
            onChange={(v) => {
              setBlockFilter(v);
              setCurrentPage(1);
            }}
            wrapperClassName="w-full sm:w-auto sm:min-w-[180px]"
            aria-label="Lọc theo khối"
            options={getBlockFilterOptions()}
          />

          {/* Lọc theo Trạng thái */}
          <CustomSelect
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setCurrentPage(1);
            }}
            wrapperClassName="w-full sm:w-auto sm:min-w-[175px]"
            aria-label="Lọc theo trạng thái"
            options={[
              { value: '', label: 'Tất cả trạng thái' },
              { value: 'Upcoming', label: 'Sắp mở' },
              { value: 'Ongoing', label: 'Đang học' },
              { value: 'Finished', label: 'Đã kết thúc' },
            ]}
          />

          <SecondaryButton
            type="button"
            onClick={() => {
              setSearch('');
              setBranchFilter(
                (isBranchManager || isTeacher) && currentUser?.branchId
                  ? String(currentUser.branchId)
                  : ''
              );
              setCourseFilter('');
              setBlockFilter('');
              setStatusFilter('');
              setCurrentPage(1);
            }}
            title="Đặt lại bộ lọc"
            className="px-4 py-2 text-xs shrink-0"
          >
            Đặt lại
          </SecondaryButton>
        </div>
      </Card>

      {/* Thông báo lỗi nếu có */}
      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs md:text-sm text-rose-700 flex items-center gap-2">
          <AlertTriangleIcon className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 3. Bảng Danh Sách Lớp Học */}
      <Card className="w-full overflow-hidden">
        <div className="overflow-x-auto min-w-full">
          <table className="min-w-full divide-y divide-line text-left text-xs md:text-sm">
            <thead className="bg-surface-subtle border-b border-line text-[11px] uppercase font-semibold tracking-wider text-ink-muted">
              <tr>
                <th scope="col" className="px-2 py-2.5">Tên lớp</th>
                <th scope="col" className="px-2 py-2.5">Khóa học</th>
                <th scope="col" className="px-2 py-2.5">Giáo viên</th>
                <th scope="col" className="px-2 py-2.5">Cơ sở</th>
                <th scope="col" className="px-2 py-2.5">Sĩ số</th>
                <th scope="col" className="px-2 py-2.5">Hình thức &amp; Lịch</th>
                <th scope="col" className="px-2 py-2.5">Trạng thái</th>
                <th scope="col" className="px-2 py-2.5 text-center whitespace-nowrap sticky right-0 z-20 bg-surface-subtle shadow-[-4px_0_8px_-4px_rgba(30,46,43,0.08)]">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60 bg-surface">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-ink-muted">
                    <div className="flex items-center justify-center gap-2">
                      <svg className="h-5 w-5 animate-spin text-teal" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      <span>Đang tải danh sách lớp học...</span>
                    </div>
                  </td>
                </tr>
              ) : paginatedClasses.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-ink-muted">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gold-soft text-teal">
                        <SchoolIcon className="h-6 w-6" />
                      </div>
                      <p className="text-sm font-medium text-ink-secondary">Không tìm thấy lớp học nào</p>
                      <p className="text-xs text-ink-muted">Thử thay đổi bộ lọc tìm kiếm hoặc tạo lớp học mới</p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedClasses.map((cls) => (
                  <tr key={cls.id} className="hover:bg-mint-canvas/60 transition-colors duration-150 ease-out">
                    {/* Cột 1: Tên lớp */}
                    <td className="px-2 py-2.5 max-w-[160px]">
                      <div
                        onClick={() => handleOpenDetail(cls)}
                        className="font-bold text-teal hover:text-gold-active hover:underline cursor-pointer transition-colors"
                        title="Bấm để xem chi tiết & tiến độ bài học"
                      >
                        {cls.className}
                      </div>
                      <div className="text-[11px] text-ink-muted">#CLS-{cls.id}</div>
                    </td>

                    {/* Cột 2: Khóa học */}
                    <td className="px-2 py-2.5 max-w-[130px]">
                      <span className="font-medium text-ink">{cls.courseName || '—'}</span>
                    </td>

                    {/* Cột 3: Giáo viên phụ trách */}
                    <td className="px-2 py-2.5 max-w-[150px]">
                      {!cls.teacherName || !cls.teacherId ? (
                        <Badge variant="amber" className="normal-case tracking-normal text-[11px] px-2 py-0.5">
                          <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                          <span>Chưa có giáo viên</span>
                        </Badge>
                      ) : (
                        <div className="flex items-center gap-1.5 text-ink">
                          <TeacherAttendanceIcon className="h-4 w-4 shrink-0 text-teal" />
                          <span className="font-medium">{cls.teacherName}</span>
                        </div>
                      )}
                      {cls.assistantTeacherName && (
                        <div className="mt-0.5 text-[11px] text-ink-secondary">
                          Phụ giảng: <span className="font-medium text-ink">{cls.assistantTeacherName}</span>
                        </div>
                      )}
                    </td>

                    {/* Cột 4: Cơ sở */}
                    <td className="px-2 py-2.5 min-w-[80px] max-w-[105px]">
                      <span className="inline-flex items-center rounded-full bg-surface-subtle border border-line px-2 py-0.5 text-xs text-ink-secondary font-medium">
                        {cls.branchName || `Cơ sở #${cls.branchId}`}
                      </span>
                    </td>

                    {/* Cột 5: Sĩ số hiện tại / tối đa */}
                    <td className="px-2 py-2.5 text-ink-secondary">
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-mono font-semibold ${cls.maxStudents && (cls.activeStudentsCount ?? 0) >= cls.maxStudents
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-surface-subtle text-ink-secondary border-line'
                            }`}
                        >
                          {cls.activeStudentsCount ?? 0} / {cls.maxStudents ?? '—'} học viên
                        </span>
                        {cls.maxStudents && (cls.activeStudentsCount ?? 0) >= cls.maxStudents && (
                          <Badge variant="amber" className="normal-case tracking-normal text-[10px] px-2 py-0.5 whitespace-nowrap">
                            (Đầy)
                          </Badge>
                        )}
                      </div>
                    </td>

                    {/* Cột 6: Hình thức & Lịch */}
                    <td className="px-2 py-2.5 min-w-[180px] max-w-[235px]">
                      <div className="font-medium text-ink">
                        {formatClassType(cls.classType)}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {formatDate(cls.startDate)} → {cls.endDate ? formatDate(cls.endDate) : 'Chưa xác định'}
                      </div>
                      {(() => {
                        const shiftLines = getClassShiftSummaryLines(cls, weekdayShifts, weekendDisplayShifts);
                        if (shiftLines.length === 0) return null;
                        return (
                          <div className="mt-1 space-y-0.5 text-[11px] font-medium text-teal leading-snug">
                            {shiftLines.map((line) => (
                              <div key={line}>{line}</div>
                            ))}
                          </div>
                        );
                      })()}
                    </td>

                    {/* Cột 7: Trạng thái */}
                    <td className="px-2 py-2.5 whitespace-nowrap">
                      {renderStatusBadge(cls.status)}
                    </td>

                    {/* Cột 8: Thao tác */}
                    <td className="px-2 py-2.5 whitespace-nowrap text-center sticky right-0 z-10 bg-surface shadow-[-4px_0_8px_-4px_rgba(30,46,43,0.08)]">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        <IconButton
                          variant="neutral"
                          onClick={() => handleOpenDetail(cls)}
                          title="Xem tiến độ bài học & chi tiết lớp"
                          aria-label="Xem tiến độ bài học & chi tiết lớp"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                          </svg>
                        </IconButton>

                        {canManageClass(cls) && (
                          <>
                            <IconButton
                              variant="neutral"
                              onClick={() => handleOpenEditModal(cls)}
                              title="Sửa thông tin lớp"
                              aria-label="Sửa thông tin lớp"
                            >
                              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" />
                              </svg>
                            </IconButton>
                            {cls.status !== 'Finished' && (
                              <IconButton
                                variant="danger"
                                onClick={() => handleCloseClass(cls)}
                                title="Đóng lớp học (Xóa mềm)"
                                aria-label="Đóng lớp học (Xóa mềm)"
                              >
                                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" aria-hidden="true">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                                </svg>
                              </IconButton>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* 4. Thanh Phân Trang */}
        <div className="flex flex-col sm:flex-row items-center justify-between border-t border-line bg-surface-subtle px-4 py-3 gap-3 text-xs text-ink-secondary">
          <div>
            Hiển thị{' '}
            <span className="font-semibold text-ink">
              {filteredClasses.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}
            </span>{' '}
            -{' '}
            <span className="font-semibold text-ink">
              {Math.min(currentPage * pageSize, filteredClasses.length)}
            </span>{' '}
            trên tổng số <span className="font-semibold text-ink">{filteredClasses.length}</span> lớp học
          </div>

          <div className="flex items-center gap-1.5">
            <SecondaryButton
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="px-3.5 py-1.5 text-xs"
            >
              Trước
            </SecondaryButton>
            <span className="px-3 py-1.5 font-medium text-ink">
              Trang {currentPage} / {totalPages}
            </span>
            <SecondaryButton
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="px-3.5 py-1.5 text-xs"
            >
              Sau
            </SecondaryButton>
          </div>
        </div>
      </Card>

      {/* 5. Modal Tạo / Sửa Lớp Học Mới */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
            onClick={() => !submitting && setIsModalOpen(false)}
            aria-hidden="true"
          />

          <div className="relative w-full max-w-xl rounded-card-lg border border-line/60 bg-surface p-6 shadow-modal modal-panel z-10 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-line pb-3.5 mb-4">
              <h3 className="text-base md:text-lg font-bold text-ink">
                {editingClass ? 'Cập nhật thông tin lớp học' : 'Tạo lớp học mới'}
              </h3>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setIsModalOpen(false)}
                aria-label="Đóng hộp thoại"
                className="rounded-full p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            {submitError && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 whitespace-pre-line">
                {submitError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs md:text-sm">
              {/* Tên lớp */}
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">
                  Tên lớp học <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  name="className"
                  placeholder="VD: Lớp Tiền tiểu học - Họa Mi 1, Lớp Luyện chữ đẹp Tối 2-4"
                  value={formData.className}
                  onChange={handleChange}
                  className="w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* Khóa học */}
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Khóa học đào tạo <span className="text-rose-500">*</span>
                  </label>
                  <CustomSelect
                    value={formData.courseId}
                    onChange={handleCourseChange}
                    options={[
                      { value: '', label: '-- Chọn khóa học --' },
                      ...courses
                        .filter((c) => !editingClass ? c.isActive !== false : c.isActive !== false || String(c.id) === String(editingClass.courseId))
                        .map((c) => ({
                          value: c.id,
                          disabled: c.isActive === false,
                          label: `${c.courseName}${c.isActive === false ? ' (Đã ngừng hoạt động)' : ''}`,
                        })),
                    ]}
                  />
                </div>

                {/* Khối chương trình */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Khối chương trình{' '}
                    <span className="text-ink-muted font-normal">(kế thừa từ khóa học, có thể sửa riêng)</span>
                  </label>
                  <CustomSelect
                    aria-label="Khối chương trình"
                    value={formData.blockCode}
                    onChange={(v) => handleChange({ target: { name: 'blockCode', value: v } })}
                    options={getBlockSelectOptions(editingClass?.blockCode, editingClass?.blockName)}
                  />
                  {(() => {
                    const selectedCourse = courses.find((c) => String(c.id) === String(formData.courseId));
                    if (!editingClass && selectedCourse) {
                      return (
                        <p className="mt-1 text-[11px] text-ink-muted">
                          {selectedCourse.blockCode
                            ? `Mặc định kế thừa từ khóa học: ${getBlockLabel(selectedCourse.blockCode, selectedCourse.blockName)}.`
                            : 'Khóa học đang chọn chưa phân khối.'}
                        </p>
                      );
                    }
                    if (editingClass) {
                      return (
                        <p className="mt-1 text-[11px] text-ink-muted">
                          Chỉnh sửa khối riêng cho lớp này sẽ không làm thay đổi khối của khóa học.
                        </p>
                      );
                    }
                    return null;
                  })()}
                </div>

                {/* Cơ sở */}
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Cơ sở tổ chức <span className="text-rose-500">*</span>
                  </label>
                  <CustomSelect
                    value={formData.branchId}
                    onChange={handleBranchChange}
                    disabled={isBranchManager}
                    options={[
                      ...(!isBranchManager ? [{ value: '', label: '-- Chọn cơ sở --' }] : []),
                      ...branches
                        .filter((b) =>
                          isBranchManager
                            ? Number(b.id) === Number(currentUser?.branchId)
                            : !editingClass
                              ? b.isActive !== false
                              : b.isActive !== false || String(b.id) === String(editingClass.branchId)
                        )
                        .map((b) => ({
                          value: b.id,
                          disabled: b.isActive === false,
                          label: `${b.branchName}${b.isActive === false ? ' (Đã ngừng hoạt động)' : ''}`,
                        })),
                    ]}
                  />
                  {isBranchManager && (
                    <p className="mt-1 text-[11px] text-ink-muted">
                      Cơ sở được khóa theo quyền quản lý chi nhánh của bạn.
                    </p>
                  )}
                </div>

                {/* Giáo viên phụ trách (KHÔNG BẮT BUỘC — lọc cùng cơ sở của lớp) */}
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Giáo viên phụ trách
                  </label>
                  <CustomSelect
                    value={formData.teacherId}
                    onChange={handleMainTeacherChange}
                    disabled={!formData.branchId}
                    options={[
                      {
                        value: '',
                        label: !formData.branchId
                          ? '-- Chọn cơ sở trước --'
                          : 'Chưa sắp xếp giáo viên',
                      },
                      ...branchFilteredTeachers.map((t) => ({
                        value: t.id,
                        disabled: t.isActive === false,
                        label: `${t.fullName} (${t.phoneNumber})${t.isActive === false ? ' (Đã khóa tài khoản)' : ''}`,
                      })),
                    ]}
                  />
                  {editingClass &&
                    teachers.find((t) => String(t.id) === String(formData.teacherId))?.isActive === false && (
                      <p className="mt-1 flex items-start gap-1.5 text-[11px] text-rose-600 font-medium">
                        <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>Giáo viên hiện tại đã bị khóa tài khoản. Vui lòng chọn sang giáo viên đang hoạt động.</span>
                      </p>
                    )}
                  {editingClass != null &&
                    String(formData.teacherId) !== '' &&
                    String(formData.teacherId) !== String(editingClass.teacherId || '') && (
                      <div className="mt-2 flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 leading-relaxed">
                        <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700" />
                        <span>
                          <span className="font-semibold">Lưu ý đổi giáo viên:</span> Giáo viên mới sẽ xem được toàn bộ lịch sử lớp (kể cả bài đã chấm trước đó) để dạy tiếp; giáo viên cũ mất quyền truy cập lớp ngay khi lưu.
                        </span>
                      </div>
                    )}
                </div>

                {/* Phụ giảng (KHÔNG BẮT BUỘC — lọc cùng cơ sở, không trùng giáo viên chính) */}
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Phụ giảng
                  </label>
                  <CustomSelect
                    value={formData.assistantTeacherId}
                    onChange={(v) =>
                      handleChange({ target: { name: 'assistantTeacherId', value: v } })
                    }
                    disabled={!formData.branchId}
                    options={[
                      {
                        value: '',
                        label: !formData.branchId
                          ? '-- Chọn cơ sở trước --'
                          : 'Không có phụ giảng',
                      },
                      ...assistantFilteredTeachers.map((t) => ({
                        value: t.id,
                        disabled: t.isActive === false,
                        label: `${t.fullName} (${t.phoneNumber})${t.isActive === false ? ' (Đã khóa tài khoản)' : ''}`,
                      })),
                    ]}
                  />
                  {editingClass &&
                    formData.assistantTeacherId &&
                    teachers.find((t) => String(t.id) === String(formData.assistantTeacherId))
                      ?.isActive === false && (
                      <p className="mt-1 flex items-start gap-1.5 text-[11px] text-rose-600 font-medium">
                        <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>Phụ giảng hiện tại đã bị khóa tài khoản. Vui lòng chọn giáo viên khác hoặc chọn "Không có phụ giảng".</span>
                      </p>
                    )}
                </div>

                {/* Hình thức lớp học */}
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Hình thức lớp học{' '}
                    <span className="text-ink-muted font-normal">(chọn gợi ý hoặc gõ tự do)</span>
                  </label>
                  <ComboInput
                    aria-label="Hình thức lớp học"
                    maxLength={100}
                    placeholder="VD: Lớp nhóm, Kèm 1-1, Lớp nhóm nhỏ..."
                    value={formData.classType}
                    onChange={(v) => handleChange({ target: { name: 'classType', value: v } })}
                    suggestions={CLASS_TYPE_SUGGESTIONS}
                  />
                </div>

                {/* Sĩ số tối đa */}
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Sĩ số tối đa (MaxStudents) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    name="maxStudents"
                    min={editingClass ? Math.max(1, editingClass.activeStudentsCount ?? 0) : 1}
                    max="100"
                    required
                    value={formData.maxStudents}
                    onChange={handleChange}
                    className={`w-full rounded-full border bg-surface px-4 py-2.5 text-sm text-ink focus:outline-none ${editingClass && Number(formData.maxStudents) < (editingClass.activeStudentsCount ?? 0)
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-100'
                        : 'border-line focus:border-gold focus:ring-2 focus:ring-gold/25'
                      }`}
                  />
                  {editingClass && (
                    <p className="mt-1 text-[11px] text-ink-muted">
                      Sĩ số đang theo học hiện tại:{' '}
                      <span className="font-mono font-semibold text-ink-secondary">
                        {editingClass.activeStudentsCount ?? 0}
                      </span>{' '}
                      học viên.
                    </p>
                  )}
                  {editingClass && Number(formData.maxStudents) < (editingClass.activeStudentsCount ?? 0) && (
                    <p className="mt-1 flex items-start gap-1.5 text-[11px] text-rose-600 font-medium">
                      <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>Không thể hạ sĩ số tối đa xuống dưới số học viên đang theo học hiện tại ({editingClass.activeStudentsCount ?? 0} học viên).</span>
                    </p>
                  )}
                </div>

                {/* Học phí */}
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Học phí (VND)
                  </label>
                  <input
                    type="number"
                    name="tuitionFee"
                    min="0"
                    step="1"
                    placeholder="Để trống nếu theo học phí khóa học"
                    value={formData.tuitionFee}
                    onChange={handleChange}
                    className="w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                  />
                  {editingClass && (
                    <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 leading-relaxed">
                      <InfoCircleIcon className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>Lưu ý: Không thể thay đổi học phí của lớp nếu lớp đã có khoản thu học phí phát sinh.</span>
                    </p>
                  )}
                </div>

                {/* Ngày khai giảng */}
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Ngày khai giảng
                  </label>
                  <input
                    type="date"
                    name="startDate"
                    value={formData.startDate}
                    onChange={handleChange}
                    className="w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                  />
                </div>

                {/* Ngày kết thúc (chỉ hiện khi sửa lớp) */}
                {editingClass && (
                  <div>
                    <label className="block text-xs font-semibold text-ink-secondary mb-1">
                      Ngày kết thúc (nếu đã xác định)
                    </label>
                    <input
                      type="date"
                      name="endDate"
                      value={formData.endDate}
                      onChange={handleChange}
                      className="w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                    />
                    <p className="mt-1.5 text-[11px] text-ink-muted leading-relaxed">
                      Để trống nếu chưa xác định ngày kết thúc, hệ thống tự xếp lịch trước 3 tháng
                    </p>
                  </div>
                )}
              </div>

              {/* Lịch học tự động */}
              <div className="border-t border-line pt-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink">Lịch học tự động</span>
                  <span className="text-[11px] text-ink-muted">
                    Tùy chọn — tự động sinh các buổi học theo ngày khai giảng &amp; kết thúc
                  </span>
                </div>

                {/* Chọn các thứ trong tuần */}
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                    Ngày học trong tuần
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {SCHEDULE_DAY_OPTIONS.map((day) => {
                      const isSelected = formData.scheduleDays.includes(day.value);
                      return (
                        <button
                          key={day.value}
                          type="button"
                          onClick={() => handleToggleScheduleDay(day.value)}
                          className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-teal text-white border-teal'
                              : 'bg-surface text-ink-secondary border-line hover:border-teal/50 hover:text-ink'
                          }`}
                        >
                          {day.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Chọn ca tương ứng theo nhóm ngày đã chọn */}
                {(hasWeekdaySelected || hasWeekendSelected) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {hasWeekdaySelected && (
                      <div>
                        <label className="block text-xs font-semibold text-ink-secondary mb-1">
                          Ca ngày thường (T2–T6) <span className="text-rose-500">*</span>
                        </label>
                        <CustomSelect
                          value={formData.scheduleShift}
                          onChange={(v) =>
                            setFormData((prev) => ({ ...prev, scheduleShift: v }))
                          }
                          options={[
                            { value: '', label: '-- Chọn ca ngày thường --' },
                            ...weekdayShifts.map((s) => ({
                              value: s.code,
                              label: formatShiftWithTime(s.code, weekdayShifts, true),
                            })),
                          ]}
                        />
                      </div>
                    )}

                    {hasWeekendSelected && (
                      <div>
                        <label className="block text-xs font-semibold text-ink-secondary mb-1">
                          Ca cuối tuần (T7–CN) <span className="text-rose-500">*</span>
                        </label>
                        <CustomSelect
                          value={formData.weekendShift}
                          onChange={(v) =>
                            setFormData((prev) => ({ ...prev, weekendShift: v }))
                          }
                          options={[
                            { value: '', label: '-- Chọn ca cuối tuần --' },
                            ...weekendShifts.map((s) => ({
                              value: s.code,
                              label: formatShiftWithTime(s.code, weekendShifts, true),
                            })),
                          ]}
                        />
                        {editingClass &&
                          !editingClass.weekendShift &&
                          editingClass.scheduleShift &&
                          !formData.weekendShift && (
                            <p className="mt-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 leading-relaxed">
                              Lớp cũ chưa thiết lập ca cuối tuần riêng (trước đây dùng{' '}
                              <span className="font-semibold">
                                {formatShiftCode(editingClass.scheduleShift)}
                              </span>
                              ). Vui lòng chọn ca cuối tuần trước khi lưu.
                            </p>
                          )}
                        {editingClass &&
                          editingClass.weekendShift &&
                          !weekendShifts.some((s) => s.code === editingClass.weekendShift) &&
                          !formData.weekendShift && (
                            <p className="mt-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 leading-relaxed">
                              Lớp cũ đang dùng ca cuối tuần{' '}
                              <span className="font-semibold">
                                {formatShiftWithTime(editingClass.weekendShift, weekendDisplayShifts)}
                              </span>{' '}
                              (không còn áp dụng). Vui lòng chọn lại ca cuối tuần mới (C1, C2 hoặc T1) trước khi lưu.
                            </p>
                          )}
                      </div>
                    )}
                  </div>
                )}

                {/* Phòng học */}
                <div>
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Phòng học
                  </label>
                  <input
                    type="text"
                    name="room"
                    maxLength={50}
                    placeholder="VD: Phòng 101, Phòng Vẽ B..."
                    value={formData.room}
                    onChange={handleChange}
                    className="w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                  />
                </div>

                {editingClass && isScheduleTemplateChanged && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
                    Lưu sẽ sinh lại các buổi học trong tương lai theo mẫu mới; các buổi đã qua và buổi đã sửa tay được giữ nguyên.
                  </p>
                )}
              </div>

              {/* Các trường mở rộng khi Chỉnh sửa lớp */}
              {editingClass && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 border-t border-line pt-3">
                  <div>
                    <label className="block text-xs font-semibold text-ink-secondary mb-1">
                      Trạng thái lớp học
                    </label>
                    <CustomSelect
                      disabled={editingClass.status === 'Finished'}
                      value={formData.status}
                      onChange={(v) => handleChange({ target: { name: 'status', value: v } })}
                      options={[
                        { value: 'Upcoming', label: 'Sắp mở (Upcoming)' },
                        { value: 'Ongoing', label: 'Đang học (Ongoing)' },
                        { value: 'Finished', label: 'Đã kết thúc (Finished)' },
                      ]}
                    />
                    {editingClass.status === 'Finished' && (
                      <p className="mt-1 flex items-start gap-1.5 text-[11px] text-ink-muted">
                        <LockIcon className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>Lớp học đã kết thúc (Finished), không thể chuyển trạng thái quay lại Đang học.</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center pt-5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        name="isOpenForRegistration"
                        checked={formData.isOpenForRegistration}
                        onChange={handleChange}
                        className="h-4 w-4 rounded accent-teal border-line focus:ring-gold/30"
                      />
                      <span className="text-xs font-semibold text-ink-secondary">
                        Mở tiếp nhận đăng ký học viên mới
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {/* Ghi chú */}
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">
                  Ghi chú lớp học (Phòng học, trang thiết bị...)
                </label>
                <textarea
                  rows={2}
                  name="note"
                  placeholder="VD: Phòng học Họa Mi tầng 1, kèm giáo cụ luyện chữ chuyên biệt..."
                  value={formData.note}
                  onChange={handleChange}
                  className="w-full rounded-2xl border border-line bg-surface p-3 text-xs md:text-sm text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                />
              </div>

              {/* Buttons */}
              <div className="mt-6 flex justify-end gap-2.5 border-t border-line pt-4">
                <SecondaryButton
                  type="button"
                  disabled={submitting}
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs"
                >
                  Hủy bỏ
                </SecondaryButton>
                <PrimaryButton
                  type="submit"
                  disabled={
                    submitting ||
                    Boolean(editingClass && Number(formData.maxStudents) < (editingClass.activeStudentsCount ?? 0)) ||
                    Boolean(
                      editingClass &&
                        formData.teacherId &&
                        teachers.find((t) => String(t.id) === String(formData.teacherId))?.isActive === false
                    ) ||
                    Boolean(
                      editingClass &&
                        formData.assistantTeacherId &&
                        teachers.find((t) => String(t.id) === String(formData.assistantTeacherId))
                          ?.isActive === false
                    )
                  }
                  className="px-5 py-2 text-xs"
                >
                  {submitting ? (
                    <>
                      <svg className="h-4 w-4 animate-spin text-teal" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      <span>Đang lưu...</span>
                    </>
                  ) : (
                    'Lưu lớp học'
                  )}
                </PrimaryButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. DRAWER CHI TIẾT LỚP HỌC & TIẾN ĐỘ BÀI HỌC (LESSON PROGRESS) */}
      {selectedDetailClass && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
            onClick={() => setSelectedDetailClass(null)}
            aria-hidden="true"
          />

          {/* Drawer Panel trượt từ cạnh phải */}
          <div className="relative w-full max-w-2xl bg-surface shadow-modal border-l border-line/60 flex flex-col z-10 h-full overflow-hidden">
            {/* Header Drawer */}
            <div className="flex items-start justify-between border-b border-line px-6 py-4 bg-surface-subtle">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-ink-muted">
                    #CLS-{selectedDetailClass.id}
                  </span>
                  <h2 className="text-base md:text-lg font-bold text-ink">
                    {selectedDetailClass.className}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary mt-1">
                  <span className="font-semibold text-teal">{selectedDetailClass.courseName || 'Khóa học'}</span>
                  <span>•</span>
                  <span>{selectedDetailClass.branchName || `Cơ sở #${selectedDetailClass.branchId}`}</span>
                  <span>•</span>
                  {!selectedDetailClass.teacherName || !selectedDetailClass.teacherId ? (
                    <Badge variant="amber" className="normal-case tracking-normal text-[11px] px-2 py-0.5">
                      <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>Chưa có giáo viên</span>
                    </Badge>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <TeacherAttendanceIcon className="h-3.5 w-3.5 text-teal shrink-0" />
                      <span>{selectedDetailClass.teacherName}</span>
                    </span>
                  )}
                  {selectedDetailClass.assistantTeacherName && (
                    <>
                      <span>•</span>
                      <span>Phụ giảng: {selectedDetailClass.assistantTeacherName}</span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedDetailClass(null)}
                className="rounded-full p-1.5 text-ink-muted hover:bg-mint-canvas hover:text-ink cursor-pointer"
                title="Đóng"
                aria-label="Đóng"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            {/* Tab Navigation */}
            <div className="flex border-b border-line bg-surface px-6 overflow-x-auto">
              <button
                type="button"
                onClick={() => setDetailTab('students')}
                className={`py-3 px-4 text-xs md:text-sm font-semibold border-b-2 transition-colors duration-150 cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${detailTab === 'students'
                    ? 'border-teal text-teal'
                    : 'border-transparent text-ink-muted hover:text-ink'
                  }`}
              >
                <StudentsIcon className="h-4 w-4 shrink-0" />
                <span>Học viên trong lớp</span>
                <Badge variant="gold" className="normal-case tracking-normal px-2 py-0.5 text-[11px]">
                  {classEnrollments.filter((sc) => sc.status === 'Active').length}
                </Badge>
              </button>

              <button
                type="button"
                onClick={() => setDetailTab('progress')}
                className={`py-3 px-4 text-xs md:text-sm font-semibold border-b-2 transition-colors duration-150 cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${detailTab === 'progress'
                    ? 'border-teal text-teal'
                    : 'border-transparent text-ink-muted hover:text-ink'
                  }`}
              >
                <CurriculumIcon className="h-4 w-4 shrink-0" />
                <span>Tiến độ bài học</span>
                <Badge variant="gold" className="normal-case tracking-normal px-2 py-0.5 text-[11px]">
                  {lessonProgresses.length}
                </Badge>
              </button>

              <button
                type="button"
                onClick={() => setDetailTab('info')}
                className={`py-3 px-4 text-xs md:text-sm font-semibold border-b-2 transition-colors duration-150 cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${detailTab === 'info'
                    ? 'border-teal text-teal'
                    : 'border-transparent text-ink-muted hover:text-ink'
                  }`}
              >
                <InfoCircleIcon className="h-4 w-4 shrink-0" />
                <span>Thông tin chung</span>
              </button>
            </div>

            {/* Thân Drawer cuộn độc lập */}
            <div className="flex-1 overflow-y-auto p-6 bg-mint-canvas/50">
              {detailTab === 'students' ? (
                /* ========================================================
                   TAB 1: HỌC VIÊN TRONG LỚP (GHI DANH / DUYỆT GHI DANH)
                   ======================================================== */
                <div className="space-y-4">
                  {/* Thanh tác vụ đầu tab */}
                  <Card className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4">
                    <div>
                      <h3 className="text-xs md:text-sm font-bold text-ink">
                        Danh sách ghi danh lớp học
                      </h3>
                      <p className="text-[11px] text-ink-secondary mt-0.5">
                        Tổng {classEnrollments.length} bản ghi danh (
                        {classEnrollments.filter((s) => s.status === 'Active').length} đang học,{' '}
                        {classEnrollments.filter((s) => s.status === 'Pending').length} chờ duyệt,{' '}
                        {classEnrollments.filter((s) => s.status === 'Dropped').length} ngừng học)
                      </p>
                    </div>

                    {canManageEnrollments(selectedDetailClass) && (
                      <PrimaryButton
                        type="button"
                        onClick={() => {
                          setShowEnrollForm((v) => {
                            const next = !v;
                            if (next) setEnrollRegisteredAt(getLocalTodayISO());
                            return next;
                          });
                          setEnrollSubmitError('');
                        }}
                        className="px-3.5 py-1.5 text-xs self-start sm:self-auto"
                      >
                        {!showEnrollForm && <PlusIcon className="h-3.5 w-3.5 shrink-0" />}
                        <span>{showEnrollForm ? 'Đóng form thêm' : 'Thêm học viên vào lớp'}</span>
                      </PrimaryButton>
                    )}
                  </Card>

                  {/* Ghi chú nghiệp vụ Dropped -> Active */}
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 leading-relaxed">
                    <span className="font-bold">Lưu ý trạng thái ghi danh:</span> Khi đổi trạng thái học viên sang{' '}
                    <span className="font-semibold">Ngừng học (Dropped)</span>, mọi ghi danh lớp của học viên sẽ tự động chuyển thành{' '}
                    <span className="font-semibold">Dropped</span>. Khi đưa học viên về{' '}
                    <span className="font-semibold">Đang học (Active)</span>, ghi danh{' '}
                    <span className="font-semibold underline">không tự khôi phục</span> — quản lý phải duyệt lại tại đây để phụ huynh/học viên thấy lịch học.
                  </div>

                  {/* Form thêm học viên vào lớp (SuperAdmin / BranchManager) */}
                  {showEnrollForm && canManageEnrollments(selectedDetailClass) && (
                    <form
                      onSubmit={handleEnrollSubmit}
                      className="rounded-2xl border border-gold/40 bg-surface p-4 space-y-3 shadow-card"
                    >
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold text-ink">
                          Ghi danh học viên đang học (Cơ sở: {selectedDetailClass.branchName || `#${selectedDetailClass.branchId}`})
                        </h4>
                      </div>

                      {enrollSubmitError && (
                        <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                          <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                          <span>{enrollSubmitError}</span>
                        </div>
                      )}

                      {(() => {
                        const existingMap = new Map(classEnrollments.map((sc) => [sc.studentId, sc]));
                        const availableStudents = branchStudents.filter((stu) => !existingMap.has(stu.id));
                        const droppedInClass = branchStudents.filter(
                          (stu) => existingMap.get(stu.id)?.status === 'Dropped' || existingMap.get(stu.id)?.status === 'Rejected'
                        );

                        return (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                              <div>
                                <label className="block font-semibold text-ink-secondary mb-1">
                                  Chọn học viên <span className="text-rose-500">*</span>
                                </label>
                                <CustomSelect
                                  disabled={loadingBranchStudents}
                                  value={enrollStudentId}
                                  onChange={(v) => setEnrollStudentId(v)}
                                  className="text-xs"
                                  options={[
                                    {
                                      value: '',
                                      label: loadingBranchStudents
                                        ? 'Đang tải học viên...'
                                        : availableStudents.length === 0
                                          ? '-- Không còn học viên phù hợp --'
                                          : '-- Chọn học viên đang học --',
                                    },
                                    ...availableStudents.map((stu) => ({
                                      value: stu.id,
                                      label: `${stu.fullName}${stu.parentPhone ? ` (${stu.parentPhone})` : ''}`,
                                    })),
                                  ]}
                                />
                              </div>

                              <div>
                                <label className="block font-semibold text-ink-secondary mb-1">
                                  Ngày đăng ký <span className="text-rose-500">*</span>
                                </label>
                                <input
                                  type="date"
                                  required
                                  max={getLocalTodayISO()}
                                  value={enrollRegisteredAt}
                                  onChange={(e) => setEnrollRegisteredAt(e.target.value)}
                                  className="w-full rounded-full border border-line bg-surface px-4 py-2 text-xs text-ink focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="block font-semibold text-ink-secondary mb-1">
                                  Ghi chú ghi danh (tùy chọn)
                                </label>
                                <input
                                  type="text"
                                  maxLength={500}
                                  placeholder="VD: Nhập học từ tháng 11..."
                                  value={enrollNote}
                                  onChange={(e) => setEnrollNote(e.target.value)}
                                  className="w-full rounded-full border border-line bg-surface px-4 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                                />
                              </div>
                            </div>

                            {droppedInClass.length > 0 && (
                              <p className="flex items-start gap-1.5 text-[11px] text-ink-secondary">
                                <LightbulbIcon className="h-3.5 w-3.5 shrink-0 text-amber-600 mt-0.5" />
                                <span>
                                  Học viên đã có bản ghi danh ở trạng thái Dropped/Rejected ({droppedInClass.map((s) => s.fullName).join(', ')}) không thể thêm trùng — hãy bấm <span className="font-semibold text-teal">Duyệt lại</span> ở danh sách bên dưới.
                                </span>
                              </p>
                            )}

                            <div className="flex justify-end gap-2 pt-1">
                              <SecondaryButton
                                type="button"
                                onClick={() => setShowEnrollForm(false)}
                                className="px-3.5 py-1.5 text-xs"
                              >
                                Hủy
                              </SecondaryButton>
                              <PrimaryButton
                                type="submit"
                                disabled={enrollSubmitting || !enrollStudentId}
                                className="px-3.5 py-1.5 text-xs"
                              >
                                {enrollSubmitting ? 'Đang ghi danh...' : 'Xác nhận ghi danh'}
                              </PrimaryButton>
                            </div>
                          </>
                        );
                      })()}
                    </form>
                  )}

                  {enrollmentError && (
                    <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                      <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{enrollmentError}</span>
                    </div>
                  )}

                  {loadingEnrollments ? (
                    <div className="py-10 text-center text-xs text-ink-muted">
                      Đang tải danh sách học viên trong lớp...
                    </div>
                  ) : classEnrollments.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-8 text-center">
                      <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-gold-soft text-teal">
                        <StudentsIcon className="h-6 w-6" />
                      </div>
                      <p className="text-xs font-semibold text-ink-secondary">Chưa có học viên nào ghi danh lớp này</p>
                      <p className="text-[11px] text-ink-muted mt-1">
                        {canManageEnrollments(selectedDetailClass)
                          ? 'Nhấn "+ Thêm học viên vào lớp" để ghi danh học viên đang học.'
                          : 'Danh sách học viên sẽ hiển thị khi quản lý ghi danh vào lớp.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {classEnrollments.map((sc) => {
                        const statusMap = {
                          Active: { label: 'Đang học (Active)', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                          Pending: { label: 'Chờ duyệt (Pending)', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
                          Dropped: { label: 'Ngừng học (Dropped)', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
                          Rejected: { label: 'Từ chối (Rejected)', cls: 'bg-surface-subtle text-ink-secondary border-line' },
                          Completed: { label: 'Hoàn thành', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
                        };
                        const badge = statusMap[sc.status] || {
                          label: sc.status,
                          cls: 'bg-surface-subtle text-ink-secondary border-line',
                        };

                        return (
                          <Card
                            key={sc.id}
                            className="p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs md:text-sm font-bold text-ink">
                                  {sc.studentName || `Học viên #${sc.studentId}`}
                                </span>
                                <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                                  {badge.label}
                                </span>
                              </div>

                              <div className="text-[11px] text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                <span>Đăng ký: {formatDateTime(sc.registeredAt)}</span>
                                {canManageEnrollments(selectedDetailClass) && editingEnrollmentId !== sc.id && (
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditEnrollmentDate(sc)}
                                    className="font-semibold text-teal hover:text-gold-active cursor-pointer"
                                  >
                                    Sửa ngày
                                  </button>
                                )}
                                {sc.approvedByName && (
                                  <span>
                                    Duyệt bởi: <span className="font-medium text-ink-secondary">{sc.approvedByName}</span>
                                    {sc.approvedAt ? ` (${formatDateTime(sc.approvedAt)})` : ''}
                                  </span>
                                )}
                              </div>

                              {editingEnrollmentId === sc.id && (
                                <div className="mt-2 rounded-xl border border-gold/40 bg-surface-subtle p-2.5 space-y-2">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <label className="text-[11px] font-semibold text-ink-secondary">
                                      Ngày đăng ký mới:
                                    </label>
                                    <input
                                      type="date"
                                      max={getLocalTodayISO()}
                                      value={editingRegDate}
                                      onChange={(e) => setEditingRegDate(e.target.value)}
                                      disabled={editingRegSubmitting}
                                      className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                                    />
                                    <PrimaryButton
                                      type="button"
                                      disabled={editingRegSubmitting}
                                      onClick={() => handleSaveEnrollmentDate(sc)}
                                      className="px-3 py-1 text-[11px]"
                                    >
                                      {editingRegSubmitting ? 'Đang lưu...' : 'Lưu'}
                                    </PrimaryButton>
                                    <SecondaryButton
                                      type="button"
                                      disabled={editingRegSubmitting}
                                      onClick={handleCancelEditEnrollmentDate}
                                      className="px-3 py-1 text-[11px]"
                                    >
                                      Hủy
                                    </SecondaryButton>
                                  </div>
                                  {editingRegError && (
                                    <div className="flex items-start gap-1.5 rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1 text-[11px] text-rose-700">
                                      <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                                      <span>{editingRegError}</span>
                                    </div>
                                  )}
                                </div>
                              )}

                              {sc.note && (
                                <p className="text-[11px] text-ink-secondary bg-surface-subtle rounded-xl px-2.5 py-1.5 border border-line/60">
                                  Ghi chú: {sc.note}
                                </p>
                              )}
                            </div>

                            {canManageEnrollments(selectedDetailClass) && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                {(sc.status === 'Pending' || sc.status === 'Dropped' || sc.status === 'Rejected') && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setStatusActionModal({
                                        sc,
                                        targetStatus: 'Active',
                                        note: sc.note || '',
                                        submitting: false,
                                        error: '',
                                      })
                                    }
                                    className="px-3 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 active:scale-[0.97] transition-transform duration-150 cursor-pointer"
                                  >
                                    {sc.status === 'Pending' ? 'Duyệt' : 'Duyệt lại'}
                                  </button>
                                )}
                                {(sc.status === 'Active' || sc.status === 'Pending') && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setStatusActionModal({
                                        sc,
                                        targetStatus: 'Dropped',
                                        note: sc.note || '',
                                        submitting: false,
                                        error: '',
                                      })
                                    }
                                    className="px-3 py-1.5 rounded-full bg-rose-50 text-rose-600 border border-rose-200 text-xs font-semibold hover:bg-rose-100 active:scale-[0.97] transition-transform duration-150 cursor-pointer"
                                  >
                                    {sc.status === 'Pending' ? 'Từ chối' : 'Ngừng ghi danh'}
                                  </button>
                                )}
                              </div>
                            )}
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : detailTab === 'progress' ? (
                /* ========================================================
                   TAB 1: TIẾN ĐỘ BÀI HỌC (LESSON PROGRESS TIMELINE)
                   ======================================================== */
                <div className="space-y-6">
                  {/* Thanh tác vụ đầu tab */}
                  <Card className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-4">
                    <div>
                      <h3 className="text-xs md:text-sm font-bold text-ink">
                        Nhật ký tiến độ bài dạy theo buổi
                      </h3>
                      <p className="text-[11px] text-ink-secondary mt-0.5">
                        Nội dung giảng dạy thực tế, mức độ tiếp thu và dặn dò sau từng buổi học
                      </p>
                    </div>

                    {canManageProgress(selectedDetailClass) && (
                      <PrimaryButton
                        type="button"
                        onClick={handleOpenCreateProgress}
                        className="px-3.5 py-1.5 text-xs self-start sm:self-auto"
                      >
                        <PlusIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>Ghi nhận tiến độ mới</span>
                      </PrimaryButton>
                    )}
                  </Card>

                  {progressError && (
                    <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                      <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{progressError}</span>
                    </div>
                  )}

                  {loadingProgress ? (
                    <div className="py-12 text-center text-ink-muted">
                      <svg className="h-6 w-6 animate-spin mx-auto text-teal mb-2" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      <span className="text-xs">Đang tải nhật ký tiến độ...</span>
                    </div>
                  ) : lessonProgresses.length === 0 ? (
                    /* Emil Kowalski Tasteful Clean Empty State */
                    <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-8 text-center space-y-3">
                      <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-gold-soft text-teal shadow-xs">
                        <CurriculumIcon className="h-7 w-7" />
                      </div>
                      <h4 className="text-sm font-bold text-ink">
                        Chưa có ghi nhận tiến độ bài học nào
                      </h4>
                      <p className="text-xs text-ink-secondary max-w-sm mx-auto leading-relaxed">
                        Giáo viên phụ trách lớp sẽ cập nhật nội dung giảng dạy thực tế, mức độ tiếp thu của các bé và dặn dò phụ huynh sau mỗi buổi học tại trung tâm.
                      </p>
                      {canManageProgress(selectedDetailClass) && (
                        <div className="pt-2">
                          <PrimaryButton
                            type="button"
                            onClick={handleOpenCreateProgress}
                            className="px-4 py-2 text-xs"
                          >
                            <PlusIcon className="h-3.5 w-3.5 shrink-0" />
                            <span>Ghi nhận tiến độ buổi đầu tiên</span>
                          </PrimaryButton>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Timeline Trục Dọc Dòng Thời Gian */
                    <div className="border-l-2 border-line ml-3 md:ml-4 pl-4 md:pl-6 space-y-6 relative">
                      {lessonProgresses.map((lp) => (
                        <div key={lp.id} className="relative group">
                          {/* Dot chỉ thị nốt mốc */}
                          <div className="absolute -left-[23px] md:-left-[31px] top-1.5 w-3.5 h-3.5 rounded-full bg-gold border-2 border-surface ring-2 ring-gold-soft shadow-xs" />

                          {/* Thẻ nội dung buổi học */}
                          <Card className="p-4 hover:shadow-card-hover transition-shadow space-y-2.5">
                            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line/60 pb-2.5">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-ink text-xs md:text-sm">
                                    {formatDate(lp.lessonDate)}
                                  </span>
                                  {lp.scheduleId && (
                                    <Badge variant="gold" className="normal-case tracking-normal text-[10px] px-2 py-0.5">
                                      Buổi học #{lp.scheduleId}
                                    </Badge>
                                  )}
                                </div>
                                {lp.title && (
                                  <h4 className="text-xs font-bold text-teal mt-1">
                                    {lp.title}
                                  </h4>
                                )}
                                <div className="text-[11px] text-ink-muted mt-0.5">
                                  Ghi nhận bởi: <strong>{lp.createdByName || 'Giáo viên'}</strong>
                                  {lp.updatedAt && ` • Đã sửa ${formatDateTime(lp.updatedAt)}`}
                                </div>
                              </div>

                              {/* Nút sửa / xóa tiến độ */}
                              {canManageProgress(selectedDetailClass) && (
                                <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditProgress(lp)}
                                    className="p-1.5 rounded-full text-ink-muted hover:text-teal hover:bg-gold-soft text-xs cursor-pointer inline-flex items-center justify-center"
                                    title="Sửa nội dung"
                                    aria-label="Sửa nội dung"
                                  >
                                    <EditIcon className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteProgress(lp)}
                                    className="p-1.5 rounded-full text-ink-muted hover:text-rose-600 hover:bg-rose-50 text-xs cursor-pointer inline-flex items-center justify-center"
                                    title="Xóa ghi nhận này"
                                    aria-label="Xóa ghi nhận này"
                                  >
                                    <TrashIcon className="h-4 w-4" />
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Nội dung chi tiết */}
                            <div className="text-xs md:text-sm text-ink-secondary whitespace-pre-line leading-relaxed">
                              {lp.content}
                            </div>
                          </Card>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* ========================================================
                   TAB 2: THÔNG TIN CHUNG CỦA LỚP HỌC
                   ======================================================== */
                <div className="space-y-4">
                  <Card className="p-5 space-y-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted border-b border-line pb-2">
                      Thông tin cơ bản lớp học
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs md:text-sm">
                      <div>
                        <span className="text-ink-muted block text-xs">Tên lớp học:</span>
                        <span className="font-bold text-ink">{selectedDetailClass.className}</span>
                      </div>

                      <div>
                        <span className="text-ink-muted block text-xs">Khóa học đào tạo:</span>
                        <span className="font-semibold text-ink">{selectedDetailClass.courseName || '—'}</span>
                      </div>

                      <div>
                        <span className="text-ink-muted block text-xs">Khối:</span>
                        <div className="mt-0.5">
                          <Badge variant={getBlockBadgeVariant(selectedDetailClass.blockCode)}>
                            {getBlockLabel(selectedDetailClass.blockCode, selectedDetailClass.blockName)}
                          </Badge>
                        </div>
                      </div>

                      <div>
                        <span className="text-ink-muted block text-xs">Giáo viên phụ trách:</span>
                        {!selectedDetailClass.teacherName || !selectedDetailClass.teacherId ? (
                          <Badge variant="amber" className="mt-1 normal-case tracking-normal text-[11px] px-2 py-0.5">
                            <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                            <span>Chưa có giáo viên</span>
                          </Badge>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                            <TeacherAttendanceIcon className="h-4 w-4 text-teal shrink-0" />
                            <span>{selectedDetailClass.teacherName}</span>
                          </span>
                        )}
                      </div>

                      {selectedDetailClass.assistantTeacherName && (
                        <div>
                          <span className="text-ink-muted block text-xs">Phụ giảng:</span>
                          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                            <TeacherAttendanceIcon className="h-4 w-4 text-teal shrink-0" />
                            <span>{selectedDetailClass.assistantTeacherName}</span>
                          </span>
                        </div>
                      )}

                      <div>
                        <span className="text-ink-muted block text-xs">Cơ sở tổ chức:</span>
                        <span className="font-semibold text-ink">{selectedDetailClass.branchName || `Cơ sở #${selectedDetailClass.branchId}`}</span>
                      </div>

                      <div>
                        <span className="text-ink-muted block text-xs">Hình thức lớp:</span>
                        <span className="font-semibold text-ink">
                          {formatClassType(selectedDetailClass.classType)}
                        </span>
                      </div>

                      <div>
                        <span className="text-ink-muted block text-xs">Sĩ số hiện tại / tối đa:</span>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-ink">
                            {selectedDetailClass.activeStudentsCount ?? 0} / {selectedDetailClass.maxStudents ?? '—'} học viên
                          </span>
                          {selectedDetailClass.maxStudents &&
                            (selectedDetailClass.activeStudentsCount ?? 0) >= selectedDetailClass.maxStudents && (
                              <Badge variant="amber" className="normal-case tracking-normal text-[10px] px-2 py-0.5">
                                (Đầy)
                              </Badge>
                            )}
                        </div>
                      </div>

                      <div>
                        <span className="text-ink-muted block text-xs">Ngày khai giảng:</span>
                        <span className="font-semibold text-ink">{formatDate(selectedDetailClass.startDate)}</span>
                      </div>

                      <div>
                        <span className="text-ink-muted block text-xs">Ngày bế giảng dự kiến:</span>
                        <span className="font-semibold text-ink">
                          {selectedDetailClass.endDate ? formatDate(selectedDetailClass.endDate) : 'Chưa xác định'}
                        </span>
                      </div>

                      <div>
                        <span className="text-ink-muted block text-xs">Học phí lớp:</span>
                        <span className="font-bold text-teal">{formatFee(selectedDetailClass.tuitionFee)}</span>
                      </div>

                      <div>
                        <span className="text-ink-muted block text-xs">Trạng thái hiện tại:</span>
                        <span className="mt-0.5 inline-block">{renderStatusBadge(selectedDetailClass.status)}</span>
                      </div>

                      {(() => {
                        const daysText = formatScheduleDaysText(selectedDetailClass.scheduleDays);
                        const shiftLines = getClassShiftSummaryLines(
                          selectedDetailClass,
                          weekdayShifts,
                          weekendDisplayShifts
                        );
                        if (!daysText && shiftLines.length === 0 && !selectedDetailClass.room) {
                          return null;
                        }
                        return (
                          <div className="sm:col-span-2 border-t border-line/70 pt-3">
                            <span className="text-ink-muted block text-xs mb-1">Lịch học &amp; Ca học:</span>
                            <div className="rounded-xl bg-surface-subtle border border-line/60 p-3 space-y-1 text-xs">
                              {daysText && (
                                <p className="text-ink">
                                  <span className="text-ink-muted">Ngày học: </span>
                                  <span className="font-semibold">{daysText}</span>
                                </p>
                              )}
                              {shiftLines.map((line) => (
                                <p key={line} className="font-semibold text-teal">
                                  {line}
                                </p>
                              ))}
                              {selectedDetailClass.room && (
                                <p className="text-ink-secondary">
                                  <span className="text-ink-muted">Phòng học: </span>
                                  <span className="font-medium text-ink">{selectedDetailClass.room}</span>
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {selectedDetailClass.note && (
                      <div className="border-t border-line pt-3">
                        <span className="text-ink-muted block text-xs mb-1">Ghi chú phòng học / thiết bị:</span>
                        <div className="rounded-xl bg-surface-subtle p-3 text-xs text-ink-secondary">
                          {selectedDetailClass.note}
                        </div>
                      </div>
                    )}
                  </Card>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 7. MODAL THÊM / SỬA TIẾN ĐỘ BÀI HỌC (CREATE / EDIT LESSON PROGRESS) */}
      {isProgressModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
            onClick={() => !progressSubmitting && setIsProgressModalOpen(false)}
            aria-hidden="true"
          />

          <div className="relative w-full max-w-lg rounded-card-lg border border-line/60 bg-surface p-6 shadow-modal modal-panel z-10 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-ink">
                  {editingProgress ? (
                    <>
                      <EditIcon className="h-4 w-4 text-teal shrink-0" />
                      <span>Cập nhật tiến độ bài học</span>
                    </>
                  ) : (
                    <>
                      <CurriculumIcon className="h-4 w-4 text-teal shrink-0" />
                      <span>Ghi nhận tiến độ bài học mới</span>
                    </>
                  )}
                </h3>
                <p className="text-xs text-teal font-semibold mt-0.5">
                  Lớp: {selectedDetailClass?.className}
                </p>
              </div>
              <button
                type="button"
                disabled={progressSubmitting}
                onClick={() => setIsProgressModalOpen(false)}
                aria-label="Đóng hộp thoại"
                className="rounded-full p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            {progressFormError && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
                {progressFormError}
              </div>
            )}

            <form onSubmit={handleProgressSubmit} className="space-y-4 text-xs md:text-sm">
              {/* Ngày diễn ra buổi học */}
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">
                  Ngày diễn ra buổi học <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={progressFormData.lessonDate}
                  onChange={(e) => setProgressFormData((prev) => ({ ...prev, lessonDate: e.target.value }))}
                  className="w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                />
              </div>

              {/* Buổi học trong lịch */}
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">
                  Buổi học trong lịch <span className="text-ink-muted font-normal">(Khuyên dùng)</span>
                </label>
                <CustomSelect
                  value={progressFormData.scheduleId}
                  onChange={(v) => setProgressFormData((prev) => ({ ...prev, scheduleId: v }))}
                  options={[
                    { value: '', label: '-- Chọn buổi học tương ứng (Nếu có) --' },
                    ...classSchedules.map((s) => ({
                      value: s.id,
                      label: `Buổi ngày ${formatDate(s.studyDate)} (${s.startTime?.slice(0, 5)} - ${s.endTime?.slice(0, 5)})`,
                    })),
                  ]}
                />
                <p className="flex items-start gap-1.5 text-[11px] text-ink-muted mt-1">
                  <InfoCircleIcon className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>Chọn buổi học tương ứng để hệ thống đồng bộ với lịch học và bảng điểm danh.</span>
                </p>
              </div>

              {/* Tiêu đề tóm tắt */}
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">
                  Tiêu đề tóm tắt buổi dạy <span className="text-ink-muted font-normal">(Tùy chọn)</span>
                </label>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="VD: Luyện viết nhóm nét khuyết trên & dưới; Ôn tập bảng cộng trừ..."
                  value={progressFormData.title}
                  onChange={(e) => setProgressFormData((prev) => ({ ...prev, title: e.target.value }))}
                  className="w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                />
              </div>

              {/* Nội dung bài dạy & Tình hình học tập */}
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">
                  Nội dung bài dạy &amp; Tình hình học tập <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={5}
                  required
                  placeholder="- Nội dung đã dạy: ...&#10;- Đánh giá tiếp thu của học sinh trong lớp: ...&#10;- Bài tập / Nhiệm vụ dặn dò về nhà: ..."
                  value={progressFormData.content}
                  onChange={(e) => setProgressFormData((prev) => ({ ...prev, content: e.target.value }))}
                  className="w-full rounded-2xl border border-line bg-surface p-3 text-sm text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                />
                <p className="text-[11px] text-ink-muted mt-1">
                  Hỗ trợ xuống dòng và các gạch đầu dòng để nội dung dễ đọc cho ban quản lý và phụ huynh.
                </p>
              </div>

              {/* Buttons */}
              <div className="mt-6 flex justify-end gap-2.5 border-t border-line pt-4">
                <SecondaryButton
                  type="button"
                  disabled={progressSubmitting}
                  onClick={() => setIsProgressModalOpen(false)}
                  className="px-4 py-2 text-xs"
                >
                  Hủy bỏ
                </SecondaryButton>
                <PrimaryButton
                  type="submit"
                  disabled={progressSubmitting}
                  className="px-5 py-2 text-xs"
                >
                  {progressSubmitting ? (
                    'Đang lưu...'
                  ) : editingProgress ? (
                    'Lưu thay đổi'
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <CheckIcon className="h-3.5 w-3.5" />
                      <span>Lưu tiến độ</span>
                    </span>
                  )}
                </PrimaryButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 8. MODAL XÁC NHẬN DUYỆT / NGỪNG GHI DANH HỌC VIÊN */}
      {statusActionModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
            onClick={() => !statusActionModal.submitting && setStatusActionModal(null)}
            aria-hidden="true"
          />
          <div className="relative w-full max-w-md rounded-card-lg border border-line/60 bg-surface p-6 shadow-modal modal-panel z-10">
            <div className="flex items-start justify-between border-b border-line pb-3">
              <div>
                <h3 className="text-base font-bold text-ink">
                  {statusActionModal.targetStatus === 'Active'
                    ? 'Duyệt ghi danh học viên'
                    : 'Ngừng ghi danh học viên'}
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5">
                  {statusActionModal.sc.studentName} — Lớp {selectedDetailClass?.className}
                </p>
              </div>
              <button
                type="button"
                disabled={statusActionModal.submitting}
                onClick={() => setStatusActionModal(null)}
                aria-label="Đóng hộp thoại"
                className="rounded-full p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleEnrollmentStatusSubmit} className="mt-4 space-y-3 text-xs">
              {statusActionModal.error && (
                <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-rose-700">
                  <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{statusActionModal.error}</span>
                </div>
              )}

              <div className="rounded-2xl bg-surface-subtle border border-line px-3.5 py-2.5 text-ink-secondary">
                Trạng thái mới:{' '}
                <span
                  className={`font-bold ${statusActionModal.targetStatus === 'Active' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                >
                  {statusActionModal.targetStatus === 'Active' ? 'Đang học (Active)' : 'Ngừng học (Dropped)'}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-ink-secondary mb-1">
                  Ghi chú (tùy chọn)
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  placeholder={
                    statusActionModal.targetStatus === 'Active'
                      ? 'VD: Đã xác nhận xếp lớp, duyệt lại sau khi quay lại học...'
                      : 'VD: Phụ huynh xin nghỉ lớp, chuyển lớp khác...'
                  }
                  value={statusActionModal.note}
                  onChange={(e) =>
                    setStatusActionModal((prev) => ({ ...prev, note: e.target.value }))
                  }
                  className="w-full rounded-2xl border border-line bg-surface p-3 text-sm text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <SecondaryButton
                  type="button"
                  disabled={statusActionModal.submitting}
                  onClick={() => setStatusActionModal(null)}
                  className="px-4 py-2 text-xs"
                >
                  Hủy
                </SecondaryButton>
                <button
                  type="submit"
                  disabled={statusActionModal.submitting}
                  className={`px-4 py-2 rounded-full font-semibold text-white active:scale-[0.97] transition-transform duration-150 disabled:opacity-50 cursor-pointer ${statusActionModal.targetStatus === 'Active'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                >
                  {statusActionModal.submitting
                    ? 'Đang xử lý...'
                    : statusActionModal.targetStatus === 'Active'
                      ? 'Xác nhận duyệt'
                      : 'Xác nhận ngừng'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 9. MODAL XÁC NHẬN & BÁO LỖI CHẶN ĐÓNG LỚP HỌC (BLOCKING DEPENDENCIES MODAL) */}
      {closeClassModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
            onClick={() => !closeClassModal.submitting && setCloseClassModal(null)}
            aria-hidden="true"
          />
          <div className="relative max-w-md w-full bg-surface rounded-card-lg shadow-modal border border-line/60 modal-panel p-6 z-10">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${closeClassModal.errorMessage
                    ? 'bg-rose-100 text-rose-600'
                    : 'bg-amber-100 text-amber-700'
                  }`}
              >
                {closeClassModal.errorMessage ? (
                  <BanIcon className="h-5 w-5" />
                ) : (
                  <AlertTriangleIcon className="h-5 w-5" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-ink">
                  {closeClassModal.errorMessage
                    ? 'Không thể đóng / xóa lớp học này'
                    : 'Xác nhận đóng lớp học'}
                </h3>
                <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                  {closeClassModal.errorMessage ? (
                    <>
                      Lớp <strong className="text-ink">{closeClassModal.cls.className}</strong> hiện đang có các ràng buộc nghiệp vụ chưa hoàn tất:
                    </>
                  ) : (
                    <>
                      Bạn có chắc chắn muốn đóng lớp{' '}
                      <strong className="text-ink">&ldquo;{closeClassModal.cls.className}&rdquo;</strong>? Lớp học sẽ được chuyển trạng thái{' '}
                      <strong className="text-ink">Đã kết thúc (Finished)</strong> và đóng cổng đăng ký.
                    </>
                  )}
                </p>
              </div>
            </div>

            {closeClassModal.errorMessage && (
              <div className="mt-4 bg-rose-50/80 border border-rose-200 rounded-2xl p-4 space-y-2">
                {closeClassModal.reasons && closeClassModal.reasons.length > 0 ? (
                  <ul className="list-disc pl-5 space-y-1.5 text-xs text-rose-900 font-medium">
                    {closeClassModal.reasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-rose-900 font-medium leading-relaxed">
                    {closeClassModal.errorMessage}
                  </p>
                )}
                <p className="text-[11px] text-rose-700 pt-1 border-t border-rose-200/70">
                  Vui lòng xử lý hoàn tất các mục trên trước khi thực hiện đóng lớp.
                </p>
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-line pt-4">
              {closeClassModal.errorMessage ? (
                <PrimaryButton
                  type="button"
                  onClick={() => setCloseClassModal(null)}
                  className="px-4 py-2 text-xs w-full sm:w-auto"
                >
                  Đã hiểu
                </PrimaryButton>
              ) : (
                <>
                  <SecondaryButton
                    type="button"
                    disabled={closeClassModal.submitting}
                    onClick={() => setCloseClassModal(null)}
                    className="px-4 py-2 text-xs"
                  >
                    Hủy bỏ
                  </SecondaryButton>
                  <button
                    type="button"
                    disabled={closeClassModal.submitting}
                    onClick={handleConfirmCloseClass}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 active:scale-[0.98] transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out disabled:opacity-60 cursor-pointer"
                  >
                    {closeClassModal.submitting ? 'Đang kiểm tra & đóng lớp...' : 'Xác nhận đóng lớp'}
                  </button>
                </>
              )}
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
