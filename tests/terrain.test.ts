import test from "node:test";
import assert from "node:assert/strict";
import { Mesh, Raycaster, Vector3 } from "three";
import { CELLS, N, RID, REGIONS } from "../lib/sim/world.ts";
import { excavationBounds, floor, soilGeometry } from "../lib/view/terrain.ts";

test("digging exposes a recessed chamber with a floor, ceiling and intact side walls", () => {
  const open = new Uint8Array(N);
  const i = RID.queen;
  for (const node of CELLS[i]) open[node] = 1;
  const mesh = new Mesh(soilGeometry(excavationBounds(open)));
  const x = REGIONS[i].cx * 1.23;
  const y = floor(i);
  const hit = (p: number[], d: number[]) => {
    const ray = new Raycaster(new Vector3(...p), new Vector3(...d));
    const intersection = ray.intersectObject(mesh)[0];
    assert.ok(intersection);
    return intersection.point;
  };
  assert.ok(hit([x, y + 2, 5], [0, 0, -1]).z < -17);
  assert.ok(hit([-x, y + 2, 5], [0, 0, -1]).z > -1);
  assert.ok(Math.abs(hit([x, y + 2, -10], [0, -1, 0]).y - y) < 1);
  assert.ok(hit([x, y + 2, -10], [0, 1, 0]).y > y + 4);
  for (const s of [-1, 1]) assert.equal(hit([90 * s, y, -24], [-s, 0, 0]).x, 79 * s);
  mesh.geometry.dispose();
  mesh.material.dispose();
});
