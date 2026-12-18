import { type ReactNode, useMemo, useState } from 'react';
import {
  defineAggregator,
  type Density,
  PivotCell,
  PivotFieldList,
  PivotGrid,
  PivotProvider,
  PivotTable,
  PivotZone,
  type ThemeTokens,
  usePivot,
} from '../src/react';
import { makeSales, type Sale, salesFields } from './data';

// --- Things a user of the library would write ---

/** An aggregator that needs two fields: profit divided by revenue, also in subtotals. */
const margin = defineAggregator<{ profit: number; revenue: number }, Sale>({
  id: 'margin',
  label: 'Margin',
  format: { style: 'percent', maximumFractionDigits: 1 },
  init: () => ({ profit: 0, revenue: 0 }),
  add: (state, _value, sale) => {
    state.profit += sale.profit;
    state.revenue += sale.revenue;
  },
  merge: (into, from) => {
    into.profit += from.profit;
    into.revenue += from.revenue;
  },
  result: (state) => (state.revenue ? state.profit / state.revenue : null),
});
const aggregators = [margin];

const themes: Record<string, { theme: 'light' | 'dark'; tokens?: Partial<ThemeTokens>; className?: string }> = {
  Default: { theme: 'light' },
  Dark: { theme: 'dark' },
  Ledger: {
    theme: 'light',
    className: 'theme-ledger',
    tokens: {
      accent: '#14532d', background: '#fffef9', surface: '#eef3e6', totalBackground: '#dfe8d3',
      border: '#b9c7a6', gridLine: '#dde5d0', text: '#1c2a18', muted: '#56664d', rows: '#14532d',
      columns: '#7c2d12', values: '#1e3a5f', filters: '#6b2148', radius: '0px',
      fontFamily: 'Georgia, serif', fontSize: '14px',
    },
  },
  Signal: {
    theme: 'dark',
    tokens: {
      accent: '#f5d90a', accentText: '#111111', background: '#0b0b0c', surface: '#151517',
      totalBackground: '#1f1f22', border: '#333338', gridLine: '#1d1d20', rows: '#f5d90a',
      columns: '#4cc3ff', values: '#58e08e', filters: '#ff8fa3', radius: '12px',
      fontFamily: 'ui-monospace, Menlo, monospace', fontSize: '12px',
    },
  },
};

/** Shades a cell by its share of the column. */
function heat(cell: PivotCell<Sale>) {
  if (cell.isTotal || cell.value === null || !cell.columnTotal) return undefined;
  const share = Math.min(1, Math.max(0, cell.value / cell.columnTotal) ** 0.6);
  return { style: { background: `color-mix(in srgb, var(--pl-values) ${share * 70}%, transparent)` } };
}

/** Draws a bar for the share of the row behind the number. */
function shareBar(cell: PivotCell<Sale>): ReactNode {
  const share = !cell.isTotal && cell.value && cell.rowTotal ? cell.value / cell.rowTotal : 0;
  return (
    <>
      {share > 0 && <span className="share-bar" style={{ width: `${Math.min(1, share) * 100}%` }} />}
      <span className="share-text">{cell.formatted}</span>
    </>
  );
}

const defaultConfig = {
  rows: ['region', 'country', 'city', 'store', 'seller'],
  columns: ['year', 'quarter', 'month'],
  values: ['revenue'],
  filters: ['channel'],
};

/** The same pivot, with the parts arranged by hand instead of with `<PivotGrid>`. */
function OwnLayout({ data, look }: { data: Sale[]; look: (typeof themes)[string] }) {
  const pivot = usePivot<Sale>({
    data,
    fields: salesFields,
    aggregators,
    defaultConfig,
    defaultExpansion: { rows: { depth: 1 } },
  });
  return (
    <PivotProvider pivot={pivot} {...look} className={`own-layout ${look.className ?? ''}`}>
      <aside>
        <PivotFieldList />
      </aside>
      <section>
        <PivotZone zone="columns" direction="row" />
        <PivotZone zone="values" direction="row" />
        <div className="own-middle">
          <PivotZone zone="rows" />
          <PivotTable<Sale> density="compact" />
        </div>
      </section>
    </PivotProvider>
  );
}

// --- The page around it ---

function Choice<T extends string>(props: { label: string; value: T; options: readonly T[]; onChange: (v: T) => void }) {
  return (
    <label className="choice">
      {props.label}
      <select value={props.value} onChange={(event) => props.onChange(event.target.value as T)}>
        {props.options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

const sizes = ['1,000', '100,000', '500,000', '1,000,000'] as const;

export function App() {
  const [size, setSize] = useState<(typeof sizes)[number]>('100,000');
  const [theme, setTheme] = useState('Default');
  const [density, setDensity] = useState<Density>('standard');
  const [rowLayout, setRowLayout] = useState<'tree' | 'columns'>('tree');
  const [panel, setPanel] = useState<'right' | 'left' | 'top' | 'own layout'>('right');
  const [cells, setCells] = useState<'plain' | 'heat map' | 'share bars'>('plain');
  const [picked, setPicked] = useState<{ cell: PivotCell<Sale>; records: Sale[] } | null>(null);
  const data = useMemo(() => makeSales(Number(size.replaceAll(',', ''))), [size]);
  const look = themes[theme];

  return (
    <div className="page" data-dark={look.theme === 'dark' || undefined}>
      <header>
        <h1>pivotloom</h1>
        <Choice label="Records" value={size} options={sizes} onChange={setSize} />
        <Choice label="Theme" value={theme} options={Object.keys(themes)} onChange={setTheme} />
        <Choice label="Density" value={density} options={['compact', 'standard', 'comfortable']} onChange={setDensity} />
        <Choice label="Row levels" value={rowLayout} options={['tree', 'columns']} onChange={setRowLayout} />
        <Choice label="Fields" value={panel} options={['right', 'left', 'top', 'own layout']} onChange={setPanel} />
        <Choice label="Cells" value={cells} options={['plain', 'heat map', 'share bars']} onChange={setCells} />
      </header>
      <main>
        {panel === 'own layout' ? (
          <OwnLayout data={data} look={look} />
        ) : (
          <PivotGrid<Sale>
            {...look}
            data={data}
            fields={salesFields}
            aggregators={aggregators}
            defaultConfig={defaultConfig}
            defaultExpansion={{ rows: { depth: 1 } }}
            height="100%"
            density={density}
            rowLayout={rowLayout}
            panel={panel}
            getCellProps={cells === 'heat map' ? heat : undefined}
            slots={cells === 'share bars' ? { cell: shareBar } : undefined}
            onCellClick={(cell) => setPicked({ cell, records: cell.getRecords() })}
          />
        )}
      </main>
      <footer>
        {picked
          ? `${[...picked.cell.rowPath, ...picked.cell.columnPath].join(' / ') || 'Grand total'}: ${picked.cell.formatted || 'empty'}, from ${picked.records.length.toLocaleString()} records`
          : 'Drag fields between the zones. Click a number to see how many records are behind it.'}
      </footer>
    </div>
  );
}
