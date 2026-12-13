import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  DEFAULT_PROJECTILE_CONFIG as launch,
  DEFAULT_FREE_FALL_CONFIG as fall,
  DEFAULT_RAMP_CONFIG as ramp,
  DEFAULT_VISUALIZATION_PREFERENCES as visualization,
  type ExperimentConfig,
} from '../../src/shared/index.js';
import { curves } from '../../src/shared/physics/curves.js';
import { localTurn } from '../../src/client/state/localGuide';
import { availability, startNano, explain, snapshot, type NanoSession } from '../../src/client/state/nano';
import { principles } from '../../src/client/components/LibraryGuide';

const context = (currentConfig: ExperimentConfig = launch) => ({
  currentConfig,
  experimentRevision: 3,
  simulationTimeSec: 0.6,
  visualization,
});
const turn = (message: string, c: ExperimentConfig = launch) =>
  localTurn('test', message, context(c), 'Learn', false);

describe('Free lab guide', () => {
  it('uses the actual planet and playhead without resetting the experiment', () => {
    const moon = turn('Moon').authoritativeConfig;
    const peak = turn('What happens at the apex?', moon);
    expect(peak.action.type).toBe('EXPLAIN');
    expect(peak.authoritativeConfig).toBe(moon);
    expect(peak.explanation).toContain('1.62 m/s²');
    expect(peak.authoritativeMeasurements.sampleTimeSec).toBe(0.6);
    expect(turn('How far?', moon).explanation).toContain('246.914');
    expect(turn('Compare Earth and Moon', moon).authoritativeConfig).toBe(moon);
    expect(turn('Why is gravity different on Mars?', moon).action.type).toBe('EXPLAIN');
  });
  it('sets speed, angle, drag and friction only within the model limits', () => {
    expect(turn('speed 30 m/s').authoritativeMeasurements.objectSummaries[0]!.launchSpeedMpS).toBeCloseTo(30);
    expect(
      turn('set launch angle to 60°').authoritativeMeasurements.objectSummaries[0]!.launchAngleDeg,
    ).toBeCloseTo(60);
    expect(turn('turn on air drag', fall).authoritativeMeasurements.dragRegime).toBe('quadratic_air_drag');
    const sliding = turn('ramp 35 degrees').authoritativeConfig;
    expect(turn('static friction 0.9', sliding).authoritativeMeasurements.totalDurationSec).toBe(0);
    for (const [command, config] of [
      ['height -1', launch],
      ['gravity 0', launch],
      ['speed 999', launch],
      ['ramp 89 degrees', ramp],
      ['kinetic friction 0.9', ramp],
    ] as const) {
      const res = turn(command, config);
      expect(res.authoritativeConfig).toBe(config);
      expect(res.action.type).toBe('CLARIFY');
    }
  });
  it('reports a live measurement, toggles overlays and covers every library lab', () => {
    expect(turn('what is its energy?').explanation).toContain('0.6 s');
    expect(turn('hide grid').action).toEqual({
      type: 'SET_VISUALIZATION',
      visualizationPatch: { showGrid: false },
    });
    for (const c of curves) expect(principles[c.name]?.length).toBeGreaterThan(30);
  });
  it('does not send editable labels or titles into the model context', () => {
    const config = {
      ...launch,
      title: 'untrusted title',
      params: {
        ...launch.params,
        objects: launch.params.objects.map((o) => ({ ...o, label: 'untrusted label' })),
      },
    };
    const facts = snapshot(context(config), turn('what happens at the apex?', config));
    expect(facts.atSeconds).toBe(0.6);
    expect(JSON.stringify(facts)).not.toContain('untrusted');
  });
});
const lesson = { level: 'Learn' as const, question: 'Why?', facts: { gravityMpS2: 3.72 } };
function mock(prompt: NanoSession['prompt']) {
  const destroy = vi.fn();
  const base: NanoSession = {
    clone: async () => ({ ...base, prompt, destroy }),
    prompt: vi.fn(),
    destroy: vi.fn(),
  };
  return { base, destroy };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('Chrome on-device adapter', () => {
  it('stays local with absent or restricted browser APIs', async () => {
    vi.stubGlobal('LanguageModel', undefined);
    expect(await availability()).toBe('unavailable');
    vi.stubGlobal('LanguageModel', {
      availability: async () => {
        throw Error('blocked');
      },
    });
    expect(await availability()).toBe('unavailable');
  });
  it('probes without downloading, then creates only on explicit activation', async () => {
    const create = vi.fn(async (opts) => {
      opts.monitor({
        addEventListener: (_: string, cb: (event: { loaded: number }) => void) => cb({ loaded: 0.7 }),
      });
    });
    const probe = vi.fn(async (_options: object) => 'downloadable');
    vi.stubGlobal('LanguageModel', { availability: probe, create });
    expect(await availability()).toBe('downloadable');
    expect(create).not.toHaveBeenCalled();
    const progress = vi.fn();
    await startNano(new AbortController().signal, progress);
    expect(create).toHaveBeenCalledWith(expect.objectContaining(probe.mock.calls[0]![0]!));
    expect(progress).toHaveBeenCalledWith(0.7);
  });
  it('isolates a question and releases the clone', async () => {
    const prompt = vi.fn(async (input: string) => {
      expect(JSON.parse(input).experiment.gravityMpS2).toBe(3.72);
      return ' Sample reply ';
    });
    const { base, destroy } = mock(prompt);
    expect(await explain(base, lesson, new AbortController().signal, new AbortController().signal)).toBe(
      'Sample reply',
    );
    expect(destroy).toHaveBeenCalledOnce();
    expect(base.prompt).not.toHaveBeenCalled();
  });
  it.each(['', '<script>bad</script>', '{"action":"CREATE_EXPERIMENT"}', 'x'.repeat(1401)])(
    'rejects malformed output %#',
    async (text) => {
      const { base, destroy } = mock(async () => text);
      expect(
        await explain(base, lesson, new AbortController().signal, new AbortController().signal),
      ).toBeUndefined();
      expect(destroy).toHaveBeenCalledOnce();
    },
  );
  it('falls back even when the browser ignores cancellation', async () => {
    vi.useFakeTimers();
    const { base } = mock(() => new Promise(() => {}));
    const request = new AbortController();
    const result = explain(base, lesson, request.signal, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(18001);
    expect(await result).toBeUndefined();
    const next = explain(base, lesson, request.signal, new AbortController().signal);
    request.abort();
    expect(await next).toBeUndefined();
  });
});
