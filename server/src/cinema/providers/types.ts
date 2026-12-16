import type { ExternalMatch, StreamQuery, StreamSource } from '../../../../shared/cinema.ts';

/**
 * Every media source implements this interface (similar in spirit to the
 * Stremio add-on "stream" concept). A provider must only return streams it has
 * verified as playable and permitted; anything else goes in `external`.
 * Adding a source = one file like this, registered in providers/index.ts.
 */
export interface MediaProvider {
  id: string;
  name: string;
  /** Shown in the UI. */
  description: string;
  find(q: StreamQuery): Promise<{ streams: StreamSource[]; external: ExternalMatch[] }>;
}
