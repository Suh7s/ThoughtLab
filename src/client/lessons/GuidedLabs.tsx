import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/LabIcons';
import { LabShade } from '../components/SimulationStage';
import { chapters, findLesson, forModel, lessons, type Lesson } from './catalog';
import { Preview } from './Illustration';
import { Study, type OpenExperiment } from './Study';
import type { ExperimentConfig } from '../../shared/index.js';
import type { Shared } from '../state/simulationLinks';
import { openScene } from './models';
import { LabReport } from './LabReport';
import { lessonLink, nextLesson, readProgress, recordProgress, type Result } from './investigation';
import './guided.css';

interface Props {
  start: string;
  insideLibrary: boolean;
  close: () => void;
  onMotion: (config: ExperimentConfig, original: ExperimentConfig, focusId: string) => void;
  onScene: (scene: Shared) => void;
}

export default function GuidedLabs({ start, close, onMotion, onScene, insideLibrary }: Props) {
  const openLab: OpenExperiment = (trial, before, progress) => {
    if (trial.subject.family === 'scene' && before.subject.family === 'scene') {
      onScene({ ...openScene(trial, progress), original: before.subject.setup });
    } else if (trial.subject.family === 'motion' && before.subject.family === 'motion') {
      onMotion(trial.subject.config, before.subject.config, trial.subject.focusId);
    }
  };
  const [progress, setProgress] = useState(readProgress);
  const [saved, setSaved] = useState(true);
  const [lesson, setLesson] = useState(() => findLesson(start) ?? forModel(start));
  const [record, setRecord] = useState<'blank' | Result>();
  const [query, setQuery] = useState('');
  const [chapter, setChapter] = useState('');
  const [copied, setCopied] = useState<'ok' | 'manual'>();
  const [confirm, setConfirm] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const [session, setSession] = useState(0);
  const [review, setReview] = useState(false);
  const hubScroll = useRef(0);
  const count = Object.keys(progress).length;
  const match = lessons.filter(
    (l) =>
      (!chapter || l.chapter === chapter) &&
      [l.title, l.chapter, l.model.name, l.goal, l.question, l.model.dial.label].some((text) =>
        text.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  const feature = !query.trim() && !chapter ? lessons.find((l) => !progress[l.id]) : undefined;
  const link = lessonLink(lesson?.id);
  const invalid = start !== 'all' && !findLesson(start) && !forModel(start);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    const el = ref.current!;
    // Keep the address bar current for standalone lesson links. Existing shared
    // experiments retain their own hash while the guided sheet is open.
    if(!location.hash||location.hash.startsWith('#guided')){
      const hash=lesson?'#guided='+lesson.id:'#guided';
      if(location.hash!==hash)history.replaceState(history.state,'',location.pathname+location.search+hash);
    }
    if (!lesson || record)
      el.querySelector<HTMLElement>('[data-guide-heading]')?.focus({ preventScroll: true });
    el.scrollTop = lesson ? 0 : hubScroll.current;
    setCopied(undefined);
    setConfirm(false);
  }, [lesson, record]);
  function navigate(next?: Lesson) {
    if (!lesson) hubScroll.current = ref.current?.scrollTop ?? 0;
    setReview(!!next && !!progress[next.id]);
    setLesson(next);
    setSession((v) => v + 1);
  }
  function save(result: Result) {
    if (!lesson) return;
    const update = { ...readProgress(), [lesson.id]: result };
    setSaved(recordProgress(update));
    setProgress(update);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied('ok');
    } catch {
      setCopied('manual');
    }
  }
  const hub = !lesson;
  return (
    <dialog
      ref={ref}
      className={'guided-sheet' + (record ? ' printing' : '')}
      aria-label="Guided labs"
      onCancel={(e) => {
        e.preventDefault();
        if (record) setRecord(undefined);
        else close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <article>
        {!insideLibrary && (
          <svg width={0} height={0} aria-hidden="true" style={{ position: 'absolute' }}>
            <defs>
              <LabShade />
            </defs>
          </svg>
        )}
        <header className="guided-bar">
          {hub ? (
            <h2 tabIndex={-1} data-guide-heading>
              <Icon name="compass" size={22} /> Guided labs
            </h2>
          ) : (
            <button
              className="guided-back"
              data-guide-heading
              onClick={() => (record ? setRecord(undefined) : navigate())}
            >
              <Icon name="left" />
              {record ? 'Back to lab' : 'All guided labs'}
            </button>
          )}
          <div>
            {lesson && !record && (
              <button onClick={() => setRecord('blank')} aria-label="Worksheet" title="Print a worksheet">
                <Icon name="print" size={17} />
                <span>Worksheet</span>
              </button>
            )}
            <button
              aria-label={copied === 'ok' ? 'Link copied' : 'Copy link'}
              title="Copy a link without my answers"
              onClick={copy}
            >
              <Icon name={copied === 'ok' ? 'check' : 'link'} size={17} />
              <span>{copied === 'ok' ? 'Copied' : 'Copy link'}</span>
            </button>
            <button className="guided-close" aria-label="Close guided labs" onClick={close}>
              <Icon name="close" size={19} />
            </button>
          </div>
        </header>
        {copied === 'manual' && (
          <label className="manual-link">
            Select and copy this link
            <input readOnly onFocus={(e) => e.currentTarget.select()} value={link} />
          </label>
        )}
        {!saved && (
          <p className="guided-alert" role="status">
            Browser storage is unavailable. Progress lasts until you reload.
          </p>
        )}
        {lesson ? (
          <>
            {record && <LabReport lesson={lesson} result={record === 'blank' ? undefined : record} />}
            <div hidden={!!record}>
              <Study
                key={session}
                lesson={lesson}
                result={review ? progress[lesson.id] : undefined}
                next={nextLesson(lesson, progress)}
                save={save}
                openLab={openLab}
                record={setRecord}
                navigate={navigate}
              />
            </div>
          </>
        ) : (
          <section className="guided-hub">
            {invalid && <p role="status">That lesson could not be found. Choose one below.</p>}
            <div className="hub-intro">
              <div>
                <h3>
                  {count === lessons.length
                    ? 'You explored every lab.'
                    : count
                      ? 'Keep exploring.'
                      : 'What will happen if…'}
                </h3>
                <p>Make a prediction. Test it in the lab. Explain what you saw.</p>
              </div>
              <div className="hub-progress">
                <span>
                  {count} of {lessons.length} complete
                </span>
                <progress max={lessons.length} value={count} aria-label="Completed labs" />
              </div>
            </div>
            {feature && (
              <button className="guided-feature" onClick={() => navigate(feature)}>
                <div>
                  <small>
                    {count ? 'Up next' : 'Start here'}　 /　 {feature.model.name}
                  </small>
                  <strong>{feature.title}</strong>
                  <p>{feature.goal}</p>
                  <span className="guided-primary">
                    Start lab <Icon name="right" size={17} />
                  </span>
                </div>
                <div className="guided-preview">
                  <Preview lesson={feature} />
                </div>
              </button>
            )}
            <div className="guided-search">
              <label>
                <Icon name="search" />
                <input
                  type="search"
                  aria-label="Search guided labs"
                  value={query}
                  placeholder="Find a guided lab"
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <select
                aria-label="Filter by topic"
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
              >
                <option value="">All topics</option>
                {chapters.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            {(query || chapter) && (
              <div role="status">
                {match.length} {match.length === 1 ? 'lab' : 'labs'} found{' '}
                <button
                  onClick={() => {
                    setChapter('');
                    setQuery('');
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
            {chapters.map((c) => {
              const cards = match.filter((l) => l.chapter === c && l !== feature);
              if (!cards.length) return null;
              return (
                <section className="guided-topic" key={c}>
                  <h3>{c}</h3>
                  <div className="guided-grid">
                    {cards.map((l) => (
                      <button className="lesson-card" key={l.id} onClick={() => navigate(l)}>
                        <div className="guided-preview">
                          <Preview lesson={l} />
                        </div>
                        <div>
                          <small>{l.model.name}</small>
                          <strong>{l.title}</strong>
                        </div>
                        {progress[l.id] && (
                          <span className="completed">
                            <Icon name="check" size={14} /> Complete
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
            <div className="guided-storage">
              {confirm ? (
                <>
                  <span>Clear all {count} saved lab results on this device?</span>
                  <div>
                    <button onClick={() => setConfirm(false)}>Cancel</button>
                    <button
                      onClick={() => {
                        setSaved(recordProgress({}));
                        setProgress({});
                        setConfirm(false);
                        ref.current?.scrollTo(0, 0);
                      }}
                    >
                      Clear results
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <span>Your progress stays in this browser. Shared links leave out your answers.</span>
                  {count > 0 && <button onClick={() => setConfirm(true)}>Reset progress</button>}
                </>
              )}
            </div>
          </section>
        )}
      </article>
    </dialog>
  );
}
