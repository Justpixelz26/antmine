import * as T from "three";
import { REGIONS, CELLS, X, Y, rowOf, shaftX } from "../sim/world.ts";

export const sy = (y: number) => (24 - y) * 0.56;
export const floor = (i: number) => sy(rowOf(REGIONS[i].floor));
export const shaft = (y: number) => shaftX(24 - y / 0.56) * 1.23;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const rand = random(155),
  table = Float32Array.from({ length: 65536 }, () => rand() - 0.5);
function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    k = i + j * 257;
  return (
    (table[k & 65535] * (1 - a) + table[(k + 1) & 65535] * a) * (1 - b) +
    (table[(k + 257) & 65535] * (1 - a) + table[(k + 258) & 65535] * a) * b
  );
}
export function paint(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function strata() {
  const r = random(2026);
  return paint(2048, 1280, (c) => {
    const im = c.createImageData(2048, 1280);
    for (let j = 0; j < 1280; j++)
      for (let i = 0; i < 2048; i++) {
        const x = i / 14,
          y = j / 14,
          depth =
            y + 3 * noise(x * 0.06, y * 0.07) + noise(x * 0.19, y * 0.12) + 0.42 * noise(x * 0.7, y * 0.4);
        const band = noise(x * 0.016, depth * 0.4),
          s = noise(x * 0.12, depth * 1.5);
        const v =
          1 +
          band * 0.64 +
          s * 0.14 +
          noise(x * 0.4, y * 0.5) * 0.26 +
          noise(x * 1.4, y * 1.6) * 0.2 +
          noise(x * 5, y * 5) * 0.26 +
          (r() - 0.5) * 0.44;
        const k = (j * 2048 + i) * 4,
          d = clamp(depth / 90);
        im.data[k] = (126 - 59 * d + band * 27) * v;
        im.data[k + 1] = (76 - 29 * d + s * 12) * v;
        im.data[k + 2] = (43 - 5 * d) * v;
        im.data[k + 3] = 255;
      }
    c.putImageData(im, 0, 0);
    for (let i = 0; i < 32000; i++) {
      const x = r() * 2048,
        y = r() * 1280,
        a = 0.6 + Math.pow(r(), 9) * 6,
        b = a * (0.35 + r() * 0.62);
      c.save();
      c.translate(x, y);
      c.rotate(r() - 0.5);
      c.beginPath();
      for (let j = 0; j < 7; j++) {
        let p = j * 0.898,
          u = 0.65 + r() * 0.5;
        c.lineTo(a * u * Math.cos(p), b * u * Math.sin(p));
      }
      c.closePath();
      c.fillStyle = "rgba(14,6,4,.52)";
      c.fill();
      c.translate(0, 0);
      const g = c.createLinearGradient(0, -b, 0, b);
      g.addColorStop(0, r() < 0.18 ? "#ffc887" : "#99694b");
      g.addColorStop(0.29, "#614431");
      g.addColorStop(1, "#170f0d");
      c.globalAlpha = 0.23 + r() * 0.5;
      c.fillStyle = g;
      c.fill();
      c.restore();
    }
  });
}
export const wave = (x: number, i: number) => 0.43 * Math.sin(x * 0.24 + i) + 0.24 * Math.sin(x * 0.47 + i);
export function walkway(x: number, i: number) {
  const r = REGIONS[i];
  const d = (x - r.cx * 1.23) / (r.w * 0.61);
  return floor(i) + wave(x, i) * (1 - clamp((1 - d * d) * 2.2));
}
export function terrain() {
  const map = strata();
  const grain = paint(512, 512, (c) => {
    const pixels = c.createImageData(512, 512);
    for (let j = 0; j < 512; j++)
      for (let i = 0; i < 512; i++) {
        const k = (i + j * 512) * 4;
        const v = noise(i * 0.21, j * 0.27) * 100 + noise(i, j) * 85 + noise(i * 0.035, j * 0.15) * 65;
        pixels.data.set([127 + v, 210 + v * 0.42, 0, 255], k);
      }
    c.putImageData(pixels, 0, 0);
  });
  grain.colorSpace = T.NoColorSpace;
  grain.wrapS = grain.wrapT = T.RepeatWrapping;
  grain.repeat.set(6, 4);
  const mesh = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshStandardMaterial({
      map,
      vertexColors: true,
      bumpMap: grain,
      bumpScale: 0.19,
      roughnessMap: grain,
      roughness: 1,
    }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  let previous = "";
  function update(open: Uint8Array) {
    const bounds = excavationBounds(open);
    // Several cells can be dug without moving the visible work face.
    const key = JSON.stringify(bounds);
    if (key === previous) return false;
    previous = key;
    mesh.geometry.dispose();
    mesh.geometry = soilGeometry(bounds);
    return true;
  }
  return { mesh, update };
}
export function excavationBounds(open: Uint8Array) {
  return CELLS.map((cells) => {
    let left = Infinity,
      right = -Infinity,
      low = 0;
    for (const n of cells)
      if (open[n]) {
        left = Math.min(left, X[n] * 1.23);
        right = Math.max(right, X[n] * 1.23);
        low = Math.min(low, sy(Y[n]));
      }
    return { left, right, low };
  });
}
export const ASIC = { x: 65, y: -16, width: 21, height: 10 };
export function soilGeometry(bounds: ReturnType<typeof excavationBounds>) {
  const nx = 320,
    ny = 228,
    stride = nx + 1;
  const mask = new Float32Array(stride * (ny + 1));
  const px = (k: number) => ((k % stride) * 158) / nx - 79;
  const py = (k: number) => (-Math.floor(k / stride) * 91) / ny;
  mask.fill(-2);
  REGIONS.forEach((r, i) => {
    const spine = r.kind === "spine",
      f = floor(i),
      cx = r.cx * 1.23;
    const { left, right, low } = bounds[i];
    if (left > right) return;
    const h = r.h * 0.56;
    for (
      let j = Math.max(0, Math.floor(((-f - h - 2) * ny) / 91));
      j <= Math.min(ny, Math.ceil(((-Math.min(f, low) + 2) * ny) / 91));
      j++
    ) {
      const y = (-j * 91) / ny;
      for (
        let a = Math.max(0, Math.floor(((left + 76) * nx) / 158));
        a <= Math.min(nx, Math.ceil(((right + 82) * nx) / 158));
        a++
      ) {
        const k = j * (nx + 1) + a,
          x = px(k);
        let m = 0;
        if (spine) m = Math.min(4.6 - Math.abs(x - shaft(y)), y - low + 1.6, -f - y + h);
        else {
          const d = Math.abs((x - cx) / (r.w * 0.61)),
            room = clamp((1 - d * d) * 2.2);
          const base = walkway(x, i);
          const roof = base + 2.85 + (h - 2.35) * room + noise(x * 0.29, i) * 0.84;
          m = Math.min(y - base + 0.16, roof - y, x - left + 1.45, right + 1.45 - x);
        }
        mask[k] = Math.max(mask[k], m + noise(x * 0.61, y * 0.84) * 0.39 + 0.08);
      }
    }
  });
  // Permanent equipment bay outside the worker grid, with a service duct to the depot.
  for (let k = 0; k < stride * 50; k++) {
    const x = px(k), y = py(k);
    if (x < 44) continue;
    const dx = Math.abs(x - ASIC.x);
    const bay = Math.min(ASIC.width / 2 - dx, y - ASIC.y,
      ASIC.y + ASIC.height - y - 0.025 * dx * dx);
    const duct = Math.min(x - 44, 58 - x, 0.85 - Math.abs(y + 7.1));
    mask[k] = Math.max(mask[k], Math.max(bay, duct) + noise(x, y) * 0.35);
  }
  // Split each triangle at the excavation contour. Its two pieces become
  // the face and the back of the cavity, joined by rough concentric rims.
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const vertex = (x: number, y: number, z: number, shade: number, u = (x + 79) / 158, v = 1 + y / 91) => {
    positions.push(x, y, z);
    colors.push(shade, shade * 0.94, shade * 0.87);
    uv.push(u, v);
    return positions.length / 3 - 1;
  };
  const surface = (x: number, y: number) => noise(x * 0.18, y * 0.24) * 0.85 + noise(x * 0.9, y * 0.8) * 0.41;
  for (let k = 0; k < mask.length; k++) {
    const x = px(k),
      y = py(k),
      recessed = mask[k] > 0;
    const rough = surface(x, y);
    vertex(x, y, recessed ? -19 + rough * 2 : rough, recessed ? 0.24 : 0.72 + rough * 0.34);
  }
  const rims = new Map<number, number>();
  const depths = [0, 0.65, 2, 5, 9, 14, 17, 19];
  function rim(a: number, b: number) {
    const key = Math.min(a, b) * mask.length + Math.max(a, b);
    const cached = rims.get(key);
    if (cached !== undefined) return cached;
    const t = clamp(mask[a] / (mask[a] - mask[b]), 0.04, 0.96);
    const x = T.MathUtils.lerp(px(a), px(b), t),
      y = T.MathUtils.lerp(py(a), py(b), t);
    const id = positions.length / 3;
    rims.set(key, id);
    for (const d of depths) {
      const relief = Math.sin((Math.PI * d) / 19);
      const dx = relief * noise(x * 0.4 + d, y * 0.5) * 0.85;
      const dy = relief * noise(x * 0.25, y * 0.42 + d) * 0.5;
      vertex(
        x + dx,
        y + dy,
        -d + surface(x, y) * (1 + d / 19),
        0.78 - (0.54 * d) / 19,
        (x + 79 + d * 0.67) / 158,
        1 + (y - d * 0.75) / 91,
      );
    }
    return id;
  }
  function triangle(a: number, b: number, c: number) {
    const A = mask[a] > 0,
      B = mask[b] > 0,
      C = mask[c] > 0;
    if (A === B && B === C) {
      indices.push(a, b, c);
      return;
    }
    // Rotate to put the lone vertex first, preserving winding.
    if (A === B) [a, b, c] = [c, a, b];
    else if (A === C) [a, b, c] = [b, c, a];
    const u = rim(a, b),
      v = rim(a, c),
      last = depths.length - 1;
    const front = mask[a] <= 0,
      i = front ? 0 : last,
      j = last - i;
    indices.push(a, u + i, v + i, u + j, b, c, u + j, c, v + j);
    for (let l = 0; l < last; l++) {
      const p = (front ? u : v) + l,
        q = (front ? v : u) + l;
      indices.push(p, p + 1, q, q, p + 1, q + 1);
    }
  }
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++) {
      const k = x + y * stride;
      triangle(k, k + stride, k + 1);
      triangle(k + 1, k + stride, k + stride + 1);
    }
  // Continue the strata around the sides and across the surface to the rear panel.
  function edge(a: number, b: number, vertical: boolean) {
    const start = positions.length / 3;
    for (const k of [a, b]) {
      const x = px(k),
        y = py(k),
        z = positions[k * 3 + 2];
      for (const depth of [z, -26]) {
        vertex(
          x,
          y,
          depth,
          0.78,
          vertical ? 0.5 + depth / 158 : (x + 79) / 158,
          vertical ? 1 + y / 91 : 1 + y / 91 + depth / 91,
        );
      }
    }
    indices.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
  }
  for (let i = 0; i < ny * stride; i += stride) {
    edge(i, i + stride, true);
    edge(i + stride + nx, i + nx, true);
  }
  for (let i = 0; i < nx; i++) {
    edge(i + 1, i, false);
    edge(ny * stride + i, ny * stride + i + 1, false);
  }
  const rear = positions.length / 3;
  for (const y of [0, -91]) for (const x of [-79, 79]) vertex(x, y, -26, 0.5);
  indices.push(rear, rear + 1, rear + 2, rear + 2, rear + 1, rear + 3);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
