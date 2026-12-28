import { site } from "@/site.config.ts"; import { db } from "@/lib/db.ts"; import { PublicKey } from "@solana/web3.js"; export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const w = (new URL(req.url).searchParams.get("address") ?? "").trim(), mint = site.mint.trim(); try { if (new PublicKey(w).toBase58() !== w) throw 0; } catch { return Response.json({ error: "That isn't a Solana wallet address. Check it and try again." }, { status: 400 }); }
  if (!mint) return Response.json({ error: "ANTMINE hasn't launched yet, so there are no payouts to look up." }, { status: 409 });
  try { const r = await db<{ total: string; count: number; list: { sig: string; time: number; lamports: string }[] }>("wallet", { p_mint: mint, p_wallet: w }); return Response.json({ sol: Number(r.total) / 1e9, count: r.count, list: r.list.map((q) => ({ sig: q.sig, time: Number(q.time), sol: Number(q.lamports) / 1e9 })) }, { headers: { "cdn-cache-control": "s-maxage=15" } }); } catch (e) { console.error("wallet", e); return Response.json({ error: "Payout history can't be reached right now. Try again in a minute." }, { status: 503 }); }
}
