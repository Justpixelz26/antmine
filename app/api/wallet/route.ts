import { site } from "@/site.config.ts"; import { db } from "@/lib/db.ts"; import { quoteOf } from "@/lib/chain/quote.ts"; import type { Coin } from "@/lib/keeper.ts"; import { PublicKey } from "@solana/web3.js"; export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const w = (new URL(req.url).searchParams.get("address") ?? "").trim(), mint = site.mint.trim(); try { if (new PublicKey(w).toBase58() !== w) throw 0; } catch { return Response.json({ error: "That isn't a Solana wallet address. Check it and try again." }, { status: 400 }); }
  if (!mint) return Response.json({ error: "ANTMINE hasn't launched yet, so there are no payouts to look up." }, { status: 409 });
  try {
    const [r, m] = await Promise.all([db<{ total: string; count: number; list: { sig: string; time: number; lamports: string }[] }>("wallet", { p_mint: mint, p_wallet: w }), db<{ coin: Coin | null }>("money", { p_mint: mint })]);
    if (m.coin?.mint !== mint || m.coin.prelaunch) return Response.json({ error: "ANTMINE hasn't launched yet, so there are no payouts to look up." }, { status: 409 });
    const q = quoteOf(m.coin?.mint === mint ? m.coin.quote : null)!, unit = 10 ** q.decimals;
    return Response.json({ symbol: q.symbol, amount: Number(r.total) / unit, count: r.count, list: r.list.map((p) => ({ sig: p.sig, time: Number(p.time), amount: Number(p.lamports) / unit })) }, { headers: { "cdn-cache-control": "s-maxage=15" } }); } catch (e) { console.error("wallet", e); return Response.json({ error: "Payout history can't be reached right now. Try again in a minute." }, { status: 503 }); }
}
