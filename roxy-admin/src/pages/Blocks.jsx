import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axiosClient from '../api/axiosClient';
import ConfirmModal from '../components/ConfirmModal';
import { useBlocks } from '../context/blocksContext';
import { getStoredUser } from '../utils/authStorage';
import { getBlockBadgeVariant } from '../constants/blocks';
import {
  Badge,
  Card,
  IconButton,
  InputPill,
  PageHeader,
  PrimaryButton,
  SecondaryButton,
} from '../components/ui';
import {
  AlertTriangleIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  BanIcon,
  BlocksIcon,
  CheckCircleIcon,
  CloseIcon,
  EditIcon,
  LockIcon,
  PlusIcon,
  TrashIcon,
  UnlockIcon,
  XCircleIcon,
} from '../components/RoxyIcons';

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

export default function Blocks() {
  const navigate = useNavigate();
  const [currentUser] = useState(() => getStoredUser());
  const isSuperAdmin = currentUser?.role === 'SuperAdmin';

  const { blocks, loading, error, refreshBlocks } = useBlocks();

  const [toast, setToast] = useState(null);
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);

  // Modal Thêm / Sửa
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState(null);
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    sortOrder: '1',
    isActive: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Trạng thái thao tác nhanh (ẩn/hiện, đổi thứ tự)
  const [busyId, setBusyId] = useState(null);
  const [reordering, setReordering] = useState(false);

  // Modal xác nhận xóa
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const stats = useMemo(() => {
    const activeCount = blocks.filter((b) => b.isActive !== false).length;
    return {
      total: blocks.length,
      active: activeCount,
      inactive: blocks.length - activeCount,
    };
  }, [blocks]);

  const nextSortOrder = useMemo(() => {
    if (blocks.length === 0) return 1;
    const maxOrder = blocks.reduce((max, b) => Math.max(max, Number(b.sortOrder) || 0), 0);
    return maxOrder + 1;
  }, [blocks]);

  const handleOpenCreate = () => {
    if (!isSuperAdmin) return;
    setEditingBlock(null);
    setFormData({
      code: '',
      name: '',
      sortOrder: String(nextSortOrder),
      isActive: true,
    });
    setSubmitError('');
    setModalOpen(true);
  };

  const handleOpenEdit = (block) => {
    if (!isSuperAdmin) return;
    setEditingBlock(block);
    setFormData({
      code: block.code || '',
      name: block.name || '',
      sortOrder: String(block.sortOrder ?? 0),
      isActive: block.isActive !== false,
    });
    setSubmitError('');
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    if (submitting) return;
    setModalOpen(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin || submitting) return;

    const trimmedCode = formData.code.trim().toUpperCase();
    const trimmedName = formData.name.trim();
    const parsedOrder = Number(formData.sortOrder);

    if (!editingBlock && !trimmedCode) {
      setSubmitError('Vui lòng nhập mã khối.');
      return;
    }
    if (!trimmedName) {
      setSubmitError('Vui lòng nhập tên hiển thị của khối.');
      return;
    }
    if (!Number.isInteger(parsedOrder) || parsedOrder < 0) {
      setSubmitError('Thứ tự hiển thị phải là số nguyên không âm.');
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      if (editingBlock) {
        await axiosClient.put(`/blocks/${editingBlock.id}`, {
          name: trimmedName,
          sortOrder: parsedOrder,
          isActive: Boolean(formData.isActive),
        });
        showToast(`Đã cập nhật khối ${editingBlock.code}.`);
      } else {
        await axiosClient.post('/blocks', {
          code: trimmedCode,
          name: trimmedName,
          sortOrder: parsedOrder,
          isActive: Boolean(formData.isActive),
        });
        showToast(`Đã thêm khối ${trimmedCode} — ${trimmedName}.`);
      }
      await refreshBlocks();
      setModalOpen(false);
    } catch (err) {
      if (err?.response?.status === 409) {
        setSubmitError(
          extractApiError(err, `Mã khối "${trimmedCode}" đã tồn tại. Vui lòng chọn mã khác.`)
        );
      } else {
        setSubmitError(extractApiError(err, 'Không thể lưu thông tin khối. Vui lòng thử lại.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (block) => {
    if (!isSuperAdmin || busyId || reordering) return;
    const nextActive = !(block.isActive !== false);
    setBusyId(block.id);
    try {
      await axiosClient.patch(`/blocks/${block.id}/active`, { isActive: nextActive });
      await refreshBlocks();
      showToast(
        nextActive
          ? `Đã hiện khối ${block.code} — ${block.name}.`
          : `Đã ẩn khối ${block.code} — ${block.name}.`
      );
    } catch (err) {
      showToast(extractApiError(err, 'Không thể cập nhật trạng thái khối.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index, direction) => {
    const targetIndex = index + direction;
    if (
      !isSuperAdmin ||
      reordering ||
      busyId ||
      targetIndex < 0 ||
      targetIndex >= blocks.length
    ) {
      return;
    }

    const current = blocks[index];
    const neighbor = blocks[targetIndex];
    const currentOrder = Number(current.sortOrder ?? index + 1);
    const neighborOrder = Number(neighbor.sortOrder ?? targetIndex + 1);

    // Nếu hai khối đang trùng sortOrder, gán lại theo vị trí index + 1 để đảm bảo hoán đổi có tác dụng
    const newCurrentOrder = currentOrder === neighborOrder ? targetIndex + 1 : neighborOrder;
    const newNeighborOrder = currentOrder === neighborOrder ? index + 1 : currentOrder;

    setReordering(true);
    try {
      await Promise.all([
        axiosClient.put(`/blocks/${current.id}`, {
          name: current.name,
          sortOrder: newCurrentOrder,
          isActive: current.isActive !== false,
        }),
        axiosClient.put(`/blocks/${neighbor.id}`, {
          name: neighbor.name,
          sortOrder: newNeighborOrder,
          isActive: neighbor.isActive !== false,
        }),
      ]);
      await refreshBlocks();
      showToast(`Đã cập nhật thứ tự khối ${current.code}.`);
    } catch (err) {
      showToast(extractApiError(err, 'Không thể thay đổi thứ tự khối.'), 'error');
    } finally {
      setReordering(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await axiosClient.delete(`/blocks/${deleteTarget.id}`);
      await refreshBlocks();
      showToast(`Đã xóa khối ${deleteTarget.code} — ${deleteTarget.name}.`);
      setDeleteTarget(null);
    } catch (err) {
      const msg =
        err?.response?.status === 409
          ? extractApiError(
              err,
              'Khối này đang được khóa học hoặc lớp học sử dụng nên không thể xóa hẳn. Bạn chỉ có thể ẩn khối.'
            )
          : extractApiError(err, 'Không thể xóa khối. Vui lòng thử lại.');
      showToast(msg, 'error');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] px-4">
        <Card large className="max-w-md w-full p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center mb-4 text-rose-600 mx-auto">
            <BanIcon className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-ink mb-2">
            Bạn không có quyền truy cập Quản lý khối
          </h2>
          <p className="text-sm text-ink-secondary mb-6 leading-relaxed">
            Chức năng cấu hình danh mục khối chương trình chỉ dành riêng cho Quản trị cấp cao (SuperAdmin).
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <PrimaryButton type="button" onClick={() => navigate('/')}>
              Quay lại Tổng quan
            </PrimaryButton>
            <SecondaryButton type="button" onClick={() => navigate('/courses')}>
              Xem Khóa học
            </SecondaryButton>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toast && (
        <div
          role="status"
          className={`toast-panel fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-full shadow-modal text-sm font-medium ${
            toast.type === 'error' ? 'bg-rose-600 text-white' : 'bg-teal text-white'
          }`}
        >
          {toast.type === 'error' ? (
            <XCircleIcon className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircleIcon className="h-4 w-4 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      <PageHeader
        icon={BlocksIcon}
        title="Quản lý khối"
        description="Cấu hình danh mục khối chương trình, thứ tự hiển thị và trạng thái sử dụng toàn hệ thống."
        actions={
          <PrimaryButton type="button" onClick={handleOpenCreate}>
            <PlusIcon className="h-4 w-4 shrink-0" />
            <span>Thêm khối mới</span>
          </PrimaryButton>
        }
      />

      {/* Thống kê nhanh */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-4 border-l-4 border-l-teal">
          <p className="text-xs font-medium text-ink-secondary">Tổng số khối</p>
          <p className="mt-1 text-2xl font-bold text-ink tabular-nums">{stats.total}</p>
        </Card>
        <Card className="p-4 border-l-4 border-l-emerald-600">
          <p className="text-xs font-medium text-ink-secondary">Đang hiển thị</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{stats.active}</p>
        </Card>
        <Card className="p-4 border-l-4 border-l-amber-500">
          <p className="text-xs font-medium text-ink-secondary">Đang ẩn</p>
          <p className="mt-1 text-2xl font-bold text-ink-secondary tabular-nums">{stats.inactive}</p>
        </Card>
      </div>

      {/* Bảng / Cards danh sách khối */}
      <Card className="overflow-hidden">
        {error && (
          <div className="p-4 bg-rose-50 border-b border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangleIcon className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <SecondaryButton type="button" onClick={refreshBlocks} className="px-3 py-1.5 text-xs">
              Thử lại
            </SecondaryButton>
          </div>
        )}

        {loading && blocks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-ink-muted">
            <div className="w-8 h-8 border-3 border-teal border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-sm font-medium">Đang tải danh sách khối...</p>
          </div>
        ) : blocks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-16 h-16 rounded-full bg-surface-subtle border border-line flex items-center justify-center mb-3 text-teal">
              <BlocksIcon className="h-7 w-7" />
            </div>
            <h3 className="text-base font-bold text-ink">Chưa có khối nào</h3>
            <p className="text-xs text-ink-secondary mt-1 max-w-sm">
              Thêm khối đầu tiên để phân loại khóa học, lớp học và thống kê học viên theo khối.
            </p>
            <PrimaryButton type="button" onClick={handleOpenCreate} className="mt-4">
              <PlusIcon className="h-4 w-4 shrink-0" />
              <span>Thêm khối mới</span>
            </PrimaryButton>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">Thứ tự</th>
                    <th className="px-4 py-3">Mã khối</th>
                    <th className="px-4 py-3">Tên hiển thị</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Đang dùng</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {blocks.map((block, index) => {
                    const isActive = block.isActive !== false;
                    const courseCount = Number(block.courseCount || 0);
                    const classCount = Number(block.classCount || 0);
                    const inUse = courseCount > 0 || classCount > 0;
                    const isBusy = busyId === block.id || reordering;

                    return (
                      <tr
                        key={block.id}
                        className={`transition-colors hover:bg-mint-canvas/50 ${
                          !isActive ? 'bg-surface-subtle/40 opacity-85' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex min-w-[28px] justify-center rounded-lg bg-surface-subtle border border-line px-2 py-1 text-xs font-bold text-ink tabular-nums">
                              {block.sortOrder ?? index + 1}
                            </span>
                            <IconButton
                              title="Đưa lên"
                              disabled={isBusy || index === 0}
                              onClick={() => handleMove(index, -1)}
                              className="h-7 w-7"
                            >
                              <ArrowUpIcon className="h-3.5 w-3.5" />
                            </IconButton>
                            <IconButton
                              title="Đưa xuống"
                              disabled={isBusy || index === blocks.length - 1}
                              onClick={() => handleMove(index, 1)}
                              className="h-7 w-7"
                            >
                              <ArrowDownIcon className="h-3.5 w-3.5" />
                            </IconButton>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={getBlockBadgeVariant(block.code)}>
                            Khối {block.code}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-semibold text-ink">{block.name}</td>
                        <td className="px-4 py-3">
                          {isActive ? (
                            <Badge variant="emerald">Đang hiện</Badge>
                          ) : (
                            <Badge variant="neutral">Đã ẩn</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-ink-secondary">
                          <div className="flex flex-wrap items-center gap-2 tabular-nums">
                            <span className="rounded-full bg-surface-subtle border border-line px-2.5 py-0.5 font-medium text-ink">
                              {courseCount} khóa học
                            </span>
                            <span className="rounded-full bg-surface-subtle border border-line px-2.5 py-0.5 font-medium text-ink">
                              {classCount} lớp học
                            </span>
                          </div>
                          {inUse && (
                            <p className="mt-1 text-[11px] text-ink-muted">
                              Đang được sử dụng — chỉ có thể ẩn, không xóa hẳn.
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <SecondaryButton
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleActive(block)}
                              className="px-3 py-1.5 text-xs"
                              title={isActive ? 'Ẩn khối khỏi lựa chọn gán mới' : 'Hiện lại khối'}
                            >
                              {isActive ? (
                                <>
                                  <LockIcon className="h-3.5 w-3.5 shrink-0" />
                                  <span>Ẩn</span>
                                </>
                              ) : (
                                <>
                                  <UnlockIcon className="h-3.5 w-3.5 shrink-0" />
                                  <span>Hiện</span>
                                </>
                              )}
                            </SecondaryButton>

                            <IconButton
                              title="Sửa thông tin khối"
                              disabled={isBusy}
                              onClick={() => handleOpenEdit(block)}
                            >
                              <EditIcon className="h-4 w-4" />
                            </IconButton>

                            <IconButton
                              variant="danger"
                              title={
                                inUse
                                  ? `Không thể xóa vì đang có ${courseCount} khóa học và ${classCount} lớp học sử dụng. Chỉ có thể ẩn khối.`
                                  : 'Xóa hẳn khối này'
                              }
                              disabled={isBusy || inUse}
                              onClick={() => setDeleteTarget(block)}
                            >
                              <TrashIcon className="h-4 w-4" />
                            </IconButton>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="block md:hidden divide-y divide-line/60">
              {blocks.map((block, index) => {
                const isActive = block.isActive !== false;
                const courseCount = Number(block.courseCount || 0);
                const classCount = Number(block.classCount || 0);
                const inUse = courseCount > 0 || classCount > 0;
                const isBusy = busyId === block.id || reordering;

                return (
                  <div
                    key={block.id}
                    className={`p-4 space-y-3 ${!isActive ? 'bg-surface-subtle/50' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={getBlockBadgeVariant(block.code)}>
                            Khối {block.code}
                          </Badge>
                          {isActive ? (
                            <Badge variant="emerald">Đang hiện</Badge>
                          ) : (
                            <Badge variant="neutral">Đã ẩn</Badge>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-ink">{block.name}</h3>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="rounded-lg bg-surface-subtle border border-line px-2 py-1 text-xs font-bold text-ink tabular-nums">
                          #{block.sortOrder ?? index + 1}
                        </span>
                        <IconButton
                          title="Đưa lên"
                          disabled={isBusy || index === 0}
                          onClick={() => handleMove(index, -1)}
                          className="h-8 w-8"
                        >
                          <ArrowUpIcon className="h-3.5 w-3.5" />
                        </IconButton>
                        <IconButton
                          title="Đưa xuống"
                          disabled={isBusy || index === blocks.length - 1}
                          onClick={() => handleMove(index, 1)}
                          className="h-8 w-8"
                        >
                          <ArrowDownIcon className="h-3.5 w-3.5" />
                        </IconButton>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                      <span className="rounded-full bg-surface-subtle border border-line px-2.5 py-0.5 font-medium text-ink">
                        {courseCount} khóa học
                      </span>
                      <span className="rounded-full bg-surface-subtle border border-line px-2.5 py-0.5 font-medium text-ink">
                        {classCount} lớp học
                      </span>
                    </div>

                    {inUse && (
                      <p className="text-[11px] text-ink-muted">
                        Đang có khóa học / lớp học sử dụng — chỉ có thể ẩn khối, không thể xóa hẳn.
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <SecondaryButton
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleActive(block)}
                        className="px-3 py-1.5 text-xs"
                      >
                        {isActive ? 'Ẩn khối' : 'Hiện khối'}
                      </SecondaryButton>
                      <IconButton
                        title="Sửa thông tin khối"
                        disabled={isBusy}
                        onClick={() => handleOpenEdit(block)}
                      >
                        <EditIcon className="h-4 w-4" />
                      </IconButton>
                      <IconButton
                        variant="danger"
                        title={
                          inUse
                            ? 'Khối đang được sử dụng — chỉ ẩn được, không thể xóa hẳn'
                            : 'Xóa hẳn khối'
                        }
                        disabled={isBusy || inUse}
                        onClick={() => setDeleteTarget(block)}
                      >
                        <TrashIcon className="h-4 w-4" />
                      </IconButton>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Card>

      {/* Modal Thêm / Sửa khối */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-teal-deep/45 backdrop-blur-[2px] p-4"
          onClick={handleCloseModal}
        >
          <div
            className="w-full max-w-md rounded-card-lg border border-line bg-surface shadow-modal overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line bg-surface-subtle px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold-soft text-teal">
                  <BlocksIcon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-ink">
                    {editingBlock ? `Sửa khối ${editingBlock.code}` : 'Thêm khối mới'}
                  </h2>
                  <p className="text-xs text-ink-secondary">
                    {editingBlock
                      ? 'Cập nhật tên hiển thị, thứ tự và trạng thái khối'
                      : 'Tạo khối chương trình mới cho toàn hệ thống'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                disabled={submitting}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-surface hover:text-ink cursor-pointer"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {submitError && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2">
                  <AlertTriangleIcon className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">
                  Mã khối <span className="text-rose-600">*</span>
                </label>
                <InputPill
                  type="text"
                  maxLength={20}
                  placeholder="VD: A, B, F, K1..."
                  value={formData.code}
                  disabled={Boolean(editingBlock) || submitting}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))
                  }
                  className="font-mono uppercase"
                />
                {editingBlock && (
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Mã khối được giữ nguyên sau khi tạo để đảm bảo đồng bộ dữ liệu.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">
                  Tên hiển thị <span className="text-rose-600">*</span>
                </label>
                <InputPill
                  type="text"
                  maxLength={100}
                  placeholder="VD: Học tập, Nền tảng, Năng khiếu..."
                  value={formData.name}
                  disabled={submitting}
                  onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1.5">
                    Thứ tự hiển thị
                  </label>
                  <InputPill
                    type="number"
                    min={0}
                    step={1}
                    value={formData.sortOrder}
                    disabled={submitting}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, sortOrder: e.target.value }))
                    }
                  />
                </div>

                <div className="sm:pt-5">
                  <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(formData.isActive)}
                      disabled={submitting}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, isActive: e.target.checked }))
                      }
                      className="h-4 w-4 rounded border-line text-teal focus:ring-gold"
                    />
                    <span className="text-xs font-semibold text-ink">
                      Đang hiện (cho phép gán mới)
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-line">
                <SecondaryButton type="button" onClick={handleCloseModal} disabled={submitting}>
                  Hủy
                </SecondaryButton>
                <PrimaryButton type="submit" disabled={submitting}>
                  {submitting
                    ? 'Đang lưu...'
                    : editingBlock
                    ? 'Lưu thay đổi'
                    : 'Thêm khối'}
                </PrimaryButton>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal xác nhận xóa */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Xóa khối ${deleteTarget?.code || ''}?`}
        message={`Bạn có chắc muốn xóa hẳn khối "${deleteTarget?.code} — ${deleteTarget?.name}"? Thao tác này không thể hoàn tác.`}
        confirmText={deleting ? 'Đang xóa...' : 'Xóa hẳn'}
        variant="danger"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </div>
  );
}
