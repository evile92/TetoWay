import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveStopLabel, TRANSLATIONS } from '../i18n';
import type {
  BusLine,
  DirectionMode,
  Lang,
  RideAlertStage,
  RideGpsPosition,
  RideGpsStatus,
  RideLegPlan,
  RideProgress,
  RideSession,
  StopLandmarksMap,
  TripItinerary,
} from '../types/transit';
import { resolveStopLandmark } from '../utils/stopLandmarks';
import {
  clearLiveBusSignal,
  generateRadarSessionKey,
  publishLiveBusSignal,
} from '../utils/liveBusRadar';
import {
  cancelRideSpeech,
  playRideAlertTone,
  releaseScreenWakeLock,
  requestScreenWakeLock,
  speakRideAnnouncement,
  triggerRideVibration,
  unlockRideAudio,
} from '../utils/rideAlerts';
import {
  buildRideSessionFromItinerary,
  buildRideSessionFromLine,
  computeManualRideProgress,
  computeRideProgress,
  getInitialRideProgress,
} from '../utils/rideTracker';

const GPS_TIMEOUT_GRACE_MS = 45_000;
const RADAR_PUSH_INTERVAL_MS = 25_000;
const RADAR_MAX_ACCURACY_METERS = 80;

export type RideRadarStatus = 'off' | 'waiting_route' | 'sharing' | 'error';

export interface UseRideModeResult {
  session: RideSession | null;
  activeLeg: RideLegPlan | null;
  progress: RideProgress | null;
  gpsPosition: RideGpsPosition | null;
  gpsStatus: RideGpsStatus;
  soundEnabled: boolean;
  followGps: boolean;
  wakeLockActive: boolean;
  shareRadar: boolean;
  radarStatus: RideRadarStatus;
  startFromItinerary: (itinerary: TripItinerary) => void;
  startFromLine: (line: BusLine, direction: DirectionMode, targetStopIndex?: number) => void;
  stopRide: () => void;
  setTargetStopIndex: (targetStopIndex: number) => void;
  advanceToNextLeg: () => void;
  retryGps: () => void;
  manualSyncStop: (stopIndex: number) => void;
  toggleSound: () => void;
  toggleShareRadar: () => void;
  setFollowGps: (follow: boolean) => void;
  testAlert: () => void;
}

export function useRideMode(
  lang: Lang,
  stopLandmarks?: StopLandmarksMap,
  radarEnabled = true,
): UseRideModeResult {
  const [session, setSession] = useState<RideSession | null>(null);
  const [progress, setProgress] = useState<RideProgress | null>(null);
  const [gpsPosition, setGpsPosition] = useState<RideGpsPosition | null>(null);
  const [gpsStatus, setGpsStatus] = useState<RideGpsStatus>('searching');
  const [gpsAttempt, setGpsAttempt] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [followGps, setFollowGps] = useState(true);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [shareRadar, setShareRadar] = useState(false);
  const [radarNetworkState, setRadarNetworkState] = useState<'idle' | 'sharing' | 'error'>('idle');

  const activeLeg = useMemo(
    () => (session ? (session.legs[session.activeLegIndex] ?? null) : null),
    [session],
  );

  const langRef = useRef(lang);
  const stopLandmarksRef = useRef<StopLandmarksMap | undefined>(stopLandmarks);
  const soundEnabledRef = useRef(soundEnabled);
  const sessionRef = useRef<RideSession | null>(session);
  const activeLegRef = useRef<RideLegPlan | null>(activeLeg);
  const progressRef = useRef<RideProgress | null>(progress);
  const gpsPositionRef = useRef<RideGpsPosition | null>(gpsPosition);
  const lastStopIndexRef = useRef<number | null>(null);
  const lastGpsFixAtRef = useRef<number>(0);
  const firedAlertsRef = useRef<Set<RideAlertStage>>(new Set());
  const radarSessionKeyRef = useRef<string>('');
  const radarSentAnyRef = useRef(false);
  const lastRadarSentAtRef = useRef<number>(0);
  const radarSendingRef = useRef(false);
  const shareRadarRef = useRef(shareRadar);

  useEffect(() => {
    langRef.current = lang;
    stopLandmarksRef.current = stopLandmarks;
    soundEnabledRef.current = soundEnabled;
    sessionRef.current = session;
    activeLegRef.current = activeLeg;
    progressRef.current = progress;
    gpsPositionRef.current = gpsPosition;
    shareRadarRef.current = shareRadar;
  }, [lang, stopLandmarks, soundEnabled, session, activeLeg, progress, gpsPosition, shareRadar]);

  const fireStageAlert = useCallback((stage: RideAlertStage, leg: RideLegPlan) => {
    if (stage === 'riding') return;
    if (firedAlertsRef.current.has(stage)) return;
    firedAlertsRef.current.add(stage);

    triggerRideVibration(stage);

    if (!soundEnabledRef.current) return;

    playRideAlertTone(stage);

    const currentLang = langRef.current;
    const tr = TRANSLATIONS[currentLang].ride;
    const targetStop = leg.stops[leg.targetStopIndex] ?? leg.stops[leg.stops.length - 1];
    const targetName = targetStop ? resolveStopLabel(targetStop, currentLang).text : '';
    const landmark = targetStop
      ? resolveStopLandmark(stopLandmarksRef.current, targetStop.id, currentLang)
      : null;
    const landmarkSuffix = landmark
      ? `${currentLang === 'ar' ? '، ' : ', '}${tr.voiceNearPrefix} ${landmark.label.text}`
      : '';

    if (stage === 'approaching') {
      speakRideAnnouncement(
        `${tr.voiceApproachingPrefix} ${targetName}${landmarkSuffix}`,
        currentLang,
      );
    } else if (stage === 'arriving') {
      const prefix = leg.isTransferLeg ? tr.voiceTransferPrefix : tr.voiceArrivingPrefix;
      speakRideAnnouncement(`${prefix} ${targetName}${landmarkSuffix}`, currentLang);
    } else if (stage === 'passed') {
      speakRideAnnouncement(tr.voicePassedText, currentLang);
    }
  }, []);

  const isActive = session !== null;

  // Geolocation live watch lifecycle
  useEffect(() => {
    if (!isActive) return;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const nextPos: RideGpsPosition = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : 50,
          heading:
            typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading)
              ? pos.coords.heading
              : null,
          speed:
            typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed)
              ? pos.coords.speed
              : null,
          timestamp: pos.timestamp || Date.now(),
        };

        lastGpsFixAtRef.current = Date.now();
        setGpsPosition(nextPos);
        setGpsStatus('tracking');

        const currentLeg = activeLegRef.current;
        if (!currentLeg) return;

        const nextProgress = computeRideProgress(currentLeg, nextPos, lastStopIndexRef.current);
        lastStopIndexRef.current = nextProgress.offRoute ? lastStopIndexRef.current : nextProgress.currentStopIndex;
        setProgress(nextProgress);

        if (!nextProgress.offRoute && nextProgress.stage !== 'riding') {
          fireStageAlert(nextProgress.stage, currentLeg);
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('denied');
          return;
        }
        if (
          err.code === err.TIMEOUT &&
          lastGpsFixAtRef.current > 0 &&
          Date.now() - lastGpsFixAtRef.current < GPS_TIMEOUT_GRACE_MS
        ) {
          return;
        }
        setGpsStatus('error');
      },
      {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 15000,
      },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isActive, gpsAttempt, fireStageAlert]);

  // Screen Wake Lock lifecycle with visibilitychange re-acquisition
  useEffect(() => {
    if (!isActive) return;

    let cancelled = false;
    let sentinel: Awaited<ReturnType<typeof requestScreenWakeLock>> = null;

    const acquire = async () => {
      const next = await requestScreenWakeLock(() => {
        if (!cancelled) {
          setWakeLockActive(false);
        }
      });
      if (cancelled) {
        void releaseScreenWakeLock(next);
        return;
      }
      sentinel = next;
      setWakeLockActive(Boolean(next));
    };

    void acquire();

    const handleVisibilityChange = () => {
      if (!cancelled && document.visibilityState === 'visible') {
        void acquire();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void releaseScreenWakeLock(sentinel);
    };
  }, [isActive]);

  const initializeSession = useCallback((nextSession: RideSession) => {
    unlockRideAudio();
    firedAlertsRef.current.clear();
    lastStopIndexRef.current = null;
    lastGpsFixAtRef.current = 0;
    radarSessionKeyRef.current = generateRadarSessionKey('rid');
    radarSentAnyRef.current = false;
    lastRadarSentAtRef.current = 0;

    const firstLeg = nextSession.legs[nextSession.activeLegIndex] ?? null;
    const initialProgress = firstLeg ? getInitialRideProgress(firstLeg) : null;
    const hasGeo = typeof navigator !== 'undefined' && 'geolocation' in navigator;

    sessionRef.current = nextSession;
    activeLegRef.current = firstLeg;
    progressRef.current = initialProgress;
    gpsPositionRef.current = null;

    setSession(nextSession);
    setProgress(initialProgress);
    setGpsPosition(null);
    setGpsStatus(hasGeo ? 'searching' : 'unavailable');
    setFollowGps(true);
    setWakeLockActive(false);
    setShareRadar(false);
    setRadarNetworkState('idle');
    setGpsAttempt((prev) => prev + 1);

    if (soundEnabledRef.current) {
      playRideAlertTone('start');
    }
  }, []);

  const startFromItinerary = useCallback(
    (itinerary: TripItinerary) => {
      if (itinerary.legs.length === 0) return;
      initializeSession(buildRideSessionFromItinerary(itinerary));
    },
    [initializeSession],
  );

  const startFromLine = useCallback(
    (line: BusLine, direction: DirectionMode, targetStopIndex?: number) => {
      if (line.stops.length < 2) return;
      initializeSession(buildRideSessionFromLine(line, direction, targetStopIndex));
    },
    [initializeSession],
  );

  const stopRide = useCallback(() => {
    if (radarSentAnyRef.current && radarSessionKeyRef.current) {
      clearLiveBusSignal(radarSessionKeyRef.current);
    }
    radarSentAnyRef.current = false;
    lastRadarSentAtRef.current = 0;
    radarSessionKeyRef.current = '';
    cancelRideSpeech();
    firedAlertsRef.current.clear();
    lastStopIndexRef.current = null;
    lastGpsFixAtRef.current = 0;
    sessionRef.current = null;
    activeLegRef.current = null;
    progressRef.current = null;
    gpsPositionRef.current = null;
    setSession(null);
    setProgress(null);
    setGpsPosition(null);
    setWakeLockActive(false);
    setShareRadar(false);
    setRadarNetworkState('idle');
  }, []);

  const toggleShareRadar = useCallback(() => {
    if (!radarEnabled) return;
    setShareRadar((prev) => {
      const next = !prev;
      if (!next) {
        if (radarSentAnyRef.current && radarSessionKeyRef.current) {
          clearLiveBusSignal(radarSessionKeyRef.current);
        }
        radarSentAnyRef.current = false;
        lastRadarSentAtRef.current = 0;
        setRadarNetworkState('idle');
      } else {
        lastRadarSentAtRef.current = 0;
        setRadarNetworkState('idle');
      }
      return next;
    });
  }, [radarEnabled]);

  const radarEligible =
    isActive &&
    shareRadar &&
    radarEnabled &&
    activeLeg !== null &&
    gpsStatus === 'tracking' &&
    gpsPosition !== null &&
    progress !== null &&
    !progress.offRoute &&
    gpsPosition.accuracy <= RADAR_MAX_ACCURACY_METERS;

  const radarStatus: RideRadarStatus =
    !isActive || !shareRadar || !radarEnabled
      ? 'off'
      : !radarEligible
        ? 'waiting_route'
        : radarNetworkState === 'sharing'
          ? 'sharing'
          : radarNetworkState === 'error'
            ? 'error'
            : 'waiting_route';

  // Anonymous live bus radar publishing while opted in and locked on route
  useEffect(() => {
    if (!isActive || !shareRadar || !radarEnabled || !activeLeg) return;

    const handlePageHide = () => {
      if (radarSentAnyRef.current && radarSessionKeyRef.current) {
        clearLiveBusSignal(radarSessionKeyRef.current);
      }
    };
    window.addEventListener('pagehide', handlePageHide);

    if (!radarEligible || !gpsPosition || !progress) {
      return () => {
        window.removeEventListener('pagehide', handlePageHide);
      };
    }

    const now = Date.now();
    if (!radarSendingRef.current && now - lastRadarSentAtRef.current >= RADAR_PUSH_INTERVAL_MS) {
      radarSendingRef.current = true;
      lastRadarSentAtRef.current = now;
      if (!radarSessionKeyRef.current) {
        radarSessionKeyRef.current = generateRadarSessionKey('rid');
      }
      const curStop = activeLeg.stops[progress.currentStopIndex];
      const stopName = curStop ? curStop.name_en || curStop.name_ar || null : null;

      void publishLiveBusSignal({
        session_key: radarSessionKeyRef.current,
        line_number: activeLeg.line.number,
        direction: sessionRef.current?.direction ?? 'outbound',
        signal_type: 'live_ride',
        lat: gpsPosition.lat,
        lng: gpsPosition.lng,
        stop_name: stopName,
      }).then((res) => {
        radarSendingRef.current = false;
        if (!shareRadarRef.current || !sessionRef.current) return;
        if (res === 'sent') {
          radarSentAnyRef.current = true;
          setRadarNetworkState('sharing');
        } else {
          setRadarNetworkState('error');
        }
      });
    }

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [isActive, shareRadar, radarEnabled, radarEligible, activeLeg, gpsPosition, progress]);

  const setTargetStopIndex = useCallback((nextTargetIdx: number) => {
    const prev = sessionRef.current;
    if (!prev) return;
    const leg = prev.legs[prev.activeLegIndex];
    if (!leg) return;

    const maxIdx = Math.max(0, leg.stops.length - 1);
    const clamped = Math.min(maxIdx, Math.max(Math.min(1, maxIdx), nextTargetIdx));
    const updatedLeg: RideLegPlan = { ...leg, targetStopIndex: clamped };
    const updatedSession: RideSession = {
      ...prev,
      legs: prev.legs.map((item, idx) => (idx === prev.activeLegIndex ? updatedLeg : item)),
    };

    firedAlertsRef.current.clear();
    sessionRef.current = updatedSession;
    activeLegRef.current = updatedLeg;

    const currentPos = gpsPositionRef.current;
    const nextProgress = currentPos
      ? computeRideProgress(updatedLeg, currentPos, lastStopIndexRef.current)
      : computeManualRideProgress(updatedLeg, progressRef.current?.currentStopIndex ?? 0);

    progressRef.current = nextProgress;
    setSession(updatedSession);
    setProgress(nextProgress);
  }, []);

  const advanceToNextLeg = useCallback(() => {
    unlockRideAudio();
    cancelRideSpeech();

    const prev = sessionRef.current;
    if (!prev) return;
    const nextIdx = prev.activeLegIndex + 1;
    const nextLeg = prev.legs[nextIdx];
    if (!nextLeg) return;

    const updatedSession: RideSession = { ...prev, activeLegIndex: nextIdx };
    firedAlertsRef.current.clear();
    lastStopIndexRef.current = null;
    sessionRef.current = updatedSession;
    activeLegRef.current = nextLeg;

    const currentPos = gpsPositionRef.current;
    let nextProgress: RideProgress;
    if (currentPos) {
      nextProgress = computeRideProgress(nextLeg, currentPos, null);
      lastStopIndexRef.current = nextProgress.offRoute ? null : nextProgress.currentStopIndex;
    } else {
      nextProgress = getInitialRideProgress(nextLeg);
    }

    progressRef.current = nextProgress;
    setSession(updatedSession);
    setProgress(nextProgress);

    if (soundEnabledRef.current) {
      playRideAlertTone('start');
    }
  }, []);

  const retryGps = useCallback(() => {
    unlockRideAudio();
    const hasGeo = typeof navigator !== 'undefined' && 'geolocation' in navigator;
    if (!hasGeo) {
      setGpsStatus('unavailable');
      return;
    }
    setGpsStatus('searching');
    setGpsAttempt((prev) => prev + 1);
  }, []);

  const manualSyncStop = useCallback(
    (stopIndex: number) => {
      unlockRideAudio();
      const leg = activeLegRef.current;
      if (!leg) return;

      lastStopIndexRef.current = stopIndex;
      const nextProgress = computeManualRideProgress(leg, stopIndex);
      setProgress(nextProgress);

      if (nextProgress.stage !== 'riding') {
        fireStageAlert(nextProgress.stage, leg);
      }
    },
    [fireStageAlert],
  );

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) {
        unlockRideAudio();
      } else {
        cancelRideSpeech();
      }
      return next;
    });
  }, []);

  const testAlert = useCallback(() => {
    unlockRideAudio();
    triggerRideVibration('approaching');
    if (soundEnabledRef.current) {
      playRideAlertTone('approaching');
      const currentLang = langRef.current;
      speakRideAnnouncement(TRANSLATIONS[currentLang].ride.voiceTestText, currentLang);
    }
  }, []);

  return {
    session,
    activeLeg,
    progress,
    gpsPosition,
    gpsStatus,
    soundEnabled,
    followGps,
    wakeLockActive,
    shareRadar,
    radarStatus,
    startFromItinerary,
    startFromLine,
    stopRide,
    setTargetStopIndex,
    advanceToNextLeg,
    retryGps,
    manualSyncStop,
    toggleSound,
    toggleShareRadar,
    setFollowGps,
    testAlert,
  };
}
