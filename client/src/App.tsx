import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Entrance } from './entrance/Entrance.tsx';
import { TransitionLayer } from './world/TransitionLayer.tsx';
import { BrowseView } from './cinema/BrowseView.tsx';
import { CinemaHome } from './cinema/CinemaHome.tsx';
import { CinemaLayout } from './cinema/CinemaLayout.tsx';
import { CinemaStatsView } from './cinema/StatsView.tsx';
import { LibraryStatsView } from './library/StatsView.tsx';
import { ForYouView } from './cinema/ForYouView.tsx';
import { CinemaListView } from './cinema/ListView.tsx';
import { CinemaSearch } from './cinema/SearchView.tsx';
import { TitleView } from './cinema/TitleView.tsx';
import { WatchView } from './cinema/WatchView.tsx';
import { AuthorsView } from './library/AuthorsView.tsx';
import { Home } from './library/Home.tsx';
import { LibraryLayout } from './library/LibraryLayout.tsx';
import { SearchView } from './library/SearchView.tsx';
import { ShelfView } from './library/ShelfView.tsx';
import { WattpadView } from './library/WattpadView.tsx';

// The reader pulls in PDF.js and the page-flip engine: load it only when a book is opened.
const ReaderPage = lazy(() => import('./reader/ReaderPage.tsx').then((m) => ({ default: m.ReaderPage })));

export function App() {
  return (
    <>
      <TransitionLayer />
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
    </>
  );
}
