// The island baker's server: serves the repository like server.mjs and lets bake.html write its images back.
// node tools/island/serve.mjs   then open http://localhost:5180/tools/island/bake.html
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, sep, dirname } from 'node:path';

const root = process.cwd();
const port = Number(process.env.PORT) || 5180;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };
const WRITABLE = [/^assets\/island\/[a-z0-9]+\.png$/, /^docs\/maps\/[a-z0-9-]+\.png$/, /^tools\/island\/preview\/[a-z0-9-]+\.(png|json)$/, /^tools\/island\/[a-z0-9-]+\.png$/];

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/save') {
      const rel = url.searchParams.get('path') || '';
      if (!WRITABLE.some((r) => r.test(rel))) { res.writeHead(403).end('not writable'); return; }
      const chunks = []; for await (const c of req) chunks.push(c);
      const file = join(root, rel); await mkdir(dirname(file), { recursive: true }); await writeFile(file, Buffer.concat(chunks));
      res.writeHead(200).end('ok'); console.log('wrote', rel); return;
    }
    let path = decodeURIComponent(url.pathname); if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(data);
  } catch { res.writeHead(404).end('not found'); }
}).listen(port, () => console.log(`Island baker -> http://localhost:${port}/tools/island/bake.html`));
