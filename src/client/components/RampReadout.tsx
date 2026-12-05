import type { ExperimentConfig, SimulationMeasurements } from '../../shared/index.js';

type RampConfig = Extract<ExperimentConfig, { familyId: 'inclined_plane' }>;

function rampValues(config: RampConfig, state: SimulationMeasurements) {
  const summary = state.objectSummaries[0]!;
  const block = state.objects[0]!;
  const distance = Math.hypot(block.positionM.x - summary.initialPositionM.x, block.positionM.y - summary.initialPositionM.y);
  return [
    state.totalDurationSec > 0 ? 'Slides' : 'Holds',
    `${config.params.inclineAngleDeg}°`,
    `${config.params.staticFrictionCoeff} / ${config.params.kineticFrictionCoeff}`,
    `${distance.toFixed(2)} m`,
    state.totalDurationSec > 0 ? `${state.totalDurationSec.toFixed(2)} s` : 'Stays at rest',
  ];
}

export function RampReadout({ config, now, original, before, setOriginal }: {
  config: RampConfig; now: SimulationMeasurements; original?: ExperimentConfig;
  before?: SimulationMeasurements; setOriginal: () => void;
}) {
  const threshold = Math.atan(config.params.staticFrictionCoeff) * 180 / Math.PI;
  const values = rampValues(config, now);
  const previous = original?.familyId === 'inclined_plane' && before ? rampValues(original, before) : undefined;
  return <section className="flight-comparison" aria-label="Ramp results">
    <div className="comparison-heading"><h3>{now.totalDurationSec > 0 ? 'Gravity overcomes static friction' : 'Static friction holds the block'}</h3>
      {previous && <button type="button" onClick={setOriginal}>Use current as original</button>}</div>
    <p>Sliding begins above {threshold.toFixed(2)}° for this surface. Once moving, kinetic friction opposes the slide.</p>
    {previous ? <table aria-label="Original and current ramp comparison"><thead><tr><th>Measurement</th><th>Original</th><th>Now</th></tr></thead>
      <tbody>{['On release', 'Ramp angle', 'Friction (static / kinetic)', 'Distance traveled', 'Time to bottom'].map((label, i) =>
        <tr key={label}><th scope="row">{label}</th><td>{previous[i]}</td><td>{values[i]}</td></tr>)}</tbody>
    </table> : <p>Change the angle or friction to compare two releases.</p>}
  </section>;
}
