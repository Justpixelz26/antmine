import { DEMO_HEADSTART, demoEvents } from "../lib/demo.ts";
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import { createRequire } from "node:module"; import { createHash } from "node:crypto";
import bs58 from "bs58"; import { PGlite } from "@electric-sql/pglite";
import { AMM, PUMP, addresses, decodeAccount, decodeEvent, readTx, type RawTx } from "../lib/chain/decode.ts"; import { QUOTES, WBTC, quoteOf } from "../lib/chain/quote.ts"; import { scaled } from "../lib/chain/price.ts"; import { checkCoin, runKeeper, type Deps } from "../lib/keeper.ts"; import type { Db } from "../lib/db.ts"; import { Colony } from "../lib/sim/engine.ts";
const require = createRequire(import.meta.url); const sdk = require("@pump-fun/pump-sdk"), swap = require("@pump-fun/pump-sdk/swap"), anchor = require("@coral-xyz/anchor"), BN = require("bn.js"), { PublicKey, Keypair } = require("@solana/web3.js");
const full = (f: string) => JSON.parse(fs.readFileSync(`node_modules/@pump-fun/pump-sdk/src/idl/${f}.json`, "utf8"));
const have = fs.existsSync("node_modules/@pump-fun/pump-sdk/src/idl/pump.json"); const pk = () => Keypair.generate().publicKey;
const MINT = "RQZdSrfBLk59RDrJkgu1RGhCK3k7nrmzYvcMCzGpump", A = addresses(MINT), SYS = "11111111111111111111111111111111", TAG = Buffer.from([228, 69, 165, 46, 81, 203, 154, 29]);
const idl = have ? { pump: full("pump"), amm: full("pump_amm") } : null; const coder = (p: "pump" | "amm") => new anchor.BorshCoder(idl![p]);
/** Encodes with Pump.fun's full official layout, so these tests check our reader against theirs. */
function event(p: "pump" | "amm", name: string, v: Record<string, unknown>) {
  const T = idl![p].types.find((t: any) => t.name === name), o: Record<string, unknown> = {};
  for (const f of T.type.fields) o[f.name] = v[f.name] ?? (typeof f.type === "object" ? [] : f.type === "bool" ? false : f.type === "pubkey" ? new PublicKey(SYS) : f.type === "string" ? "x" : /64|128/.test(f.type) ? new BN(0) : 0);
  const e = idl![p].events.find((q: any) => q.name === name); return Buffer.concat([TAG, Buffer.from(e.discriminator), coder(p).types.encode(name, o)]);
}
let n = 0; const sigOf = () => bs58.encode(createHash("sha512").update(`s${n++}`).digest());
const tx = (sig: string, slot: number, time: number, inner: { p: string; data: Buffer; accounts?: string[] }[], err: unknown = null): RawTx => {
  const keys = [SYS, PUMP, AMM, ...new Set(inner.flatMap((i) => i.accounts ?? []))]; return { slot, blockTime: time, meta: { err, innerInstructions: [{ index: 0, instructions: inner.map((i) => ({ programIdIndex: keys.indexOf(i.p), accounts: (i.accounts ?? []).map((a) => keys.indexOf(a)), data: bs58.encode(i.data) })) }] }, transaction: { signatures: [sig], message: { accountKeys: keys, instructions: [{ programIdIndex: 0, accounts: [], data: "" }] } } };
};
const trade = (time: number, fee: number, o = {}) => event("pump", "TradeEvent", { mint: new PublicKey(MINT), user: pk(), is_buy: true, quote_amount: new BN(fee * 333), holder_rewards: new BN(fee), creator_fee: new BN(fee), holder_rewards_bps: new BN(30), timestamp: new BN(time), ...o });
const pay = (time: number, wallets: string[], amounts: number[]) => {
  const d = Buffer.alloc(12 + amounts.length * 8); Buffer.from([98, 54, 145, 97, 2, 70, 173, 43]).copy(d); d.writeUInt32LE(amounts.length, 8); amounts.forEach((a, i) => d.writeBigUInt64LE(BigInt(a), 12 + i * 8));
  const fix = [SYS, SYS, MINT, A.rewards, PUMP, SYS, SYS, SYS, SYS, SYS, PUMP]; return [{ p: PUMP, data: d, accounts: [...fix, ...wallets.flatMap((w) => [w, SYS])] }, { p: PUMP, data: event("pump", "DistributeFeeToHoldersEvent", { mint: new PublicKey(MINT), timestamp: new BN(time), recipients: new BN(amounts.length), total: new BN(amounts.reduce((a, b) => a + b, 0)) }) }];
};
const opt = { skip: !have };
test("addresses match the official SDK", () => { const m = new PublicKey(MINT); assert.equal(A.curve, sdk.bondingCurvePda(m).toBase58()); assert.equal(A.rewards, sdk.holderRewardsPda(m).toBase58()); assert.equal(A.pool, sdk.canonicalPumpPoolPda(m).toBase58()); });
test("trade events decode with the exact fee, on the curve and in the pool", opt, () => {
  const e = decodeEvent(PUMP, trade(100, 12345))!; assert.equal(e.name, "TradeEvent"); assert.equal(e.data.holder_rewards, 12345n); assert.equal(e.data.mint, MINT);
  const sell = event("amm", "SellEvent", { pool: new PublicKey(A.pool), user: pk(), quote_amount_out: new BN(9e9), holder_rewards: new BN(777), virtual_quote_reserves: new BN(-5), timestamp: new BN(5) }); const other = event("amm", "BuyEvent", { pool: pk(), holder_rewards: new BN(1) });
  const r = readTx(tx("a", 1, 1, [{ p: AMM, data: sell }, { p: AMM, data: other }]), MINT, A.pool); assert.equal(r.trades.length, 1); assert.deepEqual([r.trades[0].fee, r.trades[0].buy, r.trades[0].sol], ["777", false, "9000000000"]); assert.equal(decodeEvent(AMM, sell)!.data.virtual_quote_reserves, -5n);
});
test("older, shorter logs and newer, longer logs both work", opt, () => { const d = trade(100, 50); assert.equal(decodeEvent(PUMP, d.subarray(0, d.length - 40))!.data.holder_rewards, 0n); assert.equal(decodeEvent(PUMP, Buffer.concat([d, Buffer.alloc(24, 9)]))!.data.holder_rewards, 50n); });
test("failed transactions, other coins and look-alike programs count for nothing", opt, () => {
  assert.equal(readTx(tx("a", 1, 1, [{ p: PUMP, data: trade(1, 5) }], { InstructionError: [0, "x"] }), MINT, A.pool).trades.length, 0);
  assert.equal(readTx(tx("a", 1, 1, [{ p: PUMP, data: trade(1, 5, { mint: pk() }) }]), MINT, A.pool).trades.length, 0);
  const fake = pk().toBase58(); assert.equal(readTx(tx("a", 1, 1, [{ p: fake, data: trade(1, 5), accounts: [fake] }]), MINT, A.pool).trades.length, 0);
});
test("payouts list every wallet and amount, and are dropped to totals only if they do not add up", opt, () => {
  const w = [pk().toBase58(), pk().toBase58()]; const r = readTx(tx("a", 1, 1, pay(9, w, [100, 250])), MINT, A.pool); assert.equal(r.payouts[0].total, "350"); assert.deepEqual(r.payouts[0].list, [{ wallet: w[0], lamports: "100" }, { wallet: w[1], lamports: "250" }]);
  const bad = pay(9, w, [100, 250]); bad[1] = pay(9, w, [1, 1])[1]; assert.deepEqual(readTx(tx("a", 1, 1, bad), MINT, A.pool).payouts[0].list, []);
});
async function rig(quoteMint = SYS) {
  const pg = new PGlite(); await pg.exec(fs.readFileSync("supabase/schema.sql", "utf8")); await pg.query("insert into antmine.settings (secret_hash) values ($1)", [createHash("sha256").update("s3").digest("hex")]);
  const db: Db = async (fn, args) => { const a = { p_secret: "s3", ...args }, k = Object.keys(a); const r = await pg.query(`select public.antmine_${fn}(${k.map((q, i) => `${q} => $${i + 1}`).join(",")}) as v`, k.map((q) => { const v = (a as any)[q]; return v !== null && typeof v === "object" ? JSON.stringify(v) : v; })); return (r.rows[0] as any).v; };
  const txs = new Map<string, RawTx>(), by: Record<string, RawTx[]> = {}; let clock = 1_800_000_000_000, fail = 0; const curve = Buffer.concat([Buffer.from(idl!.pump.accounts.find((a: any) => a.name === "BondingCurve").discriminator), coder("pump").types.encode("BondingCurve", Object.fromEntries(idl!.pump.types.find((t: any) => t.name === "BondingCurve").type.fields.map((f: any) => [f.name, f.name === "is_holder_reward" ? true : f.type === "bool" ? false : f.name === "quote_mint" ? new PublicKey(quoteMint) : f.type === "pubkey" ? new PublicKey(SYS) : f.type === "u8" ? 0 : new BN(0)])))]);
  const put = (addr: string, t: RawTx) => { txs.set(t.transaction.signatures[0], t); (by[addr] ??= []).unshift(t); };
  const deps: Deps = { db, usdPerAnt: 5, budgetMs: 60000, now: () => clock, price: async (m) => m.map((q) => ({ minute: q, usd: "200", source: "coinbase" as const })), rpc: {
    async account(a) { return a === A.curve ? { owner: PUMP, data: curve } : null; }, async tx(s) { if (fail-- > 0) throw new Error("rpc down"); return txs.get(s) ?? null; },
    async signatures(a, o) { let l = (by[a] ?? []).slice(); if (o.before) l = l.slice(l.findIndex((t) => t.transaction.signatures[0] === o.before) + 1); if (o.until) { const i = l.findIndex((t) => t.transaction.signatures[0] === o.until); if (i >= 0) l = l.slice(0, i); } return l.slice(0, 1000).map((t) => ({ signature: t.transaction.signatures[0], slot: t.slot, err: t.meta!.err, blockTime: t.blockTime })); } } };
  return { pg, db, deps, put, by, tick: (ms: number) => (clock += ms), now: () => clock, setFail: (k: number) => (fail = k), money: () => db<any>("money", { p_mint: MINT }) };
}
test("end to end: fees hatch exactly one worker per $5, and replays change nothing", { ...opt, timeout: 120000 }, async () => {
  const r = await rig(); const s = () => Math.floor(r.now() / 1000); await runKeeper(r.deps, MINT);
  for (let i = 0; i < 30; i++) r.put(A.curve, tx(sigOf(), 10 + i, s(), [{ p: PUMP, data: trade(s(), 10_000_000) }])); // 30 x 0.01 SOL x $200 = $60
  r.put(A.curve, tx(sigOf(), 50, s(), [{ p: PUMP, data: trade(s(), 5_000_000_000) }], { e: 1 }));
  r.tick(60000); await runKeeper(r.deps, MINT); let m = await r.money(); assert.equal(+m.totals.fee_lamports, 300_000_000); assert.equal(+m.totals.fee_usd_micros, 60_000_000);
  for (let i = 0; i < 3; i++) { r.tick(60000); const o: any = await runKeeper(r.deps, MINT); assert.equal(o.error, null); } m = await r.money(); assert.equal(+m.totals.trades, 30);
  await r.pg.query("update antmine.sigs set state = 0"); await r.pg.query("delete from antmine.cursors"); r.tick(60000); await runKeeper(r.deps, MINT); m = await r.money(); assert.equal(+m.totals.trades, 30); assert.equal(+m.totals.fee_lamports, 300_000_000);
  const c = Colony.restore((await r.db<any>("colony", { p_id: `live-${MINT}`, p_with_snapshot: true })).snapshot); assert.equal(c.n, 12 + 12); // founders + $60 / $5
});
test("downtime, RPC errors and graduation lose nothing", { ...opt, timeout: 180000 }, async () => {
  const r = await rig(); const s = () => Math.floor(r.now() / 1000); await runKeeper(r.deps, MINT); const pool = (fee: number) => event("amm", "BuyEvent", { pool: new PublicKey(A.pool), user: pk(), quote_amount_in: new BN(fee * 100), holder_rewards: new BN(fee), timestamp: new BN(s()) });
  for (let i = 0; i < 2300; i++) r.put(A.curve, tx(sigOf(), 100 + i, s(), [{ p: PUMP, data: trade(s(), 1_000_000) }])); for (let i = 0; i < 200; i++) r.put(A.pool, tx(sigOf(), 5000 + i, s(), [{ p: AMM, data: pool(2_000_000) }]));
  const w = pk().toBase58(); r.put(A.rewards, tx(sigOf(), 9000, s(), pay(s(), [w, pk().toBase58()], [400, 600]))); r.tick(3 * 3600_000); r.setFail(25);
  for (let i = 0; i < 4; i++) { await runKeeper(r.deps, MINT); r.tick(60000); } const m = await r.money(); assert.equal(+m.waiting, 0); assert.equal(+m.totals.trades, 2500); assert.equal(+m.totals.fee_lamports, 2_700_000_000); assert.equal(+m.totals.paid_lamports, 1000);
  const h = await r.db<any>("wallet", { p_mint: MINT, p_wallet: w }); assert.equal(h.total, "400"); assert.equal(h.count, 1);
  r.tick(400_000); await runKeeper(r.deps, MINT); const ev = await r.pg.query("select count(*)::int c from antmine.events where body->>'type' = 'payout'"); assert.equal((ev.rows[0] as any).c, 1);
});
test("a coin without holder rewards is refused instead of showing numbers", opt, async () => { const r = await rig(); r.deps.rpc.account = async () => ({ owner: SYS, data: Buffer.alloc(8) }); const o: any = await runKeeper(r.deps, MINT); assert.match(o.error, /not a Pump.fun coin/); });
test("the wrong secret gets nothing", opt, async () => { const r = await rig(); await assert.rejects(r.pg.query("select public.antmine_money('nope', 'x')")); });
test("the demo runs without touching the chain", async () => {
  const offline = async () => { throw new Error("Unexpected network call"); };
  const db: Db = async <R>(fn: string) => (fn === "begin" ? { run: 1 } : null) as R;
  const result = await runKeeper({ db, now: () => 1_800_000_000_000, usdPerAnt: 5,
    price: offline, rpc: { signatures: offline, account: offline, tx: offline } }, "");
  assert.equal(result.error, null);
  const expected = demoEvents(0, DEMO_HEADSTART).reduce((n, e) => e.type === "spawn" ? n + e.n : n, new Colony().n);
  assert.equal(result.demo.ants, expected);
});
test("pool addresses match the official SDK for every pairing, and a real wBTC coin's live pool", () => {
  const m = new PublicKey(MINT); for (const q of QUOTES) assert.equal(addresses(MINT, q.mint).pool, sdk.canonicalPumpPoolPdaWithQuote(m, new PublicKey(q.mint)).toBase58());
  assert.equal(addresses("C5xph2yL6gMdxmuLGxJBkGpmuDFfyi5fqkBNhvL6pump", WBTC).pool, "3M9sVgL4u6ATKaiExf3XhQqNfMB6ijvzk3meMcQaen1w");
});
test("a wBTC pair: fees are valued in Bitcoin at 8 decimals, hatch one worker per $5, and payouts stay in wBTC", { ...opt, timeout: 120000 }, async () => {
  const r = await rig(WBTC), s = () => Math.floor(r.now() / 1000), pool = addresses(MINT, WBTC).pool; const asked = new Set<string>();
  r.deps.price = async (m, q) => { asked.add(q.symbol); return m.map((minute) => ({ minute, usd: scaled(50000, q), source: "coinbase" as const })); };
  await runKeeper(r.deps, MINT);
  for (let i = 0; i < 30; i++) r.put(A.curve, tx(sigOf(), 10 + i, s(), [{ p: PUMP, data: trade(s(), 2000, { quote_mint: new PublicKey(WBTC) }) }])); // 30 x 0.00002 wBTC x $50,000 = $30
  for (let i = 0; i < 30; i++) r.put(pool, tx(sigOf(), 100 + i, s(), [{ p: AMM, data: event("amm", "SellEvent", { pool: new PublicKey(pool), user: pk(), quote_amount_out: new BN(200000), holder_rewards: new BN(2000), timestamp: new BN(s()) }) }])); // and $30 more after graduation
  const w = pk().toBase58(); r.put(A.rewards, tx(sigOf(), 200, s(), pay(s(), [w, pk().toBase58()], [40000, 60000])));
  for (let i = 0; i < 3; i++) { r.tick(60000); const o: any = await runKeeper(r.deps, MINT); assert.equal(o.error, null); assert.equal(o.coin.quote, WBTC); }
  const m = await r.money(); assert.deepEqual([...asked], ["wBTC"]); assert.equal(+m.totals.fee_lamports, 120_000); assert.equal(+m.totals.fee_usd_micros, 60_000_000); assert.equal(m.coin.quote, WBTC);
  assert.equal(+m.totals.paid_lamports / 10 ** quoteOf(m.coin.quote)!.decimals, 0.001); assert.equal((await r.db<any>("wallet", { p_mint: MINT, p_wallet: w })).total, "40000");
  const c = Colony.restore((await r.db<any>("colony", { p_id: `live-${MINT}`, p_with_snapshot: true })).snapshot); assert.equal(c.n, 12 + 12);
});
test("an unsupported pairing is refused instead of being counted at the wrong price", opt, async () => { const r = await rig("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"); assert.match((await checkCoin(r.deps.rpc, MINT)).reason!, /does not support/); });
test("with the address set before launch the demo keeps running, then the live colony takes over by itself", { ...opt, timeout: 120000 }, async () => {
  const r = await rig(WBTC), account = r.deps.rpc.account, s = () => Math.floor(r.now() / 1000); r.deps.rpc.account = async () => null;
  for (let i = 0; i < 2; i++) { const o: any = await runKeeper(r.deps, MINT); assert.equal(o.error, null); assert.ok(o.demo.tick > 0); assert.equal((await r.money()).coin.prelaunch, true); r.tick(60000); }
  assert.equal(await r.db("colony", { p_id: `live-${MINT}`, p_with_snapshot: false }), null);
  r.deps.rpc.account = account; r.put(A.curve, tx(sigOf(), 5, s(), [{ p: PUMP, data: trade(s(), 20000, { quote_mint: new PublicKey(WBTC) }) }])); // first buys, before the keeper notices the launch
  r.deps.price = async (m, q) => m.map((minute) => ({ minute, usd: scaled(50000, q), source: "coinbase" as const }));
  const o: any = await runKeeper(r.deps, MINT); assert.equal(o.error, null); assert.equal(o.coin.ok, true); assert.equal(o.demo, undefined); const m = await r.money(); assert.ok(!m.coin.prelaunch); assert.equal(+m.totals.fee_usd_micros, 10_000_000);
  assert.ok(await r.db("colony", { p_id: `live-${MINT}`, p_with_snapshot: false }));
});
void decodeAccount; void swap;
