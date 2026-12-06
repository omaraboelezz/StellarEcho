// src/components/AstroGuide/types.ts
// Shared scalable types for Astro's unified character identity across StellarEcho.

export type AstroMood = 'welcoming' | 'idle' | 'explaining' | 'thinking' | 'celebrating';
export type AstroSize = 'sm' | 'md' | 'lg';
export type AstroAnimationState = 'idle' | 'speaking' | 'thinking' | 'celebrating' | 'static';
export type AstroCharacterVariant = 'stage' | 'avatar';
export type AstroContextKind = 'welcome' | 'section' | 'planet' | 'mission' | 'tip' | 'fact';

export type AstroContextualTipId =
  | 'tip:first-planet'
  | 'tip:first-hologram'
  | 'tip:first-mission'
  | 'tip:first-story'
  | 'tip:first-quiz';

export interface ActiveAstroTip {
  id: AstroContextualTipId;
  /** Entity ID or display name (resolved dynamically to localized name when rendered). */
  targetName?: string;
  /** Optional score label for quiz completion celebrations (e.g. "5/5"). */
  scoreText?: string;
}

export interface AstroGuideMessage {
  id: string;
  context: AstroContextKind;
  eyebrow?: string;
  title?: string;
  paragraphs: string[];
  ctaLabel: string;
  mood?: AstroMood;
}
