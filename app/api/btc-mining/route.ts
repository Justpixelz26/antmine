import { miningReader } from "@/lib/btc-mining.ts";

export const dynamic = "force-dynamic";
const read = miningReader(process.env.BTC_SOLO_ADDRESS?.trim(), process.env.BTC_POOL_URL?.trim());

export async function GET() {
  return Response.json(await read(), { headers: { "Cache-Control": "no-store" } });
}
