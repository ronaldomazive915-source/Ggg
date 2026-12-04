import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Episode, MediaItem, PlayerSkinId, Season, VideoSource } from '../types/vagaplay';
import { VagaPlay } from '../player/VagaPlay';
import { VagaPlayerCinemaHybrid } from '../cinema-player/VagaPlayerCinemaHybrid';
import { VagaPlayerMobileTouch } from '../mobile-player/VagaPlayerMobileTouch';

interface EmbedViewPageProps {
  rawPath: string;
}

function parseEmbedParams(pathname: string): {
  id: string;
  season: number | null;
  episode: number | null;
} {
  // Supports:
  // /embed/19995
  // /embed/tt0499549
  // /embed/os-simpsons
  // /embed/1396/1/2
  // /embed/tt0903747/1/2
  // /embed/os-simpsons/37/1
  // /embed/1396-1-2
  // /embed/tt0903747-1-2
  // /embed/os-simpsons-37-1
  const cleaned = pathname.replace(/^\/embed\/?/, '').replace(/\/+$/, '');
  const parts = cleaned.split('/').filter(Boolean);

  if (parts.length >= 3) {
    return {
      id: parts[0],
      season: Number(parts[1]) || null,
      episode: Number(parts[2]) || null,
    };
  }

  if (parts.length === 2) {
    return {
      id: parts[0],
      season: Number(parts[1]) || null,
      episode: null,
    };
  }

  if (parts.length === 1) {
    const single = parts[0];
    const dashMatch = single.match(/^(.+)-(\d+)-(\d+)$/);
    if (dashMatch) {
      return {
        id: dashMatch[1],
        season: Number(dashMatch[2]) || null,
        episode: Number(dashMatch[3]) || null,
      };
    }
    return {
      id: single,
      season: null,
      episode: null,
    };
  }

  return {
    id: '',
    season: null,
    episode: null,
  };
}

export const EmbedViewPage: React.FC<EmbedViewPageProps> = ({ rawPath }) => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [media, setMedia] = useState<Partial<MediaItem> | null>(null);
  const [episode, setEpisode] = useState<Partial<Episode> | null>(null);
  const [sources, setSources] = useState<VideoSource[]>([]);
  const [episodesList, setEpisodesList] = useState<Episode[]>([]);
  const [seasonsList, setSeasonsList] = useState<Season[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState<number | null>(null);
  const [activePlayerSkin, setActivePlayerSkin] = useState<PlayerSkinId>('vagaplay');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const { id, season, episode: ep } = parseEmbedParams(rawPath);
    if (!id) {
      setErrorMsg('Identificador de embed não especificado.');
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setErrorMsg(null);

    const qs = new URLSearchParams({ id });
    if (season) qs.set('season', String(season));
    if (ep) qs.set('episode', String(ep));

    fetch(`/api/embed/resolve?${qs.toString()}`)
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok || !data.available) {
          throw new Error(data.error || 'Conteúdo indisponível para embed.');
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setMedia(data.media);
        setEpisode(data.episode);
        setSources(data.sources || []);
        setEpisodesList(Array.isArray(data.episodes) ? data.episodes : []);
        setSeasonsList(Array.isArray(data.seasons) ? data.seasons : []);
        setSelectedSourceId(data.defaultSource?.id || data.sources?.[0]?.id || null);
        setActivePlayerSkin(
          data.activePlayerSkin === 'cinema-hybrid'
            ? 'cinema-hybrid'
            : data.activePlayerSkin === 'mobile-touch'
              ? 'mobile-touch'
              : 'vagaplay'
        );
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (active) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Conteúdo indisponível.'
          );
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [rawPath, retryKey]);

  if (loading) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-black text-white gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-[#FF0000]" />
        <span className="text-xs text-slate-400">A carregar player VagaPlay...</span>
      </div>
    );
  }

  if (errorMsg || !media) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-[#08090C] p-6 text-center text-white">
        <AlertCircle className="h-10 w-10 text-amber-400 mb-3" />
        <h1 className="font-display text-lg font-semibold">VagaPlay Embed</h1>
        <p className="text-sm text-slate-400 mt-1.5 max-w-md">
          {errorMsg || 'Conteúdo indisponível.'}
        </p>
        <button
          type="button"
          onClick={() => setRetryKey((k) => k + 1)}
          className="mt-4 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-colors"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  const episodeContext =
    episode && episode.seasonNumber && episode.episodeNumber
      ? {
          seasonNumber: episode.seasonNumber,
          episodeNumber: episode.episodeNumber,
        }
      : null;

  return (
    <div className="fixed inset-0 bg-black">
      {activePlayerSkin === 'cinema-hybrid' ? (
        <VagaPlayerCinemaHybrid
          title={media.title || 'VagaFilme'}
          subtitle={
            episode
              ? `T${episode.seasonNumber} · E${episode.episodeNumber} — ${episode.title}`
              : undefined
          }
          posterUrl={media.backdropUrl || media.posterUrl}
          sources={sources}
          selectedSourceId={selectedSourceId}
          onSelectSource={(src) => setSelectedSourceId(src.id)}
          episodes={episodesList}
          seasons={seasonsList}
          currentEpisodeId={episode?.id || null}
          episodeContext={episodeContext}
          compactEmbed
        />
      ) : activePlayerSkin === 'mobile-touch' ? (
        <VagaPlayerMobileTouch
          title={media.title || 'VagaPlay'}
          subtitle={
            episode
              ? `T${episode.seasonNumber} · E${episode.episodeNumber} — ${episode.title}`
              : undefined
          }
          posterUrl={media.backdropUrl || media.posterUrl}
          sources={sources}
          selectedSourceId={selectedSourceId}
          onSelectSource={(src) => setSelectedSourceId(src.id)}
          episodes={episodesList}
          seasons={seasonsList}
          currentEpisodeId={episode?.id || null}
          episodeContext={episodeContext}
          compactEmbed
        />
      ) : (
        <VagaPlay
          title={media.title || 'VagaPlay'}
          subtitle={
            episode
              ? `T${episode.seasonNumber} · E${episode.episodeNumber} — ${episode.title}`
              : undefined
          }
          posterUrl={media.backdropUrl || media.posterUrl}
          sources={sources}
          selectedSourceId={selectedSourceId}
          onSelectSource={(src) => setSelectedSourceId(src.id)}
          episodes={episodesList}
          seasons={seasonsList}
          currentEpisodeId={episode?.id || null}
          episodeContext={episodeContext}
          compactEmbed
        />
      )}
    </div>
  );
};
