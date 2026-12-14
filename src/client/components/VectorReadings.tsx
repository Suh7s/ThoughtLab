import type { SimulationMeasurements, VisualizationPreferences } from '../../shared/index.js';
import {
  OBJECT_COLOR_PALETTE,
  VECTOR_COLORS,
  isVectorCategoryVisible,
  type RenderedVectorArrow,
} from '../visualization/vectorScaling';

// Numerical labels have a fixed home when moving them with multiple bodies
// would obscure the diagram. Show signed components and other magnitudes.
export function VectorReadings({
  measurements,
  visualization,
  arrows,
  selected,
  select,
}: {
  measurements: SimulationMeasurements;
  visualization: VisualizationPreferences;
  arrows: readonly RenderedVectorArrow[];
  selected: string;
  select: (id: string) => void;
}) {
  const many = measurements.objects.length > 1;
  return (
    <div className="read-vector" role="group" aria-label="Vector values">
      {measurements.objects.map((obj, i) => {
        const vectors = measurements.vectors.filter(
          (v) => v.objectId === obj.objectId && isVectorCategoryVisible(v.category, visualization),
        );
        return (
          <section key={obj.objectId}>
            {many && (
              <button
                className="vector-object"
                aria-pressed={obj.objectId === selected}
                onClick={() => select(obj.objectId)}
              >
                <i style={{ background: OBJECT_COLOR_PALETTE[obj.colorToken].stroke }} />
                {String.fromCharCode(65 + i)} · {obj.label}
              </button>
            )}
            <div>
              {vectors.map((v) => {
                const [letter, sub] = v.symbol.replace(/[{}]/g, '').split('_');
                const value =
                  v.category === 'velocity_component_x'
                    ? v.components.x
                    : v.category === 'velocity_component_y'
                      ? v.components.y
                      : v.magnitude;
                const cap = arrows.some((a) => a.vector.id === v.id && a.isClamped);
                return (
                  <span
                    className="vector-reading"
                    key={v.id}
                    title={v.label + (cap ? ' · arrow length capped' : '')}
                  >
                    <span className="sr-only">{v.label} </span>
                    <b
                      style={{ color: v.category === 'acceleration' ? '#c9a2ff' : VECTOR_COLORS[v.category] }}
                    >
                      {letter}
                      {sub && <sub>{sub}</sub>}
                    </b>
                    {' ' +
                      (Math.abs(value) < 0.005 ? '0.00' : value.toFixed(2)) +
                      ' ' +
                      v.unit.replace('^2', '²')}
                    {cap ? ' (cap)' : ''}
                  </span>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
