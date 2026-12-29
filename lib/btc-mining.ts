import { JACKPOT_BTC } from "./top-holders.ts";

const scales = ["", "K", "M", "G", "T", "P", "E"];

function rate(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== "string") return null;
  const match = /^(\d+(?:\.\d+)?|\.\d+)\s*([KMGTPE]?)(?:H\/S)?$/i.exec(value.trim());
  if (!match) return null;
  const hs = Number(match[1]) * 1000 ** scales.indexOf(match[2].toUpperCase());
  return Number.isFinite(hs) ? hs : null;
}

export function parseHashrate(value: unknown) {
  const hashrateHs = rate(value) ?? 0;
  return { hashrateHs, hashrateThs: hashrateHs / 1e12 };
}

export function soloOdds(hs: number | null, difficulty: number | null) {
  const daily =
    hs === 0
      ? 0
      : hs && difficulty && hs > 0 && difficulty > 0
        ? (hs * 86400) / (difficulty * 2 ** 32)
        : null;
  return {
    expectedBlocksPerDay: daily,
    dailyOdds: daily ? Math.round(1 / daily) : null,
    weeklyOdds: daily ? Math.round(1 / (7 * daily)) : null,
  };
}

const numeric = (v: unknown) => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
};
function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}
function poolStats(value: unknown) {
  const data = fields(value);
  const rates = [data.hashrate1m, data.hashrate5m, data.hashrate1hr, data.hashrate1d].map(rate);
  const hs = rates.find((v) => v !== null);
  if (hs == null) return null;
  const workers = numeric(data.workers);
  return {
    ...parseHashrate(hs),
    hashrate1m: rates[0],
    hashrate5m: rates[1],
    hashrate1hr: rates[2],
    hashrate1d: rates[3],
    workers,
    activeRigs: workers,
    shares: numeric(data.shares),
    bestshare: numeric(data.bestshare),
    bestever: numeric(data.bestever),
    lastshare: numeric(data.lastshare),
    authorised: numeric(data.authorised),
  };
}

const api = "https://mempool.space/api";
export function miningReader(address = "", override = "", request = fetch, now = Date.now) {
  const poolUrl = address ? "https://solo.ckpool.org/users/" + encodeURIComponent(address) : null;
  // Cache independently so a rate-limited source can't erase another source's fresh data.
  function source<T>(url: string, decode: (value: unknown) => T | null) {
    let last: T | null = null,
      expires = 0,
      updated = 0;
    let pending: Promise<{ value: T | null; stale: boolean }> | undefined;
    async function refresh() {
      let stale = true;
      try {
        const response = await request(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
        if (response.ok) {
          const value = decode(await response.json());
          if (value != null) {
            last = value;
            updated = now();
            stale = false;
          }
        }
      } catch {
        /* Offline, timeout or malformed response. Retry after the cache window. */
      }
      expires = now() + 40_000;
      return { value: now() - updated <= 600_000 ? last : null, stale };
    }
    return () => {
      if (!pending || now() >= expires) {
        expires = Infinity;
        pending = refresh();
      }
      return pending;
    };
  }
  const tip = source(api + "/blocks/tip/height", (v) =>
    typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null,
  );
  const blocks = source(api + "/v1/blocks", (v) =>
    Array.isArray(v) ? numeric(fields(v[0]).difficulty) || null : null,
  );
  const prices = source(api + "/v1/prices", (v) => numeric(fields(v).USD) || null);
  const adjustment = source(api + "/v1/difficulty-adjustment", (value) => {
    const v = fields(value);
    return Number.isFinite(v.difficultyChange)
      ? {
          difficultyChange: Number(v.difficultyChange),
          nextRetargetHeight: numeric(v.nextRetargetHeight),
          estimatedRetargetDate: numeric(v.estimatedRetargetDate),
        }
      : null;
  });
  const pool = poolUrl ? source(override || poolUrl, poolStats) : null;
  return async () => {
    const [height, difficulty, price, next, result] = await Promise.all([
      tip(),
      blocks(),
      prices(),
      adjustment(),
      pool?.(),
    ]);
    const stats = result?.stale ? null : result?.value;
    const mode = !pool ? "prelaunch" : stats ? "live" : "unavailable";
    const hashrateHs = stats?.hashrateHs ?? (pool ? null : 0);
    return {
      mode,
      status: !pool ? "Waiting for launch" : !stats ? "Pool unavailable" : hashrateHs ? "Mining" : "Idle",
      address: address || null,
      maskedAddress: address ? address.slice(0, 6) + "…" + address.slice(-6) : null,
      poolUrl,
      blockHeight: height.value,
      difficulty: difficulty.value,
      nextAdjustment: next.value,
      btcUsd: price.value,
      jackpotBtc: JACKPOT_BTC,
      jackpotUsd: price.value && price.value * JACKPOT_BTC,
      networkStale: height.stale || difficulty.stale || price.stale,
      adjustmentStale: next.stale,
      ...stats,
      hashrateHs,
      hashrateThs: stats?.hashrateThs ?? (pool ? null : 0),
      activeRigs: stats?.workers ?? (pool ? null : 0),
      bestshare: stats?.bestshare ?? null,
      shares: stats?.shares ?? null,
      ...soloOdds(hashrateHs, difficulty.value),
    };
  };
}
export type Mining = Awaited<ReturnType<ReturnType<typeof miningReader>>>;
