/** A normalised group value. Dates are stored as epoch milliseconds, blanks as `null`. */
export type Member = string | number | boolean | null;

export type FieldType = 'string' | 'number' | 'date' | 'boolean';

export type SortDirection = 'asc' | 'desc';

/** A number formatter: either `Intl.NumberFormat` options or your own function. */
export type NumberFormat = Intl.NumberFormatOptions | ((value: number) => string);

/** Describes one column of the source data. Only `id` is required. */
export interface FieldDef<T = any> {
  /** Unique id. Also the property that is read from each record, unless `accessor` is set. */
  id: string;
  /** Text shown in the UI. Defaults to `id`. */
  label?: string;
  /** Inferred from the data when omitted. Set it to turn CSV strings into numbers or dates. */
  type?: FieldType;
  /** Computes the value. Use it for derived fields, such as the month of a date. */
  accessor?: (record: T) => unknown;
  /** Order of the members: a list such as `['Jan', 'Feb', …]`, or a comparator. */
  order?: readonly Member[] | ((a: Member, b: Member) => number);
  /** Text for a member in row headers, column headers and filters. */
  formatMember?: (member: Member) => string;
  /** How this field's numbers are shown when it is used as a value. */
  format?: NumberFormat;
  /** Aggregator used when the field is dropped into Values. */
  defaultAggregator?: string;
}

/** A measure: one field with one aggregator. The same field can be used more than once. */
export interface ValueConfig {
  id: string;
  field: string;
  aggregator: string;
  label?: string;
}

/** Keeps records whose value passes. A filter with no constraint keeps everything. */
export interface FilterConfig {
  field: string;
  /** Keep only these members. */
  include?: Member[];
  /** Drop these members. */
  exclude?: Member[];
  /** Inclusive lower bound, for numbers and dates (epoch ms). */
  min?: number;
  /** Inclusive upper bound, for numbers and dates (epoch ms). */
  max?: number;
}

/** Sorts rows by a measure, inside each parent group. */
export interface ValueSort {
  /** `id` of the value to sort by. */
  value: string;
  /** Column to read it from. `[]` is the grand total column. */
  path: Member[];
  direction: SortDirection;
}

/** The whole pivot definition. Plain JSON: store it, send it, restore it. */
export interface PivotConfig {
  /** Row hierarchy, outermost field first. */
  rows: string[];
  /** Column hierarchy, outermost field first. */
  columns: string[];
  values: ValueConfig[];
  filters: FilterConfig[];
  /** Member order per field. Ascending when a field is missing. */
  sort: Record<string, SortDirection>;
  valueSort: ValueSort | null;
}

/** Which groups are open on one axis. */
export interface AxisExpansion {
  /** Groups at a level below this number are open by default. 0 = all closed. */
  depth: number;
  /** Paths that differ from the default, as `JSON.stringify(path)`. */
  toggled: string[];
}

export interface ExpansionState {
  rows: AxisExpansion;
  columns: AxisExpansion;
}

export interface TotalsConfig {
  /** Grand total row. */
  row: 'top' | 'bottom' | false;
  /** Grand total column. */
  column: 'start' | 'end' | false;
  /** A total column for every open column group. */
  columnGroups: boolean;
}

export type Axis = 'rows' | 'columns';
export type Zone = 'rows' | 'columns' | 'values' | 'filters';
