import test from "node:test";
import assert from "node:assert/strict";
import { rankHolders } from "../lib/top-holders.ts";
import { GET } from "../app/api/top-holders/route.ts";
import { addresses } from "../lib/chain/decode.ts";
import { WBTC } from "../lib/chain/quote.ts";
import { site } from "../site.config.ts";

test("aggregate raw units by owner and exclude only configured owners or accounts", () => {
  const accounts = [
    { address: "a", owner: "one", amount: "125" },
    { address: "b", owner: "two", amount: "100" },
    { address: "c", owner: "two", amount: "275" },
    { address: "d", owner: "one", amount: "800" },
    { address: "e", owner: "pool", amount: "900" },
    { address: "f", owner: "team", amount: "700" },
  ];
  assert.deepEqual(rankHolders(accounts, 2, "pool, d\nteam"), [
    { rank: 1, owner: "two", balance: 3.75, pctOfTop10: 75, projectedBtc: 2.296875 },
    { rank: 2, owner: "one", balance: 1.25, pctOfTop10: 25, projectedBtc: 0.765625 },
  ]);
  assert.deepEqual(rankHolders(accounts, 2, "one two pool team"), []);
});

test("cut at ten before computing percentages and projected BTC, retaining raw precision", () => {
  const accounts = Array.from({ length: 12 }, (_, i) => ({
    address: "account" + i, owner: "owner" + i, amount: String(9007199254740992n + BigInt(i)),
  }));
  const top = rankHolders(accounts, 6);
  assert.equal(top.length, 10);
  assert.equal(top[0].owner, "owner11");
  assert.equal(top[9].owner, "owner2");
  assert.ok(Math.abs(top.reduce((sum, h) => sum + h.pctOfTop10, 0) - 100) < 1e-10);
  assert.ok(Math.abs(top.reduce((sum, h) => sum + h.projectedBtc, 0) - 3.0625) < 1e-10);
});

test("leaderboard route handles launch, parsed owners and RPC errors", async (t) => {
  const env = { ...process.env };
  const priorMint = site.mint;
  t.after(() => { process.env = env; site.mint = priorMint; });
  delete process.env.ANTMINE_MINT;
  delete process.env.ANTMINE_JACKPOT_EXCLUDE;
  site.mint = "";
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const { method, params } = JSON.parse(String(init.body));
    calls.push(method);
    if (method === "getTokenLargestAccounts") {
      assert.deepEqual(params, ["mint"]);
      return Response.json({ result: { value: [{ address: "token", amount: "300", decimals: 2 }] } });
    }
    assert.deepEqual(params, [["token"], { encoding: "jsonParsed" }]);
    return Response.json({ result: { value: [{ data: { parsed: { info: { owner: "wallet" } } } }] } });
  });
  const before = await GET();
  assert.equal(before.status, 200);
  assert.match(before.headers.get("Cache-Control")!, /s-maxage=60/);
  assert.deepEqual(await before.json(), {
    status: "prelaunch", message: "Leaderboard goes live at launch", jackpotBtc: 3.0625, holders: [],
  });
  assert.deepEqual(calls, []);
  site.mint = "mint";
  const live = await (await GET()).json();
  assert.equal(live.status, "live");
  assert.equal(live.holders[0].owner, "wallet");
  assert.equal(live.holders[0].balance, 3);
  assert.deepEqual(calls, ["getTokenLargestAccounts", "getMultipleAccounts"]);
  t.mock.method(globalThis, "fetch", async () => Response.json({ error: "private details" }));
  const failed = await GET();
  assert.equal(failed.status, 200);
  assert.deepEqual(await failed.json(), {
    status: "unavailable", message: "Leaderboard temporarily unavailable", jackpotBtc: 3.0625, holders: [],
  });
});

test("leaderboard retries both reads in order with a fresh timeout per endpoint", async (t) => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  process.env.ANTMINE_MINT = "mint";
  process.env.HELIUS_RPC_URL = " https://custom.invalid/ ";
  process.env.HELIUS_API_KEY = " test/key ";
  const endpoints = [
    "https://custom.invalid/",
    "https://mainnet.helius-rpc.com/?api-key=test%2Fkey",
    "https://api.mainnet-beta.solana.com",
  ];
  const calls: [number, string][] = [];
  const signals = new Set<AbortSignal>();
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const { method } = JSON.parse(String(init.body));
    const endpoint = endpoints.indexOf(url);
    calls.push([endpoint, method]);
    signals.add(init.signal!);
    if (endpoint === 0) return new Response(null, { status: 429 });
    if (endpoint === 1) {
      if (method === "getMultipleAccounts") return Response.json({ error: { message: url } });
      return Response.json({ result: { value: [{ address: "token", amount: "300", decimals: 2 }] } });
    }
    return Response.json({ result: { value: [] } });
  });
  const response = await GET();
  assert.equal((await response.json()).status, "live");
  assert.match(response.headers.get("Cache-Control")!, /s-maxage=60/);
  assert.deepEqual(calls, [
    [0, "getTokenLargestAccounts"], [1, "getTokenLargestAccounts"],
    [1, "getMultipleAccounts"], [2, "getTokenLargestAccounts"],
  ]);
  assert.equal(signals.size, 3);

  calls.length = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push([endpoints.indexOf(url), JSON.parse(String(init.body)).method]);
    if (url === endpoints[0]) throw new DOMException(url, "TimeoutError");
    return Response.json({ result: { value: [] } });
  });
  assert.equal((await (await GET()).json()).status, "live");
  assert.deepEqual(calls, [[0, "getTokenLargestAccounts"], [1, "getTokenLargestAccounts"]]);
});

test("Pump.fun's curve and pool never take a jackpot place, with no setup", async (t) => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  const mint = "C5xph2yL6gMdxmuLGxJBkGpmuDFfyi5fqkBNhvL6pump";
  process.env.ANTMINE_MINT = mint;
  process.env.ANTMINE_JACKPOT_EXCLUDE = "dev";
  const owners = [addresses(mint).curve, addresses(mint, WBTC).pool, "dev", "holder"];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) =>
    Response.json({ result: { value: JSON.parse(String(init.body)).method === "getTokenLargestAccounts"
      ? owners.map((_, i) => ({ address: "account" + i, amount: String(900 - i), decimals: 6 }))
      : owners.map((owner) => ({ data: { parsed: { info: { owner } } } })) } }));
  const { holders } = await (await GET()).json();
  assert.deepEqual(holders.map((h: { owner: string }) => h.owner), ["holder"]);
});

test("an address that is not on-chain yet still counts as before launch", async (t) => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  process.env.ANTMINE_MINT = "mint";
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) =>
    JSON.parse(String(init.body)).method === "getAccountInfo"
      ? Response.json({ result: { value: null } })
      : Response.json({ error: { code: -32602, message: "worded any way" } }, { status: 400 }));
  assert.equal((await (await GET()).json()).status, "prelaunch");
});
