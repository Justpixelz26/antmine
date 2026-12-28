import { Application, Assets, BufferImageSource, Container, Graphics, Mesh, MeshGeometry, Particle, ParticleContainer, Rectangle, Shader, Sprite, Texture } from "pixi.js";
import { FLOOR, K, META, N, R, REGIONS, RID, STOPS, X, Y, rowOf, shaftX } from "../sim/world.ts"; import { Colony, S } from "../sim/engine.ts"; import { EDGE, GH, GW, OWNER } from "./owner.ts"; import type { Info } from "./worker.ts";
const PX = META.s, W = META.w, H = META.h, A = "/world/";
const VERT = `#version 300 es
in vec2 aPosition; in vec2 aUV; out vec2 vUV; out vec2 vW; uniform mat3 uProjectionMatrix; uniform mat3 uWorldTransformMatrix; uniform mat3 uTransformMatrix;
void main(){ mat3 m = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix; gl_Position = vec4((m * vec3(aPosition,1.)).xy,0.,1.); vUV=aUV; vW=aPosition; }`;
// Three renders of the same mine are blended by what the ants have done: solid earth, bare tunnel, finished room.
const FRAG = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vW; out vec4 o; uniform sampler2D uA; uniform sampler2D uB; uniform sampler2D uC; uniform sampler2D uMask; uniform float uTime; uniform vec2 uGrid; uniform float uFx;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ vec4 a=texture(uA,vUV), b=texture(uB,vUV), c=texture(uC,vUV); vec4 m=texture(uMask,vW/${PX.toFixed(1)}/uGrid);
 float g=n(vW*.055)*.6+n(vW*.19)*.4; float d=smoothstep(.40,.60,m.r+(g-.5)*.62*uFx*min(1.,4.*m.r*(1.-m.r)+.12)); float l=smoothstep(.12,.88,m.g*1.15+(g-.5)*.3);
 vec4 dug=mix(vec4(b.rgb*.86,b.a),c,l); float room=floor(m.b*255.+.5); float fl=1.+uFx*.035*sin(uTime*2.1+room*1.7)*l+uFx*.02*(n(vec2(uTime*7.,room))-.5)*l; dug.rgb*=fl;
 vec4 r=mix(a,dug,d); float rim=smoothstep(.05,.16,length(a.rgb-dug.rgb))*d*(1.-d)*4.*step(24.*${PX.toFixed(1)},vW.y); r.rgb+=rim*vec3(.10,.055,.03)*uFx; o=vec4(r.rgb*r.a,r.a); }`;
export type Pick = { kind: "ant"; id: number } | { kind: "room"; id: string } | null;
export type Hooks = { info: (i: Info) => void; pick: (p: Pick) => void; view: (row: number, free: boolean) => void; ready: () => void; intro: (p: number) => void; catching: (left: number) => void };
type Frame = { tick: number; at: number; n: number; node: Uint16Array; st: Uint8Array; dir: Uint8Array; load: Uint8Array; tgt: Uint8Array };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), ease = (t: number) => t * t * (3 - 2 * t);
const ang = (dx: number, dy: number) => (Math.round((Math.atan2(dy, dx) / Math.PI) * 8) + 16) & 15;
const rnd = (a: number, k: number) => { const s = Math.sin(a * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };

export class Mine {
  app = new Application(); world = new Container(); private hooks: Hooks; private host: HTMLElement; private worker: Worker; private dead = false;
  private tiles: { r: number; c: number; mesh: Mesh<MeshGeometry, Shader>; hi: boolean; busy: boolean; used: number }[] = []; private lo: Record<string, Texture[]> = {};
  private mask = new Uint8Array(GW * GH * 4); private want = new Float32Array(GW * GH * 2); private has = new Float32Array(GW * GH * 2); private maskSrc!: BufferImageSource; private maskTex!: Texture; private own = new Int16Array(Uint8Array.from(atob(OWNER), (c) => c.charCodeAt(0)).buffer); private edge = Uint8Array.from(atob(EDGE), (c) => c.charCodeAt(0));
  private ants!: ParticleContainer; private loads!: ParticleContainer; private glow!: ParticleContainer; private pa: Particle[] = []; private pl: Particle[] = []; private pg: Particle[] = []; private tx: Texture[][] = []; private lt: Texture[] = []; private cartT: Texture[] = []; private skipT: Texture[] = [];
  private prev: Frame | null = null; private cur: Frame | null = null; private head = new Uint8Array(0); private pos = new Float32Array(0); info: Info | null = null; private open: Uint8Array | null = null; private first = true;
  private ropes = new Graphics(); private skips: Sprite[] = []; private carts: Sprite[] = []; private anims: { s: Sprite; f: Texture[]; room: number; b: number[] }[] = []; private pay!: Sprite; private ring = new Graphics(); private dust: { p: Particle; x: number; y: number; vx: number; vy: number; life: number; max: number }[] = []; private dustC!: ParticleContainer; private motes: { s: Sprite; x: number; y: number; k: number }[] = [];
  /** Camera: centre in artwork pixels and scale. Everything eases toward the target. */
  cam = { x: W / 2, y: 520, z: 0.5 }; to = { x: W / 2, y: 520, z: 0.5 }; mode: "intro" | "free" = "intro"; introP = 0; introTo = 0; follow = -1; private fling = { x: 0, y: 0 }; low: boolean; reduce: boolean; private time = 0; private pinned = false;
  constructor(host: HTMLElement, hooks: Hooks) { this.host = host; this.hooks = hooks; this.reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; this.low = (navigator.hardwareConcurrency ?? 8) <= 4 || Math.min(screen.width, screen.height) < 500; this.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }); this.worker.onmessage = (e) => this.message(e.data); }
  post(m: unknown) { this.worker.postMessage(m); }
  async start() {
    const probe = document.createElement("canvas").getContext("webgl2"); if (!probe) throw new Error("WebGL 2 is not available"); probe.getExtension("WEBGL_lose_context")?.loseContext();
    const dpr = Math.min(window.devicePixelRatio || 1, this.low ? 1.75 : 2);
    await this.app.init({ preference: "webgl", resizeTo: this.host, resolution: dpr, autoDensity: true, backgroundAlpha: 0, antialias: false, powerPreference: "high-performance" });
    if (this.dead) return this.app.destroy(true); this.host.appendChild(this.app.canvas); this.app.stage.addChild(this.world); this.app.ticker.maxFPS = 60;
    const names = ["A", "B", "C"].flatMap((l) => [0, 1, 2, 3].map((k) => `${l}-lo-${k}`)); const load = async (n: string) => { const t = await Assets.load<Texture>(`${A}${n}.webp`); t.source.scaleMode = "linear"; return t; };
    // First screen first: the top of the mine, then everything else.
    const got = new Map<string, Texture>(); const grab = async (l: string[]) => Promise.all(l.map(async (n) => got.set(n, await load(n))));
    await grab(["A-lo-0", "B-lo-0", "C-lo-0", "ants", "things"]); if (this.dead) return;
    this.maskSrc = new BufferImageSource({ resource: this.mask, width: GW, height: GH, format: "rgba8unorm", scaleMode: "linear", alphaMode: "no-premultiply-alpha" }); this.maskTex = new Texture({ source: this.maskSrc });
    for (const l of "ABC") this.lo[l] = [0, 1, 2, 3].map((k) => got.get(`${l}-lo-${k}`) ?? Texture.EMPTY);
    this.build(); this.sheets(got.get("ants")!, got.get("things")!); this.input(); this.app.ticker.add((t) => this.tick(Math.min(0.05, t.deltaMS / 1000))); this.resize(); this.app.renderer.on("resize", () => this.resize());
    await grab(names.filter((n) => !got.has(n))); if (this.dead) return; for (const l of "ABC") this.lo[l] = [0, 1, 2, 3].map((k) => got.get(`${l}-lo-${k}`)!); this.tiles.forEach((t) => this.setLo(t)); this.hooks.ready(); this.machines();
  }
  private build() {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 4; c++) {
      const x = c * 1024, y = r * 736, geometry = new MeshGeometry({ positions: new Float32Array([x, y, x + 1024, y, x + 1024, y + 736, x, y + 736]), uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) });
      const shader = Shader.from({ gl: { vertex: VERT, fragment: FRAG }, resources: { uA: Texture.EMPTY.source, uB: Texture.EMPTY.source, uC: Texture.EMPTY.source, uMask: this.maskTex.source, u: { uTime: { value: 0, type: "f32" }, uGrid: { value: new Float32Array([GW, GH]), type: "vec2<f32>" }, uFx: { value: this.reduce ? 0.3 : 1, type: "f32" } } } });
      const mesh = new Mesh({ geometry, shader }); mesh.cullable = false; const t = { r, c, mesh, hi: false, busy: false, used: 0 }; this.tiles.push(t); this.setLo(t); this.world.addChild(mesh);
    }
    this.world.addChild(this.ropes);
  }
  private setLo(t: Mine["tiles"][0]) {
    // One low tile covers two rows and all four columns of high ones.
    const k = t.r >> 1, g = t.mesh.geometry as MeshGeometry, u0 = t.c / 4, v0 = (t.r & 1) / 2; g.uvs = new Float32Array([u0, v0, u0 + 0.25, v0, u0 + 0.25, v0 + 0.5, u0, v0 + 0.5]); const q = t.mesh.shader!.resources; q.uA = this.lo.A[k].source; q.uB = this.lo.B[k].source; q.uC = this.lo.C[k].source; t.mesh.visible = this.lo.C[k] !== Texture.EMPTY; t.hi = false;
  }
  private async sharpen(t: Mine["tiles"][0]) {
    if (t.busy || t.hi) return; t.busy = true; try { const [a, b, c] = await Promise.all(["A", "B", "C"].map((l) => Assets.load<Texture>(`${A}${l}-${t.r}-${t.c}.webp`))); if (this.dead) return; (t.mesh.geometry as MeshGeometry).uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]); const q = t.mesh.shader!.resources; q.uA = a.source; q.uB = b.source; q.uC = c.source; t.hi = true; } catch { /* the softer version stays */ } finally { t.busy = false; }
  }
  private blur(t: Mine["tiles"][0]) { this.setLo(t); for (const l of "ABC") void Assets.unload(`${A}${l}-${t.r}-${t.c}.webp`); }
  private sheets(ants: Texture, things: Texture) {
    for (let r = 0; r < 24; r++) this.tx.push(Array.from({ length: 16 }, (_, c) => new Texture({ source: ants.source, frame: new Rectangle(c * 128, r * 128, 128, 128) })));
    const cut = (x: number, y: number, s: number) => new Texture({ source: things.source, frame: new Rectangle(x, y, s, s) }); for (let k = 0; k < 8; k++) { this.cartT.push(cut(k * 160, 0, 160)); this.skipT.push(cut(k * 160, 160, 160)); this.lt.push(cut(k * 48, 320, 48)); }
    const dyn = { position: true, uvs: true, vertex: false, rotation: false, color: false }; const cv = document.createElement("canvas"); cv.width = cv.height = 64; const g = cv.getContext("2d")!; const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, "rgba(255,214,140,1)"); rg.addColorStop(0.25, "rgba(255,180,90,.42)"); rg.addColorStop(1, "rgba(255,150,60,0)"); g.fillStyle = rg; g.fillRect(0, 0, 64, 64); const soft = Texture.from(cv); this.soft = soft;
    for (let l = 0; l < 7; l++) { const s = new Sprite(this.skipT[0]); s.anchor.set(0.5, 0.62); s.scale.set(0.62); s.visible = false; this.skips.push(s); this.world.addChild(s); } this.pay = this.skips[6]; this.pay.scale.set(0.95);
    for (let k = 0; k < 14; k++) { const s = new Sprite(this.cartT[0]); s.anchor.set(0.5, 0.78); s.scale.set(0.62); s.visible = false; this.carts.push(s); this.world.addChild(s); }
    this.glow = new ParticleContainer({ texture: soft, dynamicProperties: { position: true, color: true, uvs: false, vertex: false, rotation: false }, blendMode: "add" }); this.ants = new ParticleContainer({ texture: this.tx[0][0], dynamicProperties: dyn }); this.loads = new ParticleContainer({ texture: this.lt[0], dynamicProperties: dyn }); this.dustC = new ParticleContainer({ texture: soft, dynamicProperties: { position: true, color: true, uvs: false, vertex: true, rotation: false } });
    this.world.addChild(this.glow, this.ants, this.loads, this.dustC, this.ring);
    for (let k = 0; k < (this.low ? 40 : 90); k++) { const p = new Particle({ texture: soft, anchorX: 0.5, anchorY: 0.5, scaleX: 0.1, scaleY: 0.1, alpha: 0, tint: 0xc79a7a }); this.dustC.addParticle(p); this.dust.push({ p, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1 }); }
    if (!this.reduce) for (let k = 0; k < 26; k++) { const s = new Sprite(soft); s.anchor.set(0.5); s.scale.set(0.05 + rnd(k, 1) * 0.06); s.blendMode = "add"; this.world.addChild(s); this.motes.push({ s, x: rnd(k, 2) * W, y: 820 + rnd(k, 3) * (H - 900), k }); }
  }
  private soft!: Texture;
  private async machines() {
    try { const boxes: number[][] = await (await fetch(`${A}anim.json`)).json(); await Promise.all(boxes.map(async (b, i) => { const t = await Assets.load<Texture>(`${A}an-${i}.webp`); if (this.dead) return; const [x, y, w, h] = b; const f = Array.from({ length: 8 }, (_, k) => new Texture({ source: t.source, frame: new Rectangle((k % 4) * w, (k >> 2) * h, w, h) })); const s = new Sprite(f[0]); s.position.set(x, y); s.alpha = 0; const u = (x + w / 2) / PX - GW / 2, v = (y + h / 2) / PX; let room = -1, bd = 1e9; if (v > 24) REGIONS.forEach((r, j) => { if (r.kind === "spine") return; const d = Math.hypot((u - r.cx) / r.w, (v - rowOf(r.cy)) / r.h); if (d < bd) { bd = d; room = j; } }); this.world.addChildAt(s, this.tiles.length); this.anims.push({ s, f, room, b }); })); } catch { /* still artwork is shown instead */ }
  }
  private message(m: Record<string, unknown> & { type: string }) {
    if (m.type === "catchup") return this.hooks.catching(m.left as number); if (m.type !== "frame") return; const f = m as unknown as Frame & { open?: Uint8Array; info?: Info };
    this.prev = this.cur && f.tick - this.cur.tick < 4 ? this.cur : null; this.cur = f; if (f.open) { this.open = f.open; this.remask(); } if (f.info) { this.info = f.info; this.remask(); this.hooks.info(f.info); this.hooks.catching(0); } this.crowd(f);
  }
  private remask() {
    if (!this.open || !this.info) return; const built = this.info.built, b = this.info.build, d = this.first;
    for (let c = 0; c < GW * GH; c++) { const i = this.own[c]; let dug = 0, lit = 0; if (((c / GW) | 0) < 24) { dug = lit = 1; } else if (i >= 0) { const r = R[i], e = this.edge[c]; if (this.open[i]) { dug = 1; lit = r < 0 || built[r] ? 1 : b && b.type === "build" && RID[b.room] === r ? b.share * 0.55 : 0; } if (e > 1) dug = e === 2 ? 0.14 : 0; this.mask[c * 4 + 2] = r < 0 ? 0 : r; } this.want[c * 2] = dug; this.want[c * 2 + 1] = lit; if (d) { this.has[c * 2] = dug; this.has[c * 2 + 1] = lit; } }
    this.first = false; this.fade(1); this.maskSrc?.update(); // always resend: the first map can land after the first picture was drawn
  }
  private fade(k: number) { let ch = false; for (let c = 0, n = GW * GH; c < n; c++) for (let j = 0; j < 2; j++) { const q = c * 2 + j, e = this.want[q] - this.has[q]; if (e) { this.has[q] = Math.abs(e) < 0.01 ? this.want[q] : this.has[q] + e * k * (j ? 0.35 : 1); ch = true; } this.mask[c * 4 + j] = this.has[q] * 255; } if (ch) this.maskSrc?.update(); }
  private crowd(f: Frame) {
    if (!this.ants) return; if (this.head.length < f.n) { const h = new Uint8Array(f.n + 256); h.set(this.head); this.head = h; const p = new Float32Array((f.n + 256) * 2); p.set(this.pos); this.pos = p; }
    const s = 0.62; while (this.pa.length < f.n) { const a = new Particle({ texture: this.tx[0][0], anchorX: 0.5, anchorY: 0.56, scaleX: s, scaleY: s }); this.pa.push(a); this.ants.addParticle(a); const l = new Particle({ texture: this.lt[0], anchorX: 0.5, anchorY: 0.5, scaleX: 0.5, scaleY: 0.5, x: -999, y: -999 }); this.pl.push(l); this.loads.addParticle(l); const g = new Particle({ texture: this.soft, anchorX: 0.5, anchorY: 0.5, scaleX: 1.9, scaleY: 1.9, alpha: 0, x: -999, y: -999 }); this.pg.push(g); this.glow.addParticle(g); }
    if (this.pa.length > f.n) { for (const [l, c] of [[this.pa, this.ants], [this.pl, this.loads], [this.pg, this.glow]] as const) { c.removeParticles(f.n); l.length = f.n; } }
  }
  /** Where an ant stands, spread out a little inside its cell so crowds look natural. */
  private spot(a: number, i: number, o: number[]) { const w = K[i] === 0; o[0] = (X[i] + GW / 2 + 0.5 + (rnd(a, 1) - 0.5) * 0.8) * PX; o[1] = (Y[i] + 0.5 + (rnd(a, 2) - 0.5) * (w ? 0.7 : 0.8)) * PX; }
  private tick(dt: number) {
    this.time += dt; this.camera(dt); const sw = this.app.screen.width, sh = this.app.screen.height, z = this.cam.z; this.world.scale.set(z); this.world.position.set(sw / 2 - this.cam.x * z, sh / 2 - this.cam.y * z);
    const x0 = this.cam.x - sw / 2 / z - 80, x1 = this.cam.x + sw / 2 / z + 80, y0 = this.cam.y - sh / 2 / z - 80, y1 = this.cam.y + sh / 2 / z + 80; if (this.app.ticker.lastTime % 100 < 17) this.fade(0.25);
    const sharp = z * this.app.renderer.resolution > 0.62; let hi = 0;
    for (const t of this.tiles) { const v = t.c * 1024 < x1 && t.c * 1024 + 1024 > x0 && t.r * 736 < y1 && t.r * 736 + 736 > y0; t.mesh.renderable = v; if (v) { t.used = this.time; t.mesh.shader!.resources.u.uniforms.uTime = this.time; if (sharp) void this.sharpen(t); } if (t.hi) hi++; }
    if (hi > (this.low ? 8 : 20)) { const o = this.tiles.filter((t) => t.hi && this.time - t.used > 3).sort((a, b) => a.used - b.used)[0]; if (o) this.blur(o); }
    const f = this.cur; if (!f) return; if (this.pa.length < f.n) this.crowd(f); const p = this.prev, now = Date.now(), u = clamp((now - f.at) / 250 + 0.0, 0, 1), fr = Math.floor(this.time * 13), slow = Math.floor(this.time * 7), a0 = [0, 0], a1 = [0, 0], tiny = z < 0.2; const built = this.info?.built; this.loads.visible = !tiny; let dusty = 0;
    for (let a = 0; a < f.n; a++) {
      const i = f.node[a], q = this.pa[a]; this.spot(a, i, a1); const j = p && a < p.n ? p.node[a] : i; let x = a1[0], y = a1[1]; const mv = j !== i; if (mv) { this.spot(a, j, a0); x = lerp(a0[0], x, u); y = lerp(a0[1], y, u); }
      this.pos[a * 2] = x; this.pos[a * 2 + 1] = y; if (x < x0 || x > x1 || y < y0 || y > y1) { q.x = -9999; this.pl[a].x = -9999; this.pg[a].x = -9999; continue; }
      const st = f.st[a], work = !mv && (st === S.DIG || st === S.MINE || st === S.BUILD || st === S.OPERATE); let h = this.head[a]; const goal = mv ? ang(a1[0] - a0[0], a1[1] - a0[1]) : work ? (K[i] === 0 ? (rnd(a, 5) > 0.5 ? 13 : 11) : f.dir[a] * 2) : h; if (h !== goal && (fr + a) % 2 === 0) { const d = (goal - h + 16) & 15; h = this.head[a] = (h + (d > 8 ? 15 : d ? 1 : 0)) & 15; }
      const wall = K[i] === 1 ? 12 : 0, row = wall + (mv ? (fr + a * 3) & 7 : work ? 8 + ((slow + a) & 3) : 0); q.x = x; q.y = y; q.texture = this.tx[row][h];
      const l = this.pl[a], ld = f.load[a]; if (ld && !tiny) { const t = (h / 8) * Math.PI; l.x = x + Math.cos(t) * 25; l.y = y + Math.sin(t) * (wall ? 25 : 9) - (wall ? 0 : 7); l.texture = this.lt[ld === 1 ? 0 : ld - 1]; } else l.x = -9999;
      const g = this.pg[a], dark = R[i] >= 0 && built && !built[R[i]]; if (dark) { const t = (h / 8) * Math.PI; g.x = x + Math.cos(t) * 22; g.y = y + Math.sin(t) * (wall ? 22 : 8); g.alpha = 0.3 * (1 - (this.info!.build && RID[this.info!.build.room] === R[i] ? this.info!.build.share * 0.5 : 0)); } else g.x = -9999;
      if ((st === S.DIG || st === S.MINE) && !mv && dusty < 2 && rnd(a, fr) > 0.985) { dusty++; this.puff(x + (rnd(a, fr + 1) - 0.5) * 30, y - 14, st === S.DIG ? 0xb98a68 : 0xd8c2ae); }
    }
    this.extras(dt, now); this.mark(z);
  }
  private puff(x: number, y: number, tint: number) { const d = this.dust.find((q) => q.life <= 0); if (!d) return; d.x = x; d.y = y; d.vx = (Math.random() - 0.5) * 34; d.vy = -14 - Math.random() * 26; d.life = d.max = 0.6 + Math.random() * 0.7; d.p.tint = tint; }
  private extras(dt: number, now: number) {
    for (const d of this.dust) { if (d.life <= 0) { d.p.x = -9999; continue; } d.life -= dt; d.vy += 46 * dt; d.x += d.vx * dt; d.y += d.vy * dt; const k = d.life / d.max; d.p.x = d.x; d.p.y = d.y; d.p.alpha = k * 0.5; d.p.scaleX = d.p.scaleY = 0.18 + (1 - k) * 0.4; }
    for (const m of this.motes) { m.s.position.set(m.x + Math.sin(this.time * 0.11 + m.k) * 90, m.y + Math.cos(this.time * 0.08 + m.k * 2) * 60); m.s.alpha = 0.10 + 0.10 * Math.sin(this.time * 0.7 + m.k * 3); }
    const I = this.info, f = this.cur; if (!I || !f) return; const t = f.tick + clamp((now - f.at) / 250, 0, 1);
    const g = this.ropes; g.clear(); const top = (rowOf(-11.5)) * PX, sx = (y: number, k: number) => (shaftX(y) + GW / 2 + 0.5 + k) * PX;
    const ride = (s: Sprite, y: number, k: number, tex: Texture) => { s.visible = true; s.texture = tex; const row = y / PX; const x = lerp(sx(row, k), sx(row + 1, k), row % 1); s.position.set(x, y); for (let q = y - 40; q > 24 * PX; q -= PX * 2) { const n = Math.max(24 * PX, q - PX * 2); g.moveTo(lerp(sx(q / PX, k), x, 0), q).lineTo(sx(n / PX, k), n); } g.moveTo(sx(24, k), 24 * PX).lineTo((GW / 2 + 0.5 + (k < 0 ? -0.6 : 1.6)) * PX, top); };
    for (let l = 1; l < 6; l++) { const s = this.skips[l], q = I.train[l]; if (!I.rail[l]) { s.visible = false; continue; } const T = Colony.trip(l), low = Y[STOPS[l]] * PX, high = rowOf(REGIONS[RID.depot].floor - 1) * PX; let k = 0; if (q.d) { const e = t - q.d; k = e < T ? ease(clamp(e / T, 0, 1)) : ease(clamp(1 - (e - T) / T, 0, 1)); } ride(s, lerp(low, high, k), (l - 3) * 0.62, this.skipT[q.d && t - q.d < T ? clamp(q.load, 0, 6) : 0]); }
    // A real payout sends the golden skip from the deepest open level to the surface.
    const pt = I.payout ? t - I.payout.t : 1e9; if (pt >= 0 && pt < 260) { const y = lerp(Y[STOPS[I.stage - 1]] * PX, (24 - 1.5) * PX, ease(clamp(pt / 220, 0, 1))); ride(this.pay, y, 0, this.skipT[7]); this.pay.alpha = clamp((260 - pt) / 20, 0, 1); if (!this.reduce && Math.random() < 0.5) this.puff(this.pay.x + (Math.random() - 0.5) * 40, y - 20, 0xffcb3b); } else this.pay.visible = false;
    g.stroke({ width: 2.4, color: 0xd9c7b0, alpha: 0.55 });
    let c = 0; REGIONS.forEach((r, i) => { if (r.kind !== "vein" || r.level < 2 || !I.built[i] || c >= this.carts.length) return; const s = this.carts[c++], P = 26 + (i % 5) * 3, k = ((this.time * (this.reduce ? 0.3 : 1) + i * 5) % P) / P, m = k < 0.5 ? ease(k * 2) : ease(2 - k * 2), out = r.cx > 0 ? 1 : -1, res = ["stone", "copper", "iron", "cobalt", "crystal"].findIndex((q) => r.id.startsWith(q)) + 1; s.visible = true; s.position.set((r.cx + GW / 2 + out * lerp(r.w / 2 - 3.4, -r.w / 2 + 3.6, m)) * PX, (rowOf(r.floor) - 0.62) * PX); s.texture = this.cartT[k < 0.5 ? res : 0]; }); for (; c < this.carts.length; c++) this.carts[c].visible = false;
    const fr = Math.floor(this.time * 9) & 7; for (const q of this.anims) { const c = q.room < 0 ? 0 : ((Math.floor(rowOf(REGIONS[q.room].floor)) - 3) * GW + Math.floor(REGIONS[q.room].cx + GW / 2)); q.s.alpha = q.room < 0 ? 1 : clamp(this.has[c * 2 + 1] * 1.6 - 0.6, 0, 1); q.s.texture = q.f[this.reduce ? 0 : fr]; }
  }
  private mark(z: number) { const g = this.ring; g.clear(); if (this.sel < 0 || !this.cur || this.sel >= this.cur.n) return; const x = this.pos[this.sel * 2], y = this.pos[this.sel * 2 + 1], r = 38 + Math.sin(this.time * 4) * 2; g.circle(x, y, r).stroke({ width: 3 / Math.max(0.5, z), color: 0xffcb3b }); }
  sel = -1;
  // ---- camera
  private fit() { const sw = this.app.screen.width, sh = this.app.screen.height; return { min: Math.max(sw / W, 0.16), max: 2.2, wide: Math.max(sw / W, Math.min(sw / 1900, sh / 1000)), sw, sh }; }
  private stops() {
    const { sw, sh, wide } = this.fit(), tall = sw < 760, z = tall ? sw / 1250 : Math.max(wide, sw / 2300); const at = (u: number, row: number, k = 1) => ({ x: (u + GW / 2) * PX - (tall ? 0 : (sw * 0.17) / (z * k)), y: row * PX + (tall ? (sh * 0.13) / (z * k) : 0), z: z * k });
    return [{ x: W / 2 - (tall ? 0 : (sw * 0.21) / z), y: tall ? 285 + (sh / 2 - this.under()) / z : 24 * PX - (sh * 0.06) / z, z }, at(0, 41, 0.96), at(REGIONS[RID.queen].cx + 6, rowOf(REGIONS[RID.queen].cy), 1.35), at(this.busy(), this.busyRow(), 1.1), at(0, 88, 0.8), { x: W / 2, y: 60 * PX, z: Math.max(sw / W, z * 0.8) }];
  }
  private busy() { const j = this.info?.dig ?? this.info?.build; return j ? REGIONS[RID[j.room]].cx * 0.8 : 24; } private busyRow() { const j = this.info?.dig ?? this.info?.build; return j ? rowOf(REGIONS[RID[j.room]].cy) : 62; }
  /** On a phone the headframe starts just below the title block, however tall the browser makes it. */
  private under() { const t = this.host.parentElement?.querySelector<HTMLElement>(".title"); return t ? t.offsetTop + t.offsetHeight + 14 : this.app.screen.height * 0.45; }
  private keys: ReturnType<Mine["stops"]> | null = null;
  private camera(dt: number) {
    if (this.mode === "intro") { this.introP = this.reduce ? this.introTo : lerp(this.introP, this.introTo, 1 - Math.exp(-dt * 4.2)); if (!this.keys || this.introTo < 0.02) this.keys = this.stops(); const k = this.keys, i = clamp(Math.floor(this.introP), 0, 4), t = ease(clamp(this.introP - i, 0, 1)), a = k[i], b = k[i + 1]; this.cam.x = this.to.x = lerp(a.x, b.x, t); this.cam.y = this.to.y = lerp(a.y, b.y, t); this.cam.z = this.to.z = Math.exp(lerp(Math.log(a.z), Math.log(b.z), t)); this.hooks.intro(this.introP); if (this.introP > 4.985) this.free(); }
    else { if (this.follow >= 0 && this.cur && this.follow < this.cur.n && this.pos.length > this.follow * 2) { this.to.x = this.pos[this.follow * 2]; this.to.y = this.pos[this.follow * 2 + 1]; } this.to.x += this.fling.x * dt; this.to.y += this.fling.y * dt; const d = Math.exp(-dt * 4.5); this.fling.x *= d; this.fling.y *= d; this.bound(); const k = this.reduce ? 1 : 1 - Math.exp(-dt * (this.pinned ? 30 : 6)); this.cam.x = lerp(this.cam.x, this.to.x, k); this.cam.y = lerp(this.cam.y, this.to.y, k); this.cam.z = Math.exp(lerp(Math.log(this.cam.z), Math.log(this.to.z), k)); }
    this.hooks.view(this.cam.y / PX, this.mode === "free");
  }
  private bound() { const { min, max, sw, sh } = this.fit(); this.to.z = clamp(this.to.z, min, max); const hw = sw / 2 / this.to.z, hh = sh / 2 / this.to.z; this.to.x = hw * 2 >= W ? W / 2 : clamp(this.to.x, hw, W - hw); this.to.y = clamp(this.to.y, Math.min(hh * 0.55, H / 2), Math.max(H / 2, H - hh)); }
  free() { if (this.mode === "free") return; this.mode = "free"; this.introP = this.introTo = 5; this.hooks.intro(6); this.hooks.view(this.cam.y / PX, true); } intro(p: number) { this.mode = "intro"; this.follow = this.sel = -1; this.introTo = p; }
  nudge(p: number) { this.introTo = clamp(this.introTo + p, 0, 5); }
  goLevel(l: number) { this.free(); this.follow = -1; const { sw, sh } = this.fit(); this.to = l === 0 ? { x: W / 2, y: 20 * PX, z: Math.max(sw / 2400, sw / W) } : { x: W / 2, y: rowOf(1.5 + (l - 0.5) * 27.6) * PX, z: Math.max(sw / W, Math.min(sw / 2200, sh / 1050)) }; if (sw < 760 && l) this.to.z = sw / 1700; }
  goRoom(id: string) { this.free(); this.follow = -1; const r = REGIONS[RID[id]]; const { sw } = this.fit(); this.to = { x: (r.cx + GW / 2) * PX, y: rowOf(r.cy) * PX, z: clamp(sw / ((r.w + 14) * PX), sw / W, 1.3) }; }
  watch(a: number) { this.sel = this.follow = a; if (a >= 0) this.to.z = Math.max(this.to.z, this.low ? 0.9 : 1.15); }
  zoom(k: number, x?: number, y?: number) { const { min, max, sw, sh } = this.fit(), z = clamp(this.to.z * k, min, max), px = x ?? sw / 2, py = y ?? sh / 2; if (this.follow < 0) { this.to.x += (px - sw / 2) * (1 / this.to.z - 1 / z); this.to.y += (py - sh / 2) * (1 / this.to.z - 1 / z); } this.to.z = z; }
  private resize() { this.keys = null; this.bound(); }
  private input() {
    const el = this.app.canvas, P = new Map<number, { x: number; y: number }>(); let moved = 0, dist = 0, lastT = 0, vx = 0, vy = 0; el.style.touchAction = "none"; el.style.cursor = "grab";
    el.addEventListener("wheel", (e) => { e.preventDefault(); if (this.mode === "intro") return this.nudge(clamp(e.deltaY, -120, 120) / 420); const r = el.getBoundingClientRect(); if (e.ctrlKey || Math.abs(e.deltaY) >= 40 || e.deltaMode) this.zoom(Math.exp(-clamp(e.deltaY, -160, 160) * (e.ctrlKey ? 0.012 : 0.0016)), e.clientX - r.left, e.clientY - r.top); else { this.follow = -1; this.to.x += e.deltaX / this.to.z; this.to.y += e.deltaY / this.to.z; } }, { passive: false });
    el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = P.size > 1 ? 99 : 0; vx = vy = 0; this.fling = { x: 0, y: 0 }; if (P.size === 2) { const [a, b] = [...P.values()]; dist = Math.hypot(a.x - b.x, a.y - b.y); } });
    el.addEventListener("pointermove", (e) => {
      const q = P.get(e.pointerId); if (!q) return; const dx = e.clientX - q.x, dy = e.clientY - q.y; moved += Math.abs(dx) + Math.abs(dy); q.x = e.clientX; q.y = e.clientY; if (moved < 6) return; if (this.mode === "intro") return this.nudge(-dy / Math.max(260, this.app.screen.height * 0.5)); el.style.cursor = "grabbing"; this.pinned = true; const n = P.size;
      if (n === 2) { const [a, b] = [...P.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = el.getBoundingClientRect(); if (dist) this.zoom(d / dist, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); dist = d; } this.follow = -1; this.to.x -= dx / this.to.z / n; this.to.y -= dy / this.to.z / n; const t = performance.now(), k = Math.max(8, t - lastT); vx = lerp(vx, (-dx / k) * 1000, 0.4); vy = lerp(vy, (-dy / k) * 1000, 0.4); lastT = t;
    });
    const up = (e: PointerEvent) => { if (!P.delete(e.pointerId)) return; el.style.cursor = "grab"; if (P.size === 1) dist = 0; if (P.size) return; this.pinned = false; if (moved < 6 && this.mode === "free") return this.tap(e); if (moved >= 6 && this.mode === "intro") return this.nudge((Math.round(this.introTo) - this.introTo) * 0.8); if (performance.now() - lastT < 60 && moved < 5000 && !this.reduce) this.fling = { x: vx / this.to.z, y: vy / this.to.z }; }; el.addEventListener("pointerup", up); el.addEventListener("pointercancel", (e) => { P.delete(e.pointerId); this.pinned = false; });
  }
  private tap(e: PointerEvent) {
    const r = this.app.canvas.getBoundingClientRect(), x = (e.clientX - r.left - this.world.x) / this.cam.z, y = (e.clientY - r.top - this.world.y) / this.cam.z; let b = -1, bd = (e.pointerType === "touch" ? 30 : 20) / this.cam.z + 14; for (let a = 0; a < (this.cur?.n ?? 0); a++) { const d = Math.hypot(this.pos[a * 2] - x, this.pos[a * 2 + 1] - y); if (d < bd) { bd = d; b = a; } }
    if (b >= 0) { this.watch(b); return this.hooks.pick({ kind: "ant", id: b }); } this.sel = this.follow = -1; const u = x / PX - GW / 2, v = y / PX; const k = REGIONS.findIndex((q) => q.kind !== "spine" && Math.abs(u - q.cx) < q.w / 2 && v < rowOf(q.floor) && v > rowOf(q.floor - q.h) - 1); this.hooks.pick(k >= 0 ? { kind: "room", id: REGIONS[k].id } : null);
  }
  ant(a: number) { const f = this.cur, i = this.info; if (!f || !i || a >= f.n) return null; const l = i.life, r = R[f.node[a]]; return { id: a, st: f.st[a], load: f.load[a], room: REGIONS[f.tgt[a]]?.id ?? "queen", here: r < 0 ? "surface" : REGIONS[r].id, dug: l.dug[a] ?? 0, mined: l.mined[a] ?? 0, hauled: l.hauled[a] ?? 0, born: l.born[a] ?? 0, tick: f.tick }; }
  destroy() { this.dead = true; this.worker.terminate(); try { this.app.destroy(true, { children: true }); } catch { /* not started yet */ } }
}
void FLOOR; void N;
