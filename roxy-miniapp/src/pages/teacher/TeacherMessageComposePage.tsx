import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchMessageRecipients, sendMessage } from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  ChevronLeftOutlineIcon,
  RefreshOutlineIcon,
} from '@/components/icons';
import { Card, PrimaryButton } from '@/components/ui';
import type { MessageRecipientsDto } from '@/types/academic';

type TargetMode = 'user' | 'class';

const MAX_CONTENT_LEN = 2000;

function getRoleLabel(role: string): string {
  switch (role) {
    case 'SuperAdmin':
      return 'Quản trị viên';
    case 'BranchManager':
      return 'Quản lý cơ sở';
    case 'Parent':
      return 'Phụ huynh';
    case 'Student':
      return 'Học viên';
    case 'Teacher':
      return 'Giáo viên';
    default:
      return role;
  }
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

export default function TeacherMessageComposePage() {
  const navigate = useNavigate();

  const [recipients, setRecipients] = useState<MessageRecipientsDto>({
    users: [],
    classes: [],
  });
  const [loadingRecipients, setLoadingRecipients] = useState(true);
  const [recipientsError, setRecipientsError] = useState<string | null>(null);

  const [mode, setMode] = useState<TargetMode>('user');
  const [receiverId, setReceiverId] = useState<string>('');
  const [classId, setClassId] = useState<string>('');
  const [content, setContent] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadRecipients = useCallback(async () => {
    setLoadingRecipients(true);
    setRecipientsError(null);
    try {
      const data = await fetchMessageRecipients();
      setRecipients(data);
    } catch (err: any) {
      setRecipientsError(
        extractApiErrorMessage(err, 'Không tải được danh sách người nhận.')
      );
    } finally {
      setLoadingRecipients(false);
    }
  }, []);

  useEffect(() => {
    loadRecipients();
  }, [loadRecipients]);

  const handleSwitchMode = (nextMode: TargetMode) => {
    setMode(nextMode);
    // Đảm bảo không bao giờ giữ giá trị của chế độ còn lại
    if (nextMode === 'user') {
      setClassId('');
    } else {
      setReceiverId('');
    }
    setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const trimmedContent = content.trim();
    if (!trimmedContent) {
      setSubmitError('Vui lòng nhập nội dung tin nhắn.');
      return;
    }
    if (trimmedContent.length > MAX_CONTENT_LEN) {
      setSubmitError(
        `Nội dung tin nhắn không được vượt quá ${MAX_CONTENT_LEN} ký tự.`
      );
      return;
    }

    let payloadReceiverId: number | null = null;
    let payloadClassId: number | null = null;

    if (mode === 'user') {
      const parsed = Number(receiverId);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        setSubmitError('Vui lòng chọn người nhận.');
        return;
      }
      payloadReceiverId = parsed;
    } else {
      const parsed = Number(classId);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        setSubmitError('Vui lòng chọn lớp học cần gửi thông báo.');
        return;
      }
      payloadClassId = parsed;
    }

    setSubmitting(true);
    try {
      const res = await sendMessage({
        receiverId: payloadReceiverId,
        classId: payloadClassId,
        content: trimmedContent,
      });

      navigate('/teacher/messages', {
        replace: true,
        state: {
          sendSuccess: res?.message || 'Gửi tin nhắn thành công!',
          initialTab: 'outbox',
        },
      });
    } catch (err: any) {
      setSubmitError(
        extractApiErrorMessage(err, 'Không thể gửi tin nhắn. Vui lòng thử lại.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="tab-content mx-auto flex w-full max-w-lg flex-col gap-4 px-4 pb-28 pt-4">
      <button
        type="button"
        onClick={() => navigate('/teacher/messages')}
        className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
      >
        <ChevronLeftOutlineIcon className="h-4 w-4" />
        <span>Quay lại tin nhắn</span>
      </button>

      <div>
        <h2 className="text-lg font-bold text-ink">Soạn tin nhắn</h2>
        <p className="mt-0.5 text-xs text-ink-secondary">
          Gửi tin nhắn đích danh đến quản lý / phụ huynh hoặc gửi thông báo chung cho lớp.
        </p>
      </div>

      <Card className="p-4">
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Chọn chế độ gửi: Cá nhân vs Thông báo lớp */}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-ink-secondary">
              Hình thức gửi
            </p>
            <div
              role="radiogroup"
              aria-label="Chọn hình thức gửi tin nhắn"
              className="grid grid-cols-2 gap-1.5 rounded-pill border border-line bg-surface-subtle p-1"
            >
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'user'}
                disabled={submitting}
                onClick={() => handleSwitchMode('user')}
                className={`min-h-[38px] rounded-pill px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'user'
                    ? 'bg-teal text-white shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Cá nhân
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'class'}
                disabled={submitting}
                onClick={() => handleSwitchMode('class')}
                className={`min-h-[38px] rounded-pill px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'class'
                    ? 'bg-teal text-white shadow-xs'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Thông báo lớp
              </button>
            </div>
          </div>

          {/* Dropdown chọn người nhận hoặc lớp */}
          {recipientsError ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <p>{recipientsError}</p>
              <button
                type="button"
                onClick={loadRecipients}
                className="mt-1.5 inline-flex items-center gap-1 font-semibold underline cursor-pointer"
              >
                <RefreshOutlineIcon className="h-3.5 w-3.5" />
                Tải lại danh sách
              </button>
            </div>
          ) : mode === 'user' ? (
            <div>
              <label
                htmlFor="msg-receiver"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Người nhận <span className="text-rose-600">*</span>
              </label>
              <select
                id="msg-receiver"
                required
                value={receiverId}
                onChange={(e) => {
                  setReceiverId(e.target.value);
                  setSubmitError(null);
                }}
                disabled={loadingRecipients || submitting}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              >
                <option value="">
                  {loadingRecipients
                    ? 'Đang tải danh sách người nhận...'
                    : '-- Chọn người nhận --'}
                </option>
                {recipients.users.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.fullName} ({getRoleLabel(u.role)}
                    {u.branchName ? ` - ${u.branchName}` : ''})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label
                htmlFor="msg-class"
                className="mb-1 block text-xs font-semibold text-ink-secondary"
              >
                Lớp nhận thông báo <span className="text-rose-600">*</span>
              </label>
              <select
                id="msg-class"
                required
                value={classId}
                onChange={(e) => {
                  setClassId(e.target.value);
                  setSubmitError(null);
                }}
                disabled={loadingRecipients || submitting}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              >
                <option value="">
                  {loadingRecipients
                    ? 'Đang tải danh sách lớp...'
                    : '-- Chọn lớp học --'}
                </option>
                {recipients.classes.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.className}
                    {c.branchName ? ` - ${c.branchName}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Nội dung */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="msg-content"
                className="text-xs font-semibold text-ink-secondary"
              >
                Nội dung tin nhắn <span className="text-rose-600">*</span>
              </label>
              <span className="text-[11px] text-ink-muted tabular-nums">
                {content.length}/{MAX_CONTENT_LEN}
              </span>
            </div>
            <textarea
              id="msg-content"
              rows={5}
              maxLength={MAX_CONTENT_LEN}
              required
              value={content}
              disabled={submitting}
              onChange={(e) => {
                setContent(e.target.value);
                setSubmitError(null);
              }}
              placeholder="Nhập nội dung cần trao đổi hoặc thông báo..."
              className="w-full resize-none rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            />
          </div>

          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            >
              <AlertTriangleOutlineIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{submitError}</span>
            </div>
          )}

          <PrimaryButton
            type="submit"
            disabled={submitting || loadingRecipients}
            className="w-full"
          >
            {submitting ? 'Đang gửi tin nhắn...' : 'Gửi tin nhắn'}
          </PrimaryButton>
        </form>
      </Card>
    </div>
  );
}
