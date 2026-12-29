import { hash, type Ev } from "./sim/engine.ts";
/** The demo colony before launch. Its hatchings and payouts are invented test data and are always labelled that way. */
export const DEMO = "demo-2", DEMO_SEED = 11, DEMO_HEADSTART = 5 * 14400;
/** Demo only. One worker has a 50% chance to hatch every ten minutes (mean 3/hour, max 6). */
export const DEMO_HATCH = { everyMinutes: 10, chance: 0.5 } as const;
/** Same answer everywhere for the same tick, so the demo is shared too. */
export function demoEvents(from: number, to: number): Ev[] {
  const o: Ev[] = [];
  for (let b = Math.max(1, Math.ceil(from / 240)); b * 240 < to; b++) {
    const t = b * 240, h = hash(b, DEMO_SEED);
    if (b % DEMO_HATCH.everyMinutes === 0 && h / 2 ** 32 < DEMO_HATCH.chance) {
      o.push({ tick: t, type: "spawn", n: 1 });
    }
    if (b % 14 === 6) o.push({ tick: t + 80, type: "payout", lamports: 180_000_000 + (h >>> 5) % 900_000_000, recipients: 40 + (h >>> 9) % 260, sig: "demo" });
  }
  return o;
}
