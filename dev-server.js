// Local preview server: `npm run dev` then open http://localhost:3000
// Serves /public and runs the /api handlers with an in-memory store (data resets on restart).
// On Vercel this file is not used.
const http = require('http');
const fs = require('fs');
const path = require('path');

process.env.ADMIN_KEY = process.env.ADMIN_KEY || 'local-admin';
const PORT = Number(process.env.PORT || 3000);
const PUBLIC = path.join(__dirname, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
};

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5).replace(/[^a-z]/gi, '');
      const file = path.join(__dirname, 'api', name + '.js');
      if (!name || name.startsWith('_') || !fs.existsSync(file)) {
        res.writeHead(404);
        return res.end('Not found');
      }
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        try { req.body = raw ? JSON.parse(raw) : {}; } catch (_) { req.body = {}; }
        req.query = Object.fromEntries(url.searchParams);
        res.status = (c) => { res.statusCode = c; return res; };
        res.json = (d) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(d)); };
        require(file)(req, res);
      });
      return;
    }
    let p = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname)));
    if (!p.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
    if (!fs.existsSync(p)) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  })
  .listen(PORT, () => {
    console.log(`Secret Santa running at http://localhost:${PORT}`);
    console.log(`Organizer key for local testing: ${process.env.ADMIN_KEY}`);
  });
