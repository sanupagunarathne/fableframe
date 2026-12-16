import { useState } from 'react';
import { formatDuration } from './stats.ts';

export interface ChartTheme {
  bar: string;
  text: string;
  muted: string;
  grid: string;
  tooltipBg: string;
}

const W = 720;
const H = 200;
const PAD = { top: 12, right: 8, bottom: 26, left: 44 };

/** Nice axis steps in minutes. */
function ticks(maxMin: number) {
  const steps = [5, 10, 15, 30, 60, 120, 180, 240, 360];
  const step = steps.find((s) => maxMin / s <= 4) ?? 600;
  const top = Math.max(step, Math.ceil(maxMin / step) * step);
  return { top, values: Array.from({ length: top / step + 1 }, (_, i) => i * step) };
}
const tickLabel = (m: number) => (m === 0 ? '0' : m < 60 ? `${m}m` : `${m / 60}h`);
const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(iso + 'T00:00:00').toLocaleDateString(undefined, opts);

/**
 * Time per day as columns (one series: the title says what it is). Hover or
 * focus a day for its value; the same numbers are in the table below.
 */
export function ActivityChart({
  days,
  theme,
  label,
}: {
  days: { day: string; seconds: number }[];
  theme: ChartTheme;
  label: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const maxMin = Math.max(...days.map((d) => d.seconds / 60), 1);
  const { top, values } = ticks(maxMin);
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / days.length;
  const barW = Math.min(24, slot - 2);
  const y = (min: number) => PAD.top + plotH - (min / top) * plotH;
  const h = hover !== null ? days[hover] : undefined;

  return (
    <figure className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label}>
        {values.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke={theme.grid} strokeWidth={1} />
            <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill={theme.muted}>
              {tickLabel(v)}
            </text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = PAD.left + i * slot + (slot - barW) / 2;
          const min = d.seconds / 60;
          const bh = (min / top) * plotH;
          const r = Math.min(4, bh);
          const y0 = PAD.top + plotH;
          return (
            <g
              key={d.day}
              tabIndex={0}
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${dayLabel(d.day, { weekday: 'short', day: 'numeric', month: 'short' })}: ${formatDuration(d.seconds)}`}
              className="outline-none"
            >
              {/* Hit target: the whole day column, larger than the bar. */}
              <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={plotH} fill="transparent" />
              {hover === i && (
                <rect
                  x={PAD.left + i * slot}
                  y={PAD.top}
                  width={slot}
                  height={plotH}
                  fill={theme.grid}
                  opacity={0.5}
                />
              )}
              {bh > 0 && (
                // Rounded data end, square at the baseline.
                <path
                  d={`M${x},${y0} V${y0 - bh + r} Q${x},${y0 - bh} ${x + r},${y0 - bh} H${x + barW - r} Q${x + barW},${y0 - bh} ${x + barW},${y0 - bh + r} V${y0} Z`}
                  fill={theme.bar}
                />
              )}
              {(i === days.length - 1 || new Date(d.day + 'T00:00:00').getDay() === 1) && (
                <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize={11} fill={theme.muted}>
                  {i === days.length - 1 ? 'Today' : dayLabel(d.day, { day: 'numeric', month: 'short' })}
                </text>
              )}
            </g>
          );
        })}
        <line
          x1={PAD.left}
          x2={W - PAD.right}
          y1={PAD.top + plotH}
          y2={PAD.top + plotH}
          stroke={theme.muted}
          strokeWidth={1}
        />
      </svg>
      {h && hover !== null && (
        <div
          role="status"
          className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs shadow-lg"
          style={{
            left: `${((PAD.left + hover * slot + slot / 2) / W) * 100}%`,
            top: 0,
            background: theme.tooltipBg,
            color: theme.text,
          }}
        >
          <strong className="block text-sm">{formatDuration(h.seconds)}</strong>
          <span style={{ color: theme.muted }}>
            {dayLabel(h.day, { weekday: 'long', day: 'numeric', month: 'long' })}
          </span>
        </div>
      )}
      <details className="mt-2 text-xs" style={{ color: theme.muted }}>
        <summary className="cursor-pointer">Show as a table</summary>
        <table className="mt-2 w-full max-w-sm text-left">
          <thead>
            <tr>
              <th className="py-1 font-medium">Day</th>
              <th className="py-1 text-right font-medium">Time</th>
            </tr>
          </thead>
          <tbody style={{ color: theme.text }}>
            {[...days].reverse().map((d) => (
              <tr key={d.day}>
                <td className="py-0.5">
                  {dayLabel(d.day, { weekday: 'short', day: 'numeric', month: 'short' })}
                </td>
                <td className="py-0.5 text-right tabular-nums">
                  {d.seconds ? formatDuration(d.seconds) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export function StatTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl p-4 ring-1 ring-current/10">
      <div className="text-xs opacity-65">{label}</div>
      <div className="mt-1 text-xl font-semibold whitespace-nowrap tabular-nums">{value}</div>
      {note && <div className="mt-0.5 text-xs opacity-55">{note}</div>}
    </div>
  );
}
