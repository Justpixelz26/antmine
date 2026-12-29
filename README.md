# Antmine

A 3D ant colony hooked up to real, rented Bitcoin miners. Live at [antmine.live](https://antmine.live).

The miners work at [solo.ckpool.org](https://solo.ckpool.org/users/bc1qwea4hfcyxpp8ku56k4wum7w28px36p7nakjywe) under one public Bitcoin address. If they find a block, the top 10 eligible $ANTMINE holders split the reward. The odds are long and a block may never be found.

The ants are a simulation of that work. Once the coin is live, every $5 in Pump.fun holder reward fees hatches another ant. Pump.fun pays those fees to holders in the paired coin, which is wBTC. The tracker also understands SOL and cbBTC pairs.

## Check the mining yourself

- **Pool stats:** [the pool's own page for our address](https://solo.ckpool.org/users/bc1qwea4hfcyxpp8ku56k4wum7w28px36p7nakjywe). It shows hashrate, shares and the best share so far, and Antmine can't edit it.
- **Payout address:** [on mempool.space](https://mempool.space/address/bc1qwea4hfcyxpp8ku56k4wum7w28px36p7nakjywe). It stays empty until a block is found.
- **What the site shows:** [antmine.live/api/btc-mining](https://antmine.live/api/btc-mining), read by `lib/btc-mining.ts`, which also works out the odds.

## What the code does not do

It only reads public data. It does not run the miners, hold funds or pay out the jackpot. Those happen outside this code, and no contract enforces the payout.

## Launch day

1. The contract address and X handle are set in `site.config.ts`. Before the coin exists the demo colony keeps running. Within about a minute of launch the live colony takes over by itself.
2. Launch ANTMINE on Pump.fun, paired with wBTC, with **Holders** selected for creator rewards. That choice is permanent.
3. Set `ANTMINE_JACKPOT_EXCLUDE` on Vercel to every dev, team and treasury wallet, separated by commas. Pump.fun's bonding curve and trading pool are left out automatically. Other pools and project wallets are not left out until they are listed here.

## How it fits together

| Part | Where |
| --- | --- |
| Colony rules, shared by the server and every browser | `lib/sim/engine.ts` |
| Reads Pump.fun's on-chain events and payouts | `lib/chain/decode.ts` |
| Every-minute job: count fees, hatch workers, advance the colony | `lib/keeper.ts`, `app/api/cron` |
| Database (schema `antmine`, functions `antmine_*`) | `supabase/schema.sql` |
| Bitcoin pool stats and odds | `lib/btc-mining.ts`, `app/api/btc-mining` |
| Jackpot leaderboard | `lib/top-holders.ts`, `app/api/top-holders` |
| 3D colony | `lib/view/` |
| Artwork source (Blender through `bpy`) | `art/` |

`npm test` runs the simulation and chain tests. The chain tests need Pump.fun's public IDL files next to the repo and skip themselves otherwise.

## Settings on Vercel

`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `ANTMINE_DB_SECRET`, `CRON_SECRET`, and `HELIUS_API_KEY` (or `SOLANA_RPC_URL`). Without the last one it uses Solana's public endpoint, which is too slow for a busy launch.

No private keys anywhere: the site only reads the chain.

## Bitcoin solo mining

`GET /api/btc-mining` reads mempool.space independently of the Solana colony.
Leave `BTC_SOLO_ADDRESS` unset for prelaunch. To display real mining, point the
external miners at CKPool and set this variable to their public Bitcoin payout
address. Never enter a private key. Optional `BTC_POOL_URL` replaces the stats
endpoint with a complete CKPool-compatible URL. Verification always links to
the public CKPool address.

This integration reads telemetry only. It does not rent hardware, move funds
or redirect Pump.fun holder rewards. A mining budget and its funding arrangement
must be established separately. The cabinet shows illustrative equipment.
Active rigs counts pool workers, which may aggregate hardware.

Hashrate windows are H/s. Odds use the shortest available window and assume
constant difficulty and hashrate. The displayed jackpot is the subsidy
after CKPool's 2% fee, excluding transaction fees. Each server instance coalesces
requests for 40 seconds. During outages, network readings may be marked delayed
for up to ten minutes. Unavailable pool readings are never shown as live.
