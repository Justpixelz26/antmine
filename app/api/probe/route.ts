/** Reads any Pump.fun coin with the same code the tracker uses and saves nothing. For checking against real transactions. */
import { allowed, rpcUrl } from "@/lib/auth.ts"; import { addresses, readTx } from "@/lib/chain/decode.ts"; import { Rpc } from "@/lib/chain/rpc.ts"; import { solPrices } from "@/lib/chain/price.ts"; import { checkCoin } from "@/lib/keeper.ts";
export const dynamic = "force-dynamic"; export const maxDuration = 60;
export async function GET(req: Request) {
  if (!allowed(req)) return new Response("Not allowed", { status: 401 }); const q = new URL(req.url).searchParams, mint = q.get("mint") ?? "", n = Math.min(40, +(q.get("n") ?? 10)); const rpc = new Rpc(rpcUrl());
  try {
    const a = addresses(mint), out: Record<string, unknown> = { a, coin: await checkCoin(rpc, mint) };
    for (const k of ["curve", "pool", "rewards"] as const) { const s = await rpc.signatures(a[k], { limit: n }); const ok = s.filter((x) => !x.err).slice(0, n); const r = await Promise.all(ok.map(async (x) => { const t = await rpc.tx(x.signature); return t ? readTx(t, mint, a.pool) : null; })); out[k] = { signatures: s.length, failed: s.length - ok.length, trades: r.flatMap((x) => x?.trades ?? []), payouts: r.flatMap((x) => (x?.payouts ?? []).map((p) => ({ ...p, listed: p.list.length, list: p.list.slice(0, 3) }))) }; }
    const t = Math.floor(Date.now() / 60000) * 60 - 300; out.price = await solPrices([t]); out.calls = rpc.calls; return Response.json(out);
  } catch (e) { return Response.json({ error: String(e) }, { status: 500 }); }
}
