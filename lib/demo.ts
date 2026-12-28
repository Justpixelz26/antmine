import { hash, type Ev } from "./sim/engine.ts";
/** The demo colony before launch. Its hatchings and payouts are invented test data and are always labelled that way. */
export const DEMO = "demo-1", DEMO_SEED = 11, DEMO_HEADSTART = 5 * 14400;
/** Same answer everywhere for the same tick, so the demo is shared too. */
export function demoEvents(from: number, to: number): Ev[] {
  const o: Ev[] = [];
  for (let b = Math.max(1, Math.ceil(from / 240)); b * 240 < to; b++) {
    const t = b * 240, h = hash(b, DEMO_SEED), early = b < 90;
    if (early ? h % 2 === 0 : h % 7 === 0) o.push({ tick: t, type: "spawn", n: 1 + (h >>> 8) % (early ? 6 : 3) });
    if (b % 14 === 6) o.push({ tick: t + 80, type: "payout", lamports: 180_000_000 + (h >>> 5) % 900_000_000, recipients: 40 + (h >>> 9) % 260, sig: "demo" });
  }
  return o;
}
