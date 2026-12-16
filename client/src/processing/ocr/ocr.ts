/**
 * Local OCR with Tesseract.js. Everything runs in a Web Worker on this
 * computer: the worker/WASM files are served from /ocr and the Sinhala and
 * English models from the local backend (/api/ocr/lang). No cloud OCR.
 */
import { createWorker, OEM, type Worker } from 'tesseract.js';
import type { Block } from '@shared/book.ts';
import { repairSinhala } from '../sinhala.ts';

export type OcrLang = 'sin' | 'eng' | 'sin+eng';

export interface OcrPageResult {
  blocks: Block[];
  confidence: number;
}

export async function createOcrWorker(lang: OcrLang, onProgress?: (p: number) => void): Promise<Worker> {
  return createWorker(lang.split('+'), OEM.LSTM_ONLY, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/core',
    langPath: '/api/ocr/lang',
    gzip: false,
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress?.(m.progress);
    },
  });
}

/**
 * Light preprocessing that helps Tesseract on scans: grayscale and contrast
 * stretching. (Binarization and deskew are done inside Tesseract itself.)
 */
export function preprocess(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const g = (d[i]! * 299 + d[i + 1]! * 587 + d[i + 2]! * 114) / 1000;
    d[i] = d[i + 1] = d[i + 2] = g;
    hist[g | 0]!++;
  }
  // Stretch between the 1st and 99th percentile.
  const total = d.length / 4;
  let lo = 0,
    hi = 255,
    acc = 0;
  for (let v = 0; v < 256; v++)
    if ((acc += hist[v]!) > total * 0.01) {
      lo = v;
      break;
    }
  acc = 0;
  for (let v = 255; v >= 0; v--)
    if ((acc += hist[v]!) > total * 0.01) {
      hi = v;
      break;
    }
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((d[i]! - lo) * 255) / range));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Recognizes one page image and converts Tesseract paragraphs into blocks. */
export async function ocrPage(
  worker: Worker,
  canvas: HTMLCanvasElement,
  page: number,
): Promise<OcrPageResult> {
  const { data } = await worker.recognize(canvas, { rotateAuto: true }, { blocks: true, text: false });
  const paragraphs = (data.blocks ?? []).flatMap((b) => b.paragraphs);
  const lineHeights = paragraphs
    .flatMap((p) => p.lines.map((l) => l.bbox.y1 - l.bbox.y0))
    .sort((a, b) => a - b);
  const medianLine = lineHeights[Math.floor(lineHeights.length / 2)] ?? 0;

  const blocks: Block[] = [];
  for (const p of paragraphs) {
    // Join lines with spaces; keep the recognized wording exactly (no "AI" correction).
    const raw = p.lines
      .map((l) => l.text.trim())
      .filter(Boolean)
      .join(' ');
    if (!raw) continue;
    const { text } = repairSinhala(raw);
    const lineH = p.lines.reduce((s, l) => s + (l.bbox.y1 - l.bbox.y0), 0) / Math.max(1, p.lines.length);
    if (p.lines.length <= 2 && medianLine && lineH > medianLine * 1.4 && text.length < 120) {
      blocks.push({ type: 'heading', level: lineH > medianLine * 1.6 ? 1 : 2, text, src: { page } });
    } else {
      blocks.push({
        type: 'paragraph',
        inlines: [{ t: text }],
        src: { page },
        confidence: Math.round(p.confidence),
      });
    }
  }
  return { blocks, confidence: data.confidence };
}
