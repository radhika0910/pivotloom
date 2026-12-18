import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

// `useLayoutEffect` warns when React 18 renders on a server.
export const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** A function whose identity never changes but that always runs the latest version. */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useRef(fn);
  useBrowserLayoutEffect(() => {
    latest.current = fn;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}

/**
 * State that the parent may or may not control. The setter takes an updater,
 * and several updates in one event build on each other.
 */
export function useControllable<V>(
  controlled: V | undefined,
  initial: () => V,
  onChange: ((value: V) => void) | undefined,
): [V, (update: (previous: V) => V) => void] {
  const [own, setOwn] = useState(initial);
  const value = controlled ?? own;
  const latest = useRef(value);
  useBrowserLayoutEffect(() => {
    latest.current = value;
  });
  const set = useStableCallback((update: (previous: V) => V) => {
    const next = update(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setOwn(() => next);
    onChange?.(next);
  });
  return [value, set];
}

/** Keeps the previous value as long as the new one is equal, so inline props do not cause work. */
export function useStableValue<V>(value: V, isEqual: (a: V, b: V) => boolean): V {
  const previous = useRef(value);
  const stable = isEqual(previous.current, value) ? previous.current : value;
  useBrowserLayoutEffect(() => {
    previous.current = stable;
  });
  return stable;
}

/** Same keys, and every value identical or an array of identical items. */
export function shallowEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.is((a as any)[key], (b as any)[key]))
  );
}

/** Equality for field lists: compares each property, and looks inside arrays and format options. */
export function sameFields(a: readonly object[] | undefined, b: readonly object[] | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((field, i) => {
    const other = b[i] as Record<string, unknown>;
    const keys = Object.keys(field);
    return (
      keys.length === Object.keys(other).length &&
      keys.every((key) => shallowEqual((field as Record<string, unknown>)[key], other[key]))
    );
  });
}
