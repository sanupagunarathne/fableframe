import { lazy, Suspense } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Entrance } from './entrance/Entrance.tsx';
import { TransitionLayer } from './world/TransitionLayer.tsx';

// Each world is loaded when first visited, so opening the cinema does not
// download the library (and the reader, with PDF.js, only loads with a book).
const BrowseView = lazy(() => import('./cinema/BrowseView.tsx').then((m) => ({ default: m.BrowseView })));
const CinemaHome = lazy(() => import('./cinema/CinemaHome.tsx').then((m) => ({ default: m.CinemaHome })));
const CinemaLayout = lazy(() =>
  import('./cinema/CinemaLayout.tsx').then((m) => ({ default: m.CinemaLayout })),
);
const CinemaStatsView = lazy(() =>
  import('./cinema/StatsView.tsx').then((m) => ({ default: m.CinemaStatsView })),
);
const LibraryStatsView = lazy(() =>
  import('./library/StatsView.tsx').then((m) => ({ default: m.LibraryStatsView })),
);
const ForYouView = lazy(() => import('./cinema/ForYouView.tsx').then((m) => ({ default: m.ForYouView })));
const CinemaListView = lazy(() =>
  import('./cinema/ListView.tsx').then((m) => ({ default: m.CinemaListView })),
);
const CinemaSearch = lazy(() => import('./cinema/SearchView.tsx').then((m) => ({ default: m.CinemaSearch })));
const TitleView = lazy(() => import('./cinema/TitleView.tsx').then((m) => ({ default: m.TitleView })));
const WatchView = lazy(() => import('./cinema/WatchView.tsx').then((m) => ({ default: m.WatchView })));
const AuthorsView = lazy(() => import('./library/AuthorsView.tsx').then((m) => ({ default: m.AuthorsView })));
const Home = lazy(() => import('./library/Home.tsx').then((m) => ({ default: m.Home })));
const LibraryLayout = lazy(() =>
  import('./library/LibraryLayout.tsx').then((m) => ({ default: m.LibraryLayout })),
);
const SearchView = lazy(() => import('./library/SearchView.tsx').then((m) => ({ default: m.SearchView })));
const ShelfView = lazy(() => import('./library/ShelfView.tsx').then((m) => ({ default: m.ShelfView })));
const WattpadView = lazy(() => import('./library/WattpadView.tsx').then((m) => ({ default: m.WattpadView })));

// The reader pulls in PDF.js and the page-flip engine: load it only when a book is opened.
const ReaderPage = lazy(() => import('./reader/ReaderPage.tsx').then((m) => ({ default: m.ReaderPage })));

export function App() {
  const location = useLocation();
  return (
    <>
      <TransitionLayer />
      <ErrorBoundary resetKey={location.pathname}>
        <Suspense fallback={<div className="h-full" aria-busy="true" />}>
          <Routes>
            <Route path="/" element={<Entrance />} />
            <Route path="/library" element={<LibraryLayout />}>
              <Route index element={<Home lang="si" />} />
              <Route path="en" element={<Home lang="en" />} />
              <Route path="search" element={<SearchView />} />
              <Route path="category/:id" element={<SearchView />} />
              <Route path="authors" element={<AuthorsView />} />
              <Route path="shelf/:list" element={<ShelfView />} />
              <Route path="wattpad" element={<WattpadView />} />
              <Route path="stats" element={<LibraryStatsView />} />
            </Route>
            <Route
              path="/library/read/:bookId"
              element={
                <Suspense
                  fallback={
                    <div className="library-env grid h-full place-items-center font-display text-lg">
                      Opening the book…
                    </div>
                  }
                >
                  <ReaderPage />
                </Suspense>
              }
            />
            <Route path="/cinema" element={<CinemaLayout />}>
              <Route index element={<CinemaHome />} />
              <Route path="movies" element={<BrowseView type="movie" key="movie" />} />
              <Route path="tv" element={<BrowseView type="tv" key="tv" />} />
              <Route path="search" element={<CinemaSearch />} />
              <Route path="movie/:id" element={<TitleView type="movie" key="movie" />} />
              <Route path="tv/:id" element={<TitleView type="tv" key="tv" />} />
              <Route path="watch/:type/:id" element={<WatchView />} />
              <Route path="list/:list" element={<CinemaListView />} />
              <Route path="for-you" element={<ForYouView />} />
              <Route path="stats" element={<CinemaStatsView />} />
            </Route>
            <Route path="*" element={<Entrance />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </>
  );
}
