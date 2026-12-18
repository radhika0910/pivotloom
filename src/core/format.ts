import type { PivotResult } from './engine';
import type { PivotView } from './view';

/** One function per value of the result that turns its numbers into text. */
export function createFormatters(result: PivotResult, locale?: string): ((value: number) => string)[] {
  return result.values.map(({ field, aggregator }) => {
    const { engine } = result;
    const format = engine.aggregators.get(aggregator)?.format ?? engine.field(field)?.format;
    if (typeof format === 'function') return format;
    return new Intl.NumberFormat(locale, format ?? { maximumFractionDigits: 2 }).format;
  });
}

export interface ValueLabels {
  /** Text for one value, for example "Sum of Revenue". */
  value: (field: string, aggregator: string) => string;
  total: string;
}

const defaultValueLabels: ValueLabels = {
  value: (field, aggregator) => `${field} (${aggregator})`,
  total: 'Total',
};

export function valueLabel(
  result: PivotResult,
  valueIndex: number,
  label = defaultValueLabels.value,
): string {
  const value = result.values[valueIndex];
  if (!value) return '';
  const { engine } = result;
  return (
    value.label ??
    label(engine.field(value.field)!.label, engine.aggregators.get(value.aggregator)!.label)
  );
}

/**
 * The open rows and columns as CSV, with raw numbers. Every row field gets its
 * own column, and column paths are joined, as in `2024 / Q1 / Revenue (Sum)`.
 */
export function toCSV(view: PivotView, labels: Partial<ValueLabels> = {}): string {
  const { result, rows, columnNodes, columnValues } = view;
  const { value, total } = { ...defaultValueLabels, ...labels };
  const { rowFields, columnFields, engine } = result;

  const header = rowFields.map((id) => engine.field(id)!.label);
  for (let c = 0; c < columnNodes.length; c++) {
    const path = result.columns.path(columnNodes[c]).map((m, l) => engine.memberLabel(columnFields[l], m));
    if (columnNodes[c] === 0 && columnFields.length) path.push(total);
    header.push([...path, valueLabel(result, columnValues[c], value)].filter(Boolean).join(' / '));
  }

  const line = (node: number) => {
    const path = result.rows.path(node);
    const cells: (string | number | null)[] = rowFields.map((id, l) =>
      l < path.length ? engine.memberLabel(id, path[l]) : '',
    );
    if (node === 0 && rowFields.length) cells[0] = total;
    for (let c = 0; c < columnNodes.length; c++) {
      const number = result.getValue(node, columnNodes[c], columnValues[c]);
      // 15 digits is what a spreadsheet keeps. It hides noise such as 0.30000000000000004.
      cells.push(number === null ? null : Number(number.toPrecision(15)));
    }
    return cells.map(quote).join(',');
  };

  const lines = [header.map(quote).join(',')];
  if (view.totalRow === 'top') lines.push(line(0));
  for (const node of rows) lines.push(line(node));
  if (view.totalRow === 'bottom') lines.push(line(0));
  return lines.join('\r\n');
}

function quote(value: string | number | null): string {
  if (value === null) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
