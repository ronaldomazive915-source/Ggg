import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActiveSheet, GestureFeedback, HoldSeekState } from './types';

interface UseMobileAdaptationOptions {
  controlsHideDelayMs: number;
  enableGestures: boolean;
  isTouchDevice: boolean;
  isCssRotatedLandscape: boolean;
  isPlaying: boolean;
  isEmbedMode: boolean;
  volume: number;
  brightness: number;
  seekStepSeconds: number;
  onVolumeChange: (v: number) => void;
  onBrightnessChange: (b: number) => void;
  onSeekBy: (delta: number) => void;
  onTogglePlay: () => void;
}

export function isInteractiveControlTarget(
  target: EventTarget | null
): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      '[data-vp-control="true"], button, input, select, textarea, a, [role="slider"]'
    )
  );
}

const HOLD_ACTIVATION_MS = 260;
const HOLD_TICK_MS = 160;
const HOLD_STEP_SECONDS = 1.6;

export function useMobileAdaptation({
  controlsHideDelayMs,
  enableGestures,
  isTouchDevice,
  isCssRotatedLandscape,
  isPlaying,
  isEmbedMode,
  volume,
  brightness,
  seekStepSeconds,
  onVolumeChange,
  onBrightnessChange,
  onSeekBy,
  onTogglePlay,
}: UseMobileAdaptationOptions) {
  const [controlsVisible, setControlsVisible] = useState(true);
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [showUnlockPrompt, setShowUnlockPrompt] = useState(false);
  const [seekFeedback, setSeekFeedback] = useState<{
    side: 'left' | 'right';
    seconds: number;
  } | null>(null);
  const [gestureFeedback, setGestureFeedback] =
    useState<GestureFeedback | null>(null);
  const [holdSeekState, setHoldSeekState] = useState<HoldSeekState | null>(null);

  const hideTimerRef = useRef<number | null>(null);
  const unlockTimerRef = useRef<number | null>(null);
  const seekTimerRef = useRef<number | null>(null);
  const gestureTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number } | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);

  const holdStartTimerRef = useRef<number | null>(null);
  const holdIntervalRef = useRef<number | null>(null);
  const holdTriggeredRef = useRef(false);
  const holdAccumulatedRef = useRef(0);
  const mouseHoldOriginRef = useRef<{ x: number; y: number } | null>(null);

  const onSeekByRef = useRef(onSeekBy);
  onSeekByRef.current = onSeekBy;

  const touchStartRef = useRef<{
    x: number;
    y: number;
    side: 'left' | 'right';
    startVal: number;
    moved: boolean;
  } | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const stopHoldAdvance = useCallback(() => {
    if (holdStartTimerRef.current !== null) {
      window.clearTimeout(holdStartTimerRef.current);
      holdStartTimerRef.current = null;
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
    setHoldSeekState(null);
  }, []);

  const scheduleHideControls = useCallback(() => {
    clearHideTimer();
    if (isEmbedMode || activeSheet !== null || !isPlaying) {
      return;
    }
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, controlsHideDelayMs);
  }, [activeSheet, clearHideTimer, controlsHideDelayMs, isEmbedMode, isPlaying]);

  const showControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHideControls();
  }, [scheduleHideControls]);

  const beginHoldAdvanceTimer = useCallback(() => {
    stopHoldAdvance();
    holdTriggeredRef.current = false;
    holdAccumulatedRef.current = 0;

    holdStartTimerRef.current = window.setTimeout(() => {
      holdStartTimerRef.current = null;
      holdTriggeredRef.current = true;

      if (singleTapTimerRef.current !== null) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapRef.current = null;

      onSeekByRef.current(HOLD_STEP_SECONDS);
      holdAccumulatedRef.current = HOLD_STEP_SECONDS;
      setHoldSeekState({
        active: true,
        secondsAdded: Math.round(holdAccumulatedRef.current),
      });

      holdIntervalRef.current = window.setInterval(() => {
        onSeekByRef.current(HOLD_STEP_SECONDS);
        holdAccumulatedRef.current += HOLD_STEP_SECONDS;
        setHoldSeekState({
          active: true,
          secondsAdded: Math.max(1, Math.round(holdAccumulatedRef.current)),
        });
      }, HOLD_TICK_MS);
    }, HOLD_ACTIVATION_MS);
  }, [stopHoldAdvance]);

  useEffect(() => {
    if (!isPlaying || activeSheet !== null || isEmbedMode) {
      setControlsVisible(true);
      clearHideTimer();
    } else {
      scheduleHideControls();
    }
    return clearHideTimer;
  }, [
    activeSheet,
    clearHideTimer,
    isEmbedMode,
    isPlaying,
    scheduleHideControls,
  ]);

  useEffect(() => {
    return () => {
      clearHideTimer();
      stopHoldAdvance();
      if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
      if (seekTimerRef.current) window.clearTimeout(seekTimerRef.current);
      if (gestureTimerRef.current) window.clearTimeout(gestureTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
    };
  }, [clearHideTimer, stopHoldAdvance]);

  const revealUnlockButton = useCallback(() => {
    setShowUnlockPrompt(true);
    if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
    unlockTimerRef.current = window.setTimeout(() => {
      setShowUnlockPrompt(false);
    }, 2800);
  }, []);

  const triggerSeekIndicator = useCallback(
    (side: 'left' | 'right', seconds: number) => {
      setSeekFeedback({ side, seconds });
      if (seekTimerRef.current) window.clearTimeout(seekTimerRef.current);
      seekTimerRef.current = window.setTimeout(() => {
        setSeekFeedback(null);
      }, 950);
    },
    []
  );

  const toggleSheet = useCallback(
    (sheet: Exclude<ActiveSheet, null>) => {
      setActiveSheet((prev) => (prev === sheet ? null : sheet));
      setControlsVisible(true);
    },
    []
  );

  const closeSheet = useCallback(() => {
    setActiveSheet(null);
  }, []);

  // Touch handlers attached ONLY to the background video gesture surface (never wrapping control buttons)
  const handleSurfaceTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (isInteractiveControlTarget(e.target)) return;
      if (isLocked) {
        revealUnlockButton();
        return;
      }
      if (!enableGestures || e.touches.length !== 1) return;

      const touch = e.touches[0];
      const rect = e.currentTarget.getBoundingClientRect();
      const side: 'left' | 'right' = isCssRotatedLandscape
        ? touch.clientY - rect.top < rect.height / 2
          ? 'left'
          : 'right'
        : touch.clientX - rect.left < rect.width / 2
          ? 'left'
          : 'right';

      touchStartRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        side,
        startVal: side === 'left' ? brightness : volume,
        moved: false,
      };

      beginHoldAdvanceTimer();
    },
    [
      beginHoldAdvanceTimer,
      brightness,
      enableGestures,
      isCssRotatedLandscape,
      isLocked,
      revealUnlockButton,
      volume,
    ]
  );

  const handleSurfaceTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const start = touchStartRef.current;
      if (!start || isLocked || !enableGestures || e.touches.length !== 1) {
        return;
      }

      const touch = e.touches[0];
      const rawDx = touch.clientX - start.x;
      const rawDy = start.y - touch.clientY;

      // If user moves finger significantly before hold triggers, cancel hold-to-advance so swipe gestures stay crisp
      if (!holdTriggeredRef.current && Math.hypot(rawDx, rawDy) > 12) {
        if (holdStartTimerRef.current !== null) {
          window.clearTimeout(holdStartTimerRef.current);
          holdStartTimerRef.current = null;
        }
      }

      // While user is holding and advancing continuously, ignore minor jitter
      if (holdTriggeredRef.current) {
        return;
      }

      // When rotated 90deg clockwise, player-vertical upward swipe corresponds to moving left-to-right on screen
      const dx = isCssRotatedLandscape ? touch.clientY - start.y : rawDx;
      const dy = isCssRotatedLandscape ? touch.clientX - start.x : rawDy;

      if (!start.moved) {
        if (Math.abs(dy) < 16 || Math.abs(dy) < Math.abs(dx)) {
          return;
        }
        start.moved = true;
      }

      const delta = dy / 220;
      if (start.side === 'left') {
        const nextB = Math.max(0.25, Math.min(1.5, start.startVal + delta));
        onBrightnessChange(nextB);
        setGestureFeedback({ type: 'brightness', value: nextB });
      } else {
        const nextV = Math.max(0, Math.min(1, start.startVal + delta));
        onVolumeChange(nextV);
        setGestureFeedback({ type: 'volume', value: nextV });
      }

      if (gestureTimerRef.current) window.clearTimeout(gestureTimerRef.current);
      gestureTimerRef.current = window.setTimeout(() => {
        setGestureFeedback(null);
      }, 900);
    },
    [
      enableGestures,
      isCssRotatedLandscape,
      isLocked,
      onBrightnessChange,
      onVolumeChange,
    ]
  );

  const handleSurfaceTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      stopHoldAdvance();

      if (isInteractiveControlTarget(e.target)) {
        touchStartRef.current = null;
        holdTriggeredRef.current = false;
        return;
      }

      const start = touchStartRef.current;
      touchStartRef.current = null;

      if (holdTriggeredRef.current) {
        holdTriggeredRef.current = false;
        scheduleHideControls();
        return;
      }

      if (isLocked) return;
      if (start?.moved) {
        scheduleHideControls();
        return;
      }

      const touch = e.changedTouches[0];
      if (!touch) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const isLeft = isCssRotatedLandscape
        ? touch.clientY - rect.top < rect.height / 2
        : touch.clientX - rect.left < rect.width / 2;
      const now = Date.now();

      if (
        enableGestures &&
        lastTapRef.current &&
        now - lastTapRef.current.time < 280
      ) {
        if (singleTapTimerRef.current) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = null;

        onSeekBy(isLeft ? -seekStepSeconds : seekStepSeconds);
        triggerSeekIndicator(
          isLeft ? 'left' : 'right',
          seekStepSeconds
        );
        showControls();
        return;
      }

      lastTapRef.current = { time: now, x: touch.clientX };
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
      }
      singleTapTimerRef.current = window.setTimeout(() => {
        lastTapRef.current = null;
        if (activeSheet !== null) {
          setActiveSheet(null);
          return;
        }
        setControlsVisible((prev) => {
          const next = !prev;
          if (next) scheduleHideControls();
          return next;
        });
      }, 220);
    },
    [
      activeSheet,
      enableGestures,
      isCssRotatedLandscape,
      isLocked,
      onSeekBy,
      scheduleHideControls,
      seekStepSeconds,
      showControls,
      stopHoldAdvance,
      triggerSeekIndicator,
    ]
  );

  const handleSurfaceTouchCancel = useCallback(() => {
    stopHoldAdvance();
    touchStartRef.current = null;
    holdTriggeredRef.current = false;
  }, [stopHoldAdvance]);

  const handleSurfaceMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isTouchDevice || e.button !== 0) return;
      if (isInteractiveControlTarget(e.target)) return;
      if (isLocked || !enableGestures) return;
      mouseHoldOriginRef.current = { x: e.clientX, y: e.clientY };
      beginHoldAdvanceTimer();
    },
    [beginHoldAdvanceTimer, enableGestures, isLocked, isTouchDevice]
  );

  const handleSurfaceMouseUp = useCallback(() => {
    stopHoldAdvance();
    mouseHoldOriginRef.current = null;
  }, [stopHoldAdvance]);

  const handleSurfaceMouseLeave = useCallback(() => {
    stopHoldAdvance();
    mouseHoldOriginRef.current = null;
  }, [stopHoldAdvance]);

  const handleSurfaceMouseClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      // On touch devices, touch handlers already manage tap behavior cleanly
      if (isTouchDevice) return;
      if (isInteractiveControlTarget(e.target)) return;
      if (holdTriggeredRef.current) {
        holdTriggeredRef.current = false;
        return;
      }
      if (isLocked) {
        revealUnlockButton();
        return;
      }
      if (activeSheet !== null) {
        setActiveSheet(null);
        return;
      }
      onTogglePlay();
      showControls();
    },
    [
      activeSheet,
      isLocked,
      isTouchDevice,
      onTogglePlay,
      revealUnlockButton,
      showControls,
    ]
  );

  const handleSurfaceMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isTouchDevice || isLocked) return;
      const origin = mouseHoldOriginRef.current;
      if (
        origin &&
        !holdTriggeredRef.current &&
        Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 16
      ) {
        if (holdStartTimerRef.current !== null) {
          window.clearTimeout(holdStartTimerRef.current);
          holdStartTimerRef.current = null;
        }
      }
      showControls();
    },
    [isLocked, isTouchDevice, showControls]
  );

  return {
    controlsVisible,
    setControlsVisible,
    showControls,
    scheduleHideControls,
    activeSheet,
    setActiveSheet,
    toggleSheet,
    closeSheet,
    isLocked,
    setIsLocked,
    showUnlockPrompt,
    revealUnlockButton,
    seekFeedback,
    gestureFeedback,
    holdSeekState,
    handleSurfaceTouchStart,
    handleSurfaceTouchMove,
    handleSurfaceTouchEnd,
    handleSurfaceTouchCancel,
    handleSurfaceMouseDown,
    handleSurfaceMouseUp,
    handleSurfaceMouseLeave,
    handleSurfaceMouseClick,
    handleSurfaceMouseMove,
  };
}
