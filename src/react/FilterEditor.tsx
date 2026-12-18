import { useMemo, useState } from 'react';
import { DAY, isoDate } from '../core/columns';
import type { MemberCount } from '../core/engine';
import type { FilterConfig, Member } from '../core/types';
import { useUI } from './context';

const ITEM_HEIGHT = 28;
const LIST_HEIGHT = 224;
/** Number and date fields with more members than this get a from–to filter. */
const RANGE_THRESHOLD = 60;

export function FilterEditor({ field }: { field: string }) {
  const { pivot } = useUI();
  const { engine, labels, config } = pivot;
  const { type } = engine.field(field)!;
  // Clearing remounts the inputs, so that their text goes too.
  const [clears, setClears] = useState(0);
  const filter = config.filters.find((f) => f.field === field) ?? { field };
  const hasRange = filter.min !== undefined || filter.max !== undefined;
  const isRange =
    hasRange ||
    ((type === 'number' || type === 'date') &&
      !filter.include &&
      !filter.exclude &&
      engine.dimension(field).members.length > RANGE_THRESHOLD);
  const isEmpty = !hasRange && !filter.include && !filter.exclude;

  return (
    <div className="pl-filter">
      <div className="pl-popover-title">{engine.field(field)!.label}</div>
      {isRange ? <RangeFilter key={clears} filter={filter} isDate={type === 'date'} /> : <MemberFilter filter={filter} />}
      <button
        type="button"
        className="pl-button pl-filter-clear"
        aria-disabled={isEmpty}
        onClick={() => {
          pivot.setFilter({ field });
          setClears((n) => n + 1);
        }}
      >
        {labels.clearFilter}
      </button>
    </div>
  );
}

function MemberFilter({ filter }: { filter: FilterConfig }) {
  const { pivot } = useUI();
  const { engine, labels, locale } = pivot;
  const { field, include, exclude } = filter;
  const [search, setSearch] = useState('');
  const [scrollTop, setScrollTop] = useState(0);

  const all = useMemo(
    () =>
      engine
        .memberCounts(field)
        .map((entry) => ({ ...entry, label: engine.memberLabel(field, entry.member) })),
    [engine, field],
  );
  const query = search.trim().toLowerCase();
  const shown = useMemo(
    () => (query ? all.filter((entry) => entry.label.toLowerCase().includes(query)) : all),
    [all, query],
  );
  const listed = useMemo(() => new Set(include ?? exclude), [include, exclude]);
  const isChecked = (member: Member) => (include ? listed.has(member) : !listed.has(member));

  const toggle = (member: Member) => {
    const next = new Set(listed);
    if (!next.delete(member)) next.add(member);
    if (include) pivot.setFilter({ field, include: [...next] });
    else pivot.setFilter(next.size ? { field, exclude: [...next] } : { field });
  };

  const first = Math.max(0, Math.floor(scrollTop / ITEM_HEIGHT) - 2);
  const visible = shown.slice(first, first + Math.ceil(LIST_HEIGHT / ITEM_HEIGHT) + 5);
  return (
    <>
      <input
        className="pl-input"
        type="search"
        placeholder={labels.searchMembers}
        aria-label={labels.searchMembers}
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setScrollTop(0);
        }}
      />
      <div className="pl-filter-actions">
        {query ? (
          <button
            type="button"
            className="pl-link"
            onClick={() => pivot.setFilter({ field, include: shown.map((entry) => entry.member) })}
          >
            {labels.onlyMatches}
          </button>
        ) : (
          <>
            <button type="button" className="pl-link" onClick={() => pivot.setFilter({ field })}>
              {labels.selectAll}
            </button>
            <button type="button" className="pl-link" onClick={() => pivot.setFilter({ field, include: [] })}>
              {labels.selectNone}
            </button>
          </>
        )}
      </div>
      <div
        key={query}
        className="pl-filter-list"
        style={{ maxHeight: LIST_HEIGHT }}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <div style={{ height: shown.length * ITEM_HEIGHT, position: 'relative' }}>
          {visible.map((entry: MemberCount & { label: string }, i) => (
            <label
              key={String(entry.member)}
              className="pl-filter-item"
              style={{ top: (first + i) * ITEM_HEIGHT, height: ITEM_HEIGHT }}
            >
              <input
                type="checkbox"
                className="pl-checkbox"
                checked={isChecked(entry.member)}
                onChange={() => toggle(entry.member)}
              />
              <span className="pl-ellipsis" title={entry.label}>
                {entry.label}
              </span>
              <span className="pl-filter-count">{entry.count.toLocaleString(locale)}</span>
            </label>
          ))}
        </div>
      </div>
    </>
  );
}

function RangeFilter({ filter, isDate }: { filter: FilterConfig; isDate: boolean }) {
  const { pivot } = useUI();
  const { engine, labels } = pivot;
  const { field, min, max } = filter;
  const extent = useMemo(() => engine.extent(field), [engine, field]);

  const isLocal = isDate && engine.dimension(field).dateStyle !== 'utcDate';
  const show = (value: number | undefined) =>
    value === undefined ? '' : isDate ? isoDate(value, isLocal) : String(value);
  const read = (input: HTMLInputElement, side: 'min' | 'max') => {
    const value = input.valueAsNumber;
    if (value !== value) return undefined;
    if (!isDate) return value;
    const midnight = isLocal ? new Date(`${input.value}T00:00`).getTime() : value;
    // A "to" date includes that whole day.
    return side === 'max' ? midnight + DAY - 1 : midnight;
  };
  const input = (side: 'min' | 'max', label: string) => (
    <label className="pl-range-side">
      {label}
      <input
        className="pl-input"
        type={isDate ? 'date' : 'number'}
        placeholder={show(extent?.[side === 'min' ? 0 : 1])}
        defaultValue={show(side === 'min' ? min : max)}
        onChange={(event) => {
          const next: FilterConfig = { field, min, max };
          next[side] = read(event.target, side);
          if (next.min === undefined) delete next.min;
          if (next.max === undefined) delete next.max;
          pivot.setFilter(next);
        }}
      />
    </label>
  );
  return (
    <div className="pl-range">
      {input('min', labels.from)}
      {input('max', labels.to)}
    </div>
  );
}
