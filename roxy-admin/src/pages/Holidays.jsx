import { useState, useEffect, useMemo } from 'react';
import axiosClient from '../api/axiosClient';
import ConfirmModal from '../components/ConfirmModal';
import { getStoredUser } from '../utils/authStorage';
import { formatDate } from '../utils/formatters';
import {
  PageHeader,
  Card,
  PrimaryButton,
  SecondaryButton,
  IconButton,
  Badge,
} from '../components/ui';
import { CloseIcon, HolidayIcon, PlusIcon } from '../components/RoxyIcons';

function toDateInputValue(value) {
  if (!value) return '';
  return String(value).split('T')[0];
}

function calcDayCount(startDate, endDate) {
  const startStr = toDateInputValue(startDate);
  const endStr = toDateInputValue(endDate);
  const startMatch = startStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const endMatch = endStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!startMatch || !endMatch) return null;

  const startUtc = Date.UTC(
    Number(startMatch[1]),
    Number(startMatch[2]) - 1,
    Number(startMatch[3])
  );
  const endUtc = Date.UTC(
    Number(endMatch[1]),
    Number(endMatch[2]) - 1,
    Number(endMatch[3])
  );
  const diffDays = Math.floor((endUtc - startUtc) / 86400000) + 1;
  return diffDays >= 1 ? diffDays : null;
}

function extractApiError(err, fallback) {
  if (!err?.response) {
    return 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.';
  }
  const data = err.response.data;
  if (typeof data === 'string' && data.trim()) return data;
  if (data?.message) return data.message;
  if (data?.errors && typeof data.errors === 'object') {
    const firstKey = Object.keys(data.errors)[0];
    const msgs = firstKey ? data.errors[firstKey] : null;
    if (Array.isArray(msgs) && msgs.length > 0) return msgs[0];
  }
  if (err.response.status === 403) {
    return 'Bạn không có quyền thực hiện thao tác này.';
  }
  return fallback;
}

const EMPTY_FORM = {
  name: '',
  startDate: '',
  endDate: '',
  note: '',
};

export default function Holidays() {
  const [currentUser] = useState(() => getStoredUser());
  const isSuperAdmin = currentUser?.role === 'SuperAdmin';

  const [holidays, setHolidays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bannerMessage, setBannerMessage] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const [confirmModal, setConfirmModal] = useState(null);

  useEffect(() => {
    let ignore = false;
    const fetchHolidays = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await axiosClient.get('/holidays');
        if (!ignore) {
          setHolidays(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        if (!ignore) {
          setHolidays([]);
          setError(extractApiError(err, 'Không thể tải danh sách ngày nghỉ lễ.'));
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };
    fetchHolidays();
    return () => {
      ignore = true;
    };
  }, [reloadKey]);

  const sortedHolidays = useMemo(() => {
    return [...holidays].sort((a, b) => {
      const startA = toDateInputValue(a.startDate);
      const startB = toDateInputValue(b.startDate);
      if (startA !== startB) return startA.localeCompare(startB);
      const endA = toDateInputValue(a.endDate);
      const endB = toDateInputValue(b.endDate);
      if (endA !== endB) return endA.localeCompare(endB);
      return (a.id || 0) - (b.id || 0);
    });
  }, [holidays]);

  const handleOpenCreateModal = () => {
    if (!isSuperAdmin) return;
    setEditingHoliday(null);
    setFormData(EMPTY_FORM);
    setSubmitError('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (holiday) => {
    if (!isSuperAdmin) return;
    setEditingHoliday(holiday);
    setFormData({
      name: holiday.name || '',
      startDate: toDateInputValue(holiday.startDate),
      endDate: toDateInputValue(holiday.endDate),
      note: holiday.note || '',
    });
    setSubmitError('');
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    if (submitting) return;
    setIsModalOpen(false);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      // Chỉ tự động điền Đến ngày khi Từ ngày đã có đủ 4 chữ số năm hợp lệ (>= 1000),
      // tránh trường hợp đang gõ dở năm (vd "2" -> "0002-12-08") bị tràn sang ô Đến ngày.
      if (
        !editingHoliday &&
        name === 'startDate' &&
        /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) &&
        !prev.endDate
      ) {
        next.endDate = value;
      }
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin || submitting) return;

    const trimmedName = formData.name.trim();
    if (!trimmedName) {
      setSubmitError('Vui lòng nhập tên kỳ nghỉ.');
      return;
    }
    if (!formData.startDate || !formData.endDate) {
      setSubmitError('Vui lòng chọn đầy đủ từ ngày và đến ngày.');
      return;
    }

    setSubmitting(true);
    setSubmitError('');

    const payload = {
      name: trimmedName,
      startDate: formData.startDate,
      endDate: formData.endDate,
      note: formData.note.trim() ? formData.note.trim() : null,
    };

    try {
      const res = editingHoliday
        ? await axiosClient.put(`/holidays/${editingHoliday.id}`, payload)
        : await axiosClient.post('/holidays', payload);

      const affected = Number(res.data?.affectedSessions || 0);
      const successText =
        affected > 0
          ? `Đã lưu. Đã hủy ${affected} buổi trùng ngày nghỉ.`
          : 'Đã lưu.';

      setBannerMessage(successText);
      setIsModalOpen(false);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setSubmitError(extractApiError(err, 'Không thể lưu kỳ nghỉ lễ. Vui lòng thử lại.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteHoliday = (holiday) => {
    if (!isSuperAdmin) return;
    setConfirmModal({
      mode: 'confirm',
      tone: 'danger',
      title: 'Xác nhận xóa ngày nghỉ lễ',
      message: `Bạn có chắc chắn muốn xóa kỳ nghỉ "${holiday.name}" (${formatDate(holiday.startDate)} – ${formatDate(holiday.endDate)}) không?`,
      confirmText: 'Xóa',
      onConfirm: async () => {
        try {
          await axiosClient.delete(`/holidays/${holiday.id}`);
          setBannerMessage('Đã xóa kỳ nghỉ lễ.');
          setReloadKey((k) => k + 1);
        } catch (err) {
          setConfirmModal({
            mode: 'alert',
            title: 'Không thể xóa ngày nghỉ lễ',
            message: extractApiError(err, 'Không thể xóa ngày nghỉ lễ. Vui lòng thử lại.'),
          });
        }
      },
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ngày nghỉ lễ"
        subtitle="Thiết lập các kỳ nghỉ lễ của trung tâm theo ngày dương lịch."
        actions={
          <div className="flex items-center gap-2">
            <SecondaryButton onClick={() => setReloadKey((k) => k + 1)} disabled={loading}>
              Tải lại
            </SecondaryButton>
            {isSuperAdmin && (
              <PrimaryButton onClick={handleOpenCreateModal}>
                <PlusIcon className="h-4 w-4 shrink-0" />
                <span>Thêm ngày nghỉ</span>
              </PrimaryButton>
            )}
          </div>
        }
      />

      {/* Thông báo kết quả lưu / xóa */}
      {bannerMessage && (
        <Card className="p-4 border-emerald-200 bg-emerald-50 flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-emerald-800">{bannerMessage}</p>
          <button
            type="button"
            onClick={() => setBannerMessage('')}
            className="rounded-full p-1.5 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
            aria-label="Đóng thông báo"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </Card>
      )}

      {/* Lỗi tải dữ liệu */}
      {error && (
        <Card className="p-4 border-rose-200 bg-rose-50 text-rose-700 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <span>{error}</span>
          <SecondaryButton onClick={() => setReloadKey((k) => k + 1)}>
            Thử lại
          </SecondaryButton>
        </Card>
      )}

      {/* Đang tải */}
      {loading && (
        <Card className="p-4 space-y-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="animate-pulse bg-surface-subtle rounded-lg h-12 w-full"
            />
          ))}
        </Card>
      )}

      {/* Trạng thái rỗng */}
      {!loading && !error && sortedHolidays.length === 0 && (
        <Card className="px-6 py-12 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-gold-soft text-teal">
            <HolidayIcon className="h-7 w-7" />
          </div>
          <h3 className="text-base font-bold text-ink">
            Chưa có kỳ nghỉ lễ nào được thiết lập.
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
            {isSuperAdmin
              ? 'Nhấn "Thêm ngày nghỉ" để khai báo lịch nghỉ lễ cho trung tâm.'
              : 'Hiện tại chưa có kỳ nghỉ lễ nào trong hệ thống.'}
          </p>
        </Card>
      )}

      {/* Danh sách ngày nghỉ lễ */}
      {!loading && !error && sortedHolidays.length > 0 && (
        <>
          {/* Bảng Desktop (>= md) */}
          <Card className="hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th className="py-3.5 px-4">Tên kỳ nghỉ</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Từ ngày</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Đến ngày</th>
                    <th className="py-3.5 px-3 text-center whitespace-nowrap">Số ngày</th>
                    <th className="py-3.5 px-4">Ghi chú</th>
                    {isSuperAdmin && (
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Thao tác</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60 text-sm">
                  {sortedHolidays.map((item) => {
                    const days = calcDayCount(item.startDate, item.endDate);
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-mint-canvas/50 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-semibold text-ink">
                          {item.name}
                        </td>
                        <td className="py-3.5 px-4 text-ink-secondary whitespace-nowrap tabular-nums">
                          {formatDate(item.startDate)}
                        </td>
                        <td className="py-3.5 px-4 text-ink-secondary whitespace-nowrap tabular-nums">
                          {formatDate(item.endDate)}
                        </td>
                        <td className="py-3.5 px-3 text-center whitespace-nowrap tabular-nums">
                          <Badge variant="teal">
                            {days !== null ? `${days} ngày` : '—'}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 text-ink-secondary max-w-xs break-words">
                          {item.note || '—'}
                        </td>
                        {isSuperAdmin && (
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <IconButton
                                variant="neutral"
                                onClick={() => handleOpenEditModal(item)}
                                title="Sửa kỳ nghỉ"
                              >
                                <svg
                                  className="w-4 h-4"
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  stroke="currentColor"
                                  strokeWidth={2}
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z"
                                  />
                                </svg>
                              </IconButton>
                              <IconButton
                                variant="danger"
                                onClick={() => handleDeleteHoliday(item)}
                                title="Xóa kỳ nghỉ"
                              >
                                <svg
                                  className="w-4 h-4"
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  stroke="currentColor"
                                  strokeWidth={2}
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                  />
                                </svg>
                              </IconButton>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Danh sách thẻ Mobile (< md) */}
          <div className="md:hidden space-y-3">
            {sortedHolidays.map((item) => {
              const days = calcDayCount(item.startDate, item.endDate);
              return (
                <Card key={item.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-ink leading-snug">
                      {item.name}
                    </h3>
                    <Badge variant="teal" className="shrink-0 tabular-nums">
                      {days !== null ? `${days} ngày` : '—'}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-line/60 text-xs">
                    <div className="rounded-xl bg-surface-subtle px-3 py-2 border border-line">
                      <span className="block text-[11px] text-ink-muted">Từ ngày</span>
                      <strong className="text-ink tabular-nums">
                        {formatDate(item.startDate)}
                      </strong>
                    </div>
                    <div className="rounded-xl bg-surface-subtle px-3 py-2 border border-line">
                      <span className="block text-[11px] text-ink-muted">Đến ngày</span>
                      <strong className="text-ink tabular-nums">
                        {formatDate(item.endDate)}
                      </strong>
                    </div>
                  </div>

                  {item.note && (
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      <span className="font-semibold text-ink">Ghi chú:</span> {item.note}
                    </p>
                  )}

                  {isSuperAdmin && (
                    <div className="pt-2 border-t border-line/60 flex items-center justify-end gap-2">
                      <SecondaryButton
                        type="button"
                        onClick={() => handleOpenEditModal(item)}
                      >
                        Sửa
                      </SecondaryButton>
                      <button
                        type="button"
                        onClick={() => handleDeleteHoliday(item)}
                        className="inline-flex items-center justify-center rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 active:scale-[0.98] transition-[transform,background-color] duration-150 ease-out cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Modal Thêm / Sửa ngày nghỉ lễ */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-teal-deep/40 backdrop-blur-[2px] modal-backdrop"
            onClick={handleCloseModal}
            aria-hidden="true"
          />

          <div
            className="relative w-full max-w-xl rounded-card-lg border border-line/60 bg-surface p-6 shadow-modal modal-panel z-10 max-h-[92vh] overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="holiday-modal-title"
          >
            <div className="flex items-center justify-between border-b border-line pb-3.5 mb-4">
              <h3 id="holiday-modal-title" className="text-base md:text-lg font-bold text-ink">
                {editingHoliday ? 'Cập nhật ngày nghỉ lễ' : 'Thêm ngày nghỉ lễ'}
              </h3>
              <button
                type="button"
                disabled={submitting}
                onClick={handleCloseModal}
                className="rounded-full p-1.5 text-ink-muted hover:bg-surface-subtle hover:text-ink cursor-pointer"
                aria-label="Đóng"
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
              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">
                  Tên kỳ nghỉ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  name="name"
                  placeholder="VD: Nghỉ lễ Quốc khánh 2/9, Tết Nguyên Đán"
                  value={formData.name}
                  onChange={handleChange}
                  className="w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Từ ngày <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    name="startDate"
                    value={formData.startDate}
                    onChange={handleChange}
                    className="w-full min-w-0 rounded-full border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-ink-secondary mb-1">
                    Đến ngày <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    name="endDate"
                    value={formData.endDate}
                    onChange={handleChange}
                    className="w-full min-w-0 rounded-full border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-secondary mb-1">
                  Ghi chú
                </label>
                <textarea
                  name="note"
                  rows={3}
                  maxLength={500}
                  placeholder="Ghi chú thêm (tối đa 500 ký tự)..."
                  value={formData.note}
                  onChange={handleChange}
                  className="w-full rounded-2xl border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-line/60 pt-4">
                <SecondaryButton
                  type="button"
                  disabled={submitting}
                  onClick={handleCloseModal}
                >
                  Hủy
                </SecondaryButton>
                <PrimaryButton type="submit" disabled={submitting}>
                  {submitting ? 'Đang lưu...' : 'Lưu'}
                </PrimaryButton>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmModal)}
        mode={confirmModal?.mode || 'confirm'}
        tone={confirmModal?.tone || 'primary'}
        title={confirmModal?.title}
        message={confirmModal?.message}
        confirmText={confirmModal?.confirmText}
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
