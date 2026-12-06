// src/lib/storySync.ts
//
// Timestamp-based chapter & sentence synchronization, validation, and provisional timeline
// generation for landmarks whose narration audio has not yet been recorded/timed.

import type { Chapter, LandmarkStory, StorySegment } from '../data/landmarks';

export const DEFAULT_CHAPTER_TITLES = [
  'The mission',
  'Why here?',
  'What happened',
  'The end',
  'What it taught us',
  'Did you know?',
] as const;

export interface StorySyncState {
  /** Active chapter index, or -1 if `chapters` is empty. */
  chapterIndex: number;
  chapter: Chapter | null;
  /** Active segment index within `chapter.segments`, or -1 during a gap / before start. */
  segmentIndex: number;
  /** Strictly active segment (`start <= t < end`, or final segment on completion). Never premature. */
  segment: StorySegment | null;
  /** Most recently completed segment index within the active chapter, or -1. */
  previousSegmentIndex: number;
  previousSegment: StorySegment | null;
  /** True when no segment is strictly active at `currentTime` (and playback has not ended). */
  inGap: boolean;
  /** Seconds elapsed since the previous segment ended (or since chapter/timeline start). */
  gapDuration: number;
  /** Clamped 0..1 progress within the active chapter. */
  chapterProgress: number;
  /** True when `ended === true` or `currentTime` has reached the end of the final chapter. */
  isComplete: boolean;
}

export interface ChapterValidationIssue {
  chapterIndex: number;
  segmentIndex?: number;
  message: string;
}

export interface ChapterValidationResult {
  valid: boolean;
  issues: ChapterValidationIssue[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Splits narration prose into clean sentences while preserving abbreviations/numbers cleanly.
 * Supports English punctuation (`.`, `!`, `?`) and Arabic question marks (`؟`).
 */
export function splitIntoSentences(text: string): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  const parts = normalized
    .split(/(?<=[.!?؟])\s+(?=[A-Z0-9"'\u201C\u0600-\u06FF])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  return parts.length > 0 ? parts : [normalized];
}

function extractChapterTexts(story: LandmarkStory): string[][] {
  const factsSentences = story.facts
    .filter((f) => typeof f === 'string' && f.trim().length > 0)
    .flatMap((fact) => splitIntoSentences(fact));

  return [
    splitIntoSentences(story.mission),
    splitIntoSentences(story.why),
    splitIntoSentences(story.events),
    splitIntoSentences(story.fate),
    splitIntoSentences(story.science),
    factsSentences.length > 0 ? factsSentences : [''],
  ];
}

/**
 * Allocates monotonic timestamps across `[rangeStart, rangeEnd]` proportionally to text length.
 * Used for PROVISIONAL timelines (landmarks without audio) and localized text overlays aligned to
 * verified chapter boundaries.
 */
function allocateSegmentsInRange(
  sentences: string[],
  rangeStart: number,
  rangeEnd: number,
  targetGap: number
): StorySegment[] {
  const clean = sentences.map((s) => s.trim()).filter((s) => s.length > 0);
  if (clean.length === 0) return [];

  const start = round2(rangeStart);
  const end = round2(Math.max(start + 0.1, rangeEnd));
  const span = Math.max(0.1, end - start);

  if (clean.length === 1) {
    return [{ start, end, text: clean[0] }];
  }

  const gapCount = clean.length - 1;
  const maxTotalGap = span * 0.18;
  const gap = gapCount * targetGap > maxTotalGap ? maxTotalGap / gapCount : targetGap;
  const speakable = Math.max(0.1 * clean.length, span - gap * gapCount);

  const weights = clean.map((s) => Math.max(12, s.length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  const segments: StorySegment[] = [];
  let cursor = start;

  for (let i = 0; i < clean.length; i++) {
    const isLast = i === clean.length - 1;
    const segStart = round2(Math.max(cursor, start));
    let segEnd: number;

    if (isLast) {
      segEnd = end;
    } else {
      const share = (weights[i] / totalWeight) * speakable;
      const minRemaining = (clean.length - 1 - i) * (0.05 + gap);
      segEnd = round2(Math.min(end - minRemaining, Math.max(segStart + 0.05, segStart + share)));
    }

    if (segEnd <= segStart) {
      segEnd = round2(segStart + 0.05);
    }

    segments.push({
      start: segStart,
      end: segEnd,
      text: clean[i],
    });

    cursor = round2(segEnd + gap);
  }

  // Ensure the final segment closes cleanly at `end`
  const last = segments[segments.length - 1];
  if (last.end < end) {
    last.end = end;
  }

  return segments;
}

/**
 * PROVISIONAL timestamp generator for landmarks whose narration audio file has not yet been
 * recorded or timed. Clearly provisional: distributes speaking time proportionally across the
 * landmark's 6 story sections within `totalDuration` (`fallbackDuration`) with subtle inter-chapter
 * and intra-chapter pauses.
 */
export function buildProvisionalChapters(
  story: LandmarkStory,
  totalDuration: number,
  titles: readonly string[] = DEFAULT_CHAPTER_TITLES
): Chapter[] {
  const safeDuration = round2(Math.max(6, Number.isFinite(totalDuration) ? totalDuration : 60));
  const chapterSentences = extractChapterTexts(story);
  const nonEmptyChapters = chapterSentences
    .map((sents, idx) => ({
      title: titles[idx] ?? DEFAULT_CHAPTER_TITLES[idx] ?? `Chapter ${idx + 1}`,
      sentences: sents.filter((s) => s.length > 0),
    }))
    .filter((entry) => entry.sentences.length > 0);

  if (nonEmptyChapters.length === 0) return [];

  const chapterCount = nonEmptyChapters.length;
  const chapterGapCount = Math.max(0, chapterCount - 1);
  const totalSegmentGapCount = nonEmptyChapters.reduce(
    (sum, ch) => sum + Math.max(0, ch.sentences.length - 1),
    0
  );

  // Reserve up to 20% of total duration for natural breath pauses between sentences and chapters
  const desiredPauseBudget = chapterGapCount * 0.4 + totalSegmentGapCount * 0.2;
  const maxPauseBudget = safeDuration * 0.2;
  const pauseScale =
    desiredPauseBudget > maxPauseBudget && desiredPauseBudget > 0
      ? maxPauseBudget / desiredPauseBudget
      : 1;

  const chapterGap = 0.4 * pauseScale;
  const segmentGap = 0.2 * pauseScale;

  const totalPauseTime = chapterGapCount * chapterGap + totalSegmentGapCount * segmentGap;
  const speakableDuration = Math.max(chapterCount * 0.5, safeDuration - totalPauseTime);

  const chapterWeights = nonEmptyChapters.map((ch) =>
    ch.sentences.reduce((sum, s) => sum + Math.max(12, s.length), 0)
  );
  const totalWeight = chapterWeights.reduce((sum, w) => sum + w, 0);

  const chapters: Chapter[] = [];
  let cursor = 0;

  for (let i = 0; i < chapterCount; i++) {
    const ch = nonEmptyChapters[i];
    const isLastChapter = i === chapterCount - 1;
    const segCount = ch.sentences.length;
    const intraGaps = Math.max(0, segCount - 1) * segmentGap;
    const chSpeakTime = (chapterWeights[i] / totalWeight) * speakableDuration;

    const chStart = round2(cursor);
    const chTargetEnd = isLastChapter
      ? safeDuration
      : round2(Math.min(safeDuration - (chapterCount - 1 - i) * 0.3, chStart + chSpeakTime + intraGaps));

    const segments = allocateSegmentsInRange(ch.sentences, chStart, chTargetEnd, segmentGap);
    const actualStart = segments[0].start;
    const actualEnd = isLastChapter ? safeDuration : segments[segments.length - 1].end;
    if (isLastChapter && segments[segments.length - 1].end !== safeDuration) {
      segments[segments.length - 1].end = safeDuration;
    }

    chapters.push({
      start: actualStart,
      end: actualEnd,
      title: ch.title,
      segments,
    });

    cursor = round2(actualEnd + chapterGap);
  }

  return chapters;
}

/**
 * Aligns localized chapter titles and story sentences onto an existing landmark's audio-verified
 * chapter `[start, end]` timestamps so translated captions stay locked to the narration pacing.
 */
export function localizeChaptersToAudioTiming(
  chapters: Chapter[],
  story: LandmarkStory,
  titles?: readonly string[]
): Chapter[] {
  const localizedTexts = extractChapterTexts(story);
  return chapters.map((ch, idx) => {
    const title = titles?.[idx] ?? ch.title;
    const sentences = localizedTexts[idx];
    if (!sentences || sentences.length === 0) {
      return { ...ch, title };
    }
    const segments = allocateSegmentsInRange(sentences, ch.start, ch.end, 0.2);
    return {
      start: ch.start,
      end: ch.end,
      title,
      segments: segments.length > 0 ? segments : ch.segments,
    };
  });
}

/**
 * Validates that chapters and segments are monotonically ordered, non-overlapping, non-empty,
 * and logically consistent (optional `duration` verifies chapters do not exceed audio length).
 */
export function validateChapters(chapters: Chapter[], duration?: number): ChapterValidationResult {
  const issues: ChapterValidationIssue[] = [];
  const EPS = 1e-6;

  if (!Array.isArray(chapters) || chapters.length === 0) {
    issues.push({ chapterIndex: -1, message: 'Chapters array must be non-empty.' });
    return { valid: false, issues };
  }

  let prevChapterEnd = 0;

  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    if (!ch.title || !ch.title.trim()) {
      issues.push({ chapterIndex: i, message: 'Chapter title must not be empty.' });
    }
    if (!Number.isFinite(ch.start) || !Number.isFinite(ch.end)) {
      issues.push({ chapterIndex: i, message: 'Chapter start/end must be finite numbers.' });
      continue;
    }
    if (ch.start < 0) {
      issues.push({ chapterIndex: i, message: `Chapter start (${ch.start}) cannot be negative.` });
    }
    if (ch.end <= ch.start) {
      issues.push({
        chapterIndex: i,
        message: `Chapter end (${ch.end}) must be greater than start (${ch.start}).`,
      });
    }
    if (i > 0 && ch.start < prevChapterEnd - EPS) {
      issues.push({
        chapterIndex: i,
        message: `Chapter overlaps previous chapter (${ch.start} < ${prevChapterEnd}).`,
      });
    }
    if (duration !== undefined && Number.isFinite(duration) && ch.end > duration + 0.1) {
      issues.push({
        chapterIndex: i,
        message: `Chapter end (${ch.end}) exceeds audio/fallback duration (${duration}).`,
      });
    }

    if (!Array.isArray(ch.segments) || ch.segments.length === 0) {
      issues.push({ chapterIndex: i, message: 'Chapter must contain at least one segment.' });
    } else {
      let prevSegEnd = ch.start;
      for (let j = 0; j < ch.segments.length; j++) {
        const seg = ch.segments[j];
        if (!seg.text || !seg.text.trim()) {
          issues.push({
            chapterIndex: i,
            segmentIndex: j,
            message: 'Segment text must not be empty.',
          });
        }
        if (!Number.isFinite(seg.start) || !Number.isFinite(seg.end)) {
          issues.push({
            chapterIndex: i,
            segmentIndex: j,
            message: 'Segment start/end must be finite numbers.',
          });
          continue;
        }
        if (seg.end <= seg.start) {
          issues.push({
            chapterIndex: i,
            segmentIndex: j,
            message: `Segment end (${seg.end}) must be greater than start (${seg.start}).`,
          });
        }
        if (seg.start < ch.start - EPS || seg.end > ch.end + EPS) {
          issues.push({
            chapterIndex: i,
            segmentIndex: j,
            message: `Segment [${seg.start}, ${seg.end}] falls outside chapter [${ch.start}, ${ch.end}].`,
          });
        }
        if (j > 0 && seg.start < prevSegEnd - EPS) {
          issues.push({
            chapterIndex: i,
            segmentIndex: j,
            message: `Segment overlaps previous segment (${seg.start} < ${prevSegEnd}).`,
          });
        }
        prevSegEnd = seg.end;
      }
    }

    prevChapterEnd = ch.end;
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Resolves the active chapter, active sentence, chapter progress, and gap state for `currentTime`
 * (in seconds). Never returns a future sentence prematurely.
 */
export function resolveStorySync(
  chapters: Chapter[],
  currentTime: number,
  ended = false
): StorySyncState {
  if (!chapters || chapters.length === 0) {
    return {
      chapterIndex: -1,
      chapter: null,
      segmentIndex: -1,
      segment: null,
      previousSegmentIndex: -1,
      previousSegment: null,
      inGap: false,
      gapDuration: 0,
      chapterProgress: 0,
      isComplete: ended,
    };
  }

  const lastChapterIndex = chapters.length - 1;
  const lastChapter = chapters[lastChapterIndex];
  const t = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0;

  if (ended) {
    const lastSegIdx = lastChapter.segments.length - 1;
    const lastSeg = lastSegIdx >= 0 ? lastChapter.segments[lastSegIdx] : null;
    return {
      chapterIndex: lastChapterIndex,
      chapter: lastChapter,
      segmentIndex: lastSegIdx,
      segment: lastSeg,
      previousSegmentIndex: lastSegIdx,
      previousSegment: lastSeg,
      inGap: false,
      gapDuration: 0,
      chapterProgress: 1,
      isComplete: true,
    };
  }

  // Before the first chapter starts: show first chapter context without revealing future sentence
  if (t < chapters[0].start) {
    return {
      chapterIndex: 0,
      chapter: chapters[0],
      segmentIndex: -1,
      segment: null,
      previousSegmentIndex: -1,
      previousSegment: null,
      inGap: true,
      gapDuration: t,
      chapterProgress: 0,
      isComplete: false,
    };
  }

  // Identify active chapter without jumping ahead during inter-chapter gaps
  let chapterIndex = 0;
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    if (t >= ch.start) {
      chapterIndex = i;
    } else {
      break;
    }
  }

  const chapter = chapters[chapterIndex];
  const chapterSpan = Math.max(1e-6, chapter.end - chapter.start);
  const chapterProgress = Math.max(0, Math.min(1, (t - chapter.start) / chapterSpan));
  const isLastChapter = chapterIndex === lastChapterIndex;
  const isComplete = t >= lastChapter.end;

  // Find active segment inside `chapter.segments`, or most recently finished segment if in a gap
  let segmentIndex = -1;
  let segment: StorySegment | null = null;
  let previousSegmentIndex = -1;
  let previousSegment: StorySegment | null = null;

  for (let j = 0; j < chapter.segments.length; j++) {
    const seg = chapter.segments[j];
    const isFinalOverallSegment = isLastChapter && j === chapter.segments.length - 1;
    const inSegment = isFinalOverallSegment
      ? t >= seg.start && t <= seg.end
      : t >= seg.start && t < seg.end;

    if (inSegment) {
      segmentIndex = j;
      segment = seg;
      break;
    }

    if (t >= seg.end) {
      previousSegmentIndex = j;
      previousSegment = seg;
    }
  }

  const inGap = segment === null;
  const gapDuration = inGap
    ? previousSegment
      ? Math.max(0, t - previousSegment.end)
      : Math.max(0, t - chapter.start)
    : 0;

  return {
    chapterIndex,
    chapter,
    segmentIndex,
    segment,
    previousSegmentIndex,
    previousSegment,
    inGap,
    gapDuration,
    chapterProgress,
    isComplete,
  };
}

/** Formats seconds as `m:ss` (e.g., `0:00`, `0:52`, `1:25`). */
export function formatTimeSeconds(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
