import type { Adaptation, MediaSummary } from '../../../shared/cinema.ts';
import { cleanAuthorName, normalizeForMatch } from '../../../shared/merge.ts';
import { hasSinhala, looseKey, sinhalaToPopular } from '../../../shared/transliterate.ts';
import * as tmdb from './tmdb.ts';

/** Main title only: "Dune: the novel" → "Dune", "Madol Doova - මඩොල් දූව" → both halves. */
const titleParts = (t: string) =>
  t
    .split(/\s+[-–—]\s+|\s*[:;(]\s*/)
    .map((x) => x.replace(/[)\]]/g, '').trim())
    .filter((x) => x.length > 1);

/**
 * Same title across scripts and spellings. Short titles must match exactly;
 * longer ones may match loosely (Madol Doova = මඩොල් දූව = Maḍol dūva).
 */
export function sameTitle(a: string, b: string): boolean {
  if (normalizeForMatch(a) === normalizeForMatch(b)) return true;
  const ka = looseKey(a);
  return ka.length >= 5 && ka === looseKey(b);
}

/** Same person: full loose key, or same surname key plus same first initial. */
export function samePerson(a: string, b: string): boolean {
  const ca = cleanAuthorName(a);
  const cb = cleanAuthorName(b);
  if (looseKey(ca) && looseKey(ca) === looseKey(cb)) return true;
  const ta = ca.split(/\s+/);
  const tb = cb.split(/\s+/);
  const last = (t: string[]) => looseKey(t[t.length - 1] ?? '');
  return last(ta).length >= 4 && last(ta) === last(tb) && looseKey(ta[0]!)[0] === looseKey(tb[0]!)[0];
}

/** Films and series made from a book, with how sure we are. */
export async function findAdaptations(title: string, authors: string[]): Promise<Adaptation[]> {
  // Catalogues sometimes put the author in the title: "Martin Wickramasinghe's Madol Doova".
  const own = authors.map((a) => cleanAuthorName(a).toLowerCase()).filter(Boolean);
  const bare = title.replace(/^(.+?)['’]s\s+(.+)$/, (whole, who: string, rest: string) =>
    own.some((a) => samePerson(a, who.trim())) ? rest : whole,
  );
  const parts = titleParts(bare);
  const queries = new Set(parts.slice(0, 2));
  for (const p of parts) if (hasSinhala(p)) queries.add(sinhalaToPopular(p));

  const pages = await Promise.all(
    [...queries].map((q) =>
      tmdb.list('/search/multi', { query: q, include_adult: 'false' }).catch(() => null),
    ),
  );
  const seen = new Set<string>();
  const candidates: MediaSummary[] = [];
  for (const page of pages)
    for (const m of page?.results ?? []) {
      const key = `${m.type}:${m.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const names = [
        m.title,
        ...titleParts(m.title),
        ...(m.originalTitle ? titleParts(m.originalTitle) : []),
      ];
      if (names.some((n) => parts.some((p) => sameTitle(p, n)))) candidates.push(m);
    }

  const found = await Promise.all(
    candidates.slice(0, 10).map(async (m): Promise<Adaptation> => {
      const d = await tmdb.details(m.type, m.id).catch(() => null);
      const credited = d?.basedOn?.authors ?? [];
      const author = credited.find((c) => authors.some((a) => samePerson(a, c.name)));
      if (author)
        return {
          media: m,
          confidence: 'confirmed',
          basis: `${author.role ?? 'Source'} by ${author.name}, credited on TMDB`,
        };
      if (d?.basedOn)
        return {
          media: m,
          confidence: 'likely',
          basis: credited.length
            ? `Same title; TMDB credits ${credited.map((c) => c.name).join(', ')} as the source`
            : `Same title; TMDB says it is ${d.basedOn.kinds[0]}`,
        };
      return {
        media: m,
        confidence: 'possible',
        basis: 'Same title only; TMDB does not say it is based on a book',
      };
    }),
  );
  const rank = { confirmed: 0, likely: 1, possible: 2 };
  return found.sort(
    (a, b) => rank[a.confidence] - rank[b.confidence] || (b.media.votes ?? 0) - (a.media.votes ?? 0),
  );
}
