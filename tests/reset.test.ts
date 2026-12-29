import test from "node:test";
import assert from "node:assert/strict";
import { Colony, MAX_AGENTS, resetMine, S } from "../lib/sim/engine.ts";
import { FLOOR, RID } from "../lib/sim/world.ts";

test("reset keeps workers and time, then resumes excavation from the entrance", () => {
  const colony = new Colony(17);
  colony.schedule([
    { tick: 8, type: "spawn", n: 150 },
    { tick: 100, type: "payout", lamports: 5, recipients: 2, sig: "test" },
    { tick: 9000, type: "spawn", n: 1 },
  ]);
  colony.run(8000);
  assert.ok(colony.opened > 0 && colony.done.some(Boolean));
  colony.spawn(MAX_AGENTS);
  const s = colony.snapshot();
  const original = structuredClone(s);
  const reset = resetMine(s);
  assert.deepEqual(s, original);
  assert.deepEqual(resetMine(s), reset);
  const c = Colony.restore(reset);
  assert.equal(c.stage, 1);
  assert.equal(c.expand, 0);
  assert.equal(c.tick, s.tick);
  assert.equal(c.n, s.n);
  assert.equal(c.reserve, s.reserve);
  assert.deepEqual(c.payout, s.payout);
  assert.deepEqual(c.events, []);
  assert.ok(c.done.every((d) => d === 0));
  const fresh = new Colony(s.seed).snapshot();
  assert.deepEqual(reset, { ...fresh, tick: s.tick, n: s.n, reserve: s.reserve, payout: s.payout, ants: reset.ants });
  for (const key of ["born", "dir", "dug", "mined", "hauled"]) assert.equal(reset.ants[key], s.ants[key]);
  const floor = new Set([...FLOOR[RID.queen], ...FLOOR[RID.depot], ...FLOOR[RID.spine1]]);
  for (let i = 0; i < c.n; i++) {
    assert.ok(floor.has(c.node[i]));
    assert.equal(c.hp[c.node[i]], 0);
    assert.deepEqual([c.st[i], c.load[i], c.tgt[i], c.tm[i]], [S.IDLE, 0, 0, 0]);
  }
  assert.equal(new Set(c.node.subarray(0, c.n)).size, floor.size);
  c.run(s.tick + 400);
  assert.ok(c.opened > 0 || c.dig >= 0);
});
