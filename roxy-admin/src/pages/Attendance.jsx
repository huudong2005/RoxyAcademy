import { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import ConfirmModal from '../components/ConfirmModal';
import { getStoredUser } from '../utils/authStorage';
import { formatDateTime } from '../utils/formatters';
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
  CheckIcon,
  CloseIcon,
  DoorIcon,
  InfoCircleIcon,
  MailIcon,
  SchoolIcon,
  TeacherAttendanceIcon,
  TimeclockIcon,
} from '../components/RoxyIcons';

const ABSENT_STATUSES = ['ExcusedAbsent', 'UnexcusedAbsent'];

function isAbsentStatus(status) {
  return ABSENT_STATUSES.includes(status);
}

function getTodayVN() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

function StarRatingInput({
  value,
  onChange,
  disabled = false,
  readOnly = false,
  size = 'h-5 w-5',
}) {
  const current = Number(value) || 0;

  if (readOnly) {
    return (
      <div
        className={`inline-flex items-center gap-0.5 ${disabled ? 'opacity-40' : ''}`}
        role="img"
        aria-label={
          disabled
            ? 'Học viên vắng, không chấm sao'
            : current > 0
              ? `Đánh giá ${current} trên 5 sao`
              : 'Chưa chấm sao'
        }
        title={
          disabled
            ? 'Học viên vắng'
            : current > 0
              ? `${current}/5 sao`
              : 'Chưa chấm sao'
        }
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const active = star <= current;
          return (
            <span key={star} className="p-0.5 inline-flex">
              <svg
                className={`${size} ${active ? 'text-gold' : 'text-slate-300'}`}
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
              </svg>
            </span>
          );
        })}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-0.5" role="group" aria-label="Đánh giá sao buổi học">
      {[1, 2, 3, 4, 5].map((star) => {
        const active = star <= current;
        return (
          <button
            key={star}
            type="button"
            disabled={disabled}
            onClick={() => onChange(current === star ? null : star)}
            title={
              disabled
                ? 'Không thể chấm sao khi học viên vắng'
                : current === star
                  ? `Bỏ chọn ${star} sao`
                  : `Chấm ${star} sao`
            }
            aria-label={current === star ? `Bỏ chọn ${star} sao` : `Chấm ${star} sao`}
            aria-pressed={active}
            className={`p-0.5 rounded transition-transform duration-150 ${
              disabled
                ? 'opacity-40 cursor-not-allowed'
                : 'cursor-pointer hover:scale-110 active:scale-95'
            }`}
          >
            <svg
              className={`${size} ${active ? 'text-gold' : 'text-slate-300'}`}
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
            </svg>
          </button>
        );
      })}
    </div>
  );
}

export default function Attendance() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Thông tin user đăng nhập
  const [currentUser] = useState(() => getStoredUser());

  const isSuperAdmin = currentUser.role === 'SuperAdmin';
  const isBranchManager = currentUser.role === 'BranchManager';
  const isManager = isSuperAdmin || isBranchManager;
  const isTeacher = currentUser.role === 'Teacher';

  // Ngày hôm nay theo giờ Việt Nam (Asia/Ho_Chi_Minh, YYYY-MM-DD)
  const todayVN = useMemo(() => getTodayVN(), []);

  // Ngày đang chọn (mặc định hôm nay theo giờ VN)
  const [selectedDate, setSelectedDate] = useState(todayVN);

  // Buổi học trong ngày
  const [daySchedules, setDaySchedules] = useState([]);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [scheduleError, setScheduleError] = useState('');

  // Buổi học đang chọn
  const [selectedScheduleId, setSelectedScheduleId] = useState('');
  const [selectedSchedule, setSelectedSchedule] = useState(null);

  // Danh sách học viên điểm danh
  const [records, setRecords] = useState([]);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [attendanceError, setAttendanceError] = useState('');
  const [reloadAttendanceKey, setReloadAttendanceKey] = useState(0);

  // Trạng thái lưu
  const [saving, setSaving] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState('');
  const [saveErrorMessage, setSaveErrorMessage] = useState('');

  // 1. Khởi tạo: Nếu có ?scheduleId trên URL, lấy chi tiết buổi học để nhảy đúng ngày
  const urlScheduleId = searchParams.get('scheduleId');

  useEffect(() => {
    let ignore = false;
    if (urlScheduleId) {
      const fetchScheduleDetail = async () => {
        try {
          const res = await axiosClient.get(`/Schedules/${urlScheduleId}`);
          if (!ignore && res.data) {
            const studyDateStr = res.data.studyDate?.split('T')[0];
            if (studyDateStr) {
              setSelectedDate(studyDateStr);
            }
            setSelectedScheduleId(String(res.data.id));
            setSelectedSchedule(res.data);
          }
        } catch (err) {
          console.warn('Không tải được chi tiết buổi học từ URL scheduleId:', err);
        }
      };
      fetchScheduleDetail();
    }
    return () => {
      ignore = true;
    };
  }, [urlScheduleId]);

  // 2. Tải danh sách buổi học trong ngày selectedDate
  useEffect(() => {
    let ignore = false;

    const loadDaySchedules = async () => {
      setLoadingSchedules(true);
      setScheduleError('');
      try {
        const res = await axiosClient.get('/Schedules', {
          params: {
            fromDate: selectedDate,
            toDate: selectedDate,
          },
        });
        if (!ignore) {
          const items = res.data || [];
          setDaySchedules(items);

          if (items.length > 0) {
            // Nếu có selectedScheduleId và nằm trong danh sách ngày này thì giữ
            const found = items.find((s) => String(s.id) === String(selectedScheduleId));
            if (found) {
              setSelectedSchedule(found);
            } else {
              // Tự động chọn buổi học đầu tiên
              setSelectedScheduleId(String(items[0].id));
              setSelectedSchedule(items[0]);
              setSearchParams({ scheduleId: String(items[0].id) });
            }
          } else {
            setSelectedScheduleId('');
            setSelectedSchedule(null);
            setRecords([]);
          }
        }
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi khi tải buổi học trong ngày:', err);
          setScheduleError('Không thể tải danh sách buổi học trong ngày này.');
        }
      } finally {
        if (!ignore) {
          setLoadingSchedules(false);
        }
      }
    };

    loadDaySchedules();

    return () => {
      ignore = true;
    };
  }, [selectedDate, selectedScheduleId, setSearchParams]);

  // Khi người dùng đổi buổi học từ dropdown
  const handleSelectSchedule = (sId) => {
    setSelectedScheduleId(sId);
    setSaveSuccessMessage('');
    setSaveErrorMessage('');

    if (sId) {
      setSearchParams({ scheduleId: sId });
      const found = daySchedules.find((s) => String(s.id) === String(sId));
      setSelectedSchedule(found || null);
    } else {
      setSelectedSchedule(null);
      setRecords([]);
      setSearchParams({});
    }
  };

  // 3. Tải danh sách điểm danh & đánh giá sao của buổi học selectedScheduleId
  const canLoadSessionEvaluations = isSuperAdmin || isBranchManager || isTeacher;

  useEffect(() => {
    let ignore = false;

    const loadAttendance = async () => {
      if (!selectedScheduleId) {
        setRecords([]);
        return;
      }
      setLoadingAttendance(true);
      setAttendanceError('');
      try {
        const requests = [
          axiosClient.get('/Attendances', {
            params: { scheduleId: selectedScheduleId },
          }),
        ];
        if (canLoadSessionEvaluations) {
          requests.push(
            axiosClient.get(`/session-evaluations/schedule/${selectedScheduleId}`)
          );
        }

        const [attResult, evalResult] = await Promise.allSettled(requests);

        if (ignore) return;

        if (attResult.status === 'rejected') {
          throw attResult.reason;
        }

        const data = attResult.value?.data || [];
        const evalMap = new Map();
        if (evalResult?.status === 'fulfilled' && Array.isArray(evalResult.value?.data)) {
          evalResult.value.data.forEach((ev) => {
            evalMap.set(Number(ev.studentId), ev);
          });
        }

        setRecords(
          data.map((item) => {
            const ev = evalMap.get(Number(item.studentId));
            const status = item.status || null;
            const stars = !isAbsentStatus(status) && ev?.stars != null ? Number(ev.stars) : null;
            const evalComment = !isAbsentStatus(status) ? (ev?.comment || '') : '';
            return {
              ...item,
              status,
              note: item.note || '',
              stars,
              evalComment,
              initialStars: ev?.stars != null ? Number(ev.stars) : null,
              initialEvalComment: ev?.comment || '',
            };
          })
        );
      } catch (err) {
        if (!ignore) {
          console.error('Lỗi tải danh sách điểm danh:', err);
          if (err.response?.status === 403) {
            setAttendanceError('Bạn không có quyền xem điểm danh của buổi học này.');
          } else {
            setAttendanceError('Không thể nạp danh sách học viên điểm danh.');
          }
          setRecords([]);
        }
      } finally {
        if (!ignore) {
          setLoadingAttendance(false);
        }
      }
    };

    loadAttendance();

    return () => {
      ignore = true;
    };
  }, [selectedScheduleId, reloadAttendanceKey, canLoadSessionEvaluations]);

  // 4. Kiểm tra buổi tương lai & phân quyền sửa điểm danh (RBAC)
  // Buổi học tương lai (studyDate > todayVN): chỉ xem (read-only) với mọi vai trò
  // SuperAdmin / BranchManager: chỉ xem (read-only)
  // Teacher: đúng buổi học mà mình dạy chính hoặc dạy thay (buổi hôm nay / đã qua)
  const selectedStudyDate = selectedSchedule?.studyDate?.split('T')[0] || '';
  const isFutureSchedule = Boolean(selectedStudyDate && selectedStudyDate > todayVN);

  const canEditAttendance = useMemo(() => {
    if (!selectedSchedule || isFutureSchedule) return false;
    if (isTeacher) {
      return (
        Number(currentUser.id) === Number(selectedSchedule.mainTeacherId) ||
        (selectedSchedule.substituteTeacherId &&
          Number(currentUser.id) === Number(selectedSchedule.substituteTeacherId))
      );
    }
    return false;
  }, [selectedSchedule, isFutureSchedule, isTeacher, currentUser]);

  // 5. Thống kê theo thời gian thực (Metric Pills)
  const metrics = useMemo(() => {
    const total = records.length;
    let present = 0;
    let late = 0;
    let excused = 0;
    let unexcused = 0;
    let unmarked = 0;

    records.forEach((r) => {
      if (r.status === 'Present') present++;
      else if (r.status === 'Late') late++;
      else if (r.status === 'ExcusedAbsent') excused++;
      else if (r.status === 'UnexcusedAbsent') unexcused++;
      else unmarked++;
    });

    return { total, present, late, excused, unexcused, unmarked };
  }, [records]);

  // Thông tin audit trail (lần điểm danh gần nhất)
  const auditInfo = useMemo(() => {
    const markedItem = records.find((r) => r.markedByName && r.markedAt);
    if (!markedItem) return null;
    return {
      name: markedItem.markedByName,
      time: markedItem.markedAt,
    };
  }, [records]);

  // Chuyển trạng thái 1 chạm cho 1 học viên
  const handleSetStatus = (studentId, statusValue) => {
    if (!canEditAttendance) return;
    const absent = isAbsentStatus(statusValue);
    setRecords((prev) =>
      prev.map((r) =>
        r.studentId === studentId
          ? {
              ...r,
              status: statusValue,
              ...(absent ? { stars: null, evalComment: '' } : {}),
            }
          : r
      )
    );
  };

  // Cập nhật ghi chú ngắn điểm danh
  const handleNoteChange = (studentId, noteValue) => {
    if (!canEditAttendance) return;
    setRecords((prev) =>
      prev.map((r) => (r.studentId === studentId ? { ...r, note: noteValue } : r))
    );
  };

  // Chấm sao buổi học cho 1 học viên
  const handleSetStars = (studentId, nextStars) => {
    if (!canEditAttendance) return;
    setRecords((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId || isAbsentStatus(r.status)) return r;
        return {
          ...r,
          stars: nextStars,
        };
      })
    );
  };

  // Cập nhật nhận xét đánh giá buổi học
  const handleEvalCommentChange = (studentId, nextComment) => {
    if (!canEditAttendance) return;
    setRecords((prev) =>
      prev.map((r) => {
        if (r.studentId !== studentId || isAbsentStatus(r.status)) return r;
        return {
          ...r,
          evalComment: nextComment,
        };
      })
    );
  };

  // Nút "Đánh dấu tất cả Có mặt"
  const handleMarkAllPresent = () => {
    if (!canEditAttendance) return;
    setRecords((prev) =>
      prev.map((r) => ({
        ...r,
        status: 'Present',
      }))
    );
  };

  const [confirmModal, setConfirmModal] = useState(null);

  // Lưu điểm danh hàng loạt (POST /api/Attendances/bulk)
  const handleSaveAttendance = () => {
    if (!canEditAttendance || !selectedScheduleId) return;

    setSaveSuccessMessage('');
    setSaveErrorMessage('');

    // Kiểm tra xem có bao nhiêu học viên chưa chọn trạng thái
    if (metrics.unmarked > 0) {
      setConfirmModal({
        mode: 'confirm',
        title: 'Xác nhận lưu điểm danh',
        message: `Còn ${metrics.unmarked} học viên chưa được chọn trạng thái. Bạn có muốn lưu những học viên đã chọn không?`,
        onConfirm: executeSaveAttendance,
      });
      return;
    }

    executeSaveAttendance();
  };

  const executeSaveAttendance = async () => {
    if (!canEditAttendance || !selectedScheduleId) return;

    const payloadRecords = records
      .filter((r) => r.status)
      .map((r) => ({
        studentId: r.studentId,
        status: r.status,
        note: r.note?.trim() || null,
      }));

    if (payloadRecords.length === 0) {
      setSaveErrorMessage('Chưa có học viên nào được đánh dấu trạng thái điểm danh.');
      return;
    }

    setSaving(true);
    setSaveSuccessMessage('');
    setSaveErrorMessage('');

    // Bước 1: Lưu điểm danh trước
    try {
      await axiosClient.post('/Attendances/bulk', {
        scheduleId: Number(selectedScheduleId),
        records: payloadRecords,
      });

      // Cập nhật trạng thái buổi học hiện tại sang Completed
      setSelectedSchedule((prev) => (prev ? { ...prev, status: 'Completed' } : prev));
      setDaySchedules((prev) =>
        prev.map((s) =>
          String(s.id) === String(selectedScheduleId) ? { ...s, status: 'Completed' } : s
        )
      );
    } catch (err) {
      console.error('Lỗi khi lưu điểm danh:', err);
      const msg =
        err.response?.data?.message ||
        err.response?.data ||
        'Không thể lưu điểm danh. Vui lòng thử lại.';
      setSaveErrorMessage(typeof msg === 'string' ? msg : JSON.stringify(msg));
      setSaving(false);
      return;
    }

    // Bước 2: Lưu đánh giá sao cho các học viên có chấm sao hoặc thay đổi/xóa sao
    const evalItems = records
      .filter((r) => {
        const absent = isAbsentStatus(r.status);
        const targetStars = absent ? null : (r.stars ?? null);
        const hadStars = r.initialStars != null;
        return targetStars != null || hadStars;
      })
      .map((r) => {
        const absent = isAbsentStatus(r.status);
        const targetStars = absent ? null : (r.stars ?? null);
        return {
          studentId: r.studentId,
          stars: targetStars,
          comment: targetStars != null ? (r.evalComment?.trim() || null) : null,
        };
      });

    if (evalItems.length === 0) {
      setSaveSuccessMessage('Đã lưu điểm danh thành công!');
      setReloadAttendanceKey((k) => k + 1);
      setSaving(false);
      setTimeout(() => setSaveSuccessMessage(''), 4000);
      return;
    }

    try {
      await axiosClient.post('/session-evaluations/bulk', {
        scheduleId: Number(selectedScheduleId),
        items: evalItems,
      });

      setSaveSuccessMessage('Đã lưu điểm danh và đánh giá sao buổi học thành công!');
      setReloadAttendanceKey((k) => k + 1);
      setTimeout(() => setSaveSuccessMessage(''), 4000);
    } catch (evalErr) {
      console.error('Lỗi khi lưu đánh giá sao buổi học:', evalErr);
      const rawMsg =
        evalErr.response?.data?.message ||
        evalErr.response?.data ||
        'Không thể lưu đánh giá sao. Vui lòng thử lại.';
      const msgText = typeof rawMsg === 'string' ? rawMsg : JSON.stringify(rawMsg);
      setSaveErrorMessage(
        `Điểm danh đã được lưu thành công, nhưng phần đánh giá sao bị lỗi: ${msgText}`
      );
    } finally {
      setSaving(false);
    }
  };

  // Format giờ
  const formatTime = (timeStr) => {
    if (!timeStr) return '';
    return timeStr.slice(0, 5);
  };

  // Format ngày sinh & tính tuổi
  const formatDobAndAge = (dobStr) => {
    if (!dobStr) return '';
    const parts = dobStr.split('T')[0].split('-');
    const birthYear = Number(parts[0]);
    const age = new Date().getFullYear() - birthYear;
    return `${parts[2]}/${parts[1]}/${parts[0]} (${age > 0 ? `${age} tuổi` : ''})`;
  };

  // Avatar chữ cái
  const getAvatarLetter = (name) => {
    if (!name) return '?';
    const parts = name.trim().split(/\s+/);
    return parts[parts.length - 1].charAt(0).toUpperCase();
  };

  return (
    <div className={`space-y-4 max-w-full ${canEditAttendance ? 'pb-20 md:pb-6' : 'pb-6'}`}>
      {/* HEADER TRANG */}
      <PageHeader
        eyebrow="Điểm danh hằng ngày"
        title={isManager ? 'DS điểm danh học sinh' : 'Điểm danh học sinh'}
        description="Ghi nhận hiện diện, đi trễ, nghỉ phép của học viên theo từng buổi học"
        actions={
          <SecondaryButton type="button" onClick={() => navigate('/schedules')}>
            ← Quay lại Lịch học
          </SecondaryButton>
        }
      />

      {/* THANH LỰA CHỌN BUỔI HỌC & THỐNG KÊ (ATTENDANCE SELECTOR BAR) */}
      <Card className="p-4 space-y-3.5">
        {/* Bộ chọn Ngày + Buổi học */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {/* 1. Chọn ngày học (md: 5 cột) */}
          <div className="md:col-span-5 space-y-1">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Ngày học:
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full min-w-[165px] h-10 rounded-full border border-line bg-surface px-3.5 text-sm text-ink transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed"
              />
              <SecondaryButton
                type="button"
                onClick={() => setSelectedDate(todayVN)}
                className="!h-10 !px-4 !text-xs whitespace-nowrap shrink-0"
                title="Nhảy về ngày hôm nay"
              >
                Hôm nay
              </SecondaryButton>
            </div>
          </div>

          {/* 2. Chọn buổi học trong ngày (md: 7 cột) */}
          <div className="md:col-span-7 space-y-1">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Buổi học trong ngày:
            </label>
            <CustomSelect
              value={selectedScheduleId}
              onChange={handleSelectSchedule}
              disabled={loadingSchedules || daySchedules.length === 0}
              aria-label="Buổi học trong ngày"
              options={
                daySchedules.length === 0
                  ? [
                      {
                        value: '',
                        label: loadingSchedules
                          ? 'Đang tìm kiếm buổi học...'
                          : '-- Ngày này không có buổi học nào --',
                      },
                    ]
                  : daySchedules.map((s) => ({
                      value: String(s.id),
                      label: `${formatTime(s.startTime)} – ${formatTime(s.endTime)} • ${s.className} • ${
                        s.room || 'Chưa xếp phòng'
                      } • GV: ${s.mainTeacherName || 'Chưa phân công'} ${
                        s.status === 'Completed' ? '[Đã điểm danh]' : '[Chưa điểm danh]'
                      }`,
                    }))
              }
            />
          </div>
        </div>

        {/* Thông tin nhanh buổi học đang chọn */}
        {selectedSchedule && (
          <div className="pt-2.5 border-t border-line/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-ink-secondary">
              <span className="inline-flex items-center gap-1.5 font-semibold text-teal">
                <SchoolIcon className="h-4 w-4 shrink-0" />
                <span>{selectedSchedule.className}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <TimeclockIcon className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {formatTime(selectedSchedule.startTime)} –{' '}
                  {formatTime(selectedSchedule.endTime)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1">
                <DoorIcon className="h-3.5 w-3.5 shrink-0" />
                <span>{selectedSchedule.room || 'Chưa xếp phòng'}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <TeacherAttendanceIcon className="h-3.5 w-3.5 shrink-0" />
                <span>GV chính: {selectedSchedule.mainTeacherName || 'Chưa phân công'}</span>
              </span>
              {selectedSchedule.substituteTeacherName && (
                <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                  <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                  <span>Dạy thay: {selectedSchedule.substituteTeacherName}</span>
                </span>
              )}
            </div>

            <div>
              {selectedSchedule.status === 'Completed' ? (
                <Badge variant="emerald">● Đã hoàn thành</Badge>
              ) : selectedSchedule.status === 'Cancelled' ? (
                <Badge variant="rose">● Đã hủy buổi</Badge>
              ) : (
                <Badge variant="blue">● Đã lên lịch</Badge>
              )}
            </div>
          </div>
        )}

        {/* DẢI CHỈ SỐ THỐNG KÊ NHANH (METRIC PILLS) */}
        {selectedSchedule && (
          <div className="pt-2.5 border-t border-line/60 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-ink-secondary mr-1">
              Sĩ số: {metrics.total} học viên
            </span>

            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckIcon className="h-3.5 w-3.5 shrink-0" />
              <span>Có mặt:</span>
              <span>{metrics.present}</span>
            </span>

            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              <TimeclockIcon className="h-3.5 w-3.5 shrink-0" />
              <span>Đi trễ:</span>
              <span>{metrics.late}</span>
            </span>

            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              <MailIcon className="h-3.5 w-3.5 shrink-0" />
              <span>Nghỉ phép:</span>
              <span>{metrics.excused}</span>
            </span>

            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
              <CloseIcon className="h-3.5 w-3.5 shrink-0" />
              <span>K.phép:</span>
              <span>{metrics.unexcused}</span>
            </span>

            {metrics.unmarked > 0 && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-surface-subtle text-ink-secondary border border-line">
                <span>Chưa chấm:</span>
                <span>{metrics.unmarked}</span>
              </span>
            )}
          </div>
        )}
      </Card>

      {/* BANNER THÔNG BÁO QUYỀN READ-ONLY */}
      {isFutureSchedule ? (
        <div className="rounded-card border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs md:text-sm text-amber-800 flex items-center gap-2">
          <InfoCircleIcon className="h-4 w-4 shrink-0" />
          <span>
            <strong>Chế độ chỉ xem:</strong> Buổi học chưa diễn ra. Chỉ có thể điểm danh và
            chấm sao từ ngày học trở đi.
          </span>
        </div>
      ) : isManager ? (
        <div className="rounded-card border border-line bg-mint-canvas/70 px-3.5 py-2.5 text-xs text-teal flex items-center gap-2">
          <InfoCircleIcon className="h-4 w-4 shrink-0" />
          <span>Quản lý chỉ xem, giáo viên phụ trách buổi học thực hiện điểm danh.</span>
        </div>
      ) : (
        selectedSchedule &&
        !canEditAttendance && (
          <div className="rounded-card border border-line bg-mint-canvas/70 p-3.5 text-xs md:text-sm text-teal flex items-center gap-2">
            <InfoCircleIcon className="h-4 w-4 shrink-0" />
            <span>
              <strong>Chế độ chỉ xem:</strong> Bạn không có quyền chỉnh sửa điểm danh của buổi
              học này (chỉ giáo viên phụ trách buổi học mới có quyền chấm).
            </span>
          </div>
        )
      )}

      {/* THÔNG BÁO LỖI HOẶC THÀNH CÔNG */}
      {saveSuccessMessage && (
        <div className="rounded-card border border-emerald-300 bg-emerald-50 p-3.5 text-xs md:text-sm text-emerald-800 font-semibold flex items-center gap-2 shadow-xs">
          <CheckIcon className="h-4 w-4 shrink-0" />
          <span>{saveSuccessMessage}</span>
        </div>
      )}

      {saveErrorMessage && (
        <div className="rounded-card border border-rose-200 bg-rose-50 p-3.5 text-xs md:text-sm text-rose-700 font-medium">
          {saveErrorMessage}
        </div>
      )}

      {scheduleError && (
        <div className="rounded-card border border-amber-200 bg-amber-50 p-3.5 text-xs md:text-sm text-amber-800">
          {scheduleError}
        </div>
      )}

      {attendanceError && (
        <div className="rounded-card border border-rose-200 bg-rose-50 p-3.5 text-xs md:text-sm text-rose-700">
          {attendanceError}
        </div>
      )}

      {/* THANH HÀNH ĐỘNG TRÊN DESKTOP: ĐÁNH DẤU TẤT CẢ CÓ MẶT + LƯU ĐIỂM DANH */}
      {canEditAttendance && selectedSchedule && records.length > 0 && (
        <Card className="hidden md:flex items-center justify-between gap-3 p-3.5">
          <button
            type="button"
            onClick={handleMarkAllPresent}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-300 hover:bg-emerald-100 font-medium text-xs md:text-sm rounded-full active:scale-[0.98] transition-transform duration-150 ease-out cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            <span>Đánh dấu tất cả Có mặt</span>
          </button>

          <PrimaryButton
            type="button"
            disabled={saving}
            onClick={handleSaveAttendance}
          >
            {saving ? (
              <>
                <span className="w-4 h-4 border-2 border-teal border-t-transparent rounded-full animate-spin" />
                <span>Đang lưu điểm danh...</span>
              </>
            ) : (
              <span>Lưu điểm danh</span>
            )}
          </PrimaryButton>
        </Card>
      )}

      {/* NỘI DUNG DANH SÁCH ĐIỂM DANH */}
      {loadingAttendance ? (
        <Card className="p-12 text-center text-ink-secondary flex flex-col items-center justify-center gap-3">
          <div className="w-8 h-8 border-3 border-teal border-t-transparent rounded-full animate-spin" />
          <p className="text-xs md:text-sm">Đang tải danh sách học viên...</p>
        </Card>
      ) : !selectedSchedule ? (
        <Card className="p-12 text-center text-ink-muted space-y-1">
          <p className="text-sm font-medium text-ink">Chưa có buổi học nào được chọn</p>
          <p className="text-xs text-ink-secondary">
            {isManager
              ? 'Vui lòng chọn ngày và một buổi học ở thanh trên để xem điểm danh.'
              : 'Vui lòng chọn ngày và một buổi học ở thanh trên để thực hiện điểm danh.'}
          </p>
        </Card>
      ) : records.length === 0 ? (
        <Card className="p-12 text-center text-ink-muted space-y-2">
          <p className="text-sm font-semibold text-ink">
            Không có học viên nào trong lớp này
          </p>
          <p className="text-xs text-ink-secondary">
            Lớp học chưa có học viên nào đang theo học với trạng thái hoạt động (Active).
          </p>
        </Card>
      ) : (
        <>
          {/* 1. GIAO DIỆN BẢNG TRÊN DESKTOP (md: >= 768px) */}
          <Card className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs md:text-sm">
                <thead className="border-b border-line bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="py-3 px-3 w-12 text-center">STT</th>
                    <th className="py-3 px-3 min-w-[180px]">Học viên</th>
                    <th className="py-3 px-3 text-center min-w-[320px]">
                      {canEditAttendance ? 'Trạng thái điểm danh (1 chạm)' : 'Trạng thái điểm danh'}
                    </th>
                    <th className="py-3 px-3 min-w-[230px]">Đánh giá sao &amp; Nhận xét</th>
                    <th className="py-3 px-3 min-w-[170px]">Ghi chú điểm danh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {records.map((student, idx) => (
                    <tr key={student.studentId} className="hover:bg-mint-canvas/60 transition-colors">
                      {/* STT */}
                      <td className="py-3 px-3 text-center text-ink-muted font-mono text-xs">
                        {String(idx + 1).padStart(2, '0')}
                      </td>

                      {/* Thông tin học viên */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-gold-soft text-teal border border-gold/30 font-bold flex items-center justify-center text-xs shadow-xs">
                            {getAvatarLetter(student.studentName)}
                          </div>
                          <div>
                            <p className="font-semibold text-ink leading-tight">
                              {student.studentName}
                            </p>
                            <p className="text-[11px] text-ink-muted mt-0.5">
                              <span className="font-mono text-ink-secondary">
                                #STU-{student.studentId}
                              </span>
                              {student.dob && <span> • {formatDobAndAge(student.dob)}</span>}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Segmented Control 4 nút 1 chạm */}
                      <td className="py-3 px-4">
                        {canEditAttendance ? (
                          <div className="inline-flex p-1 bg-surface-subtle rounded-full border border-line gap-1 w-full justify-center">
                            {/* Nút 1: Có mặt */}
                            <button
                              type="button"
                              onClick={() => handleSetStatus(student.studentId, 'Present')}
                              className={`px-3 py-1.5 text-xs rounded-full transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-95 cursor-pointer ${
                                student.status === 'Present'
                                  ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                                  : 'text-ink-secondary hover:text-ink hover:bg-surface'
                              } inline-flex items-center gap-1`}
                            >
                              <CheckIcon className="h-3.5 w-3.5" />
                              <span>Có mặt</span>
                            </button>

                            {/* Nút 2: Đi trễ */}
                            <button
                              type="button"
                              onClick={() => handleSetStatus(student.studentId, 'Late')}
                              className={`px-3 py-1.5 text-xs rounded-full transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-95 cursor-pointer inline-flex items-center gap-1 ${
                                student.status === 'Late'
                                  ? 'bg-amber-500 text-white font-semibold shadow-xs'
                                  : 'text-ink-secondary hover:text-ink hover:bg-surface'
                              }`}
                            >
                              <TimeclockIcon className="h-3.5 w-3.5" />
                              <span>Đi trễ</span>
                            </button>

                            {/* Nút 3: Nghỉ có phép */}
                            <button
                              type="button"
                              onClick={() => handleSetStatus(student.studentId, 'ExcusedAbsent')}
                              className={`px-3 py-1.5 text-xs rounded-full transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-95 cursor-pointer inline-flex items-center gap-1 ${
                                student.status === 'ExcusedAbsent'
                                  ? 'bg-teal text-white font-semibold shadow-xs'
                                  : 'text-ink-secondary hover:text-ink hover:bg-surface'
                              }`}
                            >
                              <MailIcon className="h-3.5 w-3.5" />
                              <span>Có phép</span>
                            </button>

                            {/* Nút 4: Nghỉ không phép */}
                            <button
                              type="button"
                              onClick={() => handleSetStatus(student.studentId, 'UnexcusedAbsent')}
                              className={`px-3 py-1.5 text-xs rounded-full transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-95 cursor-pointer inline-flex items-center gap-1 ${
                                student.status === 'UnexcusedAbsent'
                                  ? 'bg-rose-600 text-white font-semibold shadow-xs'
                                  : 'text-ink-secondary hover:text-ink hover:bg-surface'
                              }`}
                            >
                              <CloseIcon className="h-3.5 w-3.5" />
                              <span>K.phép</span>
                            </button>
                          </div>
                        ) : (
                          /* Chế độ Read-Only: Badge tĩnh */
                          <div className="flex justify-center">
                            {student.status === 'Present' ? (
                              <Badge variant="emerald"><CheckIcon className="h-3 w-3" /> Có mặt</Badge>
                            ) : student.status === 'Late' ? (
                              <Badge variant="amber"><TimeclockIcon className="h-3 w-3" /> Đi trễ</Badge>
                            ) : student.status === 'ExcusedAbsent' ? (
                              <Badge variant="blue"><MailIcon className="h-3 w-3" /> Nghỉ có phép</Badge>
                            ) : student.status === 'UnexcusedAbsent' ? (
                              <Badge variant="rose"><CloseIcon className="h-3 w-3" /> Nghỉ không phép</Badge>
                            ) : (
                              <Badge variant="neutral">Chưa điểm danh</Badge>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Đánh giá sao & Nhận xét buổi học */}
                      <td className="py-3 px-3">
                        {(() => {
                          const absent = isAbsentStatus(student.status);
                          return (
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-1.5">
                                <StarRatingInput
                                  value={absent ? null : student.stars}
                                  onChange={(nextStars) =>
                                    handleSetStars(student.studentId, nextStars)
                                  }
                                  disabled={absent}
                                  readOnly={!canEditAttendance}
                                  size="h-5 w-5"
                                />
                                {!absent && student.stars && (
                                  <span className="text-[11px] font-bold text-teal tabular-nums">
                                    {student.stars}/5
                                  </span>
                                )}
                              </div>
                              {canEditAttendance ? (
                                <input
                                  type="text"
                                  maxLength={1000}
                                  disabled={absent}
                                  placeholder={
                                    absent
                                      ? 'Không chấm sao khi vắng'
                                      : 'Nhận xét buổi học (tùy chọn)...'
                                  }
                                  value={absent ? '' : student.evalComment || ''}
                                  onChange={(e) =>
                                    handleEvalCommentChange(student.studentId, e.target.value)
                                  }
                                  className="w-full h-8 px-3 text-xs bg-surface border border-line rounded-full focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed"
                                />
                              ) : (
                                student.evalComment && (
                                  <p className="text-xs text-ink-secondary line-clamp-2">
                                    {student.evalComment}
                                  </p>
                                )
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Ghi chú ngắn */}
                      <td className="py-3 px-3">
                        {canEditAttendance ? (
                          <input
                            type="text"
                            maxLength={300}
                            placeholder="Lý do vắng / ghi chú..."
                            value={student.note || ''}
                            onChange={(e) =>
                              handleNoteChange(student.studentId, e.target.value)
                            }
                            className="w-full h-9 px-3.5 text-xs bg-surface border border-line rounded-full focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                          />
                        ) : (
                          <span className="text-xs text-ink-muted italic">
                            {student.note || '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* 2. GIAO DIỆN MOBILE (< md: 375px - 414px) - THẺ HỌC VIÊN DỌC */}
          <div className="md:hidden space-y-3">
            {records.map((student, idx) => (
              <Card
                key={student.studentId}
                className="p-3.5 space-y-2.5 text-left"
              >
                {/* Header Thẻ: Avatar + Tên + Mã ID */}
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-gold-soft text-teal border border-gold/30 font-bold flex items-center justify-center text-sm shadow-xs shrink-0">
                    {getAvatarLetter(student.studentName)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-ink text-sm truncate">
                        {idx + 1}. {student.studentName}
                      </p>
                      <span className="font-mono text-[11px] text-ink-muted">
                        #STU-{student.studentId}
                      </span>
                    </div>
                    {student.dob && (
                      <p className="text-[11px] text-ink-secondary mt-0.5">
                        {formatDobAndAge(student.dob)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Cụm 4 nút Segmented Control trên Mobile (min-h-[44px] Apple HIG) */}
                {canEditAttendance ? (
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-subtle rounded-2xl border border-line">
                    <button
                      type="button"
                      onClick={() => handleSetStatus(student.studentId, 'Present')}
                      className={`min-h-[44px] px-2 text-xs font-medium rounded-full transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-95 flex items-center justify-center gap-1 ${
                        student.status === 'Present'
                          ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                          : 'bg-surface text-ink-secondary'
                      }`}
                    >
                      <CheckIcon className="h-3.5 w-3.5" />
                      <span>Có mặt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetStatus(student.studentId, 'Late')}
                      className={`min-h-[44px] px-2 text-xs font-medium rounded-full transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-95 flex items-center justify-center gap-1 ${
                        student.status === 'Late'
                          ? 'bg-amber-500 text-white font-semibold shadow-xs'
                          : 'bg-surface text-ink-secondary'
                      }`}
                    >
                      <TimeclockIcon className="h-3.5 w-3.5" />
                      <span>Đi trễ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetStatus(student.studentId, 'ExcusedAbsent')}
                      className={`min-h-[44px] px-2 text-xs font-medium rounded-full transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-95 flex items-center justify-center gap-1 ${
                        student.status === 'ExcusedAbsent'
                          ? 'bg-teal text-white font-semibold shadow-xs'
                          : 'bg-surface text-ink-secondary'
                      }`}
                    >
                      <MailIcon className="h-3.5 w-3.5" />
                      <span>Có phép</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetStatus(student.studentId, 'UnexcusedAbsent')}
                      className={`min-h-[44px] px-2 text-xs font-medium rounded-full transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-95 flex items-center justify-center gap-1 ${
                        student.status === 'UnexcusedAbsent'
                          ? 'bg-rose-600 text-white font-semibold shadow-xs'
                          : 'bg-surface text-ink-secondary'
                      }`}
                    >
                      <CloseIcon className="h-3.5 w-3.5" />
                      <span>K.phép</span>
                    </button>
                  </div>
                ) : (
                  <div className="py-1">
                    {student.status === 'Present' ? (
                      <Badge variant="emerald"><CheckIcon className="h-3 w-3" /> Có mặt</Badge>
                    ) : student.status === 'Late' ? (
                      <Badge variant="amber"><TimeclockIcon className="h-3 w-3" /> Đi trễ</Badge>
                    ) : student.status === 'ExcusedAbsent' ? (
                      <Badge variant="blue"><MailIcon className="h-3 w-3" /> Nghỉ có phép</Badge>
                    ) : student.status === 'UnexcusedAbsent' ? (
                      <Badge variant="rose"><CloseIcon className="h-3 w-3" /> Nghỉ không phép</Badge>
                    ) : (
                      <Badge variant="neutral">Chưa điểm danh</Badge>
                    )}
                  </div>
                )}

                {/* Đánh giá sao & Nhận xét buổi học trên Mobile */}
                {(() => {
                  const absent = isAbsentStatus(student.status);
                  return (
                    <div className="rounded-xl bg-surface-subtle/70 border border-line/70 p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-ink-secondary">
                          Đánh giá sao buổi học
                        </span>
                        <div className="flex items-center gap-1.5">
                          <StarRatingInput
                            value={absent ? null : student.stars}
                            onChange={(nextStars) =>
                              handleSetStars(student.studentId, nextStars)
                            }
                            disabled={absent}
                            readOnly={!canEditAttendance}
                            size="h-6 w-6"
                          />
                          {!absent && student.stars && (
                            <span className="text-xs font-bold text-teal tabular-nums">
                              {student.stars}/5
                            </span>
                          )}
                        </div>
                      </div>
                      {canEditAttendance ? (
                        <input
                          type="text"
                          maxLength={1000}
                          disabled={absent}
                          placeholder={
                            absent
                              ? 'Không chấm sao khi vắng'
                              : 'Nhận xét ngắn buổi học (tùy chọn)...'
                          }
                          value={absent ? '' : student.evalComment || ''}
                          onChange={(e) =>
                            handleEvalCommentChange(student.studentId, e.target.value)
                          }
                          className="w-full h-9 px-3.5 text-xs bg-surface border border-line rounded-full focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed"
                        />
                      ) : (
                        student.evalComment && (
                          <p className="text-xs text-ink-secondary">{student.evalComment}</p>
                        )
                      )}
                    </div>
                  );
                })()}

                {/* Ô ghi chú trên Mobile */}
                <div>
                  {canEditAttendance ? (
                    <input
                      type="text"
                      maxLength={300}
                      placeholder="Ghi chú: lý do vắng / biểu hiện..."
                      value={student.note || ''}
                      onChange={(e) =>
                        handleNoteChange(student.studentId, e.target.value)
                      }
                      className="w-full h-10 px-3.5 text-xs bg-surface border border-line rounded-full focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                    />
                  ) : (
                    <p className="text-xs text-ink-muted italic">
                      {student.note ? `Ghi chú: ${student.note}` : 'Không có ghi chú'}
                    </p>
                  )}
                </div>
              </Card>
            ))}
          </div>

          {/* DẤU VẾT KIỂM TOÁN (AUDIT TRAIL) */}
          {auditInfo && (
            <div className="pt-2 text-right text-[11px] text-ink-muted italic">
              Điểm danh lần cuối bởi:{' '}
              <span className="font-medium text-ink">{auditInfo.name}</span> lúc{' '}
              <span className="font-medium text-ink">
                {formatDateTime(auditInfo.time)}
              </span>
            </div>
          )}

          {/* THANH TÁC VỤ ĐÁY DÍNH TRÊN MOBILE (STICKY BOTTOM BAR - Apple HIG) */}
          {canEditAttendance && (
            <div className="md:hidden fixed bottom-0 left-0 right-0 p-3 bg-surface/95 backdrop-blur-md border-t border-line shadow-modal flex gap-2 z-20">
              <button
                type="button"
                onClick={handleMarkAllPresent}
                className="flex-1 min-h-[44px] px-3 bg-emerald-50 text-emerald-700 border border-emerald-300 font-semibold text-xs rounded-full active:scale-95 transition-[transform,background-color,border-color,color,box-shadow] duration-150 ease-out flex items-center justify-center gap-1.5 text-center"
              >
                <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                <span>Tất cả có mặt</span>
              </button>

              <PrimaryButton
                type="button"
                disabled={saving}
                onClick={handleSaveAttendance}
                className="flex-1 min-h-[44px] !px-3 !text-xs"
              >
                {saving ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 border-2 border-teal border-t-transparent rounded-full animate-spin" />
                    <span>Đang lưu...</span>
                  </span>
                ) : (
                  <span>Lưu điểm danh</span>
                )}
              </PrimaryButton>
            </div>
          )}
        </>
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
