// Every engine answers the same question, in its own process: revenue by five
// row levels and two column levels, with all subtotals.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { COLUMNS, makeData, ROWS, VALUE } from './data.mjs';

const engines = { pivotloom, tanstack, arquero, duckdb };
const name = process.argv[2];

if (!name) {
  console.log(`node ${process.version}, ${process.platform} ${process.arch}, 100,000 records\n`);
  for (const engine of Object.keys(engines)) {
    const flags = ['--expose-gc', '--max-old-space-size=8000'];
    spawnSync(process.execPath, [...flags, fileURLToPath(import.meta.url), engine], { stdio: 'inherit' });
  }
} else {
  const data = makeData();
  const expected = data.reduce((total, record) => total + record[VALUE], 0);
  await engines[name](data, expected);
}

function report(engine, step, ms, note = '') {
  console.log(`${engine.padEnd(10)} ${step.padEnd(44)} ${ms.toFixed(0).padStart(6)} ms  ${note}`);
}

function time(run) {
  const start = performance.now();
  const result = run();
  return [performance.now() - start, result];
}

function heap() {
  globalThis.gc?.();
  const { heapUsed, arrayBuffers } = process.memoryUsage();
  return (heapUsed + arrayBuffers) / 1e6;
}

function check(actual, expected) {
  if (actual !== expected) throw new Error(`Wrong grand total: ${actual} instead of ${expected}`);
}

async function pivotloom(data, expected) {
  const { createConfig, PivotEngine } = await import('../dist/core.js');
  const before = heap();
  const base = { rows: ROWS, columns: COLUMNS, values: [VALUE] };
  const [cold, [engine, result]] = time(() => {
    const e = new PivotEngine({ data });
    return [e, e.query(createConfig(base))];
  });
  check(result.getValue(0, 0, 0), expected);
  report('pivotloom', 'first result, data load included', cold, `+${(heap() - before).toFixed(0)} MB`);
  const steps = {
    'sum to average': { ...base, values: [{ field: VALUE, aggregator: 'avg' }] },
    'swap two row levels': { ...base, rows: ['country', 'region', 'city', 'store', 'seller'] },
    'move a row level to the columns': { ...base, rows: ROWS.slice(0, 4), columns: [...COLUMNS, 'seller'] },
    'filter to two regions': { ...base, filters: [{ field: 'region', include: ['Region 1', 'Region 2'] }] },
  };
  for (const [step, input] of Object.entries(steps)) {
    report('pivotloom', step, time(() => engine.query(createConfig(input)))[0]);
  }
}

async function tanstack(data, expected) {
  const T = await import('@tanstack/table-core');
  const { storeReactivityBindings } = await import('@tanstack/table-core/store-reactivity-bindings');
  const before = heap();
  const [ms, total] = time(() => {
    // There is no pivot feature, so make one column for every column group.
    const years = [...new Set(data.map((r) => r.year))];
    const quarters = [...new Set(data.map((r) => r.quarter))];
    const value = (id, matches) => ({
      id,
      accessorFn: (r) => (matches(r) ? r[VALUE] : undefined),
      aggregationFn: 'sum',
    });
    const measures = [
      ...years.flatMap((y) => quarters.map((q) => value(`${y}/${q}`, (r) => r.year === y && r.quarter === q))),
      ...years.map((y) => value(`${y}`, (r) => r.year === y)),
      value('total', () => true),
    ];
    const table = T.constructTable({
      features: T.tableFeatures({
        coreReactivityFeature: storeReactivityBindings(),
        columnGroupingFeature: T.columnGroupingFeature,
        rowAggregationFeature: T.rowAggregationFeature,
        groupedRowModel: T.createGroupedRowModel(),
        aggregationFns: { sum: T.aggregationFn_sum },
      }),
      data,
      columns: [...ROWS.map((id) => ({ id, accessorFn: (r) => r[id] })), ...measures],
      initialState: { grouping: ROWS },
    });
    const { rows } = table.getGroupedRowModel();
    for (const row of rows) for (const { id } of measures) row.getValue(id);
    return rows.reduce((sum, row) => sum + row.getValue('total'), 0);
  });
  check(total, expected);
  report('tanstack', 'first result', ms, `+${(heap() - before).toFixed(0)} MB`);
}

/** One group-by per combination of levels, as the subtotals need. */
function groupings() {
  const sets = [];
  for (let r = 0; r <= ROWS.length; r++) {
    for (let c = 0; c <= COLUMNS.length; c++) sets.push([...ROWS.slice(0, r), ...COLUMNS.slice(0, c)]);
  }
  return sets;
}

async function arquero(data, expected) {
  const { from, op } = await import('arquero');
  const [ms, tables] = time(() => {
    const table = from(data);
    return groupings().map((keys) =>
      (keys.length ? table.groupby(...keys) : table).rollup({ value: op.sum(VALUE) }),
    );
  });
  check(tables[0].get('value', 0), expected);
  report('arquero', 'first result, data load included', ms);
}

async function duckdb(data, expected) {
  const { createRequire } = await import('node:module');
  const { dirname } = await import('node:path');
  const { readFileSync } = await import('node:fs');
  const { gzipSync } = await import('node:zlib');
  const require = createRequire(import.meta.url);
  const entry = require.resolve('@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs');
  const lib = require(entry);
  const module = (kind) => ({ mainModule: `${dirname(entry)}/duckdb-${kind}.wasm`, mainWorker: '' });

  let start = performance.now();
  const bundles = { mvp: module('mvp'), eh: module('eh') };
  const db = await lib.createDuckDB(bundles, new lib.VoidLogger(), lib.NODE_RUNTIME);
  await db.instantiate(() => {});
  const connection = db.connect();
  const size = gzipSync(readFileSync(bundles.eh.mainModule)).length / 1e6;
  report('duckdb', 'start', performance.now() - start, `${size.toFixed(1)} MB download (gzip)`);

  start = performance.now();
  db.registerFileText('data.json', JSON.stringify(data));
  connection.insertJSONFromPath('data.json', { name: 'data' });
  report('duckdb', 'load the records', performance.now() - start);

  const sets = groupings().map((keys) => `(${keys.join(', ')})`).join(', ');
  const all = [...ROWS, ...COLUMNS].join(', ');
  const sql = `SELECT ${all}, sum(${VALUE})::DOUBLE AS value FROM data GROUP BY GROUPING SETS (${sets})`;
  const [ms] = time(() => connection.query(sql).numRows);
  const total = connection.query(`SELECT sum(${VALUE})::DOUBLE AS value FROM data`).toArray()[0].value;
  check(total, expected);
  report('duckdb', 'query', ms);
}
