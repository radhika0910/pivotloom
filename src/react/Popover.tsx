import { type KeyboardEvent, type ReactNode, useEffect, useRef } from 'react';
import { useUI } from './context';
import { cx, useBrowserLayoutEffect, useStableCallback } from './utils';

interface PopoverProps {
  anchor: HTMLElement;
  label: string;
  role: 'menu' | 'dialog';
  onClose: () => void;
  children: ReactNode;
}

/**
 * A floating panel next to its anchor. The browser's top layer keeps it above
 * everything, while in the DOM it stays inside the pivot, so it inherits the
 * theme and no portal is needed.
 */
export function Popover({ anchor, label, role, onClose, children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { classNames } = useUI();
  const close = useStableCallback(onClose);

  useBrowserLayoutEffect(() => {
    const element = ref.current!;
    element.showPopover?.();
    const place = () => {
      const box = anchor.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = element;
      const left = Math.min(box.left, window.innerWidth - width - 8);
      const fitsBelow = box.bottom + 4 + height <= window.innerHeight - 8;
      const top = fitsBelow ? box.bottom + 4 : Math.max(8, box.top - height - 4);
      element.style.left = `${Math.max(8, left)}px`;
      element.style.top = `${Math.max(8, Math.min(top, window.innerHeight - height - 8))}px`;
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(element);
    focusable(element)[0]?.focus({ preventScroll: true });
    return () => {
      resize.disconnect();
      if (element.contains(document.activeElement)) anchor.focus({ preventScroll: true });
    };
  }, [anchor]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!ref.current?.contains(target) && !anchor.contains(target)) close();
    };
    // Scrolling the page would leave the panel floating away from its anchor.
    const onScroll = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    // On the window, because focus can be lost when a control inside disappears.
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      anchor.focus({ preventScroll: true });
      close();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [anchor, close]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (event.key === 'Tab' && role === 'menu') return close();
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step || role !== 'menu') return;
    event.preventDefault();
    const items = focusable(event.currentTarget);
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + step + items.length) % items.length]?.focus();
  };

  return (
    <div
      ref={ref}
      className={cx('pl-popover', classNames.popover)}
      popover="manual"
      role={role}
      aria-label={label}
      onKeyDown={onKeyDown}
      // Pressing inside the panel must not start dragging the chip around it.
      onPointerDown={(event) => event.stopPropagation()}
    >
      {children}
    </div>
  );
}

function focusable(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('button:not(:disabled), input')];
}
