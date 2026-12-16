import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  createHomework,
  fetchTeacherClasses,
  uploadHomeworkFile,
} from '@/api/academicApi';
import {
  AlertTriangleOutlineIcon,
  CheckOutlineIcon,
  ChevronLeftOutlineIcon,
  CloseOutlineIcon,
  FileTextOutlineIcon,
  RefreshOutlineIcon,
  UploadOutlineIcon,
} from '@/components/icons';
import {
  Card,
  PrimaryButton,
  SecondaryButton,
} from '@/components/ui';
import type { ClassDto } from '@/types/academic';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT = /\.(jpg|jpeg|png|webp|pdf|doc|docx|xls|xlsx)$/i;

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

export default function TeacherHomeworkCreatePage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [classes, setClasses] = useState<ClassDto[]>([]);
  const [classesLoading, setClassesLoading] = useState(true);
  const [classesError, setClassesError] = useState<string | null>(null);

  const [classId, setClassId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');

  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadClasses = useCallback(async () => {
    setClassesLoading(true);
    setClassesError(null);
    try {
      const list = await fetchTeacherClasses();
      setClasses(list);
      if (list.length === 1) {
        setClassId(String(list[0].id));
      }
    } catch (err: any) {
      setClassesError(
        extractApiErrorMessage(err, 'Không tải được danh sách lớp dạy.')
      );
    } finally {
      setClassesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadClasses();
  }, [loadClasses]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    if (!ALLOWED_EXT.test(file.name || '')) {
      setUploadError(
        'Định dạng tệp không hợp lệ. Chỉ chấp nhận ảnh (JPG, PNG, WEBP) hoặc tài liệu (PDF, DOC, DOCX, XLS, XLSX).'
      );
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError('Dung lượng tệp tối đa 5MB.');
      return;
    }

    setUploading(true);
    try {
      const url = await uploadHomeworkFile(file);
      setAttachmentUrl(url);
      setAttachmentName(file.name);
    } catch (err: any) {
      setUploadError(
        extractApiErrorMessage(err, 'Tải tệp đính kèm thất bại.')
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const parsedClassId = Number(classId);
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();

    if (!Number.isInteger(parsedClassId) || parsedClassId <= 0) {
      setSubmitError('Vui lòng chọn lớp cần giao bài tập.');
      return;
    }
    if (!trimmedTitle) {
      setSubmitError('Vui lòng nhập tiêu đề bài tập.');
      return;
    }
    if (trimmedTitle.length > 200) {
      setSubmitError('Tiêu đề bài tập không được vượt quá 200 ký tự.');
      return;
    }
    if (trimmedDesc.length > 1000) {
      setSubmitError('Mô tả bài tập không được vượt quá 1000 ký tự.');
      return;
    }

    let dueDateIso: string | null = null;
    if (dueDate.trim()) {
      const parsed = new Date(`${dueDate.trim()}T23:59:59+07:00`);
      if (!Number.isNaN(parsed.getTime())) {
        dueDateIso = parsed.toISOString();
      }
    }

    setSubmitting(true);
    try {
      const res = await createHomework({
        classId: parsedClassId,
        title: trimmedTitle,
        description: trimmedDesc || null,
        attachmentUrl: attachmentUrl || null,
        dueDate: dueDateIso,
      });

      navigate('/teacher/homeworks', {
        replace: true,
        state: {
          createSuccess:
            res?.message || 'Tạo bài tập thành công và đã giao cho học viên!',
        },
      });
    } catch (err: any) {
      setSubmitError(
        extractApiErrorMessage(
          err,
          'Không thể tạo bài tập. Vui lòng thử lại.'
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
        onClick={() => navigate('/teacher/homeworks')}
        className="inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-teal hover:underline cursor-pointer"
      >
        <ChevronLeftOutlineIcon className="h-4 w-4" />
        <span>Quay lại danh sách bài tập</span>
      </button>

      <div>
        <h2 className="text-lg font-bold text-ink">Tạo bài tập mới</h2>
        <p className="mt-0.5 text-xs text-ink-secondary">
          Bài tập sẽ được tự động giao cho toàn bộ học viên đang học trong lớp.
        </p>
      </div>

      <Card className="p-4">
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Chọn lớp */}
          <div>
            <label
              htmlFor="hw-class"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Lớp học <span className="text-rose-600">*</span>
            </label>
            {classesError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                <p>{classesError}</p>
                <button
                  type="button"
                  onClick={loadClasses}
                  className="mt-1.5 inline-flex items-center gap-1 font-semibold underline cursor-pointer"
                >
                  <RefreshOutlineIcon className="h-3.5 w-3.5" />
                  Tải lại danh sách lớp
                </button>
              </div>
            ) : (
              <select
                id="hw-class"
                required
                value={classId}
                onChange={(e) => {
                  setClassId(e.target.value);
                  setSubmitError(null);
                }}
                disabled={classesLoading || submitting}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
              >
                <option value="">
                  {classesLoading
                    ? 'Đang tải danh sách lớp...'
                    : '-- Chọn lớp học --'}
                </option>
                {classes.map((cls) => (
                  <option key={cls.id} value={String(cls.id)}>
                    {cls.className}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Tiêu đề */}
          <div>
            <label
              htmlFor="hw-title"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Tiêu đề bài tập <span className="text-rose-600">*</span>
            </label>
            <input
              id="hw-title"
              type="text"
              maxLength={200}
              required
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setSubmitError(null);
              }}
              placeholder="Ví dụ: Luyện viết chữ nhóm nét cong tròn"
              disabled={submitting}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            />
          </div>

          {/* Mô tả */}
          <div>
            <label
              htmlFor="hw-desc"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Mô tả / Yêu cầu{' '}
              <span className="font-normal text-ink-muted">(tùy chọn)</span>
            </label>
            <textarea
              id="hw-desc"
              rows={4}
              maxLength={1000}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setSubmitError(null);
              }}
              placeholder="Nhập hướng dẫn làm bài cho học viên..."
              disabled={submitting}
              className="w-full resize-none rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            />
          </div>

          {/* Hạn nộp */}
          <div>
            <label
              htmlFor="hw-due-date"
              className="mb-1 block text-xs font-semibold text-ink-secondary"
            >
              Hạn nộp{' '}
              <span className="font-normal text-ink-muted">(tùy chọn)</span>
            </label>
            <input
              id="hw-due-date"
              type="date"
              value={dueDate}
              onChange={(e) => {
                setDueDate(e.target.value);
                setSubmitError(null);
              }}
              disabled={submitting}
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink outline-none focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-subtle"
            />
          </div>

          {/* Đính kèm file */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink-secondary">
              Tệp đính kèm{' '}
              <span className="font-normal text-ink-muted">(tùy chọn)</span>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,.xls,.xlsx"
              onChange={handleFileChange}
              className="hidden"
            />

            {attachmentUrl ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-800">
                <div className="flex min-w-0 items-center gap-2">
                  <CheckOutlineIcon className="h-4 w-4 shrink-0 text-emerald-600" />
                  <FileTextOutlineIcon className="h-4 w-4 shrink-0 text-teal" />
                  <span className="truncate font-medium">
                    {attachmentName || 'Đã tải lên tệp đính kèm'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttachmentUrl(null);
                    setAttachmentName(null);
                  }}
                  aria-label="Xóa tệp đính kèm"
                  disabled={submitting}
                  className="shrink-0 p-1 text-emerald-700 hover:text-rose-600 cursor-pointer"
                >
                  <CloseOutlineIcon className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <SecondaryButton
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading || submitting}
                className="w-full min-h-[40px] py-2 text-xs"
              >
                <UploadOutlineIcon className="h-4 w-4" />
                <span>
                  {uploading ? 'Đang tải tệp lên...' : 'Chọn tệp đính kèm'}
                </span>
              </SecondaryButton>
            )}

            <p className="mt-1 text-[11px] text-ink-muted">
              Hỗ trợ ảnh (JPG, PNG, WEBP) hoặc tài liệu (PDF, DOC, DOCX, XLS, XLSX), tối đa 5MB.
            </p>

            {uploadError && (
              <p className="mt-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {uploadError}
              </p>
            )}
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
            disabled={submitting || uploading || classesLoading}
            className="w-full"
          >
            {submitting ? 'Đang tạo bài tập...' : 'Tạo bài tập'}
          </PrimaryButton>
        </form>
      </Card>
    </div>
  );
}
