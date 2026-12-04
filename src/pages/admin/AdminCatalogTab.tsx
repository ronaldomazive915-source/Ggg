import React, { useState } from 'react';
import {
  AlertTriangle,
  Download,
  Film,
  Loader2,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { MediaItem } from '../../types/vagaplay';

interface AdminCatalogTabProps {
  mediaList: MediaItem[];
  tmdbConfigured: boolean;
  onRefreshAll: () => void;
  onWatchMedia?: (mediaItemId: number) => void;
}

interface SearchCandidate {
  source: 'tmdb' | 'local';
  tmdbId: number | null;
  imdbId: string | null;
  title: string;
  originalTitle: string;
  mediaType: 'movie' | 'series' | 'anime';
  releaseYear: number | null;
  synopsis: string;
  posterUrl: string;
  backdropUrl: string;
  genres: string[];
  language: string;
  country: string;
  alreadyInLibraryId: number | null;
}

export const AdminCatalogTab: React.FC<AdminCatalogTabProps> = ({
  mediaList,
  tmdbConfigured,
  onRefreshAll,
  onWatchMedia,
}) => {
  const { authFetch } = useAuth();
  const [mode, setMode] = useState<'auto' | 'manual'>('auto');

  // TMDB / IMDb Auto search
  const [searchQ, setSearchQ] = useState('');
  const [searchType, setSearchType] = useState<'movie' | 'series' | 'anime'>('movie');
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<SearchCandidate[]>([]);
  const [importSeasons, setImportSeasons] = useState(true);

  // Manual Creation Form
  const [title, setTitle] = useState('');
  const [originalTitle, setOriginalTitle] = useState('');
  const [mediaType, setMediaType] = useState<'movie' | 'series' | 'anime'>('movie');
  const [releaseYear, setReleaseYear] = useState('2025');
  const [posterUrl, setPosterUrl] = useState('');
  const [backdropUrl, setBackdropUrl] = useState('');
  const [synopsis, setSynopsis] = useState('');
  const [genresText, setGenresText] = useState('');
  const [language, setLanguage] = useState('PT-PT');
  const [country, setCountry] = useState('Portugal');
  const [tmdbId, setTmdbId] = useState('');
  const [imdbId, setImdbId] = useState('');
  const [status, setStatus] = useState('active');
  const [visibility, setVisibility] = useState('public');
  const [downloadEnabled, setDownloadEnabled] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [dupConflict, setDupConflict] = useState<MediaItem | null>(null);

  // Season / Episode manager modal state
  const [managingMediaId, setManagingMediaId] = useState<number | null>(null);
  const [newSeasonNum, setNewSeasonNum] = useState('1');
  const [newSeasonTitle, setNewSeasonTitle] = useState('Temporada 1');
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('');
  const [newEpNum, setNewEpNum] = useState('1');
  const [newEpTitle, setNewEpTitle] = useState('');

  const managingMedia = mediaList.find((m) => m.id === managingMediaId) || null;

  const handleSearchMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQ.trim()) return;
    setSearching(true);
    setFeedback(null);
    try {
      const resp = await authFetch(
        `/api/admin/metadata/search?q=${encodeURIComponent(
          searchQ.trim()
        )}&type=${searchType}`
      );
      const data = await resp.json();
      setCandidates(data.results || []);
    } finally {
      setSearching(false);
    }
  };

  const handleImportCandidate = async (c: SearchCandidate) => {
    setSubmitting(true);
    setFeedback(null);
    setDupConflict(null);
    try {
      const resp = await authFetch('/api/admin/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: c.title,
          originalTitle: c.originalTitle,
          mediaType: c.mediaType,
          releaseYear: c.releaseYear,
          synopsis: c.synopsis,
          genres: c.genres,
          language: c.language,
          country: c.country,
          posterUrl: c.posterUrl,
          backdropUrl: c.backdropUrl,
          tmdbId: c.tmdbId,
          imdbId: c.imdbId,
          status: 'active',
          visibility: 'public',
          downloadEnabled: true,
          importTmdbSeasons: importSeasons,
        }),
      });
      const data = await resp.json();
      if (resp.status === 409) {
        setDupConflict(data.existingItem);
        setFeedback({ type: 'err', text: data.error });
      } else if (!resp.ok) {
        setFeedback({ type: 'err', text: data.error || 'Erro ao importar.' });
      } else {
        setFeedback({
          type: 'ok',
          text: `"${data.item.title}" adicionado à biblioteca.`,
        });
        onRefreshAll();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualCreate = async (e: React.FormEvent, forceCreate = false) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    setDupConflict(null);
    try {
      const resp = await authFetch('/api/admin/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          originalTitle,
          mediaType,
          releaseYear: releaseYear ? Number(releaseYear) : null,
          posterUrl,
          backdropUrl,
          synopsis,
          genres: genresText
            .split(',')
            .map((g) => g.trim())
            .filter(Boolean),
          language,
          country,
          tmdbId: tmdbId ? Number(tmdbId) : null,
          imdbId: imdbId || null,
          status,
          visibility,
          downloadEnabled,
          forceCreate,
        }),
      });
      const data = await resp.json();
      if (resp.status === 409) {
        setDupConflict(data.existingItem);
        setFeedback({ type: 'err', text: data.error });
      } else if (!resp.ok) {
        setFeedback({ type: 'err', text: data.error || 'Erro ao guardar.' });
      } else {
        setFeedback({
          type: 'ok',
          text: `"${data.item.title}" criado com sucesso.`,
        });
        setTitle('');
        setOriginalTitle('');
        setSynopsis('');
        onRefreshAll();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const toggleMediaDownload = async (item: MediaItem) => {
    await authFetch(`/api/admin/media/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ downloadEnabled: !item.downloadEnabled }),
    });
    onRefreshAll();
  };

  const toggleMediaStatus = async (item: MediaItem) => {
    const nextStatus = item.status === 'active' ? 'draft' : 'active';
    await authFetch(`/api/admin/media/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    onRefreshAll();
  };

  const deleteMedia = async (id: number) => {
    await authFetch(`/api/admin/media/${id}`, { method: 'DELETE' });
    if (managingMediaId === id) setManagingMediaId(null);
    onRefreshAll();
  };

  const handleAddSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingMedia) return;
    const resp = await authFetch(`/api/admin/media/${managingMedia.id}/seasons`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        seasonNumber: Number(newSeasonNum),
        title: newSeasonTitle,
      }),
    });
    if (resp.ok) {
      onRefreshAll();
    }
  };

  const handleAddEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingMedia || !selectedSeasonId) return;
    const resp = await authFetch(`/api/admin/media/${managingMedia.id}/episodes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        seasonId: Number(selectedSeasonId),
        episodeNumber: Number(newEpNum),
        title: newEpTitle || `Episódio ${newEpNum}`,
      }),
    });
    if (resp.ok) {
      setNewEpTitle('');
      setNewEpNum(String(Number(newEpNum) + 1));
      onRefreshAll();
    }
  };

  const toggleEpisodeField = async (
    epId: number,
    patch: Record<string, unknown>
  ) => {
    await authFetch(`/api/admin/episodes/${epId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    onRefreshAll();
  };

  return (
    <div className="space-y-8">
      {/* Add Content Modes */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Adicionar Filmes, Séries & Animes
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Pesquisa automática via TMDB/IMDb ou criação manual completa com proteção antiduplicação.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0D11] p-1">
            <button
              type="button"
              onClick={() => setMode('auto')}
              className={`rounded px-3 py-1.5 text-xs font-medium ${
                mode === 'auto'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Adição Automática (TMDB/IMDb)
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`rounded px-3 py-1.5 text-xs font-medium ${
                mode === 'manual'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Adição Manual
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs ${
              feedback.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {dupConflict && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Duplicação detetada com <strong>{dupConflict.title}</strong> (#{dupConflict.id}).
              </span>
            </div>
            {mode === 'manual' && (
              <button
                type="button"
                onClick={(e) => handleManualCreate(e, true)}
                className="rounded-lg border border-amber-400/50 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/20"
              >
                Criar mesmo assim
              </button>
            )}
          </div>
        )}

        {mode === 'auto' ? (
          <div className="space-y-4">
            {!tmdbConfigured && (
              <p className="text-xs text-amber-300/90">
                Nota: Defina a variável de ambiente <code className="font-mono">TMDB_API_KEY</code> nos Secrets do servidor para resultados TMDB externos ao vivo. A pesquisa local por título, TMDB ID e IMDb ID continua ativa.
              </p>
            )}
            <form onSubmit={handleSearchMetadata} className="flex flex-wrap gap-3">
              <select
                value={searchType}
                onChange={(e) =>
                  setSearchType(e.target.value as 'movie' | 'series' | 'anime')
                }
                className="rounded-xl border border-white/10 bg-[#0B0D11] px-3 py-2.5 text-xs text-white"
              >
                <option value="movie">Filme</option>
                <option value="series">Série</option>
                <option value="anime">Anime</option>
              </select>
              <div className="relative flex-1 min-w-[220px]">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Nome, TMDB ID ou IMDb ID (ex: tt0499549)..."
                  className="w-full rounded-xl border border-white/10 bg-[#0B0D11] pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
              >
                {searching && <Loader2 className="h-4 w-4 animate-spin" />}
                Pesquisar
              </button>
            </form>

            <label className="inline-flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={importSeasons}
                onChange={(e) => setImportSeasons(e.target.checked)}
                className="accent-amber-500"
              />
              Importar automaticamente temporadas e episódios do TMDB (séries/animes)
            </label>

            {candidates.length > 0 && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                {candidates.map((c, idx) => (
                  <div
                    key={`${c.source}-${c.tmdbId}-${idx}`}
                    className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#0B0D11] p-4 space-y-3"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-white">{c.title}</p>
                      <p className="text-xs text-slate-400 tabular-nums">
                        {c.mediaType} · {c.releaseYear || '—'} ·{' '}
                        {c.tmdbId ? `TMDB ${c.tmdbId}` : c.imdbId || 'Local'}
                      </p>
                      <p className="text-xs text-slate-500 line-clamp-2">
                        {c.synopsis}
                      </p>
                    </div>
                    {c.alreadyInLibraryId ? (
                      <span className="text-xs font-medium text-emerald-400">
                        Já existe na biblioteca (#{c.alreadyInLibraryId})
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => handleImportCandidate(c)}
                        className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500 hover:text-slate-950 transition-colors"
                      >
                        Adicionar à Biblioteca
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={(e) => handleManualCreate(e, false)} className="grid sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Título *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Título Original</label>
              <input
                type="text"
                value={originalTitle}
                onChange={(e) => setOriginalTitle(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Tipo</label>
              <select
                value={mediaType}
                onChange={(e) =>
                  setMediaType(e.target.value as 'movie' | 'series' | 'anime')
                }
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
              >
                <option value="movie">Filme</option>
                <option value="series">Série</option>
                <option value="anime">Anime</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Ano</label>
              <input
                type="number"
                value={releaseYear}
                onChange={(e) => setReleaseYear(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">URL do Poster</label>
              <input
                type="text"
                value={posterUrl}
                onChange={(e) => setPosterUrl(e.target.value)}
                placeholder="/uploads/images/... ou https://..."
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">URL da Capa (Backdrop)</label>
              <input
                type="text"
                value={backdropUrl}
                onChange={(e) => setBackdropUrl(e.target.value)}
                placeholder="/uploads/images/... ou https://..."
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Géneros (separados por vírgula)</label>
              <input
                type="text"
                value={genresText}
                onChange={(e) => setGenresText(e.target.value)}
                placeholder="Ação, Drama, Sci-Fi"
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Idioma</label>
              <input
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">País</label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">TMDB ID (opcional)</label>
              <input
                type="number"
                value={tmdbId}
                onChange={(e) => setTmdbId(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">IMDb ID (opcional)</label>
              <input
                type="text"
                value={imdbId}
                onChange={(e) => setImdbId(e.target.value)}
                placeholder="tt..."
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 font-mono text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1">Estado</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-2.5 py-2 text-white"
                >
                  <option value="active">Ativo</option>
                  <option value="draft">Rascunho</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Visibilidade</label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-2.5 py-2 text-white"
                >
                  <option value="public">Público</option>
                  <option value="private">Privado</option>
                  <option value="unlisted">Não listado</option>
                </select>
              </div>
            </div>

            <div className="sm:col-span-3">
              <label className="block text-slate-400 mb-1">Sinopse</label>
              <textarea
                rows={2}
                value={synopsis}
                onChange={(e) => setSynopsis(e.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white resize-none"
              />
            </div>

            <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={downloadEnabled}
                  onChange={(e) => setDownloadEnabled(e.target.checked)}
                  className="accent-amber-500"
                />
                Autorizar downloads neste título
              </label>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Plus className="h-4 w-4" />
                Guardar Conteúdo
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Media Library Table */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08]">
          <h3 className="font-display text-base font-semibold text-white">
            Catálogo Completo ({mediaList.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/[0.06] text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Título</th>
                <th className="px-4 py-3 font-medium">Tipo · Ano</th>
                <th className="px-4 py-3 font-medium">TMDB / IMDb</th>
                <th className="px-4 py-3 font-medium">Fontes / Eps</th>
                <th className="px-4 py-3 font-medium">Download</th>
                <th className="px-4 py-3 font-medium text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {mediaList.map((m) => (
                <tr key={m.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3 font-medium text-white">
                    <div className="flex items-center gap-2.5">
                      {m.posterUrl && (
                        <img
                          src={m.posterUrl}
                          alt={m.title}
                          className="h-10 w-7 rounded object-cover border border-white/10 shrink-0"
                        />
                      )}
                      <div>
                        <span>{m.title}</span>
                        <span className="ml-2 text-slate-500">({m.visibility})</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-300 tabular-nums">
                    {m.mediaType} · {m.releaseYear || '—'}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-400">
                    {m.tmdbId || '—'} / {m.imdbId || '—'}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-300">
                    <div>
                      <span
                        className={
                          (m.sources?.filter((s) => s.isActive).length || 0) > 0
                            ? 'text-emerald-400 font-medium'
                            : 'text-amber-400 font-medium'
                        }
                      >
                        {m.sources?.filter((s) => s.isActive).length || 0} ativa(s)
                      </span>
                      {(m.sources?.length || 0) >
                        (m.sources?.filter((s) => s.isActive).length || 0) && (
                        <span className="text-slate-500">
                          {' '}
                          / {m.sources?.length || 0} total
                        </span>
                      )}
                      {m.mediaType !== 'movie' &&
                        ` · ${m.episodes?.length || 0} ep(s)`}
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleMediaStatus(m)}
                      className={`mt-1 text-[11px] font-medium ${
                        m.status === 'active' ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {m.status === 'active' ? 'Publicado (Ativo)' : 'Rascunho (clique p/ ativar)'}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleMediaDownload(m)}
                      className={`inline-flex items-center gap-1 font-medium ${
                        m.downloadEnabled ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      <Download className="h-3.5 w-3.5" />
                      {m.downloadEnabled ? 'Permitido' : 'Bloqueado'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right space-x-3 whitespace-nowrap">
                    {onWatchMedia && (
                      <button
                        type="button"
                        onClick={() => onWatchMedia(m.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2.5 py-1 text-amber-300 hover:bg-amber-500 hover:text-slate-950 font-medium transition-colors"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        Assistir
                      </button>
                    )}
                    {m.mediaType !== 'movie' && (
                      <button
                        type="button"
                        onClick={() => {
                          setManagingMediaId(m.id);
                          setSelectedSeasonId(
                            m.seasons?.[0]?.id ? String(m.seasons[0].id) : ''
                          );
                        }}
                        className="text-amber-400 hover:text-amber-300 font-medium"
                      >
                        Temporadas & Eps
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteMedia(m.id)}
                      className="text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5 inline" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Series & Anime Season/Episode Manager */}
      {managingMedia && (
        <section className="rounded-2xl border border-amber-500/30 bg-[#12151C] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Film className="h-5 w-5 text-amber-400" />
              <h3 className="font-display text-base font-semibold text-white">
                Gestão de Temporadas & Episódios — {managingMedia.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setManagingMediaId(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Fechar
            </button>
          </div>

          <div className="grid md:grid-cols-2 gap-6 text-xs">
            <form onSubmit={handleAddSeason} className="space-y-3 rounded-xl border border-white/10 bg-[#0B0D11] p-4">
              <p className="font-semibold text-white">Adicionar Temporada Manual</p>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  min={1}
                  value={newSeasonNum}
                  onChange={(e) => setNewSeasonNum(e.target.value)}
                  placeholder="Nº"
                  className="rounded-lg border border-white/10 bg-[#12151C] px-3 py-2 text-white tabular-nums"
                />
                <input
                  type="text"
                  value={newSeasonTitle}
                  onChange={(e) => setNewSeasonTitle(e.target.value)}
                  placeholder="Título da temporada"
                  className="col-span-2 rounded-lg border border-white/10 bg-[#12151C] px-3 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-3.5 py-1.5 font-semibold text-slate-950"
              >
                Criar Temporada
              </button>
            </form>

            <form onSubmit={handleAddEpisode} className="space-y-3 rounded-xl border border-white/10 bg-[#0B0D11] p-4">
              <p className="font-semibold text-white">Adicionar Episódio Manual</p>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={selectedSeasonId}
                  onChange={(e) => setSelectedSeasonId(e.target.value)}
                  className="rounded-lg border border-white/10 bg-[#12151C] px-2 py-2 text-white"
                >
                  <option value="">Temporada...</option>
                  {(managingMedia.seasons || []).map((s) => (
                    <option key={s.id} value={s.id}>
                      T{s.seasonNumber}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={newEpNum}
                  onChange={(e) => setNewEpNum(e.target.value)}
                  placeholder="Ep Nº"
                  className="rounded-lg border border-white/10 bg-[#12151C] px-3 py-2 text-white tabular-nums"
                />
                <input
                  type="text"
                  value={newEpTitle}
                  onChange={(e) => setNewEpTitle(e.target.value)}
                  placeholder="Título do episódio"
                  className="rounded-lg border border-white/10 bg-[#12151C] px-3 py-2 text-white"
                />
              </div>
              <button
                type="submit"
                disabled={!selectedSeasonId}
                className="rounded-lg bg-amber-500 px-3.5 py-1.5 font-semibold text-slate-950 disabled:opacity-50"
              >
                Criar Episódio
              </button>
            </form>
          </div>

          <div className="space-y-4">
            {(managingMedia.seasons && managingMedia.seasons.length > 0 ? managingMedia.seasons : [{ id: 0, seasonNumber: 1, title: 'Temporada 1' }]).map((season) => {
              const seasonEps = (managingMedia.episodes || []).filter((e) => e.seasonNumber === season.seasonNumber);
              return (
                <div key={season.id} className="rounded-xl border border-white/10 bg-[#0B0D11] overflow-hidden">
                  <div className="bg-white/[0.04] px-4 py-3 flex items-center justify-between border-b border-white/[0.06]">
                    <h4 className="font-display font-semibold text-white text-sm">
                      {season.title || `Temporada ${season.seasonNumber}`}
                    </h4>
                    <span className="text-xs text-slate-400 font-mono">
                      {seasonEps.length} episódio(s)
                    </span>
                  </div>
                  <div className="divide-y divide-white/[0.06] text-xs">
                    {seasonEps.length === 0 ? (
                      <div className="px-4 py-3 text-slate-500">Nenhum episódio cadastrado nesta temporada.</div>
                    ) : (
                      seasonEps.map((ep) => (
                        <div key={ep.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                          <span className="font-medium text-white">
                            <span className="font-mono text-amber-400 mr-2">
                              E{ep.episodeNumber}
                            </span>
                            {ep.title}
                          </span>
                          <div className="flex items-center gap-4">
                            <button
                              type="button"
                              onClick={() => toggleEpisodeField(ep.id, { isActive: !ep.isActive })}
                              className={ep.isActive ? 'text-emerald-400' : 'text-slate-500'}
                            >
                              {ep.isActive ? 'Ativo' : 'Desativado'}
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleEpisodeField(ep.id, { downloadEnabled: !ep.downloadEnabled })}
                              className={ep.downloadEnabled ? 'text-sky-400' : 'text-slate-500'}
                            >
                              {ep.downloadEnabled ? 'Download ON' : 'Download OFF'}
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
