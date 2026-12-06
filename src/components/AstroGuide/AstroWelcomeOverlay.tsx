// src/components/AstroGuide/AstroWelcomeOverlay.tsx
// Cinematic welcome & onboarding introduction hosted by Astro over the live 3D Solar System.

import { useEffect } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useLanguage } from '../../i18n/LanguageContext';
import type { ExplorationState } from '../../lib/streak';
import LanguageSwitcher from '../LanguageSwitcher';
import { StreakTrigger } from '../StreakPanel';
import AstroCharacter from './AstroCharacter';
import AstroDialoguePanel from './AstroDialoguePanel';

interface AstroWelcomeOverlayProps {
  mode: 'first-visit' | 'revisit';
  streakState: ExplorationState;
  onOpenStreak: () => void;
  onStartExploring: () => void;
  onDismiss?: () => void;
}

export default function AstroWelcomeOverlay({
  mode,
  streakState,
  onOpenStreak,
  onStartExploring,
  onDismiss,
}: AstroWelcomeOverlayProps) {
  const { isRtl, t } = useLanguage();
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (mode !== 'revisit' || !onDismiss) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onDismiss]);

  const primaryHandler = mode === 'revisit' && onDismiss ? onDismiss : onStartExploring;
  const primaryLabel =
    mode === 'revisit' ? t.astroGuide.continueExploringCta : t.astroGuide.startExploringCta;

  return (
    <motion.div
      className="interactive astro-welcome-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="astro-welcome-title"
      aria-label={t.astroGuide.welcomeDialogLabel}
      dir={isRtl ? 'rtl' : 'ltr'}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 1.02 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Top-right Streak & Language Switcher preserved from welcome ergonomics */}
      <div className="hero-topbar-right" dir="ltr">
        <StreakTrigger state={streakState} onClick={onOpenStreak} />
        <LanguageSwitcher />
      </div>

      <div className="astro-welcome-shell">
        <div className="hero-badge astro-welcome-brand">
          <img
            src="/favicon-64x64.png"
            alt="StellarEcho"
            width={22}
            height={22}
            decoding="async"
            className="hero-brand-logo"
          />
          <span>StellarEcho · {t.hero.eyebrow}</span>
        </div>

        <div className="astro-welcome-stage">
          <AstroCharacter
            size="lg"
            mood="welcoming"
            animationState="idle"
            dialogue={t.astroGuide.welcomeParagraphs}
            priority
            alt={t.astroGuide.characterAlt}
          />

          <AstroDialoguePanel
            eyebrow={t.astroGuide.roleBadge}
            paragraphs={t.astroGuide.welcomeParagraphs}
            primaryAction={{
              label: primaryLabel,
              onClick: primaryHandler,
            }}
            onDismiss={mode === 'revisit' ? onDismiss : undefined}
            dismissAriaLabel={t.astroGuide.closeGuideAria}
            pointerSide={isRtl ? 'right' : 'left'}
            isRtl={isRtl}
            titleId="astro-welcome-title"
          />
        </div>
      </div>
    </motion.div>
  );
}
