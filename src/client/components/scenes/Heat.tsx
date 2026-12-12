import { volumeRatio } from '../../../shared/physics/labMotion.js';
import {
  type Props,
  arrow,
  ball,
  blue,
  coral,
  cos,
  fmt,
  gold,
  label,
  line,
  list,
  mint,
  muted,
  path,
  sin,
  sqrt,
} from './Drawing';

function reflect(x: number) {
  return 1 - Math.abs(1 - (((x % 2) + 2) % 2));
}
export function Heat({ m, x, p, y, t, u, trails, vectors }: Props) {
  if (m.name === 'Cooling') {
    const liquid = 'hsl(' + (212 - 2.05 * y) + ' 86% 66%)';
    const tempY = 282 - y * 2.24;
    return (
      <>
        <path d="M383 167 C481 144 463 254 375 239" fill="none" stroke={muted} strokeWidth="12" />
        <path
          d="M145 134L164 264Q169 287 191 287H339Q361 287 366 264L385 134"
          fill="#182838"
          stroke={muted}
          strokeWidth="3"
        />
        <path d="M158 157L176 265Q178 276 195 276H336Q354 276 356 265L372 157Z" fill={liquid} opacity=".46" />
        <ellipse cx="265" cy="157" rx="107" ry="10" fill={liquid} />
        {trails &&
          list(4).map((i) => (
            <g key={i} opacity={Math.min(0.85, (y - p) / 85)}>
              {path(40, (f) => [189 + 50 * i + 7 * sin(8 * f - 0.7 * t + i), 135 - 70 * f], liquid, 3)}
            </g>
          ))}
        {vectors && arrow(126, 208, 126 - 0.92 * (y - p), 208, coral)}
        {label(265, 216, fmt(y) + ' °C')}
        {label(265, 316, 'Room   ' + fmt(p) + ' °C', blue)}
        {line(505, 54, 505, 281, muted, 15)}
        {line(505, 282, 505, tempY, liquid, 9)}
        {ball(505, 282, 11, liquid)}
        {list(6).map((i) => (
          <g key={i}>
            {line(521, 282 - i * 44.8, 532, 282 - i * 44.8)}
            {label(543, 282 - i * 44.8, String(i * 20) + '°', muted, 'start')}
          </g>
        ))}
      </>
    );
  }
  const entropy = m.name === 'Entropy';
  const ratio = entropy ? volumeRatio(x, u) : x / 24;
  const width = entropy ? Math.max(36, 98 * ratio) : Math.max(20, 235 * ratio);
  const temperature = entropy ? 300 : p;
  const count = entropy ? Math.max(2, Math.round(p * 14)) : 52;
  const seconds = entropy ? u * 7 : t;
  const speed = 93 * sqrt(temperature / 300);
  const right = 72 + width;
  const color = temperature > 400 ? coral : temperature < 220 ? blue : mint;
  return (
    <>
      {label(
        72,
        31,
        entropy ? 'Volume   ' + fmt(ratio) + ' × initial' : fmt(x) + ' L   ·   ' + fmt(p) + ' K',
        blue,
        'start',
      )}
      {label(600, 31, entropy ? 'Isothermal' : fmt(y) + ' kPa', gold, 'end')}
      <rect x="72" y="63" width={width} height="212" fill={color} opacity=".055" />
      {line(72, 63, 72, 275, muted, 5)}
      {line(72, 63, 590, 63, muted, 5)}
      {line(72, 275, 590, 275, muted, 5)}
      {line(right + 6, 169, 618, 169, muted, 12)}
      {line(right, 69, right, 269, gold, 10)}
      {entropy && line(170, 62, 170, 277, blue, 1, '5 4')}
      {list(count).map((i) => {
        const vx = speed * cos(i * 2.4),
          vy = speed * sin(i * 2.4);
        const pos = (s: number): [number, number] => [
          78 + (width - 14) * reflect(i * 0.382 + (s * vx) / (width - 14)),
          70 + 198 * reflect(i * 0.717 + (s * vy) / 198),
        ];
        const [a, b] = pos(seconds);
        return (
          <g key={i}>
            {trails && line(...pos(seconds - 0.09), a, b, color, 1)}
            <circle cx={a} cy={b} r={width < 80 ? 2.2 : 3.6} fill={color} />
          </g>
        );
      })}
      {vectors && arrow(right, 293, Math.min(623, right + 30 + Math.min(54, 30 / ratio)), 293, gold)}
      {label(
        330,
        321,
        entropy
          ? 'Particle positions are illustrative · fixed temperature'
          : 'Particle speeds are illustrative',
        muted,
      )}
    </>
  );
}
