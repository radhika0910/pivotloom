import type { AxisTree } from './axis';
import { PairMap } from './pair-map';

/**
 * Every non-empty (row group × column group) pair, subtotals included.
 *
 * Built once per layout. Each record knows its deepest cell, and each cell
 * knows which bigger cell it adds up into, so any aggregator can fill in all
 * the subtotals with one pass over the cells and without touching the records
 * again.
 */
export class CellIndex {
  readonly size: number;
  /** Record position → deepest cell. */
  readonly leafOf: Int32Array;
  /** Cell → same row, one column level up. -1 when there is none. */
  readonly columnTarget: Int32Array;
  /** Cell → one row level up, same column. -1 when there is none. */
  readonly rowTarget: Int32Array;
  private readonly index: PairMap;

  constructor(rows: AxisTree, columns: AxisTree) {
    const n = rows.leafOf.length;
    const index = new PairMap(Math.min(n, 1 << 16));
    const leafOf = new Int32Array(n);
    for (let i = 0; i < n; i++) leafOf[i] = index.getOrAdd(rows.leafOf[i], columns.leafOf[i]);

    // Each step reads one finished range of cells and appends the next one, so
    // a cell's target always has a higher id than the cell itself.
    const rollUp = (from: number, axis: 'a' | 'b', parent: Int32Array): Int32Array => {
      const to = index.size;
      const target = new Int32Array(to - from);
      for (let cell = from; cell < to; cell++) {
        const row = index.a[cell];
        const column = index.b[cell];
        target[cell - from] =
          axis === 'a' ? index.getOrAdd(parent[row], column) : index.getOrAdd(row, parent[column]);
      }
      return target;
    };

    const columnParts: Int32Array[] = [];
    for (let l = columns.depth, from = 0; l > 0; l--) {
      const part = rollUp(from, 'b', columns.parent);
      from += part.length;
      columnParts.push(part);
    }
    const rowParts: Int32Array[] = [];
    for (let l = rows.depth, from = 0; l > 0; l--) {
      const part = rollUp(from, 'a', rows.parent);
      from += part.length;
      rowParts.push(part);
    }

    this.index = index;
    this.size = index.size;
    this.leafOf = leafOf;
    this.columnTarget = concat(columnParts, this.size);
    this.rowTarget = concat(rowParts, this.size);
  }

  /** The cell at a row node and column node, or -1 when no record falls in it. */
  find(row: number, column: number): number {
    return this.index.find(row, column);
  }

  /** Calls `merge` for each step of the roll-up, children before parents. */
  rollUp(merge: (into: number, from: number) => void): void {
    const { columnTarget, rowTarget, size } = this;
    for (let cell = 0; cell < size; cell++) {
      const target = columnTarget[cell];
      if (target >= 0) merge(target, cell);
    }
    for (let cell = 0; cell < size; cell++) {
      const target = rowTarget[cell];
      if (target >= 0) merge(target, cell);
    }
  }
}

function concat(parts: Int32Array[], size: number): Int32Array {
  const out = new Int32Array(size).fill(-1);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
