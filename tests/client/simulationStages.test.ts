import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SimulationLibrary } from '../../src/client/components/SimulationLibrary';
import { SimulationStage } from '../../src/client/components/SimulationStage';
import { curveFromHash, findSimulation } from '../../src/client/state/simulationLinks';
import { curves } from '../../src/shared/physics/curves.js';
import { defaults, frame, timelines } from '../../src/shared/physics/labMotion.js';

describe('Interactive lab scenes', () => {
  it('previews every experiment in the searchable gallery', () => {
    const html = renderToStaticMarkup(createElement(SimulationLibrary, {}));
    expect(html).toContain('Search simulations');
    expect(html).toContain('Filter by topic');
    expect(html.match(/viewBox="0 0 660 340"/g)).toHaveLength(curves.length);
    expect(html).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('opens a shared experiment directly at the saved time', () => {
    const initial = { index: 0, x: 1, p: 2, t: 1, q: 11 };
    const html = renderToStaticMarkup(createElement(SimulationLibrary, { initial }));
    expect(html).not.toContain('catalog-grid');
    expect(html).toContain('Pendulum simulation');
    expect(html).toContain('t = 1.00 s');
  });

  it('preserves existing links, validates new controls and rejects invalid selections', () => {
    expect(curveFromHash('#curve=0,1,2')).toEqual({ index: 0, x: 1, p: 2 });
    expect(curveFromHash('#curve=0,1,2,1,11')).toEqual({ index: 0, x: 1, p: 2, t: 1, q: 11 });
    for (const hash of [
      '#curve=0,1,2,11,1',
      '#curve=1,2,3,-1,1',
      '#curve=0,1,2,1,999',
      '#curve=25,0,0',
      '#curve=,0,0',
      '#curve=20,0.5,1.5',
    ]) {
      expect(curveFromHash(hash)).toBeUndefined();
    }
    expect(findSimulation('Launch on Mars')).toBeUndefined();
  });
  it.each(curves.map((m, i) => [m.name, m, i] as const))(
    '%s opens by name and animates independently of its graph',
    (name, m, i) => {
      expect(findSimulation('Open ' + name)?.index).toBe(i);
      const render = (t: number) =>
        renderToStaticMarkup(
          createElement(SimulationStage, {
            current: frame(m, defaults(m), t),
            layers: { Grid: true, Labels: true, Arrows: true, Guides: true, Original: true },
            help: 'Drag',
            relative: 0,
            range: 1,
            drag: () => {},
          }),
        );
      const start = render(0),
        later = render(timelines[name]!.end * 0.637);
      expect(later).toContain('sim-objects');
      expect(later).not.toMatch(/NaN|Infinity|undefined/);
      expect(later.replace(/<text.*?<\/text>/g, '')).not.toEqual(start.replace(/<text.*?<\/text>/g, ''));
    },
  );
});
