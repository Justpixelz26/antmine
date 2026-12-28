import "server-only"; import { timingSafeEqual } from "node:crypto";
export function allowed(req: Request) { const want = process.env.CRON_SECRET, got = req.headers.get("authorization") ?? ""; if (!want) return false; const a = Buffer.from(got), b = Buffer.from(`Bearer ${want}`); return a.length === b.length && timingSafeEqual(a, b); }
export const rpcUrl = () => process.env.SOLANA_RPC_URL || (process.env.HELIUS_API_KEY ? `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}` : "https://api.mainnet-beta.solana.com");
