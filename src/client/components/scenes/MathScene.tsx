import { chord, rad } from '../../../shared/physics/labMotion.js';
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

export function MathScene({ m, x, p, q, y, t, u, vectors, trails }: Props) {
  if (m.name === 'Derivatives') {
    // Equal x and y scale in the local inset, centred on the point of tangency.
    const { gap, slope } = chord(x, p, u);
    const size = 135 / Math.max(3, Math.abs(slope * gap), Math.abs(y) * 1.6);
    const sample = (d: number): [number, number] => [330 + size * d, 173 - size * (y * d + p * d * d)];
    return (
      <>
        {line(30, 173, 630, 173, muted, 1, '3 6')}
        {line(330, 41, 330, 306, muted, 1, '3 6')}
        {path(320, (f) => sample(((f - 0.5) * 600) / size), blue, 3)}
        {trails && line(45, 173 + 285 * y, 615, 173 - 285 * y, mint, 1.7, '6 5')}
        {line(45, 173 + 285 * slope, 615, 173 - 285 * slope, gold, 2)}
        {vectors && (
          <>
            {line(330, 173, 330 + gap * size, 173, coral, 2)}
            {arrow(330 + gap * size, 173, ...sample(gap), coral)}
          </>
        )}
        {ball(...sample(gap), 6, gold)}
        {ball(330, 173, 6, blue)}
        {label(25, 31, 'Tangent   ' + fmt(y), mint, 'start')}
        {label(635, 31, 'Secant   ' + fmt(slope), gold, 'end')}
        {label(330, 311, 'At (' + fmt(x) + ', ' + fmt(p * x * x) + ')     ·     Δx = ' + fmt(gap), muted)}
      </>
    );
  }
  if (m.name === 'Vector addition') {
    const dx = p * 71 * cos(x * rad),
      dy = -p * 71 * sin(x * rad);
    const start = 295 + 71 * u;
    return (
      <>
        {line(50, 260, 610, 260, muted, 1, '3 6')}
        {line(295, 24, 295, 290, muted, 1, '3 6')}
        {trails && (
          <>
            {line(295, 260, 295 + dx, 260 + dy, gold, 1, '4 4')}
            {line(295 + dx, 260 + dy, 366 + dx, 260 + dy, muted, 1, '4 5')}
            {line(366, 260, 366 + dx, 260 + dy, gold, 1, '4 5')}
          </>
        )}
        {arrow(295, 260, 366, 260, blue, 4)}
        {arrow(start, 260, start + dx, 260 + dy, gold, 4)}
        {vectors && arrow(295, 260, 366 + dx, 260 + dy, mint, 3)}
        {ball(295, 260, 4)}
        {label(72, 41, 'A   1 m', blue, 'start')}
        {label(72, 71, 'B   ' + fmt(p) + ' m', gold, 'start')}
        {label(330, 306, 'A + B   ·   ' + fmt(y) + ' m', mint)}
        {label(611, 41, fmt(x) + '°', gold, 'end')}
      </>
    );
  }
  const radius = 107 * sqrt(y / Math.max(q, q * Math.exp(p * 10)));
  return (
    <>
      {label(177, 36, 'Amount   ' + fmt(y), mint)}
      {trails &&
        list(6).map((i) => (
          <circle
            key={i}
            cx="177"
            cy="173"
            r={radius * Math.exp((-p * t * i) / 12)}
            stroke={mint}
            strokeDasharray="3 5"
            opacity=".48"
            fill="none"
          />
        ))}
      <circle cx="177" cy="173" r={radius} fill={mint} fillOpacity=".18" stroke={mint} strokeWidth="2" />
      {vectors && arrow(177, 173, 177 + radius, 173, mint)}
      {label(177, 305, p < 0 ? 'Decay' : p > 0 ? 'Growth' : 'Constant', muted)}
      {label(475, 36, 'Local rates', blue)}
      {line(342, 276, 624, 276, muted)}
      {line(342, 276, 342, 63, muted)}
      {vectors &&
        list(8).map((i) => (
          <g key={i}>
            {list(6).map((j) => {
              const a = Math.atan((p * j * 34) / 27),
                X = 365 + 34 * i,
                Y = 270 - 35 * j;
              return (
                <g key={j}>
                  {line(X - 11 * cos(a), Y + 11 * sin(a), X + 11 * cos(a), Y - 11 * sin(a), muted, 1.4)}
                </g>
              );
            })}
          </g>
        ))}
      {path(100, (f) => [342 + t * 27 * f, 276 - 203 * Math.exp(p * (t * f - (p > 0 ? 10 : 0)))], blue, 2.5)}
      {ball(342 + t * 27, 276 - 203 * Math.exp(p * (t - (p > 0 ? 10 : 0))), 6, blue)}
      {label(475, 306, fmt(t) + ' s', muted)}
    </>
  );
}
