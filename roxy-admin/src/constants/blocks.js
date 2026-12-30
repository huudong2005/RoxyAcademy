export const UNASSIGNED_BLOCK_CODE = 'unassigned';
export const UNASSIGNED_BLOCK_LABEL = 'Chưa phân khối';

const BADGE_PALETTE = ['blue', 'emerald', 'gold', 'amber', 'teal'];

export function normalizeBlockCode(blockCode) {
  if (!blockCode) return null;
  const normalized = String(blockCode).trim().toUpperCase();
  if (!normalized || normalized === UNASSIGNED_BLOCK_CODE.toUpperCase()) {
    return null;
  }
  return normalized;
}

export function getBlockLabel(blockCode, blockName) {
  const code = normalizeBlockCode(blockCode);
  if (!code) return UNASSIGNED_BLOCK_LABEL;
  const resolvedName = blockName && String(blockName).trim();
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
    case null:
      return 'neutral';
    default: {
      let hash = 0;
      for (let i = 0; i < code.length; i += 1) {
        hash += code.charCodeAt(i);
      }
      return BADGE_PALETTE[hash % BADGE_PALETTE.length];
    }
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
