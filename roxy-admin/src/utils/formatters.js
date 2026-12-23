/**
 * Định dạng số thành chuỗi tiền tệ VNĐ (VD: 1.500.000 đ)
 */
export function formatCurrency(amount) {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return '0 đ';
  }
  const num = Number(amount);
  return `${new Intl.NumberFormat('vi-VN').format(num)} đ`;
}

/**
 * Parse chuỗi ngày giờ từ API (UTC ISO) thành Date object.
 * Nếu là chuỗi ISO có 'T' nhưng thiếu 'Z' hoặc offset (±HH:MM / ±HHMM), tự động gắn 'Z'.
 * Trả về null nếu input rỗng hoặc không hợp lệ.
 */
export function parseUtcDate(dateString) {
  if (!dateString) return null;
  if (dateString instanceof Date) {
    return Number.isNaN(dateString.getTime()) ? null : dateString;
  }
  try {
    let normalized = dateString;
    if (typeof dateString === 'string') {
      const trimmed = dateString.trim();
      if (!trimmed) return null;
      const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
      normalized = trimmed.includes('T') && !hasTimezone ? `${trimmed}Z` : trimmed;
    }
    const d = new Date(normalized);
    return Number.isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
}

/**
 * Lấy ngày hôm nay theo múi giờ Việt Nam (Asia/Ho_Chi_Minh) dạng YYYY-MM-DD
 */
export function getLocalTodayISO() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Chuyển chuỗi ngày/giờ UTC ISO hoặc YYYY-MM-DD sang YYYY-MM-DD theo múi giờ VN (để gắn vào input type="date")
 */
export function toVnDateInput(dateString) {
  if (!dateString) return '';
  if (typeof dateString === 'string') {
    const dateOnlyMatch = dateString.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnlyMatch) {
      return `${dateOnlyMatch[1]}-${dateOnlyMatch[2]}-${dateOnlyMatch[3]}`;
    }
  }
  const d = parseUtcDate(dateString);
  if (!d) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

/**
 * Định dạng ngày ISO YYYY-MM-DD hoặc DateTime UTC sang DD/MM/YYYY (theo giờ VN)
 */
export function formatDate(dateString) {
  if (!dateString) return '—';
  try {
    if (typeof dateString === 'string') {
      const dateOnlyMatch = dateString.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (dateOnlyMatch) {
        return `${dateOnlyMatch[3]}/${dateOnlyMatch[2]}/${dateOnlyMatch[1]}`;
      }
    }
    const d = parseUtcDate(dateString);
    if (!d) return String(dateString);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(d);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.day}/${map.month}/${map.year}`;
  } catch {
    return String(dateString);
  }
}

/**
 * Định dạng ngày giờ UTC ISO sang HH:mm, DD/MM/YYYY (theo giờ VN Asia/Ho_Chi_Minh)
 */
export function formatDateTime(dateString) {
  if (!dateString) return '—';
  try {
    const d = parseUtcDate(dateString);
    if (!d) return String(dateString);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour12: false,
    }).formatToParts(d);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const hour = map.hour === '24' ? '00' : map.hour;
    return `${hour}:${map.minute}, ${map.day}/${map.month}/${map.year}`;
  } catch {
    return String(dateString);
  }
}

/**
 * Phiên âm số tiền thành chữ tiếng Việt chuẩn mực sư phạm
 * Ví dụ: 2500000 -> "Hai triệu năm trăm nghìn đồng"
 */
export function numberToVietnameseWords(num) {
  if (num === null || num === undefined || isNaN(num) || num === '') return '';
  const n = Math.floor(Math.abs(Number(num)));
  if (n === 0) return 'Không đồng';

  const digits = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  const units = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

  function readGroupOfThree(threeDigits, showLeadingZero) {
    const hundreds = Math.floor(threeDigits / 100);
    const tens = Math.floor((threeDigits % 100) / 10);
    const ones = threeDigits % 10;
    let res = '';

    if (hundreds > 0 || showLeadingZero) {
      res += `${digits[hundreds]} trăm `;
    }

    if (tens > 1) {
      res += `${digits[tens]} mươi `;
      if (ones === 1) res += 'mốt ';
      else if (ones === 4) res += 'tư ';
      else if (ones === 5) res += 'lăm ';
      else if (ones > 0) res += `${digits[ones]} `;
    } else if (tens === 1) {
      res += 'mười ';
      if (ones === 5) res += 'lăm ';
      else if (ones > 0) res += `${digits[ones]} `;
    } else if (tens === 0 && (hundreds > 0 || showLeadingZero)) {
      if (ones > 0) {
        res += `lẻ ${digits[ones]} `;
      }
    } else if (ones > 0) {
      res += `${digits[ones]} `;
    }

    return res.trim();
  }

  const str = String(n);
  const groups = [];
  for (let i = str.length; i > 0; i -= 3) {
    groups.push(parseInt(str.substring(Math.max(0, i - 3), i), 10));
  }

  let words = '';
  for (let i = groups.length - 1; i >= 0; i--) {
    const grp = groups[i];
    if (grp > 0) {
      const showLeadingZero = i < groups.length - 1;
      const groupText = readGroupOfThree(grp, showLeadingZero);
      const unitText = units[i] ? ` ${units[i]}` : '';
      words += `${groupText}${unitText} `;
    }
  }

  words = words.trim();
  if (!words) return 'Không đồng';

  // Viết hoa chữ cái đầu và thêm "đồng"
  const formatted = words.charAt(0).toUpperCase() + words.slice(1) + ' đồng';
  return formatted;
}

export const NEWSFEED_AUDIENCE_META = {
  All: {
    label: 'Tất cả',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
  },
  Parents: {
    label: 'Phụ huynh',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  Teachers: {
    label: 'Giáo viên',
    badgeClass: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  },
};

/**
 * Chuẩn hóa hiển thị hình thức lớp học (tương thích dữ liệu cũ Group / OneToOne).
 */
export function formatClassType(classType) {
  const trimmed = typeof classType === 'string' ? classType.trim() : '';
  if (!trimmed || trimmed === 'Group') return 'Lớp nhóm';
  if (trimmed === 'OneToOne') return 'Kèm 1-1';
  return trimmed;
}
