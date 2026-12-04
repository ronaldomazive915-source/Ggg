import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Captions,
  ChevronLeft,
  ChevronRight,
  Languages,
  Layers,
  ListVideo,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Smartphone,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Episode, VideoSource } from '../../types/vagaplay';
import {
  ActiveMobileSheet,
  MobileAudioOption,
  MobileDeviceProfile,
  MobilePlaybackState,
  MobileSubtitleOption,
  OrientationPreference,
} from '../types';

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface MobilePlayerControlsProps {
  title: string;
  subtitle?: string;
  compactEmbed: boolean;
  controlsVisible: boolean;
  isScreenLocked: boolean;
  unlockHintVisible: boolean;
  isCssRotatedLandscape: boolean;
  isCompactLayout: boolean;
  isFullscreen: boolean;
  orientationPreference: OrientationPreference;
  device: MobileDeviceProfile;
  state: MobilePlaybackState;
  sourceItems: Array<{ source: VideoSource; label: string }>;
  languageOptions: MobileAudioOption[];
  subtitleOptions: MobileSubtitleOption[];
  episodes: Episode[];
  hasPrevEpisode: boolean;
  hasNextEpisode: boolean;
  activeSheet: ActiveMobileSheet;
  onOpenSheet: (sheet: Exclude<ActiveMobileSheet, null>) => void;
  onToggleLock: () => void;
  onBack?: () => void;
  onTogglePlay: () => void;
  onSeekTo: (seconds: number) => void;
  onSeekBy: (delta: number) => void;
  onScrubStart: () => void;
  onScrubEnd: () => void;
  onToggleMute: () => void;
  onVolumeChange: (vol: number) => void;
  onUnmuteAutoplay: () => void;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  onCycleOrientation: () => void;
  onToggleFullscreen: () => void;
  onInteract: () => void;
}

export const MobilePlayerControls: React.FC<MobilePlayerControlsProps> = ({
  title,
  subtitle,
  compactEmbed,
  controlsVisible,
  isScreenLocked,
  unlockHintVisible,
  isCssRotatedLandscape,
  isCompactLayout,
  isFullscreen,
  orientationPreference,
  device,
  state,
  sourceItems,
  languageOptions,
  subtitleOptions,
  episodes,
  hasPrevEpisode,
  hasNextEpisode,
  activeSheet,
  onOpenSheet,
  onToggleLock,
  onBack,
  onTogglePlay,
  onSeekTo,
  onSeekBy,
  onScrubStart,
  onScrubEnd,
  onToggleMute,
  onVolumeChange,
  onUnmuteAutoplay,
  onPrevEpisode,
  onNextEpisode,
  onCycleOrientation,
  onToggleFullscreen,
  onInteract,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const volumeTrackRef = useRef<HTMLDivElement | null>(null);
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);

  const isPlaying = state.status === 'playing';
  const isBusy = state.status === 'loading' || state.status === 'buffering';
  const duration = state.duration > 0 ? state.duration : 0;
  const activeTime = scrubSeconds !== null ? scrubSeconds : state.currentTime;
  const playedRatio =
    duration > 0 ? Math.max(0, Math.min(1, activeTime / duration)) : 0;
  const bufferedRatio =
    duration > 0 ? Math.max(0, Math.min(1, state.bufferedEnd / duration)) : 0;

  // Map screen pointer to progress ratio accurately in BOTH normal AND 90deg CSS-rotated viewports!
  const calcProgressFromPointer = (clientX: number, clientY: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const raw = isCssRotatedLandscape
      ? (clientY - rect.top) / Math.max(1, rect.height)
      : (clientX - rect.left) / Math.max(1, rect.width);
    return Math.max(0, Math.min(1, raw));
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    onInteract();
    if (duration <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    onScrubStart();
    const ratio = calcProgressFromPointer(e.clientX, e.clientY);
    setScrubSeconds(ratio * duration);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubSeconds === null || duration <= 0) return;
    e.stopPropagation();
    const ratio = calcProgressFromPointer(e.clientX, e.clientY);
    setScrubSeconds(ratio * duration);
  };

  const finishScrub = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scrubSeconds === null) return;
    e.stopPropagation();
    const ratio = calcProgressFromPointer(e.clientX, e.clientY);
    onSeekTo(ratio * duration);
    setScrubSeconds(null);
    onScrubEnd();
    onInteract();
  };

  const handleVolumeTrackClick = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    onInteract();
    const el = volumeTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = isCssRotatedLandscape
      ? (e.clientY - rect.top) / Math.max(1, rect.height)
      : (e.clientX - rect.left) / Math.max(1, rect.width);
    onVolumeChange(Math.max(0, Math.min(1, ratio)));
  };

  // Locked Screen State (only shows compact Unlock button on tap)
  if (isScreenLocked) {
    return (
      <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-start p-4">
        {unlockHintVisible && (
          <button
            type="button"
            data-vpm-control="true"
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onToggleLock();
            }}
            aria-label="Desbloquear controlos"
            className="pointer-events-auto inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-white/20 bg-[#08090C]/90 px-4 py-2 text-xs font-semibold text-white shadow-xl backdrop-blur-md active:scale-95 transition-transform"
          >
            <Unlock className="h-4 w-4 text-[#E50914]" />
            <span>Desbloquear ecrã</span>
          </button>
        )}
      </div>
    );
  }

  const showOverlay = controlsVisible || activeSheet !== null || !isPlaying;

  return (
    <>
      {/* Persistent Loading / Buffering Spinner (never blocks Top Bar actions) */}
      {isBusy && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#08090C]/75 backdrop-blur-md">
            <Loader2 className="h-7 w-7 animate-spin text-[#E50914]" />
          </div>
          <span className="text-xs font-medium text-white/90 drop-shadow">
            {state.status === 'buffering' ? 'A carregar buffer...' : 'A preparar vídeo...'}
          </span>
        </div>
      )}

      {/* Autoplay Muted CTA */}
      {state.autoMutedByBrowser && !isBusy && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30">
          <button
            type="button"
            data-vpm-control="true"
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onUnmuteAutoplay();
              onInteract();
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#E50914] px-4 py-2 text-xs font-semibold text-white shadow-xl hover:bg-[#F6121D] active:scale-95 transition-all whitespace-nowrap"
          >
            <VolumeX className="h-4 w-4" />
            Tocar para ativar som
          </button>
        </div>
      )}

      {/* Main Controls Layer */}
      <div
        className={`pointer-events-none absolute inset-0 z-30 flex flex-col justify-between transition-opacity duration-200 ${
          showOverlay ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Top Contrast Scrim */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/85 via-black/40 to-transparent" />
        {/* Bottom Contrast Scrim */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/92 via-black/55 to-transparent" />

        {/* TOP BAR */}
        <div
          className={`relative z-10 flex items-center justify-between gap-2 px-2.5 sm:px-4 pt-[max(8px,env(safe-area-inset-top))] ${
            showOverlay ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {onBack && !compactEmbed && (
              <button
                type="button"
                data-vpm-control="true"
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onBack();
                }}
                aria-label="Voltar"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white hover:bg-white/10 active:scale-95 transition-all"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            )}

            <div className="min-w-0">
              <h2 className="truncate text-xs sm:text-sm font-semibold text-white drop-shadow">
                {title}
              </h2>
              {(subtitle || state.detectedResolution) && (
                <p className="truncate text-[11px] text-slate-300 tabular-nums">
                  {[subtitle, state.detectedResolution]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            {sourceItems.length > 0 && (
              <button
                type="button"
                data-vpm-control="true"
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSheet('sources');
                }}
                aria-label="Menu de fontes"
                className="inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-medium text-white hover:bg-white/10 active:scale-95 transition-all"
              >
                <Layers className="h-4 w-4 text-[#E50914]" />
                {!isCompactLayout && <span>Fontes</span>}
              </button>
            )}

            {languageOptions.length > 1 && (
              <button
                type="button"
                data-vpm-control="true"
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSheet('language');
                }}
                aria-label="Idioma"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-white hover:bg-white/10 active:scale-95 transition-all"
              >
                <Languages className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              data-vpm-control="true"
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onOpenSheet('subtitles');
              }}
              aria-label="Legendas"
              className={`flex h-11 w-11 items-center justify-center rounded-xl transition-all active:scale-95 ${
                state.currentSubtitleIndex >= 0
                  ? 'text-[#E50914] bg-white/10'
                  : 'text-white hover:bg-white/10'
              }`}
            >
              <Captions className="h-4 w-4" />
            </button>

            <button
              type="button"
              data-vpm-control="true"
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onToggleLock();
              }}
              aria-label="Bloquear toque no ecrã"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-white hover:bg-white/10 active:scale-95 transition-all"
            >
              <Lock className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* CENTER TOUCH TRANSPORT CONTROLS */}
        <div
          className={`relative z-10 flex items-center justify-center gap-4 sm:gap-8 px-4 ${
            showOverlay && !isBusy ? 'pointer-events-auto' : 'pointer-events-none opacity-0'
          }`}
        >
          {hasPrevEpisode && onPrevEpisode && (
            <button
              type="button"
              data-vpm-control="true"
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onPrevEpisode();
                onInteract();
              }}
              aria-label="Episódio anterior"
              className="hidden sm:flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80 active:scale-90 transition-all backdrop-blur-sm"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}

          <button
            type="button"
            data-vpm-control="true"
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSeekBy(-10);
              onInteract();
            }}
            aria-label="Retroceder 10 segundos"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80 active:scale-90 transition-all backdrop-blur-sm"
          >
            <RotateCcw className="h-5 w-5" />
          </button>

          <button
            type="button"
            data-vpm-control="true"
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onTogglePlay();
              onInteract();
            }}
            aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-[#E50914] text-white shadow-xl shadow-black/50 hover:bg-[#F6121D] active:scale-92 transition-all"
          >
            {isPlaying ? (
              <Pause className="h-7 w-7 fill-current" />
            ) : (
              <Play className="h-7 w-7 fill-current translate-x-0.5" />
            )}
          </button>

          <button
            type="button"
            data-vpm-control="true"
            onTouchStart={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onSeekBy(10);
              onInteract();
            }}
            aria-label="Avançar 10 segundos"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80 active:scale-90 transition-all backdrop-blur-sm"
          >
            <RotateCw className="h-5 w-5" />
          </button>

          {hasNextEpisode && onNextEpisode && (
            <button
              type="button"
              data-vpm-control="true"
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onNextEpisode();
                onInteract();
              }}
              aria-label="Próximo episódio"
              className="hidden sm:flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80 active:scale-90 transition-all backdrop-blur-sm"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* BOTTOM TIMELINE + ACTION BAR */}
        <div
          className={`relative z-10 px-3 sm:px-4 pb-[max(8px,env(safe-area-inset-bottom))] space-y-1 ${
            showOverlay ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          {/* Floating Scrub Timestamp Preview */}
          {scrubSeconds !== null && (
            <div className="flex justify-center">
              <span className="rounded-lg bg-[#08090C]/90 px-2.5 py-1 text-xs font-mono font-semibold tabular-nums text-white shadow-lg border border-white/10">
                {formatClock(scrubSeconds)}
              </span>
            </div>
          )}

          {/* Touch Scrubber Track (Rotated-axis-safe pointer capture + exact range thumb alignment) */}
          <div
            ref={trackRef}
            data-vpm-control="true"
            role="slider"
            aria-label="Progresso do vídeo"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(activeTime)}
            onTouchStart={(e) => e.stopPropagation()}
            onPointerDown={handleTrackPointerDown}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={finishScrub}
            onPointerCancel={finishScrub}
            className="relative flex h-9 w-full cursor-pointer items-center touch-none select-none"
          >
            <svg
              viewBox="0 0 1000 6"
              preserveAspectRatio="none"
              className="h-1.5 w-full rounded-full overflow-hidden"
            >
              <rect
                x={0}
                y={0}
                width={1000}
                height={6}
                fill="rgba(255,255,255,0.22)"
              />
              <rect
                x={0}
                y={0}
                width={Math.round(bufferedRatio * 1000)}
                height={6}
                fill="rgba(255,255,255,0.38)"
              />
              <rect
                x={0}
                y={0}
                width={Math.round(playedRatio * 1000)}
                height={6}
                fill="#E50914"
              />
            </svg>
            <input
              type="range"
              readOnly
              tabIndex={-1}
              aria-hidden="true"
              min={0}
              max={1000}
              value={Math.round(playedRatio * 1000)}
              className="pointer-events-none absolute inset-0 h-full w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#E50914] [&::-webkit-slider-thumb]:ring-2 [&::-webkit-slider-thumb]:ring-white [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[#E50914]"
            />
          </div>

          {/* Bottom Controls Row */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 sm:gap-2 min-w-0">
              <button
                type="button"
                data-vpm-control="true"
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePlay();
                  onInteract();
                }}
                aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white hover:bg-white/10 active:scale-95 transition-all"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current" />
                )}
              </button>

              {/* Volume Button (+ Compact Track on Desktop/Tablet) */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-vpm-control="true"
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleMute();
                    onInteract();
                  }}
                  aria-label={state.isMuted || state.volume === 0 ? 'Ativar som' : 'Silenciar'}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-white hover:bg-white/10 active:scale-95 transition-all"
                >
                  {state.isMuted || state.volume === 0 ? (
                    <VolumeX className="h-4 w-4 text-[#E50914]" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>

                {!device.isTouch && (
                  <div
                    ref={volumeTrackRef}
                    data-vpm-control="true"
                    onPointerDown={handleVolumeTrackClick}
                    className="hidden sm:flex h-8 w-16 cursor-pointer items-center touch-none"
                  >
                    <svg
                      viewBox="0 0 100 10"
                      preserveAspectRatio="none"
                      className="h-1.5 w-full overflow-visible"
                    >
                      <rect
                        x={0}
                        y={2}
                        width={100}
                        height={6}
                        rx={3}
                        fill="rgba(255,255,255,0.22)"
                      />
                      <rect
                        x={0}
                        y={2}
                        width={state.isMuted ? 0 : Math.round(state.volume * 100)}
                        height={6}
                        rx={3}
                        fill="#E50914"
                      />
                    </svg>
                  </div>
                )}
              </div>

              {/* Tabular Timestamp */}
              <span className="text-[11px] sm:text-xs font-mono font-medium tabular-nums text-white/90 whitespace-nowrap pl-1">
                {formatClock(activeTime)}
                <span className="text-slate-400"> / {formatClock(duration)}</span>
              </span>
            </div>

            {/* Right Action Cluster */}
            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              {episodes.length > 0 && (
                <button
                  type="button"
                  data-vpm-control="true"
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenSheet('episodes');
                  }}
                  aria-label="Lista de episódios"
                  className="inline-flex h-10 min-w-[40px] items-center justify-center gap-1 rounded-xl px-2 text-xs font-medium text-white hover:bg-white/10 active:scale-95 transition-all"
                >
                  <ListVideo className="h-4 w-4" />
                  {!isCompactLayout && <span>Ep.</span>}
                </button>
              )}

              <button
                type="button"
                data-vpm-control="true"
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSheet('quality');
                }}
                aria-label="Qualidade e velocidade"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-white hover:bg-white/10 active:scale-95 transition-all"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>

              {/* Independent Rotation / Orientation Control (Works without requiring fullscreen!) */}
              <button
                type="button"
                data-vpm-control="true"
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onCycleOrientation();
                  onInteract();
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onOpenSheet('orientation');
                }}
                aria-label="Rodar orientação do player"
                title={
                  orientationPreference === 'auto'
                    ? 'Rodar ecrã (Automático)'
                    : orientationPreference === 'horizontal'
                      ? 'Modo Horizontal ativo (tocar para voltar)'
                      : 'Modo Vertical ativo (tocar para voltar)'
                }
                className={`flex h-10 w-10 items-center justify-center rounded-xl active:scale-95 transition-all ${
                  orientationPreference !== 'auto'
                    ? 'bg-[#E50914] text-white'
                    : 'text-white hover:bg-white/10'
                }`}
              >
                <Smartphone className="h-4 w-4" />
              </button>

              <button
                type="button"
                data-vpm-control="true"
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFullscreen();
                  onInteract();
                }}
                aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-white hover:bg-white/10 active:scale-95 transition-all"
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
    </>
  );
};
