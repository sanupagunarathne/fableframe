import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Entrance } from './entrance/Entrance.tsx';
import { LibraryPage } from './library/LibraryPage.tsx';
import { CinemaPage } from './cinema/CinemaPage.tsx';

// The reader pulls in PDF.js and the page-flip engine: load it only when a book is opened.
const ReaderPage = lazy(() => import('./reader/ReaderPage.tsx').then((m) => ({ default: m.ReaderPage })));

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Entrance />} />
      <Route path="/library" element={<LibraryPage />} />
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
