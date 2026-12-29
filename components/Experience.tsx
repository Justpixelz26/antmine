"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bitcoin, useBitcoin, type BlockEvent } from "./Bitcoin";
import { Jackpot, JackpotCard, RewardsNote } from "./Jackpot";
import type { Hooks, Mine, Pick } from "@/lib/view/mine.ts";
import type { Info } from "@/lib/view/worker.ts";
import type { State } from "@/lib/state.ts";
import { STAGES } from "@/lib/sim/engine.ts";
import { REGIONS, RID } from "@/lib/sim/world.ts";
import { antName, jobText, logText, roomTitle, taskText } from "@/lib/view/words.ts";
const bitcoinAddress = "bc1qwea4hfcyxpp8ku56k4wum7w28px36p7nakjywe";
const num = (n: number, d = 0) =>
    n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }),
  rewardAmount = (n: number, symbol: string) => n.toLocaleString("en-US", { maximumFractionDigits: 9 }) + " " + symbol;
const ago = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60
    ? "just now"
    : s < 3600
      ? `${Math.floor(s / 60)} min ago`
      : s < 86400
        ? `${Math.floor(s / 3600)} h ago`
        : `${Math.floor(s / 86400)} d ago`;
};
type Panel = "btc" | "jackpot" | "how" | "payouts" | "log" | "colony" | null;
export function Experience({ mint, x }: { mint: string; x: string }) {
  const host = useRef<HTMLDivElement>(null),
    mine = useRef<Mine | null>(null);
  const [info, setInfo] = useState<Info | null>(null),
    [state, setState] = useState<Omit<State, "snapshot"> | null>(null),
    [pick, setPick] = useState<Pick>(null),
    [panel, setPanel] = useState<Panel>(null),
    [ready, setReady] = useState(false),
    [err, setErr] = useState(""),
    [catching, setCatching] = useState(0),
    [noGl, setNoGl] = useState(false),
    [speed, setSpeed] = useState(1);
  const btc = useBitcoin(mine);
  // The first network response can arrive before the dynamic Three.js import.
  useEffect(() => {
    if (ready) mine.current?.setMining(btc.data);
  }, [ready, btc.data]);
  const loaded = useRef(0),
    colonyOf = useRef(0),
    playback = useRef(1);
  const pull = useCallback(async (full: boolean) => {
    try {
      const r = await fetch(`/api/state${full ? "?full=1" : ""}`),
        j = (await r.json()) as State & { error?: string };
      if (!r.ok) throw new Error(j.error);
      const now = j.now + Number(r.headers.get("age") ?? 0) * 1000;
      const { snapshot, ...rest } = j;
      setState(rest);
      setErr("");
      // At launch the demo hands over to the live colony. Open pages switch without a reload.
      if (!full && loaded.current && j.mode !== "waiting" && j.genesis !== colonyOf.current) {
        loaded.current = 0;
        playback.current = 1;
        setSpeed(1);
        mine.current?.setSpeed(1);
        return pull(true);
      }
      if (full && snapshot && (playback.current === 1 || !loaded.current)) {
        mine.current?.post({
          type: "load",
          demo: j.mode === "demo",
          snapshot,
          genesis: j.genesis,
          events: j.events,
          now,
        });
        loaded.current = Date.now();
        colonyOf.current = j.genesis;
      } else if (!full) mine.current?.post({ type: "events", events: j.events });
      return j.mode;
    } catch (e) {
      setErr((e as Error).message || "No connection to the mine.");
      return null;
    }
  }, []);
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    const el = host.current!;
    const fail = () => {
      setNoGl(true);
      setReady(true);
    };
    const hooks: Hooks = {
      info: setInfo,
      pick: (p) => {
        setPick(p);
        if (p) setPanel(null);
      },
      ready: () => setReady(true),
      fail,
      catching: (n) => setCatching(n > 240 ? n : 0),
    };
    const load = import("@/lib/view/mine.ts");
    void (async () => {
      try {
        const { Mine } = await load;
        if (!live) return;
        const m = (mine.current = new Mine(el, hooks));
        if (playback.current !== 1) m.setSpeed(playback.current);
        void pull(true);
        try {
          m.start();
        } catch {
          fail();
        }
      } catch {
        fail();
      }
    })();
    const loop = async () => {
      if (!live) return;
      if (document.visibilityState === "visible")
        await pull(!loaded.current || (playback.current === 1 && Date.now() - loaded.current > 15 * 60_000));
      timer = setTimeout(loop, 12_000);
    };
    timer = setTimeout(loop, 8_000);
    const vis = () => {
      if (
        document.visibilityState === "visible" &&
        loaded.current &&
        Date.now() - loaded.current > 5 * 60_000
      )
        void pull(true);
    };
    document.addEventListener("visibilitychange", vis);
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA/.test(t.tagName) && e.key !== "Escape") return;
      if (e.key === "Escape") {
        setPanel(null);
        setPick(null);
        mine.current?.watch(-1);
        return;
      }
      const m = mine.current;
      if (!m) return;
      if (e.key === "ArrowDown") m.pan(0, -1);
      else if (e.key === "ArrowUp") m.pan(0, 1);
      else if (e.key === "ArrowLeft") m.pan(-1, 0);
      else if (e.key === "ArrowRight") m.pan(1, 0);
      else if (e.key === "+" || e.key === "=") m.zoom(1.25);
      else if (e.key === "-") m.zoom(0.8);
      else return;
      m.follow = -1;
    };
    addEventListener("keydown", key);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", vis);
      removeEventListener("keydown", key);
      mine.current?.destroy();
      mine.current = null;
    };
  }, [pull]);
  const m = state?.money ?? null,
    demo = state?.mode === "demo",
    launched = !!mint && state?.mode === "live";
  function toggle(p: Panel) {
    mine.current?.watch(-1);
    setPick(null);
    setPanel((q) => (q === p ? null : p));
  }
  function rate(s: number) {
    setSpeed(s);
    playback.current = s;
    mine.current?.setSpeed(s);
    if (s === 1 && !demo) void pull(true);
  }
  const timeline = (
    <section className="stages">
      <Heading icon="levels">Mine stages</Heading>
      {["Surface", ...STAGES].map((s, i) => (
        <button
          key={s}
          disabled={noGl || !info || i > info.stage}
          className={i === info?.stage ? "current" : ""}
          onClick={() => {
            setPick(null);
            setPanel(null);
            mine.current?.goLevel(i);
          }}
          title={i ? s : "Surface headframe"}
        >
          <i />
          {s.replace("The ", "")}
          {i === info?.stage && <small>Now · {Math.floor(info.progress * 100)}%</small>}
        </button>
      ))}
    </section>
  );
  const colony = info && (
    <Colony
      info={info}
      go={(id) => {
        setPanel(null);
        mine.current?.goRoom(id);
      }}
    />
  );
  const lottery = <Bitcoin data={btc.data} offline={btc.offline} explain={() => toggle("how")} focus={noGl ? undefined : () => {
    setPanel(null);
    mine.current?.goAsic();
  }} />;
  const payouts = () => toggle("payouts");
  const jackpot = <JackpotCard data={btc.data} open={() => toggle("jackpot")} payouts={payouts} />;
  return (
    <main data-ready={ready}>
      <div
        ref={host}
        className={noGl ? "mine still" : "mine"}
        role="img"
        aria-label={
          noGl
            ? "Still view of the demo mine"
            : "Live 3D ant mine. Drag to orbit, right-drag or use two fingers to pan, scroll or pinch to zoom."
        }
      />
      {noGl && <p className="nogl">Still view · WebGL unavailable</p>}
      <aside className="left">
        <header>
          <button className="brand" onClick={() => mine.current?.reset()}>
            <span translate="no">antmine</span>
            <svg viewBox="0 0 60 42" fill="currentColor" aria-hidden>
              <g transform="rotate(-23 30 21)">
                <ellipse cx="14" cy="20" rx="12" ry="8" />
                <ellipse cx="33" cy="20" rx="6.5" ry="5.5" />
                <circle cx="46" cy="18" r="7" />
                <path
                  d="M31 21 19 27 12 34M34 22 29 30 26 39M37 21 42 27 43 40M48 13 52 7 58 9M45 13 46 5 51 2"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  fill="none"
                  strokeLinecap="round"
                />
              </g>
            </svg>
          </button>
          <p className="status">
            <i />
            {demo ? "3D simulation" : state?.mode === "live" ? "Live colony" : state?.note || "Connecting…"}
            {demo && <span>Demo ants</span>}
          </p>
          <h1>Every ant is a miner. The colony is solo-mining real Bitcoin.</h1>
          <p className="intro">Follow the ants to the ASIC chamber. Their digging represents the work of rented miners. Your device never mines.</p>
        </header>
        {timeline}
        {colony}
        {x && <a href={"https://x.com/" + x}>@{x} ↗</a>}{" "}
        {launched && <a href={"https://pump.fun/coin/" + mint}>Buy on Pump.fun ↗</a>}
      </aside>
      {mint && (
        <div className="token">
          <Address mint={mint} compact />
          <p>
            {demo && <span>Not live yet</span>}
            {launched && <a href={"https://pump.fun/coin/" + mint}>Buy on Pump.fun ↗</a>}
            {x && <a href={"https://x.com/" + x}>@{x} ↗</a>}
          </p>
        </div>
      )}
      <aside className="right">
        {lottery}
        {jackpot}
        <section className="feed">
          <Heading icon="log">Colony log</Heading>
          {btc.blocks.slice(0, 1).map(b => <div key={b.height}><Icon name="gem" /><p>Bitcoin block #{b.height} found on the network.<time>{ago(Date.now() - b.at)}</time></p></div>)}
          {info?.log.slice(0, 5).map((l, i) => (
            <div key={l.t + "-" + i}>
              <Icon
                name={
                  l.k === "vote"
                    ? "vote"
                    : l.k === "hatch"
                      ? "workers"
                      : l.k === "payout"
                        ? "fees"
                        : l.k === "newseam"
                          ? "gem"
                          : "pick"
                }
              />
              <p>
                {logText(l)}
                <time>{ago((info.tick - l.t) * 250)}</time>
              </p>
            </div>
          ))}
          <button className="link" onClick={() => toggle("log")}>
            View colony log <span>↗</span>
          </button>
        </section>
      </aside>
      <button className="btc-mobile" onClick={() => toggle("btc")}>₿ Solo lottery ↗</button>
      <button className="mobile" onClick={() => toggle("colony")}>
        {info ? STAGES[info.stage - 1] : "Colony"}　⌄
      </button>
      {info && (
        <button className="summary" onClick={() => toggle("colony")}>
          <span>
            Workers<b>{num(info.ants + info.reserve)}</b>
          </span>
          <span>
            Loads mined<b>{num(info.total)}</b>
          </span>
          <span>
            Loads / min<b>{num(info.rate)}</b>
          </span>
          <span>
            Jackpot<b>3.06 BTC</b>
          </span>
        </button>
      )}
      {info && info.log[0] && (
        <button className="mobile-log" onClick={() => toggle("log")}>
          <Icon name="log" />
          {logText(info.log[0])}
        </button>
      )}
      <footer>
        <button onClick={() => toggle("how")}>
          <Icon name="help" />
          How it works
        </button>
        <div className="controls" aria-label="View and playback controls">
          <div>
            <button aria-label="Zoom out" disabled={noGl} onClick={() => mine.current?.zoom(0.8)}>
              −
            </button>
            <button aria-label="Zoom in" disabled={noGl} onClick={() => mine.current?.zoom(1.25)}>
              +
            </button>
          </div>
          <button disabled={noGl} onClick={() => mine.current?.reset()} aria-label="Reset view">
            <Icon name="reset" />
            <span>Reset view</span>
          </button>
          <div>
            <button onClick={() => rate(speed ? 0 : 1)} aria-label={speed ? "Pause" : "Play"}>
              <Icon name={speed ? "pause" : "play"} />
            </button>
            {(demo ? [1, 3, 10] : [0.5, 1]).map((s) => (
              <button key={s} aria-pressed={speed === s} onClick={() => rate(s)}>
                {s}×
              </button>
            ))}
          </div>
        </div>
        <button onClick={() => toggle("jackpot")}>
          <Icon name="wallet" />
          Jackpot
        </button>
      </footer>
      {pick?.kind === "ant" && (
        <AntCard
          key={pick.id}
          id={pick.id}
          mine={mine}
          demo={demo}
          close={() => {
            setPick(null);
            mine.current?.watch(-1);
          }}
        />
      )}
      {pick?.kind === "room" && info && <RoomCard id={pick.id} info={info} close={() => setPick(null)} />}
      {panel && (
        <>
          <div className="veil" onClick={() => setPanel(null)} />
          <div
            key={panel}
            tabIndex={-1}
            ref={(e) => {
              if (e && !e.contains(document.activeElement)) e.focus({ preventScroll: true });
            }}
            className={`panel ${panel}`}
            role="dialog"
            aria-label={
              { btc: "BTC Solo Lottery", how: "How it works", jackpot: "Block jackpot", payouts: "wBTC rewards", log: "Colony log", colony: "Colony" }[panel]
            }
          >
            <button className="close" onClick={() => setPanel(null)} aria-label="Close">
              ×
            </button>
            {panel === "btc" && lottery}
            {panel === "how" && <How mint={mint} payouts={payouts} />}
            {panel === "jackpot" && <Jackpot data={btc.data} payouts={payouts} />}
            {panel === "payouts" && <Payouts money={m} mode={state?.mode ?? null} />}
            {panel === "log" && info && <LogList info={info} blocks={btc.blocks} />}
            {panel === "colony" && (
              <div className="stack">
                {x && <a href={"https://x.com/" + x}>@{x} ↗</a>}{" "}
                {launched && <a href={"https://pump.fun/coin/" + mint}>Buy on Pump.fun ↗</a>}
                {timeline}
                {colony}
                {jackpot}
                <button className="link" onClick={() => toggle("log")}>
                  Colony log ↗
                </button>
              </div>
            )}
          </div>
        </>
      )}
      {catching > 0 && (
        <p className="toast" role="status">
          Catching up with the colony…
        </p>
      )}
      {err && (
        <p className="toast" role="status">
          {err} Trying again.
        </p>
      )}
    </main>
  );
}
function Address({ mint, compact }: { mint: string; compact?: boolean }) {
  const [ok, set] = useState(false);
  return (
    <div className="ca">
      {compact && <b>CA</b>}
      <code translate="no">{mint}</code>
      <button
        aria-label="Copy contract address"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(mint);
            set(true);
            setTimeout(() => set(false), 1600);
          } catch {
            set(false);
          }
        }}
      >
        {ok ? "Copied" : compact ? "Copy" : "Copy address"}
      </button>
    </div>
  );
}
function Meter({ v, label }: { v: number; label: string }) {
  return (
    <div
      className="meter"
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(v * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <i style={{ transform: `scaleX(${Math.max(0.004, Math.min(1, v))})` }} />
    </div>
  );
}
const paths: Record<string, string> = {
  levels: "M2 7 12 2 22 7 12 12Z M2 12 12 17 22 12 M2 17 12 22 22 17",
  workers: "M15 21v-2a6 5 0 0 0-12 0v2M9 11a4 4 0 1 0-.01 0M17 4q6 4 0 7M18 15q4 1 4 6",
  gem: "M3 9 7 4H17L21 9 12 20Z M3 9H21 M9 9 12 20 15 9 12 4Z",
  pick: "M3 21 16 8 M6 4Q17 3 21 17L14 10Z",
  fees: "M3 6H17L21 3H7ZM3 11H17L21 14H7ZM3 21H17L21 18H7Z",
  log: "M3 6H4 M9 6H21 M3 12H4 M9 12H21 M3 18H4 M9 18H21",
  vote: "M4 4H20V20H4Z M8 12 11 15 17 9",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1M12 17h.01",
  wallet: "M21 9V6H4a2 2 0 0 1 0-4H17V6M2 4V18Q2 20 4 20H21V15M22 10H16a2 2 0 0 0 0 5H22Z",
  reset: "M4 4v6h6 M4 10a8.5 8.5 0 1 1 1 7",
  pause: "M9 5V19M15 5V19",
  play: "M7 4 19 12 7 20Z",
};
function Icon({ name }: { name: string }) {
  return (
    <svg
      aria-hidden
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "pause" ? 3.6 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
function Heading({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <h2 className="heading">
      <Icon name={icon} />
      {children}
    </h2>
  );
}
function Colony({ info, go }: { info: Info; go: (id: string) => void }) {
  const seam = info.log.find(
    (l) =>
      l.k === "newseam" &&
      typeof l.a === "string" &&
      info.seam[RID[l.a]] > 0 &&
      Number(l.b) >= info.seam[RID[l.a]],
  );
  const name = String(seam?.a);
  const share = seam ? 1 - info.seam[RID[name]] / Number(seam.b) : 0;
  return (
    <section>
      <Heading icon="workers">Colony</Heading>
      <dl>
        <div>
          <dt>Workers</dt>
          <dd>{num(info.ants + info.reserve)}</dd>
        </div>
        <div>
          <dt>Loads mined</dt>
          <dd>{num(info.total)}</dd>
        </div>
        <div>
          <dt>Loads / min</dt>
          <dd>{num(info.rate)}</dd>
        </div>
      </dl>
      {[info.dig, info.build].map(
        (j) =>
          j && (
            <button className="job" key={j.id} onClick={() => go(j.room)}>
              <span>
                {jobText(j.id)} <b>{Math.floor(j.share * 100)}%</b>
              </span>
              <Meter v={j.share} label={jobText(j.id)} />
            </button>
          ),
      )}
      {seam && !info.dig && (
        <button className="job" onClick={() => go(name)}>
          <span>
            {roomTitle(name)} <b>{Math.floor(share * 100)}%</b>
          </span>
          <Meter v={share} label="Seam mined" />
        </button>
      )}
    </section>
  );
}
function AntCard({
  id,
  mine,
  demo,
  close,
}: {
  id: number;
  mine: React.RefObject<Mine | null>;
  demo: boolean;
  close: () => void;
}) {
  const [a, set] = useState(() => mine.current?.ant(id) ?? null);
  useEffect(() => {
    const t = setInterval(() => set(mine.current?.ant(id) ?? null), 400);
    return () => clearInterval(t);
  }, [id, mine]);
  if (!a) return null;
  const age = (a.tick - a.born) * 250;
  return (
    <aside className="card" aria-label="Selected ant">
      <button className="close" onClick={close} aria-label="Close">
        ×
      </button>
      <h2>{antName(id)}</h2>
      <p className="sub">
        {id < 12 ? "Founder" : `Worker ${num(id + 1)}`}, hatched {ago(age)}
        {demo && id >= 12 ? " in the demo" : ""}
      </p>
      <p className="task">{taskText(a.st, a.load, a.room)}</p>
      <dl>
        <div>
          <dt>Cells dug</dt>
          <dd>{num(a.dug)}</dd>
        </div>
        <div>
          <dt>Ore cut</dt>
          <dd>{num(a.mined)}</dd>
        </div>
        <div>
          <dt>Trips made</dt>
          <dd>{num(a.hauled)}</dd>
        </div>
      </dl>
    </aside>
  );
}
const ABOUT: Record<string, string> = {
  queen: "Where every new worker hatches.",
  depot: "Everything the colony mines ends up here before it's built into something.",
  workshop: "Tools, timber and the first forge.",
  mess: "The colony farms its own fungus for food.",
  railyard: "Ore wagons are sorted here for the hoist.",
  refinery: "A crew of ants turns copper and iron into alloy.",
  silo: "Overflow storage for the deep levels.",
  drill1: "Crewed around the clock. Pulls crystal straight from the rock.",
  drill2: "Crewed around the clock. Pulls cobalt straight from the rock.",
  pump: "Keeps the deep levels dry.",
  mega: "The bucket-wheel excavator and gantry. The biggest thing ants have ever built.",
  power: "Runs the lights and the big machines.",
};
function RoomCard({ id, info, close }: { id: string; info: Info; close: () => void }) {
  const i = RID[id],
    r = REGIONS[i],
    open = info.open[i],
    built = info.built[i],
    job = [info.dig, info.build].find((j) => j?.room === id);
  const vein = r.kind === "vein";
  return (
    <aside className="card" aria-label="Selected room">
      <button className="close" onClick={close} aria-label="Close">
        ×
      </button>
      <h2>{open || job ? roomTitle(id) : "Solid ground"}</h2>
      <p className="sub">
        Level {r.level}
        {info.tier[i] ? `, tier ${info.tier[i] + 1}` : ""}
      </p>
      <p className="task">
        {job
          ? `${jobText(job.id)}: ${Math.floor(job.share * 100)}%`
          : !open
            ? "The ants haven't dug here yet."
            : vein
              ? info.seam[i] > 0
                ? `${num(info.seam[i])} loads left in this seam.`
                : "Seam worked out. The ants are looking for the next one."
              : built
                ? ABOUT[id]
                : "Dug out, waiting for its machinery."}
      </p>
    </aside>
  );
}
function LogList({ info, blocks }: { info: Info; blocks: BlockEvent[] }) {
  return (
    <>
      <h2>Colony log</h2>
      <p className="sub">Bitcoin blocks come from the live network. Ant activity is simulated.</p>
      <ol className="log">
        {blocks.map(b => <li key={b.height}><a href={"https://mempool.space/block/" + b.height}>Bitcoin network block #{b.height} ↗</a><time>{ago(Date.now() - b.at)}</time></li>)}
        {info.log.map((l, i) => (
          <li key={`${l.t}-${i}`}>
            <span>{logText(l)}</span>
            <time>{ago((info.tick - l.t) * 250)}</time>
          </li>
        ))}
      </ol>
    </>
  );
}
function How({ mint, payouts }: { mint: string; payouts: () => void }) {
  return (
    <>
      <h2>How it works</h2>
      <p>
        The 3D ants dig tunnels to the glowing ASIC chamber. They visualize real Bitcoin mining.
        We rented about 1 PH/s of SHA-256 hashrate and pointed it at solo.ckpool.org.
        Your browser displays the colony without mining on your device.
      </p>
      <p>
        Solo mining is a long-odds lottery. Think of each share as a ticket for the
        3.125 BTC block subsidy. Only a hash that meets Bitcoin’s network target wins a block.
        If the colony finds a block, the reward, minus CKPool’s 2% fee, arrives at the colony’s public Bitcoin address below.
        The top 10 eligible Antmine holders split that jackpot of about 3.06 BTC pro-rata, paid in wrapped BTC
        to their Solana wallets.
      </p>
      <h3>Verify it yourself</h3>
      <p>
        CKPool reports the colony’s hashrate, workers and shares. mempool.space supplies live
        network data and the BTC price. Daily odds are estimates based on hashrate and network
        difficulty. A new block in the log means someone on the network found it. It doesn’t mean the colony won.
      </p>
      <code className="btc-address">{bitcoinAddress}</code>
      <div className="verify-links">
        <a href={`https://solo.ckpool.org/users/${bitcoinAddress}`}>CKPool worker ↗</a>
        <a href={`https://mempool.space/address/${bitcoinAddress}`}>mempool address ↗</a>
        <a href="/api/btc-mining">Raw API ↗</a>
      </div>
      <h3>Inside the 3D colony</h3>
      <p>
        Fees are read from finalized Solana transactions and valued at the Bitcoin price in the minute of each
        trade. Every full $5 hatches one worker. From there the ants pick jobs, vote on
        projects and dig through six stages, and everyone sees the same colony.
      </p>
      <p>
        The stone, copper and crystal they mine are virtual. They pay for the ants' own buildings and are
        never worth money. Only the real ASICs participate in Bitcoin mining.
      </p>
      <h3>Solana contract address</h3>
      {mint ? (
        <Address mint={mint} />
      ) : (
        <p>The token hasn’t launched yet. Until it is, any coin using this name isn't ours.</p>
      )}
      <h3>Getting around</h3>
      <p>
        Drag to orbit, scroll or pinch to zoom, and right-drag or slide two fingers to pan. Tap an ant to
        follow her, or tap a room to see what it does. Playback controls affect only your view. Demo playback
        can run ahead of the shared colony.
      </p>
      <RewardsNote payouts={payouts} />
    </>
  );
}
function Payouts({ money, mode }: { money: State["money"]; mode: State["mode"] | null }) {
  const [q, setQ] = useState(""),
    [r, setR] = useState<{
      symbol: string;
      amount: number;
      count: number;
      list: { sig: string; time: number; amount: number }[];
    } | null>(null),
    [e, setE] = useState(""),
    [busy, setBusy] = useState(false);
  const look = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setE("");
    setR(null);
    try {
      const f = await fetch(`/api/wallet?address=${encodeURIComponent(q.trim())}`),
        j = await f.json();
      if (!f.ok) setE(j.error);
      else setR(j);
    } catch {
      setE("No connection. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h2>wBTC rewards</h2>
      <p className="sub">
        Holders receive wBTC rewards for as long as they hold. A payout can span several transactions.
        The link opens the first. A wallet check lists each one.
      </p>
      <form onSubmit={look}>
        <label htmlFor="w">Check a wallet</label>
        <div>
          <input
            id="w"
            name="wallet"
            value={q}
            onChange={(v) => setQ(v.target.value)}
            placeholder="Solana wallet address"
            autoComplete="off"
            spellCheck={false}
          />
          <button className="primary" disabled={busy || !q.trim()}>
            {busy ? "Checking…" : "Check"}
          </button>
        </div>
      </form>
      {e && (
        <p className="note" role="alert">
          {e}
        </p>
      )}
      {r && (
        <div className="found">
          <p>
            <b>{rewardAmount(r.amount, r.symbol)}</b> over {num(r.count)} {r.count === 1 ? "payout" : "payouts"}
          </p>
          <List l={r.list.map((p) => ({ ...p, t: rewardAmount(p.amount, r.symbol) }))} />
        </div>
      )}
      <h3>Latest payouts</h3>
      {money?.recent.length ? (
        <List
          l={money.recent.map((p) => ({
            ...p,
            t: `${rewardAmount(p.amount, money.symbol)} to ${num(p.holders)} holders${p.txs > 1 ? `, ${p.txs} transactions` : ""}`,
          }))}
        />
      ) : (
        <p className="note">
          {mode === "live"
            ? "No wBTC rewards have been paid yet."
            : "Payouts start after ANTMINE launches. The golden skip in the demo is test data."}
        </p>
      )}
    </>
  );
}
function List({ l }: { l: { sig: string; time: number; t: string }[] }) {
  return (
    <ol className="log">
      {l.map((p, i) => (
        <li key={p.sig + i}>
          <a href={`https://solscan.io/tx/${p.sig}`} target="_blank" rel="noreferrer">
            {p.t}
          </a>
          <time>{ago(Date.now() - p.time * 1000)}</time>
        </li>
      ))}
    </ol>
  );
}
