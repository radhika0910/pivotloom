import type { CellIndex } from './cells';
import { PairMap } from './pair-map';
import type { NumberFormat } from './types';

export interface AggregateInput {
  cells: CellIndex;
  /** Number of records left after filtering. */
  count: number;
  /** Position → index into the source data. `null` when nothing is filtered out. */
  records: Int32Array | null;
  /** The field as numbers, by record index. `NaN` when blank. */
  numbers(): Float64Array;
  /** The field as member codes, by record index, and the code that means blank (-1 if none). */
  codes(): { codes: Int32Array; blank: number };
  record(index: number): unknown;
}

export interface Aggregator {
  id: string;
  label: string;
  /** How results are shown. Defaults to the format of the field. */
  format?: NumberFormat;
  /** Returns one result per cell. `NaN` means empty. */
  compute(input: AggregateInput): Float64Array;
}

/** Folds the field's numbers into one value per cell, then into every subtotal. */
function fold(input: AggregateInput, combine: (a: number, b: number) => number): Float64Array {
  const { cells, count, records } = input;
  const numbers = input.numbers();
  const { leafOf } = cells;
  const out = new Float64Array(cells.size).fill(NaN);
  for (let i = 0; i < count; i++) {
    const value = numbers[records ? records[i] : i];
    if (value !== value) continue;
    const cell = leafOf[i];
    const current = out[cell];
    out[cell] = current === current ? combine(current, value) : value;
  }
  cells.rollUp((into, from) => {
    const value = out[from];
    if (value !== value) return;
    const current = out[into];
    out[into] = current === current ? combine(current, value) : value;
  });
  return out;
}

function countNumbers(input: AggregateInput): Float64Array {
  const { cells, count, records } = input;
  const numbers = input.numbers();
  const out = new Float64Array(cells.size);
  for (let i = 0; i < count; i++) {
    const value = numbers[records ? records[i] : i];
    if (value === value) out[cells.leafOf[i]]++;
  }
  cells.rollUp((into, from) => (out[into] += out[from]));
  return out;
}

const add = (a: number, b: number) => a + b;
const wholeNumber: NumberFormat = { maximumFractionDigits: 0 };

const sum: Aggregator = {
  id: 'sum',
  label: 'Sum',
  compute: (input) => fold(input, add),
};

const average: Aggregator = {
  id: 'avg',
  label: 'Average',
  compute(input) {
    const total = fold(input, add);
    const counts = countNumbers(input);
    for (let cell = 0; cell < total.length; cell++) total[cell] /= counts[cell];
    return total;
  },
};

const min: Aggregator = {
  id: 'min',
  label: 'Min',
  compute: (input) => fold(input, (a, b) => (b < a ? b : a)),
};

const max: Aggregator = {
  id: 'max',
  label: 'Max',
  compute: (input) => fold(input, (a, b) => (b > a ? b : a)),
};

const count: Aggregator = {
  id: 'count',
  label: 'Count',
  format: wholeNumber,
  compute(input) {
    const { cells, records } = input;
    const { codes, blank } = input.codes();
    const out = new Float64Array(cells.size);
    for (let i = 0; i < input.count; i++) {
      if (codes[records ? records[i] : i] !== blank) out[cells.leafOf[i]]++;
    }
    cells.rollUp((into, from) => (out[into] += out[from]));
    return out;
  },
};

const countDistinct: Aggregator = {
  id: 'countDistinct',
  label: 'Distinct count',
  format: wholeNumber,
  compute(input) {
    const { cells, records } = input;
    const { codes, blank } = input.codes();
    const seen = new PairMap(input.count);
    for (let i = 0; i < input.count; i++) {
      const code = codes[records ? records[i] : i];
      if (code !== blank) seen.getOrAdd(cells.leafOf[i], code);
    }
    const out = new Float64Array(cells.size);
    // `seen` grows while we walk it: each new pair is passed up to its own targets.
    for (let pair = 0; pair < seen.size; pair++) {
      const cell = seen.a[pair];
      const code = seen.b[pair];
      out[cell]++;
      if (cells.columnTarget[cell] >= 0) seen.getOrAdd(cells.columnTarget[cell], code);
      if (cells.rowTarget[cell] >= 0) seen.getOrAdd(cells.rowTarget[cell], code);
    }
    return out;
  },
};

const median: Aggregator = {
  id: 'median',
  label: 'Median',
  compute(input) {
    // Medians cannot be merged, so gather each cell's numbers side by side.
    const { cells, records } = input;
    const { columnTarget, rowTarget, leafOf } = cells;
    const numbers = input.numbers();
    const counts = countNumbers(input);
    const start = new Float64Array(cells.size + 1);
    for (let cell = 0; cell < cells.size; cell++) start[cell + 1] = start[cell] + counts[cell];
    const gathered = new Float64Array(start[cells.size]);
    const next = start.slice();
    for (let i = 0; i < input.count; i++) {
      const value = numbers[records ? records[i] : i];
      if (value !== value) continue;
      for (let c = leafOf[i]; c >= 0; c = columnTarget[c]) {
        for (let r = c; r >= 0; r = rowTarget[r]) gathered[next[r]++] = value;
      }
    }
    const out = new Float64Array(cells.size).fill(NaN);
    for (let cell = 0; cell < cells.size; cell++) {
      const n = counts[cell];
      if (n === 0) continue;
      const values = gathered.subarray(start[cell], start[cell + 1]).sort();
      const middle = n >> 1;
      out[cell] = n % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
    }
    return out;
  },
};

export const builtInAggregators: readonly Aggregator[] = [
  sum,
  average,
  count,
  countDistinct,
  min,
  max,
  median,
];

export interface CustomAggregator<State, T = any> {
  id: string;
  label: string;
  /** How results are shown, such as `{ style: 'percent' }`. Defaults to the format of the field. */
  format?: NumberFormat;
  /** A fresh, empty state for one cell. */
  init(): State;
  /** Adds one record. `value` is `NaN` when the field is blank or not a number. */
  add(state: State, value: number, record: T): void;
  /** Adds `from` into `into`. This is how subtotals are made. */
  merge(into: State, from: State): void;
  /** The number to show. Return `null` for an empty cell. */
  result(state: State): number | null;
}

/** Turns plain add / merge / result functions into an aggregator. */
export function defineAggregator<State, T = any>(def: CustomAggregator<State, T>): Aggregator {
  return {
    id: def.id,
    label: def.label,
    format: def.format,
    compute(input) {
      const { cells, records } = input;
      const numbers = input.numbers();
      const states = Array.from({ length: cells.size }, () => def.init());
      for (let i = 0; i < input.count; i++) {
        const index = records ? records[i] : i;
        def.add(states[cells.leafOf[i]], numbers[index], input.record(index) as T);
      }
      cells.rollUp((into, from) => def.merge(states[into], states[from]));
      return Float64Array.from(states, (state) => def.result(state) ?? NaN);
    },
  };
}
