import Hls from 'hls.js';
import { CinemaDeviceKind, CinemaDeviceProfile, CinemaOrientation } from './types';

function detectDeviceKind(width: number, isTouch: boolean): CinemaDeviceKind {
  if (typeof navigator !== 'undefined') {
    const ua = navigator.userAgent || '';
    const isTabletUa =
      /iPad|Tablet|PlayBook|Silk/i.test(ua) ||
      (/Android/i.test(ua) && !/Mobile/i.test(ua));
    if (isTabletUa) return 'tablet';
    const isPhoneUa = /iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry/i.test(ua);
    if (isPhoneUa) return 'mobile';
  }
  if (isTouch) {
    if (width >= 768 && width <= 1180) return 'tablet';
    if (width < 768) return 'mobile';
  }
  return 'desktop';
}

export function readDeviceProfile(
  videoEl?: HTMLVideoElement | null
): CinemaDeviceProfile {
  const hasWindow = typeof window !== 'undefined';
  const hasDoc = typeof document !== 'undefined';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';

  const viewportWidth = hasWindow ? window.innerWidth : 1280;
  const viewportHeight = hasWindow ? window.innerHeight : 720;

  const isTouch =
    hasWindow &&
    ('ontouchstart' in window ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
      window.matchMedia?.('(pointer: coarse)').matches === true);

  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1);

  const isAndroid = /Android/i.test(ua);
  const kind = detectDeviceKind(viewportWidth, isTouch);
  const orientation: CinemaOrientation =
    viewportWidth >= viewportHeight ? 'landscape' : 'portrait';

  const docEl = hasDoc
    ? (document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      })
    : null;

  const supportsNativeFullscreen = Boolean(
    docEl?.requestFullscreen || docEl?.webkitRequestFullscreen
  );

  const webkitVideo = videoEl as
    | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
    | null
    | undefined;

  const supportsWebkitVideoFullscreen = Boolean(
    webkitVideo && typeof webkitVideo.webkitEnterFullscreen === 'function'
  );

  const supportsOrientationLock = Boolean(
    typeof screen !== 'undefined' &&
      screen.orientation &&
      typeof screen.orientation.lock === 'function'
  );

  const supportsHlsMse = Hls.isSupported();
  const supportsNativeHls = Boolean(
    videoEl?.canPlayType('application/vnd.apple.mpegurl') ||
      videoEl?.canPlayType('application/x-mpegURL')
  );

  return {
    kind,
    isTouch,
    isIOS,
    isAndroid,
    orientation,
    viewportWidth,
    viewportHeight,
    isCompactViewport: viewportWidth < 600,
    supportsNativeFullscreen,
    supportsWebkitVideoFullscreen,
    supportsOrientationLock,
    supportsHlsMse,
    supportsNativeHls,
  };
}
