/**
 * Hash map from a pair of integers to a dense id (0, 1, 2, …).
 *
 * The engine does millions of these lookups per query. A `Map` would need a
 * string or a heap number per key; this keeps everything in Int32Arrays.
 */
export class PairMap {
  size = 0;
  /** First half of the key, by id. */
  a: Int32Array;
  /** Second half of the key, by id. */
  b: Int32Array;
  private table: Int32Array; // id + 1, so that 0 means empty
  private mask: number;

  constructor(capacity = 256) {
    let slots = 16;
    while (slots < capacity * 2) slots *= 2;
    this.table = new Int32Array(slots);
    this.mask = slots - 1;
    this.a = new Int32Array(slots / 2);
    this.b = new Int32Array(slots / 2);
  }

  getOrAdd(x: number, y: number): number {
    const { table, mask, a, b } = this;
    let slot = hash(x, y) & mask;
    for (;;) {
      const id = table[slot] - 1;
      if (id < 0) break;
      if (a[id] === x && b[id] === y) return id;
      slot = (slot + 1) & mask;
    }
    const id = this.size++;
    a[id] = x;
    b[id] = y;
    table[slot] = id + 1;
    if (this.size >= a.length) this.grow();
    return id;
  }

  /** The id of a pair, or -1. */
  find(x: number, y: number): number {
    const { table, mask, a, b } = this;
    let slot = hash(x, y) & mask;
    for (;;) {
      const id = table[slot] - 1;
      if (id < 0) return -1;
      if (a[id] === x && b[id] === y) return id;
      slot = (slot + 1) & mask;
    }
  }

  private grow() {
    const slots = this.table.length * 2;
    const a = new Int32Array(slots / 2);
    const b = new Int32Array(slots / 2);
    a.set(this.a);
    b.set(this.b);
    const table = new Int32Array(slots);
    const mask = slots - 1;
    for (let id = 0; id < this.size; id++) {
      let slot = hash(a[id], b[id]) & mask;
      while (table[slot] !== 0) slot = (slot + 1) & mask;
      table[slot] = id + 1;
    }
    this.a = a;
    this.b = b;
    this.table = table;
    this.mask = mask;
  }
}

function hash(x: number, y: number): number {
  let h = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0xc2b2ae35);
  return h ^ (h >>> 13);
}
