import React from 'react';
import {
  AlertTriangle,
  ExternalLink,
  RotateCw,
  Send,
  SkipForward,
} from 'lucide-react';
import { VideoSource } from '../types/vagaplay';
import { PlayerErrorInfo } from './types';

interface PlayerErrorViewProps {
  error: PlayerErrorInfo;
  hasMultipleSources: boolean;
  canTryEmbedFallback: boolean;
  activeSource: VideoSource | null;
  onRetry: () => void;
  onNextSource: () => void;
  onTryEmbedFallback: () => void;
  onRequestContent?: () => void;
}

export const PlayerErrorView: React.FC<PlayerErrorViewProps> = ({
  error,
  hasMultipleSources,
  canTryEmbedFallback,
  activeSource,
  onRetry,
  onNextSource,
  onTryEmbedFallback,
  onRequestContent,
}) => {
  return (
    <div
      data-vpm-control="true"
      onTouchStart={(e) => e.stopPropagation()}
      className="absolute inset-0 z-40 flex items-center justify-center bg-[#08090C]/95 p-4 sm:p-6 backdrop-blur-md overflow-y-auto"
    >
      <div className="w-full max-w-md space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E50914]/40 bg-[#E50914]/15 text-[#E50914]">
          <AlertTriangle className="h-6 w-6" />
        </div>

        <div className="space-y-1.5">
          <h3 className="font-display text-base sm:text-lg font-bold text-white">
            Não foi possível reproduzir
          </h3>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {error.message}
          </p>
          {activeSource && (
            <p className="text-[11px] text-slate-500 tabular-nums">
              {activeSource.quality}
              {activeSource.language ? ` · ${activeSource.language}` : ''}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            data-vpm-control="true"
            onClick={onRetry}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#E50914] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#F6121D] active:scale-95 transition-all touch-manipulation whitespace-nowrap shrink-0"
          >
            <RotateCw className="h-4 w-4" />
            Tentar novamente
          </button>

          {hasMultipleSources && (
            <button
              type="button"
              data-vpm-control="true"
              onClick={onNextSource}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#141720] px-4 py-2.5 text-xs sm:text-sm font-medium text-white hover:bg-white/10 active:scale-95 transition-all touch-manipulation whitespace-nowrap shrink-0"
            >
              <SkipForward className="h-4 w-4" />
              Próxima fonte
            </button>
          )}

          {canTryEmbedFallback && (
            <button
              type="button"
              data-vpm-control="true"
              onClick={onTryEmbedFallback}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#141720] px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-200 hover:bg-white/10 active:scale-95 transition-all touch-manipulation whitespace-nowrap shrink-0"
            >
              <ExternalLink className="h-4 w-4" />
              Player alternativo
            </button>
          )}

          {onRequestContent && (
            <button
              type="button"
              data-vpm-control="true"
              onClick={onRequestContent}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#141720] px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-200 hover:bg-white/10 active:scale-95 transition-all touch-manipulation whitespace-nowrap shrink-0"
            >
              <Send className="h-4 w-4" />
              Reportar erro
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
