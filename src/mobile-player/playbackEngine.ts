import { RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import { VideoSource } from '../types/vagaplay';
import {
  findBackupSource,
  formatMobileSourceLabel,
  normalizeLanguageText,
  resolveMobileStream,
  sortMobileSources,
} from './sourcesModule';
import {
  MobileAudioOption,
  MobilePlaybackState,
  MobileQualityOption,
  MobileSubtitleOption,
  PlayerErrorInfo,
  ResolvedMobileStream,
  VideoNaturalShape,
} from './types';

interface UseMobilePlaybackOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  sources: VideoSource[];
  selectedSourceId?: number | null;
  onSelectSource?: (source: VideoSource) => void;
  autoplay: boolean;
  episodeContext?: { seasonNumber: number; episodeNumber: number } | null;
}

function formatResolutionLabel(height: number): string {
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

function classifyVideoShape(width: number, height: number): VideoNaturalShape {
  if (!width || !height) return 'landscape';
  const ratio = width / height;
  if (ratio < 0.85) return 'vertical';
  if (ratio <= 1.15) return 'square';
  return 'landscape';
}

const INITIAL_STATE: MobilePlaybackState = {
  status: 'idle',
  currentTime: 0,
  duration: 0,
  bufferedEnd: 0,
  volume: 1,
  isMuted: false,
  brightness: 1,
  playbackRate: 1,
  qualities: [],
  currentQuality: -1,
  detectedResolution: '',
  hlsAudioTracks: [],
  currentHlsAudioTrack: 0,
  hlsSubtitleTracks: [],
  currentSubtitleIndex: -1,
  autoMutedByBrowser: false,
  videoNaturalShape: 'landscape',
  error: null,
};

export function useMobilePlayback({
  videoRef,
  sources,
  selectedSourceId,
  onSelectSource,
  autoplay,
  episodeContext,
}: UseMobilePlaybackOptions) {
  const [state, setState] = useState<MobilePlaybackState>(INITIAL_STATE);
  const [resolvedStream, setResolvedStream] =
    useState<ResolvedMobileStream | null>(null);
  const [usingProxy, setUsingProxy] = useState(false);
  const [forceEmbed, setForceEmbed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [embedReloadKey, setEmbedReloadKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const hlsRef = useRef<Hls | null>(null);
  const failedIdsRef = useRef<Set<number>>(new Set());
  const proxyTriedRef = useRef(false);
  const mediaRecoveredRef = useRef(false);
  const networkRetriesRef = useRef(0);
  const resumeTimeRef = useRef<number | null>(null);
  const autoplayRef = useRef(autoplay);
  const onSelectSourceRef = useRef(onSelectSource);

  autoplayRef.current = autoplay;
  onSelectSourceRef.current = onSelectSource;

  const orderedSources = useMemo(() => sortMobileSources(sources), [sources]);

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
    networkRetriesRef.current = 0;
  }, [
    activeSource?.id,
    episodeContext?.seasonNumber,
    episodeContext?.episodeNumber,
  ]);

  // Step 1: Resolve active source into stream or embed
  useEffect(() => {
    if (!activeSource) {
      setResolvedStream(null);
      setState((prev) => ({
        ...INITIAL_STATE,
        volume: prev.volume,
        isMuted: prev.isMuted,
        brightness: prev.brightness,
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
      error: null,
    }));

    resolveMobileStream(
      activeSource,
      forceEmbed,
      controller.signal,
      episodeContext
    )
      .then((resolved) => {
        if (controller.signal.aborted) return;

        if (resolved.mode === 'blocked') {
          failedIdsRef.current.add(activeSource.id);
          const backup = findBackupSource(
            orderedSources,
            activeSource.id,
            failedIdsRef.current
          );
          if (backup && onSelectSourceRef.current) {
            setNotice('Fonte indisponível. A mudar para outro servidor...');
            onSelectSourceRef.current(backup);
            return;
          }
          setResolvedStream(resolved);
          setState((prev) => ({
            ...prev,
            status: 'error',
            error: {
              kind: 'blocked',
              message:
                resolved.reason ||
                'Este servidor está temporariamente indisponível.',
              recoverable: orderedSources.length > 1,
            },
          }));
          return;
        }

        setResolvedStream(resolved);
        if (resolved.mode === 'embed') {
          setState((prev) => ({
            ...prev,
            status: 'ready',
            error: null,
          }));
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: {
            kind: 'network',
            message: 'Não foi possível ligar ao servidor de reprodução.',
            recoverable: true,
          },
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

  const recoverOrReportError = useCallback(
    (errInfo: PlayerErrorInfo) => {
      if (resolvedStream?.proxyUrl && !proxyTriedRef.current) {
        proxyTriedRef.current = true;
        setNotice('A otimizar ligação de reprodução...');
        setUsingProxy(true);
        return;
      }

      if (activeSource) {
        failedIdsRef.current.add(activeSource.id);
        const backup = findBackupSource(
          orderedSources,
          activeSource.id,
          failedIdsRef.current
        );
        if (backup && onSelectSourceRef.current) {
          setNotice('A mudar automaticamente para uma fonte de reserva...');
          onSelectSourceRef.current(backup);
          return;
        }
      }

      setState((prev) => ({
        ...prev,
        status: 'error',
        error: errInfo,
      }));
    },
    [activeSource, orderedSources, resolvedStream]
  );

  const attemptAutoplay = useCallback(async (video: HTMLVideoElement) => {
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

    setState((prev) => ({ ...prev, status: 'loading', error: null }));

    const isHls =
      resolvedStream.format === 'm3u8' || url.toLowerCase().includes('.m3u8');

    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 60,
        maxBufferLength: 30,
        manifestLoadingMaxRetry: 2,
        levelLoadingMaxRetry: 2,
        fragLoadingMaxRetry: 3,
      });
      hlsRef.current = hls;

      hls.loadSource(url);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        if (disposed) return;

        const levels: MobileQualityOption[] = data.levels.map((lvl, idx) => ({
          index: idx,
          height: lvl.height,
          label: lvl.height ? formatResolutionLabel(lvl.height) : `Nível ${idx + 1}`,
        }));

        const audioTracks = Array.isArray(hls.audioTracks)
          ? hls.audioTracks.map((t, idx) => ({
              id: idx,
              label:
                t.name ||
                normalizeLanguageText(t.lang) ||
                `Áudio ${idx + 1}`,
              lang: t.lang || '',
            }))
          : [];

        const subtitleTracks = Array.isArray(hls.subtitleTracks)
          ? hls.subtitleTracks.map((t, idx) => ({
              id: idx,
              label:
                t.name ||
                normalizeLanguageText(t.lang) ||
                `Legenda ${idx + 1}`,
              lang: t.lang || '',
            }))
          : [];

        setState((prev) => ({
          ...prev,
          qualities: levels,
          currentQuality: -1,
          detectedResolution:
            levels[hls.currentLevel]?.label ||
            levels[0]?.label ||
            prev.detectedResolution,
          hlsAudioTracks: audioTracks,
          currentHlsAudioTrack: hls.audioTrack >= 0 ? hls.audioTrack : 0,
          hlsSubtitleTracks: subtitleTracks,
        }));

        if (resumeTimeRef.current && resumeTimeRef.current > 1) {
          video.currentTime = resumeTimeRef.current;
          resumeTimeRef.current = null;
        }

        void attemptAutoplay(video);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_evt, data) => {
        if (disposed) return;
        const lvl = hls.levels?.[data.level];
        if (lvl) {
          setState((prev) => ({
            ...prev,
            detectedResolution: lvl.height
              ? formatResolutionLabel(lvl.height)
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
                t.name ||
                normalizeLanguageText(t.lang) ||
                `Áudio ${idx + 1}`,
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
                t.name ||
                normalizeLanguageText(t.lang) ||
                `Legenda ${idx + 1}`,
              lang: t.lang || '',
            })),
          }));
        }
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (disposed || !data.fatal) return;

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          if (networkRetriesRef.current < 1) {
            networkRetriesRef.current += 1;
            hls.startLoad();
            return;
          }
          recoverOrReportError({
            kind: 'network',
            message: 'Falha de ligação ao carregar o fluxo de vídeo.',
            recoverable: true,
          });
        } else if (
          data.type === Hls.ErrorTypes.MEDIA_ERROR &&
          !mediaRecoveredRef.current
        ) {
          mediaRecoveredRef.current = true;
          hls.recoverMediaError();
        } else {
          recoverOrReportError({
            kind: 'decode',
            message: 'Erro ao descodificar este vídeo no dispositivo.',
            recoverable: true,
          });
        }
      });
    } else {
      video.src = url;
      video.load();
      if (autoplayRef.current) {
        void attemptAutoplay(video);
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
    attemptAutoplay,
    effectiveStreamUrl,
    recoverOrReportError,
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
      const shape = classifyVideoShape(video.videoWidth, video.videoHeight);
      setState((prev) => ({
        ...prev,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        status: video.paused ? 'ready' : 'playing',
        videoNaturalShape: shape,
        detectedResolution:
          video.videoHeight > 0
            ? formatResolutionLabel(video.videoHeight)
            : activeSource?.quality || prev.detectedResolution,
      }));
    };

    const onPlay = () => setState((prev) => ({ ...prev, status: 'playing' }));
    const onPlaying = () =>
      setState((prev) => ({ ...prev, status: 'playing', error: null }));
    const onPause = () => {
      if (!video.ended) {
        setState((prev) => ({ ...prev, status: 'paused' }));
      }
    };
    const onWaiting = () =>
      setState((prev) => ({ ...prev, status: 'buffering' }));
    const onCanPlay = () =>
      setState((prev) =>
        prev.status === 'loading' || prev.status === 'buffering'
          ? { ...prev, status: video.paused ? 'ready' : 'playing' }
          : prev
      );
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
        // Ignore Safari buffered read exception
      }
      setState((prev) => ({
        ...prev,
        currentTime: video.currentTime || 0,
        bufferedEnd,
      }));
    };
    const onError = () => {
      if (hlsRef.current) return;
      recoverOrReportError({
        kind: 'unsupported',
        message: 'Não foi possível reproduzir este ficheiro de vídeo.',
        recoverable: true,
      });
    };

    video.addEventListener('loadedmetadata', onLoadedMetadata);
    video.addEventListener('play', onPlay);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('canplay', onCanPlay);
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
      video.removeEventListener('canplay', onCanPlay);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('durationchange', onDurationChange);
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('progress', onTimeUpdate);
      video.removeEventListener('error', onError);
    };
  }, [activeSource?.quality, recoverOrReportError, resolvedStream?.mode, videoRef]);

  // Step 4: Keep DOM <video> synced with volume, mute, playbackRate
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = state.volume;
    video.muted = state.isMuted;
    video.playbackRate = state.playbackRate;
  }, [state.isMuted, state.playbackRate, state.volume, videoRef]);

  // Playback Controls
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

  const setBrightness = useCallback((val: number) => {
    const clamped = Math.max(0.35, Math.min(1.35, val));
    setState((prev) => ({ ...prev, brightness: clamped }));
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    setState((prev) => ({ ...prev, playbackRate: rate }));
  }, []);

  const setQuality = useCallback((levelIndex: number) => {
    const hls = hlsRef.current;
    if (hls) {
      hls.currentLevel = levelIndex;
      const chosen =
        levelIndex >= 0
          ? hls.levels?.[levelIndex]
          : hls.levels?.[hls.currentLevel];
      setState((prev) => ({
        ...prev,
        currentQuality: levelIndex,
        detectedResolution: chosen?.height
          ? formatResolutionLabel(chosen.height)
          : prev.detectedResolution,
      }));
      return;
    }
    setState((prev) => ({ ...prev, currentQuality: levelIndex }));
  }, []);

  const sourceItems = useMemo(
    () =>
      orderedSources.map((src, idx) => ({
        source: src,
        label: formatMobileSourceLabel(src, idx),
      })),
    [orderedSources]
  );

  // Audio / Language options (HLS tracks OR distinct source languages)
  const languageOptions = useMemo<MobileAudioOption[]>(() => {
    if (state.hlsAudioTracks.length > 1) {
      return state.hlsAudioTracks.map((t) => ({
        id: `hls-${t.id}`,
        label: t.label,
        kind: 'hls-audio',
        hlsTrackIndex: t.id,
      }));
    }

    const byLang = new Map<string, MobileAudioOption>();
    for (const src of orderedSources) {
      const label = normalizeLanguageText(src.language, src.audioType);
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
    return Array.from(byLang.values());
  }, [orderedSources, state.hlsAudioTracks]);

  const activeLanguageId = useMemo(() => {
    if (state.hlsAudioTracks.length > 1) {
      return `hls-${state.currentHlsAudioTrack}`;
    }
    if (!activeSource) return '';
    const activeLabel = normalizeLanguageText(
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
    (option: MobileAudioOption) => {
      if (
        option.kind === 'hls-audio' &&
        typeof option.hlsTrackIndex === 'number'
      ) {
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

  // Subtitle options (HLS embedded tracks OR external WebVTT <track>)
  const subtitleOptions = useMemo<MobileSubtitleOption[]>(() => {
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
      label: s.label || normalizeLanguageText(s.lang) || `Legenda ${idx + 1}`,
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
          video.textTracks[i].mode =
            i === subtitleIndex ? 'showing' : 'hidden';
        }
      }
      setState((prev) => ({ ...prev, currentSubtitleIndex: subtitleIndex }));
    },
    [state.hlsSubtitleTracks.length, videoRef]
  );

  const selectSource = useCallback((source: VideoSource) => {
    setNotice(null);
    failedIdsRef.current.delete(source.id);
    onSelectSourceRef.current?.(source);
  }, []);

  const switchToNextSource = useCallback(() => {
    if (!activeSource) return;
    const next = findBackupSource(orderedSources, activeSource.id, new Set());
    if (next) selectSource(next);
  }, [activeSource, orderedSources, selectSource]);

  const reloadCurrentSource = useCallback(() => {
    if (activeSource) {
      failedIdsRef.current.delete(activeSource.id);
    }
    setNotice(null);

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
    networkRetriesRef.current = 0;
    setUsingProxy(false);
    setForceEmbed(false);
    setReloadNonce((n) => n + 1);
  }, [activeSource, resolvedStream?.mode, videoRef]);

  const switchToEmbedFallback = useCallback(() => {
    setForceEmbed(true);
    setState((prev) => ({ ...prev, status: 'ready', error: null }));
  }, []);

  const dismissNotice = useCallback(() => {
    setNotice(null);
  }, []);

  return {
    state,
    orderedSources,
    sourceItems,
    activeSource,
    resolvedStream,
    embedReloadKey,
    notice,
    languageOptions,
    activeLanguageId,
    subtitleOptions,
    togglePlay,
    seekTo,
    seekBy,
    setVolume,
    toggleMute,
    unmuteAutoplay,
    setBrightness,
    setPlaybackRate,
    setQuality,
    selectLanguage,
    selectSubtitle,
    selectSource,
    switchToNextSource,
    reloadCurrentSource,
    switchToEmbedFallback,
    dismissNotice,
  };
}
