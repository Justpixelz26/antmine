import { site, USD_PER_ANT } from "@/site.config.ts"; import { allowed, rpcUrl } from "@/lib/auth.ts"; import { db } from "@/lib/db.ts"; import { runKeeper } from "@/lib/keeper.ts"; import { Rpc } from "@/lib/chain/rpc.ts"; import { quotePrices } from "@/lib/chain/price.ts";
import { quoteOf } from "@/lib/chain/quote.ts"; import { addresses, decodeAccount, paidMints, readTx } from "@/lib/chain/decode.ts"; import { checkCoin } from "@/lib/keeper.ts";
export const dynamic = "force-dynamic"; export const maxDuration = 60;
/** Before launch, each new server reads a few real transactions with the tracker's own code and logs what it saw. Nothing is saved or shown. */
let checked = false;
async function selfTest() {
  if (checked || site.mint) return; checked = true; let mint = process.env.CHECK_MINT; if (!mint) return; const rpc = new Rpc(rpcUrl(), 400);
  try {
    if (mint === "auto") { const g = decodeAccount("Global", (await rpc.account("4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf"))!.data)!; mint = ""; const l = (await rpc.signatures(g.holder_reward_claim_authority, { limit: 60 })).filter((q) => !q.err); for (const q of l.slice(0, 25)) { const t = await rpc.tx(q.signature); const m = t ? paidMints(t) : []; if (m.length) { mint = m[0]; break; } } console.log("selftest rewards on", g.is_holder_reward_enabled, "found", mint); if (!mint) return; }
    const c = await checkCoin(rpc, mint), q = quoteOf(c.quote)!, a = addresses(mint, q.mint); const out: Record<string, unknown> = { ok: c.ok, reason: c.reason, pair: q.symbol, graduated: c.graduated };
    for (const k of ["curve", "pool", "rewards"] as const) { const s = (await rpc.signatures(a[k], { limit: 12 })).filter((q) => !q.err).slice(0, 6), r = []; for (const q of s) { const t = await rpc.tx(q.signature); if (t) r.push({ sig: q.signature, ...readTx(t, mint, a.pool) }); } out[k] = r.map((q) => ({ sig: q.sig, trades: q.trades.map((t) => [t.venue, t.buy, t.sol, t.fee, t.bps]), payouts: q.payouts.map((p) => [p.total, p.recipients, p.list.length]) })); }
    out.price = await quotePrices([Math.floor(Date.now() / 60000) * 60 - 300], q); console.log("selftest", JSON.stringify(out));
  } catch (e) { console.log("selftest failed", String(e).slice(0, 300)); }
}
export async function GET(req: Request) {
  if (!allowed(req)) return new Response("Not allowed", { status: 401 });
  const r = (await runKeeper({ db, rpc: new Rpc(rpcUrl()), price: quotePrices, usdPerAnt: USD_PER_ANT, budgetMs: 40000 }, site.mint.trim())) as { error?: string | null }; await selfTest(); console.log("keeper", JSON.stringify(r)); return Response.json(r, { status: r.error ? 500 : 200 });
}
