import test from "node:test";
import assert from "node:assert/strict";
import { Colony, hash, JOBS, MAX_AGENTS, S, trimAnts } from "../lib/sim/engine.ts";
import { RID } from "../lib/sim/world.ts";
import { demoEvents } from "../lib/demo.ts";

test("trim keeps the oldest 100 workers, mine progress and pending events", () => {
  const c = new Colony(17);
  c.schedule([{ tick: 8, type: "spawn", n: 150 }, { tick: 9000, type: "spawn", n: 1 }]);
  c.run(8000);
  assert.ok(c.opened > 0 && c.done.some(Boolean));
  c.spawn(MAX_AGENTS);
  const s = c.snapshot(), original = structuredClone(s);
  const trimmed = trimAnts(s, 100);
  assert.deepEqual(s, original);
  assert.equal(trimmed.n + trimmed.reserve, 100);
  assert.equal(trimmed.n, 100);
  const restored = Colony.restore(trimmed);
  assert.equal(restored.stage, c.stage);
  for (const key of ["tick", "seed", "hp", "left", "done", "tier", "expand", "opened", "prod",
    "station", "train", "seam", "wait", "dig", "build", "got", "prog", "log", "events"] as const) {
    assert.deepEqual(trimmed[key], s[key], key);
  }
  for (const key of ["node", "st", "tm", "tgt", "load", "dir", "born", "dug", "mined", "hauled"] as const) {
    assert.deepEqual(restored[key].slice(0, 100), c[key].slice(0, 100), key);
  }
  assert.deepEqual(restored.snapshot(), trimmed);
  restored.run(16000);
  assert.equal(restored.n, 101);
  assert.ok([...restored.sent, ...restored.stock].every(n => n >= 0));
});

test("release reservations, return deliveries, bank ore and spoil, and recount operators", () => {
  const c = new Colony();
  c.build = JOBS.findIndex(j => j.id === "build:workshop");
  c.st.set([S.OPERATE, S.FETCH, S.DELIVER, S.ORE, S.DIRT, S.OPERATE, S.DELIVER, S.FETCH]);
  c.tgt.set([RID.refinery, RID.workshop, RID.workshop, RID.iron1, 0, RID.refinery, RID.mess, RID.workshop]);
  c.tm.set([10, 1, 0, 0, 0, 10, 0, 4]);
  c.load.set([0, 0, 3, 4, 1, 0, 2, 0]);
  c.crew = { [RID.refinery]: 2 };
  c.sent = [1, 1, 0, 0, 0, 0];
  c.prodNow = 7;
  const s = c.snapshot();
  const t = trimAnts(s, 1);
  assert.deepEqual(t.sent, [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(t.stock, [25, 1, 1, 0, 0, 0]);
  assert.deepEqual(t.total, [1, 0, 1, 0, 0, 0]);
  assert.equal(t.prodNow, 9);
  assert.equal(t.spoil, 1);
  assert.deepEqual(t.crew, { [RID.refinery]: 1 });
  assert.deepEqual(Colony.restore(t).snapshot(), t);
});

test("trim uses reserve first, never adds workers and rejects invalid counts", () => {
  const c = new Colony();
  c.spawn(MAX_AGENTS);
  const s = c.snapshot();
  assert.deepEqual(trimAnts(s, s.n + 2), { ...s, reserve: 2 });
  for (const keep of [s.n + s.reserve, s.n + s.reserve + 1]) {
    const copy = trimAnts(s, keep);
    assert.deepEqual(copy, s);
    assert.notEqual(copy.ants, s.ants);
    assert.notEqual(copy.stock, s.stock);
  }
  for (const keep of [-1, 1.5, NaN]) assert.throws(() => trimAnts(s, keep), RangeError);
  const empty = trimAnts(s, 0);
  assert.equal(empty.n + empty.reserve, 0);
  assert.deepEqual(Colony.restore(empty).snapshot(), empty);
  assert.throws(() => trimAnts({ ...s, tick: 1 }, 100), /sync ticks/);
});

test("demo hatches at most six per hour and preserves the original payouts", () => {
  const hour = 14400, day = 24 * hour;
  const events = demoEvents(0, day);
  assert.deepEqual(Array.from({ length: 24 }, (_, i) => demoEvents(i * hour, (i + 1) * hour)).flat(), events);
  const workers = events.flatMap(e => e.type === "spawn" ? Array(e.n).fill(e.tick) : []);
  assert.ok(workers.length >= 2 * 24 && workers.length <= 4 * 24);
  for (let i = 6; i < workers.length; i++) assert.ok(workers[i] - workers[i - 6] >= hour);
  const payouts = [];
  for (let b = 6; b * 240 < day; b += 14) {
    const h = hash(b, 11);
    payouts.push({ tick: b * 240 + 80, type: "payout", lamports: 180_000_000 + (h >>> 5) % 900_000_000,
      recipients: 40 + (h >>> 9) % 260, sig: "demo" });
  }
  assert.deepEqual(events.filter(e => e.type === "payout"), payouts);
});
