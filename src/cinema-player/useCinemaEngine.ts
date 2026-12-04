import { RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import { VideoSource } from '../types/vagaplay';
import {
  formatSourceTitle,
  normalizeLanguageLabel,
  pickNextSource,
  resolveCinemaStream,
  sortCinemaSources,
} from './sourcesModule';
import {
  CinemaEngineState,
  CinemaLanguageOption,
  CinemaQualityOption,
  CinemaResolvedStream,
  CinemaSubtitleOption,
} from './types';

interface UseCinemaEngineOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  sources: VideoSource[];
  selectedSourceId?: number | null;
  onSelectSource?: (source: VideoSource) => void;
  autoplay: boolean;
  episodeContext?: { seasonNumber: number; episodeNumber: number } | null;
}

function formatHeightLabel(height: number): string {
  if (height >= 2160) return '4K';
  if (height >= 1440) return '2K';
  if (height >= 1080) return '1080p';
  if (height >= 720) return '720p';
  if (height >= 540) return '540p';
  if (height >= 480) return '480p';
  if (height >= 360) return '360p';
  if (height >= 240) return '240p';
  return `${height}p`;
}

const INITIAL_ENGINE_STATE: CinemaEngineState = {
  status: 'idle',
  currentTime: 0,
  duration: 0,
  bufferedEnd: 0,
  volume: 1,
  isMuted: false,
  playbackRate: 1,
  qualities: [],
  currentQuality: -1,
  detectedResolution: '',
  hlsAudioTracks: [],
  currentHlsAudioTrack: 0,
  hlsSubtitleTracks: [],
  currentSubtitleIndex: -1,
  autoMutedByBrowser: false,
  errorMessage: null,
};

export function useCinemaEngine({
  videoRef,
  sources,
  selectedSourceId,
  onSelectSource,
  autoplay,
  episodeContext,
}: UseCinemaEngineOptions) {
  const [state, setState] = useState<CinemaEngineState>(INITIAL_ENGINE_STATE);
  const [resolvedStream, setResolvedStream] =
    useState<CinemaResolvedStream | null>(null);
  const [usingProxy, setUsingProxy] = useState(false);
  const [forceEmbed, setForceEmbed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [embedReloadKey, setEmbedReloadKey] = useState(0);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const hlsRef = useRef<Hls | null>(null);
  const failedIdsRef = useRef<Set<number>>(new Set());
  const proxyTriedRef = useRef(false);
  const mediaRecoveredRef = useRef(false);
  const resumeTimeRef = useRef<number | null>(null);
  const autoplayRef = useRef(autoplay);
  const onSelectSourceRef = useRef(onSelectSource);

  autoplayRef.current = autoplay;
  onSelectSourceRef.current = onSelectSource;

  const orderedSources = useMemo(() => sortCinemaSources(sources), [sources]);

  const activeSource = useMemo(() => {
    if (orderedSources.length === 0) return null;
    if (selectedSourceId) {
      const found = orderedSources.find((s) => s.id === selectedSourceId);
      if (found) return found;
    }
    return orderedSources[0];
  }, [orderedSources, selectedSourceId]);

  const sourcesSignature = useMemo(
    () => orderedSources.map((s) => s.id).join(','),
    [orderedSources]
  );

  useEffect(() => {
    failedIdsRef.current.clear();
  }, [sourcesSignature]);

  useEffect(() => {
    setUsingProxy(false);
    setForceEmbed(false);
    proxyTriedRef.current = false;
    mediaRecoveredRef.current = false;
  }, [
    activeSource?.id,
    episodeContext?.seasonNumber,
    episodeContext?.episodeNumber,
  ]);

  // Step 1: Resolve active source into stream / embed
  useEffect(() => {
    if (!activeSource) {
      setResolvedStream(null);
      setState((prev) => ({
        ...INITIAL_ENGINE_STATE,
        volume: prev.volume,
        isMuted: prev.isMuted,
        playbackRate: prev.playbackRate,
      }));
      return;
    }

    const controller = new AbortController();
    setResolvedStream(null);
    setState((prev) => ({
      ...prev,
      status: 'loading',
      currentTime: resumeTimeRef.current ?? 0,
      duration: 0,
      bufferedEnd: 0,
      qualities: [],
      currentQuality: -1,
      detectedResolution: activeSource.quality || '',
      hlsAudioTracks: [],
      currentHlsAudioTrack: 0,
      hlsSubtitleTracks: [],
      currentSubtitleIndex: -1,
      autoMutedByBrowser: false,
      errorMessage: null,
    }));

    resolveCinemaStream(
      activeSource,
      forceEmbed,
      controller.signal,
      episodeContext
    )
      .then((resolved) => {
        if (controller.signal.aborted) return;

        if (resolved.mode === 'blocked') {
          failedIdsRef.current.add(activeSource.id);
          const next = pickNextSource(
            orderedSources,
            activeSource.id,
            failedIdsRef.current
          );
          if (next && onSelectSourceRef.current) {
            setStatusNotice(
              'Fonte indisponível. A alternar para outra fonte ativa...'
            );
            onSelectSourceRef.current(next);
            return;
          }
          setResolvedStream(resolved);
          setState((prev) => ({
            ...prev,
            status: 'error',
            errorMessage:
              resolved.reason ||
              'Não foi possível carregar o vídeo neste servidor.',
          }));
          return;
        }

        setResolvedStream(resolved);
        if (resolved.mode === 'embed') {
          setState((prev) => ({
            ...prev,
            status: 'ready',
            errorMessage: null,
          }));
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setState((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: 'Não foi possível ligar ao servidor de reprodução.',
        }));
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
    reloadNonce,
  ]);

  const effectiveStreamUrl = useMemo(() => {
    if (!resolvedStream) return '';
    if (usingProxy && resolvedStream.proxyUrl) return resolvedStream.proxyUrl;
    return resolvedStream.url;
  }, [resolvedStream, usingProxy]);

  const handleFallbackOrError = useCallback(
    (msg: string) => {
      if (resolvedStream?.proxyUrl && !proxyTriedRef.current) {
        proxyTriedRef.current = true;
        setUsingProxy(true);
        return;
      }

      if (activeSource) {
        failedIdsRef.current.add(activeSource.id);
        const next = pickNextSource(
          orderedSources,
          activeSource.id,
          failedIdsRef.current
        );
        if (next && onSelectSourceRef.current) {
          setStatusNotice('A tentar uma fonte alternativa...');
          onSelectSourceRef.current(next);
          return;
        }
      }

      setState((prev) => ({
        ...prev,
        status: 'error',
        errorMessage: msg,
      }));
    },
    [activeSource, orderedSources, resolvedStream]
  );

  const attemptStartPlayback = useCallback(async (video: HTMLVideoElement) => {
    if (!autoplayRef.current) {
      setState((prev) => ({ ...prev, status: 'ready' }));
      return;
    }
    try {
      await video.play();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        try {
          video.muted = true;
          setState((prev) => ({
            ...prev,
            isMuted: true,
            autoMutedByBrowser: true,
          }));
          await video.play();
        } catch {
          setState((prev) => ({ ...prev, status: 'paused' }));
        }
      } else {
        setState((prev) => ({ ...prev, status: 'paused' }));
      }
    }
  }, []);

  // Step 2: Attach HLS or native media stream
  useEffect(() => {
    const video = videoRef.current;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (!video || !resolvedStream || resolvedStream.mode !== 'video') {
      if (video) {
        video.removeAttribute('src');
        video.load();
      }
      return;
    }

    let disposed = false;
    const url = effectiveStreamUrl;
    if (!url) return;

    setState((prev) => ({ ...prev, status: 'loading', errorMessage: null }));

    const isHls =
      resolvedStream.format === 'm3u8' || url.toLowerCase().includes('.m3u8');

    if (isHls && Hls.isSupported()) {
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

        const levels: CinemaQualityOption[] = data.levels.map((lvl, idx) => ({
          index: idx,
          height: lvl.height,
          label: lvl.height ? formatHeightLabel(lvl.height) : `Nível ${idx + 1}`,
        }));

        const audioTracks = Array.isArray(hls.audioTracks)
          ? hls.audioTracks.map((t, idx) => ({
              id: idx,
              label: t.name || normalizeLanguageLabel(t.lang) || `Áudio ${idx + 1}`,
              lang: t.lang || '',
            }))
          : [];

        const subtitleTracks = Array.isArray(hls.subtitleTracks)
          ? hls.subtitleTracks.map((t, idx) => ({
              id: idx,
              label: t.name || normalizeLanguageLabel(t.lang) || `Legenda ${idx + 1}`,
              lang: t.lang || '',
            }))
          : [];

        setState((prev) => ({
          ...prev,
          qualities: levels,
          currentQuality: -1,
          detectedResolution:
            levels[hls.currentLevel]?.label || levels[0]?.label || prev.detectedResolution,
          hlsAudioTracks: audioTracks,
          currentHlsAudioTrack: hls.audioTrack >= 0 ? hls.audioTrack : 0,
          hlsSubtitleTracks: subtitleTracks,
        }));

        if (resumeTimeRef.current && resumeTimeRef.current > 1) {
          video.currentTime = resumeTimeRef.current;
          resumeTimeRef.current = null;
        }

        void attemptStartPlayback(video);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
        if (disposed) return;
        const lvl = hls.levels?.[data.level];
        if (lvl) {
          setState((prev) => ({
            ...prev,
            detectedResolution: lvl.height
              ? formatHeightLabel(lvl.height)
              : `Nível ${data.level + 1}`,
          }));
        }
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_evt, data) => {
        if (disposed) return;
        if (Array.isArray(data.audioTracks)) {
          setState((prev) => ({
            ...prev,
            hlsAudioTracks: data.audioTracks.map((t, idx) => ({
              id: idx,
              label:
                t.name || normalizeLanguageLabel(t.lang) || `Áudio ${idx + 1}`,
              lang: t.lang || '',
            })),
            currentHlsAudioTrack: hls.audioTrack >= 0 ? hls.audioTrack : 0,
          }));
        }
      });

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_evt, data) => {
        if (disposed) return;
        if (Array.isArray(data.subtitleTracks)) {
          setState((prev) => ({
            ...prev,
            hlsSubtitleTracks: data.subtitleTracks.map((t, idx) => ({
              id: idx,
              label:
                t.name || normalizeLanguageLabel(t.lang) || `Legenda ${idx + 1}`,
              lang: t.lang || '',
            })),
          }));
        }
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (disposed || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          handleFallbackOrError(
            'Falha ao carregar o stream (erro de rede ou bloqueio CORS).'
          );
        } else if (
          data.type === Hls.ErrorTypes.MEDIA_ERROR &&
          !mediaRecoveredRef.current
        ) {
          mediaRecoveredRef.current = true;
          hls.recoverMediaError();
        } else {
          handleFallbackOrError('Erro ao descodificar o stream de vídeo.');
        }
      });
    } else {
      video.src = url;
      video.load();
      if (autoplayRef.current) {
        void attemptStartPlayback(video);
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
    attemptStartPlayback,
    effectiveStreamUrl,
    handleFallbackOrError,
    resolvedStream,
    videoRef,
  ]);

  // Step 3: DOM <video> listeners
  useEffect(() => {
    const video = videoRef.current;
    if (!video || resolvedStream?.mode !== 'video') return;

    const onLoadedMetadata = () => {
      if (resumeTimeRef.current && resumeTimeRef.current > 1 && !hlsRef.current) {
        video.currentTime = resumeTimeRef.current;
        resumeTimeRef.current = null;
      }
      setState((prev) => ({
        ...prev,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        status: video.paused ? 'ready' : 'playing',
        detectedResolution:
          video.videoHeight > 0
            ? formatHeightLabel(video.videoHeight)
            : activeSource?.quality || prev.detectedResolution,
      }));
    };

    const onPlay = () => setState((prev) => ({ ...prev, status: 'playing' }));
    const onPlaying = () =>
      setState((prev) => ({ ...prev, status: 'playing', errorMessage: null }));
    const onPause = () => {
      if (!video.ended) {
        setState((prev) => ({ ...prev, status: 'paused' }));
      }
    };
    const onWaiting = () =>
      setState((prev) => ({ ...prev, status: 'buffering' }));
    const onEnded = () => setState((prev) => ({ ...prev, status: 'ended' }));
    const onDurationChange = () => {
      if (Number.isFinite(video.duration)) {
        setState((prev) => ({ ...prev, duration: video.duration }));
      }
    };
    const onTimeUpdate = () => {
      let bufferedEnd = 0;
      try {
        if (video.buffered.length > 0) {
          bufferedEnd = video.buffered.end(video.buffered.length - 1);
        }
      } catch {
        // Safe ignore
      }
      setState((prev) => ({
        ...prev,
        currentTime: video.currentTime || 0,
        bufferedEnd,
      }));
    };
    const onError = () => {
      if (hlsRef.current) return;
      handleFallbackOrError('Não foi possível reproduzir este ficheiro de vídeo.');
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
  }, [activeSource?.quality, handleFallbackOrError, resolvedStream?.mode, videoRef]);

  // Step 4: Apply state settings to DOM <video>
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = state.volume;
    video.muted = state.isMuted;
    video.playbackRate = state.playbackRate;
  }, [state.isMuted, state.playbackRate, state.volume, videoRef]);

  // Playback actions
  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused || video.ended) {
      void video.play().catch(() => {
        setState((prev) => ({ ...prev, status: 'paused' }));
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
      setState((prev) => ({ ...prev, currentTime: clamped }));
    },
    [videoRef]
  );

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video) return;
      seekTo((video.currentTime || 0) + delta);
    },
    [seekTo, videoRef]
  );

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setState((prev) => ({
      ...prev,
      volume: clamped,
      isMuted: clamped === 0,
      autoMutedByBrowser: false,
    }));
  }, []);

  const toggleMute = useCallback(() => {
    setState((prev) => {
      if (prev.isMuted) {
        return {
          ...prev,
          isMuted: false,
          volume: prev.volume === 0 ? 0.8 : prev.volume,
          autoMutedByBrowser: false,
        };
      }
      return {
        ...prev,
        isMuted: true,
        autoMutedByBrowser: false,
      };
    });
  }, []);

  const unmuteAutoplay = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = false;
    }
    setState((prev) => ({
      ...prev,
      isMuted: false,
      volume: prev.volume === 0 ? 1 : prev.volume,
      autoMutedByBrowser: false,
    }));
  }, [videoRef]);

  const setPlaybackRate = useCallback((rate: number) => {
    setState((prev) => ({ ...prev, playbackRate: rate }));
  }, []);

  const setQuality = useCallback((levelIndex: number) => {
    const hls = hlsRef.current;
    if (hls) {
      hls.currentLevel = levelIndex;
      const chosen =
        levelIndex >= 0 ? hls.levels?.[levelIndex] : hls.levels?.[hls.currentLevel];
      setState((prev) => ({
        ...prev,
        currentQuality: levelIndex,
        detectedResolution: chosen?.height
          ? formatHeightLabel(chosen.height)
          : prev.detectedResolution,
      }));
      return;
    }
    setState((prev) => ({ ...prev, currentQuality: levelIndex }));
  }, []);

  // Real source list with sanitized labels
  const sourceItems = useMemo(
    () =>
      orderedSources.map((src, idx) => ({
        source: src,
        label: formatSourceTitle(src, idx),
      })),
    [orderedSources]
  );

  // Real language options: HLS multi-audio tracks OR distinct source languages
  const languageOptions = useMemo<CinemaLanguageOption[]>(() => {
    if (state.hlsAudioTracks.length > 1) {
      return state.hlsAudioTracks.map((t) => ({
        id: `hls-${t.id}`,
        label: t.label,
        kind: 'hls-audio',
        hlsTrackIndex: t.id,
      }));
    }

    const byLang = new Map<string, CinemaLanguageOption>();
    for (const src of orderedSources) {
      const label = normalizeLanguageLabel(src.language, src.audioType);
      if (!label) continue;
      const key = label.toLowerCase();
      if (!byLang.has(key)) {
        byLang.set(key, {
          id: `src-${src.id}`,
          label,
          kind: 'source',
          source: src,
        });
      }
    }
    const list = Array.from(byLang.values());
    return list.length > 1 ? list : [];
  }, [orderedSources, state.hlsAudioTracks]);

  const activeLanguageId = useMemo(() => {
    if (state.hlsAudioTracks.length > 1) {
      return `hls-${state.currentHlsAudioTrack}`;
    }
    if (!activeSource) return '';
    const activeLabel = normalizeLanguageLabel(
      activeSource.language,
      activeSource.audioType
    );
    if (!activeLabel) return '';
    const match = languageOptions.find(
      (opt) => opt.label.toLowerCase() === activeLabel.toLowerCase()
    );
    return match?.id || '';
  }, [
    activeSource,
    languageOptions,
    state.currentHlsAudioTrack,
    state.hlsAudioTracks.length,
  ]);

  const selectLanguage = useCallback(
    (option: CinemaLanguageOption) => {
      if (option.kind === 'hls-audio' && typeof option.hlsTrackIndex === 'number') {
        if (hlsRef.current) {
          hlsRef.current.audioTrack = option.hlsTrackIndex;
        }
        setState((prev) => ({
          ...prev,
          currentHlsAudioTrack: option.hlsTrackIndex!,
        }));
      } else if (option.kind === 'source' && option.source) {
        const video = videoRef.current;
        if (video && video.currentTime > 2) {
          resumeTimeRef.current = video.currentTime;
        }
        onSelectSourceRef.current?.(option.source);
      }
    },
    [videoRef]
  );

  // Real subtitle options: HLS embedded tracks OR external <track> files
  const subtitleOptions = useMemo<CinemaSubtitleOption[]>(() => {
    if (state.hlsSubtitleTracks.length > 0) {
      return state.hlsSubtitleTracks.map((t) => ({
        index: t.id,
        label: t.label,
        lang: t.lang,
        kind: 'hls-text',
      }));
    }
    const domSubs = resolvedStream?.subtitles || [];
    return domSubs.map((s, idx) => ({
      index: idx,
      label: s.label || normalizeLanguageLabel(s.lang) || `Legenda ${idx + 1}`,
      lang: s.lang || 'pt',
      kind: 'dom-track',
    }));
  }, [resolvedStream?.subtitles, state.hlsSubtitleTracks]);

  const selectSubtitle = useCallback(
    (subtitleIndex: number) => {
      if (hlsRef.current && state.hlsSubtitleTracks.length > 0) {
        hlsRef.current.subtitleTrack = subtitleIndex;
      }
      const video = videoRef.current;
      if (video && video.textTracks) {
        for (let i = 0; i < video.textTracks.length; i += 1) {
          video.textTracks[i].mode = i === subtitleIndex ? 'showing' : 'hidden';
        }
      }
      setState((prev) => ({ ...prev, currentSubtitleIndex: subtitleIndex }));
    },
    [state.hlsSubtitleTracks.length, videoRef]
  );

  const selectSource = useCallback((source: VideoSource) => {
    setStatusNotice(null);
    failedIdsRef.current.delete(source.id);
    onSelectSourceRef.current?.(source);
  }, []);

  const switchToNextSource = useCallback(() => {
    if (!activeSource) return;
    const next = pickNextSource(orderedSources, activeSource.id, new Set());
    if (next) selectSource(next);
  }, [activeSource, orderedSources, selectSource]);

  const reloadSource = useCallback(() => {
    if (activeSource) {
      failedIdsRef.current.delete(activeSource.id);
    }
    setStatusNotice(null);

    if (resolvedStream?.mode === 'embed') {
      setEmbedReloadKey((k) => k + 1);
      return;
    }

    const video = videoRef.current;
    if (video && Number.isFinite(video.currentTime) && video.currentTime > 2) {
      resumeTimeRef.current = video.currentTime;
    }
    proxyTriedRef.current = false;
    mediaRecoveredRef.current = false;
    setUsingProxy(false);
    setForceEmbed(false);
    setReloadNonce((n) => n + 1);
  }, [activeSource, resolvedStream?.mode, videoRef]);

  const switchToEmbedFallback = useCallback(() => {
    setForceEmbed(true);
    setState((prev) => ({ ...prev, status: 'ready', errorMessage: null }));
  }, []);

  const dismissNotice = useCallback(() => {
    setStatusNotice(null);
  }, []);

  return {
    state,
    orderedSources,
    sourceItems,
    activeSource,
    resolvedStream,
    embedReloadKey,
    statusNotice,
    languageOptions,
    activeLanguageId,
    subtitleOptions,
    togglePlay,
    seekTo,
    seekBy,
    setVolume,
    toggleMute,
    unmuteAutoplay,
    setPlaybackRate,
    setQuality,
    selectLanguage,
    selectSubtitle,
    selectSource,
    switchToNextSource,
    reloadSource,
    switchToEmbedFallback,
    dismissNotice,
  };
}
