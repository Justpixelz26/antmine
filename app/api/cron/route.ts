import { site, USD_PER_ANT } from "@/site.config.ts"; import { allowed, rpcUrl } from "@/lib/auth.ts"; import { db } from "@/lib/db.ts"; import { runKeeper } from "@/lib/keeper.ts"; import { Rpc } from "@/lib/chain/rpc.ts"; import { solPrices } from "@/lib/chain/price.ts";
export const dynamic = "force-dynamic"; export const maxDuration = 60;
export async function GET(req: Request) {
  if (!allowed(req)) return new Response("Not allowed", { status: 401 });
  const r = (await runKeeper({ db, rpc: new Rpc(rpcUrl()), price: solPrices, usdPerAnt: USD_PER_ANT, budgetMs: 40000 }, site.mint.trim())) as { error?: string | null }; console.log("keeper", JSON.stringify(r)); return Response.json(r, { status: r.error ? 500 : 200 });
}
