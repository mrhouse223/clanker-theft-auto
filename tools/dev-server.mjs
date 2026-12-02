// Local dev: serves the site and runs netlify/functions/api.mjs on /api/* with a file store and console "email".
//   npm run dev   ->  http://localhost:8787   (sign-in codes are printed here and returned as devCode)
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
process.env.CTA_DEV = '1';
process.env.CTA_LOCAL_STORE = process.env.CTA_LOCAL_STORE || path.resolve('data/dev-store');
const { default: api } = await import('../netlify/functions/api.mjs');
const PORT = +process.env.PORT || 8787, ROOT = path.resolve('.');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith('/api/')) {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await api(new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) }), { ip: req.socket.remoteAddress });
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  let f = path.join(ROOT, decodeURIComponent(url.pathname)); if (!f.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  try { if ((await stat(f)).isDirectory()) f = path.join(f, 'index.html'); const b = await readFile(f); res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(b); }
  catch { res.writeHead(404); res.end('not found'); }
}).listen(PORT, () => console.log(`CTA dev server on http://localhost:${PORT}`));
