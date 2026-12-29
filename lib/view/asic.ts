import * as T from "three";
import { batch } from "./cabinet.ts";
import { ASIC, paint } from "./terrain.ts";

export function asicChamber(scene: T.Scene) {
  const root = new T.Group();
  root.position.set(ASIC.x, ASIC.y, -2);
  scene.add(root);
  const metal = new T.MeshStandardMaterial({ metalness: 0.6, roughness: 0.37 });
  const box = batch(root, new T.BoxGeometry(), 180, metal).add;
  const ring = batch(root, new T.TorusGeometry(0.43, 0.045, 6, 32), 48, metal).add;
  const disk = batch(root, new T.CylinderGeometry(0.5, 0.5, 1, 32), 48, metal).add;
  const blades = batch(root, new T.BoxGeometry(), 24 * 4, metal);
  const leds = batch(root, new T.BoxGeometry(), 60, new T.MeshBasicMaterial({ toneMapped: false }));
  const steel = 0xbac7ca,
    iron = 0x273339,
    copper = 0xf19b46;
  box(0, 0.16, -2, 18, 0.48, 6, iron);
  for (const side of [-1, 1]) {
    box(side * 8.6, 3.8, -2, 0.25, 7, 0.3, copper);
    for (const z of [-4, 0]) {
      for (const x of [2.66, 8.1]) box(side * x, 3.75, z, 0.22, 7, 0.3, iron);
    }
  }
  for (let i = 0; i <= 3; i++) box(0, 0.45 + i * 2.17, -2, 16.6, 0.18, 4.4, iron);
  const units = Array.from({ length: 9 }, (_, i) => ({
    x: ((i % 3) - 1) * 5.4,
    y: 1.54 + Math.floor(i / 3) * 2.17,
  }));
  for (const { x, y } of units) {
    box(x, y, -2, 4.95, 1.93, 4, steel);
    box(x + 1.92, y, 0.07, 0.8, 1.7, 0.18, iron);
    for (let i = 0; i < 5; i++) box(x + 1.92, y - 0.22 - i * 0.12, 0.19, 0.58, 0.06, 0.07, steel);
    for (const u of [x - 1.42, x + 0.46]) {
      disk(u, y, 0.09, 1.81, 0.19, 1.81, 0x080f11, 0, Math.PI / 2);
      ring(u, y, 0.21, 1.91, 1.91, 1, iron);
      ring(u, y, 0.34, 1.41, 1.41, 0.45, steel);
      disk(u, y, 0.27, 0.44, 0.22, 0.44, iron, 0, Math.PI / 2);
    }
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const y = 1.6 + j * 2.17;
      const curve = new T.CatmullRomCurve3([
        new T.Vector3(s * 8, y, -1),
        new T.Vector3(s * 9.2, y - 0.5, 0),
        new T.Vector3(s * 9.5, y + 0.7, -1),
        new T.Vector3(s * 8.6, y + 1, -2),
      ]);
      root.add(
        new T.Mesh(new T.TubeGeometry(curve, 16, 0.105, 7), new T.MeshStandardMaterial({ color: copper })),
      );
    }
  }
  const sign = paint(768, 96, (ctx) => {
    ctx.fillStyle = "#152022";
    ctx.fillRect(0, 0, 768, 96);
    ctx.fillStyle = "#ffca73";
    ctx.font = "bold 64px monospace";
    ctx.textAlign = "center";
    ctx.fillText("₿  ANTMINE  /  ASIC", 384, 70);
  });
  const plaque = new T.Mesh(new T.PlaneGeometry(9.6, 1.2), new T.MeshBasicMaterial({ map: sign }));
  plaque.position.set(0, 7.65, 0);
  const green = new T.PointLight(0x32ffac, 65, 14);
  const warm = new T.PointLight(0xffad50, 95, 15);
  green.position.set(6, 4, 1.6);
  warm.position.set(-6, 5, 1.8);
  root.add(plaque, green, warm);
  let target = 0,
    speed = 0,
    flash = 0,
    angle = 0,
    time = 0;
  return {
    root,
    update(ths: number, burst: boolean) {
      target = ths > 0 ? Math.min(1, 0.3 + Math.log10(1 + ths) / 5) : 0;
      if (burst) flash = 1;
    },
    animate(dt: number, reduced: boolean) {
      time += reduced ? 0 : dt;
      speed = T.MathUtils.damp(speed, target, 3, dt);
      angle += reduced ? 0 : dt * (0.15 + speed * 12);
      flash = reduced ? 0 : flash * Math.exp(-dt * 2.7);
      green.intensity = 62 + 8 * Math.sin(time * 1.6) + speed * 45 + flash * 150;
      blades.mesh.count = leds.mesh.count = 0;
      units.forEach(({ x, y }, i) => {
        for (const u of [x - 1.42, x + 0.46])
          for (let k = 0; k < 4; k++)
            blades.add(u, y, 0.24, 1.47, 0.18, 0.06, 0x74868b, angle + i + (k * Math.PI) / 4);
        for (let j = 0; j < 6; j++) {
          const pulse = Math.sin(time * (1.6 + speed * (8 + i)) + i + j * 0.8);
          const size = 0.14 + pulse * 0.035 + flash * 0.08;
          const dim = pulse < -0.55 && flash < 0.1;
          leds.add(
            x + 1.75 + (j % 2) * 0.34,
            y + 0.62 - Math.floor(j / 2) * 0.29,
            0.23,
            size,
            size,
            0.1,
            j % 2 ? (dim ? 0x995119 : 0xffb337) : dim ? 0x128764 : 0x40ffb4,
          );
        }
      });
      blades.flush();
      leds.flush();
    },
  };
}
