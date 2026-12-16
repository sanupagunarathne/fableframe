import express from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { config, ROOT } from './config.ts';
import { booksRouter } from './routes/books.ts';
import { cinemaRouter } from './routes/cinema.ts';
import { ocrRouter } from './routes/ocr.ts';

const app = express();
app.disable('x-powered-by');

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    tmdbConfigured: Boolean(config.tmdbToken),
    googleBooksKey: Boolean(config.googleBooksKey),
  });
});
app.use('/api/books', booksRouter);
app.use('/api/cinema', cinemaRouter);
app.use('/api/ocr', ocrRouter);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// In production mode (`npm run build && npm start`) the backend also serves the built frontend.
const dist = join(ROOT, 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(dist, 'index.html')));
}

// Loopback only: the app is never exposed to the network.
app.listen(config.port, '127.0.0.1', () => {
  console.log(`Fableframe backend on http://127.0.0.1:${config.port}`);
});
