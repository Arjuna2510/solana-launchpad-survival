# Launchpad Survival — Which Solana tokens are still alive after launch?

A survival study of newly launched Solana tokens, built for the **CoinGecko Long Tail Hackathon** (Analytics, Data & Media track) on [Superteam Earn](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/).

**Live demo:** https://arjuna2510.github.io/solana-launchpad-survival/  
**Author:** [Cindy Oktaviana Restu (@known-ivory-85)](https://superteam.fun/earn/t/known-ivory-85) — Indonesia

## The finding

We sampled **1,120 real Solana pools** at launch and checked them again at snapshot time:

| Cohort | Pools | Still trading |
|---|---|---|
| **Day 0** (launched <24h ago) | 700 | **60.3%** alive |
| **Day 2** (launched ~48–64h ago) | 420 | **6.2%** alive |

The twist: **59.5% of Day-2 pools still hold ≥$1,000 of reserve** — but only 6.2% had a single trade in the last 24h. Most "survivors" are **zombies**: money in the pool, nobody home. And graduating to a full AMM doesn't save a token — PumpSwap's Day-2 survival is just 10%.

## What the dashboard shows

- **The cliff** — alive-rate Day 0 vs Day 2, and liquid-vs-alive (the zombie gap)
- **First-day survival curve** — alive-rate by pool age inside the first 24h
- **Survival by launchpad** — pump.fun, PumpSwap, Raydium, Meteora, Orca, and more
- **Survivor price journeys** — indexed price paths of the few tokens still trading
- **Top survivors / zombies / fresh launches** tables
- **Token lookup** — search the 1,120-pool sample by name, symbol, or mint
- **Wallet survival check** — paste any Solana address; read-only SPL holdings check against the sample (no signing, no connection)

## How CoinGecko API is used

All study data comes from the **CoinGecko Pro API (Onchain endpoints)** on Solana:

- `GET /onchain/networks/solana/new_pools?page=N` — stratified page sampling to build the Day-0 and Day-2 launch cohorts (pool creation time, DEX, reserve, FDV, 24h volume/transactions)
- `GET /onchain/networks/solana/tokens/multi/{addresses}` — token name/symbol/price enrichment
- `GET /onchain/networks/solana/pools/{address}/ohlcv/{timeframe}` — price journeys of top survivors
- `GET /onchain/search/pools` — live token lookup when running locally (via `server.js`)

The public demo is a **static snapshot** (`data/snapshot.json`) built at fetch time, so the API key never leaves the server. The fetch script (`scripts/fetch.mjs`) re-pulls live data with the key and rewrites the snapshot.

## How Solana is used

- The entire study is **Solana on-chain data**: pools, DEXes, bonding curves, and token mints on Solana, via CoinGecko's Solana Onchain feed.
- The **wallet check** reads SPL token accounts directly from Solana mainnet (`getTokenAccountsByOwner` on the public RPC) and matches each holding against the study — fully read-only, no wallet connection, no signing, no transaction.
- Live prices in the wallet check come from the public GeckoTerminal Solana token API.

## Methodology — read this before quoting a number

- **Alive** = pool reserve ≥ $1,000 **and** ≥1 trade in the last 24h. Liquidity alone is not survival: a dead token can sit on unclaimed bonding-curve SOL.
- **Dormant** = reserve ≥ $100 but no trade in 24h (zombie), or small reserve with trades.
- **Dead** = reserve < $100.
- **Graduated** = pool now trades on a full AMM (PumpSwap, Raydium, Meteora, Orca) instead of a bonding curve (pump.fun, Meteora DBC).
- **Honest limit:** CoinGecko's new-pools feed only reaches ~2.7 days back, so this snapshot covers Day-0 and Day-2 cohorts — **not** 7/30 days. We state that plainly instead of inventing older cohorts. `scripts/fetch.mjs` is built to extend to 7/30-day cohorts as the tracker keeps running.
- Samples are random stratified pages of `new_pools`, not the full launch population.

## Run it yourself

```bash
# Static demo (uses the shipped snapshot, no key needed)
npx serve .
# or
python3 -m http.server 8000
```

```bash
# Live refresh + live lookups (needs a CoinGecko Pro API key)
cp .env.example .env   # put your key in .env
node scripts/fetch.mjs # re-pulls the snapshot into data/
node server.js         # http://localhost:8080 — static site + /api/live/* proxy (key stays server-side)
```

## Project structure

```
index.html / app.js / styles.css   Dashboard (no build step; Chart.js vendored in vendor/ — no CDN needed)
data/snapshot.json                  Study dataset (1,120 pools + aggregates + journeys)
data/summary.json                   Lightweight aggregates
scripts/fetch.mjs                   Data pipeline (CoinGecko Pro API -> snapshot)
server.js                           Local dev server + live API proxy (key server-side)
```

## Submission

- Track: Analytics, Data & Media — CoinGecko Long Tail Hackathon
- Demo: https://arjuna2510.github.io/solana-launchpad-survival/
- Repo: https://github.com/Arjuna2510/solana-launchpad-survival
- Video: see `docs/VIDEO_SCRIPT.md` (3-minute demo narration)
