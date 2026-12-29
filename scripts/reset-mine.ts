// node --experimental-strip-types scripts/reset-mine.ts colony.json reset.json
import { readFileSync, writeFileSync } from "node:fs";
import { Colony, MAX_AGENTS, resetMine, type Snapshot } from "../lib/sim/engine.ts";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: reset-mine.ts <row-or-snapshot.json> <reset.json>");
const data = JSON.parse(readFileSync(input, "utf8"));
const row = Array.isArray(data) && data.length === 1 ? data[0] : data;
const snapshot: Snapshot = row.snapshot ?? row;
if (row.snapshot && row.tick != null && Number(row.tick) !== snapshot.tick) {
  throw new Error("Colony tick differs from snapshot tick");
}
if (snapshot.v !== 1 || !Number.isSafeInteger(snapshot.tick) || snapshot.tick < 0 ||
    !Number.isInteger(snapshot.n) || snapshot.n < 0 || snapshot.n > MAX_AGENTS ||
    !Number.isSafeInteger(snapshot.reserve) || snapshot.reserve < 0 || !Number.isSafeInteger(snapshot.seed)) {
  throw new Error("Invalid colony snapshot");
}

function summary(s: Snapshot) {
  const c = Colony.restore(s);
  const { tick, n, reserve, stage, expand, opened } = c;
  return { tick, n, reserve, stage, expand, opened, done: c.done.filter(Boolean).length,
    allAntsOnOpenCells: c.node.subarray(0, n).every((i) => c.hp[i] === 0) };
}

const before = summary(snapshot);
const reset = resetMine(snapshot);
const after = summary(reset);
console.table({ before, after });
if (!after.allAntsOnOpenCells) throw new Error("Reset placed an ant outside the open mine");
writeFileSync(output, JSON.stringify(reset) + "\n", { flag: "wx" });
