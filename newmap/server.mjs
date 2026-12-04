// Tiny static server for the map preview. ES modules need http://, not file://.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const game = resolve(root, '..');                     // Isla Roja: its code, assets and three.js
const MOUNTS = [['/game/', join(game, 'src')], ['/assets/', join(game, 'assets')], ['/vendor/', join(game, 'vendor')]];
const port = Number(process.env.PORT) || 5190;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.bin': 'application/octet-stream', '.png': 'image/png', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.hdr': 'application/octet-stream', '.mjs': 'text/javascript; charset=utf-8',
};

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path.endsWith('/')) path += 'index.html';
    // /game/, /assets/ and /vendor/ come from Isla Roja next door; everything else is the preview's own
    const mount = MOUNTS.find(([pre]) => path.startsWith(pre));
    const base = mount ? mount[1] : root, file = normalize(join(base, mount ? path.slice(mount[0].length) : path));
    if (!file.startsWith(base + sep)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
  }
}).listen(port, () => console.log(`La Habana 1972 map preview -> http://localhost:${port}`));
