import type { StreamSource } from '../../../../shared/cinema.ts';
import type { MediaProvider } from './types.ts';

/**
 * Official trailers and teasers listed by TMDB, played in YouTube's official
 * embedded player (privacy-enhanced youtube-nocookie.com domain). These are
 * never presented as the full movie.
 */
export const trailers: MediaProvider = {
  id: 'trailers',
  name: 'Official trailers (YouTube)',
  description: 'Trailers and teasers listed by TMDB, in the official YouTube player',
  async find(q) {
    const vids = (q.videos ?? [])
      .filter((v) => v.site === 'YouTube' && /^[\w-]{6,20}$/.test(v.key))
      .filter((v) => ['Trailer', 'Teaser', 'Clip'].includes(v.type))
      .sort(
        (a, b) =>
          Number(b.official) - Number(a.official) ||
          Number(b.type === 'Trailer') - Number(a.type === 'Trailer'),
      )
      .slice(0, 6);
    const streams = vids.map((v): StreamSource => ({
      provider: 'trailers',
      providerName: 'YouTube',
      kind: 'youtube',
      url: `https://www.youtube-nocookie.com/embed/${v.key}`,
      content: v.type === 'Clip' ? 'clip' : 'trailer',
      label: `${v.name}${v.official ? ' (official)' : ''}`,
      subtitles: [],
      pageUrl: `https://www.youtube.com/watch?v=${v.key}`,
    }));
    return { streams, external: [] };
  },
};
