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
