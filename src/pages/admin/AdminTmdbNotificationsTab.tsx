import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Film,
  Layers,
  ListPlus,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface TmdbUpdate {
  tmdbId: number;
  title: string;
  mediaType: 'movie' | 'series' | 'anime';
  releaseYear: number | null;
  synopsis: string;
  posterUrl: string;
  backdropUrl: string;
  alreadyInLibrary: boolean;
  hasSources?: boolean;
  libraryId: number | null;
}

interface SourceEntryRow {
  id: string;
  url: string;
  seasonNumber: string;
  episodeNumber: string;
}

interface InspectedEpisode {
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  url: string;
}

interface InspectedLinkInfo {
  url: string;
  isValidUrl: boolean;
  format: string;
  quality: string;
  language: string;
  detectedMediaType: string;
  detectedSeason: number | null;
  detectedEpisode: number | null;
  episodesCount: number;
  discoveredEpisodes: InspectedEpisode[];
  availableSeasonsCount: number;
}

interface InspectLinksResponse {
  items: InspectedLinkInfo[];
  totalEpisodesDetected: number;
  seasonsSummary: Array<{ seasonNumber: number; episodesCount: number }>;
}

const createEmptyRow = (seasonNumber = '1', episodeNumber = '1'): SourceEntryRow => ({
  id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
  url: '',
  seasonNumber,
  episodeNumber,
});

export const AdminTmdbNotificationsTab: React.FC<{
  onSelectTitleForSource?: (title: string, tmdbId: number, mediaType: string) => void;
  onRefreshAll?: () => void;
  onUpdatesCountChange?: (count: number) => void;
}> = ({ onRefreshAll, onUpdatesCountChange }) => {
  const { authFetch } = useAuth();
  const [updates, setUpdates] = useState<TmdbUpdate[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<'all' | 'movie' | 'series' | 'anime'>('all');
  const [searchQ, setSearchQ] = useState<string>('');

  // Quick add source modal (unlimited links + auto episode count detection)
  const [activeItem, setActiveItem] = useState<TmdbUpdate | null>(null);
  const [inputMode, setInputMode] = useState<'rows' | 'bulk'>('rows');
  const [sourceRows, setSourceRows] = useState<SourceEntryRow[]>([createEmptyRow('1', '1')]);
  const [bulkLinksText, setBulkLinksText] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectResult, setInspectResult] = useState<InspectLinksResponse | null>(null);
  const [savingSource, setSavingSource] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const availableYears = useMemo(() => {
    const current = new Date().getFullYear();
    const list: number[] = [];
    for (let y = current + 1; y >= 1985; y -= 1) {
      list.push(y);
    }
    return list;
  }, []);

  const quickYears = useMemo(() => {
    const current = new Date().getFullYear();
    return [current, current - 1, current - 2, current - 3, current - 4];
  }, []);

  const loadNotifications = useCallback(
    async (yearVal = selectedYear, typeVal = selectedType, qVal = searchQ) => {
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (yearVal !== 'all') qs.set('year', yearVal);
        if (typeVal !== 'all') qs.set('type', typeVal);
        if (qVal.trim()) qs.set('q', qVal.trim());
        const query = qs.toString();
        const resp = await authFetch(
          `/api/admin/tmdb-notifications${query ? `?${query}` : ''}`
        );
        if (resp.ok) {
          const data = await resp.json();
          const list = data.updates || [];
          setUpdates(list);
          onUpdatesCountChange?.(list.length);
        }
      } catch {
        // transient network error
      } finally {
        setLoading(false);
      }
    },
    [authFetch, onUpdatesCountChange, searchQ, selectedType, selectedYear]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadNotifications(selectedYear, selectedType, searchQ);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [loadNotifications, searchQ, selectedYear, selectedType]);

  const activeUrls = useMemo(() => {
    if (inputMode === 'bulk') {
      return bulkLinksText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => /^https?:\/\//i.test(l) || l.startsWith('/uploads/'));
    }
    return sourceRows
      .map((r) => r.url.trim())
      .filter((l) => /^https?:\/\//i.test(l) || l.startsWith('/uploads/'));
  }, [bulkLinksText, inputMode, sourceRows]);

  const runInspectLinks = useCallback(
    async (linksToInspect: string[], mediaType: TmdbUpdate['mediaType']): Promise<InspectLinksResponse | null> => {
      if (linksToInspect.length === 0) {
        setInspectResult(null);
        return null;
      }
      setInspecting(true);
      try {
        const resp = await authFetch('/api/admin/sources/inspect-links', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            links: linksToInspect,
            mediaType,
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as InspectLinksResponse;
          setInspectResult(data);
          // Sync detected season number into empty/default rows if single season detected
          if (mediaType !== 'movie' && data.items?.length) {
            setSourceRows((prev) =>
              prev.map((row) => {
                const match = data.items.find((i) => i.url === row.url.trim());
                if (!match) return row;
                return {
                  ...row,
                  seasonNumber: match.detectedSeason
                    ? String(match.detectedSeason)
                    : row.seasonNumber,
                  episodeNumber:
                    match.episodesCount <= 1 && match.detectedEpisode
                      ? String(match.detectedEpisode)
                      : row.episodeNumber,
                };
              })
            );
          }
          return data;
        }
      } catch {
        // ignore transient errors during live inspect
      } finally {
        setInspecting(false);
      }
      return null;
    },
    [authFetch]
  );

  // Auto-inspect links as the admin adds or pastes URLs
  useEffect(() => {
    if (!activeItem) return;
    if (activeUrls.length === 0) {
      setInspectResult(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void runInspectLinks(activeUrls, activeItem.mediaType);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [activeItem, activeUrls, runInspectLinks]);

  const inspectedByUrl = useMemo(() => {
    const map = new Map<string, InspectedLinkInfo>();
    if (inspectResult?.items) {
      for (const item of inspectResult.items) {
        map.set(item.url, item);
      }
    }
    return map;
  }, [inspectResult]);

  const openModalForItem = (item: TmdbUpdate) => {
    setActiveItem(item);
    setInputMode('rows');
    setSourceRows([createEmptyRow('1', '1')]);
    setBulkLinksText('');
    setInspectResult(null);
    setModalError(null);
    setFeedback(null);
  };

  const addSourceRow = () => {
    setSourceRows((prev) => {
      const last = prev[prev.length - 1];
      const nextSeason = last
        ? String(Number(last.seasonNumber || 1) + (activeItem?.mediaType !== 'movie' ? 1 : 0))
        : '1';
      return [...prev, createEmptyRow(nextSeason, '1')];
    });
  };

  const removeSourceRow = (id: string) => {
    setSourceRows((prev) => {
      if (prev.length <= 1) return [createEmptyRow('1', '1')];
      return prev.filter((r) => r.id !== id);
    });
  };

  const handleQuickAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;

    const rawEntries: Array<{ url: string; seasonNumber: number; episodeNumber: number }> =
      inputMode === 'bulk'
        ? bulkLinksText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .map((url, idx) => ({
              url,
              seasonNumber: 1,
              episodeNumber: idx + 1,
            }))
        : sourceRows
            .map((r) => ({
              url: r.url.trim(),
              seasonNumber: Math.max(1, Number(r.seasonNumber) || 1),
              episodeNumber: Math.max(1, Number(r.episodeNumber) || 1),
            }))
            .filter((r) => Boolean(r.url));

    if (rawEntries.length === 0) {
      setModalError('Adicione pelo menos um link de fonte válido.');
      return;
    }

    setSavingSource(true);
    setModalError(null);
    setFeedback(null);

    try {
      // 1. Create or reuse media item
      let mediaId = activeItem.libraryId;
      if (!mediaId) {
        const createResp = await authFetch('/api/admin/media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: activeItem.title,
            mediaType: activeItem.mediaType,
            synopsis: activeItem.synopsis,
            posterUrl: activeItem.posterUrl,
            backdropUrl: activeItem.backdropUrl,
            releaseYear: activeItem.releaseYear || new Date().getFullYear(),
            tmdbId: activeItem.tmdbId,
            importTmdbSeasons: activeItem.mediaType !== 'movie',
          }),
        });
        const mData = await createResp.json().catch(() => ({}));
        if (createResp.status === 409 && mData.existingItem?.id) {
          mediaId = mData.existingItem.id;
        } else if (!createResp.ok) {
          throw new Error(mData.error || 'Erro ao registar media na biblioteca.');
        } else {
          mediaId = mData.item?.id || mData.media?.id;
        }
      }

      if (!mediaId) {
        throw new Error('Não foi possível identificar o conteúdo criado.');
      }

      let totalSaved = 0;

      if (activeItem.mediaType === 'movie') {
        for (const entry of rawEntries) {
          const srcResp = await authFetch('/api/admin/sources', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mediaItemId: mediaId,
              url: entry.url,
              quality: '1080p',
              language: 'PT-PT',
              downloadable: true,
            }),
          });
          if (srcResp.ok) {
            totalSaved += 1;
          } else if (srcResp.status !== 409) {
            const srcData = await srcResp.json().catch(() => ({}));
            throw new Error(srcData.error || 'Erro ao associar fonte ao filme.');
          }
        }
      } else {
        // Ensure we have full episode inspection for all entered links
        const missingInspect = rawEntries
          .map((r) => r.url)
          .filter((u) => !inspectedByUrl.has(u));
        let freshInspectMap = new Map(inspectedByUrl);
        if (missingInspect.length > 0) {
          const fresh = await runInspectLinks(
            rawEntries.map((r) => r.url),
            activeItem.mediaType
          );
          if (fresh?.items) {
            freshInspectMap = new Map(fresh.items.map((i) => [i.url, i]));
          }
        }

        const seasonGroups = new Map<
          number,
          Array<{ episodeNumber: number; title: string; url: string }>
        >();
        const templateUrls: string[] = [];

        for (const entry of rawEntries) {
          if (entry.url.includes('{episode}') || entry.url.includes('{ep}')) {
            templateUrls.push(entry.url);
            continue;
          }
          const inspected = freshInspectMap.get(entry.url);
          if (inspected && inspected.discoveredEpisodes.length > 0) {
            for (const disc of inspected.discoveredEpisodes) {
              const sNum = disc.seasonNumber || entry.seasonNumber || 1;
              if (!seasonGroups.has(sNum)) seasonGroups.set(sNum, []);
              seasonGroups.get(sNum)!.push({
                episodeNumber: disc.episodeNumber,
                title: disc.title || `Episódio ${disc.episodeNumber}`,
                url: disc.url,
              });
            }
          } else {
            const sNum = inspected?.detectedSeason || entry.seasonNumber || 1;
            const eNum = inspected?.detectedEpisode || entry.episodeNumber || 1;
            if (!seasonGroups.has(sNum)) seasonGroups.set(sNum, []);
            seasonGroups.get(sNum)!.push({
              episodeNumber: eNum,
              title: `Episódio ${eNum}`,
              url: entry.url,
            });
          }
        }

        for (const [sNum, eps] of Array.from(seasonGroups.entries()).sort(
          (a, b) => a[0] - b[0]
        )) {
          // Deduplicate same episodeNumber + url within batch
          const seenKeys = new Set<string>();
          const uniqueEps = eps.filter((ep) => {
            const k = `${ep.episodeNumber}::${ep.url}`;
            if (seenKeys.has(k)) return false;
            seenKeys.add(k);
            return true;
          });

          const batchResp = await authFetch('/api/admin/sources/batch-season', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mediaItemId: mediaId,
              seasonNumber: sNum,
              seasonTitle: `Temporada ${sNum}`,
              quality: '1080p',
              language: 'PT-PT',
              downloadable: true,
              entries: uniqueEps,
            }),
          });
          if (!batchResp.ok) {
            const bData = await batchResp.json().catch(() => ({}));
            throw new Error(
              bData.error || `Erro ao associar episódios da Temporada ${sNum}.`
            );
          }
          const bData = await batchResp.json().catch(() => ({}));
          totalSaved +=
            typeof bData.addedCount === 'number'
              ? bData.addedCount
              : uniqueEps.length;
        }

        for (const tplUrl of templateUrls) {
          const srcResp = await authFetch('/api/admin/sources', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mediaItemId: mediaId,
              url: tplUrl,
              quality: '1080p',
              language: 'PT-PT',
              downloadable: true,
            }),
          });
          if (srcResp.ok) totalSaved += 1;
        }
      }

      setFeedback({
        type: 'ok',
        text: `Sucesso! "${activeItem.title}" guardado com ${totalSaved} fonte(s)/episódio(s) organizado(s) no catálogo.`,
      });
      setActiveItem(null);
      setSourceRows([createEmptyRow('1', '1')]);
      setBulkLinksText('');
      setInspectResult(null);
      await loadNotifications(selectedYear, selectedType, searchQ);
      onRefreshAll?.();
    } catch (err: any) {
      setModalError(err.message || 'Erro ao processar nova(s) fonte(s).');
    } finally {
      setSavingSource(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <Bell className="h-6 w-6 text-amber-400" />
            Notificações e Novidades do Catálogo TMDB
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Selecione o ano ou categoria para descobrir filmes, séries e animes e adicione fontes ilimitadas com deteção automática de episódios.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadNotifications(selectedYear, selectedType, searchQ)}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#12151C] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-all shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
          Verificar Novidades TMDB
        </button>
      </div>

      {/* Year Selector & Type Filter */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Calendar className="h-4 w-4 text-amber-400" />
              Ano de Lançamento:
            </span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="Selecionar ano"
              className="rounded-xl border border-white/10 bg-[#090B10] px-3 py-2 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
            >
              <option value="all">Todos os Anos (Tendências Atuais)</option>
              {availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedYear('all')}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  selectedYear === 'all'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'border border-white/10 bg-[#090B10] text-slate-300 hover:text-white'
                }`}
              >
                Tendências
              </button>
              {quickYears.map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setSelectedYear(String(y))}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-mono font-medium transition-colors ${
                    selectedYear === String(y)
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'border border-white/10 bg-[#090B10] text-slate-300 hover:text-white'
                  }`}
                >
                  {y}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadNotifications(selectedYear, selectedType, searchQ);
              }}
              className="relative w-48 sm:w-56"
            >
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Pesquisar título..."
                aria-label="Pesquisar no TMDB"
                className="w-full rounded-xl border border-white/10 bg-[#090B10] pl-8 pr-7 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
              {searchQ && (
                <button
                  type="button"
                  onClick={() => setSearchQ('')}
                  aria-label="Limpar pesquisa"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </form>

            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#090B10] p-1">
              {(['all', 'movie', 'series', 'anime'] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setSelectedType(type)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    selectedType === type
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {type === 'all'
                    ? 'Todos'
                    : type === 'movie'
                      ? 'Filmes'
                      : type === 'series'
                        ? 'Séries'
                        : 'Animes'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-400">
          {searchQ.trim()
            ? `A pesquisar "${searchQ.trim()}" no TMDB (apenas títulos sem registo ou sem fontes no site).`
            : selectedYear === 'all'
              ? 'A mostrar tendências globais ainda sem registo ou sem fontes ativas no site.'
              : `A mostrar filmes, séries e animes de ${selectedYear} que ainda não existem no site ou estão sem fontes.`}
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-4 text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Updates Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-48 rounded-2xl border border-white/[0.08] bg-[#12151C] animate-pulse" />
          ))}
        </div>
      ) : updates.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-white">
            Nenhum título em falta encontrado para este filtro
          </p>
          <p className="text-xs text-slate-400">
            Todos os títulos encontrados para {selectedYear === 'all' ? 'as tendências' : selectedYear} já estão no catálogo com fontes ativas, ou tente selecionar outro ano/categoria.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {updates.map((item) => (
            <div
              key={`${item.mediaType}-${item.tmdbId}`}
              className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#12151C] overflow-hidden p-4 space-y-4 shadow-lg hover:border-amber-500/40 transition-colors"
            >
              <div className="flex gap-3">
                {item.posterUrl ? (
                  <img
                    src={item.posterUrl}
                    alt={item.title}
                    loading="lazy"
                    decoding="async"
                    className="h-28 w-20 rounded-xl object-cover shrink-0 border border-white/10 shadow"
                  />
                ) : (
                  <div className="h-28 w-20 rounded-xl bg-white/5 flex items-center justify-center shrink-0 text-slate-500">
                    <Film className="h-6 w-6" />
                  </div>
                )}

                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="rounded bg-blue-500/20 px-2 py-0.5 text-[10px] font-bold text-blue-300 uppercase">
                      {item.mediaType === 'movie'
                        ? 'Filme'
                        : item.mediaType === 'anime'
                          ? 'Anime'
                          : 'Série'}
                    </span>
                    {item.releaseYear && (
                      <span className="text-[11px] text-slate-400 font-mono">
                        {item.releaseYear}
                      </span>
                    )}
                  </div>

                  <h3 className="font-display text-sm font-bold text-white truncate">
                    {item.title}
                  </h3>

                  <p className="text-xs text-slate-400 line-clamp-3 leading-relaxed">
                    {item.synopsis || 'Sinopse indisponível no momento.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs">
                {item.alreadyInLibrary ? (
                  <span className="text-amber-300 font-medium">
                    Sem fontes ativas
                  </span>
                ) : (
                  <span className="text-slate-400">Não está no site</span>
                )}

                <button
                  type="button"
                  onClick={() => openModalForItem(item)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 shadow-md shadow-amber-500/20 hover:bg-amber-400 active:scale-95 transition-all"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar Fontes
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Unlimited Quick Add Sources Modal with Auto Episode Count Detection */}
      {activeItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-white/15 bg-[#12151C] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 shrink-0">
              <div className="min-w-0 pr-3">
                <h3 className="font-display text-base font-bold text-white flex items-center gap-2 truncate">
                  <Sparkles className="h-4 w-4 text-amber-400 shrink-0" />
                  <span className="truncate">
                    Adicionar Fontes Ilimitadas: {activeItem.title}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {activeItem.mediaType === 'movie'
                    ? 'Adicione quantos links de vídeo ou servidores desejar para este filme.'
                    : 'Adicione links por temporada ou cole múltiplos links. O sistema deteta automaticamente o número de episódios em cada link.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveItem(null)}
                aria-label="Fechar modal"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleQuickAddSource}
              className="flex flex-col flex-1 min-h-0"
            >
              <div className="p-6 space-y-4 overflow-y-auto flex-1">
                {/* Mode switcher + Auto-detect trigger */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-xl border border-white/10 bg-[#090B10] p-1">
                    <button
                      type="button"
                      onClick={() => setInputMode('rows')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        inputMode === 'rows'
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <ListPlus className="h-3.5 w-3.5" />
                      Links por Linha ({sourceRows.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputMode('bulk')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        inputMode === 'bulk'
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Colar Vários Links (Ilimitado)
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={inspecting || activeUrls.length === 0}
                    onClick={() => void runInspectLinks(activeUrls, activeItem.mediaType)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-300 hover:bg-blue-500/20 disabled:opacity-40 transition-colors"
                  >
                    {inspecting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Detetar Episódios
                  </button>
                </div>

                {/* Live Detected Summary */}
                {inspectResult && inspectResult.items.length > 0 && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-emerald-200 flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        {activeItem.mediaType === 'movie'
                          ? `${inspectResult.items.length} link(s) de filme analisado(s)`
                          : `Total detetado: ${inspectResult.totalEpisodesDetected} episódio(s) em ${inspectResult.seasonsSummary.length || 1} temporada(s)`}
                      </span>
                      {inspecting && (
                        <span className="text-[11px] text-emerald-300">
                          A atualizar análise...
                        </span>
                      )}
                    </div>

                    {activeItem.mediaType !== 'movie' &&
                      inspectResult.seasonsSummary.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {inspectResult.seasonsSummary.map((s) => (
                            <span
                              key={s.seasonNumber}
                              className="rounded-lg border border-emerald-400/25 bg-black/30 px-2.5 py-1 text-[11px] font-mono text-emerald-200"
                            >
                              T{s.seasonNumber}: {s.episodesCount} ep(s)
                            </span>
                          ))}
                        </div>
                      )}
                  </div>
                )}

                {inputMode === 'rows' ? (
                  <div className="space-y-3">
                    {sourceRows.map((row, idx) => {
                      const rowInspected = inspectedByUrl.get(row.url.trim());
                      return (
                        <div
                          key={row.id}
                          className="rounded-xl border border-white/10 bg-[#090B10] p-3 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-400">
                              Fonte #{idx + 1}
                            </span>

                            <div className="flex items-center gap-2">
                              {rowInspected && (
                                <span className="rounded-md bg-blue-500/15 border border-blue-500/30 px-2 py-0.5 text-[10px] font-semibold text-blue-300">
                                  {activeItem.mediaType === 'movie'
                                    ? `${rowInspected.format.toUpperCase()} · ${rowInspected.quality}`
                                    : rowInspected.discoveredEpisodes.length > 0
                                      ? `T${rowInspected.detectedSeason || 1} · ${rowInspected.episodesCount} episódio(s) no link`
                                      : `T${rowInspected.detectedSeason || row.seasonNumber} · Ep ${rowInspected.detectedEpisode || row.episodeNumber}`}
                                </span>
                              )}

                              {sourceRows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeSourceRow(row.id)}
                                  aria-label="Remover linha"
                                  className="text-slate-500 hover:text-rose-400 transition-colors"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                            {(activeItem.mediaType === 'series' ||
                              activeItem.mediaType === 'anime') && (
                              <>
                                <div className="sm:col-span-2 space-y-1">
                                  <label className="block text-[10px] font-medium text-slate-400">
                                    Temp.
                                  </label>
                                  <input
                                    type="number"
                                    min={1}
                                    value={row.seasonNumber}
                                    onChange={(e) =>
                                      setSourceRows((prev) =>
                                        prev.map((item) =>
                                          item.id === row.id
                                            ? { ...item, seasonNumber: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className="w-full rounded-lg border border-white/10 bg-[#12151C] px-2.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                                  />
                                </div>
                                <div className="sm:col-span-2 space-y-1">
                                  <label className="block text-[10px] font-medium text-slate-400">
                                    Ep.
                                  </label>
                                  <input
                                    type="number"
                                    min={1}
                                    value={row.episodeNumber}
                                    disabled={Boolean(
                                      rowInspected &&
                                        rowInspected.discoveredEpisodes.length > 1
                                    )}
                                    onChange={(e) =>
                                      setSourceRows((prev) =>
                                        prev.map((item) =>
                                          item.id === row.id
                                            ? { ...item, episodeNumber: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    className="w-full rounded-lg border border-white/10 bg-[#12151C] px-2.5 py-2 text-xs text-white disabled:opacity-45 focus:border-amber-400 focus:outline-none"
                                  />
                                </div>
                              </>
                            )}

                            <div
                              className={
                                activeItem.mediaType === 'movie'
                                  ? 'sm:col-span-12 space-y-1'
                                  : 'sm:col-span-8 space-y-1'
                              }
                            >
                              <label className="block text-[10px] font-medium text-slate-400">
                                URL da Fonte (.mp4, .m3u8 ou Embed da Série/Temporada)
                              </label>
                              <input
                                type="url"
                                required={idx === 0}
                                value={row.url}
                                onChange={(e) =>
                                  setSourceRows((prev) =>
                                    prev.map((item) =>
                                      item.id === row.id
                                        ? { ...item, url: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                placeholder="https://exemplo.com/temporada-1 ou stream.mp4"
                                className="w-full rounded-lg border border-white/10 bg-[#12151C] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={addSourceRow}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-2.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/10 transition-colors"
                    >
                      <Plus className="h-4 w-4" />
                      Adicionar Outra Fonte / Temporada (Sem Limite)
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-slate-300">
                      Cole todos os links (1 por linha — sem limite de quantidade)
                    </label>
                    <textarea
                      rows={7}
                      value={bulkLinksText}
                      onChange={(e) => setBulkLinksText(e.target.value)}
                      placeholder={
                        activeItem.mediaType === 'movie'
                          ? 'https://exemplo.com/filme-servidor-1.mp4\nhttps://exemplo.com/filme-servidor-2.m3u8'
                          : 'https://exemplo.com/serie-temporada-1\nhttps://exemplo.com/serie-temporada-2'
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#090B10] px-4 py-3 text-xs font-mono text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                    />
                    {inspectResult && inspectResult.items.length > 0 && (
                      <div className="max-h-36 overflow-y-auto space-y-1.5 rounded-xl border border-white/10 bg-[#090B10] p-2.5">
                        {inspectResult.items.map((item, idx) => (
                          <div
                            key={`${item.url}-${idx}`}
                            className="flex items-center justify-between gap-2 text-[11px] border-b border-white/5 pb-1 last:border-b-0 last:pb-0"
                          >
                            <span className="truncate text-slate-300 font-mono">
                              {item.url}
                            </span>
                            <span className="shrink-0 rounded bg-blue-500/15 px-2 py-0.5 font-semibold text-blue-300">
                              {activeItem.mediaType === 'movie'
                                ? item.format.toUpperCase()
                                : `T${item.detectedSeason || 1} · ${item.episodesCount} ep(s)`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {modalError && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                    {modalError}
                  </div>
                )}

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  A capa, sinopse, temporadas e todos os episódios detetados nos links serão organizados automaticamente no catálogo.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-white/10 px-6 py-4 shrink-0 bg-[#0D1016]">
                <button
                  type="button"
                  onClick={() => setActiveItem(null)}
                  className="rounded-xl border border-white/10 bg-[#090B10] px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingSource || inspecting}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-amber-500/25 hover:bg-amber-400 disabled:opacity-50 transition-all"
                >
                  {savingSource && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirmar e Guardar Tudo ({activeUrls.length})
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
