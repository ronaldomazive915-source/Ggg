import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  Layers,
  Loader2,
  Plus,
  Send,
  Search,
  Sparkles,
  FileText,
  Film,
  Tv,
  Check,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { MediaItem } from '../../types/vagaplay';

interface AdminSourcesTabProps {
  mediaList: MediaItem[];
  onRefreshAll: () => void;
  onWatchInSite?: (
    mediaItemId: number,
    sourceId?: number,
    episodeId?: number | null
  ) => void;
}

export const AdminSourcesTab: React.FC<AdminSourcesTabProps> = ({
  mediaList,
  onRefreshAll,
}) => {
  const { authFetch } = useAuth();

  // Box 1: Single link analysis & addition
  const [singleLink, setSingleLink] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisData, setAnalysisData] = useState<any | null>(null);
  const [selectedMediaId, setSelectedMediaId] = useState<number | 'new'>( 'new' );
  const [newMediaType, setNewMediaType] = useState<'movie' | 'series' | 'anime'>('movie');
  const [customTitle, setCustomTitle] = useState('');
  const [savingSingle, setSavingSingle] = useState(false);
  const [autoSaved, setAutoSaved] = useState(false);
  const [singleFeedback, setSingleFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Box 2: Bulk quantity addition
  const [linksText, setLinksText] = useState('');
  const [submittingBulk, setSubmittingBulk] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
    addedCount?: number;
  } | null>(null);

  const autoSaveAnalyzedSource = async (
    urlToSave: string,
    data: any
  ): Promise<{ ok: boolean; text: string }> => {
    const inferredTitle =
      data.metadataMatches?.[0]?.title ||
      data.pageMetadata?.title ||
      data.analysis?.inferredTitle ||
      'Novo Conteúdo';
    const detectedType: 'movie' | 'series' | 'anime' =
      data.analysis?.detectedMediaType ||
      data.metadataMatches?.[0]?.mediaType ||
      'movie';

    const cleanSeriesName = (raw: string) =>
      raw
        .replace(/(?:\s+[-–:]?\s*)?(?:season|temporada)\s*\d+$/i, '')
        .trim()
        .toLowerCase();

    // 1. Resolve existing media (server matchedExistingMedia first, then local fallback)
    let targetMediaId: number | null = data.matchedExistingMedia?.id || null;
    let matchedTitle: string | null = data.matchedExistingMedia?.title || null;

    if (!targetMediaId) {
      const candidateTmdbId =
        data.analysis?.detectedTmdbId || data.metadataMatches?.[0]?.tmdbId || null;
      const localMatch = mediaList.find((m) => {
        const sameSide =
          detectedType === 'movie'
            ? m.mediaType === 'movie'
            : m.mediaType !== 'movie';
        if (!sameSide) return false;
        if (candidateTmdbId && m.tmdbId && m.tmdbId === candidateTmdbId) return true;
        if (m.title.toLowerCase() === inferredTitle.toLowerCase()) return true;
        if (
          detectedType !== 'movie' &&
          cleanSeriesName(m.title) === cleanSeriesName(inferredTitle)
        ) {
          return true;
        }
        return false;
      });
      if (localMatch) {
        targetMediaId = localMatch.id;
        matchedTitle = localMatch.title;
      }
    }

    if (targetMediaId) {
      setSelectedMediaId(targetMediaId);
    } else {
      setSelectedMediaId('new');
      const firstMatch = data.metadataMatches?.[0];
      const titleToUse =
        detectedType !== 'movie'
          ? inferredTitle
              .replace(/(?:\s+[-–:]?\s*)?(?:season|temporada)\s*\d+$/i, '')
              .trim() || inferredTitle
          : inferredTitle;
      const createMediaResp = await authFetch('/api/admin/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: titleToUse,
          mediaType: detectedType,
          synopsis: data.pageMetadata?.synopsis || firstMatch?.synopsis || '',
          posterUrl: firstMatch?.posterUrl || data.pageMetadata?.posterUrl || '',
          backdropUrl:
            firstMatch?.backdropUrl || data.pageMetadata?.backdropUrl || '',
          releaseYear:
            firstMatch?.releaseYear ||
            data.pageMetadata?.releaseYear ||
            new Date().getFullYear(),
          tmdbId: firstMatch?.tmdbId || data.analysis?.detectedTmdbId || null,
          imdbId: firstMatch?.imdbId || data.analysis?.detectedImdbId || null,
          importTmdbSeasons: detectedType !== 'movie',
        }),
      });
      const mediaData = await createMediaResp.json().catch(() => ({}));
      if (createMediaResp.status === 409 && mediaData.existingItem?.id) {
        targetMediaId = mediaData.existingItem.id;
        matchedTitle = mediaData.existingItem.title;
      } else if (!createMediaResp.ok) {
        throw new Error(mediaData.error || 'Erro ao criar o registo de media.');
      } else {
        targetMediaId = mediaData.item?.id || mediaData.media?.id;
        matchedTitle = mediaData.item?.title || titleToUse;
      }
    }

    if (!targetMediaId) {
      throw new Error('Não foi possível identificar ou criar o título.');
    }

    const resp = await authFetch('/api/admin/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mediaItemId: targetMediaId,
        url: urlToSave,
        quality: data.analysis?.detectedQuality || '1080p',
        language: data.analysis?.detectedLanguage || 'PT-PT',
        format: data.analysis?.format || 'embed',
        sourceNature: data.analysis?.sourceNature || 'embed',
        downloadable: true,
      }),
    });

    const resData = await resp.json().catch(() => ({}));
    if (!resp.ok && resp.status !== 409) {
      throw new Error(resData.error || 'Erro ao guardar fonte.');
    }

    const epCount =
      typeof resData.expandedEpisodesCount === 'number' &&
      resData.expandedEpisodesCount > 0
        ? ` (${resData.expandedEpisodesCount} episódio(s) organizado(s))`
        : '';
    const seasonTag =
      detectedType !== 'movie' && data.analysis?.detectedSeason
        ? ` · Temporada ${data.analysis.detectedSeason}`
        : '';
    const actionLabel = data.matchedExistingMedia || matchedTitle
      ? `associado a "${matchedTitle || inferredTitle}"${seasonTag}`
      : `adicionado ao catálogo${seasonTag}`;

    return {
      ok: true,
      text:
        resp.status === 409
          ? `Esta fonte já estava registada em "${matchedTitle || inferredTitle}".`
          : `Link identificado e adicionado automaticamente (${actionLabel})!${epCount}`,
    };
  };

  const handleAnalyzeSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = singleLink.trim();
    if (!trimmedUrl) {
      setSingleFeedback({ type: 'err', text: 'Insira um link válido para analisar.' });
      return;
    }

    setAnalyzing(true);
    setSingleFeedback(null);
    setAnalysisData(null);
    setAutoSaved(false);

    try {
      const resp = await authFetch('/api/admin/sources/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmedUrl, probeRemote: true }),
      });
      const data = await resp.json().catch(() => ({}));

      if (!resp.ok) {
        setSingleFeedback({
          type: 'err',
          text: data.error || 'Erro ao analisar o link da fonte.',
        });
      } else {
        setAnalysisData(data);
        if (data.analysis?.inferredTitle) {
          setCustomTitle(data.analysis.inferredTitle);
        }
        if (data.analysis?.detectedMediaType) {
          setNewMediaType(data.analysis.detectedMediaType);
        }

        if (data.alreadyExistsOnSite) {
          setAutoSaved(false);
          setSingleFeedback({
            type: 'err',
            text: `Link bloqueado: este URL já existe no site (em "${data.alreadyExistsOnSite.mediaTitle}"). Não é permitido adicionar links repetidos.`,
          });
        } else {
          const isIdentified = Boolean(
            data.analysis?.isValidUrl &&
              (data.analysis?.inferredTitle ||
                data.pageMetadata?.title ||
                data.metadataMatches?.length > 0 ||
                data.matchedExistingMedia)
          );

          if (isIdentified && data.analysis?.validationStatus !== 'invalid') {
            setSavingSingle(true);
            try {
              const saved = await autoSaveAnalyzedSource(trimmedUrl, data);
              setAutoSaved(true);
              setSingleFeedback({ type: 'ok', text: saved.text });
              setSingleLink('');
              onRefreshAll();
            } catch (saveErr: any) {
              setSingleFeedback({
                type: 'err',
                text:
                  saveErr?.message ||
                  'Link analisado, mas ocorreu um erro ao guardar automaticamente.',
              });
            } finally {
              setSavingSingle(false);
            }
          } else {
            setSingleFeedback({
              type: 'ok',
              text: 'Link analisado! Verifique os dados abaixo e confirme.',
            });
          }
        }
      }
    } catch {
      setSingleFeedback({
        type: 'err',
        text: 'Erro de ligação ao analisar o link.',
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveSingle = async () => {
    if (!singleLink.trim() || !analysisData) return;
    if (analysisData.alreadyExistsOnSite) {
      setSingleFeedback({
        type: 'err',
        text: `Link bloqueado: este URL já existe no site (em "${analysisData.alreadyExistsOnSite.mediaTitle}"). Não é permitido adicionar links repetidos.`,
      });
      return;
    }

    setSavingSingle(true);
    setSingleFeedback(null);

    try {
      let targetMediaId = selectedMediaId;

      if (targetMediaId === 'new') {
        const titleToUse =
          customTitle || analysisData.analysis.inferredTitle || 'Novo Conteúdo';
        const firstMatch = analysisData.metadataMatches?.[0];
        const createMediaResp = await authFetch('/api/admin/media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: titleToUse,
            mediaType: newMediaType,
            synopsis:
              analysisData.pageMetadata?.synopsis || firstMatch?.synopsis || '',
            posterUrl: firstMatch?.posterUrl || '',
            backdropUrl: firstMatch?.backdropUrl || '',
            releaseYear: firstMatch?.releaseYear || new Date().getFullYear(),
            tmdbId: firstMatch?.tmdbId || null,
            imdbId: firstMatch?.imdbId || null,
            importTmdbSeasons: newMediaType !== 'movie',
          }),
        });
        const mediaData = await createMediaResp.json().catch(() => ({}));
        if (createMediaResp.status === 409 && mediaData.existingItem?.id) {
          targetMediaId = mediaData.existingItem.id;
        } else if (!createMediaResp.ok) {
          throw new Error(mediaData.error || 'Erro ao criar o registo de media.');
        } else {
          targetMediaId = mediaData.item?.id || mediaData.media?.id;
        }
      }

      const resp = await authFetch('/api/admin/sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaItemId: targetMediaId,
          url: singleLink.trim(),
          quality: analysisData.analysis.detectedQuality || '1080p',
          language: analysisData.analysis.detectedLanguage || 'PT-PT',
          format: analysisData.analysis.format || 'embed',
          sourceNature: analysisData.analysis.sourceNature || 'embed',
          downloadable: true,
        }),
      });

      const resData = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setSingleFeedback({
          type: 'err',
          text: resData.error || 'Erro ao guardar fonte.',
        });
      } else {
        const epCount =
          typeof resData.expandedEpisodesCount === 'number' &&
          resData.expandedEpisodesCount > 0
            ? ` (${resData.expandedEpisodesCount} episódio(s) organizado(s))`
            : '';
        setSingleFeedback({
          type: 'ok',
          text: `Fonte adicionada e organizada com sucesso!${epCount}`,
        });
        setSingleLink('');
        setAnalysisData(null);
        setCustomTitle('');
        onRefreshAll();
      }
    } catch (err: any) {
      setSingleFeedback({
        type: 'err',
        text: err.message || 'Erro ao processar fonte única.',
      });
    } finally {
      setSavingSingle(false);
    }
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawLines = linksText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (rawLines.length === 0) {
      setBulkFeedback({ type: 'err', text: 'Insira pelo menos um link válido.' });
      return;
    }

    if (rawLines.length > 2000) {
      setBulkFeedback({
        type: 'err',
        text: 'O limite máximo é de 2000 links por envio em lote.',
      });
      return;
    }

    setSubmittingBulk(true);
    setBulkFeedback(null);

    try {
      const resp = await authFetch('/api/admin/sources/batch-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ links: rawLines }),
      });
      const data = await resp.json().catch(() => ({}));

      if (!resp.ok) {
        setBulkFeedback({
          type: 'err',
          text: data.error || 'Erro ao processar links em lote.',
        });
        return;
      }

      const added = typeof data.addedCount === 'number' ? data.addedCount : 0;
      const skipped = typeof data.skippedCount === 'number' ? data.skippedCount : 0;

      if (added === 0 && skipped > 0) {
        setBulkFeedback({
          type: 'err',
          text: `Nenhum link adicionado: os ${skipped} link(s) já existem no site ou são inválidos. Não é permitido adicionar links repetidos.`,
          addedCount: 0,
        });
      } else {
        setBulkFeedback({
          type: 'ok',
          text: `Sucesso! ${added} fonte(s) processada(s) e organizada(s) automaticamente na biblioteca.${
            skipped > 0 ? ` (${skipped} repetidas/já existentes bloqueadas)` : ''
          }`,
          addedCount: added,
        });
        setLinksText('');
      }
      onRefreshAll();
    } catch {
      setBulkFeedback({
        type: 'err',
        text: 'Erro de ligação ao enviar os links em lote.',
      });
    } finally {
      setSubmittingBulk(false);
    }
  };

  return (
    <div className="space-y-8 max-w-3xl mx-auto pb-12">
      {/* BOX 1: Single Link with Analysis & Recognition */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-5 sm:p-8 space-y-6 shadow-xl">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-xl bg-blue-600/15 px-3 py-1 text-xs font-semibold text-blue-400 border border-blue-500/30">
            <Sparkles className="h-3.5 w-3.5" />
            Caixa 1 • Análise e Reconhecimento Individual
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
            Adicionar e Analisar 1 Link por Vez
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Insira o link de um filme, série ou episódio. O sistema analisa a URL, deteta automaticamente o título, sinopse, tipo (filme/série/anime) e compatibilidade antes de guardar.
          </p>
        </div>

        <form onSubmit={handleAnalyzeSingle} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              URL do Filme, Série ou Anime
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                required
                value={singleLink}
                onChange={(e) => setSingleLink(e.target.value)}
                placeholder="https://exemplo.com/filme-ou-serie-streaming"
                className="flex-1 rounded-xl border border-white/10 bg-[#090B10] px-4 py-3 text-xs sm:text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={analyzing}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-blue-600/25 hover:bg-blue-500 active:scale-[0.98] disabled:opacity-50 transition-all shrink-0"
              >
                {analyzing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Analisar Link
              </button>
            </div>
          </div>
        </form>

        {/* Analysis Result Preview & Confirmation */}
        {analysisData && (
          <div className="rounded-xl border border-blue-500/30 bg-[#090B10]/80 p-5 space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span className="text-xs font-semibold text-emerald-300">
                  Reconhecimento Concluído (Score: {analysisData.analysis?.compatibilityScore || 85}%)
                </span>
              </div>
              <span className="rounded-lg bg-blue-500/20 px-2 py-0.5 text-[10px] font-bold text-blue-400 uppercase">
                {analysisData.analysis?.detectedMediaType || 'Filme/Série'}
              </span>
            </div>

            {analysisData.metadataMatches?.[0]?.posterUrl && (
              <div className="flex items-center gap-4 bg-[#12151C] rounded-xl p-3 border border-white/10">
                <img
                  src={analysisData.metadataMatches[0].posterUrl}
                  alt={customTitle}
                  className="w-16 h-24 object-cover rounded-lg shadow shrink-0"
                />
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-semibold text-white">Capa / Poster Detetado (TMDB)</p>
                  <p className="text-[11px] text-slate-400 line-clamp-2">
                    {analysisData.metadataMatches[0].synopsis || 'Sinopse disponível.'}
                  </p>
                </div>
              </div>
            )}

            {!autoSaved && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="text-slate-400">Título Detetado / Inferido:</label>
                    <input
                      type="text"
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#12151C] px-3 py-2 text-white text-xs font-medium focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-slate-400">Tipo de Conteúdo:</label>
                    <select
                      value={newMediaType}
                      onChange={(e) => setNewMediaType(e.target.value as any)}
                      className="w-full rounded-lg border border-white/10 bg-[#12151C] px-3 py-2 text-white text-xs font-medium focus:border-blue-500 focus:outline-none"
                    >
                      <option value="movie">Filme</option>
                      <option value="series">Série</option>
                      <option value="anime">Anime</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-slate-400">Associar a Conteúdo Existente ou Criar Novo:</label>
                    <select
                      value={selectedMediaId}
                      onChange={(e) =>
                        setSelectedMediaId(e.target.value === 'new' ? 'new' : Number(e.target.value))
                      }
                      className="w-full rounded-lg border border-white/10 bg-[#12151C] px-3 py-2 text-white text-xs font-medium focus:border-blue-500 focus:outline-none"
                    >
                      <option value="new">+ Criar Novo Registo Automático ({customTitle || 'Novo'})</option>
                      {mediaList.map((m) => (
                        <option key={m.id} value={m.id}>
                          [{m.mediaType.toUpperCase()}] {m.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    disabled={savingSingle || Boolean(analysisData.alreadyExistsOnSite)}
                    onClick={handleSaveSingle}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-xs font-semibold text-white shadow-lg shadow-emerald-600/25 hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-50 transition-all"
                  >
                    {savingSingle ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    Confirmar e Gravar Fonte Analisada
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {singleFeedback && (
          <div
            className={`rounded-xl border p-4 text-xs flex items-center gap-2 ${
              singleFeedback.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
            }`}
          >
            {singleFeedback.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            )}
            <span>{singleFeedback.text}</span>
          </div>
        )}
      </div>

      {/* BOX 2: Bulk Quantity Addition (Square Textarea) */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-5 sm:p-8 space-y-6 shadow-xl">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-xl bg-purple-600/15 px-3 py-1 text-xs font-semibold text-purple-400 border border-purple-500/30">
            <Layers className="h-3.5 w-3.5" />
            Caixa 2 • Adição em Quantidade (Até 2000 Links)
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
            Adicionar Vários Links em Lote (Quadrado)
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Cole abaixo os links em simultâneo (um por linha). O sistema diferencia automaticamente entre filmes, séries e animes, estruturando títulos e episódios.
          </p>
        </div>

        <form onSubmit={handleBulkSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Cole os links em quantidade (um por linha)
            </label>
            <textarea
              rows={8}
              required
              value={linksText}
              onChange={(e) => setLinksText(e.target.value)}
              placeholder="https://exemplo.com/filme-1.mp4&#10;https://exemplo.com/serie-s01e01.m3u8&#10;https://exemplo.com/anime-ep1.mp4"
              className="w-full rounded-2xl border border-white/10 bg-[#090B10] p-4 font-mono text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none resize-y leading-relaxed min-h-[180px]"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <p className="text-xs text-slate-400 tabular-nums">
              Linhas detetadas:{' '}
              <strong className="text-white">
                {linksText ? linksText.split(/\r?\n/).filter((l) => l.trim()).length : 0}
              </strong>{' '}
              / 2000
            </p>

            <button
              type="submit"
              disabled={submittingBulk}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-purple-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-purple-600/25 hover:bg-purple-500 active:scale-[0.98] disabled:opacity-50 transition-all"
            >
              {submittingBulk ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Confirmar e Adicionar em Massa ({linksText ? linksText.split(/\r?\n/).filter((l) => l.trim()).length : 0})
            </button>
          </div>
        </form>

        {bulkFeedback && (
          <div
            className={`rounded-2xl border p-4 text-xs space-y-2 ${
              bulkFeedback.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {bulkFeedback.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              ) : (
                <Send className="h-4 w-4 text-rose-400 shrink-0" />
              )}
              <span>{bulkFeedback.text}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
