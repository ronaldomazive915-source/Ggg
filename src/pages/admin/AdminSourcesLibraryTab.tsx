import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  Edit3,
  ExternalLink,
  Folder,
  FolderOpen,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface EnrichedSource {
  id: number;
  mediaItemId: number;
  seasonId?: number | null;
  episodeId?: number | null;
  url: string;
  format: string;
  quality: string;
  language: string;
  audioType?: string;
  sourceNature: string;
  compatibilityScore: number;
  isActive: boolean;
  mediaTitle: string;
  mediaType: string;
  mediaPosterUrl?: string;
  seasonInfo?: {
    id: number;
    seasonNumber: number;
    title: string;
  } | null;
  episodeInfo?: {
    seasonNumber: number;
    episodeNumber: number;
    title: string;
    thumbnailUrl?: string;
  } | null;
  createdAt: string;
}

interface CatalogMediaOption {
  id: number;
  title: string;
  mediaType: 'movie' | 'series' | 'anime';
}

export const AdminSourcesLibraryTab: React.FC<{ onRefreshAll?: () => void }> = ({
  onRefreshAll,
}) => {
  const { authFetch } = useAuth();
  const [sources, setSources] = useState<EnrichedSource[]>([]);
  const [catalogMedia, setCatalogMedia] = useState<CatalogMediaOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'movie' | 'series' | 'anime'>('all');
  const [expandedMediaId, setExpandedMediaId] = useState<number | null>(null);
  const [expandedSeasonKey, setExpandedSeasonKey] = useState<string | null>(null);

  // Delete modals
  const [sourceToDelete, setSourceToDelete] = useState<EnrichedSource | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [deduplicating, setDeduplicating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Edit existing source modal
  const [editingSource, setEditingSource] = useState<EnrichedSource | null>(null);
  const [editUrl, setEditUrl] = useState('');
  const [editQuality, setEditQuality] = useState('1080p');
  const [editLanguage, setEditLanguage] = useState('PT-PT');
  const [editAudioType, setEditAudioType] = useState('Legendado');
  const [editFormat, setEditFormat] = useState('embed');
  const [editSeasonNum, setEditSeasonNum] = useState('1');
  const [editEpisodeNum, setEditEpisodeNum] = useState('1');
  const [editEpisodeTitle, setEditEpisodeTitle] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // Update series/anime/movie modal (add new episodes or update links)
  const [showAddModal, setShowAddModal] = useState(false);
  const [targetMediaId, setTargetMediaId] = useState<number | ''>('');
  const [addMode, setAddMode] = useState<'single' | 'batch'>('single');
  const [addSeasonNum, setAddSeasonNum] = useState('1');
  const [addEpNum, setAddEpNum] = useState('1');
  const [addEpTitle, setAddEpTitle] = useState('');
  const [addSingleUrl, setAddSingleUrl] = useState('');
  const [addBatchText, setAddBatchText] = useState('');
  const [addStartEp, setAddStartEp] = useState('1');
  const [addQuality, setAddQuality] = useState('1080p');
  const [addLanguage, setAddLanguage] = useState('PT-PT');
  const [addAudioType, setAddAudioType] = useState('Legendado');
  const [addOverwrite, setAddOverwrite] = useState(true);
  const [savingAdd, setSavingAdd] = useState(false);

  const loadSources = async () => {
    setLoading(true);
    try {
      const [srcResp, mediaResp] = await Promise.all([
        authFetch('/api/admin/sources'),
        authFetch('/api/admin/media'),
      ]);
      if (srcResp.ok) {
        const data = await srcResp.json();
        setSources(data.sources || []);
      }
      if (mediaResp.ok) {
        const mData = await mediaResp.json();
        const items: CatalogMediaOption[] = (mData.items || []).map((m: any) => ({
          id: m.id,
          title: m.title,
          mediaType: m.mediaType || 'movie',
        }));
        setCatalogMedia(items);
      }
    } catch {
      // transient network error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSources();
  }, []);

  const openEditModal = (source: EnrichedSource) => {
    setEditingSource(source);
    setEditUrl(source.url);
    setEditQuality(source.quality || '1080p');
    setEditLanguage(source.language || 'PT-PT');
    setEditAudioType(source.audioType || 'Legendado');
    setEditFormat(source.format || 'embed');
    setEditSeasonNum(String(source.episodeInfo?.seasonNumber || 1));
    setEditEpisodeNum(String(source.episodeInfo?.episodeNumber || 1));
    setEditEpisodeTitle(source.episodeInfo?.title || '');
    setEditIsActive(source.isActive);
    setFeedback(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSource || !editUrl.trim()) return;
    setSavingEdit(true);
    setFeedback(null);

    try {
      const isEpisodic =
        editingSource.mediaType === 'series' || editingSource.mediaType === 'anime';
      const payload: Record<string, unknown> = {
        url: editUrl.trim(),
        quality: editQuality,
        language: editLanguage,
        audioType: editAudioType,
        format: editFormat,
        isActive: editIsActive,
      };
      if (isEpisodic) {
        payload.seasonNumber = Math.max(1, Number(editSeasonNum) || 1);
        payload.episodeNumber = Math.max(1, Number(editEpisodeNum) || 1);
        if (editEpisodeTitle.trim()) {
          payload.episodeTitle = editEpisodeTitle.trim();
        }
      }

      const resp = await authFetch(`/api/admin/sources/${editingSource.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setFeedback({
          type: 'err',
          text: data.error || 'Erro ao atualizar fonte.',
        });
      } else {
        setEditingSource(null);
        setFeedback({
          type: 'ok',
          text: `Fonte de "${editingSource.mediaTitle}" atualizada com sucesso! A página do utilizador já reflete as alterações.`,
        });
        await loadSources();
        onRefreshAll?.();
      }
    } catch {
      setFeedback({ type: 'err', text: 'Erro de ligação ao atualizar fonte.' });
    } finally {
      setSavingEdit(false);
    }
  };

  const openAddForMedia = (mediaId?: number) => {
    setShowAddModal(true);
    setTargetMediaId(mediaId || (catalogMedia[0]?.id ?? ''));
    setAddMode('single');
    setAddSeasonNum('1');
    setAddEpNum('1');
    setAddEpTitle('');
    setAddSingleUrl('');
    setAddBatchText('');
    setAddStartEp('1');
    setAddOverwrite(true);
    setFeedback(null);
  };

  const selectedAddMedia = catalogMedia.find((m) => m.id === Number(targetMediaId)) || null;
  const isSelectedAddEpisodic =
    selectedAddMedia?.mediaType === 'series' || selectedAddMedia?.mediaType === 'anime';

  const handleSaveAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetMediaId || !selectedAddMedia) return;
    setSavingAdd(true);
    setFeedback(null);

    try {
      if (!isSelectedAddEpisodic) {
        if (!addSingleUrl.trim()) {
          setFeedback({ type: 'err', text: 'Insira o URL da fonte.' });
          setSavingAdd(false);
          return;
        }
        const resp = await authFetch('/api/admin/sources', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mediaItemId: selectedAddMedia.id,
            url: addSingleUrl.trim(),
            quality: addQuality,
            language: addLanguage,
            audioType: addAudioType,
            downloadable: true,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.error || 'Erro ao adicionar link.');
        }
        setFeedback({
          type: 'ok',
          text: `Link adicionado a "${selectedAddMedia.title}" e atualizado na página do utilizador!`,
        });
      } else {
        const sNum = Math.max(1, Number(addSeasonNum) || 1);
        let entries: Array<{ episodeNumber: number; title?: string; url: string }> = [];

        if (addMode === 'single') {
          if (!addSingleUrl.trim()) {
            setFeedback({ type: 'err', text: 'Insira o URL do episódio.' });
            setSavingAdd(false);
            return;
          }
          const eNum = Math.max(1, Number(addEpNum) || 1);
          entries = [
            {
              episodeNumber: eNum,
              title: addEpTitle.trim() || `Episódio ${eNum}`,
              url: addSingleUrl.trim(),
            },
          ];
        } else {
          const lines = addBatchText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          if (lines.length === 0) {
            setFeedback({ type: 'err', text: 'Cole pelo menos um link de episódio.' });
            setSavingAdd(false);
            return;
          }
          let seqEp = Math.max(1, Number(addStartEp) || 1);
          entries = lines.map((line) => {
            // Support formats: "5 | https://..." or "E05 https://..." or plain URL
            const pipeMatch = line.match(/^(\d+)\s*[|;,]\s*(https?:\/\/.+)$/i);
            if (pipeMatch) {
              const epN = Number(pipeMatch[1]);
              seqEp = epN + 1;
              return { episodeNumber: epN, url: pipeMatch[2].trim() };
            }
            const urlMatch = line.match(/(https?:\/\/\S+)/i);
            const cleanUrl = urlMatch ? urlMatch[1] : line;
            const epPattern = cleanUrl.match(
              /(?:s\d{1,2}[._\-\s]*e(\d{1,4})|ep(?:isodio|isode)?[._\-\s]*(\d{1,4})|\/(\d{1,3})(?:\.[a-z0-9]{2,4})?(?:\?|$))/i
            );
            const detectedNum = epPattern
              ? Number(epPattern[1] || epPattern[2] || epPattern[3])
              : null;
            const finalNum = detectedNum && detectedNum > 0 ? detectedNum : seqEp;
            seqEp = finalNum + 1;
            return { episodeNumber: finalNum, url: cleanUrl };
          });
        }

        const resp = await authFetch('/api/admin/sources/batch-season', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mediaItemId: selectedAddMedia.id,
            seasonNumber: sNum,
            seasonTitle: `Temporada ${sNum}`,
            quality: addQuality,
            language: addLanguage,
            audioType: addAudioType,
            downloadable: true,
            overwriteExisting: addOverwrite,
            entries,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.error || 'Erro ao atualizar episódios.');
        }
        const added = Number(data.addedCount || 0);
        const skipped = Number(data.skippedDuplicates || 0);
        if (added === 0 && skipped > 0) {
          setFeedback({
            type: 'err',
            text: `Nenhum link adicionado: os ${skipped} link(s) já existem no site. Não é permitido adicionar links repetidos.`,
          });
        } else {
          setFeedback({
            type: 'ok',
            text: `"${selectedAddMedia.title}" (T${sNum}) atualizado: ${added} link(s) adicionado(s)/atualizado(s)!${
              skipped > 0 ? ` (${skipped} repetido(s) bloqueado(s))` : ''
            }`,
          });
        }
      }

      setShowAddModal(false);
      await loadSources();
      onRefreshAll?.();
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || 'Erro ao atualizar fontes da biblioteca.',
      });
    } finally {
      setSavingAdd(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!sourceToDelete) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const resp = await authFetch(`/api/admin/sources/${sourceToDelete.id}`, {
        method: 'DELETE',
      });
      if (resp.ok) {
        setSources((prev) => prev.filter((s) => s.id !== sourceToDelete.id));
        setFeedback({
          type: 'ok',
          text: `Fonte #${sourceToDelete.id} removida com sucesso.`,
        });
        setSourceToDelete(null);
        onRefreshAll?.();
      } else {
        const err = await resp.json().catch(() => ({}));
        setFeedback({
          type: 'err',
          text: err.error || 'Erro ao remover a fonte.',
        });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Erro de ligação ao remover a fonte.' });
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteAllSources = async () => {
    setDeletingAll(true);
    setFeedback(null);
    try {
      const resp = await authFetch('/api/admin/sources/all', {
        method: 'DELETE',
      });
      if (resp.ok) {
        setSources([]);
        setFeedback({ type: 'ok', text: 'Todas as fontes foram removidas com sucesso.' });
        setConfirmDeleteAll(false);
        onRefreshAll?.();
      } else {
        const err = await resp.json().catch(() => ({}));
        setFeedback({ type: 'err', text: err.error || 'Erro ao remover todas as fontes.' });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Erro de ligação ao remover fontes.' });
    } finally {
      setDeletingAll(false);
    }
  };

  const handleToggleActive = async (source: EnrichedSource) => {
    try {
      const resp = await authFetch(`/api/admin/sources/${source.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !source.isActive }),
      });
      if (resp.ok) {
        setSources((prev) =>
          prev.map((s) => (s.id === source.id ? { ...s, isActive: !s.isActive } : s))
        );
        onRefreshAll?.();
      }
    } catch {
      // Ignore
    }
  };

  const handleDeduplicate = async () => {
    setDeduplicating(true);
    setFeedback(null);
    try {
      const resp = await authFetch('/api/admin/sources/deduplicate', {
        method: 'POST',
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setFeedback({
          type: 'err',
          text: data.error || 'Erro ao limpar links repetidos.',
        });
      } else {
        setFeedback({
          type: 'ok',
          text: data.message || 'Verificação de links repetidos concluída.',
        });
        await loadSources();
        onRefreshAll?.();
      }
    } catch {
      setFeedback({ type: 'err', text: 'Erro de ligação ao limpar links repetidos.' });
    } finally {
      setDeduplicating(false);
    }
  };

  const filteredSources = useMemo(
    () =>
      sources.filter((s) => {
        if (filterType !== 'all' && s.mediaType !== filterType) return false;
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          s.mediaTitle.toLowerCase().includes(q) ||
          s.url.toLowerCase().includes(q) ||
          s.quality.toLowerCase().includes(q) ||
          s.language.toLowerCase().includes(q) ||
          (s.episodeInfo?.title || '').toLowerCase().includes(q)
        );
      }),
    [filterType, searchQuery, sources]
  );

  const mediaFolders = useMemo(() => {
    const map = new Map<
      number,
      {
        mediaItemId: number;
        mediaTitle: string;
        mediaType: string;
        mediaPosterUrl: string;
        sources: EnrichedSource[];
        seasonsMap: Map<number, EnrichedSource[]>;
        generalSources: EnrichedSource[];
      }
    >();

    for (const s of filteredSources) {
      let folder = map.get(s.mediaItemId);
      if (!folder) {
        folder = {
          mediaItemId: s.mediaItemId,
          mediaTitle: s.mediaTitle,
          mediaType: s.mediaType,
          mediaPosterUrl: s.mediaPosterUrl || '',
          sources: [],
          seasonsMap: new Map(),
          generalSources: [],
        };
        map.set(s.mediaItemId, folder);
      }
      if (!folder.mediaPosterUrl && s.mediaPosterUrl) {
        folder.mediaPosterUrl = s.mediaPosterUrl;
      }
      folder.sources.push(s);

      if (s.mediaType === 'series' || s.mediaType === 'anime') {
        const sNum = s.episodeInfo?.seasonNumber || s.seasonInfo?.seasonNumber || null;
        if (sNum !== null) {
          const arr = folder.seasonsMap.get(sNum) || [];
          arr.push(s);
          folder.seasonsMap.set(sNum, arr);
        } else {
          folder.generalSources.push(s);
        }
      }
    }

    return Array.from(map.values()).map((folder) => {
      const seasonsList = Array.from(folder.seasonsMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([seasonNumber, srcs]) => ({
          seasonNumber,
          sources: [...srcs].sort(
            (a, b) =>
              (a.episodeInfo?.episodeNumber || 0) -
              (b.episodeInfo?.episodeNumber || 0)
          ),
        }));
      return {
        ...folder,
        seasonsList,
      };
    });
  }, [filteredSources]);

  const toggleMediaFolder = (mediaId: number) => {
    setExpandedMediaId((prev) => {
      if (prev === mediaId) {
        setExpandedSeasonKey(null);
        return null;
      }
      setExpandedSeasonKey(null);
      return mediaId;
    });
  };

  const renderSourceRow = (source: EnrichedSource, showEpLabel: boolean) => (
    <div
      key={source.id}
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#090B10] px-3.5 py-2.5 text-xs hover:border-white/15 transition-colors"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          {showEpLabel && source.episodeInfo && (
            <span className="rounded-md bg-blue-600/20 border border-blue-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-blue-300">
              E{String(source.episodeInfo.episodeNumber).padStart(2, '0')}
              {source.episodeInfo.title &&
              !/^(?:epis[oó]dio|ep\.?)\s*\d+$/i.test(source.episodeInfo.title.trim())
                ? ` · ${source.episodeInfo.title}`
                : ''}
            </span>
          )}
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-200 uppercase">
            {source.format}
          </span>
          <span className="font-mono text-slate-300">{source.quality}</span>
          <span className="text-slate-400">{source.language}</span>
        </div>

        <a
          href={source.url}
          target="_blank"
          rel="noreferrer"
          className="font-mono text-[11px] text-slate-400 hover:text-blue-400 hover:underline flex items-center gap-1 max-w-full"
        >
          <span className="truncate">{source.url}</span>
          <ExternalLink className="h-3 w-3 shrink-0" />
        </a>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => handleToggleActive(source)}
          className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors ${
            source.isActive
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
              : 'bg-slate-500/20 text-slate-400 border border-slate-500/40 hover:bg-slate-500/30'
          }`}
        >
          {source.isActive ? 'Ativa' : 'Inativa'}
        </button>
        <button
          type="button"
          onClick={() => openEditModal(source)}
          className="inline-flex items-center gap-1 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-[11px] font-semibold text-blue-300 hover:bg-blue-500/20 transition-colors"
        >
          <Edit3 className="h-3 w-3" />
          Atualizar
        </button>
        <button
          type="button"
          onClick={() => setSourceToDelete(source)}
          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 transition-colors"
        >
          <Trash2 className="h-3 w-3" />
          Remover
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <Database className="h-6 w-6 text-blue-400" />
            Biblioteca de Fontes Cadastradas
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Conteúdos organizados em pastas. Clique num filme, série ou anime para abrir as suas temporadas e episódios.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => openAddForMedia()}
            disabled={catalogMedia.length === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-600/25 hover:bg-blue-500 transition-all disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Atualizar Série / Adicionar Links
          </button>
          <button
            type="button"
            onClick={handleDeduplicate}
            disabled={deduplicating || loading || sources.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500 hover:text-slate-950 transition-all disabled:opacity-50"
          >
            {deduplicating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Limpar Repetidos
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteAll(true)}
            disabled={loading || sources.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-600/15 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-600 hover:text-white transition-all disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remover Todas
          </button>
          <button
            type="button"
            onClick={loadSources}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#12151C] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white hover:border-white/20 transition-all"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-blue-400' : ''}`} />
            Atualizar Lista
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-4 text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar por título, URL, qualidade..."
            className="w-full rounded-xl border border-white/10 bg-[#090B10] pl-10 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#090B10] p-1">
          {(['all', 'movie', 'series', 'anime'] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setFilterType(type)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                filterType === type
                  ? 'bg-blue-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {type === 'all' ? 'Todas' : type === 'movie' ? 'Filmes' : type === 'series' ? 'Séries' : 'Animes'}
            </button>
          ))}
        </div>
      </div>

      {/* Grouped Folders Library */}
      <div className="space-y-2.5">
        {loading ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#12151C] py-12 text-center text-xs text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin text-blue-400 mx-auto mb-2" />
            A carregar pastas da biblioteca de fontes...
          </div>
        ) : mediaFolders.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#12151C] py-12 text-center text-xs text-slate-400">
            Nenhum conteúdo encontrado nesta pesquisa.
          </div>
        ) : (
          mediaFolders.map((folder) => {
            const isOpen = expandedMediaId === folder.mediaItemId;
            const isEpisodic =
              folder.mediaType === 'series' || folder.mediaType === 'anime';
            const activeCount = folder.sources.filter((s) => s.isActive).length;

            return (
              <div
                key={folder.mediaItemId}
                className="rounded-2xl border border-white/[0.08] bg-[#12151C] overflow-hidden shadow-lg"
              >
                {/* Folder Header (1 entry per Movie / Series / Anime) */}
                <div
                  onClick={() => toggleMediaFolder(folder.mediaItemId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleMediaFolder(folder.mediaItemId);
                    }
                  }}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-3.5 cursor-pointer hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {isOpen ? (
                      <FolderOpen className="h-5 w-5 text-amber-400 shrink-0" />
                    ) : (
                      <Folder className="h-5 w-5 text-blue-400 shrink-0" />
                    )}

                    {folder.mediaPosterUrl && (
                      <img
                        src={folder.mediaPosterUrl}
                        alt={folder.mediaTitle}
                        loading="lazy"
                        className="h-10 w-7 rounded object-cover border border-white/10 shrink-0"
                      />
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display text-sm font-bold text-white truncate">
                          {folder.mediaTitle}
                        </span>
                        <span className="rounded bg-blue-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-300">
                          {folder.mediaType === 'movie'
                            ? 'Filme'
                            : folder.mediaType === 'anime'
                              ? 'Anime'
                              : 'Série'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                        {isEpisodic
                          ? `${folder.seasonsList.length} temporada(s) · ${folder.sources.length} item(ns) · ${activeCount} ativo(s)`
                          : `${folder.sources.length} link(s) · ${activeCount} ativo(s)`}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => openAddForMedia(folder.mediaItemId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {isEpisodic ? 'Ep / Temp.' : 'Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleMediaFolder(folder.mediaItemId)}
                      aria-label={isOpen ? 'Fechar pasta' : 'Abrir pasta'}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
                    >
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronRight className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Expanded Folder Contents */}
                {isOpen && (
                  <div className="border-t border-white/[0.08] bg-[#0D1016] p-4 space-y-3">
                    {!isEpisodic ? (
                      <div className="space-y-2">
                        {folder.sources.map((src) => renderSourceRow(src, false))}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {folder.seasonsList.map((seasonGroup) => {
                          const sKey = `${folder.mediaItemId}:${seasonGroup.seasonNumber}`;
                          const isSeasonOpen = expandedSeasonKey === sKey;
                          const seasonActiveCount = seasonGroup.sources.filter(
                            (s) => s.isActive
                          ).length;

                          return (
                            <div
                              key={sKey}
                              className="rounded-xl border border-white/[0.08] bg-[#12151C] overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSeasonKey((prev) =>
                                    prev === sKey ? null : sKey
                                  )
                                }
                                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-white/[0.03] transition-colors"
                              >
                                <div className="flex items-center gap-2.5">
                                  {isSeasonOpen ? (
                                    <FolderOpen className="h-4 w-4 text-amber-400 shrink-0" />
                                  ) : (
                                    <Folder className="h-4 w-4 text-emerald-400 shrink-0" />
                                  )}
                                  <span className="text-xs font-bold text-white">
                                    Temporada {seasonGroup.seasonNumber}
                                  </span>
                                  <span className="text-[11px] text-slate-400 tabular-nums">
                                    ({seasonGroup.sources.length} episódio(s) ·{' '}
                                    {seasonActiveCount} ativo(s))
                                  </span>
                                </div>
                                {isSeasonOpen ? (
                                  <ChevronDown className="h-4 w-4 text-slate-400" />
                                ) : (
                                  <ChevronRight className="h-4 w-4 text-slate-400" />
                                )}
                              </button>

                              {/* Episodes ONLY displayed when this Season is selected */}
                              {isSeasonOpen && (
                                <div className="border-t border-white/[0.06] bg-[#0A0D13] p-3 space-y-2">
                                  {seasonGroup.sources.map((src) =>
                                    renderSourceRow(src, true)
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {folder.generalSources.length > 0 && (
                          <div className="space-y-2 pt-1">
                            <p className="text-[11px] font-semibold text-slate-400 px-1">
                              Fontes Gerais da Série
                            </p>
                            {folder.generalSources.map((src) =>
                              renderSourceRow(src, false)
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Edit Existing Source Modal */}
      {editingSource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#12151C] p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-blue-400 font-semibold text-sm">
                <Edit3 className="h-4 w-4" />
                <span>Atualizar Fonte: {editingSource.mediaTitle}</span>
              </div>
              <button
                type="button"
                onClick={() => setEditingSource(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="block text-slate-300 font-medium">URL da Fonte</label>
                <input
                  type="url"
                  required
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-white font-mono text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>

              {(editingSource.mediaType === 'series' ||
                editingSource.mediaType === 'anime') && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-white/10 bg-[#090B10] p-3">
                  <div className="space-y-1">
                    <label className="block text-slate-400">Temporada</label>
                    <input
                      type="number"
                      min={1}
                      value={editSeasonNum}
                      onChange={(e) => setEditSeasonNum(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#12151C] px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-slate-400">Episódio</label>
                    <input
                      type="number"
                      min={1}
                      value={editEpisodeNum}
                      onChange={(e) => setEditEpisodeNum(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#12151C] px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-slate-400">Título do Ep. (opcional)</label>
                    <input
                      type="text"
                      value={editEpisodeTitle}
                      onChange={(e) => setEditEpisodeTitle(e.target.value)}
                      placeholder="Ex: Episódio 1"
                      className="w-full rounded-lg border border-white/10 bg-[#12151C] px-3 py-2 text-white"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="block text-slate-400">Qualidade</label>
                  <select
                    value={editQuality}
                    onChange={(e) => setEditQuality(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-white"
                  >
                    <option value="4K">4K</option>
                    <option value="1080p">1080p</option>
                    <option value="720p">720p</option>
                    <option value="540p">540p</option>
                    <option value="480p">480p</option>
                    <option value="360p">360p</option>
                    <option value="240p">240p</option>
                    <option value="Auto">Auto</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-slate-400">Idioma</label>
                  <select
                    value={editLanguage}
                    onChange={(e) => setEditLanguage(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-white"
                  >
                    <option value="PT-PT">PT-PT</option>
                    <option value="PT-BR">PT-BR</option>
                    <option value="EN">EN</option>
                    <option value="JP">JP</option>
                    <option value="Dual Audio">Dual Audio</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-slate-400">Áudio</label>
                  <select
                    value={editAudioType}
                    onChange={(e) => setEditAudioType(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-white"
                  >
                    <option value="Legendado">Legendado</option>
                    <option value="Dublado">Dublado</option>
                    <option value="Original">Original</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-slate-400">Formato</label>
                  <select
                    value={editFormat}
                    onChange={(e) => setEditFormat(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-white"
                  >
                    <option value="mp4">MP4</option>
                    <option value="m3u8">M3U8 (HLS)</option>
                    <option value="embed">Embed</option>
                    <option value="webm">WebM</option>
                    <option value="mkv">MKV</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editIsActive}
                  onChange={(e) => setEditIsActive(e.target.checked)}
                  className="rounded border-white/20 bg-[#090B10] accent-blue-500"
                />
                Fonte ativa e visível para os utilizadores
              </label>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSource(null)}
                  className="rounded-xl border border-white/10 bg-[#090B10] px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Guardar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Series/Anime / Add New Episode or Link Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-xl rounded-2xl border border-white/15 bg-[#12151C] p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
                <Layers className="h-4 w-4" />
                <span>Atualizar Conteúdo / Adicionar Novos Links</span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdd} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="block text-slate-300 font-medium">
                  Selecionar Filme, Série ou Anime
                </label>
                <select
                  value={targetMediaId}
                  onChange={(e) => setTargetMediaId(Number(e.target.value))}
                  required
                  className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-white focus:border-blue-500 focus:outline-none"
                >
                  {catalogMedia.map((m) => (
                    <option key={m.id} value={m.id}>
                      [{m.mediaType.toUpperCase()}] {m.title}
                    </option>
                  ))}
                </select>
              </div>

              {isSelectedAddEpisodic && (
                <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#090B10] p-1">
                  <button
                    type="button"
                    onClick={() => setAddMode('single')}
                    className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-colors ${
                      addMode === 'single'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    1 Episódio / Link
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddMode('batch')}
                    className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-colors ${
                      addMode === 'batch'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Vários Episódios (Temporada)
                  </button>
                </div>
              )}

              {isSelectedAddEpisodic && addMode === 'single' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="block text-slate-400">Temporada</label>
                    <input
                      type="number"
                      min={1}
                      value={addSeasonNum}
                      onChange={(e) => setAddSeasonNum(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-slate-400">Episódio</label>
                    <input
                      type="number"
                      min={1}
                      value={addEpNum}
                      onChange={(e) => setAddEpNum(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-slate-400">Título (opcional)</label>
                    <input
                      type="text"
                      value={addEpTitle}
                      onChange={(e) => setAddEpTitle(e.target.value)}
                      placeholder="Ex: Novo Episódio"
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-white"
                    />
                  </div>
                </div>
              )}

              {(!isSelectedAddEpisodic || addMode === 'single') && (
                <div className="space-y-1">
                  <label className="block text-slate-300 font-medium">
                    URL da Fonte (.mp4, .m3u8 ou Embed)
                  </label>
                  <input
                    type="url"
                    required
                    value={addSingleUrl}
                    onChange={(e) => setAddSingleUrl(e.target.value)}
                    placeholder="https://exemplo.com/episodio.mp4"
                    className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-white font-mono focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}

              {isSelectedAddEpisodic && addMode === 'batch' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-slate-400">Temporada</label>
                      <input
                        type="number"
                        min={1}
                        value={addSeasonNum}
                        onChange={(e) => setAddSeasonNum(e.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-400">Episódio inicial</label>
                      <input
                        type="number"
                        min={1}
                        value={addStartEp}
                        onChange={(e) => setAddStartEp(e.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-slate-300 font-medium">
                      Links dos Episódios (um por linha, ou "Ep | URL")
                    </label>
                    <textarea
                      rows={6}
                      required
                      value={addBatchText}
                      onChange={(e) => setAddBatchText(e.target.value)}
                      placeholder={'https://servidor.com/s02e01.mp4\nhttps://servidor.com/s02e02.mp4\n3 | https://servidor.com/ep3.m3u8'}
                      className="w-full rounded-xl border border-white/10 bg-[#090B10] p-3 font-mono text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-slate-400">Qualidade</label>
                  <select
                    value={addQuality}
                    onChange={(e) => setAddQuality(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-white"
                  >
                    <option value="4K">4K</option>
                    <option value="1080p">1080p</option>
                    <option value="720p">720p</option>
                    <option value="540p">540p</option>
                    <option value="480p">480p</option>
                    <option value="360p">360p</option>
                    <option value="240p">240p</option>
                    <option value="Auto">Auto</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-slate-400">Idioma</label>
                  <select
                    value={addLanguage}
                    onChange={(e) => setAddLanguage(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-white"
                  >
                    <option value="PT-PT">PT-PT</option>
                    <option value="PT-BR">PT-BR</option>
                    <option value="EN">EN</option>
                    <option value="JP">JP</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-slate-400">Áudio</label>
                  <select
                    value={addAudioType}
                    onChange={(e) => setAddAudioType(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-white"
                  >
                    <option value="Legendado">Legendado</option>
                    <option value="Dublado">Dublado</option>
                    <option value="Original">Original</option>
                  </select>
                </div>
              </div>

              {isSelectedAddEpisodic && (
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addOverwrite}
                    onChange={(e) => setAddOverwrite(e.target.checked)}
                    className="rounded border-white/20 bg-[#090B10] accent-blue-500"
                  />
                  Substituir o link existente se o episódio já existir (desative para adicionar fonte alternativa)
                </label>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-xl border border-white/10 bg-[#090B10] px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAdd}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  {savingAdd && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Guardar e Atualizar Site
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal when removing a source */}
      {sourceToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#12151C] p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5 text-rose-400 font-semibold text-sm">
                <AlertTriangle className="h-5 w-5" />
                <span>Confirmar Remoção da Fonte</span>
              </div>
              <button
                type="button"
                onClick={() => setSourceToDelete(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
              <p>
                Tem a certeza que deseja remover esta fonte de{' '}
                <strong className="text-white">{sourceToDelete.mediaTitle}</strong>?
              </p>
              <div className="rounded-xl border border-white/10 bg-[#090B10] p-3 font-mono text-[11px] text-slate-400 truncate">
                {sourceToDelete.url}
              </div>
              <p className="text-slate-400 text-[11px]">
                Esta ação é irreversível. O player deixará de usar este link para reprodução.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setSourceToDelete(null)}
                className="rounded-xl border border-white/10 bg-[#090B10] px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 transition-all"
              >
                Não, Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-rose-600/30 hover:bg-rose-500 active:scale-95 disabled:opacity-50 transition-all"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Sim, Remover Fonte
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete All Confirmation Modal */}
      {confirmDeleteAll && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-fadeIn">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#12151C] p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5 text-rose-400 font-semibold text-sm">
                <AlertTriangle className="h-5 w-5" />
                <span>Confirmar Remoção de TODAS as Fontes</span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
              <p>
                Tem a certeza absoluta que deseja remover <strong className="text-white">TODAS as {sources.length} fontes</strong> cadastradas no sistema?
              </p>
              <p className="text-rose-300 text-[11px]">
                Esta ação apagará todas as fontes de reprodução e redefinirá o catálogo. Esta operação não pode ser desfeita.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={deletingAll}
                onClick={() => setConfirmDeleteAll(false)}
                className="rounded-xl border border-white/10 bg-[#090B10] px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 transition-all"
              >
                Não, Cancelar
              </button>
              <button
                type="button"
                disabled={deletingAll}
                onClick={handleDeleteAllSources}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-rose-600/30 hover:bg-rose-500 active:scale-95 disabled:opacity-50 transition-all"
              >
                {deletingAll && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Sim, Remover Todas as Fontes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
