import { internetArchiveFilms } from './internetArchive.ts';
import { trailers } from './trailers.ts';
import type { MediaProvider } from './types.ts';

/**
 * Registered media providers. Personal video files are handled in the browser
 * (they never leave the computer), so they are not a backend provider.
 */
export const mediaProviders: MediaProvider[] = [internetArchiveFilms, trailers];
