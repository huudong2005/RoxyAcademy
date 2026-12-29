import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';

const BADGE_VARIANTS = {
  gold: 'bg-gold-soft text-teal border-gold/40',
  teal: 'bg-teal text-white border-teal',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  neutral: 'bg-surface-subtle text-ink-secondary border-line',
};

const STAT_ACCENTS = {
  teal: 'border-l-4 border-l-teal',
  gold: 'border-l-4 border-l-gold',
  emerald: 'border-l-4 border-l-emerald-600',
  amber: 'border-l-4 border-l-amber-500',
};

const STAT_ICON_BADGES = {
  teal: 'bg-teal/10 text-teal',
  gold: 'bg-gold-soft text-teal',
  emerald: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-700',
};

/** Nút hành động chính: nền vàng gold, chữ teal đậm (đạt chuẩn tương phản WCAG). */
export function PrimaryButton({
  as: Component = 'button',
  type,
  className = '',
  children,
  ...props
}) {
  const resolvedType = Component === 'button' ? (type ?? 'button') : type;
  return (
    <Component
      type={resolvedType}
      className={`inline-flex items-center justify-center gap-2 rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-teal shadow-xs hover:bg-gold-hover active:bg-gold-active active:scale-[0.98] transition-[transform,background-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 focus-visible:ring-offset-1 disabled:opacity-60 disabled:pointer-events-none cursor-pointer ${className}`}
      {...props}
    >
      {children}
    </Component>
  );
}

/** Nút hành động phụ: nền trắng, viền mảnh, chữ teal. */
export function SecondaryButton({
  as: Component = 'button',
  type,
  className = '',
  children,
  ...props
}) {
  const resolvedType = Component === 'button' ? (type ?? 'button') : type;
  return (
    <Component
      type={resolvedType}
      className={`inline-flex items-center justify-center gap-2 rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-medium text-teal shadow-xs hover:bg-mint-canvas hover:border-line-strong active:scale-[0.98] transition-[transform,background-color,border-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/40 focus-visible:ring-offset-1 disabled:opacity-60 disabled:pointer-events-none cursor-pointer ${className}`}
      {...props}
    >
      {children}
    </Component>
  );
}

const ICON_BUTTON_VARIANTS = {
  neutral: 'bg-gold-soft/70 border-gold/30 text-teal hover:bg-gold-soft hover:border-gold/50',
  danger: 'bg-rose-50/60 border-rose-200/70 text-rose-600 hover:bg-rose-100 hover:border-rose-300',
};

/** Nút icon tròn gọn cho cột thao tác trong bảng. */
export function IconButton({
  variant = 'neutral',
  type = 'button',
  title,
  className = '',
  children,
  ...props
}) {
  const variantClass = ICON_BUTTON_VARIANTS[variant] || ICON_BUTTON_VARIANTS.neutral;
  const ariaLabel = props['aria-label'] || title;
  return (
    <button
      type={type}
      title={title}
      aria-label={ariaLabel}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-full border active:scale-95 transition-[transform,background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 focus-visible:ring-offset-1 disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${variantClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

/** Ô nhập dạng pill 1 dòng. */
export function InputPill({ className = '', ...props }) {
  return (
    <input
      className={`w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:cursor-not-allowed ${className}`}
      {...props}
    />
  );
}

/** Dropdown tự vẽ đồng bộ hoàn toàn hệ Teal & Gold, thay thế <select> hệ điều hành. */
export function CustomSelect({
  id,
  options = [],
  value,
  onChange,
  disabled = false,
  className = '',
  wrapperClassName = 'w-full',
  placeholder,
  ariaLabel,
  'aria-label': ariaLabelAttr,
  title,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const listboxRef = useRef(null);
  const optionRefs = useRef([]);

  const normalizedValue = String(value ?? '');
  const selectedIndex = options.findIndex((opt) => String(opt.value) === normalizedValue);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;
  const resolvedAriaLabel = ariaLabelAttr ?? ariaLabel;

  const computeMenuPosition = () => {
    if (!triggerRef.current) return null;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const shouldOpenUpward = spaceBelow < 250 && rect.top > spaceBelow;
    if (shouldOpenUpward) {
      return {
        left: rect.left,
        width: rect.width,
        bottom: window.innerHeight - rect.top + 6,
      };
    }
    return {
      left: rect.left,
      width: rect.width,
      top: rect.bottom + 6,
    };
  };

  const findNextEnabledIndex = (startIndex, step) => {
    if (!options.length) return -1;
    let idx = startIndex;
    for (let i = 0; i < options.length; i += 1) {
      idx = (idx + step + options.length) % options.length;
      if (!options[idx]?.disabled) return idx;
    }
    return -1;
  };

  const openMenu = () => {
    if (disabled) return;
    const pos = computeMenuPosition();
    if (pos) setMenuStyle(pos);
    let initialIdx = selectedIndex >= 0 && !options[selectedIndex]?.disabled ? selectedIndex : -1;
    if (initialIdx === -1) {
      initialIdx = options.findIndex((opt) => !opt.disabled);
    }
    setHighlightedIndex(initialIdx);
    setIsOpen(true);
  };

  const closeMenu = (restoreFocus = false) => {
    setIsOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const handleSelect = (opt) => {
    if (!opt || opt.disabled) return;
    onChange?.(opt.value);
    closeMenu(true);
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const handlePointerDown = (event) => {
      if (
        !containerRef.current?.contains(event.target) &&
        !listboxRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };
    const handleReposition = () => {
      const pos = computeMenuPosition();
      if (pos) setMenuStyle(pos);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('scroll', handleReposition, { capture: true, passive: true });
    window.addEventListener('resize', handleReposition);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('scroll', handleReposition, { capture: true });
      window.removeEventListener('resize', handleReposition);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return;
    optionRefs.current[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, highlightedIndex]);

  const handleKeyDown = (event) => {
    if (disabled) return;
    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault();
        if (!isOpen) {
          openMenu();
        } else {
          setHighlightedIndex((prev) => findNextEnabledIndex(prev < 0 ? -1 : prev, 1));
        }
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        if (!isOpen) {
          openMenu();
        } else {
          setHighlightedIndex((prev) => findNextEnabledIndex(prev < 0 ? 0 : prev, -1));
        }
        break;
      }
      case 'Enter': {
        if (isOpen) {
          event.preventDefault();
          const opt = options[highlightedIndex];
          if (opt && !opt.disabled) {
            handleSelect(opt);
          }
        }
        break;
      }
      case 'Escape': {
        if (isOpen) {
          event.preventDefault();
          closeMenu(true);
        }
        break;
      }
      case 'Tab': {
        if (isOpen) {
          setIsOpen(false);
        }
        break;
      }
      default:
        break;
    }
  };

  return (
    <div ref={containerRef} className={`relative ${wrapperClassName}`}>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={resolvedAriaLabel}
        title={title}
        onClick={() => (isOpen ? closeMenu(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={`w-full h-10 rounded-full border border-line bg-surface pl-4 pr-10 text-left text-sm text-ink transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed cursor-pointer ${className}`}
      >
        <span className={`truncate block ${!selectedOption && placeholder ? 'text-ink-muted' : ''}`}>
          {selectedOption ? selectedOption.label : (placeholder ?? '')}
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-ink-muted"
        >
          <svg
            className={`h-4 w-4 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 8l4 4 4-4" />
          </svg>
        </span>
      </button>

      {isOpen && menuStyle && createPortal(
        <ul
          ref={listboxRef}
          role="listbox"
          aria-label={resolvedAriaLabel}
          style={{
            position: 'fixed',
            left: menuStyle.left,
            width: menuStyle.width,
            zIndex: 60,
            ...(menuStyle.top !== undefined ? { top: menuStyle.top } : { bottom: menuStyle.bottom }),
          }}
          className="popover-panel z-[60] max-h-60 overflow-y-auto rounded-card border border-line bg-surface py-1 shadow-modal"
        >
          {options.map((opt, idx) => {
            const isSelected = String(opt.value) === normalizedValue;
            const isHighlighted = idx === highlightedIndex;
            const isDisabled = Boolean(opt.disabled);

            return (
              <li
                key={String(opt.value)}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                role="option"
                aria-selected={isSelected}
                aria-disabled={isDisabled || undefined}
                onMouseEnter={() => {
                  if (!isDisabled) setHighlightedIndex(idx);
                }}
                onClick={() => handleSelect(opt)}
                className={`px-4 py-2.5 text-sm flex items-center justify-between gap-2 transition-colors duration-150 ease-out ${
                  isDisabled
                    ? 'opacity-50 cursor-not-allowed text-ink-muted'
                    : isSelected
                      ? 'font-semibold text-teal bg-gold-soft/45 cursor-pointer hover:bg-gold-soft'
                      : isHighlighted
                        ? 'bg-gold-soft text-ink cursor-pointer'
                        : 'text-ink cursor-pointer hover:bg-gold-soft'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <svg
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-gold-active"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.25"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 10.5l3.5 3.5L15 7" />
                  </svg>
                )}
              </li>
            );
          })}
        </ul>,
        document.body
      )}
    </div>
  );
}

/** Ô nhập chữ dạng pill có danh sách gợi ý xổ xuống đồng bộ hệ Teal & Gold, cho phép gõ tự do. */
export function ComboInput({
  id,
  name,
  value = '',
  onChange,
  suggestions = [],
  placeholder,
  maxLength,
  disabled = false,
  className = '',
  wrapperClassName = 'w-full',
  ariaLabel,
  'aria-label': ariaLabelAttr,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [showAll, setShowAll] = useState(true);
  const [menuStyle, setMenuStyle] = useState(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listboxRef = useRef(null);
  const optionRefs = useRef([]);

  const resolvedAriaLabel = ariaLabelAttr ?? ariaLabel;
  const textValue = String(value ?? '');
  const trimmedLower = textValue.trim().toLowerCase();

  const visibleSuggestions = showAll || !trimmedLower
    ? suggestions
    : suggestions.filter((item) => item.toLowerCase().includes(trimmedLower));

  const computeMenuPosition = () => {
    if (!containerRef.current) return null;
    const rect = containerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const shouldOpenUpward = spaceBelow < 220 && rect.top > spaceBelow;
    const width = Math.max(rect.width, 160);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    const left = Math.min(rect.left, maxLeft);
    if (shouldOpenUpward) {
      return {
        left,
        width,
        bottom: window.innerHeight - rect.top + 6,
      };
    }
    return {
      left,
      width,
      top: rect.bottom + 6,
    };
  };

  const openMenu = (forceAll = false) => {
    if (disabled || suggestions.length === 0) return;
    setShowAll(forceAll);
    const pos = computeMenuPosition();
    if (pos) setMenuStyle(pos);
    setHighlightedIndex(-1);
    setIsOpen(true);
  };

  const handleSelect = (item) => {
    onChange?.(item);
    setIsOpen(false);
    setHighlightedIndex(-1);
    inputRef.current?.focus();
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const handlePointerDown = (event) => {
      if (
        !containerRef.current?.contains(event.target) &&
        !listboxRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };
    const handleReposition = () => {
      const pos = computeMenuPosition();
      if (pos) setMenuStyle(pos);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('scroll', handleReposition, { capture: true, passive: true });
    window.addEventListener('resize', handleReposition);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('scroll', handleReposition, { capture: true });
      window.removeEventListener('resize', handleReposition);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return;
    optionRefs.current[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, highlightedIndex]);

  const handleKeyDown = (event) => {
    if (disabled) return;
    switch (event.key) {
      case 'ArrowDown': {
        if (!visibleSuggestions.length) return;
        event.preventDefault();
        if (!isOpen) {
          openMenu(true);
          setHighlightedIndex(0);
        } else {
          setHighlightedIndex((prev) => (prev + 1) % visibleSuggestions.length);
        }
        break;
      }
      case 'ArrowUp': {
        if (!visibleSuggestions.length) return;
        event.preventDefault();
        if (!isOpen) {
          openMenu(true);
          setHighlightedIndex(visibleSuggestions.length - 1);
        } else {
          setHighlightedIndex((prev) =>
            prev <= 0 ? visibleSuggestions.length - 1 : prev - 1
          );
        }
        break;
      }
      case 'Enter': {
        if (isOpen && highlightedIndex >= 0 && visibleSuggestions[highlightedIndex]) {
          event.preventDefault();
          handleSelect(visibleSuggestions[highlightedIndex]);
        }
        break;
      }
      case 'Escape': {
        if (isOpen) {
          event.preventDefault();
          setIsOpen(false);
          setHighlightedIndex(-1);
        }
        break;
      }
      case 'Tab': {
        if (isOpen) {
          setIsOpen(false);
        }
        break;
      }
      default:
        break;
    }
  };

  return (
    <div ref={containerRef} className={`relative ${wrapperClassName}`}>
      <input
        id={id}
        name={name}
        ref={inputRef}
        type="text"
        value={textValue}
        maxLength={maxLength}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={resolvedAriaLabel}
        aria-autocomplete="list"
        aria-expanded={isOpen && visibleSuggestions.length > 0}
        onFocus={() => openMenu(true)}
        onChange={(e) => {
          onChange?.(e.target.value);
          if (!isOpen) {
            const pos = computeMenuPosition();
            if (pos) setMenuStyle(pos);
            setIsOpen(true);
          }
          setShowAll(false);
          setHighlightedIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        className={`w-full h-10 rounded-full border border-line bg-surface pl-4 pr-9 text-sm text-ink placeholder:text-ink-muted transition-[border-color,box-shadow] duration-150 focus:border-gold focus:ring-2 focus:ring-gold/25 focus:outline-none disabled:bg-surface-subtle disabled:text-ink-muted disabled:cursor-not-allowed ${className}`}
      />
      {suggestions.length > 0 && (
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label="Hiện danh sách gợi ý"
          onClick={() => {
            if (isOpen) {
              setIsOpen(false);
            } else {
              openMenu(true);
              inputRef.current?.focus();
            }
          }}
          className="absolute inset-y-0 right-1.5 flex items-center justify-center px-2 text-ink-muted hover:text-teal disabled:opacity-50 cursor-pointer"
        >
          <svg
            className={`h-4 w-4 transition-transform duration-150 ${isOpen && visibleSuggestions.length > 0 ? 'rotate-180' : ''}`}
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 8l4 4 4-4" />
          </svg>
        </button>
      )}

      {isOpen && visibleSuggestions.length > 0 && menuStyle && createPortal(
        <ul
          ref={listboxRef}
          role="listbox"
          aria-label={resolvedAriaLabel}
          style={{
            position: 'fixed',
            left: menuStyle.left,
            width: menuStyle.width,
            zIndex: 60,
            ...(menuStyle.top !== undefined ? { top: menuStyle.top } : { bottom: menuStyle.bottom }),
          }}
          className="popover-panel z-[60] max-h-60 overflow-y-auto rounded-card border border-line bg-surface py-1 shadow-modal"
        >
          {visibleSuggestions.map((item, idx) => {
            const isSelected = item === textValue.trim();
            const isHighlighted = idx === highlightedIndex;
            return (
              <li
                key={item}
                ref={(el) => {
                  optionRefs.current[idx] = el;
                }}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(item);
                }}
                className={`px-4 py-2 text-sm flex items-center justify-between gap-2 transition-colors duration-150 ease-out cursor-pointer ${
                  isSelected
                    ? 'font-semibold text-teal bg-gold-soft/45 hover:bg-gold-soft'
                    : isHighlighted
                      ? 'bg-gold-soft text-ink'
                      : 'text-ink hover:bg-gold-soft'
                }`}
              >
                <span className="truncate">{item}</span>
                {isSelected && (
                  <svg
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-gold-active"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.25"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 10.5l3.5 3.5L15 7" />
                  </svg>
                )}
              </li>
            );
          })}
        </ul>,
        document.body
      )}
    </div>
  );
}

/** Nhãn trạng thái dạng pill. */
export function Badge({ variant = 'neutral', className = '', children, ...props }) {
  const variantClass = BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${variantClass} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}

/** Thẻ bề mặt chuẩn hệ Teal & Gold. */
export function Card({
  as: Component = 'div',
  large = false,
  interactive = false,
  className = '',
  children,
  ...props
}) {
  const radiusClass = large ? 'rounded-card-lg' : 'rounded-card';
  const interactiveClass = interactive
    ? 'hover:shadow-card-hover hover:border-line-strong active:scale-[0.99] transition-[transform,box-shadow,border-color] duration-150 ease-out'
    : '';

  return (
    <Component
      className={`bg-surface border border-line/80 shadow-card ${radiusClass} ${interactiveClass} ${className}`}
      {...props}
    >
      {children}
    </Component>
  );
}

/** Thẻ số liệu tổng quan. */
export function StatCard({
  title,
  value,
  note,
  icon,
  accent = 'teal',
  to,
  ctaLabel = 'Chi tiết →',
  className = '',
}) {
  const accentClass = STAT_ACCENTS[accent] || STAT_ACCENTS.teal;
  const iconBadgeClass = STAT_ICON_BADGES[accent] || STAT_ICON_BADGES.teal;

  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted opacity-75 group-hover:opacity-100 transition-[color,opacity] duration-150 ease-out">
          {title}
        </span>
        {icon && (
          <span
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconBadgeClass} transition-[color,opacity] duration-150 ease-out`}
            aria-hidden="true"
          >
            {icon}
          </span>
        )}
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-2xl sm:text-3xl font-bold tracking-tight text-teal tabular-nums">
          {value}
        </span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <p className="text-xs text-ink-secondary opacity-75 group-hover:opacity-100 transition-[color,opacity] duration-150 ease-out">{note}</p>
        {to && (
          <span className="text-[11px] font-semibold text-teal group-hover:text-gold-active group-hover:translate-x-0.5 transition-[transform,color] duration-150 ease-out shrink-0">
            {ctaLabel}
          </span>
        )}
      </div>
    </>
  );

  if (!to) {
    return (
      <div
        className={`group rounded-card border border-line/80 bg-surface p-5 shadow-card ${accentClass} hover:bg-mint-canvas/45 transition-[background-color,border-color,box-shadow] duration-150 ease-out ${className}`}
      >
        {content}
      </div>
    );
  }

  return (
    <Link
      to={to}
      className={`group block rounded-card border border-line/80 bg-surface p-5 shadow-card ${accentClass} hover:bg-mint-canvas/45 hover:border-line-strong hover:shadow-card-hover active:scale-[0.99] transition-[transform,box-shadow,border-color,background-color] duration-150 ease-out ${className}`}
    >
      {content}
    </Link>
  );
}

/** Tiêu đề trang chuẩn gồm eyebrow, H1, mô tả và cụm nút hành động. */
export function PageHeader({ eyebrow, title, description, actions, className = '' }) {
  return (
    <div
      className={`rounded-card-lg border border-line/80 bg-surface p-5 md:p-6 shadow-card ${className}`}
    >
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted mb-1">
              {eyebrow}
            </p>
          )}
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-ink">
            {title}
          </h1>
          {description && (
            <p className="mt-1 text-xs md:text-sm text-ink-secondary">
              {description}
            </p>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
