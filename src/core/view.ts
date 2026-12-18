import type { AxisTree } from './axis';
import type { PivotResult } from './engine';
import type { AxisExpansion, ExpansionState, Member, TotalsConfig, ValueSort } from './types';

export interface HeaderCell {
  /** Column node the header stands for. 0 = grand total. */
  node: number;
  /** Header row, from 0. */
  level: number;
  /** Number of header rows it covers. */
  rowSpan: number;
  /** First visible column it covers. */
  start: number;
  /** Number of visible columns it covers. */
  span: number;
  kind: 'group' | 'subtotal' | 'grandTotal';
  expandable: boolean;
  open: boolean;
}

export interface ViewOptions {
  expansion: ExpansionState;
  totals: TotalsConfig;
  valueSort?: ValueSort | null;
}

/**
 * What is on screen if you could scroll forever: the open rows and columns of
 * a result, flattened to lists that a virtual scroller can index into.
 */
export interface PivotView<T = any> {
  result: PivotResult<T>;
  /** Visible row → row node. The grand total row is not in this list. */
  rows: Int32Array;
  /** Visible row → visible row of its parent, or -1. */
  rowParents: Int32Array;
  isRowOpen(node: number): boolean;
  /** Visible column → column node. */
  columnNodes: Int32Array;
  /** Visible column → index in `result.values`. -1 when there are no values. */
  columnValues: Int32Array;
  /** Visible column → 1 when it shows a subtotal or the grand total. */
  columnTotals: Uint8Array;
  /** One list per header row, in column order. */
  headers: HeaderCell[][];
  /** `false` when the grand total row is switched off. */
  totalRow: 'top' | 'bottom' | false;
}

export const defaultTotals: TotalsConfig = { row: 'bottom', column: 'end', columnGroups: true };

export function buildView<T>(result: PivotResult<T>, options: ViewOptions): PivotView<T> {
  const { expansion, totals } = options;
  const isRowOpen = opener(result.rows, expansion.rows);
  const sortChildren = valueSorter(result, options.valueSort);
  return {
    result,
    isRowOpen,
    ...flattenRows(result.rows, isRowOpen, sortChildren),
    ...flattenColumns(result, opener(result.columns, expansion.columns), totals),
    // Without row fields the total row is all there is to show.
    totalRow: result.rows.depth === 0 ? 'top' : totals.row,
  };
}

function opener(tree: AxisTree, expansion: AxisExpansion) {
  const toggled = new Set<number>();
  for (const key of expansion.toggled) {
    const node = tree.find(JSON.parse(key) as Member[]);
    if (node > 0) toggled.add(node);
  }
  return (node: number) =>
    tree.hasChildren(node) && tree.level[node] <= expansion.depth !== toggled.has(node);
}

function valueSorter<T>(result: PivotResult<T>, sort: ValueSort | null | undefined) {
  const valueIndex = sort ? result.values.findIndex((value) => value.id === sort.value) : -1;
  const column = sort ? result.columns.find(sort.path) : -1;
  if (!sort || valueIndex < 0 || column < 0) return (nodes: Int32Array) => nodes;

  const sign = sort.direction === 'asc' ? 1 : -1;
  return (nodes: Int32Array) => {
    // Read each value once: a comparator that looks cells up is many times slower.
    const keys = Array.from(nodes, (node) => ({ node, value: result.getValue(node, column, valueIndex) }));
    keys.sort((a, b) => {
      if (a.value === null) return b.value === null ? 0 : 1;
      if (b.value === null) return -1;
      return (a.value - b.value) * sign;
    });
    return Int32Array.from(keys, (key) => key.node);
  };
}

function flattenRows(
  tree: AxisTree,
  isOpen: (node: number) => boolean,
  order: (nodes: Int32Array) => Int32Array,
) {
  const rows = new Int32Array(tree.size - 1);
  const parents = new Int32Array(tree.size - 1);
  let count = 0;
  const visit = (parent: number, parentIndex: number) => {
    for (const node of order(tree.children(parent))) {
      const index = count++;
      rows[index] = node;
      parents[index] = parentIndex;
      if (isOpen(node)) visit(node, index);
    }
  };
  visit(0, -1);
  return { rows: rows.slice(0, count), rowParents: parents.slice(0, count) };
}

function flattenColumns<T>(
  result: PivotResult<T>,
  isOpen: (node: number) => boolean,
  totals: TotalsConfig,
) {
  const tree = result.columns;
  const valueCount = Math.max(1, result.values.length);
  const nodes: number[] = [];
  const values: number[] = [];
  const isTotal: number[] = [];
  const headers: HeaderCell[][] = Array.from({ length: tree.depth }, () => []);

  const addLeaf = (node: number, kind: HeaderCell['kind'], level: number) => {
    const start = nodes.length;
    for (let v = 0; v < valueCount; v++) {
      nodes.push(node);
      values.push(result.values.length ? v : -1);
      isTotal.push(kind === 'group' ? 0 : 1);
    }
    headers[level]?.push({
      node,
      level,
      rowSpan: tree.depth - level,
      start,
      span: valueCount,
      kind,
      expandable: kind === 'group' && tree.hasChildren(node),
      open: false,
    });
  };

  const visit = (parent: number, level: number) => {
    for (const node of tree.children(parent)) {
      if (!isOpen(node)) {
        addLeaf(node, 'group', level);
        continue;
      }
      const start = nodes.length;
      const header: HeaderCell = {
        node, level, rowSpan: 1, start, span: 0, kind: 'group', expandable: true, open: true,
      };
      headers[level].push(header);
      visit(node, level + 1);
      if (totals.columnGroups) addLeaf(node, 'subtotal', level + 1);
      header.span = nodes.length - start;
    }
  };

  // Without column fields the total column is all there is to show.
  const totalColumn = tree.depth === 0 ? 'end' : totals.column;
  if (totalColumn === 'start') addLeaf(0, 'grandTotal', 0);
  visit(0, 0);
  if (totalColumn === 'end') addLeaf(0, 'grandTotal', 0);

  // Levels that nobody has opened need no header row.
  while (headers.length > 1 && headers[headers.length - 1].length === 0) headers.pop();
  for (const header of headers.flat()) {
    header.rowSpan = Math.min(header.rowSpan, headers.length - header.level);
  }

  return {
    columnNodes: Int32Array.from(nodes),
    columnValues: Int32Array.from(values),
    columnTotals: Uint8Array.from(isTotal),
    headers,
  };
}
