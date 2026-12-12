import { rad, tau } from '../../../shared/physics/labMotion.js';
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
} from './Drawing';

export function Waves({ m, x, p, q, y, t, vectors, trails }: Props) {
  if (m.name === 'Sound wave') {
    const phase = (s: number) => tau * p * (t / 1000 - s / 343);
    return (
      <>
        {label(39, 33, 'Compression and rarefaction', muted, 'start')}
        {list(61).map((i) => {
          const a = phase(((i - 30) / 60) * 1.6);
          return (
            <g key={i} fill={blue} opacity={0.66 + 0.15 * q * sin(a)}>
              {list(5).map((j) => (
                <circle key={j} cx={60 + i * 9 - 5 * q * cos(a)} cy={83 + j * 13} r="2.6" />
              ))}
            </g>
          );
        })}
        {line(330, 60, 330, 295, gold, 1, '4 5')}
        {line(53, 228, 607, 228)}
        {trails && path(280, (f) => [60 + 540 * f, 228 - 29 * q * sin(phase((f - 0.5) * 1.6))], blue, 2.4)}
        {vectors && arrow(480, 38, 591, 38, mint)}
        {ball(330, 228 - 29 * y, 6, gold)}
        {label(330, 312, 'Pressure at sensor   ' + fmt(y) + ' Pa', gold)}
      </>
    );
  }
  if (m.name === 'Interference') {
    return (
      <>
        {['Wave A', 'Wave B', 'Sum'].map((name, i) => {
          const center = [65, 155, 257][i]!,
            color = [blue, gold, mint][i]!;
          const wave = (f: number) => {
            const a = tau * (t - 2 * f);
            return 15 * p * ((i !== 1 ? sin(a) : 0) + (i !== 0 ? sin(a + x * rad) : 0));
          };
          return (
            <g key={i}>
              {label(28, center, name, color, 'start')}
              {line(104, center, 622, center, muted, 1, '4 5')}
              {trails && path(160, (f) => [108 + 506 * f, center - wave(f)], color)}
              {list(49).map((j) => (
                <circle
                  key={j}
                  cx={108 + (506 * j) / 48}
                  cy={center - wave(j / 48)}
                  r={trails ? 1.6 : 3}
                  fill={color}
                />
              ))}
              {vectors && arrow(361, center, 361, center - wave(0.5), color)}
              {ball(361, center - wave(0.5), 5, color)}
            </g>
          );
        })}
        {line(361, 16, 361, 318, muted, 1, '3 6')}
      </>
    );
  }
  // Crests retain their emission position as the source travels.
  const elapsed = t / 1000,
    scale = 174,
    origin = 281,
    source = origin + scale * x * elapsed;
  return (
    <>
      {label(35, 31, 'Wavefronts in air', muted, 'start')}
      {trails &&
        list(Math.floor(elapsed * p) + 1).map((i) => {
          const emission = i / p;
          return (
            <circle
              key={i}
              cx={origin + x * scale * emission}
              cy="173"
              r={Math.max(0, 343 * (elapsed - emission) * scale)}
              fill="none"
              stroke={blue}
              strokeWidth="1.6"
              opacity=".55"
            />
          );
        })}
      {line(55, 173, 601, 173, muted, 1, '3 6')}
      {vectors && arrow(source, 128, source + x * 0.8, 128, mint)}
      {ball(source, 173, 13, gold)}
      {ball(545, 173, 10, mint)}
      {label(source, 211, 'Source', gold)}
      {label(545, 211, 'Listener', mint)}
      {label(330, 304, fmt(p) + ' Hz   →   ' + fmt(y) + ' Hz')}
    </>
  );
}

export function Electric({ m, x, p, y, t, vectors, trails, reading }: Props) {
  if (m.name === 'DC circuit') {
    // Clockwise conventional current around a rectangular conductor.
    const position = (distance: number): [number, number] => {
      const d = distance % 1140;
      if (d < 390) return [135 + d, 80];
      if (d < 570) return [525, d - 310];
      if (d < 960) return [1095 - d, 260];
      return [135, 1220 - d];
    };
    return (
      <>
        <path
          d="M135 151V80H258M402 80H525V260H135V190"
          fill="none"
          stroke={muted}
          strokeWidth="4"
          strokeLinejoin="round"
        />
        {path(16, (f) => [258 + 144 * f, 80 + 14 * sin(f * 8 * Math.PI)], gold, 3)}
        {line(104, 151, 166, 151, mint, 5)}
        {line(118, 190, 152, 190, mint, 5)}
        {label(88, 151, '+', mint)}
        {label(88, 190, '−', mint)}
        {label(135, 223, fmt(x) + ' V', mint)}
        {label(330, 38, fmt(p) + ' Ω', gold)}
        {trails &&
          list(19).map((i) => {
            const [a, b] = position(i * 60 + t * 110 * Math.log1p(y));
            if ((a === 135 && b > 145 && b < 196) || (b === 80 && a > 255 && a < 405)) return null;
            return <circle key={i} cx={a} cy={b} r="4.5" fill={blue} />;
          })}
        {vectors && y > 0 && (
          <>
            {arrow(195, 60, 249, 60, mint)}
            {arrow(449, 280, 395, 280, mint)}
          </>
        )}
        {label(330, 157, fmt(y) + ' A', blue)}
        {label(330, 191, 'Power   ' + fmt(x * y) + ' W', gold)}
        {label(330, 311, 'Charge transferred   ' + fmt(reading[1]) + ' C', muted)}
      </>
    );
  }
  if (m.name === 'Electric field') {
    const radius = reading[1];
    const scale = 444 / Math.max(5, radius);
    const pos = 146 + scale * radius;
    return (
      <>
        {trails &&
          p !== 0 &&
          list(12).map((i) => {
            const a = (i * tau) / 12;
            return (
              <g key={i} transform={'translate(146 166) rotate(' + a / rad + ')'}>
                {line(17, 0, 113, 0, muted, 1, '3 6')}
                {arrow(p > 0 ? 47 : 85, 0, p > 0 ? 85 : 47, 0, p > 0 ? coral : blue, 1.8)}
              </g>
            );
          })}
        {line(146, 166, 604, 166, muted, 1, '4 6')}
        {ball(146, 166, 15, p > 0 ? coral : p < 0 ? blue : muted)}
        {label(146, 166, p > 0 ? '+' : p < 0 ? '−' : '0')}
        {line(146 + x * scale, 186, 146 + x * scale, 215, muted, 1, '3 4')}
        {ball(pos, 166, 7, mint)}
        {vectors &&
          radius > 0.08 &&
          arrow(pos, 126, pos + Math.sign(p) * Math.min(55, (Math.abs(p) * 28) / radius), 126, mint)}
        {label(146, 305, fmt(p) + ' nC', p > 0 ? coral : blue)}
        {label(625, 305, 'Probe   ' + fmt(radius) + ' m', mint, 'end')}
        {label(625, 33, radius <= 0.08 ? 'Reached source' : 'Positive test charge', muted, 'end')}
      </>
    );
  }
  const wireY = 266 - 90 * reading[1];
  return (
    <>
      {line(298, 50, 298, 286, muted, 4)}
      {line(563, 50, 563, 286, muted, 4)}
      {trails &&
        list(5).map((i) => (
          <g key={i}>
            {list(4).map((j) => (
              <g key={j} opacity={0.2 + 0.36 * p * sin(x * rad)}>
                {label(329 + i * 51, 72 + j * 55, '⊗', lilacColor)}
              </g>
            ))}
          </g>
        ))}
      {line(283, wireY, 578, wireY, gold, 10)}
      {vectors && (
        <>
          {arrow(324, wireY - 17, 395, wireY - 17, mint)}
          {arrow(430, wireY, 430, wireY - 15 * y, coral)}
        </>
      )}
      {label(430, 308, 'Current 2 A   →', mint)}
      {label(430, 29, 'Upward force   ' + fmt(y) + ' N', coral)}
      {line(48, 200, 223, 200)}
      {line(48, 200, 48, 60)}
      {arrow(48, 200, 48 + 78 * p * cos(x * rad), 200 - 78 * p * sin(x * rad), lilacColor)}
      {label(125, 237, 'Field at ' + fmt(x) + '°', lilacColor)}
      {label(125, 267, '↑ into page', muted)}
    </>
  );
}
const lilacColor = '#cbb0ff';
