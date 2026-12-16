import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Entrance } from './entrance/Entrance.tsx';
import { CinemaPage } from './cinema/CinemaPage.tsx';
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
      <Route path="/cinema" element={<CinemaPage />} />
      <Route path="*" element={<Entrance />} />
    </Routes>
  );
}
