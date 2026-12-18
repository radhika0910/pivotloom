import type { DimensionColumn } from './columns';
import { PairMap } from './pair-map';
import type { Member, SortDirection } from './types';

/**
 * The tree of groups on one axis.
 *
 * Node 0 is the grand total. Nodes are numbered level by level, so every
 * parent has a lower id than its children.
 */
export class AxisTree {
  /** Number of nodes, including the grand total. */
  readonly size: number;
  /** Number of hierarchy levels (fields). */
  readonly depth: number;
  /** Node → parent node. -1 for the grand total. */
  readonly parent: Int32Array;
  /** Node → member code in its field's dictionary. */
  readonly code: Int32Array;
  /** Node → level. 0 = grand total, 1 = first field. */
  readonly level: Uint8Array;
  /** Record position → deepest node. */
  readonly leafOf: Int32Array;

  private readonly index: PairMap;
  private readonly levelStart: number[];
  /** Children of node n: childList[childStart[n] .. childStart[n + 1]], in label order. */
  private readonly childStart: Int32Array;
  private readonly childList: Int32Array;

  constructor(
    readonly dimensions: DimensionColumn[],
    directions: SortDirection[],
    records: Int32Array | null,
    recordCount: number,
  ) {
    const n = recordCount;
    const current = new Int32Array(n);
    const index = new PairMap(1024);
    const levelStart = [0, 1];

    for (const { codes } of dimensions) {
      for (let i = 0; i < n; i++) {
        const code = codes[records ? records[i] : i];
        current[i] = index.getOrAdd(current[i], code) + 1;
      }
      levelStart.push(index.size + 1);
    }

    const size = index.size + 1;
    this.size = size;
    this.depth = dimensions.length;
    this.index = index;
    this.levelStart = levelStart;
    this.leafOf = current;
    this.parent = new Int32Array(size);
    this.code = new Int32Array(size);
    this.level = new Uint8Array(size);
    this.parent[0] = -1;
    this.code[0] = -1;
    this.parent.set(index.a.subarray(0, index.size), 1);
    this.code.set(index.b.subarray(0, index.size), 1);
    for (let l = 1; l <= this.depth; l++) this.level.fill(l, levelStart[l], levelStart[l + 1]);

    this.childStart = new Int32Array(size + 1);
    this.childList = new Int32Array(size - 1);
    this.orderByLabel(directions);
  }

  /** Orders all children in O(nodes): bucket by member rank, then deal out to parents. */
  private orderByLabel(directions: SortDirection[]) {
    const { parent, code, childStart, childList, levelStart, size } = this;
    for (let node = 1; node < size; node++) childStart[parent[node] + 1]++;
    for (let node = 0; node < size; node++) childStart[node + 1] += childStart[node];
    const next = childStart.slice(0, size);

    for (let l = 1; l <= this.depth; l++) {
      const { rank } = this.dimensions[l - 1];
      const start = levelStart[l];
      const end = levelStart[l + 1];
      const offsets = new Int32Array(rank.length + 1);
      for (let node = start; node < end; node++) offsets[rank[code[node]] + 1]++;
      for (let r = 0; r < rank.length; r++) offsets[r + 1] += offsets[r];
      const byRank = new Int32Array(end - start);
      for (let node = start; node < end; node++) byRank[offsets[rank[code[node]]]++] = node;

      if (directions[l - 1] === 'desc') byRank.reverse();
      for (let i = 0; i < byRank.length; i++) {
        const node = byRank[i];
        childList[next[parent[node]]++] = node;
      }
    }
  }

  children(node: number): Int32Array {
    return this.childList.subarray(this.childStart[node], this.childStart[node + 1]);
  }

  hasChildren(node: number): boolean {
    return this.childStart[node + 1] > this.childStart[node];
  }

  member(node: number): Member {
    const level = this.level[node];
    return level === 0 ? null : this.dimensions[level - 1].members[this.code[node]];
  }

  /** Members from the outermost group down to this node. `[]` for the grand total. */
  path(node: number): Member[] {
    const path: Member[] = [];
    for (let n = node; n > 0; n = this.parent[n]) path.unshift(this.member(n));
    return path;
  }

  /** The node at a path, or -1 when the data has no such group. */
  find(path: readonly Member[]): number {
    if (path.length > this.depth) return -1;
    let node = 0;
    for (let l = 0; l < path.length; l++) {
      const code = this.dimensions[l].codeOf.get(path[l]);
      if (code === undefined) return -1;
      const id = this.index.find(node, code);
      if (id < 0) return -1;
      node = id + 1;
    }
    return node;
  }

  isWithin(node: number, ancestor: number): boolean {
    while (node > ancestor) node = this.parent[node];
    return node === ancestor;
  }
}
