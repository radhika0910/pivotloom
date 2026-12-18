import { type Aggregator, builtInAggregators } from './aggregators';
import { AxisTree } from './axis';
import { CellIndex } from './cells';
import {
  type DimensionColumn,
  defaultMemberLabel,
  encodeDimension,
  encodeMeasure,
  inferType,
} from './columns';
import { isActive } from './config';
import type { Axis, FieldDef, FieldType, FilterConfig, Member, PivotConfig, ValueConfig } from './types';

export interface ResolvedField extends FieldDef {
  label: string;
  type: FieldType;
}

export interface EngineOptions<T = any> {
  data: readonly T[];
  /** Describes the columns. Every property of the first record is used when omitted. */
  fields?: readonly FieldDef<T>[];
  /** Extra aggregators. One with a built-in id replaces the built-in. */
  aggregators?: readonly Aggregator[];
}

export interface MemberCount {
  member: Member;
  count: number;
}

/** Keeps the most recently used results, so undoing a change costs nothing. */
class Recent<V> {
  private map = new Map<string, V>();
  constructor(private limit: number) {}
  get(key: string, make: () => V): V {
    let value = this.map.get(key);
    if (value === undefined) value = make();
    else this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.limit) this.map.delete(this.map.keys().next().value!);
    return value;
  }
}

/**
 * Holds one data set in columnar form and answers pivot queries on it.
 *
 * A column is only encoded the first time a query needs it, and each stage of
 * a query is cached: changing an aggregator does not regroup, and changing the
 * columns does not rebuild the rows.
 */
export class PivotEngine<T = any> {
  readonly data: readonly T[];
  readonly fields: readonly ResolvedField[];
  readonly aggregators: ReadonlyMap<string, Aggregator>;

  private readonly fieldById: Map<string, ResolvedField>;
  private readonly dimensions = new Map<string, DimensionColumn>();
  private readonly measures = new Map<string, Float64Array>();
  private readonly filterCache = new Recent<Int32Array | null>(4);
  private readonly axisCache = new Recent<AxisTree>(6);
  private readonly cellCache = new Recent<CellIndex>(3);
  private readonly valueCache = new Recent<Float64Array>(12);

  constructor({ data, fields, aggregators = [] }: EngineOptions<T>) {
    this.data = data;
    const defs = fields ?? Object.keys((data[0] as object) ?? {}).map((id) => ({ id }) as FieldDef<T>);
    this.fields = defs.map((field) => ({
      ...field,
      label: field.label ?? field.id,
      type: field.type ?? inferType(data, field),
    }));
    this.fieldById = new Map(this.fields.map((field) => [field.id, field]));
    this.aggregators = new Map([...builtInAggregators, ...aggregators].map((a) => [a.id, a]));
  }

  field(id: string): ResolvedField | undefined {
    return this.fieldById.get(id);
  }

  dimension(id: string): DimensionColumn {
    let column = this.dimensions.get(id);
    if (!column) {
      const field = this.require(id);
      column = encodeDimension(this.data, field, field.type);
      this.dimensions.set(id, column);
    }
    return column;
  }

  memberLabel(fieldId: string, member: Member): string {
    const field = this.fieldById.get(fieldId);
    if (field?.formatMember) return field.formatMember(member);
    return defaultMemberLabel(member, field && this.dimension(fieldId).dateStyle);
  }

  /** All members of a field in order, with their number of records. Ignores filters. */
  memberCounts(id: string): MemberCount[] {
    const { codes, members, rank } = this.dimension(id);
    const out: MemberCount[] = new Array(members.length);
    members.forEach((member, code) => (out[rank[code]] = { member, count: 0 }));
    for (let i = 0; i < codes.length; i++) out[rank[codes[i]]].count++;
    return out;
  }

  /** Smallest and largest number in a field, or `null` when it has none. */
  extent(id: string): [number, number] | null {
    const numbers = this.filterNumbers(this.require(id));
    let low = Infinity;
    let high = -Infinity;
    for (const value of numbers) {
      if (value < low) low = value;
      if (value > high) high = value;
    }
    return low <= high ? [low, high] : null;
  }

  query(config: PivotConfig): PivotResult<T> {
    const started = now();
    const known = (id: string) => this.fieldById.has(id);
    const rowIds = config.rows.filter(known);
    const columnIds = config.columns.filter(known);
    const values = config.values.filter((v) => known(v.field) && this.aggregators.has(v.aggregator));
    const filters = config.filters.filter((f) => known(f.field) && isActive(f));

    const filterKey = JSON.stringify(filters);
    const records = this.filterCache.get(filterKey, () => this.applyFilters(filters));
    const count = records ? records.length : this.data.length;

    const axis = (ids: string[]) => {
      const directions = ids.map((id) => config.sort[id] ?? 'asc');
      const key = JSON.stringify([ids, directions, filterKey]);
      const tree = this.axisCache.get(
        key,
        () => new AxisTree(ids.map((id) => this.dimension(id)), directions, records, count),
      );
      return { key, tree };
    };
    const rows = axis(rowIds);
    const columns = axis(columnIds);

    const cellKey = rows.key + columns.key;
    const cells = this.cellCache.get(cellKey, () => new CellIndex(rows.tree, columns.tree));
    const input = (field: ResolvedField) => ({
      cells,
      count,
      records,
      numbers: () => this.measure(field),
      codes: () => {
        const { codes, codeOf } = this.dimension(field.id);
        return { codes, blank: codeOf.get(null) ?? -1 };
      },
      record: (index: number) => this.data[index],
    });
    const results = values.map(({ field, aggregator }) =>
      this.valueCache.get(JSON.stringify([field, aggregator, cellKey]), () =>
        this.aggregators.get(aggregator)!.compute(input(this.require(field))),
      ),
    );

    return new PivotResult(this, {
      rowFields: rowIds,
      columnFields: columnIds,
      values,
      rows: rows.tree,
      columns: columns.tree,
      cells,
      results,
      records,
      recordCount: count,
      elapsed: now() - started,
    });
  }

  private require(id: string): ResolvedField {
    const field = this.fieldById.get(id);
    if (!field) throw new Error(`Unknown field "${id}"`);
    return field;
  }

  private measure(field: ResolvedField): Float64Array {
    let column = this.measures.get(field.id);
    if (!column) {
      column = encodeMeasure(this.data, field);
      this.measures.set(field.id, column);
    }
    return column;
  }

  /** Range filters compare dates as epoch ms, also when the source holds strings. */
  private filterNumbers(field: ResolvedField): Float64Array {
    if (field.type !== 'date') return this.measure(field);
    const { codes, members } = this.dimension(field.id);
    return Float64Array.from(codes, (code) => (members[code] as number | null) ?? NaN);
  }

  private applyFilters(filters: FilterConfig[]): Int32Array | null {
    if (filters.length === 0) return null;
    const n = this.data.length;
    const keep = new Uint8Array(n).fill(1);
    for (const filter of filters) {
      if (filter.include || filter.exclude) {
        const { codes, members, codeOf } = this.dimension(filter.field);
        const pass = new Uint8Array(members.length).fill(filter.include ? 0 : 1);
        for (const member of filter.include ?? []) {
          const code = codeOf.get(member);
          if (code !== undefined) pass[code] = 1;
        }
        for (const member of filter.exclude ?? []) {
          const code = codeOf.get(member);
          if (code !== undefined) pass[code] = 0;
        }
        for (let i = 0; i < n; i++) keep[i] &= pass[codes[i]];
      }
      if (filter.min !== undefined || filter.max !== undefined) {
        const low = filter.min ?? -Infinity;
        const high = filter.max ?? Infinity;
        const numbers = this.filterNumbers(this.require(filter.field));
        for (let i = 0; i < n; i++) if (!(numbers[i] >= low && numbers[i] <= high)) keep[i] = 0;
      }
    }
    let count = 0;
    for (let i = 0; i < n; i++) count += keep[i];
    const records = new Int32Array(count);
    for (let i = 0, at = 0; i < n; i++) if (keep[i]) records[at++] = i;
    return records;
  }
}

interface ResultParts {
  rowFields: string[];
  columnFields: string[];
  values: ValueConfig[];
  rows: AxisTree;
  columns: AxisTree;
  cells: CellIndex;
  results: Float64Array[];
  records: Int32Array | null;
  recordCount: number;
  elapsed: number;
}

/** The answer to one query. Every lookup on it is O(1). */
export class PivotResult<T = any> {
  readonly rowFields: string[];
  readonly columnFields: string[];
  readonly values: ValueConfig[];
  readonly rows: AxisTree;
  readonly columns: AxisTree;
  /** Records left after filtering. */
  readonly recordCount: number;
  /** Milliseconds the query took. */
  readonly elapsed: number;
  private readonly parts: ResultParts;

  constructor(
    readonly engine: PivotEngine<T>,
    parts: ResultParts,
  ) {
    this.parts = parts;
    this.rowFields = parts.rowFields;
    this.columnFields = parts.columnFields;
    this.values = parts.values;
    this.rows = parts.rows;
    this.columns = parts.columns;
    this.recordCount = parts.recordCount;
    this.elapsed = parts.elapsed;
  }

  /** Value at a row node and column node. `null` when there is nothing there. */
  getValue(row: number, column: number, valueIndex: number): number | null {
    const result = this.parts.results[valueIndex];
    if (!result) return null;
    const cell = this.parts.cells.find(row, column);
    if (cell < 0) return null;
    const value = result[cell];
    return value === value ? value : null;
  }

  /** The source records behind a cell (drill-through). Scans the data, so call it on demand. */
  getRecords(row: number, column: number): T[] {
    const { rows, columns, records, recordCount } = this.parts;
    const out: T[] = [];
    for (let i = 0; i < recordCount; i++) {
      if (rows.isWithin(rows.leafOf[i], row) && columns.isWithin(columns.leafOf[i], column)) {
        out.push(this.engine.data[records ? records[i] : i]);
      }
    }
    return out;
  }

  fieldAt(axis: Axis, node: number): string | undefined {
    return axis === 'rows'
      ? this.rowFields[this.rows.level[node] - 1]
      : this.columnFields[this.columns.level[node] - 1];
  }

  /** Text for a group. `null` for the grand total. */
  label(axis: Axis, node: number): string | null {
    const field = this.fieldAt(axis, node);
    return field === undefined ? null : this.engine.memberLabel(field, this[axis].member(node));
  }
}

const now = () => (typeof performance === 'undefined' ? Date.now() : performance.now());
