// TEST FIXTURE: runs the stand-in TMDB API used by the end-to-end tests. Never shipped.
import { startFakeTmdb } from '../../server/src/testing/helpers.ts';

const t = await startFakeTmdb(Number(process.env.PORT ?? 5199));
console.log(`Fake TMDB on ${t.url}`);
