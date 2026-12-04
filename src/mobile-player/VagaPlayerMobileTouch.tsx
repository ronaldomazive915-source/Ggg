import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RotateCcw,
  RotateCw,
  Send,
  Sun,
  Tv,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Advertisement } from '../types/vagaplay';
import { EmbedTopBar } from './controls/EmbedTopBar';
import { MobilePlayerControls } from './controls/MobilePlayerControls';
import { MobileSheets } from './controls/MobileSheets';
import { PlayerErrorView } from './errorRecovery';
import { useOrientationViewport } from './orientationManager';
import { useMobilePlayback } from './playbackEngine';
import { VagaPlayerMobileTouchProps } from './types';
import { isPlayerControlTarget, useTouchGestures } from './useTouchGestures';

const BRIGHTNESS_CLASSES: Array<{ min: number; className: string }> = [
  { min: 1.24, className: 'brightness-125' },
  { min: 1.08, className: 'brightness-110' },
  { min: 0.94, className: 'brightness-100' },
  { min: 0.82, className: 'brightness-90' },
  { min: 0.66, className: 'brightness-75' },
  { min: 0, className: 'brightness-50' },
];

function getBrightnessFilterClass(brightness: number): string {
  const found = BRIGHTNESS_CLASSES.find((step) => brightness >= step.min);
  return found ? found.className : 'brightness-100';
}

function extractAdClickUrl(ad: Advertisement | undefined): string | null {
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

function buildAdIframeDoc(rawCode: string): string {
  const trimmed = rawCode.trim();
  const hasTag = /<[a-z][\s\S]*>/i.test(trimmed);
  const body = hasTag ? trimmed : `<script>${trimmed}</script>`;
  return `<!doctype html><html><head><meta charset="utf-8" /><base target="_blank" /></head><body style="margin:0;padding:0;width:100vw;height:100vh;background:transparent;cursor:pointer;overflow:hidden;">${body}<script>document.addEventListener('click',function(){try{window.parent.postMessage({type:'vp-mobile-ad-triggered'},'*');}catch(e){}},true);</script></body></html>`;
}

export const VagaPlayerMobileTouch: React.FC<VagaPlayerMobileTouchProps> = ({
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
  onSelectEpisode,
  onPrevEpisode,
  onNextEpisode,
  hasPrevEpisode = false,
  hasNextEpisode = false,
  autoplay = true,
  compactEmbed = false,
  disableAds = false,
  episodeContext,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const resolvedEpisodeContext = useMemo(() => {
    if (episodeContext) return episodeContext;
    if (!currentEpisodeId) return null;
    const ep = episodes.find((e) => e.id === currentEpisodeId);
    return ep
      ? { seasonNumber: ep.seasonNumber, episodeNumber: ep.episodeNumber }
      : null;
  }, [currentEpisodeId, episodeContext, episodes]);

  const playback = useMobilePlayback({
    videoRef,
    sources,
    selectedSourceId,
    onSelectSource,
    autoplay,
    episodeContext: resolvedEpisodeContext,
  });

  const isEmbedMode = playback.resolvedStream?.mode === 'embed';
  const hasSources = playback.orderedSources.length > 0;
  const isPlaying = playback.state.status === 'playing';
  const errorInfo = playback.state.error;

  const viewport = useOrientationViewport({
    containerRef,
    videoRef,
    videoNaturalShape: playback.state.videoNaturalShape,
    compactEmbed,
  });

  const gestures = useTouchGestures({
    isTouchDevice: viewport.device.isTouch,
    isCssRotatedLandscape: viewport.isCssRotatedLandscape,
    isPlaying,
    isEmbedMode,
    isScrubbing,
    volume: playback.state.volume,
    brightness: playback.state.brightness,
    seekStepSeconds: 10,
    autoHideDelayMs: 3200,
    onSeekBy: playback.seekBy,
    onVolumeChange: playback.setVolume,
    onBrightnessChange: playback.setBrightness,
    onTogglePlay: playback.togglePlay,
    onToggleFullscreen: () => void viewport.toggleFullscreen(),
  });

  // Keyboard shortcuts for tablets with keyboard & desktop browsers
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

      if (e.key === 'Escape' && gestures.activeSheet) {
        gestures.closeSheet();
        return;
      }

      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void viewport.toggleFullscreen();
        return;
      }

      if (isEmbedMode) return;

      switch (e.key.toLowerCase()) {
        case ' ':
        case 'k':
          e.preventDefault();
          playback.togglePlay();
          gestures.revealControls();
          break;
        case 'm':
          e.preventDefault();
          playback.toggleMute();
          gestures.revealControls();
          break;
        case 'arrowleft':
          e.preventDefault();
          playback.seekBy(-10);
          gestures.revealControls();
          break;
        case 'arrowright':
          e.preventDefault();
          playback.seekBy(10);
          gestures.revealControls();
          break;
        case 'arrowup':
          e.preventDefault();
          playback.setVolume(playback.state.volume + 0.1);
          gestures.revealControls();
          break;
        case 'arrowdown':
          e.preventDefault();
          playback.setVolume(playback.state.volume - 0.1);
          gestures.revealControls();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gestures, isEmbedMode, playback, viewport]);

  // Watch-only Ad Overlay (honors global admin ad cooldown; disabled in /admin)
  const isAdminRoute =
    typeof window !== 'undefined' &&
    window.location.pathname.startsWith('/admin');
  const adsDisabled = disableAds || isAdminRoute;

  const [playerAds, setPlayerAds] = useState<Advertisement[]>([]);
  const [adCooldownSeconds, setAdCooldownSeconds] = useState<number>(30);
  const [adArmed, setAdArmed] = useState<boolean>(true);
  const [adCycleIdx, setAdCycleIdx] = useState<number>(0);
  const adTimerRef = useRef<number | null>(null);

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
      if (adTimerRef.current !== null) {
        window.clearTimeout(adTimerRef.current);
      }
    };
  }, []);

  const disarmAndScheduleAd = useCallback(() => {
    setAdArmed(false);
    setAdCycleIdx((prev) => prev + 1);
    if (adTimerRef.current !== null) {
      window.clearTimeout(adTimerRef.current);
    }
    const delayMs = Math.max(1, adCooldownSeconds) * 1000;
    adTimerRef.current = window.setTimeout(() => {
      adTimerRef.current = null;
      setAdArmed(true);
    }, delayMs);
  }, [adCooldownSeconds]);

  useEffect(() => {
    if (adsDisabled || !adArmed || playerAds.length === 0) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data && e.data.type === 'vp-mobile-ad-triggered') {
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

  const activeAdClickUrl = useMemo(
    () => extractAdClickUrl(activePlayerAd),
    [activePlayerAd]
  );

  const canTryEmbedFallback = Boolean(
    playback.resolvedStream &&
      playback.resolvedStream.mode === 'video' &&
      playback.activeSource &&
      playback.activeSource.sourceNature === 'embed'
  );

  const subtitles = playback.resolvedStream?.subtitles || [];

  const hudPercent = gestures.gestureHud
    ? gestures.gestureHud.type === 'volume'
      ? Math.round(gestures.gestureHud.value * 100)
      : Math.round(((gestures.gestureHud.value - 0.35) / 1.0) * 100)
    : 0;

  return (
    <div
      ref={containerRef}
      className={`${viewport.outerContainerClass} overflow-hidden select-none flex flex-col`}
    >
      <div className={viewport.innerViewportClass}>
        {/* Transient Status / Auto-Recovery Toast */}
        {playback.notice && (
          <div
            data-vpm-control="true"
            className="absolute top-14 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl border border-[#E50914]/40 bg-[#0E1016]/95 px-3 py-2 text-xs text-white shadow-xl backdrop-blur-md max-w-[90%]"
          >
            <span className="truncate">{playback.notice}</span>
            <button
              type="button"
              data-vpm-control="true"
              onClick={playback.dismissNotice}
              aria-label="Fechar aviso"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Empty Sources State */}
        {!hasSources && (
          <div className="relative flex-1 flex items-center justify-center bg-[#08090C] p-6 text-center">
            {posterUrl && (
              <img
                src={posterUrl}
                alt={title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover opacity-20 blur-sm"
              />
            )}
            <div className="relative z-10 max-w-md space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[#141720] text-[#E50914]">
                <Tv className="h-6 w-6" />
              </div>
              <h3 className="font-display text-base font-semibold text-white">
                Sem fonte disponível
              </h3>
              <p className="text-xs sm:text-sm text-slate-300">
                Após a solicitação, aguarde 1 dia ou 3
              </p>
              {onRequestContent && (
                <button
                  type="button"
                  data-vpm-control="true"
                  onClick={onRequestContent}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#E50914] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#F6121D] active:scale-95 transition-all"
                >
                  <Send className="h-4 w-4" />
                  Solicitar vídeo
                </button>
              )}
            </div>
          </div>
        )}

        {/* External Embed Mode */}
        {hasSources && isEmbedMode && playback.resolvedStream && (
          <div className="flex flex-col flex-1 w-full h-full bg-black">
            <EmbedTopBar
              title={title}
              subtitle={subtitle}
              compactEmbed={compactEmbed}
              sourceItems={playback.sourceItems}
              activeSourceId={playback.activeSource?.id || null}
              hasPrevEpisode={hasPrevEpisode}
              hasNextEpisode={hasNextEpisode}
              orientationPreference={viewport.orientationPreference}
              isFullscreen={viewport.isFullscreen}
              onBack={onBack}
              onPrevEpisode={onPrevEpisode}
              onNextEpisode={onNextEpisode}
              onReloadSource={playback.reloadCurrentSource}
              onSelectSource={playback.selectSource}
              onCycleOrientation={viewport.cycleOrientationMode}
              onToggleFullscreen={() => void viewport.toggleFullscreen()}
            />

            <div className="relative flex-1 w-full bg-black overflow-hidden">
              <iframe
                key={`${playback.resolvedStream.sourceId}-${playback.resolvedStream.url}-${playback.embedReloadKey}`}
                src={playback.resolvedStream.url}
                title={title}
                className="w-full h-full border-0"
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                allowFullScreen
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>
        )}

        {/* Native Touch Video Mode */}
        {hasSources && !isEmbedMode && (
          <div
            className="relative flex-1 w-full h-full bg-black overflow-hidden touch-none"
            onTouchStart={gestures.handleTouchStart}
            onTouchMove={gestures.handleTouchMove}
            onTouchEnd={gestures.handleTouchEnd}
            onTouchCancel={gestures.handleTouchCancel}
            onClick={gestures.handleMouseClick}
            onDoubleClick={gestures.handleMouseDoubleClick}
            onMouseMove={gestures.handleMouseMove}
            onContextMenu={(e) => {
              if (!isPlayerControlTarget(e.target)) {
                e.preventDefault();
              }
            }}
          >
            <video
              ref={videoRef}
              poster={posterUrl || undefined}
              playsInline
              preload="metadata"
              crossOrigin="anonymous"
              className={`h-full w-full object-contain transition-[filter] duration-150 ${getBrightnessFilterClass(
                playback.state.brightness
              )}`}
            >
              {subtitles.map((sub, idx) => (
                <track
                  key={`${sub.url}-${idx}`}
                  kind="subtitles"
                  src={sub.url}
                  srcLang={sub.lang || 'pt'}
                  label={sub.label || sub.lang || `Legenda ${idx + 1}`}
                  default={idx === playback.state.currentSubtitleIndex}
                />
              ))}
            </video>

            {/* Double-Tap Seek Feedback */}
            {gestures.doubleTapFeedback && (
              <div
                key={gestures.doubleTapFeedback.nonce}
                className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 flex items-center gap-2 rounded-2xl bg-[#08090C]/85 px-4 py-2.5 text-sm font-mono font-bold tabular-nums text-white shadow-xl backdrop-blur-md transition-opacity duration-150 ${
                  gestures.doubleTapFeedback.side === 'left'
                    ? 'left-4 sm:left-10'
                    : 'right-4 sm:right-10'
                }`}
              >
                {gestures.doubleTapFeedback.side === 'left' ? (
                  <>
                    <RotateCcw className="h-5 w-5 text-[#E50914]" />
                    <span>-{gestures.doubleTapFeedback.seconds}s</span>
                  </>
                ) : (
                  <>
                    <span>+{gestures.doubleTapFeedback.seconds}s</span>
                    <RotateCw className="h-5 w-5 text-[#E50914]" />
                  </>
                )}
              </div>
            )}

            {/* Vertical Swipe Volume / Brightness Feedback HUD */}
            {gestures.gestureHud && (
              <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex items-center gap-3 rounded-2xl border border-white/10 bg-[#08090C]/90 px-4 py-3 text-xs font-semibold text-white shadow-2xl backdrop-blur-md">
                {gestures.gestureHud.type === 'brightness' ? (
                  <Sun className="h-4 w-4 text-[#E50914] shrink-0" />
                ) : hudPercent === 0 ? (
                  <VolumeX className="h-4 w-4 text-[#E50914] shrink-0" />
                ) : (
                  <Volume2 className="h-4 w-4 text-[#E50914] shrink-0" />
                )}

                <svg
                  viewBox="0 0 100 6"
                  preserveAspectRatio="none"
                  className="h-1.5 w-20 sm:w-24 overflow-visible"
                >
                  <rect
                    x={0}
                    y={0}
                    width={100}
                    height={6}
                    rx={3}
                    fill="rgba(255,255,255,0.22)"
                  />
                  <rect
                    x={0}
                    y={0}
                    width={Math.max(0, Math.min(100, hudPercent))}
                    height={6}
                    rx={3}
                    fill="#E50914"
                  />
                </svg>

                <span className="w-9 text-right font-mono tabular-nums">
                  {Math.max(0, Math.min(100, hudPercent))}%
                </span>
              </div>
            )}

            {/* Interactive Controls Overlay */}
            {!errorInfo && (
              <MobilePlayerControls
                title={title}
                subtitle={subtitle}
                compactEmbed={compactEmbed}
                controlsVisible={gestures.controlsVisible}
                isScreenLocked={gestures.isScreenLocked}
                unlockHintVisible={gestures.unlockHintVisible}
                isCssRotatedLandscape={viewport.isCssRotatedLandscape}
                isCompactLayout={viewport.isCompactLayout}
                isFullscreen={viewport.isFullscreen}
                orientationPreference={viewport.orientationPreference}
                device={viewport.device}
                state={playback.state}
                sourceItems={playback.sourceItems}
                languageOptions={playback.languageOptions}
                subtitleOptions={playback.subtitleOptions}
                episodes={episodes}
                hasPrevEpisode={hasPrevEpisode}
                hasNextEpisode={hasNextEpisode}
                activeSheet={gestures.activeSheet}
                onOpenSheet={gestures.openSheet}
                onToggleLock={gestures.toggleScreenLock}
                onBack={onBack}
                onTogglePlay={playback.togglePlay}
                onSeekTo={playback.seekTo}
                onSeekBy={playback.seekBy}
                onScrubStart={() => setIsScrubbing(true)}
                onScrubEnd={() => setIsScrubbing(false)}
                onToggleMute={playback.toggleMute}
                onVolumeChange={playback.setVolume}
                onUnmuteAutoplay={playback.unmuteAutoplay}
                onPrevEpisode={onPrevEpisode}
                onNextEpisode={onNextEpisode}
                onCycleOrientation={viewport.cycleOrientationMode}
                onToggleFullscreen={() => void viewport.toggleFullscreen()}
                onInteract={gestures.revealControls}
              />
            )}

            {/* Bounded Menus Drawer */}
            <MobileSheets
              activeSheet={gestures.activeSheet}
              onClose={gestures.closeSheet}
              onSwitchSheet={(s) => gestures.openSheet(s)}
              sourceItems={playback.sourceItems}
              activeSourceId={playback.activeSource?.id || null}
              onSelectSource={playback.selectSource}
              onReloadSource={playback.reloadCurrentSource}
              languageOptions={playback.languageOptions}
              activeLanguageId={playback.activeLanguageId}
              onSelectLanguage={playback.selectLanguage}
              subtitleOptions={playback.subtitleOptions}
              activeSubtitleIndex={playback.state.currentSubtitleIndex}
              onSelectSubtitle={playback.selectSubtitle}
              qualities={playback.state.qualities}
              currentQuality={playback.state.currentQuality}
              detectedResolution={playback.state.detectedResolution}
              onSelectQuality={playback.setQuality}
              playbackRate={playback.state.playbackRate}
              onSetPlaybackRate={playback.setPlaybackRate}
              orientationPreference={viewport.orientationPreference}
              onSelectOrientation={(mode) => void viewport.selectOrientationMode(mode)}
              episodes={episodes}
              currentEpisodeId={currentEpisodeId}
              onSelectEpisode={onSelectEpisode}
            />
          </div>
        )}

        {/* Error Recovery Overlay */}
        {hasSources && errorInfo && (
          <PlayerErrorView
            error={errorInfo}
            hasMultipleSources={playback.orderedSources.length > 1}
            canTryEmbedFallback={canTryEmbedFallback}
            activeSource={playback.activeSource}
            onRetry={playback.reloadCurrentSource}
            onNextSource={playback.switchToNextSource}
            onTryEmbedFallback={playback.switchToEmbedFallback}
            onRequestContent={onRequestContent}
          />
        )}

        {/* Full-Player Ad Overlay (honors watch_only admin configuration) */}
        {!adsDisabled &&
          hasSources &&
          adArmed &&
          activePlayerAd &&
          (activeAdClickUrl ? (
            <a
              href={activeAdClickUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              data-vpm-control="true"
              aria-label="Abrir anúncio"
              onClick={() => {
                disarmAndScheduleAd();
                if (!isPlaying && !isEmbedMode) {
                  playback.togglePlay();
                }
              }}
              className="absolute inset-0 z-[45] block cursor-pointer bg-transparent"
            />
          ) : (
            <div
              data-vpm-control="true"
              onClick={() => disarmAndScheduleAd()}
              className="absolute inset-0 z-[45] cursor-pointer bg-transparent"
            >
              <iframe
                title={`Anúncio ${activePlayerAd.id}`}
                sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-top-navigation-by-user-activation"
                referrerPolicy="no-referrer"
                srcDoc={buildAdIframeDoc(activePlayerAd.htmlCode)}
                className="h-full w-full border-0 bg-transparent"
              />
            </div>
          ))}
      </div>
    </div>
  );
};
