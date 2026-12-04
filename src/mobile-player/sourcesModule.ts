import { SubtitleTrack, VideoSource } from '../types/vagaplay';
import { ResolvedMobileStream } from './types';

export function detectSourceFormat(
  source: VideoSource
): 'm3u8' | 'mp4' | 'webm' | 'mkv' | 'embed' | 'other' {
  const fmt = (source.format || '').toLowerCase();
  const urlLower = (source.url || '').toLowerCase();

  if (source.sourceNature === 'embed' || fmt === 'embed') return 'embed';
  if (fmt === 'm3u8' || urlLower.includes('.m3u8')) return 'm3u8';
  if (fmt === 'mp4' || urlLower.includes('.mp4')) return 'mp4';
  if (fmt === 'webm' || urlLower.includes('.webm')) return 'webm';
  if (fmt === 'mkv' || urlLower.includes('.mkv')) return 'mkv';
  if (fmt === 'other') return 'other';
  return 'embed';
}

export function normalizeLanguageText(
  language?: string | null,
  audioType?: string | null
): string | null {
  const rawLang = (language || '').trim();
  const rawAudio = (audioType || '').trim();
  if (!rawLang && !rawAudio) return null;

  const upper = rawLang.toUpperCase();
  let langText = rawLang;
  if (upper === 'PT' || upper === 'PT-BR' || upper === 'BR') {
    langText = 'Português (BR)';
  } else if (upper === 'PT-PT') {
    langText = 'Português (PT)';
  } else if (upper === 'EN' || upper === 'ENG') {
    langText = 'Inglês';
  } else if (upper === 'ES' || upper === 'ESP') {
    langText = 'Espanhol';
  } else if (upper === 'JA' || upper === 'JP' || upper === 'JPN') {
    langText = 'Japonês';
  } else if (upper === 'FR' || upper === 'FRE') {
    langText = 'Francês';
  }

  const audioLower = rawAudio.toLowerCase();
  if (audioLower === 'dubbed') {
    return langText ? `${langText} (Dub)` : 'Dublado';
  }
  if (audioLower === 'subbed') {
    return langText ? `${langText} (Leg)` : 'Legendado';
  }
  return langText || null;
}

export function formatMobileSourceLabel(
  source: VideoSource,
  index: number
): string {
  let provider = (source.adapterName || '').trim();
  if (
    !provider ||
    provider.includes('.') ||
    provider.includes('/') ||
    provider.includes(':') ||
    /\b(com|net|org|lat|to|io|me|site|tv|ru|cc|xyz)\b/i.test(provider)
  ) {
    provider = `Servidor ${index + 1}`;
  }

  const quality =
    source.quality && source.quality.toLowerCase() !== 'auto'
      ? source.quality
      : null;
  const lang = normalizeLanguageText(source.language, source.audioType);

  return [provider, quality, lang].filter(Boolean).join(' · ');
}

export function sortMobileSources(sources: VideoSource[]): VideoSource[] {
  return [...sources]
    .filter((s) => s.isActive !== false)
    .sort((a, b) => {
      const pDiff = (a.priority ?? 10) - (b.priority ?? 10);
      if (pDiff !== 0) return pDiff;
      return (b.compatibilityScore ?? 0) - (a.compatibilityScore ?? 0);
    });
}

export function findBackupSource(
  sources: VideoSource[],
  currentId: number,
  excludedIds: Set<number>
): VideoSource | null {
  return (
    sources.find((s) => s.id !== currentId && !excludedIds.has(s.id)) || null
  );
}

export function buildMobileProxyUrl(source: VideoSource): string | null {
  if (!source.url || source.url.startsWith('/uploads/')) return null;
  const fmt = detectSourceFormat(source);
  if (fmt === 'm3u8') return `/api/sources/${source.id}/proxy.m3u8`;
  if (fmt === 'mp4' || fmt === 'webm' || fmt === 'mkv') {
    return `/api/sources/${source.id}/proxy-media`;
  }
  return null;
}

export async function resolveMobileStream(
  source: VideoSource,
  forceEmbed: boolean,
  signal?: AbortSignal,
  episodeContext?: { seasonNumber: number; episodeNumber: number } | null
): Promise<ResolvedMobileStream> {
  const baseSubtitles: SubtitleTrack[] = Array.isArray(source.subtitlesJson)
    ? source.subtitlesJson
    : [];

  if (forceEmbed) {
    return {
      sourceId: source.id,
      mode: 'embed',
      format: 'embed',
      url: source.url,
      proxyUrl: null,
      subtitles: baseSubtitles,
    };
  }

  const fmt = detectSourceFormat(source);
  const needsLookup =
    source.sourceNature === 'embed' ||
    fmt === 'embed' ||
    fmt === 'other' ||
    Boolean(episodeContext && source.episodeId === null);

  if (!needsLookup) {
    return {
      sourceId: source.id,
      mode: 'video',
      format: fmt,
      url: source.url,
      proxyUrl: buildMobileProxyUrl(source),
      subtitles: baseSubtitles,
    };
  }

  try {
    const qs = new URLSearchParams();
    if (episodeContext?.seasonNumber) {
      qs.set('season', String(episodeContext.seasonNumber));
    }
    if (episodeContext?.episodeNumber) {
      qs.set('episode', String(episodeContext.episodeNumber));
    }
    const querySuffix = qs.toString() ? `?${qs.toString()}` : '';
    const resp = await fetch(`/api/sources/${source.id}/playable${querySuffix}`, {
      signal,
    });
    const data = await resp.json();

    if (!data.playable) {
      return {
        sourceId: source.id,
        mode: 'blocked',
        format: 'embed',
        url: source.url,
        proxyUrl: null,
        subtitles: baseSubtitles,
        reason: data.reason || null,
      };
    }

    if (
      data.type === 'm3u8' ||
      data.type === 'mp4' ||
      data.type === 'webm' ||
      data.type === 'mkv'
    ) {
      const resolvedSubs: SubtitleTrack[] = Array.isArray(data.subtitles)
        ? data.subtitles
        : [];
      return {
        sourceId: source.id,
        mode: 'video',
        format: data.type,
        url: data.streamUrl || source.url,
        proxyUrl: data.proxyUrl || null,
        subtitles: [...baseSubtitles, ...resolvedSubs],
      };
    }

    return {
      sourceId: source.id,
      mode: 'embed',
      format: 'embed',
      url: data.streamUrl || source.url,
      proxyUrl: null,
      subtitles: baseSubtitles,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      sourceId: source.id,
      mode: 'embed',
      format: 'embed',
      url: source.url,
      proxyUrl: null,
      subtitles: baseSubtitles,
    };
  }
}
