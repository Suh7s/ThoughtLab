import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/LabIcons';
import type { Lesson } from './catalog';
import { format, quantize, type Trial } from './models';
import {
  challengeNote,
  correctPrediction,
  feedback,
  formatInput,
  formatValue,
  isSolved,
  type PickIndex,
  type Result,
} from './investigation';
import { duration, Illustration } from './Illustration';

type Phase = 'Predict' | 'Observe' | 'Try it' | 'Explain';
const phases: Phase[] = ['Predict', 'Observe', 'Try it', 'Explain'];
const order: PickIndex[] = [0, 1, 2];
const reduced = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export type OpenExperiment = (trial: Trial, before: Trial, progress: number) => void;

function Dial({
  lesson: l,
  trial,
  adjust,
}: {
  lesson: Lesson;
  trial: Trial;
  adjust: (input: number) => void;
}) {
  const d = l.model.dial;
  const display = formatInput(l, trial.input);
  const [draft, setDraft] = useState<string>();
  function commit() {
    if (draft !== undefined && draft.trim() && Number.isFinite(Number(draft))) adjust(Number(draft));
    setDraft(undefined);
  }
  return (
    <div className="study-dial">
      <div>
        {d.label}
        <label className="dial-number">
          <input
            type="number"
            aria-label={'Exact ' + d.label}
            inputMode="decimal"
            min={d.min}
            max={d.max}
            step={d.step}
            value={draft ?? trial.input}
            onChange={(e) => setDraft(e.currentTarget.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setDraft(undefined);
              }
            }}
          />
          {d.unit && <span>{d.unit}</span>}
        </label>
      </div>
      <div className="dial-row">
        <button
          type="button"
          aria-label={'Decrease ' + d.label}
          disabled={trial.input <= d.min}
          onClick={() => adjust(trial.input - d.step)}
        >
          <Icon name="minus" />
        </button>
        <input
          type="range"
          min={d.min}
          max={d.max}
          step={d.step}
          value={trial.input}
          aria-label={d.label}
          aria-valuetext={display}
          onChange={(e) => adjust(e.currentTarget.valueAsNumber)}
        />
        <button
          type="button"
          aria-label={'Increase ' + d.label}
          disabled={trial.input >= d.max}
          onClick={() => adjust(trial.input + d.step)}
        >
          <Icon name="plus" />
        </button>
      </div>
    </div>
  );
}

function TrialLog({ lesson: l, runs }: { lesson: Lesson; runs: Trial[] }) {
  return (
    <details className="study-detail">
      <summary>My trials ({runs.length})</summary>
      <div className="trial-rows">
        <table>
          <thead>
            <tr>
              <th>{l.model.dial.label}</th>
              <th>{l.model.measure}</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((t, i) => (
              <tr key={i}>
                <td>{formatInput(l, t.input)}</td>
                <td>{formatValue(l, t)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export function Study({
  lesson: l,
  result,
  next,
  save,
  navigate,
  openLab,
  record,
}: {
  lesson: Lesson;
  result?: Result;
  next?: Lesson;
  save: (r: Result) => void;
  navigate: (l?: Lesson) => void;
  openLab: OpenExperiment;
  record: (result: Result) => void;
}) {
  const [phase, setPhase] = useState<Phase>(result ? 'Explain' : 'Predict');
  const [answer, setAnswer] = useState<PickIndex>(result?.answer ?? 0);
  const [input, setInput] = useState(result?.input ?? l.to);
  const [progress, setProgress] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [runId, setRunId] = useState(0);
  const [baseView, setBaseView] = useState(false);
  const [attempts, setAttempts] = useState<Trial[]>([]);
  const [notice, setNotice] = useState('');
  const [hint, setHint] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const before = useMemo(() => l.model.run(l.from), [l]);
  const comparison = useMemo(() => l.model.run(l.to), [l]);
  const trial = useMemo(() => l.model.run(input), [l, input]);
  const prediction = correctPrediction(before, comparison);
  const predict = phase === 'Predict',
    observe = phase === 'Observe',
    trying = phase === 'Try it';
  const hasTarget = trying || phase === 'Explain';
  const active = predict || baseView ? before : trial;
  const dual = !predict && l.id === 'two-throws';
  const pair = !predict && l.id === 'falling-through-air';
  const reference = dual ? before : undefined;
  const end = duration(active, reference);
  const clockText =
    active.unit === '%' ? format(progress * 100, '%', 0) : format(progress * end, active.unit);
  const reducedMotion = reduced();

  // Wall time is for presentation. Labels and positions use only the model clock.
  useEffect(() => {
    if (!playing) return;
    if (!end) {
      setPlaying(false);
      setProgress(1);
      return;
    }
    let frame: number,
      last = performance.now(),
      elapsed = progress;
    const seconds = active.unit === 's' ? Math.max(1.6, Math.min(5, end)) : 3.8;
    function step(now: number) {
      elapsed = Math.min(1, elapsed + Math.min(80, now - last) / (seconds * 1000));
      last = now;
      setProgress(elapsed);
      if (elapsed >= 1) setPlaying(false);
      else frame = requestAnimationFrame(step);
    }
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // Restart the clock on a new trial or playback request. Scrubbing always pauses.
  }, [playing, active, end, runId]);
  useEffect(() => {
    const el = panel.current;
    if (el) {
      el.closest('dialog')?.scrollTo(0, 0);
      el.focus({ preventScroll: true });
    }
  }, [phase]);
  function run() {
    setRunId((n) => n + 1);
    setProgress(reducedMotion ? 1 : 0);
    setPlaying(!reducedMotion);
  }
  function adjust(n: number) {
    setBaseView(false);
    setInput(quantize(l.model.dial, n));
    setNotice('');
    setPlaying(false);
    setProgress(1);
  }
  function check() {
    setAttempts((r) => [trial, ...r.slice(0, 49)]);
    run();
    if (isSolved(l, trial)) {
      save({ answer, input });
      setPhase('Explain');
    } else setNotice(feedback(l, trial));
  }
  function again() {
    setHint(false);
    setBaseView(false);
    setPhase('Predict');
    setAttempts([]);
    adjust(l.to);
  }
  const current = phases.indexOf(phase);
  return (
    <section className="study">
      <header className="study-title">
        <div>
          <small>{l.model.name}</small>
          <h2>{l.title}</h2>
        </div>
        <ol aria-label="Lesson steps">
          {phases.map((name, i) => (
            <li
              key={name}
              aria-current={name === phase ? 'step' : undefined}
              className={i < current ? 'finished' : ''}
            >
              <span>{i < current ? <Icon name="check" size={14} /> : i + 1}</span>
              {name}
            </li>
          ))}
        </ol>
      </header>
      <div className="study-workbench">
        <div className="study-field">
          <div className="study-stage">
            <div className="study-stage-head">
              {predict ? (
                <span>
                  Original · {l.model.dial.label} · <b>{formatInput(l, l.from)}</b>
                </span>
              ) : dual || pair ? (
                <div className="study-legend">
                  <span>
                    {pair ? 'A · ' : 'Original · '}
                    {formatInput(l, l.from)}
                  </span>
                  <span>
                    {pair ? 'B · ' : trying ? 'Trial · ' : 'New · '}
                    {formatInput(l, trial.input)}
                  </span>
                </div>
              ) : (
                <div className="study-switch" aria-label="Compare the two setups">
                  <button
                    aria-pressed={baseView}
                    onClick={() => {
                      setBaseView(true);
                      run();
                    }}
                  >
                    Original · {formatInput(l, l.from)}
                  </button>
                  <button
                    aria-pressed={!baseView}
                    onClick={() => {
                      setBaseView(false);
                      run();
                    }}
                  >
                    New · {formatInput(l, trial.input)}
                  </button>
                </div>
              )}
            </div>
            <Illustration trial={active} reference={reference} progress={progress} target={hasTarget} />
            {end > 0 ? (
              <div className="study-play">
                <button
                  onClick={() => {
                    if (progress >= 1) setProgress(0);
                    setPlaying(!playing);
                  }}
                  aria-label={playing ? 'Pause lesson' : progress === 1 ? 'Replay lesson' : 'Play lesson'}
                >
                  {playing ? 'Ⅱ' : progress === 1 ? <Icon name="reset" size={17} /> : '▶'}
                  <span>{playing ? 'Pause' : progress === 1 ? 'Replay' : 'Play'}</span>
                </button>
                <input
                  type="range"
                  value={Math.round(progress * 1000)}
                  min="0"
                  max="1000"
                  aria-label="Lesson playback"
                  aria-valuetext={clockText}
                  onChange={(e) => {
                    setPlaying(false);
                    setProgress(e.currentTarget.valueAsNumber / 1000);
                  }}
                />
                <span>{clockText}</span>
              </div>
            ) : (
              <div className="held-note">At rest · static friction holds the block</div>
            )}
          </div>
          <div className="study-readings" aria-label="Measured outcomes">
            <span>{l.model.measure}</span>
            <div>
              {!predict && (
                <>
                  <span>{formatValue(l, before)}</span>
                  <Icon name="right" size={17} />
                </>
              )}
              <strong>{formatValue(l, predict ? before : trial)}</strong>
            </div>
          </div>
        </div>
        <section ref={panel} tabIndex={-1} className="study-panel" aria-label={phase}>
          {predict ? (
            <div className="study-content" key="predict">
              <small>Make a prediction</small>
              <h3>{l.question}</h3>
              <div className="study-choices">
                {order.map((i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setAnswer(i);
                      setPhase('Observe');
                      run();
                    }}
                  >
                    <span>{'ABC'[i]}</span>
                    {l.choices[i]}
                  </button>
                ))}
              </div>
              <p className="study-muted">Choose an answer to test it. No scores.</p>
            </div>
          ) : observe ? (
            <div className="study-content" key="observe">
              <small>
                {answer === prediction ? 'Your prediction matched' : 'What the experiment showed'}
              </small>
              <h3>{l.choices[prediction]}.</h3>
              {answer !== prediction && <p className="study-muted">You predicted “{l.choices[answer]}”.</p>}
              <p>{l.why}</p>
              <button
                className="guided-primary"
                onClick={() => {
                  setBaseView(false);
                  adjust(l.to);
                  setPhase('Try it');
                }}
              >
                Try it yourself <Icon name="right" />
              </button>
            </div>
          ) : trying ? (
            <div className="study-content" key="try">
              <small>Your challenge</small>
              <h3>{l.goal}</h3>
              <p className="study-muted">{challengeNote(l)}</p>
              <Dial lesson={l} trial={trial} adjust={adjust} />
              <button
                className="guided-primary"
                onClick={() => {
                  setBaseView(false);
                  check();
                }}
              >
                Test my setup <Icon name="right" />
              </button>
              <div role="status">{notice && <p className="study-feedback">{notice}</p>}</div>
              <button className="study-hint" aria-expanded={hint} onClick={() => setHint(!hint)}>
                <Icon name="challenge" size={16} />
                {hint ? 'Hide hint' : 'Get a hint'}
              </button>
              {hint && <p className="study-muted">{l.hint}</p>}
            </div>
          ) : (
            <div className="study-content" key="explain">
              <small className="completed">
                <Icon name="check" size={16} /> Challenge complete
              </small>
              <h3>
                {l.id === 'first-slip'
                  ? 'Held at ' + formatInput(l, input - 1) + ', sliding at ' + formatInput(l, input) + '.'
                  : formatInput(l, input) + ' gave you ' + formatValue(l, trial) + '.'}
              </h3>
              <p>{l.takeaway}</p>
              <button className="guided-primary" onClick={() => navigate(next)}>
                {next ? 'Next lab' : 'All labs complete'}
                <Icon name="right" />
              </button>
              {next && <p className="study-muted">{next.title}</p>}
              <div className="study-finish">
                <button
                  onClick={() => {
                    setPlaying(false);
                    record({ answer, input });
                  }}
                >
                  <Icon name="notebook" size={16} />
                  Lab report
                </button>
                <button onClick={again}>
                  <Icon name="reset" size={15} />
                  Retry
                </button>
              </div>
            </div>
          )}
          {attempts.length > 0 && <TrialLog lesson={l} runs={attempts} />}
          <details className="study-detail">
            <summary>Equation &amp; assumptions</summary>
            <div className="study-eq">{l.model.equation}</div>
            <p>{l.model.assumption}</p>
          </details>
        </section>
      </div>
      <footer className="study-footer">
        <span>{l.chapter}</span>
        <button onClick={() => openLab(active, before, progress)}>
          Open full lab <Icon name="right" size={16} />
        </button>
      </footer>
    </section>
  );
}
