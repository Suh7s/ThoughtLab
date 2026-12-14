import type { SimulationMeasurements } from '../../shared/index.js';

// Built-in presets include starting masses/angles in their names. Keep user
// names verbatim and render preset values from the current experiment.
export function bodyName(
  body: { label: string; massKg: number; launchAngleDeg?: number; velocityMode?: string },
  i: number,
) {
  const letter = String.fromCharCode(65 + i);
  if (/^(Heavy|Light) (Sphere|Ball|Shot) \([0-9.]+ kg\)$/.test(body.label)) {
    return 'Ball ' + letter + ' (' + body.massKg + ' kg)';
  }
  if (/^(Low|High) Arc \([0-9.]+°\)$/.test(body.label)) {
    const angle = body.velocityMode !== 'components' ? body.launchAngleDeg : undefined;
    return 'Arc ' + letter + (angle === undefined ? '' : ' (' + Number(angle.toFixed(2)) + '°)');
  }
  return body.label;
}

export function displayMeasurements(m: SimulationMeasurements): SimulationMeasurements {
  const labels = m.objectSummaries.map(bodyName);
  if (labels.every((name, i) => name === m.objectSummaries[i]!.label)) return m;
  return {
    ...m,
    objects: m.objects.map((o, i) => ({ ...o, label: labels[i]! })),
    objectSummaries: m.objectSummaries.map((o, i) => ({ ...o, label: labels[i]! })),
  };
}
