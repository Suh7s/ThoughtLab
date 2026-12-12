import { photon, quantum, tau } from '../../../shared/physics/labMotion.js';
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

export function Modern({ m, x, p, y, u, vectors, trails }: Props) {
  if (m.name === 'Photoelectric effect') {
    const { emits, speed } = photon(x, p);
    const hue = x < 380 ? lilac : x > 740 ? coral : 'hsl(' + (740 - x) * 0.75 + ' 95% 70%)';
    return (
      <>
        <path d="M58 244H602V279H58Z" fill="#344458" stroke={muted} />
        {label(330, 262, 'Metal   ·   ' + fmt(p) + ' eV')}
        {label(
          38,
          33,
          (x < 380 ? 'UV' : x > 740 ? 'Infrared' : 'Light') + '   ' + fmt(x) + ' nm',
          hue,
          'start',
        )}
        {label(625, 33, emits ? 'Electrons escape' : 'No escaping electrons', emits ? mint : gold, 'end')}
        {list(3).map((i) => {
          const f = (u * 3 + i / 3) % 1,
            impact = 188 + i * 132;
          const distance = Math.min(1, f / 0.55);
          const e = (f - 0.55) / 0.45;
          const dx = 66 * sqrt(y / 8),
            dy = -180 * sqrt(y / 8);
          return (
            <g key={i}>
              {trails &&
                path(
                  130,
                  (a) => [impact - 118 + 118 * a + 5 * sin(tau * ((a * 3100) / x - 3 * u)), 74 + 165 * a],
                  hue,
                  1.7,
                )}
              {f < 0.55 && ball(impact - 118 + 118 * distance, 74 + 165 * distance, 5, hue)}
              {emits && e >= 0 && (
                <>
                  {trails && line(impact, 239, impact + dx, 239 + dy, mint, 1, '4 6')}
                  {vectors &&
                    arrow(
                      impact + dx * e,
                      239 + dy * e,
                      impact + dx * (e + 0.18),
                      239 + dy * (e + 0.18),
                      mint,
                    )}
                  {ball(impact + dx * e, 239 + dy * e, 7, mint)}
                </>
              )}
            </g>
          );
        })}
        {label(
          330,
          309,
          emits
            ? 'Fastest electrons   ' + fmt(speed / 1000) + ' km/s'
            : 'Photon energy is at or below the work function',
          muted,
        )}
      </>
    );
  }
  if (m.name === 'Quantum well') {
    const pos = 74 + x * 512;
    return (
      <>
        {label(74, 29, 'Real part of ψ', blue, 'start')}
        {label(586, 29, 'n = ' + p, gold, 'end')}
        {line(74, 51, 74, 270, muted, 4)}
        {line(586, 51, 586, 270, muted, 4)}
        {line(74, 113, 586, 113, muted, 1, '4 6')}
        {trails &&
          path(220, (f) => [74 + 512 * f, 113 - 39 * sqrt(2) * sin(p * Math.PI * f)], muted, 1, '4 5')}
        {path(240, (f) => [74 + 512 * f, 113 - 39 * quantum(p, f, u)], blue, 2.8)}
        {list(256).map((i) => (
          <rect
            key={i}
            x={74 + 2 * i}
            y="190"
            width="2.1"
            height="79"
            fill={mint}
            opacity={m.value((i + 0.5) / 256, p) / 2}
          />
        ))}
        {vectors && line(pos, 55, pos, 272, gold, 1.6, '4 3')}
        {ball(pos, 113 - 39 * quantum(p, x, u), 5, gold)}
        {label(330, 303, 'Probability density   ·   ' + fmt(y) + ' nm⁻¹', mint)}
      </>
    );
  }
  const labTime = y * u,
    movingTime = p * u;
  return (
    <>
      {line(78, 298, 580, 298, muted, 1, '4 6')}
      {trails && line(78, 298, 78 + 502 * x * u, 298, mint, 3)}
      <g transform={'translate(' + (78 + 502 * x * u) + ' 298)'}>
        <rect x="-30" y="-13" width="60" height="24" rx="8" fill="#2a474c" stroke={mint} />
        <circle cx="-15" cy="12" r="6" fill={mint} />
        <circle cx="16" cy="12" r="6" fill={mint} />
        {vectors && arrow(0, -23, 63 * x, -23, mint)}
      </g>
      {[labTime, movingTime].map((elapsed, i) => {
        const cx = i ? 471 : 189,
          color = i ? mint : blue;
        return (
          <g key={i}>
            {label(cx, 30, i ? 'Moving clock' : 'Lab clock', color)}
            <circle cx={cx} cy="136" r="76" fill="#0c1926" stroke={color} strokeWidth="2" />
            {list(60).map((j) => {
              const a = (j * tau) / 60,
                inner = j % 5 ? 68 : 61;
              return (
                <g key={j}>
                  {line(
                    cx + inner * sin(a),
                    136 - inner * cos(a),
                    cx + 71 * sin(a),
                    136 - 71 * cos(a),
                    muted,
                    j % 5 ? 1 : 2,
                  )}
                </g>
              );
            })}
            {arrow(
              cx,
              136,
              cx + 55 * sin((elapsed * tau) / 60),
              136 - 55 * cos((elapsed * tau) / 60),
              color,
              3,
            )}
            {ball(cx, 136, 5, color)}
            {label(cx, 238, fmt(elapsed) + ' s', color)}
          </g>
        );
      })}
    </>
  );
}
const lilac = '#cbb0ff';
