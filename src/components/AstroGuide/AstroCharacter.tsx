// src/components/AstroGuide/AstroCharacter.tsx
// Shared Astro virtual character presentation with unified mood, size, animation state,
// visibility, dialogue hooks, and portrait/stage variants across StellarEcho.

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ASTRO_ASSET_URL } from '../../lib/astro/guideStore';
import type {
  AstroAnimationState,
  AstroCharacterVariant,
  AstroMood,
  AstroSize,
} from './types';

interface AstroCharacterProps {
  mood?: AstroMood;
  size?: AstroSize;
  variant?: AstroCharacterVariant;
  animationState?: AstroAnimationState;
  visible?: boolean;
  animateIdle?: boolean;
  dialogue?: string | readonly string[];
  priority?: boolean;
  alt?: string;
  className?: string;
}

function resolveAnimationState(
  mood: AstroMood,
  explicitState: AstroAnimationState | undefined,
  animateIdle: boolean,
  reducedMotion: boolean
): AstroAnimationState {
  if (!animateIdle || reducedMotion) return 'static';
  if (explicitState) return explicitState;
  if (mood === 'thinking') return 'thinking';
  if (mood === 'celebrating') return 'celebrating';
  if (mood === 'explaining') return 'speaking';
  return 'idle';
}

export default function AstroCharacter({
  mood = 'idle',
  size = 'lg',
  variant = 'stage',
  animationState,
  visible = true,
  animateIdle = true,
  dialogue,
  priority = false,
  alt = 'Astro, StellarEcho virtual space exploration guide',
  className = '',
}: AstroCharacterProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const effectiveAnim = resolveAnimationState(
    mood,
    animationState,
    animateIdle,
    prefersReducedMotion
  );

  const dialogueSummary = Array.isArray(dialogue) ? dialogue.join(' ') : dialogue;

  const stageAnimateMotion =
    effectiveAnim === 'static'
      ? undefined
      : effectiveAnim === 'celebrating'
        ? { y: [0, -10, -2, -8, 0], rotate: [-1.4, 1.4, -1, 1, -1.4] }
        : effectiveAnim === 'thinking'
          ? { y: [0, -4, 0], scale: [1, 1.02, 1] }
          : effectiveAnim === 'speaking'
            ? { y: [0, -6, 0], rotate: [-0.5, 0.5, -0.5] }
            : { y: [0, -8, 0], rotate: [-0.7, 0.7, -0.7] };

  const stageTransitionDuration =
    effectiveAnim === 'celebrating' ? 3.2 : effectiveAnim === 'thinking' ? 2.6 : 5.2;

  return (
    <AnimatePresence>
      {visible &&
        (variant === 'avatar' ? (
          <motion.span
            key="astro-avatar"
            data-astro-mood={mood}
            data-astro-anim={effectiveAnim}
            aria-description={typeof dialogueSummary === 'string' ? dialogueSummary : undefined}
            className={`astro-character-avatar astro-character-avatar--${size} astro-character--${mood} astro-anim--${effectiveAnim} ${className}`.trim()}
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9 }}
            animate={
              effectiveAnim === 'thinking'
                ? { opacity: 1, scale: [1, 1.05, 1] }
                : effectiveAnim === 'speaking' || effectiveAnim === 'celebrating'
                  ? { opacity: 1, scale: [1, 1.03, 1] }
                  : { opacity: 1, scale: 1 }
            }
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            transition={
              effectiveAnim === 'thinking' ||
              effectiveAnim === 'speaking' ||
              effectiveAnim === 'celebrating'
                ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
                : { duration: 0.25 }
            }
          >
            <img
              src={ASTRO_ASSET_URL}
              alt={alt}
              width={998}
              height={1024}
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              fetchPriority={priority ? 'high' : 'auto'}
              className="astro-character-avatar-img"
              draggable={false}
            />
          </motion.span>
        ) : (
          <motion.div
            key="astro-stage"
            data-astro-mood={mood}
            data-astro-anim={effectiveAnim}
            aria-description={typeof dialogueSummary === 'string' ? dialogueSummary : undefined}
            className={`astro-character-stage astro-character--${size} astro-character--${mood} astro-anim--${effectiveAnim} ${className}`.trim()}
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="astro-character-aura" aria-hidden="true" />
            <div className="astro-character-ring ring-outer" aria-hidden="true" />
            <div className="astro-character-ring ring-inner" aria-hidden="true" />

            <motion.div
              className="astro-character-float"
              animate={stageAnimateMotion}
              transition={
                stageAnimateMotion
                  ? {
                      duration: stageTransitionDuration,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }
                  : undefined
              }
              whileHover={prefersReducedMotion ? undefined : { scale: 1.02 }}
            >
              <div className="astro-character-frame">
                <img
                  src={ASTRO_ASSET_URL}
                  alt={alt}
                  width={998}
                  height={1024}
                  loading={priority ? 'eager' : 'lazy'}
                  decoding="async"
                  fetchPriority={priority ? 'high' : 'auto'}
                  className="astro-character-img"
                  draggable={false}
                />
                <div className="astro-character-vignette" aria-hidden="true" />
              </div>
              <div className="astro-character-base-glow" aria-hidden="true" />
            </motion.div>
          </motion.div>
        ))}
    </AnimatePresence>
  );
}
