import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef } from 'react';
import { db } from '../db/db.ts';
import { formatTime, watchPath } from '../cinema/data.ts';
import { readPath } from '../library/data.ts';
import { useGoTo } from '../world/useGoTo.ts';
import { rectOf, useLastPlace, useMotionPref, type MotionPref, type World } from '../world/world.ts';
import { SHELVES } from './scenery.ts';

/**
 * The common entrance: two storytelling worlds side by side. Each world is one
 * large surface; entering plays a short, skippable transition (curtains for the
 * cinema, an opening book for the library) while the destination loads.
 */
export function Entrance() {
  const motion = useMotionPref((s) => s.motion);
  const last = useLastPlace((s) => s.path);
  const goTo = useGoTo();
  const cinemaRef = useRef<HTMLElement>(null);
  const libraryRef = useRef<HTMLElement>(null);
  const resume = useResume();

  const enter = (world: World, to?: string) =>
    goTo(
      world === 'cinema' ? 'enter-cinema' : 'enter-library',
      to ?? last[world] ?? `/${world}`,
      rectOf(world === 'cinema' ? cinemaRef.current : libraryRef.current),
    );
  const enterRef = useRef(enter);
  useEffect(() => {
    enterRef.current = enter;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement) return;
      if (e.key === 'c' || e.key === 'C') enterRef.current('cinema');
      if (e.key === 'l' || e.key === 'L') enterRef.current('library');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const click = (world: World, to?: string) => (e: React.MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // new tab etc.
    e.preventDefault();
    enter(world, to);
  };

  return (
    <main className={`ff-entrance ${motion === 'off' ? 'ff-still' : motion === 'full' ? 'ff-full' : ''}`}>
      <h1 className="ff-brand">Fableframe</h1>

      {/* ---------- Cinema ---------- */}
      <section ref={cinemaRef} className="ff-world ff-world-cinema">
        <div className="ff-scene" aria-hidden>
          <div className="ff-cin-screen" />
          <div className="ff-cin-curtain ff-velvet left" />
          <div className="ff-cin-curtain ff-velvet right" />
          <div className="ff-cin-valance ff-valance" />
          <div className="ff-cin-stage" />
          <div className="ff-cin-beam ff-ambient" />
          <div className="ff-cin-seats" />
          <div className="ff-filmstrip ff-ambient" />
          <div className="ff-grain ff-ambient" />
        </div>
        <a
          href="/cinema"
          onClick={click('cinema')}
          className="ff-world-link"
          aria-label="Enter Cinema: movies and TV series"
          aria-keyshortcuts="C"
        />
        <div className="ff-world-text text-[#ece7df]">
          <p className="ff-kicker text-[#e5493a]">Cinema · සිනමාව</p>
          <h2 className="ff-title">Movies &amp; TV Series</h2>
          <p className="ff-sub text-white/65">චිත්‍රපට සහ කතාමාලා — every language, on one screen.</p>
          <span className="ff-cta border-white/40 text-white">Enter Cinema</span>
          {resume?.cinema && (
            <a
              href={resume.cinema.to}
              onClick={click('cinema', resume.cinema.to)}
              className="ff-resume ff-resume-dark"
            >
              <span>Continue watching</span> {resume.cinema.label}
            </a>
          )}
        </div>
      </section>

      {/* ---------- Library ---------- */}
      <section ref={libraryRef} className="ff-world ff-world-library">
        <div className="ff-scene" aria-hidden>
          <div className="ff-lib-wall" />
          <div className="ff-shelves">
            {SHELVES.map((row, i) => (
              <div key={i} className="ff-shelf">
                {row.map((b, j) => (
                  <span
                    key={j}
                    className={`ff-spine ${b.bands ? 'bands' : ''} ${b.label ? 'label' : ''}`}
                    style={{ width: b.w, height: `${b.h}%`, backgroundColor: b.color }}
                  />
                ))}
              </div>
            ))}
          </div>
          <div className="ff-lib-lamp ff-ambient" />
          <div className="ff-lib-ledge" />
          <div className="ff-lib-book">
            <div className="ff-lib-pages" />
            <div className="ff-lib-page ff-ambient" />
            <div className="ff-lib-cover ff-leather">
              <span>පොත්</span>
            </div>
          </div>
          <div className="ff-motes ff-ambient">
            {Array.from({ length: 9 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
        </div>
        <a
          href="/library"
          onClick={click('library')}
          className="ff-world-link"
          aria-label="Enter Library: Sinhala and English books"
          aria-keyshortcuts="L"
        />
        <div className="ff-world-text text-[#2a1a0e]">
          <p className="ff-kicker text-[#8a5a2e]">Library · පුස්තකාලය</p>
          <h2 className="ff-title font-display">සිංහල සහ ඉංග්‍රීසි පොත්</h2>
          <p className="ff-sub text-[#5b3a21]">
            Sinhala &amp; English books — cream pages, black ink, turning paper.
          </p>
          <span className="ff-cta border-[#5b3a21]/50 text-[#3a2414]">Enter Library</span>
          {resume?.library && (
            <a
              href={resume.library.to}
              onClick={click('library', resume.library.to)}
              className="ff-resume ff-resume-light"
            >
              <span>Continue reading</span> {resume.library.label}
            </a>
          )}
        </div>
      </section>

      <MotionToggle />
    </main>
  );
}

const MOTION_LABELS: Record<MotionPref, string> = { system: 'Auto', full: 'On', off: 'Off' };

function MotionToggle() {
  const { motion, setMotion } = useMotionPref();
  return (
    <div className="ff-motion" role="group" aria-label="Animations">
      <span>Animations</span>
      {(Object.keys(MOTION_LABELS) as MotionPref[]).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={motion === m}
          onClick={() => setMotion(m)}
          title={m === 'system' ? "Follow the system's reduce-motion setting" : undefined}
        >
          {MOTION_LABELS[m]}
        </button>
      ))}
    </div>
  );
}

/** The most recent unfinished book and video, for the "continue" shortcuts. */
function useResume() {
  return useLiveQuery(async () => {
    const [progress, watch] = await Promise.all([
      db.progress.orderBy('updatedAt').reverse().limit(10).toArray(),
      db.watchProgress.orderBy('updatedAt').reverse().limit(20).toArray(),
    ]);
    const p = progress.find((r) => r.percent < 0.98);
    const book = p && (await db.books.get(p.bookId));
    const w = watch.find((r) => !r.finished && r.position > 30);
    return {
      library:
        book && p
          ? { to: readPath(book.id), label: `${book.title} · ${Math.round(p.percent * 100)}%` }
          : undefined,
      cinema: w
        ? {
            to: watchPath(w.type, w.tmdbId, w.season, w.episode),
            label: `${w.title}${w.season !== undefined ? ` · S${w.season} E${w.episode}` : ''} · ${formatTime(w.position)}`,
          }
        : undefined,
    };
  }, []);
}
