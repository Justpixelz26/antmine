/** Reads Pump.fun's own on-chain events, using the layouts from its published IDL (pump-public-docs e244b35). */
import bs58 from "bs58"; import { PublicKey } from "@solana/web3.js";
import pump from "./idl/pump.json" with { type: "json" }; import amm from "./idl/pump_amm.json" with { type: "json" };
import { WSOL } from "./quote.ts"; export { WSOL };
export const PUMP = pump.program, AMM = amm.program;
type T = string | { array: [T, number] } | { vec: T } | { defined: { name: string } } | { option: T };
type Idl = { program: string; events: Record<string, number[]>; accounts: Record<string, number[]>; types: Record<string, { name: string; type: T }[]> };
export type Rec = Record<string, any>;
class Short extends Error {}
class Reader {
  o = 0; b: Buffer; constructor(b: Buffer) { this.b = b; }
  take(n: number) { if (this.o + n > this.b.length) throw new Short(); const s = this.b.subarray(this.o, this.o + n); this.o += n; return s; }
  read(t: T, idl: Idl): any {
    if (typeof t === "object") {
      if ("array" in t) return Array.from({ length: t.array[1] }, () => this.read(t.array[0], idl));
      if ("vec" in t) { const n = this.take(4).readUInt32LE(); if (n > 4096) throw new Short(); return Array.from({ length: n }, () => this.read(t.vec, idl)); }
      if ("option" in t) return this.take(1)[0] ? this.read(t.option, idl) : null;
      return fields(idl.types[t.defined.name], this, idl, false);
    }
    switch (t) {
      case "u8": return this.take(1)[0]; case "bool": return this.take(1)[0] === 1; case "u16": return this.take(2).readUInt16LE(); case "u32": return this.take(4).readUInt32LE();
      case "u64": return this.take(8).readBigUInt64LE(); case "i64": return this.take(8).readBigInt64LE();
      case "i128": case "u128": { const b = this.take(16); const v = (b.readBigUInt64LE(8) << 64n) | b.readBigUInt64LE(0); return t === "i128" ? BigInt.asIntN(128, v) : v; }
      case "pubkey": return bs58.encode(this.take(32)); case "string": { const n = this.take(4).readUInt32LE(); return this.take(n).toString("utf8"); }
    }
    throw new Error(`Unknown type ${t}`);
  }
}
const zero = (t: T): any => (typeof t === "object" ? ("vec" in t ? [] : null) : t === "bool" ? false : /^[ui](64|128)$/.test(t) ? 0n : /^u/.test(t) ? 0 : "");
/** Older logs are shorter than today's layout: missing trailing fields read as zero. Longer ones keep working too. */
function fields(fs: { name: string; type: T }[], r: Reader, idl: Idl, lenient = true): Rec {
  const out: Rec = {}; let ended = false;
  for (const f of fs) { if (ended) { out[f.name] = zero(f.type); continue; } try { out[f.name] = r.read(f.type, idl); } catch (e) { if (!lenient || !(e instanceof Short)) throw e; ended = true; out[f.name] = zero(f.type); } }
  return out;
}
const same = (b: Buffer, d: number[], o = 0) => b.length >= o + 8 && d.every((v, i) => b[o + i] === v);
const EVENT_TAG = [228, 69, 165, 46, 81, 203, 154, 29]; // Anchor's self-call marker for events
const DISTRIBUTE = [98, 54, 145, 97, 2, 70, 173, 43];
export function decodeEvent(program: string, data: Buffer): { name: string; data: Rec } | null {
  if (!same(data, EVENT_TAG)) return null; const idl = (program === PUMP ? pump : program === AMM ? amm : null) as unknown as Idl | null; if (!idl) return null;
  for (const [name, d] of Object.entries(idl.events)) if (same(data, d, 8)) return { name, data: fields(idl.types[name], new Reader(data.subarray(16)), idl) };
  return null;
}
export function decodeAccount(kind: "BondingCurve" | "Pool" | "Global", data: Buffer): Rec | null {
  const idl = (kind === "Pool" ? amm : pump) as unknown as Idl; if (!same(data, idl.accounts[kind])) return null; return fields(idl.types[kind], new Reader(data.subarray(8)), idl);
}
const pda = (seeds: (Buffer | Uint8Array)[], program: string) => PublicKey.findProgramAddressSync(seeds, new PublicKey(program))[0].toBase58();
export function addresses(mint: string, quote = WSOL) {
  const m = new PublicKey(mint).toBuffer(); const auth = new PublicKey(pda([Buffer.from("pool-authority"), m], PUMP)).toBuffer();
  return { curve: pda([Buffer.from("bonding-curve"), m], PUMP), rewards: pda([Buffer.from("holder-rewards"), m], PUMP), pool: pda([Buffer.from("pool"), Buffer.from([0, 0]), auth, m, new PublicKey(quote).toBuffer()], AMM) };
}
/** Coins that Pump.fun has just paid holders of, newest first. */
export const paidMints = (tx: RawTx) => { const keys = [...tx.transaction.message.accountKeys, ...(tx.meta?.loadedAddresses?.writable ?? []), ...(tx.meta?.loadedAddresses?.readonly ?? [])]; return tx.transaction.message.instructions.filter((ix) => keys[ix.programIdIndex] === PUMP && same(Buffer.from(bs58.decode(ix.data)), DISTRIBUTE) && keys[ix.accounts[5]] === WSOL).map((ix) => keys[ix.accounts[2]]); };
export type Trade = { sig: string; idx: number; slot: number; time: number; venue: "curve" | "pool"; buy: boolean; trader: string; sol: string; fee: string; bps: number };
export type Payout = { sig: string; idx: number; slot: number; time: number; total: string; recipients: number; list: { wallet: string; lamports: string }[] };
export type RawTx = { slot: number; blockTime: number | null; meta: { err: unknown; innerInstructions?: { index: number; instructions: Ix[] }[] | null; loadedAddresses?: { writable: string[]; readonly: string[] } } | null; transaction: { signatures: string[]; message: { accountKeys: string[]; instructions: Ix[] } } };
type Ix = { programIdIndex: number; accounts: number[]; data: string };
/** Pulls every trade and holder payout of our coin out of one finalized transaction. Failed transactions give nothing. */
export function readTx(tx: RawTx, mint: string, pool: string): { trades: Trade[]; payouts: Payout[]; graduated: boolean } {
  const out = { trades: [] as Trade[], payouts: [] as Payout[], graduated: false };
  if (!tx.meta || tx.meta.err !== null) return out;
  const keys = [...tx.transaction.message.accountKeys, ...(tx.meta.loadedAddresses?.writable ?? []), ...(tx.meta.loadedAddresses?.readonly ?? [])];
  const sig = tx.transaction.signatures[0]; const all: Ix[] = [];
  tx.transaction.message.instructions.forEach((ix, i) => { all.push(ix); for (const g of tx.meta!.innerInstructions ?? []) if (g.index === i) all.push(...g.instructions); });
  let sent: Payout["list"][] = [];
  all.forEach((ix, idx) => {
    const program = keys[ix.programIdIndex]; if (program !== PUMP && program !== AMM) return;
    const data = Buffer.from(bs58.decode(ix.data));
    if (program === PUMP && same(data, DISTRIBUTE) && keys[ix.accounts[2]] === mint) {
      const n = data.readUInt32LE(8), who = ix.accounts.slice(11); sent.push(Array.from({ length: n }, (_, i) => ({ wallet: keys[who[i * 2]], lamports: data.readBigUInt64LE(12 + i * 8).toString() }))); return;
    }
    const e = decodeEvent(program, data); if (!e) return; const d = e.data, time = Number(d.timestamp ?? tx.blockTime ?? 0), base = { sig, idx, slot: tx.slot, time };
    if (e.name === "TradeEvent" && d.mint === mint) out.trades.push({ ...base, venue: "curve", buy: d.is_buy, trader: d.user, sol: String(d.quote_amount || d.sol_amount), fee: String(d.holder_rewards), bps: Number(d.holder_rewards_bps) });
    if ((e.name === "BuyEvent" || e.name === "SellEvent") && d.pool === pool) out.trades.push({ ...base, venue: "pool", buy: e.name === "BuyEvent", trader: d.user, sol: String(e.name === "BuyEvent" ? d.quote_amount_in : d.quote_amount_out), fee: String(d.holder_rewards), bps: Number(d.holder_rewards_bps) });
    if (e.name === "CompletePumpAmmMigrationEvent" && d.mint === mint) out.graduated = true;
    if (e.name === "DistributeFeeToHoldersEvent" && d.mint === mint) {
      const list = sent.shift() ?? []; const sum = list.reduce((a, b) => a + BigInt(b.lamports), 0n);
      // Per-wallet amounts are kept only when they add up to the total Pump.fun reported.
      out.payouts.push({ ...base, total: String(d.total), recipients: Number(d.recipients), list: sum === d.total ? list : [] });
    }
  });
  return out;
}
