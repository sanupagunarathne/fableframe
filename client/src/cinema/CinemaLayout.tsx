import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ModeSwitch } from '../components/ModeSwitch.tsx';

const NAV = [
  { to: '/cinema', label: 'Home', end: true },
  { to: '/cinema/movies', label: 'Movies' },
  { to: '/cinema/tv', label: 'Series' },
  { to: '/cinema/for-you', label: 'For You' },
  { to: '/cinema/list/watchlist', label: 'My List' },
  { to: '/cinema/list/history', label: 'History' },
  { to: '/cinema/stats', label: 'Stats' },
];

export function CinemaLayout() {
  const location = useLocation();
  const playing = location.pathname.startsWith('/cinema/watch/');
  return (
    <div className="cinema-env min-h-full">
      {!playing && (
        <header className="sticky top-0 z-30 bg-gradient-to-b from-black/90 to-black/40 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-10 lg:flex-nowrap">
            <NavLink
              to="/cinema"
              className="text-sm font-bold tracking-[0.35em] whitespace-nowrap text-[#e5493a] uppercase"
            >
              Fableframe
            </NavLink>
            <nav
              aria-label="Cinema sections"
              className="order-last -mx-1 flex w-full gap-1 overflow-x-auto [scrollbar-width:none] lg:order-none lg:mx-0 lg:w-auto"
            >
              {NAV.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) =>
                    `rounded-full px-3 py-1.5 text-sm whitespace-nowrap transition ${isActive ? 'bg-white text-black' : 'text-white/75 hover:text-white'}`
                  }
                >
                  {n.label}
                </NavLink>
              ))}
            </nav>
            <HeaderSearch key={location.pathname === '/cinema/search' ? 'search' : 'other'} />
          </div>
        </header>
      )}
      <main className={playing ? '' : 'pb-28'}>
        <Outlet />
      </main>
      {!playing && (
        <footer className="px-4 pb-24 text-xs text-white/40 md:px-10">
          Movie and series information from{' '}
          <a
            href="https://www.themoviedb.org/"
            target="_blank"
            rel="noreferrer noopener"
            className="underline"
          >
            TMDB
          </a>
          . This product uses the TMDB API but is not endorsed or certified by TMDB.
        </footer>
      )}
      {!playing && <ModeSwitch mode="cinema" />}
    </div>
  );
}

function HeaderSearch() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  return (
    <form
      role="search"
      className="ml-auto min-w-0"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim()) navigate(`/cinema/search?${new URLSearchParams({ q: q.trim() })}`);
      }}
    >
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search, or try “sinhala dramas from the 90s”"
        aria-label="Search movies and series"
        className="w-36 rounded-full bg-white/10 px-4 py-1.5 text-sm ring-1 ring-white/15 outline-none placeholder:text-white/40 focus:w-56 focus:ring-white/40 sm:w-56 sm:focus:w-72"
      />
    </form>
  );
}
