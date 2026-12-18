import type { ReactNode } from 'react';
import { useUI } from './context';

const paths = {
  chevron: <path d="m6 4 4 4-4 4" />,
  close: <path d="m4.5 4.5 7 7m0-7-7 7" />,
  up: <path d="M8 12.5v-9M4.5 7 8 3.5 11.5 7" />,
  down: <path d="M8 3.5v9M4.5 9 8 12.5 11.5 9" />,
  check: <path d="m3.5 8.5 3 3 6-7" />,
  rows: <path d="M2.5 4h11M5.5 8h8M5.5 12h8" />,
  columns: <path d="M4 2.5v11M8 5.5v8M12 5.5v8" />,
  values: <path d="M12 4.5V3H4l4.5 5L4 13h8v-1.5" />,
  filters: <path d="M2.5 3.5h11L9.5 8.5v4l-3-1.5V8.5z" />,
  fields: <path d="M2.5 3h11v10h-11zM10 3v10" />,
  expand: <path d="m5 6 3-3 3 3M5 10l3 3 3-3" />,
  collapse: <path d="m5 3 3 3 3-3M5 13l3-3 3 3" />,
  download: <path d="M8 2.5v7.5M5 7.5 8 10.5l3-3M3 13.5h10" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  const custom = useUI().icons[name];
  if (custom !== undefined) return <>{custom}</>;
  return (
    <svg className="pl-icon" viewBox="0 0 16 16" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
