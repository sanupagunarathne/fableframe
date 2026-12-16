/** Deterministic book spines for the library shelves (same picture every visit). */
export interface Spine {
  w: number;
  h: number;
  color: string;
  bands: boolean;
  label: boolean;
}

const COLORS = [
  '#5e1f1a',
  '#2f3b26',
  '#1f2a3a',
  '#7a5630',
  '#8f6f2a',
  '#4a2e1a',
  '#6b3a2a',
  '#3a2a40',
  '#b49a6a',
  '#284038',
];

export function spines(seed: number, count: number): Spine[] {
  let s = seed;
  const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  return Array.from({ length: count }, () => ({
    w: 12 + Math.round(rnd() * 16),
    h: 68 + Math.round(rnd() * 28),
    color: COLORS[Math.floor(rnd() * COLORS.length)]!,
    bands: rnd() > 0.35,
    label: rnd() > 0.55,
  }));
}

export const SHELVES = [spines(7, 34), spines(19, 34), spines(42, 34)];
