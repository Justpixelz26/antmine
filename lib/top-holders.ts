/** Block subsidy minus CKPool's 2% fee. Transaction fees would come on top. */
export const JACKPOT_BTC = 3.0625;

type TokenAccount = { address: string; owner: string; amount: string };

export function rankHolders(accounts: TokenAccount[], decimals: number, exclusions = "") {
  const excluded = new Set(exclusions.split(/[,\s]+/));
  const balances = new Map<string, bigint>();
  for (const { address, owner, amount } of accounts) {
    if (excluded.has(address) || excluded.has(owner)) continue;
    const raw = BigInt(amount);
    if (raw > 0n) balances.set(owner, (balances.get(owner) ?? 0n) + raw);
  }

  // Keep raw units exact through the cutoff, even above Number.MAX_SAFE_INTEGER.
  const top = [...balances].sort(([, a], [, b]) => (a > b ? -1 : a < b ? 1 : 0)).slice(0, 10);
  const total = top.reduce((sum, [, amount]) => sum + amount, 0n);
  return top.map(([owner, amount], index) => {
    const share = Number(amount) / Number(total);
    return {
      rank: index + 1,
      owner,
      balance: Number(amount) / 10 ** decimals,
      pctOfTop10: 100 * share,
      projectedBtc: JACKPOT_BTC * share,
    };
  });
}

export type Leaderboard = { jackpotBtc: number } & (
  | { status: "live"; mint: string; holders: ReturnType<typeof rankHolders>; updatedAt: string }
  | { status: "prelaunch" | "unavailable"; message: string; holders: [] }
);
