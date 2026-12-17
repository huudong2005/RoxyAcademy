import React, { useEffect, useMemo, useState } from 'react';
import logoRoxy from '@/assets/logo-roxy-v2.svg';

type CourseCoverVariant = 'card' | 'hero' | 'thumb';

interface CourseCoverImageProps {
  imageUrl?: string | null;
  courseName: string;
  variant?: CourseCoverVariant;
  className?: string;
}

function resolveCourseImageUrl(rawUrl?: string | null): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return null;

  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }

  const apiBase =
    import.meta.env.VITE_API_BASE_URL || 'https://api.roxy.edu.vn/api';
  const origin = apiBase.replace(/\/api\/?$/i, '').replace(/\/+$/, '');
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${origin}${normalizedPath}`;
}

export default function CourseCoverImage({
  imageUrl,
  courseName,
  variant = 'card',
  className = '',
}: CourseCoverImageProps) {
  const resolvedSrc = useMemo(
    () => resolveCourseImageUrl(imageUrl),
    [imageUrl]
  );
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [resolvedSrc]);

  const showImage = Boolean(resolvedSrc) && !hasError;

  if (variant === 'thumb') {
    return (
      <div
        className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-gold/40 bg-gradient-to-br from-gold-soft via-surface to-mint-canvas ${className}`}
      >
        {showImage ? (
          <img
            src={resolvedSrc!}
            alt={courseName}
            loading="lazy"
            onError={() => setHasError(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center p-1.5">
            <img
              src={logoRoxy}
              alt="Roxy Academy"
              className="h-full w-full object-contain"
            />
          </div>
        )}
      </div>
    );
  }

  const aspectClass = variant === 'hero' ? 'aspect-[16/10]' : 'aspect-[16/9]';

  return (
    <div
      className={`relative w-full overflow-hidden bg-gradient-to-br from-gold-soft via-surface-subtle to-mint-canvas ${aspectClass} ${className}`}
    >
      {showImage ? (
        <img
          src={resolvedSrc!}
          alt={courseName}
          loading={variant === 'hero' ? 'eager' : 'lazy'}
          onError={() => setHasError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="relative flex h-full w-full flex-col items-center justify-center px-6 text-center select-none">
          {/* Họa tiết nền thương hiệu nhẹ */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-gold/15 blur-xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-10 -left-8 h-32 w-32 rounded-full bg-teal/10 blur-xl"
          />
          <img
            src={logoRoxy}
            alt="Roxy Academy"
            className={`relative z-10 w-auto object-contain ${
              variant === 'hero' ? 'h-14' : 'h-11'
            }`}
          />
          <p className="relative z-10 mt-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-teal/80">
            Roxy Academy
          </p>
        </div>
      )}
    </div>
  );
}
