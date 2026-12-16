import { describe, expect, it } from 'vitest';
import { isFilterOnly, parseBookQuery, parseCinemaQuery } from './intent.ts';

const now = new Date('2026-06-01');

describe('parseCinemaQuery', () => {
  it('turns a plain sentence into filters', () => {
    const i = parseCinemaQuery('sinhala drama movies from the 90s', now);
    expect(i).toMatchObject({ type: 'movie', langs: ['si'], genres: [18], from: 1990, to: 1999, rest: '' });
    expect(isFilterOnly(i)).toBe(true);
  });
  it('uses series genre ids and sorting', () => {
    const i = parseCinemaQuery('top rated korean thriller series', now);
    expect(i.type).toBe('tv');
    expect(i.langs).toEqual(['ko']);
    expect(i.sort).toBe('rating');
    // Series have no "Thriller" genre on TMDB: the name is kept, no id is invented.
    expect(i.genres).toEqual([]);
    expect(i.genreNames).toEqual(['Thriller']);
  });
  it('handles years, ranges and native language names', () => {
    expect(parseCinemaQuery('සිංහල films after 2015', now)).toMatchObject({ langs: ['si'], from: 2016 });
    expect(parseCinemaQuery('tamil comedy between 2000 and 2010', now)).toMatchObject({
      langs: ['ta'],
      genres: [35],
      from: 2000,
      to: 2010,
    });
    expect(parseCinemaQuery('new bollywood romance', now)).toMatchObject({
      langs: ['hi'],
      genres: [10749],
      sort: 'newest',
      from: 2025,
    });
  });
  it('keeps titles as search words', () => {
    const i = parseCinemaQuery('Madol Doova', now);
    expect(i.rest).toBe('madol doova');
    expect(isFilterOnly(i)).toBe(false);
    expect(parseCinemaQuery('The Lord of the Rings', now).rest).toBe('lord rings');
  });
});

describe('parseBookQuery', () => {
  it('recognises authors and subjects', () => {
    expect(parseBookQuery('novels by Martin Wickramasinghe')).toEqual({
      q: 'Martin Wickramasinghe',
      by: 'author',
    });
    expect(parseBookQuery('by Jane Austen')).toEqual({ q: 'Jane Austen', by: 'author' });
    expect(parseBookQuery('books about Buddhism')).toEqual({ q: 'Buddhism', by: 'subject' });
    expect(parseBookQuery('Madol Doova')).toEqual({ q: 'Madol Doova' });
  });
});
