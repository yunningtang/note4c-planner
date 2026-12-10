// 本地开发服务器：模拟 Vercel 的静态文件、/api 函数和 vercel.json 里的改写规则。
// 用法：BOARD_KEY=test node dev-server.js
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream', '.webmanifest': 'application/manifest+json' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  let p = url.pathname;
  const query = Object.fromEntries(url.searchParams);
  let m;
  if ((m = p.match(/^\/d\/([^/]+)\/api\/([^/]+)$/))) { query.k = m[1]; p = `/api/${m[2]}`; }
  else if ((m = p.match(/^\/d\/([^/]+)\/img\/([^/]+)$/))) { query.k = m[1]; query.name = m[2]; p = '/api/image'; }

  else if ((m = p.match(/^\/img\/([^/]+)$/))) { query.name = m[1]; p = '/api/image'; }

  if (p.startsWith('/api/')) {
    const file = path.join(root, 'api', p.slice(5).replace(/[^a-z]/g, '') + '.js');
    if (!fs.existsSync(file)) { res.writeHead(404).end('no such function'); return; }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    let body;
    try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined; } catch { body = undefined; }
    req.query = query; req.body = body;
    req.headers['x-forwarded-proto'] = 'http';
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    const mod = await import(pathToFileURL(file).href);
    return mod.default(req, res);
  }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(root, 'public', path.normalize(p));
  if (!file.startsWith(path.join(root, 'public')) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
