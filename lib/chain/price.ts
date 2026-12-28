/** SOL/USD for a trade is always the close of the one-minute candle it landed in. Coinbase first, Pyth if Coinbase has a gap. */
export type Price = { minute: number; usd: string; source: "coinbase" | "pyth" };
export async function solPrices(minutes: number[]): Promise<Price[]> {
  const need = [...new Set(minutes)].sort((a, b) => a - b), got = new Map<number, Price>();
  const spans: [number, number][] = []; for (const m of need) { const s = spans.at(-1); if (s && m - s[0] < 290 * 60) s[1] = m; else spans.push([m, m]); }
  const json = async (u: string) => { const r = await fetch(u, { headers: { "user-agent": "antmine" }, signal: AbortSignal.timeout(10000), cache: "no-store" }); if (!r.ok) throw new Error(`${new URL(u).host}: HTTP ${r.status}`); return r.json(); };
  for (const [a, b] of spans) {
    try { const j = (await json(`https://api.exchange.coinbase.com/products/SOL-USD/candles?granularity=60&start=${new Date(a * 1000).toISOString()}&end=${new Date((b + 60) * 1000).toISOString()}`)) as number[][]; for (const c of j) got.set(c[0], { minute: c[0], usd: String(c[4]), source: "coinbase" }); } catch { /* fall through to Pyth */ }
    if (need.some((m) => m >= a && m <= b && !got.has(m))) try { const j = await json(`https://benchmarks.pyth.network/v1/shims/tradingview/history?symbol=Crypto.SOL/USD&resolution=1&from=${a}&to=${b + 60}`); (j.t as number[]).forEach((t, i) => { if (!got.has(t)) got.set(t, { minute: t, usd: String(j.c[i]), source: "pyth" }); }); } catch { /* retried on the next run */ }
  }
  return need.filter((m) => got.has(m)).map((m) => got.get(m)!);
}
