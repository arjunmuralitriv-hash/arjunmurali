// Minimal static file server for local prototypes. No dependencies.
// Usage: node tools/serve.mjs <folder> [port]
import { createServer } from 'node:http';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] || '.');
const port = Number(process.argv[3] || 4173);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.bin': 'application/octet-stream', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };

createServer(async (req, res) => {
  // PUT /captures/<name>.png saves a screenshot the page sends, so a frame of the 3D scene can be kept as a file.
  if (req.method === 'PUT') {
    const m = /^\/captures\/([a-z0-9-]+\.png)$/.exec(new URL(req.url, 'http://x').pathname);
    if (!m) { res.writeHead(400).end('Bad capture name'); return; }
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 30e6) req.destroy(); else chunks.push(c); });
    req.on('end', async () => { await mkdir(join(root, 'captures'), { recursive: true }); await writeFile(join(root, 'captures', m[1]), Buffer.concat(chunks)); res.writeHead(204).end(); });
    return;
  }
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end('Forbidden'); return; }
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    res.writeHead(200, { 'Content-Type': types[extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(await readFile(file));
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`Serving ${root} at http://localhost:${port}`));
