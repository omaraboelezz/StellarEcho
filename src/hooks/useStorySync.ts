// src/hooks/useStorySync.ts
//
// Subscribes to `CinematicTimeline` events and resolves the active chapter + sentence
// without polling intervals or redundant React re-renders.

import { useEffect, useState } from 'react';
import type { Chapter } from '../data/landmarks';
import type { CinematicTimeline, TimelineSnapshot } from '../lib/CinematicTimeline';
import { resolveStorySync, type StorySyncState } from '../lib/storySync';

export interface UseStorySyncResult {
  snapshot: TimelineSnapshot;
  sync: StorySyncState;
}

const GAP_REST_THRESHOLD_SECONDS = 1.0;

function computeState(timeline: CinematicTimeline, chapters: Chapter[]): UseStorySyncResult {
  const snapshot = timeline.snapshot();
  const sync = resolveStorySync(chapters, snapshot.currentTime, snapshot.status === 'ended');
  return { snapshot, sync };
}

function hasVisibleChange(prev: UseStorySyncResult, next: UseStorySyncResult): boolean {
  const ps = prev.snapshot;
  const ns = next.snapshot;

  if (
    ps.status !== ns.status ||
    ps.muted !== ns.muted ||
    ps.audioBlocked !== ns.audioBlocked ||
    ps.audioFailed !== ns.audioFailed ||
    ps.loading !== ns.loading
  ) {
    return true;
  }

  const py = prev.sync;
  const ny = next.sync;

  if (
    py.chapterIndex !== ny.chapterIndex ||
    py.segmentIndex !== ny.segmentIndex ||
    py.previousSegmentIndex !== ny.previousSegmentIndex ||
    py.inGap !== ny.inGap ||
    py.isComplete !== ny.isComplete
  ) {
    return true;
  }

  // Trigger a single transition when a short breath pause becomes a longer silent interlude
  if ((py.gapDuration <= GAP_REST_THRESHOLD_SECONDS) !== (ny.gapDuration <= GAP_REST_THRESHOLD_SECONDS)) {
    return true;
  }

  if (
    Math.floor(ps.currentTime) !== Math.floor(ns.currentTime) ||
    Math.floor(ps.duration) !== Math.floor(ns.duration)
  ) {
    return true;
  }

  if (
    Math.round(ps.progress * 250) !== Math.round(ns.progress * 250) ||
    Math.round(py.chapterProgress * 100) !== Math.round(ny.chapterProgress * 100)
  ) {
    return true;
  }

  return false;
}

export function useStorySync(
  timeline: CinematicTimeline,
  chapters: Chapter[],
  suspended = false
): UseStorySyncResult {
  const [state, setState] = useState<UseStorySyncResult>(() => computeState(timeline, chapters));

  useEffect(() => {
    const syncNow = () => {
      const next = computeState(timeline, chapters);
      setState((prev) => (hasVisibleChange(prev, next) ? next : prev));
    };

    syncNow();
    if (suspended) return undefined;

    return timeline.subscribe(syncNow);
  }, [timeline, chapters, suspended]);

  return state;
}
