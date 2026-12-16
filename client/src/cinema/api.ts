import { useCallback, useEffect, useState } from 'react';
import type {
  Adaptation,
  ForYou,
  CatalogPage,
  CinemaHome,
  Genre,
  MediaDetails,
  MediaType,
  SeasonDetails,
  StreamResponse,
} from '@shared/cinema.ts';

export class CinemaApiError extends Error {
  constructor(
    message: string,
    readonly notConfigured = false,
    /** HTTP status from the local server; 0 when the server could not be reached. */
    readonly status = 0,
  ) {
    super(message);
  }
}

/** Responses are kept for the session so going back is instant (the backend caches longer). */
const memo = new Map<string, Promise<unknown>>();

function get<T>(path: string): Promise<T> {
  let p = memo.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(`/api/cinema${path}`).then(
      async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok)
          throw new CinemaApiError(
            body.error ?? `Request failed (HTTP ${res.status})`,
            !!body.notConfigured,
            res.status,
          );
        return body as T;
      },
      () => {
        throw new CinemaApiError('The Fableframe server did not answer', false, 0);
      },
    );
    memo.set(path, p);
    p.catch(() => memo.delete(path));
  }
  return p;
}

export interface CinemaStatus {
  tmdbConfigured: boolean;
  watchRegion: string;
  providers: { id: string; name: string; description: string }[];
}

export const cinemaApi = {
  status: () => get<CinemaStatus>('/status'),
  home: () => get<CinemaHome>('/home'),
  genres: (type: MediaType) => get<Genre[]>(`/genres/${type}`),
  discover: (
    type: MediaType,
    o: { langs: string[]; genres: number[]; sort: string; page: number; from?: number; to?: number },
  ) =>
    get<CatalogPage>(
      `/discover/${type}?${new URLSearchParams({
        langs: o.langs.join(','),
        genres: o.genres.join(','),
        sort: o.sort,
        page: String(o.page),
        ...(o.from ? { from: String(o.from) } : {}),
        ...(o.to ? { to: String(o.to) } : {}),
      })}`,
    ),
  search: (q: string, type: 'multi' | MediaType, page = 1) =>
    get<CatalogPage>(`/search?${new URLSearchParams({ q, type, page: String(page) })}`),
  details: (type: MediaType, id: number) => get<MediaDetails>(`/${type}/${id}`),
  forYou: (seeds: string) => get<ForYou>(`/for-you?seeds=${encodeURIComponent(seeds)}`),
  adaptations: (title: string, authors: string[]) =>
    get<{ items: Adaptation[] }>(
      `/adaptations?${new URLSearchParams({ title, authors: authors.join('|') })}`,
    ),
  season: (id: number, n: number) => get<SeasonDetails>(`/tv/${id}/season/${n}`),
  streams: (type: MediaType, id: number, season?: number, episode?: number) =>
    get<StreamResponse>(
      `/streams/${type}/${id}${season !== undefined ? `?season=${season}&episode=${episode}` : ''}`,
    ),
};

/**
 * Loads data for a key and returns it while the key is current. Results of
 * earlier keys are ignored, so fast navigation never shows stale data.
 */
export function useLoad<T>(key: string | null, load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; data?: T; error?: CinemaApiError }>({ key: '' });
  const full = key === null ? null : `${key}#${attempt}`;
  useEffect(() => {
    if (full === null) return;
    let alive = true;
    load().then(
      (data) => alive && setState({ key: full, data }),
      (error: CinemaApiError) => alive && setState({ key: full, error }),
    );
    return () => {
      alive = false;
    };
    // `load` is recreated every render; the key identifies the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);
  const current = state.key === full ? state : undefined;
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { data: current?.data, error: current?.error, loading: key !== null && !current, retry };
}
