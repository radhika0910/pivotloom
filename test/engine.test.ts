import { describe, expect, it } from 'vitest';
import {
  ALL_LEVELS,
  buildView,
  createConfig,
  createExpansion,
  defaultTotals,
  defineAggregator,
  type Member,
  type PivotConfig,
  PivotEngine,
  type PivotResult,
  toCSV,
} from '../src/core';

// A small seeded generator, so a failure can be reproduced.
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Row = Record<string, string | number | null>;

function makeRows(count: number, seed: number): Row[] {
  const next = random(seed);
  const pick = (name: string, n: number) => {
    const i = Math.floor(next() * (n + 1));
    return i === n ? null : `${name}${i}`;
  };
  return Array.from({ length: count }, () => ({
    a: pick('a', 3), b: pick('b', 5), c: pick('c', 8), d: pick('d', 4), e: pick('e', 2),
    f: pick('f', 3), g: pick('g', 4), h: pick('h', 2), i: pick('i', 3), j: pick('j', 6),
    x: next() < 0.1 ? null : Math.round(next() * 1000) - 300,
  }));
}

const numbers = (rows: Row[]) => rows.map((r) => r.x).filter((x): x is number => x !== null);
const oracle: Record<string, (rows: Row[]) => number | null> = {
  sum: (rows) => (numbers(rows).length ? numbers(rows).reduce((s, x) => s + x, 0) : null),
  avg: (rows) => (numbers(rows).length ? numbers(rows).reduce((s, x) => s + x, 0) / numbers(rows).length : null),
  min: (rows) => (numbers(rows).length ? Math.min(...numbers(rows)) : null),
  max: (rows) => (numbers(rows).length ? Math.max(...numbers(rows)) : null),
  count: (rows) => numbers(rows).length,
  countDistinct: (rows) => new Set(numbers(rows)).size,
  median: (rows) => {
    const v = numbers(rows).sort((p, q) => p - q);
    if (!v.length) return null;
    return v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  },
};

/** Compares every cell, subtotals included, with a naive pivot of the same rows. */
function checkAgainstOracle(rows: Row[], config: PivotConfig, result: PivotResult) {
  const matches = (row: Row, fields: string[], path: Member[]) => path.every((m, l) => row[fields[l]] === m);
  let filled = 0;
  for (let r = 0; r < result.rows.size; r++) {
    const inRow = rows.filter((row) => matches(row, config.rows, result.rows.path(r)));
    expect(inRow.length).toBeGreaterThan(0);
    for (let c = 0; c < result.columns.size; c++) {
      const records = inRow.filter((row) => matches(row, config.columns, result.columns.path(c)));
      config.values.forEach(({ aggregator }, v) => {
        const actual = result.getValue(r, c, v);
        const expected = records.length ? oracle[aggregator](records) : null;
        if (expected === null) expect(actual).toBeNull();
        else expect(actual).toBeCloseTo(expected, 6);
      });
      if (records.length) filled++;
    }
  }
  return filled;
}

const everyAggregator = Object.keys(oracle).map((aggregator) => ({ field: 'x', aggregator }));

describe('PivotEngine', () => {
  it.each([
    [[], []],
    [['a'], []],
    [[], ['f']],
    [['a', 'b'], ['f']],
    [['c', 'a', 'b'], ['g', 'h']],
    [['a', 'b', 'c', 'd', 'e'], ['h']],
    [['a', 'e'], ['f', 'g', 'h', 'i', 'j']],
  ])('matches a brute-force pivot for rows %j and columns %j', (rowIds, columnIds) => {
    const rows = makeRows(250, rowIds.length * 10 + columnIds.length);
    const config = createConfig({ rows: rowIds, columns: columnIds, values: everyAggregator });
    const filled = checkAgainstOracle(rows, config, new PivotEngine({ data: rows }).query(config));
    expect(filled).toBeGreaterThan(0);
  });

  it('matches a brute-force pivot with five levels on both axes', () => {
    const rows = makeRows(40, 5);
    const config = createConfig({
      rows: ['a', 'b', 'c', 'd', 'e'],
      columns: ['f', 'g', 'h', 'i', 'j'],
      values: everyAggregator,
    });
    checkAgainstOracle(rows, config, new PivotEngine({ data: rows }).query(config));
  });

  it('filters by members and by range before aggregating', () => {
    const rows = makeRows(400, 9);
    const config = createConfig({
      rows: ['a', 'b'],
      columns: ['f'],
      values: everyAggregator,
      filters: [
        { field: 'c', include: ['c1', 'c2', null] },
        { field: 'g', exclude: ['g0'] },
        { field: 'x', min: 0, max: 500 },
      ],
    });
    const kept = rows.filter(
      (r) => ['c1', 'c2', null].includes(r.c as string) && r.g !== 'g0' && r.x !== null && +r.x >= 0 && +r.x <= 500,
    );
    const result = new PivotEngine({ data: rows }).query(config);
    expect(result.recordCount).toBe(kept.length);
    checkAgainstOracle(kept, config, result);
  });

  it('gives the same answer from its caches as from scratch', () => {
    const rows = makeRows(300, 12);
    const engine = new PivotEngine({ data: rows });
    const configs = [
      createConfig({ rows: ['a', 'b'], columns: ['f'], values: [{ field: 'x', aggregator: 'sum' }] }),
      createConfig({ rows: ['a', 'b'], columns: ['f'], values: [{ field: 'x', aggregator: 'max' }] }),
      createConfig({ rows: ['b', 'a'], columns: ['f'], values: ['x'] }),
      createConfig({ rows: ['a', 'b'], columns: ['g', 'f'], values: ['x'] }),
    ];
    for (const config of [...configs, ...configs]) checkAgainstOracle(rows, config, engine.query(config));
  });

  it('returns the records behind a cell', () => {
    const rows = makeRows(300, 3);
    const result = new PivotEngine({ data: rows }).query(createConfig({ rows: ['a', 'b'], columns: ['f'], values: ['x'] }));
    const r = result.rows.find(['a1', 'b2']);
    const c = result.columns.find(['f0']);
    expect(result.getRecords(r, c)).toEqual(rows.filter((x) => x.a === 'a1' && x.b === 'b2' && x.f === 'f0'));
    expect(result.getRecords(0, 0)).toHaveLength(300);
  });

  it('supports custom aggregators that read the whole record, subtotals included', () => {
    const data = [
      { team: 'A', person: 'p', won: 1, played: 2 },
      { team: 'A', person: 'q', won: 9, played: 10 },
    ];
    const winRate = defineAggregator<{ won: number; played: number }, (typeof data)[0]>({
      id: 'winRate',
      label: 'Win rate',
      init: () => ({ won: 0, played: 0 }),
      add: (s, _, r) => { s.won += r.won; s.played += r.played; },
      merge: (into, from) => { into.won += from.won; into.played += from.played; },
      result: (s) => (s.played ? s.won / s.played : null),
    });
    const result = new PivotEngine({ data, aggregators: [winRate] }).query(
      createConfig({ rows: ['team', 'person'], values: [{ field: 'won', aggregator: 'winRate' }] }),
    );
    expect(result.getValue(result.rows.find(['A', 'q']), 0, 0)).toBe(0.9);
    expect(result.getValue(result.rows.find(['A']), 0, 0)).toBeCloseTo(10 / 12);
  });

  it('keeps apart groups whose names would collide when joined', () => {
    const data = [
      { a: 'x>y', b: 'z', v: 1 },
      { a: 'x', b: 'y>z', v: 2 },
    ];
    const result = new PivotEngine({ data }).query(createConfig({ rows: ['a', 'b'], values: ['v'] }));
    expect(result.rows.size).toBe(5);
  });

  it('reads CSV strings as numbers and groups dates, when told to', () => {
    const data = [{ n: '10', d: '2024-01-05' }, { n: '2', d: '2024-01-05' }, { n: '', d: '' }];
    const engine = new PivotEngine({ data, fields: [{ id: 'n', type: 'number' }, { id: 'd', type: 'date' }] });
    const result = engine.query(createConfig({ rows: ['d'], values: ['n'] }));
    const [day, blank] = result.rows.children(0);
    expect(result.label('rows', day)).toBe('2024-01-05');
    expect(result.getValue(day, 0, 0)).toBe(12);
    expect(result.label('rows', blank)).toBe('(blank)');
    expect(engine.query(createConfig({ filters: [{ field: 'd', min: Date.UTC(2024, 0, 1) }] })).recordCount).toBe(2);
  });

  it('ignores unknown fields and handles empty data', () => {
    const config = createConfig({ rows: ['nope'], columns: ['nada'], values: ['zip'] });
    expect(new PivotEngine({ data: [{ a: 1 }] }).query(config).rows.depth).toBe(0);
    const empty = new PivotEngine({ data: [] }).query(config);
    expect(buildView(empty, { expansion: createExpansion(), totals: defaultTotals }).rows).toHaveLength(0);
  });
});

describe('order', () => {
  const data = [
    { m: 'Feb', k: 'item10', v: 5 }, { m: 'Jan', k: 'item9', v: 1 },
    { m: 'Mar', k: 'item1', v: 9 }, { m: null, k: 'item2', v: 7 },
  ];
  const engine = new PivotEngine({ data, fields: [{ id: 'm', order: ['Jan', 'Feb', 'Mar'] }, { id: 'k' }, { id: 'v' }] });
  const labels = (input: Parameters<typeof createConfig>[0]) => {
    const config = createConfig({ values: ['v'], ...input });
    const result = engine.query(config);
    const view = buildView(result, { expansion: createExpansion(), totals: defaultTotals, valueSort: config.valueSort });
    return Array.from(view.rows, (node) => result.label('rows', node));
  };

  it('uses the order of the field, natural order otherwise', () => {
    expect(labels({ rows: ['m'] })).toEqual(['Jan', 'Feb', 'Mar', '(blank)']);
    expect(labels({ rows: ['k'] })).toEqual(['item1', 'item2', 'item9', 'item10']);
    expect(labels({ rows: ['k'], sort: { k: 'desc' } })).toEqual(['item10', 'item9', 'item2', 'item1']);
  });

  it('sorts by value', () => {
    const valueSort = { value: 'v:sum', path: [], direction: 'desc' as const };
    expect(labels({ rows: ['m'], valueSort })).toEqual(['Mar', '(blank)', 'Feb', 'Jan']);
  });
});

describe('buildView', () => {
  const data = [
    { r: 'N', s: 'n1', y: 2023, q: 'Q1', v: 1 }, { r: 'N', s: 'n2', y: 2023, q: 'Q2', v: 2 },
    { r: 'S', s: 's1', y: 2024, q: 'Q1', v: 4 },
  ];
  const result = new PivotEngine({ data }).query(
    createConfig({ rows: ['r', 's'], columns: ['y', 'q'], values: ['v', { field: 'v', aggregator: 'count' }] }),
  );
  const all = { depth: ALL_LEVELS, toggled: [] };

  it('opens groups by depth and by path', () => {
    const rows = (expansion: Parameters<typeof createExpansion>[0]) => {
      const view = buildView(result, { expansion: createExpansion(expansion), totals: defaultTotals });
      return Array.from(view.rows, (node) => result.label('rows', node));
    };
    expect(rows({})).toEqual(['N', 'S']);
    expect(rows({ rows: all })).toEqual(['N', 'n1', 'n2', 'S', 's1']);
    expect(rows({ rows: { toggled: ['["S"]'] } })).toEqual(['N', 'S', 's1']);
    expect(rows({ rows: { ...all, toggled: ['["S"]'] } })).toEqual(['N', 'n1', 'n2', 'S']);
  });

  it('lays headers out without gaps or overlaps, with a row for each open level', () => {
    for (const [columns, levels] of [[{}, 1], [all, 2], [{ toggled: ['[2023]'] }, 2]] as const) {
      const view = buildView(result, { expansion: createExpansion({ columns: columns as {} }), totals: defaultTotals });
      const width = view.columnNodes.length;
      expect(view.headers).toHaveLength(levels);
      const covered = Array.from({ length: levels }, () => new Array(width).fill(0));
      for (const header of view.headers.flat()) {
        for (let l = header.level; l < header.level + header.rowSpan; l++) {
          for (let c = header.start; c < header.start + header.span; c++) covered[l][c]++;
        }
      }
      expect(covered.flat().every((n) => n === 1)).toBe(true);
    }
  });

  it('exports clean numbers, quoting where CSV needs it', () => {
    const engine = new PivotEngine({ data: [{ a: 'x, "y"', v: 0.1 }, { a: 'x, "y"', v: 0.2 }] });
    const one = engine.query(createConfig({ rows: ['a'], values: ['v'] }));
    const view = buildView(one, { expansion: createExpansion(), totals: { ...defaultTotals, row: false } });
    expect(toCSV(view).split('\r\n')[1]).toBe('"x, ""y""",0.3');
  });

  it('exports what is visible as CSV', () => {
    const one = new PivotEngine({ data }).query(createConfig({ rows: ['r'], columns: ['y'], values: ['v'] }));
    const csv = toCSV(buildView(one, { expansion: createExpansion(), totals: defaultTotals }));
    expect(csv.split('\r\n')).toEqual([
      'r,2023 / v (Sum),2024 / v (Sum),Total / v (Sum)',
      'N,3,,3',
      'S,,4,4',
      'Total,3,4,7',
    ]);
  });
});
