import { SubtitleTrack, VideoSource } from '../types/vagaplay';
import { ResolvedSource } from './types';

export function classifySourceFormat(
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

export function getSourceDisplayLabel(
  source: VideoSource,
  index?: number
): string {
  let provider = source.adapterName?.trim();
  // If provider looks like a domain (has dots, slashes, or tld), sanitize to generic server label
  if (
    !provider ||
    provider.includes('.') ||
    provider.includes('/') ||
    provider.includes(':') ||
    /\b(com|net|org|lat|to|io|me|site|tv|ru|cc)\b/i.test(provider)
  ) {
    provider = `Servidor ${index !== undefined ? index + 1 : 'Principal'}`;
  }
  const parts = [provider, source.quality, source.language].filter(Boolean);
  return parts.join(' · ');
}

export function buildDirectProxyUrl(source: VideoSource): string | null {
  if (!source.url || source.url.startsWith('/uploads/')) {
    return null;
  }
  const fmt = classifySourceFormat(source);
  if (fmt === 'm3u8') {
    return `/api/sources/${source.id}/proxy.m3u8`;
  }
  if (fmt === 'mp4' || fmt === 'webm' || fmt === 'mkv') {
    return `/api/sources/${source.id}/proxy-media`;
  }
  return null;
}

export function sortSourcesByPriority(sources: VideoSource[]): VideoSource[] {
  return [...sources]
    .filter((s) => s.isActive !== false)
    .sort((a, b) => {
      const pDiff = (a.priority ?? 10) - (b.priority ?? 10);
      if (pDiff !== 0) return pDiff;
      return (b.compatibilityScore ?? 0) - (a.compatibilityScore ?? 0);
    });
}

export function getNextFallbackSource(
  sources: VideoSource[],
  currentSourceId: number,
  excludedIds: Set<number>
): VideoSource | null {
  return (
    sources.find(
      (s) => s.id !== currentSourceId && !excludedIds.has(s.id)
    ) || null
  );
}

export async function resolveSourcePlayable(
  source: VideoSource,
  forceEmbed: boolean,
  signal?: AbortSignal,
  episodeContext?: { seasonNumber: number; episodeNumber: number } | null
): Promise<ResolvedSource> {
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
      usingProxy: false,
      subtitles: baseSubtitles,
    };
  }

  const fmt = classifySourceFormat(source);
  const needsBackendResolution =
    source.sourceNature === 'embed' ||
    fmt === 'embed' ||
    fmt === 'other' ||
    Boolean(episodeContext && source.episodeId === null);

  if (!needsBackendResolution) {
    return {
      sourceId: source.id,
      mode: 'video',
      format: fmt,
      url: source.url,
      proxyUrl: buildDirectProxyUrl(source),
      usingProxy: false,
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
    const resp = await fetch(`/api/sources/${source.id}/playable${querySuffix}`, { signal });
    const data = await resp.json();

    if (!data.playable) {
      return {
        sourceId: source.id,
        mode: 'blocked',
        format: 'embed',
        url: source.url,
        proxyUrl: null,
        usingProxy: false,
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
        usingProxy: false,
        subtitles: [...baseSubtitles, ...resolvedSubs],
      };
    }

    return {
      sourceId: source.id,
      mode: 'embed',
      format: 'embed',
      url: data.streamUrl || source.url,
      proxyUrl: null,
      usingProxy: false,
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
      usingProxy: false,
      subtitles: baseSubtitles,
    };
  }
}
