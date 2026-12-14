import { findLesson, lessons, type Lesson } from './catalog';
import { format, quantize, type Trial } from './models';

export type PickIndex = 0 | 1 | 2;
export interface Result {
  answer: PickIndex;
  input: number;
}
export type Progress = Partial<Record<string, Result>>;
const progressKey = 'thoughtlab.guided.v1';
const epsilon = 1e-8;

export function correctPrediction(before: Trial, after: Trial): PickIndex {
  const difference = after.value - before.value;
  return Math.abs(difference) < epsilon ? 1 : difference < 0 ? 0 : 2;
}

export function isSolved(lesson: Lesson, trial: Trial) {
  if (lesson.id === 'first-slip') return trial.end > 0 && lesson.model.run(trial.input - 1).end === 0;
  if (lesson.id === 'resonance' && trial.input >= 3) return false;
  return Math.abs(trial.value - lesson.target) <= lesson.tolerance + epsilon;
}

export function formatInput(l: Lesson, n: number) {
  return format(n, l.model.dial.unit, 3);
}
export function formatValue(l: Lesson, trial: Trial) {
  if (l.id === 'first-slip' && !trial.end) return 'Held';
  const precision = l.tolerance > 0 && l.tolerance < 0.01 ? 3 : 2;
  // Avoid a rounded value looking like a hit just outside the tolerance.
  const rounded = Number(trial.value.toFixed(precision));
  const edge =
    Math.abs(rounded - l.target) <= l.tolerance + epsilon &&
    Math.abs(trial.value - l.target) > l.tolerance + epsilon;
  return format(trial.value, l.model.unit, edge ? precision + 2 : precision);
}
export function challengeNote(l: Lesson) {
  if (l.id === 'first-slip') return 'One degree lower must hold the block.';
  return l.tolerance
    ? 'Within ±' + format(l.tolerance, l.model.unit, 3) + ' of the target.'
    : 'Aim for an exact match.';
}
export function feedback(l: Lesson, trial: Trial) {
  if (l.id === 'first-slip')
    return trial.end === 0
      ? 'The block is still held. Tilt the ramp a little more.'
      : 'It slides at ' + formatInput(l, trial.input - 1) + ' too. Try a lower angle.';
  if (l.id === 'resonance' && trial.input >= 3)
    return 'Look on the lower-frequency side of the peak, below 3 rad/s.';
  const diff = trial.value - l.target;
  const distance = Math.abs(diff);
  const difference =
    distance < 0.001
      ? 'Less than ' + format(0.001, l.model.unit, 3)
      : format(distance, l.model.unit, distance < 0.1 ? 4 : 2);
  return (
    difference +
    (l.id === 'two-throws'
      ? diff > 0
        ? ' past the target.'
        : ' short of the target.'
      : diff > 0
        ? ' above the target.'
        : ' below the target.')
  );
}
export function nextLesson(lesson: Lesson, progress: Progress) {
  const index = lessons.indexOf(lesson);
  const order = lessons.slice(index + 1).concat(lessons.slice(0, index));
  return order.find((l) => !progress[l.id]);
}
export function parseProgress(raw: string | null): Progress {
  const safe: Progress = {};
  if (!raw || raw.length > 10000) return safe;
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return safe;
    for (const [id, result] of Object.entries(data)) {
      const l = findLesson(id);
      if (!l || !result || ![0, 1, 2].includes(result.answer) || !Number.isFinite(result.input)) continue;
      if (quantize(l.model.dial, result.input) !== result.input || !isSolved(l, l.model.run(result.input)))
        continue;
      safe[id] = { input: result.input, answer: result.answer };
    }
  } catch {
    return {};
  }
  return safe;
}
// Keep this tab usable even when private browsing or a quota blocks storage.
let temporary: Progress = {};
export function readProgress() {
  try {
    return { ...parseProgress(localStorage.getItem(progressKey)), ...temporary };
  } catch {
    return temporary;
  }
}
export function recordProgress(progress: Progress) {
  try {
    localStorage.setItem(progressKey, JSON.stringify(progress));
    temporary = {};
    return true;
  } catch {
    temporary = progress;
    return false;
  }
}
export function lessonLink(slug?: string) {
  return location.origin + location.pathname + '#guided' + (slug ? '=' + slug : '');
}
