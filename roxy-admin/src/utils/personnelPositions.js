export const POSITION_OPTIONS = [
  { value: 'Teacher', label: 'Giáo viên', hasAccount: true, badgeVariant: 'teal' },
  { value: 'BranchManager', label: 'Admin chi nhánh', hasAccount: true, badgeVariant: 'gold' },
  { value: 'Staff', label: 'Nhân viên', hasAccount: false, badgeVariant: 'neutral' },
  { value: 'CivilServant', label: 'Công chức viên chức', hasAccount: false, badgeVariant: 'blue' },
  { value: 'Accountant', label: 'Kế toán', hasAccount: false, badgeVariant: 'amber' },
];

export const ACCOUNT_POSITIONS = ['Teacher', 'BranchManager'];
export const NON_ACCOUNT_POSITIONS = ['Staff', 'CivilServant', 'Accountant'];

export function resolveUserPosition(user) {
  if (!user) return 'Teacher';
  if (user.position) return user.position;
  if (user.role === 'BranchManager') return 'BranchManager';
  if (user.role === 'Teacher') return 'Teacher';
  return 'Staff';
}

export function getPositionMeta(position) {
  return (
    POSITION_OPTIONS.find((p) => p.value === position) || {
      value: position || '',
      label: position || 'Nhân sự',
      hasAccount: ACCOUNT_POSITIONS.includes(position),
      badgeVariant: 'neutral',
    }
  );
}

export function isAccountPosition(position) {
  return ACCOUNT_POSITIONS.includes(position);
}
