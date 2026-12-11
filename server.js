// Local dev server for Launchpad Survival.
// Serves the static dashboard AND proxies live CoinGecko Pro calls with the
// API key held server-side (never sent to the browser). For local use / judges
// running from the README only — the public demo on GitHub Pages is static.
//
// Usage:
//   cp .env.example .env   # then put your key in .env
//   node server.js         # http://localhost:8080
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8080;

function loadKey() {
  if (process.env.COINGECKO_PRO_API_KEY) return process.env.COINGECKO_PRO_API_KEY.trim();
  for (const p of [join(__dirname, '.env'), join(__dirname, '..', 'hidden_files', 'coingecko-api-key.env')]) {
    if (existsSync(p)) {
      const m = readFileSync(p, 'utf8').match(/COINGECKO_PRO_API_KEY\s*=\s*(\S+)/);
      if (m) return m[1].trim();
    }
  }
  return null;
}
const KEY = loadKey();
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  // Live proxy: /api/live/<coingecko-path>?<query> — key stays server-side.
  if (url.pathname.startsWith('/api/live/')) {
    if (!KEY) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'No API key configured — see .env.example' })); return; }
    const cgPath = url.pathname.replace('/api/live', '');
    const target = `https://pro-api.coingecko.com/api/v3${cgPath}${url.search}`;
    try {
      const r = await fetch(target, { headers: { 'x-cg-pro-api-key': KEY } });
      const body = await r.text();
      res.writeHead(r.status, { 'Content-Type': 'application/json' });
      res.end(body);
    } catch (e) { res.writeHead(502, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: String(e) })); }
    return;
  }
  // Static files
  let p = normalize(join(__dirname, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!p.startsWith(__dirname) || !existsSync(p) || p.endsWith('/')) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'application/octet-stream' });
  res.end(readFileSync(p));
});
server.listen(PORT, () => console.log(`Launchpad Survival dev server: http://localhost:${PORT} (live proxy ${KEY ? 'READY' : 'NO KEY — set .env'})`));
