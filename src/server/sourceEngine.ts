import dns from 'node:dns/promises';
import net from 'node:net';
import { ValidationDetails } from '../db/schema.ts';

export interface AnalyzedSource {
  rawUrl: string;
  normalizedUrl: string;
  isValidUrl: boolean;
  isLocalUpload: boolean;
  format: 'mp4' | 'webm' | 'mkv' | 'm3u8' | 'mpd' | 'embed' | 'other';
  sourceNature:
    | 'direct_video'
    | 'playlist_hls'
    | 'playlist_dash'
    | 'hosted_file'
    | 'embed'
    | 'adapter';
  detectedQuality: string;
  detectedLanguage: string;
  detectedAudioType: 'dubbed' | 'subtitled' | 'original';
  detectedImdbId: string | null;
  detectedTmdbId: number | null;
  detectedSeason: number | null;
  detectedEpisode: number | null;
  detectedMediaType: 'movie' | 'series' | 'anime' | null;
  inferredTitle: string | null;
  compatibilityScore: number;
  validationStatus: 'valid' | 'warning' | 'invalid';
  validationDetails: ValidationDetails;
}

export interface PatternDetectionResult {
  hasSequentialPattern: boolean;
  patternTemplate: string | null;
  seasonToken: string | null;
  episodeToken: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodePadding: number;
  notes: string[];
}

const ESSENTIAL_QUERY_PARAMS = new Set([
  'token',
  'expires',
  'exp',
  'signature',
  'sig',
  'key',
  'id',
  'v',
  'e',
  's',
  'ep',
  'season',
  'episode',
  'hdnea',
  'mime',
  'quality',
  'lang',
]);

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'ref',
]);

export function normalizeTitle(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function createSlug(input: string): string {
  const base = normalizeTitle(input).replace(/\s+/g, '-');
  return base || `item-${Date.now()}`;
}

export function isMultiPartMovieTitle(title: string): boolean {
  if (!title) return false;
  if (/\b(?:season|temporada|epis[oó]dio|episode)\b/i.test(title) || /\bs\d{1,2}[._-]?e\d{1,4}\b/i.test(title)) {
    return false;
  }
  return /\b(?:parte|part|pt\.?|cap[ií]tulo|vol\.?)\s*(?:[1-9]\d*|i{1,3}|iv|v)\b/i.test(title);
}

export function normalizeSourceUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/uploads/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    parsed.protocol = parsed.protocol.toLowerCase();
    parsed.hostname = parsed.hostname.toLowerCase();
    if (
      (parsed.protocol === 'https:' && parsed.port === '443') ||
      (parsed.protocol === 'http:' && parsed.port === '80')
    ) {
      parsed.port = '';
    }
    const kept = new URLSearchParams();
    const entries = Array.from(parsed.searchParams.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    );
    for (const [k, v] of entries) {
      if (TRACKING_QUERY_PARAMS.has(k.toLowerCase())) continue;
      if (ESSENTIAL_QUERY_PARAMS.has(k.toLowerCase()) || k.length > 0) {
        kept.append(k, v);
      }
    }
    parsed.search = kept.toString();
    parsed.hash = '';
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80')
    ) {
      return true;
    }
  }
  return false;
}

export async function isSafeRemoteUrl(rawUrl: string): Promise<{
  safe: boolean;
  reason?: string;
}> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { safe: false, reason: 'URL inválido.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { safe: false, reason: 'Apenas protocolos HTTP/HTTPS são permitidos.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    return { safe: false, reason: 'Endereços locais ou internos são bloqueados.' };
  }

  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    return { safe: false, reason: 'Endereços IP privados são bloqueados.' };
  }

  try {
    const resolved = await dns.lookup(hostname, { all: true });
    for (const addr of resolved) {
      if (isPrivateIp(addr.address)) {
        return {
          safe: false,
          reason: 'O domínio resolve para um endereço IP privado.',
        };
      }
    }
  } catch {
    return { safe: false, reason: 'Não foi possível resolver o domínio da fonte.' };
  }

  return { safe: true };
}

export function analyzeSourceLink(rawUrl: string): AnalyzedSource {
  const trimmed = rawUrl.trim();
  const isLocalUpload = trimmed.startsWith('/uploads/');
  let parsed: URL | null = null;
  let isValidUrl = false;

  if (isLocalUpload) {
    isValidUrl = !trimmed.includes('..');
  } else {
    try {
      parsed = new URL(trimmed);
      isValidUrl = parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      isValidUrl = false;
    }
  }

  const normalizedUrl = normalizeSourceUrl(trimmed);
  const pathAndQuery = (parsed ? parsed.pathname + parsed.search : trimmed).toLowerCase();
  const fullLower = trimmed.toLowerCase();

  let format: AnalyzedSource['format'] = 'other';
  let sourceNature: AnalyzedSource['sourceNature'] = 'hosted_file';

  if (pathAndQuery.includes('.m3u8') || pathAndQuery.includes('format=hls')) {
    format = 'm3u8';
    sourceNature = 'playlist_hls';
  } else if (pathAndQuery.includes('.mpd') || pathAndQuery.includes('format=dash')) {
    format = 'mpd';
    sourceNature = 'playlist_dash';
  } else if (pathAndQuery.includes('.mp4')) {
    format = 'mp4';
    sourceNature = 'direct_video';
  } else if (pathAndQuery.includes('.webm')) {
    format = 'webm';
    sourceNature = 'direct_video';
  } else if (pathAndQuery.includes('.mkv')) {
    format = 'mkv';
    sourceNature = 'hosted_file';
  } else if (
    pathAndQuery.includes('/embed/') ||
    pathAndQuery.includes('/detail/') ||
    pathAndQuery.includes('/watch/') ||
    pathAndQuery.includes('/player/') ||
    pathAndQuery.includes('iframe') ||
    pathAndQuery.includes('player.')
  ) {
    format = 'embed';
    sourceNature = 'embed';
  }

  let detectedQuality = 'Auto';
  if (/(2160p|4k|uhd)/i.test(fullLower)) detectedQuality = '4K';
  else if (/1080p|fhd/i.test(fullLower)) detectedQuality = '1080p';
  else if (/720p|hd/i.test(fullLower)) detectedQuality = '720p';
  else if (/540p/i.test(fullLower)) detectedQuality = '540p';
  else if (/480p|sd/i.test(fullLower)) detectedQuality = '480p';
  else if (/360p/i.test(fullLower)) detectedQuality = '360p';
  else if (/240p/i.test(fullLower)) detectedQuality = '240p';

  let detectedLanguage = 'PT-PT';
  let detectedAudioType: AnalyzedSource['detectedAudioType'] = 'original';
  if (/(pt-br|pt_br|dublado|dub[-_. ]?pt)/i.test(fullLower)) {
    detectedLanguage = 'PT-BR';
    detectedAudioType = 'dubbed';
  } else if (/(pt-pt|pt_pt|portugues)/i.test(fullLower)) {
    detectedLanguage = 'PT-PT';
    detectedAudioType = fullLower.includes('leg') ? 'subtitled' : 'dubbed';
  } else if (/(legendado|leg|subbed|sub[-_. ]?pt)/i.test(fullLower)) {
    detectedLanguage = 'PT';
    detectedAudioType = 'subtitled';
  } else if (/(jp|jap|japanese|raw)/i.test(fullLower)) {
    detectedLanguage = 'JP';
    detectedAudioType = 'original';
  } else if (/(en|eng|english)/i.test(fullLower)) {
    detectedLanguage = 'EN';
    detectedAudioType = 'original';
  }

  const imdbMatch = trimmed.match(/(tt\d{7,9})/i);
  const detectedImdbId = imdbMatch ? imdbMatch[1].toLowerCase() : null;

  const tmdbMatch = trimmed.match(/tmdb[_/-]?(\d{2,8})/i);
  const detectedTmdbId = tmdbMatch ? Number(tmdbMatch[1]) : null;

  const isExplicitMovieUrl =
    /\/(?:detail\/)?(?:movie|filme|pelicula)\//i.test(pathAndQuery);
  const isExplicitSeriesUrl =
    /\/(?:detail\/)?(?:drama|series|tv)\//i.test(pathAndQuery);

  let detectedSeason: number | null = null;
  let detectedEpisode: number | null = null;

  const seRegexes = [
    /[s](\d{1,3})[._-]?[e](\d{1,4})/i,
    /(\d{1,2})x(\d{1,4})/i,
    /temporada[-_ /]?(\d{1,3}).*?episodio[-_ /]?(\d{1,4})/i,
    /season[-_ /]?(\d{1,3}).*?episode[-_ /]?(\d{1,4})/i,
    ...(isExplicitMovieUrl ? [] : [/\/(\d{1,2})\/(\d{1,3})(?:\.[a-z0-9]+)?$/i]),
  ];
  for (const re of seRegexes) {
    const m = trimmed.match(re);
    if (m) {
      detectedSeason = Number(m[1]);
      detectedEpisode = Number(m[2]);
      break;
    }
  }
  if (detectedEpisode === null && !isExplicitMovieUrl) {
    const epOnly = trimmed.match(/(?:ep|episode|episodio)[-_ ]?(\d{1,4})/i);
    if (epOnly) {
      detectedSeason = 1;
      detectedEpisode = Number(epOnly[1]);
    } else {
      const seasonOnly = trimmed.match(/(?:season|temporada)[-_ /]?(\d{1,3})/i);
      if (seasonOnly) {
        detectedSeason = Number(seasonOnly[1]);
      }
    }
  }

  let detectedMediaType: AnalyzedSource['detectedMediaType'] = null;
  if (isExplicitMovieUrl && detectedSeason === null && detectedEpisode === null) {
    detectedMediaType = 'movie';
  } else if (/\b(anime|ova|ona|fansub)\b/i.test(fullLower)) {
    detectedMediaType = 'anime';
  } else if (detectedSeason !== null || detectedEpisode !== null || isExplicitSeriesUrl) {
    detectedMediaType = 'series';
  } else if (format !== 'other' && isValidUrl) {
    detectedMediaType = 'movie';
  }

  let inferredTitle: string | null = null;
  const pathSource = parsed ? parsed.pathname : trimmed;
  const segments = pathSource.split('/').filter(Boolean);
  let targetSegment = segments[segments.length - 1] || '';
  if (/^\d+$/.test(targetSegment) && segments.length >= 2) {
    targetSegment = segments[segments.length - 2];
  }
  const cleanedName = decodeURIComponent(targetSegment)
    .replace(/\.(mp4|webm|mkv|m3u8|mpd)$/i, '')
    .replace(/^[a-zA-Z0-9]{12,}-/, '')
    .replace(/(s\d{1,2}e\d{1,4}|\d{1,2}x\d{1,4}|(?:season|temporada)[-_ .]*\d{1,3}|2160p|1080p|720p|480p|4k|uhd|dublado|legendado|pt-br|pt-pt|x264|x265|hevc|webrip|bluray)/gi, ' ')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanedName.length >= 2 && !/^(index|master|playlist|stream|video|embed|detail|watch|drama)$/i.test(cleanedName)) {
    inferredTitle = cleanedName
      .split(' ')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  const notes: string[] = [];
  let compatibilityScore = 95;
  let compatibleBrowsers = ['Chrome', 'Edge', 'Firefox', 'Safari', 'Mobile'];
  let requiresAdapter: string | null = null;
  let detectedMime: string | null = null;

  if (!isValidUrl) {
    compatibilityScore = 0;
    notes.push('URL inválido ou protocolo não suportado.');
  } else if (format === 'mp4') {
    detectedMime = 'video/mp4';
    notes.push('Reprodução nativa universal (H.264/AAC recomendado).');
  } else if (format === 'webm') {
    detectedMime = 'video/webm';
    compatibleBrowsers = ['Chrome', 'Edge', 'Firefox', 'Safari 16+', 'Android'];
    notes.push('Reprodução nativa moderna WebM/VP9.');
  } else if (format === 'm3u8') {
    detectedMime = 'application/vnd.apple.mpegurl';
    requiresAdapter = 'hls.js';
    notes.push('Requer adaptador HLS.js em Chrome/Firefox; nativo no Safari.');
  } else if (format === 'mpd') {
    detectedMime = 'application/dash+xml';
    requiresAdapter = 'dash-adapter';
    compatibilityScore = 80;
    notes.push('Requer adaptador MPEG-DASH ou suporte nativo configurado.');
  } else if (format === 'mkv') {
    detectedMime = 'video/x-matroska';
    compatibleBrowsers = ['Chrome/Edge (depende do codec)', 'VLC/External'];
    compatibilityScore = 58;
    requiresAdapter = 'transcode_recommended';
    notes.push('Contentor MKV tem suporte limitado em Safari/iOS. Recomenda-se transcodificação MP4/HLS no servidor.');
  } else if (format === 'embed') {
    compatibilityScore = 85;
    requiresAdapter = 'iframe_sandbox';
    notes.push('Fonte tipo Embed externa; executada com isolamento de iframe.');
  } else {
    compatibilityScore = 65;
    notes.push('Extensão não explícita; verificação de Content-Type recomendada.');
  }

  const hasCorsRisk =
    !isLocalUpload &&
    (format === 'm3u8' || format === 'mpd') &&
    (parsed?.protocol === 'http:');

  if (parsed && parsed.protocol === 'http:' && !isLocalUpload) {
    compatibilityScore = Math.max(20, compatibilityScore - 25);
    notes.push('Link HTTP não encriptado pode ser bloqueado por conteúdo misto em HTTPS.');
  }

  const validationStatus: AnalyzedSource['validationStatus'] = !isValidUrl
    ? 'invalid'
    : compatibilityScore >= 80
      ? 'valid'
      : 'warning';

  return {
    rawUrl: trimmed,
    normalizedUrl,
    isValidUrl,
    isLocalUpload,
    format,
    sourceNature,
    detectedQuality,
    detectedLanguage,
    detectedAudioType,
    detectedImdbId,
    detectedTmdbId,
    detectedSeason,
    detectedEpisode,
    detectedMediaType,
    inferredTitle,
    compatibilityScore,
    validationStatus,
    validationDetails: {
      compatibleBrowsers,
      requiresAdapter,
      detectedMime,
      protocol: isLocalUpload ? 'local' : parsed?.protocol.replace(':', '') || 'unknown',
      hasCorsRisk,
      notes,
    },
  };
}

export async function probeSourceUrl(rawUrl: string): Promise<{
  reachable: boolean;
  statusCode: number | null;
  contentType: string | null;
  contentLength: number | null;
  acceptRanges: boolean;
  frameBlocked: boolean;
  framePolicyReason: string | null;
  message: string;
}> {
  if (rawUrl.startsWith('/uploads/')) {
    return {
      reachable: true,
      statusCode: 200,
      contentType: 'local/upload',
      contentLength: null,
      acceptRanges: true,
      frameBlocked: false,
      framePolicyReason: null,
      message: 'Ficheiro armazenado localmente no VagaPlay.',
    };
  }

  const safety = await isSafeRemoteUrl(rawUrl);
  if (!safety.safe) {
    return {
      reachable: false,
      statusCode: null,
      contentType: null,
      contentLength: null,
      acceptRanges: false,
      frameBlocked: false,
      framePolicyReason: null,
      message: safety.reason || 'URL bloqueado pela política de segurança.',
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const response = await fetch(rawUrl, {
      method: 'HEAD',
      signal: controller.signal,
      redirect: 'manual',
    });
    clearTimeout(timeout);

    const contentType = response.headers.get('content-type');
    const lenHeader = response.headers.get('content-length');
    const contentLength = lenHeader ? Number(lenHeader) : null;
    const acceptRanges = response.headers.get('accept-ranges') === 'bytes';
    const reachable = response.status >= 200 && response.status < 400;

    const xfo = (response.headers.get('x-frame-options') || '').toUpperCase();
    const csp = (response.headers.get('content-security-policy') || '').toLowerCase();
    let frameBlocked = false;
    let framePolicyReason: string | null = null;

    if (xfo.includes('DENY') || xfo.includes('SAMEORIGIN')) {
      frameBlocked = true;
      framePolicyReason = `O servidor externo envia X-Frame-Options: ${xfo} e recusa incorporação em iframe.`;
    } else if (/frame-ancestors\s+[^;]*('none'|'self')/i.test(csp)) {
      frameBlocked = true;
      framePolicyReason =
        'O servidor externo restringe incorporação via Content-Security-Policy (frame-ancestors).';
    }

    return {
      reachable,
      statusCode: response.status,
      contentType,
      contentLength: Number.isFinite(contentLength) ? contentLength : null,
      acceptRanges,
      frameBlocked,
      framePolicyReason,
      message: reachable
        ? `Fonte acessível (HTTP ${response.status}).`
        : `Servidor respondeu com HTTP ${response.status}.`,
    };
  } catch (err: unknown) {
    return {
      reachable: false,
      statusCode: null,
      contentType: null,
      contentLength: null,
      acceptRanges: false,
      frameBlocked: false,
      framePolicyReason: null,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Tempo limite excedido ao verificar a fonte.'
          : 'Não foi possível contactar a origem remota.',
    };
  }
}

export function detectSeasonEpisodePattern(
  rawUrl: string
): PatternDetectionResult {
  const trimmed = rawUrl.trim();
  const notes: string[] = [];

  if (trimmed.includes('{episode}') || trimmed.includes('{ep}')) {
    const hasSeason = trimmed.includes('{season}');
    notes.push('Padrão explícito com placeholders detetado.');
    return {
      hasSequentialPattern: true,
      patternTemplate: trimmed
        .replace('{ep}', '{episode}')
        .replace('{s}', '{season}'),
      seasonToken: hasSeason ? '{season}' : null,
      episodeToken: '{episode}',
      seasonNumber: 1,
      episodeNumber: 1,
      episodePadding: 2,
      notes,
    };
  }

  const seMatch = trimmed.match(/(.*?[sS])(\d{1,2})([._-]?[eE])(\d{1,4})(.*)$/);
  if (seMatch) {
    const [, prefix, sNum, mid, eNum, suffix] = seMatch;
    notes.push(`Padrão S${sNum}E${eNum} reconhecido com preenchimento de ${eNum.length} dígitos.`);
    return {
      hasSequentialPattern: true,
      patternTemplate: `${prefix}{season}${mid}{episode}${suffix}`,
      seasonToken: sNum,
      episodeToken: eNum,
      seasonNumber: Number(sNum),
      episodeNumber: Number(eNum),
      episodePadding: eNum.length,
      notes,
    };
  }

  const slashMatch = trimmed.match(/^(.*\/)(\d{1,2})\/(\d{1,4})(\.[a-z0-9]+(?:\?.*)?)$/i);
  if (slashMatch) {
    const [, prefix, sNum, eNum, suffix] = slashMatch;
    notes.push(`Estrutura de diretórios /${sNum}/${eNum} detetada.`);
    return {
      hasSequentialPattern: true,
      patternTemplate: `${prefix}{season}/{episode}${suffix}`,
      seasonToken: sNum,
      episodeToken: eNum,
      seasonNumber: Number(sNum),
      episodeNumber: Number(eNum),
      episodePadding: eNum.length,
      notes,
    };
  }

  const epMatch = trimmed.match(/^(.*?(?:ep|episode|episodio)[-_ ]?)(\d{1,4})(.*)$/i);
  if (epMatch) {
    const [, prefix, eNum, suffix] = epMatch;
    notes.push(`Sequência numérica de episódio (${eNum}) identificada.`);
    return {
      hasSequentialPattern: true,
      patternTemplate: `${prefix}{episode}${suffix}`,
      seasonToken: null,
      episodeToken: eNum,
      seasonNumber: 1,
      episodeNumber: Number(eNum),
      episodePadding: eNum.length,
      notes,
    };
  }

  notes.push('Nenhuma sequência numérica clara de temporada/episódio encontrada neste link.');
  return {
    hasSequentialPattern: false,
    patternTemplate: null,
    seasonToken: null,
    episodeToken: null,
    seasonNumber: null,
    episodeNumber: null,
    episodePadding: 2,
    notes,
  };
}

export function buildUrlFromPattern(
  template: string,
  seasonNumber: number,
  episodeNumber: number,
  padding = 2
): string {
  const sPadded = String(seasonNumber).padStart(2, '0');
  const ePadded = String(episodeNumber).padStart(padding, '0');
  return template
    .replace(/\{season\}/g, sPadded)
    .replace(/\{episode\}/g, ePadded);
}

export interface ResolvedStreamResult {
  playable: boolean;
  type: 'm3u8' | 'mp4' | 'webm' | 'mkv' | 'embed' | 'blocked';
  streamUrl: string | null;
  viaExtraction: boolean;
  frameBlocked: boolean;
  framePolicyReason: string | null;
  corsAllowed: boolean;
  subtitles: Array<{ label: string; lang: string; url: string }>;
  variants: Array<{ label: string; url: string }>;
}

const STREAM_CACHE = new Map<
  string,
  { result: ResolvedStreamResult; expiresAt: number }
>();

function extractCandidateUrlsFromHtml(
  html: string,
  baseUrl: string
): {
  streams: string[];
  subtitles: string[];
  iframes: string[];
} {
  // Unescape JSON-escaped slashes so regex matches embedded Next.js/JSON strings cleanly
  const unescaped = html.replace(/\\\//g, '/').replace(/&amp;/g, '&');

  const rawM3u8 =
    unescaped.match(/https?:\/\/[^\s"'<>\\`]+\.m3u8(?:\?[^\s"'<>\\`]*)?/gi) || [];
  const rawMp4 =
    unescaped.match(/https?:\/\/[^\s"'<>\\`]+\.(?:mp4|webm)(?:\?[^\s"'<>\\`]*)?/gi) ||
    [];
  const srcMatches: string[] = [];
  const tagRegex = /<(?:video|source)[^>]+src=["']([^"']+)["']/gi;
  let tm: RegExpExecArray | null;
  while ((tm = tagRegex.exec(unescaped)) !== null) {
    try {
      srcMatches.push(new URL(tm[1], baseUrl).toString());
    } catch {
      // ignore invalid url
    }
  }

  const rawSubs =
    unescaped.match(/https?:\/\/[^\s"'<>\\`]+\.(?:vtt|srt)(?:\?[^\s"'<>\\`]*)?/gi) ||
    [];

  const iframes: string[] = [];
  const iframeRegex = /<iframe[^>]+src=["']([^"']+)["']/gi;
  let im: RegExpExecArray | null;
  while ((im = iframeRegex.exec(unescaped)) !== null) {
    try {
      const abs = new URL(im[1], baseUrl).toString();
      if (abs.startsWith('http://') || abs.startsWith('https://')) {
        iframes.push(abs);
      }
    } catch {
      // ignore
    }
  }

  // Deduplicate and rank higher-quality streams first (fd > 1080 > 720 > sd > ld)
  const scoreStream = (u: string): number => {
    const l = u.toLowerCase();
    let score = 0;
    if (l.includes('.m3u8')) score += 50;
    if (l.includes('.mp4')) score += 45;
    if (/(1080|fhd|-fd\.|full)/i.test(l)) score += 30;
    else if (/(720|-hd\.)/i.test(l)) score += 20;
    else if (/(-sd\.|480)/i.test(l)) score += 10;
    else if (/(-ld\.|360)/i.test(l)) score += 5;
    if (/(trailer|preview|sample|teaser)/i.test(l)) score -= 40;
    return score;
  };

  const allStreams = Array.from(
    new Set([...rawM3u8, ...rawMp4, ...srcMatches])
  ).sort((a, b) => scoreStream(b) - scoreStream(a));

  return {
    streams: allStreams,
    subtitles: Array.from(new Set(rawSubs)).slice(0, 6),
    iframes: Array.from(new Set(iframes)).slice(0, 4),
  };
}

export async function resolvePlayableStream(
  rawUrl: string,
  skipCache = false
): Promise<ResolvedStreamResult> {
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/uploads/')) {
    const lower = trimmed.toLowerCase();
    const type: ResolvedStreamResult['type'] = lower.includes('.m3u8')
      ? 'm3u8'
      : lower.includes('.webm')
        ? 'webm'
        : lower.includes('.mkv')
          ? 'mkv'
          : 'mp4';
    return {
      playable: true,
      type,
      streamUrl: trimmed,
      viaExtraction: false,
      frameBlocked: false,
      framePolicyReason: null,
      corsAllowed: true,
      subtitles: [],
      variants: [],
    };
  }

  if (!skipCache) {
    const cached = STREAM_CACHE.get(trimmed);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
  }

  const safety = await isSafeRemoteUrl(trimmed);
  if (!safety.safe) {
    return {
      playable: false,
      type: 'blocked',
      streamUrl: null,
      viaExtraction: false,
      frameBlocked: true,
      framePolicyReason: safety.reason || 'Endereço externo bloqueado.',
      corsAllowed: false,
      subtitles: [],
      variants: [],
    };
  }

  const originHeader = (() => {
    try {
      return new URL(trimmed).origin;
    } catch {
      return '';
    }
  })();

  const fetchHeaders: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0',
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(trimmed, {
      method: 'GET',
      headers: fetchHeaders,
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timer);

    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    const xfo = (resp.headers.get('x-frame-options') || '').toUpperCase();
    const csp = (resp.headers.get('content-security-policy') || '').toLowerCase();
    const acao = resp.headers.get('access-control-allow-origin') || '';
    const corsAllowed = acao === '*' || Boolean(acao);

    let frameBlocked = false;
    let framePolicyReason: string | null = null;
    if (xfo.includes('DENY') || xfo.includes('SAMEORIGIN')) {
      frameBlocked = true;
      framePolicyReason = `O servidor externo envia X-Frame-Options: ${xfo}.`;
    } else if (/frame-ancestors\s+[^;]*('none'|'self')/i.test(csp)) {
      frameBlocked = true;
      framePolicyReason = 'O servidor externo restringe frame-ancestors via CSP.';
    }

    // Direct video or HLS response
    if (
      ct.includes('mpegurl') ||
      trimmed.toLowerCase().includes('.m3u8')
    ) {
      resp.body?.cancel().catch(() => {});
      const directResult: ResolvedStreamResult = {
        playable: resp.ok,
        type: resp.ok ? 'm3u8' : 'blocked',
        streamUrl: resp.ok ? trimmed : null,
        viaExtraction: false,
        frameBlocked: !resp.ok,
        framePolicyReason: resp.ok ? null : `HTTP ${resp.status}`,
        corsAllowed,
        subtitles: [],
        variants: [],
      };
      STREAM_CACHE.set(trimmed, {
        result: directResult,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
      return directResult;
    }

    if (ct.startsWith('video/')) {
      resp.body?.cancel().catch(() => {});
      const vType: ResolvedStreamResult['type'] = ct.includes('webm')
        ? 'webm'
        : ct.includes('matroska')
          ? 'mkv'
          : 'mp4';
      const directResult: ResolvedStreamResult = {
        playable: resp.ok,
        type: resp.ok ? vType : 'blocked',
        streamUrl: resp.ok ? trimmed : null,
        viaExtraction: false,
        frameBlocked: !resp.ok,
        framePolicyReason: resp.ok ? null : `HTTP ${resp.status}`,
        corsAllowed,
        subtitles: [],
        variants: [],
      };
      STREAM_CACHE.set(trimmed, {
        result: directResult,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
      return directResult;
    }

    // HTML page — parse for real embedded .m3u8 / .mp4 / .webm streams
    if (resp.ok && (ct.includes('text/html') || ct.includes('application/xhtml') || ct === '')) {
      const html = (await resp.text()).slice(0, 600_000);
      if (html.trimStart().startsWith('#EXTM3U')) {
        const hlsResult: ResolvedStreamResult = {
          playable: true,
          type: 'm3u8',
          streamUrl: trimmed,
          viaExtraction: false,
          frameBlocked: false,
          framePolicyReason: null,
          corsAllowed,
          subtitles: [],
          variants: [],
        };
        STREAM_CACHE.set(trimmed, {
          result: hlsResult,
          expiresAt: Date.now() + 5 * 60 * 1000,
        });
        return hlsResult;
      }

      const candidates = extractCandidateUrlsFromHtml(html, resp.url || trimmed);
      const validVariants: Array<{ label: string; url: string }> = [];
      let chosenStream: {
        url: string;
        type: 'm3u8' | 'mp4' | 'webm';
        cors: boolean;
      } | null = null;

      for (const cand of candidates.streams.slice(0, 6)) {
        const candSafety = await isSafeRemoteUrl(cand);
        if (!candSafety.safe) continue;
        try {
          const isLikelyM3u8 = cand.toLowerCase().includes('.m3u8');
          const cCtrl = new AbortController();
          const cTimer = setTimeout(() => cCtrl.abort(), 4500);
          const cResp = await fetch(cand, {
            method: isLikelyM3u8 ? 'GET' : 'HEAD',
            headers: {
              ...fetchHeaders,
              ...(originHeader ? { Referer: `${originHeader}/`, Origin: originHeader } : {}),
            },
            signal: cCtrl.signal,
          });
          clearTimeout(cTimer);
          if (!cResp.ok && cResp.status !== 206) {
            cResp.body?.cancel().catch(() => {});
            continue;
          }
          const cCt = (cResp.headers.get('content-type') || '').toLowerCase();
          const cAcao = cResp.headers.get('access-control-allow-origin') || '';
          const isM3u8 = isLikelyM3u8 || cCt.includes('mpegurl');
          if (isM3u8) {
            const text = await cResp.text();
            if (!text.includes('#EXTM3U')) continue;
            const lower = cand.toLowerCase();
            const label = /-fd\.|1080/i.test(lower)
              ? 'Full HD'
              : /720|-hd\./i.test(lower)
                ? 'HD'
                : /-sd\.|480/i.test(lower)
                  ? 'SD'
                  : 'Auto';
            validVariants.push({ label, url: cand });
            if (!chosenStream) {
              chosenStream = {
                url: cand,
                type: 'm3u8',
                cors: cAcao === '*' || Boolean(cAcao),
              };
            }
          } else {
            cResp.body?.cancel().catch(() => {});
            const vType: 'mp4' | 'webm' = cand.toLowerCase().includes('.webm')
              ? 'webm'
              : 'mp4';
            if (!chosenStream) {
              chosenStream = {
                url: cand,
                type: vType,
                cors: cAcao === '*' || Boolean(cAcao),
              };
            }
          }
        } catch {
          // ignore unreachable candidate and test next
        }
      }

      if (chosenStream) {
        const result: ResolvedStreamResult = {
          playable: true,
          type: chosenStream.type,
          streamUrl: chosenStream.url,
          viaExtraction: true,
          frameBlocked: false,
          framePolicyReason: null,
          corsAllowed: chosenStream.cors,
          subtitles: candidates.subtitles.map((u, idx) => ({
            label: `Legenda ${idx + 1}`,
            lang: 'pt',
            url: u,
          })),
          variants: validVariants,
        };
        STREAM_CACHE.set(trimmed, {
          result,
          expiresAt: Date.now() + 10 * 60 * 1000,
        });
        return result;
      }

      // Check nested iframe if original page didn't expose direct streams
      for (const ifr of candidates.iframes) {
        const ifrProbe = await probeSourceUrl(ifr);
        if (ifrProbe.reachable && !ifrProbe.frameBlocked) {
          const result: ResolvedStreamResult = {
            playable: true,
            type: 'embed',
            streamUrl: ifr,
            viaExtraction: true,
            frameBlocked: false,
            framePolicyReason: null,
            corsAllowed: true,
            subtitles: [],
            variants: [],
          };
          STREAM_CACHE.set(trimmed, {
            result,
            expiresAt: Date.now() + 10 * 60 * 1000,
          });
          return result;
        }
      }
    }

    const fallbackResult: ResolvedStreamResult = {
      playable: !frameBlocked && resp.ok,
      type: !frameBlocked && resp.ok ? 'embed' : 'blocked',
      streamUrl: !frameBlocked && resp.ok ? trimmed : null,
      viaExtraction: false,
      frameBlocked,
      framePolicyReason,
      corsAllowed,
      subtitles: [],
      variants: [],
    };
    STREAM_CACHE.set(trimmed, {
      result: fallbackResult,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
    return fallbackResult;
  } catch (err: unknown) {
    return {
      playable: false,
      type: 'blocked',
      streamUrl: null,
      viaExtraction: false,
      frameBlocked: true,
      framePolicyReason:
        err instanceof Error && err.name === 'AbortError'
          ? 'Tempo limite excedido ao resolver a fonte.'
          : 'Não foi possível carregar a fonte externa.',
      corsAllowed: false,
      subtitles: [],
      variants: [],
    };
  }
}

export interface DiscoveredEpisode {
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  synopsis: string;
  thumbnailUrl: string;
  url: string;
}

export interface ExtractedPageMetadata {
  title: string;
  originalTitle: string;
  mediaType: 'movie' | 'series' | 'anime';
  synopsis: string;
  posterUrl: string;
  backdropUrl: string;
  releaseYear: number | null;
  genres: string[];
  language: string;
  audioType: 'dubbed' | 'subtitled' | 'original';
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodes: DiscoveredEpisode[];
  availableSeasons: Array<{
    seasonNumber: number;
    title: string;
    url: string;
  }>;
  sourceKind: 'next_data' | 'json_ld' | 'open_graph' | 'html';
}

const PAGE_META_CACHE = new Map<
  string,
  { data: ExtractedPageMetadata | null; expiresAt: number }
>();

const TMDB_IMAGE_CACHE = new Map<string, string>();

export async function preferRealTmdbImage(
  rawUrl: string,
  size: 'w500' | 'w1280' = 'w500'
): Promise<string> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';

  if (/^https?:\/\/image\.tmdb\.org\/t\/p\//i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }

  const hashMatch = trimmed.match(/\/([A-Za-z0-9]{27})\.(?:jpe?g|png|webp)(?:[?#].*)?$/i);
  if (!hashMatch?.[1]) {
    return trimmed;
  }

  const candidate = `https://image.tmdb.org/t/p/${size}/${hashMatch[1]}.jpg`;
  const cacheKey = `${size}:${hashMatch[1]}`;
  const cached = TMDB_IMAGE_CACHE.get(cacheKey);
  if (cached !== undefined) {
    return cached || trimmed;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const resp = await fetch(candidate, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (resp.ok) {
      TMDB_IMAGE_CACHE.set(cacheKey, candidate);
      return candidate;
    }
  } catch {
    // Keep original URL if verification times out or fails
  }

  TMDB_IMAGE_CACHE.set(cacheKey, '');
  return trimmed;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .trim();
}

function cleanMediaTitle(
  raw: string,
  stripSeasonSuffix = true
): {
  title: string;
  seasonFromTitle: number | null;
  audioHint: 'dubbed' | 'subtitled' | null;
  langHint: string | null;
} {
  let working = decodeHtmlEntities(raw);
  let audioHint: 'dubbed' | 'subtitled' | null = null;
  let langHint: string | null = null;

  const bracketMatches = working.match(/\[[^\]]+\]/g) || [];
  for (const b of bracketMatches) {
    const low = b.toLowerCase();
    if (low.includes('dublado') || low.includes('dub')) {
      audioHint = 'dubbed';
      langHint = low.includes('br') ? 'PT-BR' : 'PT-PT';
    } else if (low.includes('legenda') || low.includes('sub')) {
      audioHint = 'subtitled';
      langHint = 'PT';
    }
  }

  working = working
    .replace(/^(\s*\[[^\]]+\]\s*)+/g, '')
    .replace(/\s*\|.*$/, '')
    .replace(/\s+-\s+(?:assistir|ver|online|hd|123pelicula|playspelis).*$/i, '')
    .trim();

  let seasonFromTitle: number | null = null;
  const seasonMatch = working.match(
    /(?:\s*[-–:]?\s*)?(?:temporada|season)\s*(\d{1,3})\s*$/i
  );
  if (seasonMatch) {
    seasonFromTitle = Number(seasonMatch[1]);
    if (stripSeasonSuffix) {
      working = working
        .replace(/(?:\s*[-–:]?\s*)?(?:temporada|season)\s*\d{1,3}\s*$/i, '')
        .trim();
    }
  }

  return {
    title: working || raw.trim(),
    seasonFromTitle,
    audioHint,
    langHint,
  };
}

function isLikelyAnime(
  title: string,
  genres: string[],
  rawUrl: string
): boolean {
  const hay = `${title} ${genres.join(' ')} ${rawUrl}`.toLowerCase();
  if (/\b(anime|animes|ova|ona|fansub|crunchyroll)\b/i.test(hay)) {
    return true;
  }
  const jpAnimeTitles =
    /\b(naruto|one piece|frieren|jujutsu|kimetsu|demon slayer|attack on titan|shingeki|dragon ball|bleach|solo leveling|chainsaw man|death note|fullmetal|hunter x hunter|my hero academia|boku no hero|tokyo revengers|spy x family|dandadan|kaiju)\b/i;
  return jpAnimeTitles.test(hay);
}

function extractMetaTag(html: string, key: string): string {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const m = html.match(re1) || html.match(re2);
  return m ? decodeHtmlEntities(m[1]) : '';
}

export async function extractPageMetadata(
  rawUrl: string
): Promise<ExtractedPageMetadata | null> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('/uploads/')) return null;

  const lowerUrl = trimmed.toLowerCase();
  if (/\.(mp4|webm|mkv|m3u8|mpd)(\?.*)?$/i.test(lowerUrl)) {
    return null;
  }

  const cached = PAGE_META_CACHE.get(trimmed);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const safety = await isSafeRemoteUrl(trimmed);
  if (!safety.safe) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(trimmed, {
      method: 'GET',
      headers: { 'User-Agent': 'Mozilla/5.0' },
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!resp.ok) {
      resp.body?.cancel().catch(() => {});
      return null;
    }

    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (
      ct &&
      !ct.includes('text/html') &&
      !ct.includes('application/xhtml')
    ) {
      resp.body?.cancel().catch(() => {});
      return null;
    }

    const html = (await resp.text()).slice(0, 800_000);
    const finalUrl = resp.url || trimmed;
    const parsedFinal = new URL(finalUrl);

    const htmlTitleRaw = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || '';
    const ogTitleRaw =
      extractMetaTag(html, 'og:title') ||
      extractMetaTag(html, 'twitter:title');
    const metaDesc =
      extractMetaTag(html, 'og:description') ||
      extractMetaTag(html, 'description') ||
      extractMetaTag(html, 'twitter:description');
    const ogImage =
      extractMetaTag(html, 'og:image') ||
      extractMetaTag(html, 'twitter:image');
    const ogType = extractMetaTag(html, 'og:type').toLowerCase();

    // Strategy A: Next.js __NEXT_DATA__ (123pelicula, playspelis, etc.)
    const nextMatch = html.match(
      /<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
    );
    if (nextMatch?.[1]) {
      try {
        const nextJson = JSON.parse(nextMatch[1]) as {
          props?: { pageProps?: Record<string, unknown> };
        };
        const pp = nextJson?.props?.pageProps;
        if (pp && (pp.name || pp.episodeVo || pp.currentSeason)) {
          const rawName = String(pp.name || ogTitleRaw || htmlTitleRaw || '');
          const cleaned = cleanMediaTitle(rawName, true);

          const currentSeason = (pp.currentSeason || {}) as {
            seriesNo?: number;
            name?: string;
            websiteParam?: string;
            episodes?: Array<{
              id?: number;
              name?: number | string;
              seriesNo?: number;
              description?: string;
              imageUrl?: string;
            }>;
          };

          const rawSeasonNo =
            Number(currentSeason.seriesNo) || cleaned.seasonFromTitle || null;
          const currentEpNo = pp.currentEpisodeNumber
            ? Number(pp.currentEpisodeNumber)
            : null;

          const rawPosterUrl = String(pp.coverVerticalUrl || ogImage || '').trim();
          const rawBackdropUrl = String(
            pp.coverHorizontalUrl || pp.coverVerticalUrl || ogImage || ''
          ).trim();
          const [posterUrl, backdropUrl] = await Promise.all([
            preferRealTmdbImage(rawPosterUrl, 'w500'),
            preferRealTmdbImage(rawBackdropUrl, 'w1280'),
          ]);
          const synopsis = decodeHtmlEntities(
            String(pp.introduction || metaDesc || '')
          );
          const genres = Array.isArray(pp.tagNameList)
            ? pp.tagNameList.map((g) => String(g).trim()).filter(Boolean)
            : [];

          // Build clean base detail URL without trailing /{epNum}
          const pathParts = parsedFinal.pathname.split('/').filter(Boolean);
          if (pathParts.length > 0 && /^\d+$/.test(pathParts[pathParts.length - 1])) {
            pathParts.pop();
          }
          const baseDetailUrl = `${parsedFinal.origin}/${pathParts.join('/')}`;

          const episodeMap = new Map<number, DiscoveredEpisode>();
          const csEpisodes = Array.isArray(currentSeason.episodes)
            ? currentSeason.episodes
            : [];
          const seasonForEps = rawSeasonNo && rawSeasonNo > 0 ? rawSeasonNo : 1;

          for (const ep of csEpisodes) {
            const epNum = Number(ep.seriesNo || ep.name || 0);
            if (!epNum || epNum < 1) continue;
            const rawDesc = String(ep.description || '').trim();
            const isGenericEp =
              !rawDesc || /^episode\s*\d+$/i.test(rawDesc) || /^epis[oó]dio\s*\d+$/i.test(rawDesc);
            episodeMap.set(epNum, {
              seasonNumber: seasonForEps,
              episodeNumber: epNum,
              title: isGenericEp ? `Episódio ${epNum}` : decodeHtmlEntities(rawDesc),
              synopsis: '',
              thumbnailUrl: String(ep.imageUrl || backdropUrl || posterUrl || '').trim(),
              url: `${baseDetailUrl}/${epNum}`,
            });
          }

          const episodeVo = Array.isArray(pp.episodeVo)
            ? (pp.episodeVo as Array<{ seriesNo?: number; name?: string | null }>)
            : [];
          for (const evo of episodeVo) {
            const epNum = Number(evo.seriesNo || 0);
            if (!epNum || epNum < 1) continue;
            if (!episodeMap.has(epNum)) {
              const evoName = evo.name ? String(evo.name).trim() : '';
              episodeMap.set(epNum, {
                seasonNumber: seasonForEps,
                episodeNumber: epNum,
                title: evoName || `Episódio ${epNum}`,
                synopsis: '',
                thumbnailUrl: backdropUrl || posterUrl || '',
                url: `${baseDetailUrl}/${epNum}`,
              });
            }
          }

          const episodes = Array.from(episodeMap.values()).sort(
            (a, b) => a.episodeNumber - b.episodeNumber
          );

          const rawSeasons = Array.isArray(pp.seasons)
            ? (pp.seasons as Array<{
                seriesNo?: number;
                name?: string;
                websiteParam?: string;
              }>)
            : [];
          const availableSeasons = rawSeasons
            .filter((s) => Number(s.seriesNo) > 0 && s.websiteParam)
            .map((s) => {
              const sParts = [...pathParts];
              if (sParts.length > 0 && currentSeason.websiteParam) {
                const idx = sParts.lastIndexOf(currentSeason.websiteParam);
                if (idx >= 0) {
                  sParts[idx] = String(s.websiteParam);
                } else {
                  sParts[sParts.length - 1] = String(s.websiteParam);
                }
              }
              return {
                seasonNumber: Number(s.seriesNo),
                title:
                  s.name && s.name !== 'not_season'
                    ? String(s.name)
                    : `Temporada ${s.seriesNo}`,
                url: `${parsedFinal.origin}/${sParts.join('/')}`,
              };
            });

          const isExplicitMovieUrl =
            /\/(?:detail\/)?(?:movie|filme|pelicula)\//i.test(parsedFinal.pathname);
          const hasExplicitSeasonName = Boolean(
            currentSeason.name &&
              currentSeason.name !== 'not_season' &&
              !/^(?:default|movie|filme|pelicula)$/i.test(String(currentSeason.name).trim())
          );
          const titleIsMultiPartMovie = isMultiPartMovieTitle(cleaned.title);
          const subjectTypeNum = Number(pp.subjectType || 0);
          const isExplicitMovieSubject = subjectTypeNum === 1;

          const hasSeriesSignals =
            !isExplicitMovieUrl &&
            !isExplicitMovieSubject &&
            (episodes.length > 1 ||
              availableSeasons.length > 1 ||
              (rawSeasonNo !== null && hasExplicitSeasonName && !titleIsMultiPartMovie) ||
              /(?:season|temporada)[-_ ]?\d+/i.test(rawName + finalUrl));

          const mediaType: ExtractedPageMetadata['mediaType'] =
            !hasSeriesSignals
              ? 'movie'
              : isLikelyAnime(cleaned.title, genres, finalUrl)
                ? 'anime'
                : 'series';

          const audioType: ExtractedPageMetadata['audioType'] =
            cleaned.audioHint ||
            (Number(pp.dubMode) === 1
              ? 'dubbed'
              : pp.subtitlesType
                ? 'subtitled'
                : 'original');
          const language =
            cleaned.langHint ||
            (audioType === 'dubbed'
              ? 'PT-PT'
              : audioType === 'subtitled'
                ? 'PT'
                : String(pp.audioLanguageCode || 'PT-PT').toUpperCase());

          const meta: ExtractedPageMetadata = {
            title: cleaned.title,
            originalTitle: cleaned.title,
            mediaType,
            synopsis,
            posterUrl,
            backdropUrl,
            releaseYear: null,
            genres,
            language,
            audioType,
            seasonNumber:
              mediaType === 'movie' ? null : rawSeasonNo,
            episodeNumber:
              mediaType === 'movie' ? null : currentEpNo,
            episodes: mediaType === 'movie' ? [] : episodes,
            availableSeasons: mediaType === 'movie' ? [] : availableSeasons,
            sourceKind: 'next_data',
          };

          PAGE_META_CACHE.set(trimmed, {
            data: meta,
            expiresAt: Date.now() + 5 * 60 * 1000,
          });
          return meta;
        }
      } catch {
        // Fall through to JSON-LD / OpenGraph parsing
      }
    }

    // Strategy B: Schema.org JSON-LD
    const ldScripts = Array.from(
      html.matchAll(
        /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
      )
    );
    let ldObj: Record<string, unknown> | null = null;
    for (const m of ldScripts) {
      try {
        const parsed = JSON.parse(m[1]) as Record<string, unknown>;
        const items = Array.isArray(parsed['@graph'])
          ? (parsed['@graph'] as Array<Record<string, unknown>>)
          : Array.isArray(parsed)
            ? (parsed as Array<Record<string, unknown>>)
            : [parsed];
        const match = items.find((it) => {
          const t = String(it?.['@type'] || '').toLowerCase();
          return (
            t.includes('movie') ||
            t.includes('tvseries') ||
            t.includes('tvseason') ||
            t.includes('tvepisode') ||
            t.includes('videoobject')
          );
        });
        if (match) {
          ldObj = match;
          break;
        }
      } catch {
        // ignore malformed JSON-LD
      }
    }

    const ldType = String(ldObj?.['@type'] || '').toLowerCase();
    const partOfSeries = ldObj?.partOfSeries as { name?: string } | undefined;
    const rawCandidateTitle =
      String(partOfSeries?.name || ldObj?.name || ogTitleRaw || htmlTitleRaw || '');
    const cleaned = cleanMediaTitle(rawCandidateTitle, true);

    const ldImageRaw = ldObj?.image;
    const ldImage =
      typeof ldImageRaw === 'string'
        ? ldImageRaw
        : Array.isArray(ldImageRaw)
          ? String(ldImageRaw[0] || '')
          : typeof (ldImageRaw as { url?: string } | undefined)?.url === 'string'
            ? String((ldImageRaw as { url?: string }).url)
            : '';

    const ldGenreRaw = ldObj?.genre;
    const genres = Array.isArray(ldGenreRaw)
      ? ldGenreRaw.map((g) => String(g).trim()).filter(Boolean)
      : typeof ldGenreRaw === 'string'
        ? ldGenreRaw.split(',').map((g) => g.trim()).filter(Boolean)
        : [];

    const ldDate = String(ldObj?.datePublished || ldObj?.uploadDate || '');
    const yearMatch = ldDate.match(/^(\d{4})/);
    const releaseYear = yearMatch ? Number(yearMatch[1]) : null;

    const synopsis = decodeHtmlEntities(
      String(ldObj?.description || metaDesc || '')
    );
    const rawPosterUrl = (ldImage || ogImage || '').trim();
    const [posterUrl, backdropUrl] = await Promise.all([
      preferRealTmdbImage(rawPosterUrl, 'w500'),
      preferRealTmdbImage(rawPosterUrl, 'w1280'),
    ]);

    // Discover episode links from JSON-LD or HTML anchors
    const discoveredMap = new Map<number, DiscoveredEpisode>();
    const seasonGuess =
      Number(ldObj?.seasonNumber) || cleaned.seasonFromTitle || 1;

    if (Array.isArray(ldObj?.episode)) {
      for (const ep of ldObj.episode as Array<Record<string, unknown>>) {
        const epNum = Number(ep.episodeNumber || 0);
        const epUrl = ep.url ? new URL(String(ep.url), finalUrl).toString() : '';
        if (epNum > 0 && epUrl) {
          discoveredMap.set(epNum, {
            seasonNumber: seasonGuess,
            episodeNumber: epNum,
            title: ep.name ? decodeHtmlEntities(String(ep.name)) : `Episódio ${epNum}`,
            synopsis: ep.description ? decodeHtmlEntities(String(ep.description)) : '',
            thumbnailUrl: posterUrl,
            url: epUrl,
          });
        }
      }
    }

    const isExplicitMovieUrl =
      /\/(?:detail\/)?(?:movie|filme|pelicula)\//i.test(parsedFinal.pathname);
    const ldSaysSeries =
      ldType.includes('tvseries') ||
      ldType.includes('tvseason') ||
      ldType.includes('tvepisode');

    if (discoveredMap.size === 0 && (!isExplicitMovieUrl || ldSaysSeries)) {
      let baseOrigin = '';
      let basePath = '';
      try {
        baseOrigin = parsedFinal.origin;
        basePath = parsedFinal.pathname.replace(/\/\d+\/?$/, '');
      } catch {
        // ignore URL parse error
      }
      const candidateLinkRegex =
        /(?:<(?:a|option)[^>]+(?:href|value)=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:a|option)>|data-(?:url|src|href|episode-url)=["']([^"']+)["'][^>]*>([\s\S]*?)<)/gi;
      let am: RegExpExecArray | null;
      while ((am = candidateLinkRegex.exec(html)) !== null) {
        const href = am[1] || am[3] || '';
        const anchorText = (am[2] || am[4] || '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
        let absUrl: string;
        let parsedCandidate: URL;
        try {
          parsedCandidate = new URL(href, finalUrl);
          if (parsedCandidate.protocol !== 'http:' && parsedCandidate.protocol !== 'https:') continue;
          absUrl = parsedCandidate.toString();
        } catch {
          continue;
        }
        const sameBaseEpisode =
          baseOrigin &&
          basePath &&
          basePath.length > 1 &&
          parsedCandidate.origin === baseOrigin &&
          parsedCandidate.pathname.startsWith(`${basePath}/`)
            ? parsedCandidate.pathname
                .slice(basePath.length + 1)
                .match(/^(\d{1,4})\/?$/)
            : null;
        const epMatch =
          sameBaseEpisode ||
          absUrl.match(/(?:episodio|episode|ep)[-_ /=?]?(\d{1,4})(?:[/?#&.]|$)/i) ||
          absUrl.match(/s\d{1,2}[._-]?e(\d{1,4})/i) ||
          absUrl.match(/(?:season|temporada)[-_ ]?\d+[^/]*\/(\d{1,4})(?:[/?#]|$)/i) ||
          absUrl.match(/\/\d{1,2}\/(\d{1,3})(?:[/?#.]|$)/i) ||
          anchorText.match(/^(?:epis[oó]dio|episode|ep\.?)\s*(\d{1,4})\b/i);
        if (epMatch) {
          const epNum = Number(epMatch[1]);
          if (epNum > 0 && epNum <= 500 && !discoveredMap.has(epNum)) {
            discoveredMap.set(epNum, {
              seasonNumber: seasonGuess,
              episodeNumber: epNum,
              title:
                anchorText && anchorText.length <= 80 && !/^\d+$/.test(anchorText)
                  ? decodeHtmlEntities(anchorText)
                  : `Episódio ${epNum}`,
              synopsis: '',
              thumbnailUrl: posterUrl,
              url: absUrl,
            });
          }
        }
      }
    }

    const episodes =
      discoveredMap.size >= 2
        ? Array.from(discoveredMap.values()).sort(
            (a, b) => a.episodeNumber - b.episodeNumber
          )
        : [];

    const titleIsMultiPartMovie = isMultiPartMovieTitle(cleaned.title);
    const hasSeriesSignals =
      !isExplicitMovieUrl &&
      !titleIsMultiPartMovie &&
      (episodes.length >= 2 ||
        ldSaysSeries ||
        ogType.includes('tv_show') ||
        ogType.includes('episode') ||
        cleaned.seasonFromTitle !== null ||
        /(?:temporada|season)[-_ /]?\d+/i.test(finalUrl));

    const mediaType: ExtractedPageMetadata['mediaType'] = !hasSeriesSignals
      ? 'movie'
      : isLikelyAnime(cleaned.title, genres, finalUrl)
        ? 'anime'
        : 'series';

    const explicitEpisodeNo = ldObj?.episodeNumber
      ? Number(ldObj.episodeNumber)
      : null;

    const meta: ExtractedPageMetadata = {
      title: cleaned.title,
      originalTitle: cleaned.title,
      mediaType,
      synopsis,
      posterUrl,
      backdropUrl: backdropUrl || posterUrl,
      releaseYear,
      genres,
      language: cleaned.langHint || 'PT-PT',
      audioType: cleaned.audioHint || 'original',
      seasonNumber: mediaType === 'movie' ? null : seasonGuess,
      episodeNumber: mediaType === 'movie' ? null : explicitEpisodeNo,
      episodes,
      availableSeasons: [],
      sourceKind: ldObj ? 'json_ld' : ogTitleRaw ? 'open_graph' : 'html',
    };

    PAGE_META_CACHE.set(trimmed, {
      data: meta,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
    return meta;
  } catch {
    return null;
  }
}
