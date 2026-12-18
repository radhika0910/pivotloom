import type { PivotResult } from '../core/engine';
import type { Member, ValueConfig } from '../core/types';
import type { PivotView } from '../core/view';

/** One body cell, as slots and callbacks see it. Paths are only worked out when you read them. */
export class PivotCell<T = any> {
  constructor(
    private readonly view: PivotView<T>,
    private readonly rowNode: number,
    private readonly visibleColumn: number,
    /** The raw number. `null` when no record falls in this cell. */
    readonly value: number | null,
    /** The number as text. */
    readonly formatted: string,
  ) {}

  get result(): PivotResult<T> {
    return this.view.result;
  }
  private get columnNode(): number {
    return this.view.columnNodes[this.visibleColumn];
  }
  /** Which measure this is. `undefined` when there are no values. */
  get measure(): ValueConfig | undefined {
    return this.result.values[this.view.columnValues[this.visibleColumn]];
  }
  /** Row groups from the outermost in. `[]` in the grand total row. */
  get rowPath(): Member[] {
    return this.result.rows.path(this.rowNode);
  }
  /** Column groups from the outermost in. `[]` in the grand total column. */
  get columnPath(): Member[] {
    return this.result.columns.path(this.columnNode);
  }
  /** Row level: 1 for the outermost group, 0 for the grand total row. */
  get rowLevel(): number {
    return this.result.rows.level[this.rowNode];
  }
  /** Whether the row holds smaller groups. */
  get isGroup(): boolean {
    return this.result.rows.hasChildren(this.rowNode);
  }
  /** Whether this is in a subtotal column, the grand total column or the grand total row. */
  get isTotal(): boolean {
    return this.rowNode === 0 || this.view.columnTotals[this.visibleColumn] === 1;
  }
  /** The same measure, summed over the whole row. Use it for a share of the row. */
  get rowTotal(): number | null {
    return this.result.getValue(this.rowNode, 0, this.view.columnValues[this.visibleColumn]);
  }
  /** The same measure for the whole column. Use it for a share of the column. */
  get columnTotal(): number | null {
    return this.result.getValue(0, this.columnNode, this.view.columnValues[this.visibleColumn]);
  }
  /** The source records behind the number (drill-through). Scans the data: call it on demand. */
  getRecords(): T[] {
    return this.result.getRecords(this.rowNode, this.columnNode);
  }
}
