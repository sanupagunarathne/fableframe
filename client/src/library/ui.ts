import { createContext, useContext } from 'react';
import type { MergedBook } from '@shared/providers.ts';

export type DetailTarget = { kind: 'remote'; book: MergedBook } | { kind: 'local'; bookId: string };

interface LibraryUi {
  openDetail: (t: DetailTarget) => void;
  openImport: () => void;
}

export const LibraryUiContext = createContext<LibraryUi>({ openDetail: () => {}, openImport: () => {} });
export const useLibraryUi = () => useContext(LibraryUiContext);

export const readableLabel = {
  'in-app': 'Read here',
  external: 'On source site',
  none: 'Details only',
} as const;

/** Short display names for sources (attributions can be long). */
export const SOURCE_NAMES: Record<string, string> = {
  'wikibooks-si': 'Sinhala Wikibooks',
  internetarchive: 'Internet Archive',
  openlibrary: 'Open Library',
  googlebooks: 'Google Books',
  gutenberg: 'Project Gutenberg',
};
export const sourceName = (provider: string) => SOURCE_NAMES[provider] ?? provider;

/** Makes percent-encoded links in attribution text readable (e.g. Sinhala page titles). */
export function readableAttribution(s: string): string {
  return s.replace(/https?:\/\/\S+/g, (url) => {
    try {
      return decodeURI(url);
    } catch {
      return url;
    }
  });
}

/** Group names such as "Wikibooks contributors" are not authors you can search for. */
export const isPersonName = (a: string) => !/contributors$/i.test(a);

/** lang="si" for text written in Sinhala script (fonts and line spacing follow it). */
export const textLang = (s?: string) => (s && /[\u0D80-\u0DFF]/.test(s) ? 'si' : undefined);

export const langLabel = (l: string) =>
  l === 'si' ? 'Sinhala' : l === 'en' ? 'English' : l === 'mixed' ? 'Sinhala / English' : 'Unknown';
