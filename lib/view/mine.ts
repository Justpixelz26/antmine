import { asicChamber } from "./asic.ts";
import { ASIC } from "./terrain.ts";
import type { Mining } from "../btc-mining.ts";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as T from "three";
import { Colony, MAX_AGENTS, S } from "../sim/engine.ts";
import { X, Y, R, K, REGIONS, RID, STOPS } from "../sim/world.ts";
import type { Info } from "./worker.ts";
import { batch, cabinet, fittings, halo, ore } from "./cabinet.ts";
import { clamp, floor, random, shaft, sy, terrain, walkway } from "./terrain.ts";

type Frame = {
  tick: number;
  n: number;
  node: Uint16Array;
  st: Uint8Array;
  dir: Uint8Array;
  load: Uint8Array;
  tgt: Uint8Array;
  open?: Uint8Array;
  info?: Info;
};
export type Pick = { kind: "ant"; id: number } | { kind: "room"; id: string } | null;
export type Hooks = {
  info: (i: Info) => void;
  pick: (p: Pick) => void;
  ready: () => void;
  catching: (n: number) => void;
  fail: () => void;
};
function dispose(group: T.Object3D, keep?: T.Texture) {
  group.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Points || o instanceof T.Sprite) {
      if (o instanceof T.InstancedMesh) o.dispose();
      o.geometry.dispose();
      for (const texture of new Set(Object.values(o.material)))
        if (texture instanceof T.Texture && texture !== keep) texture.dispose();
      o.material.dispose();
    }
  });
  group.clear();
}
const mix = T.MathUtils.lerp;
const home = new T.Vector3(8, -43, -11);
const hero = new T.Vector3().setFromSphericalCoords(1, T.MathUtils.degToRad(78), T.MathUtils.degToRad(28));
function workerHeight(node: number) {
  const region = R[node];
  if (region < 0) return 0;
  if (K[node] !== 0 || REGIONS[region].kind === "spine") return sy(Y[node]);
  return walkway(X[node] * 1.23, region) - 0.12;
}
export class Mine {
  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  private renderer?: T.WebGLRenderer;
  private scene = new T.Scene();
  private asic = asicChamber(this.scene);
  private camera = new T.PerspectiveCamera(36, 1, 0.3, 2400);
  private props = new T.Group();
  private soil?: ReturnType<typeof terrain>;
  private glow = halo();
  private bodies = batch(
    this.scene,
    new T.SphereGeometry(0.5, 7, 5),
    MAX_AGENTS * 3,
    new T.MeshStandardMaterial({ metalness: 0.23, roughness: 0.31 }),
  );
  private legs = batch(this.scene, new T.BoxGeometry(), MAX_AGENTS * 14);
  private loads = batch(
    this.scene,
    new T.OctahedronGeometry(0.5),
    MAX_AGENTS,
    new T.MeshStandardMaterial({ emissive: 0xb05b14, roughness: 0.26 }),
  );
  private shadows = batch(
    this.scene,
    new T.PlaneGeometry(),
    MAX_AGENTS,
    new T.MeshBasicMaterial({ map: this.glow, transparent: true, depthWrite: false, color: 0 }),
  );
  private skips = batch(this.scene, new T.BoxGeometry(), 60);
  private sparks = batch(
    this.scene,
    new T.PlaneGeometry(),
    MAX_AGENTS + 90,
    new T.MeshBasicMaterial({
      map: this.glow,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  private dust = new T.Points(
    new T.BufferGeometry(),
    new T.PointsMaterial({
      size: 0.115,
      color: 0xffd390,
      opacity: 0.62,
      transparent: true,
      depthWrite: false,
    }),
  );
  private cur?: Frame;
  private prev?: Frame;
  private info?: Info;
  private open?: Uint8Array;
  private layout = "";
  private arrival = 0;
  private speed = 1;
  private panCorrection = new T.Vector3();
  private dirty = true;
  private running = false;
  private sparkle: T.Vector3[] = [];
  private last = 0;
  private controls?: OrbitControls;
  private distance = 240;
  private flight?: { target: T.Vector3; offset: T.Vector3 };
  private abort = new AbortController();
  private resize?: ResizeObserver;
  private reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  follow = -1;
  constructor(
    private host: HTMLElement,
    private hooks: Hooks,
  ) {
    this.worker.onmessage = (e) => {
      const f = e.data;
      if (f.type === "catchup") {
        hooks.catching(f.left);
        return;
      }
      this.prev = this.cur;
      this.cur = f;
      this.arrival = performance.now();
      if (f.open) this.open = f.open;
      if (f.info) {
        this.info = f.info;
        hooks.info(f.info);
        hooks.catching(0);
      }
      if (this.soil && this.info && this.open) {
        if (f.open && this.soil.update(this.open) && this.renderer) {
          this.renderer.shadowMap.needsUpdate = true;
          this.dirty = true;
        }
        const key = JSON.stringify([
          this.info.open,
          this.info.built,
          this.info.rail,
          this.info.seam.map((v) => v > 0),
          this.info.stage,
        ]);
        if (this.layout !== key) {
          this.sparkle = REGIONS.flatMap((r, i) =>
            r.kind === "vein" && this.info?.open[i] && this.info.seam[i] > 0
              ? [-1, 1].map((s) => new T.Vector3(r.cx * 1.23 + s * r.w * 0.22, floor(i) + 1.6, -4.5))
              : [],
          );
          this.layout = key;
          dispose(this.props, this.glow);
          fittings(this.props, this.info, this.glow);
          this.dirty = true;
          if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
        }
      }
    };
  }
  post(m: unknown) {
    this.worker.postMessage(m);
  }
  start() {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2", { antialias: true, alpha: true });
    if (!context) {
      this.hooks.fail();
      return;
    }
    const renderer = (this.renderer = new T.WebGLRenderer({ canvas, context, antialias: true, alpha: true }));
    this.host.append(canvas);
    canvas.addEventListener(
      "webglcontextlost",
      () => {
        renderer.setAnimationLoop(null);
        this.hooks.fail();
      },
      { signal: this.abort.signal },
    );
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    // r188 folds the old PCFSoftShadowMap mode into radius-filtered PCF.
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.transmissionResolutionScale = 0.45;
    const key = new T.DirectionalLight(0xffe2bc, 2.12);
    key.position.set(-68, 74, 92);
    key.target.position.set(0, -34, -9);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(this.host.clientWidth < 600 ? 1024 : 2048);
    Object.assign(key.shadow.camera, { left: -100, right: 100, top: 95, bottom: -95, near: 5, far: 300 });
    key.shadow.radius = 2;
    key.shadow.normalBias = 0.095;
    key.shadow.bias = -0.00025;
    const rim = new T.DirectionalLight(0xbadfff, 2.6);
    rim.position.set(80, 28, -53);
    this.scene.add(
      new T.HemisphereLight(0xffeedb, 0xc49180, 0.95),
      key,
      key.target,
      rim,
      this.props,
      this.dust,
    );
    const r = random(56);
    this.dust.geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        Array.from({ length: 1500 }, (_, i) =>
          i % 3 === 0 ? r() * 154 - 77 : i % 3 === 1 ? r() * 103 - 87 : r() * 3 + 1,
        ),
        3,
      ),
    );
    this.soil = terrain();
    this.scene.add(this.soil.mesh);
    cabinet(this.scene, this.glow);
    const controls = (this.controls = new OrbitControls(this.camera, canvas));
    controls.enableDamping = controls.enableRotate = controls.enableZoom = controls.enablePan = true;
    controls.dampingFactor = 0.06;
    controls.rotateSpeed = 0.55;
    controls.minAzimuthAngle = -Math.PI * 0.36;
    controls.maxAzimuthAngle = Math.PI * 0.36;
    controls.minPolarAngle = Math.PI * 0.28;
    controls.maxPolarAngle = Math.PI * 0.68;
    controls.minDistance = 30;
    controls.mouseButtons.LEFT = T.MOUSE.ROTATE;
    controls.mouseButtons.RIGHT = T.MOUSE.PAN;
    controls.touches.ONE = T.TOUCH.ROTATE;
    controls.touches.TWO = T.TOUCH.DOLLY_PAN;
    controls.addEventListener("change", () => {
      this.dirty = true;
    });
    controls.addEventListener("start", () => {
      this.flight = undefined;
      this.follow = -1;
    });
    controls.target.copy(home);
    this.camera.position.copy(home).addScaledVector(hero, this.distance);
    const fit = () => {
      const w = this.host.clientWidth,
        h = this.host.clientHeight;
      if (!w || !h) return;
      this.running = false;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(1.75, devicePixelRatio, Math.sqrt(2400000 / (w * h))));
      renderer.setSize(w, h);
      const old = this.distance;
      this.distance = Math.max(248, 28 + 260 / this.camera.aspect);
      controls.maxDistance = this.distance * 1.65;
      this.camera.position
        .sub(controls.target)
        .multiplyScalar(this.distance / old)
        .add(controls.target);
      if (this.flight) this.flight.offset.multiplyScalar(this.distance / old);
      controls.update();
    };
    fit();
    this.resize = new ResizeObserver(fit);
    this.resize.observe(this.host);
    this.events(canvas);
    renderer.setAnimationLoop(this.draw);
  }
  setSpeed(speed: number) {
    this.speed = speed;
    this.dirty = true;
    this.post({ type: "speed", speed });
  }
  private focus(target: T.Vector3, distance: number) {
    // Clear any remaining inertial pan/rotation at the current pose.
    this.controls?.saveState();
    this.controls?.reset();
    this.follow = -1;
    const offset =
      distance === this.distance
        ? hero.clone()
        : new T.Vector3().setFromSphericalCoords(1, Math.PI * 0.46, Math.PI * 0.085);
    this.flight = { target, offset: offset.multiplyScalar(distance) };
  }
  reset() {
    this.focus(home.clone(), this.distance);
    this.hooks.pick(null);
  }
  zoom(k: number) {
    const c = this.controls;
    if (!c) return;
    this.flight ??= { target: c.target.clone(), offset: this.camera.position.clone().sub(c.target) };
    const offset = this.flight.offset;
    offset.setLength(clamp(offset.length() / k, c.minDistance, c.maxDistance));
  }
  pan(x: number, y: number) {
    const c = this.controls;
    if (!c) return;
    this.follow = -1;
    this.flight ??= { target: c.target.clone(), offset: this.camera.position.clone().sub(c.target) };
    const target = this.flight.target;
    target.x = clamp(target.x + (x * c.getDistance()) / 30, -80, 80);
    target.y = clamp(target.y + (y * c.getDistance()) / 30, -91, 20);
  }
  setMining(data: Mining | null, burst = false) {
    this.asic.update(data?.hashrateThs ?? 0, burst);
    this.dirty = true;
  }
  goAsic() {
    this.hooks.pick(null);
    this.focus(new T.Vector3(ASIC.x, ASIC.y + 4.5, -2), Math.max(32, 37 / this.camera.aspect));
  }
  goLevel(l: number) {
    this.focus(new T.Vector3(0, l ? sy(24 + 26 * l - 13) : 7, -5), this.distance / 2.35);
  }
  goRoom(id: string) {
    const i = RID[id];
    this.focus(new T.Vector3(REGIONS[i].cx * 1.23, floor(i) + 2, -5), this.distance / 4);
  }
  watch(a: number) {
    if (a >= 0) this.focus(new T.Vector3(), Math.max(33, this.distance / 6));
    else if (this.follow >= 0) this.flight = undefined;
    this.follow = a;
  }
  ant(a: number) {
    const f = this.cur,
      i = this.info;
    if (!f || !i || a >= f.n) return null;
    const l = i.life;
    return {
      st: f.st[a],
      load: f.load[a],
      room: REGIONS[f.tgt[a]]?.id ?? "queen",
      dug: l.dug[a] ?? 0,
      mined: l.mined[a] ?? 0,
      hauled: l.hauled[a] ?? 0,
      born: l.born[a] ?? 0,
      tick: f.tick,
    };
  }
  private events(c: HTMLCanvasElement) {
    const opt = { signal: this.abort.signal };
    let tap: PointerEvent | undefined;
    const moved = (e: PointerEvent) =>
      tap && Math.hypot(e.clientX - tap.clientX, e.clientY - tap.clientY) > 5;
    c.addEventListener(
      "pointerdown",
      (e) => {
        tap = e.isPrimary && e.button === 0 ? e : undefined;
      },
      opt,
    );
    c.addEventListener(
      "pointermove",
      (e) => {
        if (moved(e)) tap = undefined;
      },
      opt,
    );
    c.addEventListener(
      "pointercancel",
      () => {
        tap = undefined;
      },
      opt,
    );
    c.addEventListener(
      "pointerup",
      (e) => {
        if (!tap || tap.pointerId !== e.pointerId || moved(e) || !this.cur || !this.soil) return;
        tap = undefined;
        const rect = c.getBoundingClientRect(),
          ray = new T.Raycaster();
        ray.setFromCamera(
          new T.Vector2(
            (2 * (e.clientX - rect.left)) / rect.width - 1,
            1 - (2 * (e.clientY - rect.top)) / rect.height,
          ),
          this.camera,
        );
        const wall = ray.intersectObject(this.soil.mesh)[0];
        ray.far = wall?.distance ?? Infinity;
        const bodies = this.bodies.mesh;
        bodies.computeBoundingSphere();
        const hit = ray.intersectObject(bodies)[0];
        let a = hit ? Math.floor(hit.instanceId! / 3) : -1;
        // Give tiny workers a screen-space hit margin, bounded by the excavated surface.
        const point = new T.Vector3(),
          matrix = new T.Matrix4();
        let best = 5;
        if (a < 0)
          for (let i = 0; i < bodies.count; i += 3) {
            bodies.getMatrixAt(i + 1, matrix);
            point.setFromMatrixPosition(matrix);
            const d = point.distanceTo(ray.ray.origin);
            if (d > ray.far + 0.3) continue;
            const pixels =
              (Math.sqrt(ray.ray.distanceSqToPoint(point)) * rect.height) / (2 * d * Math.tan(Math.PI / 10));
            if (pixels < best) {
              best = pixels;
              a = i / 3;
            }
          }
        if (a < 0 && ray.intersectObject(this.asic.root).length) {
          this.goAsic();
          return;
        }
        this.watch(a);
        const room = REGIONS.find((r, i) => {
          if (!this.info?.open[i] || r.kind === "spine") return false;
          const p = ray.ray.intersectBox(
            new T.Box3(
              new T.Vector3((r.cx - r.w / 2) * 1.23, floor(i) - 0.2, -19),
              new T.Vector3((r.cx + r.w / 2) * 1.23, floor(i) + r.h * 0.56, 0),
            ),
            point,
          );
          return p && p.distanceTo(ray.ray.origin) <= ray.far;
        });
        this.hooks.pick(a >= 0 ? { kind: "ant", id: a } : room ? { kind: "room", id: room.id } : null);
      },
      opt,
    );
  }
  private draw = (now: number) => {
    const f = this.cur,
      I = this.info;
    if (!f || !I || !this.renderer) return;
    const controls = this.controls!;
    const delta = Math.min(100, now - this.last);
    this.last = now;
    const changed = controls.update();
    // Keep the pivot in the cabinet even after a long screen-space pan.
    const pivot = controls.target;
    const shift = this.panCorrection
      .set(clamp(pivot.x, -80, 80), clamp(pivot.y, -91, 20), clamp(pivot.z, -15, 0))
      .sub(pivot);
    pivot.add(shift);
    this.camera.position.add(shift);
    if (!this.speed && this.running && !changed && !this.flight && !this.dirty) return;
    this.asic.animate(delta / 1000, this.reduced);
    this.dirty = false;
    const u = this.speed ? clamp(((now - this.arrival) * this.speed) / 250) : 1,
      t = f.tick - 1 + u;
    const groups = [this.bodies, this.legs, this.loads, this.skips, this.sparks, this.shadows];
    groups.forEach((g) => (g.mesh.count = 0));
    for (let a = 0; a < f.n; a++) {
      const n = f.node[a],
        p = this.prev?.node[a] ?? n;
      const x = mix(X[p], X[n], u) * 1.23 + ((a % 5) - 2) * 0.119,
        y = mix(workerHeight(p), workerHeight(n), u) + 0.32;
      if (a === this.follow && this.flight) this.flight.target.set(x, y, -3);
      const dir = (f.dir[a] * -Math.PI) / 4,
        dx = Math.cos(dir),
        dy = Math.sin(dir),
        z = -2.1 - (a % 5) * 0.48;
      const stride = this.reduced ? 0 : Math.sin(t * 4 + a);
      const work = f.st[a] === S.DIG || f.st[a] === S.MINE;
      this.shadows.add(x, y - 0.33, z, 2.8, 1.15, 1, 0x000000, 0, -Math.PI / 2);
      this.bodies.add(x - dx * 0.64, y - dy * 0.64, z, 0.89, 0.61, 0.55, 0xd87516, dir);
      this.bodies.add(x, y, z, 0.52, 0.43, 0.42, 0xffab2b, dir);
      this.bodies.add(
        x + dx * 0.49,
        y + dy * 0.49 + (work ? stride * 0.11 : 0),
        z,
        0.58,
        0.54,
        0.5,
        0xffbf48,
        dir,
      );
      for (const s of [-1, 1]) {
        for (let j = -1; j <= 1; j++) {
          const swing = stride * s * (j ? 1 : -1);
          const reach = j * 0.39 + swing * 0.13;
          // The two halves meet at a raised knee on either side of the thorax.
          const kneeX = x + dx * reach - dy * 0.12,
            kneeY = y + dy * reach + dx * 0.12;
          this.legs.link(x, y, z, kneeX, kneeY, z + s * 0.38, 0.078, 0xe79837);
          this.legs.link(
            kneeX,
            kneeY,
            z + s * 0.38,
            x + dx * reach * 1.45,
            y + dy * reach * 1.45 - 0.41 + Math.max(0, swing) * 0.15,
            z + s * 0.61,
            0.068,
            0xcc7727,
          );
        }
        this.legs.link(
          x + dx * 0.6,
          y + dy * 0.6,
          z,
          x + dx * 1.1,
          y + dy * 1.1 + 0.29,
          z + s * 0.29,
          0.06,
          0xf4ad43,
        );
      }
      if (f.load[a]) {
        const col = ore[f.load[a]];
        this.loads.add(x, y + 0.46, z + 0.39, 0.85, 0.78, 0.75, col, a + t * 0.12);
        this.sparks.add(x, y + 0.45, z + 0.75, 1.9, 1.9, 1, col);
      }
    }
    if (!this.reduced)
      this.sparkle.forEach(({ x, y, z }, i) => {
        const pulse = Math.max(0, Math.sin(t * 0.47 + i * 8.56)) ** 26;
        if (pulse > 0.12) {
          this.sparks.add(x, y, z, 0.42, 2.3 * pulse, 1, 0xffeabe);
          this.sparks.add(x, y, z, 2.1 * pulse, 0.32, 1, 0xffebbd);
        }
      });
    const skip = (y: number, l: number, c: number, gold = false) => {
      const x = shaft(y) + l,
        z = gold ? -1.5 : -3.3;
      this.skips.add(x, y, z, 2.4, 1.95, 1, gold ? 0xffae12 : 0x4f3930);
      this.skips.add(x, y + 0.9, z, 1.88, 0.58, 0.83, c);
      for (const s of [-1, 1])
        this.skips.add(x + s * 0.94, y, z + 0.57, 0.18, 1.9, 0.23, gold ? 0xfff1a1 : 0x956b47);
      for (const s of [-1, 1])
        this.skips.add(x, y + s * 0.76, z + 0.6, 2.65, 0.21, 0.25, gold ? 0xfff299 : 0xa8804a);
      if (gold) this.sparks.add(x, y, z + 0.9, 12, 12, 1, 0xffbd19);
    };
    I.train.forEach((q, l) => {
      if (!l || !I.rail[l]) return;
      const k = q.d ? clamp(1 - Math.abs((t - q.d) / Colony.trip(l) - 1)) : 0;
      skip(
        mix(sy(Y[STOPS[l]]), floor(RID.depot) + 1, k),
        (l - 3) * 0.76,
        q.load ? ore[q.load + 1] : 0x34231b,
      );
    });
    const age = I.payout ? t - I.payout.t : Infinity;
    if (age >= 0 && age < 260) skip(mix(sy(Y[STOPS[I.stage - 1]]), 1, clamp(age / 220)), 0, 0xffb510, true);
    groups.forEach((g) => g.flush());
    if (this.flight) {
      const { target, offset } = this.flight;
      const k = this.reduced ? 1 : 1 - Math.exp(-delta * 0.009);
      controls.target.lerp(target, k);
      const end = target.clone().add(offset);
      this.camera.position.lerp(end, k);
      if (
        this.follow < 0 &&
        this.camera.position.distanceTo(end) < 0.01 &&
        controls.target.distanceTo(target) < 0.01
      ) {
        this.camera.position.copy(end);
        controls.target.copy(target);
        this.flight = undefined;
      }
      this.camera.lookAt(controls.target);
    }
    if (!this.reduced) this.dust.position.set(Math.sin(t * 0.04), Math.sin(t * 0.07) * 1.7, 0);
    this.renderer.render(this.scene, this.camera);
    if (!this.running) {
      this.running = true;
      this.hooks.ready();
    }
  };
  destroy() {
    this.controls?.dispose();
    this.scene.environment?.dispose();
    this.scene.traverse((o) => {
      if (o instanceof T.DirectionalLight) o.shadow.dispose();
    });
    this.abort.abort();
    this.worker.terminate();
    this.resize?.disconnect();
    this.renderer?.setAnimationLoop(null);
    dispose(this.scene);
    this.glow.dispose();
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }
}
