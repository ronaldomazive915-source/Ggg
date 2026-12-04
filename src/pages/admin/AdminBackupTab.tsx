import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  CheckSquare,
  Download,
  FileArchive,
  Film,
  FolderArchive,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Tv,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface AdminBackupTabProps {
  onRefreshAll: () => void;
}

interface BackupSummaryItem {
  id: number;
  title: string;
  mediaType: 'movie' | 'series' | 'anime';
  releaseYear: number | null;
  posterUrl: string;
  tmdbId: number | null;
  linksCount: number;
  seasonsCount: number;
  episodesCount: number;
}

interface InspectedZipItem {
  key: string;
  title: string;
  mediaType: 'movie' | 'series' | 'anime';
  releaseYear: number | null;
  tmdbId: number | null;
  seasonsCount: number;
  episodesCount: number;
  linksCount: number;
  sampleUrl: string;
}

interface InspectedZipResult {
  format: 'vagafilme_structured' | 'zip_links_scan';
  totalTitles: number;
  totalLinks: number;
  counts: {
    movie: number;
    series: number;
    anime: number;
  };
  items: InspectedZipItem[];
}

interface ImportReport {
  createdMedia: number;
  matchedMedia: number;
  createdSeasons: number;
  createdEpisodes: number;
  addedLinks: number;
  skippedDuplicates: number;
}

const TYPE_LABELS: Record<'movie' | 'series' | 'anime', string> = {
  movie: 'Filme',
  series: 'Série',
  anime: 'Anime',
};

export const AdminBackupTab: React.FC<AdminBackupTabProps> = ({
  onRefreshAll,
}) => {
  const { authFetch } = useAuth();

  // Export state
  const [items, setItems] = useState<BackupSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series' | 'anime'>('all');
  const [searchQ, setSearchQ] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);

  // Import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedZipFile, setSelectedZipFile] = useState<File | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [inspected, setInspected] = useState<InspectedZipResult | null>(null);
  const [selectedImportKeys, setSelectedImportKeys] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importReport, setImportReport] = useState<ImportReport | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setExportError(null);
    try {
      const resp = await authFetch('/api/admin/backup/summary');
      const data = await resp.json();
      if (!resp.ok) {
        setExportError(data.error || 'Erro ao carregar links disponíveis.');
      } else {
        setItems(Array.isArray(data.items) ? data.items : []);
      }
    } catch {
      setExportError('Erro de ligação ao carregar links para backup.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const filteredItems = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== 'all' && item.mediaType !== typeFilter) return false;
      if (q && !item.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, searchQ, typeFilter]);

  const categoryTotals = useMemo(() => {
    const counts = {
      allTitles: items.length,
      allLinks: 0,
      movieTitles: 0,
      movieLinks: 0,
      seriesTitles: 0,
      seriesLinks: 0,
      animeTitles: 0,
      animeLinks: 0,
    };
    for (const item of items) {
      counts.allLinks += item.linksCount;
      if (item.mediaType === 'movie') {
        counts.movieTitles += 1;
        counts.movieLinks += item.linksCount;
      } else if (item.mediaType === 'series') {
        counts.seriesTitles += 1;
        counts.seriesLinks += item.linksCount;
      } else {
        counts.animeTitles += 1;
        counts.animeLinks += item.linksCount;
      }
    }
    return counts;
  }, [items]);

  const selectedStats = useMemo(() => {
    let titlesCount = 0;
    let linksCount = 0;
    for (const item of items) {
      if (selectedIds.has(item.id)) {
        titlesCount += 1;
        linksCount += item.linksCount;
      }
    }
    return { titlesCount, linksCount };
  }, [items, selectedIds]);

  const toggleItem = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const item of filteredItems) next.add(item.id);
      return next;
    });
  };

  const selectByCategory = (type: 'all' | 'movie' | 'series' | 'anime') => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const item of items) {
        if (type === 'all' || item.mediaType === type) {
          next.add(item.id);
        }
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleDownloadBackupZip = async () => {
    if (selectedIds.size === 0) return;
    setExporting(true);
    setExportError(null);
    setExportSuccess(null);

    try {
      const resp = await authFetch('/api/admin/backup/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mediaIds: Array.from(selectedIds) }),
      });

      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.error || 'Falha ao gerar backup ZIP.');
      }

      const blob = await resp.blob();
      const dateTag = new Date().toISOString().slice(0, 10);
      const fileName = `vagafilme-backup-links-${dateTag}.zip`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);

      setExportSuccess(
        `Backup ZIP descarregado com ${selectedStats.linksCount} link(s) de ${selectedStats.titlesCount} título(s).`
      );
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Erro ao exportar backup ZIP.'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleSelectZipFile = async (file: File | null) => {
    setSelectedZipFile(file);
    setInspected(null);
    setImportError(null);
    setImportReport(null);
    setSelectedImportKeys(new Set());

    if (!file) return;

    setInspecting(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const resp = await authFetch('/api/admin/backup/inspect', {
        method: 'POST',
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Não foi possível analisar o arquivo ZIP.');
      }

      const parsed = data as InspectedZipResult;
      setInspected(parsed);
      setSelectedImportKeys(new Set(parsed.items.map((it) => it.key)));
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Erro ao ler o arquivo ZIP.'
      );
    } finally {
      setInspecting(false);
    }
  };

  const toggleImportKey = (key: string) => {
    setSelectedImportKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleImportZip = async () => {
    if (!selectedZipFile || selectedImportKeys.size === 0) return;
    setImporting(true);
    setImportError(null);
    setImportReport(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedZipFile);
      formData.append(
        'selectedKeys',
        JSON.stringify(Array.from(selectedImportKeys))
      );

      const resp = await authFetch('/api/admin/backup/import', {
        method: 'POST',
        body: formData,
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Erro ao importar links do arquivo ZIP.');
      }

      setImportReport({
        createdMedia: Number(data.createdMedia) || 0,
        matchedMedia: Number(data.matchedMedia) || 0,
        createdSeasons: Number(data.createdSeasons) || 0,
        createdEpisodes: Number(data.createdEpisodes) || 0,
        addedLinks: Number(data.addedLinks) || 0,
        skippedDuplicates: Number(data.skippedDuplicates) || 0,
      });

      await loadSummary();
      onRefreshAll();
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Erro ao importar arquivo ZIP.'
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* EXPORT SECTION */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-400">
              <FolderArchive className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-semibold text-white">
                Exportar Backup de Links (.zip)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                Selecione exatamente os filmes, séries ou animes cujos links adicionados deseja guardar e descarregue um pacote <strong className="text-white">.zip</strong> para o seu telefone ou computador.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadSummary}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B0D11] px-3 py-2 text-xs font-medium text-slate-200 hover:border-white/25 transition-colors self-start sm:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>

        {/* Summary Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0D11] p-3">
            <p className="text-slate-400">Total com Links</p>
            <p className="text-lg font-bold text-white tabular-nums mt-0.5">
              {categoryTotals.allLinks} links
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {categoryTotals.allTitles} título(s)
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0D11] p-3">
            <p className="text-slate-400 flex items-center gap-1">
              <Film className="h-3.5 w-3.5 text-blue-400" /> Filmes
            </p>
            <p className="text-lg font-bold text-white tabular-nums mt-0.5">
              {categoryTotals.movieLinks} links
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {categoryTotals.movieTitles} filme(s)
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0D11] p-3">
            <p className="text-slate-400 flex items-center gap-1">
              <Tv className="h-3.5 w-3.5 text-emerald-400" /> Séries
            </p>
            <p className="text-lg font-bold text-white tabular-nums mt-0.5">
              {categoryTotals.seriesLinks} links
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {categoryTotals.seriesTitles} série(s)
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#0B0D11] p-3">
            <p className="text-slate-400 flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-purple-400" /> Animes
            </p>
            <p className="text-lg font-bold text-white tabular-nums mt-0.5">
              {categoryTotals.animeLinks} links
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {categoryTotals.animeTitles} anime(s)
            </p>
          </div>
        </div>

        {/* Filters & Quick Selection */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'movie', label: 'Filmes' },
                { id: 'series', label: 'Séries' },
                { id: 'anime', label: 'Animes' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  typeFilter === tab.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'border border-white/10 bg-[#0B0D11] text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input
              type="search"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Pesquisar título..."
              className="w-full rounded-xl border border-white/10 bg-[#0B0D11] pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => selectByCategory('all')}
            className="rounded-lg border border-white/10 bg-[#0B0D11] px-2.5 py-1.5 text-slate-200 hover:border-amber-500/40"
          >
            Selecionar Todos
          </button>
          <button
            type="button"
            onClick={selectAllFiltered}
            className="rounded-lg border border-white/10 bg-[#0B0D11] px-2.5 py-1.5 text-slate-200 hover:border-amber-500/40"
          >
            Selecionar Filtrados
          </button>
          <button
            type="button"
            onClick={() => selectByCategory('movie')}
            className="rounded-lg border border-white/10 bg-[#0B0D11] px-2.5 py-1.5 text-slate-200 hover:border-blue-500/40"
          >
            + Todos Filmes
          </button>
          <button
            type="button"
            onClick={() => selectByCategory('series')}
            className="rounded-lg border border-white/10 bg-[#0B0D11] px-2.5 py-1.5 text-slate-200 hover:border-emerald-500/40"
          >
            + Todas Séries
          </button>
          <button
            type="button"
            onClick={() => selectByCategory('anime')}
            className="rounded-lg border border-white/10 bg-[#0B0D11] px-2.5 py-1.5 text-slate-200 hover:border-purple-500/40"
          >
            + Todos Animes
          </button>
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={clearSelection}
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-rose-300 hover:bg-rose-500/20"
            >
              Limpar Seleção
            </button>
          )}
        </div>

        {/* Selectable Titles List */}
        <div className="max-h-[360px] overflow-y-auto divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#0B0D11]">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Nenhum título com links encontrado para esta seleção.
            </div>
          ) : (
            filteredItems.map((item) => {
              const checked = selectedIds.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                    checked ? 'bg-amber-500/10' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {checked ? (
                      <CheckSquare className="h-4 w-4 text-amber-400 shrink-0" />
                    ) : (
                      <Square className="h-4 w-4 text-slate-500 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {TYPE_LABELS[item.mediaType]}
                        {item.releaseYear ? ` · ${item.releaseYear}` : ''}
                        {item.mediaType !== 'movie' && item.seasonsCount > 0
                          ? ` · ${item.seasonsCount} temp. · ${item.episodesCount} ep.`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <span className="rounded-lg border border-white/10 bg-[#12151C] px-2.5 py-1 text-[11px] font-mono font-semibold text-amber-300 tabular-nums shrink-0">
                    {item.linksCount} link{item.linksCount === 1 ? '' : 's'}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {exportError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {exportError}
          </div>
        )}
        {exportSuccess && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{exportSuccess}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
          <p className="text-xs text-slate-300 tabular-nums">
            Selecionado para backup:{' '}
            <strong className="text-white">{selectedStats.titlesCount} título(s)</strong> ·{' '}
            <strong className="text-amber-400">{selectedStats.linksCount} link(s)</strong>
          </p>

          <button
            type="button"
            disabled={selectedStats.titlesCount === 0 || exporting}
            onClick={handleDownloadBackupZip}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Descarregar Backup (.zip)
          </button>
        </div>
      </section>

      {/* IMPORT SECTION */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-4 sm:p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/15 text-blue-400">
            <Archive className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base sm:text-lg font-semibold text-white">
              Importar Backup (.zip) e Organizar Automaticamente
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Carregue qualquer arquivo <strong className="text-white">.zip</strong> exportado ou com ficheiros de links dentro. O sistema reconhece automaticamente filmes, séries, temporadas, episódios e animes e restaura tudo organizado.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            onChange={(e) =>
              void handleSelectZipFile(e.target.files?.[0] || null)
            }
            className="hidden"
          />
          <button
            type="button"
            disabled={inspecting || importing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/15 bg-[#0B0D11] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:border-amber-500/50 transition-colors"
          >
            {inspecting ? (
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
            ) : (
              <Upload className="h-4 w-4 text-amber-400" />
            )}
            {selectedZipFile ? 'Escolher outro arquivo .zip' : 'Selecionar arquivo .zip'}
          </button>

          {selectedZipFile && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
              <FileArchive className="h-4 w-4 text-amber-400" />
              {selectedZipFile.name} (
              {(selectedZipFile.size / 1024).toFixed(1)} KB)
            </span>
          )}
        </div>

        {importError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {importError}
          </div>
        )}

        {inspected && (
          <div className="space-y-4 rounded-xl border border-white/10 bg-[#0B0D11] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-300 space-y-0.5">
                <p className="font-semibold text-white">
                  {inspected.format === 'vagafilme_structured'
                    ? 'Backup Estruturado VagaFilme reconhecido'
                    : 'Links detetados dentro do arquivo ZIP'}
                </p>
                <p className="text-slate-400 tabular-nums">
                  {inspected.totalLinks} link(s) · {inspected.counts.movie} filme(s) ·{' '}
                  {inspected.counts.series} série(s) · {inspected.counts.anime} anime(s)
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedImportKeys(new Set(inspected.items.map((i) => i.key)))
                  }
                  className="rounded-lg border border-white/10 bg-[#12151C] px-2.5 py-1 text-slate-200 hover:border-amber-500/40"
                >
                  Marcar todos
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedImportKeys(new Set())}
                  className="rounded-lg border border-white/10 bg-[#12151C] px-2.5 py-1 text-slate-300 hover:text-white"
                >
                  Limpar
                </button>
              </div>
            </div>

            <div className="max-h-60 overflow-y-auto divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#12151C]">
              {inspected.items.map((it) => {
                const checked = selectedImportKeys.has(it.key);
                return (
                  <button
                    key={it.key}
                    type="button"
                    onClick={() => toggleImportKey(it.key)}
                    className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors ${
                      checked ? 'bg-blue-500/10' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {checked ? (
                        <CheckSquare className="h-4 w-4 text-blue-400 shrink-0" />
                      ) : (
                        <Square className="h-4 w-4 text-slate-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-white truncate">{it.title}</p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          {TYPE_LABELS[it.mediaType]}
                          {it.releaseYear ? ` · ${it.releaseYear}` : ''}
                          {it.mediaType !== 'movie' && it.seasonsCount > 0
                            ? ` · ${it.seasonsCount} temp. · ${it.episodesCount} ep.`
                            : ''}
                        </p>
                      </div>
                    </div>
                    <span className="rounded bg-[#0B0D11] px-2 py-0.5 text-[11px] font-mono text-blue-300 tabular-nums shrink-0">
                      {it.linksCount} link{it.linksCount === 1 ? '' : 's'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                disabled={importing || selectedImportKeys.size === 0}
                onClick={handleImportZip}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
              >
                {importing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                Importar e Organizar no Site ({selectedImportKeys.size})
              </button>
            </div>
          </div>
        )}

        {importReport && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-emerald-300">
                Importação do backup ZIP concluída com sucesso!
              </p>
              <p className="tabular-nums text-emerald-100/90">
                {importReport.addedLinks} link(s) adicionados ·{' '}
                {importReport.createdMedia} novo(s) título(s) ·{' '}
                {importReport.matchedMedia} título(s) existentes atualizados ·{' '}
                {importReport.createdSeasons} temporada(s) ·{' '}
                {importReport.createdEpisodes} episódio(s)
                {importReport.skippedDuplicates > 0
                  ? ` · ${importReport.skippedDuplicates} duplicado(s) ignorado(s)`
                  : ''}
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
