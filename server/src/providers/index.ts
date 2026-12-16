import { gutenberg } from './gutenberg.ts';
import { wikibooks } from './wikibooks.ts';
import { openLibrary } from './openLibrary.ts';
import { internetArchive } from './internetArchive.ts';
import { googleBooks } from './googleBooks.ts';
import type { BookProvider } from './types.ts';

/** Registered book providers, Sinhala sources first. */
export const bookProviders: BookProvider[] = [
  wikibooks,
  internetArchive,
  openLibrary,
  googleBooks,
  gutenberg,
];

export function getBookProvider(id: string): BookProvider | undefined {
  return bookProviders.find((p) => p.id === id);
}
