import { JACKPOT_BTC, rankHolders, type Leaderboard } from "../../../lib/top-holders.ts";
import { site } from "../../../site.config.ts";

export const dynamic = "force-dynamic";

type Account = { address: string; amount: string; decimals: number };
type Parsed = { data: { parsed: { info: { owner: string } } } };

function rpcEndpoints() {
  const urls: string[] = [];
  const configured = process.env.HELIUS_RPC_URL?.trim();
  const key = process.env.HELIUS_API_KEY?.trim();
  if (configured) urls.push(configured);
  if (key) urls.push("https://mainnet.helius-rpc.com/?api-key=" + encodeURIComponent(key));
  urls.push("https://api.mainnet-beta.solana.com");
  return new Set(urls);
}

async function readHolders(mint: string, url: string) {
  const signal = AbortSignal.timeout(8000);
  async function rpc<T>(method: string, params: unknown[]): Promise<T[]> {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      cache: "no-store",
      signal,
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (data.error || !Array.isArray(data.result?.value)) throw Error();
    return data.result.value;
  }

  const largest = await rpc<Account>("getTokenLargestAccounts", [mint]);
  if (!largest.length) return [];
  const parsed = await rpc<Parsed>("getMultipleAccounts", [
    largest.map((a) => a.address), { encoding: "jsonParsed" },
  ]);
  const decimals = largest[0].decimals;
  const accounts = largest.map(({ address, amount, decimals: scale }, i) => {
    const owner = parsed[i]?.data?.parsed?.info?.owner;
    if (typeof owner !== "string" || !owner || !Number.isInteger(decimals) || scale !== decimals) throw Error();
    return { address, amount, owner };
  });
  return rankHolders(accounts, decimals, process.env.ANTMINE_JACKPOT_EXCLUDE);
}

function respond(data: Leaderboard) {
  return Response.json(data, {
    headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=60" },
  });
}

export async function GET() {
  const mint = process.env.ANTMINE_MINT?.trim() || site.mint.trim();
  const jackpotBtc = JACKPOT_BTC;
  if (!mint) {
    return respond({ status: "prelaunch", message: "Leaderboard goes live at launch", jackpotBtc, holders: [] });
  }
  for (const url of rpcEndpoints()) {
    try {
      const holders = await readHolders(mint, url);
      return respond({ status: "live", mint, jackpotBtc, holders, updatedAt: new Date().toISOString() });
    } catch {
      // Restart both reads on the next endpoint without exposing provider details.
      continue;
    }
  }
  return respond({ status: "unavailable", message: "Leaderboard temporarily unavailable", jackpotBtc, holders: [] });
}
