import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Server tests never use the real .env token or the real cache: environment
// variables win over .env, and each test file gets an empty cache folder.
process.env.TMDB_READ_TOKEN = 'test-token';
process.env.GOOGLE_BOOKS_API_KEY = '';
process.env.FABLEFRAME_CACHE_DIR = mkdtempSync(join(tmpdir(), 'fableframe-test-'));
