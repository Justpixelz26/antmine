import "server-only"; import { site, USD_PER_ANT } from "@/site.config.ts"; import { db } from "./db.ts"; import { DEMO, DEMO_HEADSTART, DEMO_SEED, demoEvents } from "./demo.ts"; import { Colony, TICK_MS, type Ev, type Snapshot } from "./sim/engine.ts"; import type { Coin } from "./keeper.ts"; import { quoteOf } from "./chain/quote.ts";
/** fee, paid and amount are in the paired coin. */
export type Money = { symbol: string; fee: number; feeUsd: number; paid: number; payouts: number; trades: number; perAnt: number; waiting: number; syncedAt: number | null; recent: { sig: string; time: number; amount: number; holders: number; txs: number }[] };
export type State = { mode: "demo" | "live" | "waiting"; note?: string; now: number; genesis: number; events: Ev[]; snapshot?: Snapshot; tick: number; money: Money | null };
type Row = { genesis: number; tick: number; snapshot: Snapshot | null; events: Ev[] } | null;
const G = globalThis as unknown as { __antmineDev?: { c: Colony; genesis: number } };
/** Without a database (local work) the demo colony simply runs in memory. */
function local(full: boolean): State {
  const now = Date.now(); G.__antmineDev ??= { c: new Colony(DEMO_SEED), genesis: now - DEMO_HEADSTART * TICK_MS }; const { c, genesis } = G.__antmineDev; const t = Math.floor((now - genesis) / TICK_MS / 8) * 8; if (t > c.tick) { c.events = demoEvents(c.tick, t + 1); c.run(t); c.events = []; } return { mode: "demo", now, genesis, tick: c.tick, events: demoEvents(c.tick, c.tick + 480), snapshot: full ? c.snapshot() : undefined, money: null };
}
export async function readState(full: boolean): Promise<State> {
  if (!process.env.SUPABASE_URL) return local(full); const mint = site.mint.trim(), now = Date.now();
  const demo = async (): Promise<State> => { const r = await db<Row>("colony", { p_id: DEMO, p_with_snapshot: full }); if (!r) return { mode: "waiting", note: "The demo colony is being dug out", now, genesis: now, tick: 0, events: [], money: null }; return { mode: "demo", now, genesis: r.genesis, tick: r.tick, events: [...r.events, ...demoEvents(r.tick, r.tick + 720)], snapshot: r.snapshot ?? undefined, money: null }; };
  if (!mint) return demo();
  const [r, m] = await Promise.all([db<Row>("colony", { p_id: `live-${mint}`, p_with_snapshot: full }), db<Record<string, any>>("money", { p_mint: mint })]); const coin = m.coin as Coin | null; if (!r && (coin?.mint !== mint || coin.prelaunch)) return demo();
  const t = m.totals ?? {}, q = quoteOf(coin?.mint === mint ? coin.quote : null)!, unit = 10 ** q.decimals;
  const money: Money = { symbol: q.symbol, fee: Number(t.fee_lamports ?? 0) / unit, feeUsd: Number(t.fee_usd_micros ?? 0) / 1e6, paid: Number(t.paid_lamports ?? 0) / unit, payouts: Number(m.rounds ?? 0), trades: Number(t.trades ?? 0), perAnt: USD_PER_ANT, waiting: Number(m.waiting ?? 0), syncedAt: m.ok ? Number(m.ok) : null, recent: (m.payouts as { sig: string; time: number; total: string; recipients: number; txs: number }[]).map((p) => ({ sig: p.sig, time: Number(p.time), amount: Number(p.total) / unit, holders: p.recipients, txs: p.txs })) };
  if (!r || (coin && coin.mint === mint && !coin.ok)) return { mode: "waiting", note: coin?.mint === mint && coin.reason ? coin.reason : "Opening the mine", now, genesis: now, tick: 0, events: [], money: null };
  return { mode: "live", now, genesis: r.genesis, tick: r.tick, events: r.events, snapshot: r.snapshot ?? undefined, money };
}
