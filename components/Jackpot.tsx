"use client";
import { useEffect, useState } from "react";
import type { Mining } from "@/lib/btc-mining.ts";
import { JACKPOT_BTC, type Leaderboard } from "@/lib/top-holders.ts";

const headline = "If the colony hits a block, the top 10 holders split about 3.06 BTC";

function JackpotStats({ data }: { data: Mining | null }) {
  return (
    <dl>
      <div>
        <dt>{data?.jackpotBtc ?? JACKPOT_BTC} BTC</dt>
        <dd>{data?.jackpotUsd ? "≈ $" + Math.round(data.jackpotUsd).toLocaleString("en-US") : "USD —"}</dd>
      </div>
      <div>
        <dt>Daily odds</dt>
        <dd>{data?.dailyOdds ? "1 in " + data.dailyOdds.toLocaleString("en-US") : "—"}</dd>
      </div>
    </dl>
  );
}

export function JackpotCard({ data, open, payouts }: { data: Mining | null; open: () => void; payouts: () => void }) {
  return (
    <section className="jackpot-card">
      <h2 className="heading"><span aria-hidden>₿</span> Block jackpot</h2>
      <p>{headline}</p>
      <RewardsNote payouts={payouts} compact />
      <JackpotStats data={data} />
      <button className="link" onClick={open}>Rules &amp; leaderboard ↗</button>
    </section>
  );
}

export function RewardsNote({ payouts, compact }: { payouts: () => void; compact?: boolean }) {
  return (
    <p className="rewards-note">
      Holders earn wBTC rewards for as long as they hold. The block jackpot is on top
      {compact ? "." : ": if the colony hits a block, the top 10 holders split about 3.06 BTC."}{" "}
      <button className="link" onClick={payouts}>Check wallet ↗</button>
    </p>
  );
}

export function Jackpot({ data, payouts }: { data: Mining | null; payouts: () => void }) {
  return (
    <>
      <div className="heading">Block jackpot</div>
      <h2>{headline}</h2>
      <p>The prize is real Bitcoin, paid in wrapped BTC to the winners' Solana wallets.</p>
      <JackpotStats data={data} />
      <TopHolders />
      <h3>Jackpot rules</h3>
      <ol>
        <li>Only the top 10 eligible holders of the Antmine token share the jackpot.</li>
        <li>The reward is what reaches the colony’s address: the 3.125 BTC subsidy plus transaction fees, minus the pool’s 2% fee. That is about 3.06 BTC before transaction fees.</li>
        <li>It is split pro-rata: each of the top 10 gets a share based on how much they hold.</li>
        <li>Liquidity pools, the Pump.fun bonding curve, and dev, team and treasury wallets are excluded.</li>
        <li>Holders are snapshotted at the moment the block is found (the block timestamp).</li>
        <li>Winners are paid in wrapped BTC (such as cbBTC) sent to their Solana wallets.</li>
        <li>The winning block height and hash are published, and every payout transaction is visible on Solscan, so anyone can verify the result.</li>
      </ol>
      <p>The jackpot rules are fixed and published here. Any change will be announced publicly before it applies.</p>
      <p>Solo mining is a lottery-style chance. A block may never be found, and nothing here is a promise of profit.</p>
      <RewardsNote payouts={payouts} />
    </>
  );
}

function TopHolders() {
  const [board, setBoard] = useState<Leaderboard | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
        const response = await fetch("/api/top-holders", { signal });
        if (!response.ok) throw Error();
        setBoard(await response.json());
      } catch {
        if (!controller.signal.aborted) {
          setBoard({ status: "unavailable", message: "Leaderboard temporarily unavailable", holders: [], jackpotBtc: JACKPOT_BTC });
        }
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, []);

  return (
    <>
      <h3 id="holders-title">Top 10 jackpot holders</h3>
      {board?.status !== "live" ? (
        <p className="board-status" role="status">{board?.message ?? "Loading leaderboard…"}</p>
      ) : !board.holders.length ? (
        <p className="board-status">No eligible holders yet</p>
      ) : (
        <>
          <table aria-labelledby="holders-title">
            <thead>
              <tr><th>#</th><th>Wallet</th><th>Share</th><th>Projected BTC</th></tr>
            </thead>
            <tbody>
              {board.holders.map(({ rank, owner, pctOfTop10, projectedBtc }) => (
                <tr key={owner}>
                  <td>{rank}</td>
                  <td>
                    <a href={`https://solscan.io/account/${owner}`} target="_blank" rel="noreferrer" title={owner}>
                      {owner.slice(0, 4)}…{owner.slice(-4)} ↗
                    </a>
                  </td>
                  <td>{pctOfTop10.toFixed(2)}%</td>
                  <td>{projectedBtc.toFixed(8)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <small>Estimates use the 20 largest token accounts. Final shares depend on holdings when the block is found.</small>
        </>
      )}
    </>
  );
}
