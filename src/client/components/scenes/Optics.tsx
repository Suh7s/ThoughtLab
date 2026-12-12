import { optics, rad } from '../../../shared/physics/labMotion.js';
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
  ray,
  sin,
} from './Drawing';

export function Optics({ m, x, p, u, y, vectors, trails }: Props) {
  if (m.name === 'Refraction') {
    const incident = x * rad,
      refracted = y * rad;
    const input: [number, number] = [330 - 138 * sin(incident), 170 - 138 * cos(incident)];
    const output: [number, number] = [330 + 138 * sin(refracted), 170 + 138 * cos(refracted)];
    // Equal path-time intervals cover less distance in a denser medium.
    const f = u * (1 + p);
    const fraction = (Math.min(1, f) + Math.max(0, f - 1) / p) / 2;
    return (
      <>
        <rect x="0" y="170" width="660" height="170" fill={blue} opacity=".1" />
        {line(0, 170, 660, 170, blue)}
        {line(330, 15, 330, 325, muted, 1.5, '5 5')}
        {label(26, 38, 'Air   n ≈ 1', muted, 'start')}
        {label(26, 304, 'Medium   n = ' + fmt(p), blue, 'start')}
        {ray([input, [330, 170], output], fraction, gold, vectors)}
        {trails && (
          <>
            {path(40, (a) => [330 - 62 * sin(incident * a), 170 - 62 * cos(incident * a)], mint)}
            {path(40, (a) => [330 + 62 * sin(refracted * a), 170 + 62 * cos(refracted * a)], blue)}
          </>
        )}
        {label(624, 68, 'Incident   ' + fmt(x) + '°', mint, 'end')}
        {label(624, 273, 'Refracted   ' + fmt(y) + '°', blue, 'end')}
      </>
    );
  }
  if (m.name === 'Single slit') {
    const gap = p * 0.52;
    const row = 170 - x * 34;
    return (
      <>
        {list(7).map((i) => (
          <g key={i}>{line(18 + ((i + u * 4) % 7) * 24, 42, 18 + ((i + u * 4) % 7) * 24, 298, mint, 2)}</g>
        ))}
        {line(194, 21, 194, 170 - gap / 2, muted, 8)}
        {line(194, 170 + gap / 2, 194, 319, muted, 8)}
        {trails &&
          list(12).map((i) => {
            const r = ((i + 4 * u) % 12) * 28;
            return (
              <g key={i} opacity={0.75 - r / 530}>
                {path(40, (f) => [194 + r * cos(f * 1.5 - 0.75), 170 + r * sin(f * 1.5 - 0.75)], mint, 1.6)}
              </g>
            );
          })}
        {list(273).map((i) => (
          <rect
            key={i}
            x="536"
            y={34 + i}
            width="36"
            height="1.2"
            fill={mint}
            opacity={Math.min(1, Math.sqrt(m.value((136 - i) / 34, p)))}
          />
        ))}
        {vectors && line(194, 170, 536, row, gold, 1.8, '5 4')}
        {line(530, row, 582, row, gold, 2)}
        {ball(581, row, 4, gold)}
        {label(605, row, fmt(x) + '°', gold)}
        {label(554, 16, 'Screen', muted)}
        {label(316, 308, fmt(p) + ' μm opening', mint)}
      </>
    );
  }
  const mirror = m.name === 'Concave mirror';
  const o = optics(x, p, mirror);
  const axis = mirror ? 587 : 325;
  const scale = (mirror ? 518 : 271) / Math.max(x, o.image);
  const L = axis - x * scale,
    R = axis + o.sign * o.image * scale;
  const h = Math.min(86, 92 / Math.abs(o.magnification));
  const imageY = 170 - o.magnification * h;
  const start: [number, number] = [L, 170 - h],
    end: [number, number] = [R, imageY];
  return (
    <>
      {line(23, 170, 635, 170, muted)}
      {mirror ? (
        <path d="M562 42 Q612 170 562 298" fill="none" stroke={blue} strokeWidth="6" />
      ) : (
        <path
          d="M325 41 Q361 170 325 299 Q289 170 325 41"
          fill={blue}
          fillOpacity=".16"
          stroke={blue}
          strokeWidth="2"
        />
      )}
      {line(axis, 42, axis, 298, blue, 1, '4 5')}
      {(mirror ? [-1] : [-1, 1]).map((i) => (
        <g key={i}>
          {ball(axis + i * p * scale, 170, 3.5, mint)}
          {label(axis + i * p * scale, 192, 'F', mint)}
        </g>
      ))}
      {trails && (
        <>
          {line(L, 67, L, 170, muted, 1, '3 6')}
          {line(R, 170, R, 277, muted, 1, '3 6')}
        </>
      )}
      {arrow(L, 170, L, 170 - h, blue, 4)}
      {arrow(R, 170, R, imageY, coral, 4)}
      {ray([start, [axis, 170 - h], end], u, gold, vectors)}
      {ray([start, [axis, 170], end], u, mint, vectors)}
      {label(Math.max(83, L), 50, 'Object   ' + fmt(x) + ' cm', blue)}
      {label(Math.min(564, Math.max(93, R)), 302, 'Image   ' + fmt(y) + ' cm', coral)}
      {label(mirror ? 587 : 325, 20, mirror ? 'Mirror' : 'Lens', muted)}
    </>
  );
}
