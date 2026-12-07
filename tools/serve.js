'use strict';
// 只在這台電腦上測試用的小型網站，其他裝置連不進來。
// 執行方式：node tools/serve.js [連接埠]，再打開 http://localhost:5200/
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const SITE = path.join(__dirname, '..', 'site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

function createServer(site = SITE) {
  return http.createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    // 只提供 site 資料夾裡的檔案，不能讀到其他資料夾。
    if (!/^(fonts\/)?[\w.-]+$/.test(name) || !TYPES[path.extname(name)] || !fs.existsSync(path.join(site, name))) {
      response.writeHead(404).end('Not found');
      return;
    }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(name)], 'Cache-Control': 'no-cache' });
    response.end(fs.readFileSync(path.join(site, name)));
  });
}

module.exports = { createServer };

if (require.main === module) {
  const port = Number(process.argv[2] ?? process.env.PORT ?? 5200);
  createServer().listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/`));
}
