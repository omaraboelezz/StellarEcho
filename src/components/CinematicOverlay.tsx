// src/components/CinematicOverlay.tsx
// HUD shown while a landmark story plays: title, chapter navigation, synchronized sentence
// captions, playback & chapter progress, play/pause/mute/replay/exit, and the interactive
// Mission Knowledge Quiz that unlocks once the student reaches the end of the timeline.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  RotateCcw,
  X,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  CheckCircle2,
} from 'lucide-react';
import type { Landmark } from '../data/landmarks';
import type { LandmarkQuiz } from '../data/quizzes';
import type { CinematicTimeline } from '../lib/CinematicTimeline';
import { formatTimeSeconds } from '../lib/storySync';
import { useStorySync } from '../hooks/useStorySync';
import type { QuizRecord } from '../lib/streak';
import { useLanguage } from '../i18n/LanguageContext';

const MissionQuizModal = lazy(() => import('./MissionQuizModal'));

interface Props {
  landmark: Landmark;
  timeline: CinematicTimeline;
  quizRecord?: QuizRecord;
  onQuizComplete: (
    landmarkId: string,
    bodyId: string,
    correct: number,
    total: number,
    maxXp: number
  ) => void;
  onExit: () => void;
}

const iconBtn: React.CSSProperties = {
  background: 'rgba(255,255,255,0.08)',
  border: '1px solid rgba(255,255,255,0.16)',
  color: 'var(--text-primary)',
  width: 38,
  height: 38,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  flexShrink: 0,
  transition: 'background 0.2s ease, border-color 0.2s ease',
};

export default function CinematicOverlay({
  landmark,
  timeline,
  quizRecord,
  onQuizComplete,
  onExit,
}: Props) {
  const { lang, isRtl, t, getLocalizedBody, getLocalizedChapters } = useLanguage();

  const [quizOpen, setQuizOpen] = useState(false);
  const [reachedEnd, setReachedEnd] = useState(false);
  const [quiz, setQuiz] = useState<LandmarkQuiz | undefined>(undefined);

  const chapters = useMemo(
    () => getLocalizedChapters(landmark),
    [getLocalizedChapters, landmark]
  );

  const { snapshot: snap, sync } = useStorySync(timeline, chapters, quizOpen);

  // Reset completion banner state when switching landmarks
  useEffect(() => {
    setReachedEnd(false);
  }, [landmark.id]);

  // Lazily load quiz data (+ Arabic quiz translations only when lang === 'ar')
  useEffect(() => {
    let alive = true;
    Promise.all([
      import('../data/quizzes'),
      lang === 'ar' ? import('../i18n/arQuizzesAndResources') : Promise.resolve(null),
    ])
      .then(([quizMod, arMod]) => {
        if (!alive) return;
        const baseQuiz = quizMod.getQuizForLandmark(landmark.id);
        if (!baseQuiz) {
          setQuiz(undefined);
          return;
        }
        if (lang !== 'ar' || !arMod) {
          setQuiz(baseQuiz);
          return;
        }
        const arOverlay = arMod.arQuizzes[landmark.id];
        if (!arOverlay) {
          setQuiz(baseQuiz);
          return;
        }
        setQuiz({
          ...baseQuiz,
          title: arOverlay.title,
          description: arOverlay.description,
          questions: baseQuiz.questions.map((q, idx) => {
            const arQ = arOverlay.questions[idx];
            if (!arQ) return q;
            return {
              ...q,
              question: arQ.prompt,
              options: arQ.options,
              explanation: arQ.explanation,
            };
          }),
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [landmark.id, lang]);

  const activeChapterIndex = Math.max(0, sync.chapterIndex);
  const chapter = sync.chapter ?? chapters[0];
  const ended = snap.status === 'ended';
  const isLastChapter = chapters.length > 0 && activeChapterIndex >= chapters.length - 1;

  // Unlock the quiz automatically once the student reaches the final chapter or timeline ends
  useEffect(() => {
    if (ended || sync.isComplete || isLastChapter) {
      setReachedEnd(true);
    }
  }, [ended, sync.isComplete, isLastChapter]);

  const localizedBody = getLocalizedBody(landmark.bodyId);
  const planetName =
    localizedBody?.name ??
    landmark.bodyId.charAt(0).toUpperCase() + landmark.bodyId.slice(1);

  const onPlayPause = () => (ended ? timeline.restart() : timeline.toggle());

  const jumpToChapter = (chapterIndex: number) => {
    const target = chapters[chapterIndex];
    if (!target) return;
    timeline.seekToTime(target.start);
  };

  const handleOpenQuiz = () => {
    timeline.pause();
    setQuizOpen(true);
  };

  // Resolve what sentence to display without ever showing future sentences prematurely:
  // - Active segment -> show segment text
  // - Brief breath pause (<= 1.0s) after a finished segment -> hold previous segment dimmed
  // - Longer gap or pre-start silence -> show subtle ambient pause indicator
  const activeText = sync.segment
    ? sync.segment.text
    : sync.inGap && sync.previousSegment && sync.gapDuration <= 1.0
      ? sync.previousSegment.text
      : null;
  const isResting = !sync.segment && activeText !== null;
  const sentenceKey = sync.segment
    ? `seg-${activeChapterIndex}-${sync.segmentIndex}`
    : isResting
      ? `seg-${activeChapterIndex}-${sync.previousSegmentIndex}`
      : `gap-${activeChapterIndex}`;

  const totalDuration = snap.duration > 0 ? snap.duration : 1;

  return (
    <div className="cinematic-hud" dir={isRtl ? 'rtl' : 'ltr'} aria-live="polite">
      {/* Top bar: mission title card + exit button */}
      <div className="cinematic-topbar">
        <motion.div
          initial={{ opacity: 0, x: isRtl ? 20 : -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5 }}
          className="glass-panel cinematic-title-card"
        >
          <div className="section-eyebrow">
            {lang === 'ar' ? 'سجل المهمة الفضائية' : 'SURFACE MISSION LOG'}
          </div>
          <h2 className="cinematic-title">{landmark.name}</h2>
          <p className="cinematic-meta">
            {landmark.agency} • {landmark.years}
          </p>
          <p className="cinematic-status">{landmark.status}</p>
        </motion.div>

        <button
          className="interactive cinematic-exit-btn"
          onClick={onExit}
          aria-label={t.cinematic.exitStoryLabel}
          style={iconBtn}
        >
          <X size={20} />
        </button>
      </div>

      {/* Sound / status notices */}
      {(snap.audioBlocked || snap.audioFailed || snap.loading) && (
        <div className="cinematic-notices">
          {snap.audioBlocked && (
            <button
              className="interactive cinematic-audio-btn"
              onClick={() => timeline.enableAudio()}
            >
              {lang === 'ar' ? 'انقر لتشغيل التعليق الصوتي' : 'Tap to play narration'}
            </button>
          )}
          {snap.audioFailed && (
            <span className="cinematic-notice-pill">
              {lang === 'ar'
                ? 'وضع الخط الزمني التفاعلي — استخدم الفصول أو أزرار التشغيل أدناه'
                : 'Interactive timeline mode — use chapters or play controls below'}
            </span>
          )}
          {snap.loading && (
            <span className="cinematic-notice-pill">
              {lang === 'ar' ? 'جارٍ تحميل التعليق الصوتي…' : 'Loading narration…'}
            </span>
          )}
        </div>
      )}

      {/* Bottom: quiz unlock prompt + synchronized chapter/sentence caption + timeline controls */}
      <div className="cinematic-bottom">
        {/* Quiz Unlock Banner (automatically appears once the final chapter or end is reached) */}
        <AnimatePresence>
          {quiz && reachedEnd && !quizOpen && (
            <motion.div
              key="quiz-unlock-banner"
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ type: 'spring', damping: 22, stiffness: 220 }}
              className="interactive glass-panel cinematic-quiz-banner"
            >
              <div className="cinematic-quiz-banner-info">
                <span className="cinematic-quiz-icon">
                  <GraduationCap size={20} color="#ffd166" />
                </span>
                <div>
                  <div className="cinematic-quiz-banner-title">
                    {lang === 'ar'
                      ? 'اكتمل الخط الزمني — اختبر معلوماتك عن المهمة!'
                      : 'Timeline Complete — Test Your Mission Knowledge!'}
                  </div>
                  <div className="cinematic-quiz-banner-sub">
                    {quizRecord ? (
                      lang === 'ar' ? (
                        <>
                          أفضل نتيجة: {quizRecord.bestCorrect}/{quizRecord.total} (
                          {quizRecord.bestPercentage}%) • تم كسب {quizRecord.xpAwarded} XP
                        </>
                      ) : (
                        <>
                          Best score: {quizRecord.bestCorrect}/{quizRecord.total} (
                          {quizRecord.bestPercentage}%) • {quizRecord.xpAwarded} XP earned
                        </>
                      )
                    ) : lang === 'ar' ? (
                      <>
                        أجب عن {quiz.questions.length} أسئلة علمية لكسب ما يصل إلى +
                        {quiz.xpReward} XP
                      </>
                    ) : (
                      <>
                        Answer {quiz.questions.length} mission questions to earn up to +
                        {quiz.xpReward} XP
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="cinematic-quiz-banner-actions">
                <button
                  type="button"
                  onClick={handleOpenQuiz}
                  className="cinematic-start-quiz-btn"
                >
                  {quizRecord ? (
                    <CheckCircle2 size={15} />
                  ) : (
                    <GraduationCap size={16} />
                  )}
                  {quizRecord
                    ? lang === 'ar'
                      ? 'إعادة الاختبار'
                      : 'Retake Quiz'
                    : t.cinematic.startQuizBtn}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Chapter Caption Card (stays stably mounted while chapter & sentence animate smoothly) */}
        {chapter && (
          <div className="interactive glass-panel cinematic-caption-card">
            <div className="cinematic-caption-top">
              <h3 className="cinematic-chapter-title">
                <span className="cinematic-chapter-step">
                  {t.cinematic.chapterCounter(activeChapterIndex + 1, chapters.length)}
                </span>
                <AnimatePresence mode="wait">
                  <motion.span
                    key={`title-${activeChapterIndex}-${chapter.title}`}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                  >
                    {chapter.title}
                  </motion.span>
                </AnimatePresence>
              </h3>

              {/* Segment counter + step through chapters manually */}
              <div className="cinematic-chapter-arrows">
                {chapter.segments.length > 1 && sync.segmentIndex >= 0 && (
                  <span className="cinematic-segment-badge">
                    {sync.segmentIndex + 1} / {chapter.segments.length}
                  </span>
                )}
                <button
                  type="button"
                  disabled={activeChapterIndex === 0}
                  onClick={() => jumpToChapter(activeChapterIndex - 1)}
                  className="cinematic-step-btn"
                  aria-label={t.cinematic.previousChapterTitle}
                >
                  {isRtl ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
                </button>
                <button
                  type="button"
                  disabled={activeChapterIndex >= chapters.length - 1}
                  onClick={() => jumpToChapter(activeChapterIndex + 1)}
                  className="cinematic-step-btn"
                  aria-label={t.cinematic.nextChapterTitle}
                >
                  {isRtl ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
                </button>
              </div>
            </div>

            {/* Subtle Chapter Progress Indicator */}
            <div
              className="cinematic-chapter-progress-track"
              aria-hidden="true"
            >
              <div
                className="cinematic-chapter-progress-fill"
                style={{ width: `${Math.round(sync.chapterProgress * 100)}%` }}
              />
            </div>

            {/* Synchronized Sentence Stage */}
            <div className="cinematic-sentence-stage">
              <AnimatePresence mode="wait">
                {activeText !== null ? (
                  <motion.p
                    key={sentenceKey}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: isResting ? 0.62 : 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className={`cinematic-caption-text${isResting ? ' cinematic-caption-resting' : ''}`}
                  >
                    {activeText}
                  </motion.p>
                ) : (
                  <motion.div
                    key={sentenceKey}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 0.55 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="cinematic-gap-indicator"
                    aria-hidden="true"
                  >
                    <span />
                    <span />
                    <span />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Chapter dots / quick jump */}
            <div className="cinematic-chapter-pills">
              {chapters.map((c, i) => (
                <button
                  key={`${i}-${c.title}`}
                  type="button"
                  onClick={() => jumpToChapter(i)}
                  className={`cinematic-chapter-dot ${
                    i === activeChapterIndex ? 'active' : i < activeChapterIndex ? 'passed' : ''
                  }`}
                >
                  {i + 1}. {c.title}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Playback Controls */}
        <div className="interactive glass-panel cinematic-controls" dir="ltr">
          <button
            onClick={onPlayPause}
            style={iconBtn}
            aria-label={
              ended
                ? t.cinematic.restartStoryTitle
                : snap.status === 'playing'
                  ? t.cinematic.pauseTitle
                  : t.cinematic.playTitle
            }
          >
            {ended ? (
              <RotateCcw size={17} />
            ) : snap.status === 'playing' ? (
              <Pause size={17} />
            ) : (
              <Play size={17} />
            )}
          </button>

          <span className="cinematic-time-readout" aria-label="Playback time">
            {formatTimeSeconds(snap.currentTime)} / {formatTimeSeconds(snap.duration)}
          </span>

          <div
            className="cinematic-scrub-track"
            role="slider"
            tabIndex={0}
            aria-label={lang === 'ar' ? 'شريط التقدم الزمني' : 'Story timeline scrubber'}
            aria-valuemin={0}
            aria-valuemax={Math.round(snap.duration)}
            aria-valuenow={Math.round(snap.currentTime)}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = (e.clientX - rect.left) / Math.max(1, rect.width);
              timeline.seek(ratio);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                timeline.seekToTime(snap.currentTime + 5);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                timeline.seekToTime(snap.currentTime - 5);
              }
            }}
            title={lang === 'ar' ? 'انقر للتنقل عبر الخط الزمني' : 'Click to scrub timeline'}
          >
            <div
              className="cinematic-scrub-fill"
              style={{ width: `${snap.progress * 100}%` }}
            />
            {chapters.slice(1).map((c, idx) => {
              const leftPct = Math.max(0, Math.min(100, (c.start / totalDuration) * 100));
              return (
                <span
                  key={`marker-${idx}-${c.start}`}
                  className="cinematic-scrub-marker"
                  style={{ left: `${leftPct}%` }}
                  aria-hidden="true"
                />
              );
            })}
          </div>

          <button
            onClick={() => timeline.setMuted(!snap.muted)}
            style={iconBtn}
            aria-label={
              snap.muted
                ? t.cinematic.enableNarrationTitle
                : t.cinematic.muteNarrationTitle
            }
          >
            {snap.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>

          {quiz && (
            <button
              type="button"
              onClick={handleOpenQuiz}
              className="cinematic-back-inline-btn cinematic-quiz-inline-btn"
              title={t.cinematic.takeMissionQuizTitle}
            >
              {t.cinematic.quizLabel}
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            className="cinematic-back-inline-btn cinematic-exit-inline-btn"
          >
            {t.hologram.backToPlanet(planetName)}
          </button>
        </div>
      </div>

      {/* Interactive Quiz Modal */}
      {quiz && quizOpen && (
        <Suspense fallback={null}>
          <MissionQuizModal
            quiz={quiz}
            planetName={planetName}
            previousRecord={quizRecord}
            onComplete={(correct, total, maxXp) =>
              onQuizComplete(landmark.id, landmark.bodyId, correct, total, maxXp)
            }
            onClose={() => setQuizOpen(false)}
            onBackToExploration={() => {
              setQuizOpen(false);
              onExit();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
