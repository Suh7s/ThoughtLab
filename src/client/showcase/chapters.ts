import { challenge, runHash, VERSION, type Run } from '../state/discovery';

// Cut points use frames from the 30 fps master, so jumping never shows the previous scene.
export const frameRate = 30;
export const tourFrames = 1440;
export const chapters = [
  {
    frame: 0,
    title: 'Two throws, one landing',
    activity: 'two-throws',
    action: 'Try the two throws',
    text: 'At 20 m/s, throws at 30° and 60° both land 35.31 m away on level ground without air drag. The steeper throw stays up longer but moves sideways more slowly. At 66°, the ball lands at 30.3 m, inside the target zone.',
  },
  {
    frame: 409,
    title: 'Vectors at the peak',
    activity: 'peak',
    action: 'Inspect the vectors',
    text: 'At the top of a 45° throw, vertical velocity reaches zero. Horizontal velocity remains 14.14 m/s and gravity still accelerates the ball downward. Open Moments and choose Peak to inspect the arrows.',
  },
  {
    frame: 533,
    title: 'Gravity on the Moon',
    activity: 'moon',
    action: 'Compare Earth and Moon',
    text: 'The local guide changes gravity from 9.81 to 1.62 m/s². In a vacuum, the same 45° throw travels 246.91 m on the Moon, compared with 40.77 m on Earth.',
  },
  {
    frame: 639,
    title: 'When friction gives way',
    activity: 'first-slip',
    action: 'Test the ramp',
    text: 'With a static friction coefficient of 0.50, the block stays still at 26°. At 27° the downhill pull exceeds the maximum static friction. The block starts sliding.',
  },
  {
    frame: 817,
    title: 'A pendulum clock',
    activity: 'swing-time',
    action: 'Tune a pendulum',
    text: 'A bob swings back and forth. Change the length of its string to make one full swing take three seconds.',
  },
  {
    frame: 903,
    title: 'When waves cancel',
    activity: 'silence',
    action: 'Combine two waves',
    text: 'Two waves of equal amplitude and frequency shift 180° out of phase. Each crest meets a trough. Their sum at the observation point stays at zero.',
  },
  {
    frame: 1013,
    title: 'Bending light',
    activity: 'bend-light',
    action: 'Bend a light ray',
    text: 'A ray travels from air into a material with a refractive index of 1.5. The angle from the normal decreases from 30° to 19.47°.',
  },
  {
    frame: 1106,
    title: 'Experiments on a phone',
    activity: 'falling-through-air',
    action: 'Race two falling balls',
    text: 'A small chart stays visible above the controls as the angle changes. In the free fall experiment, two balls of equal size fall through air. The heavier ball lands first.',
  },
  {
    frame: 1200,
    title: 'From trials to a report',
    activity: 'two-throws',
    action: 'Start a lab report',
    text: 'A completed report compares the original throw, the changed throw and the learner’s solution. Add an explanation before printing or saving a PDF. The closing QR code opens all 28 guided labs.',
  },
] as const;

export type Chapter = (typeof chapters)[number];
export function chapterAt(seconds: number): Chapter {
  const frame = Math.floor(seconds * frameRate + 1e-6);
  let current: Chapter = chapters[0];
  for (const chapter of chapters) {
    if (chapter.frame > frame) break;
    current = chapter;
  }
  return current;
}

export function chapterHash({ activity }: Chapter) {
  if (activity !== 'moon' && activity !== 'peak') return '#guided=' + activity;
  const { before, after } = challenge('projectile_motion');
  const run: Run =
    activity === 'moon'
      ? {
          version: VERSION,
          mode: 'Learn',
          original: before,
          config: after,
          task: 'Compare the range on Earth and on the Moon. What changes when you switch planets?',
        }
      : {
          version: VERSION,
          mode: 'Learn',
          config: before,
          task: 'Turn on Vectors, open Moments and select Peak. Which velocity component reaches zero?',
        };
  return runHash(run);
}
