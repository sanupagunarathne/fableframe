import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type World = 'cinema' | 'library';
export type MotionPref = 'system' | 'full' | 'off';
export type TransitionKind = 'enter-cinema' | 'enter-library' | 'to-cinema' | 'to-library';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Transition animations: on, off, or follow the system "reduce motion" setting. */
export const useMotionPref = create<{ motion: MotionPref; setMotion: (m: MotionPref) => void }>()(
  persist((set) => ({ motion: 'system', setMotion: (motion) => set({ motion }) }), {
    name: 'fableframe-motion',
  }),
);

export function animationsOn(pref: MotionPref = useMotionPref.getState().motion) {
  if (pref !== 'system') return pref === 'full';
  return !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
}

/**
 * Where you were in each environment, so the switch takes you back there.
 * Kept for the browser session only: a new day starts at each dashboard.
 */
export const useLastPlace = create<{
  path: Partial<Record<World, string>>;
  remember: (world: World, path: string) => void;
}>()(
  persist(
    (set) => ({
      path: {},
      remember: (world, path) =>
        set((s) => (s.path[world] === path ? s : { path: { ...s.path, [world]: path } })),
    }),
    { name: 'fableframe-last-place', storage: createJSONStorage(() => sessionStorage) },
  ),
);

export const worldOf = (pathname: string): World | null =>
  pathname.startsWith('/cinema') ? 'cinema' : pathname.startsWith('/library') ? 'library' : null;

/* ---- scroll positions per page (session only) ---- */
const SCROLL_KEY = 'fableframe-scroll';
function scrollMap(): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}
export function saveScroll(path: string) {
  const m = scrollMap();
  m[path] = Math.round(window.scrollY);
  const keys = Object.keys(m);
  if (keys.length > 60) delete m[keys[0]!];
  sessionStorage.setItem(SCROLL_KEY, JSON.stringify(m));
}
/** Restore a saved scroll position once the page is tall enough (content loads asynchronously). */
export function restoreScroll(path: string) {
  const target = scrollMap()[path] ?? 0;
  const started = performance.now();
  const step = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (max >= target || performance.now() - started > 2500) {
      window.scrollTo({ top: Math.min(target, Math.max(max, 0)), behavior: 'instant' });
      return;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---- the transition currently playing ---- */
export interface ActiveTransition {
  id: number;
  kind: TransitionKind;
  to: string;
  /** Screen rectangle the animation grows from (the surface that was clicked). */
  from?: Rect;
}
let nextId = 1;
export const useTransition = create<{
  active: ActiveTransition | null;
  start: (t: Omit<ActiveTransition, 'id'>) => void;
  clear: (id: number) => void;
}>()((set) => ({
  active: null,
  start: (t) => set({ active: { ...t, id: nextId++ } }),
  clear: (id) => set((s) => (s.active?.id === id ? { active: null } : s)),
}));

export const rectOf = (el: Element | null | undefined): Rect | undefined => {
  if (!el) return undefined;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
