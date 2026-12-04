import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Film,
  Globe,
  Layers,
  Loader2,
  Play,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Tv,
} from 'lucide-react';
import { Episode, MediaItem, PlayerSkinId, Season, VideoSource } from '../types/vagaplay';
import { VagaPlay } from '../player/VagaPlay';
import { VagaPlayerCinemaHybrid } from '../cinema-player/VagaPlayerCinemaHybrid';
import { VagaPlayerMobileTouch } from '../mobile-player/VagaPlayerMobileTouch';

interface CatalogSample {
  id: number;
  tmdbId: number | null;
  imdbId: string | null;
  slug: string;
  title: string;
  mediaType: 'movie' | 'series' | 'anime';
  defaultSeason: number | null;
  defaultEpisode: number | null;
  testId: string;
}

interface EmbedDocsPageProps {
  onWatchMedia?: (slug: string) => void;
}

export const EmbedDocsPage: React.FC<EmbedDocsPageProps> = ({ onWatchMedia }) => {
  const [configuredDomain, setConfiguredDomain] = useState('');
  const [activeDomain, setActiveDomain] = useState('');
  const [siteDefaultSkin, setSiteDefaultSkin] = useState<PlayerSkinId>('vagaplay');
  const [selectedPlayerSkin, setSelectedPlayerSkin] = useState<PlayerSkinId>('vagaplay');
  const [testerMode, setTesterMode] = useState<'site-player' | 'iframe-embed'>('site-player');

  const [testId, setTestId] = useState('1294203');
  const [testType, setTestType] = useState<'movie' | 'series'>('movie');
  const [testSeason, setTestSeason] = useState('1');
  const [testEpisode, setTestEpisode] = useState('1');
  const [useDashFormat, setUseDashFormat] = useState(false);

  // Active loaded media data for direct site-player test
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [item, setItem] = useState<MediaItem | null>(null);
  const [seasonsList, setSeasonsList] = useState<Season[]>([]);
  const [episodesList, setEpisodesList] = useState<Episode[]>([]);
  const [sourcesList, setSourcesList] = useState<VideoSource[]>([]);
  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number>(1);
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<number | null>(null);
  const [selectedSourceId, setSelectedSourceId] = useState<number | null>(null);
  const [cinemaMode, setCinemaMode] = useState(false);

  // Quick samples from library
  const [movieSamples, setMovieSamples] = useState<CatalogSample[]>([]);
  const [seriesSamples, setSeriesSamples] = useState<CatalogSample[]>([]);

  // Iframe test state
  const [previewKey, setPreviewKey] = useState(0);
  const [iframeLoading, setIframeLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const playerContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const currentOrigin = window.location.origin;

    // 1. Fetch site player skin configuration
    fetch('/api/player-config')
      .then((r) => r.json())
      .then((d) => {
        const skin =
          d.activePlayerSkin === 'cinema-hybrid'
            ? 'cinema-hybrid'
            : d.activePlayerSkin === 'mobile-touch'
              ? 'mobile-touch'
              : 'vagaplay';
        setSiteDefaultSkin(skin);
        setSelectedPlayerSkin(skin);
      })
      .catch(() => {});

    // 2. Fetch embed config
    fetch('/api/embed/config')
      .then((r) => r.json())
      .then((d) => {
        if (d.domain && !d.domain.includes('vagaplay.stream')) {
          setConfiguredDomain(d.domain);
          setActiveDomain(d.domain);
        } else {
          setActiveDomain(currentOrigin);
        }
      })
      .catch(() => {
        setActiveDomain(currentOrigin);
      });

    // 3. Fetch verified working samples
    fetch('/api/embed/samples')
      .then((r) => r.json())
      .then((data) => {
        const movies: CatalogSample[] = Array.isArray(data.movies) ? data.movies : [];
        const series: CatalogSample[] = Array.isArray(data.series) ? data.series : [];
        setMovieSamples(movies);
        setSeriesSamples(series);

        if (movies.length > 0) {
          const firstMovie = movies[0];
          setTestId(firstMovie.testId);
          setTestType('movie');
          loadMediaByIdOrSlug(firstMovie.testId);
        } else if (series.length > 0) {
          const firstSeries = series[0];
          setTestId(firstSeries.testId);
          setTestType('series');
          setTestSeason(String(firstSeries.defaultSeason || 1));
          setTestEpisode(String(firstSeries.defaultEpisode || 1));
          loadMediaByIdOrSlug(firstSeries.testId, firstSeries.defaultSeason, firstSeries.defaultEpisode);
        }
      })
      .catch(() => {
        loadMediaByIdOrSlug('1294203');
      });
  }, []);

  // Fetch full media and sources from catalog exactly like WatchPage does
  const loadMediaByIdOrSlug = (
    idOrSlug: string,
    preferredSeason?: number | null,
    preferredEpisode?: number | null
  ) => {
    const clean = idOrSlug.trim();
    if (!clean) return;

    setLoadingMedia(true);
    setMediaError(null);

    fetch(`/api/catalog/${encodeURIComponent(clean)}`, { cache: 'no-store' })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok || !data.item) {
          throw new Error(data.error || `Conteúdo "${clean}" não encontrado.`);
        }
        return data;
      })
      .then((data) => {
        setItem(data.item);
        const rawSeasons: Season[] = Array.isArray(data.seasons) ? data.seasons : [];
        const rawEpisodes: Episode[] = Array.isArray(data.episodes) ? data.episodes : [];
        const rawSources: VideoSource[] = Array.isArray(data.sources) ? data.sources : [];

        // Deduplicate seasons
        const sMap = new Map<number, Season>();
        for (const s of rawSeasons) {
          if (!sMap.has(s.seasonNumber)) sMap.set(s.seasonNumber, s);
        }

        // Deduplicate episodes
        const epMap = new Map<string, Episode>();
        for (const ep of rawEpisodes) {
          const k = `${ep.seasonNumber}:${ep.episodeNumber}`;
          if (!epMap.has(k)) epMap.set(k, ep);
        }

        const sList = Array.from(sMap.values()).sort((a, b) => a.seasonNumber - b.seasonNumber);
        const eList = Array.from(epMap.values()).sort((a, b) =>
          a.seasonNumber !== b.seasonNumber
            ? a.seasonNumber - b.seasonNumber
            : a.episodeNumber - b.episodeNumber
        );

        setSeasonsList(sList);
        setEpisodesList(eList);
        setSourcesList(rawSources);

        const isMovie = data.item.mediaType === 'movie';
        setTestType(isMovie ? 'movie' : 'series');

        if (!isMovie && eList.length > 0) {
          // Find target episode
          let targetEp: Episode | null = null;
          if (preferredSeason && preferredEpisode) {
            targetEp =
              eList.find(
                (e) => e.seasonNumber === preferredSeason && e.episodeNumber === preferredEpisode
              ) || null;
          }
          if (!targetEp) {
            // Find first episode with active sources
            targetEp =
              eList.find((e) => rawSources.some((s) => s.episodeId === e.id)) || eList[0];
          }

          if (targetEp) {
            setSelectedSeasonNum(targetEp.seasonNumber);
            setSelectedEpisodeId(targetEp.id);
            setTestSeason(String(targetEp.seasonNumber));
            setTestEpisode(String(targetEp.episodeNumber));
          }
        } else {
          setSelectedEpisodeId(null);
          if (sList.length > 0) setSelectedSeasonNum(sList[0].seasonNumber);
        }

        if (rawSources.length > 0) {
          setSelectedSourceId(rawSources[0].id);
        } else {
          setSelectedSourceId(null);
        }

        setLoadingMedia(false);
      })
      .catch((err: unknown) => {
        setMediaError(err instanceof Error ? err.message : 'Erro ao carregar conteúdo.');
        setLoadingMedia(false);
      });
  };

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

  const activeEpisode = useMemo(() => {
    if (!selectedEpisodeId) return null;
    return orderedEpisodes.find((e) => e.id === selectedEpisodeId) || null;
  }, [orderedEpisodes, selectedEpisodeId]);

  const activeEpisodeIdx = useMemo(() => {
    if (!activeEpisode) return -1;
    return orderedEpisodes.findIndex((e) => e.id === activeEpisode.id);
  }, [orderedEpisodes, activeEpisode]);

  const hasPrevEpisode = activeEpisodeIdx > 0;
  const hasNextEpisode =
    activeEpisodeIdx >= 0 && activeEpisodeIdx < orderedEpisodes.length - 1;

  const handleSelectEpisodeById = (epId: number) => {
    const ep = orderedEpisodes.find((e) => e.id === epId);
    if (!ep) return;
    setSelectedSeasonNum(ep.seasonNumber);
    setSelectedEpisodeId(ep.id);
    setTestSeason(String(ep.seasonNumber));
    setTestEpisode(String(ep.episodeNumber));
  };

  const handlePrevEpisode = () => {
    if (!hasPrevEpisode) return;
    handleSelectEpisodeById(orderedEpisodes[activeEpisodeIdx - 1].id);
  };

  const handleNextEpisode = () => {
    if (!hasNextEpisode) return;
    handleSelectEpisodeById(orderedEpisodes[activeEpisodeIdx + 1].id);
  };

  const isDynamicSeriesSource = (s: VideoSource) => {
    const u = (s.url || '').trim();
    if (!u) return false;
    if (u.includes('{episode}') || u.includes('{ep}')) return true;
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

  const baseDomain =
    activeDomain ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://vagaplay.stream');

  const resolvedEmbedId = item?.tmdbId || item?.imdbId || item?.slug || testId.trim();

  const generatedPath =
    testType === 'movie'
      ? `/embed/${resolvedEmbedId}`
      : useDashFormat
        ? `/embed/${resolvedEmbedId}-${testSeason || 1}-${testEpisode || 1}`
        : `/embed/${resolvedEmbedId}/${testSeason || 1}/${testEpisode || 1}`;

  const fullEmbedUrl = `${baseDomain}${generatedPath}`;

  const htmlIframeCode = `<div style="position: relative; padding-bottom: 56.25%; height: 0; overflow: hidden; max-width: 100%;">
  <iframe
    src="${fullEmbedUrl}"
    style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: 0;"
    allowfullscreen
    allow="autoplay; encrypted-media; picture-in-picture"
    loading="lazy">
  </iframe>
</div>`;

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleSelectSample = (sample: CatalogSample) => {
    setTestId(sample.testId);
    setTestType(sample.mediaType === 'movie' ? 'movie' : 'series');
    if (sample.defaultSeason) setTestSeason(String(sample.defaultSeason));
    if (sample.defaultEpisode) setTestEpisode(String(sample.defaultEpisode));
    loadMediaByIdOrSlug(sample.testId, sample.defaultSeason, sample.defaultEpisode);
    setPreviewKey((k) => k + 1);
  };

  const handleSearchManual = () => {
    const sNum = Number(testSeason) || 1;
    const eNum = Number(testEpisode) || 1;
    loadMediaByIdOrSlug(testId, sNum, eNum);
    setPreviewKey((k) => k + 1);
  };

  const episodeContext =
    activeEpisode
      ? {
          seasonNumber: activeEpisode.seasonNumber,
          episodeNumber: activeEpisode.episodeNumber,
        }
      : null;

  return (
    <div className="space-y-6 sm:space-y-10 pb-12 sm:pb-16 max-w-5xl mx-auto min-w-0">
      {/* Header */}
      <div className="space-y-2.5 sm:space-y-3 border-b border-white/[0.08] pb-6 sm:pb-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3 py-1 text-xs font-semibold text-blue-400">
          <Globe className="h-3.5 w-3.5" />
          API Embed Pública & Integração Externa
        </div>
        <h1 className="font-display text-2xl sm:text-4xl font-bold text-white">
          Testar Player & Gerador de Embed
        </h1>
        <p className="text-xs sm:text-base text-slate-300 max-w-3xl leading-relaxed">
          Pode testar diretamente com o <strong>próprio player do site</strong> (o mesmo que os utilizadores usam ao assistir filmes e séries) ou pré-visualizar como iframe em sites externos.
        </p>
      </div>

      {/* Feature Highlights */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-emerald-400 font-semibold text-xs sm:text-sm">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Sem Bloqueio de Iframe</span>
          </div>
          <p className="text-[11px] text-emerald-200/80 leading-relaxed">
            Autorizado para incorporar em qualquer domínio (CSP com <code>frame-ancestors *</code>).
          </p>
        </div>

        <div className="rounded-2xl border border-blue-500/30 bg-blue-500/10 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-blue-400 font-semibold text-xs sm:text-sm">
            <Smartphone className="h-4 w-4 shrink-0" />
            <span>Móvel & Rotação</span>
          </div>
          <p className="text-[11px] text-blue-200/80 leading-relaxed">
            Gestos de toque, rotação automática em tela cheia e controlos adaptados para smartphones.
          </p>
        </div>

        <div className="rounded-2xl border border-purple-500/30 bg-purple-500/10 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-purple-400 font-semibold text-xs sm:text-sm">
            <Layers className="h-4 w-4 shrink-0" />
            <span>Identificadores Flexíveis</span>
          </div>
          <p className="text-[11px] text-purple-200/80 leading-relaxed">
            Funciona com TMDB ID, IMDb ID, ID do catálogo ou Slug. Se a série não tiver temporada especificada, carrega a primeira disponível.
          </p>
        </div>

        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-rose-400 font-semibold text-xs sm:text-sm">
            <Play className="h-4 w-4 shrink-0 fill-current" />
            <span>Player Oficial</span>
          </div>
          <p className="text-[11px] text-rose-200/80 leading-relaxed">
            Executa o mesmo player do site com seleção de resolução, legendas e recuperação de fontes.
          </p>
        </div>
      </section>

      {/* Main Interactive Test Section */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#111520] p-4 sm:p-6 space-y-5">
        {/* Top Controls: Mode Switcher & Site Watch Button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
          <div className="flex items-center gap-2 bg-[#090B10] p-1 rounded-xl border border-white/10 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setTesterMode('site-player')}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                testerMode === 'site-player'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Player do Site (Teste Direto)
            </button>
            <button
              type="button"
              onClick={() => {
                setTesterMode('iframe-embed');
                setPreviewKey((k) => k + 1);
              }}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                testerMode === 'iframe-embed'
                  ? 'bg-[#FF0000] text-white shadow-md shadow-red-600/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              Iframe Embed (Como em Sites Externos)
            </button>
          </div>

          {item && onWatchMedia && (
            <button
              type="button"
              onClick={() => onWatchMedia(item.slug || String(item.id))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 hover:text-white transition-colors self-start sm:self-auto"
            >
              <ExternalLink className="h-3.5 w-3.5 text-blue-400" />
              <span>Ver na Página de Reprodução do Site (/watch)</span>
            </button>
          )}
        </div>

        {/* Quick Samples from Catalog */}
        <div className="space-y-3 pt-1">
          {movieSamples.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-xs text-slate-400 font-medium flex items-center gap-1.5">
                <Film className="h-3.5 w-3.5 text-blue-400" />
                Filmes reais do site com fontes prontas:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {movieSamples.map((s) => {
                  const isCurrent =
                    item?.id === s.id || testId === s.testId || item?.tmdbId === s.tmdbId;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectSample(s)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all ${
                        isCurrent
                          ? 'border-blue-500 bg-blue-600/20 text-white font-semibold shadow-sm'
                          : 'border-white/10 bg-[#090B10] text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <Film className="h-3 w-3 text-blue-400" />
                      <span>{s.title}</span>
                      <span className="text-[10px] text-slate-500 font-mono">
                        [{s.tmdbId ? `TMDB:${s.tmdbId}` : `ID:${s.id}`}]
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {seriesSamples.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-xs text-slate-400 font-medium flex items-center gap-1.5">
                <Tv className="h-3.5 w-3.5 text-emerald-400" />
                Séries reais do site com episódios configurados:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {seriesSamples.map((s) => {
                  const isCurrent =
                    item?.id === s.id || testId === s.testId || item?.tmdbId === s.tmdbId;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectSample(s)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all ${
                        isCurrent
                          ? 'border-emerald-500 bg-emerald-600/20 text-white font-semibold shadow-sm'
                          : 'border-white/10 bg-[#090B10] text-slate-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <Tv className="h-3 w-3 text-emerald-400" />
                      <span>{s.title}</span>
                      <span className="text-[10px] text-emerald-400 font-mono font-semibold">
                        [T{s.defaultSeason}:E{s.defaultEpisode}]
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Input Parameters Search Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1 items-end">
          <div className="sm:col-span-3">
            <label className="block text-xs text-slate-400 mb-1">Tipo de Conteúdo</label>
            <select
              value={testType}
              onChange={(e) => setTestType(e.target.value as 'movie' | 'series')}
              className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
            >
              <option value="movie">Filme</option>
              <option value="series">Série / Anime</option>
            </select>
          </div>
          <div className={testType === 'series' ? 'sm:col-span-4' : 'sm:col-span-7'}>
            <label className="block text-xs text-slate-400 mb-1">
              TMDB ID, IMDb ID, ID do Catálogo ou Slug
            </label>
            <input
              type="text"
              value={testId}
              onChange={(e) => setTestId(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearchManual()}
              placeholder="Ex: 1294203 ou 456 ou culpa-minha-londres"
              className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3 py-2 text-xs font-mono text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          {testType === 'series' && (
            <>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">Temporada</label>
                <input
                  type="number"
                  min={1}
                  value={testSeason}
                  onChange={(e) => setTestSeason(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3 py-2 text-xs font-mono tabular-nums text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">Episódio</label>
                <input
                  type="number"
                  min={1}
                  value={testEpisode}
                  onChange={(e) => setTestEpisode(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3 py-2 text-xs font-mono tabular-nums text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            </>
          )}
          <div className="sm:col-span-1">
            <button
              type="button"
              onClick={handleSearchManual}
              className="w-full inline-flex items-center justify-center rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
              title="Carregar fontes deste título"
            >
              Carregar
            </button>
          </div>
        </div>

        {/* Player Skin Selector in Tester */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-medium">Modelo do Player:</span>
            <div className="inline-flex rounded-lg border border-white/10 bg-[#090B10] p-1">
              <button
                type="button"
                onClick={() => setSelectedPlayerSkin('vagaplay')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  selectedPlayerSkin === 'vagaplay'
                    ? 'bg-blue-600 text-white font-semibold shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                VagaPlay {siteDefaultSkin === 'vagaplay' ? '(Ativo no site)' : ''}
              </button>
              <button
                type="button"
                onClick={() => setSelectedPlayerSkin('mobile-touch')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  selectedPlayerSkin === 'mobile-touch'
                    ? 'bg-[#FF0000] text-white font-semibold shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Mobile Touch {siteDefaultSkin === 'mobile-touch' ? '(Ativo no site)' : ''}
              </button>
              <button
                type="button"
                onClick={() => setSelectedPlayerSkin('cinema-hybrid')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  selectedPlayerSkin === 'cinema-hybrid'
                    ? 'bg-amber-600 text-white font-semibold shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Cinema Hybrid {siteDefaultSkin === 'cinema-hybrid' ? '(Ativo no site)' : ''}
              </button>
            </div>
          </div>

          {item && (
            <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                <strong>{item.title}</strong>{' '}
                {item.releaseYear ? `(${item.releaseYear})` : ''} ·{' '}
                {availableSources.length} fonte{availableSources.length === 1 ? '' : 's'} pronta{availableSources.length === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </div>

        {/* =========================================================================
            PLAYER DISPLAY AREA (Direct Site Player OR External Iframe Embed)
           ========================================================================= */}
        <div ref={playerContainerRef} className="space-y-2 pt-2">
          {loadingMedia ? (
            <div className="aspect-video w-full rounded-2xl border border-white/10 bg-black flex flex-col items-center justify-center text-white gap-2">
              <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
              <span className="text-xs text-slate-400">A carregar fontes e episódios do catálogo...</span>
            </div>
          ) : mediaError || !item ? (
            <div className="aspect-video w-full rounded-2xl border border-white/10 bg-[#08090C] flex flex-col items-center justify-center p-6 text-center text-white">
              <AlertCircle className="h-9 w-9 text-amber-400 mb-2" />
              <h3 className="text-sm sm:text-base font-semibold">Conteúdo não disponível para teste</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-md">
                {mediaError || 'Escolha um dos exemplos com fontes prontas acima ou digite um TMDB ID válido.'}
              </p>
            </div>
          ) : testerMode === 'site-player' ? (
            /* EXACT SITE PLAYER RENDERED DIRECTLY WITHOUT IFRAME RESTRICTION */
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                <span className="flex items-center gap-2 text-white font-medium">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  Player do Site em execução direta (sem iframe):
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {item.title}{' '}
                  {activeEpisode
                    ? `· T${activeEpisode.seasonNumber}:E${activeEpisode.episodeNumber}`
                    : ''}
                </span>
              </div>

              <div className="aspect-video w-full overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
                {selectedPlayerSkin === 'cinema-hybrid' ? (
                  <VagaPlayerCinemaHybrid
                    title={item.title}
                    autoplay={true}
                    cinemaMode={cinemaMode}
                    onToggleCinemaMode={() => setCinemaMode((p) => !p)}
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
                    episodes={orderedEpisodes}
                    seasons={seasonsList}
                    currentEpisodeId={activeEpisode?.id || null}
                    onPrevEpisode={handlePrevEpisode}
                    onNextEpisode={handleNextEpisode}
                    hasPrevEpisode={hasPrevEpisode}
                    hasNextEpisode={hasNextEpisode}
                    episodeContext={episodeContext}
                  />
                ) : selectedPlayerSkin === 'mobile-touch' ? (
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
                    episodes={orderedEpisodes}
                    seasons={seasonsList}
                    currentEpisodeId={activeEpisode?.id || null}
                    onSelectEpisode={handleSelectEpisodeById}
                    onPrevEpisode={handlePrevEpisode}
                    onNextEpisode={handleNextEpisode}
                    hasPrevEpisode={hasPrevEpisode}
                    hasNextEpisode={hasNextEpisode}
                    episodeContext={episodeContext}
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
                    episodes={orderedEpisodes}
                    seasons={seasonsList}
                    currentEpisodeId={activeEpisode?.id || null}
                    onSelectEpisode={handleSelectEpisodeById}
                    onPrevEpisode={handlePrevEpisode}
                    onNextEpisode={handleNextEpisode}
                    hasPrevEpisode={hasPrevEpisode}
                    hasNextEpisode={hasNextEpisode}
                    episodeContext={episodeContext}
                  />
                )}
              </div>
            </div>
          ) : (
            /* IFRAME EMBED TESTER SIMULATION */
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="flex items-center gap-2 text-white text-xs font-semibold">
                  <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                  Simulação do Iframe Incorporado (como num site externo):
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewKey((k) => k + 1);
                      setIframeLoading(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10 hover:text-white transition-colors"
                  >
                    <RotateCw className="h-3 w-3" />
                    Recarregar iframe
                  </button>
                  <a
                    href={fullEmbedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-blue-400 hover:bg-white/10 hover:text-blue-300 transition-colors"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Abrir numa nova aba
                  </a>
                </div>
              </div>

              <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
                {iframeLoading && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/80 text-white gap-2 pointer-events-none backdrop-blur-xs">
                    <Loader2 className="h-7 w-7 animate-spin text-[#FF0000]" />
                    <span className="text-xs text-slate-300">A inicializar player no iframe...</span>
                  </div>
                )}
                <iframe
                  key={previewKey}
                  src={generatedPath}
                  title="Teste VagaPlay Embed"
                  className="h-full w-full border-0"
                  allowFullScreen
                  allow="autoplay; encrypted-media; picture-in-picture"
                  onLoad={() => setIframeLoading(false)}
                />
              </div>
            </div>
          )}
        </div>

        {/* Generated Direct Link Box */}
        <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Link Embed para este título:</span>
            {testType === 'series' && (
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useDashFormat}
                  onChange={(e) => setUseDashFormat(e.target.checked)}
                  className="accent-blue-500"
                />
                Formato com hífen: <code className="font-mono text-blue-300">{'{id}-{s}-{e}'}</code>
              </label>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090B10] px-3 py-2">
            <code className="font-mono text-xs text-emerald-400 break-all">
              {fullEmbedUrl}
            </code>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => copyText('link', fullEmbedUrl)}
                className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white"
              >
                {copiedKey === 'link' ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                Copiar link
              </button>
              <a
                href={fullEmbedUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
              >
                <span>Abrir aba</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Code Snippets by Technology */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#111520] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-semibold text-white">
              Código Pronto para Copiar e Colar (HTML / WordPress / Blogger)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Cole este código em qualquer bloco HTML no seu site. Ajusta-se dinamicamente a telemóveis, tablets e computadores.
            </p>
          </div>
          <span className="rounded-lg bg-emerald-500/20 border border-emerald-500/30 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 self-start sm:self-auto">
            Compatibilidade Garantida
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Iframe HTML Responsivo 16:9</span>
            <button
              type="button"
              onClick={() => copyText('html_code', htmlIframeCode)}
              className="inline-flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 font-semibold"
            >
              {copiedKey === 'html_code' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copiar Código de Embed
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl border border-white/10 bg-[#090B10] p-4 font-mono text-xs text-emerald-300 leading-relaxed select-all">
            {htmlIframeCode}
          </pre>
        </div>
      </section>

      {/* Endpoints Reference Guide */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        <div className="min-w-0 rounded-2xl border border-white/[0.08] bg-[#111520] p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-white font-semibold text-sm sm:text-base">
            <Code2 className="h-4 w-4 text-blue-400" />
            <span>Rotas com TMDB ID (Mais Comum)</span>
          </div>
          <div className="space-y-3 text-xs">
            <div>
              <p className="text-slate-400 mb-1">Filmes:</p>
              <code className="block rounded-lg bg-[#090B10] border border-white/10 p-2.5 font-mono text-slate-200 break-all">
                {baseDomain}/embed/{'{tmdb_id}'}
              </code>
            </div>
            <div>
              <p className="text-slate-400 mb-1">Séries / Animes (Barra):</p>
              <code className="block rounded-lg bg-[#090B10] border border-white/10 p-2.5 font-mono text-slate-200 break-all">
                {baseDomain}/embed/{'{tmdb_id}'}/{'{temporada}'}/{'{episodio}'}
              </code>
            </div>
            <div>
              <p className="text-slate-400 mb-1">Séries / Animes (Hífen):</p>
              <code className="block rounded-lg bg-[#090B10] border border-white/10 p-2.5 font-mono text-slate-200 break-all">
                {baseDomain}/embed/{'{tmdb_id}'}-{'{temporada}'}-{'{episodio}'}
              </code>
            </div>
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-white/[0.08] bg-[#111520] p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-white font-semibold text-sm sm:text-base">
            <Code2 className="h-4 w-4 text-emerald-400" />
            <span>Rotas com IMDb ID ou Slug</span>
          </div>
          <div className="space-y-3 text-xs">
            <div>
              <p className="text-slate-400 mb-1">Filmes (IMDb ou Slug):</p>
              <code className="block rounded-lg bg-[#090B10] border border-white/10 p-2.5 font-mono text-slate-200 break-all">
                {baseDomain}/embed/{'{imdb_id_ou_slug}'}
              </code>
            </div>
            <div>
              <p className="text-slate-400 mb-1">Séries / Animes (Barra):</p>
              <code className="block rounded-lg bg-[#090B10] border border-white/10 p-2.5 font-mono text-slate-200 break-all">
                {baseDomain}/embed/{'{imdb_id_ou_slug}'}/{'{temporada}'}/{'{episodio}'}
              </code>
            </div>
            <div>
              <p className="text-slate-400 mb-1">Séries / Animes (Hífen):</p>
              <code className="block rounded-lg bg-[#090B10] border border-white/10 p-2.5 font-mono text-slate-200 break-all">
                {baseDomain}/embed/{'{imdb_id_ou_slug}'}-{'{temporada}'}-{'{episodio}'}
              </code>
            </div>
          </div>
        </div>
      </section>

      {/* Practical FAQs for External Creators */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#111520] p-4 sm:p-6 space-y-4">
        <h2 className="font-display text-base sm:text-lg font-semibold text-white">
          Perguntas Frequentes de Quem Quer Usar o Player
        </h2>
        <div className="space-y-3 text-xs text-slate-300">
          <div className="rounded-xl border border-white/[0.06] bg-[#090B10] p-3.5 space-y-1">
            <p className="font-semibold text-white">1. O criador do outro site precisa de criar uma conta ou de chave de API?</p>
            <p className="text-slate-400 leading-relaxed">
              Não. A incorporação via iframe é totalmente pública e imediata. Qualquer site pode colar o iframe e o vídeo será reproduzido diretamente.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#090B10] p-3.5 space-y-1">
            <p className="font-semibold text-white">2. Os controlos e qualidades funcionam dentro do iframe?</p>
            <p className="text-slate-400 leading-relaxed">
              Sim! O player dentro do iframe possui todos os controlos modernos: Play/Pause, avançar/retroceder 10s, barra de progresso, seletor de resolução (Auto, 1080p, 720p, etc.), legendas e tela cheia com rotação horizontal.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#090B10] p-3.5 space-y-1">
            <p className="font-semibold text-white">3. O que acontece se a série for chamada apenas com o ID sem temporada ou episódio?</p>
            <p className="text-slate-400 leading-relaxed">
              O motor de embed deteta automaticamente a primeira temporada e episódio disponíveis com fontes ativas e inicia a reprodução sem erros.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-[#090B10] p-3.5 space-y-1">
            <p className="font-semibold text-white">4. Qual é o player exibido no site deles?</p>
            <p className="text-slate-400 leading-relaxed">
              O player exibido no iframe respeita a configuração definida pelo administrador no painel (VagaPlay, VagaPlayer Mobile Touch ou VagaPlayer Cinema Hybrid). Se o administrador mudar o player ativo, atualiza-se automaticamente em todos os sites que o incorporaram.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
