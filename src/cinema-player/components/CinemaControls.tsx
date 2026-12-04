import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Captions,
  Check,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Languages,
  Layers,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { VideoSource } from '../../types/vagaplay';
import {
  CinemaDeviceProfile,
  CinemaEngineState,
  CinemaLanguageOption,
  CinemaMenuPanel,
  CinemaQualityOption,
  CinemaSubtitleOption,
} from '../types';

function formatTime(sec: number): string {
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

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface CinemaEmbedBarProps {
  title: string;
  subtitle?: string;
  compactEmbed?: boolean;
  device: CinemaDeviceProfile;
  sourceItems: Array<{ source: VideoSource; label: string }>;
  activeSourceId: number | null;
  hasPrevEpisode: boolean;
  hasNextEpisode: boolean;
  isCinemaMode: boolean;
  isFullscreen: boolean;
  onBack?: () => void;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  onReloadSource: () => void;
  onSelectSource: (source: VideoSource) => void;
  onToggleCinemaMode: () => void;
  onToggleFullscreen: () => void;
}

export const CinemaEmbedBar: React.FC<CinemaEmbedBarProps> = ({
  title,
  subtitle,
  compactEmbed = false,
  sourceItems,
  activeSourceId,
  hasPrevEpisode,
  hasNextEpisode,
  isCinemaMode,
  isFullscreen,
  onBack,
  onPrevEpisode,
  onNextEpisode,
  onReloadSource,
  onSelectSource,
  onToggleCinemaMode,
  onToggleFullscreen,
}) => {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sourcesOpen) return;
    const closeOnOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setSourcesOpen(false);
      }
    };
    document.addEventListener('mousedown', closeOnOutside);
    document.addEventListener('touchstart', closeOnOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', closeOnOutside);
      document.removeEventListener('touchstart', closeOnOutside);
    };
  }, [sourcesOpen]);

  return (
    <div
      data-cinema-control="true"
      className="relative z-30 flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0B0D12] px-2.5 sm:px-3.5 py-2 text-white"
    >
      {/* Left: Back + Title */}
      <div className="flex items-center gap-2 min-w-0">
        {onBack && !compactEmbed && (
          <button
            type="button"
            data-cinema-control="true"
            onClick={onBack}
            aria-label="Voltar"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#141720] text-slate-200 hover:border-white/25 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-[#E50914] shrink-0" />
            <p className="truncate text-xs sm:text-sm font-semibold text-white leading-tight">
              {title}
            </p>
          </div>
          {subtitle && (
            <p className="truncate text-[10px] sm:text-[11px] text-slate-400 leading-tight mt-0.5">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Right: Episode Nav + Reload + Sources + Cinema + Fullscreen */}
      <div className="flex items-center gap-1.5 shrink-0">
        {(hasPrevEpisode || hasNextEpisode) && (
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              data-cinema-control="true"
              disabled={!hasPrevEpisode}
              onClick={onPrevEpisode}
              title="Episódio anterior"
              aria-label="Episódio anterior"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#141720] text-slate-200 hover:text-white disabled:opacity-35 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              data-cinema-control="true"
              disabled={!hasNextEpisode}
              onClick={onNextEpisode}
              title="Próximo episódio"
              aria-label="Próximo episódio"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#141720] text-slate-200 hover:text-white disabled:opacity-35 transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <button
          type="button"
          data-cinema-control="true"
          onClick={onReloadSource}
          title="Recarregar fonte"
          aria-label="Recarregar fonte"
          className="inline-flex h-8 w-8 sm:w-auto sm:px-2.5 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#141720] text-xs font-medium text-slate-200 hover:border-white/25 hover:text-white transition-colors"
        >
          <RotateCw className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Recarregar</span>
        </button>

        {sourceItems.length > 0 && (
          <div ref={menuRef} className="relative">
            <button
              type="button"
              data-cinema-control="true"
              onClick={() => setSourcesOpen((v) => !v)}
              aria-label="Menu de fontes disponíveis"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                sourcesOpen
                  ? 'border-[#E50914] bg-[#E50914]/15 text-white'
                  : 'border-white/10 bg-[#141720] text-slate-200 hover:border-white/25 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-[#E50914]" />
              <span>Fontes</span>
            </button>

            {sourcesOpen && (
              <div className="absolute right-0 top-full mt-2 z-50 w-56 rounded-xl border border-white/12 bg-[#0B0D12]/95 p-1.5 shadow-2xl backdrop-blur-xl">
                <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 border-b border-white/[0.08] mb-1">
                  Fontes Disponíveis
                </div>
                <div className="max-h-56 overflow-y-auto space-y-0.5">
                  {sourceItems.map(({ source, label }) => {
                    const selected = source.id === activeSourceId;
                    return (
                      <button
                        key={source.id}
                        type="button"
                        data-cinema-control="true"
                        onClick={() => {
                          onSelectSource(source);
                          setSourcesOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                          selected
                            ? 'bg-[#E50914]/20 text-white font-semibold'
                            : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span className="truncate">{label}</span>
                        {selected && (
                          <Check className="h-3.5 w-3.5 text-[#E50914] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          data-cinema-control="true"
          onClick={onToggleCinemaMode}
          title={isCinemaMode ? 'Sair do modo cinema' : 'Modo cinema'}
          aria-label="Modo cinema"
          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
            isCinemaMode
              ? 'border-[#E50914] bg-[#E50914]/20 text-white'
              : 'border-white/10 bg-[#141720] text-slate-200 hover:border-white/25 hover:text-white'
          }`}
        >
          <RectangleHorizontal className="h-4 w-4" />
        </button>

        <button
          type="button"
          data-cinema-control="true"
          onClick={onToggleFullscreen}
          title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
          aria-label="Tela cheia"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#141720] text-slate-200 hover:border-white/25 hover:text-white transition-colors"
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

interface CinemaControlsProps {
  title: string;
  subtitle?: string;
  compactEmbed?: boolean;
  controlsVisible: boolean;
  device: CinemaDeviceProfile;
  state: CinemaEngineState;
  sourceItems: Array<{ source: VideoSource; label: string }>;
  activeSourceId: number | null;
  languageOptions: CinemaLanguageOption[];
  activeLanguageId: string;
  subtitleOptions: CinemaSubtitleOption[];
  hasPrevEpisode: boolean;
  hasNextEpisode: boolean;
  isCinemaMode: boolean;
  isFullscreen: boolean;
  activeMenu: CinemaMenuPanel;
  onSetActiveMenu: (panel: CinemaMenuPanel) => void;
  onBack?: () => void;
  onTogglePlay: () => void;
  onSeekTo: (seconds: number) => void;
  onSeekBy: (delta: number) => void;
  onScrubStart: () => void;
  onScrubEnd: () => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onUnmuteAutoplay: () => void;
  onSetQuality: (index: number) => void;
  onSelectSource: (source: VideoSource) => void;
  onSelectLanguage: (opt: CinemaLanguageOption) => void;
  onSelectSubtitle: (index: number) => void;
  onSetPlaybackRate: (rate: number) => void;
  onReloadSource: () => void;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  onToggleCinemaMode: () => void;
  onToggleFullscreen: () => void;
  onInteract: () => void;
}

export const CinemaControls: React.FC<CinemaControlsProps> = ({
  title,
  subtitle,
  compactEmbed = false,
  controlsVisible,
  device,
  state,
  sourceItems,
  activeSourceId,
  languageOptions,
  activeLanguageId,
  subtitleOptions,
  hasPrevEpisode,
  hasNextEpisode,
  isCinemaMode,
  isFullscreen,
  activeMenu,
  onSetActiveMenu,
  onBack,
  onTogglePlay,
  onSeekTo,
  onSeekBy,
  onScrubStart,
  onScrubEnd,
  onVolumeChange,
  onToggleMute,
  onUnmuteAutoplay,
  onSetQuality,
  onSelectSource,
  onSelectLanguage,
  onSelectSubtitle,
  onSetPlaybackRate,
  onReloadSource,
  onPrevEpisode,
  onNextEpisode,
  onToggleCinemaMode,
  onToggleFullscreen,
  onInteract,
}) => {
  const progressRef = useRef<HTMLDivElement | null>(null);
  const menusContainerRef = useRef<HTMLDivElement | null>(null);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [hoverPercent, setHoverPercent] = useState<number | null>(null);

  const isPlaying = state.status === 'playing';
  const isBusy = state.status === 'loading' || state.status === 'buffering';
  const duration = state.duration > 0 ? state.duration : 0;
  const displayedTime = scrubTime !== null ? scrubTime : state.currentTime;
  const playedPct =
    duration > 0 ? Math.min(100, Math.max(0, (displayedTime / duration) * 100)) : 0;
  const bufferedPct =
    duration > 0
      ? Math.min(100, Math.max(0, (state.bufferedEnd / duration) * 100))
      : 0;

  // Distinct source qualities when HLS has no multi-level variants
  const sourceQualityAlternatives = useMemo(() => {
    if (state.qualities.length > 0) return [];
    const seen = new Map<string, VideoSource>();
    for (const item of sourceItems) {
      const q = (item.source.quality || '').trim();
      if (!q || q.toLowerCase() === 'auto') continue;
      if (!seen.has(q.toLowerCase())) {
        seen.set(q.toLowerCase(), item.source);
      }
    }
    const list = Array.from(seen.values());
    return list.length > 1 ? list : [];
  }, [sourceItems, state.qualities.length]);

  const sortedQualities = useMemo<CinemaQualityOption[]>(() => {
    return [...state.qualities].sort((a, b) => (b.height || 0) - (a.height || 0));
  }, [state.qualities]);

  const hasQualityOptions =
    sortedQualities.length > 1 || sourceQualityAlternatives.length > 1;
  const hasLanguageOptions = languageOptions.length > 1;
  const hasSubtitleOptions = subtitleOptions.length > 0;

  // Close menus on outside click/tap
  useEffect(() => {
    if (!activeMenu) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (
        menusContainerRef.current &&
        !menusContainerRef.current.contains(e.target as Node)
      ) {
        onSetActiveMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [activeMenu, onSetActiveMenu]);

  const computeTimeFromPointer = (clientX: number): { time: number; pct: number } => {
    const bar = progressRef.current;
    if (!bar || duration <= 0) return { time: 0, pct: 0 };
    const rect = bar.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return { time: pct * duration, pct: pct * 100 };
  };

  const handleProgressPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    onInteract();
    if (duration <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    onScrubStart();
    const { time, pct } = computeTimeFromPointer(e.clientX);
    setScrubTime(time);
    setHoverPercent(pct);
  };

  const handleProgressPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const { time, pct } = computeTimeFromPointer(e.clientX);
    setHoverPercent(pct);
    if (scrubTime !== null) {
      setScrubTime(time);
    }
  };

  const handleProgressPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (scrubTime !== null) {
      onSeekTo(scrubTime);
      setScrubTime(null);
    }
    onScrubEnd();
  };

  const showOverlay = controlsVisible || Boolean(activeMenu);

  const toggleMenu = (panel: CinemaMenuPanel) => {
    onInteract();
    onSetActiveMenu(activeMenu === panel ? null : panel);
  };

  const isCompact = device.viewportWidth < 640;

  return (
    <div
      ref={menusContainerRef}
      className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between"
    >
      {/* Top & Bottom subtle dark gradients (only visible when controls show) */}
      <div
        className={`pointer-events-none absolute inset-0 bg-gradient-to-b from-black/75 via-transparent to-black/85 transition-opacity duration-200 ${
          showOverlay ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* TOP BAR */}
      <div
        data-cinema-control="true"
        className={`pointer-events-auto relative z-30 flex items-center justify-between gap-2 px-2.5 sm:px-4 pt-2.5 sm:pt-3 transition-all duration-200 ${
          showOverlay
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 -translate-y-2 pointer-events-none'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {onBack && !compactEmbed && (
            <button
              type="button"
              data-cinema-control="true"
              onClick={onBack}
              aria-label="Voltar"
              className="inline-flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#0B0D12]/80 text-slate-200 hover:border-white/25 hover:text-white backdrop-blur-md transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#E50914] shrink-0" />
              <p className="truncate text-xs sm:text-sm font-semibold text-white drop-shadow">
                {title}
              </p>
              {state.detectedResolution && (
                <span className="hidden sm:inline-block rounded border border-white/15 bg-[#141720]/85 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-200">
                  {state.detectedResolution}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="truncate text-[10px] sm:text-xs text-slate-300/85">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {/* Right Top: Episode navigation + Reload + Sources */}
        <div className="flex items-center gap-1.5 shrink-0">
          {(hasPrevEpisode || hasNextEpisode) && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-cinema-control="true"
                disabled={!hasPrevEpisode}
                onClick={() => {
                  onInteract();
                  onPrevEpisode?.();
                }}
                aria-label="Episódio anterior"
                title="Episódio anterior"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#0B0D12]/80 text-slate-200 hover:text-white disabled:opacity-35 backdrop-blur-md transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                data-cinema-control="true"
                disabled={!hasNextEpisode}
                onClick={() => {
                  onInteract();
                  onNextEpisode?.();
                }}
                aria-label="Próximo episódio"
                title="Próximo episódio"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#0B0D12]/80 text-slate-200 hover:text-white disabled:opacity-35 backdrop-blur-md transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            data-cinema-control="true"
            onClick={() => {
              onInteract();
              onReloadSource();
            }}
            aria-label="Recarregar fonte"
            title="Recarregar fonte"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0D12]/80 px-2 sm:px-2.5 text-xs font-medium text-slate-200 hover:border-white/25 hover:text-white backdrop-blur-md transition-colors"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Recarregar</span>
          </button>

          {sourceItems.length > 0 && (
            <button
              type="button"
              data-cinema-control="true"
              onClick={() => toggleMenu('sources')}
              aria-label="Fontes disponíveis"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2 sm:px-2.5 text-xs font-medium backdrop-blur-md transition-colors whitespace-nowrap ${
                activeMenu === 'sources'
                  ? 'border-[#E50914] bg-[#E50914]/20 text-white'
                  : 'border-white/10 bg-[#0B0D12]/80 text-slate-200 hover:border-white/25 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-[#E50914]" />
              <span>Fontes</span>
            </button>
          )}
        </div>
      </div>

      {/* CENTER PLAY / SEEK / LOADING CLUSTER */}
      <div className="pointer-events-none relative z-20 flex flex-1 items-center justify-center">
        {isBusy && (
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-[#0B0D12]/85 px-4 py-3 backdrop-blur-md shadow-2xl">
            <Loader2 className="h-6 w-6 animate-spin text-[#E50914]" />
            <span className="text-[11px] font-medium text-slate-300">
              A carregar vídeo...
            </span>
          </div>
        )}

        {!isBusy && showOverlay && (
          <div
            data-cinema-control="true"
            className="pointer-events-auto flex items-center gap-4 sm:gap-7"
          >
            <button
              type="button"
              data-cinema-control="true"
              onClick={() => {
                onInteract();
                onSeekBy(-10);
              }}
              aria-label="Retroceder 10 segundos"
              title="Retroceder 10s"
              className="inline-flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border border-white/12 bg-[#0B0D12]/80 text-white hover:border-white/30 hover:bg-[#141720] active:scale-95 backdrop-blur-md transition-all"
            >
              <RotateCcw className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>

            <button
              type="button"
              data-cinema-control="true"
              onClick={() => {
                onInteract();
                onTogglePlay();
              }}
              aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
              className="inline-flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full border border-[#E50914]/60 bg-[#E50914] text-white shadow-[0_0_24px_rgba(229,9,20,0.45)] hover:brightness-110 active:scale-95 transition-all"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 sm:h-6 sm:w-6 fill-current" />
              ) : (
                <Play className="h-5 w-5 sm:h-6 sm:w-6 fill-current translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              data-cinema-control="true"
              onClick={() => {
                onInteract();
                onSeekBy(10);
              }}
              aria-label="Avançar 10 segundos"
              title="Avançar 10s"
              className="inline-flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full border border-white/12 bg-[#0B0D12]/80 text-white hover:border-white/30 hover:bg-[#141720] active:scale-95 backdrop-blur-md transition-all"
            >
              <RotateCw className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>
          </div>
        )}

        {/* Autoplay Muted Unmute Prompt */}
        {state.autoMutedByBrowser && (
          <button
            type="button"
            data-cinema-control="true"
            onClick={() => {
              onInteract();
              onUnmuteAutoplay();
            }}
            className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-[#0B0D12]/90 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md hover:border-[#E50914]"
          >
            <VolumeX className="h-3.5 w-3.5 text-[#E50914]" />
            Ativar som
          </button>
        )}
      </div>

      {/* FLOATING POPOVER MENUS (Single clean panel, never colliding with bar) */}
      {activeMenu && (
        <div
          data-cinema-control="true"
          className="pointer-events-auto absolute bottom-14 sm:bottom-18 right-2.5 sm:right-4 z-40 w-[min(280px,calc(100vw-20px))] rounded-xl border border-white/12 bg-[#0B0D12]/95 p-2 text-white shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] px-2 pb-1.5 mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {activeMenu === 'sources' && 'Fontes Disponíveis'}
              {activeMenu === 'quality' && 'Qualidade do Vídeo'}
              {activeMenu === 'language' && 'Idioma do Áudio'}
              {activeMenu === 'subtitles' && 'Legendas'}
              {activeMenu === 'speed' && 'Velocidade'}
              {activeMenu === 'settings' && 'Ajustes de Reprodução'}
            </span>
            <button
              type="button"
              data-cinema-control="true"
              onClick={() => onSetActiveMenu(null)}
              aria-label="Fechar menu"
              className="rounded p-0.5 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="max-h-[min(220px,48vh)] overflow-y-auto space-y-1">
            {activeMenu === 'sources' &&
              sourceItems.map(({ source, label }) => {
                const selected = source.id === activeSourceId;
                return (
                  <button
                    key={source.id}
                    type="button"
                    data-cinema-control="true"
                    onClick={() => {
                      onSelectSource(source);
                      onSetActiveMenu(null);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      selected
                        ? 'bg-[#E50914]/20 text-white font-semibold'
                        : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    {selected && (
                      <Check className="h-3.5 w-3.5 text-[#E50914] shrink-0" />
                    )}
                  </button>
                );
              })}

            {activeMenu === 'quality' && (
              <>
                <button
                  type="button"
                  data-cinema-control="true"
                  onClick={() => {
                    onSetQuality(-1);
                    onSetActiveMenu(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors ${
                    state.currentQuality === -1
                      ? 'bg-[#E50914]/20 text-white font-semibold'
                      : 'text-slate-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <span>
                    Auto{' '}
                    {state.detectedResolution
                      ? `(${state.detectedResolution})`
                      : ''}
                  </span>
                  {state.currentQuality === -1 && (
                    <Check className="h-3.5 w-3.5 text-[#E50914]" />
                  )}
                </button>
                {sortedQualities.map((q) => {
                  const selected = state.currentQuality === q.index;
                  return (
                    <button
                      key={q.index}
                      type="button"
                      data-cinema-control="true"
                      onClick={() => {
                        onSetQuality(q.index);
                        onSetActiveMenu(null);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs tabular-nums transition-colors ${
                        selected
                          ? 'bg-[#E50914]/20 text-white font-semibold'
                          : 'text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <span>{q.label}</span>
                      {selected && <Check className="h-3.5 w-3.5 text-[#E50914]" />}
                    </button>
                  );
                })}
                {sourceQualityAlternatives.map((src) => {
                  const selected = src.id === activeSourceId;
                  return (
                    <button
                      key={src.id}
                      type="button"
                      data-cinema-control="true"
                      onClick={() => {
                        onSelectSource(src);
                        onSetActiveMenu(null);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs tabular-nums transition-colors ${
                        selected
                          ? 'bg-[#E50914]/20 text-white font-semibold'
                          : 'text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <span>{src.quality}</span>
                      {selected && <Check className="h-3.5 w-3.5 text-[#E50914]" />}
                    </button>
                  );
                })}
              </>
            )}

            {activeMenu === 'language' &&
              languageOptions.map((opt) => {
                const selected = opt.id === activeLanguageId;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-cinema-control="true"
                    onClick={() => {
                      onSelectLanguage(opt);
                      onSetActiveMenu(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors ${
                      selected
                        ? 'bg-[#E50914]/20 text-white font-semibold'
                        : 'text-slate-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {selected && <Check className="h-3.5 w-3.5 text-[#E50914]" />}
                  </button>
                );
              })}

            {activeMenu === 'subtitles' && (
              <>
                <button
                  type="button"
                  data-cinema-control="true"
                  onClick={() => {
                    onSelectSubtitle(-1);
                    onSetActiveMenu(null);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors ${
                    state.currentSubtitleIndex === -1
                      ? 'bg-[#E50914]/20 text-white font-semibold'
                      : 'text-slate-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <span>Desativadas</span>
                  {state.currentSubtitleIndex === -1 && (
                    <Check className="h-3.5 w-3.5 text-[#E50914]" />
                  )}
                </button>
                {subtitleOptions.map((sub) => {
                  const selected = state.currentSubtitleIndex === sub.index;
                  return (
                    <button
                      key={`${sub.kind}-${sub.index}`}
                      type="button"
                      data-cinema-control="true"
                      onClick={() => {
                        onSelectSubtitle(sub.index);
                        onSetActiveMenu(null);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors ${
                        selected
                          ? 'bg-[#E50914]/20 text-white font-semibold'
                          : 'text-slate-300 hover:bg-white/[0.06]'
                      }`}
                    >
                      <span className="truncate">{sub.label}</span>
                      {selected && <Check className="h-3.5 w-3.5 text-[#E50914]" />}
                    </button>
                  );
                })}
              </>
            )}

            {activeMenu === 'speed' &&
              SPEED_OPTIONS.map((rate) => {
                const selected = Math.abs(state.playbackRate - rate) < 0.01;
                return (
                  <button
                    key={rate}
                    type="button"
                    data-cinema-control="true"
                    onClick={() => {
                      onSetPlaybackRate(rate);
                      onSetActiveMenu(null);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs tabular-nums transition-colors ${
                      selected
                        ? 'bg-[#E50914]/20 text-white font-semibold'
                        : 'text-slate-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    <span>{rate === 1 ? 'Normal (1x)' : `${rate}x`}</span>
                    {selected && <Check className="h-3.5 w-3.5 text-[#E50914]" />}
                  </button>
                );
              })}

            {activeMenu === 'settings' && (
              <div className="space-y-1">
                <button
                  type="button"
                  data-cinema-control="true"
                  onClick={() => onSetActiveMenu('speed')}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-slate-200 hover:bg-white/[0.06]"
                >
                  <span className="flex items-center gap-2">
                    <Gauge className="h-3.5 w-3.5 text-[#E50914]" />
                    Velocidade
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    {state.playbackRate}x
                  </span>
                </button>

                {hasQualityOptions && (
                  <button
                    type="button"
                    data-cinema-control="true"
                    onClick={() => onSetActiveMenu('quality')}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-slate-200 hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-2">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[#E50914]" />
                      Qualidade
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      {state.currentQuality === -1
                        ? `Auto${state.detectedResolution ? ` · ${state.detectedResolution}` : ''}`
                        : state.detectedResolution || 'Manual'}
                    </span>
                  </button>
                )}

                {hasLanguageOptions && (
                  <button
                    type="button"
                    data-cinema-control="true"
                    onClick={() => onSetActiveMenu('language')}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-slate-200 hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-2">
                      <Languages className="h-3.5 w-3.5 text-[#E50914]" />
                      Idioma
                    </span>
                    <span className="text-slate-400 truncate max-w-[110px]">
                      {languageOptions.find((l) => l.id === activeLanguageId)
                        ?.label || 'Selecionar'}
                    </span>
                  </button>
                )}

                {hasSubtitleOptions && (
                  <button
                    type="button"
                    data-cinema-control="true"
                    onClick={() => onSetActiveMenu('subtitles')}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-slate-200 hover:bg-white/[0.06]"
                  >
                    <span className="flex items-center gap-2">
                      <Captions className="h-3.5 w-3.5 text-[#E50914]" />
                      Legendas
                    </span>
                    <span className="text-slate-400 truncate max-w-[110px]">
                      {state.currentSubtitleIndex === -1
                        ? 'Desativadas'
                        : subtitleOptions.find(
                            (s) => s.index === state.currentSubtitleIndex
                          )?.label || 'Ativa'}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* BOTTOM BAR */}
      <div
        data-cinema-control="true"
        className={`pointer-events-auto relative z-30 px-2.5 sm:px-4 pb-2.5 sm:pb-3 pt-1 space-y-2 transition-all duration-200 ${
          showOverlay
            ? 'opacity-100 translate-y-0'
            : 'opacity-0 translate-y-2 pointer-events-none'
        }`}
      >
        {/* Interactive Progress Bar */}
        <div
          ref={progressRef}
          data-cinema-control="true"
          role="slider"
          aria-label="Progresso do vídeo"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(displayedTime)}
          onPointerDown={handleProgressPointerDown}
          onPointerMove={handleProgressPointerMove}
          onPointerUp={handleProgressPointerUp}
          onPointerCancel={() => {
            setScrubTime(null);
            onScrubEnd();
          }}
          onPointerLeave={() => {
            if (scrubTime === null) setHoverPercent(null);
          }}
          className="group relative flex h-5 cursor-pointer items-center touch-none select-none"
        >
          {hoverPercent !== null && duration > 0 && (
            <div
              style={{ left: `${Math.min(94, Math.max(6, hoverPercent))}%` }}
              className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md border border-white/15 bg-[#0B0D12]/95 px-1.5 py-0.5 text-[10px] font-mono font-semibold tabular-nums text-white shadow-lg"
            >
              {formatTime((hoverPercent / 100) * duration)}
            </div>
          )}

          <div className="relative h-1 w-full rounded-full bg-white/20 transition-all group-hover:h-1.5 overflow-hidden">
            <div
              style={{ width: `${bufferedPct}%` }}
              className="absolute inset-y-0 left-0 bg-white/30"
            />
            <div
              style={{ width: `${playedPct}%` }}
              className="absolute inset-y-0 left-0 bg-[#E50914]"
            />
          </div>

          <div
            style={{ left: `${playedPct}%` }}
            className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#E50914] ring-2 ring-white/90 shadow-md transition-transform group-hover:scale-110"
          />
        </div>

        {/* Bottom Action Row */}
        <div className="flex items-center justify-between gap-2">
          {/* Left: Play/Pause + Volume + Time */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              data-cinema-control="true"
              onClick={() => {
                onInteract();
                onTogglePlay();
              }}
              aria-label={isPlaying ? 'Pausar' : 'Reproduzir'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#141720]/90 border border-white/10 text-white hover:border-[#E50914]/70 transition-colors shrink-0"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current translate-x-[1px]" />
              )}
            </button>

            <button
              type="button"
              data-cinema-control="true"
              onClick={() => {
                onInteract();
                onSeekBy(-10);
              }}
              aria-label="Retroceder 10 segundos"
              className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white transition-colors shrink-0"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              data-cinema-control="true"
              onClick={() => {
                onInteract();
                onSeekBy(10);
              }}
              aria-label="Avançar 10 segundos"
              className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white transition-colors shrink-0"
            >
              <RotateCw className="h-4 w-4" />
            </button>

            {/* Volume Toggle + Desktop Slider */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-cinema-control="true"
                onClick={() => {
                  onInteract();
                  onToggleMute();
                }}
                aria-label={state.isMuted ? 'Ativar som' : 'Silenciar'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10 hover:text-white transition-colors"
              >
                {state.isMuted || state.volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-[#E50914]" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={state.isMuted ? 0 : state.volume}
                onChange={(e) => {
                  onInteract();
                  onVolumeChange(Number(e.target.value));
                }}
                aria-label="Volume"
                data-cinema-control="true"
                className="hidden md:block w-16 lg:w-20 h-1 accent-[#E50914] cursor-pointer"
              />
            </div>

            {/* Timestamp */}
            <div className="text-[11px] sm:text-xs font-mono tabular-nums text-slate-200 whitespace-nowrap truncate pl-0.5">
              <span>{formatTime(displayedTime)}</span>
              <span className="text-slate-500 mx-1">/</span>
              <span className="text-slate-400">{formatTime(duration)}</span>
            </div>
          </div>

          {/* Right: Real Functional Menus + Cinema + Fullscreen */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {isCompact ? (
              <button
                type="button"
                data-cinema-control="true"
                onClick={() => toggleMenu('settings')}
                aria-label="Ajustes de reprodução"
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                  activeMenu && activeMenu !== 'sources'
                    ? 'border-[#E50914] bg-[#E50914]/20 text-white'
                    : 'border-white/10 bg-[#141720]/90 text-slate-200 hover:text-white'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            ) : (
              <>
                {hasSubtitleOptions && (
                  <button
                    type="button"
                    data-cinema-control="true"
                    onClick={() => toggleMenu('subtitles')}
                    aria-label="Legendas"
                    title="Legendas"
                    className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${
                      activeMenu === 'subtitles' ||
                      state.currentSubtitleIndex !== -1
                        ? 'border-[#E50914] bg-[#E50914]/20 text-white'
                        : 'border-white/10 bg-[#141720]/90 text-slate-200 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <Captions className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">Legendas</span>
                  </button>
                )}

                {hasLanguageOptions && (
                  <button
                    type="button"
                    data-cinema-control="true"
                    onClick={() => toggleMenu('language')}
                    aria-label="Idioma"
                    title="Idioma"
                    className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${
                      activeMenu === 'language'
                        ? 'border-[#E50914] bg-[#E50914]/20 text-white'
                        : 'border-white/10 bg-[#141720]/90 text-slate-200 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <Languages className="h-3.5 w-3.5" />
                    <span className="hidden lg:inline">Idioma</span>
                  </button>
                )}

                {hasQualityOptions && (
                  <button
                    type="button"
                    data-cinema-control="true"
                    onClick={() => toggleMenu('quality')}
                    aria-label="Qualidade"
                    title="Qualidade"
                    className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium tabular-nums transition-colors ${
                      activeMenu === 'quality'
                        ? 'border-[#E50914] bg-[#E50914]/20 text-white'
                        : 'border-white/10 bg-[#141720]/90 text-slate-200 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>
                      {state.currentQuality === -1
                        ? 'Auto'
                        : state.detectedResolution || 'HD'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  data-cinema-control="true"
                  onClick={() => toggleMenu('speed')}
                  aria-label="Velocidade de reprodução"
                  title="Velocidade"
                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-xs font-medium tabular-nums transition-colors ${
                    activeMenu === 'speed' || state.playbackRate !== 1
                      ? 'border-[#E50914] bg-[#E50914]/20 text-white'
                      : 'border-white/10 bg-[#141720]/90 text-slate-200 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <Gauge className="h-3.5 w-3.5" />
                  <span>{state.playbackRate}x</span>
                </button>
              </>
            )}

            <button
              type="button"
              data-cinema-control="true"
              onClick={() => {
                onInteract();
                onToggleCinemaMode();
              }}
              aria-label="Modo cinema"
              title={isCinemaMode ? 'Sair do modo cinema' : 'Modo cinema'}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                isCinemaMode
                  ? 'border-[#E50914] bg-[#E50914]/20 text-white'
                  : 'border-white/10 bg-[#141720]/90 text-slate-200 hover:border-white/25 hover:text-white'
              }`}
            >
              <RectangleHorizontal className="h-4 w-4" />
            </button>

            <button
              type="button"
              data-cinema-control="true"
              onClick={() => {
                onInteract();
                void onToggleFullscreen();
              }}
              aria-label="Tela cheia"
              title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#141720]/90 text-slate-200 hover:border-white/25 hover:text-white transition-colors"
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
