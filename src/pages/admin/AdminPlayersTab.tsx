import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Eye, Loader2, MonitorPlay, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  MediaItem,
  PlayerSkinId,
  SystemSettingsState,
  VideoSource,
} from '../../types/vagaplay';
import { VagaPlay } from '../../player/VagaPlay';
import { VagaPlayerCinemaHybrid } from '../../cinema-player/VagaPlayerCinemaHybrid';
import { VagaPlayerMobileTouch } from '../../mobile-player/VagaPlayerMobileTouch';

interface AdminPlayersTabProps {
  settings: SystemSettingsState | null;
  mediaList: MediaItem[];
  onRefreshAll: () => void;
}

interface PlayerDefinition {
  id: PlayerSkinId;
  name: string;
  tagline: string;
  description: string;
}

const PLAYERS: PlayerDefinition[] = [
  {
    id: 'vagaplay',
    name: 'VagaPlay',
    tagline: 'Player clássico atual',
    description:
      'Player padrão do catálogo com barra vermelha, seletor manual/automático e avanço ao pressionar.',
  },
  {
    id: 'cinema-hybrid',
    name: 'VagaPlayer Cinema Hybrid',
    tagline: 'Arquitetura Cinema VagaFilme',
    description:
      'Interface compacta preto/grafite com destaque VagaFilme, modo cinema, recarregar fonte, fontes, idioma, legendas, velocidade e tela cheia.',
  },
  {
    id: 'mobile-touch',
    name: 'VagaPlayer Mobile Touch',
    tagline: 'Novo · Especial Telemóvel & Toque',
    description:
      'Player touch-first com gestos de toque duplo, volume e brilho sem conflito com o sistema, rotação independente da tela cheia e adaptação vertical/horizontal.',
  },
];

const DEMO_HLS_SOURCE: VideoSource = {
  id: 999001,
  mediaItemId: 0,
  seasonId: null,
  episodeId: null,
  url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
  sourceNature: 'hls',
  format: 'm3u8',
  quality: 'Auto',
  language: 'PT',
  audioType: 'original',
  subtitlesJson: [],
  compatibilityScore: 100,
  isActive: true,
  priority: 1,
};

function normalizeSkin(raw?: string): PlayerSkinId {
  if (raw === 'cinema-hybrid') return 'cinema-hybrid';
  if (raw === 'mobile-touch') return 'mobile-touch';
  return 'vagaplay';
}

export const AdminPlayersTab: React.FC<AdminPlayersTabProps> = ({
  settings,
  mediaList,
  onRefreshAll,
}) => {
  const { authFetch } = useAuth();
  const activePublicSkin: PlayerSkinId = normalizeSkin(
    settings?.player?.activeSkin
  );

  const [previewSkin, setPreviewSkin] = useState<PlayerSkinId>(activePublicSkin);
  const [savingSkin, setSavingSkin] = useState<PlayerSkinId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const playableMedia = useMemo(
    () => mediaList.filter((m) => (m.sourcesCount || 0) > 0),
    [mediaList]
  );

  const [selectedTestMediaId, setSelectedTestMediaId] = useState<string>('demo');
  const [previewTitle, setPreviewTitle] = useState<string>(
    'Teste de Player · Multi-Qualidade'
  );
  const [previewPoster, setPreviewPoster] = useState<string | null>(null);
  const [previewSources, setPreviewSources] = useState<VideoSource[]>([
    DEMO_HLS_SOURCE,
  ]);
  const [previewSelectedSourceId, setPreviewSelectedSourceId] = useState<
    number | null
  >(DEMO_HLS_SOURCE.id);
  const [loadingPreviewMedia, setLoadingPreviewMedia] = useState(false);

  useEffect(() => {
    setPreviewSkin(activePublicSkin);
  }, [activePublicSkin]);

  useEffect(() => {
    if (selectedTestMediaId === 'demo') {
      setPreviewTitle('Pré-visualização · Multi-Qualidade & Controlos');
      setPreviewPoster(null);
      setPreviewSources([DEMO_HLS_SOURCE]);
      setPreviewSelectedSourceId(DEMO_HLS_SOURCE.id);
      return;
    }

    let cancelled = false;
    setLoadingPreviewMedia(true);
    fetch(`/api/catalog/${encodeURIComponent(selectedTestMediaId)}`, {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.item) return;
        setPreviewTitle(data.item.title || 'Pré-visualização');
        setPreviewPoster(data.item.backdropUrl || data.item.posterUrl || null);
        const srcs: VideoSource[] = data.sources || [];
        const finalSrcs = srcs.length > 0 ? srcs : [DEMO_HLS_SOURCE];
        setPreviewSources(finalSrcs);
        setPreviewSelectedSourceId(finalSrcs[0]?.id || null);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingPreviewMedia(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedTestMediaId]);

  const handleActivateForPublic = async (skinId: PlayerSkinId) => {
    setSavingSkin(skinId);
    setNotice(null);
    try {
      const resp = await authFetch('/api/admin/settings/player', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activeSkin: skinId }),
      });
      if (resp.ok) {
        const chosen = PLAYERS.find((p) => p.id === skinId);
        setPreviewSkin(skinId);
        setNotice(
          `O player "${chosen?.name || skinId}" está agora ativo para todos os utilizadores do site.`
        );
        onRefreshAll();
      }
    } finally {
      setSavingSkin(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Gestão de Players (VagaPlay, Cinema Hybrid & Mobile Touch)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              O novo <strong className="text-white">VagaPlayer Mobile Touch</strong> fica disponível na área administrativa para testes e só substitui o player do site quando clicar em <strong className="text-white">Ativar no Site</strong>.
            </p>
          </div>
          <div className="text-xs text-slate-300 tabular-nums">
            Público atual:{' '}
            <strong className="text-amber-400">
              {PLAYERS.find((p) => p.id === activePublicSkin)?.name}
            </strong>
          </div>
        </div>

        {notice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PLAYERS.map((player) => {
            const isPublic = activePublicSkin === player.id;
            const isPreviewing = previewSkin === player.id;
            const isSaving = savingSkin === player.id;

            return (
              <div
                key={player.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                  isPublic
                    ? 'border-amber-500/60 bg-amber-500/[0.06]'
                    : isPreviewing
                      ? 'border-white/25 bg-[#0E1118]'
                      : 'border-white/[0.08] bg-[#0B0D11]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <MonitorPlay
                        className={`h-4 w-4 shrink-0 ${
                          player.id === 'cinema-hybrid' || player.id === 'mobile-touch'
                            ? 'text-[#E50914]'
                            : 'text-amber-400'
                        }`}
                      />
                      <h3 className="font-display text-base font-bold text-white truncate">
                        {player.name}
                      </h3>
                    </div>
                    <span
                      className={`text-[11px] font-semibold whitespace-nowrap ${
                        isPublic ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {isPublic ? 'Ativo no Público' : 'Apenas Admin'}
                    </span>
                  </div>
                  <p className="text-[11px] font-medium text-slate-300">
                    {player.tagline}
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {player.description}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setPreviewSkin(player.id)}
                    className={`inline-flex flex-1 min-h-[36px] items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      isPreviewing
                        ? 'border-white/30 bg-white/15 text-white'
                        : 'border-white/10 bg-[#12151C] text-slate-300 hover:text-white'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Testar
                  </button>

                  <button
                    type="button"
                    disabled={isPublic || isSaving}
                    onClick={() => handleActivateForPublic(player.id)}
                    className={`inline-flex flex-1 min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      isPublic
                        ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                        : 'bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-60'
                    }`}
                  >
                    {isSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : isPublic ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {isPublic ? 'Público Ativo' : 'Ativar no Site'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Private Admin Preview */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#12151C] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Pré-visualização Privada:{' '}
              {PLAYERS.find((p) => p.id === previewSkin)?.name}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Teste o player completo com títulos reais do catálogo ou stream de teste antes de publicar para os utilizadores.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <label className="text-slate-400 whitespace-nowrap">
              Fonte de teste:
            </label>
            <select
              value={selectedTestMediaId}
              onChange={(e) => setSelectedTestMediaId(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#0B0D11] px-3 py-1.5 text-xs text-white max-w-[240px]"
            >
              <option value="demo">Stream Multi-Qualidade (Auto / Manual)</option>
              {playableMedia.slice(0, 40).map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.title}
                </option>
              ))}
            </select>
            {loadingPreviewMedia && (
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
            )}
          </div>
        </div>

        {previewSkin === 'cinema-hybrid' ? (
          <VagaPlayerCinemaHybrid
            key={`admin-preview-cinema-${selectedTestMediaId}`}
            title={previewTitle}
            subtitle="Pré-visualização Administrativa · VagaPlayer Cinema Hybrid"
            posterUrl={previewPoster}
            sources={previewSources}
            selectedSourceId={previewSelectedSourceId}
            onSelectSource={(src) => setPreviewSelectedSourceId(src.id)}
            autoplay={false}
            disableAds
          />
        ) : previewSkin === 'mobile-touch' ? (
          <VagaPlayerMobileTouch
            key={`admin-preview-mobile-${selectedTestMediaId}`}
            title={previewTitle}
            subtitle="Pré-visualização Administrativa · VagaPlayer Mobile Touch"
            posterUrl={previewPoster}
            sources={previewSources}
            selectedSourceId={previewSelectedSourceId}
            onSelectSource={(src) => setPreviewSelectedSourceId(src.id)}
            autoplay={false}
            disableAds
          />
        ) : (
          <VagaPlay
            key={`admin-preview-vagaplay-${selectedTestMediaId}`}
            title={previewTitle}
            subtitle="Pré-visualização Administrativa · VagaPlay"
            posterUrl={previewPoster}
            sources={previewSources}
            selectedSourceId={previewSelectedSourceId}
            onSelectSource={(src) => setPreviewSelectedSourceId(src.id)}
            autoplay={false}
            disableAds
          />
        )}
      </section>
    </div>
  );
};
