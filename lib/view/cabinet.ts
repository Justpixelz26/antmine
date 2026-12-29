import * as T from "three";
import { REGIONS } from "../sim/world.ts";
import type { Info } from "./worker.ts";
import { paint, random, floor, shaft, wave } from "./terrain.ts";

const brass = 0xe9a449,
  wood = 0x754127,
  iron = 0x423936,
  black = 0x211914;
export const ore = [0x624738, 0xbe9267, 0xdec5a4, 0xff7531, 0xabc8d2, 0x31a5ff, 0xb484ff, 0xffc340];
export function batch(
  root: T.Object3D,
  geo: T.BufferGeometry,
  n: number,
  mat: T.Material = new T.MeshStandardMaterial({ roughness: 0.67 }),
) {
  const mesh = new T.InstancedMesh(geo, mat, n),
    dummy = new T.Object3D(),
    color = new T.Color(),
    axis = new T.Vector3(1, 0, 0),
    direction = new T.Vector3();
  if (mat instanceof T.MeshStandardMaterial) {
    mesh.receiveShadow = true;
    mesh.castShadow = root instanceof T.Group;
  }
  mesh.count = 0;
  mesh.frustumCulled = false;
  root.add(mesh);
  return {
    mesh,
    add(x: number, y: number, z: number, w: number, h: number, d: number, c: number, angle = 0, tilt = 0) {
      if (mesh.count >= n) return;
      dummy.position.set(x, y, z);
      dummy.rotation.set(tilt, 0, angle, "ZXY");
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count, dummy.matrix);
      mesh.setColorAt(mesh.count++, color.set(c));
    },
    link(x: number, y: number, z: number, u: number, v: number, w: number, width: number, c: number) {
      if (mesh.count >= n) return;
      direction.set(u - x, v - y, w - z);
      dummy.position.set((x + u) / 2, (y + v) / 2, (z + w) / 2);
      dummy.scale.set(direction.length(), width, width);
      dummy.quaternion.setFromUnitVectors(axis, direction.normalize());
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count, dummy.matrix);
      mesh.setColorAt(mesh.count++, color.set(c));
    },
    flush() {
      if (!mesh.count) return;
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.addUpdateRange(0, mesh.count * 3);
        mesh.instanceColor.needsUpdate = true;
      }
    },
  };
}
export function halo() {
  return paint(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    ["#ffffffff", "#ffffff80", "#ffffff30", "#ffffff0d", "#ffffff00"].forEach((v, i) =>
      g.addColorStop([0, 0.09, 0.3, 0.65, 1][i], v),
    );
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
}
function scenery() {
  return paint(2048, 320, (c) => {
    const rand = random(30),
      g = c.createRadialGradient(970, 338, 12, 970, 338, 1000);
    g.addColorStop(0, "#ffb961");
    g.addColorStop(0.24, "#aa572d");
    g.addColorStop(0.56, "#502d20");
    g.addColorStop(1, "#170f0c");
    c.fillStyle = g;
    c.fillRect(0, 0, 2048, 320);
    const sky = c.createLinearGradient(0, 0, 0, 320);
    sky.addColorStop(0, "#100d0cee");
    sky.addColorStop(0.8, "#180e0600");
    c.fillStyle = sky;
    c.fillRect(0, 0, 2048, 320);
    for (let l = 0; l < 4; l++) {
      let jitter = 0;
      c.fillStyle = ["#46251e66", "#38201bc0", "#231815", "#15120e"][l];
      c.beginPath();
      c.moveTo(0, 320);
      const ridge = [];
      for (let i = 0; i <= 2048; i++) {
        jitter = 0.97 * jitter + (rand() - 0.5) * 4;
        const y =
          116 +
          l * 55 +
          32 * Math.sin(i * 0.009 + l * 3) +
          Math.cos(i * 0.02 + l) * 13 +
          jitter +
          34 * Math.sin(i * 0.003 - 1.6);
        ridge.push(y);
        c.lineTo(i, y);
      }
      c.lineTo(2048, 320);
      c.fill();
      if (l >= 2)
        for (let j = 0; j < 510; j++) {
          let x = Math.floor(rand() * 2048),
            y = ridge[x] + 6,
            h = (rand() ** 3 * 85 + 15) * (l === 2 ? 0.48 : 1);
          c.fillRect(x - 1, y - h, 2, h);
          for (let a = 1; a < 18; a++) {
            const w = ((0.04 + rand() * 0.13) * h * a) / 18,
              b = y - h + (h * a) / 19;
            c.beginPath();
            c.moveTo(x, b - h * 0.15);
            c.lineTo(x - w, b + rand() * 7);
            c.lineTo(x + w, b + rand() * 7);
            c.fill();
          }
        }
    }
    for (let i = 0; i < 68000; i++) {
      c.fillStyle = rand() < 0.5 ? "#ffffff09" : "#00000014";
      c.fillRect(rand() * 2048, rand() * 320, 1, 1);
    }
  });
}
export function cabinet(scene: T.Scene, glow: T.Texture) {
  const rand = random(642),
    surface = batch(scene, new T.BoxGeometry(), 5500),
    box = surface.add,
    rock = batch(scene, new T.DodecahedronGeometry(0.5), 2200).add;
  surface.mesh.castShadow = true;
  const ring = batch(scene, new T.TorusGeometry(0.5, 0.065, 6, 32), 100).add;
  const light = batch(scene, new T.SphereGeometry(0.5, 8, 6), 200, new T.MeshBasicMaterial()).add;
  function plane(w: number, h: number, y: number, z: number, map: T.Texture, transparent = false) {
    const p = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map, transparent, depthWrite: !transparent }),
    );
    p.position.set(0, y, z);
    scene.add(p);
    return p;
  }
  const studio = paint(512, 256, (c) => {
    c.fillStyle = "#281e1b";
    c.fillRect(0, 0, 512, 256);
    for (const [x, y, w, h] of [
      [10, 60, 28, 105],
      [165, 30, 120, 32],
      [344, 55, 18, 114],
      [390, 74, 65, 62],
    ]) {
      c.fillStyle = "#ffe8cd";
      c.fillRect(x, y, w, h);
    }
  });
  studio.mapping = T.EquirectangularReflectionMapping;
  scene.environment = studio;
  scene.environmentIntensity = 0.55;
  const panorama = scenery();
  plane(160, 26, 9, -26.5, panorama);
  // Return the sunset around the inside corners, visible through the front.
  for (const s of [-1, 1]) {
    const g = new T.PlaneGeometry(28, 21);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (s < 0 ? 0 : 0.86) + uv.getX(i) * 0.14);
    const side = new T.Mesh(g, new T.MeshBasicMaterial({ map: panorama }));
    side.rotation.y = (-s * Math.PI) / 2;
    side.position.set(s * 79.2, 10, -12);
    scene.add(side);
  }
  box(0, -35, -27.5, 161, 114, 1.6, black);
  const grain = paint(1024, 128, (c) => {
    c.fillStyle = "#583326";
    c.fillRect(0, 0, 1024, 128);
    for (let j = 0; j < 1300; j++) {
      c.fillStyle = rand() < 0.5 ? "#18090344" : "#df915524";
      c.fillRect(rand() * 1200 - 200, rand() * 128, rand() * 410, rand() * 1.5);
    }
  });
  const oak = batch(
    scene,
    new T.BoxGeometry(),
    48,
    new T.MeshStandardMaterial({
      map: grain,
      bumpMap: grain,
      bumpScale: 0.065,
      roughness: 0.41,
    }),
  );
  oak.mesh.castShadow = true;
  const trim = batch(
    scene,
    new T.BoxGeometry(),
    120,
    new T.MeshStandardMaterial({
      metalness: 0.79,
      roughness: 0.33,
    }),
  ).add;
  const pane = new T.MeshPhysicalMaterial({
    color: 0xd8eeff,
    metalness: 0,
    roughness: 0.085,
    transmission: 0.92,
    ior: 1.48,
    thickness: 0.16,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    specularIntensity: 1.1,
  });
  function glassPanel(x: number, z: number, w: number, d: number, material = pane) {
    const panel = new T.Mesh(new T.BoxGeometry(w, 109, d), material);
    panel.position.set(x, -34.5, z);
    scene.add(panel);
  }
  glassPanel(0, 2, 159, 0.32);
  glassPanel(0, -26.2, 159, 0.26);
  const sidePane = pane.clone();
  sidePane.opacity = 0.19;
  for (const s of [-1, 1]) {
    glassPanel(s * 79.5, -12, 0.4, 29, sidePane);
    for (const z of [-26.8, 2.5]) {
      oak.add(s * 80, -35, z, 2.7, 114, 2.5, 0xc6aca0);
      trim(s * 79, -35, z + 1.3, 0.23, 110, 0.23, brass);
      trim(s * 81.4, -35, z, 0.2, 110, 0.28, brass);
      for (const y of [18, -87]) {
        trim(s * 80, y, z, 3.16, 4.2, 2.88, 0xb78041);
        trim(s * 77.6, y, z + 1.43, 6.4, 0.85, 0.25, brass);
        rock(s * 80, y, z + 1.61, 0.68, 0.68, 0.3, black);
      }
      oak.add(s * 73, -96, z * 0.75 - 3, 10, 3, 6, 0xb79680);
      trim(s * 73, -97.4, z * 0.75 - 3, 10.25, 0.45, 6.25, brass);
    }
  }
  for (const [y, h] of [
    [21, 3.3],
    [-91, 5.4],
  ]) {
    oak.add(0, y, -12, 163, h, 32, 0xffeee0);
    for (const s of [-1, 1]) {
      oak.add(0, y + s * h * 0.52, -12, 164, 0.54, 33, 0xba9380);
      trim(0, y + s * h * 0.41, -12, 163.3, 0.19, 32.38, brass);
    }
  }
  oak.add(0, -94.4, -12, 166, 1.4, 35, 0xcfab95);
  trim(0, -95, -12, 166.2, 0.2, 35.2, brass);
  trim(0, -91, 4.43, 22.4, 4.5, 0.82, brass);
  const plaque = paint(880, 174, (c) => {
    const g = c.createLinearGradient(0, 0, 850, 174);
    ["#986127", "#e2a651", "#ffdc8e", "#c78a3a", "#925924"].forEach((s, i) => g.addColorStop(i / 4, s));
    c.fillStyle = g;
    c.fillRect(0, 0, 880, 174);
    for (let i = 0; i < 1200; i++) {
      c.fillStyle = rand() < 0.5 ? "#fff2" : "#0001";
      c.fillRect(rand() * 880, rand() * 174, rand() * 210, 0.65);
    }
    c.strokeStyle = "#72411e";
    c.lineWidth = 4;
    c.strokeRect(9, 9, 862, 156);
    c.font = '900 132px "Gabarito Variable", sans-serif';
    c.fillStyle = "#362014";
    c.textAlign = "center";
    c.fillText("antmine", 440, 126);
    for (const x of [52, 828]) {
      c.beginPath();
      c.arc(x, 87, 12, 0, 7);
      c.fill();
    }
  });
  const face = new T.Mesh(
    new T.PlaneGeometry(22, 4.35),
    new T.MeshStandardMaterial({
      map: plaque,
      metalness: 0.58,
      roughness: 0.38,
      bumpMap: plaque,
      bumpScale: 0.12,
    }),
  );
  face.position.set(0, -91, 4.86);
  scene.add(face);
  const glass = plane(
    158,
    108,
    -34.5,
    2.21,
    paint(1024, 768, (c) => {
      const g = c.createLinearGradient(0, 0, 1024, 520);
      [
        [0, 0.1],
        [0.2, 0.014],
        [0.24, 0.044],
        [0.241, 0.009],
        [0.47, 0],
        [0.74, 0.002],
        [0.741, 0.04],
        [0.86, 0.007],
        [1, 0.043],
      ].forEach(([t, a]) => g.addColorStop(t, "rgba(255,242,219," + a + ")"));
      c.fillStyle = g;
      c.fillRect(0, 0, 1024, 768);
    }),
    true,
  );
  glass.renderOrder = 4;
  // Surface, timber hoist, wheel, pulleys and cable stays.
  const trees = batch(scene, new T.ConeGeometry(0.5, 1, 7), 660).add;
  for (let j = 0; j < 160; j++) {
    const x = rand() * 148 - 74,
      z = -24 + rand() * 8;
    const h = 1.6 + rand() ** 2 * (Math.abs(x) > 36 ? 11 : 4);
    if (j % 4 === 0) rock(x * 0.92, 0, -23, 18, 7 + rand() * 13, 5, 0x402620, rand() - 0.5);
    for (let l = 0; l < 3; l++)
      trees(
        x,
        h * (0.33 + l * 0.22),
        z,
        h * (0.45 - l * 0.08),
        h * 0.62,
        h * 0.36,
        z < -20 ? 0x382119 : 0x1d1b13,
      );
  }
  for (let i = 0; i < 135; i++) {
    const x = rand() * 144 - 72;
    if (Math.abs(x) < 8) continue;
    const h = 0.8 + rand() * (Math.abs(x) > 38 ? 4 : 1.8);
    rock(x, 0, -9 - rand() * 7, 5 + rand() * 8, h, 7, 0x63381b);
    rock(x, h * 0.19, -10 - rand() * 4, 5, h * 0.7, 6, 0x596326);
  }

  for (let j = 0; j < 1800; j++) {
    const x = rand() * 158 - 79,
      h = 0.18 + rand() ** 2 * 1.33;
    box(
      x,
      h * 0.35,
      -rand() * 8,
      0.09,
      h,
      0.09,
      [0x656029, 0xb39d44, 0x786d32, 0x43461e][j % 4],
      rand() - 0.5,
    );
  }
  for (let j = 0; j < 520; j++) {
    const x = rand() * 156 - 78,
      h = rand() ** 3 * (Math.abs(x) > 53 ? 3 : 1);
    rock(x, h * 0.32, -rand() * 5, h * 1.5 + 0.25, h + 0.2, h, [0x513120, 0x70482c, 0x392319][j % 3], rand());
  }
  const beam = (x: number, y: number, u: number, v: number, w: number, z: number, c = wood) =>
    box((x + u) / 2, (y + v) / 2, z, Math.hypot(v - y, u - x), w, w, c, Math.atan2(v - y, u - x));
  for (const z of [-6, -1]) {
    for (const s of [-1, 1]) {
      beam(1 + s * 6, 0, 1 + s * 2.8, 14, 1, z);
      beam(1 + s * 5, 1, 1 - s * 3, 11, 0.45, z);
      beam(1 + s * 3, 13, 1 + s * 25, 0.4, 0.12, z, black);
    }
    for (const y of [5, 10, 12, 14]) box(1, y, z, 10, 0.53, 1, wood);
  }
  box(1, 12, -3.5, 11, 0.5, 7, iron);
  for (let x = -4; x <= 6; x += 2) box(x, 13, -0.3, 0.16, 2, 0.2, brass);
  box(1, 14, -0.3, 10, 0.16, 0.2, brass);
  ring(1, 15, -3, 5, 5, 5, iron);
  for (let i = 0; i < 6; i++) box(1, 15, -3, 5, 0.16, 0.2, iron, i * 0.524);
  beam(-1, 16, -19, 4, 0.13, -2, black);
  function bulb(x: number, y: number, z: number, size = 5, color = 0xff9027) {
    light(x, y, z, 0.48, 0.55, 0.46, 0xfff7c3);
    const sprite = new T.Sprite(
      new T.SpriteMaterial({ map: glow, blending: T.AdditiveBlending, depthWrite: false, color }),
    );
    sprite.position.set(x, y, z + 0.4);
    sprite.scale.setScalar(size);
    scene.add(sprite);
  }
  bulb(-3, 11.6, 0, 9);
  bulb(5, 11.6, 0, 9);
  for (const [x, w, h] of [
    [-22, 13, 5],
    [17, 8, 3.7],
  ]) {
    box(x, h * 0.5, -4, w, h, 5, wood);
    for (let i = -w / 2; i <= w / 2; i += 0.7) box(x + i, h * 0.5, -1.45, 0.12, h, 0.25, black);
    box(x, h, -4, w + 1, 0.6, 6, iron, -0.08);
    for (let i = -1; i <= 1; i++) {
      box(x + i * 2, h * 0.55, -1.3, 1.3, 1.4, 0.3, 0xffbb4c);
      bulb(x + i * 2, h * 0.55, -1, 5);
    }
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = s * (30 + i * 7);
      box(x, 3, -4, 0.29, 6, 0.3, wood);
      for (let j = 0; j < 8; j++) {
        const p = (u: number) => 6 - 1.28 * Math.sin((u * Math.PI) / 8);
        beam(x + s * j * 0.875, p(j), x + s * (j + 1) * 0.875, p(j + 1), 0.09, -4, black);
        if (j === 4) bulb(x + s * j * 0.875, p(j) - 0.3, -4);
      }
    }
  }
}
export function fittings(root: T.Group, I: Info, glow: T.Texture) {
  const smooth = batch(root, new T.SphereGeometry(0.5, 14, 10), 60).add;
  const r = random(740),
    box = batch(root, new T.BoxGeometry(), 3000).add,
    rock = batch(root, new T.DodecahedronGeometry(0.5), 1600).add;
  const wheel = batch(root, new T.TorusGeometry(0.5, 0.09, 5, 24), 360).add;
  const lamps = batch(root, new T.SphereGeometry(0.5, 6, 5), 500, new T.MeshBasicMaterial()).add;
  const halos = batch(
    root,
    new T.PlaneGeometry(),
    500,
    new T.MeshBasicMaterial({
      map: glow,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  ).add;
  function lamp(x: number, y: number, s = 5, c = 0xff8629, z = -1) {
    lamps(x, y, z, 0.41, 0.46, 0.4, 0xfff2bd);
    halos(x, y, z + 0.25, s, s, 1, c);
  }
  const fire = batch(
    root,
    new T.BoxGeometry(),
    90,
    new T.MeshStandardMaterial({
      color: 0xff7e20,
      emissive: 0xff4204,
      emissiveIntensity: 2.4,
    }),
  ).add;
  function lantern(x: number, y: number, z: number, power: number, color = 0xffa34e) {
    const point = new T.PointLight(color, power, 23, 1.7);
    point.position.set(x, y, z);
    root.add(point);
  }
  lantern(1, -4, -4, 75);
  lantern(1, 9, -6, 125);
  const bottom = I.stage ? floor(REGIONS.findIndex((v) => v.id === "spine" + I.stage)) : 0;
  lantern(shaft(bottom + 4), bottom + 4, -4, 110);
  for (let y = 0; y > bottom; y -= 2) {
    const x = shaft(y),
      a = Math.atan2(shaft(y - 2) - x, 2);
    for (const s of [-1, 1]) {
      box(x + s * 2.9, y - 1, -3, 0.36, 2.6, 0.46, wood, a);
      if (I.rail[Math.floor(-y / 14.55)]) box(x + s * 0.95, y - 1, -1, 0.1, 2.7, 0.1, 0xb9a283, a);
    }
    box(x - 2, y, -5, 1.4, 0.16, 0.32, brass);
    for (const s of [-1, 1]) box(x - 2 + s * 0.68, y - 1, -5, 0.18, 2.5, 0.23, wood, a);
    if (y % 4 === 0) {
      box(x, y, -3, 7.4, 0.4, 0.55, wood);
      lamp(x + (y % 8 ? 2.5 : -2.5), y - 0.5, 6);
    }
  }
  REGIONS.forEach((v, i) => {
    if (v.kind === "spine" || !I.open[i]) return;
    const x = v.cx * 1.23,
      y = floor(i),
      w = v.w * 1.23,
      h = v.h * 0.56;
    const c = v.id.startsWith("copper")
      ? 3
      : v.id.startsWith("iron")
        ? 4
        : v.id.startsWith("cobalt")
          ? 5
          : v.id.startsWith("crystal")
            ? 6
            : 2;
    const end = Math.abs(x) + w * 0.36,
      start = v.parent?.startsWith("spine") ? 5 : Math.abs(x) - w * 0.56;
    for (let a = start; x !== 0 && a < end; a += 7) {
      const u = a * Math.sign(x || 1),
        b = y + (a < Math.abs(x) - w * 0.5 ? 2.1 + wave(u, i) : h - 0.65);
      box(u, b + 0.25, -1.8, 0.14, 0.65, 0.18, black);
      lamp(u, b - 0.12, 6.6);
      if (a + 7 < end) {
        const next =
          a + 7 < Math.abs(x) - w * 0.5 ? y + 2.1 + wave(u + 7 * Math.sign(x || 1), i) : y + h - 0.65;
        for (let j = 0; j < 4; j++) {
          const line = (k: number) => b + 0.31 + ((next - b) * k) / 4 - 0.56 * Math.sin((k * Math.PI) / 4);
          const d = line(j + 1) - line(j),
            s = Math.sign(x || 1);
          box(
            u + s * (j + 0.5) * 1.75,
            line(j) + d / 2,
            -1.74,
            Math.hypot(1.75, d),
            0.09,
            0.09,
            black,
            Math.atan2(d, s * 1.75),
          );
        }
      }
      if (a >= Math.abs(x) - w * 0.45) {
        box(u, b + 0.1, -9, 0.54, 0.38, 13, wood);
        box(u, (y + b) / 2, -15, 0.6, b - y, 0.65, wood);
        for (const s of [-1, 1]) box(u + s * 0.61, b - 0.5, -4, 1.85, 0.26, 0.43, wood, s * 0.75);
        box(u, b * 0.5 + y * 0.5, -4, 0.42, b - y, 0.5, wood);
        box(u, b + 0.12, -4, 6.95, 0.35, 0.45, wood);
      }
    }
    if (v.id === "railyard" || v.id === "mega") {
      for (let u = -w * 0.4; u < w * 0.42; u += 9) {
        box(u, y + h / 2, -6, 0.53, h, 0.6, wood);
        box(u, y + h - 0.26, -6, 9, 0.46, 0.7, wood);
        lamp(u, y + h - 0.84, 6, 0xffa137, -5.7);
      }
    }
    if (v.kind === "vein") {
      const crystals = batch(
        root,
        new T.OctahedronGeometry(0.5),
        80,
        new T.MeshStandardMaterial({
          roughness: 0.29,
          metalness: 0.35,
          emissive: ore[c],
          emissiveIntensity: 0.46,
        }),
      ).add;
      const count = I.seam[i] ? Math.min(55, 12 + Math.sqrt(I.seam[i]) * 2) : 0;
      for (let j = 0; j < count; j++) {
        const u = (r() - 0.5) * w * 0.77,
          a = 0.45 + r() * 1.38,
          b = y + 0.48 + r() ** 2 * (h - 1.4) * (1 - Math.abs(u) / w);
        const z = -5 - r() * 5;
        rock(x + u, y + a * 0.26, z, a * 1.7, a, a, 0x604538, r());
        crystals(x + u, y + a * 0.58, z, a, a * 1.65, a, j % 7 === 0 ? ore[7] : ore[c], r() - 0.5, r());
        if (j % 3 === 0) crystals(x + u, b, -18, a * 1.6, a, 3, ore[c], r(), r());
        if (j % 11 === 0) {
          lamps(x + u, b + 0.34, -1.6, 0.21, 0.18, 0.2, 0xfff9db);
          halos(x + u, b + 0.34, -1.48, 1.2, 1, 1, 0xffecd6);
        }
        if (j % 6 === 0) {
          lamps(x + u, b + 0.3, -1.37, 0.22, 0.29, 0.22, ore[c]);
          halos(x + u, b, -1.28, 2, 2, 1, ore[c]);
        }
      }
      return;
    }
    if (!I.built[i]) return;
    if (v.id === "queen") {
      lantern(x, y + 3, -5, 135, 0xffb364);
      halos(x, y + 2, -2, 24, 11, 1, 0xff9029);
      for (let j = 0; j < 32; j++)
        smooth(x + 3 + r() * 8, y + 0.41 + r() ** 3 * 0.67, -4 - r() * 3, 1.23, 0.74, 0.85, 0xffedbc, r());
      for (let j = 0; j < 3; j++)
        smooth(x - 8 + j * 2.7, y + 1.53, -4, j ? 2.3 : 4.7, j ? 1.75 : 2.75, 2, brass);
      for (const s of [-1, 1]) {
        for (let j = -1; j <= 1; j++)
          box(x - 5 + j, y + 0.88, -3.38 + s * 0.6, 0.13, 2.3, 0.15, brass, s * 0.66 + j * 0.49);
        box(x - 1.2, y + 2.1, -3.32, 0.12, 2, 0.12, brass, -0.8 + s * 0.27);
      }
      smooth(x - 2.2, y + 1.7, -3.08, 0.4, 0.4, 0.4, black);
    } else if (v.id === "refinery" || v.id === "workshop") {
      for (let j = -1; j <= 1; j++) {
        const u = x + j * 8;
        if (!j) lantern(u, y + 2, -4, 145, 0xff631e);
        for (let row = 0; row < 5; row++)
          for (let k = 0; k < 4; k++)
            box(
              u + (k - 1.5) * 1.24,
              y + 2.53 + row * 0.44,
              -1,
              1.19,
              0.4,
              0.33,
              row % 2 ? 0x7a3724 : 0x9d5030,
            );
        for (let k = 0; k < 9; k++) lamps(u + r() * 3 - 1.5, y + 0.5 + r(), -0.49, 0.19, 0.2, 0.22, 0xffb025);
        box(u, y + h * 0.4, -3, 5, h * 0.8, 4, iron);
        box(u, y + h * 0.85, -3, 2, h * 0.38, 2, black);
        for (let a = 0; a < 5; a++) fire(u, y + 0.5 + a * 0.42, -0.91, 3.6 - a * 0.25, 0.41, 0.15, 0xff6b09);
        for (let a = 0; a < 4; a++) box(u, y + 2.5 + a * 0.65, -0.77, 5.2, 0.12, 0.22, 0xa06534);
        for (let a = -2; a <= 2; a++) box(u + a * 0.6, y + 1.18, -0.63, 0.1, 1.68, 0.16, black);
        box(u, y + 0.35, -0.54, 4.6, 0.4, 0.5, black);
        lamp(u, y + 1.4, 12, 0xff5409, 0);
        lamp(u, y + 1, 6, 0xff9a13, 0);
      }
    } else if (v.id === "mess") {
      for (let j = 0; j < 55; j++) {
        const u = x + (r() - 0.5) * w * 0.78,
          b = y + 0.7 + r() * 1.8;
        box(u, (b + y) / 2, -3, 0.16, b - y, 0.2, 0xdbbc80);
        rock(u, b, -3, 1.3, 0.71, 0.95, 0x9bb466);
      }
    } else {
      for (const z of [-1.2, -4.6]) box(x, y + 0.15, z, w * 0.86, 0.24, 0.24, 0xbfa48b);
      for (let j = -w * 0.41; j < w * 0.42; j += 2) box(x + j, y + 0.05, -3, 0.42, 0.16, 4.6, wood);
      for (let j = -2; j <= 2; j++) {
        const u = x + j * w * 0.16,
          b = v.kind === "drill" || v.id === "mega";
        box(u, y + 1.86, -3, 4, 2.1, 3, j % 2 ? iron : wood);
        box(u, y + 2.88, -3, 4.35, 0.24, 3.35, iron);
        box(u, y + 0.98, -3, 4.18, 0.28, 3.3, black);
        for (let k = -1; k <= 1; k += 2) {
          box(u + k * 1.65, y + 1.89, -1.4, 0.24, 2.05, 0.3, brass);
          for (const z of [-1.2, -4.6]) {
            wheel(u + k * 1.35, y + 0.78, z, 1, 1, 1, black);
            rock(u + k * 1.35, y + 0.78, z, 0.69, 0.69, 0.4, iron);
          }
        }
        if (b) {
          wheel(u, y + 3, -1.3, 4, 4, 4, brass);
          for (let k = 0; k < 4; k++) box(u, y + 3, -1, 4, 0.25, 0.5, iron, k * 0.785);
        } else
          for (let k = 0; k < 8; k++)
            rock(u + r() * 3 - 1.5, y + 2.8 + r(), -2, 1.25, 1, 1, ore[2 + ((j + 3) % 6)], r());
      }
    }
  });
}
