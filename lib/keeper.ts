/** Runs every minute: read the chain, count fees, hatch workers, move the colony forward. Safe to stop, repeat or overlap. */
import { AMM, PUMP, addresses, decodeAccount, readTx, type Payout, type Trade } from "./chain/decode.ts";
import { Rpc } from "./chain/rpc.ts"; import type { Price } from "./chain/price.ts"; import { quoteOf, type Quote } from "./chain/quote.ts";
import { Colony, SYNC_TICKS, TICK_MS, type Ev, type Snapshot } from "./sim/engine.ts";
import { DEMO, DEMO_HEADSTART, DEMO_SEED, demoEvents } from "./demo.ts"; import type { Db } from "./db.ts";
export const LEAD_TICKS = 160; // a change is announced 40 seconds ahead, so every open page applies it on the same tick
export type Coin = { mint: string; ok: boolean; reason?: string; launched: number; graduated: boolean; /** Mint of the coin it is paired with. */ quote?: string; /** The address is set but the coin does not exist on-chain yet. */ prelaunch?: boolean };
export type Deps = { db: Db; rpc: Pick<Rpc, "signatures" | "tx" | "account">; price: (m: number[], q: Quote) => Promise<Price[]>; now?: () => number; budgetMs?: number; usdPerAnt: number };
const minute = (t: number) => Math.floor(t / 60) * 60;

export async function checkCoin(rpc: Deps["rpc"], mint: string): Promise<Coin> {
  const acc = await rpc.account(addresses(mint).curve); const no = (reason: string): Coin => ({ mint, ok: false, reason, launched: 0, graduated: false });
  if (!acc) return { ...no("No Pump.fun coin was found at this address yet"), prelaunch: true }; if (acc.owner !== PUMP) return no("This address is not a Pump.fun coin");
  const c = decodeAccount("BondingCurve", acc.data); if (!c) return no("This coin could not be read");
  if (!c.is_holder_reward) return no("This coin was not launched with Pump.fun holder rewards"); const quote = quoteOf(c.quote_mint)?.mint; if (!quote) return no("This coin is paired with something the tracker does not support yet");
  let graduated = false; if (c.complete) { const p = await rpc.account(addresses(mint, quote).pool); graduated = !!p && p.owner === AMM; }
  return { mint, ok: true, launched: 0, graduated, quote };
}
async function discover(d: Deps, mint: string, address: string, until: string | undefined, end: number) {
  // Walk back from the newest signature to the last one we stored. Nothing is saved until the walk is complete.
  const all: { sig: string; slot: number; failed: boolean }[] = []; let before: string | undefined, first: { signature: string; slot: number } | undefined, oldest = 0;
  for (;;) {
    const p = await d.rpc.signatures(address, { before, until }); first ??= p[0]; for (const s of p) { all.push({ sig: s.signature, slot: s.slot, failed: s.err !== null }); oldest = s.blockTime ?? oldest; }
    if (p.length < 1000) break; before = p.at(-1)!.signature;
    if ((d.now ?? Date.now)() > end) { await store(d, mint, address, all, null, 0); return { complete: false, oldest }; } // keep what we found; the cursor stays put and the next run fills in the rest
  }
  await store(d, mint, address, all, first?.signature ?? null, first?.slot ?? 0); return { complete: true, oldest };
}
async function store(d: Deps, mint: string, address: string, all: unknown[], newest: string | null, slot: number) {
  for (let i = 0; i < Math.max(1, all.length); i += 2000) { const last = i + 2000 >= all.length; if (!all.length && !newest) return; await d.db("found", { p_mint: mint, p_address: address, p_sigs: all.slice(i, i + 2000), p_newest: last ? newest : null, p_slot: slot }); }
}
export async function syncChain(d: Deps, mint: string, state: { run: number; cursors: Record<string, { sig: string; slot: number }> }, end: number, quote: Quote) {
  const now = d.now ?? Date.now, a = addresses(mint, quote.mint); let read = 0;
  for (const address of [a.curve, a.pool, a.rewards]) {
    await discover(d, mint, address, state.cursors[address]?.sig, end);
    // Every half hour, look again without the cursor in case the RPC node missed something the first time.
    if (state.run % 30 === 0 && state.cursors[address]) { const p = await d.rpc.signatures(address, {}); await store(d, mint, address, p.map((s) => ({ sig: s.signature, slot: s.slot, failed: s.err !== null })), null, 0); }
  }
  while (now() < end) {
    const w = await d.db<{ left: number; sigs: string[] }>("waiting", { p_mint: mint, p_limit: 60 }); if (!w.sigs.length) return { read, left: 0 };
    const parts: { sig: string; trades: Trade[]; payouts: Payout[] }[] = [], retry: string[] = [];
    await Promise.all(Array.from({ length: 6 }, async (_, k) => { for (let i = k; i < w.sigs.length; i += 6) { const sig = w.sigs[i]; try { const tx = await d.rpc.tx(sig); if (!tx) { retry.push(sig); continue; } parts.push({ sig, ...readTx(tx, mint, a.pool) }); } catch { retry.push(sig); } } }));
    const mins = [...new Set(parts.flatMap((p) => p.trades.map((t) => minute(t.time))))]; let known = await d.db<Record<string, string>>("prices", { p_minutes: mins, p_new: [] });
    const miss = mins.filter((m) => !known[m]); if (miss.length) known = await d.db("prices", { p_minutes: mins, p_new: await d.price(miss, quote) });
    // A trade without a price yet is retried later instead of being counted with a guess.
    const ready = parts.filter((p) => p.trades.every((t) => known[minute(t.time)])); for (const p of parts) if (!ready.includes(p)) retry.push(p.sig);
    await d.db("commit", { p_mint: mint, p_done: ready.map((p) => p.sig), p_retry: retry, p_trades: ready.flatMap((p) => p.trades), p_payouts: ready.flatMap((p) => p.payouts) }); read += ready.length;
    if (!ready.length) return { read, left: w.left };
  }
  return { read, left: -1 };
}
type Row = { genesis: number; tick: number; snapshot: Snapshot; events: Ev[]; updated: number } | null;
/** Moves a colony up to now. After long downtime it catches up over several runs. */
export async function advance(d: Deps, id: string, seed: number, genesis: number, extra: (from: number, to: number) => Ev[], end: number) {
  const now = d.now ?? Date.now; const row = await d.db<Row>("colony", { p_id: id, p_with_snapshot: true });
  const g = row?.genesis ?? genesis, c = row ? Colony.restore(row.snapshot) : new Colony(seed); const target = Math.floor((now() - g) / TICK_MS / SYNC_TICKS) * SYNC_TICKS; c.events = [];
  c.schedule([...(row?.events ?? []), ...extra(c.tick, target + 1)]); while (c.tick < target && now() < end) c.run(Math.min(target, c.tick + 480)); c.events = [];
  await d.db("save", { p_id: id, p_genesis: g, p_tick: c.tick, p_snapshot: c.snapshot() }); return { tick: c.tick, behind: target - c.tick, ants: c.n, stage: c.stage };
}
export async function runKeeper(d: Deps, mint: string) {
  const now = d.now ?? Date.now, t0 = now(), budget = d.budgetMs ?? 45000;
  const s = await d.db<{ run: number; coin: Coin | null; cursors: Record<string, { sig: string; slot: number }> } | null>("begin", { p_mint: mint || "none", p_seconds: Math.ceil(budget / 1000) + 15 }); if (!s) return { skipped: "another run is still working" };
  let error: string | null = null, coin: Coin | null = s.coin; const out: Record<string, unknown> = { run: s.run };
  try {
    if (!mint) out.demo = await advance(d, DEMO, DEMO_SEED, t0 - DEMO_HEADSTART * TICK_MS, demoEvents, t0 + budget);
    else {
      if (!coin || coin.mint !== mint || !coin.ok || (!coin.graduated && s.run % 5 === 0)) { const c = await checkCoin(d.rpc, mint); coin = { ...c, launched: coin?.mint === mint && coin.launched ? coin.launched : c.ok ? t0 : 0 }; }
      out.coin = coin;
      if (coin.prelaunch) { out.demo = await advance(d, DEMO, DEMO_SEED, t0 - DEMO_HEADSTART * TICK_MS, demoEvents, t0 + budget); await d.db("end", { p_error: null, p_coin: coin }); return { ...out, error, ms: now() - t0 }; }
      if (!coin.ok) throw new Error(coin.reason);
      out.chain = await syncChain(d, mint, s, t0 + budget * 0.7, quoteOf(coin.quote)!).catch((e) => { error = `chain: ${e.message}`; return error; });
      const id = `live-${mint}`, tick = Math.max(8, Math.ceil(((now() - coin.launched) / TICK_MS + LEAD_TICKS) / SYNC_TICKS) * SYNC_TICKS);
      out.hatched = await d.db("hatch", { p_mint: mint, p_colony: id, p_micros: d.usdPerAnt * 1e6, p_tick: tick, p_since: Math.floor(coin.launched / 1000) - 60, p_now: Math.floor(now() / 1000) });
      out.colony = await advance(d, id, 7, coin.launched, () => [], t0 + budget);
    }
  } catch (e) { error = (e as Error).message; }
  await d.db("end", { p_error: error, p_coin: coin }); return { ...out, error, ms: now() - t0 };
}
