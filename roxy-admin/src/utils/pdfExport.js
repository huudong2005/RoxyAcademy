import axiosClient from '../api/axiosClient';

/**
 * Định dạng số tháng 2 chữ số (01..12) cho tên file fallback.
 */
function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Tạo tên file PDF fallback chuẩn: ChamCong-Thang-MM-YYYY-<suffix>.pdf
 */
export function buildAttendancePdfFallbackName(year, month, suffix = 'BaoCao') {
  const safeSuffix = String(suffix || 'BaoCao')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '')
    .trim() || 'BaoCao';
  return `ChamCong-Thang-${pad2(month)}-${year}-${safeSuffix}.pdf`;
}

/**
 * Đọc tên file từ header Content-Disposition (hỗ trợ cả filename* và filename).
 */
export function parseFilenameFromContentDisposition(headerValue, fallbackFilename) {
  if (!headerValue || typeof headerValue !== 'string') {
    return fallbackFilename;
  }

  // Ưu tiên filename*=UTF-8''...
  const utf8Match = headerValue.match(/filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;]+)/i);
  if (utf8Match && utf8Match[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ''));
      if (decoded) return decoded;
    } catch {
      // Bỏ qua nếu decode lỗi, thử fallback sang filename=
    }
  }

  // Fallback filename="..." hoặc filename=...
  const asciiMatch = headerValue.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\s]+)/i);
  const rawName = asciiMatch?.[1] || asciiMatch?.[2];
  if (rawName) {
    const cleaned = rawName.trim().replace(/^["']|["']$/g, '');
    if (cleaned) return cleaned;
  }

  return fallbackFilename;
}

/**
 * Trích xuất thông báo lỗi từ response dạng Blob khi API trả lỗi 4xx/5xx.
 */
export async function extractBlobApiError(err, fallback = 'Không thể xuất file PDF. Vui lòng thử lại.') {
  if (!err?.response) {
    return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.';
  }

  const { data, status } = err.response;

  if (data instanceof Blob) {
    try {
      const text = await data.text();
      if (text && text.trim()) {
        try {
          const parsed = JSON.parse(text);
          if (parsed?.message) return parsed.message;
          if (parsed?.title) return parsed.title;
          if (parsed?.errors && typeof parsed.errors === 'object') {
            const msgs = Object.values(parsed.errors).flat().filter(Boolean);
            if (msgs.length > 0) return msgs.join(' ');
          }
        } catch {
          // Không phải JSON — trả về text thuần nếu không phải trang HTML lỗi
          if (!text.trim().startsWith('<')) {
            return text.trim();
          }
        }
      }
    } catch {
      // Không đọc được blob text -> dùng fallback theo status
    }
  } else if (typeof data === 'string' && data.trim()) {
    return data.trim();
  } else if (data?.message) {
    return data.message;
  } else if (data?.errors && typeof data.errors === 'object') {
    const msgs = Object.values(data.errors).flat().filter(Boolean);
    if (msgs.length > 0) return msgs.join(' ');
  }

  if (status === 403) {
    return 'Bạn không có quyền xuất báo cáo chấm công này.';
  }
  if (status === 404) {
    return 'Không tìm thấy dữ liệu chấm công để xuất PDF.';
  }

  return fallback;
}

/**
 * Gọi API tải file PDF (responseType: 'blob'), kích hoạt tải về máy và thu hồi Blob URL.
 * Ném Error với message tiếng Việt rõ ràng nếu có lỗi.
 */
export async function downloadPdfFromApi(
  url,
  {
    params,
    fallbackFilename = 'ChamCong.pdf',
    fallbackError = 'Không thể xuất file PDF. Vui lòng thử lại.',
  } = {}
) {
  try {
    const res = await axiosClient.get(url, {
      params,
      responseType: 'blob',
    });

    const contentDisposition = res.headers?.['content-disposition'];
    const filename = parseFilenameFromContentDisposition(contentDisposition, fallbackFilename);

    const blob = new Blob([res.data], { type: 'application/pdf' });
    const objectUrl = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // Trì hoãn thu hồi URL ngắn để trình duyệt kịp bắt đầu tải file
    setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1000);

    return { filename };
  } catch (err) {
    const message = await extractBlobApiError(err, fallbackError);
    throw new Error(message, { cause: err });
  }
}
