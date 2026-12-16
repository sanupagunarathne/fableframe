import type { ExternalMatch, StreamSource, SubtitleTrack } from '../../../../shared/cinema.ts';
import { normalizeForMatch } from '../../../../shared/merge.ts';
import { cached } from '../../cache.ts';
import { fetchJson } from '../../http.ts';
import type { MediaProvider } from './types.ts';

/**
 * Public-domain and openly licensed films on the Internet Archive
 * ("feature_films" collection). The brief asks to verify distribution status
 * before playback, so an item is only played in the app when its own metadata
 * carries a public-domain mark or a Creative Commons licence. Matches without a
 * stated licence are listed as "watch on archive.org" instead.
 *
 * Video files are played directly from archive.org by the browser; nothing is
 * downloaded or stored by Fableframe.
 */

interface SearchDoc {
  identifier: string;
  title?: string;
  year?: number | string;
  licenseurl?: string;
}
interface Meta {
  metadata?: {
    title?: string;
    year?: string;
    date?: string;
    licenseurl?: string;
    language?: string | string[];
  };
  files?: {
    name: string;
    format?: string;
    size?: string;
    height?: string;
    source?: string;
    original?: string;
  }[];
}

const VIDEO_FORMATS: Record<string, string> = {
  MPEG4: 'video/mp4',
  'h.264': 'video/mp4',
  'h.264 IA': 'video/mp4',
  '512Kb MPEG4': 'video/mp4',
  'Ogg Video': 'video/ogg',
  WebM: 'video/webm',
};

export const openLicence = (url?: string) =>
  !!url && /creativecommons\.org\/(publicdomain|licenses)\//i.test(url);

function licenceLabel(url: string): string {
  if (/publicdomain\/(mark|zero)/.test(url) || /licenses\/publicdomain/.test(url)) return 'Public domain';
  const m = url.match(/licenses\/([a-z-]+)\/([\d.]+)/);
  return m ? `CC ${m[1]!.toUpperCase()} ${m[2]}` : url;
}

/** Same title, ignoring case, punctuation, articles and a trailing "(1922)". */
function sameTitle(a: string, b: string) {
  const n = (s: string) => normalizeForMatch(s.replace(/\(?\b(18|19|20)\d\d\b\)?/g, ' '));
  const x = n(a);
  const y = n(b);
  return !!x && (x === y || y.startsWith(x + ' ') || x.startsWith(y + ' '));
}

const download = (id: string, name: string) =>
  `https://archive.org/download/${encodeURIComponent(id)}/${name.split('/').map(encodeURIComponent).join('/')}`;

export const internetArchiveFilms: MediaProvider = {
  id: 'internetarchive',
  name: 'Internet Archive',
  description: 'Public-domain and Creative Commons films, streamed from archive.org',
  async find(q) {
    if (q.type !== 'movie') return { streams: [], external: [] };
    const terms = (q.originalTitle && q.originalTitle !== q.title ? [q.title, q.originalTitle] : [q.title])
      .map((t) => t.replace(/[:()"[\]{}^~*?\\/+\-!&|]/g, ' ').trim())
      .filter(Boolean);
    if (!terms.length) return { streams: [], external: [] };
    const yearQ = q.year ? ` AND year:[${q.year - 1} TO ${q.year + 1}]` : '';
    const query = `(${terms.map((t) => `title:(${t})`).join(' OR ')}) AND mediatype:movies AND collection:feature_films${yearQ}`;
    const params = new URLSearchParams({ q: query, rows: '8', output: 'json', 'sort[]': 'downloads desc' });
    for (const f of ['identifier', 'title', 'year', 'licenseurl']) params.append('fl[]', f);
    const docs = (
      await cached(`ia-films:${query}`, 24 * 3600 * 1000, () =>
        fetchJson<{ response: { docs: SearchDoc[] } }>(`https://archive.org/advancedsearch.php?${params}`, {
          timeoutMs: 20000,
        }),
      )
    ).value.response.docs.filter((d) => d.title && terms.some((t) => sameTitle(t, d.title!)));

    const streams: StreamSource[] = [];
    const external: ExternalMatch[] = [];
    let playableItems = 0;
    for (const d of docs.slice(0, 6)) {
      if (playableItems >= 2) break;
      const page = `https://archive.org/details/${d.identifier}`;
      if (!openLicence(d.licenseurl)) {
        external.push({
          provider: 'internetarchive',
          providerName: 'Internet Archive',
          label: d.title ?? d.identifier,
          url: page,
          reason: 'No public-domain or Creative Commons licence is stated on this item',
        });
        continue;
      }
      let meta: Meta;
      try {
        meta = (
          await cached(`ia-meta:${d.identifier}`, 24 * 3600 * 1000, () =>
            fetchJson<Meta>(`https://archive.org/metadata/${encodeURIComponent(d.identifier)}`, {
              timeoutMs: 20000,
            }),
          )
        ).value;
      } catch {
        continue; // one slow item must not hide the others
      }
      const files = meta.files ?? [];
      const subtitles: SubtitleTrack[] = files
        .filter((f) => /\.(srt|vtt)$/i.test(f.name))
        .map((f) => ({
          url: `/api/cinema/subtitle?item=${encodeURIComponent(d.identifier)}&file=${encodeURIComponent(f.name)}`,
          // ".asr.srt" files are Internet Archive's automatic speech recognition.
          label: /\.asr\.(srt|vtt)$/i.test(f.name)
            ? 'Automatic captions (may be inaccurate)'
            : f.name.replace(/\.(srt|vtt)$/i, ''),
          language: f.name.match(/[._-]([a-z]{2})\.(srt|vtt)$/i)?.[1]?.toLowerCase(),
        }));
      const playable = files.filter((f) => f.format && VIDEO_FORMATS[f.format]);
      // Derivatives (e.g. "512Kb MPEG4") point to their original file. Several
      // originals mean the film is split into parts.
      const groups = new Map<string, typeof playable>();
      for (const f of playable) {
        const k = f.source === 'derivative' && f.original ? f.original : f.name;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k)!.push(f);
      }
      if (groups.size > 1) {
        external.push({
          provider: 'internetarchive',
          providerName: 'Internet Archive',
          label: d.title ?? d.identifier,
          url: page,
          reason: `Split into ${groups.size} video parts; watch it on archive.org`,
        });
        continue;
      }
      const videos = playable
        // Best first: higher resolution, then MP4 before Ogg/WebM.
        .sort(
          (a, b) =>
            Number(b.height ?? 0) - Number(a.height ?? 0) ||
            Number(VIDEO_FORMATS[b.format!] === 'video/mp4') -
              Number(VIDEO_FORMATS[a.format!] === 'video/mp4'),
        );
      if (videos.length) playableItems++;
      for (const f of videos.slice(0, 3)) {
        streams.push({
          provider: 'internetarchive',
          providerName: 'Internet Archive',
          kind: 'file',
          url: download(d.identifier, f.name),
          content: 'full',
          label: `${meta.metadata?.title ?? d.title} · ${f.format}`,
          quality: f.height && Number(f.height) > 0 ? `${f.height}p` : undefined,
          sizeBytes: f.size ? Number(f.size) : undefined,
          mime: VIDEO_FORMATS[f.format!],
          subtitles,
          // IA's "language" field describes the item (e.g. intertitles), not
          // verified audio tracks, so no audio language is claimed.
          license: licenceLabel(d.licenseurl!),
          attribution: `Internet Archive: ${d.identifier}`,
          pageUrl: page,
        });
      }
    }
    return { streams, external };
  },
};
