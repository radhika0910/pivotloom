import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  memo,
  type PointerEvent,
  type ReactNode,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Axis } from '../core/types';
import type { HeaderCell, PivotView } from '../core/view';
import { PivotCell } from './cell';
import { type ClassNames, useUI } from './context';
import { Icon } from './icons';
import type { Pivot } from './usePivot';
import { COLUMN_STEP, useViewport } from './useViewport';
import { cx, useBrowserLayoutEffect, useStableCallback } from './utils';

export type Density = 'compact' | 'standard' | 'comfortable';
const ROW_HEIGHTS: Record<Density, number> = { compact: 26, standard: 32, comfortable: 40 };
const OVERSCAN_ROWS = 6;
const INDENT = 18;

export interface RowHeaderContext {
  label: string;
  field: string | undefined;
  path: unknown[];
  /** 1 for the outermost group, 0 for the grand total. */
  level: number;
  isGroup: boolean;
  isOpen: boolean;
  children: ReactNode;
}

export interface ColumnHeaderContext {
  label: string;
  path: unknown[];
  kind: HeaderCell['kind'] | 'value';
  children: ReactNode;
}

/** Replace what is drawn inside a part. `children` is the default content. */
export interface TableSlots<T = any> {
  cell?: (cell: PivotCell<T>) => ReactNode;
  rowHeader?: (row: RowHeaderContext) => ReactNode;
  columnHeader?: (column: ColumnHeaderContext) => ReactNode;
  /** Shown instead of the table when there is nothing to show. */
  empty?: (pivot: Pivot<T>) => ReactNode;
}

export interface PivotTableProps<T = any> {
  density?: Density;
  /** Exact row height in pixels. Overrides `density`. All rows are equally high. */
  rowHeight?: number;
  /** Start width of value columns, in pixels. */
  columnWidth?: number;
  /** Start width of the row header, in pixels. With `rowLayout="columns"`, of each of its columns. */
  rowHeaderWidth?: number;
  /** `'tree'` indents all levels in one column. `'columns'` gives each level its own column. */
  rowLayout?: 'tree' | 'columns';
  /** Keeps the open groups you are inside of visible while you scroll. */
  stickyGroups?: boolean;
  /** Class, style or title per cell, for conditional formatting. */
  getCellProps?: (cell: PivotCell<T>) => { className?: string; style?: CSSProperties; title?: string } | undefined;
  onCellClick?: (cell: PivotCell<T>, event: MouseEvent | KeyboardEvent) => void;
  slots?: TableSlots<T>;
  className?: string;
}

/** What all rows have in common. One object, so that rows only compare one prop. */
interface Shared {
  id: string;
  view: PivotView;
  pivot: Pick<Pivot, 'formatValue' | 'result' | 'labels'>;
  classNames: ClassNames;
  slots: TableSlots;
  getCellProps: PivotTableProps['getCellProps'];
  /** Left edge of each visible column, and the right edge of the last one. */
  offsets: Float64Array;
  rowHeight: number;
  headerWidth: number;
  levelWidth: number;
  isTree: boolean;
  /** Row node 0 stands for the grand total. */
  onRowClick: (event: MouseEvent<HTMLElement>, rowNode: number, index: number) => void;
}

/** The table. It only renders the rows and columns that are in view. */
export function PivotTable<T = any>(props: PivotTableProps<T>) {
  const { density = 'standard', columnWidth = 124, rowLayout = 'tree', stickyGroups = true, slots = {} } = props;
  const { pivot, classNames } = useUI();
  const { view, result, labels } = pivot;
  const { rows } = view;
  const rowHeight = props.rowHeight ?? ROW_HEIGHTS[density];
  const isTree = rowLayout === 'tree';
  const levels = Math.max(1, result.rows.depth);
  const columnCount = view.columnNodes.length;

  const id = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const viewport = useViewport(scroller, rowHeight);

  // --- Widths ---
  const [levelWidth, setLevelWidth] = useState(props.rowHeaderWidth ?? (isTree ? 260 : 150));
  const [customWidths, setCustomWidths] = useState<ReadonlyMap<string, number>>(new Map());
  const widthKey = (c: number) =>
    JSON.stringify([result.columns.path(view.columnNodes[c]), result.values[view.columnValues[c]]?.id]);
  const offsets = useMemo(() => {
    const out = new Float64Array(columnCount + 1);
    for (let c = 0; c < columnCount; c++) {
      const custom = customWidths.size > 0 ? customWidths.get(widthKey(c)) : undefined;
      out[c + 1] = out[c] + (custom ?? columnWidth);
    }
    return out;
  }, [view, customWidths, columnWidth]);
  // On a narrow screen the row header must leave room for the numbers.
  const fullHeaderWidth = levelWidth * (isTree ? 1 : levels);
  const headerWidth = viewport.width ? Math.min(fullHeaderWidth, viewport.width * 0.7) : fullHeaderWidth;

  // --- What is in view ---
  const headHeight = (view.headers.length + 1) * rowHeight;
  const { firstWholeRow } = viewport;
  const rowsInView = Math.ceil(viewport.height / rowHeight);
  const firstRow = Math.max(0, firstWholeRow - 1 - OVERSCAN_ROWS);
  const lastRow = viewport.height ? Math.min(rows.length, firstWholeRow + rowsInView + OVERSCAN_ROWS) : 0;
  const firstColumn = columnAt(offsets, viewport.left);
  const lastColumn = Math.min(
    columnCount,
    columnAt(offsets, viewport.left + COLUMN_STEP + viewport.width - headerWidth) + 1,
  );
  const pinned = stickyGroups ? pinnedGroups(view, firstWholeRow) : [];

  // A new hierarchy makes the old position meaningless.
  const layout = JSON.stringify([result.rowFields, result.columnFields]);
  useBrowserLayoutEffect(() => {
    scroller.current?.scrollTo(0, 0);
    setActive(null);
  }, [layout]);

  // --- Keyboard ---
  const [active, setActive] = useState<{ row: number; column: number } | null>(null);
  const isActiveValid = active !== null && active.row < rows.length && active.column < columnCount;

  const openCell = (rowNode: number, column: number, event: MouseEvent | KeyboardEvent) => {
    if (!props.onCellClick) return;
    const value = result.getValue(rowNode, view.columnNodes[column], view.columnValues[column]);
    const text = pivot.formatValue(view.columnValues[column], value);
    props.onCellClick(new PivotCell(view, rowNode, column, value, text), event);
  };

  const reveal = (row: number, column: number) => {
    const element = scroller.current!;
    const totals = view.totalRow ? rowHeight : 0;
    // Groups pinned to the top would cover the row, so leave room for them.
    const above = (result.rows.level[rows[row]] - 1) * (stickyGroups ? rowHeight : 0);
    const visible = element.clientHeight - headHeight - totals;
    const top = row * rowHeight;
    if (top - above < element.scrollTop) element.scrollTop = top - above;
    else if (top + rowHeight > element.scrollTop + visible) element.scrollTop = top + rowHeight - visible;
    if (column < 0) return;
    const space = element.clientWidth - headerWidth;
    if (offsets[column] < element.scrollLeft) element.scrollLeft = offsets[column];
    else if (offsets[column + 1] > element.scrollLeft + space) {
      element.scrollLeft = offsets[column + 1] - space;
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || rows.length === 0) return;
    const at = isActiveValid ? active : { row: -1, column: -1 };
    const node = rows[at.row];
    const page = Math.max(1, rowsInView - view.headers.length - 3);
    const jump = event.ctrlKey || event.metaKey;
    let { row, column } = at;
    switch (event.key) {
      case 'ArrowDown': row += 1; break;
      case 'ArrowUp': row -= 1; break;
      case 'PageDown': row += page; break;
      case 'PageUp': row -= page; break;
      case 'Home': if (jump) row = 0; column = -1; break;
      case 'End': if (jump) row = rows.length - 1; column = columnCount - 1; break;
      case 'ArrowRight':
        if (column === -1 && node && result.rows.hasChildren(node) && !view.isRowOpen(node)) {
          pivot.toggle('rows', node);
        } else column += 1;
        break;
      case 'ArrowLeft':
        if (column === -1 && node && view.isRowOpen(node)) pivot.toggle('rows', node);
        else if (column === -1 && view.rowParents[row] >= 0) row = view.rowParents[row];
        else column -= 1;
        break;
      case 'Enter':
      case ' ':
        if (!node) return;
        event.preventDefault();
        if (column >= 0) openCell(node, column, event);
        else if (result.rows.hasChildren(node)) pivot.toggle('rows', node);
        return;
      default:
        return;
    }
    event.preventDefault();
    row = clamp(row, 0, rows.length - 1);
    column = clamp(column, -1, columnCount - 1);
    setActive({ row, column });
    reveal(row, column);
  };

  // --- Pointer ---
  const onRowClick = useStableCallback((event: MouseEvent<HTMLElement>, rowNode: number, index: number) => {
    const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-c]');
    if (!cell) return;
    const column = Number(cell.dataset.c);
    if (rowNode !== 0) setActive({ row: index, column });
    if (column >= 0) return openCell(rowNode, column, event);
    if (rowNode === 0 || !result.rows.hasChildren(rowNode)) return;
    if (index < firstWholeRow && view.isRowOpen(rowNode)) {
      // Closing a pinned group removes the rows in view. Stay at the group.
      const above = result.rows.level[rowNode] - 1;
      scroller.current!.scrollTop = (index - above) * rowHeight;
    }
    pivot.toggle('rows', rowNode);
  });

  const shared = useMemo<Shared>(
    () => ({
      id, view, pivot, classNames, slots, offsets, rowHeight, headerWidth, isTree, onRowClick,
      getCellProps: props.getCellProps,
      levelWidth: headerWidth / (isTree ? 1 : levels),
    }),
    // `pivot` is a new object on every render. The rows only depend on these parts of it.
    [view, pivot.locale, labels, classNames, offsets, rowHeight, headerWidth, isTree, props.getCellProps,
      slots.cell, slots.rowHeader, slots.columnHeader],
  );

  if (result.recordCount === 0 || (result.rows.depth + result.columns.depth === 0 && !result.values.length)) {
    return (
      <div className={cx('pl-table pl-empty', classNames.table, props.className)} ref={scroller}>
        {slots.empty?.(pivot) ?? <p>{result.recordCount === 0 ? labels.noRecords : labels.empty}</p>}
      </div>
    );
  }

  const row = (index: number, node: number, top: number | undefined, isPinned = false) => (
    <Row
      key={isPinned ? `pinned-${node}` : node}
      shared={shared}
      node={node}
      index={index}
      top={top}
      firstColumn={firstColumn}
      lastColumn={lastColumn}
      isPinned={isPinned}
      activeColumn={!isPinned && isActiveValid && active.row === index ? active.column : undefined}
    />
  );
  const visibleRows: ReactNode[] = [];
  for (let i = firstRow; i < lastRow; i++) visibleRows.push(row(i, rows[i], i * rowHeight));
  const totalHeight = view.totalRow === 'top' ? rowHeight : 0;

  return (
    <div
      ref={scroller}
      className={cx('pl-table', classNames.table, props.className)}
      style={{ '--pl-row-height': `${rowHeight}px` } as CSSProperties}
      role="treegrid"
      tabIndex={0}
      aria-busy={pivot.isPending}
      aria-rowcount={rows.length + view.headers.length + 1 + (view.totalRow ? 1 : 0)}
      aria-colcount={columnCount + 1}
      aria-activedescendant={isActiveValid ? cellId(id, active.row, active.column) : undefined}
      onKeyDown={onKeyDown}
    >
      <div className="pl-sizer" style={{ width: headerWidth + offsets[columnCount] }}>
        <div className={cx('pl-head', classNames.header)} style={{ height: headHeight + totalHeight }}>
          <Corner
            isTree={isTree}
            width={headerWidth}
            height={headHeight}
            levelWidth={shared.levelWidth}
            onResize={(width) => setLevelWidth(clamp(width / (isTree ? 1 : levels), 80, 800))}
          />
          <ColumnHeaders
            shared={shared}
            firstColumn={firstColumn}
            lastColumn={lastColumn}
            onResize={(c, width) =>
              setCustomWidths((widths) => {
                const next = new Map(widths);
                if (width === null) next.delete(widthKey(c));
                else next.set(widthKey(c), clamp(width, 48, 800));
                return next;
              })
            }
          />
          {view.totalRow === 'top' && row(-1, 0, headHeight)}
          {pinned.map((index, level) => row(index, rows[index], headHeight + totalHeight + level * rowHeight, true))}
        </div>
        <div className="pl-body" role="rowgroup" style={{ height: rows.length * rowHeight }}>
          {visibleRows}
        </div>
        {view.totalRow === 'bottom' && row(-1, 0, undefined)}
      </div>
    </div>
  );
}

const cellId = (id: string, row: number, column: number) => `${id}r${row}c${column}`;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** The column at a horizontal position, by binary search. */
function columnAt(offsets: Float64Array, x: number): number {
  let low = 0;
  let high = Math.max(0, offsets.length - 2);
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (offsets[middle] <= x) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** The open groups that the topmost rows are inside of, and whose own rows have scrolled away. */
function pinnedGroups(view: PivotView, firstWholeRow: number): number[] {
  const { rows, rowParents, result } = view;
  const { level } = result.rows;
  const pinned: number[] = [];
  for (let at = firstWholeRow; at < rows.length; at++) {
    // Every pinned group covers one more row, so look one row further down.
    let ancestor = at;
    while (level[rows[ancestor]] > pinned.length + 1) ancestor = rowParents[ancestor];
    if (ancestor >= at || level[rows[ancestor]] !== pinned.length + 1) break;
    pinned.push(ancestor);
  }
  return pinned;
}

interface RowProps {
  shared: Shared;
  node: number;
  index: number;
  /** `undefined` for the total row at the bottom, which the browser keeps in place. */
  top: number | undefined;
  firstColumn: number;
  lastColumn: number;
  isPinned: boolean;
  activeColumn: number | undefined;
}

const Row = memo(function Row(props: RowProps) {
  const { shared, node, index, top, firstColumn, lastColumn, isPinned, activeColumn } = props;
  const { view, pivot, classNames, slots, offsets, headerWidth, getCellProps } = shared;
  const { result, columnNodes, columnValues, columnTotals } = view;
  const isTotal = node === 0;
  const isGroup = !isTotal && result.rows.hasChildren(node);
  const isOpen = isGroup && view.isRowOpen(node);
  const level = result.rows.level[node];
  const idOf = (column: number) => (isTotal || isPinned ? undefined : cellId(shared.id, index, column));

  const cells: ReactNode[] = [];
  for (let c = firstColumn; c < lastColumn; c++) {
    const value = result.getValue(node, columnNodes[c], columnValues[c]);
    const text = pivot.formatValue(columnValues[c], value);
    const cell = getCellProps || slots.cell ? new PivotCell(view, node, c, value, text) : undefined;
    const extra = cell && getCellProps?.(cell);
    cells.push(
      <div
        key={c}
        id={idOf(c)}
        data-c={c}
        role="gridcell"
        aria-colindex={c + 2}
        className={cx('pl-cell', classNames.cell, extra?.className)}
        data-total={columnTotals[c] === 1 || undefined}
        data-negative={(value !== null && value < 0) || undefined}
        data-active={activeColumn === c || undefined}
        title={extra?.title}
        style={{ left: headerWidth + offsets[c], width: offsets[c + 1] - offsets[c], ...extra?.style }}
      >
        {cell && slots.cell ? slots.cell(cell) : text}
      </div>,
    );
  }

  return (
    <div
      role="row"
      aria-rowindex={isTotal ? undefined : index + view.headers.length + 2}
      aria-level={level || undefined}
      aria-expanded={isGroup ? isOpen : undefined}
      aria-hidden={isPinned || undefined}
      className={cx('pl-row', classNames.row, isTotal && cx('pl-total-row', classNames.totalRow))}
      data-level={level}
      data-group={isGroup || undefined}
      data-open={isOpen || undefined}
      data-pinned={isPinned || undefined}
      style={{ top }}
      onClick={(event) => shared.onRowClick(event, node, index)}
    >
      <RowHeader {...props} id={idOf(-1)} isGroup={isGroup} isOpen={isOpen} level={level} />
      {cells}
    </div>
  );
});

interface RowHeaderProps extends RowProps {
  id: string | undefined;
  isGroup: boolean;
  isOpen: boolean;
  level: number;
}

function RowHeader({ shared, node, id, isGroup, isOpen, level, activeColumn }: RowHeaderProps) {
  const { view, pivot, classNames, slots, headerWidth, levelWidth, isTree } = shared;
  const { result } = view;
  const label = result.label('rows', node) ?? pivot.labels.grandTotal;
  const depth = Math.max(0, level - 1);
  const children = (
    <>
      {isGroup ? (
        <span className="pl-toggle" data-open={isOpen || undefined}>
          <Icon name="chevron" />
        </span>
      ) : (
        isTree && result.rows.depth > 1 && level > 0 && <span className="pl-toggle" />
      )}
      <span className="pl-ellipsis" title={label}>
        {label}
      </span>
    </>
  );
  const context = { label, field: result.fieldAt('rows', node), level, isGroup, isOpen, children };
  return (
    <div
      id={id}
      data-c={-1}
      role="rowheader"
      aria-colindex={1}
      className={cx('pl-row-header', classNames.rowHeader)}
      data-active={activeColumn === -1 || undefined}
      style={{ width: headerWidth }}
    >
      {depth > 0 && (
        <span className={cx('pl-indent', isTree && 'pl-guides')} style={{ width: depth * (isTree ? INDENT : levelWidth) }} />
      )}
      {slots.rowHeader ? slots.rowHeader({ ...context, path: result.rows.path(node) }) : children}
    </div>
  );
}

interface ColumnHeadersProps {
  shared: Shared;
  firstColumn: number;
  lastColumn: number;
  onResize: (column: number, width: number | null) => void;
}

function ColumnHeaders({ shared, firstColumn, lastColumn, onResize }: ColumnHeadersProps) {
  const { pivot, classNames } = useUI();
  const { labels, config } = pivot;
  const { view, slots, offsets, rowHeight, headerWidth } = shared;
  const { result, headers, columnNodes, columnValues, columnTotals } = view;
  const sort = config.valueSort;
  const sortNode = sort ? result.columns.find(sort.path) : -1;

  const box = (start: number, span: number, level: number, rowSpan: number): CSSProperties => ({
    left: headerWidth + offsets[start],
    width: offsets[start + span] - offsets[start],
    top: level * rowHeight,
    height: rowSpan * rowHeight,
  });
  // Long groups keep their name in view while you scroll along them.
  const stick = { left: headerWidth };
  const className = cx('pl-header-cell', classNames.headerCell);

  const group = (header: HeaderCell) => {
    const { node, kind, open } = header;
    const label =
      kind === 'group' ? result.label('columns', node)! : kind === 'subtotal' ? labels.total : labels.grandTotal;
    const children = (
      <>
        {header.expandable && (
          <span className="pl-toggle" data-open={open || undefined}>
            <Icon name="chevron" />
          </span>
        )}
        <span className="pl-ellipsis" title={label}>
          {label}
        </span>
      </>
    );
    const content =
      slots.columnHeader?.({ label, path: result.columns.path(node), kind, children }) ?? children;
    return (
      <div
        key={`${kind}${node}`}
        role="columnheader"
        aria-colindex={header.start + 2}
        aria-colspan={header.span}
        aria-expanded={header.expandable ? open : undefined}
        className={className}
        data-total={kind !== 'group' || undefined}
        style={box(header.start, header.span, header.level, header.rowSpan)}
      >
        {header.expandable ? (
          <button
            type="button"
            className="pl-header-content"
            style={stick}
            onClick={() => pivot.toggle('columns', node)}
          >
            {content}
          </button>
        ) : (
          <span className="pl-header-content" style={stick}>
            {content}
          </span>
        )}
      </div>
    );
  };

  const values: ReactNode[] = [];
  for (let c = firstColumn; c < lastColumn; c++) {
    const value = result.values[columnValues[c]];
    const label = pivot.valueLabel(columnValues[c]);
    const direction = value && sort?.value === value.id && sortNode === columnNodes[c] ? sort.direction : undefined;
    const children = (
      <>
        <span className="pl-ellipsis" title={label}>
          {label}
        </span>
        {direction && <Icon name={direction === 'asc' ? 'up' : 'down'} />}
      </>
    );
    values.push(
      <div
        key={c}
        role="columnheader"
        aria-colindex={c + 2}
        aria-sort={direction && (direction === 'asc' ? 'ascending' : 'descending')}
        className={cx(className, 'pl-value-header')}
        data-total={columnTotals[c] === 1 || undefined}
        style={box(c, 1, headers.length, 1)}
      >
        {value && (
          <button
            type="button"
            className="pl-header-content"
            aria-label={labels.sortByValue(label)}
            onClick={() => pivot.toggleValueSort(c)}
          >
            {slots.columnHeader?.({ label, path: result.columns.path(columnNodes[c]), kind: 'value', children }) ??
              children}
          </button>
        )}
        <ResizeHandle
          width={offsets[c + 1] - offsets[c]}
          onResize={(width) => onResize(c, width)}
          onReset={() => onResize(c, null)}
        />
      </div>,
    );
  }

  return (
    <>
      {headers.map((cells) => cellsInView(cells, firstColumn, lastColumn).map(group))}
      {values}
    </>
  );
}

function cellsInView(cells: HeaderCell[], firstColumn: number, lastColumn: number): HeaderCell[] {
  let low = 0;
  let high = cells.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (cells[middle].start + cells[middle].span <= firstColumn) low = middle + 1;
    else high = middle;
  }
  let end = low;
  while (end < cells.length && cells[end].start < lastColumn) end++;
  return cells.slice(low, end);
}

interface CornerProps {
  isTree: boolean;
  width: number;
  height: number;
  levelWidth: number;
  onResize: (width: number) => void;
}

/** The field names of both hierarchies. Click one to open all groups down to that level. */
function Corner({ isTree, width, height, levelWidth, onResize }: CornerProps) {
  const { pivot } = useUI();
  const { result, expansion, engine, labels, view } = pivot;
  // With several header rows there is room for long hierarchies on two lines.
  const canWrap = view.headers.length > 2 || undefined;

  const names = (axis: Axis, fields: string[], itemStyle?: CSSProperties) =>
    fields.map((field, level) => {
      const label = engine.field(field)!.label;
      return (
        <button
          key={field}
          type="button"
          className="pl-level"
          title={labels.showLevel(label)}
          data-shown={level <= expansion[axis].depth || undefined}
          style={itemStyle}
          onClick={() => pivot.expandTo(axis, level)}
        >
          <span className="pl-ellipsis">{label}</span>
        </button>
      );
    });

  return (
    <div className="pl-corner" style={{ width, height }}>
      {result.columnFields.length > 0 && (
        <div className="pl-levels" data-axis="columns" data-wrap={canWrap}>
          {names('columns', result.columnFields)}
        </div>
      )}
      <div
        className={cx('pl-levels', !isTree && 'pl-level-columns')}
        data-axis="rows"
        data-wrap={(isTree && canWrap) || undefined}
      >
        {names('rows', result.rowFields, isTree ? undefined : { width: levelWidth })}
      </div>
      <ResizeHandle width={width} onResize={onResize} />
    </div>
  );
}

interface ResizeHandleProps {
  width: number;
  onResize: (width: number) => void;
  onReset?: () => void;
}

function ResizeHandle({ width, onResize, onReset }: ResizeHandleProps) {
  const start = useRef<{ x: number; width: number } | null>(null);
  return (
    <span
      className="pl-resize"
      aria-hidden="true"
      onPointerDown={(event: PointerEvent<HTMLElement>) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { x: event.clientX, width };
      }}
      onPointerMove={(event) => {
        if (start.current) onResize(start.current.width + event.clientX - start.current.x);
      }}
      onPointerUp={() => (start.current = null)}
      onPointerCancel={() => (start.current = null)}
      onDoubleClick={onReset}
    />
  );
}
