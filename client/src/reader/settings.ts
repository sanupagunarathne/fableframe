import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** Reader preferences: small, so they live in localStorage. */
export type ReaderTheme = 'vintage' | 'modern' | 'night';
export type ReaderEnvironment = 'desk' | 'library' | 'midnight' | 'plain';
export type ReaderFont = 'garamond' | 'georgia' | 'noto';
export type Margins = 'narrow' | 'normal' | 'wide';

export interface ReaderSettings {
  theme: ReaderTheme;
  environment: ReaderEnvironment;
  font: ReaderFont;
  fontSize: number;
  lineHeight: number;
  margins: Margins;
  /** Justified (book-like) or left-aligned text. Line breaks are the same either way. */
  justify: boolean;
  pageSound: boolean;
  /** 'system' follows the OS "reduce motion" setting. */
  motion: 'system' | 'full' | 'reduced';
  set: (patch: Partial<Omit<ReaderSettings, 'set'>>) => void;
}

export const useReaderSettings = create<ReaderSettings>()(
  persist(
    (set) => ({
      theme: 'vintage',
      environment: 'desk',
      font: 'garamond',
      fontSize: 19,
      lineHeight: 1.7,
      margins: 'normal',
      justify: true,
      pageSound: false,
      motion: 'system',
      set: (patch) => set(patch),
    }),
    { name: 'fableframe.reader' },
  ),
);

export function prefersReducedMotion(motion: ReaderSettings['motion']): boolean {
  if (motion !== 'system') return motion === 'reduced';
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export const FONT_STACKS: Record<ReaderFont, string> = {
  // Latin glyphs come from the first font; Sinhala falls through to Noto Serif Sinhala.
  garamond: '"EB Garamond", "Noto Serif Sinhala", Georgia, serif',
  georgia: 'Georgia, "Noto Serif Sinhala", "Times New Roman", serif',
  noto: '"Noto Serif Sinhala", Georgia, serif',
};

export const MARGIN_SIZES: Record<Margins, number> = { narrow: 0.075, normal: 0.11, wide: 0.15 };
