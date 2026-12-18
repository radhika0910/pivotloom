import { type CSSProperties, type ReactNode, useMemo, useState } from 'react';
import type { Zone } from '../core/types';
import { type ChipContext, type ClassNames, PivotContext, type SharedUI } from './context';
import { DragProvider } from './drag';
import type { IconName } from './icons';
import { ALL_ZONES, PivotPanel, PivotZone } from './PivotPanel';
import { PivotTable, type PivotTableProps, type TableSlots } from './PivotTable';
import { PivotToolbar } from './PivotToolbar';
import { type Pivot, usePivot, type UsePivotOptions } from './usePivot';
import { cx, shallowEqual, useStableValue } from './utils';

/** Design tokens. Each one is a CSS variable, so a stylesheet can set them too: `--pl-accent`. */
export interface ThemeTokens {
  accent: string;
  accentText: string;
  background: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
  gridLine: string;
  hover: string;
  totalBackground: string;
  negative: string;
  rows: string;
  columns: string;
  values: string;
  filters: string;
  radius: string;
  fontFamily: string;
  fontSize: string;
  shadow: string;
}

const tokenNames: Record<keyof ThemeTokens, string> = {
  accent: '--pl-accent',
  accentText: '--pl-accent-text',
  background: '--pl-background',
  surface: '--pl-surface',
  text: '--pl-text',
  muted: '--pl-muted',
  border: '--pl-border',
  gridLine: '--pl-grid-line',
  hover: '--pl-hover',
  totalBackground: '--pl-total-background',
  negative: '--pl-negative',
  rows: '--pl-rows',
  columns: '--pl-columns',
  values: '--pl-values',
  filters: '--pl-filters',
  radius: '--pl-radius',
  fontFamily: '--pl-font-family',
  fontSize: '--pl-font-size',
  shadow: '--pl-shadow',
};

export interface PivotProviderProps {
  /** From `usePivot`. */
  pivot: Pivot<any>;
  /** `'auto'` follows the system. */
  theme?: 'light' | 'dark' | 'auto';
  tokens?: Partial<ThemeTokens>;
  classNames?: ClassNames;
  /** Replaces single icons. */
  icons?: Partial<Record<IconName, ReactNode>>;
  /** Replaces what is drawn inside a chip. */
  renderChip?: (chip: ChipContext) => ReactNode;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/** Connects the parts below it to a pivot. Arrange the parts inside however you like. */
export function PivotProvider(props: PivotProviderProps) {
  const { pivot, theme = 'light', tokens, renderChip, className, style, children } = props;
  const classNames = useStableValue(props.classNames, shallowEqual);
  const icons = useStableValue(props.icons, shallowEqual);
  const ui = useMemo<SharedUI>(
    () => ({ pivot, classNames: classNames ?? {}, icons: icons ?? {}, renderChip }),
    [pivot, classNames, icons, renderChip],
  );
  const variables: Record<string, string> = {};
  for (const key in tokens) {
    const value = tokens[key as keyof ThemeTokens];
    if (value !== undefined) variables[tokenNames[key as keyof ThemeTokens]] = value;
  }
  return (
    <PivotContext.Provider value={ui}>
      <div
        className={cx('pl-root', classNames?.root, className)}
        data-theme={theme}
        style={{ ...variables, ...style }}
      >
        <DragProvider>{children}</DragProvider>
      </div>
    </PivotContext.Provider>
  );
}

export interface PivotGridProps<T = any>
  extends UsePivotOptions<T>,
    Omit<PivotTableProps<T>, 'slots' | 'className'>,
    Omit<PivotProviderProps, 'pivot' | 'children'> {
  /** Any CSS height. The table scrolls inside it. */
  height?: number | string;
  title?: ReactNode;
  /** Where the fields go. `'top'` puts the zones in a bar above the table. */
  panel?: 'right' | 'left' | 'top' | false;
  defaultPanelOpen?: boolean;
  zones?: readonly Zone[];
  csvFileName?: string | false;
  slots?: TableSlots<T> & {
    /** Replaces the whole toolbar. Return `null` to leave it out. */
    toolbar?: (pivot: Pivot<T>) => ReactNode;
    /** Adds buttons to the built-in toolbar. */
    toolbarActions?: (pivot: Pivot<T>) => ReactNode;
  };
}

/** The complete pivot table: toolbar, field panel and table. */
export function PivotGrid<T = any>(props: PivotGridProps<T>) {
  const { panel = 'right', defaultPanelOpen = true, zones = ALL_ZONES, slots = {}, height = 600 } = props;
  const pivot = usePivot<T>(props);
  const [isPanelOpen, setPanelOpen] = useState(defaultPanelOpen);
  const showPanel = panel !== false && isPanelOpen;

  return (
    <PivotProvider
      pivot={pivot}
      theme={props.theme}
      tokens={props.tokens}
      classNames={props.classNames}
      icons={props.icons}
      renderChip={props.renderChip}
      className={props.className}
      style={{ height, ...props.style }}
    >
      <div className="pl-grid" data-panel={showPanel ? panel : undefined}>
        {slots.toolbar ? (
          slots.toolbar(pivot)
        ) : (
          <PivotToolbar
            title={props.title}
            csvFileName={props.csvFileName}
            panel={panel ? { isOpen: isPanelOpen, onToggle: () => setPanelOpen(!isPanelOpen) } : undefined}
          >
            {slots.toolbarActions?.(pivot)}
          </PivotToolbar>
        )}
        <div className="pl-main">
          {showPanel && panel === 'top' && (
            <div className="pl-bar">
              {zones.map((zone) => (
                <PivotZone key={zone} zone={zone} direction="row" />
              ))}
            </div>
          )}
          <PivotTable<T>
            density={props.density}
            rowHeight={props.rowHeight}
            columnWidth={props.columnWidth}
            rowHeaderWidth={props.rowHeaderWidth}
            rowLayout={props.rowLayout}
            stickyGroups={props.stickyGroups}
            getCellProps={props.getCellProps}
            onCellClick={props.onCellClick}
            slots={slots}
          />
          {showPanel && <PivotPanel zones={panel === 'top' ? [] : zones} />}
        </div>
      </div>
    </PivotProvider>
  );
}
