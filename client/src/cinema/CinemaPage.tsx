import { useEffect, useState } from 'react';
import { ModeSwitch } from '../components/ModeSwitch.tsx';

/** Placeholder until Phase 4 (TMDB catalog + media provider engine). */
export function CinemaPage() {
  const [tmdb, setTmdb] = useState<boolean | null>(null);
  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((h) => setTmdb(Boolean(h.tmdbConfigured)))
      .catch(() => setTmdb(null));
  }, []);
  return (
    <main className="cinema-env min-h-full px-8 py-16">
      <div className="mx-auto max-w-2xl">
        <p className="text-xs tracking-[0.4em] text-[#d94a3a] uppercase">Cinema</p>
        <h1 className="mt-2 font-display text-5xl">Coming in Phase 4</h1>
        <p className="mt-6 text-white/70">
          The library and reader are being built first, as agreed. The cinema will use TMDB for the movie and
          TV catalog and a separate media provider engine for playback from authorized sources only.
        </p>
        <p className="mt-4 text-sm text-white/50">
          TMDB read token:{' '}
          {tmdb === null
            ? 'backend not reachable'
            : tmdb
              ? 'configured'
              : 'not configured (set TMDB_READ_TOKEN in .env)'}
        </p>
      </div>
      <ModeSwitch mode="cinema" />
    </main>
  );
}
