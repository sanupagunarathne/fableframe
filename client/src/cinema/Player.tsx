import { useCallback, useEffect, useRef, useState } from 'react';
import { formatTime } from './data.ts';

export interface PlayerSource {
  url: string;
  mime?: string;
  /** e.g. "480p"; used for the quality menu when several variants exist. */
  quality?: string;
  label: string;
}

export interface PlayerTrack {
  url: string;
  label: string;
  language?: string;
}

interface Props {
  title: string;
  sources: PlayerSource[];
  tracks: PlayerTrack[];
  startAt?: number;
  onProgress: (position: number, duration: number) => void;
  /** Called with seconds of actual playback (for watching statistics). */
  onWatchTime?: (seconds: number) => void;
  onEnded?: () => void;
  /** Rendered over the video when playback ends (e.g. next episode). */
  endOverlay?: React.ReactNode;
  theater: boolean;
  onTheater: () => void;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

const MEDIA_ERRORS: Record<number, string> = {
  1: 'Playback was stopped.',
  2: 'A network error stopped the video. Check the connection and try again.',
  3: 'The video could not be decoded. The file may be damaged.',
  4: 'This video format cannot be played by the browser (for example some MKV/AVI/HEVC files). Try an MP4 (H.264) or WebM version.',
};

/**
 * HTML5 video player with custom controls. Shows only what the source supports:
 * the subtitle menu needs tracks, the quality menu needs several variants, and
 * the audio menu needs browser support for several audio tracks.
 */
export function Player({
  title,
  sources,
  tracks,
  startAt,
  onProgress,
  onWatchTime,
  onEnded,
  endOverlay,
  theater,
  onTheater,
}: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [waiting, setWaiting] = useState(true);
  const [volume, setVolume] = useState(() => Number(localStorage.getItem('ff.volume') ?? 1));
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [track, setTrack] = useState(-1);
  const [audioTracks, setAudioTracks] = useState<{ label: string; enabled: boolean }[]>([]);
  const [menu, setMenu] = useState<null | 'speed' | 'subs' | 'quality' | 'audio'>(null);
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const [idle, setIdle] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const resumeAt = useRef(startAt ?? 0);
  const lastSaved = useRef(0);
  const source = sources[sourceIndex] ?? sources[0];

  const v = () => video.current!;
  const toggle = useCallback(() => {
    const el = video.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => {});
    else el.pause();
  }, []);
  const seek = useCallback((t: number) => {
    const el = video.current;
    if (el && Number.isFinite(el.duration)) el.currentTime = Math.max(0, Math.min(el.duration - 0.5, t));
  }, []);
  const save = useCallback(
    (force = false) => {
      const el = video.current;
      if (!el || !Number.isFinite(el.duration) || el.duration <= 0) return;
      const now = Date.now();
      if (!force && now - lastSaved.current < 5000) return;
      lastSaved.current = now;
      onProgress(el.currentTime, el.duration);
    },
    [onProgress],
  );

  // Count real watching time: every 15 s while the video plays in a visible tab.
  const watchTime = useRef(onWatchTime);
  useEffect(() => {
    watchTime.current = onWatchTime;
  }, [onWatchTime]);
  useEffect(() => {
    const id = setInterval(() => {
      const el = video.current;
      if (el && !el.paused && !el.ended && document.visibilityState === 'visible') watchTime.current?.(15);
    }, 15000);
    return () => clearInterval(id);
  }, []);

  // Save on unmount and when the tab is hidden or closed.
  useEffect(() => {
    const onHide = () => save(true);
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      save(true);
    };
  }, [save]);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    el.volume = volume;
    el.muted = muted;
    localStorage.setItem('ff.volume', String(volume));
  }, [volume, muted]);

  useEffect(() => {
    const el = video.current;
    if (el) el.playbackRate = speed;
  }, [speed]);

  // Show the chosen subtitle track only.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    for (let i = 0; i < el.textTracks.length; i++)
      el.textTracks[i]!.mode = i === track ? 'showing' : 'hidden';
  }, [track, tracks]);

  // Hide controls after 3 s without mouse movement while playing.
  useEffect(() => {
    if (!playing) return;
    let t = window.setTimeout(() => setIdle(true), 3000);
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), 3000);
    };
    const node = wrap.current;
    node?.addEventListener('mousemove', wake);
    node?.addEventListener('touchstart', wake);
    return () => {
      clearTimeout(t);
      node?.removeEventListener('mousemove', wake);
      node?.removeEventListener('touchstart', wake);
    };
  }, [playing]);

  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === wrap.current);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenEnabled) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrap.current?.requestFullscreen().catch(() => {});
  }, []);

  // Keyboard shortcuts (YouTube-like).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey)
        return;
      const el = video.current;
      if (!el) return;
      const k = e.key;
      if (k === ' ' || k === 'k') toggle();
      else if (k === 'ArrowRight') seek(el.currentTime + 5);
      else if (k === 'ArrowLeft') seek(el.currentTime - 5);
      else if (k === 'l') seek(el.currentTime + 10);
      else if (k === 'j') seek(el.currentTime - 10);
      else if (k === 'ArrowUp') setVolume((x) => Math.min(1, +(x + 0.1).toFixed(2)));
      else if (k === 'ArrowDown') setVolume((x) => Math.max(0, +(x - 0.1).toFixed(2)));
      else if (k === 'm') setMuted((m) => !m);
      else if (k === 'f') toggleFullscreen();
      else if (k === 't') onTheater();
      else if (k === 'c' && tracks.length) setTrack((t) => (t >= 0 ? -1 : 0));
      else if (k === '>' || k === '.')
        setSpeed((s) => SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(s) + 1)]!);
      else if (k === '<' || k === ',') setSpeed((s) => SPEEDS[Math.max(0, SPEEDS.indexOf(s) - 1)]!);
      else if (/^[0-9]$/.test(k) && Number.isFinite(el.duration)) seek((el.duration * Number(k)) / 10);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, seek, toggleFullscreen, onTheater, tracks.length]);

  const switchSource = (i: number) => {
    resumeAt.current = video.current?.currentTime ?? 0;
    setSourceIndex(i);
    setError(null);
    setWaiting(true);
    setMenu(null);
  };

  const showControls = !idle || !playing || menu !== null;
  const pct = (x: number) => (duration ? (x / duration) * 100 : 0);

  return (
    <div
      ref={wrap}
      className={`group/player relative bg-black select-none ${theater || fullscreen ? 'h-full w-full' : 'aspect-video w-full'} ${
        showControls ? '' : 'cursor-none'
      }`}
    >
      <video
        ref={video}
        key={source?.url}
        className="size-full"
        autoPlay
        playsInline
        preload="metadata"
        onClick={toggle}
        onDoubleClick={toggleFullscreen}
        onLoadedMetadata={() => {
          const el = v();
          setDuration(el.duration);
          el.playbackRate = speed;
          if (resumeAt.current > 5 && resumeAt.current < el.duration - 10) el.currentTime = resumeAt.current;
          const at = (
            el as HTMLVideoElement & {
              audioTracks?: ArrayLike<{ label: string; language: string; enabled: boolean }>;
            }
          ).audioTracks;
          if (at && at.length > 1)
            setAudioTracks(
              Array.from(at, (t, i) => ({
                label: t.label || t.language || `Track ${i + 1}`,
                enabled: t.enabled,
              })),
            );
        }}
        onTimeUpdate={() => {
          setTime(v().currentTime);
          save();
        }}
        onProgress={() => {
          const el = v();
          if (el.buffered.length) setBuffered(el.buffered.end(el.buffered.length - 1));
        }}
        onPlay={() => {
          setPlaying(true);
          setEnded(false);
        }}
        onPause={() => {
          setPlaying(false);
          save(true);
        }}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onEnded={() => {
          setEnded(true);
          setPlaying(false);
          save(true);
          onEnded?.();
        }}
        onError={() => {
          const code = v().error?.code ?? 0;
          setWaiting(false);
          setError(
            sources.length > sourceIndex + 1
              ? `${MEDIA_ERRORS[code] ?? 'The video could not be played.'} Trying another version…`
              : (MEDIA_ERRORS[code] ?? 'The video could not be played.'),
          );
          if (sources.length > sourceIndex + 1) window.setTimeout(() => switchSource(sourceIndex + 1), 1500);
        }}
      >
        {source && <source src={source.url} type={source.mime} />}
        {tracks.map((t, i) => (
          <track
            key={t.url}
            kind="subtitles"
            src={t.url}
            label={t.label}
            srcLang={t.language}
            default={i === track}
          />
        ))}
      </video>

      {waiting && !error && (
        <div
          className="pointer-events-none absolute inset-0 grid place-items-center"
          role="status"
          aria-label="Buffering"
        >
          <div className="size-14 animate-spin rounded-full border-4 border-white/20 border-t-white" />
        </div>
      )}
      {error && (
        <div className="absolute inset-0 grid place-items-center bg-black/70 p-6 text-center" role="alert">
          <p className="max-w-md text-sm">{error}</p>
        </div>
      )}
      {ended && endOverlay && (
        <div className="absolute inset-0 grid place-items-center bg-black/70">{endOverlay}</div>
      )}

      {/* Controls */}
      <div
        className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pt-10 pb-3 transition-opacity ${
          showControls ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div
          className="relative h-4 cursor-pointer"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            seek(((e.clientX - r.left) / r.width) * duration);
          }}
        >
          <div className="absolute inset-x-0 top-1.5 h-1 rounded bg-white/20" />
          <div className="absolute top-1.5 h-1 rounded bg-white/35" style={{ width: `${pct(buffered)}%` }} />
          <div className="absolute top-1.5 h-1 rounded bg-[#e5493a]" style={{ width: `${pct(time)}%` }} />
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={1}
            value={time}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="Seek"
            aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
            className="absolute inset-0 w-full cursor-pointer opacity-0"
          />
        </div>
        <div className="mt-1 flex items-center gap-2 text-sm">
          <CtlButton label={playing ? 'Pause (k)' : 'Play (k)'} onClick={toggle}>
            {playing ? '❚❚' : '▶'}
          </CtlButton>
          <CtlButton label="Back 10 seconds (j)" onClick={() => seek(time - 10)}>
            ↺10
          </CtlButton>
          <CtlButton label="Forward 10 seconds (l)" onClick={() => seek(time + 10)}>
            10↻
          </CtlButton>
          <CtlButton label={muted ? 'Unmute (m)' : 'Mute (m)'} onClick={() => setMuted((m) => !m)}>
            {muted || volume === 0 ? '🔇' : '🔊'}
          </CtlButton>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => {
              setVolume(Number(e.target.value));
              setMuted(false);
            }}
            aria-label="Volume"
            className="w-20 accent-white"
          />
          <span className="ml-1 text-xs text-white/80 tabular-nums">
            {formatTime(time)} / {formatTime(duration)}
          </span>
          <span className="ml-2 hidden truncate text-xs text-white/60 md:inline">{title}</span>

          <div className="ml-auto flex items-center gap-1">
            {tracks.length > 0 && (
              <Menu
                label="Subtitles (c)"
                text="CC"
                active={track >= 0}
                open={menu === 'subs'}
                onOpen={() => setMenu(menu === 'subs' ? null : 'subs')}
                items={[{ label: 'Off', on: track < 0, pick: () => setTrack(-1) }].concat(
                  tracks.map((t, i) => ({ label: t.label, on: track === i, pick: () => setTrack(i) })),
                )}
                close={() => setMenu(null)}
              />
            )}
            {audioTracks.length > 1 && (
              <Menu
                label="Audio track"
                text="Audio"
                open={menu === 'audio'}
                onOpen={() => setMenu(menu === 'audio' ? null : 'audio')}
                items={audioTracks.map((t, i) => ({
                  label: t.label,
                  on: t.enabled,
                  pick: () => {
                    const at = (v() as HTMLVideoElement & { audioTracks?: ArrayLike<{ enabled: boolean }> })
                      .audioTracks!;
                    for (let j = 0; j < at.length; j++) at[j]!.enabled = j === i;
                    setAudioTracks((list) => list.map((x, j) => ({ ...x, enabled: j === i })));
                  },
                }))}
                close={() => setMenu(null)}
              />
            )}
            <Menu
              label="Playback speed"
              text={`${speed}×`}
              open={menu === 'speed'}
              onOpen={() => setMenu(menu === 'speed' ? null : 'speed')}
              items={SPEEDS.map((s) => ({ label: `${s}×`, on: s === speed, pick: () => setSpeed(s) }))}
              close={() => setMenu(null)}
            />
            {sources.length > 1 && (
              <Menu
                label="Quality"
                text={source?.quality ?? 'Quality'}
                open={menu === 'quality'}
                onOpen={() => setMenu(menu === 'quality' ? null : 'quality')}
                items={sources.map((s, i) => ({
                  label: [s.quality, s.label].filter(Boolean).join(' · '),
                  on: i === sourceIndex,
                  pick: () => switchSource(i),
                }))}
                close={() => setMenu(null)}
              />
            )}
            {!fullscreen && (
              <CtlButton label="Theater mode (t)" onClick={onTheater}>
                {theater ? '▭' : '▬'}
              </CtlButton>
            )}
            {document.fullscreenEnabled && (
              <CtlButton label="Full screen (f)" onClick={toggleFullscreen}>
                {fullscreen ? '⤡' : '⤢'}
              </CtlButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function CtlButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className="grid h-9 min-w-9 place-items-center rounded-md px-1.5 hover:bg-white/15"
    >
      {children}
    </button>
  );
}

function Menu({
  label,
  text,
  open,
  onOpen,
  items,
  close,
  active,
}: {
  label: string;
  text: string;
  open: boolean;
  onOpen: () => void;
  items: { label: string; on: boolean; pick: () => void }[];
  close: () => void;
  active?: boolean;
}) {
  return (
    <div className="relative">
      <button
        onClick={onOpen}
        title={label}
        aria-label={label}
        aria-expanded={open}
        className={`h-9 rounded-md px-2 text-xs font-semibold hover:bg-white/15 ${active ? 'text-[#e5493a]' : ''}`}
      >
        {text}
      </button>
      {open && (
        <ul
          role="menu"
          className="absolute right-0 bottom-11 max-h-72 min-w-44 overflow-auto rounded-lg bg-black/95 py-1 text-sm ring-1 ring-white/15"
        >
          {items.map((it) => (
            <li key={it.label}>
              <button
                role="menuitemradio"
                aria-checked={it.on}
                onClick={() => {
                  it.pick();
                  close();
                }}
                className="flex w-full gap-2 px-3 py-1.5 text-left hover:bg-white/10"
              >
                <span className="w-3">{it.on ? '✓' : ''}</span>
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
