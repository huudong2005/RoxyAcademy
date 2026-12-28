export const STUDENT_STATUSES = [
  {
    value: 'Active',
    label: 'Đang học',
    badgeVariant: 'emerald',
    dotClass: 'bg-emerald-500',
    dateField: 'officialStartDate',
    dateLabel: 'Ngày chuyển chính thức',
  },
  {
    value: 'Trial',
    label: 'Học thử',
    badgeVariant: 'amber',
    dotClass: 'bg-amber-500',
    dateField: 'trialStartDate',
    dateLabel: 'Ngày bắt đầu học thử',
  },
  {
    value: 'Reserved',
    label: 'Bảo lưu',
    badgeVariant: 'blue',
    dotClass: 'bg-blue-500',
    dateField: 'reservedDate',
    dateLabel: 'Ngày bảo lưu',
  },
  {
    value: 'Dropped',
    label: 'Nghỉ học',
    badgeVariant: 'rose',
    dotClass: 'bg-rose-500',
    dateField: 'droppedDate',
    dateLabel: 'Ngày nghỉ học',
  },
  {
    value: 'NotEnrolled',
    label: 'Không đăng ký',
    badgeVariant: 'neutral',
    dotClass: 'bg-ink-muted',
    dateField: null,
    dateLabel: null,
  },
];

export const LEGACY_STUDENT_STATUS_META = {
  Paused: {
    value: 'Paused',
    label: 'Tạm dừng',
    badgeVariant: 'amber',
    dotClass: 'bg-amber-500',
  },
  Graduated: {
    value: 'Graduated',
    label: 'Tốt nghiệp',
    badgeVariant: 'neutral',
    dotClass: 'bg-purple-500',
    extraClass: 'border-purple-200 bg-purple-50 text-purple-800',
  },
};

export const STUDENT_STATUS_MAP = Object.fromEntries(
  STUDENT_STATUSES.map((item) => [item.value, item])
);

export const VALID_STUDENT_STATUS_FILTER_VALUES = new Set([
  ...STUDENT_STATUSES.map((s) => s.value),
  ...Object.keys(LEGACY_STUDENT_STATUS_META),
]);

export const STUDENT_STATUS_FILTER_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  ...STUDENT_STATUSES.map((s) => ({ value: s.value, label: s.label })),
];

export const STUDENT_STATUS_FORM_OPTIONS = STUDENT_STATUSES.map((s) => ({
  value: s.value,
  label: `${s.label} (${s.value})`,
}));

export function getStudentStatusMeta(status) {
  if (STUDENT_STATUS_MAP[status]) {
    return STUDENT_STATUS_MAP[status];
  }
  if (LEGACY_STUDENT_STATUS_META[status]) {
    return LEGACY_STUDENT_STATUS_META[status];
  }
  return {
    value: status || '',
    label: status || 'Chưa rõ',
    badgeVariant: 'neutral',
    dotClass: 'bg-ink-muted',
  };
}

export function getStatusChangeImpactMessage(fromStatus, toStatus) {
  const fromLabel = getStudentStatusMeta(fromStatus).label;
  const toLabel = getStudentStatusMeta(toStatus).label;

  let impact = '';
  switch (toStatus) {
    case 'Trial':
      impact =
        'Học viên học thử sẽ không tự động tính học phí tháng và được ghi nhận ngày bắt đầu học thử.';
      break;
    case 'Active':
      impact =
        fromStatus === 'Trial'
          ? 'Chuyển từ Học thử sang Đang học sẽ ghi nhận ngày chuyển chính thức và bắt đầu tính học phí theo quy định.'
          : 'Học viên sẽ được ghi nhận ngày chuyển chính thức (nếu chưa có) và áp dụng lịch học, học phí bình thường.';
      break;
    case 'Reserved':
      impact =
        'Trạng thái Bảo lưu sẽ tạm dừng lịch học và học phí, đồng thời vẫn giữ nguyên lớp học viên đang ghi danh.';
      break;
    case 'Dropped':
      impact =
        'Trạng thái Nghỉ học sẽ giữ nguyên lịch sử học tập, nhưng ngừng xếp buổi học mới và ngừng phát sinh học phí mới.';
      break;
    case 'NotEnrolled':
      impact =
        'Học viên sẽ được đánh dấu là Không đăng ký học chính thức.';
      break;
    default:
      impact = 'Trạng thái hồ sơ học viên sẽ được cập nhật theo lựa chọn mới.';
  }

  return `Bạn sắp chuyển trạng thái học viên từ "${fromLabel}" sang "${toLabel}".\n\nTác động nghiệp vụ:\n• ${impact}\n\nLưu ý: Nếu để trống ô ngày tương ứng, hệ thống sẽ tự ghi nhận ngày hôm nay (theo giờ Việt Nam).`;
}
