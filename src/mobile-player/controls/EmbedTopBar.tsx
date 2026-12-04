import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Maximize,
  Minimize,
  RotateCw,
  Smartphone,
} from 'lucide-react';
import { VideoSource } from '../../types/vagaplay';
import { OrientationPreference } from '../types';

interface EmbedTopBarProps {
  title: string;
  subtitle?: string;
  compactEmbed: boolean;
  sourceItems: Array<{ source: VideoSource; label: string }>;
  activeSourceId: number | null;
  hasPrevEpisode: boolean;
  hasNextEpisode: boolean;
  orientationPreference: OrientationPreference;
  isFullscreen: boolean;
  onBack?: () => void;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  onReloadSource: () => void;
  onSelectSource: (source: VideoSource) => void;
  onCycleOrientation: () => void;
  onToggleFullscreen: () => void;
}

export const EmbedTopBar: React.FC<EmbedTopBarProps> = ({
  title,
  subtitle,
  compactEmbed,
  sourceItems,
  activeSourceId,
  hasPrevEpisode,
  hasNextEpisode,
  orientationPreference,
  isFullscreen,
  onBack,
  onPrevEpisode,
  onNextEpisode,
  onReloadSource,
  onSelectSource,
  onCycleOrientation,
  onToggleFullscreen,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [menuOpen]);

  return (
    <div
      data-vpm-control="true"
      className="relative z-30 flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#08090C] px-2.5 sm:px-3.5 py-2 text-white shrink-0"
    >
      <div className="flex items-center gap-2 min-w-0">
        {onBack && !compactEmbed && (
          <button
            type="button"
            data-vpm-control="true"
            onClick={onBack}
            aria-label="Voltar"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-white hover:bg-white/15 active:scale-95 transition-all"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
        <div className="min-w-0">
          <p className="truncate text-xs sm:text-sm font-semibold text-white">
            {title}
          </p>
          {subtitle && (
            <p className="truncate text-[11px] text-slate-400">{subtitle}</p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {(hasPrevEpisode || hasNextEpisode) && (
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              data-vpm-control="true"
              disabled={!hasPrevEpisode}
              onClick={onPrevEpisode}
              aria-label="Episódio anterior"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-white disabled:opacity-30 active:scale-95 transition-all"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              data-vpm-control="true"
              disabled={!hasNextEpisode}
              onClick={onNextEpisode}
              aria-label="Próximo episódio"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-white disabled:opacity-30 active:scale-95 transition-all"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <button
          type="button"
          data-vpm-control="true"
          onClick={onReloadSource}
          aria-label="Recarregar fonte"
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-slate-200 hover:bg-white/15 active:scale-95 transition-all"
        >
          <RotateCw className="h-4 w-4" />
        </button>

        {sourceItems.length > 0 && (
          <div ref={menuRef} className="relative">
            <button
              type="button"
              data-vpm-control="true"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Fontes"
              className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-all ${
                menuOpen
                  ? 'bg-[#E50914] text-white'
                  : 'bg-white/[0.06] text-slate-200 hover:bg-white/15'
              }`}
            >
              <Layers className="h-4 w-4 text-[#E50914]" />
              <span className="hidden sm:inline">Fontes</span>
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-full mt-2 z-50 w-56 max-h-60 overflow-y-auto rounded-xl border border-white/12 bg-[#0E1016]/96 p-1.5 shadow-2xl backdrop-blur-xl">
                {sourceItems.map(({ source, label }) => {
                  const selected = source.id === activeSourceId;
                  return (
                    <button
                      key={source.id}
                      type="button"
                      data-vpm-control="true"
                      onClick={() => {
                        onSelectSource(source);
                        setMenuOpen(false);
                      }}
                      className={`flex w-full min-h-[40px] items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs ${
                        selected
                          ? 'bg-[#E50914]/20 text-white font-semibold'
                          : 'text-slate-300 hover:bg-white/10'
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
            )}
          </div>
        )}

        <button
          type="button"
          data-vpm-control="true"
          onClick={onCycleOrientation}
          aria-label="Rodar orientação"
          title="Alternar orientação"
          className={`flex h-10 w-10 items-center justify-center rounded-xl transition-all active:scale-95 ${
            orientationPreference !== 'auto'
              ? 'bg-[#E50914] text-white'
              : 'bg-white/[0.06] text-slate-200 hover:bg-white/15'
          }`}
        >
          <Smartphone className="h-4 w-4" />
        </button>

        <button
          type="button"
          data-vpm-control="true"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-white hover:bg-white/15 active:scale-95 transition-all"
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
