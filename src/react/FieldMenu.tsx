import { type ReactNode, useState } from 'react';
import type { Zone } from '../core/types';
import { useUI } from './context';
import { FilterEditor } from './FilterEditor';
import { Icon, type IconName } from './icons';
import { Popover } from './Popover';

interface FieldMenuProps {
  anchor: HTMLElement;
  field: string;
  /** `null` when opened from the field list. */
  zone: Zone | null;
  index: number;
  onClose: () => void;
}

/** Everything that dragging can do, for keyboards and screen readers, plus the options of a field. */
export function FieldMenu({ anchor, field, zone, index, onClose }: FieldMenuProps) {
  const { pivot } = useUI();
  const { engine, config, labels } = pivot;
  const [isFiltering, setIsFiltering] = useState(zone === 'filters');
  const { label } = engine.field(field)!;

  if (isFiltering) {
    return (
      <Popover key="filter" anchor={anchor} label={`${labels.filters}: ${label}`} role="dialog" onClose={onClose}>
        <FilterEditor field={field} />
      </Popover>
    );
  }

  const run = (action: () => void) => () => {
    action();
    onClose();
  };
  const from = zone ? { zone, index } : undefined;
  const move = (to: Zone, at?: number) =>
    run(() => {
      pivot.moveField({ field, from, to, index: at });
      // The chip is a new element in its new zone. Keep the keyboard on it.
      const scope = anchor.closest('.pl-scope');
      const chip = `[data-pl-zone="${to}"] [data-field="${CSS.escape(field)}"] button`;
      setTimeout(() => scope?.querySelector<HTMLElement>(chip)?.focus({ preventScroll: true }));
    });
  const value = zone === 'values' ? config.values[index] : undefined;
  const isGroup = zone === 'rows' || zone === 'columns';
  const direction = config.sort[field] ?? 'asc';
  const zoneNames: Record<Zone, string> = {
    rows: labels.rows,
    columns: labels.columns,
    values: labels.values,
    filters: labels.filters,
  };

  return (
    <Popover key="menu" anchor={anchor} label={label} role="menu" onClose={onClose}>
      {value && (
        <Section title={labels.aggregateBy}>
          {[...engine.aggregators.values()].map((aggregator) => (
            <Item
              key={aggregator.id}
              checked={aggregator.id === value.aggregator}
              onSelect={run(() => pivot.setAggregator(value.id, aggregator.id))}
            >
              {aggregator.label}
            </Item>
          ))}
        </Section>
      )}
      {isGroup && (
        <Section>
          <Item
            checked={direction === 'asc' && !(zone === 'rows' && config.valueSort)}
            onSelect={run(() => pivot.sortField(field, 'asc'))}
          >
            {labels.ascending}
          </Item>
          <Item
            checked={direction === 'desc' && !(zone === 'rows' && config.valueSort)}
            onSelect={run(() => pivot.sortField(field, 'desc'))}
          >
            {labels.descending}
          </Item>
        </Section>
      )}
      <Section>
        <Item icon="filters" onSelect={() => setIsFiltering(true)}>
          {labels.filter}
        </Item>
        {zone && config[zone].length > 1 && (
          <>
            <Item icon="up" disabled={index === 0} onSelect={move(zone, index - 1)}>
              {labels.moveUp}
            </Item>
            <Item icon="down" disabled={index === config[zone].length - 1} onSelect={move(zone, index + 2)}>
              {labels.moveDown}
            </Item>
          </>
        )}
      </Section>
      <Section title={labels.moveTo}>
        {(Object.keys(zoneNames) as Zone[])
          .filter((to) => to !== zone)
          .map((to) => (
            <Item key={to} icon={to} onSelect={move(to)}>
              {zoneNames[to]}
            </Item>
          ))}
      </Section>
      {from && (
        <Section>
          <Item icon="close" onSelect={run(() => pivot.moveField({ field, from, to: null }))}>
            {labels.removeItem}
          </Item>
        </Section>
      )}
    </Popover>
  );
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="pl-menu-section" role="group" aria-label={title}>
      {title && <div className="pl-menu-title">{title}</div>}
      {children}
    </div>
  );
}

interface ItemProps {
  icon?: IconName;
  checked?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}

function Item({ icon, checked, disabled, onSelect, children }: ItemProps) {
  const isRadio = checked !== undefined;
  return (
    <button
      type="button"
      className="pl-menu-item"
      role={isRadio ? 'menuitemradio' : 'menuitem'}
      aria-checked={isRadio ? checked : undefined}
      disabled={disabled}
      onClick={onSelect}
    >
      <span className="pl-menu-icon">
        {icon && <Icon name={icon} />}
        {checked && <Icon name="check" />}
      </span>
      {children}
    </button>
  );
}
