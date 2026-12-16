import { lazy, Suspense, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { SearchField } from '@shared/providers.ts';
import { ModeSwitch } from '../components/ModeSwitch.tsx';
import { BookDetail } from './BookDetail.tsx';
import { LibraryUiContext, type DetailTarget } from './ui.ts';

// PDF.js, JSZip and Tesseract are only loaded when importing or retrieving a book.
const ImportDialog = lazy(() => import('./ImportDialog.tsx').then((m) => ({ default: m.ImportDialog })));

type NavItem = { to: string; en: string; end?: boolean };
const NAV: { heading?: string; items: NavItem[] }[] = [
  {
    items: [
      { to: '/library', en: 'Sinhala Books', end: true },
      { to: '/library/en', en: 'English Books' },
    ],
  },
  {
    heading: 'Discover',
    items: [
      { to: '/library/category/si-novels', en: 'Sinhala Novels' },
      { to: '/library/category/si-short-stories', en: 'Short Stories' },
      { to: '/library/category/si-classical', en: 'Classical Literature' },
      { to: '/library/category/si-translated', en: 'Translated Literature' },
      { to: '/library/authors', en: 'Authors' },
      { to: '/library/wattpad', en: 'Wattpad Stories' },
    ],
  },
  {
    heading: 'My library',
    items: [
      { to: '/library/shelf/reading', en: 'Continue Reading' },
      { to: '/library/shelf/favorite', en: 'Favorites' },
      { to: '/library/shelf/want', en: 'Want to Read' },
      { to: '/library/shelf/finished', en: 'Finished' },
      { to: '/library/shelf/imported', en: 'My Book Collection' },
      { to: '/library/shelf/recent', en: 'Recently Added' },
      { to: '/library/shelf/bookmarks', en: 'Bookmarks' },
      { to: '/library/stats', en: 'Reading Statistics' },
    ],
  },
];

export function LibraryLayout() {
  const [detail, setDetail] = useState<DetailTarget | null>(null);
  const [importing, setImporting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <LibraryUiContext.Provider value={{ openDetail: setDetail, openImport: () => setImporting(true) }}>
      <div className="library-env min-h-full">
        <header className="sticky top-0 z-20 border-b border-[#5b3a21]/15 bg-[#f4ead5]/90 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-2.5 md:px-6">
            <button
              className="grid size-9 place-items-center rounded-full hover:bg-[#5b3a21]/10 lg:hidden"
              aria-label="Library menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              ☰
            </button>
            <NavLink
              to="/library"
              className="font-display text-lg tracking-[0.3em] whitespace-nowrap text-[#3a2414] uppercase"
            >
              Fableframe
            </NavLink>
            <HeaderSearch />
            <NavLink
              to="/library/search"
              aria-label="Search books"
              className="ml-auto grid size-9 place-items-center rounded-full hover:bg-[#5b3a21]/10 md:hidden"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden
              >
                <circle cx="11" cy="11" r="6.5" />
                <path d="m16 16 4.5 4.5" strokeLinecap="round" />
              </svg>
            </NavLink>
            <button
              onClick={() => setImporting(true)}
              className="shrink-0 rounded-full border md:ml-auto border-[#5b3a21]/30 px-3 py-1.5 text-sm whitespace-nowrap hover:bg-[#5b3a21]/10 md:px-4"
            >
              + <span className="hidden sm:inline">Import PDF / EPUB</span>
              <span className="sm:hidden">Import</span>
            </button>
          </div>
        </header>

        <div className="flex">
          <aside
            className={`${menuOpen ? 'fixed inset-y-0 left-0 z-30 block w-72 overflow-auto bg-[#f4ead5] pt-16 shadow-2xl' : 'hidden'} shrink-0 lg:sticky lg:top-[57px] lg:block lg:h-[calc(100vh-57px)] lg:w-64 lg:overflow-auto lg:border-r lg:border-[#5b3a21]/10 lg:bg-transparent lg:pt-0 lg:shadow-none`}
            onClick={(e) => (e.target as HTMLElement).closest('a') && setMenuOpen(false)}
          >
            <nav aria-label="Library sections" className="grid gap-4 px-3 py-4 pb-24">
              {NAV.map((group, i) => (
                <div key={i}>
                  {group.heading && (
                    <div className="mb-1.5 px-3 text-[11px] tracking-wider text-[#5b3a21]/60 uppercase">
                      {group.heading}
                    </div>
                  )}
                  <ul className="grid gap-0.5">
                    {group.items.map((item) => (
                      <li key={item.to}>
                        <NavLink
                          to={item.to}
                          end={item.end}
                          className={({ isActive }) =>
                            `flex items-baseline gap-2 rounded-lg px-3 py-1 text-sm transition ${
                              isActive ? 'bg-[#3a2414] text-amber-50' : 'hover:bg-[#5b3a21]/10'
                            }`
                          }
                        >
                          <span className="truncate">{item.en}</span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
          </aside>
          {menuOpen && (
            <div className="fixed inset-0 z-20 bg-black/30 lg:hidden" onClick={() => setMenuOpen(false)} />
          )}

          <main className="min-w-0 flex-1 px-4 pb-28 md:px-8">
            <Outlet />
          </main>
        </div>

        {detail && <BookDetail target={detail} onClose={() => setDetail(null)} />}
        {importing && (
          <Suspense fallback={null}>
            <ImportDialog onClose={() => setImporting(false)} />
          </Suspense>
        )}
        <ModeSwitch mode="library" />
      </div>
    </LibraryUiContext.Provider>
  );
}

/** Search box in the header; Sinhala is the default language except on English pages. */
function HeaderSearch() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const onSearchPage = location.pathname === '/library/search';
  const defaultLang = location.pathname.startsWith('/library/en') ? 'en' : 'si';
  const [q, setQ] = useState(onSearchPage ? (params.get('q') ?? '') : '');
  return (
    <form
      role="search"
      className="hidden min-w-0 flex-1 md:block md:max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        if (!q.trim()) return;
        const lang = (onSearchPage && params.get('lang')) || defaultLang;
        const by = (onSearchPage && (params.get('by') as SearchField)) || 'any';
        navigate(`/library/search?${new URLSearchParams({ q: q.trim(), lang, by })}`);
      }}
    >
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search books, authors or ISBN"
        aria-label="Search books"
        className="w-full rounded-full border border-[#5b3a21]/20 bg-white/60 px-4 py-1.5 text-sm outline-none focus:border-[#8a5a2e]"
      />
    </form>
  );
}
