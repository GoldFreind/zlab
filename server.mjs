import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

const GZIP_MIME_BY_EXT = {
  '.glb': 'model/gltf-binary',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.html': 'text/html; charset=utf-8',
};

const app = express();
const port = Number(process.env.PORT || 8084);
const host = process.env.HOST || '0.0.0.0';

app.disable('x-powered-by');

app.use((req, res, next) => {
  if (req.method !== 'GET' || req.headers.range) {
    return next();
  }
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(acceptEncoding)) {
    return next();
  }

  let urlPath = req.path || '/';
  if (urlPath === '/') urlPath = '/index.html';
  const relPath = decodeURIComponent(urlPath).replace(/^\/+/, '');
  const resolved = path.resolve(distDir, relPath);
  if (!resolved.startsWith(distDir + path.sep)) {
    return next();
  }

  const ext = path.extname(resolved).toLowerCase();
  const mime = GZIP_MIME_BY_EXT[ext];
  if (!mime) {
    return next();
  }

  fs.stat(resolved, (err, stats) => {
    if (err || !stats.isFile() || stats.size < 1024) {
      return next();
    }
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader(
      'Cache-Control',
      ext === '.html' ? 'no-cache' : 'public, max-age=31536000',
    );
    const stream = fs.createReadStream(resolved);
    const gzip = zlib.createGzip({ level: 6 });
    stream.on('error', () => {
      if (!res.headersSent) next();
      else res.end();
    });
    stream.pipe(gzip).pipe(res);
  });
});

app.use(
  express.static(distDir, {
    index: 'index.html',
    maxAge: '1y',
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }),
);

// Health check endpoint for Nixpacks / Coolify / container orchestrators
app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

// SPA fallback for client-side routing and deep links
app.get('*', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(port, host, () => {
  console.log(`Virtual Lab server listening on http://${host}:${port}`);
});
