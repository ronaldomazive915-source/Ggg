import JSZip from 'jszip';
import { SubtitleTrack } from '../db/schema.ts';
import {
  analyzeSourceLink,
  detectSeasonEpisodePattern,
  isMultiPartMovieTitle,
  normalizeSourceUrl,
  normalizeTitle,
} from './sourceEngine.ts';
import { cleanSeriesTitle } from './metadataEngine.ts';

export interface BackupSeasonEntry {
  seasonNumber: number;
  title: string;
  synopsis: string;
  posterUrl: string;
  downloadEnabled: boolean;
}

export interface BackupEpisodeEntry {
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  synopsis: string;
  durationSeconds: number;
  thumbnailUrl: string;
  isActive: boolean;
  downloadEnabled: boolean;
  sortOrder: number;
}

export interface BackupSourceEntry {
  url: string;
  seasonNumber: number | null;
  episodeNumber: number | null;
  sourceNature: string;
  format: string;
  quality: string;
  language: string;
  audioType: string;
  externalSourceId: string | null;
  adapterName: string | null;
  subtitlesJson: SubtitleTrack[];
  compatibilityScore: number;
  isActive: boolean;
  downloadable: boolean;
  downloadUrl: string | null;
  priority: number;
}

export interface BackupMediaEntry {
  key: string;
  title: string;
  originalTitle: string;
  altTitles: string[];
  mediaType: 'movie' | 'series' | 'anime';
  releaseYear: number | null;
  synopsis: string;
  genres: string[];
  language: string;
  country: string;
  posterUrl: string;
  backdropUrl: string;
  tmdbId: number | null;
  imdbId: string | null;
  status: string;
  visibility: string;
  downloadEnabled: boolean;
  seasons: BackupSeasonEntry[];
  episodes: BackupEpisodeEntry[];
  sources: BackupSourceEntry[];
}

export interface BackupManifest {
  version: string;
  app: string;
  exportedAt: string;
  totalTitles: number;
  totalLinks: number;
  items: BackupMediaEntry[];
}

export interface ParsedBackupResult {
  format: 'vagafilme_structured' | 'zip_links_scan';
  totalTitles: number;
  totalLinks: number;
  counts: {
    movie: number;
    series: number;
    anime: number;
  };
  items: BackupMediaEntry[];
}

const MAX_ZIP_ENTRIES = 100000;
const MAX_ZIP_UNCOMPRESSED_BYTES = 500 * 1024 * 1024; // 500 MB decompressed ceiling for unlimited backups

function isSafeHttpOrLocalUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/uploads/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitizeMediaType(raw: unknown): 'movie' | 'series' | 'anime' {
  const str = String(raw || '').toLowerCase().trim();
  if (str === 'series' || str === 'serie' || str === 'séries' || str === 'tv') {
    return 'series';
  }
  if (str === 'anime' || str === 'animes') return 'anime';
  return 'movie';
}

function inferTypeFromZipPath(filePath: string): 'movie' | 'series' | 'anime' | null {
  const lower = filePath.toLowerCase();
  if (/(^|\/)(anime|animes)(\/|$)/i.test(lower)) return 'anime';
  if (/(^|\/)(serie|series|séries|tv|dorama)(\/|$)/i.test(lower)) return 'series';
  if (/(^|\/)(filme|filmes|movie|movies)(\/|$)/i.test(lower)) return 'movie';
  return null;
}

export async function buildBackupZipBuffer(
  items: BackupMediaEntry[]
): Promise<Buffer> {
  const zip = new JSZip();
  const totalLinks = items.reduce((acc, item) => acc + item.sources.length, 0);

  const manifest: BackupManifest = {
    version: '1.0',
    app: 'VagaFilme',
    exportedAt: new Date().toISOString(),
    totalTitles: items.length,
    totalLinks,
    items,
  };

  zip.file('vagafilme-links-backup.json', JSON.stringify(manifest, null, 2));

  // Also include organized plain-text link lists per category inside links/
  const movieLines: string[] = [];
  const seriesLines: string[] = [];
  const animeLines: string[] = [];
  const allLines: string[] = [];

  for (const item of items) {
    const header = `# [${item.mediaType.toUpperCase()}] ${item.title}${
      item.releaseYear ? ` (${item.releaseYear})` : ''
    }${item.tmdbId ? ` [TMDB:${item.tmdbId}]` : ''}`;
    const targetList =
      item.mediaType === 'series'
        ? seriesLines
        : item.mediaType === 'anime'
          ? animeLines
          : movieLines;

    targetList.push(header);
    allLines.push(header);

    for (const src of item.sources) {
      const tag =
        src.seasonNumber && src.episodeNumber
          ? `# T${src.seasonNumber}E${src.episodeNumber} | ${src.quality || 'Auto'} | ${src.language || 'PT'}`
          : `# ${src.quality || 'Auto'} | ${src.language || 'PT'}`;
      targetList.push(tag, src.url);
      allLines.push(tag, src.url);
    }
    targetList.push('');
    allLines.push('');
  }

  if (movieLines.length > 0) zip.file('links/filmes.txt', movieLines.join('\n'));
  if (seriesLines.length > 0) zip.file('links/series.txt', seriesLines.join('\n'));
  if (animeLines.length > 0) zip.file('links/animes.txt', animeLines.join('\n'));
  zip.file('links/todos-os-links.txt', allLines.join('\n'));

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

function normalizeStructuredItem(
  raw: Record<string, unknown>,
  fallbackIdx: number
): BackupMediaEntry | null {
  const title = String(raw.title || '').trim();
  const mediaType = sanitizeMediaType(raw.mediaType);
  const rawSources = Array.isArray(raw.sources) ? raw.sources : [];

  const validSources: BackupSourceEntry[] = [];
  const seenUrlKeys = new Set<string>();

  for (const rs of rawSources) {
    if (!rs || typeof rs !== 'object') continue;
    const s = rs as Record<string, unknown>;
    const url = String(s.url || '').trim();
    if (!isSafeHttpOrLocalUrl(url)) continue;

    const seasonNumber =
      s.seasonNumber !== null && s.seasonNumber !== undefined && Number.isFinite(Number(s.seasonNumber))
        ? Math.max(1, Math.round(Number(s.seasonNumber)))
        : null;
    const episodeNumber =
      s.episodeNumber !== null && s.episodeNumber !== undefined && Number.isFinite(Number(s.episodeNumber))
        ? Math.max(1, Math.round(Number(s.episodeNumber)))
        : null;

    const dedupKey = `${seasonNumber ?? 0}:${episodeNumber ?? 0}:${normalizeSourceUrl(url)}`;
    if (seenUrlKeys.has(dedupKey)) continue;
    seenUrlKeys.add(dedupKey);

    const analysis = analyzeSourceLink(url);
    validSources.push({
      url,
      seasonNumber,
      episodeNumber,
      sourceNature: String(s.sourceNature || analysis.sourceNature || 'embed'),
      format: String(s.format || analysis.format || 'embed'),
      quality: String(s.quality || analysis.detectedQuality || 'Auto'),
      language: String(s.language || analysis.detectedLanguage || 'PT-PT'),
      audioType: String(s.audioType || analysis.detectedAudioType || 'original'),
      externalSourceId: s.externalSourceId ? String(s.externalSourceId) : null,
      adapterName: s.adapterName ? String(s.adapterName) : null,
      subtitlesJson: Array.isArray(s.subtitlesJson)
        ? (s.subtitlesJson as SubtitleTrack[]).filter(
            (sub) => sub && typeof sub.url === 'string' && isSafeHttpOrLocalUrl(sub.url)
          )
        : [],
      compatibilityScore: Number.isFinite(Number(s.compatibilityScore))
        ? Math.max(0, Math.min(100, Number(s.compatibilityScore)))
        : analysis.compatibilityScore,
      isActive: s.isActive !== false,
      downloadable: Boolean(s.downloadable),
      downloadUrl:
        s.downloadUrl && isSafeHttpOrLocalUrl(String(s.downloadUrl))
          ? String(s.downloadUrl)
          : null,
      priority: Number.isFinite(Number(s.priority)) ? Number(s.priority) : 10,
    });
  }

  if (validSources.length === 0) return null;

  const seasons: BackupSeasonEntry[] = Array.isArray(raw.seasons)
    ? (raw.seasons as Array<Record<string, unknown>>)
        .filter((sn) => Number.isFinite(Number(sn?.seasonNumber)))
        .map((sn) => ({
          seasonNumber: Math.max(1, Math.round(Number(sn.seasonNumber))),
          title: String(sn.title || `Temporada ${sn.seasonNumber}`),
          synopsis: String(sn.synopsis || ''),
          posterUrl: isSafeHttpOrLocalUrl(String(sn.posterUrl || ''))
            ? String(sn.posterUrl)
            : '',
          downloadEnabled: sn.downloadEnabled !== false,
        }))
    : [];

  const episodes: BackupEpisodeEntry[] = Array.isArray(raw.episodes)
    ? (raw.episodes as Array<Record<string, unknown>>)
        .filter(
          (ep) =>
            Number.isFinite(Number(ep?.seasonNumber)) &&
            Number.isFinite(Number(ep?.episodeNumber))
        )
        .map((ep) => ({
          seasonNumber: Math.max(1, Math.round(Number(ep.seasonNumber))),
          episodeNumber: Math.max(1, Math.round(Number(ep.episodeNumber))),
          title: String(ep.title || `Episódio ${ep.episodeNumber}`),
          synopsis: String(ep.synopsis || ''),
          durationSeconds: Number.isFinite(Number(ep.durationSeconds))
            ? Math.max(0, Number(ep.durationSeconds))
            : 0,
          thumbnailUrl: isSafeHttpOrLocalUrl(String(ep.thumbnailUrl || ''))
            ? String(ep.thumbnailUrl)
            : '',
          isActive: ep.isActive !== false,
          downloadEnabled: ep.downloadEnabled !== false,
          sortOrder: Number.isFinite(Number(ep.sortOrder))
            ? Number(ep.sortOrder)
            : Number(ep.episodeNumber),
        }))
    : [];

  const resolvedTitle = title || `Título Importado ${fallbackIdx + 1}`;
  const tmdbId =
    raw.tmdbId && Number.isFinite(Number(raw.tmdbId)) ? Number(raw.tmdbId) : null;

  return {
    key: `${mediaType}:${tmdbId || normalizeTitle(resolvedTitle)}:${fallbackIdx}`,
    title: resolvedTitle,
    originalTitle: String(raw.originalTitle || resolvedTitle),
    altTitles: Array.isArray(raw.altTitles)
      ? raw.altTitles.map((x) => String(x)).filter(Boolean)
      : [],
    mediaType,
    releaseYear:
      raw.releaseYear && Number.isFinite(Number(raw.releaseYear))
        ? Number(raw.releaseYear)
        : null,
    synopsis: String(raw.synopsis || ''),
    genres: Array.isArray(raw.genres)
      ? raw.genres.map((g) => String(g)).filter(Boolean)
      : [],
    language: String(raw.language || 'PT'),
    country: String(raw.country || ''),
    posterUrl: isSafeHttpOrLocalUrl(String(raw.posterUrl || ''))
      ? String(raw.posterUrl)
      : '',
    backdropUrl: isSafeHttpOrLocalUrl(String(raw.backdropUrl || ''))
      ? String(raw.backdropUrl)
      : '',
    tmdbId,
    imdbId: raw.imdbId ? String(raw.imdbId).trim().toLowerCase() : null,
    status: String(raw.status || 'active'),
    visibility: String(raw.visibility || 'public'),
    downloadEnabled: raw.downloadEnabled !== false,
    seasons,
    episodes,
    sources: validSources,
  };
}

export async function parseBackupZipBuffer(
  buffer: Buffer
): Promise<ParsedBackupResult> {
  if (!buffer || buffer.length < 4) {
    throw new Error('Ficheiro ZIP vazio ou inválido.');
  }
  // Verify ZIP signature ('PK')
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('O ficheiro enviado não é um arquivo ZIP válido.');
  }

  const zip = await JSZip.loadAsync(buffer);
  const allEntries = Object.values(zip.files).filter(
    (entry) =>
      !entry.dir &&
      !entry.name.startsWith('__MACOSX/') &&
      !entry.name.split('/').some((seg) => seg.startsWith('.'))
  );

  if (allEntries.length === 0) {
    throw new Error('O arquivo ZIP não contém ficheiros legíveis.');
  }
  if (allEntries.length > MAX_ZIP_ENTRIES) {
    throw new Error(
      `O arquivo ZIP excede o limite máximo de ${MAX_ZIP_ENTRIES} ficheiros.`
    );
  }

  let totalTextBytes = 0;

  // Step 1: Check for structured VagaFilme JSON backup first
  const jsonEntries = allEntries.filter((e) =>
    e.name.toLowerCase().endsWith('.json')
  );
  // Prioritize vagafilme-links-backup.json
  jsonEntries.sort((a, b) => {
    const aPri = a.name.toLowerCase().includes('vagafilme-links-backup') ? 0 : 1;
    const bPri = b.name.toLowerCase().includes('vagafilme-links-backup') ? 0 : 1;
    return aPri - bPri;
  });

  for (const entry of jsonEntries) {
    const rawText = await entry.async('string');
    totalTextBytes += Buffer.byteLength(rawText, 'utf8');
    if (totalTextBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error('Tamanho descomprimido do ZIP excede o limite permitido.');
    }

    try {
      const parsed = JSON.parse(rawText) as unknown;
      const rawItems = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { items?: unknown[] }).items)
          ? (parsed as { items: unknown[] }).items
          : null;

      if (rawItems && rawItems.length > 0) {
        const structuredItems: BackupMediaEntry[] = [];
        for (let i = 0; i < rawItems.length; i += 1) {
          const item = rawItems[i];
          if (!item || typeof item !== 'object') continue;
          const normalized = normalizeStructuredItem(
            item as Record<string, unknown>,
            i
          );
          if (normalized) structuredItems.push(normalized);
        }

        if (structuredItems.length > 0) {
          const counts = { movie: 0, series: 0, anime: 0 };
          let totalLinks = 0;
          for (const it of structuredItems) {
            counts[it.mediaType] += 1;
            totalLinks += it.sources.length;
          }
          return {
            format: 'vagafilme_structured',
            totalTitles: structuredItems.length,
            totalLinks,
            counts,
            items: structuredItems,
          };
        }
      }
    } catch {
      // Not valid structured JSON; continue scanning as generic text/links
    }
  }

  // Step 2: Generic ZIP scanner — finds HTTP/HTTPS links inside ANY .txt, .csv, .m3u, .m3u8, .json, .list files in the ZIP
  const textExtensions = new Set([
    '.txt',
    '.csv',
    '.m3u',
    '.m3u8',
    '.json',
    '.list',
    '.urls',
  ]);
  const grouped = new Map<string, BackupMediaEntry>();
  const seenGlobalLinks = new Set<string>();

  for (const entry of allEntries) {
    const dotIdx = entry.name.lastIndexOf('.');
    const ext = dotIdx >= 0 ? entry.name.slice(dotIdx).toLowerCase() : '';
    if (ext && !textExtensions.has(ext)) continue;

    const text = await entry.async('string');
    totalTextBytes += Buffer.byteLength(text, 'utf8');
    if (totalTextBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error('Tamanho descomprimido do ZIP excede o limite permitido.');
    }

    const pathHintType = inferTypeFromZipPath(entry.name);
    const lines = text.split(/\r?\n/);

    let currentHeaderTitle: string | null = null;
    let currentHeaderType: 'movie' | 'series' | 'anime' | null = null;
    let currentHeaderYear: number | null = null;
    let currentHeaderTmdbId: number | null = null;
    let currentSeasonHint: number | null = null;
    let currentEpHint: number | null = null;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      // Parse structured comment headers if present (e.g. from exported .txt)
      if (line.startsWith('#')) {
        const headerMatch = line.match(
          /^#\s*\[(MOVIE|SERIES|ANIME)\]\s*(.+?)(?:\s*\((\d{4})\))?(?:\s*\[TMDB:(\d+)\])?$/i
        );
        if (headerMatch) {
          currentHeaderType = sanitizeMediaType(headerMatch[1]);
          currentHeaderTitle = headerMatch[2].trim();
          currentHeaderYear = headerMatch[3] ? Number(headerMatch[3]) : null;
          currentHeaderTmdbId = headerMatch[4] ? Number(headerMatch[4]) : null;
          currentSeasonHint = null;
          currentEpHint = null;
          continue;
        }
        const epMatch = line.match(/^#\s*T(\d+)E(\d+)/i);
        if (epMatch) {
          currentSeasonHint = Number(epMatch[1]);
          currentEpHint = Number(epMatch[2]);
        }
        continue;
      }

      const urlMatches = line.match(/https?:\/\/[^\s"'<>]+/gi) || [];
      for (const rawUrl of urlMatches) {
        const cleanUrl = rawUrl.replace(/[),;]+$/, '');
        if (!isSafeHttpOrLocalUrl(cleanUrl)) continue;
        const normUrl = normalizeSourceUrl(cleanUrl);
        if (seenGlobalLinks.has(normUrl)) continue;
        seenGlobalLinks.add(normUrl);

        const analysis = analyzeSourceLink(cleanUrl);
        const pattern = detectSeasonEpisodePattern(cleanUrl);

        const seasonNum =
          currentSeasonHint || pattern.seasonNumber || analysis.detectedSeason || null;
        const episodeNum =
          currentEpHint || pattern.episodeNumber || analysis.detectedEpisode || null;

        let inferredTitle =
          currentHeaderTitle ||
          analysis.inferredTitle ||
          `Título ${grouped.size + 1}`;

        let mediaType: 'movie' | 'series' | 'anime' =
          currentHeaderType ||
          pathHintType ||
          analysis.detectedMediaType ||
          (seasonNum && episodeNum ? 'series' : 'movie');

        if (isMultiPartMovieTitle(inferredTitle) && !currentHeaderType) {
          mediaType = 'movie';
        }
        if (mediaType === 'series' || mediaType === 'anime') {
          inferredTitle = cleanSeriesTitle(inferredTitle);
        }

        const normKey = `${mediaType}:${currentHeaderTmdbId || normalizeTitle(inferredTitle)}`;
        let group = grouped.get(normKey);
        if (!group) {
          group = {
            key: normKey,
            title: inferredTitle,
            originalTitle: inferredTitle,
            altTitles: [],
            mediaType,
            releaseYear: currentHeaderYear,
            synopsis: '',
            genres: [],
            language: analysis.detectedLanguage || 'PT-PT',
            country: '',
            posterUrl: '',
            backdropUrl: '',
            tmdbId: currentHeaderTmdbId || analysis.detectedTmdbId,
            imdbId: analysis.detectedImdbId,
            status: 'active',
            visibility: 'public',
            downloadEnabled: true,
            seasons: [],
            episodes: [],
            sources: [],
          };
          grouped.set(normKey, group);
        }

        if (mediaType !== 'movie') {
          const sNum = seasonNum || 1;
          const eNum = episodeNum || group.sources.length + 1;
          if (!group.seasons.some((s) => s.seasonNumber === sNum)) {
            group.seasons.push({
              seasonNumber: sNum,
              title: `Temporada ${sNum}`,
              synopsis: '',
              posterUrl: '',
              downloadEnabled: true,
            });
          }
          if (
            !group.episodes.some(
              (ep) => ep.seasonNumber === sNum && ep.episodeNumber === eNum
            )
          ) {
            group.episodes.push({
              seasonNumber: sNum,
              episodeNumber: eNum,
              title: `Episódio ${eNum}`,
              synopsis: '',
              durationSeconds: 0,
              thumbnailUrl: '',
              isActive: true,
              downloadEnabled: true,
              sortOrder: eNum,
            });
          }
          group.sources.push({
            url: cleanUrl,
            seasonNumber: sNum,
            episodeNumber: eNum,
            sourceNature: analysis.sourceNature,
            format: analysis.format,
            quality: analysis.detectedQuality,
            language: analysis.detectedLanguage,
            audioType: analysis.detectedAudioType,
            externalSourceId: null,
            adapterName: null,
            subtitlesJson: [],
            compatibilityScore: analysis.compatibilityScore,
            isActive: true,
            downloadable: false,
            downloadUrl: null,
            priority: 10,
          });
        } else {
          group.sources.push({
            url: cleanUrl,
            seasonNumber: null,
            episodeNumber: null,
            sourceNature: analysis.sourceNature,
            format: analysis.format,
            quality: analysis.detectedQuality,
            language: analysis.detectedLanguage,
            audioType: analysis.detectedAudioType,
            externalSourceId: null,
            adapterName: null,
            subtitlesJson: [],
            compatibilityScore: analysis.compatibilityScore,
            isActive: true,
            downloadable: false,
            downloadUrl: null,
            priority: 10,
          });
        }

        // Reset per-episode comment hints after consuming URL
        currentSeasonHint = null;
        currentEpHint = null;
      }
    }
  }

  const items = Array.from(grouped.values());
  if (items.length === 0) {
    throw new Error('Nenhum link válido encontrado dentro do arquivo ZIP.');
  }

  const counts = { movie: 0, series: 0, anime: 0 };
  let totalLinks = 0;
  for (const it of items) {
    counts[it.mediaType] += 1;
    totalLinks += it.sources.length;
  }

  return {
    format: 'zip_links_scan',
    totalTitles: items.length,
    totalLinks,
    counts,
    items,
  };
}
