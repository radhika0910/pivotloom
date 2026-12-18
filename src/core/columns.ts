import type { FieldDef, FieldType, Member } from './types';

/** A field ready for grouping: each record holds a small integer instead of a value. */
export interface DimensionColumn {
  /** Record index → member code. */
  codes: Int32Array;
  /** Member code → member. */
  members: Member[];
  codeOf: Map<Member, number>;
  /** Member code → position in ascending order. Blanks come last. */
  rank: Int32Array;
  /** How to print dates: whole days in UTC, whole days in local time, or with the time. */
  dateStyle?: DateStyle;
}

type DateStyle = 'utcDate' | 'localDate' | 'dateTime';

export function readField(field: FieldDef): (record: any) => unknown {
  if (field.accessor) return field.accessor;
  const id = field.id;
  return (record) => record[id];
}

export function inferType(data: readonly any[], field: FieldDef): FieldType {
  const read = readField(field);
  let checked = 0;
  for (let i = 0; i < data.length && checked < 50; i++) {
    const value = read(data[i]);
    if (value === null || value === undefined || value === '') continue;
    checked++;
    if (value instanceof Date) return 'date';
    if (typeof value === 'string') return 'string';
    if (typeof value === 'boolean') return 'boolean';
    if (typeof value === 'number') return 'number';
  }
  return 'string';
}

export function toNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (value === null || value === undefined || value === '') return NaN;
  if (value instanceof Date) return value.getTime();
  return Number(value);
}

function toMember(value: unknown, type: FieldType): Member {
  if (value === null || value === undefined || value === '') return null;
  if (type === 'number') {
    const n = toNumber(value);
    return n === n ? n : null;
  }
  if (type === 'date') {
    const n = typeof value === 'number' ? value : new Date(value as any).getTime();
    return n === n ? n : null;
  }
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === value ? value : null;
  return String(value);
}

export function encodeDimension(data: readonly any[], field: FieldDef, type: FieldType): DimensionColumn {
  const read = readField(field);
  const codes = new Int32Array(data.length);
  const codeOf = new Map<Member, number>();
  const members: Member[] = [];
  for (let i = 0; i < data.length; i++) {
    const member = toMember(read(data[i]), type);
    let code = codeOf.get(member);
    if (code === undefined) {
      code = members.length;
      codeOf.set(member, code);
      members.push(member);
    }
    codes[i] = code;
  }
  return {
    codes,
    members,
    codeOf,
    rank: rankMembers(members, field),
    dateStyle: type === 'date' ? findDateStyle(members) : undefined,
  };
}

export const DAY = 86_400_000;

// '2024-01-05' parses to midnight UTC and `new Date(2024, 0, 5)` is midnight
// local time. Both mean a day, and each must be printed in its own zone.
function findDateStyle(members: Member[]): DateStyle {
  const times = members.filter((member) => member !== null) as number[];
  if (times.every((time) => time % DAY === 0)) return 'utcDate';
  const isMidnight = (time: number) => new Date(time).getTime() === new Date(time).setHours(0, 0, 0, 0);
  return times.every(isMidnight) ? 'localDate' : 'dateTime';
}

/** `YYYY-MM-DD`, in local time or UTC. */
export function isoDate(time: number, isLocal: boolean): string {
  const offset = isLocal ? new Date(time).getTimezoneOffset() * 60_000 : 0;
  return new Date(time - offset).toISOString().slice(0, 10);
}

export function encodeMeasure(data: readonly any[], field: FieldDef): Float64Array {
  const read = readField(field);
  const out = new Float64Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = toNumber(read(data[i]));
  return out;
}

// One shared collator: `localeCompare` would build a new one per call.
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function compareMembers(a: Member, b: Member): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return collator.compare(String(a), String(b));
}

function rankMembers(members: Member[], field: FieldDef): Int32Array {
  const { order } = field;
  let compare = compareMembers;
  if (typeof order === 'function') {
    compare = (a, b) => (a === null ? 1 : b === null ? -1 : order(a, b) || compareMembers(a, b));
  } else if (order) {
    const position = new Map(order.map((member, i) => [member, i]));
    compare = (a, b) =>
      (position.get(a) ?? Infinity) - (position.get(b) ?? Infinity) || compareMembers(a, b);
  }
  const sorted = members.map((_, code) => code).sort((x, y) => compare(members[x], members[y]));
  const rank = new Int32Array(members.length);
  sorted.forEach((code, position) => (rank[code] = position));
  return rank;
}

/** Default text for a member. */
export function defaultMemberLabel(member: Member, dateStyle?: DateStyle): string {
  if (member === null) return '(blank)';
  if (!dateStyle || typeof member !== 'number') return String(member);
  const date = isoDate(member, dateStyle !== 'utcDate');
  return dateStyle === 'dateTime' ? `${date} ${new Date(member).toTimeString().slice(0, 5)}` : date;
}
