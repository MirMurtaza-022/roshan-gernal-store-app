// Small local server for development. Any static host can serve public/.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const folder = name => fileURLToPath(new URL(name, import.meta.url));
const root = folder('./public'), pay = folder('./download');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') path = '/index.html';
    // The payment page, as in download/vercel.json.
    if (/^\/(jazzcash|easypaisa|sadapay|nayapay|raast|bank)$/.test(path)) path = '/pay.html';
    if (/^\/(about|privacy)$/.test(path)) path += '.html';
    const base = /^\/((pay|about|privacy)\.html|pay\.(css|js)|update\.json|roshan-gernal-store\.apk)$/.test(path) ? pay : root, file = normalize(join(base, path));
    if (!file.startsWith(base + sep)) throw new Error('outside root');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(4173, '127.0.0.1', () => console.log('http://localhost:4173'));
