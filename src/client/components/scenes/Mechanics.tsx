import {
  collision,
  orbitalAngle,
  oscillation,
  rad,
  springSpeed,
  tau,
} from '../../../shared/physics/labMotion.js';
import {
  type Props,
  arrow,
  ball,
  blue,
  coil,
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

export function Mechanics({ m, x, p, q, t, y, reading, vectors, trails }: Props) {
  if (m.name === 'Pendulum') {
    const length = 115 + 34 * p,
      a = y * rad;
    const X = 330 + length * sin(a),
      Y = 38 + length * cos(a);
    const velocity = -sqrt(9.81 * p) * q * rad * sin(t * sqrt(9.81 / p));
    const restoring = -Math.sin(a) * 462;
    return (
      <>
        {line(180, 32, 480, 32, muted, 7)}
        {line(330, 38, 330, 305, muted, 1, '4 6')}
        {trails &&
          path(
            72,
            (f) => [330 + length * sin((2 * f - 1) * q * rad), 38 + length * cos((2 * f - 1) * q * rad)],
            blue,
            2,
            '3 4',
          )}
        {line(330, 38, X, Y, '#cedcec', 2.5)}
        <circle cx="330" cy="38" r="6" fill={gold} />
        {vectors && (
          <>
            {arrow(X, Y, X + velocity * 95 * cos(a), Y - velocity * 95 * sin(a), mint)}
            {arrow(X, Y, X + restoring * cos(a), Y - restoring * sin(a), coral)}
            {label(40, 275, 'Velocity', mint, 'start')}
            {label(40, 302, 'Restoring force', coral, 'start')}
          </>
        )}
        {ball(X, Y, 17)}
        {label(386, 99, fmt(p) + ' m', muted, 'start')}
        {label(510, 175, fmt(y) + '°', blue)}
        {label(510, 200, 'from vertical', muted)}
      </>
    );
  }
  if (m.name === 'Damped spring' || m.name === 'Resonance') {
    const driven = m.name === 'Resonance';
    const osc = oscillation(y, x, p, t);
    const scale = driven ? 99 : 620;
    const block = 330 + (driven ? osc.displacement : y) * scale;
    const amp = driven ? y : q;
    const v = driven ? -y * x * sin(x * t - osc.phase) : springSpeed(t, p, q);
    return (
      <>
        {line(62, 81, 62, 213, muted, 8)}
        {line(62, 213, 607, 213, muted, 4)}
        {line(330, 70, 330, 252, muted, 1, '5 6')}
        {label(330, 265, 'Equilibrium', muted)}
        {trails && line(330 - amp * scale, 229, 330 + amp * scale, 229, blue, 2, '4 5')}
        {coil(65, block - 32, 176)}
        <rect
          x={block - 32}
          y="145"
          width="64"
          height="65"
          rx="8"
          stroke={blue}
          fill="#284664"
          strokeWidth="2"
        />
        {label(block, 177, '1 kg')}
        {vectors && (
          <>
            {arrow(block, 119, block + Math.tanh(v) * 110, 119, mint)}
            {arrow(block, 88, block + (driven ? osc.force * 80 : (330 - block) * 0.5), 88, coral)}
            {label(168, 42, driven ? 'Driving force' : 'Spring force', coral)}
            {label(482, 42, 'Velocity', mint)}
          </>
        )}
        {label(330, 306, fmt(driven ? osc.displacement : y) + ' m', blue)}
      </>
    );
  }
  if (m.name === 'Cart collision') {
    const a = collision(x, p, t);
    const first = 260 + 61 * a.left,
      second = 320 + 61 * a.right;
    return (
      <>
        {label(330, 48, t < 1 ? 'Approaching' : p === 0 ? 'Moving together' : 'After contact', gold)}
        {line(36, 223, 624, 223, muted, 4)}
        {list(29).map((i) => (
          <g key={i}>{line(50 + i * 20, 226, 50 + i * 20, i % 4 ? 232 : 240)}</g>
        ))}
        {trails && (
          <>
            {line(138, 251, first, 251, blue, 2, '5 4')}
            {line(320, 265, second, 265, gold, 2, '5 4')}
          </>
        )}
        {[first, second].map((cx, i) => {
          const c = i ? gold : blue,
            vel = i ? a.v2 : a.v1;
          return (
            <g key={i}>
              <rect
                x={cx - 30}
                y="161"
                width="60"
                height="46"
                rx="5"
                fill={c}
                fillOpacity=".22"
                stroke={c}
                strokeWidth="2"
              />
              {label(cx, 184, i ? 'B' : 'A', c)}
              {[-17, 17].map((d) => (
                <circle key={d} cx={cx + d} cy={213} r="9" stroke={muted} fill="#172536" />
              ))}
              {vectors && arrow(cx, i ? 102 : 136, cx + vel * 26, i ? 102 : 136, c)}
            </g>
          );
        })}
        {label(170, 296, 'A   1 kg · ' + fmt(a.v1) + ' m/s', blue)}
        {label(482, 296, 'B   ' + fmt(x) + ' kg · ' + fmt(a.v2) + ' m/s', gold)}
      </>
    );
  }
  const planet = m.name === 'Planetary orbit';
  const radius = planet ? 46 + 23 * sqrt(x) : 41 + 18 * sqrt(p);
  const a = planet ? orbitalAngle(y, t) : (t * x) / p;
  const X = 330 + radius * cos(a),
    Y = 170 - radius * sin(a);
  const magnitude = planet ? 40 + 10 * sqrt(p / x) : Math.min(69, 6 * x);
  const accel = planet ? Math.min(radius, (40 * sqrt(p)) / x) : Math.min(radius, 13 * sqrt(y));
  return (
    <>
      <circle cx="330" cy="170" r={radius} stroke={muted} opacity=".5" fill="none" strokeDasharray="3 6" />
      {line(330, 170, X, Y, muted, 1.2)}
      {trails &&
        path(
          80,
          (f) => [
            330 + radius * cos(a - (1 - f) * Math.min(a, tau * 0.78)),
            170 - radius * sin(a - (1 - f) * Math.min(a, tau * 0.78)),
          ],
          blue,
          2,
        )}
      {ball(330, 170, planet ? 11 + 4 * sqrt(p) : 4, gold)}
      {vectors && (
        <>
          {arrow(X, Y, X - magnitude * sin(a), Y - magnitude * cos(a), mint)}
          {arrow(X, Y, X - accel * cos(a), Y + accel * sin(a), coral)}
          {label(38, 46, 'Velocity', mint, 'start')}
          {label(38, 72, planet ? 'Gravity' : 'Acceleration', coral, 'start')}
        </>
      )}
      {ball(X, Y, 11)}
      {label(624, 271, planet ? fmt(x) + ' AU' : fmt(p) + ' m', blue, 'end')}
      {label(624, 296, planet ? fmt(reading[1]) + ' orbits' : fmt(x) + ' m/s', muted, 'end')}
    </>
  );
}
