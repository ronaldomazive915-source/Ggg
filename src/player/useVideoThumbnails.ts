import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';

interface UseVideoThumbnailsOptions {
  streamUrl: string;
  proxyUrl?: string | null;
  duration: number;
  enabled: boolean;
}

export interface ThumbnailPreviewState {
  time: number;
  dataUrl: string | null;
}

const MAX_CACHE_ENTRIES = 120;

export function useVideoThumbnails({
  streamUrl,
  proxyUrl,
  duration,
  enabled,
}: UseVideoThumbnailsOptions) {
  const [activePreview, setActivePreview] = useState<ThumbnailPreviewState | null>(null);

  const cacheRef = useRef<Map<number, string>>(new Map());
  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isBusyRef = useRef(false);
  const pendingBucketRef = useRef<number | null>(null);
  const currentRequestedTimeRef = useRef<number | null>(null);
  const taintedBlockedRef = useRef(false);
  const usingProxyForThumbRef = useRef(false);

  const getBucketTime = useCallback(
    (rawSeconds: number) => {
      const clamped = Math.max(0, Math.min(duration || 0, rawSeconds));
      const step = duration > 5400 ? 10 : duration > 1800 ? 5 : 2;
      return Math.round(clamped / step) * step;
    },
    [duration]
  );

  // Tear down offscreen video + HLS when stream changes or disabled
  const cleanupExtractor = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (hiddenVideoRef.current) {
      hiddenVideoRef.current.pause();
      hiddenVideoRef.current.removeAttribute('src');
      hiddenVideoRef.current.load();
      hiddenVideoRef.current = null;
    }
    isBusyRef.current = false;
    pendingBucketRef.current = null;
  }, []);

  useEffect(() => {
    cacheRef.current.clear();
    taintedBlockedRef.current = false;
    usingProxyForThumbRef.current = false;
    setActivePreview(null);
    cleanupExtractor();

    return () => {
      cleanupExtractor();
    };
  }, [cleanupExtractor, proxyUrl, streamUrl, enabled]);

  const attachSourceToOffscreenVideo = useCallback(
    (targetUrl: string) => {
      cleanupExtractor();
      if (!enabled || !targetUrl) return null;

      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'metadata';
      video.crossOrigin = 'anonymous';
      hiddenVideoRef.current = video;

      const isHls = targetUrl.toLowerCase().includes('.m3u8');
      if (isHls && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          autoStartLoad: true,
          maxBufferLength: 6,
          maxMaxBufferLength: 10,
          startLevel: 0, // Lowest bandwidth level is ideal & fastest for thumbnails
        });
        hlsRef.current = hls;
        hls.loadSource(targetUrl);
        hls.attachMedia(video);
      } else {
        video.src = targetUrl;
      }

      return video;
    },
    [cleanupExtractor, enabled]
  );

  const processNextBucket = useCallback(() => {
    if (isBusyRef.current || taintedBlockedRef.current) return;
    const bucket = pendingBucketRef.current;
    if (bucket === null) return;
    pendingBucketRef.current = null;

    if (cacheRef.current.has(bucket)) {
      const cached = cacheRef.current.get(bucket)!;
      if (
        currentRequestedTimeRef.current !== null &&
        getBucketTime(currentRequestedTimeRef.current) === bucket
      ) {
        setActivePreview({
          time: currentRequestedTimeRef.current,
          dataUrl: cached,
        });
      }
      if (pendingBucketRef.current !== null) {
        processNextBucket();
      }
      return;
    }

    let video = hiddenVideoRef.current;
    if (!video) {
      const targetUrl =
        usingProxyForThumbRef.current && proxyUrl ? proxyUrl : streamUrl;
      video = attachSourceToOffscreenVideo(targetUrl);
      if (!video) return;
    }

    isBusyRef.current = true;
    let settled = false;
    let timeoutId: number | null = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      video?.removeEventListener('seeked', onSeeked);
      video?.removeEventListener('loadedmetadata', onReadyToSeek);
      video?.removeEventListener('error', onError);
      isBusyRef.current = false;
      if (pendingBucketRef.current !== null) {
        window.setTimeout(processNextBucket, 16);
      }
    };

    const onSeeked = () => {
      if (!video || settled) return;
      try {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          if (!canvasRef.current) {
            canvasRef.current = document.createElement('canvas');
          }
          const canvas = canvasRef.current;
          const targetW = 192;
          const targetH = Math.max(
            90,
            Math.round((video.videoHeight / video.videoWidth) * targetW)
          );
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, targetW, targetH);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.65);

            if (cacheRef.current.size >= MAX_CACHE_ENTRIES) {
              const firstKey = cacheRef.current.keys().next().value;
              if (firstKey !== undefined) {
                cacheRef.current.delete(firstKey);
              }
            }
            cacheRef.current.set(bucket, dataUrl);

            if (
              currentRequestedTimeRef.current !== null &&
              getBucketTime(currentRequestedTimeRef.current) === bucket
            ) {
              setActivePreview({
                time: currentRequestedTimeRef.current,
                dataUrl,
              });
            }
          }
        }
      } catch {
        // Likely CORS taint on direct remote stream — retry via same-origin proxy if available
        if (!usingProxyForThumbRef.current && proxyUrl) {
          usingProxyForThumbRef.current = true;
          attachSourceToOffscreenVideo(proxyUrl);
          pendingBucketRef.current = bucket;
        } else {
          taintedBlockedRef.current = true;
        }
      }
      finish();
    };

    const onReadyToSeek = () => {
      if (!video || settled) return;
      try {
        video.currentTime = Math.min(
          Math.max(0.1, bucket),
          Math.max(0.1, (video.duration || duration || bucket) - 0.2)
        );
      } catch {
        finish();
      }
    };

    const onError = () => {
      if (!usingProxyForThumbRef.current && proxyUrl) {
        usingProxyForThumbRef.current = true;
        attachSourceToOffscreenVideo(proxyUrl);
        pendingBucketRef.current = bucket;
      }
      finish();
    };

    timeoutId = window.setTimeout(finish, 1800);
    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });

    if (video.readyState >= 1) {
      onReadyToSeek();
    } else {
      video.addEventListener('loadedmetadata', onReadyToSeek, { once: true });
    }
  }, [attachSourceToOffscreenVideo, duration, getBucketTime, proxyUrl, streamUrl]);

  const requestThumbnail = useCallback(
    (timeSeconds: number) => {
      if (!enabled || !streamUrl || !Number.isFinite(duration) || duration <= 0) {
        return;
      }

      const clamped = Math.max(0, Math.min(duration, timeSeconds));
      currentRequestedTimeRef.current = clamped;
      const bucket = getBucketTime(clamped);

      const cached = cacheRef.current.get(bucket) || null;
      setActivePreview({
        time: clamped,
        dataUrl: cached,
      });

      if (!cached && !taintedBlockedRef.current) {
        pendingBucketRef.current = bucket;
        processNextBucket();
      }
    },
    [duration, enabled, getBucketTime, processNextBucket, streamUrl]
  );

  const clearPreview = useCallback(() => {
    currentRequestedTimeRef.current = null;
    setActivePreview(null);
  }, []);

  return {
    activePreview,
    requestThumbnail,
    clearPreview,
  };
}
