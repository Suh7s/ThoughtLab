import { useContext, useEffect, useRef, useState } from 'react';
import { timelines, type Frame } from '../../shared/physics/labMotion.js';
import type { Level } from '../state/discovery';
import { DeviceControls, DeviceTutor } from './DeviceTutor';
import { fmt } from './scenes/Drawing';

export const principles: Record<string, string> = {
  Pendulum:
    'A longer string makes each swing take longer. Four times the length gives twice the period for small swings.',
  'Damped spring': 'Damping takes energy out of each bounce. Increase it and watch the peaks shrink faster.',
  'Cart collision':
    'The first cart rebounds when the target mass times the restitution coefficient exceeds the first cart’s mass. Total momentum stays constant.',
  'Circular motion':
    'Even at constant speed the direction keeps changing. Doubling speed makes the inward acceleration four times as large at the same radius.',
  'Planetary orbit':
    'A larger orbit means a longer trip at a lower speed. A heavier star shortens the year at a fixed radius.',
  'Sound wave':
    'Frequency counts cycles per second. In ten milliseconds you see one hundredth that many cycles.',
  Interference:
    'A crest can meet a trough and cancel it. Set the phase difference to 180° to see equal waves cancel.',
  Resonance:
    'A driving force timed near the natural rhythm can build up a large swing. More damping limits the peak.',
  'Doppler effect':
    'An approaching source sends each crest from a little closer. The crests arrive closer together in time, raising the pitch.',
  'DC circuit':
    'Double the voltage at fixed resistance and twice as much charge passes each second. Doubling resistance instead halves the current.',
  'Electric field':
    'Move twice as far from the charge and the field strength falls to a quarter. Changing the sign reverses the field.',
  'Magnetic force':
    'Only the part of the field perpendicular to the current contributes. A right angle gives the strongest force at fixed field strength.',
  'Converging lens':
    'The sharp image forms where the transmitted rays meet. Moving the object toward the focus pushes the image farther away.',
  'Concave mirror':
    'The sharp image forms where reflected rays meet. Moving the object toward the focus pushes the image farther from the mirror.',
  Refraction:
    'When light enters a higher-index material at an angle, it slows and bends toward the normal, the line perpendicular to the surface.',
  'Single slit':
    'A narrower opening spreads the light more. The central bright band runs between the first dark points on either side.',
  'Ideal gas':
    'At the same temperature, halving the volume doubles the pressure. The particles hit the walls more often per unit area.',
  Cooling:
    'Heat leaves faster when the temperature gap is large. Cooling slows as the drink approaches room temperature.',
  Entropy:
    'Expansion gives the particles more space to spread out. At constant temperature the entropy change depends on the ratio of the final and initial volumes.',
  'Photoelectric effect':
    'Shorter wavelengths carry more energy per photon. Electrons escape with positive kinetic energy once that energy exceeds the work function.',
  'Quantum well':
    'The peaks mark regions of high probability density. At a node the density vanishes. The area under the curve over a region gives its probability.',
  'Time dilation':
    'The moving clock measures less elapsed time than the lab frame between the same two ticks. The difference grows with relative speed.',
  Derivatives:
    'Move two points closer on the curve. The slope between them approaches the tangent slope, the derivative at that point.',
  'Vector addition':
    'Arrows cancel exactly when their lengths match and their directions are opposite. Try a second length of 1 m and an angle of 180°.',
  'Differential equations':
    'A fixed positive fractional rate makes larger amounts grow faster. A negative rate gives exponential decay.',
};

export function LibraryGuide({ frame, label, level }: { frame: Frame; label: string; level: Level }) {
  const nano = useContext(DeviceTutor);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<{ text: string; at: string; ai: boolean }>();
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);

  const { m, x, p, q, t, live, reading } = frame;
  const clock = timelines[m.name]!;
  const fixedX = clock.extra ? undefined : x;
  useEffect(() => {
    setAnswer(undefined);
    setBusy(false);
    return () => pending.current?.abort();
  }, [fixedX, p, q]);
  const principle = principles[m.name] ?? clock.hint;
  const time = fmt(t) + ' ' + clock.unit;
  const measurement =
    label + ' = ' + fmt(live) + ' · ' + reading[0] + ' = ' + fmt(reading[1]) + ' ' + reading[2];
  async function ask() {
    if (!question.trim() || busy) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    const query = question.trim();
    setQuestion('');
    const facts = {
      name: m.name,
      principle,
      time,
      measurement,
      scope: m.scope,
      formula: m.equation,
      inputs: { [m.x[0]]: x, [m.p[0]]: p, ...(clock.extra ? { [clock.extra[0]]: q } : {}) },
    };
    const text =
      nano?.status === 'active'
        ? await nano.ask({ level, question: query, facts }, controller.signal)
        : undefined;
    if (controller.signal.aborted) return;
    const fallback = /formula|equation|calculate|model|assum/i.test(query)
      ? m.equation + ' · ' + m.scope
      : /measure|read|value|now|time|period/i.test(query)
        ? measurement
        : principle + ' ' + clock.hint;
    setAnswer({ text: text ?? fallback, at: time, ai: !!text });
    setBusy(false);
  }
  return (
    <details className="library-guide">
      <summary>Lab guide</summary>
      <p>{principle}</p>
      <DeviceControls />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <input
          aria-label="Question about this lab"
          placeholder="Ask about this lab"
          value={question}
          maxLength={1000}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button disabled={busy || !question.trim()}>Ask</button>
      </form>
      <div role="status">
        {busy
          ? 'Thinking on your device…'
          : answer && (
              <>
                <small>
                  {answer.ai ? 'Gemini Nano' : 'Offline guide'} · {answer.at}
                </small>
                <p>{answer.text}</p>
              </>
            )}
      </div>
    </details>
  );
}
