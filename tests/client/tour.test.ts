import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { chapterAt, chapterHash, chapters, frameRate, tourFrames } from '../../src/client/showcase/chapters';
import { findLesson } from '../../src/client/lessons/catalog';
import { parseRun } from '../../src/client/state/discovery';
import { evaluateExperimentAtTime } from '../../src/shared/index.js';

describe('ThoughtLab tour', () => {
  it('changes chapters on the actual cut frame and never selects the next one early', () => {
    expect(tourFrames / frameRate).toBe(48);
    expect(chapters[0].frame).toBe(0);
    expect(new Set(chapters.map((c) => c.title)).size).toBe(chapters.length);
    chapters.forEach((chapter, i) => {
      expect(chapter.frame).toBeLessThan(tourFrames);
      expect(chapterAt(chapter.frame / frameRate)).toBe(chapter);
      if (i) expect(chapterAt((chapter.frame - 1) / frameRate)).toBe(chapters[i - 1]);
    });
    expect(chapterAt(48)).toBe(chapters.at(-1));
  });

  it('opens a supported guided lesson or a valid experiment for every chapter', () => {
    for (const chapter of chapters) {
      const hash = chapterHash(chapter);
      if (hash.startsWith('#guided=')) {
        const lesson = findLesson(hash.slice('#guided='.length));
        expect(lesson?.id).toBe(chapter.activity);
      } else {
        const run = parseRun(hash);
        expect(run?.config.familyId).toBe('projectile_motion');
        expect(run?.task).toBeTruthy();
      }
    }
  });

  it('reproduces the Earth and Moon figures shown in the video using the live model', () => {
    const { config, original } = parseRun(chapterHash(chapters.find((c) => c.activity === 'moon')!))!;
    const lunar = evaluateExperimentAtTime(config, 0).objectSummaries[0]!;
    const earth = evaluateExperimentAtTime(original!, 0).objectSummaries[0]!;
    expect(lunar.horizontalRangeM).toBeCloseTo(246.91, 2);
    expect(earth.horizontalRangeM).toBeCloseTo(40.77, 2);
    const peak = parseRun(chapterHash(chapters.find((c) => c.activity === 'peak')!))!;
    const body = evaluateExperimentAtTime(peak.config, earth.apexTimeSec).objects[0]!;
    expect(body.velocityMpS.x).toBeCloseTo(14.14, 2);
    expect(body.velocityMpS.y).toBeCloseTo(0, 6);
  });

  it('covers the whole film with continuous English captions', () => {
    const vtt = readFileSync('src/client/showcase/captions.vtt', 'utf8');
    const ranges = [...vtt.matchAll(/^00:(\d{2}\.\d{3}) --> 00:(\d{2}\.\d{3})$/gm)];
    expect(ranges).toHaveLength(14);
    let end = 0;
    for (const [, from, to] of ranges) {
      expect(Number(from)).toBe(end);
      expect(Number(to)).toBeGreaterThan(end);
      end = Number(to);
    }
    expect(end).toBe(tourFrames / frameRate);
  });
});
