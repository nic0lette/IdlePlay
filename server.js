import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.dirname(__filename);
const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

function send(res, status, body, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const reqUrl = (req.url || '/').split('?')[0];

  // Serve favicon.svg for /favicon.ico to prevent browser 404 console noise
  if (reqUrl === '/favicon.ico') {
    const iconPath = path.join(ROOT, 'favicon.svg');
    return fs.readFile(iconPath, (err, data) => {
      if (err) return send(res, 204, '');
      send(res, 200, data, 'image/svg+xml');
    });
  }

  let safePath;
  try {
    safePath = path.normalize(decodeURIComponent(reqUrl)).replace(/^(\.\.(\/|\\|$))+/, '');
  } catch {
    return send(res, 400, 'Bad Request');
  }

  let filePath = path.join(ROOT, safePath);
  if (!filePath.startsWith(ROOT)) {
    return send(res, 403, 'Forbidden');
  }

  fs.stat(filePath, (err, stat) => {
    if (!err && stat.isDirectory()) {
      if (!reqUrl.endsWith('/')) {
        res.writeHead(301, { Location: reqUrl + '/' });
        return res.end();
      }
      filePath = path.join(filePath, 'index.html');
    }

    fs.readFile(filePath, (readErr, data) => {
      if (readErr) {
        if (readErr.code === 'ENOENT') {
          return send(res, 404, 'Not Found');
        }
        return send(res, 500, 'Internal Server Error');
      }
      const ext = path.extname(filePath).toLowerCase();
      send(res, 200, data, MIME_TYPES[ext] || 'application/octet-stream');
    });
  });
});

server.listen(port, host, () => {
  console.log(`Drift server listening at http://localhost:${port}`);
});
