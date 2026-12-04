import { RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import { VideoSource } from '../types/vagaplay';
import { detectCapabilities } from './config';
import {
  getNextFallbackSource,
  getSourceDisplayLabel,
  resolveSourcePlayable,
  sortSourcesByPriority,
} from './sourceResolution';
import { BrowserCapabilities, ResolvedSource } from './types';
import { useMediaState } from './useMediaState';

interface UsePlaybackEngineOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  sources: VideoSource[];
  selectedSourceId?: number | null;
  onSelectSource?: (source: VideoSource) => void;
  autoplay: boolean;
  defaultVolume: number;
  episodeContext?: { seasonNumber: number; episodeNumber: number } | null;
}

export function usePlaybackEngine({
  videoRef,
  sources,
  selectedSourceId,
  onSelectSource,
  autoplay,
  defaultVolume,
  episodeContext,
}: UsePlaybackEngineOptions) {
  const media = useMediaState(defaultVolume);
  const [capabilities, setCapabilities] = useState<BrowserCapabilities>(() =>
    detectCapabilities(null)
  );
  const [resolvedSource, setResolvedSource] = useState<ResolvedSource | null>(
    null
  );
  const [usingProxy, setUsingProxy] = useState(false);
  const [forceEmbed, setForceEmbed] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [autoMutedByBrowser, setAutoMutedByBrowser] = useState(false);
  const [retryCounter, setRetryCounter] = useState(0);

  const hlsRef = useRef<Hls | null>(null);
  const failedSourceIdsRef = useRef<Set<number>>(new Set());
  const proxyAttemptedRef = useRef(false);
  const mediaRecoveryAttemptedRef = useRef(false);
  const autoplayRef = useRef(autoplay);
  const onSelectSourceRef = useRef(onSelectSource);
  const mediaRef = useRef(media);

  autoplayRef.current = autoplay;
  onSelectSourceRef.current = onSelectSource;
  mediaRef.current = media;

  // Detect capabilities once video element mounts
  useEffect(() => {
    setCapabilities(detectCapabilities(videoRef.current));
  }, [videoRef]);

  const orderedSources = useMemo(
    () => sortSourcesByPriority(sources),
    [sources]
  );

  const activeSource = useMemo(() => {
    if (orderedSources.length === 0) return null;
    if (selectedSourceId) {
      const match = orderedSources.find((s) => s.id === selectedSourceId);
      if (match) return match;
    }
    return orderedSources[0];
  }, [orderedSources, selectedSourceId]);

  const sourcesFingerprint = useMemo(
    () => orderedSources.map((s) => s.id).join(','),
    [orderedSources]
  );

  useEffect(() => {
    failedSourceIdsRef.current.clear();
  }, [sourcesFingerprint]);

  // Reset per-source resolution flags when source or episode changes
  useEffect(() => {
    setUsingProxy(false);
    setForceEmbed(false);
    setAutoMutedByBrowser(false);
    proxyAttemptedRef.current = false;
    mediaRecoveryAttemptedRef.current = false;
  }, [activeSource?.id, episodeContext?.seasonNumber, episodeContext?.episodeNumber]);

  // Step 1: Resolve active source into playable format (video vs embed vs blocked)
  useEffect(() => {
    if (!activeSource) {
      setResolvedSource(null);
      mediaRef.current.setStatus('idle');
      mediaRef.current.setError(null);
      return;
    }

    const controller = new AbortController();
    setResolvedSource(null);
    mediaRef.current.resetForSource();

    resolveSourcePlayable(
      activeSource,
      forceEmbed,
      controller.signal,
      episodeContext
    )
      .then((resolved) => {
        if (controller.signal.aborted) return;

        if (resolved.mode === 'blocked') {
          failedSourceIdsRef.current.add(activeSource.id);
          const next = getNextFallbackSource(
            orderedSources,
            activeSource.id,
            failedSourceIdsRef.current
          );
          if (next && onSelectSourceRef.current) {
            setFallbackNotice('Servidor indisponível. A alternar para fonte de reserva...');
            onSelectSourceRef.current(next);
            return;
          }
          setResolvedSource(resolved);
          mediaRef.current.setError(
            resolved.reason || 'O servidor de vídeo está temporariamente indisponível.'
          );
          return;
        }

        setResolvedSource(resolved);
        if (resolved.mode === 'embed') {
          mediaRef.current.setStatus('ready');
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        mediaRef.current.setError('O servidor de vídeo está temporariamente indisponível.');
      });

    return () => {
      controller.abort();
    };
  }, [
    activeSource,
    episodeContext?.episodeNumber,
    episodeContext?.seasonNumber,
    forceEmbed,
    orderedSources,
    retryCounter,
  ]);

  const effectiveStreamUrl = useMemo(() => {
    if (!resolvedSource) return '';
    if (usingProxy && resolvedSource.proxyUrl) {
      return resolvedSource.proxyUrl;
    }
    return resolvedSource.url;
  }, [resolvedSource, usingProxy]);

  const tryProxyOrNextSource = useCallback(
    (errMessage: string) => {
      if (
        resolvedSource?.proxyUrl &&
        !proxyAttemptedRef.current
      ) {
        proxyAttemptedRef.current = true;
        setUsingProxy(true);
        return;
      }

      if (activeSource) {
        failedSourceIdsRef.current.add(activeSource.id);
        const next = getNextFallbackSource(
          orderedSources,
          activeSource.id,
          failedSourceIdsRef.current
        );
        if (next && onSelectSourceRef.current) {
          setFallbackNotice('A alternar para fonte alternativa de reprodução...');
          onSelectSourceRef.current(next);
          return;
        }
      }

      mediaRef.current.setError('O servidor de vídeo está temporariamente indisponível.');
    },
    [activeSource, orderedSources, resolvedSource]
  );

  const attemptAutoPlay = useCallback(async (video: HTMLVideoElement) => {
    if (!autoplayRef.current) {
      mediaRef.current.setStatus('ready');
      return;
    }
    try {
      await video.play();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        try {
          video.muted = true;
          mediaRef.current.toggleMute();
          setAutoMutedByBrowser(true);
          await video.play();
        } catch {
          mediaRef.current.setStatus('paused');
        }
      } else {
        mediaRef.current.setStatus('paused');
      }
    }
  }, []);

  // Step 2: Attach HLS or native media stream ONLY when the stream URL/mode changes
  useEffect(() => {
    const video = videoRef.current;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (!video || !resolvedSource || resolvedSource.mode !== 'video') {
      if (video) {
        video.removeAttribute('src');
        video.load();
      }
      return;
    }

    let disposed = false;
    const url = effectiveStreamUrl;
    if (!url) return;

    mediaRef.current.setStatus('loading');

    const isHlsStream =
      resolvedSource.format === 'm3u8' || url.toLowerCase().includes('.m3u8');

    if (isHlsStream && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 90,
        maxBufferLength: 30,
      });
      hlsRef.current = hls;

      hls.loadSource(url);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        if (disposed) return;
        const levels = data.levels.map((lvl, idx) => ({
          index: idx,
          height: lvl.height,
          label: lvl.height ? `${lvl.height}p` : `Nível ${idx + 1}`,
        }));
        mediaRef.current.setQualities(levels);
        mediaRef.current.setCurrentQuality(-1);

        if (levels.length > 0) {
          const currentLevelIdx = hls.currentLevel;
          const activeLvl =
            currentLevelIdx >= 0 ? levels[currentLevelIdx] : null;
          const initialLevel = activeLvl || levels[0];
          if (initialLevel) {
            mediaRef.current.setDetectedResolution(initialLevel.label);
          }
        }

        if (Array.isArray(hls.audioTracks) && hls.audioTracks.length > 0) {
          mediaRef.current.setAudioTracks(
            hls.audioTracks.map((t, idx) => ({
              id: t.id ?? idx,
              label: t.name || t.lang || `Faixa ${idx + 1}`,
              language: t.lang || '',
              enabled: idx === hls.audioTrack,
            }))
          );
          mediaRef.current.setCurrentAudioTrack(hls.audioTrack);
        }

        void attemptAutoPlay(video);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
        if (disposed) return;
        const currentLvl = hls.levels?.[data.level];
        if (currentLvl) {
          const height = currentLvl.height;
          const resLabel = height
            ? height >= 2160
              ? '4K'
              : height >= 1440
                ? '2K'
                : height >= 1080
                  ? '1080p'
                  : height >= 720
                    ? '720p'
                    : height >= 540
                      ? '540p'
                      : height >= 480
                        ? '480p'
                        : height >= 360
                          ? '360p'
                          : height >= 240
                            ? '240p'
                            : `${height}p`
            : `Nível ${data.level + 1}`;
          mediaRef.current.setDetectedResolution(resLabel);
        }
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_evt, data) => {
        if (disposed) return;
        if (Array.isArray(data.audioTracks) && data.audioTracks.length > 0) {
          mediaRef.current.setAudioTracks(
            data.audioTracks.map((t, idx) => ({
              id: t.id ?? idx,
              label: t.name || t.lang || `Faixa ${idx + 1}`,
              language: t.lang || '',
              enabled: idx === hls.audioTrack,
            }))
          );
        }
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (disposed || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          tryProxyOrNextSource(
            'Não foi possível carregar o fluxo de vídeo (erro de rede/CORS).'
          );
        } else if (
          data.type === Hls.ErrorTypes.MEDIA_ERROR &&
          !mediaRecoveryAttemptedRef.current
        ) {
          mediaRecoveryAttemptedRef.current = true;
          hls.recoverMediaError();
        } else {
          tryProxyOrNextSource('Erro ao descodificar o vídeo.');
        }
      });
    } else {
      video.src = url;
      video.load();
      if (autoplayRef.current) {
        void attemptAutoPlay(video);
      }
    }

    return () => {
      disposed = true;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [
    attemptAutoPlay,
    effectiveStreamUrl,
    resolvedSource,
    tryProxyOrNextSource,
    videoRef,
  ]);

  // Step 3: Attach <video> DOM event listeners cleanly
  useEffect(() => {
    const video = videoRef.current;
    if (!video || resolvedSource?.mode !== 'video') return;

    const onLoadedMetadata = () => {
      mediaRef.current.setDuration(Number.isFinite(video.duration) ? video.duration : 0);
      mediaRef.current.setStatus(video.paused ? 'ready' : 'playing');
      if (video.videoHeight > 0) {
        const height = video.videoHeight;
        const resLabel =
          height >= 2160
            ? '4K'
            : height >= 1440
              ? '2K'
              : height >= 1080
                ? '1080p'
                : height >= 720
                  ? '720p'
                  : height >= 540
                    ? '540p'
                    : height >= 480
                      ? '480p'
                      : height >= 360
                        ? '360p'
                        : height >= 240
                          ? '240p'
                          : `${height}p`;
        mediaRef.current.setDetectedResolution(resLabel);
      } else if (activeSource?.quality) {
        mediaRef.current.setDetectedResolution(activeSource.quality);
      }
    };
    const onPlay = () => {
      mediaRef.current.setStatus('playing');
    };
    const onPlaying = () => {
      mediaRef.current.setStatus('playing');
      mediaRef.current.setError(null);
    };
    const onPause = () => {
      if (!video.ended) {
        mediaRef.current.setStatus('paused');
      }
    };
    const onWaiting = () => {
      mediaRef.current.setStatus('buffering');
    };
    const onEnded = () => {
      mediaRef.current.setStatus('ended');
    };
    const onDurationChange = () => {
      if (Number.isFinite(video.duration)) {
        mediaRef.current.setDuration(video.duration);
      }
    };
    const onTimeUpdate = () => {
      let bufferedEnd = 0;
      try {
        if (video.buffered.length > 0) {
          bufferedEnd = video.buffered.end(video.buffered.length - 1);
        }
      } catch {
        // Ignore buffered read errors
      }
      mediaRef.current.setTime(video.currentTime || 0, bufferedEnd);
    };
    const onError = () => {
      // If HLS.js is active, HLS error handler manages recovery/fallback
      if (hlsRef.current) return;
      tryProxyOrNextSource(
        'Não foi possível reproduzir este ficheiro de vídeo.'
      );
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('play', onPlay);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('ended', onEnded);
    video.addEventListener('durationchange', onDurationChange);
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('progress', onTimeUpdate);
    video.addEventListener('error', onError);

    return () => {
      video.removeEventListener('loadedmetadata', onLoadedMetadata);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('durationchange', onDurationChange);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('progress', onTimeUpdate);
      video.removeEventListener('error', onError);
    };
  }, [resolvedSource?.mode, tryProxyOrNextSource, videoRef]);

  // Step 4: Sync media state controls -> DOM <video>
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = media.state.volume;
    video.muted = media.state.isMuted;
    video.playbackRate = media.state.playbackRate;
    video.loop = media.state.isLoop;
    if (!media.state.isMuted && autoMutedByBrowser) {
      setAutoMutedByBrowser(false);
    }
  }, [
    autoMutedByBrowser,
    media.state.isLoop,
    media.state.isMuted,
    media.state.playbackRate,
    media.state.volume,
    videoRef,
  ]);

  //Playback controller actions
  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      void video.play().catch(() => {
        mediaRef.current.setStatus('paused');
      });
    } else {
      video.pause();
    }
  }, [videoRef]);

  const seekTo = useCallback(
    (seconds: number) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(seconds)) return;
      const max =
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : seconds;
      const clamped = Math.max(0, Math.min(max, seconds));
      video.currentTime = clamped;
      mediaRef.current.setTime(clamped);
    },
    [videoRef]
  );

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const video = videoRef.current;
      if (!video) return;
      seekTo((video.currentTime || 0) + deltaSeconds);
    },
    [seekTo, videoRef]
  );

  const setQuality = useCallback((levelIndex: number) => {
    const hls = hlsRef.current;
    if (hls) {
      hls.currentLevel = levelIndex;
      if (levelIndex >= 0) {
        const chosen = hls.levels?.[levelIndex];
        if (chosen?.height) {
          const h = chosen.height;
          const label =
            h >= 2160
              ? '4K'
              : h >= 1440
                ? '2K'
                : h >= 1080
                  ? '1080p'
                  : h >= 720
                    ? '720p'
                    : h >= 540
                      ? '540p'
                      : h >= 480
                        ? '480p'
                        : h >= 360
                          ? '360p'
                          : h >= 240
                            ? '240p'
                            : `${h}p`;
          mediaRef.current.setDetectedResolution(label);
        }
      } else {
        const currentLvl =
          hls.currentLevel >= 0 ? hls.levels?.[hls.currentLevel] : null;
        if (currentLvl?.height) {
          mediaRef.current.setDetectedResolution(`${currentLvl.height}p`);
        }
      }
    }
    mediaRef.current.setCurrentQuality(levelIndex);
  }, []);

  const setAudioTrack = useCallback((trackId: number) => {
    if (hlsRef.current) {
      hlsRef.current.audioTrack = trackId;
    }
    mediaRef.current.setCurrentAudioTrack(trackId);
  }, []);

  const selectSubtitle = useCallback(
    (subtitleIdx: number) => {
      const video = videoRef.current;
      if (video) {
        for (let i = 0; i < video.textTracks.length; i += 1) {
          video.textTracks[i].mode = i === subtitleIdx ? 'showing' : 'hidden';
        }
      }
      mediaRef.current.setSubtitleIdx(subtitleIdx);
    },
    [videoRef]
  );

  const unmuteAutoplay = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = false;
      if (media.state.volume === 0) {
        media.setVolume(defaultVolume);
      }
    }
    if (media.state.isMuted) {
      media.toggleMute();
    }
    setAutoMutedByBrowser(false);
  }, [defaultVolume, media, videoRef]);

  const togglePip = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !capabilities.supportsPip) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore unsupported PiP errors
    }
  }, [capabilities.supportsPip, videoRef]);

  const promptCast = useCallback(async () => {
    const video = videoRef.current as
      | (HTMLVideoElement & { remote?: { prompt?: () => Promise<void> } })
      | null;
    if (!video?.remote?.prompt) return;
    try {
      await video.remote.prompt();
    } catch {
      // User dismissed or no cast devices available
    }
  }, [videoRef]);

  const selectSource = useCallback(
    (source: VideoSource) => {
      setFallbackNotice(null);
      failedSourceIdsRef.current.delete(source.id);
      onSelectSourceRef.current?.(source);
    },
    []
  );

  const switchToNextSource = useCallback(() => {
    if (!activeSource) return;
    const next = getNextFallbackSource(
      orderedSources,
      activeSource.id,
      new Set<number>()
    );
    if (next) {
      selectSource(next);
    }
  }, [activeSource, orderedSources, selectSource]);

  const retryPlayback = useCallback(() => {
    if (activeSource) {
      failedSourceIdsRef.current.delete(activeSource.id);
    }
    proxyAttemptedRef.current = false;
    mediaRecoveryAttemptedRef.current = false;
    setUsingProxy(false);
    setFallbackNotice(null);
    setRetryCounter((c) => c + 1);
  }, [activeSource]);

  const switchToEmbedMode = useCallback(() => {
    setForceEmbed(true);
    mediaRef.current.setError(null);
  }, []);

  const dismissFallbackNotice = useCallback(() => {
    setFallbackNotice(null);
  }, []);

  return {
    media,
    capabilities,
    orderedSources,
    activeSource,
    resolvedSource,
    effectiveStreamUrl,
    usingProxy,
    fallbackNotice,
    autoMutedByBrowser,
    togglePlay,
    seekTo,
    seekBy,
    setQuality,
    setAudioTrack,
    selectSubtitle,
    unmuteAutoplay,
    togglePip,
    promptCast,
    selectSource,
    switchToNextSource,
    retryPlayback,
    switchToEmbedMode,
    dismissFallbackNotice,
  };
}
