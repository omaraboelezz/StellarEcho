// src/components/AstroGuide/AstroDialoguePanel.tsx
// Reusable speech-bubble / dialogue card paired with Astro across onboarding and contextual guides.

import { motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';

interface DialogueAction {
  label: string;
  onClick: () => void;
}

interface AstroDialoguePanelProps {
  eyebrow?: string;
  title?: string;
  paragraphs: readonly string[];
  primaryAction: DialogueAction;
  secondaryAction?: DialogueAction;
  onDismiss?: () => void;
  dismissAriaLabel?: string;
  pointerSide?: 'left' | 'right' | 'top' | 'none';
  compact?: boolean;
  isRtl?: boolean;
  titleId?: string;
}

export default function AstroDialoguePanel({
  eyebrow,
  title,
  paragraphs,
  primaryAction,
  secondaryAction,
  onDismiss,
  dismissAriaLabel = 'Close Astro guide',
  pointerSide = 'left',
  compact = false,
  isRtl = false,
  titleId,
}: AstroDialoguePanelProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.section
      className={`astro-dialogue-panel glass-panel interactive ${compact ? 'astro-dialogue-panel--compact' : ''}`.trim()}
      dir={isRtl ? 'rtl' : 'ltr'}
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
      transition={{ duration: 0.52, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
    >
      {pointerSide !== 'none' && (
        <span className={`astro-dialogue-tail tail-${pointerSide}`} aria-hidden="true" />
      )}

      {(eyebrow || onDismiss) && (
        <header className="astro-dialogue-header">
          <div className="astro-dialogue-eyebrow-wrap">
            <span className="astro-dialogue-status-dot" aria-hidden="true" />
            {eyebrow && <span className="astro-dialogue-eyebrow">{eyebrow}</span>}
          </div>

          {onDismiss && (
            <button
              type="button"
              className="astro-dialogue-close"
              onClick={onDismiss}
              aria-label={dismissAriaLabel}
            >
              <X size={16} />
            </button>
          )}
        </header>
      )}

      {title && (
        <h2 id={titleId} className="astro-dialogue-title">
          {title}
        </h2>
      )}

      <div className="astro-dialogue-body">
        {paragraphs.map((line, idx) => {
          const isLead = !compact && idx === 0;
          const isClosingPrompt =
            !compact && idx === paragraphs.length - 1 && paragraphs.length > 1;
          const lineClass = [
            'astro-dialogue-line',
            isLead ? 'astro-dialogue-line--lead' : '',
            isClosingPrompt ? 'astro-dialogue-line--prompt' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <motion.p
              key={`${idx}-${line.slice(0, 24)}`}
              id={isLead && !title ? titleId : undefined}
              className={lineClass}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.42,
                delay: prefersReducedMotion ? 0 : 0.14 + idx * 0.09,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              {line}
            </motion.p>
          );
        })}
      </div>

      <footer className="astro-dialogue-actions">
        <button
          type="button"
          onClick={primaryAction.onClick}
          className={
            compact
              ? 'astro-dialogue-compact-cta'
              : 'primary-cta astro-guide-cta'
          }
        >
          {!compact && <Compass size={18} />}
          <span>{primaryAction.label}</span>
          {!compact && (isRtl ? <ArrowLeft size={16} /> : <ArrowRight size={16} />)}
        </button>

        {secondaryAction && (
          <button
            type="button"
            onClick={secondaryAction.onClick}
            className="astro-dialogue-secondary-btn"
          >
            {secondaryAction.label}
          </button>
        )}
      </footer>
    </motion.section>
  );
}
