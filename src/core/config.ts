import type {
  AxisExpansion,
  ExpansionState,
  FilterConfig,
  Member,
  PivotConfig,
  SortDirection,
  ValueConfig,
  ValueSort,
  Zone,
} from './types';

/** A config as you would write it by hand. Everything is optional. */
export interface PivotConfigInput {
  rows?: readonly string[];
  columns?: readonly string[];
  /** A field id on its own means "sum of that field". */
  values?: readonly (string | { id?: string; field: string; aggregator?: string; label?: string })[];
  filters?: readonly (string | FilterConfig)[];
  sort?: Readonly<Record<string, SortDirection>>;
  valueSort?: ValueSort | null;
}

/** Fills in everything that was left out. */
export function createConfig(input: PivotConfigInput = {}): PivotConfig {
  const values: ValueConfig[] = [];
  for (const entry of input.values ?? []) {
    const value = typeof entry === 'string' ? { field: entry } : entry;
    const aggregator = value.aggregator ?? 'sum';
    values.push({ ...value, aggregator, id: value.id ?? freeValueId(values, value.field, aggregator) });
  }
  return {
    rows: [...(input.rows ?? [])],
    columns: [...(input.columns ?? [])],
    values,
    filters: (input.filters ?? []).map((f) => (typeof f === 'string' ? { field: f } : { ...f })),
    sort: { ...input.sort },
    valueSort: input.valueSort ?? null,
  };
}

function freeValueId(values: ValueConfig[], field: string, aggregator: string): string {
  const base = `${field}:${aggregator}`;
  let id = base;
  for (let n = 2; values.some((value) => value.id === id); n++) id = `${base}:${n}`;
  return id;
}

export interface FieldMove {
  field: string;
  /** Where the field comes from. Leave out when it comes from the field list. */
  from?: { zone: Zone; index: number };
  /** Where it goes. `null` takes it out of the pivot. */
  to: Zone | null;
  /** Position in the target zone, counted before the move. Defaults to the end. */
  index?: number;
  /** Aggregator for a field that becomes a value. */
  aggregator?: string;
}

/**
 * Moves a field between zones, or within one.
 *
 * Rows and columns share one hierarchy, so a field is in at most one of them.
 * The same field can be a value several times.
 */
export function moveField(config: PivotConfig, move: FieldMove): PivotConfig {
  const { field, from, to } = move;
  const rows = [...config.rows];
  const columns = [...config.columns];
  const values = [...config.values];
  const filters = [...config.filters];
  const zones = { rows, columns, values, filters };
  let index = move.index ?? (to ? zones[to].length : 0);

  const remove = (zone: Zone, at: number) => {
    if (at < 0) return;
    zones[zone].splice(at, 1);
    if (zone === to && at < index) index--;
  };

  if (to === 'values') {
    const value =
      from?.zone === 'values'
        ? values[from.index]
        : {
            id: freeValueId(values, field, move.aggregator ?? 'sum'),
            field,
            aggregator: move.aggregator ?? 'sum',
          };
    if (from) leave(from);
    values.splice(index, 0, value);
  } else if (to === 'filters') {
    const existing = filters.findIndex((f) => f.field === field);
    const filter = filters[existing] ?? { field };
    if (from && from.zone !== 'filters') leave(from);
    remove('filters', existing);
    filters.splice(index, 0, filter);
  } else if (to) {
    if (from && from.zone !== 'rows' && from.zone !== 'columns') leave(from);
    remove('rows', rows.indexOf(field));
    remove('columns', columns.indexOf(field));
    zones[to].splice(index, 0, field);
  } else if (from) {
    remove(from.zone, from.index);
  } else {
    return removeField(config, field);
  }

  return tidy(config, { ...config, rows, columns, values, filters });

  function leave(source: { zone: Zone; index: number }) {
    // Moving a filter chip to another zone must not silently change the numbers.
    if (source.zone === 'filters' && isActive(filters[source.index])) return;
    remove(source.zone, source.index);
  }
}

/** Takes a field out of every zone. */
export function removeField(config: PivotConfig, field: string): PivotConfig {
  return tidy(config, {
    ...config,
    rows: config.rows.filter((id) => id !== field),
    columns: config.columns.filter((id) => id !== field),
    values: config.values.filter((value) => value.field !== field),
    filters: config.filters.filter((filter) => filter.field !== field),
  });
}

/** Drops a value sort that points at a column that is gone. */
function tidy(before: PivotConfig, after: PivotConfig): PivotConfig {
  const sort = after.valueSort;
  if (!sort) return after;
  const columnsChanged = sort.path.length > 0 && before.columns.join('\0') !== after.columns.join('\0');
  const valueGone = !after.values.some((value) => value.id === sort.value);
  return columnsChanged || valueGone ? { ...after, valueSort: null } : after;
}

/** Whether a filter constrains anything. */
export function isActive(filter: FilterConfig): boolean {
  return Boolean(
    filter.include || filter.exclude?.length || filter.min !== undefined || filter.max !== undefined,
  );
}

export function setFilter(config: PivotConfig, filter: FilterConfig): PivotConfig {
  const at = config.filters.findIndex((f) => f.field === filter.field);
  const filters = [...config.filters];
  if (at < 0) filters.push(filter);
  else filters[at] = filter;
  return { ...config, filters };
}

export function updateValue(
  config: PivotConfig,
  id: string,
  change: Partial<Omit<ValueConfig, 'id'>>,
): PivotConfig {
  return {
    ...config,
    values: config.values.map((value) => (value.id === id ? { ...value, ...change } : value)),
  };
}

/** Level number that means "every level". */
export const ALL_LEVELS = 99;

export function createExpansion(
  input: { rows?: Partial<AxisExpansion>; columns?: Partial<AxisExpansion> } = {},
): ExpansionState {
  return {
    rows: { depth: 0, toggled: [], ...input.rows },
    columns: { depth: 0, toggled: [], ...input.columns },
  };
}

/** Opens a closed group or closes an open one. */
export function toggleGroup(expansion: AxisExpansion, path: readonly Member[]): AxisExpansion {
  const key = JSON.stringify(path);
  const toggled = expansion.toggled.includes(key)
    ? expansion.toggled.filter((k) => k !== key)
    : [...expansion.toggled, key];
  return { ...expansion, toggled };
}
