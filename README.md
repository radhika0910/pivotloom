# pivotloom

A pivot table for React that does all its work in the browser.

- **No backend.** Give it an array of records. Grouping, filtering, sorting and totals happen on the client.
- **Fast.** 100,000 records in five row levels and five column levels, with a change on screen in about 60 ms on a recent laptop.
- **Drag and drop** between Rows, Columns, Values and Filters, with mouse, touch or keyboard.
- **Yours to style.** Change tokens, add class names, replace parts, or use only the hook and write your own markup.
- **Small.** 19 kB gzipped, no dependencies apart from React 18 or 19.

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

## Describe your fields

Fields are found automatically. Describe them to control names, order and formats:

```tsx
import type { FieldDef } from 'pivotloom';

const fields: FieldDef<Sale>[] = [
  { id: 'region', label: 'Region' },
  // A field that is not in the data.
  { id: 'month', label: 'Month', accessor: (sale) => monthName(sale.date), order: ['Jan', 'Feb', 'Mar'] },
  // Numbers that arrive as text, for example from a CSV file.
  { id: 'revenue', label: 'Revenue', type: 'number', format: { style: 'currency', currency: 'USD' } },
];
```

## Values

Built in: `sum`, `avg`, `count`, `countDistinct`, `min`, `max` and `median`. The same field can be used several times.

```tsx
values: ['revenue', { field: 'revenue', aggregator: 'avg', label: 'Average order' }]
```

Make your own with `defineAggregator`. It sees the whole record, and subtotals stay correct because states are merged, not results:

```tsx
import { defineAggregator } from 'pivotloom';

const margin = defineAggregator({
  id: 'margin',
  label: 'Margin',
  format: { style: 'percent', maximumFractionDigits: 1 },
  init: () => ({ profit: 0, revenue: 0 }),
  add: (state, _value, sale: Sale) => {
    state.profit += sale.profit;
    state.revenue += sale.revenue;
  },
  merge: (into, from) => {
    into.profit += from.profit;
    into.revenue += from.revenue;
  },
  result: (state) => (state.revenue ? state.profit / state.revenue : null),
});

<PivotGrid data={sales} aggregators={[margin]} />;
```

## Make it look like your app

**Tokens** change the colours, type and corners. They are CSS variables, so `--pl-accent` in a stylesheet works too.

```tsx
<PivotGrid data={sales} theme="dark" tokens={{ accent: '#f5d90a', radius: '12px' }} density="compact" />
```

**Class names** go on any part. Every built-in rule has the weight of one class, so yours wins if it loads later.

```tsx
<PivotGrid data={sales} classNames={{ cell: 'my-cell', headerCell: 'my-header' }} />
```

With Tailwind v4, import the styles into a layer so that utilities win:

```css
@import 'pivotloom/styles.css' layer(components);
```

**Conditional formatting** works per cell:

```tsx
<PivotGrid
  data={sales}
  getCellProps={(cell) => (cell.value !== null && cell.value < 1000 ? { className: 'low' } : undefined)}
/>
```

**Slots** replace what is drawn. `children` is the default content, so you can also wrap it.

```tsx
<PivotGrid
  data={sales}
  slots={{
    cell: (cell) => <strong>{cell.formatted}</strong>,
    rowHeader: ({ label, level, children }) => (level === 1 ? <Flag region={label}>{children}</Flag> : children),
    toolbarActions: (pivot) => <button onClick={() => save(pivot.config)}>Save view</button>,
  }}
/>
```

The slots are `cell`, `rowHeader`, `columnHeader`, `empty`, `toolbar` and `toolbarActions`. Use `renderChip` for chips, `icons` for icons and `labels` to translate the text.

**Your own layout.** Put the parts wherever you want them:

```tsx
import { PivotFieldList, PivotProvider, PivotTable, PivotZone, usePivot } from 'pivotloom';

function Report() {
  const pivot = usePivot({ data: sales, defaultConfig: { rows: ['region'], values: ['revenue'] } });
  return (
    <PivotProvider pivot={pivot}>
      <PivotZone zone="columns" direction="row" />
      <PivotZone zone="rows" />
      <div style={{ display: 'flex', height: 500 }}>
        <PivotTable />
      </div>
      <PivotFieldList />
    </PivotProvider>
  );
}
```

`PivotTable` fills its parent, so the parent needs a height.

**Your own markup.** `usePivot` works without any of the parts. `pivot.view` has the visible rows and columns, `pivot.result.getValue(row, column, valueIndex)` the numbers, and `pivot.moveField(…)` and the other actions change the layout.

## Save and restore a view

The layout is plain JSON:

```tsx
const [config, setConfig] = useState(() => createConfig(JSON.parse(localStorage.view ?? '{}')));

<PivotGrid
  data={sales}
  config={config}
  onConfigChange={(next) => {
    setConfig(next);
    localStorage.view = JSON.stringify(next);
  }}
/>;
```

## Show the records behind a number

```tsx
<PivotGrid data={sales} onCellClick={(cell) => showDialog(cell.rowPath, cell.getRecords())} />
```

## `PivotGrid` props

| Prop | Default | |
| --- | --- | --- |
| `data` | | The records |
| `fields` | from the data | Names, types, order and formats |
| `defaultConfig`, or `config` with `onConfigChange` | empty | Rows, columns, values, filters and sorting |
| `defaultExpansion`, or `expansion` with `onExpansionChange` | all closed | Open groups. `{ rows: { depth: 1 } }` opens the first level |
| `totals` | `{ row: 'bottom', column: 'end', columnGroups: true }` | Where totals go. Use `false` to hide one |
| `aggregators` | | Extra aggregators |
| `panel` | `'right'` | `'left'`, `'top'` or `false` |
| `zones` | all four | Which drop zones to show |
| `rowLayout` | `'tree'` | `'columns'` gives each row level its own column |
| `stickyGroups` | `true` | Keeps the groups you are inside of in view |
| `density`, `rowHeight` | `'standard'` | Also `'compact'` and `'comfortable'` |
| `columnWidth`, `rowHeaderWidth` | `124`, `260` | Start widths. Users can drag the edges |
| `height` | `600` | Any CSS height |
| `locale` | the browser's | For numbers |
| `csvFileName` | `'pivot.csv'` | `false` hides the export button |
| `theme`, `tokens`, `classNames`, `slots`, `icons`, `labels`, `renderChip`, `getCellProps` | | See above |

## Without React

`pivotloom/core` has the engine alone. It also runs in Node, in a worker or with another framework:

```ts
import { createConfig, PivotEngine } from 'pivotloom/core';

const engine = new PivotEngine({ data: sales });
const result = engine.query(createConfig({ rows: ['region'], values: ['revenue'] }));
result.getValue(result.rows.find(['Asia']), 0, 0); // 11200
```

## Coming from hyper-pivot

pivotloom replaces `hyper-pivot`. MUI and Emotion are no longer needed.

| hyper-pivot | pivotloom |
| --- | --- |
| `dataSource` | Load the records yourself and pass them as `data` |
| `initialRows`, `initialColumns`, `initialValues`, `initialFilters` | `defaultConfig` |
| `initialAggregation` (one for all values) | `aggregator` on each value |
| `themeMode`, `colors` | `theme`, `tokens` |
| `layout.sidebarPosition` | `panel` |
| `renderCell`, `renderHeader` | `slots.cell`, `slots.columnHeader` |
| `features.pagination` | Not needed. The table scrolls through everything |

Totals can differ if you had pagination on: `hyper-pivot` added up only the records of the current page.

## Development

```bash
npm install
npm run dev    # demo with up to a million records
npm test
npm run build
```

[docs/APPROACHES.md](docs/APPROACHES.md) explains the design and compares it with the alternatives.

## Limits

All rows have the same height, and all records must fit in the browser. Details are in [docs/APPROACHES.md](docs/APPROACHES.md#known-limits).

## License

MIT
