// Launchpad Survival dashboard — renders data/snapshot.json (built by scripts/fetch.mjs).
// All study data is static JSON. Live lookups (wallet) use public endpoints only:
// Solana public RPC (read-only token accounts) + public GeckoTerminal token API.
// The CoinGecko Pro API key is never used or exposed in this file.
const fmtUSD = (n) => n == null || isNaN(n) ? '—' : '$' + Math.round(n).toLocaleString('en-US');
const fmtNum = (n) => n == null || isNaN(n) ? '—' : Math.round(n).toLocaleString('en-US');
const fmtPct = (x) => (x * 100).toFixed(1) + '%';
const fmtAge = (h) => h < 1 ? Math.round(h * 60) + 'm' : h < 48 ? h.toFixed(1) + 'h' : (h / 24).toFixed(1) + 'd';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const badge = (s) => `<span class="badge ${s}">${s.toUpperCase()}</span>`;
const CH = { color: '#9aa4b5', grid: 'rgba(255,255,255,.06)' };
Chart.defaults.color = CH.color;
Chart.defaults.borderColor = CH.grid;
Chart.defaults.font.family = 'system-ui, sans-serif';

let SNAP = null;
const byMint = new Map();

async function load() {
  const res = await fetch('data/snapshot.json');
  SNAP = await res.json();
  for (const c of ['day0', 'day2']) for (const p of SNAP[c]) byMint.set(p.mint, { ...p, cohort: c });
  renderMeta(); renderKpis(); renderCliff(); renderCurve(); renderDex(); renderJourneys(); renderHist();
  renderSurvivors(); renderZombies(); renderFresh(); renderMethodology();
}

function renderMeta() {
  const m = SNAP.meta;
  document.getElementById('snapshot-meta').textContent =
    `Snapshot ${new Date(m.generated_at).toUTCString()} · ${SNAP.day0.length + SNAP.day2.length} pools sampled · Source: CoinGecko Pro API (Onchain, Solana)`;
}

function renderKpis() {
  const s0 = SNAP.summary.day0, s2 = SNAP.summary.day2;
  const zombie = s2.liquid - s2.alive;
  document.getElementById('kpis').innerHTML = `
    <div class="kpi"><div class="v green">${fmtPct(s0.survival)}</div><div class="l">Day-0 survival — still trading &lt;24h after launch</div><div class="d">${s0.alive} of ${s0.n} pools · ${s0.graduated} graduated to an AMM</div></div>
    <div class="kpi"><div class="v red">${fmtPct(s2.survival)}</div><div class="l">Day-2 survival — still trading ~2 days after launch</div><div class="d">${s2.alive} of ${s2.n} pools · ${s2.dormant} dormant, ${s2.dead} dead</div></div>
    <div class="kpi"><div class="v amber">${fmtPct(s2.liquid_rate)}</div><div class="l">Day-2 pools that still hold ≥$1k reserve…</div><div class="d">…but only ${s2.alive} trade. ${zombie} pools are zombies: money in, nobody home.</div></div>
    <div class="kpi"><div class="v">${fmtPct(s0.grad_rate)}</div><div class="l">Day-0 graduation rate — reached a full AMM</div><div class="d">Graduating does not save a token: PumpSwap Day-2 survival is ${fmtPct((SNAP.summary.day2.by_dex.find(d => d.dex === 'pumpswap') || { survival: 0 }).survival)}</div></div>`;
}

function renderCliff() {
  const s0 = SNAP.summary.day0, s2 = SNAP.summary.day2;
  new Chart(document.getElementById('cliffChart'), {
    type: 'bar',
    data: { labels: ['Day 0 (<24h)', 'Day 2 (~48–64h)'], datasets: [{ data: [s0.survival * 100, s2.survival * 100], backgroundColor: ['#34d399', '#f87171'], borderRadius: 8 }] },
    options: { plugins: { legend: { display: false }, title: { display: true, text: 'Alive-rate by cohort (%)', color: '#e8ecf3' } }, scales: { y: { max: 100, ticks: { callback: (v) => v + '%' } } } },
  });
  new Chart(document.getElementById('liquidChart'), {
    type: 'bar',
    data: {
      labels: ['Day 0', 'Day 2'],
      datasets: [
        { label: 'Liquid (reserve ≥ $1k)', data: [s0.liquid_rate * 100, s2.liquid_rate * 100], backgroundColor: '#60a5fa', borderRadius: 8 },
        { label: 'Alive (liquid + trading)', data: [s0.survival * 100, s2.survival * 100], backgroundColor: '#34d399', borderRadius: 8 },
      ],
    },
    options: { plugins: { title: { display: true, text: 'Liquid vs alive — the zombie gap (%)', color: '#e8ecf3' } }, scales: { y: { max: 100, ticks: { callback: (v) => v + '%' } } } },
  });
}

function renderCurve() {
  const c = SNAP.summary.curve.filter((b) => b.rate != null);
  new Chart(document.getElementById('curveChart'), {
    type: 'line',
    data: { labels: c.map((b) => b.label), datasets: [{ label: 'Alive-rate', data: c.map((b) => +(b.rate * 100).toFixed(1)), borderColor: '#22d3ee', backgroundColor: 'rgba(34,211,238,.12)', fill: true, tension: .3, pointRadius: 5 }] },
    options: { plugins: { legend: { display: false }, title: { display: true, text: 'Alive-rate by pool age in the first 24h (%)', color: '#e8ecf3' } }, scales: { y: { min: 0, max: 100, ticks: { callback: (v) => v + '%' } } } },
  });
}

function renderDex() {
  const d0 = new Map(SNAP.summary.day0.by_dex.map((d) => [d.dex, d]));
  const d2 = new Map(SNAP.summary.day2.by_dex.map((d) => [d.dex, d]));
  const dexes = [...d0.values()].filter((d) => d.n >= 10).sort((a, b) => b.n - a.n).slice(0, 8);
  new Chart(document.getElementById('dexChart'), {
    type: 'bar',
    data: {
      labels: dexes.map((d) => d.label),
      datasets: [
        { label: 'Day 0 alive-rate', data: dexes.map((d) => +(d.survival * 100).toFixed(1)), backgroundColor: '#34d399', borderRadius: 6 },
        { label: 'Day 2 alive-rate', data: dexes.map((d) => +(((d2.get(d.dex) || { survival: 0 }).survival) * 100).toFixed(1)), backgroundColor: '#f87171', borderRadius: 6 },
      ],
    },
    options: { indexAxis: 'y', plugins: { title: { display: true, text: 'Alive-rate by launchpad (%) — Day 0 vs Day 2', color: '#e8ecf3' } }, scales: { x: { max: 100, ticks: { callback: (v) => v + '%' } } } },
  });
  const rows = dexes.map((d) => {
    const e = d2.get(d.dex) || { n: 0, survival: 0 };
    return `<tr><td>${esc(d.label)}</td><td class="num">${d.n}</td><td class="num">${fmtPct(d.survival)}</td><td class="num">${e.n}</td><td class="num">${fmtPct(e.survival)}</td></tr>`;
  }).join('');
  document.getElementById('dexTable').innerHTML = `<div class="table-scroll"><table>
    <tr><th>Launchpad</th><th class="num">Day-0 n</th><th class="num">Day-0 alive</th><th class="num">Day-2 n</th><th class="num">Day-2 alive</th></tr>${rows}</table></div>`;
}

function renderJourneys() {
  const colors = ['#22d3ee', '#34d399', '#fbbf24', '#a78bfa', '#f87171', '#60a5fa', '#fb923c', '#2dd4bf'];
  const fmtT = (t) => { const d = new Date(t); return `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} ${String(d.getUTCHours()).padStart(2, '0')}:00`; };
  const draw = (canvasId, list, title) => {
    if (!list.length) return;
    const maxLen = Math.max(...list.map((j) => j.series.length));
    const labels = Array.from({ length: maxLen }, (_, i) => {
      const times = list.map((j) => j.series[i]?.t).filter(Boolean);
      return times.length ? fmtT(Math.min(...times)) : '';
    });
    const sets = list.map((j, i) => ({
      label: `${j.symbol} (${j.dex})`,
      data: j.series.map((p) => p.v),
      borderColor: colors[i % colors.length], backgroundColor: colors[i % colors.length],
      tension: .25, pointRadius: 2, borderWidth: 2, fill: false, spanGaps: true,
    }));
    new Chart(document.getElementById(canvasId), {
      type: 'line',
      data: { labels, datasets: sets },
      options: {
        plugins: { title: { display: true, text: title, color: '#e8ecf3' }, legend: { position: 'bottom' } },
        scales: { x: { ticks: { maxTicksLimit: 8 } }, y: { title: { display: true, text: 'Indexed price (start = 100)' } } },
      },
    });
  };
  draw('journeyChart2', SNAP.journeys.filter((j) => j.cohort === 'day2'), 'Day-2 survivors — daily candles, indexed to 100');
  draw('journeyChart0', SNAP.journeys.filter((j) => j.cohort === 'day0'), 'Day-0 survivors — hourly candles, indexed to 100');
  document.getElementById('journeyLegend').textContent =
    'Each line is one of the few tokens still trading. Values are indexed, not USD — the point is the shape, not the level. Survival is not stability.';
}

function renderHist() {
  const h0 = SNAP.summary.hist_day0, h2 = SNAP.summary.hist_day2;
  new Chart(document.getElementById('histChart'), {
    type: 'bar',
    data: {
      labels: h0.map((b) => b.label),
      datasets: [
        { label: 'Day 0 pools', data: h0.map((b) => b.n), backgroundColor: '#60a5fa', borderRadius: 6 },
        { label: 'Day 2 pools', data: h2.map((b) => b.n), backgroundColor: '#fbbf24', borderRadius: 6 },
      ],
    },
    options: { plugins: { title: { display: true, text: 'Pools by current reserve bucket', color: '#e8ecf3' } }, scales: { y: { title: { display: true, text: 'Pools' } } } },
  });
}

function poolRow(p) {
  return `<tr><td><strong>${esc(p.symbol)}</strong><br><span class="mono">${esc(p.mint.slice(0, 12))}…</span></td>
    <td>${esc(p.dex_label)}</td><td>${badge(p.status)}</td>
    <td class="num">${fmtUSD(p.reserve_usd)}</td><td class="num">${fmtUSD(p.vol_h24)}</td>
    <td class="num">${fmtNum(p.txns_h24)}</td><td class="num">${fmtAge(p.age_h)}</td></tr>`;
}
const HEAD = `<tr><th>Token</th><th>Launchpad</th><th>Status</th><th class="num">Reserve</th><th class="num">Vol 24h</th><th class="num">Txns 24h</th><th class="num">Age</th></tr>`;

function renderSurvivors() {
  const top = [...SNAP.day2].filter((p) => p.status === 'alive').sort((a, b) => b.vol_h24 - a.vol_h24).slice(0, 10);
  document.getElementById('survivorsTable').innerHTML = HEAD + top.map(poolRow).join('');
}
function renderZombies() {
  const z = [...SNAP.day2].filter((p) => p.status === 'dormant' && p.txns_h24 === 0).sort((a, b) => b.reserve_usd - a.reserve_usd).slice(0, 10);
  document.getElementById('zombieTable').innerHTML = HEAD + z.map(poolRow).join('');
}
function renderFresh() {
  document.getElementById('freshTable').innerHTML = HEAD + SNAP.fresh.map(poolRow).join('');
}

function renderMethodology() {
  const m = SNAP.meta;
  document.getElementById('methodology').innerHTML = `
    <p><strong>What we did.</strong> ${esc(m.methodology)}</p>
    <p><strong>Definitions.</strong></p>
    <ul>
      <li><strong>Alive</strong> — pool reserve ≥ $1,000 <em>and</em> at least one trade in the last 24h.</li>
      <li><strong>Dormant</strong> — reserve ≥ $100 but no trade in the last 24h (zombie), or small reserve with trades.</li>
      <li><strong>Dead</strong> — reserve &lt; $100.</li>
      <li><strong>Graduated</strong> — pool now trades on a full AMM (PumpSwap, Raydium, Meteora, Orca) rather than a bonding curve (pump.fun, Meteora DBC).</li>
    </ul>
    <p><strong>Limits.</strong> CoinGecko's new-pools feed only reaches ~2.7 days back, so this snapshot covers Day 0 (&lt;24h) and Day 2 (~48–64h) cohorts — not 7/30 days. We state that plainly instead of inventing older cohorts. The fetch script is built to extend to 7/30-day cohorts as the tracker keeps running. Samples are random stratified pages, not the full launch population.</p>
    <p><strong>Refresh.</strong> <code>node scripts/fetch.mjs</code> re-pulls live data with the CoinGecko Pro key (kept in <code>.env</code>, never in the repo or the browser) and rewrites <code>data/snapshot.json</code>.</p>`;
}

// ---- token lookup (study sample) ----
function doTokenSearch() {
  const q = document.getElementById('tokenSearch').value.trim().toLowerCase();
  const box = document.getElementById('tokenResults');
  if (!q) { box.innerHTML = '<p class="note">Type a name, symbol, or mint address.</p>'; return; }
  const hits = [...byMint.values()].filter((p) =>
    p.symbol.toLowerCase().includes(q) || (p.token_name || '').toLowerCase().includes(q) || p.mint.toLowerCase().includes(q)
  ).sort((a, b) => b.vol_h24 - a.vol_h24).slice(0, 8);
  if (!hits.length) { box.innerHTML = `<p class="note">No match in the ${byMint.size}-pool study sample. Try the wallet check below for a live lookup.</p>`; return; }
  box.innerHTML = hits.map((p) => `<div class="result">
    <div class="r-head"><span class="r-name">${esc(p.token_name)} (${esc(p.symbol)})</span>${badge(p.status)}</div>
    <div class="r-sub">${esc(p.dex_label)} · launched ${new Date(p.created_at).toUTCString()} · ${p.cohort === 'day2' ? 'Day-2 cohort' : 'Day-0 cohort'}</div>
    <div class="r-grid">
      <div><b>${fmtUSD(p.reserve_usd)}</b><span>Reserve</span></div>
      <div><b>${fmtUSD(p.fdv_usd)}</b><span>FDV</span></div>
      <div><b>${fmtUSD(p.vol_h24)}</b><span>Volume 24h</span></div>
      <div><b>${fmtNum(p.txns_h24)}</b><span>Txns 24h</span></div>
      <div><b>${p.graduated ? 'Yes — full AMM' : 'No — bonding curve'}</b><span>Graduated</span></div>
      <div><b>${fmtAge(p.age_h)}</b><span>Age</span></div>
    </div>
    <p class="mono">${esc(p.mint)}</p>
    <p><a href="https://www.geckoterminal.com/solana/pools/${esc(p.pool)}" target="_blank" rel="noopener">View pool on GeckoTerminal ↗</a></p>
  </div>`).join('');
}
document.getElementById('tokenSearchBtn').addEventListener('click', doTokenSearch);
document.getElementById('tokenSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') doTokenSearch(); });

// ---- wallet lookup (live, read-only) ----
async function solanaTokenAccounts(address) {
  const res = await fetch('https://api.mainnet-beta.solana.com', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [address, { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' }, { encoding: 'jsonParsed' }] }),
  });
  const j = await res.json();
  if (j.error) throw new Error(j.error.message || 'Solana RPC error');
  return (j.result?.value || []).map((v) => {
    const info = v.account.data.parsed.info;
    return { mint: info.mint, amount: Number(info.tokenAmount.uiAmountString || 0), decimals: info.tokenAmount.decimals };
  }).filter((t) => t.amount > 0);
}
async function gtPrice(mint) {
  try {
    const res = await fetch(`https://api.geckoterminal.com/api/v2/networks/solana/tokens/${mint}`);
    if (!res.ok) return null;
    const j = await res.json();
    const a = j.data?.attributes;
    return a ? { symbol: a.symbol, name: a.name, price: a.price_usd ? Number(a.price_usd) : null } : null;
  } catch { return null; }
}
async function doWalletCheck() {
  const addr = document.getElementById('walletInput').value.trim();
  const box = document.getElementById('walletResults');
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) { box.innerHTML = '<p class="note">That does not look like a Solana address.</p>'; return; }
  box.innerHTML = '<p class="note">Reading token accounts from Solana (public RPC)…</p>';
  try {
    const accounts = await solanaTokenAccounts(addr);
    if (!accounts.length) {
      box.innerHTML = '<p class="note">This wallet holds no SPL tokens right now (0 token accounts with a balance). Try another address.</p>';
      return;
    }
    const rows = [];
    for (const a of accounts.slice(0, 25)) {
      const live = await gtPrice(a.mint);
      const sample = byMint.get(a.mint);
      rows.push({ ...a, live, sample, value: live?.price ? live.price * a.amount : null });
    }
    const total = rows.reduce((s, r) => s + (r.value || 0), 0);
    box.innerHTML = `<p class="note">${rows.length} token holding${rows.length > 1 ? 's' : ''} · estimated total value ${fmtUSD(total)} (live prices, GeckoTerminal).</p>` + rows.map((r) => {
      const status = r.sample ? badge(r.sample.status) + ` <span class="r-sub">in study sample (${r.sample.cohort === 'day2' ? 'Day 2' : 'Day 0'} · ${esc(r.sample.dex_label)})</span>` : '<span class="r-sub">not in study sample</span>';
      return `<div class="result"><div class="r-head"><span class="r-name">${esc(r.live?.name || r.sample?.token_name || 'Unknown token')} (${esc(r.live?.symbol || r.sample?.symbol || '???')})</span>${status}</div>
      <div class="r-grid"><div><b>${fmtNum(r.amount)}</b><span>Balance</span></div><div><b>${r.live?.price ? '$' + r.live.price.toFixed(6) : '—'}</b><span>Price</span></div><div><b>${fmtUSD(r.value)}</b><span>Value</span></div></div>
      <p class="mono">${esc(r.mint)}</p></div>`;
    }).join('');
  } catch (e) {
    box.innerHTML = `<p class="note">Wallet lookup failed: ${esc(e.message)}. The Solana public RPC may be rate-limiting — try again in a minute, or run locally with <code>node server.js</code>.</p>`;
  }
}
document.getElementById('walletBtn').addEventListener('click', doWalletCheck);

load().catch((e) => { document.getElementById('snapshot-meta').textContent = 'Failed to load data/snapshot.json: ' + e.message; });
