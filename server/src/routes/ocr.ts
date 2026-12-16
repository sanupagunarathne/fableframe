import { Router } from 'express';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.ts';

/**
 * Serves Tesseract language models from a local cache, downloading each one
 * once from the official tesseract-ocr/tessdata repository.
 */
export const ocrRouter = Router();

const MODELS: Record<string, string> = {
  sin: 'https://raw.githubusercontent.com/tesseract-ocr/tessdata/main/sin.traineddata',
  eng: 'https://raw.githubusercontent.com/tesseract-ocr/tessdata/main/eng.traineddata',
};
const dir = join(config.cacheDir, 'tessdata');
const pending = new Map<string, Promise<void>>();

async function ensureModel(lang: string) {
  const file = join(dir, `${lang}.traineddata`);
  if (existsSync(file)) return file;
  if (!pending.has(lang)) {
    pending.set(
      lang,
      (async () => {
        const res = await fetch(MODELS[lang]!, { signal: AbortSignal.timeout(120000) });
        if (!res.ok) throw new Error(`Model download failed: HTTP ${res.status}`);
        await mkdir(dir, { recursive: true });
        await writeFile(file + '.part', Buffer.from(await res.arrayBuffer()));
        await rename(file + '.part', file);
      })().finally(() => pending.delete(lang)),
    );
  }
  await pending.get(lang);
  return file;
}

ocrRouter.get('/lang/:file', async (req, res) => {
  const lang = req.params.file.replace(/\.traineddata(\.gz)?$/, '');
  if (!MODELS[lang]) return res.status(404).json({ error: 'Unsupported OCR language' });
  try {
    const file = await ensureModel(lang);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    createReadStream(file).pipe(res);
  } catch (err) {
    res.status(502).json({ error: (err as Error).message });
  }
});
