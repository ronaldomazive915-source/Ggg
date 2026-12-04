import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Inbox,
  Loader2,
  PlusCircle,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ContentRequest, MediaItem } from '../../types/vagaplay';

interface AdminRequestsTabProps {
  mediaList: MediaItem[];
  onRefreshAll: () => void;
}

const TYPE_LABELS: Record<string, string> = {
  movie: 'Filme',
  series: 'Série',
  anime: 'Anime',
};

export const AdminRequestsTab: React.FC<AdminRequestsTabProps> = ({
  mediaList,
  onRefreshAll,
}) => {
  const { authFetch } = useAuth();
  const [requests, setRequests] = useState<ContentRequest[]>([]);
  const [recebidoCount, setRecebidoCount] = useState(0);
  const [requestsEnabled, setRequestsEnabled] = useState(true);
  const [togglingReceiving, setTogglingReceiving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<'recent' | 'popular'>('recent');
  const [searchQ, setSearchQ] = useState('');
  const [noteById, setNoteById] = useState<Record<number, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<number | null>(null);

  const loadRequests = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const qs = new URLSearchParams();
        qs.set('status', 'recebido');
        if (searchQ.trim()) qs.set('q', searchQ.trim());
        qs.set('sort', sortBy);
        const resp = await authFetch(`/api/admin/requests?${qs.toString()}`);
        if (resp.ok) {
          const data = await resp.json();
          setRequests(data.requests || []);
          if (typeof data.requestsEnabled === 'boolean') {
            setRequestsEnabled(data.requestsEnabled);
          }
          if (data.counts && typeof data.counts.recebido === 'number') {
            setRecebidoCount(data.counts.recebido);
          } else {
            setRecebidoCount((data.requests || []).length);
          }
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [authFetch, searchQ, sortBy]
  );

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    const id = window.setInterval(() => {
      loadRequests(true);
    }, 20000);
    return () => window.clearInterval(id);
  }, [loadRequests]);

  const toggleReceiving = async () => {
    setTogglingReceiving(true);
    try {
      const next = !requestsEnabled;
      const resp = await authFetch('/api/admin/settings/requests', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      });
      if (resp.ok) {
        setRequestsEnabled(next);
      }
    } finally {
      setTogglingReceiving(false);
    }
  };

  const saveRequestUpdate = async (
    id: number,
    linkedMediaId?: number | null
  ) => {
    setSavingNoteId(id);
    try {
      await authFetch(`/api/admin/requests/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'recebido',
          note: noteById[id] || '',
          linkedMediaId,
        }),
      });
      await loadRequests(true);
      onRefreshAll();
    } finally {
      setSavingNoteId(null);
    }
  };

  const convertToMedia = async (id: number) => {
    const resp = await authFetch(`/api/admin/requests/${id}/create-media`, {
      method: 'POST',
    });
    if (resp.ok) {
      await loadRequests(true);
      onRefreshAll();
    }
  };

  const deleteRequest = async (id: number) => {
    const resp = await authFetch(`/api/admin/requests/${id}`, {
      method: 'DELETE',
    });
    if (resp.ok) {
      await loadRequests(true);
      onRefreshAll();
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Reception Control Header */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
              <Inbox className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-semibold text-white">
                Receção de Solicitações ({recebidoCount})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                Estado único: <span className="text-amber-300 font-medium">Recebido</span>. Assim que uma fonte for adicionada ao título, a solicitação fica automaticamente disponível e desaparece desta lista.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={togglingReceiving}
              onClick={toggleReceiving}
              className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                requestsEnabled
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25'
                  : 'bg-rose-500/15 text-rose-300 border border-rose-500/40 hover:bg-rose-500/25'
              }`}
            >
              {togglingReceiving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {requestsEnabled
                ? 'Receber solicitações: ATIVO'
                : 'Receber solicitações: PAUSADO'}
            </button>

            <button
              type="button"
              onClick={() => loadRequests(false)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B0D11] px-3 py-2 text-xs font-medium text-slate-200 hover:border-white/25 transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          </div>
        </div>
      </div>

      {/* Search + Sort */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300">
          Recebido ({recebidoCount})
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'popular')}
            className="rounded-xl border border-white/10 bg-[#12151C] px-3 py-2 text-xs text-white"
          >
            <option value="recent">Mais recentes</option>
            <option value="popular">Mais pedidos</option>
          </select>

          <div className="relative flex-1 sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input
              type="search"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Filtrar solicitações..."
              className="w-full rounded-xl border border-white/10 bg-[#12151C] pl-9 pr-3 py-2 text-xs text-white"
            />
          </div>
        </div>
      </div>

      {/* Request Cards */}
      <div className="space-y-4">
        {loading && requests.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
          </div>
        ) : requests.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-10 text-center text-sm text-slate-400">
            Nenhuma solicitação pendente no momento.
          </div>
        ) : (
          requests.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-4 sm:p-5 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-base font-semibold text-white">
                      {r.title}
                    </h3>
                    <span className="text-xs text-amber-400 font-semibold tabular-nums">
                      {r.duplicateCount} pedido(s)
                    </span>
                    <span className="rounded-md bg-blue-500/15 border border-blue-500/30 px-2 py-0.5 text-[11px] font-medium text-blue-300">
                      Recebido
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {TYPE_LABELS[r.mediaType] || r.mediaType} · {r.releaseYear || '—'}
                    {r.tmdbId ? ` · TMDB ${r.tmdbId}` : ''}
                    {r.imdbId ? ` · ${r.imdbId}` : ''}
                    {r.seasonNumber ? ` · T${r.seasonNumber}` : ''}
                    {r.episodeNumber ? `E${r.episodeNumber}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Enviado por:{' '}
                    <span className="text-slate-300">
                      {r.requesterEmail || 'Visitante'}
                    </span>{' '}
                    · {new Date(r.createdAt).toLocaleString('pt-PT')}
                  </p>
                  {r.message && (
                    <p className="text-xs text-slate-200 bg-[#0B0D11] border border-white/[0.06] rounded-lg px-3 py-2 mt-1.5">
                      “{r.message}”
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
                  {!r.linkedMediaId && (
                    <button
                      type="button"
                      onClick={() => convertToMedia(r.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      Adicionar à biblioteca
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => deleteRequest(r.id)}
                    aria-label="Eliminar solicitação"
                    title="Eliminar solicitação"
                    className="inline-flex items-center justify-center rounded-lg border border-white/10 bg-[#0B0D11] p-1.5 text-slate-400 hover:border-rose-500/40 hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-white/[0.06]">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={noteById[r.id] || ''}
                    onChange={(e) =>
                      setNoteById((prev) => ({ ...prev, [r.id]: e.target.value }))
                    }
                    placeholder="Nota administrativa opcional..."
                    className="flex-1 rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
                  />
                  <button
                    type="button"
                    disabled={savingNoteId === r.id}
                    onClick={() => saveRequestUpdate(r.id)}
                    className="rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-slate-200 hover:border-amber-500/40 hover:text-white whitespace-nowrap"
                  >
                    Guardar
                  </button>
                </div>
                <select
                  value={r.linkedMediaId || ''}
                  onChange={(e) =>
                    saveRequestUpdate(
                      r.id,
                      e.target.value ? Number(e.target.value) : null
                    )
                  }
                  className="rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-2 text-white"
                >
                  <option value="">Associar a conteúdo existente...</option>
                  {mediaList.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
