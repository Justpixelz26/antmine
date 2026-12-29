"use client";
import { useEffect, useState, type RefObject } from "react";
import type { Mining } from "@/lib/btc-mining.ts";
import type { Mine } from "@/lib/view/mine.ts";

export type BlockEvent = { height: number; at: number };
export function useBitcoin(mine: RefObject<Mine | null>) {
  const [data, setData] = useState<Mining | null>(null);
  const [blocks, setBlocks] = useState<BlockEvent[]>([]);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    let height = 0,
      shares: number | null = null,
      stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch("/api/btc-mining", { signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw Error();
        const next: Mining = await response.json();
        if (stopped) return;
        const block = next.blockHeight;
        const advanced = !!block && !!height && block > height;
        if (advanced) {
          const at = Date.now();
          setBlocks((old) => [{ height: block, at }, ...old].slice(0, 30));
        }
        if (block) height = Math.max(height, block);
        const burst = shares != null && next.shares != null && next.shares > shares;
        shares = next.shares;
        setData(next);
        setOffline(false);
        if (advanced || burst) mine.current?.setMining(next, true);
      } catch {
        if (stopped) return;
        setOffline(true);
        setData(null);
      }
      timer = setTimeout(poll, 45000);
    }
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [mine]);
  return { data, blocks, offline };
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 4 });
const format = (value?: number | null) => (value == null ? "—" : compact.format(value));
export function Bitcoin({
  data: d,
  offline,
  explain,
  focus,
}: {
  data: Mining | null;
  offline: boolean;
  explain: () => void;
  focus?: () => void;
}) {
  return (
    <section className="bitcoin">
      <h2 className="heading">
        <span aria-hidden>₿</span> BTC Solo Lottery
      </h2>
      <strong>
        {d?.jackpotBtc ?? "—"} BTC <small>After pool fee</small>
      </strong>
      <div className="btc-price">
        {d?.jackpotUsd ? "≈ $" + Math.round(d.jackpotUsd).toLocaleString("en-US") : "USD —"}
        {d?.blockHeight && <a href={"https://mempool.space/block/" + d.blockHeight}>#{d.blockHeight} ↗</a>}
      </div>
      <dl>
        <div>
          <dt>Colony hashrate</dt>
          <dd>
            {d?.mode === "prelaunch" || d?.hashrateThs == null
              ? "—"
              : d.hashrateThs.toLocaleString("en-US", { maximumSignificantDigits: 5 }) + " TH/s"}
          </dd>
        </div>
        <div>
          <dt>Best dig (share) / network difficulty</dt>
          <dd title={`Best share / Network difficulty · ${d?.bestshare ?? "—"} / ${d?.difficulty ?? "—"}`}>
            {format(d?.bestshare)} / {format(d?.difficulty)}
          </dd>
        </div>
        <div>
          <dt>Worker ants online</dt>
          <dd>{d?.mode === "prelaunch" ? "—" : d?.activeRigs ?? "—"}</dd>
        </div>
        <div>
          <dt>Odds of striking a block today</dt>
          <dd>{d?.dailyOdds ? "1 in " + d.dailyOdds.toLocaleString("en-US") : "—"}</dd>
        </div>
      </dl>
      <div className="btc-state">
        {offline
          ? "Telemetry unavailable"
          : d?.mode === "prelaunch"
            ? "Worker stats unavailable"
            : (d?.status ?? "Connecting…")}
        {d?.networkStale && " · Network data delayed"}
      </div>
      <div className="btc-actions">
        {focus && <button onClick={focus}>View ASIC chamber ↗</button>}
        <button onClick={explain}>Verify it yourself ↗</button>
        {d?.poolUrl && (
          <a href={d.poolUrl} title={d.address ?? ""}>
            Verify on CKPool ↗
          </a>
        )}
      </div>
    </section>
  );
}
