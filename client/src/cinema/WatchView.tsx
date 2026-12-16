import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  episodeKey,
  mediaKey,
  type EpisodeSummary,
  type MediaDetails,
  type MediaType,
  type StreamSource,
} from '@shared/cinema.ts';
import { srtToVtt } from '@shared/subtitles.ts';
import { db, logActivity, type MediaFileRow } from '../db/db.ts';
import { cinemaApi, useLoad } from './api.ts';
import { ErrorNote } from './Cards.tsx';
import { formatTime, isFinished, titlePath, watchPath } from './data.ts';
import { Player, type PlayerSource, type PlayerTrack } from './Player.tsx';

type Choice =
  | { kind: 'stream'; group: StreamSource[] }
  | { kind: 'local'; url: string; name: string; tracks: PlayerTrack[] }
  | { kind: 'trailer'; key: string };

// File System Access API (Chromium): lets the app remember a chosen file.
type PickerWindow = Window & {
  showOpenFilePicker?: (o: object) => Promise<FileSystemFileHandle[]>;
};
type PermissionHandle = FileSystemFileHandle & {
  queryPermission?: (o: object) => Promise<PermissionState>;
  requestPermission?: (o: object) => Promise<PermissionState>;
};

const VIDEO_ACCEPT = '.mp4,.m4v,.webm,.mkv,.mov,.ogv,video/*';

export function WatchView() {
  const params = useParams();
  const type = params.type as MediaType;
  const id = Number(params.id);
  const [search] = useSearchParams();
  const season = search.get('s') !== null ? Number(search.get('s')) : undefined;
  const episode = search.get('e') !== null ? Number(search.get('e')) : undefined;
  const trailer = search.get('trailer');
  const valid = (type === 'movie' || type === 'tv') && Number.isInteger(id);
  const details = useLoad(valid ? `${type}:${id}` : null, () => cinemaApi.details(type, id));
  if (!valid) return <p className="p-10">Unknown title.</p>;
  if (details.error)
    return (
      <div className="pt-10">
        <ErrorNote error={details.error} onRetry={details.retry} />
      </div>
    );
  if (!details.data) return <p className="p-10 text-white/50">Loading…</p>;
  if (type === 'tv' && (season === undefined || episode === undefined) && !trailer)
    return (
      <p className="p-10">
        Choose an episode on the{' '}
        <Link className="underline" to={titlePath('tv', id)}>
          series page
        </Link>
        .
      </p>
    );
  return (
    <Watch
      key={`${type}${id}${season}${episode}${trailer}`}
      d={details.data}
      season={season}
      episode={episode}
      trailer={trailer}
    />
  );
}

function Watch({
  d,
  season,
  episode,
  trailer,
}: {
  d: MediaDetails;
  season?: number;
  episode?: number;
  trailer: string | null;
}) {
  const navigate = useNavigate();
  const isEpisode = d.type === 'tv' && season !== undefined && episode !== undefined;
  const key = isEpisode ? episodeKey(d.id, season, episode) : mediaKey(d.type, d.id);
  const streams = useLoad(`streams:${d.type}:${d.id}`, () => cinemaApi.streams(d.type, d.id));
  const seasonData = useLoad(isEpisode ? `season:${d.id}:${season}` : null, () =>
    cinemaApi.season(d.id, season!),
  );
  const saved = useLiveQuery(() => db.watchProgress.get(key), [key]);
  const savedFile = useLiveQuery(() => db.mediaFiles.get(key).then((r) => r ?? null), [key]);
  const [picked, setPicked] = useState<Choice | null>(trailer ? { kind: 'trailer', key: trailer } : null);
  const [theater, setTheater] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const subInput = useRef<HTMLInputElement>(null);

  const ep: EpisodeSummary | undefined = seasonData.data?.episodes.find((e) => e.episode === episode);
  const next = useMemo(
    () => nextEpisode(d, seasonData.data?.episodes, season, episode),
    [d, seasonData.data, season, episode],
  );

  // Group full-length streams by item (several qualities of one copy = one choice).
  const groups = useMemo(() => {
    const m = new Map<string, StreamSource[]>();
    for (const s of streams.data?.streams ?? [])
      if (s.content === 'full') {
        const k = s.pageUrl ?? s.url;
        if (!m.has(k)) m.set(k, []);
        m.get(k)!.push(s);
      }
    return [...m.values()];
  }, [streams.data]);
  const trailers = (streams.data?.streams ?? []).filter((s) => s.kind === 'youtube');

  // Start a verified stream automatically when there is one and the user has no saved file
  // for this title; once the user goes back to the source list, stop choosing for them.
  const [autoOff, setAutoOff] = useState(false);
  const choice = useMemo<Choice | null>(
    () =>
      picked ?? (!autoOff && savedFile === null && groups[0] ? { kind: 'stream', group: groups[0] } : null),
    [picked, autoOff, savedFile, groups],
  );
  const setChoice = (c: Choice | null) => {
    if (!c) setAutoOff(true);
    setPicked(c);
  };

  // Object URLs for local files must be released.
  useEffect(() => {
    if (choice?.kind !== 'local') return;
    return () => {
      URL.revokeObjectURL(choice.url);
      choice.tracks.forEach((t) => t.url.startsWith('blob:') && URL.revokeObjectURL(t.url));
    };
  }, [choice]);

  const playFile = useCallback(
    async (file: File, handle?: FileSystemFileHandle, row?: MediaFileRow | null) => {
      const tracks: PlayerTrack[] = row?.subtitleVtt
        ? [
            {
              url: URL.createObjectURL(new Blob([row.subtitleVtt], { type: 'text/vtt' })),
              label: row.subtitleName ?? 'Subtitles',
            },
          ]
        : [];
      setChoice({ kind: 'local', url: URL.createObjectURL(file), name: file.name, tracks });
      await db.mediaFiles.put({
        key,
        name: file.name,
        handle,
        subtitleName: row?.subtitleName,
        subtitleVtt: row?.subtitleVtt,
        updatedAt: Date.now(),
      });
    },
    [key],
  );

  async function pickFile() {
    const w = window as PickerWindow;
    if (w.showOpenFilePicker) {
      try {
        const [handle] = await w.showOpenFilePicker({
          types: [
            {
              description: 'Video',
              accept: { 'video/*': ['.mp4', '.m4v', '.webm', '.mkv', '.mov', '.ogv'] },
            },
          ],
        });
        if (handle) await playFile(await handle.getFile(), handle, savedFile);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') setNotice((err as Error).message);
      }
    } else fileInput.current?.click();
  }

  async function playSaved() {
    const h = savedFile?.handle as PermissionHandle | undefined;
    if (!h) return pickFile();
    try {
      const ok =
        (await h.queryPermission?.({ mode: 'read' })) === 'granted' ||
        (await h.requestPermission?.({ mode: 'read' })) === 'granted';
      if (!ok) return setNotice('Permission to read the file was not given.');
      await playFile(await h.getFile(), h, savedFile);
    } catch {
      setNotice(`“${savedFile!.name}” could not be opened (moved or deleted?). Choose it again.`);
    }
  }

  async function addSubtitles(file: File) {
    if (file.size > 3_000_000) return setNotice('That subtitle file is too large.');
    const vtt = srtToVtt(await file.text());
    await db.mediaFiles.update(key, { subtitleName: file.name, subtitleVtt: vtt });
    if (choice?.kind === 'local')
      setChoice({
        ...choice,
        tracks: [{ url: URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' })), label: file.name }],
      });
  }

  const onProgress = useCallback(
    (position: number, duration: number) => {
      if (choice?.kind === 'trailer') return;
      void db.watchProgress.put({
        key,
        mediaKey: mediaKey(d.type, d.id),
        type: d.type,
        tmdbId: d.id,
        season,
        episode,
        episodeTitle: ep?.name,
        title: d.title,
        poster: d.poster,
        backdrop: ep?.still ?? d.backdrop,
        position,
        duration,
        finished: isFinished(position, duration),
        source:
          choice?.kind === 'local'
            ? 'local'
            : choice?.kind === 'stream'
              ? choice.group[0]!.provider
              : 'unknown',
        updatedAt: Date.now(),
      });
    },
    [choice, key, d, season, episode, ep],
  );

  const heading = isEpisode ? `${d.title} · S${season} E${episode}${ep ? ` · ${ep.name}` : ''}` : d.title;
  const playerSources: PlayerSource[] =
    choice?.kind === 'stream'
      ? choice.group.map((s) => ({ url: s.url, mime: s.mime, quality: s.quality, label: s.label }))
      : choice?.kind === 'local'
        ? [{ url: choice.url, label: choice.name }]
        : [];
  const playerTracks: PlayerTrack[] =
    choice?.kind === 'stream'
      ? choice.group[0]!.subtitles.map((t) => ({ url: t.url, label: t.label, language: t.language }))
      : choice?.kind === 'local'
        ? choice.tracks
        : [];
  const startAt = saved && !saved.finished && choice?.kind !== 'trailer' ? saved.position : 0;

  return (
    <div className={theater ? 'bg-black' : ''}>
      <div className="flex items-center gap-3 px-4 py-3 md:px-6">
        <Link
          to={titlePath(d.type, d.id)}
          className="rounded-full px-3 py-1.5 text-sm hover:bg-white/10"
          aria-label="Back"
        >
          ← Back
        </Link>
        <h1 className="truncate text-sm font-semibold md:text-base">{heading}</h1>
        {choice && (
          <button
            onClick={() => setChoice(null)}
            className="ml-auto shrink-0 rounded-full px-3 py-1.5 text-xs ring-1 ring-white/20 hover:bg-white/10"
          >
            Change source
          </button>
        )}
      </div>

      <div className={theater ? 'h-[calc(100vh-56px)]' : 'mx-auto max-w-6xl px-0 md:px-6'}>
        {choice?.kind === 'trailer' ? (
          <div className="aspect-video w-full bg-black">
            <iframe
              title={`${d.title} trailer`}
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(choice.key)}?autoplay=1&rel=0`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              className="size-full"
            />
          </div>
        ) : choice ? (
          <Player
            key={choice.kind === 'local' ? choice.url : choice.group[0]!.pageUrl}
            title={heading}
            sources={playerSources}
            tracks={playerTracks}
            startAt={startAt}
            onProgress={onProgress}
            onWatchTime={(s) =>
              void logActivity('watch', mediaKey(d.type, d.id), s, {
                title: d.title,
                language: d.originalLanguage,
                detail: isEpisode ? `S${season} E${episode}` : undefined,
              })
            }
            theater={theater}
            onTheater={() => setTheater((t) => !t)}
            endOverlay={
              next ? (
                <NextEpisode
                  d={d}
                  next={next}
                  onGo={() => navigate(watchPath('tv', d.id, next.season, next.episode))}
                />
              ) : undefined
            }
          />
        ) : (
          <div className="grid aspect-video w-full place-items-center bg-black/60 p-6 ring-1 ring-white/10 md:rounded-lg">
            <div className="max-w-xl text-center">
              <p className="text-lg font-semibold">How would you like to watch?</p>
              {startAt > 0 && (
                <p className="mt-1 text-sm text-white/60">You stopped at {formatTime(startAt)}.</p>
              )}
              {streams.loading && <p className="mt-4 text-sm text-white/50">Checking verified sources…</p>}
            </div>
          </div>
        )}
        {notice && (
          <p className="mx-4 mt-3 rounded bg-amber-500/15 p-2 text-sm text-amber-100 md:mx-0">{notice}</p>
        )}
      </div>

      {!theater && (
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 md:grid-cols-2 md:px-6">
          <section>
            <h2 className="text-sm font-semibold tracking-wider text-white/50 uppercase">Sources</h2>
            <ul className="mt-3 space-y-2">
              {groups.map((g) => (
                <li key={g[0]!.pageUrl ?? g[0]!.url}>
                  <SourceButton
                    on={choice?.kind === 'stream' && choice.group === g}
                    onClick={() => setChoice({ kind: 'stream', group: g })}
                    title={g[0]!.label.split(' · ')[0]!}
                    sub={[
                      g[0]!.providerName,
                      g[0]!.license,
                      g
                        .map((s) => s.quality)
                        .filter(Boolean)
                        .join(' / '),
                      g[0]!.subtitles.length ? 'subtitles' : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                </li>
              ))}
              {savedFile && (
                <li>
                  <SourceButton
                    on={choice?.kind === 'local' && choice.name === savedFile.name}
                    onClick={playSaved}
                    title={`Play “${savedFile.name}” again`}
                    sub="Your file on this computer"
                  />
                </li>
              )}
              <li>
                <SourceButton
                  on={false}
                  onClick={pickFile}
                  title="Play a video file from this computer"
                  sub="MP4 or WebM play best. The file is not copied or uploaded."
                />
                <input
                  ref={fileInput}
                  type="file"
                  accept={VIDEO_ACCEPT}
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void playFile(f, undefined, savedFile);
                    e.target.value = '';
                  }}
                />
              </li>
              {choice?.kind === 'local' && (
                <li>
                  <button
                    onClick={() => subInput.current?.click()}
                    className="text-sm text-white/70 underline"
                  >
                    {choice.tracks.length ? 'Replace subtitles (.srt / .vtt)' : 'Add subtitles (.srt / .vtt)'}
                  </button>
                  <input
                    ref={subInput}
                    type="file"
                    accept=".srt,.vtt,text/vtt"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void addSubtitles(f);
                      e.target.value = '';
                    }}
                  />
                </li>
              )}
            </ul>
            {streams.data && !groups.length && (
              <p className="mt-3 text-xs text-white/50">
                No free, openly licensed copy of this title was found
                {streams.data.providers.some((p) => !p.ok) ? ' (some sources could not be checked)' : ''}.
              </p>
            )}
          </section>
          <section>
            {trailers.length > 0 && (
              <>
                <h2 className="text-sm font-semibold tracking-wider text-white/50 uppercase">Trailers</h2>
                <ul className="mt-3 space-y-1">
                  {trailers.map((t) => {
                    const k = t.url.split('/').pop()!;
                    return (
                      <li key={t.url}>
                        <button
                          onClick={() => setChoice({ kind: 'trailer', key: k })}
                          className={`w-full rounded px-2 py-1.5 text-left text-sm hover:bg-white/10 ${choice?.kind === 'trailer' && choice.key === k ? 'bg-white/10' : ''}`}
                        >
                          ▶ {t.label}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {ep?.overview && <p className="mt-4 text-sm text-white/70">{ep.overview}</p>}
            {next && (
              <Link
                to={watchPath('tv', d.id, next.season, next.episode)}
                className="mt-4 inline-block text-sm underline"
              >
                Next: S{next.season} E{next.episode} · {next.name} →
              </Link>
            )}
            <p className="mt-6 text-xs text-white/40">
              Shortcuts: space/k play · j/l ±10 s · ←/→ ±5 s · ↑/↓ volume · m mute · c subtitles · f full
              screen · t theater · &lt; &gt; speed
            </p>
          </section>
        </div>
      )}
    </div>
  );
}

function SourceButton({
  on,
  onClick,
  title,
  sub,
}: {
  on: boolean;
  onClick: () => void;
  title: string;
  sub: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`w-full rounded-lg p-3 text-left ring-1 transition ${on ? 'bg-white/10 ring-white/40' : 'ring-white/10 hover:bg-white/5'}`}
    >
      <div className="text-sm font-medium">{title}</div>
      <div className="text-xs text-white/50">{sub}</div>
    </button>
  );
}

/** Next episode in this season, else the first episode of the next season. */
function nextEpisode(
  d: MediaDetails,
  episodes: EpisodeSummary[] | undefined,
  season?: number,
  episode?: number,
): { season: number; episode: number; name: string } | null {
  if (d.type !== 'tv' || season === undefined || episode === undefined || !episodes) return null;
  const n = episodes.find((e) => e.episode === episode + 1);
  if (n) return { season, episode: n.episode, name: n.name };
  const nextSeason = d.seasons?.filter((s) => s.number > season).sort((a, b) => a.number - b.number)[0];
  return nextSeason ? { season: nextSeason.number, episode: 1, name: `${nextSeason.name}, episode 1` } : null;
}

/** Shown when an episode ends: counts down, then opens the next episode unless cancelled. */
function NextEpisode({
  d,
  next,
  onGo,
}: {
  d: MediaDetails;
  next: { season: number; episode: number; name: string };
  onGo: () => void;
}) {
  const [left, setLeft] = useState(10);
  const [cancelled, setCancelled] = useState(false);
  useEffect(() => {
    if (cancelled) return;
    if (left <= 0) return onGo();
    const t = window.setTimeout(() => setLeft((x) => x - 1), 1000);
    return () => clearTimeout(t);
  }, [left, cancelled, onGo]);
  return (
    <div className="text-center">
      <p className="text-xs tracking-wider text-white/60 uppercase">Up next · {d.title}</p>
      <p className="mt-1 text-lg font-semibold">
        S{next.season} E{next.episode} · {next.name}
      </p>
      <div className="mt-4 flex justify-center gap-2">
        <button onClick={onGo} className="rounded-full bg-white px-5 py-2 text-sm font-semibold text-black">
          Play now{cancelled ? '' : ` (${left})`}
        </button>
        {!cancelled && (
          <button
            onClick={() => setCancelled(true)}
            className="rounded-full px-5 py-2 text-sm ring-1 ring-white/30"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
