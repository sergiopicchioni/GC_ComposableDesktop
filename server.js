/**
 * Genesys Composable Desktop - Local Static Web Server
 * Server HTTP / HTTPS leggero e a zero dipendenze per Node.js
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const HTTP_PORT = process.env.HTTP_PORT || 8080;
const HTTPS_PORT = process.env.HTTPS_PORT || 8443;
const ROOT_DIR = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

function handleRequest(req, res) {
  // Parsing URL
  let parsedUrl = new URL(req.url, `http://${req.headers.host}`);
  let pathname = parsedUrl.pathname;

  if (pathname === '/') {
    pathname = '/index.html';
  }

  const safePath = path.normalize(pathname).replace(/^(\.\.[\/\\])+/, '');
  const filePath = path.join(ROOT_DIR, safePath);

  // Headers CORS e di sicurezza per iframe
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`404 Non Trovato: ${pathname}`);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': 'no-cache, no-store, must-revalidate'
    });

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  });
}

// Avvio HTTP Server
const httpServer = http.createServer(handleRequest);
httpServer.listen(HTTP_PORT, () => {
  console.log(`\n======================================================`);
  console.log(`  Genesys Composable Desktop - Local Server`);
  console.log(`======================================================`);
  console.log(`  [HTTP]  http://localhost:${HTTP_PORT}`);
  console.log(`  [CRM]   http://localhost:${HTTP_PORT}/index.html`);
  console.log(`======================================================\n`);
});

// Controllo per HTTPS opzionale (se sono presenti cert.pem e key.pem)
const certPath = path.join(ROOT_DIR, 'cert.pem');
const keyPath = path.join(ROOT_DIR, 'key.pem');

if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
  try {
    const httpsOptions = {
      key: fs.readFileSync(keyPath),
      cert: fs.readFileSync(certPath)
    };
    const httpsServer = https.createServer(httpsOptions, handleRequest);
    httpsServer.listen(HTTPS_PORT, () => {
      console.log(`  [HTTPS] https://localhost:${HTTPS_PORT}`);
      console.log(`  [CRM]   https://localhost:${HTTPS_PORT}/index.html`);
      console.log(`======================================================\n`);
    });
  } catch (e) {
    console.warn('Avviso: impossibile avviare HTTPS:', e.message);
  }
} else {
  console.log(`  (Suggerimento: Esegui start-server.bat per abilitare anche HTTPS con certificato locale)`);
}
