export const BLOCKS = [
  { code: 'A', name: 'Học tập' },
  { code: 'B', name: 'Kỹ năng nền tảng' },
  { code: 'C', name: 'Năng khiếu' },
  { code: 'D', name: 'Học thử' },
  { code: 'E', name: 'Kỹ năng sống và giáo dục đặc biệt' },
].map((b) => ({
  ...b,
  label: `${b.code} — ${b.name}`,
  shortLabel: `Khối ${b.code}`,
}));

export const BLOCK_NAME_MAP = Object.fromEntries(BLOCKS.map((b) => [b.code, b.name]));

export const UNASSIGNED_BLOCK_CODE = 'unassigned';
export const UNASSIGNED_BLOCK_LABEL = 'Chưa phân khối';

const VALID_BLOCK_CODES = new Set(BLOCKS.map((b) => b.code));

export function normalizeBlockCode(blockCode) {
  if (!blockCode) return null;
  const normalized = String(blockCode).trim().toUpperCase();
  return VALID_BLOCK_CODES.has(normalized) ? normalized : null;
}

export function getBlockLabel(blockCode, blockName) {
  const code = normalizeBlockCode(blockCode);
  if (!code) return UNASSIGNED_BLOCK_LABEL;
  const resolvedName = (blockName && String(blockName).trim()) || BLOCK_NAME_MAP[code];
  return resolvedName ? `${code} — ${resolvedName}` : code;
}

export function getBlockShortLabel(blockCode) {
  const code = normalizeBlockCode(blockCode);
  return code ? `Khối ${code}` : UNASSIGNED_BLOCK_LABEL;
}

export function getBlockBadgeVariant(blockCode) {
  const code = normalizeBlockCode(blockCode);
  switch (code) {
    case 'A':
      return 'blue';
    case 'B':
      return 'emerald';
    case 'C':
      return 'gold';
    case 'D':
      return 'amber';
    case 'E':
      return 'teal';
    default:
      return 'neutral';
  }
}

export function getStudentBlockCodes(student) {
  if (!student) return [];
  const rawCodes =
    Array.isArray(student.blockCodes) && student.blockCodes.length > 0
      ? student.blockCodes
      : Array.isArray(student.activeClasses)
      ? student.activeClasses.map((cls) => cls?.blockCode)
      : [];

  const unique = [];
  const seen = new Set();
  for (const raw of rawCodes) {
    const code = normalizeBlockCode(raw);
    if (code && !seen.has(code)) {
      seen.add(code);
      unique.push(code);
    }
  }
  return unique;
}

export const BLOCK_SELECT_OPTIONS = [
  { value: '', label: UNASSIGNED_BLOCK_LABEL },
  ...BLOCKS.map((b) => ({ value: b.code, label: b.label })),
];

export const BLOCK_FILTER_OPTIONS = [
  { value: '', label: 'Tất cả khối' },
  ...BLOCKS.map((b) => ({ value: b.code, label: b.label })),
  { value: UNASSIGNED_BLOCK_CODE, label: UNASSIGNED_BLOCK_LABEL },
];
