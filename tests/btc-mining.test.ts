import test from "node:test";
import assert from "node:assert/strict";
import { miningReader, parseHashrate, soloOdds } from "../lib/btc-mining.ts";

test("CKPool uses decimal SI prefixes and raw H/s", () => {
  for (const [input, hs] of Object.entries({
    "12.5K": 12500,
    "500M": 5e8,
    "850G": 8.5e11,
    "450T": 45e13,
    "1.2P": 1.2e15,
    "2E": 2e18,
    " 1.5 th/s ": 1.5e12,
    "123": 123,
  }))
    assert.deepEqual(parseHashrate(input), { hashrateHs: hs, hashrateThs: hs / 1e12 });
  assert.equal(parseHashrate(42).hashrateHs, 42);
  for (const bad of [null, undefined, 0, "0", "", " ", "1Q", "5Tjunk", -1, Infinity, "T"])
    assert.equal(parseHashrate(bad).hashrateHs, 0);
});

test("solo odds use Bitcoin difficulty and seven days of work", () => {
  assert.deepEqual(soloOdds(2 ** 32, 86400000), {
    expectedBlocksPerDay: 0.001,
    dailyOdds: 1000,
    weeklyOdds: 143,
  });
  assert.equal(soloOdds(0, 1).dailyOdds, null);
  assert.equal(soloOdds(1, 0).weeklyOdds, null);
});

const mock = async (url: string) =>
  Response.json(
    url.endsWith("height")
      ? 900000
      : url.endsWith("prices")
        ? { USD: 80000 }
        : url.endsWith("blocks")
          ? [{ difficulty: 1e14 }]
          : url.endsWith("adjustment")
            ? { difficultyChange: -1, nextRetargetHeight: 901152 }
            : {
                hashrate1m: "450T",
                hashrate5m: "1.2P",
                workers: 3,
                shares: 91,
                bestshare: 100,
                bestever: 101,
                lastshare: 7,
                authorised: 1,
              },
  );

test("prelaunch still returns network and jackpot, without any pool request", async () => {
  let calls = 0;
  const read = miningReader("", "", (url) => {
    calls++;
    return mock(String(url));
  });
  const [v] = await Promise.all([read(), read()]);
  assert.equal(calls, 4);
  assert.equal(v.mode, "prelaunch");
  assert.equal(v.activeRigs, 0);
  assert.equal(v.hashrateThs, 0);
  assert.equal(v.poolUrl, null);
  assert.equal(v.blockHeight, 900000);
  assert.equal(v.difficulty, 1e14);
  assert.equal(v.nextAdjustment?.difficultyChange, -1);
  assert.equal(v.jackpotUsd, 245000);
});

test("live stats, canonical verification, caching and stale fallback", async () => {
  let time = 1,
    fail = false;
  const read = miningReader(
    "bc1example",
    "https://pool.test/stats",
    (url) => {
      if (fail) throw Error("offline");
      return mock(String(url));
    },
    () => time,
  );
  const v = await read();
  assert.equal(v.mode, "live");
  assert.equal(v.poolUrl, "https://solo.ckpool.org/users/bc1example");
  assert.equal(v.hashrateThs, 450);
  assert.equal(v.hashrate5m, 1.2e15);
  assert.equal(v.activeRigs, 3);
  assert.equal(v.bestshare, 100);
  assert.equal(v.dailyOdds, soloOdds(45e13, 1e14).dailyOdds);
  fail = true;
  assert.equal((await read()).mode, "live");
  time += 60000;
  const stale = await read();
  assert.equal(stale.mode, "unavailable");
  assert.equal(stale.hashrateThs, null);
  assert.equal(stale.networkStale, true);
  assert.equal(stale.blockHeight, 900000);
  time += 700000;
  assert.equal((await read()).blockHeight, null);
});

test("cold upstream failures and malformed data never invent mining activity", async () => {
  for (const response of [new Response(null, { status: 429 }), Response.json({ hashrate1m: "bad" })]) {
    const v = await miningReader("bc1example", "", async () => response.clone())();
    assert.equal(v.mode, "unavailable");
    assert.equal(v.jackpotUsd, null);
    assert.equal(v.dailyOdds, null);
  }
});

test("a zero current rate wins over historical work and a missing price is isolated", async () => {
  const data = await miningReader("bc1example", "", async (url) => {
    if (String(url).endsWith("prices")) return new Response(null, { status: 429 });
    if (String(url).includes("ckpool.org"))
      return Response.json({
        hashrate1m: "0",
        hashrate5m: "1P",
        workers: 0,
        bestever: 23,
      });
    return mock(String(url));
  })();
  assert.equal(data.mode, "live");
  assert.equal(data.status, "Idle");
  assert.equal(data.hashrateHs, 0);
  assert.equal(data.dailyOdds, null);
  assert.equal(data.jackpotUsd, null);
  assert.equal(data.blockHeight, 900000);
});
