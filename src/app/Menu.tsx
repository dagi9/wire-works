import React, { useEffect, useRef, useState, type ReactNode } from 'react';

export interface MenuProps {
  label: string;
  children: ReactNode;
  /** Place the popover against the right edge of its trigger. */
  align?: 'start' | 'end';
  className?: string;
}

/**
 * A small, accessible action menu used by the koko workspace chrome.
 *
 * Menus are UI state only: actions inside them keep using the application's
 * existing command dispatch. The menu closes on Escape, outside click, or
 * after one of its buttons has been activated.
 */
export function Menu({ label, children, align = 'start', className = '' }: MenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`menu ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        className="menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${label} menu`}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{label}</span>
        <span className="menu-chevron" aria-hidden="true">⌄</span>
      </button>
      {open ? (
        <div
          className={`menu-popover menu-popover-${align}`}
          role="menu"
          aria-label={`${label} menu`}
          onClick={(event) => {
            if ((event.target as HTMLElement).closest('button')) setOpen(false);
          }}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
