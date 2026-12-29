# Antmine

A live ant mine on Solana. Every $5 in real Pump.fun holder reward fees hatches another worker. Pump.fun pays the fees to holders.

## Launch day

1. Launch ANTMINE on Pump.fun, paired with SOL, with **Holders** selected for creator rewards. That choice is permanent.
2. Paste the contract address into `site.config.ts` (and the X handle), then push. The demo switches off, a new colony starts and tracking begins.

## How it fits together

| Part | Where |
| --- | --- |
| Colony rules, shared by the server and every browser | `lib/sim/engine.ts` |
| Reads Pump.fun's on-chain events and payouts | `lib/chain/decode.ts` |
| Every-minute job: count fees, hatch workers, advance the colony | `lib/keeper.ts`, `app/api/cron` |
| Database (schema `antmine`, functions `antmine_*`) | `supabase/schema.sql` |
| Renderer | `lib/view/mine.ts` |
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
constant difficulty and hashrate. The displayed jackpot is the gross subsidy,
excluding transaction fees and pool charges. Each server instance coalesces
requests for 40 seconds. During outages, network readings may be marked delayed
for up to ten minutes. Unavailable pool readings are never shown as live.
