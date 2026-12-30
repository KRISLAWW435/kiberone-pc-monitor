import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type TooltipPlacement = 'top' | 'bottom' | 'right' | 'left';

interface HoverTooltipProps {
  title?: string;
  description: string;
  placement?: TooltipPlacement;
  className?: string;
  children: ReactNode;
}

export function HoverTooltip({
  title,
  description,
  placement = 'top',
  className = 'inline-flex',
  children,
}: HoverTooltipProps) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: 0,
    left: 0,
    ready: false,
  });

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => () => clearTimer(), []);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !tipRef.current) return;

    const tr = triggerRef.current.getBoundingClientRect();
    const tip = tipRef.current.getBoundingClientRect();
    const gap = 8;
    const pad = 10;

    let top = 0;
    let left = 0;

    if (placement === 'right') {
      top = tr.top + tr.height / 2 - tip.height / 2;
      left = tr.right + gap;
      if (left + tip.width > window.innerWidth - pad) {
        left = tr.left - tip.width - gap;
      }
    } else if (placement === 'left') {
      top = tr.top + tr.height / 2 - tip.height / 2;
      left = tr.left - tip.width - gap;
      if (left < pad) {
        left = tr.right + gap;
      }
    } else if (placement === 'bottom') {
      top = tr.bottom + gap;
      left = tr.left + tr.width / 2 - tip.width / 2;
      if (top + tip.height > window.innerHeight - pad) {
        top = tr.top - tip.height - gap;
      }
    } else {
      top = tr.top - tip.height - gap;
      left = tr.left + tr.width / 2 - tip.width / 2;
      if (top < pad) {
        top = tr.bottom + gap;
      }
    }

    left = Math.max(pad, Math.min(window.innerWidth - tip.width - pad, left));
    top = Math.max(pad, Math.min(window.innerHeight - tip.height - pad, top));

    setCoords({ top, left, ready: true });
  }, [open, placement, title, description]);

  const handleOpen = () => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      setCoords((prev) => ({ ...prev, ready: false }));
      setOpen(true);
    }, 90);
  };

  const handleClose = () => {
    clearTimer();
    setOpen(false);
  };

  return (
    <span
      ref={triggerRef}
      onMouseEnter={handleOpen}
      onMouseLeave={handleClose}
      onFocusCapture={handleOpen}
      onBlurCapture={handleClose}
      onClickCapture={handleClose}
      className={className}
    >
      {children}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            style={{
              top: `${coords.top}px`,
              left: `${coords.left}px`,
            }}
            className={`fixed z-[9999] pointer-events-none max-w-[270px] rounded-xl bg-[#111827] text-white border border-slate-700/80 shadow-xl px-3 py-2.5 text-left transition-opacity duration-100 ${
              coords.ready ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {title && <div className="text-[12px] font-semibold text-white leading-snug mb-1">{title}</div>}
            <div className="text-[11px] text-slate-200 leading-relaxed">{description}</div>
          </div>,
          document.body,
        )}
    </span>
  );
}
