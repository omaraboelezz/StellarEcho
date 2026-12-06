// src/lib/astro/guideStore.ts
//
// Persistent onboarding & contextual guide state for Astro, StellarEcho's virtual guide.
// Safely handles SSR, restricted storage, and corrupt payloads.

import type { AstroContextualTipId } from '../../components/AstroGuide/types';

export const ASTRO_GUIDE_STORAGE_KEY = 'stellarecho_astro_guide_v1';
export const ASTRO_ASSET_URL = '/images/astro.jpg';

export const ASTRO_CONTEXTUAL_TIP_IDS = {
  firstPlanet: 'tip:first-planet',
  firstHologram: 'tip:first-hologram',
  firstMission: 'tip:first-mission',
  firstStory: 'tip:first-story',
  firstQuiz: 'tip:first-quiz',
} as const satisfies Record<string, AstroContextualTipId>;

export interface AstroGuideState {
  hasCompletedWelcome: boolean;
  completedAt: string | null;
  /** Extensible list of seen contextual guide IDs (sections, planets, missions, tips, facts). */
  seenGuideIds: string[];
}

export function createDefaultAstroGuideState(): AstroGuideState {
  return {
    hasCompletedWelcome: false,
    completedAt: null,
    seenGuideIds: [],
  };
}

function getReadableStorage(storage?: Pick<Storage, 'getItem'>): Pick<Storage, 'getItem'> | null {
  if (storage) return storage;
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
    try {
      return globalThis.localStorage;
    } catch {
      return null;
    }
  }
  return null;
}

function getWritableStorage(storage?: Pick<Storage, 'setItem'>): Pick<Storage, 'setItem'> | null {
  if (storage) return storage;
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
    try {
      return globalThis.localStorage;
    } catch {
      return null;
    }
  }
  return null;
}

function getRemovableStorage(
  storage?: Pick<Storage, 'removeItem'>
): Pick<Storage, 'removeItem'> | null {
  if (storage) return storage;
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
    try {
      return globalThis.localStorage;
    } catch {
      return null;
    }
  }
  return null;
}

export function loadAstroGuideState(
  storage?: Pick<Storage, 'getItem'>
): AstroGuideState {
  const store = getReadableStorage(storage);
  if (!store) return createDefaultAstroGuideState();

  try {
    const raw = store.getItem(ASTRO_GUIDE_STORAGE_KEY);
    if (!raw) return createDefaultAstroGuideState();
    const parsed = JSON.parse(raw) as Partial<AstroGuideState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return createDefaultAstroGuideState();
    }

    const seenGuideIds = Array.isArray(parsed.seenGuideIds)
      ? Array.from(
          new Set(parsed.seenGuideIds.filter((id): id is string => typeof id === 'string' && id.length > 0))
        )
      : [];

    return {
      hasCompletedWelcome: parsed.hasCompletedWelcome === true,
      completedAt: typeof parsed.completedAt === 'string' ? parsed.completedAt : null,
      seenGuideIds,
    };
  } catch {
    return createDefaultAstroGuideState();
  }
}

export function saveAstroGuideState(
  state: AstroGuideState,
  storage?: Pick<Storage, 'setItem'>
): void {
  const store = getWritableStorage(storage);
  if (!store) return;

  try {
    store.setItem(ASTRO_GUIDE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function markWelcomeCompleted(
  prev: AstroGuideState,
  storage?: Pick<Storage, 'setItem'>
): AstroGuideState {
  const seenGuideIds = prev.seenGuideIds.includes('welcome')
    ? prev.seenGuideIds
    : [...prev.seenGuideIds, 'welcome'];

  const next: AstroGuideState = {
    hasCompletedWelcome: true,
    completedAt: prev.completedAt ?? new Date().toISOString(),
    seenGuideIds,
  };
  saveAstroGuideState(next, storage);
  return next;
}

export function hasSeenGuide(state: AstroGuideState, guideId: string): boolean {
  return state.seenGuideIds.includes(guideId);
}

export function markGuideSeen(
  prev: AstroGuideState,
  guideId: string,
  storage?: Pick<Storage, 'setItem'>
): AstroGuideState {
  const cleanId = guideId.trim();
  if (!cleanId) return prev;
  if (prev.seenGuideIds.includes(cleanId)) return prev;

  const next: AstroGuideState = {
    ...prev,
    seenGuideIds: [...prev.seenGuideIds, cleanId],
  };
  saveAstroGuideState(next, storage);
  return next;
}

export function tryTriggerContextualTip(
  state: AstroGuideState,
  tipId: AstroContextualTipId,
  storage?: Pick<Storage, 'setItem'>
): { state: AstroGuideState; triggered: boolean } {
  if (hasSeenGuide(state, tipId)) {
    return { state, triggered: false };
  }
  return {
    state: markGuideSeen(state, tipId, storage),
    triggered: true,
  };
}

export function resetAstroGuideState(
  storage?: Pick<Storage, 'removeItem'>
): AstroGuideState {
  const store = getRemovableStorage(storage);
  if (store) {
    try {
      store.removeItem(ASTRO_GUIDE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return createDefaultAstroGuideState();
}
