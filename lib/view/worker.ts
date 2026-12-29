/// <reference lib="webworker" />
/** Runs the shared colony off the main thread, in step with the server's clock. */
import { Colony, JOBS, RES, TICK_MS, type Ev, type Snapshot } from "../sim/engine.ts";
import { N, REGIONS } from "../sim/world.ts";
let c: Colony | null = null,
  genesis = 0,
  skew = 0,
  seen = new Set<string>(),
  sentOpen = -1,
  sentAt = 0;
const LAG = 3;
import { demoEvents } from "../demo.ts";
let demoUntil = 0;
const key = (e: Ev) => JSON.stringify(e);
let speed = 1,
  offset = 0,
  changed = 0,
  demo = false;
const clock = () => Date.now() + offset + (Date.now() - changed) * (speed - 1);
const target = () => Math.floor((clock() + skew - genesis) / TICK_MS) - LAG;
onmessage = (m: MessageEvent) => {
  const d = m.data;
  if (d.type === "speed") {
    offset = clock() - Date.now();
    changed = Date.now();
    speed = d.speed;
    if (speed === 1 && !demo) offset = 0;
  }
  if (d.type === "load") {
    demo = d.demo;
    offset = 0;
    changed = Date.now();
    last = -1;
    c = Colony.restore(d.snapshot as Snapshot);
    c.events = [];
    genesis = d.genesis;
    skew = d.now - Date.now();
    seen = new Set();
    demoUntil = 0;
    add(d.events);
    sentOpen = -1;
    sentAt = 0;
    loop();
  }
  if (d.type === "events" && !demo) add(d.events);
};
function add(l: Ev[]) {
  if (!c) return;
  const n = l.filter((e) => e.tick >= c!.tick && !seen.has(key(e)));
  n.forEach((e) => seen.add(key(e)));
  if (n.length) c.schedule(n);
}
function loop() {
  if (!c) return;
  const t = target();
  if (demo && t >= demoUntil) {
    demoUntil = Math.max(c.tick, t) + 720;
    add(demoEvents(c.tick, demoUntil));
  }
  if (t - c.tick > 6) {
    const end = performance.now() + 24;
    while (c.tick < t && performance.now() < end) c.step();
    if (t - c.tick > 6) postMessage({ type: "catchup", left: t - c.tick });
  } else
    while (c.tick < t) {
      c.step();
    }
  if (c.tick !== last) {
    last = c.tick;
    frame();
  }
}
let last = -1;
setInterval(loop, 40);
function frame() {
  const k = c!,
    n = k.n;
  const node = k.node.slice(0, n),
    st = k.st.slice(0, n),
    dir = k.dir.slice(0, n),
    load = k.load.slice(0, n),
    tgt = k.tgt.slice(0, n);
  const msg: Record<string, unknown> = {
    type: "frame",
    tick: k.tick,
    at: genesis + (k.tick + LAG) * TICK_MS - skew,
    n,
    node,
    st,
    dir,
    load,
    tgt,
  };
  const tr: Transferable[] = [node.buffer, st.buffer, dir.buffer, load.buffer, tgt.buffer];
  if (k.opened !== sentOpen || k.tick % 40 === 0) {
    sentOpen = k.opened;
    const open = new Uint8Array(N);
    for (let i = 0; i < N; i++) open[i] = k.hp[i] ? 0 : 1;
    msg.open = open;
    tr.push(open.buffer);
  }
  if (k.tick - sentAt >= 4 || !sentAt) {
    sentAt = k.tick;
    msg.info = info(k);
  }
  postMessage(msg, tr);
}
const jobView = (j: (typeof JOBS)[0] | null, share: number) =>
  j && { id: j.id, type: j.type, room: REGIONS[j.r].id, share };
function info(k: Colony) {
  const b = k.buildJob,
    d = k.digJob;
  const per = k.prod.slice(-5);
  return {
    tick: k.tick,
    ants: k.n,
    reserve: k.reserve,
    stage: k.stage,
    progress: k.stageProgress,
    stock: k.stock.slice(),
    total: k.total.reduce((a, q) => a + q, 0),
    byRes: Object.fromEntries(RES.map((r, i) => [r, k.total[i]])),
    rate: per.length ? Math.round(per.reduce((a, q) => a + q, 0) / per.length) : 0,
    dig: jobView(d, d ? k.digShare(d) : 0),
    build: jobView(b, b ? k.buildShare(b) : 0),
    vote: k.vote,
    log: k.log.slice(-24).reverse(),
    built: REGIONS.map((r) => k.isBuilt(r.id)),
    open: REGIONS.map((_, i) => k.isOpen(i)),
    tier: [...k.tier],
    seam: k.seam.slice(),
    train: k.train.map((t) => ({
      d: t.d,
      load: t.load.indexOf(Math.max(...t.load)) + (t.load.some((q) => q > 0) ? 1 : 0),
    })),
    payout: k.payout,
    rail: [1, 2, 3, 4, 5, 6].map((l) => k.railTo(l)),
    life: {
      dug: k.dug.slice(0, k.n),
      mined: k.mined.slice(0, k.n),
      hauled: k.hauled.slice(0, k.n),
      born: k.born.slice(0, k.n),
    },
  };
}
export type Info = ReturnType<typeof info>;
