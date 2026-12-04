import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  RotateCcw,
  RotateCw,
  Send,
  SkipForward,
  Tv,
  X,
} from 'lucide-react';
import { Advertisement } from '../types/vagaplay';
import { CinemaControls, CinemaEmbedBar } from './components/CinemaControls';
import { CinemaMenuPanel, VagaPlayerCinemaHybridProps } from './types';
import { useCinemaEngine } from './useCinemaEngine';
import { useCinemaViewport } from './useCinemaViewport';

function isControlTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('[data-cinema-control="true"]'));
}

function extractAdUrl(ad: Advertisement | undefined): string | null {
  if (!ad) return null;
  const direct = (ad.targetUrl || '').trim();
  if (/^https?:\/\//i.test(direct)) return direct;
  const html = (ad.htmlCode || '').trim();
  if (!html) return null;
  const hrefMatch = html.match(/href\s*=\s*["'](https?:\/\/[^"'\s<>]+)["']/i);
  if (hrefMatch?.[1]) return hrefMatch[1];
  const openMatch = html.match(/window\.open\(\s*["'](https?:\/\/[^"'\s<>]+)["']/i);
  if (openMatch?.[1]) return openMatch[1];
  return null;
}

function buildAdDocument(rawCode: string): string {
  const trimmed = rawCode.trim();
  const hasTag = /<[a-z][\s\S]*>/i.test(trimmed);
  const body = hasTag ? trimmed : `<script>${trimmed}</script>`;
  return `<!doctype html><html><head><meta charset="utf-8" /><base target="_blank" /></head><body style="margin:0;padding:0;width:100vw;height:100vh;background:transparent;cursor:pointer;overflow:hidden;">${body}<script>document.addEventListener('click',function(){try{window.parent.postMessage({type:'vp-cinema-ad-triggered'},'*');}catch(e){}},true);</script></body></html>`;
}

export const VagaPlayerCinemaHybrid: React.FC<VagaPlayerCinemaHybridProps> = ({
  title,
  subtitle,
  posterUrl,
  sources,
  selectedSourceId,
  onSelectSource,
  onRequestContent,
  onBack,
  episodes = [],
  currentEpisodeId = null,
  onPrevEpisode,
  onNextEpisode,
  hasPrevEpisode = false,
  hasNextEpisode = false,
  autoplay = true,
  compactEmbed = false,
  disableAds = false,
  cinemaMode,
  onToggleCinemaMode,
  episodeContext,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const resolvedEpisodeCtx = useMemo(() => {
    if (episodeContext) return episodeContext;
    if (!currentEpisodeId) return null;
    const ep = episodes.find((e) => e.id === currentEpisodeId);
    return ep
      ? { seasonNumber: ep.seasonNumber, episodeNumber: ep.episodeNumber }
      : null;
  }, [currentEpisodeId, episodeContext, episodes]);

  const engine = useCinemaEngine({
    videoRef,
    sources,
    selectedSourceId,
    onSelectSource,
    autoplay,
    episodeContext: resolvedEpisodeCtx,
  });

  const isEmbedMode = engine.resolvedStream?.mode === 'embed';
  const hasSources = engine.orderedSources.length > 0;
  const isPlaying = engine.state.status === 'playing';
  const errorMessage = engine.state.errorMessage;

  const viewport = useCinemaViewport({
    containerRef,
    videoRef,
    isEmbedMode,
    externalCinemaMode: cinemaMode,
    onToggleExternalCinemaMode: onToggleCinemaMode,
  });

  // Controls auto-hide + double-tap seek state
  const [controlsVisible, setControlsVisible] = useState(true);
  const [activeMenu, setActiveMenu] = useState<CinemaMenuPanel>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [tapSeekFeedback, setTapSeekFeedback] = useState<{
    side: 'left' | 'right';
    seconds: number;
  } | null>(null);

  const hideTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; side: 'left' | 'right' }>({
    time: 0,
    side: 'left',
  });
  const tapFeedbackTimerRef = useRef<number | null>(null);

  const scheduleAutoHide = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (isPlaying && !activeMenu && !isScrubbing) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, 3000);
    }
  }, [activeMenu, isPlaying, isScrubbing]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleAutoHide();
  }, [scheduleAutoHide]);

  useEffect(() => {
    if (!isPlaying || activeMenu || isScrubbing) {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      setControlsVisible(true);
    } else {
      scheduleAutoHide();
    }
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, [activeMenu, isPlaying, isScrubbing, scheduleAutoHide]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape' && activeMenu) {
        setActiveMenu(null);
        return;
      }
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void viewport.toggleFullscreen();
        return;
      }
      if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        viewport.toggleCinemaMode();
        return;
      }

      if (isEmbedMode) return;

      switch (e.key.toLowerCase()) {
        case ' ':
        case 'k':
          e.preventDefault();
          engine.togglePlay();
          revealControls();
          break;
        case 'm':
          e.preventDefault();
          engine.toggleMute();
          revealControls();
          break;
        case 'arrowleft':
          e.preventDefault();
          engine.seekBy(-10);
          revealControls();
          break;
        case 'arrowright':
          e.preventDefault();
          engine.seekBy(10);
          revealControls();
          break;
        case 'arrowup':
          e.preventDefault();
          engine.setVolume(engine.state.volume + 0.1);
          revealControls();
          break;
        case 'arrowdown':
          e.preventDefault();
          engine.setVolume(engine.state.volume - 0.1);
          revealControls();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeMenu, engine, isEmbedMode, revealControls, viewport]);

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isControlTarget(e.target)) return;
    if (activeMenu) {
      setActiveMenu(null);
      return;
    }
    if (viewport.device.isTouch) return; // Touch handled via onTouchEnd cleanly
    engine.togglePlay();
    revealControls();
  };

  const handleSurfaceDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isControlTarget(e.target) || viewport.device.isTouch) return;
    void viewport.toggleFullscreen();
  };

  const handleSurfaceTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isControlTarget(e.target)) return;
    if (activeMenu) {
      setActiveMenu(null);
      return;
    }

    const touch = e.changedTouches[0];
    if (!touch) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (touch.clientX - rect.left) / Math.max(1, rect.width);
    const side: 'left' | 'right' = relX < 0.5 ? 'left' : 'right';
    const now = Date.now();

    if (
      now - lastTapRef.current.time < 280 &&
      lastTapRef.current.side === side &&
      (relX < 0.35 || relX > 0.65)
    ) {
      const delta = side === 'left' ? -10 : 10;
      engine.seekBy(delta);
      setTapSeekFeedback({ side, seconds: 10 });
      if (tapFeedbackTimerRef.current !== null) {
        window.clearTimeout(tapFeedbackTimerRef.current);
      }
      tapFeedbackTimerRef.current = window.setTimeout(() => {
        setTapSeekFeedback(null);
      }, 650);
      lastTapRef.current = { time: 0, side };
      revealControls();
      return;
    }

    lastTapRef.current = { time: now, side };
    if (controlsVisible) {
      setControlsVisible(false);
    } else {
      revealControls();
    }
  };

  // Full-player Clickable Ad Overlay (honors global admin cooldown seconds)
  const isAdminRoute =
    typeof window !== 'undefined' &&
    window.location.pathname.startsWith('/admin');
  const adsDisabled = disableAds || isAdminRoute;

  const [playerAds, setPlayerAds] = useState<Advertisement[]>([]);
  const [adCooldownSeconds, setAdCooldownSeconds] = useState<number>(30);
  const [adArmed, setAdArmed] = useState<boolean>(true);
  const [adCycleIdx, setAdCycleIdx] = useState<number>(0);
  const adRearmTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (adsDisabled) return;
    let active = true;
    fetch('/api/ads/public?placement=watch_only', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const list: Advertisement[] = Array.isArray(data.ads)
          ? data.ads.filter(
              (ad: Advertisement) =>
                Boolean(ad.targetUrl && ad.targetUrl.trim()) ||
                Boolean(ad.htmlCode && ad.htmlCode.trim())
            )
          : [];
        setPlayerAds(list);
        const rawCd = Number(data.playerAdCooldownSeconds);
        if (Number.isFinite(rawCd) && rawCd >= 1) {
          setAdCooldownSeconds(Math.min(3600, Math.round(rawCd)));
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [adsDisabled]);

  useEffect(() => {
    return () => {
      if (adRearmTimerRef.current !== null) {
        window.clearTimeout(adRearmTimerRef.current);
      }
      if (tapFeedbackTimerRef.current !== null) {
        window.clearTimeout(tapFeedbackTimerRef.current);
      }
    };
  }, []);

  const disarmAndScheduleAd = useCallback(() => {
    setAdArmed(false);
    setAdCycleIdx((prev) => prev + 1);
    if (adRearmTimerRef.current !== null) {
      window.clearTimeout(adRearmTimerRef.current);
    }
    const delayMs = Math.max(1, adCooldownSeconds) * 1000;
    adRearmTimerRef.current = window.setTimeout(() => {
      adRearmTimerRef.current = null;
      setAdArmed(true);
    }, delayMs);
  }, [adCooldownSeconds]);

  useEffect(() => {
    if (adsDisabled || !adArmed || playerAds.length === 0) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === 'vp-cinema-ad-triggered') {
        disarmAndScheduleAd();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [adArmed, adsDisabled, disarmAndScheduleAd, playerAds.length]);

  const activePlayerAd = useMemo(() => {
    if (adsDisabled || playerAds.length === 0) return undefined;
    return playerAds[adCycleIdx % playerAds.length];
  }, [adCycleIdx, adsDisabled, playerAds]);

  const activeAdUrl = useMemo(
    () => extractAdUrl(activePlayerAd),
    [activePlayerAd]
  );

  const containerClass = viewport.isPseudoFullscreen
    ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] rounded-none border-0 bg-black'
    : viewport.isInternalCinemaTheater
      ? 'fixed inset-0 z-[9990] w-screen h-[100dvh] bg-[#06070A] p-0 sm:p-4 lg:p-8 flex items-center justify-center'
      : compactEmbed
        ? 'relative w-full h-full min-h-[240px] rounded-none border-0 bg-[#0B0D12]'
        : viewport.isFullscreen
          ? 'relative w-full h-full rounded-none border-0 bg-black'
          : viewport.isCinemaMode
            ? 'relative w-full aspect-video max-h-[82vh] rounded-2xl border border-white/10 bg-[#0B0D12] shadow-[0_24px_80px_rgba(0,0,0,0.85)]'
            : 'relative w-full aspect-video min-h-[210px] sm:min-h-[340px] rounded-2xl border border-white/10 bg-[#0B0D12] shadow-2xl';

  const canTryEmbedFallback = Boolean(
    engine.resolvedStream &&
      engine.resolvedStream.mode === 'video' &&
      engine.activeSource &&
      engine.activeSource.sourceNature === 'embed'
  );

  const subtitles = engine.resolvedStream?.subtitles || [];

  return (
    <div ref={containerRef} className={`${containerClass} overflow-hidden select-none`}>
      <div
        className={`relative flex flex-col w-full h-full bg-black overflow-hidden ${
          viewport.isInternalCinemaTheater
            ? 'max-w-7xl max-h-full aspect-video rounded-xl border border-white/10 shadow-2xl'
            : ''
        }`}
      >
        {/* Status Fallback Notice */}
        {engine.statusNotice && (
          <div
            data-cinema-control="true"
            className="absolute top-14 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full border border-[#E50914]/40 bg-[#0B0D12]/95 px-3.5 py-1.5 text-xs text-white shadow-xl backdrop-blur-md max-w-[92%]"
          >
            <span className="truncate">{engine.statusNotice}</span>
            <button
              type="button"
              data-cinema-control="true"
              onClick={engine.dismissNotice}
              aria-label="Fechar aviso"
              className="shrink-0 rounded-full p-0.5 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Empty Sources State */}
        {!hasSources && (
          <div className="relative flex-1 flex items-center justify-center bg-[#0B0D12] p-6 text-center">
            {posterUrl && (
              <img
                src={posterUrl}
                alt={title}
                className="absolute inset-0 h-full w-full object-cover opacity-20 blur-sm"
              />
            )}
            <div className="relative z-10 max-w-md space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-[#141720] text-slate-300">
                <Tv className="h-6 w-6 text-[#E50914]" />
              </div>
              <h3 className="text-base font-semibold text-white">
                Sem fonte disponível
              </h3>
              <p className="text-xs sm:text-sm text-slate-400">
                Após a solicitação, aguarde 1 dia ou 3
              </p>
              {onRequestContent && (
                <button
                  type="button"
                  data-cinema-control="true"
                  onClick={onRequestContent}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#E50914] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:brightness-110 transition-all"
                >
                  <Send className="h-4 w-4" />
                  Solicitar vídeo
                </button>
              )}
            </div>
          </div>
        )}

        {/* External Embed Mode */}
        {hasSources && isEmbedMode && engine.resolvedStream && (
          <div className="flex flex-col flex-1 w-full h-full bg-black">
            <CinemaEmbedBar
              title={title}
              subtitle={subtitle}
              compactEmbed={compactEmbed}
              device={viewport.device}
              sourceItems={engine.sourceItems}
              activeSourceId={engine.activeSource?.id || null}
              hasPrevEpisode={hasPrevEpisode}
              hasNextEpisode={hasNextEpisode}
              isCinemaMode={viewport.isCinemaMode}
              isFullscreen={viewport.isFullscreen}
              onBack={onBack}
              onPrevEpisode={onPrevEpisode}
              onNextEpisode={onNextEpisode}
              onReloadSource={engine.reloadSource}
              onSelectSource={engine.selectSource}
              onToggleCinemaMode={viewport.toggleCinemaMode}
              onToggleFullscreen={() => void viewport.toggleFullscreen()}
            />

            <div className="relative flex-1 w-full bg-black overflow-hidden">
              <iframe
                key={`${engine.resolvedStream.sourceId}-${engine.resolvedStream.url}-${engine.embedReloadKey}`}
                src={engine.resolvedStream.url}
                title={title}
                className="w-full h-full border-0"
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                allowFullScreen
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>
        )}

        {/* Native Video Mode */}
        {hasSources && !isEmbedMode && (
          <div
            className="relative flex-1 w-full h-full bg-black overflow-hidden"
            onMouseMove={revealControls}
            onClick={handleSurfaceClick}
            onDoubleClick={handleSurfaceDoubleClick}
            onTouchEnd={handleSurfaceTouchEnd}
            onContextMenu={(e) => {
              if (!isControlTarget(e.target)) e.preventDefault();
            }}
          >
            <video
              ref={videoRef}
              poster={posterUrl || undefined}
              playsInline
              preload="metadata"
              crossOrigin="anonymous"
              className="w-full h-full object-contain"
            >
              {subtitles.map((sub, idx) => (
                <track
                  key={`${sub.url}-${idx}`}
                  kind="subtitles"
                  src={sub.url}
                  srcLang={sub.lang || 'pt'}
                  label={sub.label || sub.lang || `Legenda ${idx + 1}`}
                  default={idx === engine.state.currentSubtitleIndex}
                />
              ))}
            </video>

            {/* Double-tap seek feedback indicator */}
            {tapSeekFeedback && (
              <div
                className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0B0D12]/90 px-3.5 py-2 text-xs font-mono font-bold tabular-nums text-white shadow-xl backdrop-blur-md ${
                  tapSeekFeedback.side === 'left'
                    ? 'left-4 sm:left-8'
                    : 'right-4 sm:right-8'
                }`}
              >
                {tapSeekFeedback.side === 'left' ? (
                  <>
                    <RotateCcw className="h-4 w-4 text-[#E50914]" />
                    <span>-{tapSeekFeedback.seconds}s</span>
                  </>
                ) : (
                  <>
                    <span>+{tapSeekFeedback.seconds}s</span>
                    <RotateCw className="h-4 w-4 text-[#E50914]" />
                  </>
                )}
              </div>
            )}

            {!errorMessage && (
              <CinemaControls
                title={title}
                subtitle={subtitle}
                compactEmbed={compactEmbed}
                controlsVisible={controlsVisible}
                device={viewport.device}
                state={engine.state}
                sourceItems={engine.sourceItems}
                activeSourceId={engine.activeSource?.id || null}
                languageOptions={engine.languageOptions}
                activeLanguageId={engine.activeLanguageId}
                subtitleOptions={engine.subtitleOptions}
                hasPrevEpisode={hasPrevEpisode}
                hasNextEpisode={hasNextEpisode}
                isCinemaMode={viewport.isCinemaMode}
                isFullscreen={viewport.isFullscreen}
                activeMenu={activeMenu}
                onSetActiveMenu={setActiveMenu}
                onBack={onBack}
                onTogglePlay={engine.togglePlay}
                onSeekTo={engine.seekTo}
                onSeekBy={engine.seekBy}
                onScrubStart={() => setIsScrubbing(true)}
                onScrubEnd={() => setIsScrubbing(false)}
                onVolumeChange={engine.setVolume}
                onToggleMute={engine.toggleMute}
                onUnmuteAutoplay={engine.unmuteAutoplay}
                onSetQuality={engine.setQuality}
                onSelectSource={engine.selectSource}
                onSelectLanguage={engine.selectLanguage}
                onSelectSubtitle={engine.selectSubtitle}
                onSetPlaybackRate={engine.setPlaybackRate}
                onReloadSource={engine.reloadSource}
                onPrevEpisode={onPrevEpisode}
                onNextEpisode={onNextEpisode}
                onToggleCinemaMode={viewport.toggleCinemaMode}
                onToggleFullscreen={() => void viewport.toggleFullscreen()}
                onInteract={revealControls}
              />
            )}
          </div>
        )}

        {/* Error Overlay */}
        {hasSources && errorMessage && (
          <div
            data-cinema-control="true"
            className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-[#0B0D12]/95 p-6 text-center backdrop-blur-md"
          >
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#E50914]/40 bg-[#E50914]/15 text-[#E50914]">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h3 className="text-base font-semibold text-white">
              Erro na reprodução
            </h3>
            <p className="mt-1 max-w-md text-xs sm:text-sm text-slate-300">
              {errorMessage}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                data-cinema-control="true"
                onClick={engine.reloadSource}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#E50914] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:brightness-110 transition-all"
              >
                <RotateCw className="h-4 w-4" />
                Recarregar Fonte
              </button>
              {engine.orderedSources.length > 1 && (
                <button
                  type="button"
                  data-cinema-control="true"
                  onClick={engine.switchToNextSource}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-[#141720] px-4 py-2 text-xs sm:text-sm font-medium text-white hover:border-white/30 transition-colors"
                >
                  <SkipForward className="h-4 w-4" />
                  Próxima Fonte
                </button>
              )}
              {canTryEmbedFallback && (
                <button
                  type="button"
                  data-cinema-control="true"
                  onClick={engine.switchToEmbedFallback}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-[#141720] px-4 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:border-white/30 transition-colors"
                >
                  Abrir Modo Incorporado
                </button>
              )}
              {onRequestContent && (
                <button
                  type="button"
                  data-cinema-control="true"
                  onClick={onRequestContent}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-[#141720] px-4 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:border-white/30 transition-colors"
                >
                  <Send className="h-4 w-4" />
                  Reportar
                </button>
              )}
            </div>
          </div>
        )}

        {/* Full-Player Clickable Ad Overlay */}
        {!adsDisabled && hasSources && adArmed && activePlayerAd && (
          activeAdUrl ? (
            <a
              href={activeAdUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              data-cinema-control="true"
              aria-label="Abrir anúncio"
              onClick={() => {
                disarmAndScheduleAd();
                if (!isPlaying && !isEmbedMode) {
                  engine.togglePlay();
                }
              }}
              className="absolute inset-0 z-[45] block cursor-pointer bg-transparent"
            />
          ) : (
            <div
              data-cinema-control="true"
              onClick={() => disarmAndScheduleAd()}
              className="absolute inset-0 z-[45] cursor-pointer bg-transparent"
            >
              <iframe
                title={`Anúncio ${activePlayerAd.id}`}
                sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-top-navigation-by-user-activation"
                referrerPolicy="no-referrer"
                srcDoc={buildAdDocument(activePlayerAd.htmlCode)}
                className="h-full w-full border-0 bg-transparent"
              />
            </div>
          )
        )}
      </div>
    </div>
  );
};
