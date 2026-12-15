import { useId } from 'react';

const lines = {
  play: 'M6 4l13 8-13 8z',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Zm-6-4-2.3 5.7L8 16l2.3-5.7L16 8Z',
  right: 'M4 12h16m-7-7 7 7-7 7',
  left: 'M20 12H4m7-7-7 7 7 7',
  check: 'm5 12 5 5 10-11',
  print: 'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM16 11h1',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  link: 'm9 15 6-6M7 11l-2 2a4.2 4.2 0 0 0 6 6l2-2m-2-10 2-2a4.2 4.2 0 0 1 6 6l-2 2',
  projectile: 'M3 19Q11 -9 21 19M2 20h4m12 0h4',
  drop: 'M5 3v4m0 4v9m-3-3 3 3 3-3M17 3v12m-3-3 3 3 3-3M13 20h8',
  ramp: 'M2 20h20V9L2 20Zm3-9 6-3 2 4-6 3z',
  library: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  notebook: 'M6 3h13a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v18m4-13h5',
  share: 'M12 15V2m-4 4 4-4 4 4M5 10H3v10a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V10h-2',
  challenge: 'M8 17h8m-6 4h4M9 14c0-2-4-3-4-7a7 7 0 0 1 14 0c0 4-4 5-4 7',
  spark: 'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6',
  guide: 'M20 15a3 3 0 0 1-3 3H9l-6 4V6a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3zM7 8h9m-9 5h5',
  presets: 'M4 4h16M4 12h16M4 20h16M8 1v6m8 2v6M9 17v6',
  more: 'M4 11a1 1 0 1 0 .01 0M12 11a1 1 0 1 0 .01 0M20 11a1 1 0 1 0 .01 0',
  down: 'm6 9 6 6 6-6',
  send: 'M12 20V4M5 11l7-7 7 7',
  sound: 'M4 9h4l5-5v16l-5-5H4zM17 8q4 4 0 8m2-11q7 7 0 14',
  layers: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  timer: 'M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM10 2h4m-2 4V2m0 12 3-4m3-2 2-2',
  height: 'M5 20h14M12 17V3m-5 5 5-5 5 5',
  distance: 'M3 6v12m18-12v12M3 12h18m-4-4 4 4-4 4M7 8l-4 4 4 4',
  reset: 'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  back: 'M5 5v14M19 5 8 12l11 7z',
  step: 'M19 5v14M5 5l11 7-11 7z',
  plot: 'M3 3v18h18M6 15l5-6 4 3 6-8',
  measure: 'M3 16 16 3l5 5L8 21zM7 12l2 2m1-5 3 3m0-6 2 2',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  close: 'm6 6 12 12M18 6 6 18',
};
export function Icon({ name, size = 18 }: { name: keyof typeof lines; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={lines[name]} />
    </svg>
  );
}

export function Planet({ name }: { name: string }) {
  const id = useId();
  const fill = (
    { earth: '#4896dd', moon: '#bec2cb', mars: '#d16a49', jupiter: '#e7b48c' } as Record<string, string>
  )[name];
  return (
    <svg viewBox="0 0 40 40" className="planet" aria-hidden="true">
      <defs>
        <clipPath id={id + 'disc'}>
          <circle cx="20" cy="20" r="18" />
        </clipPath>
        <radialGradient id={id + 'shade'} cx="29%" cy="23%" r="78%">
          <stop stopColor="#fff" stopOpacity=".28" />
          <stop offset=".52" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#010716" stopOpacity=".75" />
        </radialGradient>
      </defs>
      <g clipPath={'url(#' + id + 'disc)'}>
        <circle cx="20" cy="20" r="18" fill={fill} />
        {name === 'earth' && (
          <>
            <path
              fill="#65b497"
              d="M2 12 12 4l8 4-4 5-3 1-3 6-4-1zM11 21l10 2-1 5-6 8-1-7-4-5zm10-11 7-6 9 9-6 2-3-3-6 2zm1 6 9 1 3 6-6 9-2-7-6-4z"
            />
            <path
              stroke="#def2ff"
              strokeWidth="1.3"
              opacity=".7"
              fill="none"
              d="M2 15Q12 19 17 15M14 8Q18 4 29 8M14 27q7 2 17-1"
            />
          </>
        )}
        {name === 'moon' &&
          [
            [13, 14, 5],
            [22, 9, 3],
            [26, 20, 6],
            [10, 25, 2],
            [16, 30, 4],
          ].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#717885" opacity=".58" />)}
        {name === 'mars' && (
          <path
            fill="#903c2e"
            opacity=".68"
            d="M3 18q11-6 18 2l13-3 2 7-15 6-3-5-12-1zM11 7l19 3-5 3-11-2z"
          />
        )}
        {name === 'jupiter' && (
          <g transform="rotate(15 20 20)">
            {[6, 11, 15, 21, 25, 32].map((a, i) => (
              <path
                key={a}
                d={'M0 ' + a + 'q20 4 40 0'}
                stroke={i % 2 ? '#a86244' : '#ffdfb3'}
                strokeWidth={i % 2 ? 3.2 : 2}
                fill="none"
              />
            ))}
            <ellipse fill="#bd552d" cx="24" cy="24" rx="5" ry="2.5" />
          </g>
        )}
        <circle cx="20" cy="20" r="18" fill={'url(#' + id + 'shade)'} />
      </g>
    </svg>
  );
}
