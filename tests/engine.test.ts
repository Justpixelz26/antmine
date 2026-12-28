import test from "node:test"; import assert from "node:assert/strict";
import { Colony, JOBS, MAX_AGENTS, S, SYNC_TICKS } from "../lib/sim/engine.ts";
import { N } from "../lib/sim/world.ts";
const grown = (n: number, to: number) => { const c = new Colony(7); c.schedule([{ tick: 8, type: "spawn", n }]); c.run(to); return c; };
test("a snapshot taken at any point continues exactly like the original", () => {
  const a = grown(150, 800);
  for (const at of [2400, 9600, 21600, 40000]) { a.run(at); const b = Colony.restore(JSON.parse(JSON.stringify(a.snapshot()))); assert.equal(b.digest(), a.digest()); a.run(at + 1200); b.run(at + 1200); assert.equal(b.digest(), a.digest(), `diverged after ${at}`); }
});
test("two visitors given the same events in a different order agree", () => {
  const s = grown(40, 1600).snapshot(); const e = [{ tick: 1700, type: "spawn", n: 3 }, { tick: 1700, type: "payout", lamports: 5, recipients: 2, sig: "x" }, { tick: 1900, type: "spawn", n: 1 }] as const;
  const a = Colony.restore(s), b = Colony.restore(s); a.schedule([...e]); b.schedule([e[2]]); b.schedule([e[1], e[0]]); a.run(4000); b.run(4000); assert.equal(a.digest(), b.digest()); assert.equal(a.n, 12 + 40 + 4);
});
test("ants stay on dug ground and never create or lose workers", () => {
  const c = grown(200, 8); for (let k = 0; k < 40; k++) { c.run(c.tick + 480); for (let a = 0; a < c.n; a++) { assert.ok(c.node[a] < N); assert.equal(c.hp[c.node[a]], 0); } assert.equal(c.n, 212); }
});
test("materials are conserved: nothing is built from thin air", () => {
  const c = grown(200, 60000); assert.ok(c.stock.every((q) => q >= 0)); assert.ok(c.sent.every((q, k) => q >= c.got[k]));
});
test("the colony finishes every project and then keeps expanding", () => {
  const c = grown(600, 14400 * 30); assert.equal(c.stage, 6); assert.ok(c.done.every(Boolean), JOBS.filter((_, i) => !c.done[i]).map((j) => j.id).join()); assert.ok(c.expand > 0);
});
test("workers beyond the individual limit wait in the reserve", () => { const c = grown(MAX_AGENTS + 100, 16); assert.equal(c.n, MAX_AGENTS); assert.equal(c.reserve, 112); });
test("every task type is actually used", () => { const c = grown(300, 8); const seen = new Set<number>(); for (let k = 0; k < 14400 * 6; k += 40) { c.run(c.tick + 40); for (let a = 0; a < c.n; a++) seen.add(c.st[a]); } for (const [k, v] of Object.entries(S)) assert.ok(seen.has(v), k); });
test("snapshots are refused off the sync tick", () => { const c = grown(1, SYNC_TICKS * 3 + 1); assert.throws(() => c.snapshot()); });
