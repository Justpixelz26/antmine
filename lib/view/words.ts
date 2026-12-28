import { REGIONS } from "../sim/world.ts"; import { S, STAGES, type Log } from "../sim/engine.ts";
const T = new Map(REGIONS.map((r) => [r.id, r.title])); export const roomTitle = (id: string) => T.get(id) ?? id; const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export const the = (id: string) => { const t = roomTitle(id); return t.startsWith("The ") ? lc(t) : /^Queen/.test(t) ? `the ${t.replace("Q", "q")}` : `the ${lc(t)}`; };
export const ORE = ["", "spoil", "stone", "copper", "iron", "cobalt", "crystal", "alloy"];
export const jobText = (id: string) => { const [k, r] = id.split(":"); return k === "dig" ? `Dig ${the(r)}` : k === "upgrade" ? `Expand ${the(r)}` : REGIONS.find((q) => q.id === r)?.kind === "spine" ? `Lay the hoist line, level ${r.slice(5)}` : `Fit out ${the(r)}`; };
export function logText(l: Log): string {
  const a = String(l.a ?? ""), n = (l.a as number) ?? 0;
  switch (l.k) {
    case "found": return `${n} founders broke ground`; case "hatch": return n === 1 ? "A new worker hatched" : `${n} new workers hatched`; case "vote": return `${(l.b ?? 0).toLocaleString("en-US")} of ${(l.c ?? 0).toLocaleString("en-US")} ants voted: ${lc(jobText(a))}`; case "plan": return `Next job: ${lc(jobText(a))}`;
    case "stage": return `The shaft reached level ${n}. ${STAGES[n - 1]} begins`; case "strike": return `Struck ${the(a)}`; case "dug": return `Finished digging ${the(a)}`; case "built": return REGIONS.find((q) => q.id === a)?.kind === "spine" ? `Hoist line running to level ${a.slice(5)}` : `${roomTitle(a)} is up and running`; case "upgraded": return `${roomTitle(a)} expanded to tier ${(l.b ?? 0) + 1}`;
    case "spent": return `${roomTitle(a)} ran dry, prospecting for more`; case "newseam": return `New seam found in ${the(a)}: ${(l.b ?? 0).toLocaleString("en-US")} loads`; case "payout": return l.d === "demo" ? "Practice payday run, test data" : `Payday run: ${(n / 1e9).toLocaleString("en-US", { maximumFractionDigits: 3 })} SOL to ${(l.b ?? 0).toLocaleString("en-US")} holders`;
  } return l.k;
}
export function taskText(st: number, load: number, room: string): string {
  switch (st) {
    case S.TO_DIG: return `Heading to the dig at ${the(room)}`; case S.DIG: return `Digging ${the(room)}`; case S.DIRT: return "Hauling spoil out"; case S.TO_MINE: return `Walking to ${the(room)}`; case S.MINE: return `Cutting ore in ${the(room)}`; case S.ORE: return `Carrying ${ORE[load] || "ore"} to the storehouse`; case S.FETCH: return `Collecting materials for ${the(room)}`; case S.DELIVER: return `Bringing ${ORE[load] || "materials"} to ${the(room)}`; case S.BUILD: return `Building ${the(room)}`; case S.TO_POST: return `Going on shift at ${the(room)}`; case S.OPERATE: return `Running the machine in ${the(room)}`; case S.TO_QUEEN: return "Off to look after the queen"; case S.TEND: return "Looking after the queen and her eggs";
  } return "Between jobs";
}
const F = ["Pip", "Moss", "Grub", "Tansy", "Bolt", "Clod", "Fern", "Rook", "Dottie", "Marl", "Sprig", "Tuck", "Nettle", "Cobb", "Wick", "Juniper", "Flint", "Bramble", "Olive", "Pebble", "Ash", "Birdie", "Loam", "Thistle", "Cricket", "Mabel", "Knox", "Sorrel", "Tully", "Hazel", "Burr", "Posy"], L = ["Deepwell", "Sixfoot", "Loadstone", "Underhill", "Crumb", "Pickard", "Tunnelman", "Greaves", "Lanternby", "Shale", "Burrows", "Quarry", "Drift", "Hardhat", "Seamer", "Orebury", "Stope", "Gritstone", "Barrow", "Mandible", "Haulaway", "Copperfield", "Winch", "Spoil", "Dusty", "Rootcellar", "Anvil", "Cartwright", "Coombe", "Adit", "Sinker"];
export const antName = (a: number) => `${F[(a * 13 + 5) % F.length]} ${L[(a * 7 + 3) % L.length]}`;
