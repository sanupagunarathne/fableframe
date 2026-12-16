import { Link } from 'react-router-dom';
import { SINHALA_AUTHORS } from '@shared/categories.ts';
import { looseKey } from '@shared/transliterate.ts';
import { useLibraryData } from './data.ts';
import { Section } from './Home.tsx';

const authorSearch = (name: string, lang = 'all') =>
  `/library/search?${new URLSearchParams({ q: name, lang, by: 'author' })}`;

/** Authors: well-known Sinhala authors (search shortcuts) and the authors of your own books. */
export function AuthorsView() {
  const data = useLibraryData();

  // Authors of books on this computer and in your lists, counted once per book,
  // grouped across scripts and spellings.
  const mine = new Map<string, { name: string; books: Set<string> }>();
  if (data) {
    const add = (name: string, key: string) => {
      if (!name || /contributors$/i.test(name)) return;
      const k = looseKey(name) || name;
      if (!mine.has(k)) mine.set(k, { name, books: new Set() });
      mine.get(k)!.books.add(key);
    };
    data.books.forEach((b) => b.authors.forEach((a) => add(a, b.id)));
    data.rows.forEach((r) => r.authors.forEach((a) => add(a, r.key)));
  }
  const yours = [...mine.values()].sort(
    (a, b) => b.books.size - a.books.size || a.name.localeCompare(b.name),
  );

  return (
    <div className="pt-8">
      <h1 className="font-display text-3xl text-[#2a1a0e] md:text-4xl">
        <span lang="si">කතුවරුන්</span> <span className="text-xl text-[#5b3a21]/60">· Authors</span>
      </h1>

      <Section title="සිංහල ලේඛකයෝ · Sinhala authors">
        <p className="-mt-2 mb-4 max-w-2xl text-sm text-[#5b3a21]/80">
          Opens an author search in the connected sources. Library catalogues mostly list these books under
          English-letter names, so the search uses those.
        </p>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {SINHALA_AUTHORS.map((a) => (
            <li key={a.en}>
              <Link
                to={authorSearch(a.en)}
                className="block rounded-lg border border-[#5b3a21]/15 bg-white/40 px-4 py-3 hover:bg-white/70"
              >
                <div className="font-display text-lg" lang="si">
                  {a.si}
                </div>
                <div className="text-xs text-[#5b3a21]/70">{a.en}</div>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="ඔබේ පොත්වල කතුවරුන් · Authors in your library">
        {yours.length ? (
          <ul className="flex flex-wrap gap-2">
            {yours.map((a) => (
              <li key={a.name}>
                <Link
                  to={authorSearch(a.name)}
                  className="block rounded-full border border-[#5b3a21]/20 bg-white/40 px-3 py-1.5 text-sm hover:bg-[#5b3a21]/10"
                >
                  {a.name} <span className="text-xs opacity-60">({a.books.size})</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[#5b3a21]/80">Authors of the books you read or save will appear here.</p>
        )}
      </Section>
    </div>
  );
}
