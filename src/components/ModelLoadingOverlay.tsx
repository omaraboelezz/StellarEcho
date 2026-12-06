// src/components/ModelLoadingOverlay.tsx
// Compact, non-blocking 3D model loading indicator with planet preview, real byte-streaming
// progress (no fake percentages), decoding phase, and retry recovery on error.

import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Cpu, RotateCcw } from 'lucide-react';
import type { Landmark } from '../data/landmarks';
import { bodyVisuals } from '../data/planetVisuals';
import { useModelAsset } from '../hooks/useModelAsset';
import { useLanguage } from '../i18n/LanguageContext';

interface ModelLoadingOverlayProps {
  landmark: Landmark | undefined;
  isCinematic?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ModelLoadingOverlay({
  landmark,
  isCinematic = false,
}: ModelLoadingOverlayProps) {
  const { isRtl, t } = useLanguage();
  // Read-only observer (`enabled = false`); EquipmentSite owns acquire/abort lifecycle.
  const { snapshot, retry } = useModelAsset(landmark?.modelUrl, false);

  const visible =
    Boolean(landmark?.modelUrl) &&
    snapshot !== null &&
    (snapshot.status === 'loading' ||
      snapshot.status === 'decoding' ||
      snapshot.status === 'error');

  const previewTexture = landmark ? bodyVisuals[landmark.bodyId]?.map.low : undefined;
  const hasDeterminateProgress =
    snapshot?.status === 'loading' &&
    snapshot.progress !== null &&
    snapshot.totalBytes !== null &&
    snapshot.totalBytes > 0;
  const pct = hasDeterminateProgress ? Math.round(snapshot!.progress! * 100) : null;

  return (
    <AnimatePresence>
      {visible && landmark && snapshot && (
        <motion.div
          key={`model-loader-${landmark.id}`}
          initial={{ opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.96 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className={`model-loading-hud glass-panel interactive ${isCinematic ? 'in-cinematic' : ''}`}
          dir={isRtl ? 'rtl' : 'ltr'}
          role="status"
          aria-live="polite"
        >
          <div className="model-loading-row">
            {/* Lightweight preview thumbnail using the already-loaded 2K planet map */}
            <div
              className="model-loading-preview"
              style={
                previewTexture
                  ? { backgroundImage: `url(${previewTexture})` }
                  : undefined
              }
              aria-hidden="true"
            >
              {snapshot.status === 'error' ? (
                <AlertTriangle size={16} color="#f87171" />
              ) : (
                <Cpu size={16} color="#67b7ff" className="model-loading-spin-icon" />
              )}
            </div>

            <div className="model-loading-meta">
              <div className="model-loading-name">{landmark.name}</div>
              <div className="model-loading-status">
                {snapshot.status === 'error'
                  ? snapshot.error || t.modelLoader.errorTitle
                  : snapshot.status === 'decoding'
                    ? t.modelLoader.decodingLabel
                    : hasDeterminateProgress
                      ? `${pct}% · ${formatBytes(snapshot.loadedBytes)} / ${formatBytes(snapshot.totalBytes!)}`
                      : snapshot.loadedBytes > 0
                        ? `${t.modelLoader.streamingLabel} (${formatBytes(snapshot.loadedBytes)})`
                        : t.modelLoader.streamingLabel}
              </div>
            </div>

            {snapshot.status === 'error' && (
              <button
                type="button"
                onClick={retry}
                className="model-loading-retry-btn"
              >
                <RotateCcw size={13} />
                <span>{t.modelLoader.retryBtn}</span>
              </button>
            )}
          </div>

          {snapshot.status !== 'error' && (
            <div className="model-loading-track" aria-hidden="true">
              {snapshot.status === 'decoding' ? (
                <div className="model-loading-fill decoding" />
              ) : hasDeterminateProgress ? (
                <div
                  className="model-loading-fill"
                  style={{ width: `${pct}%` }}
                />
              ) : (
                <div className="model-loading-fill indeterminate" />
              )}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
