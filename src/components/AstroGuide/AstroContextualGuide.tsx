// src/components/AstroGuide/AstroContextualGuide.tsx
// Non-intrusive contextual exploration tips hosted by Astro using the shared character
// and dialogue components.

import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useLanguage } from '../../i18n/LanguageContext';
import AstroCharacter from './AstroCharacter';
import AstroDialoguePanel from './AstroDialoguePanel';
import type { ActiveAstroTip, AstroContextualTipId, AstroMood } from './types';

interface AstroContextualGuideProps {
  tip: ActiveAstroTip | null;
  belowCinematicCard?: boolean;
  onDismiss: () => void;
}

const AUTO_DISMISS_MS = 12_000;

function getTipMood(id: AstroContextualTipId): AstroMood {
  return id === 'tip:first-quiz' ? 'celebrating' : 'explaining';
}

export default function AstroContextualGuide({
  tip,
  belowCinematicCard = false,
  onDismiss,
}: AstroContextualGuideProps) {
  const { isRtl, t } = useLanguage();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [isPaused, setIsPaused] = useState(false);

  // Reset hover pause whenever a new tip appears
  useEffect(() => {
    setIsPaused(false);
  }, [tip?.id, tip?.targetName]);

  // Auto-dismiss after 12s unless the user is hovering to finish reading
  useEffect(() => {
    if (!tip || isPaused) return undefined;
    const timer = window.setTimeout(onDismiss, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [tip, isPaused, onDismiss]);

  // Dismiss cleanly with Escape
  useEffect(() => {
    if (!tip) return undefined;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tip, onDismiss]);

  let messageText = '';
  if (tip) {
    switch (tip.id) {
      case 'tip:first-planet':
        messageText = t.astroGuide.tips.firstPlanet(tip.targetName);
        break;
      case 'tip:first-hologram':
        messageText = t.astroGuide.tips.firstHologram(tip.targetName);
        break;
      case 'tip:first-mission':
        messageText = t.astroGuide.tips.firstMission(tip.targetName);
        break;
      case 'tip:first-story':
        messageText = t.astroGuide.tips.firstStory(tip.targetName);
        break;
      case 'tip:first-quiz':
        messageText = t.astroGuide.tips.firstQuiz(tip.scoreText);
        break;
    }
  }

  const mood: AstroMood = tip ? getTipMood(tip.id) : 'idle';

  return (
    <AnimatePresence>
      {tip && (
        <motion.aside
          key={`${tip.id}-${tip.targetName ?? ''}`}
          className={`astro-contextual-guide ${belowCinematicCard ? 'below-cinematic-card' : ''}`.trim()}
          dir={isRtl ? 'rtl' : 'ltr'}
          aria-live="polite"
          aria-label={t.astroGuide.contextualBadge}
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.96 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="astro-contextual-inner">
            <AstroCharacter
              variant="stage"
              size="sm"
              mood={mood}
              animationState={mood === 'celebrating' ? 'celebrating' : 'speaking'}
              dialogue={messageText}
              alt={t.astroGuide.characterAlt}
            />

            <AstroDialoguePanel
              compact
              eyebrow={t.astroGuide.contextualBadge}
              paragraphs={[messageText]}
              primaryAction={{
                label: t.astroGuide.gotItCta,
                onClick: onDismiss,
              }}
              onDismiss={onDismiss}
              dismissAriaLabel={t.astroGuide.dismissTipAria}
              pointerSide={isRtl ? 'right' : 'left'}
              isRtl={isRtl}
            />
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
