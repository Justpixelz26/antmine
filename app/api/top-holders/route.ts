import { JACKPOT_BTC, rankHolders, type Leaderboard } from "../../../lib/top-holders.ts";
import { addresses } from "../../../lib/chain/decode.ts";
import { QUOTES } from "../../../lib/chain/quote.ts";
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

/** Pump.fun's own accounts never win: the bonding curve, and the trading pool for every pairing we support. */
function pumpAccounts(mint: string) {
  try {
    return QUOTES.flatMap((q) => { const a = addresses(mint, q.mint); return [a.curve, a.pool]; });
  } catch {
    return []; // not a valid mint address
  }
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
  return rankHolders(accounts, decimals, [...pumpAccounts(mint), process.env.ANTMINE_JACKPOT_EXCLUDE ?? ""].join(" "));
}

/** Providers word a missing coin differently, so ask directly whether the address holds anything yet. */
async function notLaunched(mint: string) {
  for (const url of rpcEndpoints()) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "base64" }] }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      const data = await response.json();
      if (data.result) return data.result.value === null;
    } catch {
      continue;
    }
  }
  return false;
}

function respond(data: Leaderboard) {
  return Response.json(data, {
    headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=60" },
  });
}

export async function GET() {
  const mint = process.env.ANTMINE_MINT?.trim() || site.mint.trim();
  const jackpotBtc = JACKPOT_BTC;
  const prelaunch = () => respond({ status: "prelaunch", message: "Leaderboard goes live at launch", jackpotBtc, holders: [] });
  if (!mint) return prelaunch();
  for (const url of rpcEndpoints()) {
    try {
      const holders = await readHolders(mint, url);
      return respond({ status: "live", mint, jackpotBtc, holders, updatedAt: new Date().toISOString() });
    } catch {
      // Restart both reads on the next endpoint without exposing provider details.
      continue;
    }
  }
  if (await notLaunched(mint)) return prelaunch();
  return respond({ status: "unavailable", message: "Leaderboard temporarily unavailable", jackpotBtc, holders: [] });
}
