/** The coins ANTMINE can be paired with. Pump.fun reports fees and pays holder rewards in the paired coin. */
export type Quote = { mint: string; symbol: string; decimals: number; coinbase: string; pyth: string };
export const WSOL = "So11111111111111111111111111111111111111112";
export const WBTC = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh"; // Wrapped BTC (Wormhole)
export const CBBTC = "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij"; // Coinbase Wrapped BTC
const btc = { decimals: 8, coinbase: "BTC-USD", pyth: "Crypto.BTC/USD" };
export const QUOTES: Quote[] = [
  { mint: WSOL, symbol: "SOL", decimals: 9, coinbase: "SOL-USD", pyth: "Crypto.SOL/USD" },
  { mint: WBTC, symbol: "wBTC", ...btc },
  { mint: CBBTC, symbol: "cbBTC", ...btc },
];
/** Older curves leave the field empty or all zeros, which means SOL. */
export function quoteOf(mint?: string | null): Quote | null {
  if (!mint || mint === "11111111111111111111111111111111") return QUOTES[0];
  return QUOTES.find((q) => q.mint === mint) ?? null;
}
