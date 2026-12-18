import {
  createContext,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import type { Zone } from '../core/types';
import { useUI } from './context';
import { useStableCallback } from './utils';

export interface DragItem {
  field: string;
  label: string;
  /** Where the chip sits. Missing for the field list. */
  from?: { zone: Zone; index: number };
}

export interface DropTarget {
  /** `'fields'` is the field list: dropping there takes the field out. */
  zone: Zone | 'fields';
  index: number;
}

interface DragState {
  item: DragItem | null;
  target: DropTarget | null;
  start(event: ReactPointerEvent<HTMLElement>, item: DragItem): void;
}

const DragContext = createContext<DragState | null>(null);

export const useDrag = () => useContext(DragContext)!;

const MOUSE_DISTANCE = 4;
const TOUCH_DELAY = 180;

/**
 * Drag and drop with pointer events, so it works the same for mouse, pen and
 * touch. Zones are found in the DOM by `data-pl-zone`, which is why they can
 * be placed anywhere inside the provider.
 */
export function DragProvider({ children }: { children: ReactNode }) {
  const { pivot } = useUI();
  const [item, setItem] = useState<DragItem | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const scope = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);

  const drop = useStableCallback((dragged: DragItem, at: DropTarget | null) => {
    if (!at) return;
    const to = at.zone === 'fields' ? null : at.zone;
    if (to === null && !dragged.from) return;
    pivot.moveField({ field: dragged.field, from: dragged.from, to, index: at.index });
  });

  const start = useStableCallback((event: ReactPointerEvent<HTMLElement>, dragged: DragItem) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const isTouch = event.pointerType === 'touch';
    const origin = { x: event.clientX, y: event.clientY };
    const source = event.currentTarget;
    let active = false;
    let current: DropTarget | null = null;

    const begin = () => {
      active = true;
      flushSync(() => setItem(dragged));
      ghost.current?.showPopover?.();
      source.ownerDocument.body.style.setProperty('cursor', 'grabbing', 'important');
      follow(origin.x, origin.y);
    };
    const timer = isTouch ? setTimeout(begin, TOUCH_DELAY) : undefined;

    const follow = (x: number, y: number) => {
      if (ghost.current) ghost.current.style.transform = `translate(${x + 10}px, ${y + 8}px)`;
      const next = findTarget(scope.current, x, y);
      if (next?.zone === current?.zone && next?.index === current?.index) return;
      current = next;
      setTarget(next);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== event.pointerId) return;
      if (active) return follow(e.clientX, e.clientY);
      const distance = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
      if (distance < MOUSE_DISTANCE) return;
      // A finger that moves before the delay is scrolling, not dragging.
      if (isTouch) return finish(false);
      begin();
      follow(e.clientX, e.clientY);
    };
    const finish = (commit: boolean) => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('touchmove', onTouchMove);
      if (!active) return;
      source.ownerDocument.body.style.removeProperty('cursor');
      // The browser still sends a click after a drag. It must not open the menu.
      const swallow = (e: Event) => e.stopPropagation();
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
      setItem(null);
      setTarget(null);
      if (commit) drop(dragged, current);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId === event.pointerId) finish(true);
    };
    const onCancel = () => finish(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !active) return;
      e.stopPropagation();
      finish(false);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (active) e.preventDefault();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
  });

  const state = useMemo(() => ({ item, target, start }), [item, target, start]);
  return (
    <DragContext.Provider value={state}>
      <div className="pl-scope" ref={scope}>
        {children}
        {item && (
          <div className="pl-ghost" ref={ghost} popover="manual">
            {item.label}
          </div>
        )}
      </div>
    </DragContext.Provider>
  );
}

function findTarget(scope: HTMLElement | null, x: number, y: number): DropTarget | null {
  const zone = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-pl-zone]');
  if (!zone || !scope?.contains(zone)) return null;
  const name = zone.dataset.plZone as DropTarget['zone'];
  if (name === 'fields') return { zone: name, index: 0 };

  const isRow = zone.dataset.plDirection === 'row';
  let end = 0;
  for (const chip of zone.querySelectorAll<HTMLElement>('[data-pl-chip]')) {
    const index = Number(chip.dataset.plChip);
    const box = chip.getBoundingClientRect();
    // In a wrapping row, a chip on a lower line always comes after the pointer.
    const isBefore = isRow
      ? y < box.top || (y <= box.bottom && x < box.left + box.width / 2)
      : y < box.top + box.height / 2;
    if (isBefore) return { zone: name, index };
    end = index + 1;
  }
  return { zone: name, index: end };
}
