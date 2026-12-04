import { RefObject, useCallback, useEffect, useState } from 'react';
import Hls from 'hls.js';
import {
  DeviceKind,
  MobileDeviceProfile,
  OrientationPreference,
  PhysicalOrientation,
  VideoNaturalShape,
} from './types';

interface UseOrientationViewportOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  videoRef: RefObject<HTMLVideoElement | null>;
  videoNaturalShape: VideoNaturalShape;
  compactEmbed: boolean;
}

type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenContainer = HTMLDivElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function readPhysicalOrientation(): PhysicalOrientation {
  if (typeof window === 'undefined') return 'landscape';
  if (window.matchMedia?.('(orientation: landscape)').matches) {
    return 'landscape';
  }
  return window.innerWidth >= window.innerHeight ? 'landscape' : 'portrait';
}

function detectKind(width: number, isTouch: boolean): DeviceKind {
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    if (
      /iPad|Tablet|PlayBook|Silk/i.test(ua) ||
      (/Android/i.test(ua) && !/Mobile/i.test(ua))
    ) {
      return 'tablet';
    }
    if (/iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry/i.test(ua)) {
      return 'mobile';
    }
  }
  if (isTouch) {
    if (width >= 768 && width <= 1180) return 'tablet';
    if (width < 768) return 'mobile';
  }
  return 'desktop';
}

export function readMobileDeviceProfile(
  videoEl?: HTMLVideoElement | null
): MobileDeviceProfile {
  const hasWin = typeof window !== 'undefined';
  const hasDoc = typeof document !== 'undefined';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';

  const viewportWidth = hasWin ? window.innerWidth : 1280;
  const viewportHeight = hasWin ? window.innerHeight : 720;

  const isTouch =
    hasWin &&
    ('ontouchstart' in window ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
      window.matchMedia?.('(pointer: coarse)').matches === true);

  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1);

  const isAndroid = /Android/i.test(ua);
  const kind = detectKind(viewportWidth, isTouch);
  const physicalOrientation = readPhysicalOrientation();

  const docEl = hasDoc
    ? (document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      })
    : null;

  const supportsNativeFullscreen = Boolean(
    docEl?.requestFullscreen || docEl?.webkitRequestFullscreen
  );

  const supportsOrientationLock = Boolean(
    typeof screen !== 'undefined' &&
      screen.orientation &&
      typeof screen.orientation.lock === 'function'
  );

  const testVideo =
    videoEl ||
    (hasDoc ? (document.createElement('video') as HTMLVideoElement) : null);

  const supportsPip = Boolean(
    hasDoc &&
      document.pictureInPictureEnabled &&
      typeof (testVideo as HTMLVideoElement & { requestPictureInPicture?: unknown })
        ?.requestPictureInPicture === 'function'
  );

  const supportsHlsMse = Hls.isSupported();
  const supportsNativeHls = Boolean(
    testVideo?.canPlayType('application/vnd.apple.mpegurl') ||
      testVideo?.canPlayType('application/x-mpegURL')
  );

  return {
    kind,
    isTouch,
    isIOS,
    isAndroid,
    viewportWidth,
    viewportHeight,
    physicalOrientation,
    supportsNativeFullscreen,
    supportsOrientationLock,
    supportsPip,
    supportsHlsMse,
    supportsNativeHls,
  };
}

export function useOrientationViewport({
  containerRef,
  videoRef,
  videoNaturalShape,
  compactEmbed,
}: UseOrientationViewportOptions) {
  const [device, setDevice] = useState<MobileDeviceProfile>(() =>
    readMobileDeviceProfile(null)
  );
  const [orientationPreference, setOrientationPreference] =
    useState<OrientationPreference>('auto');
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const [nativeOrientationLocked, setNativeOrientationLocked] = useState(false);

  const isFullscreen = nativeFullscreen || pseudoFullscreen;

  const tryUnlockOrientation = useCallback(() => {
    setNativeOrientationLocked(false);
    try {
      if (
        typeof screen !== 'undefined' &&
        screen.orientation &&
        typeof screen.orientation.unlock === 'function'
      ) {
        screen.orientation.unlock();
      }
    } catch {
      // Orientation unlock unsupported in current context
    }
  }, []);

  const tryLockOrientation = useCallback(
    async (target: 'landscape' | 'portrait'): Promise<boolean> => {
      try {
        if (
          typeof screen !== 'undefined' &&
          screen.orientation &&
          typeof screen.orientation.lock === 'function'
        ) {
          await screen.orientation.lock(target);
          setNativeOrientationLocked(true);
          return true;
        }
      } catch {
        // Browsers (e.g., iOS Safari or non-fullscreen windows) reject lock cleanly
      }
      setNativeOrientationLocked(false);
      return false;
    },
    []
  );

  // Continuously sync physical viewport, rotation, and visualViewport changes
  useEffect(() => {
    const sync = () => {
      setDevice(readMobileDeviceProfile(videoRef.current));
    };
    sync();

    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    window.visualViewport?.addEventListener('resize', sync);
    const screenOrientation =
      typeof screen !== 'undefined' ? screen.orientation : undefined;
    screenOrientation?.addEventListener?.('change', sync);

    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      window.visualViewport?.removeEventListener('resize', sync);
      screenOrientation?.removeEventListener?.('change', sync);
    };
  }, [videoRef]);

  // Native Fullscreen listener (does NOT forcefully lock orientation unless user chose a lock mode)
  useEffect(() => {
    const onFsChange = () => {
      const doc = document as FullscreenDoc;
      const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement || null;
      const active = Boolean(fsEl);
      setNativeFullscreen(active);
      if (active) {
        setPseudoFullscreen(false);
        if (orientationPreference === 'horizontal') {
          void tryLockOrientation('landscape');
        } else if (orientationPreference === 'vertical') {
          void tryLockOrientation('portrait');
        }
      } else {
        tryUnlockOrientation();
      }
      setDevice(readMobileDeviceProfile(videoRef.current));
    };

    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, [
    orientationPreference,
    tryLockOrientation,
    tryUnlockOrientation,
    videoRef,
  ]);

  const enterFullscreen = useCallback(async () => {
    const container = containerRef.current as FullscreenContainer | null;
    if (container) {
      try {
        if (typeof container.requestFullscreen === 'function') {
          await container.requestFullscreen();
          return;
        }
        if (typeof container.webkitRequestFullscreen === 'function') {
          await container.webkitRequestFullscreen();
          return;
        }
      } catch {
        // Fall through to CSS pseudo-fullscreen so custom touch UI works on iOS Safari & iframes
      }
    }
    setPseudoFullscreen(true);
  }, [containerRef]);

  const exitFullscreen = useCallback(async () => {
    const doc = document as FullscreenDoc;
    setPseudoFullscreen(false);

    if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
      try {
        await doc.exitFullscreen();
      } catch {
        // Ignore exit error
      }
    } else if (
      doc.webkitFullscreenElement &&
      typeof doc.webkitExitFullscreen === 'function'
    ) {
      try {
        await doc.webkitExitFullscreen();
      } catch {
        // Ignore exit error
      }
    }

    tryUnlockOrientation();
  }, [tryUnlockOrientation]);

  const toggleFullscreen = useCallback(async () => {
    if (isFullscreen) {
      await exitFullscreen();
    } else {
      await enterFullscreen();
    }
  }, [enterFullscreen, exitFullscreen, isFullscreen]);

  // Independent Orientation Switching (NEVER requires entering fullscreen first!)
  const selectOrientationMode = useCallback(
    async (mode: OrientationPreference) => {
      setOrientationPreference(mode);

      if (mode === 'auto') {
        tryUnlockOrientation();
        return;
      }

      if (nativeFullscreen) {
        await tryLockOrientation(mode === 'horizontal' ? 'landscape' : 'portrait');
      } else {
        tryUnlockOrientation();
      }
    },
    [nativeFullscreen, tryLockOrientation, tryUnlockOrientation]
  );

  const cycleOrientationMode = useCallback(() => {
    // Intuitive 1-tap rotation cycle independent of fullscreen:
    // If currently visually portrait -> switch to horizontal
    // If horizontal -> return to auto (or vertical if physically landscape)
    if (orientationPreference === 'auto') {
      const next: OrientationPreference =
        device.physicalOrientation === 'portrait' ? 'horizontal' : 'vertical';
      void selectOrientationMode(next);
    } else {
      void selectOrientationMode('auto');
    }
  }, [device.physicalOrientation, orientationPreference, selectOrientationMode]);

  // Effective layout orientation
  const effectiveOrientation: PhysicalOrientation =
    orientationPreference === 'auto'
      ? device.physicalOrientation
      : orientationPreference === 'horizontal'
        ? 'landscape'
        : 'portrait';

  // CSS 90deg horizontal rotation works BOTH in fullscreen AND directly inline on portrait phones
  // whenever browser screen orientation lock wasn't applied natively!
  const isCssRotatedLandscape =
    orientationPreference === 'horizontal' &&
    device.physicalOrientation === 'portrait' &&
    !nativeOrientationLocked;

  // CSS horizontal expanded overlay also requires locking body scroll cleanly
  const isOverlayActive = pseudoFullscreen || isCssRotatedLandscape;

  useEffect(() => {
    if (!isOverlayActive) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOverlayActive]);

  // ESC key exits pseudo-fullscreen or CSS-rotated horizontal mode cleanly
  useEffect(() => {
    if (!isOverlayActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isCssRotatedLandscape) {
          setOrientationPreference('auto');
        }
        if (pseudoFullscreen) {
          void exitFullscreen();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exitFullscreen, isCssRotatedLandscape, isOverlayActive, pseudoFullscreen]);

  // Compute responsive container classes that adapt cleanly to portrait/landscape and vertical videos
  const outerContainerClass = (() => {
    if (pseudoFullscreen && !isCssRotatedLandscape) {
      return 'fixed inset-0 z-[9999] w-screen h-[100dvh] rounded-none border-0 bg-black';
    }
    if (nativeFullscreen) {
      return 'relative w-full h-full rounded-none border-0 bg-black';
    }
    if (compactEmbed) {
      return 'relative w-full h-full min-h-[220px] rounded-none border-0 bg-black';
    }
    if (
      orientationPreference === 'vertical' ||
      (orientationPreference === 'auto' &&
        device.physicalOrientation === 'portrait' &&
        videoNaturalShape === 'vertical')
    ) {
      // Vertical video or explicit vertical view: fit comfortably inside portrait screens without overflow
      return 'relative w-full max-w-[440px] mx-auto aspect-[9/16] max-h-[76dvh] min-h-[320px] rounded-2xl border border-white/10 bg-black shadow-2xl';
    }
    return 'relative w-full aspect-video min-h-[210px] sm:min-h-[340px] max-h-[82dvh] rounded-2xl border border-white/10 bg-black shadow-2xl';
  })();

  const innerViewportClass = isCssRotatedLandscape
    ? 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rotate-90 w-[100dvh] h-[100vw] z-[9999] bg-black overflow-hidden flex flex-col'
    : 'relative flex-1 w-full h-full bg-black overflow-hidden flex flex-col';

  const isCompactLayout = isCssRotatedLandscape
    ? device.viewportHeight < 680
    : device.viewportWidth < 640;

  return {
    device,
    orientationPreference,
    effectiveOrientation,
    isFullscreen,
    isNativeFullscreen: nativeFullscreen,
    isPseudoFullscreen: pseudoFullscreen,
    isCssRotatedLandscape,
    isCompactLayout,
    outerContainerClass,
    innerViewportClass,
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
    selectOrientationMode,
    cycleOrientationMode,
  };
}
