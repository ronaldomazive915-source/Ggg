import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  Check,
  Code2,
  Download,
  Loader2,
  Play,
  Send,
} from 'lucide-react';
import { Episode, MediaItem, PlayerSkinId, Season, VideoSource } from '../types/vagaplay';
import { RequestPrefill } from '../components/RequestModal';
import { VagaPlay } from '../player/VagaPlay';
import { VagaPlayerCinemaHybrid } from '../cinema-player/VagaPlayerCinemaHybrid';
import { VagaPlayerMobileTouch } from '../mobile-player/VagaPlayerMobileTouch';

interface WatchPageProps {
  mediaIdOrSlug: string | number;
  initialEpisodeId?: number | null;
  initialSourceId?: number | null;
  onBack: () => void;
  onOpenEmbedDocs: () => void;
  onOpenRequest?: (prefill: RequestPrefill) => void;
}

export const WatchPage: React.FC<WatchPageProps> = ({
  mediaIdOrSlug,
  initialEpisodeId = null,
  initialSourceId = null,
  onBack,
  onOpenEmbedDocs,
  onOpenRequest,
}) => {
  const [item, setItem] = useState<MediaItem | null>(null);
  const [seasonsList, setSeasonsList] = useState<Season[]>([]);
  const [episodesList, setEpisodesList] = useState<Episode[]>([]);
  const [sourcesList, setSourcesList] = useState<VideoSource[]>([]);
  const [globalDownloadsEnabled, setGlobalDownloadsEnabled] = useState(false);
  const [activePlayerSkin, setActivePlayerSkin] = useState<PlayerSkinId>('vagaplay');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number>(1);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<number | null>(null);
  const [selectedSourceId, setSelectedSourceId] = useState<number | null>(null);
  const [downloadLoading, setDownloadLoading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const [cinemaMode, setCinemaMode] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetch(`/api/catalog/${encodeURIComponent(String(mediaIdOrSlug))}`, {
      cache: 'no-store',
    })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'Conteúdo indisponível.');
        return data;
      })
      .then((data) => {
        if (!active) return;
        setItem(data.item);
        const rawSeasons: Season[] = data.seasons || [];
        const rawEpisodes: Episode[] = data.episodes || [];
        const rawSources: VideoSource[] = data.sources || [];

        // Deduplicate seasons by seasonNumber
        const seasonMap = new Map<number, Season>();
        for (const s of rawSeasons) {
          if (!seasonMap.has(s.seasonNumber)) {
            seasonMap.set(s.seasonNumber, s);
          }
        }

        // Deduplicate episodes by (seasonNumber, episodeNumber) and preserve source links
        const epKeyMap = new Map<string, Episode>();
        const epIdRedirect = new Map<number, number>();
        for (const ep of rawEpisodes) {
          const key = `${ep.seasonNumber}:${ep.episodeNumber}`;
          const existing = epKeyMap.get(key);
          if (!existing) {
            epKeyMap.set(key, ep);
            epIdRedirect.set(ep.id, ep.id);
          } else {
            const existingHasSource = rawSources.some((src) => src.episodeId === existing.id);
            const currentHasSource = rawSources.some((src) => src.episodeId === ep.id);
            if (!existingHasSource && currentHasSource) {
              epKeyMap.set(key, ep);
              epIdRedirect.set(existing.id, ep.id);
              epIdRedirect.set(ep.id, ep.id);
            } else {
              epIdRedirect.set(ep.id, existing.id);
            }
          }
          if (!seasonMap.has(ep.seasonNumber)) {
            seasonMap.set(ep.seasonNumber, {
              id: ep.seasonId,
              mediaItemId: data.item.id,
              seasonNumber: ep.seasonNumber,
              title: `Temporada ${ep.seasonNumber}`,
              synopsis: null,
              posterUrl: null,
              downloadEnabled: true,
            });
          }
        }

        const sList = Array.from(seasonMap.values()).sort(
          (a, b) => a.seasonNumber - b.seasonNumber
        );
        const eList = Array.from(epKeyMap.values()).sort((a, b) =>
          a.seasonNumber !== b.seasonNumber
            ? a.seasonNumber - b.seasonNumber
            : a.episodeNumber - b.episodeNumber
        );
        const srcList = rawSources.map((src) => ({
          ...src,
          episodeId: src.episodeId
            ? epIdRedirect.get(src.episodeId) || src.episodeId
            : null,
        }));

        setSeasonsList(sList);
        setEpisodesList(eList);
        setSourcesList(srcList);
        setGlobalDownloadsEnabled(Boolean(data.globalDownloadsEnabled));
        setActivePlayerSkin(
          data.activePlayerSkin === 'cinema-hybrid'
            ? 'cinema-hybrid'
            : data.activePlayerSkin === 'mobile-touch'
              ? 'mobile-touch'
              : 'vagaplay'
        );

        if (initialEpisodeId && eList.some((e) => e.id === initialEpisodeId)) {
          const targetEp = eList.find((e) => e.id === initialEpisodeId)!;
          setSelectedSeasonNum(targetEp.seasonNumber);
          setSelectedEpisodeId(targetEp.id);
        } else if (eList.length > 0) {
          const firstWithSource = eList.find((ep) =>
            srcList.some((s) => s.episodeId === ep.id)
          );
          const defaultEp = firstWithSource || eList[0];
          setSelectedSeasonNum(defaultEp.seasonNumber);
          setSelectedEpisodeId(defaultEp.id);
        } else {
          if (sList.length > 0) {
            setSelectedSeasonNum(sList[0].seasonNumber);
          }
          setSelectedEpisodeId(null);
        }
        if (initialSourceId && srcList.some((s) => s.id === initialSourceId)) {
          setSelectedSourceId(initialSourceId);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Erro ao carregar.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [mediaIdOrSlug, initialEpisodeId, initialSourceId]);

  const orderedEpisodes = useMemo(() => {
    const unique = new Map<string, Episode>();
    for (const ep of episodesList) {
      const key = `${ep.seasonNumber}:${ep.episodeNumber}`;
      if (!unique.has(key)) unique.set(key, ep);
    }
    return Array.from(unique.values()).sort((a, b) => {
      if (a.seasonNumber !== b.seasonNumber) return a.seasonNumber - b.seasonNumber;
      return a.episodeNumber - b.episodeNumber;
    });
  }, [episodesList]);

  const seasonEpisodes = useMemo(() => {
    return orderedEpisodes.filter((ep) => ep.seasonNumber === selectedSeasonNum);
  }, [orderedEpisodes, selectedSeasonNum]);

  const activeEpisode = useMemo(() => {
    if (!selectedEpisodeId) return null;
    return orderedEpisodes.find((e) => e.id === selectedEpisodeId) || null;
  }, [orderedEpisodes, selectedEpisodeId]);

  const activeEpisodeIdx = useMemo(() => {
    if (!activeEpisode) return -1;
    return orderedEpisodes.findIndex((e) => e.id === activeEpisode.id);
  }, [orderedEpisodes, activeEpisode]);

  const handleSelectEpisodeById = (epId: number) => {
    const ep = orderedEpisodes.find((e) => e.id === epId);
    if (!ep) return;
    setSelectedSeasonNum(ep.seasonNumber);
    setSelectedEpisodeId(ep.id);
  };

  const hasPrevEpisode = activeEpisodeIdx > 0;
  const hasNextEpisode =
    activeEpisodeIdx >= 0 && activeEpisodeIdx < orderedEpisodes.length - 1;

  const handlePrevEpisode = () => {
    if (!hasPrevEpisode) return;
    handleSelectEpisodeById(orderedEpisodes[activeEpisodeIdx - 1].id);
  };

  const handleNextEpisode = () => {
    if (!hasNextEpisode) return;
    handleSelectEpisodeById(orderedEpisodes[activeEpisodeIdx + 1].id);
  };

  const activeSeason = useMemo(() => {
    return seasonsList.find((s) => s.seasonNumber === selectedSeasonNum) || null;
  }, [seasonsList, selectedSeasonNum]);

  const isDynamicSeriesSource = (s: VideoSource) => {
    const u = (s.url || '').trim();
    if (!u) return false;
    if (u.includes('{episode}') || u.includes('{ep}')) return true;
    // Season/series container URL without a specific trailing /{epNum}
    if (/\/detail\/drama\//i.test(u) && !/\/\d+\/?$/.test(u)) return true;
    return false;
  };

  const availableSources = useMemo(() => {
    if (!item) return [];
    if (item.mediaType === 'movie') {
      return sourcesList;
    }
    if (!activeEpisode) {
      return sourcesList;
    }
    const epSources = sourcesList.filter((s) => s.episodeId === activeEpisode.id);
    if (epSources.length > 0) {
      return epSources;
    }
    const seasonSources = sourcesList.filter(
      (s) =>
        s.episodeId === null &&
        s.seasonId === activeEpisode.seasonId &&
        isDynamicSeriesSource(s)
    );
    if (seasonSources.length > 0) {
      return seasonSources;
    }
    const globalDynamicSources = sourcesList.filter(
      (s) => s.episodeId === null && s.seasonId === null && isDynamicSeriesSource(s)
    );
    if (globalDynamicSources.length > 0) {
      return globalDynamicSources;
    }
    return [];
  }, [item, sourcesList, activeEpisode]);

  useEffect(() => {
    if (availableSources.length > 0) {
      if (!availableSources.some((s) => s.id === selectedSourceId)) {
        setSelectedSourceId(availableSources[0].id);
      }
    } else {
      setSelectedSourceId(null);
    }
  }, [availableSources, selectedSourceId]);

  const activeSource = useMemo(() => {
    return (
      availableSources.find((s) => s.id === selectedSourceId) ||
      availableSources[0] ||
      null
    );
  }, [availableSources, selectedSourceId]);

  // Keep episodeId and sourceId reflected in URL without reloading page
  useEffect(() => {
    if (!item || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (selectedEpisodeId) {
      url.searchParams.set('episodeId', String(selectedEpisodeId));
    } else {
      url.searchParams.delete('episodeId');
    }
    if (selectedSourceId) {
      url.searchParams.set('sourceId', String(selectedSourceId));
    } else {
      url.searchParams.delete('sourceId');
    }
    window.history.replaceState(null, '', url.pathname + url.search);
  }, [item, selectedEpisodeId, selectedSourceId]);

  // Strict Download Visibility Rule (Section 10)
  const canDownload = useMemo(() => {
    if (!globalDownloadsEnabled || !item || !item.downloadEnabled) return false;
    if (activeSeason && !activeSeason.downloadEnabled) return false;
    if (activeEpisode && !activeEpisode.downloadEnabled) return false;
    return availableSources.some(
      (s) =>
        s.isActive &&
        s.downloadable &&
        s.format !== 'm3u8' &&
        s.format !== 'mpd' &&
        s.format !== 'embed'
    );
  }, [globalDownloadsEnabled, item, activeSeason, activeEpisode, availableSources]);

  const downloadableSource = useMemo(() => {
    if (
      activeSource &&
      activeSource.downloadable &&
      activeSource.format !== 'm3u8' &&
      activeSource.format !== 'mpd' &&
      activeSource.format !== 'embed'
    ) {
      return activeSource;
    }
    return availableSources.find(
      (s) =>
        s.isActive &&
        s.downloadable &&
        s.format !== 'm3u8' &&
        s.format !== 'mpd' &&
        s.format !== 'embed'
    );
  }, [activeSource, availableSources]);

  const handleRequestDownload = async () => {
    if (!item || !downloadableSource) return;
    setDownloadLoading(true);
    setDownloadError(null);
    try {
      const resp = await fetch('/api/downloads/request-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaItemId: item.id,
          episodeId: activeEpisode?.id || null,
          sourceId: downloadableSource.id,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setDownloadError(data.error || 'Download indisponível.');
      } else {
        const a = document.createElement('a');
        a.href = data.downloadUrl;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } catch {
      setDownloadError('Erro ao preparar download seguro.');
    } finally {
      setDownloadLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#111520] p-6 sm:p-10 text-center max-w-lg mx-auto my-8 sm:my-12">
        <p className="text-base font-medium text-white">
          {error || 'Conteúdo não encontrado.'}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/10 bg-[#090B10] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-white/5"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao catálogo
          </button>
          {onOpenRequest && (
            <button
              type="button"
              onClick={() =>
                onOpenRequest({
                  title: String(mediaIdOrSlug).replace(/-/g, ' '),
                })
              }
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
            >
              <Send className="h-4 w-4" />
              Solicitar este conteúdo
            </button>
          )}
        </div>
      </div>
    );
  }

  const embedId = item.tmdbId || item.imdbId;
  const embedPath =
    embedId && item.mediaType !== 'movie' && activeEpisode
      ? `/embed/${embedId}/${activeEpisode.seasonNumber}/${activeEpisode.episodeNumber}`
      : embedId
        ? `/embed/${embedId}`
        : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-4 sm:space-y-6 pb-12 sm:pb-16 min-w-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/10 bg-[#111520] px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-300 hover:text-white hover:border-white/20 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar ao catálogo
        </button>

        {embedPath && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const isLocal =
                  !window.location.origin ||
                  window.location.origin.includes('localhost') ||
                  window.location.origin.includes('127.0.0.1');
                const origin = isLocal
                  ? 'https://vagaplay.stream'
                  : window.location.origin;
                const fullUrl = `${origin}${embedPath}`;
                const snippet = `<iframe src="${fullUrl}" width="100%" height="100%" allowfullscreen allow="autoplay; encrypted-media; picture-in-picture" frameborder="0"></iframe>`;
                navigator.clipboard?.writeText(snippet);
                setCopiedEmbed(true);
                setTimeout(() => setCopiedEmbed(false), 2000);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#111520] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors"
            >
              {copiedEmbed ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Iframe copiado
                </>
              ) : (
                <>
                  <Code2 className="h-3.5 w-3.5 text-blue-400" />
                  Copiar iframe
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenEmbedDocs}
              className="inline-flex min-h-[40px] items-center px-2 text-xs text-slate-400 hover:text-blue-400 transition-colors"
            >
              Documentação API
            </button>
          </div>
        )}
      </div>

      {/* Main Player (VagaPlay, VagaPlayer Cinema Hybrid, or VagaPlayer Mobile Touch) */}
      <div
        className={
          activePlayerSkin === 'cinema-hybrid' && cinemaMode
            ? '-mx-3 sm:-mx-6 lg:-mx-8 bg-[#050608] border-y border-white/[0.08] px-2 sm:px-6 lg:px-10 py-3 sm:py-5 transition-all duration-300'
            : ''
        }
      >
        <div
          className={
            activePlayerSkin === 'cinema-hybrid' && cinemaMode
              ? 'mx-auto max-w-[1440px]'
              : ''
          }
        >
          {activePlayerSkin === 'cinema-hybrid' ? (
            <VagaPlayerCinemaHybrid
              title={item.title}
              autoplay={true}
              cinemaMode={cinemaMode}
              onToggleCinemaMode={() => setCinemaMode((prev) => !prev)}
              subtitle={
                activeEpisode
                  ? `Episódio ${activeEpisode.episodeNumber} · Temporada ${activeEpisode.seasonNumber}${
                      activeEpisode.title ? ` — ${activeEpisode.title}` : ''
                    }`
                  : item.originalTitle || undefined
              }
              posterUrl={
                activeEpisode?.thumbnailUrl || item.backdropUrl || item.posterUrl
              }
              sources={availableSources}
              selectedSourceId={selectedSourceId}
              onSelectSource={(src) => setSelectedSourceId(src.id)}
              onBack={onBack}
              episodes={orderedEpisodes}
              seasons={seasonsList}
              currentEpisodeId={activeEpisode?.id || null}
              onPrevEpisode={handlePrevEpisode}
              onNextEpisode={handleNextEpisode}
              hasPrevEpisode={hasPrevEpisode}
              hasNextEpisode={hasNextEpisode}
              episodeContext={
                activeEpisode
                  ? {
                      seasonNumber: activeEpisode.seasonNumber,
                      episodeNumber: activeEpisode.episodeNumber,
                    }
                  : null
              }
              onRequestContent={
                onOpenRequest
                  ? () =>
                      onOpenRequest({
                        title: item.title,
                        mediaType: item.mediaType,
                        releaseYear: item.releaseYear,
                        tmdbId: item.tmdbId,
                        imdbId: item.imdbId,
                        seasonNumber: activeEpisode?.seasonNumber || null,
                        episodeNumber: activeEpisode?.episodeNumber || null,
                      })
                  : undefined
              }
            />
          ) : activePlayerSkin === 'mobile-touch' ? (
            <VagaPlayerMobileTouch
              title={item.title}
              autoplay={true}
              subtitle={
                activeEpisode
                  ? `Episódio ${activeEpisode.episodeNumber} · Temporada ${activeEpisode.seasonNumber}${
                      activeEpisode.title ? ` — ${activeEpisode.title}` : ''
                    }`
                  : item.originalTitle || undefined
              }
              synopsis={activeEpisode?.synopsis || item.synopsis || undefined}
              posterUrl={
                activeEpisode?.thumbnailUrl || item.backdropUrl || item.posterUrl
              }
              sources={availableSources}
              selectedSourceId={selectedSourceId}
              onSelectSource={(src) => setSelectedSourceId(src.id)}
              onBack={onBack}
              episodes={orderedEpisodes}
              seasons={seasonsList}
              currentEpisodeId={activeEpisode?.id || null}
              onSelectEpisode={handleSelectEpisodeById}
              onPrevEpisode={handlePrevEpisode}
              onNextEpisode={handleNextEpisode}
              hasPrevEpisode={hasPrevEpisode}
              hasNextEpisode={hasNextEpisode}
              episodeContext={
                activeEpisode
                  ? {
                      seasonNumber: activeEpisode.seasonNumber,
                      episodeNumber: activeEpisode.episodeNumber,
                    }
                  : null
              }
              onRequestContent={
                onOpenRequest
                  ? () =>
                      onOpenRequest({
                        title: item.title,
                        mediaType: item.mediaType,
                        releaseYear: item.releaseYear,
                        tmdbId: item.tmdbId,
                        imdbId: item.imdbId,
                        seasonNumber: activeEpisode?.seasonNumber || null,
                        episodeNumber: activeEpisode?.episodeNumber || null,
                      })
                  : undefined
              }
            />
          ) : (
            <VagaPlay
              title={item.title}
              autoplay={true}
              subtitle={
                activeEpisode
                  ? `Episódio ${activeEpisode.episodeNumber} · Temporada ${activeEpisode.seasonNumber}${
                      activeEpisode.title ? ` — ${activeEpisode.title}` : ''
                    }`
                  : item.originalTitle || undefined
              }
              synopsis={activeEpisode?.synopsis || item.synopsis || undefined}
              posterUrl={
                activeEpisode?.thumbnailUrl || item.backdropUrl || item.posterUrl
              }
              sources={availableSources}
              selectedSourceId={selectedSourceId}
              onSelectSource={(src) => setSelectedSourceId(src.id)}
              onBack={onBack}
              episodes={orderedEpisodes}
              seasons={seasonsList}
              currentEpisodeId={activeEpisode?.id || null}
              onSelectEpisode={handleSelectEpisodeById}
              onPrevEpisode={handlePrevEpisode}
              onNextEpisode={handleNextEpisode}
              hasPrevEpisode={hasPrevEpisode}
              hasNextEpisode={hasNextEpisode}
              episodeContext={
                activeEpisode
                  ? {
                      seasonNumber: activeEpisode.seasonNumber,
                      episodeNumber: activeEpisode.episodeNumber,
                    }
                  : null
              }
              onRequestContent={
                onOpenRequest
                  ? () =>
                      onOpenRequest({
                        title: item.title,
                        mediaType: item.mediaType,
                        releaseYear: item.releaseYear,
                        tmdbId: item.tmdbId,
                        imdbId: item.imdbId,
                        seasonNumber: activeEpisode?.seasonNumber || null,
                        episodeNumber: activeEpisode?.episodeNumber || null,
                      })
                  : undefined
              }
            />
          )}
        </div>
      </div>

      {/* Content Details + Season & Episode Navigation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 pt-1">
        <div className="lg:col-span-5 min-w-0 space-y-3 sm:space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white break-words">
              {item.title}
            </h1>
            {canDownload && downloadableSource && (
              <button
                type="button"
                disabled={downloadLoading}
                onClick={handleRequestDownload}
                className="inline-flex min-h-[36px] items-center gap-2 rounded-xl border border-blue-500/40 bg-blue-500/15 px-3.5 py-1.5 text-xs font-semibold text-blue-300 hover:bg-blue-500/25 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {downloadLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Transferir ({downloadableSource.quality})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
            <span className="rounded-md bg-blue-600/30 border border-blue-500/40 px-2 py-0.5 text-[11px] font-semibold text-blue-300 uppercase">
              {item.mediaType === 'movie'
                ? 'Filme'
                : item.mediaType === 'anime'
                  ? 'Anime'
                  : 'Série'}
            </span>
            {item.releaseYear && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-slate-300">{item.releaseYear}</span>
              </>
            )}
            {item.language && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-slate-300">{item.language}</span>
              </>
            )}
          </div>

          {(() => {
            const isCleanText = (val?: string | null) => {
              const t = (val || '').trim();
              if (!t) return false;
              return !(
                /adicionado via (lote|motor)/i.test(t) ||
                /leitor inteligente vagaplay/i.test(t) ||
                /sinopse temporariamente indisponível/i.test(t)
              );
            };
            const mainSynopsis = isCleanText(item.synopsis)
              ? (item.synopsis || '').trim()
              : isCleanText(activeEpisode?.synopsis)
                ? (activeEpisode?.synopsis || '').trim()
                : '';
            return (
              <div className="space-y-1.5 pt-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Sinopse
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {mainSynopsis || 'Sinopse indisponível para este título.'}
                </p>
              </div>
            );
          })()}

          {item.genres && item.genres.length > 0 && (
            <p className="text-xs text-slate-400">
              Géneros: {item.genres.join(' · ')}
            </p>
          )}
        </div>

        {item.mediaType !== 'movie' && (
          <div className="lg:col-span-7 min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-white">
                Temporadas e Episódios
              </h2>

              {seasonsList.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {seasonsList.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSelectedSeasonNum(s.seasonNumber);
                        const firstInSeason = orderedEpisodes.find(
                          (e) => e.seasonNumber === s.seasonNumber
                        );
                        if (firstInSeason) setSelectedEpisodeId(firstInSeason.id);
                      }}
                      className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        selectedSeasonNum === s.seasonNumber
                          ? 'bg-blue-600 text-white font-semibold'
                          : 'border border-white/10 bg-[#111520] text-slate-300 hover:text-white'
                      }`}
                    >
                      T{s.seasonNumber}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {seasonEpisodes.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#111520] p-6 text-sm text-slate-400">
                Nenhum episódio ativo nesta temporada.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-2xl border border-white/[0.08] bg-[#111520] overflow-hidden">
                {seasonEpisodes.map((ep) => {
                  const isCurrent = ep.id === activeEpisode?.id;
                  const epSourceCount = sourcesList.filter(
                    (s) =>
                      s.episodeId === ep.id ||
                      (s.episodeId === null &&
                        (s.seasonId === ep.seasonId || s.seasonId === null) &&
                        isDynamicSeriesSource(s))
                  ).length;
                  const epCover =
                    ep.thumbnailUrl ||
                    activeSeason?.posterUrl ||
                    item.backdropUrl ||
                    item.posterUrl;
                  const cleanSynopsis =
                    ep.synopsis &&
                    !/adicionado via (lote|motor)|leitor inteligente vagaplay/i.test(
                      ep.synopsis
                    )
                      ? ep.synopsis
                      : '';
                  return (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={() => setSelectedEpisodeId(ep.id)}
                      className={`group flex w-full items-center justify-between gap-3 sm:gap-4 px-3.5 sm:px-4 py-3 text-left transition-colors ${
                        isCurrent ? 'bg-blue-600/15' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                        <div className="relative h-14 w-24 sm:h-16 sm:w-28 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-[#090B10]">
                          {epCover ? (
                            <img
                              src={epCover}
                              alt={ep.title || `Episódio ${ep.episodeNumber}`}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-white/5 text-xs font-mono text-slate-400">
                              E{String(ep.episodeNumber).padStart(2, '0')}
                            </div>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25" />
                          <span
                            className={`absolute bottom-1 left-1 rounded px-1.5 py-0.5 text-[10px] font-mono font-bold tabular-nums ${
                              isCurrent
                                ? 'bg-blue-600 text-white'
                                : 'bg-black/80 text-slate-100'
                            }`}
                          >
                            E{String(ep.episodeNumber).padStart(2, '0')}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <p
                            className={`text-sm font-semibold truncate ${
                              isCurrent ? 'text-blue-300' : 'text-white'
                            }`}
                          >
                            {ep.title &&
                            !/^(?:epis[oó]dio|ep\.?)\s*\d+$/i.test(ep.title.trim())
                              ? `${ep.episodeNumber}. ${ep.title}`
                              : `Episódio ${ep.episodeNumber}`}
                          </p>
                          <p className="text-xs text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                            {cleanSynopsis ||
                              (epSourceCount > 0
                                ? `Temporada ${ep.seasonNumber} · Episódio ${ep.episodeNumber}`
                                : `Temporada ${ep.seasonNumber} · Em breve`)}
                          </p>
                        </div>
                      </div>
                      <Play
                        className={`h-4 w-4 shrink-0 ${
                          isCurrent ? 'text-blue-400 fill-current' : 'text-slate-500'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
};
