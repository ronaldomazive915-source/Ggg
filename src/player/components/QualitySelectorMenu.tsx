import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { MediaPlaybackState } from '../types';
import { VideoSource } from '../../types/vagaplay';

interface QualitySelectorMenuProps {
  mediaState: MediaPlaybackState;
  sources: VideoSource[];
  activeSourceId: number | null;
  onSelectQuality: (levelIndex: number) => void;
  onSelectSource: (source: VideoSource) => void;
  accentHex?: string;
  buttonClassName?: string;
  dropdownDirection?: 'up' | 'down';
}

export const QualitySelectorMenu: React.FC<QualitySelectorMenuProps> = ({
  mediaState,
  sources,
  activeSourceId,
  onSelectQuality,
  onSelectSource,
  buttonClassName,
  dropdownDirection = 'down',
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('touchstart', onDocClick, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('touchstart', onDocClick);
    };
  }, [open]);

  const sortedHlsLevels = useMemo(() => {
    return [...mediaState.qualities].sort(
      (a, b) => (b.height || 0) - (a.height || 0)
    );
  }, [mediaState.qualities]);

  const distinctSourceQualities = useMemo(() => {
    const seen = new Map<string, VideoSource>();
    for (const s of sources) {
      const qLabel = (s.quality || '').trim();
      if (!qLabel || qLabel.toLowerCase() === 'auto') continue;
      if (!seen.has(qLabel.toLowerCase())) {
        seen.set(qLabel.toLowerCase(), s);
      }
    }
    return Array.from(seen.values());
  }, [sources]);

  const isHlsMultiLevel = sortedHlsLevels.length > 0;
  const isSourceMultiQuality =
    !isHlsMultiLevel && distinctSourceQualities.length > 1;
  const isAuto = mediaState.currentQuality === -1;

  const currentManualSource = useMemo(() => {
    if (!activeSourceId) return null;
    return sources.find((s) => s.id === activeSourceId) || null;
  }, [activeSourceId, sources]);

  const activeButtonLabel = useMemo(() => {
    if (isHlsMultiLevel) {
      if (isAuto) {
        return mediaState.detectedResolution &&
          !mediaState.detectedResolution.startsWith('Auto')
          ? `Auto · ${mediaState.detectedResolution}`
          : 'Auto';
      }
      const match = sortedHlsLevels.find(
        (l) => l.index === mediaState.currentQuality
      );
      return match?.label || mediaState.detectedResolution || 'Manual';
    }
    if (isSourceMultiQuality && !isAuto && currentManualSource?.quality) {
      return currentManualSource.quality;
    }
    return mediaState.detectedResolution &&
      !mediaState.detectedResolution.startsWith('Auto')
      ? `Auto · ${mediaState.detectedResolution}`
      : 'Auto';
  }, [
    currentManualSource?.quality,
    isAuto,
    isHlsMultiLevel,
    isSourceMultiQuality,
    mediaState.currentQuality,
    mediaState.detectedResolution,
    sortedHlsLevels,
  ]);

  const accentBadgeClass = 'text-red-300 bg-[#FF0000]/20';

  const defaultBtnClass =
    'inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-white/15 bg-black/55 text-xs font-medium text-white hover:bg-black/75 backdrop-blur-md transition-colors whitespace-nowrap shrink-0';

  return (
    <div ref={wrapRef} data-vp-control="true" className="relative">
      <button
        type="button"
        data-vp-control="true"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Qualidade do vídeo"
        className={buttonClassName || defaultBtnClass}
      >
        <SlidersHorizontal className="h-3.5 w-3.5 opacity-85 shrink-0" />
        <span className="tabular-nums">{activeButtonLabel}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 opacity-75 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          data-vp-control="true"
          className={`absolute right-0 z-50 w-48 rounded-xl border border-white/15 bg-[#0D1017]/95 p-1.5 shadow-2xl backdrop-blur-xl ${
            dropdownDirection === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400 border-b border-white/10 mb-1">
            Qualidade do vídeo
          </div>

          <button
            type="button"
            data-vp-control="true"
            onClick={() => {
              onSelectQuality(-1);
              if (isSourceMultiQuality && sources[0]) {
                onSelectSource(sources[0]);
              }
              setOpen(false);
            }}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors ${
              isAuto
                ? `${accentBadgeClass} font-semibold`
                : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            <span>
              Auto{' '}
              {mediaState.detectedResolution &&
              !mediaState.detectedResolution.startsWith('Auto')
                ? `(${mediaState.detectedResolution})`
                : '(Adaptativo)'}
            </span>
            {isAuto && <Check className="h-3.5 w-3.5 shrink-0" />}
          </button>

          {isHlsMultiLevel &&
            sortedHlsLevels.map((lvl) => {
              const selected = !isAuto && mediaState.currentQuality === lvl.index;
              return (
                <button
                  key={lvl.index}
                  type="button"
                  data-vp-control="true"
                  onClick={() => {
                    onSelectQuality(lvl.index);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs tabular-nums transition-colors ${
                    selected
                      ? `${accentBadgeClass} font-semibold`
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <span>{lvl.label}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}

          {isSourceMultiQuality &&
            distinctSourceQualities.map((src) => {
              const selected = !isAuto && activeSourceId === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  data-vp-control="true"
                  onClick={() => {
                    onSelectQuality(src.id);
                    onSelectSource(src);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs tabular-nums transition-colors ${
                    selected
                      ? `${accentBadgeClass} font-semibold`
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <span>{src.quality}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}

          {!isHlsMultiLevel &&
            !isSourceMultiQuality &&
            mediaState.detectedResolution &&
            !mediaState.detectedResolution.startsWith('Auto') && (
              <button
                type="button"
                data-vp-control="true"
                onClick={() => {
                  onSelectQuality(0);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs tabular-nums transition-colors ${
                  !isAuto
                    ? `${accentBadgeClass} font-semibold`
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <span>{mediaState.detectedResolution} (Manual)</span>
                {!isAuto && <Check className="h-3.5 w-3.5 shrink-0" />}
              </button>
            )}
        </div>
      )}
    </div>
  );
};
