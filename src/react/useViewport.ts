import { type RefObject, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { useBrowserLayoutEffect } from './utils';

export interface Viewport {
  /** Index of the first row that is not cut off at the top. */
  firstWholeRow: number;
  /** Scroll offset, rounded down to `COLUMN_STEP`. */
  left: number;
  width: number;
  height: number;
}

export const COLUMN_STEP = 48;

/**
 * Follows the scroll position, but only reports a change when a different row
 * or column can come into view. React renders inside the scroll event, so new
 * cells are painted in the same frame.
 */
export function useViewport(ref: RefObject<HTMLElement | null>, rowHeight: number): Viewport {
  const [viewport, setViewport] = useState<Viewport>({ firstWholeRow: 0, left: 0, width: 0, height: 0 });

  const read = (element: HTMLElement): Viewport => ({
    firstWholeRow: Math.ceil(element.scrollTop / rowHeight),
    left: Math.floor(Math.max(0, element.scrollLeft) / COLUMN_STEP) * COLUMN_STEP,
    width: element.clientWidth,
    height: element.clientHeight,
  });

  // Measure before the first paint, so that the table never flashes empty.
  useBrowserLayoutEffect(() => {
    setViewport(read(ref.current!));
  }, [rowHeight]);

  useEffect(() => {
    const element = ref.current!;
    let last = read(element);
    const update = () => {
      const next = read(element);
      const isSame = (Object.keys(next) as (keyof Viewport)[]).every((key) => next[key] === last[key]);
      if (isSame) return;
      last = next;
      flushSync(() => setViewport(next));
    };
    element.addEventListener('scroll', update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(element);
    return () => {
      element.removeEventListener('scroll', update);
      resize.disconnect();
    };
  }, [rowHeight]);

  return viewport;
}
