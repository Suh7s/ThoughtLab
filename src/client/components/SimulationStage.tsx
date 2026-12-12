import { useRef, type PointerEvent } from 'react';
import type { Frame } from '../../shared/physics/labMotion.js';
import { Mechanics } from './scenes/Mechanics';
import { Waves, Electric } from './scenes/Waves';
import { Optics } from './scenes/Optics';
import { Heat } from './scenes/Heat';
import { Modern } from './scenes/Modern';
import { MathScene } from './scenes/MathScene';
import type { Props } from './scenes/Drawing';

export function LabShade() {
  return (
    <radialGradient id="lab-shade" cx=".34" cy=".26" r=".72">
      <stop stopColor="white" stopOpacity=".8" />
      <stop offset=".46" stopColor="white" stopOpacity="0" />
      <stop offset="1" stopColor="#001424" stopOpacity=".56" />
    </radialGradient>
  );
}

export function Scene(props: Props) {
  switch (props.m.topic) {
    case 'Waves & sound':
      return props.m.name === 'Resonance' ? <Mechanics {...props} /> : <Waves {...props} />;
    case 'Electricity & magnetism':
      return <Electric {...props} />;
    case 'Optics':
      return <Optics {...props} />;
    case 'Heat':
      return <Heat {...props} />;
    case 'Modern physics':
      return <Modern {...props} />;
    case 'Mathematics':
      return <MathScene {...props} />;
    case 'Astronomy':
    case 'Mechanics':
      return <Mechanics {...props} />;
    default:
      throw Error('Missing simulation');
  }
}
export type Layer = 'Grid' | 'Labels' | 'Arrows' | 'Guides' | 'Original';
export function SimulationStage({
  current,
  original,
  layers,
  drag,
  relative,
  range,
  help,
}: {
  current: Frame;
  original?: Frame;
  layers: Record<Layer, boolean>;
  drag: (v: number) => void;
  relative: number;
  range: number;
  help: string;
}) {
  const start = useRef<{ id: number; px: number; value: number } | undefined>(undefined);
  function move(e: PointerEvent<SVGSVGElement>) {
    const from = start.current;
    if (from?.id !== e.pointerId) return;
    const fraction = (e.clientX - from.px) / e.currentTarget.getBoundingClientRect().width;
    drag(from.value + range * fraction * 1.6);
  }
  const flags = { vectors: layers.Arrows, trails: layers.Guides };
  return (
    <svg
      className={'sim-stage' + (layers.Labels ? '' : ' no-labels')}
      viewBox="0 0 660 340"
      role="img"
      aria-label={current.m.name + ' simulation. ' + help}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        start.current = { id: e.pointerId, px: e.clientX, value: relative };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={() => {
        start.current = undefined;
      }}
      onLostPointerCapture={() => {
        start.current = undefined;
      }}
    >
      <defs>
        <pattern id="sim-grid" width="33" height="34" patternUnits="userSpaceOnUse">
          <path d="M33 0H0V34" fill="none" stroke="#accbf5" opacity=".14" strokeWidth="1" />
        </pattern>
        <LabShade />
      </defs>
      {layers.Grid && <rect width="660" height="340" fill="url(#sim-grid)" />}
      {original && layers.Original && (
        <g className="sim-ghost" aria-hidden="true">
          <Scene {...original} {...flags} />
        </g>
      )}
      <g className="sim-objects">
        <Scene {...current} {...flags} />
      </g>
    </svg>
  );
}
