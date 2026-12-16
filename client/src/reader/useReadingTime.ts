import { useEffect } from 'react';
import { logActivity } from '../db/db.ts';

const TICK = 20;
/** Reading pauses after this long without turning a page or touching the reader. */
const IDLE_MS = 3 * 60_000;

/**
 * Counts reading time for statistics: 20-second ticks while the tab is
 * visible and you have interacted recently. A book left open does not count.
 */
export function useReadingTime(book: { id: string; title: string; language: string } | undefined) {
  const id = book?.id;
  const title = book?.title;
  const language = book?.language;
  useEffect(() => {
    if (!id || !title) return;
    let last = Date.now();
    const touch = () => {
      last = Date.now();
    };
    const events = ['keydown', 'pointerdown', 'wheel', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - last < IDLE_MS)
        void logActivity('read', id, TICK, { title, language });
    }, TICK * 1000);
    return () => {
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, touch));
    };
  }, [id, title, language]);
}
