import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import Scene from './components/Scene';
import UI from './components/UI';
import { getLandmark, getLandmarksForBody } from './data/landmarks';
import { CinematicTimeline } from './lib/CinematicTimeline';
import type { HologramDisplayMode } from './lib/hologramShader';
import type { ActiveAstroTip, AstroContextualTipId } from './components/AstroGuide/types';
import {
  ASTRO_CONTEXTUAL_TIP_IDS,
  hasSeenGuide,
  loadAstroGuideState,
  markWelcomeCompleted,
  tryTriggerContextualTip,
  type AstroGuideState,
} from './lib/astro/guideStore';
import {
  loadExplorationState,
  recordActivity,
  type CelebrationEvent,
  type DailyMission,
  type ExplorationState,
} from './lib/streak';

function App() {
  const [astroGuideState, setAstroGuideState] = useState<AstroGuideState>(() =>
    loadAstroGuideState()
  );
  const [isExploring, setIsExploring] = useState<boolean>(
    () => astroGuideState.hasCompletedWelcome
  );
  const [isAstroWelcomeOpen, setIsAstroWelcomeOpen] = useState<boolean>(
    () => !astroGuideState.hasCompletedWelcome
  );
  const [activeAstroTip, setActiveAstroTip] = useState<ActiveAstroTip | null>(null);
  const astroGuideStateRef = useRef<AstroGuideState>(astroGuideState);
  astroGuideStateRef.current = astroGuideState;
  const [selectedBodyId, setSelectedBodyId] = useState<string | null>(null);
  const [inspectedLandmarkId, setInspectedLandmarkId] = useState<string | null>(null);
  const [activeLandmarkId, setActiveLandmarkId] = useState<string | null>(null);
  const [hologramDisplayMode, setHologramDisplayMode] = useState<HologramDisplayMode>('hologram');
  const [rescanKey, setRescanKey] = useState(0);
  const [streakState, setStreakState] = useState<ExplorationState>(() => loadExplorationState());
  const [celebrations, setCelebrations] = useState<CelebrationEvent[]>([]);
  const timeline = useMemo(() => new CinematicTimeline(), []);

  const pushActivity = useCallback(
    (
      activity:
        | { type: 'planet'; bodyId: string }
        | { type: 'landmark'; landmarkId: string; bodyId: string; kind: string }
        | { type: 'fact'; key: string }
        | {
            type: 'quiz';
            landmarkId: string;
            bodyId: string;
            correct: number;
            total: number;
            maxXp: number;
          }
    ) => {
      setStreakState((prev) => {
        const { state, celebrations: newEvents } = recordActivity(prev, activity);
        if (newEvents.length > 0) {
          setCelebrations((q) => [...q, ...newEvents]);
        }
        return state;
      });
    },
    []
  );

  // Auto-advance celebration toast queue every 4.2 seconds
  useEffect(() => {
    if (celebrations.length === 0) return;
    const timer = setTimeout(() => {
      setCelebrations((q) => q.slice(1));
    }, 4200);
    return () => clearTimeout(timer);
  }, [celebrations]);

  const triggerContextualTip = useCallback(
    (tipId: AstroContextualTipId, payload?: Omit<ActiveAstroTip, 'id'>) => {
      const current = astroGuideStateRef.current;
      const result = tryTriggerContextualTip(current, tipId);
      if (!result.triggered) return false;
      astroGuideStateRef.current = result.state;
      setAstroGuideState(result.state);
      setActiveAstroTip({ id: tipId, ...payload });
      return true;
    },
    []
  );

  const handleStartExplore = useCallback(() => {
    setAstroGuideState((prev) => {
      const next = markWelcomeCompleted(prev);
      astroGuideStateRef.current = next;
      return next;
    });
    setIsExploring(true);
    setIsAstroWelcomeOpen(false);
  }, []);

  const handleOpenAstroWelcome = useCallback(() => {
    setActiveAstroTip(null);
    setIsAstroWelcomeOpen(true);
  }, []);

  const handleDismissAstroWelcome = useCallback(() => {
    setIsAstroWelcomeOpen(false);
  }, []);

  const handleDismissAstroTip = useCallback(() => {
    setActiveAstroTip(null);
  }, []);

  const selectBody = useCallback(
    (id: string) => {
      setSelectedBodyId(id);
      setInspectedLandmarkId(null);
      pushActivity({ type: 'planet', bodyId: id });

      const current = astroGuideStateRef.current;
      if (!hasSeenGuide(current, ASTRO_CONTEXTUAL_TIP_IDS.firstPlanet)) {
        triggerContextualTip(ASTRO_CONTEXTUAL_TIP_IDS.firstPlanet, { targetName: id });
      } else if (
        getLandmarksForBody(id).length > 0 &&
        !hasSeenGuide(current, ASTRO_CONTEXTUAL_TIP_IDS.firstMission)
      ) {
        triggerContextualTip(ASTRO_CONTEXTUAL_TIP_IDS.firstMission, { targetName: id });
      }
    },
    [pushActivity, triggerContextualTip]
  );

  const handleBodyClick = useCallback(
    (id: string, position?: THREE.Vector3) => {
      void position;
      if (isExploring) {
        selectBody(id);
      }
    },
    [isExploring, selectBody]
  );

  const handleBackClick = useCallback(() => {
    setInspectedLandmarkId(null);
    setSelectedBodyId(null);
  }, []);

  const handleInspectLandmark = useCallback(
    (landmarkId: string | null) => {
      if (!landmarkId) {
        setInspectedLandmarkId(null);
        return;
      }
      const landmark = getLandmark(landmarkId);
      if (!landmark) return;
      setSelectedBodyId(landmark.bodyId);
      setInspectedLandmarkId(landmarkId);
      setHologramDisplayMode('hologram');
      setRescanKey((k) => k + 1);
      pushActivity({
        type: 'landmark',
        landmarkId: landmark.id,
        bodyId: landmark.bodyId,
        kind: landmark.kind,
      });

      const current = astroGuideStateRef.current;
      if (!hasSeenGuide(current, ASTRO_CONTEXTUAL_TIP_IDS.firstHologram)) {
        triggerContextualTip(ASTRO_CONTEXTUAL_TIP_IDS.firstHologram, { targetName: landmark.id });
      } else if (!hasSeenGuide(current, ASTRO_CONTEXTUAL_TIP_IDS.firstMission)) {
        triggerContextualTip(ASTRO_CONTEXTUAL_TIP_IDS.firstMission, {
          targetName: landmark.bodyId,
        });
      }
    },
    [pushActivity, triggerContextualTip]
  );

  const handleLandmarkSelect = useCallback(
    (landmarkId: string) => {
      const landmark = getLandmark(landmarkId);
      if (!landmark) return;

      setSelectedBodyId(landmark.bodyId);
      setInspectedLandmarkId(landmarkId);
      timeline.start(landmark.audioUrl, landmark.fallbackDuration);
      setActiveLandmarkId(landmarkId);
      pushActivity({
        type: 'landmark',
        landmarkId: landmark.id,
        bodyId: landmark.bodyId,
        kind: landmark.kind,
      });
      triggerContextualTip(ASTRO_CONTEXTUAL_TIP_IDS.firstStory, { targetName: landmark.id });
    },
    [pushActivity, timeline, triggerContextualTip]
  );

  const handleExitCinematic = useCallback(() => {
    timeline.stop();
    setActiveLandmarkId(null);
  }, [timeline]);

  const handleFactDiscover = useCallback(
    (key: string) => {
      pushActivity({ type: 'fact', key });
    },
    [pushActivity]
  );

  const handleQuizComplete = useCallback(
    (landmarkId: string, bodyId: string, correct: number, total: number, maxXp: number) => {
      pushActivity({ type: 'quiz', landmarkId, bodyId, correct, total, maxXp });
      triggerContextualTip(ASTRO_CONTEXTUAL_TIP_IDS.firstQuiz, {
        targetName: landmarkId,
        scoreText: `${correct}/${total}`,
      });
    },
    [pushActivity, triggerContextualTip]
  );

  const handleLaunchDailyMission = useCallback(
    (mission: DailyMission) => {
      if (mission.actionLandmarkId) {
        handleLandmarkSelect(mission.actionLandmarkId);
      } else if (mission.actionBodyId) {
        selectBody(mission.actionBodyId);
        if (!hasSeenGuide(astroGuideStateRef.current, ASTRO_CONTEXTUAL_TIP_IDS.firstMission)) {
          triggerContextualTip(ASTRO_CONTEXTUAL_TIP_IDS.firstMission, {
            targetName: mission.actionBodyId,
          });
        }
      }
    },
    [handleLandmarkSelect, selectBody, triggerContextualTip]
  );

  const handleChangeHologramMode = useCallback((mode: HologramDisplayMode) => {
    setHologramDisplayMode(mode);
    if (mode !== 'physical') setRescanKey((k) => k + 1);
  }, []);

  const handleTriggerRescan = useCallback(() => {
    setHologramDisplayMode('hologram');
    setRescanKey((k) => k + 1);
  }, []);

  const handleDismissCelebration = useCallback(() => {
    setCelebrations((q) => q.slice(1));
  }, []);

  return (
    <div className="app-shell">
      <Scene
        selectedBodyId={selectedBodyId}
        inspectedLandmarkId={inspectedLandmarkId}
        activeLandmarkId={activeLandmarkId}
        hologramDisplayMode={hologramDisplayMode}
        rescanKey={rescanKey}
        timeline={timeline}
        onBodyClick={handleBodyClick}
        onLandmarkClick={handleInspectLandmark}
      />
      <UI
        isExploring={isExploring}
        isAstroWelcomeOpen={isAstroWelcomeOpen}
        hasCompletedWelcome={astroGuideState.hasCompletedWelcome}
        activeAstroTip={activeAstroTip}
        selectedBodyId={selectedBodyId}
        inspectedLandmarkId={inspectedLandmarkId}
        activeLandmarkId={activeLandmarkId}
        hologramDisplayMode={hologramDisplayMode}
        onChangeHologramMode={handleChangeHologramMode}
        onTriggerRescan={handleTriggerRescan}
        timeline={timeline}
        streakState={streakState}
        activeCelebration={celebrations[0] ?? null}
        onDismissCelebration={handleDismissCelebration}
        onStartExplore={handleStartExplore}
        onOpenAstroWelcome={handleOpenAstroWelcome}
        onDismissAstroWelcome={handleDismissAstroWelcome}
        onDismissAstroTip={handleDismissAstroTip}
        onSelectBody={selectBody}
        onBackClick={handleBackClick}
        onInspectLandmark={handleInspectLandmark}
        onLandmarkSelect={handleLandmarkSelect}
        onExitCinematic={handleExitCinematic}
        onFactDiscover={handleFactDiscover}
        onQuizComplete={handleQuizComplete}
        onLaunchDailyMission={handleLaunchDailyMission}
      />
    </div>
  );
}

export default App;
