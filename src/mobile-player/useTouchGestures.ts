import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActiveMobileSheet,
  DoubleTapSeekFeedback,
  GestureHudState,
} from './types';

interface UseTouchGesturesOptions {
  isTouchDevice: boolean;
  isCssRotatedLandscape: boolean;
  isPlaying: boolean;
  isEmbedMode: boolean;
  isScrubbing: boolean;
  volume: number;
  brightness: number;
  seekStepSeconds?: number;
  autoHideDelayMs?: number;
  onSeekBy: (delta: number) => void;
  onVolumeChange: (vol: number) => void;
  onBrightnessChange: (val: number) => void;
  onTogglePlay: () => void;
  onToggleFullscreen: () => void;
}

export function isPlayerControlTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      '[data-vpm-control="true"], button, input, select, textarea, a, [role="slider"]'
    )
  );
}

// Dead-zone margin from viewport edges to avoid interfering with Android back-swipe,
// notification drawer pull-down, and iOS home indicator swipe-up.
const SYSTEM_EDGE_GUARD_PX = 22;
const DOUBLE_TAP_WINDOW_MS = 280;
const SEEK_STACK_RESET_MS = 900;
const VERTICAL_SWIPE_THRESHOLD_PX = 16;

export function useTouchGestures({
  isTouchDevice,
  isCssRotatedLandscape,
  isPlaying,
  isEmbedMode,
  isScrubbing,
  volume,
  brightness,
  seekStepSeconds = 10,
  autoHideDelayMs = 3200,
  onSeekBy,
  onVolumeChange,
  onBrightnessChange,
  onTogglePlay,
  onToggleFullscreen,
}: UseTouchGesturesOptions) {
  const [controlsVisible, setControlsVisible] = useState(true);
  const [activeSheet, setActiveSheet] = useState<ActiveMobileSheet>(null);
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const [unlockHintVisible, setUnlockHintVisible] = useState(false);
  const [doubleTapFeedback, setDoubleTapFeedback] =
    useState<DoubleTapSeekFeedback | null>(null);
  const [gestureHud, setGestureHud] = useState<GestureHudState | null>(null);

  const hideTimerRef = useRef<number | null>(null);
  const unlockTimerRef = useRef<number | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const seekClearTimerRef = useRef<number | null>(null);
  const hudClearTimerRef = useRef<number | null>(null);

  const lastTapRef = useRef<{
    time: number;
    side: 'left' | 'center' | 'right';
  } | null>(null);
  const stackedSeekRef = useRef<{
    side: 'left' | 'right';
    seconds: number;
    time: number;
  } | null>(null);

  const swipeStartRef = useRef<{
    x: number;
    y: number;
    side: 'left' | 'right';
    initialVal: number;
    engaged: boolean;
    ignoredForEdge: boolean;
  } | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleAutoHide = useCallback(() => {
    clearHideTimer();
    if (!isPlaying || activeSheet !== null || isScrubbing || isEmbedMode) {
      return;
    }
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, autoHideDelayMs);
  }, [
    activeSheet,
    autoHideDelayMs,
    clearHideTimer,
    isEmbedMode,
    isPlaying,
    isScrubbing,
  ]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleAutoHide();
  }, [scheduleAutoHide]);

  useEffect(() => {
    if (!isPlaying || activeSheet !== null || isScrubbing || isEmbedMode) {
      clearHideTimer();
      setControlsVisible(true);
    } else {
      scheduleAutoHide();
    }
    return clearHideTimer;
  }, [
    activeSheet,
    clearHideTimer,
    isEmbedMode,
    isPlaying,
    isScrubbing,
    scheduleAutoHide,
  ]);

  useEffect(() => {
    return () => {
      clearHideTimer();
      if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      if (seekClearTimerRef.current) window.clearTimeout(seekClearTimerRef.current);
      if (hudClearTimerRef.current) window.clearTimeout(hudClearTimerRef.current);
    };
  }, [clearHideTimer]);

  const flashUnlockHint = useCallback(() => {
    setUnlockHintVisible(true);
    if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
    unlockTimerRef.current = window.setTimeout(() => {
      setUnlockHintVisible(false);
    }, 2600);
  }, []);

  const openSheet = useCallback((sheet: Exclude<ActiveMobileSheet, null>) => {
    setActiveSheet((prev) => (prev === sheet ? null : sheet));
    setControlsVisible(true);
  }, []);

  const closeSheet = useCallback(() => {
    setActiveSheet(null);
  }, []);

  const toggleScreenLock = useCallback(() => {
    setIsScreenLocked((prev) => {
      const next = !prev;
      if (next) {
        setActiveSheet(null);
        setUnlockHintVisible(true);
        if (unlockTimerRef.current) window.clearTimeout(unlockTimerRef.current);
        unlockTimerRef.current = window.setTimeout(() => {
          setUnlockHintVisible(false);
        }, 2400);
      } else {
        setControlsVisible(true);
      }
      return next;
    });
  }, []);

  const triggerDoubleTapSeek = useCallback(
    (side: 'left' | 'right') => {
      const now = Date.now();
      const prev = stackedSeekRef.current;
      const stackedSeconds =
        prev &&
        prev.side === side &&
        now - prev.time < SEEK_STACK_RESET_MS
          ? prev.seconds + seekStepSeconds
          : seekStepSeconds;

      stackedSeekRef.current = { side, seconds: stackedSeconds, time: now };
      onSeekBy(side === 'left' ? -seekStepSeconds : seekStepSeconds);

      setDoubleTapFeedback({
        side,
        seconds: stackedSeconds,
        nonce: now,
      });

      if (seekClearTimerRef.current) {
        window.clearTimeout(seekClearTimerRef.current);
      }
      seekClearTimerRef.current = window.setTimeout(() => {
        setDoubleTapFeedback(null);
        stackedSeekRef.current = null;
      }, SEEK_STACK_RESET_MS);
    },
    [onSeekBy, seekStepSeconds]
  );

  // Compute logical left/center/right zone cleanly regardless of CSS rotation
  const resolveTouchZone = useCallback(
    (
      touch: React.Touch,
      rect: DOMRect
    ): { side: 'left' | 'center' | 'right'; half: 'left' | 'right' } => {
      const normX = isCssRotatedLandscape
        ? (touch.clientY - rect.top) / Math.max(1, rect.height)
        : (touch.clientX - rect.left) / Math.max(1, rect.width);

      const half: 'left' | 'right' = normX < 0.5 ? 'left' : 'right';
      const side: 'left' | 'center' | 'right' =
        normX < 0.38 ? 'left' : normX > 0.62 ? 'right' : 'center';
      return { side, half };
    },
    [isCssRotatedLandscape]
  );

  const isNearSystemEdge = useCallback((touch: React.Touch): boolean => {
    if (typeof window === 'undefined') return false;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return (
      touch.clientX < SYSTEM_EDGE_GUARD_PX ||
      touch.clientX > vw - SYSTEM_EDGE_GUARD_PX ||
      touch.clientY < SYSTEM_EDGE_GUARD_PX ||
      touch.clientY > vh - SYSTEM_EDGE_GUARD_PX
    );
  }, []);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (isPlayerControlTarget(e.target)) return;
      if (e.touches.length !== 1) {
        swipeStartRef.current = null;
        return;
      }

      if (isScreenLocked) {
        flashUnlockHint();
        return;
      }

      const touch = e.touches[0];
      const rect = e.currentTarget.getBoundingClientRect();
      const { half } = resolveTouchZone(touch, rect);

      swipeStartRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        side: half,
        initialVal: half === 'left' ? brightness : volume,
        engaged: false,
        ignoredForEdge: isNearSystemEdge(touch),
      };
    },
    [
      brightness,
      flashUnlockHint,
      isNearSystemEdge,
      isScreenLocked,
      resolveTouchZone,
      volume,
    ]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const start = swipeStartRef.current;
      if (
        !start ||
        start.ignoredForEdge ||
        isScreenLocked ||
        activeSheet !== null ||
        e.touches.length !== 1
      ) {
        return;
      }

      const touch = e.touches[0];
      // Map physical touch travel to player's visual vertical & horizontal axes:
      // On normal orientation: visualUp = start.y - touch.clientY, visualHoriz = touch.clientX - start.x.
      // On 90deg clockwise CSS rotation: player visual-up = moving finger toward physical right (touch.clientX - start.x).
      const visualUp = isCssRotatedLandscape
        ? touch.clientX - start.x
        : start.y - touch.clientY;
      const visualHoriz = isCssRotatedLandscape
        ? touch.clientY - start.y
        : touch.clientX - start.x;

      if (!start.engaged) {
        if (
          Math.abs(visualUp) < VERTICAL_SWIPE_THRESHOLD_PX ||
          Math.abs(visualUp) < Math.abs(visualHoriz) * 1.25
        ) {
          return;
        }
        start.engaged = true;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      // Cancel any pending single tap when vertical drag starts
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }

      const delta = visualUp / 190;
      if (start.side === 'left') {
        const nextB = Math.max(0.35, Math.min(1.35, start.initialVal + delta));
        onBrightnessChange(nextB);
        setGestureHud({ type: 'brightness', value: nextB });
      } else {
        const nextV = Math.max(0, Math.min(1, start.initialVal + delta));
        onVolumeChange(nextV);
        setGestureHud({ type: 'volume', value: nextV });
      }

      if (hudClearTimerRef.current) {
        window.clearTimeout(hudClearTimerRef.current);
      }
      hudClearTimerRef.current = window.setTimeout(() => {
        setGestureHud(null);
      }, 850);
    },
    [
      activeSheet,
      isCssRotatedLandscape,
      isScreenLocked,
      onBrightnessChange,
      onVolumeChange,
    ]
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (isPlayerControlTarget(e.target)) {
        swipeStartRef.current = null;
        return;
      }

      const start = swipeStartRef.current;
      swipeStartRef.current = null;

      if (isScreenLocked) return;

      if (start?.engaged) {
        scheduleAutoHide();
        return;
      }

      if (activeSheet !== null) {
        setActiveSheet(null);
        return;
      }

      const touch = e.changedTouches[0];
      if (!touch) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const { side } = resolveTouchZone(touch, rect);
      const now = Date.now();

      if (
        side !== 'center' &&
        lastTapRef.current &&
        lastTapRef.current.side === side &&
        now - lastTapRef.current.time < DOUBLE_TAP_WINDOW_MS
      ) {
        if (singleTapTimerRef.current) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = null;
        triggerDoubleTapSeek(side);
        revealControls();
        return;
      }

      lastTapRef.current = { time: now, side };
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
      }
      singleTapTimerRef.current = window.setTimeout(() => {
        singleTapTimerRef.current = null;
        lastTapRef.current = null;
        setControlsVisible((prev) => {
          const next = !prev;
          if (next) scheduleAutoHide();
          return next;
        });
      }, 220);
    },
    [
      activeSheet,
      isScreenLocked,
      resolveTouchZone,
      revealControls,
      scheduleAutoHide,
      triggerDoubleTapSeek,
    ]
  );

  const handleTouchCancel = useCallback(() => {
    swipeStartRef.current = null;
  }, []);

  const handleMouseClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isTouchDevice || isPlayerControlTarget(e.target)) return;
      if (isScreenLocked) {
        flashUnlockHint();
        return;
      }
      if (activeSheet !== null) {
        setActiveSheet(null);
        return;
      }
      onTogglePlay();
      revealControls();
    },
    [
      activeSheet,
      flashUnlockHint,
      isScreenLocked,
      isTouchDevice,
      onTogglePlay,
      revealControls,
    ]
  );

  const handleMouseDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isTouchDevice || isPlayerControlTarget(e.target) || isScreenLocked) {
        return;
      }
      onToggleFullscreen();
    },
    [isScreenLocked, isTouchDevice, onToggleFullscreen]
  );

  const handleMouseMove = useCallback(() => {
    if (isTouchDevice || isScreenLocked) return;
    revealControls();
  }, [isScreenLocked, isTouchDevice, revealControls]);

  return {
    controlsVisible,
    setControlsVisible,
    revealControls,
    scheduleAutoHide,
    activeSheet,
    openSheet,
    closeSheet,
    isScreenLocked,
    unlockHintVisible,
    toggleScreenLock,
    doubleTapFeedback,
    gestureHud,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
    handleMouseClick,
    handleMouseDoubleClick,
    handleMouseMove,
  };
}
