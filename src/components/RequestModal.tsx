import React, { useEffect, useState } from 'react';
import { CheckCircle2, Film, Loader2, Sparkles, Tv, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export interface RequestPrefill {
  title: string;
  mediaType?: 'movie' | 'series' | 'anime';
  releaseYear?: number | null;
  tmdbId?: number | null;
  imdbId?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
}

interface RequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  prefill?: RequestPrefill | null;
}

export const RequestModal: React.FC<RequestModalProps> = ({
  isOpen,
  onClose,
  prefill,
}) => {
  const { authFetch } = useAuth();
  const [title, setTitle] = useState('');
  const [mediaType, setMediaType] = useState<'movie' | 'series' | 'anime'>('movie');
  const [seasonNumber, setSeasonNumber] = useState('');
  const [episodeNumber, setEpisodeNumber] = useState('');
  const [releaseYear, setReleaseYear] = useState('');
  const [requesterContact, setRequesterContact] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle(prefill?.title || '');
      setMediaType(prefill?.mediaType || 'movie');
      setSeasonNumber(prefill?.seasonNumber ? String(prefill.seasonNumber) : '');
      setEpisodeNumber(prefill?.episodeNumber ? String(prefill.episodeNumber) : '');
      setReleaseYear(prefill?.releaseYear ? String(prefill.releaseYear) : '');
      setRequesterContact('');
      setMessage('');
      setResultMsg(null);
      setErrorMsg(null);
    }
  }, [isOpen, prefill]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const resp = await authFetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          mediaType,
          releaseYear: releaseYear ? Number(releaseYear) : null,
          tmdbId: prefill?.tmdbId || null,
          imdbId: prefill?.imdbId || null,
          seasonNumber:
            mediaType !== 'movie' && seasonNumber ? Number(seasonNumber) : null,
          episodeNumber:
            mediaType !== 'movie' && episodeNumber ? Number(episodeNumber) : null,
          requesterContact: requesterContact.trim() || undefined,
          message,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setErrorMsg(data.error || 'Erro ao enviar solicitação.');
      } else {
        setResultMsg(data.message || 'Solicitação registada com sucesso.');
      }
    } catch {
      setErrorMsg('Erro de ligação ao enviar solicitação.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#111520] p-4 sm:p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">
              Solicitar vídeo
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Indique se é filme, série ou anime e os detalhes do título.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {resultMsg ? (
          <div className="py-6 text-center space-y-4">
            <CheckCircle2 className="h-12 w-12 text-emerald-400 mx-auto" />
            <p className="text-sm text-slate-200">{resultMsg}</p>
            <p className="text-xs text-slate-400">
              Estado atual: <span className="text-blue-400 font-medium">Recebido</span> ·{' '}
              {new Date().toLocaleDateString('pt-PT')}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 min-h-[42px] rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 transition-colors"
            >
              Concluir
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Tipo de Conteúdo: Filme / Série / Anime */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Tipo de conteúdo (Filme ou Série)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'movie' as const, label: 'Filme', Icon: Film },
                  { id: 'series' as const, label: 'Série', Icon: Tv },
                  { id: 'anime' as const, label: 'Anime', Icon: Sparkles },
                ].map(({ id, label, Icon }) => {
                  const selected = mediaType === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setMediaType(id)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-blue-500 bg-blue-600/20 text-white'
                          : 'border-white/10 bg-[#090B10] text-slate-400 hover:border-white/25 hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {mediaType === 'movie'
                  ? 'Nome do filme'
                  : mediaType === 'anime'
                    ? 'Nome do anime'
                    : 'Nome da série'}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  mediaType === 'movie'
                    ? 'Ex: Duna: Parte Dois'
                    : mediaType === 'anime'
                      ? 'Ex: Solo Leveling'
                      : 'Ex: Breaking Bad'
                }
                className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className={mediaType === 'movie' ? 'sm:col-span-3' : ''}>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Ano (opcional)
                </label>
                <input
                  type="number"
                  value={releaseYear}
                  onChange={(e) => setReleaseYear(e.target.value)}
                  placeholder="2025"
                  className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm text-white tabular-nums placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              {mediaType !== 'movie' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Temporada
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={seasonNumber}
                      onChange={(e) => setSeasonNumber(e.target.value)}
                      placeholder="Ex: 1"
                      className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm text-white tabular-nums placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Episódio
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={episodeNumber}
                      onChange={(e) => setEpisodeNumber(e.target.value)}
                      placeholder="Ex: 5"
                      className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm text-white tabular-nums placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Seu e-mail (opcional)
              </label>
              <input
                type="email"
                value={requesterContact}
                onChange={(e) => setRequesterContact(e.target.value)}
                placeholder="Ex: seuemail@exemplo.com"
                className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Explicação / detalhes (filme ou série, temporada, idioma, legenda)
              </label>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Explique aqui se é filme ou série, qual temporada/episódio procura, idioma ou observações."
                className="w-full rounded-xl border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none resize-none"
              />
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-400">{errorMsg}</p>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] rounded-xl border border-white/10 px-4 py-2 text-sm font-medium text-slate-300 hover:bg-white/5 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Enviar solicitação
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
