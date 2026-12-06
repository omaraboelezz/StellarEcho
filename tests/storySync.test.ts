// tests/storySync.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deepSpaceMissions,
  getChapters,
  hasVerifiedChapters,
  landmarks,
  type Chapter,
} from '../src/data/landmarks';
import { CinematicTimeline } from '../src/lib/CinematicTimeline';
import {
  buildProvisionalChapters,
  formatTimeSeconds,
  localizeChaptersToAudioTiming,
  resolveStorySync,
  validateChapters,
} from '../src/lib/storySync';
import { arLandmarks } from '../src/i18n/ar';

// Minimal HTMLAudioElement mock for deterministic Node testing of CinematicTimeline
class FakeAudio {
  static instances: FakeAudio[] = [];
  static nextMode: 'ok' | 'error' | 'autoplay_blocked' | 'deferred_metadata' = 'ok';
  static nextDuration = 52.35;

  src: string;
  preload = 'none';
  muted = false;
  readyState = 0;
  duration = NaN;
  currentTime = 0;
  paused = true;
  private listeners = new Map<string, Set<() => void>>();

  constructor(url = '') {
    this.src = url;
    FakeAudio.instances.push(this);
  }

  addEventListener(type: string, cb: () => void, opts?: { signal?: AbortSignal }) {
    if (opts?.signal?.aborted) return;
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(cb);
    opts?.signal?.addEventListener('abort', () => {
      set?.delete(cb);
    });
  }

  emit(type: string) {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const cb of [...set]) {
      cb();
    }
  }

  play(): Promise<void> {
    if (FakeAudio.nextMode === 'autoplay_blocked') {
      const err = new Error('Autoplay blocked');
      err.name = 'NotAllowedError';
      return Promise.reject(err);
    }
    if (FakeAudio.nextMode === 'error') {
      this.emit('error');
      const err = new Error('Media load failed');
      err.name = 'NotSupportedError';
      return Promise.reject(err);
    }

    this.paused = false;
    if (FakeAudio.nextMode === 'ok') {
      this.readyState = 4;
      this.duration = FakeAudio.nextDuration;
      this.emit('loadedmetadata');
      this.emit('canplay');
      this.emit('play');
      this.emit('playing');
    }
    return Promise.resolve();
  }

  pause() {
    this.paused = true;
    this.emit('pause');
  }

  triggerMetadata(duration: number) {
    this.readyState = 4;
    this.duration = duration;
    this.emit('loadedmetadata');
    this.emit('canplay');
    this.emit('play');
    this.emit('playing');
  }

  advanceTo(seconds: number) {
    this.currentTime = seconds;
    this.emit('timeupdate');
  }

  finish() {
    if (Number.isFinite(this.duration)) {
      this.currentTime = this.duration;
    }
    this.paused = true;
    this.emit('ended');
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

(globalThis as unknown as { Audio: typeof FakeAudio }).Audio = FakeAudio;

const allLandmarks = [...landmarks, ...deepSpaceMissions];

const VERIFIED_LANDMARK_SPECS: Record<
  string,
  { audioUrl: string; duration: number; segments: number }
> = {
  apollo11: { audioUrl: '/audio/apollo11.mp3', duration: 52.35, segments: 10 },
  lrv: { audioUrl: '/audio/Lunar Roving Vehicles (LRVs).mp3', duration: 89.55, segments: 8 },
  alsep: { audioUrl: '/audio/ALSEP Scientific Packages.mp3', duration: 98.77, segments: 8 },
  surveyor: { audioUrl: '/audio/Surveyor Landers (Surveyor 1\u20137).mp3', duration: 93.57, segments: 9 },
  sojourner: { audioUrl: '/audio/Sojourner Rover.mp3', duration: 96.91, segments: 8 },
  spirit: { audioUrl: '/audio/Spirit Rover (MER-A).mp3', duration: 61.47, segments: 8 },
  opportunity: { audioUrl: '/audio/Opportunity Rover (MER-B).mp3', duration: 62.43, segments: 8 },
  viking: { audioUrl: '/audio/Viking 1 & 2 Landers.mp3', duration: 102.69, segments: 9 },
  phoenix_insight: { audioUrl: '/audio/Phoenix & InSight Landers.mp3', duration: 110.68, segments: 10 },
  ingenuity: { audioUrl: '/audio/Ingenuity Mars Helicopter.mp3', duration: 87.8, segments: 8 },
};

test('all 18 landmarks migrate safely with valid timestamped chapters and segments', () => {
  assert.equal(allLandmarks.length, 18);

  for (const [id, spec] of Object.entries(VERIFIED_LANDMARK_SPECS)) {
    const landmark = allLandmarks.find((l) => l.id === id);
    assert.ok(landmark, `Missing landmark ${id}`);
    assert.equal(hasVerifiedChapters(landmark), true);
    assert.equal(landmark.audioUrl, spec.audioUrl);
    assert.equal(landmark.fallbackDuration, spec.duration);

    const chapters = getChapters(landmark);
    assert.equal(chapters.length, 6);
    const segmentCount = chapters.reduce((acc, c) => acc + c.segments.length, 0);
    assert.equal(segmentCount, spec.segments, `Unexpected segment count for ${id}`);
    assert.equal(chapters[chapters.length - 1].end, spec.duration);
  }

  for (const landmark of allLandmarks) {
    const chapters = getChapters(landmark);
    const result = validateChapters(chapters, landmark.fallbackDuration);
    assert.equal(
      result.valid,
      true,
      `Validation failed for ${landmark.id}: ${JSON.stringify(result.issues)}`
    );

    if (!(landmark.id in VERIFIED_LANDMARK_SPECS)) {
      assert.equal(hasVerifiedChapters(landmark), false);
    }
  }
});

test('validateChapters catches overlapping, out-of-bounds, negative, and empty ranges', () => {
  const valid: Chapter[] = [
    {
      start: 0,
      end: 5,
      title: 'Intro',
      segments: [{ start: 0, end: 5, text: 'Hello.' }],
    },
  ];
  assert.equal(validateChapters(valid, 5).valid, true);

  assert.equal(validateChapters([]).valid, false);
  assert.equal(
    validateChapters([
      { start: -1, end: 5, title: 'Bad', segments: [{ start: 0, end: 5, text: 'x' }] },
    ]).valid,
    false
  );
  assert.equal(
    validateChapters([
      { start: 0, end: 5, title: 'A', segments: [{ start: 0, end: 5, text: 'x' }] },
      { start: 4.5, end: 8, title: 'B', segments: [{ start: 4.5, end: 8, text: 'y' }] },
    ]).valid,
    false
  );
  assert.equal(
    validateChapters([
      { start: 0, end: 5, title: 'A', segments: [{ start: 0, end: 6, text: 'x' }] },
    ]).valid,
    false
  );
  assert.equal(
    validateChapters([
      {
        start: 0,
        end: 5,
        title: 'A',
        segments: [
          { start: 0, end: 3, text: 'x' },
          { start: 2.5, end: 5, text: 'y' },
        ],
      },
    ]).valid,
    false
  );
  assert.equal(validateChapters(valid, 4).valid, false);
});

test('resolveStorySync handles active sentences, gaps, pre-start, and never leaks future sentences', () => {
  const apollo = allLandmarks.find((l) => l.id === 'apollo11')!;
  const chapters = getChapters(apollo);

  // Start of chapter 0, segment 0
  let s = resolveStorySync(chapters, 0.0);
  assert.equal(s.chapterIndex, 0);
  assert.equal(s.segmentIndex, 0);
  assert.equal(s.inGap, false);
  assert.match(s.segment!.text, /Apollo 11 carried/);

  // Intra-chapter gap between segment 0 (ends 3.7) and segment 1 (starts 4.1)
  s = resolveStorySync(chapters, 3.9);
  assert.equal(s.chapterIndex, 0);
  assert.equal(s.segmentIndex, -1);
  assert.equal(s.segment, null);
  assert.equal(s.inGap, true);
  assert.equal(s.previousSegmentIndex, 0);
  assert.ok(Math.abs(s.gapDuration - 0.2) < 1e-6);

  // Inter-chapter gap between chapter 0 (ends 8.1) and chapter 1 (starts 8.6)
  s = resolveStorySync(chapters, 8.35);
  assert.equal(s.chapterIndex, 0);
  assert.equal(s.segment, null);
  assert.equal(s.inGap, true);
  assert.equal(s.previousSegmentIndex, 1);

  // Chapter 3 boundary
  s = resolveStorySync(chapters, 25.0);
  assert.equal(s.chapterIndex, 3);
  assert.equal(s.chapter!.title, 'The end');
  assert.equal(s.segmentIndex, 0);

  // Pre-start gap before chapter 0 starts
  const delayedChapters: Chapter[] = [
    {
      start: 2.0,
      end: 6.0,
      title: 'Opening',
      segments: [{ start: 2.0, end: 6.0, text: 'Delayed start.' }],
    },
  ];
  s = resolveStorySync(delayedChapters, 0.5);
  assert.equal(s.chapterIndex, 0);
  assert.equal(s.segment, null);
  assert.equal(s.inGap, true);
  assert.equal(s.chapterProgress, 0);

  // LRV intra-chapter gap and verified segments
  const lrv = allLandmarks.find((l) => l.id === 'lrv')!;
  const lrvChapters = getChapters(lrv);
  let lrvSync = resolveStorySync(lrvChapters, 51.6);
  assert.equal(lrvSync.chapterIndex, 3);
  assert.equal(lrvSync.segment, null);
  assert.equal(lrvSync.inGap, true);
  assert.equal(lrvSync.previousSegmentIndex, 0);

  lrvSync = resolveStorySync(lrvChapters, 52.5);
  assert.equal(lrvSync.chapterIndex, 3);
  assert.equal(lrvSync.segmentIndex, 1);
  assert.equal(lrvSync.segment!.text, 'All three rovers remain on the Moon.');

  lrvSync = resolveStorySync(lrvChapters, 79.0);
  assert.equal(lrvSync.chapterIndex, 5);
  assert.equal(lrvSync.segmentIndex, 1);
  assert.match(lrvSync.segment!.text, /^Eugene Cernan set the official lunar land-speed record/);

  // Viking & Phoenix/InSight verified gap and segment transitions
  const viking = allLandmarks.find((l) => l.id === 'viking')!;
  const vikingChapters = getChapters(viking);
  let vSync = resolveStorySync(vikingChapters, 39.4);
  assert.equal(vSync.chapterIndex, 2);
  assert.equal(vSync.inGap, true);
  assert.equal(vSync.previousSegmentIndex, 0);

  vSync = resolveStorySync(vikingChapters, 40.0);
  assert.equal(vSync.chapterIndex, 2);
  assert.equal(vSync.segmentIndex, 1);
  assert.match(vSync.segment!.text, /^Both landers used robotic scoop arms/);

  const phoenix = allLandmarks.find((l) => l.id === 'phoenix_insight')!;
  const phoenixChapters = getChapters(phoenix);
  let pSync = resolveStorySync(phoenixChapters, 77.3);
  assert.equal(pSync.chapterIndex, 4);
  assert.equal(pSync.inGap, true);
  assert.equal(pSync.previousSegmentIndex, 0);

  pSync = resolveStorySync(phoenixChapters, 78.0);
  assert.equal(pSync.chapterIndex, 4);
  assert.equal(pSync.segmentIndex, 1);
  assert.match(pSync.segment!.text, /^InSight detected more than 1,300 marsquakes/);
});

test('CinematicTimeline supports normal playback, pause/resume, forward/backward seek, and completion', async () => {
  FakeAudio.instances = [];
  FakeAudio.nextMode = 'ok';
  FakeAudio.nextDuration = 52.35;

  const apollo = allLandmarks.find((l) => l.id === 'apollo11')!;
  const chapters = getChapters(apollo);
  const timeline = new CinematicTimeline();

  let notifications = 0;
  const unsubscribe = timeline.subscribe(() => {
    notifications++;
  });

  timeline.start(apollo.audioUrl, apollo.fallbackDuration);
  await Promise.resolve();

  const audio = FakeAudio.instances[0];
  assert.ok(audio);
  assert.equal(timeline.status, 'playing');

  // Normal playback across segments and chapters
  audio.advanceTo(15.2);
  let sync = resolveStorySync(chapters, timeline.currentTime);
  assert.equal(sync.chapterIndex, 2);
  assert.equal(sync.segmentIndex, 0);
  assert.match(sync.segment!.text, /Eagle touched down on July 20, 1969/);

  // Pause & resume: update() must not advance time or emit while paused
  timeline.pause();
  assert.equal(timeline.status, 'paused');
  assert.equal(audio.paused, true);
  const countAfterPause = notifications;
  timeline.update(1.0);
  assert.equal(timeline.currentTime, 15.2);
  assert.equal(notifications, countAfterPause);

  timeline.resume();
  assert.equal(timeline.status, 'playing');
  assert.equal(audio.paused, false);

  // Forward seek to chapter 4 ("What it taught us", 32.55s)
  timeline.seekToTime(33.0);
  assert.equal(audio.currentTime, 33.0);
  sync = resolveStorySync(chapters, timeline.currentTime);
  assert.equal(sync.chapterIndex, 4);
  assert.match(sync.segment!.text, /laser reflector/);

  // Backward seek to 0: loading indicator must NOT reappear
  timeline.seekToTime(0);
  assert.equal(audio.currentTime, 0);
  assert.equal(timeline.snapshot().loading, false);
  sync = resolveStorySync(chapters, timeline.currentTime);
  assert.equal(sync.chapterIndex, 0);
  assert.equal(sync.segmentIndex, 0);

  // Audio completion
  audio.finish();
  assert.equal(timeline.status, 'ended');
  assert.equal(timeline.progress, 1);
  sync = resolveStorySync(chapters, timeline.currentTime, timeline.status === 'ended');
  assert.equal(sync.isComplete, true);
  assert.equal(sync.chapterIndex, 5);
  assert.equal(sync.segmentIndex, 1);

  // Restart detaches old audio listeners cleanly
  timeline.restart();
  await Promise.resolve();
  assert.equal(audio.listenerCount('error'), 0);
  assert.equal(audio.listenerCount('ended'), 0);
  assert.equal(timeline.status, 'playing');

  timeline.stop();
  unsubscribe();
});

test('CinematicTimeline applies deferred seek once loadedmetadata arrives', async () => {
  FakeAudio.instances = [];
  FakeAudio.nextMode = 'deferred_metadata';

  const apollo = allLandmarks.find((l) => l.id === 'apollo11')!;
  const timeline = new CinematicTimeline();
  timeline.start(apollo.audioUrl, apollo.fallbackDuration);
  await Promise.resolve();

  const audio = FakeAudio.instances[0];
  timeline.seekToTime(25.0);
  assert.equal(timeline.currentTime, 25.0);

  audio.triggerMetadata(52.35);
  assert.equal(audio.currentTime, 25.0);
  assert.equal(timeline.duration, 52.35);

  timeline.stop();
});

test('Missing audio falls back cleanly and multiple landmarks with distinct durations switch safely', async () => {
  FakeAudio.instances = [];
  FakeAudio.nextMode = 'error';

  const venera = allLandmarks.find((l) => l.id === 'venera13')!;
  const hubble = allLandmarks.find((l) => l.id === 'hubble')!;
  const lrv = allLandmarks.find((l) => l.id === 'lrv')!;
  const phoenix = allLandmarks.find((l) => l.id === 'phoenix_insight')!;
  assert.equal(venera.fallbackDuration, 80);
  assert.equal(hubble.fallbackDuration, 85);
  assert.equal(lrv.fallbackDuration, 89.55);
  assert.equal(phoenix.fallbackDuration, 110.68);

  const timeline = new CinematicTimeline();
  timeline.start(venera.audioUrl, venera.fallbackDuration);
  await Promise.resolve();

  assert.equal(timeline.snapshot().audioFailed, true);
  assert.equal(timeline.duration, 80);

  // Advance fallback clock for Venera 13 (80s)
  for (let i = 0; i < 40; i++) timeline.update(0.5); // 20s
  assert.equal(timeline.currentTime, 20);
  const veneraSync = resolveStorySync(getChapters(venera), timeline.currentTime);
  assert.ok(veneraSync.chapterIndex >= 1);

  // Switch to Hubble (85s) and verify Venera's audio instance cannot corrupt Hubble
  const oldAudio = FakeAudio.instances[0];
  timeline.start(hubble.audioUrl, hubble.fallbackDuration);
  await Promise.resolve();
  oldAudio.emit('ended');

  assert.equal(timeline.status, 'playing');
  assert.equal(timeline.duration, 85);
  assert.equal(timeline.currentTime, 0);

  // Advance Hubble to completion
  for (let i = 0; i < 170; i++) timeline.update(0.5);
  assert.equal(timeline.status, 'ended');
  assert.equal(timeline.progress, 1);

  timeline.stop();
});

test('Arabic localization aligns onto Apollo 11 verified audio timestamps and builds valid provisional chapters', () => {
  const apollo = allLandmarks.find((l) => l.id === 'apollo11')!;
  const baseChapters = getChapters(apollo);
  const arApollo = arLandmarks.apollo11;
  const localized = localizeChaptersToAudioTiming(
    baseChapters,
    arApollo.story,
    arApollo.chapterTitles
  );

  assert.equal(localized.length, baseChapters.length);
  for (let i = 0; i < baseChapters.length; i++) {
    assert.equal(localized[i].start, baseChapters[i].start);
    assert.equal(localized[i].end, baseChapters[i].end);
    assert.equal(localized[i].title, arApollo.chapterTitles[i]);
  }
  assert.equal(validateChapters(localized, 52.35).valid, true);

  const arSpirit = arLandmarks.spirit;
  const arProvisional = buildProvisionalChapters(arSpirit.story, 90, arSpirit.chapterTitles);
  assert.equal(validateChapters(arProvisional, 90).valid, true);
  assert.equal(formatTimeSeconds(52.35), '0:52');
  assert.equal(formatTimeSeconds(90), '1:30');
});
