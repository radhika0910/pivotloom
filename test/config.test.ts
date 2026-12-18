import { describe, expect, it } from 'vitest';
import { createConfig, moveField, removeField, toggleGroup } from '../src/core';

const base = createConfig({ rows: ['a', 'b', 'c'], columns: ['d'], values: ['x'], filters: [{ field: 'f', include: ['1'] }, 'g'] });

describe('moveField', () => {
  it('reorders inside a zone, counting the position before the move', () => {
    expect(moveField(base, { field: 'a', from: { zone: 'rows', index: 0 }, to: 'rows', index: 2 }).rows).toEqual(['b', 'a', 'c']);
    expect(moveField(base, { field: 'c', from: { zone: 'rows', index: 2 }, to: 'rows', index: 0 }).rows).toEqual(['c', 'a', 'b']);
    expect(moveField(base, { field: 'a', from: { zone: 'rows', index: 0 }, to: 'rows', index: 0 }).rows).toEqual(['a', 'b', 'c']);
  });

  it('keeps a field in only one of rows and columns', () => {
    const next = moveField(base, { field: 'b', to: 'columns', index: 0 });
    expect(next.rows).toEqual(['a', 'c']);
    expect(next.columns).toEqual(['b', 'd']);
  });

  it('allows the same field as several values, with unique ids', () => {
    const twice = moveField(moveField(base, { field: 'x', to: 'values' }), { field: 'x', to: 'values' });
    expect(new Set(twice.values.map((v) => v.id)).size).toBe(3);
  });

  it('keeps an active filter when its chip is moved to another zone, and drops an empty one', () => {
    const f = moveField(base, { field: 'f', from: { zone: 'filters', index: 0 }, to: 'rows' });
    expect(f.rows).toContain('f');
    expect(f.filters).toHaveLength(2);
    const g = moveField(base, { field: 'g', from: { zone: 'filters', index: 1 }, to: 'rows' });
    expect(g.filters).toHaveLength(1);
  });

  it('takes a field out when dropped nowhere', () => {
    expect(moveField(base, { field: 'd', from: { zone: 'columns', index: 0 }, to: null }).columns).toEqual([]);
  });

  it('forgets a value sort that no longer points at a column', () => {
    const sorted = { ...base, valueSort: { value: 'x:sum', path: ['d1'], direction: 'asc' as const } };
    expect(moveField(sorted, { field: 'b', to: 'columns' }).valueSort).toBeNull();
    expect(removeField(sorted, 'x').valueSort).toBeNull();
    expect(moveField(sorted, { field: 'a', to: null }).valueSort).not.toBeNull();
  });
});

it('toggleGroup is its own inverse', () => {
  const start = { depth: 1, toggled: [] };
  const once = toggleGroup(start, ['N', null]);
  expect(once.toggled).toEqual(['["N",null]']);
  expect(toggleGroup(once, ['N', null])).toEqual(start);
});
