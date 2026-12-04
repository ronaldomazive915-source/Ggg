import Hls from 'hls.js';
import { BrowserCapabilities, PlayerConfiguration } from './types';

export const DEFAULT_PLAYER_CONFIG: PlayerConfiguration = {
  autoPlay: false,
  autoLandscapeFullscreen: true,
  controlsHideDelayMs: 3200,
  seekStepSeconds: 10,
  defaultVolume: 0.9,
  enableGestures: true,
  enableKeyboardShortcuts: true,
};

export function detectCapabilities(
  videoEl?: HTMLVideoElement | null
): BrowserCapabilities {
  const hasDoc = typeof document !== 'undefined';
  const hasWin = typeof window !== 'undefined';

  const docEl = hasDoc ? (document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void>;
  }) : null;

  const supportsFullscreen = Boolean(
    hasDoc &&
      (document.fullscreenEnabled ||
        (document as Document & { webkitFullscreenEnabled?: boolean })
          .webkitFullscreenEnabled ||
        docEl?.requestFullscreen ||
        docEl?.webkitRequestFullscreen)
  );

  const supportsWebkitVideoFullscreen = Boolean(
    videoEl &&
      typeof (videoEl as HTMLVideoElement & { webkitEnterFullscreen?: () => void })
        .webkitEnterFullscreen === 'function'
  );

  const supportsOrientationLock = Boolean(
    hasWin &&
      typeof screen !== 'undefined' &&
      screen.orientation &&
      typeof screen.orientation.lock === 'function'
  );

  const supportsHlsMse = Hls.isSupported();
  const supportsNativeHls = Boolean(
    videoEl && videoEl.canPlayType('application/vnd.apple.mpegurl')
  );

  const supportsPip = Boolean(
    hasDoc &&
      'pictureInPictureEnabled' in document &&
      document.pictureInPictureEnabled
  );

  const supportsCast = Boolean(
    videoEl &&
      'remote' in videoEl &&
      typeof (videoEl as HTMLVideoElement & { remote?: { prompt?: () => Promise<void> } })
        .remote?.prompt === 'function'
  );

  const isTouchDevice = Boolean(
    hasWin &&
      ('ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia('(pointer: coarse)').matches)
  );

  return {
    supportsFullscreen,
    supportsWebkitVideoFullscreen,
    supportsOrientationLock,
    supportsHlsMse,
    supportsNativeHls,
    supportsPip,
    supportsCast,
    isTouchDevice,
  };
}

export function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
