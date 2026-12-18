import { useDeferredValue, useEffect, useMemo, useRef } from 'react';
import type { Aggregator } from '../core/aggregators';
import {
  ALL_LEVELS,
  createConfig,
  createExpansion,
  type FieldMove,
  moveField,
  type PivotConfigInput,
  removeField,
  setFilter,
  toggleGroup,
  updateValue,
} from '../core/config';
import { PivotEngine, type PivotResult } from '../core/engine';
import { createFormatters, toCSV, valueLabel } from '../core/format';
import type {
  Axis,
  AxisExpansion,
  ExpansionState,
  FieldDef,
  FilterConfig,
  PivotConfig,
  SortDirection,
  TotalsConfig,
  Zone,
} from '../core/types';
import { buildView, defaultTotals, type PivotView } from '../core/view';
import { defaultLabels, type Labels } from './labels';
import { sameFields, shallowEqual, useControllable, useStableCallback, useStableValue } from './utils';

export interface UsePivotOptions<T = any> {
  /** The records. Keep the same array between renders: a new array is a new data set. */
  data: readonly T[];
  /** Describes the columns. Every property of the first record is used when omitted. */
  fields?: readonly FieldDef<T>[];
  /** Extra aggregators, made with `defineAggregator`. */
  aggregators?: readonly Aggregator[];
  /** Layout to start with. */
  defaultConfig?: PivotConfigInput;
  /** Layout, when you keep it in your own state. Use with `onConfigChange`. */
  config?: PivotConfigInput;
  onConfigChange?: (config: PivotConfig) => void;
  /** Groups that start open. `{ rows: { depth: 1 } }` opens the first level. */
  defaultExpansion?: { rows?: Partial<AxisExpansion>; columns?: Partial<AxisExpansion> };
  expansion?: ExpansionState;
  onExpansionChange?: (expansion: ExpansionState) => void;
  totals?: Partial<TotalsConfig>;
  /** Locale for numbers. Defaults to the browser's. */
  locale?: string;
  labels?: Partial<Labels>;
}

export interface Pivot<T = any> {
  engine: PivotEngine<T>;
  labels: Labels;
  locale: string | undefined;

  /** The current layout. Plain JSON. */
  config: PivotConfig;
  setConfig(update: PivotConfigInput | ((config: PivotConfig) => PivotConfig)): void;
  expansion: ExpansionState;
  setExpansion(update: (expansion: ExpansionState) => ExpansionState): void;

  /** The computed table. It can trail `config` by a frame, so that dragging stays fluid. */
  view: PivotView<T>;
  result: PivotResult<T>;
  /** `true` while `view` is still catching up with `config`. */
  isPending: boolean;

  moveField(move: FieldMove): void;
  removeField(field: string): void;
  /** Adds a field where it fits best: numbers to Values, the rest to Rows. */
  addField(field: string): void;
  setAggregator(valueId: string, aggregator: string): void;
  setFilter(filter: FilterConfig): void;
  sortField(field: string, direction: SortDirection): void;
  /** Sorts rows by a visible column: descending, then ascending, then off. */
  toggleValueSort(visibleColumn: number): void;

  toggle(axis: Axis, node: number): void;
  /** Opens the first `levels` levels of groups and closes the rest. 0 closes everything. */
  expandTo(axis: Axis, levels: number): void;
  expandAll(): void;
  collapseAll(): void;

  formatValue(valueIndex: number, value: number | null): string;
  valueLabel(valueIndex: number): string;
  zonesOf(field: string): Zone[];
  toCSV(): string;
}

/** Everything a pivot table needs except the markup. Bring your own UI, or use the parts. */
export function usePivot<T = any>(options: UsePivotOptions<T>): Pivot<T> {
  const { data, locale } = options;
  const fields = useStableValue(options.fields, sameFields);
  const aggregators = useStableValue(options.aggregators, shallowEqual);
  const labels = useStableValue(options.labels, shallowEqual);
  const totals = useStableValue(options.totals, shallowEqual);

  const engine = useMemo(
    () => new PivotEngine<T>({ data, fields, aggregators }),
    [data, fields, aggregators],
  );
  useWarnAboutUnstableProps(engine);
  const allLabels = useMemo(() => ({ ...defaultLabels, ...labels }), [labels]);

  const controlled = useMemo(() => options.config && createConfig(options.config), [options.config]);
  const [config, updateConfig] = useControllable(
    controlled,
    () => createConfig(options.defaultConfig),
    options.onConfigChange,
  );
  const [expansion, setExpansion] = useControllable(
    options.expansion,
    () => createExpansion(options.defaultExpansion),
    options.onExpansionChange,
  );

  // The chips move at once. The table follows in a render that React may
  // interrupt, so a slow query never holds up a drag or a keystroke.
  const deferredConfig = useDeferredValue(config);
  const result = useMemo(() => engine.query(deferredConfig), [engine, deferredConfig]);
  const view = useMemo(
    () =>
      buildView(result, {
        expansion,
        totals: { ...defaultTotals, ...totals },
        valueSort: deferredConfig.valueSort,
      }),
    [result, expansion, totals, deferredConfig.valueSort],
  );
  const formatters = useMemo(() => createFormatters(result, locale), [result, locale]);

  const actions = {
    setConfig: useStableCallback((update: PivotConfigInput | ((config: PivotConfig) => PivotConfig)) =>
      updateConfig(typeof update === 'function' ? update : () => createConfig(update)),
    ),
    moveField: useStableCallback((move: FieldMove) =>
      updateConfig((c) => moveField(c, { aggregator: defaultAggregator(engine, move.field), ...move })),
    ),
    removeField: useStableCallback((field: string) => updateConfig((c) => removeField(c, field))),
    addField: useStableCallback((field: string) => {
      const to = engine.field(field)?.type === 'number' ? 'values' : 'rows';
      updateConfig((c) => moveField(c, { field, to, aggregator: defaultAggregator(engine, field) }));
    }),
    setAggregator: useStableCallback((id: string, aggregator: string) =>
      updateConfig((c) => updateValue(c, id, { aggregator })),
    ),
    setFilter: useStableCallback((filter: FilterConfig) => updateConfig((c) => setFilter(c, filter))),
    sortField: useStableCallback((field: string, direction: SortDirection) =>
      updateConfig((c) => ({ ...c, sort: { ...c.sort, [field]: direction }, valueSort: null })),
    ),
    toggleValueSort: useStableCallback((column: number) => {
      const value = result.values[view.columnValues[column]]?.id;
      if (value === undefined) return;
      const path = result.columns.path(view.columnNodes[column]);
      updateConfig((c) => {
        const current = c.valueSort;
        const isSame = current?.value === value && JSON.stringify(current.path) === JSON.stringify(path);
        if (isSame && current.direction === 'asc') return { ...c, valueSort: null };
        return { ...c, valueSort: { value, path, direction: isSame ? 'asc' : 'desc' } };
      });
    }),
    toggle: useStableCallback((axis: Axis, node: number) => {
      const path = result[axis].path(node);
      setExpansion((e) => ({ ...e, [axis]: toggleGroup(e[axis], path) }));
    }),
    expandTo: useStableCallback((axis: Axis, depth: number) =>
      setExpansion((e) => ({ ...e, [axis]: { depth, toggled: [] } })),
    ),
    expandAll: useStableCallback(() =>
      setExpansion(() => createExpansion({ rows: { depth: ALL_LEVELS }, columns: { depth: ALL_LEVELS } })),
    ),
    collapseAll: useStableCallback(() => setExpansion(() => createExpansion())),
    toCSV: useStableCallback(() => toCSV(view, { value: allLabels.value, total: allLabels.grandTotal })),
    zonesOf: useStableCallback((field: string) => {
      const zones: Zone[] = [];
      if (config.rows.includes(field)) zones.push('rows');
      if (config.columns.includes(field)) zones.push('columns');
      if (config.values.some((value) => value.field === field)) zones.push('values');
      if (config.filters.some((filter) => filter.field === field)) zones.push('filters');
      return zones;
    }),
  };

  return {
    engine,
    labels: allLabels,
    locale,
    config,
    expansion,
    setExpansion,
    view,
    result,
    isPending: deferredConfig !== config,
    formatValue: (index, value) => (value === null ? '' : (formatters[index]?.(value) ?? '')),
    valueLabel: (index) => valueLabel(result, index, allLabels.value),
    ...actions,
  };
}

function defaultAggregator(engine: PivotEngine, id: string): string {
  const field = engine.field(id);
  return field?.defaultAggregator ?? (field?.type === 'number' ? 'sum' : 'count');
}

/** A new `data` array or `accessor` on every render is correct but slow, so say so once. */
function useWarnAboutUnstableProps(engine: PivotEngine) {
  const recent = useRef({ engine, changes: 0, since: 0, warned: false });
  useEffect(() => {
    const state = recent.current;
    if (state.engine === engine || state.warned) return;
    const now = Date.now();
    if (now - state.since > 1000) {
      state.since = now;
      state.changes = 0;
    }
    state.engine = engine;
    if (++state.changes < 8) return;
    state.warned = true;
    console.warn(
      'pivotloom: `data`, `fields` or `aggregators` changes on every render, so the data is read again each time. ' +
        'Define them outside the component or wrap them in useMemo.',
    );
  }, [engine]);
}
