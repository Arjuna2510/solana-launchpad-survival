// Launchpad Survival Study — data fetcher.
// Pulls real Solana pool data from the CoinGecko Pro API (Onchain endpoints),
// builds two launch cohorts (Day-0: launched <24h ago, Day-2: launched ~48-64h
// ago — the deepest the new_pools window reaches, ~2.7 days), and writes a
// static snapshot the dashboard renders. No mock data anywhere.
//
// Usage: node scripts/fetch.mjs
// Key source (in order): COINGECKO_PRO_API_KEY env var, build/.env,
// ../hidden_files/coingecko-api-key.env (mode 600, never committed).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

function loadKey() {
  if (process.env.COINGECKO_PRO_API_KEY) return process.env.COINGECKO_PRO_API_KEY.trim();
  for (const p of [join(ROOT, '.env'), join(ROOT, '..', 'hidden_files', 'coingecko-api-key.env')]) {
    if (existsSync(p)) {
      const m = readFileSync(p, 'utf8').match(/COINGECKO_PRO_API_KEY\s*=\s*(\S+)/);
      if (m) return m[1].trim();
    }
  }
  throw new Error('No CoinGecko Pro API key found (env, build/.env, or hidden_files/coingecko-api-key.env)');
}
const KEY = loadKey();
const BASE = 'https://pro-api.coingecko.com/api/v3';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function cg(path) {
  const res = await fetch(`${BASE}${path}`, { headers: { 'x-cg-pro-api-key': KEY } });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`CoinGecko ${path} -> HTTP ${res.status}: ${t.slice(0, 200)}`);
  }
  return res.json();
}

// ---- config ----
const DAY0_PAGES = [1, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000, 2100, 2200, 2300, 2400];
const DAY2_PAGES = [5000, 5100, 5200, 5300, 5400, 5500, 5600, 5700, 5800, 5900, 6000, 6100, 6200, 6300, 6400, 6500, 6600, 6700, 6800, 6900, 7000];
const BONDING_DEXES = new Set(['pump-fun', 'meteora-dbc']); // still on a bonding curve
const DEX_NAMES = {
  'pump-fun': 'pump.fun', 'pumpswap': 'PumpSwap', 'raydium': 'Raydium',
  'meteora': 'Meteora', 'meteora-dbc': 'Meteora DBC', 'orca': 'Orca',
  'meteora-dlmm': 'Meteora DLMM', 'meteora-damm-v2': 'Meteora DAMM v2',
  'meteora-dlmm-pro': 'Meteora DLMM Pro', 'raydium-clmm': 'Raydium CLMM',
  'raydium-launchlab': 'Raydium LaunchLab', 'bags-fm': 'Bags.fm',
  'stonkfun': 'Stonk.fun', 'solana': 'Solana', 'jupiter': 'Jupiter',
};
const dexName = (id) => DEX_NAMES[id] || id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function statusOf(p) {
  // Honest survival: liquidity alone is not survival — a dead token can sit on
  // unclaimed bonding-curve SOL. ALIVE needs BOTH reserve >= $1,000 AND at
  // least one trade in the last 24h. DORMANT = has some reserve but no recent
  // trade (or small reserve with trades). DEAD = reserve < $100.
  if (p.reserve_usd >= 1000 && p.txns_h24 > 0) return 'alive';
  if (p.reserve_usd >= 100) return 'dormant';
  return 'dead';
}

async function fetchPages(pages, label) {
  const pools = [];
  for (const p of pages) {
    const d = await cg(`/onchain/networks/solana/new_pools?page=${p}`);
    for (const item of d.data || []) {
      const a = item.attributes;
      const rel = item.relationships || {};
      const baseId = rel.base_token?.data?.id || '';
      const mint = baseId.replace(/^solana_/, '');
      if (!mint || mint === 'So11111111111111111111111111111111111111112') continue; // skip SOL-quoted noise
      pools.push({
        pool: a.address,
        mint,
        dex: rel.dex?.data?.id || 'unknown',
        created_at: a.pool_created_at,
        name: a.name || '',
        fdv_usd: a.fdv_usd ? Number(a.fdv_usd) : null,
        reserve_usd: a.reserve_in_usd ? Number(a.reserve_in_usd) : 0,
        vol_h24: a.volume_usd?.h24 ? Number(a.volume_usd.h24) : 0,
        txns_h24: (a.transactions?.h24?.buys || 0) + (a.transactions?.h24?.sells || 0),
        chg_h24: a.price_change_percentage?.h24 ? Number(a.price_change_percentage.h24) : null,
      });
    }
    console.log(`[${label}] page ${p}: total so far ${pools.length}`);
    await sleep(150);
  }
  return pools;
}

async function enrichTokens(pools) {
  const mints = [...new Set(pools.map((p) => p.mint))];
  const meta = new Map();
  for (let i = 0; i < mints.length; i += 30) {
    const chunk = mints.slice(i, i + 30);
    const d = await cg(`/onchain/networks/solana/tokens/multi/${chunk.join(',')}`);
    for (const t of d.data || []) {
      meta.set(t.attributes.address, {
        name: t.attributes.name, symbol: t.attributes.symbol,
        price_usd: t.attributes.price_usd ? Number(t.attributes.price_usd) : null,
      });
    }
    await sleep(150);
  }
  for (const p of pools) {
    const m = meta.get(p.mint);
    p.symbol = m?.symbol || (p.name.split(' / ')[0] || p.mint.slice(0, 6));
    p.token_name = m?.name || p.symbol;
    p.price_usd = m?.price_usd ?? null;
  }
}

function finalize(pools, now) {
  for (const p of pools) {
    p.age_h = Math.max(0, (now - new Date(p.created_at).getTime()) / 3.6e6);
    p.status = statusOf(p);
    p.liquid = p.reserve_usd >= 1000;
    p.graduated = !BONDING_DEXES.has(p.dex);
    p.dex_label = dexName(p.dex);
  }
  return pools;
}

function stats(pools) {
  const byDex = {};
  for (const p of pools) {
    const d = (byDex[p.dex] ??= { dex: p.dex, label: dexName(p.dex), n: 0, alive: 0, dormant: 0, dead: 0, graduated: 0, reserves: [], fdvs: [] });
    d.n++;
    d[p.status]++;
    if (p.graduated) d.graduated++;
    d.reserves.push(p.reserve_usd);
    if (p.fdv_usd) d.fdvs.push(p.fdv_usd);
  }
  const med = (arr) => {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const dexRows = Object.values(byDex)
    .map((d) => ({ ...d, survival: d.n ? d.alive / d.n : 0, grad_rate: d.n ? d.graduated / d.n : 0, median_reserve: med(d.reserves), median_fdv: med(d.fdvs), reserves: undefined, fdvs: undefined }))
    .sort((a, b) => b.n - a.n);
  const alive = pools.filter((p) => p.status === 'alive').length;
  return {
    n: pools.length,
    alive, dormant: pools.filter((p) => p.status === 'dormant').length,
    dead: pools.filter((p) => p.status === 'dead').length,
    survival: pools.length ? alive / pools.length : 0,
    liquid: pools.filter((p) => p.liquid).length,
    liquid_rate: pools.length ? pools.filter((p) => p.liquid).length / pools.length : 0,
    graduated: pools.filter((p) => p.graduated).length,
    grad_rate: pools.length ? pools.filter((p) => p.graduated).length / pools.length : 0,
    median_reserve: med(pools.map((p) => p.reserve_usd)),
    median_fdv: med(pools.map((p) => p.fdv_usd || 0)),
    by_dex: dexRows,
  };
}

async function ohlcv(poolAddr, timeframe, aggregate, limit) {
  const d = await cg(`/onchain/networks/solana/pools/${poolAddr}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`);
  return (d.data?.attributes?.ohlcv_list || []).map(([ts, o, h, l, c, v]) => ({ t: ts * 1000, o, h, l, c, v }));
}

async function main() {
  const now = Date.now();
  console.log('Fetching Day-0 cohort (launched <24h ago)...');
  let day0 = await fetchPages(DAY0_PAGES, 'day0');
  console.log('Fetching Day-2 cohort (launched ~48-64h ago)...');
  let day2 = await fetchPages(DAY2_PAGES, 'day2');

  // de-dup by pool address
  const seen = new Set();
  const dedup = (arr) => arr.filter((p) => (seen.has(p.pool) ? false : (seen.add(p.pool), true)));
  day0 = dedup(day0);
  day2 = dedup(day2.filter((p) => !seen.has(p.pool)));

  console.log(`Enriching token metadata for ${day0.length + day2.length} pools...`);
  await enrichTokens([...day0, ...day2]);

  day0 = finalize(day0, now);
  day2 = finalize(day2, now);

  // Fresh launches strip (newest 12 from page 1)
  const fresh = [...day0].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 12);

  // Day-0 hourly survival buckets (real survival curve within day 0)
  const buckets = [[0, 1], [1, 3], [3, 6], [6, 12], [12, 24]];
  const curve = buckets.map(([lo, hi]) => {
    const inB = day0.filter((p) => p.age_h >= lo && p.age_h < hi);
    return { label: `${lo}–${hi}h`, lo, hi, n: inB.length, alive: inB.filter((p) => p.status === 'alive').length, rate: inB.length ? inB.filter((p) => p.status === 'alive').length / inB.length : null };
  });

  // Reserve histogram (log buckets)
  const histBuckets = [[0, 1], [1, 10], [10, 100], [100, 1000], [1000, 10000], [10000, 100000], [100000, Infinity]];
  const hist = (arr) => histBuckets.map(([lo, hi]) => ({
    label: hi === Infinity ? `$${lo.toLocaleString()}+` : `$${lo.toLocaleString()}–$${hi.toLocaleString()}`,
    n: arr.filter((p) => p.reserve_usd >= lo && p.reserve_usd < hi).length,
  }));

  // Price journeys for top survivors, ranked by real 24h volume (not reserve —
  // reserve alone can be a stale bonding-curve balance). Keep series with >=3 points.
  const topDay2 = [...day2].filter((p) => p.status === 'alive').sort((a, b) => b.vol_h24 - a.vol_h24).slice(0, 10);
  const topDay0 = [...day0].filter((p) => p.status === 'alive').sort((a, b) => b.vol_h24 - a.vol_h24).slice(0, 6);
  const journeys = [];
  for (const p of topDay2) {
    try {
      const candles = await ohlcv(p.pool, 'day', 1, 7);
      if (candles.length >= 3) {
        const base = candles[0].c || 1;
        journeys.push({ mint: p.mint, symbol: p.symbol, name: p.token_name, dex: p.dex_label, cohort: 'day2', series: candles.map((c) => ({ t: c.t, v: +(c.c / base * 100).toFixed(1) })) });
      }
      await sleep(150);
    } catch (e) { console.log('ohlcv skip', p.symbol, e.message.slice(0, 80)); }
  }
  for (const p of topDay0) {
    try {
      const candles = await ohlcv(p.pool, 'hour', 1, 24);
      if (candles.length >= 3) {
        const base = candles[0].c || 1;
        journeys.push({ mint: p.mint, symbol: p.symbol, name: p.token_name, dex: p.dex_label, cohort: 'day0', series: candles.map((c) => ({ t: c.t, v: +(c.c / base * 100).toFixed(1) })) });
      }
      await sleep(150);
    } catch (e) { console.log('ohlcv skip', p.symbol, e.message.slice(0, 80)); }
  }

  const out = {
    meta: {
      generated_at: new Date(now).toISOString(),
      source: 'CoinGecko Pro API (Onchain endpoints) — pro-api.coingecko.com/api/v3',
      network: 'solana',
      methodology:
        'Two random samples of newly created Solana pools from CoinGecko new_pools (stratified page sampling). ' +
        'Day-0 cohort: launched <24h before snapshot. Day-2 cohort: launched ~48–64h before snapshot — the deepest ' +
        'the new_pools window reaches (~2.7 days), so 7/30-day cohorts are not available from this endpoint and are ' +
        'NOT faked. Status: ALIVE = reserve ≥ $1,000 AND ≥1 trade in the last 24h (liquidity alone is not survival — ' +
        'a dead token can sit on unclaimed bonding-curve SOL); DORMANT = reserve ≥ $100 but no recent trade; ' +
        'DEAD = reserve < $100. Graduated = pool now trades on a full AMM (PumpSwap/Raydium/Meteora/Orca) instead ' +
        'of a bonding curve (pump.fun/Meteora DBC).',
      cohorts: { day0: 'launched <24h ago', day2: 'launched ~48–64h ago' },
    },
    summary: {
      day0: stats(day0),
      day2: stats(day2),
      curve, hist_day0: hist(day0), hist_day2: hist(day2),
    },
    fresh,
    day0: day0.sort((a, b) => b.reserve_usd - a.reserve_usd),
    day2: day2.sort((a, b) => b.reserve_usd - a.reserve_usd),
    journeys,
  };
  writeFileSync(join(ROOT, 'data', 'snapshot.json'), JSON.stringify(out, null, 1));
  writeFileSync(join(ROOT, 'data', 'summary.json'), JSON.stringify({ meta: out.meta, summary: out.summary, fresh }, null, 1));
  console.log(`\nDONE. day0=${day0.length} (survival ${(out.summary.day0.survival * 100).toFixed(1)}%), day2=${day2.length} (survival ${(out.summary.day2.survival * 100).toFixed(1)}%), journeys=${journeys.length}`);
  console.log('Wrote data/snapshot.json + data/summary.json');
}
main().catch((e) => { console.error('FETCH FAILED:', e.message); process.exit(1); });
