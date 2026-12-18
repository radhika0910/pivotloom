# pivotloom

A fast pivot table for React. It runs entirely in the browser: no backend, no MUI, no runtime dependencies.

- **No backend.** Pass an array of records. Grouping, filtering, sorting and totals happen on the client.
- **Fast.** 100,000 records in five row levels and five column levels, with a change on screen in about 60 ms.
- **Drag and drop** between Rows, Columns, Values and Filters, with mouse, touch or keyboard.
- **Yours to style.** CSS variables, class names, slots, or a headless hook.
- **Small.** 19 kB gzipped. Needs only React 18 or 19.
- **Typed.** Written in TypeScript. ESM and CommonJS.

## Install

```bash
npm install pivotloom
```

## Quick start

```tsx
import { PivotGrid } from 'pivotloom';
import 'pivotloom/styles.css';

const sales = [
  { region: 'Asia', country: 'India', year: 2024, revenue: 4500 },
  { region: 'Asia', country: 'Japan', year: 2025, revenue: 6700 },
  { region: 'Europe', country: 'France', year: 2024, revenue: 3100 },
];

export function Report() {
  return (
    <PivotGrid
      data={sales}
      defaultConfig={{ rows: ['region', 'country'], columns: ['year'], values: ['revenue'] }}
      height={600}
    />
  );
}
```

Define `data` and `fields` outside the component, or wrap them in `useMemo`. A new array counts as new data.

## Values

Built in: `sum`, `avg`, `count`, `countDistinct`, `min`, `max` and `median`. The same field can be used several times:

```tsx
values: ['revenue', { field: 'revenue', aggregator: 'avg', label: 'Average order' }]
```

Make your own with `defineAggregator`. Subtotals stay correct because states are merged, not results.

## Make it look like your app

```tsx
<PivotGrid data={sales} theme="dark" tokens={{ accent: '#f5d90a', radius: '12px' }} density="compact" />
```

- **Tokens** are CSS variables (`--pl-accent`, `--pl-radius`, …).
- **`classNames`** adds your class to any part.
- **`slots`** replaces cells, headers, the toolbar and more.
- **`usePivot`** gives you the state and the numbers and leaves the markup to you.

With Tailwind v4: `@import 'pivotloom/styles.css' layer(components);`

## Save a view, react to clicks

```tsx
<PivotGrid
  data={sales}
  config={config}
  onConfigChange={setConfig} // the layout is plain JSON
  onCellClick={(cell) => show(cell.rowPath, cell.getRecords())}
/>
```

## Without React

```ts
import { createConfig, PivotEngine } from 'pivotloom/core';

const engine = new PivotEngine({ data: sales });
const result = engine.query(createConfig({ rows: ['region'], values: ['revenue'] }));
```

## pivotloom or hyper-pivot?

| | pivotloom | [hyper-pivot](https://www.npmjs.com/package/hyper-pivot) |
| --- | --- | --- |
| Where the work happens | In the browser | Browser, or your server through `dataSource` |
| Dependencies | React only | React, MUI, Emotion |
| Styling | CSS variables, classes, slots, headless | MUI theme and `sx` |
| Large tables | Windowed scrolling | Pagination |
| Export | CSV | CSV and Excel |

**Pick pivotloom** when the records can be loaded in the browser and you want it instant and styleable.
**Pick hyper-pivot** when the aggregation must stay on your server, or you need Excel export in an MUI app.

Coming from hyper-pivot? `initialRows`, `initialColumns`, `initialValues` and `initialFilters` become `defaultConfig`; `themeMode` and `colors` become `theme` and `tokens`; `dataSource` becomes records you load yourself and pass as `data`. The full table is in the [GitHub README](https://github.com/radhika0910/pivotloom#coming-from-hyper-pivot).

## Limits

All rows have the same height, and all records must fit in the browser. Beyond a few million records, or when users may not see the raw records, group on a server.

## Links

- [Docs and live demo](https://hyper-pivot-docs.vercel.app)
- [Full guide and props on GitHub](https://github.com/radhika0910/pivotloom#readme)
- [Design notes and benchmarks](https://github.com/radhika0910/pivotloom/blob/main/docs/APPROACHES.md)
- [Issues](https://github.com/radhika0910/pivotloom/issues)

MIT © code_radds
