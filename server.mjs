import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');

const app = express();
const port = Number(process.env.PORT || 8084);
const host = process.env.HOST || '0.0.0.0';

app.disable('x-powered-by');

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
