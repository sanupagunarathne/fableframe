import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Block } from '@shared/book.ts';
import { blockText } from '@shared/book.ts';
import { processFile, storeImported } from '../processing/importer.ts';
import type { ImportedBook } from '../processing/epub.ts';

type Stage =
  | { kind: 'pick' }
  | { kind: 'working'; progress: number; message: string }
  | { kind: 'preview'; id: string; file: File; imported: ImportedBook; data: ArrayBuffer }
  | { kind: 'error'; message: string };

const formatLabel: Record<string, string> = {
  epub: 'EPUB (structured text)',
  'pdf-text': 'PDF text layer',
  'pdf-ocr': 'OCR of scanned pages',
  'pdf-mixed': 'PDF text + OCR for scanned pages',
};

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>({ kind: 'pick' });
  const [language, setLanguage] = useState<'si' | 'en' | 'mixed'>('si');
  const [ocr, setOcr] = useState<'auto' | 'always' | 'never'>('auto');
  const [keepOriginal, setKeepOriginal] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function start(file: File) {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStage({ kind: 'working', progress: 0, message: 'Opening file…' });
    try {
      const { id, imported, data } = await processFile(file, {
        language,
        ocr,
        keepOriginal,
        signal: ctrl.signal,
        onProgress: (progress, message) => setStage({ kind: 'working', progress, message }),
      });
      setTitle(imported.record.title);
      setAuthor(imported.record.authors.join(', '));
      setStage({ kind: 'preview', id, file, imported, data });
    } catch (err) {
      setStage({
        kind: 'error',
        message: (err as Error).name === 'AbortError' ? 'Import cancelled.' : (err as Error).message,
      });
    }
  }

  async function save() {
    if (stage.kind !== 'preview') return;
    const { id, file, imported, data } = stage;
    const edited = {
      ...imported,
      record: {
        ...imported.record,
        title: title.trim() || imported.record.title,
        authors: author
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
      },
    };
    const original = keepOriginal
      ? { name: file.name, blob: new Blob([data], { type: file.type || 'application/octet-stream' }) }
      : undefined;
    await storeImported(id, edited, original);
    navigate(`/library/read/${encodeURIComponent(id)}`);
  }

  const preview =
    stage.kind === 'preview'
      ? stage.imported.chapters
          .flatMap((c) => c.blocks)
          .filter((b: Block) => b.type !== 'image')
          .slice(0, 6)
      : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import a book"
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
      onClick={(e) => e.target === e.currentTarget && stage.kind !== 'working' && onClose()}
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-2xl bg-[#f7efdd] p-6 text-[#2a1d12] shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-2xl">Import a book · පොතක් එක් කරන්න</h2>
          {stage.kind !== 'working' && (
            <button className="rounded-full px-2 text-xl" aria-label="Close" onClick={onClose}>
              ×
            </button>
          )}
        </div>

        {(stage.kind === 'pick' || stage.kind === 'error') && (
          <>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const f = e.dataTransfer.files[0];
                if (f) start(f);
              }}
              onClick={() => inputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition ${dragging ? 'border-[#8a5a2e] bg-amber-100/60' : 'border-[#8a5a2e]/40 hover:bg-amber-100/40'}`}
            >
              <p className="font-display text-lg">Drop a PDF or EPUB here</p>
              <p className="mt-1 text-sm text-[#5b3a21]/80">
                or click to choose a file · files stay on this computer
              </p>
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.epub,application/pdf,application/epub+zip"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && start(e.target.files[0])}
              />
            </div>
            {stage.kind === 'error' && (
              <p className="mt-3 rounded-lg bg-red-100 p-3 text-sm text-red-900">{stage.message}</p>
            )}
            <fieldset className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
              <label className="grid gap-1">
                <span className="font-medium">Main language (for PDFs and OCR)</span>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as typeof language)}
                  className="rounded-lg border border-[#8a5a2e]/30 bg-white/70 px-2 py-1.5"
                >
                  <option value="si">සිංහල — Sinhala</option>
                  <option value="en">English</option>
                  <option value="mixed">Sinhala + English</option>
                </select>
              </label>
              <label className="grid gap-1">
                <span className="font-medium">OCR for scanned pages</span>
                <select
                  value={ocr}
                  onChange={(e) => setOcr(e.target.value as typeof ocr)}
                  className="rounded-lg border border-[#8a5a2e]/30 bg-white/70 px-2 py-1.5"
                >
                  <option value="auto">Automatic (only pages without text)</option>
                  <option value="always">Always (ignore the text layer)</option>
                  <option value="never">Never</option>
                </select>
              </label>
              <label className="flex items-start gap-2 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={keepOriginal}
                  onChange={(e) => setKeepOriginal(e.target.checked)}
                  className="mt-1"
                />
                <span>
                  Keep a private copy of the original file in this browser's storage (enables the
                  original-page view for PDFs).
                </span>
              </label>
            </fieldset>
          </>
        )}

        {stage.kind === 'working' && (
          <div className="py-4">
            <p className="mb-2 text-sm">{stage.message}</p>
            <div className="h-2 overflow-hidden rounded-full bg-[#8a5a2e]/20">
              <div
                className="h-full bg-[#8a5a2e] transition-[width]"
                style={{ width: `${Math.round(stage.progress * 100)}%` }}
              />
            </div>
            <button
              className="mt-4 rounded-full border border-[#8a5a2e]/40 px-4 py-1.5 text-sm"
              onClick={() => abortRef.current?.abort()}
            >
              Cancel
            </button>
          </div>
        )}

        {stage.kind === 'preview' && (
          <div className="grid gap-4">
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <label className="grid gap-1">
                <span className="font-medium">Title</span>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="rounded-lg border border-[#8a5a2e]/30 bg-white/70 px-2 py-1.5"
                />
              </label>
              <label className="grid gap-1">
                <span className="font-medium">Author(s), comma separated</span>
                <input
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="rounded-lg border border-[#8a5a2e]/30 bg-white/70 px-2 py-1.5"
                />
              </label>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-[#5b3a21]/80">Extracted with</dt>
              <dd>{formatLabel[stage.imported.record.format] ?? stage.imported.record.format}</dd>
              <dt className="text-[#5b3a21]/80">Chapters</dt>
              <dd>{stage.imported.chapters.length}</dd>
              {stage.imported.record.extraction?.meanConfidence !== undefined && (
                <>
                  <dt className="text-[#5b3a21]/80">OCR confidence</dt>
                  <dd>
                    {stage.imported.record.extraction.meanConfidence}% over{' '}
                    {stage.imported.record.extraction.ocrPages} page(s)
                  </dd>
                </>
              )}
            </dl>
            {stage.imported.record.extraction?.warnings.map((w) => (
              <p key={w} className="rounded-lg bg-amber-200/60 p-2 text-sm">
                {w}
              </p>
            ))}
            <div className="max-h-48 overflow-auto rounded-lg bg-white/60 p-3 font-display text-[15px] leading-relaxed">
              {preview.map((b, i) => (
                <p
                  key={i}
                  lang={b.type === 'paragraph' && b.lang === 'si' ? 'si' : undefined}
                  className={b.type === 'heading' ? 'font-semibold' : 'mb-2'}
                >
                  {blockText(b).slice(0, 400)}
                </p>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button className="rounded-full px-4 py-2 text-sm" onClick={() => setStage({ kind: 'pick' })}>
                Back
              </button>
              <button
                className="rounded-full bg-[#3a2414] px-5 py-2 text-sm text-amber-50 hover:bg-[#5b3a21]"
                onClick={save}
              >
                Save &amp; open
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
