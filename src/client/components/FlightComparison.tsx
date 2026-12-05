import type { ObjectFlightSummary } from '../../shared/index.js';

interface Props {
  readonly current: ObjectFlightSummary;
  readonly original?: ObjectFlightSummary;
  readonly changes: readonly string[];
  readonly isFreeFall: boolean;
  readonly onSetOriginal: () => void;
}

function changeText(before: number, now: number, unit: string, more: string, less: string) {
  const delta = now - before;
  if (Math.abs(delta) < 0.000001) return 'Same';
  const amount = Math.abs(delta) < 0.005 ? '< 0.01' : Math.abs(delta).toFixed(2);
  return `${amount} ${unit} ${delta > 0 ? more : less}`;
}

const parameterNames: Record<string, string> = {
  g: 'Gravity', y_ground: 'Ground height', v0: 'Launch speed', angle: 'Launch angle',
  y0: 'Starting height', x0: 'Starting position', vy0: 'Vertical speed', vx0: 'Horizontal speed',
  mass: 'Mass', radius: 'Radius', Cd: 'Drag coefficient', airDensity: 'Air density',
  dragRegime: 'Air resistance', velocityMode: 'Velocity input',
};

function describeChange(change: string) {
  return change.replace(/(\w+): /, (_, name: string) => (parameterNames[name] ?? name) + ' ')
    .replace(' -> ', ' → ').replace('m/s^2', 'm/s²').replace('kg/m^3', 'kg/m³')
    .replace(' deg', '°').replace('quadratic_air_drag', 'on').replace('vacuum', 'off');
}

export function FlightComparison({ current, original, changes, isFreeFall, onSetOriginal }: Props) {
  const metrics = [
    { label: 'Flight time', field: 'impactTimeSec', unit: 's', more: 'longer', less: 'shorter' },
    { label: 'Peak above ground', field: 'maxElevationAboveGroundM', unit: 'm', more: 'higher', less: 'lower' },
    ...(isFreeFall
      ? [{ label: 'Impact speed', field: 'impactSpeedMpS', unit: 'm/s', more: 'faster', less: 'slower' } as const]
      : [{ label: 'Range', field: 'horizontalRangeM', unit: 'm', more: 'more', less: 'less' } as const]),
    ...(original && original.weightMagnitudeN !== current.weightMagnitudeN
      ? [{ label: 'Weight', field: 'weightMagnitudeN', unit: 'N', more: 'more', less: 'less' } as const] : []),
  ] as const;
  return (
    <section className="flight-comparison" aria-label="Original and current flight comparison">
      <div className="comparison-heading">
        <h3>What changed?</h3>
        <button type="button" onClick={onSetOriginal}>Use current as original</button>
      </div>
      {changes.length > 0 && <p className="comparison-inputs">{changes.map(describeChange).join(' · ')}</p>}
      {original ? <table>
        <caption>{current.label}{original.objectId !== current.objectId ? ` · originally ${original.label}` : ''}</caption>
        <thead><tr><th scope="col">Measurement</th><th scope="col">Original</th><th scope="col">Now</th><th scope="col">Difference</th></tr></thead>
        <tbody>{metrics.map(({ label, field, unit, more, less }) => (
          <tr key={field}><th scope="row">{label}</th>
            <td>{original[field].toFixed(2)} {unit}</td><td>{current[field].toFixed(2)} {unit}</td>
            <td>{changeText(original[field], current[field], unit, more, less)}</td>
          </tr>
        ))}</tbody>
      </table> : <p>{current.label} is new to this comparison.</p>}
    </section>
  );
}
