import { RefObject, useCallback, useEffect, useState } from 'react';
import { readDeviceProfile } from './deviceProfile';
import { CinemaDeviceProfile } from './types';

interface UseCinemaViewportOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  isEmbedMode: boolean;
  externalCinemaMode?: boolean;
  onToggleExternalCinemaMode?: () => void;
}

export function useCinemaViewport({
  containerRef,
  videoRef,
  isEmbedMode,
  externalCinemaMode,
  onToggleExternalCinemaMode,
}: UseCinemaViewportOptions) {
  const [device, setDevice] = useState<CinemaDeviceProfile>(() =>
    readDeviceProfile(null)
  );
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);
  const [internalCinemaMode, setInternalCinemaMode] = useState(false);

  const isCinemaMode =
    typeof externalCinemaMode === 'boolean'
      ? externalCinemaMode
      : internalCinemaMode;

  // Keep device profile synced across orientation changes & window resizes
  useEffect(() => {
    const syncProfile = () => {
      setDevice(readDeviceProfile(videoRef.current));
    };
    syncProfile();
    window.addEventListener('resize', syncProfile);
    window.addEventListener('orientationchange', syncProfile);
    return () => {
      window.removeEventListener('resize', syncProfile);
      window.removeEventListener('orientationchange', syncProfile);
    };
  }, [videoRef]);

  // Listen to native fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      const fsEl = document.fullscreenElement || doc.webkitFullscreenElement;
      const active = Boolean(fsEl);
      setIsNativeFullscreen(active);
      if (active) {
        setIsPseudoFullscreen(false);
      } else {
        try {
          screen.orientation?.unlock?.();
        } catch {
          // Safe ignore on unsupported browsers
        }
      }
      setDevice(readDeviceProfile(videoRef.current));
    };

    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [videoRef]);

  // ESC exits pseudo-fullscreen or standalone cinema mode cleanly
  useEffect(() => {
    if (!isPseudoFullscreen && !internalCinemaMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isPseudoFullscreen) setIsPseudoFullscreen(false);
        else if (internalCinemaMode) setInternalCinemaMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPseudoFullscreen, internalCinemaMode]);

  const requestLandscape = useCallback(async () => {
    try {
      if (typeof window !== 'undefined' && screen.orientation && typeof (screen.orientation as any).lock === 'function') {
        await (screen.orientation as any).lock('landscape');
      } else if (typeof window !== 'undefined' && (screen as any).lockOrientation) {
        (screen as any).lockOrientation('landscape');
      }
    } catch {
      try {
        await (screen.orientation as any)?.lock?.('landscape-primary');
      } catch {
        // Ignore if unsupported or blocked without user gesture
      }
    }
  }, []);

  const enterFullscreen = useCallback(async () => {
    const container = containerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    const video = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;

    if (container?.requestFullscreen) {
      try {
        await container.requestFullscreen();
        await requestLandscape();
        return;
      } catch {
        // Fallback below
      }
    }

    if (container?.webkitRequestFullscreen) {
      try {
        await container.webkitRequestFullscreen();
        await requestLandscape();
        return;
      } catch {
        // Fallback below
      }
    }

    // iOS Safari native video fullscreen fallback (when not in embed iframe)
    if (
      !isEmbedMode &&
      device.isIOS &&
      video &&
      typeof video.webkitEnterFullscreen === 'function'
    ) {
      try {
        video.webkitEnterFullscreen();
        await requestLandscape();
        return;
      } catch {
        // Fallback to pseudo fullscreen
      }
    }

    setIsPseudoFullscreen(true);
    await requestLandscape();
  }, [containerRef, device.isIOS, isEmbedMode, requestLandscape, videoRef]);

  const exitFullscreen = useCallback(async () => {
    setIsPseudoFullscreen(false);
    const doc = document as Document & {
      webkitExitFullscreen?: () => Promise<void> | void;
      webkitFullscreenElement?: Element | null;
    };
    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
      } catch {
        // Ignore
      }
    }
    try {
      screen.orientation?.unlock?.();
    } catch {
      // Ignore
    }
  }, []);

  const isFullscreen = isNativeFullscreen || isPseudoFullscreen;

  const toggleFullscreen = useCallback(async () => {
    if (isFullscreen) {
      await exitFullscreen();
    } else {
      await enterFullscreen();
    }
  }, [enterFullscreen, exitFullscreen, isFullscreen]);

  const toggleCinemaMode = useCallback(() => {
    if (isFullscreen) {
      void exitFullscreen();
    }
    if (onToggleExternalCinemaMode) {
      onToggleExternalCinemaMode();
    } else {
      setInternalCinemaMode((prev) => !prev);
    }
  }, [exitFullscreen, isFullscreen, onToggleExternalCinemaMode]);

  return {
    device,
    isFullscreen,
    isNativeFullscreen,
    isPseudoFullscreen,
    isCinemaMode,
    isInternalCinemaTheater:
      !onToggleExternalCinemaMode && internalCinemaMode && !isFullscreen,
    toggleFullscreen,
    enterFullscreen,
    exitFullscreen,
    toggleCinemaMode,
    requestLandscape,
  };
}
