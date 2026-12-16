import { describe, expect, it } from 'vitest';
import type { ActivityRow } from '../db/db.ts';
import { formatDuration, lastDays, streak, totals } from './stats.ts';

const row = (day: string, seconds: number, key = 'a'): ActivityRow => ({
  day,
  kind: 'read',
  key,
  seconds,
  title: key,
});
const now = new Date(2026, 11, 16, 12);

describe('stats', () => {
  it('formats durations', () => {
    expect(formatDuration(40)).toBe('1 min');
    expect(formatDuration(45 * 60)).toBe('45 min');
    expect(formatDuration(3 * 3600 + 20 * 60)).toBe('3 h 20 min');
    expect(formatDuration(7200)).toBe('2 h');
  });
  it('fills missing days with zero', () => {
    const d = lastDays([row('2026-12-16', 60), row('2026-12-14', 30), row('2026-12-14', 30, 'b')], 3, now);
    expect(d).toEqual([
      { day: '2026-12-14', seconds: 60 },
      { day: '2026-12-15', seconds: 0 },
      { day: '2026-12-16', seconds: 60 },
    ]);
  });
  it('counts streaks ending today or yesterday', () => {
    expect(streak([row('2026-12-16', 120), row('2026-12-15', 120), row('2026-12-13', 120)], now)).toBe(2);
    expect(streak([row('2026-12-15', 120), row('2026-12-14', 120)], now)).toBe(2);
    expect(streak([row('2026-12-16', 20)], now)).toBe(0);
  });
  it('totals by key', () => {
    expect(
      totals([row('d1', 10, 'x'), row('d2', 5, 'y'), row('d3', 10, 'y')], (r) => r.key).map((t) => [
        t.key,
        t.seconds,
      ]),
    ).toEqual([
      ['y', 15],
      ['x', 10],
    ]);
  });
});
