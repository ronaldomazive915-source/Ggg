import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Cast,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Unlock,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatClock } from '../config';
import { EmbedControlBarProps, VideoControlsOverlayProps } from '../types';
import { QualitySelectorMenu } from './QualitySelectorMenu';

export const EmbedControlBar: React.FC<EmbedControlBarProps> = ({
  title,
  subtitle,
  compactEmbed,
  detectedResolution = 'Auto',
  onBack,
  hasEpisodes,
  hasPrevEpisode,
  hasNextEpisode,
  onPrevEpisode,
  onNextEpisode,
  isFullscreen,
  onToggleFullscreen,
}) => {
  return (
    <div
      data-vp-control="true"
      className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0B0E17]/95 backdrop-blur-md px-3 sm:px-4 py-2.5 text-white shrink-0"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {onBack && !compactEmbed && (
          <button
            type="button"
            data-vp-control="true"
            onClick={onBack}
            aria-label="Voltar"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-200 hover:bg-white/15 hover:text-white active:scale-95 transition-all touch-manipulation"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-semibold text-white truncate">
            {title}
          </p>
          {subtitle && (
            <p className="text-[11px] text-slate-400 truncate">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <span className="text-[11px] sm:text-xs font-medium text-slate-300 tabular-nums px-2">
          {detectedResolution
            ? detectedResolution.startsWith('Auto')
              ? detectedResolution
              : `Auto · ${detectedResolution}`
            : 'Auto'}
        </span>

        {hasEpisodes && (
          <>
            <button
              type="button"
              data-vp-control="true"
              disabled={!hasPrevEpisode}
              onClick={onPrevEpisode}
              aria-label="Episódio anterior"
              className="flex h-10 min-w-[38px] items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/15 disabled:opacity-30 disabled:pointer-events-none active:scale-95 transition-all touch-manipulation whitespace-nowrap"
            >
              <SkipBack className="h-4 w-4" />
              <span className="hidden md:inline">Anterior</span>
            </button>

            <button
              type="button"
              data-vp-control="true"
              disabled={!hasNextEpisode}
              onClick={onNextEpisode}
              aria-label="Próximo episódio"
              className="flex h-10 min-w-[38px] items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-slate-200 hover:bg-white/15 disabled:opacity-30 disabled:pointer-events-none active:scale-95 transition-all touch-manipulation whitespace-nowrap"
            >
              <span className="hidden md:inline">Próximo</span>
              <SkipForward className="h-4 w-4" />
            </button>
          </>
        )}

        <button
          type="button"
          data-vp-control="true"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white hover:bg-white/15 active:scale-95 transition-all touch-manipulation"
        >
          {isFullscreen ? (
            <Minimize className="h-4 w-4" />
          ) : (
            <Maximize className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  );
};

export const VideoControlsOverlay: React.FC<VideoControlsOverlayProps> = ({
  title,
  subtitle,
  compactEmbed,
  controlsVisible,
  isLocked,
  showUnlockPrompt,
  isCssRotatedLandscape = false,
  mediaState,
  capabilities,
  sources,
  activeSourceId,
  hasEpisodes,
  hasPrevEpisode,
  hasNextEpisode,
  isFullscreen,
  autoMutedByBrowser,
  seekStepSeconds,
  onBack,
  onTogglePlay,
  onSeekTo,
  onSeekBy,
  onSelectQuality,
  onSelectSource,
  onVolumeChange,
  onToggleMute,
  onUnmuteAutoplay,
  onPrevEpisode,
  onNextEpisode,
  onToggleLock,
  onTogglePip,
  onPromptCast,
  onToggleFullscreen,
}) => {
  const isPlaying = mediaState.status === 'playing';
  const isBuffering =
    mediaState.status === 'loading' || mediaState.status === 'buffering';
  const progressPct =
    mediaState.duration > 0
      ? Math.min(100, (mediaState.currentTime / mediaState.duration) * 100)
      : 0;
  const bufferedPct =
    mediaState.duration > 0
      ? Math.min(100, (mediaState.bufferedEnd / mediaState.duration) * 100)
      : 0;

  const [hoverInfo, setHoverInfo] = useState<{ pct: number; time: number } | null>(
    null
  );

  const [buttonSeekIndicator, setButtonSeekIndicator] = useState<{
    side: 'left' | 'right';
    delta: number;
    targetTime: number;
  } | null>(null);
  const buttonSeekTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (buttonSeekTimerRef.current !== null) {
        window.clearTimeout(buttonSeekTimerRef.current);
      }
    };
  }, []);

  const updateTimelineHover = useCallback(
    (el: HTMLDivElement, clientX: number, clientY: number) => {
      if (!mediaState.duration || mediaState.duration <= 0) return;
      const rect = el.getBoundingClientRect();
      const rawRatio = isCssRotatedLandscape
        ? (clientY - rect.top) / Math.max(1, rect.height)
        : (clientX - rect.left) / Math.max(1, rect.width);
      const ratio = Math.max(0, Math.min(1, rawRatio));
      setHoverInfo({ pct: ratio * 100, time: ratio * mediaState.duration });
    },
    [isCssRotatedLandscape, mediaState.duration]
  );

  const handleSeekButton = useCallback(
    (delta: number) => {
      const duration = mediaState.duration || 0;
      const targetTime = Math.max(
        0,
        Math.min(
          duration > 0 ? duration : mediaState.currentTime + Math.max(0, delta),
          mediaState.currentTime + delta
        )
      );
      onSeekBy(delta);
      setButtonSeekIndicator({
        side: delta < 0 ? 'left' : 'right',
        delta,
        targetTime,
      });
      if (buttonSeekTimerRef.current !== null) {
        window.clearTimeout(buttonSeekTimerRef.current);
      }
      buttonSeekTimerRef.current = window.setTimeout(() => {
        setButtonSeekIndicator(null);
      }, 950);
    },
    [mediaState.currentTime, mediaState.duration, onSeekBy]
  );

  if (isLocked) {
    return (
      <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
        {showUnlockPrompt && (
          <button
            type="button"
            data-vp-control="true"
            onClick={onToggleLock}
            className="pointer-events-auto inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/25 bg-black/85 px-5 py-2 text-xs sm:text-sm font-semibold text-white shadow-xl backdrop-blur-md active:scale-95 transition-all touch-manipulation"
          >
            <Unlock className="h-4 w-4 text-[#FF0000]" />
            Desbloquear controlos
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-20 flex flex-col justify-between transition-opacity duration-200 ${
        controlsVisible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Top Bar */}
      <div
        className={`flex items-center justify-between gap-3 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-3 sm:px-5 pt-3 pb-7 ${
          controlsVisible ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack && !compactEmbed && (
            <button
              type="button"
              data-vp-control="true"
              onClick={onBack}
              aria-label="Voltar"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-black/45 text-white hover:bg-black/70 active:scale-95 transition-all touch-manipulation backdrop-blur-md"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="text-xs sm:text-base font-semibold text-white truncate drop-shadow">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[11px] sm:text-xs text-slate-300/90 truncate drop-shadow">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <QualitySelectorMenu
            mediaState={mediaState}
            sources={sources}
            activeSourceId={activeSourceId}
            onSelectQuality={onSelectQuality}
            onSelectSource={onSelectSource}
            dropdownDirection="down"
          />

          {autoMutedByBrowser && (
            <button
              type="button"
              data-vp-control="true"
              onClick={onUnmuteAutoplay}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#FF0000] px-3 py-1 text-xs font-semibold text-white shadow hover:bg-red-500 active:scale-95 transition-all touch-manipulation whitespace-nowrap"
            >
              <VolumeX className="h-3.5 w-3.5" />
              Ativar som
            </button>
          )}

          {capabilities.supportsCast && (
            <button
              type="button"
              data-vp-control="true"
              onClick={onPromptCast}
              aria-label="Transmitir"
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-white/10 bg-black/45 text-white hover:bg-black/70 active:scale-95 transition-all touch-manipulation backdrop-blur-md"
            >
              <Cast className="h-4 w-4" />
            </button>
          )}

          {capabilities.supportsPip && (
            <button
              type="button"
              data-vp-control="true"
              onClick={onTogglePip}
              aria-label="Picture-in-Picture"
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-white/10 bg-black/45 text-white hover:bg-black/70 active:scale-95 transition-all touch-manipulation backdrop-blur-md"
            >
              <PictureInPicture2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Center Transport Controls */}
      <div
        className={`relative flex items-center justify-center gap-4 sm:gap-8 px-4 ${
          controlsVisible ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {hasEpisodes && (
          <button
            type="button"
            data-vp-control="true"
            disabled={!hasPrevEpisode}
            onClick={onPrevEpisode}
            aria-label="Episódio anterior"
            className="hidden sm:flex h-10 w-10 items-center justify-center rounded-full bg-black/45 hover:bg-black/70 border border-white/15 text-white disabled:opacity-25 disabled:pointer-events-none active:scale-95 transition-all duration-150 touch-manipulation backdrop-blur-md"
          >
            <SkipBack className="h-4 w-4" />
          </button>
        )}

        <button
          type="button"
          data-vp-control="true"
          onClick={() => handleSeekButton(-seekStepSeconds)}
          aria-label={`Recuar ${seekStepSeconds} segundos`}
          className="group flex h-11 w-11 sm:h-12 sm:w-12 flex-col items-center justify-center rounded-full bg-black/50 hover:bg-black/70 border border-white/15 text-white active:scale-95 transition-all duration-150 touch-manipulation cursor-pointer backdrop-blur-md"
        >
          <RotateCcw className="h-4 w-4 text-white/90 group-active:-rotate-12 transition-transform duration-150" />
          <span className="text-[9px] font-mono font-semibold text-white/80 leading-none mt-0.5 tabular-nums">
            -{seekStepSeconds}s
          </span>
        </button>

        <button
          type="button"
          data-vp-control="true"
          onClick={onTogglePlay}
          aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
          className="flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full bg-black/60 hover:bg-black/80 border border-white/25 text-white backdrop-blur-md shadow-lg active:scale-95 transition-all duration-150 touch-manipulation cursor-pointer"
        >
          {isBuffering ? (
            <Loader2 className="h-5 w-5 sm:h-6 sm:w-6 animate-spin text-white" />
          ) : isPlaying ? (
            <Pause className="h-5 w-5 sm:h-6 sm:w-6 fill-current" />
          ) : (
            <Play className="h-5 w-5 sm:h-6 sm:w-6 fill-current ml-0.5" />
          )}
        </button>

        <button
          type="button"
          data-vp-control="true"
          onClick={() => handleSeekButton(seekStepSeconds)}
          aria-label={`Avançar ${seekStepSeconds} segundos`}
          className="group flex h-11 w-11 sm:h-12 sm:w-12 flex-col items-center justify-center rounded-full bg-black/50 hover:bg-black/70 border border-white/15 text-white active:scale-95 transition-all duration-150 touch-manipulation cursor-pointer backdrop-blur-md"
        >
          <RotateCw className="h-4 w-4 text-white/90 group-active:rotate-12 transition-transform duration-150" />
          <span className="text-[9px] font-mono font-semibold text-white/80 leading-none mt-0.5 tabular-nums">
            +{seekStepSeconds}s
          </span>
        </button>

        {hasEpisodes && (
          <button
            type="button"
            data-vp-control="true"
            disabled={!hasNextEpisode}
            onClick={onNextEpisode}
            aria-label="Próximo episódio"
            className="hidden sm:flex h-10 w-10 items-center justify-center rounded-full bg-black/45 hover:bg-black/70 border border-white/15 text-white disabled:opacity-25 disabled:pointer-events-none active:scale-95 transition-all duration-150 touch-manipulation backdrop-blur-md"
          >
            <SkipForward className="h-4 w-4" />
          </button>
        )}

        {/* Text-only seek confirmation indicator (no thumbnail image) */}
        {buttonSeekIndicator && (
          <div
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 flex items-center gap-1.5 rounded-full border border-white/20 bg-black/85 px-3 py-1.5 text-xs font-mono font-bold tabular-nums text-white shadow-xl backdrop-blur-md ${
              buttonSeekIndicator.side === 'left'
                ? 'left-4 sm:left-10'
                : 'right-4 sm:right-10'
            }`}
          >
            <span>
              {buttonSeekIndicator.delta > 0
                ? `+${buttonSeekIndicator.delta}s`
                : `${buttonSeekIndicator.delta}s`}
            </span>
            <span className="text-white/40">·</span>
            <span className="text-[#FF0000]">
              {formatClock(buttonSeekIndicator.targetTime)}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Timeline & Action Bar (YouTube-Red Chronometer) */}
      <div
        className={`bg-gradient-to-t from-black/95 via-black/75 to-transparent px-3 sm:px-5 pt-8 pb-2.5 sm:pb-3.5 space-y-2 ${
          controlsVisible ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div
          data-vp-control="true"
          onMouseMove={(e) =>
            updateTimelineHover(e.currentTarget, e.clientX, e.clientY)
          }
          onMouseLeave={() => setHoverInfo(null)}
          onTouchStart={(e) => {
            const t = e.touches[0];
            if (t) updateTimelineHover(e.currentTarget, t.clientX, t.clientY);
          }}
          onTouchMove={(e) => {
            const t = e.touches[0];
            if (t) updateTimelineHover(e.currentTarget, t.clientX, t.clientY);
          }}
          onTouchEnd={() => setHoverInfo(null)}
          className="relative w-full h-7 flex items-center group cursor-pointer"
        >
          {/* Numeric Time Tooltip Only (No Thumbnail Image) */}
          {hoverInfo && mediaState.duration > 0 && (
            <div
              className="pointer-events-none absolute bottom-8 -translate-x-1/2 z-40"
              style={{
                left: `${Math.max(8, Math.min(92, hoverInfo.pct))}%`,
              }}
            >
              <span className="rounded-md bg-black/90 border border-white/15 px-2 py-0.5 text-[11px] font-mono font-bold tabular-nums text-[#FF0000] shadow-lg">
                {formatClock(hoverInfo.time)}
              </span>
            </div>
          )}

          <div className="w-full h-1 sm:h-1.5 group-hover:h-2 transition-all duration-150 rounded-full bg-white/25 overflow-hidden relative">
            <div
              className="h-full bg-white/40 transition-[width] duration-200 rounded-full"
              style={{ width: `${bufferedPct}%` }}
            />
          </div>

          <div
            className="pointer-events-none absolute left-0 h-1 sm:h-1.5 group-hover:h-2 transition-all duration-150 rounded-full bg-[#FF0000]"
            style={{ width: `${progressPct}%` }}
          />

          <div
            className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-[#FF0000] shadow-md scale-90 sm:opacity-0 sm:group-hover:opacity-100 group-hover:scale-110 transition-all duration-150"
            style={{ left: `${progressPct}%` }}
          />

          <input
            type="range"
            data-vp-control="true"
            min={0}
            max={mediaState.duration || 0}
            step={0.5}
            value={Math.min(mediaState.currentTime, mediaState.duration || 0)}
            onChange={(e) => onSeekTo(parseFloat(e.target.value))}
            aria-label="Progresso do vídeo"
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer touch-manipulation z-10"
          />
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 font-mono tabular-nums text-xs sm:text-sm font-semibold min-w-[75px]">
            <span className="text-[#FF0000]">
              {formatClock(mediaState.currentTime)}
            </span>
            <span className="text-white/40 text-xs">/</span>
            <span className="text-white/80 text-xs font-normal">
              {formatClock(mediaState.duration)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div
              className="relative flex items-center group/volume"
              onWheel={(e) => {
                e.stopPropagation();
                const delta = e.deltaY < 0 ? 0.05 : -0.05;
                const nextVol = Math.max(
                  0,
                  Math.min(1, (mediaState.isMuted ? 0 : mediaState.volume) + delta)
                );
                if (mediaState.isMuted && nextVol > 0) {
                  onToggleMute();
                }
                onVolumeChange(nextVol);
              }}
            >
              <button
                type="button"
                data-vp-control="true"
                onClick={onToggleMute}
                aria-label={mediaState.isMuted ? 'Ativar som' : 'Silenciar'}
                title={
                  mediaState.isMuted
                    ? 'Ativar som (M)'
                    : `Volume: ${Math.round((mediaState.isMuted ? 0 : mediaState.volume) * 100)}%`
                }
                className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 hover:bg-white/15 text-slate-200 hover:text-white active:scale-95 transition-all touch-manipulation backdrop-blur-md"
              >
                {mediaState.isMuted || mediaState.volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-[#FF0000]" />
                ) : mediaState.volume < 0.5 ? (
                  <Volume1 className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>

              <div className="hidden sm:flex items-center w-0 overflow-hidden group-hover/volume:w-32 group-focus-within/volume:w-32 transition-all duration-300 ease-out pl-0 group-hover/volume:pl-2 group-focus-within/volume:pl-2">
                <div className="relative flex items-center w-20 h-6">
                  <div className="w-full h-1.5 rounded-full bg-white/25 overflow-hidden">
                    <div
                      className="h-full bg-[#FF0000] rounded-full transition-[width] duration-75"
                      style={{
                        width: `${mediaState.isMuted ? 0 : Math.round(mediaState.volume * 100)}%`,
                      }}
                    />
                  </div>
                  <input
                    type="range"
                    data-vp-control="true"
                    min={0}
                    max={1}
                    step={0.02}
                    value={mediaState.isMuted ? 0 : mediaState.volume}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      if (mediaState.isMuted && v > 0) {
                        onToggleMute();
                      }
                      onVolumeChange(v);
                    }}
                    aria-label="Volume"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer touch-manipulation"
                  />
                </div>
                <span className="text-[10px] font-mono tabular-nums text-slate-300 ml-1.5 select-none min-w-[28px]">
                  {mediaState.isMuted
                    ? '0%'
                    : `${Math.round(mediaState.volume * 100)}%`}
                </span>
              </div>
            </div>

            <button
              type="button"
              data-vp-control="true"
              onClick={onToggleLock}
              aria-label="Bloquear controlos"
              title="Bloquear controlos no ecrã"
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white active:scale-95 transition-all touch-manipulation backdrop-blur-md"
            >
              <Lock className="h-4 w-4" />
            </button>

            <button
              type="button"
              data-vp-control="true"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
              className="flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-white/15 bg-white/10 hover:bg-white/20 text-white active:scale-95 transition-all touch-manipulation backdrop-blur-md"
            >
              {isFullscreen ? (
                <Minimize className="h-4 w-4" />
              ) : (
                <Maximize className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
