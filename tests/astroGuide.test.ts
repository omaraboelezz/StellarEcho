// tests/astroGuide.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASTRO_ASSET_URL,
  ASTRO_CONTEXTUAL_TIP_IDS,
  ASTRO_GUIDE_STORAGE_KEY,
  createDefaultAstroGuideState,
  hasSeenGuide,
  loadAstroGuideState,
  markGuideSeen,
  markWelcomeCompleted,
  resetAstroGuideState,
  tryTriggerContextualTip,
} from '../src/lib/astro/guideStore';
import { en } from '../src/i18n/en';
import { ar } from '../src/i18n/ar';

class MemoryStorage {
  private map = new Map<string, string>();

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

test('first-time visitors start with incomplete welcome state', () => {
  const storage = new MemoryStorage();
  const state = loadAstroGuideState(storage);

  assert.equal(ASTRO_ASSET_URL, '/images/astro.jpg');
  assert.deepEqual(state, createDefaultAstroGuideState());
  assert.equal(state.hasCompletedWelcome, false);
  assert.equal(state.completedAt, null);
  assert.deepEqual(state.seenGuideIds, []);
});

test('markWelcomeCompleted persists onboarding completion across simulated refreshes', () => {
  const storage = new MemoryStorage();
  const initial = loadAstroGuideState(storage);
  const completed = markWelcomeCompleted(initial, storage);

  assert.equal(completed.hasCompletedWelcome, true);
  assert.ok(typeof completed.completedAt === 'string' && completed.completedAt.length > 0);
  assert.ok(completed.seenGuideIds.includes('welcome'));

  // Simulated browser refresh
  const reloaded = loadAstroGuideState(storage);
  assert.equal(reloaded.hasCompletedWelcome, true);
  assert.equal(reloaded.completedAt, completed.completedAt);
  assert.deepEqual(reloaded.seenGuideIds, ['welcome']);
});

test('markGuideSeen records contextual guide IDs idempotently and persists', () => {
  const storage = new MemoryStorage();
  let state = markWelcomeCompleted(loadAstroGuideState(storage), storage);

  state = markGuideSeen(state, 'planet:mars', storage);
  state = markGuideSeen(state, 'planet:mars', storage);
  state = markGuideSeen(state, 'mission:apollo11', storage);

  assert.deepEqual(state.seenGuideIds, ['welcome', 'planet:mars', 'mission:apollo11']);

  const reloaded = loadAstroGuideState(storage);
  assert.deepEqual(reloaded.seenGuideIds, ['welcome', 'planet:mars', 'mission:apollo11']);
});

test('corrupt JSON and throwing storage degrade safely without uncaught exceptions', () => {
  const storage = new MemoryStorage();
  storage.setItem(ASTRO_GUIDE_STORAGE_KEY, '{not-valid-json');
  assert.deepEqual(loadAstroGuideState(storage), createDefaultAstroGuideState());

  const throwingStorage = {
    getItem() {
      throw new Error('Blocked');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('Blocked');
    },
  };

  const state = loadAstroGuideState(throwingStorage);
  assert.equal(state.hasCompletedWelcome, false);
  const completed = markWelcomeCompleted(state, throwingStorage);
  assert.equal(completed.hasCompletedWelcome, true);
  assert.deepEqual(resetAstroGuideState(throwingStorage), createDefaultAstroGuideState());
});

test('resetAstroGuideState clears persisted onboarding state', () => {
  const storage = new MemoryStorage();
  markWelcomeCompleted(loadAstroGuideState(storage), storage);
  assert.equal(loadAstroGuideState(storage).hasCompletedWelcome, true);

  const reset = resetAstroGuideState(storage);
  assert.equal(reset.hasCompletedWelcome, false);
  assert.equal(loadAstroGuideState(storage).hasCompletedWelcome, false);
});

test('English and Arabic Astro guide copy provides full welcome dialogue and CTA labels', () => {
  for (const dict of [en, ar]) {
    assert.ok(dict.astroGuide.name.trim().length > 0);
    assert.ok(dict.astroGuide.roleBadge.trim().length > 0);
    assert.equal(dict.astroGuide.welcomeParagraphs.length, 4);
    for (const p of dict.astroGuide.welcomeParagraphs) {
      assert.ok(p.trim().length > 0);
    }
    assert.ok(dict.astroGuide.startExploringCta.trim().length > 0);
    assert.ok(dict.astroGuide.continueExploringCta.trim().length > 0);
    assert.ok(dict.astroGuide.reopenButtonLabel.trim().length > 0);
    assert.ok(dict.astroGuide.reopenButtonTitle.trim().length > 0);
    assert.ok(dict.astroGuide.contextualBadge.trim().length > 0);
    assert.ok(dict.astroGuide.gotItCta.trim().length > 0);
    assert.ok(dict.astroGuide.dismissTipAria.trim().length > 0);

    assert.ok(dict.astroGuide.tips.firstPlanet('Mars').includes('Mars'));
    assert.ok(dict.astroGuide.tips.firstPlanet().length > 0);
    assert.ok(dict.astroGuide.tips.firstHologram('Apollo 11').includes('Apollo 11'));
    assert.ok(dict.astroGuide.tips.firstHologram().length > 0);
    assert.ok(dict.astroGuide.tips.firstMission('Moon').includes('Moon'));
    assert.ok(dict.astroGuide.tips.firstMission().length > 0);
    assert.ok(dict.astroGuide.tips.firstStory('Spirit').includes('Spirit'));
    assert.ok(dict.astroGuide.tips.firstStory().length > 0);
    assert.ok(dict.astroGuide.tips.firstQuiz('5/5').includes('5/5'));
    assert.ok(dict.astroGuide.tips.firstQuiz().length > 0);
  }
});

test('tryTriggerContextualTip fires each of the 5 exploration tips once and persists across reloads', () => {
  const storage = new MemoryStorage();
  let state = markWelcomeCompleted(loadAstroGuideState(storage), storage);

  const tipIds = Object.values(ASTRO_CONTEXTUAL_TIP_IDS);
  assert.equal(tipIds.length, 5);

  for (const tipId of tipIds) {
    assert.equal(hasSeenGuide(state, tipId), false);
    const first = tryTriggerContextualTip(state, tipId, storage);
    assert.equal(first.triggered, true);
    state = first.state;
    assert.equal(hasSeenGuide(state, tipId), true);

    // Repeating the same trigger must not fire again
    const second = tryTriggerContextualTip(state, tipId, storage);
    assert.equal(second.triggered, false);
  }

  // Simulated browser refresh preserves all seen contextual tips
  const reloaded = loadAstroGuideState(storage);
  for (const tipId of tipIds) {
    assert.equal(hasSeenGuide(reloaded, tipId), true);
    assert.equal(tryTriggerContextualTip(reloaded, tipId, storage).triggered, false);
  }
});
