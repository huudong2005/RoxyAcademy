import React from 'react';
import {
  AwardOutlineIcon,
  BookOutlineIcon,
  MessageCircleOutlineIcon,
} from '@/components/icons';
import TeacherTopBar from '@/components/TeacherTopBar';
import { Badge, Card } from '@/components/ui';

export type TeacherPlaceholderSection = 'homeworks' | 'evaluations' | 'messages';

interface TeacherPlaceholderPageProps {
  section: TeacherPlaceholderSection;
}

const SECTION_META: Record<
  TeacherPlaceholderSection,
  {
    eyebrow: string;
    title: string;
    description: string;
    Icon: React.ComponentType<{ className?: string }>;
    showTopBar: boolean;
  }
> = {
  homeworks: {
    eyebrow: 'QUẢN LÝ BÀI TẬP',
    title: 'Bài tập',
    description:
      'Giao bài tập về nhà, theo dõi tình trạng nộp bài và chấm điểm cho học viên ngay trên Zalo.',
    Icon: BookOutlineIcon,
    showTopBar: false,
  },
  evaluations: {
    eyebrow: 'ĐÁNH GIÁ HỌC VIÊN',
    title: 'Đánh giá',
    description:
      'Ghi nhận nhận xét định kỳ hàng tháng về tiến bộ của học viên trong các lớp bạn phụ trách.',
    Icon: AwardOutlineIcon,
    showTopBar: false,
  },
  messages: {
    eyebrow: 'TRAO ĐỔI TRỰC TIẾP',
    title: 'Tin nhắn',
    description:
      'Nhắn tin trao đổi nhanh với phụ huynh và quản lý cơ sở Roxy Academy.',
    Icon: MessageCircleOutlineIcon,
    showTopBar: true,
  },
};

export default function TeacherPlaceholderPage({
  section,
}: TeacherPlaceholderPageProps) {
  const { eyebrow, title, description, Icon, showTopBar } =
    SECTION_META[section];

  return (
    <div className="tab-content mx-auto w-full max-w-lg space-y-4 px-4 pt-4 pb-28">
      {showTopBar && <TeacherTopBar />}

      <Card large className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
              {eyebrow}
            </p>
            <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink">
              {title}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
              {description}
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </Card>

      <Card className="p-6 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-gold/40 bg-gold-soft text-teal">
          <Icon className="h-6 w-6" />
        </div>
        <Badge variant="gold" className="mb-2">
          Sắp có
        </Badge>
        <h3 className="text-base font-bold text-ink">
          Tính năng {title} sắp ra mắt
        </h3>
        <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-ink-secondary">
          Chức năng này đang được hoàn thiện cho giáo viên Roxy Academy và sẽ sớm mở trong bản cập nhật tiếp theo.
        </p>
      </Card>
    </div>
  );
}
