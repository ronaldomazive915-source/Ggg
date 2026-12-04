import React from 'react';
import { Check, ListVideo, X } from 'lucide-react';
import { Episode } from '../../types/vagaplay';
import { ActiveSheet } from '../types';

interface PlayerSheetsProps {
  activeSheet: ActiveSheet;
  onClose: () => void;
  seasonNumbers: number[];
  selectedSeasonTab: number;
  onSelectSeasonTab: (seasonNum: number) => void;
  episodesInSelectedSeason: Episode[];
  currentEpisodeId?: number | null;
  onSelectEpisode: (episodeId: number) => void;
}

export const PlayerSheets: React.FC<PlayerSheetsProps> = ({
  activeSheet,
  onClose,
  seasonNumbers,
  selectedSeasonTab,
  onSelectSeasonTab,
  episodesInSelectedSeason,
  currentEpisodeId,
  onSelectEpisode,
}) => {
  if (activeSheet !== 'episodes') return null;

  return (
    <div
      data-vp-control="true"
      className="absolute inset-0 z-40 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-2 sm:p-4 animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-vp-control="true"
        className="w-full max-w-lg max-h-[85%] flex flex-col rounded-2xl border border-white/15 bg-[#0e121d]/95 text-white shadow-2xl overflow-hidden backdrop-blur-xl"
        style={{
          boxShadow: '0 20px 50px rgba(0,0,0,0.8), 0 0 30px var(--vp-accent-bg, rgba(59,130,246,0.15))',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 bg-white/[0.02]">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--vp-accent-bg,rgba(59,130,246,0.15))] text-[var(--vp-accent,#3b82f6)]">
              <ListVideo className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">Temporadas e Episódios</h3>
              <p className="text-[11px] text-slate-400">Selecione para reproduzir</p>
            </div>
          </div>
          <button
            type="button"
            data-vp-control="true"
            onClick={onClose}
            aria-label="Fechar painel"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white touch-manipulation transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {seasonNumbers.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pb-2 border-b border-white/10">
              {seasonNumbers.map((num) => {
                const isSelected = selectedSeasonTab === num;
                return (
                  <button
                    key={num}
                    type="button"
                    data-vp-control="true"
                    onClick={() => onSelectSeasonTab(num)}
                    className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-all touch-manipulation ${
                      isSelected
                        ? 'bg-[var(--vp-accent,#3b82f6)] text-white shadow-md shadow-[var(--vp-accent-glow,rgba(59,130,246,0.4))]'
                        : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    Temporada {num}
                  </button>
                );
              })}
            </div>
          )}

          {episodesInSelectedSeason.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              Nenhum episódio disponível nesta temporada.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[50vh] overflow-y-auto pr-1">
              {episodesInSelectedSeason.map((ep) => {
                const isActive = ep.id === currentEpisodeId;
                return (
                  <button
                    key={ep.id}
                    type="button"
                    data-vp-control="true"
                    onClick={() => {
                      onSelectEpisode(ep.id);
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-all touch-manipulation min-h-[46px] group ${
                      isActive
                        ? 'bg-[var(--vp-accent-bg,rgba(59,130,246,0.15))] border border-[var(--vp-accent-border,rgba(59,130,246,0.4))] text-white shadow-sm'
                        : 'border border-white/5 bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-mono font-semibold transition-colors ${
                          isActive
                            ? 'bg-[var(--vp-accent,#3b82f6)] text-white shadow-sm shadow-[var(--vp-accent-glow,rgba(59,130,246,0.4))]'
                            : 'bg-white/10 text-slate-300 group-hover:bg-white/20 group-hover:text-white'
                        }`}
                      >
                        {ep.episodeNumber}
                      </span>
                      <div className="min-w-0">
                        <span className="truncate block text-xs sm:text-sm font-medium">
                          {ep.title || `Episódio ${ep.episodeNumber}`}
                        </span>
                        {ep.synopsis && (
                          <span className="text-[11px] text-slate-400 line-clamp-1">
                            {ep.synopsis}
                          </span>
                        )}
                      </div>
                    </div>
                    {isActive && (
                      <Check className="h-4 w-4 shrink-0 text-[var(--vp-accent,#3b82f6)] drop-shadow" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
