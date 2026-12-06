// src/lib/CinematicTimeline.ts
//
// Owns the narration <audio> element, a 0..1 `progress` value for camera choreography,
// and exact `currentTime` / `duration` (seconds) + event subscriptions for synchronized storytelling.
// - If audio plays: `currentTime` and `progress` track `audio.currentTime` / `audio.duration`.
// - If the file is missing / blocked: `currentTime` runs on a clock using `fallbackDuration`
//   so chapters, captions, and camera choreography continue working seamlessly.

export type TimelineStatus = 'idle' | 'playing' | 'paused' | 'ended';

export interface TimelineSnapshot {
  status: TimelineStatus;
  progress: number;
  currentTime: number;
  duration: number;
  muted: boolean;
  /** Browser refused to start audio (autoplay policy). */
  audioBlocked: boolean;
  /** File missing / unsupported. Captions-only mode. */
  audioFailed: boolean;
  /** Waiting for the audio file to start. */
  loading: boolean;
}

export class CinematicTimeline {
  status: TimelineStatus = 'idle';
  progress = 0;
  muted = false;

  private audio: HTMLAudioElement | null = null;
  private audioAbort: AbortController | null = null;
  private url?: string;
  private fallbackDuration = 90;
  private clock = 0;
  private waited = 0;
  private audioBlocked = false;
  private audioFailed = false;
  private audioStarted = false;
  private pendingSeekTime: number | null = null;
  private emitAccumulator = 0;
  private listeners = new Set<() => void>();

  /** Current playback timestamp in seconds. */
  get currentTime(): number {
    return this.clock;
  }

  /** Active narration duration in seconds (falls back to `fallbackDuration` until audio metadata loads). */
  get duration(): number {
    const a = this.audio;
    if (a && !this.audioFailed && Number.isFinite(a.duration) && a.duration > 0) {
      return a.duration;
    }
    return this.fallbackDuration;
  }

  /** Subscribe to timeline state changes (playback, seek, chapter/sentence boundaries, audio events). */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private syncFromAudio(a: HTMLAudioElement) {
    if (this.audio !== a || this.audioFailed) return;
    const dur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : this.fallbackDuration;
    const time = Number.isFinite(a.currentTime) && a.currentTime >= 0 ? Math.min(dur, a.currentTime) : 0;
    this.clock = time;
    this.progress = dur > 0 ? Math.max(0, Math.min(1, time / dur)) : 0;
    if (time > 0) {
      this.audioStarted = true;
    }
  }

  /** Call this directly inside a click handler so the browser allows autoplay. */
  start(url?: string, fallbackDuration = 90) {
    this.stop();
    this.url = url;
    this.fallbackDuration = Math.max(0.1, Number.isFinite(fallbackDuration) ? fallbackDuration : 90);
    this.clock = 0;
    this.waited = 0;
    this.progress = 0;
    this.audioBlocked = false;
    this.audioFailed = !url;
    this.audioStarted = false;
    this.pendingSeekTime = null;
    this.emitAccumulator = 0;
    this.status = 'playing';

    if (url) {
      const a = new Audio(url);
      const controller = new AbortController();
      const { signal } = controller;

      a.preload = 'auto';
      a.muted = this.muted;

      a.addEventListener(
        'loadedmetadata',
        () => {
          if (this.audio !== a) return;
          if (this.pendingSeekTime !== null && Number.isFinite(a.duration) && a.duration > 0) {
            const target = Math.max(0, Math.min(a.duration, this.pendingSeekTime));
            a.currentTime = target;
            this.pendingSeekTime = null;
          }
          this.syncFromAudio(a);
          this.emit();
        },
        { signal }
      );

      a.addEventListener(
        'canplay',
        () => {
          if (this.audio !== a) return;
          this.syncFromAudio(a);
          this.emit();
        },
        { signal }
      );

      a.addEventListener(
        'play',
        () => {
          if (this.audio !== a) return;
          this.audioBlocked = false;
          this.syncFromAudio(a);
          this.emit();
        },
        { signal }
      );

      a.addEventListener(
        'playing',
        () => {
          if (this.audio !== a) return;
          this.audioBlocked = false;
          this.audioStarted = true;
          this.syncFromAudio(a);
          this.emit();
        },
        { signal }
      );

      a.addEventListener(
        'pause',
        () => {
          if (this.audio !== a) return;
          this.emit();
        },
        { signal }
      );

      a.addEventListener(
        'timeupdate',
        () => {
          if (this.audio !== a || this.audioFailed || this.audioBlocked) return;
          this.syncFromAudio(a);
          this.emitAccumulator = 0;
          this.emit();
        },
        { signal }
      );

      const handleSeekEvent = () => {
        if (this.audio !== a || this.audioFailed) return;
        this.syncFromAudio(a);
        this.emitAccumulator = 0;
        this.emit();
      };

      a.addEventListener('seeking', handleSeekEvent, { signal });
      a.addEventListener('seeked', handleSeekEvent, { signal });

      a.addEventListener(
        'ended',
        () => {
          if (this.audio !== a) return;
          this.clock = this.duration;
          this.progress = 1;
          this.status = 'ended';
          this.emitAccumulator = 0;
          this.emit();
        },
        { signal }
      );

      a.addEventListener(
        'error',
        () => {
          if (this.audio !== a) return;
          this.audioFailed = true;
          this.pendingSeekTime = null;
          this.emit();
        },
        { signal }
      );

      this.audio = a;
      this.audioAbort = controller;

      a.play().catch((err) => {
        if (this.audio !== a) return;
        // NotAllowedError = autoplay blocked; anything else = bad or missing file
        if (err?.name === 'NotAllowedError') {
          this.audioBlocked = true;
        } else {
          this.audioFailed = true;
        }
        this.emit();
      });
    }

    this.emit();
  }

  restart() {
    this.start(this.url, this.fallbackDuration);
  }

  stop() {
    // Detach listeners before clearing `src` so teardown never fires spurious `error` events.
    if (this.audioAbort) {
      this.audioAbort.abort();
      this.audioAbort = null;
    }
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
    this.status = 'idle';
    this.progress = 0;
    this.clock = 0;
    this.waited = 0;
    this.audioBlocked = false;
    this.audioFailed = false;
    this.audioStarted = false;
    this.pendingSeekTime = null;
    this.emitAccumulator = 0;
    this.emit();
  }

  pause() {
    if (this.status !== 'playing') return;
    this.status = 'paused';
    this.audio?.pause();
    this.emit();
  }

  resume() {
    if (this.status !== 'paused') return;
    this.status = 'playing';
    if (this.audio && !this.audioFailed && !this.audioBlocked) {
      this.audio.play().catch((err) => {
        if (!this.audio) return;
        if (err?.name === 'NotAllowedError') {
          this.audioBlocked = true;
        } else {
          this.audioFailed = true;
        }
        this.emit();
      });
    }
    this.emit();
  }

  toggle() {
    if (this.status === 'playing') {
      this.pause();
    } else {
      this.resume();
    }
  }

  /** Jump directly to a timestamp in seconds along the active narration timeline. */
  seekToTime(seconds: number) {
    const dur = this.duration;
    const clamped = Math.max(0, Math.min(dur, Number.isFinite(seconds) ? seconds : 0));
    this.clock = clamped;
    this.progress = dur > 0 ? Math.max(0, Math.min(1, clamped / dur)) : 0;

    const a = this.audio;
    if (a && !this.audioFailed) {
      if (Number.isFinite(a.duration) && a.duration > 0) {
        a.currentTime = Math.min(a.duration, clamped);
        this.pendingSeekTime = null;
      } else {
        this.pendingSeekTime = clamped;
      }
    }

    if (clamped >= dur && dur > 0) {
      this.status = 'ended';
      a?.pause();
    } else if (this.status === 'ended' || this.status === 'idle') {
      this.status = 'paused';
    }

    this.emitAccumulator = 0;
    this.emit();
  }

  /** Jump to a normalized position (0..1) along the timeline. */
  seek(targetProgress: number) {
    const p = Math.max(0, Math.min(1, Number.isFinite(targetProgress) ? targetProgress : 0));
    this.seekToTime(p * this.duration);
    this.progress = p;
  }

  setMuted(m: boolean) {
    if (this.muted === m) return;
    this.muted = m;
    if (this.audio) this.audio.muted = m;
    this.emit();
  }

  /** Lets the user start sound after the browser blocked autoplay. */
  enableAudio() {
    const a = this.audio;
    if (!a) return;
    const dur = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : this.fallbackDuration;
    const targetTime = Math.max(0, Math.min(dur, this.clock));
    if (Number.isFinite(a.duration) && a.duration > 0) {
      a.currentTime = targetTime;
    } else {
      this.pendingSeekTime = targetTime;
    }
    a.play()
      .then(() => {
        if (this.audio !== a) return;
        this.audioBlocked = false;
        this.audioStarted = true;
        this.emit();
      })
      .catch(() => {
        if (this.audio !== a) return;
        this.audioFailed = true;
        this.emit();
      });
  }

  /** Called every frame by the camera controller. */
  update(delta: number) {
    if (this.status !== 'playing') return;
    const a = this.audio;

    if (a && !this.audioFailed && !this.audioBlocked) {
      const ready =
        a.readyState >= 2 &&
        Number.isFinite(a.duration) &&
        a.duration > 0 &&
        (this.audioStarted || a.currentTime > 0);

      if (ready) {
        this.audioStarted = true;
        this.clock = Math.min(a.duration, Math.max(0, a.currentTime));
        this.progress = Math.min(1, this.clock / a.duration);
        this.waited = 0;

        this.emitAccumulator += delta;
        if (this.emitAccumulator >= 0.05) {
          this.emitAccumulator = 0;
          this.emit();
        }
        return;
      }

      // Audio still buffering: hold the camera so image and voice stay in sync (give up after 8s)
      this.waited += delta;
      if (this.waited < 8) return;
      this.audioFailed = true;
      this.emit();
    }

    this.clock = Math.min(this.fallbackDuration, this.clock + delta);
    this.progress = Math.min(1, this.clock / this.fallbackDuration);

    if (this.progress >= 1) {
      this.status = 'ended';
      this.emitAccumulator = 0;
      this.emit();
      return;
    }

    this.emitAccumulator += delta;
    if (this.emitAccumulator >= 0.05) {
      this.emitAccumulator = 0;
      this.emit();
    }
  }

  snapshot(): TimelineSnapshot {
    return {
      status: this.status,
      progress: this.progress,
      currentTime: this.clock,
      duration: this.duration,
      muted: this.muted,
      audioBlocked: this.audioBlocked,
      audioFailed: this.audioFailed,
      loading:
        this.status === 'playing' &&
        !!this.audio &&
        !this.audioFailed &&
        !this.audioBlocked &&
        !this.audioStarted &&
        this.clock === 0,
    };
  }
}
