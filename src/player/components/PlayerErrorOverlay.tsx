import React from 'react';
import {
  AlertCircle,
  ExternalLink,
  Layers,
  RefreshCw,
  Send,
} from 'lucide-react';
import { VideoSource } from '../../types/vagaplay';
import { getSourceDisplayLabel } from '../sourceResolution';

interface PlayerErrorOverlayProps {
  message: string;
  hasMultipleSources: boolean;
  canTryEmbedFallback: boolean;
  onRetry: () => void;
  onNextSource: () => void;
  onTryEmbedFallback: () => void;
  onRequestContent?: () => void;
  activeSource?: VideoSource | null;
}

function sanitizeUserErrorMessage(msg?: string): string {
  if (!msg) {
    return 'O servidor de vídeo está temporariamente indisponível. A tentar fonte alternativa...';
  }
  const lower = msg.toLowerCase();
  // Strip any raw IP or DNS probe failures (e.g. "Não foi possível encontrar o endereço IP do servidor de...")
  if (
    lower.includes('endereço ip') ||
    lower.includes('endereco ip') ||
    lower.includes('dns') ||
    lower.includes('nxdomain') ||
    lower.includes('err_name') ||
    lower.includes('failed to fetch') ||
    lower.includes('network error') ||
    lower.includes('enotfound') ||
    lower.includes('getaddrinfo') ||
    lower.includes('servidor de')
  ) {
    return 'O servidor de vídeo está temporariamente indisponível. A tentar fonte alternativa...';
  }
  // Remove any explicit domain names or URLs
  let sanitized = msg.replace(/https?:\/\/[^\s/$.?#].[^\s]*/gi, 'servidor');
  sanitized = sanitized.replace(
    /\b[a-zA-Z0-9-]+\.(com|net|org|lat|site|tv|to|ru|io|me|stream|cc|xyz|app|live)\b/gi,
    'servidor de vídeo'
  );
  return sanitized;
}

export const PlayerErrorOverlay: React.FC<PlayerErrorOverlayProps> = ({
  message,
  hasMultipleSources,
  canTryEmbedFallback,
  onRetry,
  onNextSource,
  onTryEmbedFallback,
  onRequestContent,
  activeSource,
}) => {
  const cleanMessage = sanitizeUserErrorMessage(message);

  return (
    <div
      data-vp-control="true"
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/88 backdrop-blur-sm p-4 sm:p-6"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111520] p-5 sm:p-6 text-center shadow-2xl space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-400">
          <AlertCircle className="h-6 w-6" />
        </div>

        <div className="space-y-1.5">
          <h3 className="text-sm sm:text-base font-semibold text-white">
            Servidor de vídeo temporariamente indisponível
          </h3>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            {cleanMessage}
          </p>
          {activeSource && (
            <p className="text-[11px] text-slate-400">
              Fonte: {getSourceDisplayLabel(activeSource)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            data-vp-control="true"
            onClick={onRetry}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-blue-500 active:scale-95 transition-all touch-manipulation"
          >
            <RefreshCw className="h-4 w-4" />
            Tentar novamente
          </button>

          {hasMultipleSources && (
            <button
              type="button"
              data-vp-control="true"
              onClick={onNextSource}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-white/10 active:scale-95 transition-all touch-manipulation"
            >
              <Layers className="h-4 w-4 text-blue-400" />
              Próxima fonte
            </button>
          )}

          {canTryEmbedFallback && (
            <button
              type="button"
              data-vp-control="true"
              onClick={onTryEmbedFallback}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:bg-white/10 active:scale-95 transition-all touch-manipulation"
            >
              <ExternalLink className="h-4 w-4 text-amber-400" />
              Modo Embed
            </button>
          )}

          {onRequestContent && (
            <button
              type="button"
              data-vp-control="true"
              onClick={onRequestContent}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:bg-white/10 active:scale-95 transition-all touch-manipulation"
            >
              <Send className="h-4 w-4 text-emerald-400" />
              Solicitar vídeo
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
