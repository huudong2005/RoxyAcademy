import React, { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  createCourseRegistration,
  fetchBranches,
  fetchCourseById,
} from '@/api/academicApi';
import CourseCoverImage from '@/components/CourseCoverImage';
import {
  AlertTriangleOutlineIcon,
  CalendarOutlineIcon,
  ChevronLeftOutlineIcon,
  ClockOutlineIcon,
  RefreshOutlineIcon,
  WalletOutlineIcon,
} from '@/components/icons';
import { Card, PrimaryButton, SecondaryButton } from '@/components/ui';
import { useAuth } from '@/context/authContext';
import {
  formatCourseDuration,
  formatVnd,
  hasCourseFee,
  type BranchDto,
  type CourseDto,
  type StudentGender,
} from '@/types/academic';

const GRADE_OPTIONS = [
  'Mầm non',
  'Lớp 1',
  'Lớp 2',
  'Lớp 3',
  'Lớp 4',
  'Lớp 5',
  'Lớp 6',
  'Lớp 7',
  'Lớp 8',
  'Lớp 9',
  'Lớp 10',
  'Lớp 11',
  'Lớp 12',
] as const;

const OTHER_GRADE_VALUE = '__other__';

function getTodayVnYyyyMmDd(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatDobInput(raw: string, prev: string): string {
  const prevDigits = prev.replace(/\D/g, '').slice(0, 8);
  let digits = raw.replace(/\D/g, '').slice(0, 8);

  // Khi người dùng bấm xóa ngay trên dấu '/', xóa luôn chữ số đứng trước dấu '/' đó
  if (raw.length < prev.length && digits === prevDigits && digits.length > 0) {
    let diffIdx = 0;
    while (diffIdx < raw.length && raw[diffIdx] === prev[diffIdx]) {
      diffIdx++;
    }
    if (prev[diffIdx] === '/') {
      const digitsBefore = prev.slice(0, diffIdx).replace(/\D/g, '').length;
      if (digitsBefore > 0) {
        digits =
          digits.slice(0, digitsBefore - 1) + digits.slice(digitsBefore);
      }
    }
  }

  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
}

function isoToDdMmYyyy(isoDate: string): string {
  const parts = isoDate.trim().split('-');
  if (parts.length !== 3) return '';
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function validateAndConvertDob(input: string): {
  isoDate: string | null;
  error: string | null;
} {
  const trimmed = input.trim();
  if (!trimmed) {
    return { isoDate: null, error: null };
  }

  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!match) {
    return {
      isoDate: null,
      error:
        'Vui lòng nhập đầy đủ ngày sinh dạng dd/mm/yyyy (ví dụ: 05/09/2019).',
    };
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  if (year < 1990) {
    return {
      isoDate: null,
      error: 'Năm sinh phải từ 1990 trở về sau.',
    };
  }

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return {
      isoDate: null,
      error: 'Ngày sinh không hợp lệ (ngày hoặc tháng không tồn tại).',
    };
  }

  const utcCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    utcCheck.getUTCFullYear() !== year ||
    utcCheck.getUTCMonth() !== month - 1 ||
    utcCheck.getUTCDate() !== day
  ) {
    return {
      isoDate: null,
      error: 'Ngày sinh không có thật trong lịch.',
    };
  }

  const isoDate = `${String(year).padStart(4, '0')}-${String(month).padStart(
    2,
    '0'
  )}-${String(day).padStart(2, '0')}`;

  if (isoDate > getTodayVnYyyyMmDd()) {
    return {
      isoDate: null,
      error: 'Ngày sinh không được lớn hơn ngày hôm nay.',
    };
  }

  return { isoDate, error: null };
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

export default function CourseRegisterPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const stateCourse = (location.state as { course?: CourseDto } | null)?.course;
  const courseId = Number(id);

  const [course, setCourse] = useState<CourseDto | null>(
    stateCourse && stateCourse.id === courseId ? stateCourse : null
  );
  const [courseLoading, setCourseLoading] = useState(!course);
  const [courseError, setCourseError] = useState<string | null>(null);

  const [branches, setBranches] = useState<BranchDto[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(true);
  const [branchesError, setBranchesError] = useState<string | null>(null);

  // Form fields
  const [parentName, setParentName] = useState(user?.fullName || '');
  const [parentPhone, setParentPhone] = useState(user?.phoneNumber || '');
  const [studentName, setStudentName] = useState('');
  const [studentDobInput, setStudentDobInput] = useState('');
  const [dobTouched, setDobTouched] = useState(false);
  const [studentGender, setStudentGender] = useState<StudentGender | ''>('');
  const [selectedGrade, setSelectedGrade] = useState('');
  const [customGrade, setCustomGrade] = useState('');
  const [branchId, setBranchId] = useState<string>('');
  const [note, setNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Đồng bộ thông tin phụ huynh mặc định từ tài khoản đang đăng nhập (chỉ khi người dùng chưa nhập)
  useEffect(() => {
    if (user?.fullName) {
      setParentName((prev) => (prev ? prev : user.fullName));
    }
    if (user?.phoneNumber) {
      setParentPhone((prev) => (prev ? prev : user.phoneNumber));
    }
  }, [user]);

  const loadCourse = useCallback(async () => {
    if (!Number.isInteger(courseId) || courseId <= 0) {
      setCourseError('Mã khóa học không hợp lệ.');
      setCourseLoading(false);
      return;
    }

    setCourseLoading(true);
    setCourseError(null);
    try {
      const data = await fetchCourseById(courseId);
      setCourse(data);
    } catch (err: any) {
      setCourseError(
        extractApiErrorMessage(err, 'Không tải được thông tin khóa học.')
      );
    } finally {
      setCourseLoading(false);
    }
  }, [courseId]);

  const loadBranches = useCallback(async () => {
    setBranchesLoading(true);
    setBranchesError(null);
    try {
      const list = await fetchBranches();
      setBranches(list);
      if (list.length === 1) {
        setBranchId(String(list[0].id));
      }
    } catch (err: any) {
      setBranchesError(
        extractApiErrorMessage(err, 'Không tải được danh sách chi nhánh.')
      );
    } finally {
      setBranchesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCourse();
    loadBranches();
  }, [loadCourse, loadBranches]);

  const todayVn = getTodayVnYyyyMmDd();
  const dobCheck = validateAndConvertDob(studentDobInput);
  const showDobError =
    Boolean(dobCheck.error) &&
    (dobTouched || studentDobInput.trim().length === 10);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const trimmedParentName = parentName.trim();
    const trimmedParentPhone = parentPhone.trim();
    const trimmedStudentName = studentName.trim();
    const parsedBranchId = Number(branchId);
    const resolvedGrade =
      selectedGrade === OTHER_GRADE_VALUE
        ? customGrade.trim()
        : selectedGrade.trim();

    if (!trimmedParentName) {
      setSubmitError('Vui lòng nhập họ tên phụ huynh.');
      return;
    }
    if (trimmedParentName.length > 150) {
      setSubmitError('Họ tên phụ huynh không được vượt quá 150 ký tự.');
      return;
    }
    if (!trimmedParentPhone) {
      setSubmitError('Vui lòng nhập số điện thoại phụ huynh.');
      return;
    }
    if (trimmedParentPhone.length > 20) {
      setSubmitError('Số điện thoại không được vượt quá 20 ký tự.');
      return;
    }
    if (!trimmedStudentName) {
      setSubmitError('Vui lòng nhập họ tên học viên.');
      return;
    }
    if (trimmedStudentName.length > 150) {
      setSubmitError('Họ tên học viên không được vượt quá 150 ký tự.');
      return;
    }
    if (dobCheck.error) {
      setDobTouched(true);
      setSubmitError(dobCheck.error);
      return;
    }
    if (resolvedGrade.length > 50) {
      setSubmitError('Khối lớp không được vượt quá 50 ký tự.');
      return;
    }
    if (!Number.isInteger(courseId) || courseId <= 0) {
      setSubmitError('Khóa học không hợp lệ.');
      return;
    }
    if (!Number.isInteger(parsedBranchId) || parsedBranchId <= 0) {
      setSubmitError('Vui lòng chọn chi nhánh muốn học.');
      return;
    }
    if (note.trim().length > 1000) {
      setSubmitError('Ghi chú không được vượt quá 1000 ký tự.');
      return;
    }

    setSubmitting(true);
    try {
      await createCourseRegistration({
        parentName: trimmedParentName,
        parentPhone: trimmedParentPhone,
        studentName: trimmedStudentName,
        studentDob: dobCheck.isoDate,
        studentGender: studentGender || null,
        studentGrade: resolvedGrade ? resolvedGrade : null,
        courseId,
        branchId: parsedBranchId,
        note: note.trim() ? note.trim() : null,
      });

      const courseTitle = course?.courseName
        ? `khóa học "${course.courseName}"`
        : 'khóa học';
      navigate('/courses', {
        replace: true,
        state: {
          registrationSuccess: `Học viện Roxy Academy sẽ sớm liên hệ tư vấn cho quý phụ huynh về ${courseTitle}.`,
        },
      });
    } catch (err: any) {
      setSubmitError(
        extractApiErrorMessage(
          err,
          'Không thể gửi đăng ký khóa học. Vui lòng thử lại.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      <button
        type="button"
        onClick={() =>
          navigate(
            Number.isInteger(courseId) && courseId > 0
              ? `/courses/${courseId}`
              : '/courses',
            course ? { state: { course } } : undefined
          )
        }
        className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
      >
        <ChevronLeftOutlineIcon className="h-4 w-4" />
        <span>Quay lại chi tiết khóa học</span>
      </button>

      <div>
        <h2 className="text-lg font-bold text-ink">Đăng ký khóa học</h2>
        <p className="mt-0.5 text-xs text-ink-secondary">
          Điền thông tin học viên để trung tâm sắp xếp lớp và liên hệ tư vấn.
        </p>
      </div>

      {/* Tóm tắt khóa học đang đăng ký */}
      {courseLoading && !course ? (
        <Card className="p-4 animate-pulse space-y-2">
          <div className="h-4 w-2/3 rounded bg-surface-subtle" />
          <div className="h-3 w-1/2 rounded bg-surface-subtle" />
        </Card>
      ) : courseError && !course ? (
        <Card className="p-4">
          <div className="flex items-start gap-2.5 text-rose-700">
            <AlertTriangleOutlineIcon className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="flex-1">
              <p className="text-sm font-semibold">
                Không tải được thông tin khóa học
              </p>
              <p className="mt-0.5 text-xs text-ink-secondary">{courseError}</p>
              <SecondaryButton
                onClick={loadCourse}
                className="mt-3 min-h-[38px] px-4 py-1.5 text-xs"
              >
                <RefreshOutlineIcon className="h-3.5 w-3.5" />
                Thử lại
              </SecondaryButton>
            </div>
          </div>
        </Card>
      ) : course ? (
        <Card className="border-gold/40 bg-gold-soft/40 p-4">
          <div className="flex items-start gap-3">
            <CourseCoverImage
              imageUrl={course.imageUrl}
              courseName={course.courseName}
              variant="thumb"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Khóa học đang đăng ký
              </p>
              <h3 className="mt-0.5 text-sm font-bold text-ink">
                {course.courseName}
              </h3>
              {(formatCourseDuration(course.totalSessions, course.durationUnit) ||
                hasCourseFee(course.defaultFee)) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary">
                  {formatCourseDuration(
                    course.totalSessions,
                    course.durationUnit
                  ) && (
                    <span className="inline-flex items-center gap-1">
                      <ClockOutlineIcon className="h-3.5 w-3.5 text-teal" />
                      {formatCourseDuration(
                        course.totalSessions,
                        course.durationUnit
                      )}
                    </span>
                  )}
                  {hasCourseFee(course.defaultFee) && (
                    <span className="inline-flex items-center gap-1 font-semibold text-teal tabular-nums">
                      <WalletOutlineIcon className="h-3.5 w-3.5 text-gold-active" />
                      {formatVnd(course.defaultFee)}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </Card>
      ) : null}

      {/* Form đăng ký */}
      <Card className="p-4">
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Họ tên phụ huynh */}
          <div>
            <label
              htmlFor="reg-parent-name"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Họ tên phụ huynh <span className="text-rose-600">*</span>
            </label>
            <input
              id="reg-parent-name"
              type="text"
              maxLength={150}
              required
              value={parentName}
              onChange={(e) => {
                setParentName(e.target.value);
                setSubmitError(null);
              }}
              placeholder="Nhập họ tên phụ huynh"
              disabled={submitting}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            />
          </div>

          {/* Số điện thoại phụ huynh */}
          <div>
            <label
              htmlFor="reg-parent-phone"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Số điện thoại phụ huynh <span className="text-rose-600">*</span>
            </label>
            <input
              id="reg-parent-phone"
              type="tel"
              inputMode="tel"
              maxLength={20}
              required
              value={parentPhone}
              onChange={(e) => {
                setParentPhone(e.target.value);
                setSubmitError(null);
              }}
              placeholder="Ví dụ: 0901234567"
              disabled={submitting}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            />
          </div>

          {/* Họ tên học viên */}
          <div>
            <label
              htmlFor="reg-student-name"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Họ tên học viên <span className="text-rose-600">*</span>
            </label>
            <input
              id="reg-student-name"
              type="text"
              maxLength={150}
              required
              value={studentName}
              onChange={(e) => {
                setStudentName(e.target.value);
                setSubmitError(null);
              }}
              placeholder="Nhập họ tên bé"
              disabled={submitting}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            />
          </div>

          {/* Ngày sinh học viên */}
          <div>
            <label
              htmlFor="reg-student-dob"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Ngày sinh học viên{' '}
              <span className="font-normal text-ink-muted">(tùy chọn)</span>
            </label>
            <div className="relative flex items-center gap-2">
              <input
                id="reg-student-dob"
                type="text"
                inputMode="numeric"
                autoComplete="bday"
                maxLength={10}
                value={studentDobInput}
                onChange={(e) => {
                  const formatted = formatDobInput(
                    e.target.value,
                    studentDobInput
                  );
                  setStudentDobInput(formatted);
                  setSubmitError(null);
                }}
                onBlur={() => {
                  if (studentDobInput.trim()) {
                    setDobTouched(true);
                  }
                }}
                placeholder="dd/mm/yyyy (VD: 05/09/2019)"
                disabled={submitting}
                aria-invalid={showDobError}
                aria-describedby={
                  showDobError ? 'reg-student-dob-error' : undefined
                }
                className={`w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:ring-2 disabled:bg-surface-subtle ${
                  showDobError
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
                    : 'border-line focus:border-teal focus:ring-teal/15'
                }`}
              />
              <div
                className="relative flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border border-line bg-surface-subtle text-ink-secondary transition-colors hover:border-teal hover:text-teal"
                title="Chọn từ lịch"
              >
                <CalendarOutlineIcon className="h-5 w-5 pointer-events-none" />
                <input
                  type="date"
                  aria-label="Chọn ngày sinh từ lịch"
                  min="1990-01-01"
                  max={todayVn}
                  value={dobCheck.isoDate ?? ''}
                  disabled={submitting}
                  onChange={(e) => {
                    const picked = e.target.value;
                    setStudentDobInput(picked ? isoToDdMmYyyy(picked) : '');
                    setDobTouched(true);
                    setSubmitError(null);
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                />
              </div>
            </div>
            {showDobError && (
              <p
                id="reg-student-dob-error"
                role="alert"
                className="mt-1 text-xs font-medium text-rose-600"
              >
                {dobCheck.error}
              </p>
            )}
          </div>

          {/* Giới tính của bé */}
          <div>
            <label
              htmlFor="reg-student-gender"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Giới tính của bé{' '}
              <span className="font-normal text-ink-muted">(tùy chọn)</span>
            </label>
            <select
              id="reg-student-gender"
              value={studentGender}
              onChange={(e) => {
                setStudentGender(e.target.value as StudentGender | '');
                setSubmitError(null);
              }}
              disabled={submitting}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            >
              <option value="">-- Chọn giới tính --</option>
              <option value="Male">Nam</option>
              <option value="Female">Nữ</option>
              <option value="Other">Khác</option>
            </select>
          </div>

          {/* Khối lớp */}
          <div>
            <label
              htmlFor="reg-student-grade"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Bé đang học lớp{' '}
              <span className="font-normal text-ink-muted">(tùy chọn)</span>
            </label>
            <select
              id="reg-student-grade"
              value={selectedGrade}
              onChange={(e) => {
                setSelectedGrade(e.target.value);
                setSubmitError(null);
              }}
              disabled={submitting}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            >
              <option value="">-- Chọn lớp của bé --</option>
              {GRADE_OPTIONS.map((grade) => (
                <option key={grade} value={grade}>
                  {grade}
                </option>
              ))}
              <option value={OTHER_GRADE_VALUE}>Khác</option>
            </select>
            {selectedGrade === OTHER_GRADE_VALUE && (
              <input
                id="reg-student-grade-custom"
                type="text"
                maxLength={50}
                value={customGrade}
                onChange={(e) => {
                  setCustomGrade(e.target.value);
                  setSubmitError(null);
                }}
                placeholder="Nhập khối lớp (ví dụ: Tiền tiểu học...)"
                disabled={submitting}
                className="mt-2 w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              />
            )}
          </div>

          {/* Chi nhánh muốn học */}
          <div>
            <label
              htmlFor="reg-branch"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Chi nhánh muốn học <span className="text-rose-600">*</span>
            </label>
            {branchesError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <p>{branchesError}</p>
                <button
                  type="button"
                  onClick={loadBranches}
                  className="mt-1.5 inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                >
                  <RefreshOutlineIcon className="h-3.5 w-3.5" />
                  Tải lại chi nhánh
                </button>
              </div>
            ) : (
              <select
                id="reg-branch"
                required
                value={branchId}
                onChange={(e) => {
                  setBranchId(e.target.value);
                  setSubmitError(null);
                }}
                disabled={branchesLoading || submitting}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              >
                <option value="">
                  {branchesLoading
                    ? 'Đang tải danh sách chi nhánh...'
                    : '-- Chọn chi nhánh --'}
                </option>
                {branches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.branchName}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Ghi chú */}
          <div>
            <label
              htmlFor="reg-note"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Ghi chú{' '}
              <span className="font-normal text-ink-muted">(tùy chọn)</span>
            </label>
            <textarea
              id="reg-note"
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setSubmitError(null);
              }}
              placeholder="Ví dụ: Muốn học buổi tối thứ 3 - 5, hoặc ghi chú thêm về bé..."
              disabled={submitting}
              className="w-full resize-none rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            />
          </div>

          {submitError && (
            <p
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            >
              {submitError}
            </p>
          )}

          <PrimaryButton
            type="submit"
            disabled={submitting || branchesLoading || courseLoading}
            className="w-full"
          >
            {submitting ? 'Đang gửi đăng ký...' : 'Gửi đăng ký'}
          </PrimaryButton>
        </form>
      </Card>
    </div>
  );
}
