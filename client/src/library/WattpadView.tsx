import { useState } from 'react';
import { db } from '../db/db.ts';
import { setInList, useLibraryData } from './data.ts';

/**
 * Wattpad stories as a local reading list.
 *
 * Wattpad's Terms of Service say: "Don't use any kind of software, device or
 * method (whether it's manual or automated) to 'crawl', 'spider' or otherwise
 * remove any content from any part of the Site or Services", and Wattpad has no
 * public developer API. So Fableframe never downloads anything from Wattpad:
 * you paste a story link, give it a title, and it opens on Wattpad itself.
 */

/** Parses story and chapter links: wattpad.com/story/123-title and wattpad.com/123-chapter-title. */
export function parseWattpadUrl(
  input: string,
): { id: string; kind: 'story' | 'part'; slugTitle: string; url: string } | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (!/^(www\.|m\.)?wattpad\.com$/.test(u.hostname) || u.protocol !== 'https:') return null;
  const m = u.pathname.match(/^\/(story\/)?(\d+)(?:-([^/]*))?/);
  if (!m) return null;
  const slugTitle = decodeURIComponent(m[3] ?? '')
    .split('-')
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
  return {
    id: m[2]!,
    kind: m[1] ? 'story' : 'part',
    slugTitle,
    url: `https://www.wattpad.com/${m[1] ?? ''}${m[2]}${m[3] ? `-${m[3]}` : ''}`,
  };
}

export function WattpadView() {
  const data = useLibraryData();
  const [link, setLink] = useState('');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [note, setNote] = useState('');
  const [lang, setLang] = useState<'si' | 'en'>('si');
  const [search, setSearch] = useState('');
  const parsed = link ? parseWattpadUrl(link) : null;
  const rows = data?.rows.filter((r) => r.list === 'wattpad') ?? [];

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!parsed) return;
    await setInList(
      'wattpad',
      {
        key: `wattpad:${parsed.kind}:${parsed.id}`,
        title: title.trim() || parsed.slugTitle || `Wattpad ${parsed.kind} ${parsed.id}`,
        authors: author.trim() ? [author.trim()] : [],
        language: lang,
        url: parsed.url,
        note: note.trim() || undefined,
      },
      true,
    );
    setLink('');
    setTitle('');
    setAuthor('');
    setNote('');
  }

  return (
    <div className="max-w-3xl pt-8">
      <h1 className="font-display text-3xl text-[#2a1a0e] md:text-4xl">
        <span lang="si">Wattpad කතා</span>{' '}
        <span className="text-xl text-[#5b3a21]/60">· Wattpad Stories</span>
      </h1>
      <div className="mt-4 rounded-lg border border-amber-800/20 bg-amber-100/50 p-4 text-sm leading-relaxed">
        <p>
          <strong>Reading list only.</strong> Wattpad has no public API, and its terms forbid apps from
          copying stories by any automated method. Fableframe therefore does not download or show Wattpad
          chapters. Stories you add here open on Wattpad in a new tab, and your list stays on this computer.
        </p>
      </div>

      <section className="mt-8">
        <h2 className="font-display text-xl">Find stories on Wattpad</h2>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (search.trim())
              window.open(
                `https://www.wattpad.com/search/${encodeURIComponent(search.trim())}`,
                '_blank',
                'noopener,noreferrer',
              );
          }}
        >
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="e.g. සිංහල කතා, Sinhala novel, ආදර කතා"
            className="min-w-0 flex-1 rounded-full border border-[#5b3a21]/25 bg-white/70 px-4 py-2"
            aria-label="Search Wattpad"
          />
          <button className="rounded-full border border-[#5b3a21]/30 px-4 hover:bg-[#5b3a21]/10">
            Search on Wattpad ↗
          </button>
        </form>
      </section>

      <section className="mt-8">
        <h2 className="font-display text-xl">Add a story to your list</h2>
        <form onSubmit={add} className="mt-3 grid gap-2 rounded-lg bg-white/40 p-4">
          <label className="grid gap-1 text-sm">
            Story link
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://www.wattpad.com/story/…"
              className="rounded-md border border-[#5b3a21]/25 bg-white/80 px-3 py-2"
              inputMode="url"
            />
          </label>
          {link && !parsed && (
            <p className="text-sm text-red-800">This does not look like a Wattpad story or chapter link.</p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Title
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={parsed?.slugTitle || 'Story title'}
                className="rounded-md border border-[#5b3a21]/25 bg-white/80 px-3 py-2"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Author (optional)
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className="rounded-md border border-[#5b3a21]/25 bg-white/80 px-3 py-2"
              />
            </label>
          </div>
          <label className="grid gap-1 text-sm">
            Note, e.g. where you stopped (optional)
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Part 12"
              className="rounded-md border border-[#5b3a21]/25 bg-white/80 px-3 py-2"
            />
          </label>
          <div className="flex items-center gap-3 text-sm">
            Language:
            {(['si', 'en'] as const).map((l) => (
              <label key={l} className="flex items-center gap-1">
                <input
                  type="radio"
                  checked={lang === l}
                  onChange={() => setLang(l)}
                  className="accent-[#3a2414]"
                />
                {l === 'si' ? 'සිංහල' : 'English'}
              </label>
            ))}
            <button
              disabled={!parsed}
              className="ml-auto rounded-full bg-[#3a2414] px-5 py-2 text-amber-50 hover:bg-[#5b3a21] disabled:opacity-40"
            >
              Add to list
            </button>
          </div>
        </form>
      </section>

      <section className="mt-8">
        <h2 className="font-display text-xl">Your Wattpad list ({rows.length})</h2>
        {rows.length === 0 ? (
          <p className="mt-2 text-[#5b3a21]/80">No stories yet.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {rows.map((r) => (
              <li key={r.key} className="flex items-center gap-3 rounded-lg bg-white/50 p-3">
                <div className="min-w-0 flex-1">
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="font-medium underline-offset-2 hover:underline"
                    lang={r.language === 'si' ? 'si' : undefined}
                  >
                    {r.title} ↗
                  </a>
                  <div className="text-xs text-[#5b3a21]/75">
                    {[r.authors.join(', '), r.language === 'si' ? 'සිංහල' : 'English', r.note]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <button
                  className="text-xs underline opacity-70 hover:opacity-100"
                  onClick={() => {
                    const n = prompt('Note (e.g. where you stopped):', r.note ?? '');
                    if (n !== null)
                      db.collections.update([r.list, r.key], {
                        note: n.trim() || undefined,
                      });
                  }}
                >
                  Note
                </button>
                <button
                  className="text-xs text-red-800 underline opacity-70 hover:opacity-100"
                  onClick={() => setInList('wattpad', r, false)}
                  aria-label={`Remove ${r.title}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
