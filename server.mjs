// Zero-dependency static server. ES modules need http://, not file://.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { extname, join, normalize, sep } from 'node:path';

const root = process.cwd();
const port = Number(process.env.PORT) || 5173;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.md': 'text/plain; charset=utf-8',
};

const SQUASH = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.bin', '.hdr', '.md']), packed = new Map();

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    // (the files are checked, not trusted: `no-cache` makes the browser ask every time, and an ETag lets it be told "unchanged" with no body,
    // so a second start does not fetch 90 MB again; the text-like files go out compressed, kept in memory until the file changes)
    const st = await stat(file), tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`, ext = extname(file);
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, { etag: tag, 'cache-control': 'no-cache' }).end(); return; }
    const head = { 'content-type': types[ext] || 'application/octet-stream', 'cache-control': 'no-cache', etag: tag };
    let data = await readFile(file);
    const alreadyGz = data.length >= 2 && data[0] === 0x1f && data[1] === 0x8b;
    if (!alreadyGz && SQUASH.has(ext) && data.length > 2048 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      let c = packed.get(file); if (!c || c.tag !== tag) packed.set(file, (c = { tag, data: gzipSync(data, { level: 5 }) }));
      data = c.data; head['content-encoding'] = 'gzip'; head.vary = 'Accept-Encoding';
    }
    head['content-length'] = data.length;
    res.writeHead(200, head);
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
  }
}).listen(port, () => console.log(`Isla Roja -> http://localhost:${port}`));
