import type { Frame } from '../../../shared/physics/labMotion.js';
export type Props = Frame & { trails: boolean; vectors: boolean };
export const blue = '#85bdff',
  coral = '#ff967d',
  mint = '#57e3be',
  gold = '#ffce7d',
  lilac = '#cbb0ff',
  muted = '#8c9eb5',
  ink = '#0b1420';
export const { sin, cos, PI, sqrt, abs, hypot } = Math;
export const list = (n: number) => Array.from({ length: n }, (_, i) => i);
export const fmt = (n: number) => (Math.abs(n) < 1e-10 ? '0' : Number(n.toPrecision(4)).toString());
export function label(
  x: number,
  y: number,
  text: string,
  color = '#dce6f5',
  anchor: 'start' | 'middle' | 'end' = 'middle',
) {
  return (
    <text x={x} y={y} fill={color} textAnchor={anchor} dominantBaseline="central">
      {text}
    </text>
  );
}
export function line(x: number, y: number, X: number, Y: number, color = muted, w = 1.5, dash?: string) {
  return (
    <line
      x1={x}
      x2={X}
      y1={y}
      y2={Y}
      stroke={color}
      strokeWidth={w}
      strokeDasharray={dash}
      strokeLinecap="round"
    />
  );
}
export function arrow(x: number, y: number, X: number, Y: number, color = blue, w = 2.5) {
  const d = hypot(X - x, Y - y);
  if (d < 0.1) return null;
  const a = (Math.atan2(Y - y, X - x) * 180) / PI;
  return (
    <g transform={'translate(' + x + ' ' + y + ') rotate(' + a + ')'}>
      {line(0, 0, Math.max(0, d - 6), 0, color, w)}
      <path
        d="M0 0L-10 -4.5L-8 0L-10 4.5Z"
        transform={'translate(' + d + ' 0) scale(' + Math.min(1, d / 10) + ')'}
        fill={color}
      />
    </g>
  );
}
export function ball(x: number, y: number, r: number, c = blue) {
  return (
    <g transform={'translate(' + x + ' ' + y + ')'}>
      <circle r={r + 4} fill={c} opacity=".12" />
      <circle r={r} fill={c} />
      <circle r={r} fill="url(#lab-shade)" stroke={c} />
    </g>
  );
}
export function path(
  count: number,
  point: (u: number) => [number, number],
  color: string,
  w = 2,
  dash?: string,
) {
  return (
    <polyline
      points={list(count + 1)
        .map((i) => point(i / count).join(','))
        .join(' ')}
      fill="none"
      stroke={color}
      strokeWidth={w}
      strokeLinejoin="round"
      strokeLinecap="round"
      strokeDasharray={dash}
    />
  );
}
export function coil(start: number, end: number, y: number) {
  return (
    <>
      {line(start, y, start + 10, y)}
      {path(32, (f) => [start + 10 + f * (end - start - 20), y + 12 * sin(f * 16 * PI)], blue, 2.5)}
      {line(end - 10, y, end, y)}
    </>
  );
}
export function ray(points: [number, number][], u: number, color: string, vectors: boolean) {
  const lengths = points.slice(1).map(([x, y], i) => hypot(x - points[i]![0], y - points[i]![1]));
  let remaining = lengths.reduce((a, b) => a + b, 0) * u;
  return (
    <>
      {lengths.map((l, i) => {
        const [x, y] = points[i]!,
          [X, Y] = points[i + 1]!;
        const f = Math.max(0, Math.min(1, remaining / (l || 1)));
        remaining -= l;
        return (
          <g key={i}>
            {line(x, y, X, Y, color, 0.8, '4 6')}
            {line(x, y, x + f * (X - x), y + f * (Y - y), color, 2)}
            {vectors &&
              f > 0.5 &&
              arrow(x + 0.4 * (X - x), y + 0.4 * (Y - y), x + 0.5 * (X - x), y + 0.5 * (Y - y), color)}
            {f > 0 && f < 1 && <circle cx={x + f * (X - x)} cy={y + f * (Y - y)} r="4" fill="white" />}
          </g>
        );
      })}
    </>
  );
}
