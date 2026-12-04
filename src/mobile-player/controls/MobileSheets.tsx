import React from 'react';
import {
  Captions,
  Check,
  Gauge,
  Languages,
  Layers,
  ListVideo,
  Monitor,
  RotateCw,
  Smartphone,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { Episode, VideoSource } from '../../types/vagaplay';
import {
  ActiveMobileSheet,
  MobileAudioOption,
  MobileQualityOption,
  MobileSubtitleOption,
  OrientationPreference,
} from '../types';

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

interface MobileSheetsProps {
  activeSheet: ActiveMobileSheet;
  onClose: () => void;
  onSwitchSheet: (sheet: Exclude<ActiveMobileSheet, null>) => void;
  sourceItems: Array<{ source: VideoSource; label: string }>;
  activeSourceId: number | null;
  onSelectSource: (source: VideoSource) => void;
  onReloadSource: () => void;
  languageOptions: MobileAudioOption[];
  activeLanguageId: string;
  onSelectLanguage: (option: MobileAudioOption) => void;
  subtitleOptions: MobileSubtitleOption[];
  activeSubtitleIndex: number;
  onSelectSubtitle: (idx: number) => void;
  qualities: MobileQualityOption[];
  currentQuality: number;
  detectedResolution: string;
  onSelectQuality: (levelIdx: number) => void;
  playbackRate: number;
  onSetPlaybackRate: (rate: number) => void;
  orientationPreference: OrientationPreference;
  onSelectOrientation: (mode: OrientationPreference) => void;
  episodes: Episode[];
  currentEpisodeId: number | null;
  onSelectEpisode?: (episodeId: number) => void;
}

export const MobileSheets: React.FC<MobileSheetsProps> = ({
  activeSheet,
  onClose,
  onSwitchSheet,
  sourceItems,
  activeSourceId,
  onSelectSource,
  onReloadSource,
  languageOptions,
  activeLanguageId,
  onSelectLanguage,
  subtitleOptions,
  activeSubtitleIndex,
  onSelectSubtitle,
  qualities,
  currentQuality,
  detectedResolution,
  onSelectQuality,
  playbackRate,
  onSetPlaybackRate,
  orientationPreference,
  onSelectOrientation,
  episodes,
  currentEpisodeId,
  onSelectEpisode,
}) => {
  if (!activeSheet) return null;

  const sortedQualities = [...qualities].sort(
    (a, b) => (b.height || 0) - (a.height || 0)
  );

  const sheetTitleMap: Record<Exclude<ActiveMobileSheet, null>, string> = {
    sources: 'Fontes de Vídeo',
    language: 'Idioma de Áudio',
    subtitles: 'Legendas',
    quality: 'Qualidade & Velocidade',
    speed: 'Velocidade de Reprodução',
    orientation: 'Orientação do Player',
    episodes: 'Episódios',
  };

  return (
    <div
      data-vpm-control="true"
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="absolute inset-0 z-40 flex items-end sm:items-center justify-center sm:justify-end bg-black/60 backdrop-blur-[2px] p-0 sm:p-3 transition-opacity duration-150"
    >
      <div
        data-vpm-control="true"
        className="w-full sm:w-80 max-h-[82%] flex flex-col rounded-t-2xl sm:rounded-2xl border border-white/12 bg-[#0E1016]/96 text-white shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-3.5 py-2.5 shrink-0">
          <h3 className="text-xs sm:text-sm font-semibold text-white truncate">
            {sheetTitleMap[activeSheet]}
          </h3>
          <button
            type="button"
            data-vpm-control="true"
            onClick={onClose}
            aria-label="Fechar menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white active:scale-95 transition-all"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Compact Quick-Switch Tabs inside Drawer for 1-tap Mobile Navigation */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.06] px-2.5 py-1.5 shrink-0">
          {sourceItems.length > 0 && (
            <button
              type="button"
              data-vpm-control="true"
              onClick={() => onSwitchSheet('sources')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeSheet === 'sources'
                  ? 'bg-[#E50914] text-white'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Fontes
            </button>
          )}
          <button
            type="button"
            data-vpm-control="true"
            onClick={() => onSwitchSheet('quality')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeSheet === 'quality' || activeSheet === 'speed'
                ? 'bg-[#E50914] text-white'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Qualidade
          </button>
          {languageOptions.length > 0 && (
            <button
              type="button"
              data-vpm-control="true"
              onClick={() => onSwitchSheet('language')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeSheet === 'language'
                  ? 'bg-[#E50914] text-white'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Languages className="h-3.5 w-3.5" />
              Idioma
            </button>
          )}
          <button
            type="button"
            data-vpm-control="true"
            onClick={() => onSwitchSheet('subtitles')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeSheet === 'subtitles'
                ? 'bg-[#E50914] text-white'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Captions className="h-3.5 w-3.5" />
            Legendas
          </button>
          <button
            type="button"
            data-vpm-control="true"
            onClick={() => onSwitchSheet('orientation')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
              activeSheet === 'orientation'
                ? 'bg-[#E50914] text-white'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Ecrã
          </button>
          {episodes.length > 0 && onSelectEpisode && (
            <button
              type="button"
              data-vpm-control="true"
              onClick={() => onSwitchSheet('episodes')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                activeSheet === 'episodes'
                  ? 'bg-[#E50914] text-white'
                  : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <ListVideo className="h-3.5 w-3.5" />
              Episódios
            </button>
          )}
        </div>

        {/* Scrollable Sheet Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-2.5 space-y-1.5 pb-[max(12px,env(safe-area-inset-bottom))]">
          {activeSheet === 'sources' && (
            <>
              {sourceItems.map(({ source, label }) => {
                const selected = source.id === activeSourceId;
                return (
                  <button
                    key={source.id}
                    type="button"
                    data-vpm-control="true"
                    onClick={() => {
                      onSelectSource(source);
                      onClose();
                    }}
                    className={`flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                      selected
                        ? 'bg-[#E50914]/20 text-white font-semibold'
                        : 'bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    {selected && (
                      <Check className="h-4 w-4 text-[#E50914] shrink-0" />
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                data-vpm-control="true"
                onClick={() => {
                  onReloadSource();
                  onClose();
                }}
                className="mt-2 flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Recarregar fonte atual
              </button>
            </>
          )}

          {activeSheet === 'language' && (
            <>
              {languageOptions.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  Apenas um idioma disponível para esta fonte.
                </p>
              ) : (
                languageOptions.map((opt) => {
                  const selected = opt.id === activeLanguageId;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-vpm-control="true"
                      onClick={() => {
                        onSelectLanguage(opt);
                        onClose();
                      }}
                      className={`flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                        selected
                          ? 'bg-[#E50914]/20 text-white font-semibold'
                          : 'bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {selected && (
                        <Check className="h-4 w-4 text-[#E50914] shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </>
          )}

          {activeSheet === 'subtitles' && (
            <>
              <button
                type="button"
                data-vpm-control="true"
                onClick={() => {
                  onSelectSubtitle(-1);
                  onClose();
                }}
                className={`flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                  activeSubtitleIndex < 0
                    ? 'bg-[#E50914]/20 text-white font-semibold'
                    : 'bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]'
                }`}
              >
                <span>Desativadas</span>
                {activeSubtitleIndex < 0 && (
                  <Check className="h-4 w-4 text-[#E50914] shrink-0" />
                )}
              </button>

              {subtitleOptions.length === 0 ? (
                <p className="py-3 text-center text-xs text-slate-400">
                  Sem legendas disponíveis nesta fonte.
                </p>
              ) : (
                subtitleOptions.map((sub) => {
                  const selected = sub.index === activeSubtitleIndex;
                  return (
                    <button
                      key={`${sub.kind}-${sub.index}`}
                      type="button"
                      data-vpm-control="true"
                      onClick={() => {
                        onSelectSubtitle(sub.index);
                        onClose();
                      }}
                      className={`flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                        selected
                          ? 'bg-[#E50914]/20 text-white font-semibold'
                          : 'bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]'
                      }`}
                    >
                      <span className="truncate">{sub.label}</span>
                      {selected && (
                        <Check className="h-4 w-4 text-[#E50914] shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </>
          )}

          {(activeSheet === 'quality' || activeSheet === 'speed') && (
            <div className="space-y-4">
              {/* Quality Section */}
              <div className="space-y-1.5">
                <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Qualidade de Vídeo
                </p>
                {sortedQualities.length > 0 ? (
                  <>
                    <button
                      type="button"
                      data-vpm-control="true"
                      onClick={() => {
                        onSelectQuality(-1);
                        onClose();
                      }}
                      className={`flex w-full min-h-[42px] items-center justify-between rounded-xl px-3 py-2 text-xs transition-colors ${
                        currentQuality === -1
                          ? 'bg-[#E50914]/20 text-white font-semibold'
                          : 'bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]'
                      }`}
                    >
                      <span>
                        Automático{' '}
                        {detectedResolution ? `(${detectedResolution})` : ''}
                      </span>
                      {currentQuality === -1 && (
                        <Check className="h-4 w-4 text-[#E50914]" />
                      )}
                    </button>
                    {sortedQualities.map((q) => {
                      const selected = q.index === currentQuality;
                      return (
                        <button
                          key={q.index}
                          type="button"
                          data-vpm-control="true"
                          onClick={() => {
                            onSelectQuality(q.index);
                            onClose();
                          }}
                          className={`flex w-full min-h-[42px] items-center justify-between rounded-xl px-3 py-2 text-xs tabular-nums transition-colors ${
                            selected
                              ? 'bg-[#E50914]/20 text-white font-semibold'
                              : 'bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]'
                          }`}
                        >
                          <span>{q.label}</span>
                          {selected && (
                            <Check className="h-4 w-4 text-[#E50914]" />
                          )}
                        </button>
                      );
                    })}
                  </>
                ) : (
                  <p className="px-2 py-2 text-xs text-slate-400">
                    Qualidade atual: {detectedResolution || 'Padrão'}
                  </p>
                )}
              </div>

              {/* Speed Section */}
              <div className="space-y-1.5 border-t border-white/[0.08] pt-3">
                <p className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <Gauge className="h-3.5 w-3.5" />
                  Velocidade
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {SPEED_OPTIONS.map((rate) => {
                    const selected = playbackRate === rate;
                    return (
                      <button
                        key={rate}
                        type="button"
                        data-vpm-control="true"
                        onClick={() => {
                          onSetPlaybackRate(rate);
                          onClose();
                        }}
                        className={`min-h-[42px] rounded-xl text-xs font-semibold tabular-nums transition-colors ${
                          selected
                            ? 'bg-[#E50914] text-white'
                            : 'bg-white/[0.05] text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        {rate === 1 ? 'Normal' : `${rate}x`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeSheet === 'orientation' && (
            <div className="space-y-1.5">
              {(
                [
                  {
                    id: 'auto' as const,
                    label: 'Automático (Segue o dispositivo)',
                    icon: RotateCw,
                  },
                  {
                    id: 'horizontal' as const,
                    label: 'Modo Horizontal',
                    icon: Monitor,
                  },
                  {
                    id: 'vertical' as const,
                    label: 'Modo Vertical',
                    icon: Smartphone,
                  },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const selected = orientationPreference === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-vpm-control="true"
                    onClick={() => {
                      onSelectOrientation(opt.id);
                      onClose();
                    }}
                    className={`flex w-full min-h-[46px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                      selected
                        ? 'bg-[#E50914]/20 text-white font-semibold'
                        : 'bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-slate-300 shrink-0" />
                      <span>{opt.label}</span>
                    </span>
                    {selected && (
                      <Check className="h-4 w-4 text-[#E50914] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {activeSheet === 'episodes' && onSelectEpisode && (
            <div className="space-y-1">
              {episodes.map((ep) => {
                const selected = ep.id === currentEpisodeId;
                return (
                  <button
                    key={ep.id}
                    type="button"
                    data-vpm-control="true"
                    onClick={() => {
                      onSelectEpisode(ep.id);
                      onClose();
                    }}
                    className={`flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                      selected
                        ? 'bg-[#E50914]/20 text-white font-semibold'
                        : 'bg-white/[0.03] text-slate-200 hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="truncate tabular-nums">
                      T{ep.seasonNumber}·E{String(ep.episodeNumber).padStart(2, '0')} —{' '}
                      {ep.title || `Episódio ${ep.episodeNumber}`}
                    </span>
                    {selected && (
                      <Check className="h-4 w-4 text-[#E50914] shrink-0" />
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
