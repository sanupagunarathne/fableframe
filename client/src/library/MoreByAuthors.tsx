import { useEffect, useState } from 'react';
import type { MergedBook } from '@shared/providers.ts';
import { cleanAuthorName } from '@shared/merge.ts';
import { searchBooks } from '../api.ts';
import { BookCard, BookGrid } from './BookCard.tsx';
import { entryFromRemote, isSinhala, remoteKey, type LibraryData } from './data.ts';
import { Section } from './Home.tsx';
import { isPersonName, useLibraryUi } from './ui.ts';

/** Authors you read, favorite or finished, most frequent first. */
function yourAuthors(d: LibraryData, lang: 'si' | 'en'): string[] {
  const count = new Map<string, number>();
  const add = (authors: string[], language: string, w: number) => {
    if (lang === 'si' ? !isSinhala(language) : language !== 'en') return;
    for (const a of authors.filter(isPersonName).slice(0, 2)) {
      const name = cleanAuthorName(a);
      if (name) count.set(name, (count.get(name) ?? 0) + w);
    }
  };
  for (const b of d.books) if (d.progress.has(b.id)) add(b.authors, b.language, 1);
  for (const r of d.rows) if (r.list !== 'wattpad') add(r.authors, r.language, r.list === 'favorite' ? 2 : 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

/** "More by authors you read": a live author search in the connected sources. */
export function MoreByAuthors({ data, lang }: { data: LibraryData; lang: 'si' | 'en' }) {
  const authors = yourAuthors(data, lang).slice(0, 3);
  const key = authors.join('|');
  const [state, setState] = useState<{ key: string; books: MergedBook[] }>({ key: '', books: [] });
  const { openDetail } = useLibraryUi();

  useEffect(() => {
    if (!key) return;
    let alive = true;
    Promise.allSettled(key.split('|').map((a) => searchBooks(a, 'all', 'author'))).then((rs) => {
      if (!alive) return;
      const seen = new Set<string>();
      const books: MergedBook[] = [];
      for (const r of rs)
        if (r.status === 'fulfilled')
          for (const m of r.value.results.slice(0, 8)) {
            const k = remoteKey(m);
            if (seen.has(k) || data.lists.has(k) || data.booksById.has(k)) continue;
            seen.add(k);
            books.push(m);
          }
      setState({ key, books: books.slice(0, 12) });
    });
    return () => {
      alive = false;
    };
    // Only re-run when the author list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!key || state.key !== key || !state.books.length) return null;
  return (
    <Section title={`More by ${authors.join(', ')}`}>
      <BookGrid shelf>
        {state.books.map((m) => (
          <BookCard
            key={m.key}
            entry={entryFromRemote(m)}
            lists={data.lists.get(remoteKey(m))}
            onOpen={() => openDetail({ kind: 'remote', book: m })}
          />
        ))}
      </BookGrid>
    </Section>
  );
}
