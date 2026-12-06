// src/i18n/en.ts
// Complete English UI translations for StellarEcho.

import type { Translations } from './types';

export const en: Translations = {
  langCode: 'en',
  langLabelShort: 'EN',
  dir: 'ltr',

  languageSwitcher: {
    ariaLabel: 'Change website language',
    title: 'Select Language',
    english: 'English',
    arabic: 'العربية',
    activeBadge: 'Active',
  },

  hero: {
    eyebrow: 'Interactive 3D Celestial Atlas',
    titleLine1: 'Journey Through Our',
    titleGradient: 'Solar System',
    subtitle:
      'Navigate photorealistic worlds in real time. Inspect orbital telemetry, planetary atmospheres, and surface landmarks across our cosmic neighborhood.',
    beginTour: 'Begin Interactive Tour',
    metricBodiesValue: '10',
    metricBodiesLabel: 'Celestial Bodies',
    metricOrbitsValue: '360°',
    metricOrbitsLabel: 'Real-Time Orbits',
    metricScaleValue: '1:1',
    metricScaleLabel: 'NASA Telemetry Data',
    hintDragRotate: 'Drag to rotate',
    hintScrollZoom: 'Scroll to zoom',
    hintClickInspect: 'Click any planet to inspect',
  },

  topbar: {
    brandTitle: 'StellarEcho',
    brandSubOverview: 'ORBITAL OVERVIEW',
    brandSubInspecting: (name: string) => `INSPECTING · ${name.toUpperCase()}`,
    solarOverviewBtn: 'Solar Overview',
  },

  inspector: {
    closeAria: 'Close inspector',
    typeBadges: {
      star: 'G-Type Main-Sequence Star',
      planet: 'Planetary Body',
      moon: 'Natural Satellite',
      dwarfPlanet: 'Dwarf Planet',
    },
    telemetryTitle: 'Orbital & Physical Telemetry',
    meanRadius: 'Mean Radius',
    distanceFromSun: 'Distance from Sun',
    orbitalVelocity: 'Orbital Velocity',
    knownMoons: 'Known Moons',
    none: 'None',
    atmosphereSection: 'Atmospheric Composition',
    didYouKnow: 'Did You Know?',
    factLoggedXp: 'Fact Logged (+15 XP)',
    logDiscoveryXp: 'Log Discovery (+15 XP)',
    missionsSectionTitle: (bodyName: string) => `Spacecraft & Missions on ${bodyName}`,
    missionsCountBadge: (count: number) => `${count} ${count === 1 ? 'SITE' : 'SITES'}`,
    missionsHint:
      'Click any 3D spacecraft model on the globe or select a mission below to inspect its hologram or launch its story.',
    activeStatus: 'Active',
    hologramAction: 'Hologram',
    storyAction: '3D Story',
    kindBadges: {
      rover: 'ROVER',
      lander: 'LANDER',
      orbiter: 'ORBITER',
      probe: 'PROBE',
      helicopter: 'HELICOPTER',
      telescope: 'TELESCOPE',
      wreck: 'IMPACT SITE',
    },
  },

  navigator: {
    systemOverviewChip: 'System Overview',
    bodiesCountBadge: '10 Bodies',
    exploreSolarSystemTitle: 'Explore the Solar System',
    BodiesCountMeta: (count: number) => `${count} Celestial ${count === 1 ? 'Body' : 'Bodies'}`,
    panelSubtitle: 'Select any world to engage autopilot and inspect orbital telemetry',
    closeAria: 'Close planet navigator',
    filters: {
      all: 'All Worlds',
      inner: 'Inner System',
      outer: 'Outer Giants',
      companions: 'Star & Moon',
    },
    regions: {
      star: 'Host Star',
      inner: 'Inner Rocky',
      outer: 'Outer Giant',
      moon: 'Lunar Orbit',
    },
    activeBadge: 'Active',
    moonsCount: (count: number) => `${count} ${count === 1 ? 'moon' : 'moons'}`,
    footerHint: 'Press ESC or click outside to close',
    resetToOverview: 'Reset to Full Solar System Overview',
    openAria: 'Open Solar System planet navigator',
    closeNavAria: 'Close planet navigator',
  },

  hologram: {
    stageControlsAria: 'Hologram 3D stage controls',
    exitHologram: 'Exit Hologram',
    backToPlanet: (bodyName: string) => `Back to ${bodyName}`,
    rescan: 'Re-Scan',
    rescanTitle: 'Replay holographic laser scan',
    modeHologram: 'Hologram',
    modeWireframe: 'Wireframe',
    modePhysical: 'Physical',
    dragToRotateHint: 'Drag 3D hologram to rotate 360°',
    headerStatusPrefix: 'HOLOGRAPHIC TELEMETRY',
    closeAria: 'Close equipment hologram inspector',
    telemetryAgency: 'Space Agency',
    telemetryLandingDate: 'Landing / Arrival Date',
    telemetryLandingSite: 'Landing / Orbit Site',
    telemetryCoordinates: 'Coordinates',
    tabs: {
      overview: 'Mission & Site',
      science: 'Science & Fate',
      facts: 'Key Facts',
    },
    missionSummaryTitle: 'Mission Summary',
    landingSiteRationaleTitle: 'Landing Site Rationale',
    surfaceOperationsTitle: 'Surface Operations & Events',
    scientificDiscoveriesTitle: 'Scientific Discoveries',
    missionOutcomeTitle: 'Mission Outcome & Current Status',
    verifiedFactsTitle: (name: string) => `Verified Telemetry Facts — ${name}`,
    otherEquipmentOnBody: (bodyName: string) => `Other Space Equipment on ${bodyName}`,
    launch3DStory: 'Launch 3D Story',
    missionQuizBtn: (xp: number) => `Mission Quiz (+${xp} XP)`,
  },

  cinematic: {
    chapterCounter: (current: number, total: number) => `CHAPTER ${current} / ${total}`,
    CompletedQuizPrompt: (name: string) => `Ready to test your knowledge of ${name}?`,
    startQuizBtn: 'Start Quiz',
    restartStoryTitle: 'Restart story',
    previousChapterTitle: 'Previous chapter',
    playTitle: 'Play',
    pauseTitle: 'Pause',
    nextChapterTitle: 'Next chapter',
    muteNarrationTitle: 'Mute narration',
    enableNarrationTitle: 'Enable voice narration',
    takeMissionQuizTitle: 'Take Mission Quiz',
    quizLabel: 'Quiz',
    exitStoryLabel: 'Exit Story',
  },

  quiz: {
    badgeComplete: 'MISSION ASSESSMENT COMPLETE',
    badgeChallenge: (current: number, total: number) =>
      `MISSION QUIZ · QUESTION ${current} OF ${total}`,
    closeAria: 'Close quiz',
    questionProgressAria: 'Question progress',
    answerOptionsAria: 'Answer options',
    verifiedInsight: 'Verified — Mission Telemetry Insight',
    missionDebrief: 'Mission Debrief — Telemetry Insight',
    nextQuestion: 'Next Question',
    viewMissionResults: 'View Mission Results',
    scoreRatings: {
      perfectTitle: 'Master Mission Specialist!',
      perfectSub: 'Flawless telemetry recall across every stage of the mission.',
      greatTitle: 'Senior Flight Controller!',
      greatSub: 'Outstanding command of the spacecraft, landing site, and scientific findings.',
      goodTitle: 'Mission Analyst Qualified',
      goodSub: 'Solid understanding of the mission. Retry anytime to claim the full XP bonus!',
      retryTitle: 'Cadet Briefing Recommended',
      retrySub: 'Review the mission story chapters and try again to boost your mission score.',
    },
    correctAnswersStat: 'Correct Answers',
    accuracyScoreStat: 'Accuracy Score',
    xpRewardStat: 'XP Reward',
    previousBestNote: (bestScore: number, total: number, xpEarned: number) =>
      `Previous best: ${bestScore}/${total} (${xpEarned} XP already banked). Improve your score to earn the remaining XP!`,
    retryQuizBtn: 'Retry Quiz',
    continueExploringBtn: 'Continue Exploring',
  },

  streak: {
    triggerAria: (streak: number) => `Daily exploration streak: ${streak} days`,
    triggerTitle: 'Open Daily Exploration Streak & Missions',
    daySingular: 'DAY',
    dayPlural: 'DAYS',
    toastDismissAria: 'Dismiss notification',
    modalBadge: 'MISSION CONTROL TELEMETRY',
    modalTitle: 'Daily Exploration Streak',
    closeAria: 'Close streak panel',
    currentStreakLabel: 'Current Streak',
    bestStreakLabel: 'Best Streak',
    BestStreakSub: (days: number) => `${days} ${days === 1 ? 'Day' : 'Days'} Record`,
    totalXpLabel: 'Total XP',
    RankSub: (rank: string) => `Rank: ${rank}`,
    worldsVisitedLabel: 'Worlds Visited',
    MissionsDoneSub: (count: number) => `${count} Missions Done`,
    last7DaysTitle: 'Last 7 Days Activity',
    activeTodayBadge: 'Active Today',
    completeActionBadge: 'Complete 1 Action Today',
    dailyMissionsTitle: "Today's Space Missions",
    completedCount: (done: number, total: number) => `${done} / ${total} Completed`,
    doneBtn: 'Done',
    goBtn: 'Go',
    milestonesTitle: 'Exploration Milestones & Badges',
    unlockedCount: (unlocked: number, total: number) => `${unlocked} / ${total} Unlocked`,
    daysTarget: (days: number) => `${days} Days`,
    ranks: {
      cosmicLegend: 'Cosmic Legend',
      deepSpaceCommander: 'Deep Space Commander',
      missionSpecialist: 'Mission Specialist',
      orbitalNavigator: 'Orbital Navigator',
      flightCadet: 'Flight Cadet',
    },
    motivational: {
      start: 'Start your cosmic journey today — inspect any planet or spacecraft to ignite Day 1!',
      day1: 'Day 1 ignited! Return tomorrow to build your consecutive exploration habit.',
      day2to3: (days: number) =>
        `${days}-day streak active! You are building steady orbital momentum.`,
      day4to6: (days: number) =>
        `${days} days in a row! Mission Control is impressed by your dedication.`,
      day7to13: (days: number) =>
        `${days}-day streak! You have achieved stable deep-space orbit.`,
      day14Plus: (days: number) =>
        `Legendary ${days}-day streak! You are a true Pioneer of the Solar System.`,
    },
    dailyMissionTemplates: {
      visit_2_planets: {
        title: 'Planetary Survey',
        description: 'Explore 2 different celestial bodies in the Solar System',
      },
      inspect_mars_site: {
        title: 'Red Planet Recon',
        description: 'Inspect any rover or lander mission site on Mars',
      },
      inspect_moon_site: {
        title: 'Lunar Heritage',
        description: 'Visit Apollo 11 or Lunokhod 1 on the Moon',
      },
      inspect_inner_probe: {
        title: 'Inner System Pioneer',
        description: 'Explore Venera 13 on Venus or MESSENGER on Mercury',
      },
      discover_fact: {
        title: 'Cosmic Curiosity',
        description: 'Read a "Did You Know?" fact in any planet inspector',
      },
      explore_3_worlds: {
        title: 'Grand Tour Navigator',
        description: 'Visit 3 celestial bodies during today’s session',
      },
      complete_any_story: {
        title: 'Space Historian',
        description: 'Launch any 3D spacecraft mission story',
      },
    },
    milestones: {
      day_1: {
        title: 'First Ignition',
        subtitle: 'Start your first daily exploration streak',
        badge: 'IGNITION',
      },
      day_3: {
        title: 'Orbital Scout',
        subtitle: 'Explore the Solar System 3 days in a row',
        badge: '3-DAY ORBIT',
      },
      day_7: {
        title: 'Lunar Voyager',
        subtitle: 'Maintain a full 7-day exploration streak',
        badge: '7-DAY VOYAGER',
      },
      day_14: {
        title: 'Deep Space Commander',
        subtitle: 'Two full weeks of cosmic discovery',
        badge: '14-DAY COMMANDER',
      },
      day_30: {
        title: 'Solar System Pioneer',
        subtitle: '30 consecutive days of space exploration',
        badge: '30-DAY PIONEER',
      },
    },
    celebrations: {
      streakStartedTitle: '1-Day Exploration Streak Started!',
      streakDayTitle: (days: number) => `${days}-Day Exploration Streak!`,
      streakContinuedSub: 'Daily cosmic exploration logged (+25 XP)',
      missionCompleteTitle: (title: string) => `Mission Complete: ${title}`,
      allDailyCompleteTitle: 'All Daily Missions Complete!',
      allDailyCompleteSub: 'Full daily sweep bonus awarded (+75 XP)',
      quizCompleteTitle: (correct: number, total: number) =>
        `Mission Quiz Complete: ${correct}/${total}!`,
      quizFirstTrySub: (xp: number) =>
        xp > 0
          ? `Earned +${xp} XP for your mission telemetry mastery!`
          : 'Try the quiz again to earn up to +100 XP!',
      quizImprovedSub: (xp: number) => `New personal best! Earned +${xp} bonus XP`,
      quizReviewedSub: 'Mission knowledge reviewed — great practice!',
    },
  },

  resources: {
    sectionTitle: 'Knowledge Center',
    sectionHeading: (bodyName: string) => `${bodyName} Educational Resources`,
    sectionSubtitle: (bodyName: string) =>
      `Explore verified scientific articles, space missions, research discoveries, planetary imagery, and interactive 3D tools dedicated to ${bodyName}.`,
    countBadge: (count: number) => `${count} ${count === 1 ? 'RESOURCE' : 'RESOURCES'}`,
    resourcesLabel: 'VERIFIED',
    verifiedBadge: 'NASA · ESA · JPL Verified',
    searchPlaceholder: (bodyName: string) => `Search ${bodyName} missions, research, articles...`,
    clearSearchAria: 'Clear search',
    filterAll: 'All Resources',
    types: {
      scientificArticles: 'Scientific Articles',
      spaceMissions: 'Space Missions',
      researchDiscoveries: 'Research & Discoveries',
      imagesMedia: 'Images & Media',
      educationalMaterials: 'Educational Materials',
      interactive3D: '3D & Interactive',
    },
    exploreResourceBtn: 'Explore Resource',
    learnMoreBtn: 'Learn More',
    emptyTitle: 'No matching resources found',
    emptySubtitle: 'Try a different search term or reset the category filter to view all resources.',
    noMatchText: (query: string) => `No resources match "${query}".`,
    resetFiltersBtn: 'Reset Filters',
  },

  astro: {
    headerSubtitle: 'Space Exploration Assistant',
    clearChatTitle: 'Clear conversation',
    clearChatAria: 'Clear conversation history',
    minimizeTitle: 'Minimize Astro AI',
    minimizeAria: 'Close Astro AI chat',
    welcomeBadge: 'AI Space Teacher · Online',
    welcomeTitle: 'Hello, Explorer! I’m Astro AI.',
    welcomeBody:
      'I’m your personal space science companion. Ask me anything about the planet or mission you’re exploring, how spacecraft work, or any astronomy concept!',
    suggestedQuestionsLabel: 'Suggested Questions',
    youLabel: 'You',
    astroLabel: 'Astro AI',
    copied: 'Copied',
    copy: 'Copy',
    explainSimpler: 'Explain simpler',
    explainSimplerPrompt: 'Can you explain that in simpler words for a student?',
    thinkingStatus: 'Thinking…',
    retryQuestion: 'Retry Question',
    followUpSuggestionsAria: 'Quick follow-up questions',
    inputPlaceholder: (contextLabel: string) => `Ask Astro AI about ${contextLabel}…`,
    sendAria: 'Send message to Astro AI',
    fabAria: 'Open Astro AI Space Assistant',
    fabTitle: 'Astro AI',
    fabSubtitle: 'Ask Space Assistant',
    contextBadge: {
      missionPrefix: 'Mission',
      exploringPrefix: 'Exploring',
      solarSystemOverview: 'Solar System Overview',
      solarSystemAtlas: 'StellarEcho',
    },
  },

  astroGuide: {
    name: 'Astro',
    roleBadge: 'ASTRO · VIRTUAL SPACE GUIDE',
    characterAlt: 'Astro, StellarEcho virtual space exploration guide',
    welcomeDialogLabel: 'Welcome to StellarEcho with Astro',
    welcomeParagraphs: [
      'Hey, Explorer! Welcome to StellarEcho.',
      "I'm Astro, your personal space exploration guide.",
      "Together, we'll travel across the solar system, discover fascinating worlds, explore historic space missions, and uncover the mysteries of the universe.",
      'Ready to begin your journey?',
    ],
    startExploringCta: 'Start Exploring',
    continueExploringCta: 'Continue Exploring',
    closeGuideAria: 'Close Astro introduction',
    reopenButtonLabel: 'Astro Guide',
    reopenButtonTitle: 'Meet Astro — replay platform introduction',
    contextualBadge: 'ASTRO TIP',
    gotItCta: 'Got it',
    dismissTipAria: 'Dismiss Astro tip',
    tips: {
      firstPlanet: (name?: string) =>
        name
          ? `Welcome to ${name}! Drag to orbit, scroll to zoom, and check the side panel for telemetry and surface missions.`
          : 'Drag to orbit around this world, scroll to zoom in, and explore its telemetry and missions.',
      firstHologram: (name?: string) =>
        name
          ? `You're inspecting ${name} in 3D hologram mode! Rotate it 360°, switch visual modes below, or launch its narrated story.`
          : 'Rotate this 3D hologram freely, switch between Hologram, Wireframe, and Physical modes, or launch its story.',
      firstMission: (name?: string) =>
        name
          ? `Real space missions await on ${name}! Select any glowing surface beacon or mission card to explore historic spacecraft.`
          : 'Historic space missions are ready to explore! Select any glowing surface beacon or mission card to dive in.',
      firstStory: (name?: string) =>
        name
          ? `Enjoy ${name}'s audio-synced 3D story! Pause anytime, scrub the timeline, or jump directly to any chapter below.`
          : 'Enjoy this audio-synced 3D story! Pause anytime, scrub the timeline, or jump directly to any chapter below.',
      firstQuiz: (scoreText?: string) =>
        scoreText
          ? `Awesome job completing your first mission quiz (${scoreText})! Keep exploring worlds and quizzes to build your streak and XP.`
          : 'Awesome job completing your first mission quiz! Keep exploring worlds and quizzes to build your streak and XP.',
    },
  },

  modelLoader: {
    streamingLabel: 'Streaming 3D model…',
    decodingLabel: 'Decoding 3D geometry…',
    errorTitle: 'Unable to load 3D spacecraft model',
    retryBtn: 'Retry',
  },
};

