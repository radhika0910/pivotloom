import { type ReactNode, useState } from 'react';
import { isActive } from '../core/config';
import type { Zone } from '../core/types';
import { useUI } from './context';
import { type DragItem, useDrag } from './drag';
import { FieldMenu } from './FieldMenu';
import { Icon } from './icons';
import { cx } from './utils';

export const ALL_ZONES: readonly Zone[] = ['filters', 'columns', 'rows', 'values'];

export interface PivotPanelProps {
  /** Which zones to show, in order. */
  zones?: readonly Zone[];
  /** Set to `false` to leave the field list out. */
  fieldList?: boolean;
  className?: string;
}

/** The field list with the drop zones below it. */
export function PivotPanel({ zones = ALL_ZONES, fieldList = true, className }: PivotPanelProps) {
  const { classNames } = useUI();
  return (
    <div className={cx('pl-panel', classNames.panel, className)}>
      {fieldList && <PivotFieldList />}
      <div className="pl-zones">
        {zones.map((zone) => (
          <PivotZone key={zone} zone={zone} />
        ))}
      </div>
    </div>
  );
}

export interface PivotZoneProps {
  zone: Zone;
  /** `'row'` lays the chips out in a line that wraps. */
  direction?: 'column' | 'row';
  className?: string;
}

/** One drop zone. Place it anywhere inside the provider, also far away from the table. */
export function PivotZone({ zone, direction = 'column', className }: PivotZoneProps) {
  const { pivot, classNames } = useUI();
  const { config, labels, engine, locale } = pivot;
  const { item, target } = useDrag();
  const isOver = target?.zone === zone;

  const chips = {
    rows: () => config.rows.map((field) => ({ key: field, field, meta: directionMeta(field) })),
    columns: () => config.columns.map((field) => ({ key: field, field, meta: directionMeta(field) })),
    values: () =>
      config.values.map(({ id, field, aggregator }) => ({
        key: id,
        field,
        meta: engine.aggregators.get(aggregator)?.label,
      })),
    filters: () =>
      config.filters.map((filter) => ({ key: filter.field, field: filter.field, meta: filterMeta(filter) })),
  }[zone]();

  function directionMeta(field: string): ReactNode {
    return config.sort[field] === 'desc' && <Icon name="down" />;
  }
  function filterMeta(filter: (typeof config.filters)[number]): ReactNode {
    if (!isActive(filter)) return labels.selectAll;
    if (filter.min !== undefined || filter.max !== undefined) return `${labels.from}–${labels.to}`;
    const total = engine.dimension(filter.field).members.length;
    const count = filter.include ? filter.include.length : total - filter.exclude!.length;
    return `${count.toLocaleString(locale)}/${total.toLocaleString(locale)}`;
  }

  const name = { rows: labels.rows, columns: labels.columns, values: labels.values, filters: labels.filters };
  const hint = {
    rows: labels.dropRows,
    columns: labels.dropColumns,
    values: labels.dropValues,
    filters: labels.dropFilters,
  };
  const known = chips.map((chip, index) => ({ ...chip, index })).filter((chip) => engine.field(chip.field));
  return (
    <div
      className={cx('pl-zone', classNames.zone, className)}
      data-pl-zone={zone}
      data-pl-direction={direction}
      data-over={isOver || undefined}
      data-dragging={item ? '' : undefined}
      role="group"
      aria-label={name[zone]}
    >
      <div className="pl-zone-title">
        <Icon name={zone} />
        {name[zone]}
      </div>
      <div className="pl-zone-chips">
        {known.map((chip, i) => (
          <Chip
            key={chip.key}
            field={chip.field}
            zone={zone}
            index={chip.index}
            meta={chip.meta}
            drop={
              !isOver
                ? undefined
                : target.index === chip.index
                  ? 'before'
                  : i === known.length - 1 && target.index > chip.index
                    ? 'after'
                    : undefined
            }
          />
        ))}
        {known.length === 0 && <div className="pl-zone-hint">{hint[zone]}</div>}
      </div>
    </div>
  );
}

interface ChipProps {
  field: string;
  zone: Zone | null;
  index: number;
  meta?: ReactNode;
  drop?: 'before' | 'after';
}

function Chip({ field, zone, index, meta, drop }: ChipProps) {
  const { pivot, classNames, renderChip } = useUI();
  const { engine, labels } = pivot;
  const { item, start } = useDrag();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { label } = engine.field(field)!;
  const from = zone ? { zone, index } : undefined;
  const dragged: DragItem = { field, label, from };
  const isDragged = item?.field === field && item.from?.zone === zone && item.from?.index === index;
  const content = (
    <>
      <span className="pl-ellipsis">{label}</span>
      {meta && <span className="pl-chip-meta">{meta}</span>}
    </>
  );

  return (
    <div
      className={cx('pl-chip', classNames.chip)}
      data-pl-chip={index}
      data-field={field}
      data-zone={zone}
      data-drop={drop}
      data-dragged={isDragged || undefined}
      onPointerDown={(event) => start(event, dragged)}
    >
      <button
        type="button"
        className="pl-chip-main"
        title={label}
        aria-haspopup={zone === 'filters' ? 'dialog' : 'menu'}
        aria-expanded={anchor !== null}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
      >
        {renderChip ? renderChip({ field, label, zone, children: content }) : content}
      </button>
      {from && (
        <button
          type="button"
          className="pl-chip-remove"
          aria-label={labels.remove(label)}
          onClick={() => pivot.moveField({ field, from, to: null })}
        >
          <Icon name="close" />
        </button>
      )}
      {anchor && (
        <FieldMenu anchor={anchor} field={field} zone={zone} index={index} onClose={() => setAnchor(null)} />
      )}
    </div>
  );
}

/** Every field of the data, with a search box. Drag one out, or tick it. */
export function PivotFieldList({ className }: { className?: string }) {
  const { pivot, classNames } = useUI();
  const { engine, labels } = pivot;
  const { item, target } = useDrag();
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const shown = engine.fields.filter((field) => field.label.toLowerCase().includes(query));

  return (
    <div
      className={cx('pl-field-list', classNames.fieldList, className)}
      data-pl-zone="fields"
      data-over={(target?.zone === 'fields' && item?.from !== undefined) || undefined}
      role="group"
      aria-label={labels.fields}
    >
      <input
        className="pl-input"
        type="search"
        placeholder={labels.searchFields}
        aria-label={labels.searchFields}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="pl-field-items">
        {shown.map((field) => {
          const zones = pivot.zonesOf(field.id);
          return (
            <div className="pl-field" key={field.id}>
              <input
                type="checkbox"
                className="pl-checkbox"
                aria-label={field.label}
                checked={zones.length > 0}
                onChange={() => (zones.length ? pivot.removeField(field.id) : pivot.addField(field.id))}
              />
              <Chip
                field={field.id}
                zone={null}
                index={-1}
                meta={zones.map((zone) => (
                  <span key={zone} className="pl-zone-mark" data-zone={zone}>
                    <Icon name={zone} />
                  </span>
                ))}
              />
            </div>
          );
        })}
        {shown.length === 0 && <div className="pl-zone-hint">{labels.noFields}</div>}
      </div>
    </div>
  );
}
