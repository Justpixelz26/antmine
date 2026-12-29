/**
 * The Antmine colony. Deterministic: the same snapshot, events and tick count always give the same colony,
 * so the server and every visitor's browser run this exact file and agree with each other.
 * Everything here is virtual. No value in this file is money.
 */
import { CELLS, COST, FACES, FLOOR, HEAP, N, NB, R, REGIONS, RID, STOPS, SURFACE, Y } from "./world.ts";

export const TICK_MS = 250;
export const SYNC_TICKS = 8; // snapshots are only taken on multiples of this
export const MAX_AGENTS = 4000; // workers simulated one by one; any beyond this wait in the brood reserve
export const FOUNDERS = 12;
export const RES = ["stone", "copper", "iron", "cobalt", "crystal", "alloy"] as const;
export const STAGES = ["The Burrow", "The Excavation", "The Shaft", "The Refinery", "The Deep Mine", "The Megamine"];
export const S = { IDLE: 0, TO_DIG: 1, DIG: 2, DIRT: 3, TO_MINE: 4, MINE: 5, ORE: 6, FETCH: 7, DELIVER: 8, BUILD: 9, TO_POST: 10, OPERATE: 11, TO_QUEEN: 12, TEND: 13 } as const;
const DIRT = 1; // load codes: 0 none, 1 spoil, 2..7 resources
export type Ev = { tick: number; type: "spawn"; n: number } | { tick: number; type: "payout"; lamports: number; recipients: number; sig: string };
export type Log = { t: number; k: string; a?: string | number; b?: number; c?: number; d?: string };
export type Job = { id: string; type: "dig" | "build" | "upgrade"; r: number; stage: number; needs: string[]; cost: number[]; work: number };

const HARD = [0, 30, 54, 96, 150, 205, 250]; // work per cell, by level
const mul = [0, 1, 5, 12, 28, 60, 110];
const c = (l: number, ...v: number[]) => [0, 1, 2, 3, 4, 5].map((i) => Math.round((v[i] || 0) * mul[l]));
export const JOBS: Job[] = [];
const add = (id: string, type: Job["type"], rid: string, stage: number, needs: string[], cost: number[] = [], work = 0) => JOBS.push({ id, type, r: RID[rid], stage, needs, cost: [0, 1, 2, 3, 4, 5].map((i) => cost[i] || 0), work });
for (const r of REGIONS) {
  const l = r.level;
  if (r.kind === "spine") { if (l > 1) add(`dig:${r.id}`, "dig", r.id, l - 1, [`gate:${l - 1}`]); continue; }
  const parent = r.parent ?? `spine${l}`;
  if (r.id !== "queen" && r.id !== "depot") add(`dig:${r.id}`, "dig", r.id, l, [`dig:${parent}`]);
}
const B = (rid: string, stage: number, cost: number[], work: number, extra: string[] = []) => add(`build:${rid}`, "build", rid, stage, [`dig:${rid}`, ...extra], cost, stage > 2 ? work * 2 : work);
B("depot", 1, [16], 500); B("stone1", 1, [18], 450); B("stone2", 1, [18], 450);
B("workshop", 2, c(2, 14, 12), 2600); B("mess", 2, c(2, 14, 8), 2000);
B("spine1", 3, c(3, 6, 4, 14), 5200, ["dig:spine3"]); B("spine2", 3, c(3, 6, 4, 14), 5200, ["build:spine1"]); B("spine3", 3, c(3, 6, 4, 14), 5200, ["build:spine2"]);
B("railyard", 3, c(3, 10, 8, 18), 8000, ["build:spine3"]);
for (const v of ["copper1", "copper2"]) B(v, 3, c(3, 3, 2, 7), 2600, ["build:spine2"]);
for (const v of ["copper3", "copper4"]) B(v, 2, c(2, 7, 5), 1500);
for (const v of ["iron1", "iron2", "iron3", "iron4"]) B(v, 3, c(3, 3, 2, 7), 2800, ["build:spine3"]);
B("spine4", 4, c(4, 6, 4, 14), 9000, ["build:railyard"]); B("refinery", 4, c(4, 24, 22, 26), 24000, ["build:spine4"]); B("silo", 4, c(4, 14, 8, 14), 12000);
for (const v of ["cobalt1", "cobalt2", "cobalt3"]) B(v, 4, c(4, 3, 3, 6), 5000, ["build:spine4"]);
B("spine5", 5, c(5, 6, 4, 10, 2, 0, 3), 14000, ["build:refinery"]); for (const v of ["drill1", "drill2"]) B(v, 5, c(5, 10, 10, 18, 10, 0, 10), 36000, ["build:spine5"]);
B("pump", 5, c(5, 8, 12, 8, 4, 0, 4), 18000); B("crystal3", 5, c(5, 2, 2, 5, 2, 0, 1), 8000, ["build:spine5"]);
B("spine6", 6, c(6, 5, 3, 9, 3, 1, 4), 24000, ["build:pump"]); B("power", 6, c(6, 8, 14, 12, 8, 6, 8), 52000); B("mega", 6, c(6, 16, 16, 28, 18, 14, 22), 120000, ["build:spine6", "build:power"]);
for (const v of ["crystal1", "crystal2", "crystal4"]) B(v, 6, c(6, 2, 2, 4, 2, 1, 1), 14000, ["build:spine6"]);
/** What each level must finish before the colony may sink the shaft further. */
const GATE: Record<number, string[]> = { 1: ["build:depot", "build:stone1", "dig:stone2"], 2: ["build:workshop", "dig:copper1", "dig:copper2", "build:mess"], 3: ["build:railyard", "dig:iron1", "dig:iron2"], 4: ["build:refinery", "build:silo", "dig:cobalt1"], 5: ["build:drill1", "build:drill2", "build:pump"] };
const JID = new Map(JOBS.map((j, i) => [j.id, i]));
const VEINS = REGIONS.map((r, i) => ({ r: i, res: r.kind === "vein" ? ["stone", "copper", "iron", "cobalt", "crystal"].findIndex((q) => r.id.startsWith(q)) : -1 })).filter((v) => v.res >= 0);
const MACHINES = [{ r: RID.refinery, res: 5, posts: 14 }, { r: RID.drill1, res: 4, posts: 10 }, { r: RID.drill2, res: 3, posts: 10 }, { r: RID.mega, res: 4, posts: 30 }];

export const hash = (a: number, b: number) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 13; return h >>> 0; };
const FAR = 65535;

const entranceRooms = ["spine1", "queen", "depot"];

export class Colony {
  seed: number; tick = 0; n = 0; reserve = 0;
  node = new Uint16Array(MAX_AGENTS); st = new Uint8Array(MAX_AGENTS); tm = new Uint8Array(MAX_AGENTS); tgt = new Uint8Array(MAX_AGENTS);
  load = new Uint8Array(MAX_AGENTS); dir = new Uint8Array(MAX_AGENTS); born = new Uint32Array(MAX_AGENTS); dug = new Uint16Array(MAX_AGENTS); mined = new Uint16Array(MAX_AGENTS); hauled = new Uint16Array(MAX_AGENTS);
  /** Work left on each cell. 0 means open. */
  hp = new Uint8Array(N); left: number[] = REGIONS.map((_, r) => CELLS[r].length);
  done = new Uint8Array(JOBS.length); tier = new Uint8Array(REGIONS.length);
  stock = [0, 0, 0, 0, 0, 0]; total = [0, 0, 0, 0, 0, 0]; spoil = 0; opened = 0;
  seam: number[] = REGIONS.map(() => 0); // loads left in the current seam
  wait: number[] = REGIONS.map(() => 0);
  station: number[][] = STOPS.map(() => [0, 0, 0, 0, 0, 0]);
  train: { d: number; load: number[] }[] = STOPS.map(() => ({ d: 0, load: [0, 0, 0, 0, 0, 0] }));
  dig = -1; build = -1; got = [0, 0, 0, 0, 0, 0]; sent = [0, 0, 0, 0, 0, 0]; prog = 0; expand = 0;
  vote: { win: string; by: number; of: number; next: string; t: number } | null = null;
  payout: { t: number; lamports: number; recipients: number; sig: string } | null = null;
  prod: number[] = []; prodNow = 0; // loads delivered, per minute
  log: Log[] = []; events: Ev[] = [];
  private f = new Map<string, Uint16Array>(); private occ = new Uint16Array(N); private cnt = new Map<number, number>(); private front: number[] = [];

  constructor(seed = 1) {
    this.seed = seed;
    for (let i = 0; i < N; i++) this.hp[i] = R[i] < 0 ? 0 : HARD[REGIONS[R[i]].level];
    const open = (id: string) => { const r = RID[id]; for (const i of CELLS[r]) this.hp[i] = 0; this.left[r] = 0; };
    entranceRooms.forEach(open);
    for (const v of VEINS) this.seam[v.r] = this.rich(v.r);
    this.stock[0] = 24; this.spawn(FOUNDERS); this.say("found", FOUNDERS);
  }
  // ---- helpers
  private rich(r: number) { return 260 * mul[REGIONS[r].level] * (1 + this.tier[r]) + (hash(this.seed + r, this.tick) % (180 * mul[REGIONS[r].level])); }
  private say(k: string, a?: string | number, b?: number, cc?: number, d?: string) { this.log.push({ t: this.tick, k, a, b, c: cc, d }); if (this.log.length > 40) this.log.shift(); }
  has(id: string): boolean {
    if (id.startsWith("gate:")) return GATE[+id.slice(5)].every((q) => this.has(q));
    const j = JID.get(id); if (j === undefined) return true; return !!this.done[j];
  }
  isOpen(r: number) { return this.left[r] === 0; }
  isBuilt(rid: string) { return rid === "queen" || (JID.has(`build:${rid}`) && this.has(`build:${rid}`)); }
  get stage() { let s = 1; while (s < 6 && this.left[RID[`spine${s + 1}`]] === 0) s++; return s; }
  /** Share of this stage's work that is finished, 0..1. */
  get stageProgress() {
    const s = this.stage; let a = 0, b = 0;
    JOBS.forEach((j, i) => { if (j.stage !== s) return; const w = j.type === "dig" ? CELLS[j.r].length * HARD[REGIONS[j.r].level] / 6 : j.work + j.cost.reduce((p, q) => p + q, 0) * 60; b += w; if (this.done[i]) a += w; else if (i === this.dig) a += w * (1 - this.left[j.r] / CELLS[j.r].length); else if (i === this.build) a += w * this.buildShare(j); });
    return b ? a / b : 1;
  }
  buildShare(j: Job) { const cs = this.costOf(j); const m = cs.reduce((p, q) => p + q, 0) || 1; const g = this.got.reduce((p, q) => p + q, 0); return 0.5 * g / m + 0.5 * Math.min(1, this.prog / this.workOf(j)); }
  digShare(j: Job) { return 1 - this.left[j.r] / CELLS[j.r].length; }
  costOf(j: Job) { return j.type === "upgrade" ? j.cost.map((q) => q * (1 + this.expand)) : j.cost; }
  workOf(j: Job) { return j.type === "upgrade" ? j.work * (1 + this.expand) : j.work; }
  railTo(l: number) { for (let q = 1; q <= l; q++) if (!this.has(`build:spine${q}`)) return false; return true; }
  spawn(n: number) {
    const q = FLOOR[RID.queen];
    for (let k = 0; k < n; k++) {
      if (this.n >= MAX_AGENTS) { this.reserve += n - k; break; }
      const a = this.n++; const i = q[hash(this.seed + a, this.tick) % q.length];
      this.node[a] = i; this.occ[i]++; this.st[a] = S.IDLE; this.tm[a] = 0; this.load[a] = 0; this.born[a] = this.tick; this.dir[a] = hash(a, 5) & 7; this.dug[a] = this.mined[a] = this.hauled[a] = 0;
    }
  }
  // ---- distance fields: ants walk downhill on these instead of searching for a path one by one
  private flood(goals: number[]) {
    // Four rolling buckets, because a step costs 1 to 3. Distances are always exact.
    const d = new Uint16Array(N).fill(FAR), q: number[][] = [[], [], [], []]; let left = 0;
    for (const g of goals) if (!this.hp[g] && d[g]) { d[g] = 0; q[0].push(g); left++; }
    for (let v = 0; left > 0; v++) { const b = q[v & 3]; for (let h = 0; h < b.length; h++) { left--; const i = b[h]; if (d[i] !== v) continue; const w = v + COST[i]; for (let k = i * 8; k < i * 8 + 8; k++) { const j = NB[k]; if (j >= 0 && d[j] > w && !this.hp[j]) { d[j] = w; q[w & 3].push(j); left++; } } } b.length = 0; }
    return d;
  }
  private goals(key: string): number[] {
    const [k, a] = key.split(":"); const r = +a;
    if (k === "vein") return FACES[r]; if (k === "site" || k === "post") return FLOOR[r].length > 40 ? FLOOR[r].filter((_, i) => i % 3 === 0) : FLOOR[r];
    if (k === "rest") return ["depot", "queen", "mess", "workshop", "railyard", "silo", "pump"].flatMap((q) => FLOOR[RID[q]]); if (k === "queen") return FLOOR[RID.queen]; if (k === "depot") return FLOOR[RID.depot];
    const stops = STOPS.filter((_, l) => l > 0 && this.railTo(l + 1));
    if (k === "drop") return [...FLOOR[RID.depot], ...stops]; // depot, or the closest rail stop
    return [...HEAP, ...stops]; // heap
  }
  field(key: string) { let d = this.f.get(key); if (!d) this.f.set(key, (d = this.flood(this.goals(key)))); return d; }
  private openCell(i: number) {
    this.hp[i] = 0; this.opened++; const r = R[i];
    for (const [key, d] of this.f) {
      if (key === "front") continue;
      // Exact shortest distances again after a cell opens, so a restored snapshot rebuilds identical fields.
      let v = FAR; if (this.goalHas(key, i)) v = 0; for (let k = i * 8; k < i * 8 + 8; k++) { const j = NB[k]; if (j >= 0 && !this.hp[j] && d[j] + COST[j] < v) v = d[j] + COST[j]; }
      d[i] = v; const q = [i]; for (let h = 0; h < q.length; h++) { const a = q[h], w = d[a] + COST[a]; if (w >= FAR) continue; for (let k = a * 8; k < a * 8 + 8; k++) { const j = NB[k]; if (j >= 0 && !this.hp[j] && d[j] > w) { d[j] = w; q.push(j); } } }
    }
    if (--this.left[r] === 0) this.finishDig();
  }
  private gs = new Map<string, Set<number>>();
  private goalHas(key: string, i: number) { let s = this.gs.get(key); if (!s) this.gs.set(key, (s = new Set(this.goals(key)))); return s.has(i); }
  private resetFields() { this.f.clear(); this.gs.clear(); }
  private refront() {
    this.front = []; if (this.dig < 0) return;
    const r = JOBS[this.dig].r, g: number[] = [];
    for (const i of CELLS[r]) if (this.hp[i]) { let t = false; for (let k = i * 8; k < i * 8 + 8; k++) { const j = NB[k]; if (j >= 0 && !this.hp[j]) { g.push(j); t = true; } } if (t) this.front.push(i); }
    this.f.set("front", this.flood(g));
  }
  // ---- colony decisions
  private candidates(kind: "dig" | "build"): Job[] {
    const s = this.stage;
    const l = JOBS.filter((j, i) => (kind === "dig" ? j.type === "dig" : j.type !== "dig") && !this.done[i] && j.stage <= s && j.needs.every((q) => this.has(q)));
    return l;
  }
  private poll(kind: "dig" | "build") {
    const cs = this.candidates(kind);
    if (!cs.length) { if (kind === "build" && this.stage === 6 && this.candidates("dig").length === 0 && this.dig < 0) this.startExpansion(); return; }
    const need = this.wanted();
    // Every ant weighs what the colony needs against its own experience, then votes once.
    const base = cs.map((j) => {
      let u = 400 - j.stage * 10 + (j.id === "dig:spine2" || j.needs.some((q) => q.startsWith("gate")) ? 260 : 0);
      if (j.type === "dig") { const v = VEINS.find((q) => q.r === j.r); if (v) u += Math.min(300, need[v.res]); u += Math.max(0, 120 - (CELLS[j.r].length >> 3)); }
      else { const short = j.cost.reduce((p, q, i) => p + Math.max(0, q - this.stock[i]), 0); u += Math.max(0, 220 - short); if (GATE[j.stage]?.includes(j.id)) u += 180; }
      return u;
    });
    const tally = cs.map(() => 0);
    for (let a = 0; a < this.n; a++) {
      let b = 0, bs = -1;
      for (let k = 0; k < cs.length; k++) { const own = hash(a * 31 + this.seed, JID.get(cs[k].id)! + this.tick) % 330; const skill = cs[k].type === "dig" ? Math.min(60, this.dug[a]) : Math.min(60, this.hauled[a]); const v = base[k] + own + skill; if (v > bs) { bs = v; b = k; } }
      tally[b]++;
    }
    const o = tally.map((_, k) => k).sort((p, q) => tally[q] - tally[p] || p - q); const w = cs[o[0]];
    this.vote = { win: w.id, by: tally[o[0]], of: this.n, next: o.length > 1 ? cs[o[1]].id : "", t: this.tick };
    if (cs.length > 1) this.say("vote", w.id, tally[o[0]], this.n); else this.say("plan", w.id);
    if (kind === "dig") { this.dig = JID.get(w.id)!; this.refront(); } else { this.build = JID.get(w.id)!; this.got = [0, 0, 0, 0, 0, 0]; this.sent = [0, 0, 0, 0, 0, 0]; this.prog = 0; }
  }
  private startExpansion() {
    const rs = REGIONS.map((_, i) => i).filter((i) => REGIONS[i].kind !== "spine" && REGIONS[i].id !== "queen"); const tally = new Map<number, number>();
    for (let a = 0; a < this.n; a++) { let b = 0, bs = -1; for (let k = 0; k < 4; k++) { const r = rs[hash(a + k * 977, this.tick) % rs.length]; const v = 400 - this.tier[r] * 60 + hash(a, r) % 200; if (v > bs) { bs = v; b = r; } } tally.set(b, (tally.get(b) || 0) + 1); }
    const [r, v] = [...tally].sort((p, q) => q[1] - p[1] || p[0] - q[0])[0];
    this.up = { id: `upgrade:${REGIONS[r].id}`, type: "upgrade", r, stage: 6, needs: [], cost: c(6, 6, 6, 10, 6, 5, 8), work: 60000 };
    this.vote = { win: this.up.id, by: v, of: this.n, next: "", t: this.tick }; this.say("vote", this.up.id, v, this.n); this.build = JOBS.length; this.got = [0, 0, 0, 0, 0, 0]; this.sent = [0, 0, 0, 0, 0, 0]; this.prog = 0;
  }
  up: Job | null = null;
  get buildJob(): Job | null { return this.build < 0 ? null : this.build === JOBS.length ? this.up : JOBS[this.build]; }
  get digJob(): Job | null { return this.dig < 0 ? null : JOBS[this.dig]; }
  private finishDig() {
    const j = JOBS[this.dig]; this.done[this.dig] = 1; this.dig = -1; this.front = []; this.f.delete("front"); const r = REGIONS[j.r];
    if (r.kind === "spine") this.say("stage", r.level); else if (r.kind === "vein") this.say("strike", r.id); else this.say("dug", r.id);
  }
  private finishBuild() {
    const j = this.buildJob!; if (j.type === "upgrade") { this.tier[j.r]++; this.expand++; this.up = null; this.say("upgraded", REGIONS[j.r].id, this.tier[j.r]); } else { this.done[this.build] = 1; this.say("built", REGIONS[j.r].id); }
    this.build = -1; if (REGIONS[j.r].kind === "spine") this.resetFields();
  }
  /** How badly each resource is wanted for the work the colony can see ahead. */
  private wanted() {
    const w = [30, 20, 20, 15, 12, 12]; const s = this.stage;
    JOBS.forEach((j, i) => { if (j.type === "build" && !this.done[i] && j.stage <= s) j.cost.forEach((q, k) => (w[k] += i === this.build ? (q - this.got[k]) * 2 : q)); });
    if (this.up && this.build === JOBS.length) this.costOf(this.up).forEach((q, k) => (w[k] += (q - this.got[k]) * 2));
    if (s >= 4) { w[1] += w[5]; w[2] += w[5]; }
    return w.map((q, k) => Math.max(4, Math.min(1000, q - this.stock[k])));
  }
  private jobs: { key: number; q: number; w: number; field: string; st: number; r: number }[] = [];
  private replan() {
    const o: typeof this.jobs = [], n = this.n; const push = (st: number, r: number, q: number, w: number, field: string) => { if (q > 0) o.push({ key: st * 64 + r, q, w, field, st, r }); };
    if (this.dig >= 0) push(S.TO_DIG, JOBS[this.dig].r, Math.min(this.front.length * 3 + 2, Math.ceil(n * 0.45)), 900, "front");
    const b = this.buildJob;
    if (b) {
      const cs = this.costOf(b); let open = 0; cs.forEach((q, k) => { open += Math.min(Math.max(0, q - this.sent[k]), this.stock[k]); });
      push(S.FETCH, b.r, Math.min(open, Math.ceil(n * 0.4)), 1000, "depot");
      const ready = this.got.reduce((p, q) => p + q, 0), tot = cs.reduce((p, q) => p + q, 0) || 1;
      // Builders only gather when the delivered materials give them something to do; otherwise they would crowd out the carriers.
      const todo = Math.floor(this.workOf(b) * ready / tot) - this.prog; if (ready >= tot || todo > 60) push(S.BUILD, b.r, Math.min(FLOOR[b.r].length, Math.ceil(n * 0.3)), 950, `site:${b.r}`);
    }
    const w = this.wanted(); let sum = 0; const vs = VEINS.filter((v) => this.isOpen(v.r) && this.seam[v.r] > 0); for (const v of vs) sum += w[v.res];
    for (const v of vs) push(S.TO_MINE, v.r, Math.max(2, Math.ceil(n * 0.9 * w[v.res] / sum)), 500 + Math.min(200, w[v.res]), `vein:${v.r}`);
    for (const m of MACHINES) if (this.isBuilt(REGIONS[m.r].id)) push(S.TO_POST, m.r, w[m.res] > 4 || this.stock[m.res] < 40000 ? Math.min(m.posts, Math.ceil(n * 0.05)) : 0, 1100, `post:${m.r}`);
    push(S.TO_QUEEN, RID.queen, Math.max(1, Math.ceil(n * 0.03)), 700, "queen"); this.jobs = o;
  }
  private inc(k: number, v: number) { this.cnt.set(k, (this.cnt.get(k) || 0) + v); }
  /** Which job an ant is counted under while it works a whole trip. */
  private jobKey(a: number) {
    const s = this.st[a], r = this.tgt[a];
    if (s === S.TO_DIG || s === S.DIG || s === S.DIRT) return S.TO_DIG * 64 + r; if (s === S.TO_MINE || s === S.MINE || s === S.ORE) return S.TO_MINE * 64 + r;
    if (s === S.FETCH || s === S.DELIVER) return S.FETCH * 64 + r; if (s === S.BUILD) return S.BUILD * 64 + r; if (s === S.TO_POST || s === S.OPERATE) return S.TO_POST * 64 + r; if (s === S.TO_QUEEN || s === S.TEND) return S.TO_QUEEN * 64 + r; return -1;
  }
  private set(a: number, st: number, r: number) { const o = this.jobKey(a); if (o >= 0) this.inc(o, -1); this.st[a] = st; this.tgt[a] = r; const k = this.jobKey(a); if (k >= 0) this.inc(k, 1); }
  private choose(a: number) {
    const i = this.node[a]; let b: (typeof this.jobs)[0] | null = null, bs = 0;
    for (const j of this.jobs) {
      const have = this.cnt.get(j.key) || 0; if (have >= j.q) continue; const d = this.field(j.field)[i]; if (d === FAR) continue;
      const v = Math.floor((j.w * (100 + Math.floor(100 * (j.q - have) / j.q)) * 64) / (64 + d)) + hash(a, j.key + this.tick) % 9000; if (v > bs) { bs = v; b = j; }
    }
    if (!b || !bs) { this.wander(a); return; }
    this.set(a, b.st, b.r);
  }
  private wander(a: number) { if (REGIONS[Math.max(0, R[this.node[a]])].kind === "spine" || this.occ[this.node[a]] > 2) { this.walk(a, this.field("rest")); return; } if (hash(a, this.tick) % 3) return; const d = hash(a, this.tick >> 3) & 7, j = NB[this.node[a] * 8 + d]; if (j >= 0 && !this.hp[j] && this.occ[j] < 2) this.move(a, j, d); }
  private move(a: number, j: number, d: number) { this.occ[this.node[a]]--; this.occ[j]++; this.node[a] = j; this.dir[a] = d; }
  /** One step downhill, preferring quieter cells so traffic spreads over the tunnel. */
  private walk(a: number, f: Uint16Array): boolean {
    const i = this.node[a], here = f[i]; if (here === 0) return true; if (here === FAR) { this.drop(a); return false; }
    let b = -1, bs = 1e9, bd = 0; const h = hash(a, this.tick);
    for (let d = 0; d < 8; d++) {
      const j = NB[i * 8 + d]; if (j < 0 || this.hp[j]) continue; const v = f[j]; if (v > here) continue;
      const s = (v < here ? Math.max(0, v - here + 3) * 5 : 24) + this.occ[j] * 5 + ((h >>> (d * 3)) & 7) + (d === this.dir[a] ? 0 : 2); if (s < bs) { bs = s; b = j; bd = d; }
    }
    if (b >= 0) this.move(a, b, bd); return false;
  }
  /** Standing workers shuffle apart so a crew fills the room instead of one square. */
  private spread(a: number, t: number) {
    const i = this.node[a]; if (this.occ[i] < 2 || (t + a) % 3) return; const h = hash(a, t) & 7; let b = -1, bo = this.occ[i] - 1, bd = 0;
    for (let k = 0; k < 8; k++) { const d = (h + k) & 7, j = NB[i * 8 + d]; if (j >= 0 && !this.hp[j] && R[j] === R[i] && COST[j] <= COST[i] && this.occ[j] < bo) { bo = this.occ[j]; b = j; bd = d; } } if (b >= 0) this.move(a, b, bd);
  }
  private drop(a: number) { if (this.st[a] === S.FETCH && this.load[a] === 0 && this.tm[a]) this.sent[this.tm[a] - 1]--; if (this.st[a] === S.DELIVER && this.load[a] > 1) { this.sent[this.load[a] - 2]--; this.stock[this.load[a] - 2]++; } this.load[a] = 0; this.tm[a] = 0; this.set(a, S.IDLE, 0); }
  private bank(i: number, k: number) {
    // Delivered to the storehouse, or tipped into the wagon at a rail stop.
    if (this.R(i) === RID.depot) { this.stock[k]++; this.total[k]++; this.prodNow++; return; }
    let l = REGIONS[Math.max(0, this.R(i))].level - 1; if (STOPS[l] !== i) l = STOPS.indexOf(i); if (l > 0) this.station[l][k]++; else { this.stock[k]++; this.total[k]++; this.prodNow++; }
  }
  private R(i: number) { return R[i]; }
  static trip(l: number) { return Math.round((Y[STOPS[l]] - 28) / 1.4); }

  step() {
    const t = this.tick;
    while (this.events.length && this.events[0].tick <= t) {
      const e = this.events.shift()!;
      if (e.type === "spawn") { this.spawn(e.n); this.say("hatch", e.n); } else { this.payout = { t, lamports: e.lamports, recipients: e.recipients, sig: e.sig }; this.say("payout", e.lamports, e.recipients, 0, e.sig); }
    }
    if (t % SYNC_TICKS === 0) {
      if (this.dig < 0) this.poll("dig"); if (this.build < 0) this.poll("build");
      this.refront(); this.replan();
      for (const v of VEINS) if (this.isOpen(v.r) && this.seam[v.r] <= 0) { if (!this.wait[v.r]) { this.wait[v.r] = t + 480; this.say("spent", REGIONS[v.r].id); } else if (t >= this.wait[v.r]) { this.wait[v.r] = 0; this.seam[v.r] = this.rich(v.r); this.say("newseam", REGIONS[v.r].id, this.seam[v.r]); } }
    }
    if (t % 240 === 0 && t) { this.prod.push(this.prodNow); if (this.prod.length > 30) this.prod.shift(); this.prodNow = 0; }
    // Trains: wait at a stop, then carry everything up to the storehouse.
    for (let l = 1; l < STOPS.length; l++) {
      if (!this.railTo(l + 1)) continue; const tr = this.train[l], T = Colony.trip(l);
      if (tr.d && t - tr.d === T) { tr.load.forEach((q, k) => { this.stock[k] += q; this.total[k] += q; this.prodNow += q; }); tr.load = [0, 0, 0, 0, 0, 0]; }
      if (tr.d && t - tr.d >= T * 2) tr.d = 0;
      if (!tr.d && this.station[l].some((q) => q > 0) && (t + l * 37) % 40 === 0) { tr.d = t; tr.load = this.station[l]; this.station[l] = [0, 0, 0, 0, 0, 0]; }
    }
    // Machines only run while ants stand at the controls.
    for (const m of MACHINES) {
      if (!this.isBuilt(REGIONS[m.r].id)) continue; const crew = this.crew[m.r] || 0; if (!crew) continue; const every = Math.max(2, Math.floor((m.r === RID.refinery ? 160 : 120) / crew)) ; if (t % every) continue;
      const l = REGIONS[m.r].level - 1, up = 1 + this.tier[m.r];
      if (m.res === 5) { const k = Math.min(up, Math.floor(this.stock[1] / 2), this.stock[2]); if (k > 0) { this.stock[1] -= 2 * k; this.stock[2] -= k; this.stock[5] += k; this.total[5] += k; this.prodNow += k; } } else this.station[l][m.res] += up;
    }
    this.crew = {};
    for (let a = 0; a < this.n; a++) this.act(a, t);
    this.tick++;
  }
  crew: Record<number, number> = {};
  private act(a: number, t: number) {
    const r = this.tgt[a], i = this.node[a];
    switch (this.st[a]) {
      case S.IDLE: if ((t + a) % 3 === 0) this.choose(a); else this.wander(a); return;
      case S.TO_DIG: if (this.dig < 0 || JOBS[this.dig].r !== r) return this.drop(a); if (this.walk(a, this.field("front"))) this.st[a] = S.DIG; return;
      case S.DIG: {
        if (this.dig < 0 || JOBS[this.dig].r !== r) return this.drop(a);
        const h = hash(a, t >> 4) & 7; let j = -1, d = 0; for (let k = 0; k < 8; k++) { d = (h + k) & 7; const q = NB[i * 8 + d]; if (q >= 0 && this.hp[q] && R[q] === r) { j = q; break; } }
        if (j < 0) { this.st[a] = S.TO_DIG; return; } this.dir[a] = d;
        if (this.hp[j] > 1) { this.hp[j]--; return; } this.dug[a]++; this.openCell(j); if (this.dug[a] % 2 === 0) { this.load[a] = DIRT; this.st[a] = S.DIRT; } return;
      }
      case S.DIRT: if (this.walk(a, this.field("heap"))) { this.load[a] = 0; this.spoil++; this.hauled[a]++; if (this.dig >= 0 && JOBS[this.dig].r === r) this.st[a] = S.TO_DIG; else this.set(a, S.IDLE, 0); } return;
      case S.TO_MINE: if (this.seam[r] <= 0) return this.drop(a); if (this.walk(a, this.field(`vein:${r}`))) { this.st[a] = S.MINE; this.tm[a] = 10 + REGIONS[r].level * 5; this.dir[a] = 6; } return;
      case S.MINE: if (--this.tm[a] > 0) { if (this.occ[i] > 2) this.spread(a, t); return; } if (this.seam[r] <= 0) return this.drop(a); this.seam[r]--; this.mined[a]++; this.load[a] = 2 + VEINS.find((v) => v.r === r)!.res; this.st[a] = S.ORE; return;
      case S.ORE: if (this.walk(a, this.field("drop"))) { this.bank(this.node[a], this.load[a] - 2); this.load[a] = 0; this.hauled[a]++; if (hash(a, t) % 4) this.st[a] = S.TO_MINE; else this.set(a, S.IDLE, 0); } return;
      case S.FETCH: {
        const b = this.buildJob; if (!b || b.r !== r) return this.drop(a);
        if (!this.tm[a]) { const cs = this.costOf(b); let k = -1, m = 0; cs.forEach((q, e) => { const o = Math.min(q - this.sent[e], this.stock[e]); if (o > m) { m = o; k = e; } }); if (k < 0) return this.drop(a); this.sent[k]++; this.tm[a] = k + 1; }
        if (this.walk(a, this.field("depot"))) { const k = this.tm[a] - 1; if (this.stock[k] < 1) return this.drop(a); this.stock[k]--; this.load[a] = 2 + k; this.tm[a] = 0; this.st[a] = S.DELIVER; } return;
      }
      case S.DELIVER: {
        const b = this.buildJob; if (!b || b.r !== r) { this.set(a, S.ORE, r); return; }
        if (this.walk(a, this.field(`site:${r}`))) { this.got[this.load[a] - 2]++; this.load[a] = 0; this.hauled[a]++; this.set(a, S.BUILD, r); this.tm[a] = 40; } return;
      }
      case S.BUILD: {
        const b = this.buildJob; if (!b || b.r !== r) return this.drop(a); if (R[i] !== r || COST[i] > 1) { this.walk(a, this.field(`site:${r}`)); return; } this.spread(a, t);
        const cs = this.costOf(b), tot = cs.reduce((p, q) => p + q, 0) || 1, g = this.got.reduce((p, q) => p + q, 0), W = this.workOf(b);
        if (this.prog >= Math.floor(W * g / tot) && g < tot) return this.drop(a); this.prog++; if (hash(a, t) % 12 === 0) this.dir[a] = hash(a, t + 1) & 7;
        if (g >= tot && this.prog >= W) this.finishBuild(); else if (this.tm[a] && --this.tm[a] === 0) this.drop(a); return;
      }
      case S.TO_POST: if (this.walk(a, this.field(`post:${r}`))) { this.st[a] = S.OPERATE; this.tm[a] = 200; this.dir[a] = 6; } return;
      case S.OPERATE: this.spread(a, t); this.crew[r] = (this.crew[r] || 0) + 1; if (--this.tm[a] <= 0) this.drop(a); return;
      case S.TO_QUEEN: if (this.walk(a, this.field("queen"))) { this.st[a] = S.TEND; this.tm[a] = 120; } return;
      case S.TEND: if (--this.tm[a] <= 0) return this.drop(a); this.spread(a, t); if (hash(a, t) % 10 === 0) this.wander(a); return;
    }
  }
  run(to: number) { while (this.tick < to) this.step(); }

  // ---- persistence
  private static A = ["node", "st", "tm", "tgt", "load", "dir", "born", "dug", "mined", "hauled"] as const;
  snapshot(): Snapshot {
    if (this.tick % SYNC_TICKS) throw new Error("Snapshots are only exact on sync ticks");
    const ants: Record<string, string> = {}; for (const k of Colony.A) ants[k] = b64(new Uint8Array(this[k].slice(0, this.n).buffer));
    return { v: 1, seed: this.seed, tick: this.tick, n: this.n, reserve: this.reserve, ants, hp: b64(rle(this.hp)), left: this.left.slice(), done: [...this.done], tier: [...this.tier], stock: this.stock.slice(), total: this.total.slice(), spoil: this.spoil, opened: this.opened, seam: this.seam.slice(), wait: this.wait.slice(),
      station: this.station.map((q) => q.slice()), train: this.train.map((q) => ({ d: q.d, load: q.load.slice() })), dig: this.dig, build: this.build, got: this.got.slice(), sent: this.sent.slice(), prog: this.prog, expand: this.expand, up: this.up, vote: this.vote, payout: this.payout, prod: this.prod.slice(), prodNow: this.prodNow, crew: { ...this.crew }, log: this.log.slice(), events: this.events.slice() };
  }
  static restore(s: Snapshot): Colony {
    const o = new Colony(s.seed); const { ants, hp, done, tier, v, ...rest } = structuredClone(s); void v; Object.assign(o, rest);
    for (const k of Colony.A) { const u = unb64(ants[k]); const T = o[k].constructor as Uint8ArrayConstructor; o[k].fill(0); o[k].set(new T(u.buffer as ArrayBuffer)); }
    o.hp = unrle(unb64(hp), N); o.done = Uint8Array.from(done); o.tier = Uint8Array.from(tier); o.occ.fill(0); o.cnt.clear(); o.resetFields();
    for (let a = 0; a < o.n; a++) { o.occ[o.node[a]]++; const k = o.jobKey(a); if (k >= 0) o.inc(k, 1); }
    return o;
  }
  digest() { let h = 2166136261; const s = JSON.stringify(this.snapshot()); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(16); }
  /** Adds events in order. Late events apply on the next tick. */
  schedule(e: Ev[]) { this.events.push(...e); this.events.sort((a, b) => a.tick - b.tick || (a.type < b.type ? 1 : a.type > b.type ? -1 : 0)); }
}
/** Restart excavation at the same sync tick. The keeper re-supplies pending events. */
export function resetMine(s: Snapshot): Snapshot {
  const fresh = new Colony(s.seed);
  fresh.tick = s.tick;
  fresh.n = s.n;
  fresh.reserve = s.reserve;
  fresh.payout = s.payout && { ...s.payout };
  const floor = entranceRooms.flatMap((id) => FLOOR[RID[id]]);
  for (let a = 0; a < s.n; a++) {
    fresh.node[a] = floor[Math.floor(a * floor.length / s.n)];
  }
  // Fresh workers are idle with empty loads, targets and timers. Keep lifetime stats by index.
  const reset = fresh.snapshot();
  for (const key of ["born", "dir", "dug", "mined", "hauled"]) reset.ants[key] = s.ants[key];
  return reset;
}

/** Reduce a saved sync-tick colony, removing reserve first and keeping workers in birth order. */
export function trimAnts(s: Snapshot, keep: number): Snapshot {
  if (!Number.isSafeInteger(keep) || keep < 0) throw new RangeError("keep must be a non-negative integer");
  if (keep >= s.n) return { ...structuredClone(s), reserve: Math.min(s.reserve, keep - s.n) };

  const c = Colony.restore(s);
  const release = (k: number) => { c.sent[k] = Math.max(0, c.sent[k] - 1); };
  for (let a = keep; a < c.n; a++) {
    const state = c.st[a], load = c.load[a];
    if (state === S.FETCH && !load && c.tm[a]) release(c.tm[a] - 1);
    if (state === S.DIRT) c.spoil++;
    if (load > 1 && (state === S.DELIVER || state === S.ORE)) {
      const k = load - 2;
      c.stock[k]++;
      // A delivery whose site vanished becomes ore, just as in act().
      if (state === S.DELIVER && c.buildJob?.r === c.tgt[a]) release(k);
      else { c.total[k]++; c.prodNow++; }
    }
  }
  c.n = keep;
  c.reserve = 0;
  c.crew = {};
  for (let a = 0; a < keep; a++) {
    if (c.st[a] !== S.OPERATE) continue;
    const r = c.tgt[a];
    c.crew[r] = (c.crew[r] || 0) + 1;
  }
  // snapshot slices every worker array to n. Restore rebuilds occupancy and job counts.
  return c.snapshot();
}

export type Snapshot = { v: number; seed: number; tick: number; n: number; reserve: number; ants: Record<string, string>; hp: string; left: number[]; done: number[]; tier: number[]; stock: number[]; total: number[]; spoil: number; opened: number; seam: number[]; wait: number[]; station: number[][]; train: { d: number; load: number[] }[]; dig: number; build: number; got: number[]; sent: number[]; prog: number; expand: number; up: Job | null; vote: Colony["vote"]; payout: Colony["payout"]; prod: number[]; prodNow: number; crew: Record<number, number>; log: Log[]; events: Ev[] };
const b64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (q) => q.charCodeAt(0));
const rle = (u: Uint8Array) => { const o: number[] = []; for (let i = 0; i < u.length;) { let k = 1; while (k < 255 && i + k < u.length && u[i + k] === u[i]) k++; o.push(k, u[i]); i += k; } return Uint8Array.from(o); };
const unrle = (u: Uint8Array, n: number) => { const o = new Uint8Array(n); let p = 0; for (let i = 0; i < u.length; i += 2) { o.fill(u[i + 1], p, p + u[i]); p += u[i]; } return o; };
