import { Link } from 'react-router-dom';

/**
 * Common entrance (Phase 5 will add the curtain / book-opening transitions).
 * Two storytelling worlds, side by side.
 */
export function Entrance() {
  return (
    <main className="grid h-full grid-cols-1 md:grid-cols-2">
      <Link
        to="/cinema"
        className="group relative flex flex-col justify-end overflow-hidden bg-[#07080c] p-10 text-[#ece7df] focus-visible:outline-none md:p-16"
      >
        <div
          aria-hidden
          className="absolute inset-0 opacity-80 transition duration-700 group-hover:scale-105 group-hover:opacity-100"
          style={{
            background:
              'radial-gradient(ellipse at 50% 10%, rgba(255,240,210,.22), transparent 55%), repeating-linear-gradient(90deg, #3a0c10 0 18px, #520f15 18px 30px, #2a080b 30px 44px)',
            maskImage: 'linear-gradient(to bottom, black 0%, black 55%, transparent 100%)',
          }}
        />
        <div
          aria-hidden
          className="absolute inset-x-0 top-0 h-6 bg-[repeating-linear-gradient(90deg,#111_0_14px,transparent_14px_22px)] opacity-60"
        />
        <div className="relative">
          <p className="mb-3 text-xs tracking-[0.4em] text-[#d94a3a] uppercase">Cinema</p>
          <h2 className="font-display text-5xl md:text-6xl">Movies &amp; Series</h2>
          <p className="mt-3 max-w-sm text-sm text-white/60">
            චිත්‍රපට සහ කතාමාලා — every language, one screen.
          </p>
          <span className="mt-8 inline-block border-b border-white/40 pb-1 text-sm tracking-widest uppercase group-hover:border-white">
            Enter Cinema →
          </span>
        </div>
      </Link>
      <Link
        to="/library"
        className="library-env group relative flex flex-col justify-end overflow-hidden p-10 focus-visible:outline-none md:p-16"
      >
        <div
          aria-hidden
          className="absolute inset-x-0 top-0 h-2/3 opacity-70 transition duration-700 group-hover:opacity-95"
          style={{
            background:
              'radial-gradient(ellipse at 50% 0%, rgba(255,200,120,.5), transparent 60%), repeating-linear-gradient(90deg, #6b4423 0 26px, #8a5a2e 26px 30px, #4e301a 30px 52px, #a1703b 52px 57px, #5b3a21 57px 84px)',
            maskImage: 'linear-gradient(to bottom, black 0%, transparent 100%)',
          }}
        />
        <div className="relative">
          <p className="mb-3 text-xs tracking-[0.4em] text-[#8a5a2e] uppercase">Library · පුස්තකාලය</p>
          <h2 className="font-display text-5xl text-[#2a1a0e] md:text-6xl">සිංහල &amp; English Books</h2>
          <p className="mt-3 max-w-sm text-sm text-[#5b3a21]/80">
            Read like a real book — cream pages, black ink, turning paper.
          </p>
          <span className="mt-8 inline-block border-b border-[#5b3a21]/50 pb-1 text-sm tracking-widest text-[#3a2414] uppercase group-hover:border-[#3a2414]">
            Enter Library →
          </span>
        </div>
      </Link>
      <h1 className="pointer-events-none fixed top-6 left-1/2 -translate-x-1/2 font-display text-lg tracking-[0.5em] text-white mix-blend-difference uppercase">
        Fableframe
      </h1>
    </main>
  );
}
