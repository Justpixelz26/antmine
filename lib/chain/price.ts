import { QUOTES, type Quote } from "./quote.ts";
/** The paired coin's USD price for a trade is always the close of the one-minute candle it landed in. Coinbase first, Pyth if Coinbase has a gap.
 *  The database multiplies base units by this price as if every coin had 9 decimals like SOL, so 8-decimal coins such as wBTC are scaled up by 10. */
export type Price = { minute: number; usd: string; source: "coinbase" | "pyth" };
export const scaled = (usd: number, q: Quote) => String(Number((usd * 10 ** (9 - q.decimals)).toFixed(6)));
export async function quotePrices(minutes: number[], q: Quote = QUOTES[0]): Promise<Price[]> {
  const need = [...new Set(minutes)].sort((a, b) => a - b), got = new Map<number, Price>();
  const spans: [number, number][] = []; for (const m of need) { const s = spans.at(-1); if (s && m - s[0] < 290 * 60) s[1] = m; else spans.push([m, m]); }
  const json = async (u: string) => { const r = await fetch(u, { headers: { "user-agent": "antmine" }, signal: AbortSignal.timeout(10000), cache: "no-store" }); if (!r.ok) throw new Error(`${new URL(u).host}: HTTP ${r.status}`); return r.json(); };
  for (const [a, b] of spans) {
    try { const j = (await json(`https://api.exchange.coinbase.com/products/${q.coinbase}/candles?granularity=60&start=${new Date(a * 1000).toISOString()}&end=${new Date((b + 60) * 1000).toISOString()}`)) as number[][]; for (const c of j) got.set(c[0], { minute: c[0], usd: scaled(c[4], q), source: "coinbase" }); } catch { /* fall through to Pyth */ }
    if (need.some((m) => m >= a && m <= b && !got.has(m))) try { const j = await json(`https://benchmarks.pyth.network/v1/shims/tradingview/history?symbol=${q.pyth}&resolution=1&from=${a}&to=${b + 60}`); (j.t as number[]).forEach((t, i) => { if (!got.has(t)) got.set(t, { minute: t, usd: scaled(j.c[i], q), source: "pyth" }); }); } catch { /* retried on the next run */ }
  }
  return need.filter((m) => got.has(m)).map((m) => got.get(m)!);
}
