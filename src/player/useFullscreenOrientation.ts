import { RefObject, useCallback, useEffect, useState } from 'react';
import { BrowserCapabilities, OrientationMode } from './types';

interface UseFullscreenOrientationOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  capabilities: BrowserCapabilities;
  autoLandscapeFullscreen: boolean;
  isEmbedMode: boolean;
}

type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenEl = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type WebkitVideoEl = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
};

function readViewportOrientation(): OrientationMode {
  if (typeof window === 'undefined') return 'landscape';
  if (window.matchMedia && window.matchMedia('(orientation: landscape)').matches) {
    return 'landscape';
  }
  return window.innerWidth >= window.innerHeight ? 'landscape' : 'portrait';
}

export function useFullscreenOrientation({
  containerRef,
  videoRef,
  capabilities,
  autoLandscapeFullscreen,
}: UseFullscreenOrientationOptions) {
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const [orientation, setOrientation] = useState<OrientationMode>(
    readViewportOrientation
  );
  const [browserOrientationLocked, setBrowserOrientationLocked] = useState(false);
  const [manualRotateOverride, setManualRotateOverride] = useState<boolean | null>(
    null
  );

  const isFullscreen = nativeFullscreen || pseudoFullscreen;

  const tryLockLandscape = useCallback(async (): Promise<boolean> => {
    if (!autoLandscapeFullscreen) return false;
    try {
      if (
        typeof screen !== 'undefined' &&
        screen.orientation &&
        typeof screen.orientation.lock === 'function'
      ) {
        await screen.orientation.lock('landscape');
        setBrowserOrientationLocked(true);
        return true;
      }
    } catch {
      // Orientation lock not permitted (e.g., iOS Safari, desktop, or iframe without permission)
    }
    setBrowserOrientationLocked(false);
    return false;
  }, [autoLandscapeFullscreen]);

  const tryUnlockOrientation = useCallback(() => {
    setBrowserOrientationLocked(false);
    try {
      if (
        typeof screen !== 'undefined' &&
        screen.orientation &&
        typeof screen.orientation.unlock === 'function'
      ) {
        screen.orientation.unlock();
      }
    } catch {
      // Safe fallback when unlock is unsupported
    }
  }, []);

  useEffect(() => {
    const handleFsChange = () => {
      const doc = document as FullscreenDoc;
      const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement || null;
      const active = Boolean(fsEl);
      setNativeFullscreen(active);

      if (active) {
        if (capabilities.isTouchDevice && autoLandscapeFullscreen) {
          void tryLockLandscape();
        }
      } else {
        setManualRotateOverride(null);
        tryUnlockOrientation();
      }
    };

    const handleOrientationChange = () => {
      const next = readViewportOrientation();
      setOrientation(next);
      if (next === 'landscape') {
        setManualRotateOverride(null);
      }
    };

    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    window.addEventListener('resize', handleOrientationChange);
    window.addEventListener('orientationchange', handleOrientationChange);

    const screenOrientation =
      typeof screen !== 'undefined' ? screen.orientation : undefined;
    screenOrientation?.addEventListener?.('change', handleOrientationChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      window.removeEventListener('resize', handleOrientationChange);
      window.removeEventListener('orientationchange', handleOrientationChange);
      screenOrientation?.removeEventListener?.(
        'change',
        handleOrientationChange
      );
    };
  }, [
    autoLandscapeFullscreen,
    capabilities.isTouchDevice,
    tryLockLandscape,
    tryUnlockOrientation,
  ]);

  // Listen to iOS video native fullscreen exit events
  useEffect(() => {
    const videoEl = videoRef.current as WebkitVideoEl | null;
    if (!videoEl) return;

    const onBeginFs = () => setNativeFullscreen(true);
    const onEndFs = () => {
      setNativeFullscreen(false);
      setManualRotateOverride(null);
      tryUnlockOrientation();
    };

    videoEl.addEventListener('webkitbeginfullscreen', onBeginFs);
    videoEl.addEventListener('webkitendfullscreen', onEndFs);
    return () => {
      videoEl.removeEventListener('webkitbeginfullscreen', onBeginFs);
      videoEl.removeEventListener('webkitendfullscreen', onEndFs);
    };
  }, [videoRef, tryUnlockOrientation]);

  // Lock body scroll during pseudo-fullscreen
  useEffect(() => {
    if (!pseudoFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [pseudoFullscreen]);

  const enterFullscreen = useCallback(async () => {
    const container = containerRef.current as FullscreenEl | null;
    setManualRotateOverride(null);

    if (container) {
      try {
        if (typeof container.requestFullscreen === 'function') {
          await container.requestFullscreen();
          if (capabilities.isTouchDevice && autoLandscapeFullscreen) {
            await tryLockLandscape();
          }
          return;
        }
        if (typeof container.webkitRequestFullscreen === 'function') {
          await container.webkitRequestFullscreen();
          if (capabilities.isTouchDevice && autoLandscapeFullscreen) {
            await tryLockLandscape();
          }
          return;
        }
      } catch {
        // Fall through to CSS pseudo-fullscreen so custom controls & CSS landscape rotation work on iOS/iframes
      }
    }

    setPseudoFullscreen(true);
    if (capabilities.isTouchDevice && autoLandscapeFullscreen) {
      await tryLockLandscape();
    }
  }, [
    autoLandscapeFullscreen,
    capabilities.isTouchDevice,
    containerRef,
    tryLockLandscape,
  ]);

  const exitFullscreen = useCallback(async () => {
    const doc = document as FullscreenDoc;
    const video = videoRef.current as WebkitVideoEl | null;

    setManualRotateOverride(null);
    if (pseudoFullscreen) {
      setPseudoFullscreen(false);
    }

    if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
      try {
        await doc.exitFullscreen();
      } catch {
        // Ignore
      }
    } else if (
      doc.webkitFullscreenElement &&
      typeof doc.webkitExitFullscreen === 'function'
    ) {
      try {
        await doc.webkitExitFullscreen();
      } catch {
        // Ignore
      }
    } else if (
      video?.webkitDisplayingFullscreen &&
      typeof video.webkitExitFullscreen === 'function'
    ) {
      try {
        video.webkitExitFullscreen();
      } catch {
        // Ignore
      }
    }

    tryUnlockOrientation();
  }, [pseudoFullscreen, tryUnlockOrientation, videoRef]);

  const toggleFullscreen = useCallback(async () => {
    if (isFullscreen) {
      await exitFullscreen();
    } else {
      await enterFullscreen();
    }
  }, [enterFullscreen, exitFullscreen, isFullscreen]);

  // CSS horizontal landscape fallback whenever fullscreen is active on a portrait phone
  // and the browser did not natively rotate the screen (e.g., iOS Safari or restricted iframe)
  const autoShouldCssRotate =
    isFullscreen &&
    capabilities.isTouchDevice &&
    autoLandscapeFullscreen &&
    orientation === 'portrait' &&
    !browserOrientationLocked;

  const isCssRotatedLandscape =
    isFullscreen &&
    orientation === 'portrait' &&
    (manualRotateOverride !== null ? manualRotateOverride : autoShouldCssRotate);

  const toggleManualRotation = useCallback(async () => {
    if (!isFullscreen) {
      await enterFullscreen();
      return;
    }
    if (orientation === 'portrait') {
      setManualRotateOverride((prev) =>
        prev !== null ? !prev : !autoShouldCssRotate
      );
    }
  }, [autoShouldCssRotate, enterFullscreen, isFullscreen, orientation]);

  // Escape exits pseudo-fullscreen cleanly
  useEffect(() => {
    if (!pseudoFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void exitFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exitFullscreen, pseudoFullscreen]);

  return {
    isFullscreen,
    isPseudoFullscreen: pseudoFullscreen,
    orientation,
    isCssRotatedLandscape,
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
    toggleManualRotation,
  };
}
