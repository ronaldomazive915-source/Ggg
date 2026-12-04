import React, { useEffect, useMemo, useRef } from 'react';
import {
  AlertCircle,
  ListVideo,
  RotateCw,
  Send,
  Sun,
  Volume2,
  X,
} from 'lucide-react';
import { DEFAULT_PLAYER_CONFIG } from './config';
import { VagaPlayProps } from './types';
import { useArtworkTheme } from './useArtworkTheme';
import { useEpisodeNavigation } from './useEpisodeNavigation';
import { useFullscreenOrientation } from './useFullscreenOrientation';
import { useMobileAdaptation } from './useMobileAdaptation';
import { usePlaybackEngine } from './usePlaybackEngine';
import {
  EmbedControlBar,
  VideoControlsOverlay,
} from './components/PlayerControls';
import { PlayerErrorOverlay } from './components/PlayerErrorOverlay';
import { PlayerSheets } from './components/PlayerSheets';

export const VagaPlay: React.FC<VagaPlayProps> = ({
  title,
  subtitle,
  posterUrl,
  sources,
  selectedSourceId,
  onSelectSource,
  onRequestContent,
  onBack,
  episodes = [],
  seasons = [],
  currentEpisodeId = null,
  onSelectEpisode,
  onPrevEpisode,
  onNextEpisode,
  hasPrevEpisode,
  hasNextEpisode,
  autoplay = true,
  compactEmbed = false,
  episodeContext,
  config,
}) => {
  const mergedConfig = useMemo(
    () => ({
      ...DEFAULT_PLAYER_CONFIG,
      ...config,
      autoPlay: autoplay ?? config?.autoPlay ?? DEFAULT_PLAYER_CONFIG.autoPlay,
    }),
    [autoplay, config]
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const theme = useArtworkTheme(posterUrl, title);

  const episodeNav = useEpisodeNavigation({
    episodes,
    seasons,
    currentEpisodeId,
    onSelectEpisode,
    onPrevEpisode,
    onNextEpisode,
    hasPrevEpisode,
    hasNextEpisode,
  });

  const resolvedEpisodeCtx = useMemo(() => {
    if (episodeContext) return episodeContext;
    if (episodeNav.currentEpisode) {
      return {
        seasonNumber: episodeNav.currentEpisode.seasonNumber,
        episodeNumber: episodeNav.currentEpisode.episodeNumber,
      };
    }
    return null;
  }, [episodeContext, episodeNav.currentEpisode]);

  const engine = usePlaybackEngine({
    videoRef,
    sources,
    selectedSourceId,
    onSelectSource,
    autoplay: mergedConfig.autoPlay,
    defaultVolume: mergedConfig.defaultVolume,
    episodeContext: resolvedEpisodeCtx,
  });

  const isEmbedMode = engine.resolvedSource?.mode === 'embed';
  const hasSources = engine.orderedSources.length > 0;
  const hasEpisodes = episodeNav.orderedEpisodes.length > 0;

  const fs = useFullscreenOrientation({
    containerRef,
    videoRef,
    capabilities: engine.capabilities,
    autoLandscapeFullscreen: mergedConfig.autoLandscapeFullscreen,
    isEmbedMode,
  });

  const mobile = useMobileAdaptation({
    controlsHideDelayMs: mergedConfig.controlsHideDelayMs,
    enableGestures: mergedConfig.enableGestures,
    isTouchDevice: engine.capabilities.isTouchDevice,
    isCssRotatedLandscape: fs.isCssRotatedLandscape,
    isPlaying: engine.media.state.status === 'playing',
    isEmbedMode,
    volume: engine.media.state.volume,
    brightness: engine.media.state.brightness,
    seekStepSeconds: mergedConfig.seekStepSeconds,
    onVolumeChange: engine.media.setVolume,
    onBrightnessChange: engine.media.setBrightness,
    onSeekBy: engine.seekBy,
    onTogglePlay: engine.togglePlay,
  });

  // Keyboard shortcuts
  useEffect(() => {
    if (!mergedConfig.enableKeyboardShortcuts) return;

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

      if (e.key === 'Escape' && mobile.activeSheet) {
        mobile.closeSheet();
        return;
      }
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void fs.toggleFullscreen();
        return;
      }
      if (isEmbedMode || mobile.isLocked) return;

      switch (e.key.toLowerCase()) {
        case ' ':
        case 'k':
          e.preventDefault();
          engine.togglePlay();
          mobile.showControls();
          break;
        case 'm':
          e.preventDefault();
          engine.media.toggleMute();
          mobile.showControls();
          break;
        case 'arrowleft':
          e.preventDefault();
          engine.seekBy(-mergedConfig.seekStepSeconds);
          mobile.showControls();
          break;
        case 'arrowright':
          e.preventDefault();
          engine.seekBy(mergedConfig.seekStepSeconds);
          mobile.showControls();
          break;
        case 'arrowup':
          e.preventDefault();
          engine.media.setVolume(engine.media.state.volume + 0.1);
          mobile.showControls();
          break;
        case 'arrowdown':
          e.preventDefault();
          engine.media.setVolume(engine.media.state.volume - 0.1);
          mobile.showControls();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    engine,
    fs,
    isEmbedMode,
    mergedConfig.enableKeyboardShortcuts,
    mergedConfig.seekStepSeconds,
    mobile,
  ]);

  const themeVars = useMemo(
    () =>
      ({
        '--vp-accent': theme.accent,
        '--vp-accent-bg': theme.accentBg,
        '--vp-accent-border': theme.accentBorder,
        '--vp-accent-glow': theme.accentGlow,
      }) as React.CSSProperties,
    [theme]
  );

  if (!hasSources) {
    return (
      <div
        className={`relative w-full overflow-hidden bg-[#06080D] border border-white/10 ${
          compactEmbed ? 'h-full' : 'aspect-video rounded-2xl'
        } flex flex-col items-center justify-center p-6 text-center text-white`}
      >
        <AlertCircle className="h-10 w-10 text-amber-400 mb-3" />
        <h3 className="text-base sm:text-lg font-semibold">
          Nenhuma fonte de vídeo disponível
        </h3>
        <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-md">
          Este título ainda não tem streams ou embeds ativos configurados.
        </p>
        {onRequestContent && (
          <button
            type="button"
            onClick={onRequestContent}
            className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-blue-500 transition-colors"
          >
            <Send className="h-4 w-4" />
            Solicitar conteúdo
          </button>
        )}
      </div>
    );
  }

  const subtitles = engine.resolvedSource?.subtitles || [];

  return (
    <div
      ref={containerRef}
      style={themeVars}
      className={`relative overflow-hidden bg-black text-white select-none ${
        fs.isPseudoFullscreen
          ? 'fixed inset-0 z-[9999] w-screen h-[100dvh] rounded-none'
          : fs.isFullscreen
            ? 'w-full h-full rounded-none'
            : compactEmbed
              ? 'w-full h-full'
              : 'w-full aspect-video rounded-2xl border border-white/10 shadow-2xl'
      }`}
    >
      <div
        className={
          fs.isCssRotatedLandscape
            ? 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rotate-90 w-[100dvh] h-[100vw] flex flex-col bg-black overflow-hidden'
            : 'relative w-full h-full flex flex-col bg-black overflow-hidden'
        }
      >
        {isEmbedMode ? (
          <div className="flex flex-col w-full h-full">
            <EmbedControlBar
              title={title}
              subtitle={subtitle}
              compactEmbed={compactEmbed}
              detectedResolution={engine.media.state.detectedResolution}
              onBack={onBack}
              hasEpisodes={hasEpisodes}
              hasPrevEpisode={episodeNav.hasPrevEpisode}
              hasNextEpisode={episodeNav.hasNextEpisode}
              onPrevEpisode={episodeNav.goToPrevEpisode}
              onNextEpisode={episodeNav.goToNextEpisode}
              isFullscreen={fs.isFullscreen}
              onToggleFullscreen={() => void fs.toggleFullscreen()}
            />

            <div className="relative flex-1 bg-black">
              {engine.resolvedSource?.url && (
                <iframe
                  src={engine.resolvedSource.url}
                  title={title}
                  className="w-full h-full border-0"
                  allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                  allowFullScreen
                />
              )}
            </div>
          </div>
        ) : (
          <div
            onTouchStart={mobile.handleSurfaceTouchStart}
            onTouchMove={mobile.handleSurfaceTouchMove}
            onTouchEnd={mobile.handleSurfaceTouchEnd}
            onTouchCancel={mobile.handleSurfaceTouchCancel}
            onMouseDown={mobile.handleSurfaceMouseDown}
            onMouseUp={mobile.handleSurfaceMouseUp}
            onMouseLeave={mobile.handleSurfaceMouseLeave}
            onClick={mobile.handleSurfaceMouseClick}
            onMouseMove={mobile.handleSurfaceMouseMove}
            onDoubleClick={(e) => {
              if (engine.capabilities.isTouchDevice) return;
              if ((e.target as Element)?.closest('[data-vp-control="true"]')) {
                return;
              }
              void fs.toggleFullscreen();
            }}
            className="relative w-full h-full bg-black overflow-hidden"
          >
            <video
              ref={videoRef}
              poster={posterUrl || undefined}
              playsInline
              preload="metadata"
              crossOrigin="anonymous"
              className="w-full h-full object-contain transition-[filter] duration-150"
              style={{
                filter: `brightness(${engine.media.state.brightness})`,
              }}
            >
              {subtitles.map((sub, idx) => (
                <track
                  key={`${sub.url}-${idx}`}
                  kind="subtitles"
                  src={sub.url}
                  srcLang={sub.lang || 'pt'}
                  label={sub.label || sub.lang || `Legenda ${idx + 1}`}
                  default={idx === engine.media.state.activeSubtitleIdx}
                />
              ))}
            </video>

            {/* Quick Episode Sheet Trigger (when episodes exist and controls visible) */}
            {hasEpisodes && mobile.controlsVisible && !mobile.isLocked && (
              <div className="pointer-events-none absolute top-14 left-3 sm:left-5 z-30">
                <button
                  type="button"
                  data-vp-control="true"
                  onClick={() => mobile.toggleSheet('episodes')}
                  className="pointer-events-auto inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-3 py-1 text-[11px] font-medium text-white hover:bg-black/80 backdrop-blur-md transition-colors"
                >
                  <ListVideo className="h-3.5 w-3.5 text-[#FF0000]" />
                  Episódios
                </button>
              </div>
            )}

            {/* Mobile Portrait Fullscreen Rotate Helper */}
            {fs.isFullscreen &&
              engine.capabilities.isTouchDevice &&
              fs.orientation === 'portrait' &&
              mobile.controlsVisible &&
              !mobile.isLocked && (
                <div className="pointer-events-none absolute top-14 right-3 sm:right-5 z-30">
                  <button
                    type="button"
                    data-vp-control="true"
                    onClick={() => void fs.toggleManualRotation()}
                    aria-label="Alternar orientação"
                    className="pointer-events-auto inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-3 py-1 text-[11px] font-medium text-white hover:bg-black/80 backdrop-blur-md transition-colors"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    Rodar
                  </button>
                </div>
              )}

            {/* Touch Double-Tap Seek Feedback */}
            {mobile.seekFeedback && (
              <div
                className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-25 rounded-full border border-white/20 bg-black/75 px-4 py-2 text-xs sm:text-sm font-mono font-bold text-white backdrop-blur-md shadow-xl ${
                  mobile.seekFeedback.side === 'left'
                    ? 'left-6 sm:left-14'
                    : 'right-6 sm:right-14'
                }`}
              >
                {mobile.seekFeedback.side === 'left'
                  ? `-${mobile.seekFeedback.seconds}s`
                  : `+${mobile.seekFeedback.seconds}s`}
              </div>
            )}

            {/* Hold-to-Advance Feedback */}
            {mobile.holdSeekState?.active && (
              <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 rounded-full border border-white/20 bg-black/80 px-3.5 py-1 text-xs font-mono font-bold text-white backdrop-blur-md shadow-lg">
                Avanço rápido +{mobile.holdSeekState.secondsAdded}s
              </div>
            )}

            {/* Brightness / Volume Swipe HUD */}
            {mobile.gestureFeedback && (
              <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 flex items-center gap-2.5 rounded-2xl border border-white/15 bg-black/80 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-md shadow-xl">
                {mobile.gestureFeedback.type === 'brightness' ? (
                  <>
                    <Sun className="h-4 w-4 text-amber-400" />
                    <span>
                      Brilho {Math.round(mobile.gestureFeedback.value * 100)}%
                    </span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-4 w-4 text-[#FF0000]" />
                    <span>
                      Volume {Math.round(mobile.gestureFeedback.value * 100)}%
                    </span>
                  </>
                )}
              </div>
            )}

            {/* Auto-Fallback Notice Toast */}
            {engine.fallbackNotice && (
              <div
                data-vp-control="true"
                className="absolute top-3 left-1/2 -translate-x-1/2 z-35 flex items-center gap-2 rounded-full border border-amber-500/30 bg-black/85 px-3.5 py-1.5 text-[11px] font-medium text-amber-300 shadow-lg backdrop-blur-md"
              >
                <span>{engine.fallbackNotice}</span>
                <button
                  type="button"
                  data-vp-control="true"
                  onClick={engine.dismissFallbackNotice}
                  aria-label="Fechar aviso"
                  className="text-slate-300 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <VideoControlsOverlay
              title={title}
              subtitle={subtitle}
              compactEmbed={compactEmbed}
              controlsVisible={mobile.controlsVisible}
              isLocked={mobile.isLocked}
              showUnlockPrompt={mobile.showUnlockPrompt}
              isCssRotatedLandscape={fs.isCssRotatedLandscape}
              mediaState={engine.media.state}
              capabilities={engine.capabilities}
              sources={engine.orderedSources}
              activeSourceId={engine.activeSource?.id || null}
              hasEpisodes={hasEpisodes}
              hasPrevEpisode={episodeNav.hasPrevEpisode}
              hasNextEpisode={episodeNav.hasNextEpisode}
              isFullscreen={fs.isFullscreen}
              autoMutedByBrowser={engine.autoMutedByBrowser}
              seekStepSeconds={mergedConfig.seekStepSeconds}
              onBack={onBack}
              onTogglePlay={engine.togglePlay}
              onSeekTo={engine.seekTo}
              onSeekBy={engine.seekBy}
              onSelectQuality={engine.setQuality}
              onSelectSource={engine.selectSource}
              onVolumeChange={engine.media.setVolume}
              onToggleMute={engine.media.toggleMute}
              onUnmuteAutoplay={engine.unmuteAutoplay}
              onPrevEpisode={episodeNav.goToPrevEpisode}
              onNextEpisode={episodeNav.goToNextEpisode}
              onToggleLock={() => mobile.setIsLocked((prev) => !prev)}
              onTogglePip={() => void engine.togglePip()}
              onPromptCast={() => void engine.promptCast()}
              onToggleFullscreen={() => void fs.toggleFullscreen()}
            />

            <PlayerSheets
              activeSheet={mobile.activeSheet}
              onClose={mobile.closeSheet}
              seasonNumbers={episodeNav.seasonNumbers}
              selectedSeasonTab={episodeNav.selectedSeasonTab}
              onSelectSeasonTab={episodeNav.setSelectedSeasonTab}
              episodesInSelectedSeason={episodeNav.episodesInSelectedSeason}
              currentEpisodeId={currentEpisodeId}
              onSelectEpisode={episodeNav.selectEpisode}
            />

            {engine.media.state.status === 'error' &&
              engine.media.state.errorMessage && (
                <PlayerErrorOverlay
                  message={engine.media.state.errorMessage}
                  hasMultipleSources={engine.orderedSources.length > 1}
                  canTryEmbedFallback={Boolean(engine.activeSource?.url)}
                  onRetry={engine.retryPlayback}
                  onNextSource={engine.switchToNextSource}
                  onTryEmbedFallback={engine.switchToEmbedMode}
                  onRequestContent={onRequestContent}
                  activeSource={engine.activeSource}
                />
              )}
          </div>
        )}
      </div>
    </div>
  );
};
