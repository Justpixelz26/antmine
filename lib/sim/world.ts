import { META, NODES, REGIONS } from "./mapdata.ts";
export { META, REGIONS };
const bin = Uint8Array.from(atob(NODES), (c) => c.charCodeAt(0));
const view = new DataView(bin.buffer);
export const N = bin.length / 6;
/** Cell position in screen units (multiply by META.s for artwork pixels), region, and kind: 0 floor, 1 wall, 2 grass. */
export const X = new Int16Array(N), Y = new Int16Array(N), R = new Int8Array(N), K = new Int8Array(N);
/** Eight neighbours per cell, -1 where there is nothing to stand on. Order matches DIRS, clockwise from the right. */
export const NB = new Int32Array(N * 8).fill(-1);
export const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
export const RID: Record<string, number> = {};
REGIONS.forEach((r, i) => (RID[r.id] = i));
const at = new Map<number, number>(); const key = (x: number, y: number) => (x + 500) * 1000 + y;
for (let i = 0; i < N; i++) { X[i] = view.getInt16(i * 6, true); Y[i] = view.getInt16(i * 6 + 2, true); R[i] = view.getInt8(i * 6 + 4); K[i] = view.getInt8(i * 6 + 5); at.set(key(X[i], Y[i]), i); }
export const nodeAt = (x: number, y: number) => at.get(key(Math.round(x), Math.round(y))) ?? -1;
for (let i = 0; i < N; i++) DIRS.forEach(([a, b], d) => {
  const j = nodeAt(X[i] + a, Y[i] + b); if (j < 0) return;
  if (a && b && (nodeAt(X[i] + a, Y[i]) < 0 || nodeAt(X[i], Y[i] + b) < 0)) return;
  NB[i * 8 + d] = j;
});
/** Ants keep to the floors and the shaft; crossing a room wall costs three times as much. */
export const COST = new Uint8Array(N); for (let i = 0; i < N; i++) COST[i] = K[i] === 1 && REGIONS[R[i]].kind !== "spine" ? 3 : 1;
export const nearest = (x: number, y: number, ok: (i: number) => boolean = () => true) => {
  let best = 0, bd = 1e9; for (let i = 0; i < N; i++) if (ok(i)) { const d = (X[i] - x) ** 2 + (Y[i] - y) ** 2; if (d < bd) { bd = d; best = i; } } return best;
};
/** Artwork units for a depth below the grass. */
export const rowOf = (depth: number) => META.sky + depth * META.ce;
export const shaftX = (row: number) => META.shaft[Math.max(0, Math.min(META.shaft.length - 1, Math.round((row - META.sky) / META.ce)))];
export const SURFACE: number[] = [], CELLS: number[][] = REGIONS.map(() => []), FACES: number[][] = [], FLOOR: number[][] = [];
for (let i = 0; i < N; i++) { if (R[i] < 0) SURFACE.push(i); else CELLS[R[i]].push(i); }
/** Spoil is tipped on the heaps either side of the headframe. */
export const HEAP = SURFACE.filter((i) => Math.abs(X[i]) > 9 && Math.abs(X[i]) < 26);
REGIONS.forEach((r, k) => {
  const room = CELLS[k].filter((i) => Math.abs(X[i] - r.cx) < r.w / 2), out = r.cx > 0 ? 1 : -1, f = rowOf(r.floor);
  FLOOR[k] = room.filter((i) => K[i] === 0); if (!FLOOR[k].length) FLOOR[k] = room;
  // Work faces: cells on the ore seam in the back wall and at the foot of it.
  FACES[k] = room.filter((i) => Y[i] > f - 8 && (X[i] - r.cx) * out > -r.w * 0.22 && (X[i] + Y[i]) % 2 === 0 && (K[i] === 1 || Y[i] < f - 1.6));
});
/** Where the hoist stops on each level. */
export const STOPS = REGIONS.filter((r) => r.kind === "spine").map((r) => { const l = r.level, y = l < 6 ? rowOf(r.floor) - 1 : rowOf(REGIONS[RID.mega].floor) - 1; return nearest(shaftX(y), y, (i) => R[i] >= 0 && REGIONS[R[i]].level === l && (l < 6 ? R[i] === RID[r.id] : R[i] === RID.mega && K[i] === 0)); });
