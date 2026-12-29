// node --experimental-strip-types scripts/trim-ants.ts colony.json trimmed.json 100
import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { Colony, MAX_AGENTS, SYNC_TICKS, trimAnts, type Snapshot } from "../lib/sim/engine.ts";

const [input, output, count = "100", ...extra] = process.argv.slice(2);
const keep = Number(count);
if (!input || !output || extra.length || !/^\d+$/.test(count) || !Number.isSafeInteger(keep)) {
  throw new Error("Usage: node --experimental-strip-types scripts/trim-ants.ts <row-or-snapshot.json> <out.json> [keep=100]");
}
const data = JSON.parse(readFileSync(input, "utf8"));
const row = Array.isArray(data) && data.length === 1 ? data[0] : data;
const snapshot: Snapshot = row?.snapshot ?? row;
if (snapshot?.v !== 1 || !Number.isSafeInteger(snapshot.tick) || snapshot.tick < 0 || snapshot.tick % SYNC_TICKS ||
    !Number.isInteger(snapshot.n) || snapshot.n < 0 || snapshot.n > MAX_AGENTS ||
    !Number.isSafeInteger(snapshot.reserve) || snapshot.reserve < 0 || !Number.isSafeInteger(snapshot.seed)) {
  throw new Error("Invalid colony snapshot");
}
if (row.snapshot && row.tick != null && Number(row.tick) !== snapshot.tick) {
  throw new Error("Colony tick differs from snapshot tick");
}

function summary(s: Snapshot) {
  const c = Colony.restore(s);
  if (!isDeepStrictEqual(c.snapshot(), s)) throw new Error("Snapshot failed restore check");
  const { tick, n, reserve, stage, expand, opened } = c;
  return { tick, n, reserve, stage, expand, opened };
}

const before = summary(snapshot);
const trimmed = trimAnts(snapshot, keep);
const after = summary(trimmed);
console.table({ before, after });
writeFileSync(output, JSON.stringify(trimmed) + "\n", { flag: "wx" });
