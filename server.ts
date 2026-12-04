import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import express, { Request, Response } from 'express';
import multer from 'multer';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  advertisements,
  contentRequests,
  downloadTokens,
  episodes,
  mediaItems,
  mediaUploads,
  seasons,
  sourceHistory,
  SubtitleTrack,
  systemSettings,
  videoSources,
} from './src/db/schema.ts';
import { AuthRequest, optionalAuth, requireAdmin, requireAuth } from './src/middleware/auth.ts';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_MS,
  claimFirstAdmin,
  getAdminAuthStatus,
  issueAdminSessionToken,
  updateAdminPassword,
  verifyAdminLogin,
} from './src/server/adminAuth.ts';
import {
  BackupMediaEntry,
  buildBackupZipBuffer,
  parseBackupZipBuffer,
} from './src/server/backupEngine.ts';
import {
  checkTmdbMediaKind,
  cleanSeriesTitle,
  enrichMediaMetadata,
  fetchTmdbDetailsWithSeasons,
  fetchTmdbTrendingOrUpdates,
  findDuplicateMedia,
  isTmdbConfigured,
  searchMetadata,
} from './src/server/metadataEngine.ts';
import { ensureInitialSeed } from './src/server/seed.ts';
import {
  analyzeSourceLink,
  buildUrlFromPattern,
  createSlug,
  detectSeasonEpisodePattern,
  extractPageMetadata,
  isMultiPartMovieTitle,
  isSafeRemoteUrl,
  normalizeSourceUrl,
  normalizeTitle,
  preferRealTmdbImage,
  probeSourceUrl,
  resolvePlayableStream,
} from './src/server/sourceEngine.ts';

const ROOT_DIR = process.cwd();
const UPLOADS_DIR = path.resolve(ROOT_DIR, 'uploads');
const UPLOAD_SUBDIRS = ['videos', 'subtitles', 'images'] as const;

for (const sub of UPLOAD_SUBDIRS) {
  fs.mkdirSync(path.join(UPLOADS_DIR, sub), { recursive: true });
}

const DEFAULT_LIVE_ORIGIN =
  'https://ais-pre-miuzxdrwrmqp5sbhgukat6-174185651316.europe-west2.run.app';

let proxySigningSecret: Buffer | null = null;

async function getProxySigningSecret(): Promise<Buffer> {
  if (proxySigningSecret) return proxySigningSecret;
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    proxySigningSecret = Buffer.from(envSecret, 'utf-8');
    return proxySigningSecret;
  }
  try {
    const [row] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, 'session_secret'))
      .limit(1);
    const hex = (row?.valueJson as { hex?: string } | undefined)?.hex;
    if (hex && hex.length >= 32) {
      proxySigningSecret = Buffer.from(hex, 'hex');
      return proxySigningSecret;
    }
  } catch {
    // fallback to ephemeral secret
  }
  proxySigningSecret = crypto.randomBytes(32);
  return proxySigningSecret;
}

async function signProxyUrl(targetUrl: string): Promise<string> {
  const secret = await getProxySigningSecret();
  return crypto.createHmac('sha256', secret).update(targetUrl).digest('base64url');
}

async function verifyProxySignature(targetUrl: string, sig: string): Promise<boolean> {
  if (!targetUrl || !sig) return false;
  const expected = await signProxyUrl(targetUrl);
  const a = Buffer.from(expected, 'utf-8');
  const b = Buffer.from(sig, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function getSetting<T>(key: string, defaultValue: T): Promise<T> {
  try {
    const [row] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, key))
      .limit(1);
    if (row && row.valueJson) {
      return row.valueJson as unknown as T;
    }
  } catch {
    // fallback to default
  }
  return defaultValue;
}

async function setSetting(key: string, valueJson: Record<string, unknown>) {
  await db
    .insert(systemSettings)
    .values({ key, valueJson, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { valueJson, updatedAt: new Date() },
    });
}

async function ensureUniqueSlug(title: string): Promise<string> {
  const base = createSlug(title);
  const existing = await db
    .select({ id: mediaItems.id })
    .from(mediaItems)
    .where(eq(mediaItems.slug, base))
    .limit(1);
  if (existing.length === 0) return base;
  return `${base}-${Date.now().toString(36).slice(-5)}`;
}

async function ensureSeasonRecord(
  mediaItemId: number,
  seasonNumber: number,
  title?: string,
  synopsis?: string,
  posterUrl?: string
) {
  const safeNum = Math.max(1, Math.round(seasonNumber));
  const [existing] = await db
    .select()
    .from(seasons)
    .where(and(eq(seasons.mediaItemId, mediaItemId), eq(seasons.seasonNumber, safeNum)))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(seasons)
    .values({
      mediaItemId,
      seasonNumber: safeNum,
      title: title?.trim() || `Temporada ${safeNum}`,
      synopsis: synopsis || '',
      posterUrl: posterUrl || '',
      downloadEnabled: true,
    })
    .returning();
  return created;
}

async function ensureEpisodeRecord(params: {
  mediaItemId: number;
  seasonId: number;
  seasonNumber: number;
  episodeNumber: number;
  title?: string;
  synopsis?: string;
  durationSeconds?: number;
  thumbnailUrl?: string;
}) {
  const safeSeason = Math.max(1, Math.round(params.seasonNumber));
  const safeEp = Math.max(1, Math.round(params.episodeNumber));

  const [existing] = await db
    .select()
    .from(episodes)
    .where(
      and(
        eq(episodes.mediaItemId, params.mediaItemId),
        eq(episodes.seasonNumber, safeSeason),
        eq(episodes.episodeNumber, safeEp)
      )
    )
    .limit(1);
  if (existing) {
    if (
      params.title &&
      params.title.trim() &&
      existing.title !== params.title.trim() &&
      /^epis[oó]dio\s*\d+$/i.test(existing.title)
    ) {
      const [updated] = await db
        .update(episodes)
        .set({ title: params.title.trim() })
        .where(eq(episodes.id, existing.id))
        .returning();
      return updated;
    }
    return existing;
  }

  const [created] = await db
    .insert(episodes)
    .values({
      mediaItemId: params.mediaItemId,
      seasonId: params.seasonId,
      seasonNumber: safeSeason,
      episodeNumber: safeEp,
      title: params.title?.trim() || `Episódio ${safeEp}`,
      synopsis: params.synopsis || '',
      durationSeconds: params.durationSeconds || 0,
      thumbnailUrl: params.thumbnailUrl || '',
      isActive: true,
      downloadEnabled: true,
      sortOrder: safeEp,
    })
    .returning();
  return created;
}

async function importTmdbSeasonsForMedia(
  mediaId: number,
  tmdbId: number,
  mediaType: 'movie' | 'series' | 'anime'
) {
  if (mediaType === 'movie' || !tmdbId) return;
  try {
    const details = await fetchTmdbDetailsWithSeasons(tmdbId, mediaType);
    if (!details || !Array.isArray(details.seasons)) return;

    for (const s of details.seasons) {
      const seasonRow = await ensureSeasonRecord(
        mediaId,
        s.seasonNumber,
        s.title,
        s.synopsis,
        s.posterUrl
      );
      for (const ep of s.episodes || []) {
        await ensureEpisodeRecord({
          mediaItemId: mediaId,
          seasonId: seasonRow.id,
          seasonNumber: s.seasonNumber,
          episodeNumber: ep.episodeNumber,
          title: ep.title,
          synopsis: ep.synopsis,
          durationSeconds: ep.durationSeconds,
          thumbnailUrl: ep.thumbnailUrl,
        });
      }
    }
  } catch (err) {
    console.warn('TMDB seasons import warning:', err);
  }
}

async function resolveLinkedRequestsForMedia(mediaId: number, mediaTitle: string) {
  try {
    const norm = normalizeTitle(mediaTitle);
    const pending = await db
      .select()
      .from(contentRequests)
      .where(eq(contentRequests.status, 'recebido'));

    for (const reqRow of pending) {
      if (
        reqRow.linkedMediaId === mediaId ||
        reqRow.normalizedTitle === norm
      ) {
        const nextHistory = [
          ...(Array.isArray(reqRow.historyJson) ? reqRow.historyJson : []),
          {
            status: 'disponivel',
            note: 'Fonte adicionada ao catálogo.',
            actor: 'system',
            at: new Date().toISOString(),
          },
        ];
        await db
          .update(contentRequests)
          .set({
            status: 'disponivel',
            linkedMediaId: mediaId,
            historyJson: nextHistory,
            updatedAt: new Date(),
          })
          .where(eq(contentRequests.id, reqRow.id));
      }
    }
  } catch {
    // non-fatal request sync
  }
}

function buildEffectiveSourceUrl(
  rawUrl: string,
  seasonParam: number | null,
  episodeParam: number | null
): string {
  const trimmed = rawUrl.trim();
  if (!seasonParam && !episodeParam) return trimmed;

  const sNum = seasonParam || 1;
  const eNum = episodeParam || 1;

  if (trimmed.includes('{episode}') || trimmed.includes('{ep}') || trimmed.includes('{season}')) {
    const tpl = trimmed.replace(/\{ep\}/g, '{episode}').replace(/\{s\}/g, '{season}');
    return buildUrlFromPattern(tpl, sNum, eNum, 2);
  }

  const pattern = detectSeasonEpisodePattern(trimmed);
  if (pattern.hasSequentialPattern && pattern.patternTemplate) {
    return buildUrlFromPattern(pattern.patternTemplate, sNum, eNum, pattern.episodePadding);
  }

  if (/\/detail\/drama\//i.test(trimmed) && !/\/\d+\/?$/.test(trimmed)) {
    return `${trimmed.replace(/\/+$/, '')}/${eNum}`;
  }

  return trimmed;
}

function resolveSafeUploadPath(publicUrl: string): string | null {
  if (!publicUrl.startsWith('/uploads/')) return null;
  const rel = publicUrl.replace(/^\/uploads\//, '');
  const resolved = path.resolve(UPLOADS_DIR, rel);
  if (resolved !== UPLOADS_DIR && !resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function convertSrtToVtt(srtContent: string): string {
  const clean = srtContent.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const converted = clean.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    '$1.$2 --> $3.$4'
  );
  return `WEBVTT\n\n${converted}\n`;
}

function sanitizeFileName(raw: string): string {
  const base = path.basename(raw || 'file');
  return base.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || forwardedProto.includes('https');
}

function buildAdminCookieHeader(req: Request, value: string, maxAgeMs: number): string {
  const maxAgeSec = Math.max(0, Math.floor(maxAgeMs / 1000));
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function setAdminSessionCookie(req: Request, res: Response, token: string): void {
  res.append('Set-Cookie', buildAdminCookieHeader(req, token, ADMIN_SESSION_TTL_MS));
}

function clearAdminSessionCookie(req: Request, res: Response): void {
  res.append('Set-Cookie', buildAdminCookieHeader(req, '', 0));
}

async function startServer() {
  await ensureInitialSeed();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  // CSRF check for cookie-only state-changing admin/auth calls when Origin is supplied
  app.use('/api', (req, res, next) => {
    if (
      (req.path.startsWith('/admin') || req.path === '/auth/admin-logout') &&
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())
    ) {
      const origin = req.get('origin');
      const authHeader = req.get('authorization');
      if (origin && (!authHeader || !authHeader.startsWith('Bearer '))) {
        try {
          const originHost = new URL(origin).host;
          const expectedHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
          if (expectedHost && originHost !== expectedHost) {
            return res.status(403).json({ error: 'Origem não autorizada para esta operação.' });
          }
        } catch {
          return res.status(403).json({ error: 'Origem inválida.' });
        }
      }
    }
    next();
  });

  app.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      setHeaders: (res) => {
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Accept-Ranges', 'bytes');
      },
    })
  );

  // Allow iframe embedding for /embed routes and public embed APIs
  app.use('/embed', (_req, res, next) => {
    res.removeHeader('X-Frame-Options');
    res.setHeader('Content-Security-Policy', "frame-ancestors *");
    next();
  });

  // =========================================================================
  // AUTH ROUTES
  // =========================================================================

  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    let refreshedToken: string | undefined;
    if (req.dbUser?.role === 'admin' && req.dbUser.email) {
      try {
        refreshedToken = await issueAdminSessionToken(
          req.dbUser.email,
          req.dbUser.uid
        );
        setAdminSessionCookie(req, res, refreshedToken);
      } catch {
        // Non-fatal cookie refresh error
      }
    }
    res.json({ user: req.dbUser, token: refreshedToken });
  });

  app.get('/api/auth/admin-status', async (_req: Request, res: Response) => {
    try {
      const status = await getAdminAuthStatus();
      res.setHeader('Cache-Control', 'no-store');
      res.json(status);
    } catch (err) {
      console.error('Admin status error:', err);
      res.status(500).json({ error: 'Erro ao verificar estado administrativo.' });
    }
  });

  app.post('/api/auth/admin-claim', async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body || {};
      const result = await claimFirstAdmin(
        String(email || ''),
        String(password || '')
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      setAdminSessionCookie(req, res, result.token);
      return res.json({ token: result.token, user: result.user });
    } catch (err) {
      console.error('Admin claim error:', err);
      return res.status(500).json({ error: 'Erro interno ao configurar acesso.' });
    }
  });

  app.post('/api/auth/admin-login', async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body || {};
      const result = await verifyAdminLogin(
        String(email || ''),
        String(password || '')
      );
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error });
      }
      setAdminSessionCookie(req, res, result.token);
      return res.json({ token: result.token, user: result.user });
    } catch (err) {
      console.error('Admin login error:', err);
      return res.status(500).json({ error: 'Erro interno ao autenticar.' });
    }
  });

  app.post('/api/auth/admin-logout', (req: Request, res: Response) => {
    clearAdminSessionCookie(req, res);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  app.post(
    '/api/admin/auth/change-password',
    requireAdmin,
    async (req: AuthRequest, res: Response) => {
      try {
        const { newPassword } = req.body || {};
        const result = await updateAdminPassword(
          req.dbUser?.email || '',
          String(newPassword || '')
        );
        if (!result.ok) {
          return res.status(result.status).json({ error: result.error });
        }
        setAdminSessionCookie(req, res, result.token);
        return res.json({ ok: true, token: result.token, user: result.user });
      } catch (err) {
        console.error('Change password error:', err);
        return res.status(500).json({ error: 'Erro ao atualizar palavra-passe.' });
      }
    }
  );

  // =========================================================================
  // PUBLIC CATALOG & PLAYER CONFIG ROUTES
  // =========================================================================

  app.get('/api/player-config', async (_req: Request, res: Response) => {
    const playerSettings = await getSetting('player', { activeSkin: 'vagaplay' });
    const activePlayerSkin =
      playerSettings.activeSkin === 'cinema-hybrid'
        ? 'cinema-hybrid'
        : playerSettings.activeSkin === 'mobile-touch'
          ? 'mobile-touch'
          : 'vagaplay';
    res.setHeader('Cache-Control', 'no-store');
    res.json({ activePlayerSkin });
  });

  app.get('/api/ads/public', async (req: Request, res: Response) => {
    try {
      const placement = String(req.query.placement || '').trim();
      const rows = await db
        .select()
        .from(advertisements)
        .where(
          placement
            ? and(
                eq(advertisements.isActive, true),
                eq(advertisements.placement, placement)
              )
            : eq(advertisements.isActive, true)
        )
        .orderBy(asc(advertisements.priority), desc(advertisements.id));

      const adsSetting = await getSetting('ads', { playerAdCooldownSeconds: 30 });
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ads: rows,
        playerAdCooldownSeconds: Number(adsSetting.playerAdCooldownSeconds) || 30,
      });
    } catch (err) {
      console.error('Public ads error:', err);
      res.json({ ads: [], playerAdCooldownSeconds: 30 });
    }
  });

  app.get('/api/catalog', async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || '').trim();
      const type = String(req.query.type || 'all').trim().toLowerCase();
      const limitParam = req.query.limit ? Number(req.query.limit) : null;

      const [allMedia, activeSources, activeEpisodes, allSeasons, downloadSettings] =
        await Promise.all([
          db
            .select()
            .from(mediaItems)
            .where(
              and(
                eq(mediaItems.status, 'active'),
                eq(mediaItems.visibility, 'public')
              )
            )
            .orderBy(desc(mediaItems.updatedAt), desc(mediaItems.id)),
          db
            .select({
              id: videoSources.id,
              mediaItemId: videoSources.mediaItemId,
            })
            .from(videoSources)
            .where(eq(videoSources.isActive, true)),
          db
            .select({
              id: episodes.id,
              mediaItemId: episodes.mediaItemId,
            })
            .from(episodes)
            .where(eq(episodes.isActive, true)),
          db
            .select({
              id: seasons.id,
              mediaItemId: seasons.mediaItemId,
            })
            .from(seasons),
          getSetting('downloads', { globalEnabled: true, tokenTtlMinutes: 15 }),
        ]);

      const sourceCountMap = new Map<number, number>();
      for (const s of activeSources) {
        sourceCountMap.set(s.mediaItemId, (sourceCountMap.get(s.mediaItemId) || 0) + 1);
      }

      const epCountMap = new Map<number, number>();
      for (const ep of activeEpisodes) {
        epCountMap.set(ep.mediaItemId, (epCountMap.get(ep.mediaItemId) || 0) + 1);
      }

      const seasonCountMap = new Map<number, number>();
      for (const s of allSeasons) {
        seasonCountMap.set(s.mediaItemId, (seasonCountMap.get(s.mediaItemId) || 0) + 1);
      }

      const normQ = q ? normalizeTitle(q) : '';
      const filtered = [];

      for (const item of allMedia) {
        const sourcesCount = sourceCountMap.get(item.id) || 0;
        if (sourcesCount === 0) continue;

        if (type !== 'all' && type !== '' && item.mediaType !== type) {
          continue;
        }

        if (q) {
          const matchesId =
            (item.imdbId && item.imdbId.toLowerCase() === q.toLowerCase()) ||
            (item.tmdbId && String(item.tmdbId) === q);
          const matchesTitle =
            (normQ && item.normalizedTitle.includes(normQ)) ||
            (normQ &&
              item.originalTitle &&
              normalizeTitle(item.originalTitle).includes(normQ)) ||
            item.title.toLowerCase().includes(q.toLowerCase());
          const matchesAlt = Array.isArray(item.altTitles)
            ? item.altTitles.some((alt) => normalizeTitle(alt).includes(normQ))
            : false;

          if (!matchesId && !matchesTitle && !matchesAlt) {
            continue;
          }
        }

        filtered.push({
          ...item,
          seasonsCount: seasonCountMap.get(item.id) || 0,
          episodesCount: epCountMap.get(item.id) || 0,
          sourcesCount,
          hasPlayableSource: sourcesCount > 0,
        });
      }

      const finalItems =
        limitParam && Number.isFinite(limitParam) && limitParam > 0
          ? filtered.slice(0, limitParam)
          : filtered;

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        items: finalItems,
        globalDownloadsEnabled: Boolean(downloadSettings.globalEnabled),
      });
    } catch (err) {
      console.error('Catalog error:', err);
      res.status(500).json({ error: 'Erro ao carregar catálogo.' });
    }
  });

  app.get('/api/catalog/:idOrSlug', async (req: Request, res: Response) => {
    try {
      const rawParam = decodeURIComponent(String(req.params.idOrSlug || '').trim());
      if (!rawParam) {
        return res.status(400).json({ error: 'Identificador em falta.' });
      }

      let foundItem = null;
      if (/^\d+$/.test(rawParam)) {
        const numId = Number(rawParam);
        const [byId] = await db
          .select()
          .from(mediaItems)
          .where(eq(mediaItems.id, numId))
          .limit(1);
        foundItem = byId || null;

        if (!foundItem) {
          const [byTmdb] = await db
            .select()
            .from(mediaItems)
            .where(eq(mediaItems.tmdbId, numId))
            .limit(1);
          foundItem = byTmdb || null;
        }
      }

      if (!foundItem) {
        const [bySlug] = await db
          .select()
          .from(mediaItems)
          .where(eq(mediaItems.slug, rawParam))
          .limit(1);
        foundItem = bySlug || null;
      }

      if (!foundItem && /^tt\d{6,10}$/i.test(rawParam)) {
        const [byImdb] = await db
          .select()
          .from(mediaItems)
          .where(eq(mediaItems.imdbId, rawParam.toLowerCase()))
          .limit(1);
        foundItem = byImdb || null;
      }

      if (!foundItem || foundItem.status !== 'active' || foundItem.visibility === 'private') {
        return res.status(404).json({ error: 'Conteúdo não encontrado.' });
      }

      const [seasonsList, episodesList, sourcesList, downloadSettings, playerSettings] =
        await Promise.all([
          db
            .select()
            .from(seasons)
            .where(eq(seasons.mediaItemId, foundItem.id))
            .orderBy(asc(seasons.seasonNumber)),
          db
            .select()
            .from(episodes)
            .where(
              and(eq(episodes.mediaItemId, foundItem.id), eq(episodes.isActive, true))
            )
            .orderBy(asc(episodes.seasonNumber), asc(episodes.episodeNumber)),
          db
            .select()
            .from(videoSources)
            .where(
              and(
                eq(videoSources.mediaItemId, foundItem.id),
                eq(videoSources.isActive, true)
              )
            )
            .orderBy(asc(videoSources.priority), desc(videoSources.compatibilityScore)),
          getSetting('downloads', { globalEnabled: true, tokenTtlMinutes: 15 }),
          getSetting('player', { activeSkin: 'vagaplay' }),
        ]);

      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        item: {
          ...foundItem,
          seasonsCount: seasonsList.length,
          episodesCount: episodesList.length,
          sourcesCount: sourcesList.length,
          hasPlayableSource: sourcesList.length > 0,
        },
        seasons: seasonsList,
        episodes: episodesList,
        sources: sourcesList,
        globalDownloadsEnabled: Boolean(downloadSettings.globalEnabled),
        activePlayerSkin:
          playerSettings.activeSkin === 'cinema-hybrid'
            ? 'cinema-hybrid'
            : playerSettings.activeSkin === 'mobile-touch'
              ? 'mobile-touch'
              : 'vagaplay',
      });
    } catch (err) {
      console.error('Catalog detail error:', err);
      return res.status(500).json({ error: 'Erro ao carregar detalhes do conteúdo.' });
    }
  });

  // =========================================================================
  // EMBED PUBLIC API ROUTES
  // =========================================================================

  app.get('/api/embed/config', async (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const embedSettings = await getSetting('embed', {
      domain: DEFAULT_LIVE_ORIGIN,
      allowAllOrigins: true,
      autoplayDefault: false,
    });
    const host = req.get('host') || '';
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const reqOrigin = host ? `${proto}://${host}` : '';
    const isLocalhost =
      !reqOrigin || reqOrigin.includes('localhost') || reqOrigin.includes('127.0.0.1');

    const brandDomain = DEFAULT_LIVE_ORIGIN;
    const configured = (embedSettings.domain || '').trim();
    const activeDomain =
      configured && !configured.includes('localhost')
        ? configured.replace(/\/$/, '')
        : isLocalhost
          ? brandDomain
          : reqOrigin;

    res.json({
      domain: activeDomain,
      brandDomain,
      configuredDomain: configured || activeDomain,
      serverOrigin: activeDomain,
      liveCloudOrigin: brandDomain,
      allowAllOrigins: embedSettings.allowAllOrigins,
      autoplayDefault: embedSettings.autoplayDefault,
    });
  });

  app.get('/api/embed/resolve', async (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const rawId = String(req.query.id || '').trim();
      const seasonParam = req.query.season ? Number(req.query.season) : null;
      const episodeParam = req.query.episode ? Number(req.query.episode) : null;

      if (!rawId) {
        return res.status(400).json({
          available: false,
          code: 'MISSING_IDENTIFIER',
          error: 'Identificador TMDB, IMDb, ID ou Slug é obrigatório.',
        });
      }

      const isImdb = /^tt\d{6,10}$/i.test(rawId);
      const isNumeric = /^\d+$/.test(rawId);

      let media = null;

      if (isImdb) {
        const [row] = await db
          .select()
          .from(mediaItems)
          .where(
            and(
              eq(mediaItems.imdbId, rawId.toLowerCase()),
              eq(mediaItems.status, 'active')
            )
          )
          .limit(1);
        media = row || null;
      } else if (isNumeric) {
        const num = Number(rawId);
        // First try by tmdbId
        const [tmdbRow] = await db
          .select()
          .from(mediaItems)
          .where(
            and(
              eq(mediaItems.tmdbId, num),
              eq(mediaItems.status, 'active')
            )
          )
          .limit(1);
        if (tmdbRow) {
          media = tmdbRow;
        } else {
          // Fallback to internal database primary key id
          const [idRow] = await db
            .select()
            .from(mediaItems)
            .where(
              and(
                eq(mediaItems.id, num),
                eq(mediaItems.status, 'active')
              )
            )
            .limit(1);
          media = idRow || null;
        }
      }

      if (!media) {
        const cleanSlug = rawId.toLowerCase().trim();
        // Try by exact slug
        const [slugRow] = await db
          .select()
          .from(mediaItems)
          .where(
            and(
              eq(mediaItems.slug, cleanSlug),
              eq(mediaItems.status, 'active')
            )
          )
          .limit(1);
        if (slugRow) {
          media = slugRow;
        } else {
          // Try by normalized title
          const norm = normalizeTitle(cleanSlug.replace(/-/g, ' '));
          const [normRow] = await db
            .select()
            .from(mediaItems)
            .where(
              and(
                eq(mediaItems.normalizedTitle, norm),
                eq(mediaItems.status, 'active')
              )
            )
            .limit(1);
          media = normRow || null;
        }
      }

      if (!media || media.visibility === 'private') {
        return res.status(404).json({
          available: false,
          code: 'CONTENT_NOT_FOUND',
          error: `Conteúdo não encontrado para o identificador "${rawId}".`,
        });
      }

      let targetEpisode: typeof episodes.$inferSelect | null = null;
      let sourceRows: Array<typeof videoSources.$inferSelect> = [];
      let isFallbackEpisode = false;
      let fallbackNotice: string | null = null;

      if (media.mediaType === 'movie') {
        // Movies: get all active sources for this media item
        sourceRows = await db
          .select()
          .from(videoSources)
          .where(
            and(
              eq(videoSources.mediaItemId, media.id),
              eq(videoSources.isActive, true)
            )
          )
          .orderBy(asc(videoSources.priority), desc(videoSources.compatibilityScore));
      } else {
        // Series / Anime:
        // Case 1: Specific season and episode requested
        if (seasonParam && episodeParam) {
          const [epRow] = await db
            .select()
            .from(episodes)
            .where(
              and(
                eq(episodes.mediaItemId, media.id),
                eq(episodes.seasonNumber, seasonParam),
                eq(episodes.episodeNumber, episodeParam)
              )
            )
            .limit(1);

          if (epRow) {
            targetEpisode = epRow;
            // Find sources specifically attached to this episode
            sourceRows = await db
              .select()
              .from(videoSources)
              .where(
                and(
                  eq(videoSources.mediaItemId, media.id),
                  eq(videoSources.episodeId, epRow.id),
                  eq(videoSources.isActive, true)
                )
              )
              .orderBy(asc(videoSources.priority), desc(videoSources.compatibilityScore));
          }
        }

        // Case 2: Template sources attached to series level (episodeId IS NULL)
        if (sourceRows.length === 0 && targetEpisode) {
          sourceRows = await db
            .select()
            .from(videoSources)
            .where(
              and(
                eq(videoSources.mediaItemId, media.id),
                sql`${videoSources.episodeId} IS NULL`,
                eq(videoSources.isActive, true)
              )
            )
            .orderBy(asc(videoSources.priority), desc(videoSources.compatibilityScore));
        }

        // Case 3: If no season/episode was requested OR the requested season/episode had no sources:
        // Automatically find the FIRST PLAYABLE EPISODE of this series!
        if (sourceRows.length === 0) {
          const playablePairs = await db
            .select({
              source: videoSources,
              episode: episodes,
            })
            .from(videoSources)
            .innerJoin(episodes, eq(videoSources.episodeId, episodes.id))
            .where(
              and(
                eq(videoSources.mediaItemId, media.id),
                eq(videoSources.isActive, true),
                eq(episodes.isActive, true)
              )
            )
            .orderBy(
              asc(episodes.seasonNumber),
              asc(episodes.episodeNumber),
              asc(videoSources.priority),
              desc(videoSources.compatibilityScore)
            );

          if (playablePairs.length > 0) {
            const firstEp = playablePairs[0].episode;
            targetEpisode = firstEp;
            if (seasonParam || episodeParam) {
              isFallbackEpisode = true;
              fallbackNotice = `A temporada ${seasonParam || 1} ep. ${episodeParam || 1} não tinha fontes ativas. A carregar Temporada ${firstEp.seasonNumber}, Episódio ${firstEp.episodeNumber} disponível.`;
            }
            sourceRows = playablePairs
              .filter((p) => p.episode.id === firstEp.id)
              .map((p) => p.source);
          } else {
            // Check for series-level template sources (episodeId IS NULL)
            const templateSources = await db
              .select()
              .from(videoSources)
              .where(
                and(
                  eq(videoSources.mediaItemId, media.id),
                  sql`${videoSources.episodeId} IS NULL`,
                  eq(videoSources.isActive, true)
                )
              )
              .orderBy(asc(videoSources.priority), desc(videoSources.compatibilityScore));

            if (templateSources.length > 0) {
              const [firstEp] = await db
                .select()
                .from(episodes)
                .where(
                  and(
                    eq(episodes.mediaItemId, media.id),
                    eq(episodes.isActive, true)
                  )
                )
                .orderBy(asc(episodes.seasonNumber), asc(episodes.episodeNumber))
                .limit(1);

              targetEpisode = firstEp || null;
              sourceRows = templateSources;
            }
          }
        }
      }

      let allEpisodes: Array<typeof episodes.$inferSelect> = [];
      let allSeasons: Array<typeof seasons.$inferSelect> = [];

      // Fetch summary of all available seasons with episode counts
      let availableSeasons: Array<{ seasonNumber: number; episodesCount: number }> = [];
      if (media.mediaType !== 'movie') {
        const [epRows, sRows] = await Promise.all([
          db
            .select()
            .from(episodes)
            .where(
              and(
                eq(episodes.mediaItemId, media.id),
                eq(episodes.isActive, true)
              )
            )
            .orderBy(asc(episodes.seasonNumber), asc(episodes.episodeNumber)),
          db
            .select()
            .from(seasons)
            .where(eq(seasons.mediaItemId, media.id))
            .orderBy(asc(seasons.seasonNumber)),
        ]);

        allEpisodes = epRows;
        allSeasons = sRows;

        const seasonMap = new Map<number, Set<number>>();
        for (const ep of epRows) {
          if (!seasonMap.has(ep.seasonNumber)) seasonMap.set(ep.seasonNumber, new Set());
          seasonMap.get(ep.seasonNumber)!.add(ep.episodeNumber);
        }
        availableSeasons = Array.from(seasonMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([seasonNumber, set]) => ({
            seasonNumber,
            episodesCount: set.size,
          }));
      }

      const playerSettings = await getSetting('player', { activeSkin: 'vagaplay' });

      return res.json({
        available: sourceRows.length > 0,
        identifierType: isImdb ? 'imdb' : isNumeric ? 'tmdb' : 'slug',
        activePlayerSkin:
          playerSettings.activeSkin === 'cinema-hybrid'
            ? 'cinema-hybrid'
            : playerSettings.activeSkin === 'mobile-touch'
              ? 'mobile-touch'
              : 'vagaplay',
        isFallbackEpisode,
        fallbackNotice,
        media: {
          id: media.id,
          slug: media.slug,
          title: media.title,
          mediaType: media.mediaType,
          releaseYear: media.releaseYear,
          posterUrl: media.posterUrl,
          backdropUrl: media.backdropUrl,
          tmdbId: media.tmdbId,
          imdbId: media.imdbId,
        },
        episode: targetEpisode
          ? {
              id: targetEpisode.id,
              seasonNumber: targetEpisode.seasonNumber,
              episodeNumber: targetEpisode.episodeNumber,
              title: targetEpisode.title,
            }
          : null,
        episodes: allEpisodes,
        seasons: allSeasons,
        availableSeasons,
        sources: sourceRows.map((s) => ({
          id: s.id,
          mediaItemId: s.mediaItemId,
          seasonId: s.seasonId,
          episodeId: s.episodeId,
          url:
            targetEpisode && !s.episodeId
              ? buildEffectiveSourceUrl(
                  s.url,
                  targetEpisode.seasonNumber,
                  targetEpisode.episodeNumber
                )
              : s.url,
          format: s.format,
          sourceNature: s.sourceNature,
          quality: s.quality,
          language: s.language,
          audioType: s.audioType,
          subtitlesJson: s.subtitlesJson,
          compatibilityScore: s.compatibilityScore,
          isActive: s.isActive,
          priority: s.priority,
        })),
        defaultSource: sourceRows[0] || null,
      });
    } catch (err) {
      console.error('Embed resolve error:', err);
      return res.status(500).json({
        available: false,
        code: 'INTERNAL_ERROR',
        error: 'Erro interno ao resolver conteúdo.',
      });
    }
  });

  app.get('/api/embed/samples', async (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      // 4 verified movies with active sources
      const movieItems = await db
        .select({
          id: mediaItems.id,
          title: mediaItems.title,
          tmdbId: mediaItems.tmdbId,
          imdbId: mediaItems.imdbId,
          slug: mediaItems.slug,
          mediaType: mediaItems.mediaType,
          posterUrl: mediaItems.posterUrl,
          releaseYear: mediaItems.releaseYear,
        })
        .from(mediaItems)
        .innerJoin(videoSources, eq(mediaItems.id, videoSources.mediaItemId))
        .where(
          and(
            eq(mediaItems.status, 'active'),
            eq(mediaItems.visibility, 'public'),
            eq(mediaItems.mediaType, 'movie'),
            sql`${mediaItems.tmdbId} IS NOT NULL`,
            eq(videoSources.isActive, true)
          )
        )
        .groupBy(mediaItems.id)
        .orderBy(desc(mediaItems.updatedAt), desc(mediaItems.id))
        .limit(4);

      // 4 verified series with active sources + their first playable episode
      const seriesCandidates = await db
        .select({
          id: mediaItems.id,
          title: mediaItems.title,
          tmdbId: mediaItems.tmdbId,
          imdbId: mediaItems.imdbId,
          slug: mediaItems.slug,
          mediaType: mediaItems.mediaType,
          posterUrl: mediaItems.posterUrl,
          releaseYear: mediaItems.releaseYear,
          seasonNumber: episodes.seasonNumber,
          episodeNumber: episodes.episodeNumber,
        })
        .from(mediaItems)
        .innerJoin(videoSources, eq(mediaItems.id, videoSources.mediaItemId))
        .innerJoin(episodes, eq(videoSources.episodeId, episodes.id))
        .where(
          and(
            eq(mediaItems.status, 'active'),
            eq(mediaItems.visibility, 'public'),
            sql`${mediaItems.tmdbId} IS NOT NULL`,
            eq(videoSources.isActive, true),
            eq(episodes.isActive, true)
          )
        )
        .groupBy(
          mediaItems.id,
          episodes.seasonNumber,
          episodes.episodeNumber
        )
        .orderBy(asc(mediaItems.id), asc(episodes.seasonNumber), asc(episodes.episodeNumber))
        .limit(20);

      const seenSeries = new Set<number>();
      const seriesItems: Array<{
        id: number;
        title: string;
        tmdbId: number | null;
        imdbId: string | null;
        slug: string;
        mediaType: 'movie' | 'series' | 'anime';
        posterUrl: string | null;
        releaseYear: number | null;
        defaultSeason: number;
        defaultEpisode: number;
      }> = [];

      for (const row of seriesCandidates) {
        if (!seenSeries.has(row.id)) {
          seenSeries.add(row.id);
          seriesItems.push({
            id: row.id,
            title: row.title,
            tmdbId: row.tmdbId,
            imdbId: row.imdbId,
            slug: row.slug,
            mediaType: row.mediaType as 'movie' | 'series' | 'anime',
            posterUrl: row.posterUrl,
            releaseYear: row.releaseYear,
            defaultSeason: row.seasonNumber,
            defaultEpisode: row.episodeNumber,
          });
          if (seriesItems.length >= 4) break;
        }
      }

      return res.json({
        movies: movieItems.map((m) => ({
          ...m,
          defaultSeason: null,
          defaultEpisode: null,
          testId: String(m.tmdbId || m.imdbId || m.slug || m.id),
        })),
        series: seriesItems.map((s) => ({
          ...s,
          testId: String(s.tmdbId || s.imdbId || s.slug || s.id),
        })),
      });
    } catch (err) {
      console.error('Embed samples error:', err);
      return res.status(500).json({ error: 'Erro ao obter amostras de embed.' });
    }
  });

  // =========================================================================
  // VIDEO SOURCE STREAM RESOLUTION & PROXY ROUTES
  // =========================================================================

  app.get('/api/sources/frame-check', async (req: Request, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      return res.status(400).json({ error: 'URL obrigatório.' });
    }
    const result = await probeSourceUrl(rawUrl);
    return res.json(result);
  });

  app.get('/api/sources/:id/playable', async (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const sourceId = Number(req.params.id);
      if (!Number.isFinite(sourceId)) {
        return res.status(400).json({ playable: false, reason: 'ID de fonte inválido.' });
      }
      const [source] = await db
        .select()
        .from(videoSources)
        .where(and(eq(videoSources.id, sourceId), eq(videoSources.isActive, true)))
        .limit(1);

      if (!source) {
        return res.status(404).json({ playable: false, reason: 'Fonte não encontrada.' });
      }

      const seasonParam = req.query.season ? Number(req.query.season) : null;
      const episodeParam = req.query.episode ? Number(req.query.episode) : null;
      const effectiveUrl = source.episodeId
        ? source.url
        : buildEffectiveSourceUrl(source.url, seasonParam, episodeParam);

      const resolved = await resolvePlayableStream(effectiveUrl);

      const qsParts: string[] = [];
      if (seasonParam) qsParts.push(`season=${encodeURIComponent(String(seasonParam))}`);
      if (episodeParam) qsParts.push(`episode=${encodeURIComponent(String(episodeParam))}`);
      const qsSuffix = qsParts.length > 0 ? `?${qsParts.join('&')}` : '';

      let proxyUrl: string | null = null;
      if (resolved.playable && resolved.streamUrl && !resolved.streamUrl.startsWith('/uploads/')) {
        if (resolved.type === 'm3u8') {
          proxyUrl = `/api/sources/${source.id}/proxy.m3u8${qsSuffix}`;
        } else if (
          resolved.type === 'mp4' ||
          resolved.type === 'webm' ||
          resolved.type === 'mkv'
        ) {
          proxyUrl = `/api/sources/${source.id}/proxy-media${qsSuffix}`;
        }
      }

      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        playable: resolved.playable,
        type: resolved.type,
        streamUrl: resolved.streamUrl,
        proxyUrl,
        viaExtraction: resolved.viaExtraction,
        frameBlocked: resolved.frameBlocked,
        framePolicyReason: resolved.framePolicyReason,
        reason: resolved.framePolicyReason,
        corsAllowed: resolved.corsAllowed,
        subtitles: resolved.subtitles,
        variants: resolved.variants,
      });
    } catch (err) {
      console.error('Playable resolution error:', err);
      return res.status(500).json({ playable: false, reason: 'Erro ao resolver fonte.' });
    }
  });

  app.get('/api/sources/:id/proxy.m3u8', async (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const sourceId = Number(req.params.id);
      if (!Number.isFinite(sourceId)) {
        return res.status(400).send('Invalid source id');
      }

      let targetUrl = '';
      const signedU = typeof req.query.u === 'string' ? req.query.u : '';
      const signedT = typeof req.query.t === 'string' ? req.query.t : '';

      if (signedU && signedT) {
        const validSig = await verifyProxySignature(signedU, signedT);
        if (!validSig) {
          return res.status(403).send('Invalid signature');
        }
        targetUrl = signedU;
      } else {
        const [source] = await db
          .select()
          .from(videoSources)
          .where(and(eq(videoSources.id, sourceId), eq(videoSources.isActive, true)))
          .limit(1);
        if (!source) return res.status(404).send('Source not found');

        const seasonParam = req.query.season ? Number(req.query.season) : null;
        const episodeParam = req.query.episode ? Number(req.query.episode) : null;
        const effectiveUrl = source.episodeId
          ? source.url
          : buildEffectiveSourceUrl(source.url, seasonParam, episodeParam);

        if (effectiveUrl.toLowerCase().includes('.m3u8')) {
          targetUrl = effectiveUrl;
        } else {
          const resolved = await resolvePlayableStream(effectiveUrl);
          if (!resolved.playable || !resolved.streamUrl) {
            return res.status(502).send('Stream unavailable');
          }
          targetUrl = resolved.streamUrl;
        }
      }

      const safety = await isSafeRemoteUrl(targetUrl);
      if (!safety.safe) {
        return res.status(403).send(safety.reason || 'Forbidden');
      }

      const parsedTarget = new URL(targetUrl);
      const upstream = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Referer: `${parsedTarget.origin}/`,
        },
        signal: AbortSignal.timeout(12000),
      });

      if (!upstream.ok) {
        upstream.body?.cancel().catch(() => {});
        return res.status(upstream.status).send('Upstream playlist error');
      }

      const finalUrl = upstream.url || targetUrl;
      const text = await upstream.text();
      const lines = text.split(/\r?\n/);

      const rewriteUri = async (rawRef: string): Promise<string> => {
        const abs = new URL(rawRef, finalUrl).toString();
        const sig = await signProxyUrl(abs);
        const isNestedPlaylist = /\.m3u8(?:\?|$)/i.test(abs);
        const endpoint = isNestedPlaylist ? 'proxy.m3u8' : 'proxy-seg';
        return `/api/sources/${sourceId}/${endpoint}?u=${encodeURIComponent(abs)}&t=${encodeURIComponent(sig)}`;
      };

      const outLines: string[] = [];
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
          outLines.push(line);
          continue;
        }
        if (trimmed.startsWith('#')) {
          if (trimmed.includes('URI="')) {
            let replaced = line;
            const matches = Array.from(line.matchAll(/URI="([^"]+)"/g));
            for (const m of matches) {
              try {
                const proxied = await rewriteUri(m[1]);
                replaced = replaced.replace(`URI="${m[1]}"`, `URI="${proxied}"`);
              } catch {
                // keep original if invalid URI
              }
            }
            outLines.push(replaced);
          } else {
            outLines.push(line);
          }
          continue;
        }

        try {
          const proxied = await rewriteUri(trimmed);
          outLines.push(proxied);
        } catch {
          outLines.push(line);
        }
      }

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.send(outLines.join('\n'));
    } catch (err) {
      console.error('Proxy m3u8 error:', err);
      return res.status(502).send('Failed to proxy playlist');
    }
  });

  app.get('/api/sources/:id/proxy-seg', async (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const targetUrl = typeof req.query.u === 'string' ? req.query.u : '';
      const sig = typeof req.query.t === 'string' ? req.query.t : '';

      const validSig = await verifyProxySignature(targetUrl, sig);
      if (!validSig) {
        return res.status(403).send('Invalid signature');
      }

      const safety = await isSafeRemoteUrl(targetUrl);
      if (!safety.safe) {
        return res.status(403).send(safety.reason || 'Forbidden');
      }

      const parsedTarget = new URL(targetUrl);
      const upstream = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0',
          Referer: `${parsedTarget.origin}/`,
        },
        signal: AbortSignal.timeout(20000),
      });

      res.status(upstream.status);
      const ct = upstream.headers.get('content-type');
      const cl = upstream.headers.get('content-length');
      if (ct) res.setHeader('Content-Type', ct);
      if (cl) res.setHeader('Content-Length', cl);
      res.setHeader('Cache-Control', 'public, max-age=300');

      if (!upstream.body) {
        return res.end();
      }
      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502);
        res.end();
      });
      return nodeStream.pipe(res);
    } catch (err) {
      console.error('Proxy segment error:', err);
      return res.status(502).send('Segment proxy failed');
    }
  });

  app.get('/api/sources/:id/proxy-media', async (req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    try {
      const sourceId = Number(req.params.id);
      if (!Number.isFinite(sourceId)) {
        return res.status(400).send('Invalid source id');
      }

      const [source] = await db
        .select()
        .from(videoSources)
        .where(and(eq(videoSources.id, sourceId), eq(videoSources.isActive, true)))
        .limit(1);

      if (!source) {
        return res.status(404).send('Source not found');
      }

      const seasonParam = req.query.season ? Number(req.query.season) : null;
      const episodeParam = req.query.episode ? Number(req.query.episode) : null;
      let targetUrl = source.episodeId
        ? source.url
        : buildEffectiveSourceUrl(source.url, seasonParam, episodeParam);

      if (!/\.(mp4|webm|mkv)(\?|$)/i.test(targetUrl)) {
        const resolved = await resolvePlayableStream(targetUrl);
        if (resolved.playable && resolved.streamUrl) {
          targetUrl = resolved.streamUrl;
        }
      }

      const safety = await isSafeRemoteUrl(targetUrl);
      if (!safety.safe) {
        return res.status(403).send(safety.reason || 'Forbidden');
      }

      const parsedTarget = new URL(targetUrl);
      const headers: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0',
        Referer: `${parsedTarget.origin}/`,
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(targetUrl, {
        headers,
        signal: AbortSignal.timeout(25000),
      });

      res.status(upstream.status);
      for (const h of [
        'content-type',
        'content-length',
        'content-range',
        'accept-ranges',
        'cache-control',
      ]) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }

      if (!upstream.body) {
        return res.end();
      }
      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502);
        res.end();
      });
      return nodeStream.pipe(res);
    } catch (err) {
      console.error('Proxy media error:', err);
      return res.status(502).send('Media proxy failed');
    }
  });

  // =========================================================================
  // SECURE DOWNLOADS ROUTES
  // =========================================================================

  app.post('/api/downloads/request-token', async (req: Request, res: Response) => {
    try {
      const { mediaItemId, episodeId, sourceId } = req.body || {};
      const mId = Number(mediaItemId);
      const sId = Number(sourceId);
      const epId = episodeId ? Number(episodeId) : null;

      if (!Number.isFinite(mId) || !Number.isFinite(sId)) {
        return res.status(400).json({ error: 'Parâmetros de download inválidos.' });
      }

      const downloadSettings = await getSetting('downloads', {
        globalEnabled: true,
        tokenTtlMinutes: 15,
      });
      if (!downloadSettings.globalEnabled) {
        return res.status(403).json({ error: 'Downloads desativados globalmente.' });
      }

      const [media] = await db
        .select()
        .from(mediaItems)
        .where(eq(mediaItems.id, mId))
        .limit(1);
      if (!media || media.status !== 'active' || !media.downloadEnabled) {
        return res.status(403).json({ error: 'Download desativado para este título.' });
      }

      if (epId) {
        const [ep] = await db
          .select()
          .from(episodes)
          .where(eq(episodes.id, epId))
          .limit(1);
        if (!ep || !ep.downloadEnabled) {
          return res.status(403).json({ error: 'Download desativado para este episódio.' });
        }
        const [sn] = await db
          .select()
          .from(seasons)
          .where(eq(seasons.id, ep.seasonId))
          .limit(1);
        if (sn && !sn.downloadEnabled) {
          return res.status(403).json({ error: 'Download desativado para esta temporada.' });
        }
      }

      const [source] = await db
        .select()
        .from(videoSources)
        .where(
          and(
            eq(videoSources.id, sId),
            eq(videoSources.mediaItemId, mId),
            eq(videoSources.isActive, true)
          )
        )
        .limit(1);

      if (
        !source ||
        !source.downloadable ||
        source.format === 'm3u8' ||
        source.format === 'mpd' ||
        source.format === 'embed'
      ) {
        return res
          .status(403)
          .json({ error: 'Esta fonte não suporta download direto.' });
      }

      const token = crypto.randomBytes(24).toString('hex');
      const ttlMin = Math.max(1, Number(downloadSettings.tokenTtlMinutes) || 15);
      const expiresAt = new Date(Date.now() + ttlMin * 60_000);

      await db.insert(downloadTokens).values({
        token,
        mediaItemId: mId,
        episodeId: epId,
        sourceId: sId,
        expiresAt,
      });

      return res.json({
        token,
        downloadUrl: `/api/downloads/file/${token}`,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (err) {
      console.error('Request download token error:', err);
      return res.status(500).json({ error: 'Erro ao gerar link de download.' });
    }
  });

  app.get('/api/downloads/file/:token', async (req: Request, res: Response) => {
    try {
      const token = String(req.params.token || '').trim();
      const [record] = await db
        .select()
        .from(downloadTokens)
        .where(eq(downloadTokens.token, token))
        .limit(1);

      if (!record || record.expiresAt < new Date()) {
        return res.status(410).send('Link de download expirado ou inválido.');
      }

      const [[source], [media]] = await Promise.all([
        db
          .select()
          .from(videoSources)
          .where(eq(videoSources.id, record.sourceId))
          .limit(1),
        db
          .select()
          .from(mediaItems)
          .where(eq(mediaItems.id, record.mediaItemId))
          .limit(1),
      ]);

      if (!source || !media) {
        return res.status(404).send('Ficheiro de origem indisponível.');
      }

      await db
        .update(downloadTokens)
        .set({ downloadsCount: sql`${downloadTokens.downloadsCount} + 1` })
        .where(eq(downloadTokens.id, record.id));

      const targetUrl = source.downloadUrl || source.url;
      const ext = source.format && source.format !== 'other' ? source.format : 'mp4';
      const safeFileName = `${createSlug(media.title)}.${ext}`;

      if (targetUrl.startsWith('/uploads/')) {
        const filePath = resolveSafeUploadPath(targetUrl);
        if (!filePath || !fs.existsSync(filePath)) {
          return res.status(404).send('Ficheiro local não encontrado.');
        }
        return res.download(filePath, safeFileName);
      }

      const safety = await isSafeRemoteUrl(targetUrl);
      if (!safety.safe) {
        return res.status(403).send(safety.reason || 'Origem bloqueada.');
      }

      const upstream = await fetch(targetUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(30000),
      });
      if (!upstream.ok || !upstream.body) {
        return res.status(502).send('Não foi possível transferir o ficheiro remoto.');
      }

      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      const ct = upstream.headers.get('content-type') || 'application/octet-stream';
      const cl = upstream.headers.get('content-length');
      res.setHeader('Content-Type', ct);
      if (cl) res.setHeader('Content-Length', cl);

      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502);
        res.end();
      });
      return nodeStream.pipe(res);
    } catch (err) {
      console.error('Download file error:', err);
      return res.status(500).send('Erro ao processar download.');
    }
  });

  // =========================================================================
  // CONTENT REQUESTS (PUBLIC)
  // =========================================================================

  app.get('/api/requests/status', async (_req: Request, res: Response) => {
    const reqSettings = await getSetting('requests', { enabled: true });
    res.json({ enabled: reqSettings.enabled !== false });
  });

  app.get('/api/requests/lookup', async (req: Request, res: Response) => {
    try {
      const q = String(req.query.q || '').trim();
      const rows = await db
        .select()
        .from(contentRequests)
        .orderBy(desc(contentRequests.updatedAt))
        .limit(50);

      const norm = q ? normalizeTitle(q) : '';
      const filtered = norm
        ? rows.filter((r) => r.normalizedTitle.includes(norm))
        : rows;
      res.json({ requests: filtered });
    } catch (err) {
      console.error('Requests lookup error:', err);
      res.status(500).json({ error: 'Erro ao consultar solicitações.' });
    }
  });

  app.post('/api/requests', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const reqSettings = await getSetting('requests', { enabled: true });
      if (reqSettings.enabled === false) {
        return res.status(403).json({
          error: 'O envio de solicitações está temporariamente pausado pelo administrador.',
        });
      }

      const {
        title,
        mediaType,
        releaseYear,
        tmdbId,
        imdbId,
        seasonNumber,
        episodeNumber,
        requesterContact,
        requesterEmail,
        message,
      } = req.body || {};

      const cleanTitle = String(title || '').trim();
      if (cleanTitle.length < 2) {
        return res.status(400).json({ error: 'Informe o nome do conteúdo solicitado.' });
      }

      const validType =
        mediaType === 'series' || mediaType === 'anime' ? mediaType : 'movie';
      const normTitle = normalizeTitle(cleanTitle);
      const contactEmail = String(
        requesterContact || requesterEmail || req.dbUser?.email || ''
      ).trim();

      const existing = await db
        .select()
        .from(contentRequests)
        .where(
          and(
            eq(contentRequests.normalizedTitle, normTitle),
            eq(contentRequests.mediaType, validType),
            eq(contentRequests.status, 'recebido')
          )
        )
        .limit(1);

      if (existing.length > 0) {
        const curr = existing[0];
        const nextHistory = [
          ...(Array.isArray(curr.historyJson) ? curr.historyJson : []),
          {
            status: 'recebido',
            note: String(message || 'Novo pedido para o mesmo título.'),
            actor: contactEmail || 'visitante',
            at: new Date().toISOString(),
          },
        ];
        const [updated] = await db
          .update(contentRequests)
          .set({
            duplicateCount: curr.duplicateCount + 1,
            historyJson: nextHistory,
            updatedAt: new Date(),
          })
          .where(eq(contentRequests.id, curr.id))
          .returning();

        return res.json({
          ok: true,
          deduplicated: true,
          request: updated,
          message:
            'Este título já estava na lista de pedidos e ganhou prioridade adicional!',
        });
      }

      const [created] = await db
        .insert(contentRequests)
        .values({
          title: cleanTitle,
          normalizedTitle: normTitle,
          mediaType: validType,
          releaseYear:
            releaseYear && Number.isFinite(Number(releaseYear))
              ? Number(releaseYear)
              : null,
          tmdbId: tmdbId && Number.isFinite(Number(tmdbId)) ? Number(tmdbId) : null,
          imdbId: imdbId ? String(imdbId).trim().toLowerCase() : null,
          seasonNumber:
            validType !== 'movie' && seasonNumber && Number.isFinite(Number(seasonNumber))
              ? Number(seasonNumber)
              : null,
          episodeNumber:
            validType !== 'movie' && episodeNumber && Number.isFinite(Number(episodeNumber))
              ? Number(episodeNumber)
              : null,
          message: String(message || '').trim(),
          requesterEmail: contactEmail,
          requesterUid: req.dbUser?.uid || '',
          status: 'recebido',
          duplicateCount: 1,
          historyJson: [
            {
              status: 'recebido',
              note: String(message || '').trim() || 'Solicitação registada.',
              actor: contactEmail || 'visitante',
              at: new Date().toISOString(),
            },
          ],
        })
        .returning();

      return res.json({
        ok: true,
        request: created,
        message: 'Solicitação registada com sucesso!',
      });
    } catch (err) {
      console.error('Create request error:', err);
      return res.status(500).json({ error: 'Erro ao registar solicitação.' });
    }
  });

  // =========================================================================
  // ADMIN OVERVIEW & METADATA ROUTES
  // =========================================================================

  app.get('/api/admin/overview', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const [
        allMedia,
        seasonsRes,
        episodesRes,
        allSources,
        uploadsRes,
        allRequests,
        allAds,
        downloadSettings,
      ] = await Promise.all([
        db.select({ mediaType: mediaItems.mediaType }).from(mediaItems),
        db.select({ count: sql<number>`count(*)` }).from(seasons),
        db.select({ count: sql<number>`count(*)` }).from(episodes),
        db.select({ isActive: videoSources.isActive }).from(videoSources),
        db.select({ count: sql<number>`count(*)` }).from(mediaUploads),
        db.select({ status: contentRequests.status }).from(contentRequests),
        db.select({ isActive: advertisements.isActive }).from(advertisements),
        getSetting('downloads', { globalEnabled: true, tokenTtlMinutes: 15 }),
      ]);

      return res.json({
        mediaCount: allMedia.length,
        moviesCount: allMedia.filter((m) => m.mediaType === 'movie').length,
        seriesCount: allMedia.filter((m) => m.mediaType === 'series').length,
        animeCount: allMedia.filter((m) => m.mediaType === 'anime').length,
        seasonsCount: seasonsRes[0]?.count ?? 0,
        episodesCount: episodesRes[0]?.count ?? 0,
        sourcesCount: allSources.length,
        activeSourcesCount: allSources.filter((s) => s.isActive).length,
        uploadsCount: uploadsRes[0]?.count ?? 0,
        requestsCount: allRequests.length,
        pendingRequestsCount: allRequests.filter((r) => r.status === 'recebido').length,
        adsCount: allAds.length,
        activeAdsCount: allAds.filter((a) => a.isActive).length,
        downloadsGlobalEnabled: Boolean(downloadSettings.globalEnabled),
      });
    } catch (err) {
      console.error('Admin overview error:', err);
      return res.status(500).json({ error: 'Erro ao carregar resumo.' });
    }
  });

  app.get(
    '/api/admin/metadata/search',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        const q = String(req.query.q || '').trim();
        const typeRaw = String(req.query.type || '').trim();
        const preferredType =
          typeRaw === 'movie' || typeRaw === 'series' || typeRaw === 'anime'
            ? typeRaw
            : undefined;
        const result = await searchMetadata(q, preferredType);
        res.json(result);
      } catch (err) {
        console.error('Metadata search error:', err);
        res.status(500).json({ error: 'Erro ao pesquisar metadados.' });
      }
    }
  );

  app.get(
    '/api/admin/metadata/tmdb/:type/:id',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        const typeRaw = String(req.params.type || 'movie');
        const tmdbId = Number(req.params.id);
        const mType =
          typeRaw === 'anime' || typeRaw === 'series' || typeRaw === 'tv'
            ? typeRaw === 'anime'
              ? 'anime'
              : 'series'
            : 'movie';
        const data = await fetchTmdbDetailsWithSeasons(tmdbId, mType);
        if (!data) {
          return res.status(404).json({ error: 'Registo TMDB não encontrado.' });
        }
        return res.json(data);
      } catch (err) {
        console.error('Metadata TMDB detail error:', err);
        return res.status(500).json({ error: 'Erro ao consultar TMDB.' });
      }
    }
  );

  app.get(
    '/api/admin/tmdb-notifications',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        const yearParam = String(req.query.year || '').trim();
        const year =
          yearParam && yearParam !== 'all' && Number.isFinite(Number(yearParam))
            ? Number(yearParam)
            : null;
        const typeRaw = String(req.query.type || 'all').trim();
        const mediaType =
          typeRaw === 'movie' || typeRaw === 'series' || typeRaw === 'anime'
            ? typeRaw
            : 'all';
        const query = String(req.query.q || '').trim();

        const [candidates, localMedia, activeSources] = await Promise.all([
          fetchTmdbTrendingOrUpdates({ year, mediaType, query }),
          db.select().from(mediaItems),
          db
            .select({ mediaItemId: videoSources.mediaItemId })
            .from(videoSources)
            .where(eq(videoSources.isActive, true)),
        ]);

        const mediaWithSources = new Set(activeSources.map((s) => s.mediaItemId));
        const byTmdb = new Map<number, typeof localMedia[number]>();
        const byTitle = new Map<string, typeof localMedia[number]>();
        for (const m of localMedia) {
          if (m.tmdbId) byTmdb.set(m.tmdbId, m);
          byTitle.set(`${m.mediaType}:${m.normalizedTitle}`, m);
        }

        const updates = [];
        for (const c of candidates) {
          const existing =
            byTmdb.get(c.tmdbId) ||
            byTitle.get(`${c.mediaType}:${normalizeTitle(c.title)}`) ||
            null;
          const hasSources = existing ? mediaWithSources.has(existing.id) : false;
          if (existing && hasSources) continue;

          updates.push({
            ...c,
            alreadyInLibrary: Boolean(existing),
            hasSources,
            libraryId: existing?.id || null,
          });
        }

        res.json({ updates });
      } catch (err) {
        console.error('TMDB notifications error:', err);
        res.status(500).json({ error: 'Erro ao carregar novidades TMDB.' });
      }
    }
  );

  // =========================================================================
  // ADMIN CATALOG ROUTES (MEDIA, SEASONS, EPISODES)
  // =========================================================================

  app.get('/api/admin/media', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const [mediaList, seasonsList, episodesList, sourcesList] = await Promise.all([
        db.select().from(mediaItems).orderBy(desc(mediaItems.updatedAt), desc(mediaItems.id)),
        db.select().from(seasons).orderBy(asc(seasons.seasonNumber)),
        db
          .select()
          .from(episodes)
          .orderBy(asc(episodes.seasonNumber), asc(episodes.episodeNumber)),
        db
          .select()
          .from(videoSources)
          .orderBy(asc(videoSources.priority), desc(videoSources.id)),
      ]);

      const seasonsByMedia = new Map<number, typeof seasonsList>();
      for (const s of seasonsList) {
        const arr = seasonsByMedia.get(s.mediaItemId) || [];
        arr.push(s);
        seasonsByMedia.set(s.mediaItemId, arr);
      }

      const episodesByMedia = new Map<number, typeof episodesList>();
      for (const ep of episodesList) {
        const arr = episodesByMedia.get(ep.mediaItemId) || [];
        arr.push(ep);
        episodesByMedia.set(ep.mediaItemId, arr);
      }

      const sourcesByMedia = new Map<number, typeof sourcesList>();
      for (const src of sourcesList) {
        const arr = sourcesByMedia.get(src.mediaItemId) || [];
        arr.push(src);
        sourcesByMedia.set(src.mediaItemId, arr);
      }

      const items = mediaList.map((m) => {
        const mSeasons = seasonsByMedia.get(m.id) || [];
        const mEpisodes = episodesByMedia.get(m.id) || [];
        const mSources = sourcesByMedia.get(m.id) || [];
        const activeCount = mSources.filter((s) => s.isActive).length;
        return {
          ...m,
          seasonsCount: mSeasons.length,
          episodesCount: mEpisodes.length,
          sourcesCount: mSources.length,
          hasPlayableSource: activeCount > 0,
          seasons: mSeasons,
          episodes: mEpisodes,
          sources: mSources,
        };
      });

      return res.json({ items });
    } catch (err) {
      console.error('Admin get media error:', err);
      return res.status(500).json({ error: 'Erro ao listar catálogo administrativo.' });
    }
  });

  app.post('/api/admin/media', requireAdmin, async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const title = String(body.title || '').trim();
      if (!title) {
        return res.status(400).json({ error: 'O título é obrigatório.' });
      }

      const mediaType: 'movie' | 'series' | 'anime' =
        body.mediaType === 'series' || body.mediaType === 'anime'
          ? body.mediaType
          : 'movie';
      const releaseYear =
        body.releaseYear && Number.isFinite(Number(body.releaseYear))
          ? Number(body.releaseYear)
          : null;
      const tmdbId =
        body.tmdbId && Number.isFinite(Number(body.tmdbId))
          ? Number(body.tmdbId)
          : null;
      const imdbId = body.imdbId ? String(body.imdbId).trim().toLowerCase() : null;

      if (!body.forceCreate) {
        const dup = await findDuplicateMedia({
          tmdbId,
          imdbId,
          title,
          originalTitle: body.originalTitle || null,
          releaseYear,
          mediaType,
        });
        if (dup.isDuplicate && dup.existingItem) {
          return res.status(409).json({
            error: dup.reason || 'Título já existente na biblioteca.',
            existingItem: dup.existingItem,
          });
        }
      }

      let posterUrl = await preferRealTmdbImage(String(body.posterUrl || '').trim(), 'w500');
      let backdropUrl = await preferRealTmdbImage(String(body.backdropUrl || '').trim(), 'w1280');
      let synopsis = String(body.synopsis || '').trim();
      let resolvedTmdbId = tmdbId;
      let resolvedImdbId = imdbId;
      let resolvedYear = releaseYear;

      const needsTmdbPoster =
        !posterUrl ||
        (!posterUrl.includes('image.tmdb.org') && !posterUrl.startsWith('/uploads/'));

      if ((needsTmdbPoster || !synopsis || !resolvedTmdbId) && isTmdbConfigured()) {
        const enriched = await enrichMediaMetadata({
          title,
          mediaType,
          tmdbId: resolvedTmdbId,
          imdbId: resolvedImdbId,
        });
        if (enriched) {
          if (needsTmdbPoster && enriched.posterUrl) posterUrl = enriched.posterUrl;
          if (
            (!backdropUrl ||
              (!backdropUrl.includes('image.tmdb.org') && !backdropUrl.startsWith('/uploads/'))) &&
            enriched.backdropUrl
          ) {
            backdropUrl = enriched.backdropUrl;
          }
          if (!synopsis && enriched.synopsis) synopsis = enriched.synopsis;
          if (!resolvedTmdbId && enriched.tmdbId) resolvedTmdbId = enriched.tmdbId;
          if (!resolvedImdbId && enriched.imdbId) resolvedImdbId = enriched.imdbId;
          if (!resolvedYear && enriched.releaseYear) resolvedYear = enriched.releaseYear;
        }
      }

      const slug = await ensureUniqueSlug(title);
      const [created] = await db
        .insert(mediaItems)
        .values({
          slug,
          title,
          originalTitle: String(body.originalTitle || title).trim(),
          altTitles: Array.isArray(body.altTitles) ? body.altTitles : [],
          mediaType,
          releaseYear: resolvedYear,
          synopsis,
          genres: Array.isArray(body.genres) ? body.genres : [],
          language: String(body.language || 'PT-PT').trim(),
          country: String(body.country || '').trim(),
          posterUrl,
          backdropUrl: backdropUrl || posterUrl,
          tmdbId: resolvedTmdbId,
          imdbId: resolvedImdbId,
          status: body.status === 'draft' || body.status === 'archived' ? body.status : 'active',
          visibility:
            body.visibility === 'private' || body.visibility === 'unlisted'
              ? body.visibility
              : 'public',
          downloadEnabled: body.downloadEnabled !== false,
          normalizedTitle: normalizeTitle(title),
        })
        .returning();

      if (body.importTmdbSeasons !== false && resolvedTmdbId && mediaType !== 'movie') {
        await importTmdbSeasonsForMedia(created.id, resolvedTmdbId, mediaType);
      }

      return res.status(201).json({ item: created });
    } catch (err) {
      console.error('Create media error:', err);
      return res.status(500).json({ error: 'Erro ao criar conteúdo.' });
    }
  });

  app.patch('/api/admin/media/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ error: 'ID inválido.' });
      }
      const body = req.body || {};
      const patch: Record<string, unknown> = { updatedAt: new Date() };

      if (typeof body.title === 'string' && body.title.trim()) {
        patch.title = body.title.trim();
        patch.normalizedTitle = normalizeTitle(body.title.trim());
      }
      if (typeof body.originalTitle === 'string') patch.originalTitle = body.originalTitle.trim();
      if (body.mediaType === 'movie' || body.mediaType === 'series' || body.mediaType === 'anime') {
        patch.mediaType = body.mediaType;
      }
      if (body.releaseYear !== undefined) {
        patch.releaseYear = body.releaseYear ? Number(body.releaseYear) : null;
      }
      if (typeof body.synopsis === 'string') patch.synopsis = body.synopsis;
      if (Array.isArray(body.genres)) patch.genres = body.genres;
      if (typeof body.language === 'string') patch.language = body.language;
      if (typeof body.country === 'string') patch.country = body.country;
      if (typeof body.posterUrl === 'string') {
        patch.posterUrl = await preferRealTmdbImage(body.posterUrl, 'w500');
      }
      if (typeof body.backdropUrl === 'string') {
        patch.backdropUrl = await preferRealTmdbImage(body.backdropUrl, 'w1280');
      }
      if (body.tmdbId !== undefined) patch.tmdbId = body.tmdbId ? Number(body.tmdbId) : null;
      if (body.imdbId !== undefined) patch.imdbId = body.imdbId ? String(body.imdbId).toLowerCase() : null;
      if (typeof body.status === 'string') patch.status = body.status;
      if (typeof body.visibility === 'string') patch.visibility = body.visibility;
      if (typeof body.downloadEnabled === 'boolean') patch.downloadEnabled = body.downloadEnabled;

      const [updated] = await db
        .update(mediaItems)
        .set(patch)
        .where(eq(mediaItems.id, id))
        .returning();

      if (!updated) {
        return res.status(404).json({ error: 'Conteúdo não encontrado.' });
      }
      return res.json({ item: updated });
    } catch (err) {
      console.error('Update media error:', err);
      return res.status(500).json({ error: 'Erro ao atualizar conteúdo.' });
    }
  });

  app.delete('/api/admin/media/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ error: 'ID inválido.' });
      }
      await db.delete(mediaItems).where(eq(mediaItems.id, id));
      return res.json({ ok: true });
    } catch (err) {
      console.error('Delete media error:', err);
      return res.status(500).json({ error: 'Erro ao remover conteúdo.' });
    }
  });

  app.post(
    '/api/admin/media/:id/seasons',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        const mediaId = Number(req.params.id);
        const { seasonNumber, title } = req.body || {};
        if (!Number.isFinite(mediaId) || !Number.isFinite(Number(seasonNumber))) {
          return res.status(400).json({ error: 'Dados da temporada inválidos.' });
        }
        const created = await ensureSeasonRecord(
          mediaId,
          Number(seasonNumber),
          typeof title === 'string' ? title : undefined
        );
        return res.status(201).json({ season: created });
      } catch (err) {
        console.error('Create season error:', err);
        return res.status(500).json({ error: 'Erro ao criar temporada.' });
      }
    }
  );

  app.post(
    '/api/admin/media/:id/episodes',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        const mediaId = Number(req.params.id);
        const { seasonId, seasonNumber, episodeNumber, title } = req.body || {};
        if (!Number.isFinite(mediaId) || !Number.isFinite(Number(episodeNumber))) {
          return res.status(400).json({ error: 'Dados do episódio inválidos.' });
        }

        let targetSeason = null;
        if (seasonId && Number.isFinite(Number(seasonId))) {
          const [s] = await db
            .select()
            .from(seasons)
            .where(and(eq(seasons.id, Number(seasonId)), eq(seasons.mediaItemId, mediaId)))
            .limit(1);
          targetSeason = s || null;
        }
        if (!targetSeason) {
          targetSeason = await ensureSeasonRecord(mediaId, Number(seasonNumber) || 1);
        }

        const created = await ensureEpisodeRecord({
          mediaItemId: mediaId,
          seasonId: targetSeason.id,
          seasonNumber: targetSeason.seasonNumber,
          episodeNumber: Number(episodeNumber),
          title: typeof title === 'string' ? title : undefined,
        });
        return res.status(201).json({ episode: created });
      } catch (err) {
        console.error('Create episode error:', err);
        return res.status(500).json({ error: 'Erro ao criar episódio.' });
      }
    }
  );

  app.patch('/api/admin/episodes/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const body = req.body || {};
      const patch: Record<string, unknown> = {};
      if (typeof body.isActive === 'boolean') patch.isActive = body.isActive;
      if (typeof body.downloadEnabled === 'boolean') patch.downloadEnabled = body.downloadEnabled;
      if (typeof body.title === 'string') patch.title = body.title.trim();
      if (typeof body.synopsis === 'string') patch.synopsis = body.synopsis;
      if (typeof body.thumbnailUrl === 'string') patch.thumbnailUrl = body.thumbnailUrl;

      const [updated] = await db
        .update(episodes)
        .set(patch)
        .where(eq(episodes.id, id))
        .returning();
      if (!updated) {
        return res.status(404).json({ error: 'Episódio não encontrado.' });
      }
      return res.json({ episode: updated });
    } catch (err) {
      console.error('Update episode error:', err);
      return res.status(500).json({ error: 'Erro ao atualizar episódio.' });
    }
  });

  app.delete('/api/admin/episodes/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db.delete(episodes).where(eq(episodes.id, id));
      return res.json({ ok: true });
    } catch (err) {
      console.error('Delete episode error:', err);
      return res.status(500).json({ error: 'Erro ao remover episódio.' });
    }
  });

  app.post(
    '/api/admin/catalog/audit-types',
    requireAdmin,
    async (_req: Request, res: Response) => {
      try {
        const items = await db.select().from(mediaItems);
        let updatedCount = 0;
        for (const item of items) {
          if (item.tmdbId && isTmdbConfigured()) {
            const detected = await checkTmdbMediaKind(item.tmdbId, item.title);
            if (detected === 'movie' && item.mediaType !== 'movie') {
              await db
                .update(mediaItems)
                .set({ mediaType: 'movie', updatedAt: new Date() })
                .where(eq(mediaItems.id, item.id));
              updatedCount += 1;
            } else if (detected === 'series' && item.mediaType === 'movie') {
              await db
                .update(mediaItems)
                .set({ mediaType: 'series', updatedAt: new Date() })
                .where(eq(mediaItems.id, item.id));
              updatedCount += 1;
            }
          }
        }
        res.json({ ok: true, checkedCount: items.length, updatedCount });
      } catch (err) {
        console.error('Audit types error:', err);
        res.status(500).json({ error: 'Erro ao auditar tipos do catálogo.' });
      }
    }
  );

  // =========================================================================
  // ADMIN SOURCES ROUTES
  // =========================================================================

  app.post('/api/admin/sources/analyze', requireAdmin, async (req: Request, res: Response) => {
    try {
      const rawUrl = String(req.body?.url || '').trim();
      const probeRemote = Boolean(req.body?.probeRemote);
      if (!rawUrl) {
        return res.status(400).json({ error: 'Informe um URL para análise.' });
      }

      const analysis = analyzeSourceLink(rawUrl);
      const normUrl = analysis.normalizedUrl;

      const [existingSourceRows, allMedia] = await Promise.all([
        db
          .select({
            id: videoSources.id,
            mediaItemId: videoSources.mediaItemId,
          })
          .from(videoSources)
          .where(eq(videoSources.normalizedUrl, normUrl))
          .limit(1),
        db.select().from(mediaItems),
      ]);

      let alreadyExistsOnSite: {
        sourceId: number;
        mediaItemId: number;
        mediaTitle: string;
      } | null = null;
      if (existingSourceRows.length > 0) {
        const matchedMedia = allMedia.find(
          (m) => m.id === existingSourceRows[0].mediaItemId
        );
        alreadyExistsOnSite = {
          sourceId: existingSourceRows[0].id,
          mediaItemId: existingSourceRows[0].mediaItemId,
          mediaTitle: matchedMedia?.title || 'Conteúdo existente',
        };
      }

      let probe = null;
      let pageMetadata = null;
      if (probeRemote && analysis.isValidUrl) {
        const [pRes, metaRes] = await Promise.all([
          probeSourceUrl(rawUrl).catch(() => null),
          extractPageMetadata(rawUrl).catch(() => null),
        ]);
        probe = pRes;
        pageMetadata = metaRes;
      }

      if (pageMetadata) {
        if (pageMetadata.title) analysis.inferredTitle = pageMetadata.title;
        if (pageMetadata.mediaType) analysis.detectedMediaType = pageMetadata.mediaType;
        if (pageMetadata.seasonNumber && !analysis.detectedSeason) {
          analysis.detectedSeason = pageMetadata.seasonNumber;
        }
        if (pageMetadata.episodeNumber && !analysis.detectedEpisode) {
          analysis.detectedEpisode = pageMetadata.episodeNumber;
        }
        if (pageMetadata.language) analysis.detectedLanguage = pageMetadata.language;
        if (pageMetadata.audioType) analysis.detectedAudioType = pageMetadata.audioType;
      }

      const searchTerm =
        analysis.detectedImdbId ||
        (analysis.detectedTmdbId ? String(analysis.detectedTmdbId) : '') ||
        pageMetadata?.title ||
        analysis.inferredTitle ||
        '';

      let metadataMatches: Awaited<ReturnType<typeof searchMetadata>>['results'] = [];
      if (searchTerm) {
        const searchRes = await searchMetadata(
          searchTerm,
          analysis.detectedMediaType || undefined
        );
        metadataMatches = searchRes.results;
      }

      const bestTmdbMatch = metadataMatches.find(
        (m) => m.source === 'tmdb' && m.posterUrl?.includes('image.tmdb.org')
      );
      if (pageMetadata && bestTmdbMatch && !pageMetadata.posterUrl?.includes('image.tmdb.org')) {
        const normPageTitle = normalizeTitle(cleanSeriesTitle(pageMetadata.title || ''));
        const normMatchTitle = normalizeTitle(cleanSeriesTitle(bestTmdbMatch.title || ''));
        if (
          analysis.detectedTmdbId ||
          analysis.detectedImdbId ||
          (normPageTitle && normPageTitle === normMatchTitle)
        ) {
          pageMetadata.posterUrl = bestTmdbMatch.posterUrl;
          if (bestTmdbMatch.backdropUrl) {
            pageMetadata.backdropUrl = bestTmdbMatch.backdropUrl;
          }
          if (!pageMetadata.synopsis && bestTmdbMatch.synopsis) {
            pageMetadata.synopsis = bestTmdbMatch.synopsis;
          }
        }
      }

      const candidateTitle =
        metadataMatches[0]?.title || pageMetadata?.title || analysis.inferredTitle || '';
      const normCandTitle = candidateTitle
        ? normalizeTitle(cleanSeriesTitle(candidateTitle))
        : '';

      const matchedExistingMedia =
        allMedia.find((m) => {
          if (analysis.detectedTmdbId && m.tmdbId === analysis.detectedTmdbId) return true;
          if (analysis.detectedImdbId && m.imdbId === analysis.detectedImdbId) return true;
          const libHit = metadataMatches.find((mm) => mm.alreadyInLibraryId === m.id);
          if (libHit) return true;
          if (normCandTitle) {
            const sameSide =
              analysis.detectedMediaType === 'movie'
                ? m.mediaType === 'movie'
                : analysis.detectedMediaType
                  ? m.mediaType !== 'movie'
                  : true;
            if (
              sameSide &&
              (m.normalizedTitle === normCandTitle ||
                normalizeTitle(cleanSeriesTitle(m.title)) === normCandTitle)
            ) {
              return true;
            }
          }
          return false;
        }) || null;

      return res.json({
        analysis,
        probe,
        pageMetadata,
        metadataMatches,
        matchedExistingMedia,
        alreadyExistsOnSite,
      });
    } catch (err) {
      console.error('Analyze source error:', err);
      return res.status(500).json({ error: 'Erro ao analisar fonte.' });
    }
  });

  app.post(
    '/api/admin/sources/detect-pattern',
    requireAdmin,
    (req: Request, res: Response) => {
      const url = String(req.body?.url || '').trim();
      if (!url) {
        return res.status(400).json({ error: 'URL obrigatório.' });
      }
      return res.json(detectSeasonEpisodePattern(url));
    }
  );

  app.post(
    '/api/admin/sources/inspect-links',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        const rawLinks = Array.isArray(req.body?.links) ? req.body.links : [];
        const links = rawLinks
          .map((l: unknown) => String(l || '').trim())
          .filter(Boolean)
          .slice(0, 200);

        const items = await Promise.all(
          links.map(async (url: string) => {
            const analysis = analyzeSourceLink(url);
            let meta = null;
            if (analysis.isValidUrl && analysis.format === 'embed') {
              meta = await extractPageMetadata(url).catch(() => null);
            }
            const discoveredEpisodes = meta?.episodes || [];
            return {
              url,
              isValidUrl: analysis.isValidUrl,
              format: analysis.format,
              quality: analysis.detectedQuality,
              language: analysis.detectedLanguage,
              detectedMediaType: meta?.mediaType || analysis.detectedMediaType || 'series',
              detectedSeason: meta?.seasonNumber || analysis.detectedSeason || 1,
              detectedEpisode: meta?.episodeNumber || analysis.detectedEpisode || null,
              episodesCount: discoveredEpisodes.length || (analysis.detectedEpisode ? 1 : 0),
              discoveredEpisodes,
              availableSeasonsCount: meta?.availableSeasons?.length || 1,
            };
          })
        );

        const seasonCountMap = new Map<number, Set<number>>();
        let totalEpisodesDetected = 0;

        for (const it of items) {
          if (it.discoveredEpisodes.length > 0) {
            for (const ep of it.discoveredEpisodes) {
              const sNum = ep.seasonNumber || it.detectedSeason || 1;
              if (!seasonCountMap.has(sNum)) seasonCountMap.set(sNum, new Set());
              seasonCountMap.get(sNum)!.add(ep.episodeNumber);
            }
          } else {
            const sNum = it.detectedSeason || 1;
            const eNum = it.detectedEpisode || 1;
            if (!seasonCountMap.has(sNum)) seasonCountMap.set(sNum, new Set());
            seasonCountMap.get(sNum)!.add(eNum);
          }
        }

        const seasonsSummary = Array.from(seasonCountMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([seasonNumber, epsSet]) => {
            totalEpisodesDetected += epsSet.size;
            return { seasonNumber, episodesCount: epsSet.size };
          });

        return res.json({
          items,
          totalEpisodesDetected,
          seasonsSummary,
        });
      } catch (err) {
        console.error('Inspect links error:', err);
        return res.status(500).json({ error: 'Erro ao inspecionar links.' });
      }
    }
  );

  app.post(
    '/api/admin/sources/batch-season',
    requireAdmin,
    async (req: AuthRequest, res: Response) => {
      try {
        const {
          mediaItemId,
          seasonNumber,
          seasonTitle,
          quality,
          language,
          audioType,
          downloadable,
          overwriteExisting,
          entries,
        } = req.body || {};

        const mId = Number(mediaItemId);
        const sNum = Math.max(1, Number(seasonNumber) || 1);
        if (!Number.isFinite(mId) || !Array.isArray(entries) || entries.length === 0) {
          return res.status(400).json({ error: 'Dados inválidos para envio de temporada.' });
        }

        const [media] = await db
          .select()
          .from(mediaItems)
          .where(eq(mediaItems.id, mId))
          .limit(1);
        if (!media) {
          return res.status(404).json({ error: 'Conteúdo não encontrado.' });
        }

        const seasonRow = await ensureSeasonRecord(
          mId,
          sNum,
          typeof seasonTitle === 'string' ? seasonTitle : undefined
        );

        const existingSources = await db
          .select({ normalizedUrl: videoSources.normalizedUrl })
          .from(videoSources);
        const seenNormalized = new Set(existingSources.map((s) => s.normalizedUrl));

        let addedCount = 0;
        let skippedDuplicates = 0;

        for (const entry of entries) {
          const url = String(entry?.url || '').trim();
          const epNum = Math.max(1, Number(entry?.episodeNumber) || 1);
          if (!url) continue;

          const analysis = analyzeSourceLink(url);
          if (!analysis.isValidUrl) continue;

          const episodeRow = await ensureEpisodeRecord({
            mediaItemId: mId,
            seasonId: seasonRow.id,
            seasonNumber: sNum,
            episodeNumber: epNum,
            title: typeof entry?.title === 'string' ? entry.title : undefined,
          });

          if (seenNormalized.has(analysis.normalizedUrl)) {
            if (overwriteExisting) {
              // If already mapped elsewhere, skip creating duplicate normalizedUrl
              skippedDuplicates += 1;
              continue;
            }
            skippedDuplicates += 1;
            continue;
          }

          if (overwriteExisting) {
            await db
              .delete(videoSources)
              .where(
                and(
                  eq(videoSources.mediaItemId, mId),
                  eq(videoSources.episodeId, episodeRow.id)
                )
              );
          }

          await db.insert(videoSources).values({
            mediaItemId: mId,
            seasonId: seasonRow.id,
            episodeId: episodeRow.id,
            url,
            normalizedUrl: analysis.normalizedUrl,
            sourceNature: analysis.sourceNature,
            format: analysis.format,
            quality: String(quality || analysis.detectedQuality || '1080p'),
            language: String(language || analysis.detectedLanguage || 'PT-PT'),
            audioType: String(audioType || analysis.detectedAudioType || 'original'),
            compatibilityScore: analysis.compatibilityScore,
            validationStatus: analysis.validationStatus,
            validationDetails: analysis.validationDetails,
            isActive: true,
            downloadable:
              Boolean(downloadable) &&
              analysis.format !== 'm3u8' &&
              analysis.format !== 'mpd' &&
              analysis.format !== 'embed',
            priority: 10,
          });

          seenNormalized.add(analysis.normalizedUrl);
          addedCount += 1;
        }

        await db
          .update(mediaItems)
          .set({ status: 'active', updatedAt: new Date() })
          .where(eq(mediaItems.id, mId));

        await resolveLinkedRequestsForMedia(mId, media.title);

        return res.json({ ok: true, addedCount, skippedDuplicates });
      } catch (err) {
        console.error('Batch season error:', err);
        return res.status(500).json({ error: 'Erro ao guardar episódios da temporada.' });
      }
    }
  );

  app.post(
    '/api/admin/sources/batch-links',
    requireAdmin,
    async (req: AuthRequest, res: Response) => {
      try {
        const rawLinks = Array.isArray(req.body?.links) ? req.body.links : [];
        if (rawLinks.length === 0) {
          return res.status(400).json({ error: 'Nenhum link enviado.' });
        }
        if (rawLinks.length > 2000) {
          return res
            .status(400)
            .json({ error: 'Máximo de 2000 links por envio em lote.' });
        }

        const [existingSources, existingMedia] = await Promise.all([
          db.select({ normalizedUrl: videoSources.normalizedUrl }).from(videoSources),
          db.select().from(mediaItems),
        ]);

        const seenUrls = new Set(existingSources.map((s) => s.normalizedUrl));
        const mediaByTmdb = new Map<number, typeof existingMedia[number]>();
        const mediaByKey = new Map<string, typeof existingMedia[number]>();

        for (const m of existingMedia) {
          if (m.tmdbId) mediaByTmdb.set(m.tmdbId, m);
          mediaByKey.set(`${m.mediaType}:${m.normalizedTitle}`, m);
          mediaByKey.set(`any:${m.normalizedTitle}`, m);
        }

        let addedCount = 0;
        let skippedCount = 0;

        for (const rawItem of rawLinks) {
          const url = String(rawItem || '').trim();
          if (!url) continue;

          const analysis = analyzeSourceLink(url);
          if (!analysis.isValidUrl || seenUrls.has(analysis.normalizedUrl)) {
            skippedCount += 1;
            continue;
          }

          let rawTitle = analysis.inferredTitle || `Título ${Date.now()}`;
          let mediaType: 'movie' | 'series' | 'anime' =
            analysis.detectedMediaType || 'movie';

          if (isMultiPartMovieTitle(rawTitle)) {
            mediaType = 'movie';
          }
          if (mediaType !== 'movie') {
            rawTitle = cleanSeriesTitle(rawTitle);
          }

          const normTitle = normalizeTitle(rawTitle);
          let targetMedia =
            (analysis.detectedTmdbId ? mediaByTmdb.get(analysis.detectedTmdbId) : null) ||
            mediaByKey.get(`${mediaType}:${normTitle}`) ||
            mediaByKey.get(`any:${normTitle}`) ||
            null;

          if (!targetMedia) {
            let posterUrl = '';
            let backdropUrl = '';
            let synopsis = '';
            let tmdbId = analysis.detectedTmdbId;
            let imdbId = analysis.detectedImdbId;
            let releaseYear: number | null = null;

            if (isTmdbConfigured()) {
              const enriched = await enrichMediaMetadata({
                title: rawTitle,
                mediaType,
                tmdbId,
                imdbId,
              }).catch(() => null);
              if (enriched) {
                posterUrl = enriched.posterUrl || '';
                backdropUrl = enriched.backdropUrl || posterUrl;
                synopsis = enriched.synopsis || '';
                if (!tmdbId && enriched.tmdbId) tmdbId = enriched.tmdbId;
                if (!imdbId && enriched.imdbId) imdbId = enriched.imdbId;
                if (enriched.releaseYear) releaseYear = enriched.releaseYear;
              }
            }

            const slug = await ensureUniqueSlug(rawTitle);
            const [createdMedia] = await db
              .insert(mediaItems)
              .values({
                slug,
                title: rawTitle,
                originalTitle: rawTitle,
                mediaType,
                releaseYear,
                synopsis,
                posterUrl,
                backdropUrl: backdropUrl || posterUrl,
                tmdbId,
                imdbId,
                status: 'active',
                visibility: 'public',
                downloadEnabled: true,
                normalizedTitle: normTitle,
              })
              .returning();
            targetMedia = createdMedia;
            if (createdMedia.tmdbId) mediaByTmdb.set(createdMedia.tmdbId, createdMedia);
            mediaByKey.set(`${mediaType}:${normTitle}`, createdMedia);
            mediaByKey.set(`any:${normTitle}`, createdMedia);
          }

          let seasonId: number | null = null;
          let episodeId: number | null = null;

          if (targetMedia.mediaType !== 'movie' && analysis.detectedEpisode) {
            const sNum = analysis.detectedSeason || 1;
            const sn = await ensureSeasonRecord(targetMedia.id, sNum);
            const ep = await ensureEpisodeRecord({
              mediaItemId: targetMedia.id,
              seasonId: sn.id,
              seasonNumber: sNum,
              episodeNumber: analysis.detectedEpisode,
            });
            seasonId = sn.id;
            episodeId = ep.id;
          }

          await db.insert(videoSources).values({
            mediaItemId: targetMedia.id,
            seasonId,
            episodeId,
            url,
            normalizedUrl: analysis.normalizedUrl,
            sourceNature: analysis.sourceNature,
            format: analysis.format,
            quality: analysis.detectedQuality,
            language: analysis.detectedLanguage,
            audioType: analysis.detectedAudioType,
            compatibilityScore: analysis.compatibilityScore,
            validationStatus: analysis.validationStatus,
            validationDetails: analysis.validationDetails,
            isActive: true,
            downloadable:
              analysis.format === 'mp4' ||
              analysis.format === 'webm' ||
              analysis.format === 'mkv',
            priority: 10,
          });

          seenUrls.add(analysis.normalizedUrl);
          addedCount += 1;
        }

        return res.json({ ok: true, addedCount, skippedCount });
      } catch (err) {
        console.error('Batch links error:', err);
        return res.status(500).json({ error: 'Erro ao processar links em lote.' });
      }
    }
  );

  app.post(
    '/api/admin/sources/deduplicate',
    requireAdmin,
    async (_req: Request, res: Response) => {
      try {
        const allSources = await db
          .select()
          .from(videoSources)
          .orderBy(desc(videoSources.compatibilityScore), asc(videoSources.id));

        const seen = new Set<string>();
        const duplicateIds: number[] = [];

        for (const s of allSources) {
          const key = `${s.mediaItemId}:${s.episodeId ?? 0}:${s.normalizedUrl}`;
          if (seen.has(key)) {
            duplicateIds.push(s.id);
          } else {
            seen.add(key);
          }
        }

        if (duplicateIds.length > 0) {
          await db
            .delete(videoSources)
            .where(inArray(videoSources.id, duplicateIds));
        }

        return res.json({
          ok: true,
          removedCount: duplicateIds.length,
          message:
            duplicateIds.length > 0
              ? `${duplicateIds.length} link(s) repetido(s) removido(s) com sucesso.`
              : 'Nenhum link repetido encontrado na biblioteca.',
        });
      } catch (err) {
        console.error('Deduplicate error:', err);
        return res.status(500).json({ error: 'Erro ao limpar links repetidos.' });
      }
    }
  );

  app.delete('/api/admin/sources/all', requireAdmin, async (_req: Request, res: Response) => {
    try {
      await db.delete(videoSources);
      return res.json({ ok: true });
    } catch (err) {
      console.error('Delete all sources error:', err);
      return res.status(500).json({ error: 'Erro ao remover todas as fontes.' });
    }
  });

  app.get('/api/admin/sources', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const [allSources, allMedia, allSeasons, allEpisodes] = await Promise.all([
        db.select().from(videoSources).orderBy(desc(videoSources.id)),
        db.select().from(mediaItems),
        db.select().from(seasons),
        db.select().from(episodes),
      ]);

      const mediaMap = new Map(allMedia.map((m) => [m.id, m]));
      const seasonMap = new Map(allSeasons.map((s) => [s.id, s]));
      const epMap = new Map(allEpisodes.map((e) => [e.id, e]));

      const enriched = allSources.map((s) => {
        const m = mediaMap.get(s.mediaItemId);
        const sn = s.seasonId ? seasonMap.get(s.seasonId) || null : null;
        const ep = s.episodeId ? epMap.get(s.episodeId) || null : null;
        return {
          ...s,
          mediaTitle: m?.title || `Conteúdo #${s.mediaItemId}`,
          mediaType: m?.mediaType || 'movie',
          mediaPosterUrl: m?.posterUrl || '',
          seasonInfo: sn
            ? { id: sn.id, seasonNumber: sn.seasonNumber, title: sn.title }
            : null,
          episodeInfo: ep
            ? {
                id: ep.id,
                seasonNumber: ep.seasonNumber,
                episodeNumber: ep.episodeNumber,
                title: ep.title,
                thumbnailUrl: ep.thumbnailUrl || '',
              }
            : null,
        };
      });

      return res.json({ sources: enriched });
    } catch (err) {
      console.error('List admin sources error:', err);
      return res.status(500).json({ error: 'Erro ao listar fontes.' });
    }
  });

  app.post('/api/admin/sources', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body || {};
      const mediaItemId = Number(body.mediaItemId);
      const url = String(body.url || '').trim();

      if (!Number.isFinite(mediaItemId) || !url) {
        return res.status(400).json({ error: 'Conteúdo e URL são obrigatórios.' });
      }

      const [media] = await db
        .select()
        .from(mediaItems)
        .where(eq(mediaItems.id, mediaItemId))
        .limit(1);
      if (!media) {
        return res.status(404).json({ error: 'Conteúdo não encontrado.' });
      }

      const analysis = analyzeSourceLink(url);
      if (!analysis.isValidUrl) {
        return res.status(400).json({ error: 'URL de fonte inválido.' });
      }

      // Check duplicate URL
      const existingDup = await db
        .select({ id: videoSources.id })
        .from(videoSources)
        .where(eq(videoSources.normalizedUrl, analysis.normalizedUrl))
        .limit(1);

      if (existingDup.length > 0) {
        return res.status(409).json({
          error: 'Este link já está registado na biblioteca do site.',
        });
      }

      // If series/anime embed page without explicit episodeId, check if page lists multiple episodes
      if (
        media.mediaType !== 'movie' &&
        !body.episodeId &&
        analysis.format === 'embed' &&
        !url.includes('{episode}') &&
        !url.includes('{ep}')
      ) {
        const meta = await extractPageMetadata(url).catch(() => null);
        if (meta && meta.episodes.length > 1) {
          let expandedEpisodesCount = 0;
          const seenNorms = new Set(
            (
              await db
                .select({ normalizedUrl: videoSources.normalizedUrl })
                .from(videoSources)
            ).map((r) => r.normalizedUrl)
          );

          let firstCreatedSource = null;
          for (const epMeta of meta.episodes) {
            const epUrl = epMeta.url.trim();
            const epAnalysis = analyzeSourceLink(epUrl);
            if (!epAnalysis.isValidUrl || seenNorms.has(epAnalysis.normalizedUrl)) {
              continue;
            }
            const sn = await ensureSeasonRecord(media.id, epMeta.seasonNumber || 1);
            const ep = await ensureEpisodeRecord({
              mediaItemId: media.id,
              seasonId: sn.id,
              seasonNumber: epMeta.seasonNumber || 1,
              episodeNumber: epMeta.episodeNumber,
              title: epMeta.title,
              synopsis: epMeta.synopsis,
              thumbnailUrl: epMeta.thumbnailUrl,
            });
            const [createdSrc] = await db
              .insert(videoSources)
              .values({
                mediaItemId: media.id,
                seasonId: sn.id,
                episodeId: ep.id,
                url: epUrl,
                normalizedUrl: epAnalysis.normalizedUrl,
                sourceNature: epAnalysis.sourceNature,
                format: epAnalysis.format,
                quality: String(body.quality || epAnalysis.detectedQuality || '1080p'),
                language: String(body.language || epAnalysis.detectedLanguage || 'PT-PT'),
                audioType: String(body.audioType || epAnalysis.detectedAudioType || 'original'),
                compatibilityScore: epAnalysis.compatibilityScore,
                validationStatus: epAnalysis.validationStatus,
                validationDetails: epAnalysis.validationDetails,
                isActive: true,
                downloadable: false,
                priority: Number(body.priority) || 10,
              })
              .returning();
            seenNorms.add(epAnalysis.normalizedUrl);
            if (!firstCreatedSource) firstCreatedSource = createdSrc;
            expandedEpisodesCount += 1;
          }

          if (expandedEpisodesCount > 0) {
            await db
              .update(mediaItems)
              .set({ status: 'active', updatedAt: new Date() })
              .where(eq(mediaItems.id, media.id));
            await resolveLinkedRequestsForMedia(media.id, media.title);
            return res.status(201).json({
              source: firstCreatedSource,
              expandedEpisodesCount,
            });
          }
        }
      }

      let seasonId: number | null = body.seasonId ? Number(body.seasonId) : null;
      let episodeId: number | null = body.episodeId ? Number(body.episodeId) : null;

      if (media.mediaType !== 'movie' && !episodeId) {
        const sNum = Number(body.seasonNumber) || analysis.detectedSeason;
        const eNum = Number(body.episodeNumber) || analysis.detectedEpisode;
        if (sNum && eNum) {
          const sn = await ensureSeasonRecord(media.id, sNum);
          const ep = await ensureEpisodeRecord({
            mediaItemId: media.id,
            seasonId: sn.id,
            seasonNumber: sNum,
            episodeNumber: eNum,
          });
          seasonId = sn.id;
          episodeId = ep.id;
        }
      }

      const [created] = await db
        .insert(videoSources)
        .values({
          mediaItemId: media.id,
          seasonId,
          episodeId,
          url,
          normalizedUrl: analysis.normalizedUrl,
          sourceNature: String(body.sourceNature || analysis.sourceNature),
          format: String(body.format || analysis.format),
          quality: String(body.quality || analysis.detectedQuality || '1080p'),
          language: String(body.language || analysis.detectedLanguage || 'PT-PT'),
          audioType: String(body.audioType || analysis.detectedAudioType || 'original'),
          subtitlesJson: Array.isArray(body.subtitlesJson) ? body.subtitlesJson : [],
          compatibilityScore: analysis.compatibilityScore,
          validationStatus: analysis.validationStatus,
          validationDetails: analysis.validationDetails,
          isActive: body.isActive !== false,
          downloadable:
            body.downloadable !== false &&
            analysis.format !== 'm3u8' &&
            analysis.format !== 'mpd' &&
            analysis.format !== 'embed',
          priority: Number(body.priority) || 10,
        })
        .returning();

      await db
        .update(mediaItems)
        .set({ status: 'active', updatedAt: new Date() })
        .where(eq(mediaItems.id, media.id));

      await db.insert(sourceHistory).values({
        sourceId: created.id,
        mediaItemId: media.id,
        action: 'created',
        actorUid: req.dbUser?.uid || 'admin',
        changesJson: { url },
      });

      await resolveLinkedRequestsForMedia(media.id, media.title);

      return res.status(201).json({ source: created, expandedEpisodesCount: 0 });
    } catch (err) {
      console.error('Create source error:', err);
      return res.status(500).json({ error: 'Erro ao guardar fonte.' });
    }
  });

  app.patch('/api/admin/sources/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ error: 'ID inválido.' });
      }

      const [existing] = await db
        .select()
        .from(videoSources)
        .where(eq(videoSources.id, id))
        .limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Fonte não encontrada.' });
      }

      const body = req.body || {};
      const patch: Record<string, unknown> = { updatedAt: new Date() };

      if (typeof body.url === 'string' && body.url.trim()) {
        const analysis = analyzeSourceLink(body.url.trim());
        if (!analysis.isValidUrl) {
          return res.status(400).json({ error: 'URL inválido.' });
        }
        patch.url = body.url.trim();
        patch.normalizedUrl = analysis.normalizedUrl;
        patch.sourceNature = analysis.sourceNature;
        if (!body.format) patch.format = analysis.format;
      }

      if (typeof body.quality === 'string') patch.quality = body.quality;
      if (typeof body.language === 'string') patch.language = body.language;
      if (typeof body.audioType === 'string') patch.audioType = body.audioType;
      if (typeof body.format === 'string') patch.format = body.format;
      if (typeof body.isActive === 'boolean') patch.isActive = body.isActive;
      if (typeof body.downloadable === 'boolean') patch.downloadable = body.downloadable;
      if (Number.isFinite(Number(body.priority))) patch.priority = Number(body.priority);

      if (body.seasonNumber && body.episodeNumber) {
        const sn = await ensureSeasonRecord(existing.mediaItemId, Number(body.seasonNumber));
        const ep = await ensureEpisodeRecord({
          mediaItemId: existing.mediaItemId,
          seasonId: sn.id,
          seasonNumber: Number(body.seasonNumber),
          episodeNumber: Number(body.episodeNumber),
          title: typeof body.episodeTitle === 'string' ? body.episodeTitle : undefined,
        });
        patch.seasonId = sn.id;
        patch.episodeId = ep.id;
      }

      const [updated] = await db
        .update(videoSources)
        .set(patch)
        .where(eq(videoSources.id, id))
        .returning();

      return res.json({ source: updated });
    } catch (err) {
      console.error('Update source error:', err);
      return res.status(500).json({ error: 'Erro ao atualizar fonte.' });
    }
  });

  app.delete('/api/admin/sources/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        return res.status(400).json({ error: 'ID inválido.' });
      }
      await db.delete(videoSources).where(eq(videoSources.id, id));
      return res.json({ ok: true });
    } catch (err) {
      console.error('Delete source error:', err);
      return res.status(500).json({ error: 'Erro ao remover fonte.' });
    }
  });

  // =========================================================================
  // ADMIN UPLOADS ROUTES
  // =========================================================================

  const uploadMiddleware = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2048 * 1024 * 1024 },
  });

  app.get('/api/admin/uploads', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(mediaUploads)
        .orderBy(desc(mediaUploads.createdAt), desc(mediaUploads.id));
      res.json({ uploads: rows });
    } catch (err) {
      console.error('List uploads error:', err);
      res.status(500).json({ error: 'Erro ao listar uploads.' });
    }
  });

  app.post(
    '/api/admin/uploads',
    requireAdmin,
    uploadMiddleware.single('file'),
    async (req: AuthRequest, res: Response) => {
      try {
        const file = req.file;
        if (!file) {
          return res.status(400).json({ error: 'Nenhum ficheiro recebido.' });
        }

        const uploadSettings = await getSetting('uploads', {
          maxFileSizeMb: 500,
          allowedFormats: ['mp4', 'webm', 'mkv', 'vtt', 'srt', 'jpg', 'png', 'webp'],
        });
        const maxBytes = (Number(uploadSettings.maxFileSizeMb) || 500) * 1024 * 1024;
        if (file.size > maxBytes) {
          return res.status(413).json({
            error: `Ficheiro excede o limite de ${uploadSettings.maxFileSizeMb} MB.`,
          });
        }

        const assetTypeRaw = String(req.body?.assetType || 'video').trim();
        const assetType: 'video' | 'subtitle' | 'poster' | 'backdrop' | 'thumbnail' =
          assetTypeRaw === 'subtitle' ||
          assetTypeRaw === 'poster' ||
          assetTypeRaw === 'backdrop' ||
          assetTypeRaw === 'thumbnail'
            ? assetTypeRaw
            : 'video';

        const subdir =
          assetType === 'video'
            ? 'videos'
            : assetType === 'subtitle'
              ? 'subtitles'
              : 'images';

        const cleanOrig = sanitizeFileName(file.originalname);
        const ext = path.extname(cleanOrig).toLowerCase();
        const stamp = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

        let finalName = `${stamp}-${cleanOrig}`;
        let finalBuffer = file.buffer;
        let finalMime = file.mimetype || 'application/octet-stream';

        if (assetType === 'subtitle' && ext === '.srt') {
          finalName = `${stamp}-${path.basename(cleanOrig, '.srt')}.vtt`;
          finalBuffer = Buffer.from(convertSrtToVtt(file.buffer.toString('utf-8')), 'utf-8');
          finalMime = 'text/vtt';
        }

        const destPath = path.resolve(UPLOADS_DIR, subdir, finalName);
        if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
          return res.status(400).json({ error: 'Caminho de ficheiro inválido.' });
        }

        await fs.promises.writeFile(destPath, finalBuffer);
        const publicUrl = `/uploads/${subdir}/${finalName}`;

        const mediaItemId = req.body?.mediaItemId ? Number(req.body.mediaItemId) : null;
        const episodeId = req.body?.episodeId ? Number(req.body.episodeId) : null;
        const autoAttach = String(req.body?.autoAttach) !== 'false';
        const downloadable = String(req.body?.downloadable) !== 'false';
        const quality = String(req.body?.quality || '1080p');
        const language = String(req.body?.language || 'PT-PT');

        const [uploadRow] = await db
          .insert(mediaUploads)
          .values({
            mediaItemId: mediaItemId && Number.isFinite(mediaItemId) ? mediaItemId : null,
            episodeId: episodeId && Number.isFinite(episodeId) ? episodeId : null,
            assetType,
            fileName: finalName,
            storedPath: path.join(subdir, finalName),
            publicUrl,
            mimeType: finalMime,
            fileSizeBytes: finalBuffer.length,
            uploadStatus: 'ready',
            processingMessage: 'Upload processado com sucesso.',
            uploadedByUid: req.dbUser?.uid || 'admin',
          })
          .returning();

        if (autoAttach && mediaItemId && Number.isFinite(mediaItemId)) {
          if (assetType === 'poster') {
            await db
              .update(mediaItems)
              .set({ posterUrl: publicUrl, updatedAt: new Date() })
              .where(eq(mediaItems.id, mediaItemId));
          } else if (assetType === 'backdrop') {
            await db
              .update(mediaItems)
              .set({ backdropUrl: publicUrl, updatedAt: new Date() })
              .where(eq(mediaItems.id, mediaItemId));
          } else if (assetType === 'thumbnail' && episodeId && Number.isFinite(episodeId)) {
            await db
              .update(episodes)
              .set({ thumbnailUrl: publicUrl })
              .where(eq(episodes.id, episodeId));
          } else if (assetType === 'video') {
            const vFormat = ext === '.webm' ? 'webm' : ext === '.mkv' ? 'mkv' : 'mp4';
            let seasonId: number | null = null;
            if (episodeId && Number.isFinite(episodeId)) {
              const [epRow] = await db
                .select()
                .from(episodes)
                .where(eq(episodes.id, episodeId))
                .limit(1);
              seasonId = epRow?.seasonId || null;
            }
            await db.insert(videoSources).values({
              mediaItemId,
              seasonId,
              episodeId: episodeId && Number.isFinite(episodeId) ? episodeId : null,
              url: publicUrl,
              normalizedUrl: publicUrl,
              sourceNature: vFormat === 'mkv' ? 'hosted_file' : 'direct_video',
              format: vFormat,
              quality,
              language,
              audioType: 'original',
              compatibilityScore: vFormat === 'mkv' ? 60 : 98,
              validationStatus: 'valid',
              isActive: true,
              downloadable,
              priority: 5,
            });
          } else if (assetType === 'subtitle') {
            const sourcesToUpdate = await db
              .select()
              .from(videoSources)
              .where(
                episodeId && Number.isFinite(episodeId)
                  ? and(
                      eq(videoSources.mediaItemId, mediaItemId),
                      eq(videoSources.episodeId, episodeId)
                    )
                  : eq(videoSources.mediaItemId, mediaItemId)
              );

            const track: SubtitleTrack = {
              label: `Legenda (${language})`,
              lang: language.toLowerCase(),
              url: publicUrl,
            };

            for (const src of sourcesToUpdate) {
              const nextSubs = [
                ...(Array.isArray(src.subtitlesJson) ? src.subtitlesJson : []),
                track,
              ];
              await db
                .update(videoSources)
                .set({ subtitlesJson: nextSubs, updatedAt: new Date() })
                .where(eq(videoSources.id, src.id));
            }
          }
        }

        return res.status(201).json({ upload: uploadRow });
      } catch (err) {
        console.error('Upload error:', err);
        return res.status(500).json({ error: 'Erro ao processar upload.' });
      }
    }
  );

  app.delete('/api/admin/uploads/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const [row] = await db
        .select()
        .from(mediaUploads)
        .where(eq(mediaUploads.id, id))
        .limit(1);
      if (!row) {
        return res.status(404).json({ error: 'Upload não encontrado.' });
      }

      const filePath = resolveSafeUploadPath(row.publicUrl);
      if (filePath && fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath).catch(() => {});
      }

      await db.delete(mediaUploads).where(eq(mediaUploads.id, id));
      return res.json({ ok: true });
    } catch (err) {
      console.error('Delete upload error:', err);
      return res.status(500).json({ error: 'Erro ao remover ficheiro.' });
    }
  });

  // =========================================================================
  // ADMIN REQUESTS MANAGEMENT
  // =========================================================================

  app.get('/api/admin/requests', requireAdmin, async (req: Request, res: Response) => {
    try {
      const statusFilter = String(req.query.status || 'recebido').trim();
      const q = String(req.query.q || '').trim().toLowerCase();
      const sort = String(req.query.sort || 'recent').trim();

      const [allRows, reqSettings] = await Promise.all([
        db
          .select()
          .from(contentRequests)
          .orderBy(
            sort === 'popular'
              ? desc(contentRequests.duplicateCount)
              : desc(contentRequests.createdAt)
          ),
        getSetting('requests', { enabled: true }),
      ]);

      const recebidoCount = allRows.filter((r) => r.status === 'recebido').length;
      const filtered = allRows.filter((r) => {
        if (statusFilter && statusFilter !== 'all' && r.status !== statusFilter) {
          return false;
        }
        if (q && !r.title.toLowerCase().includes(q)) return false;
        return true;
      });

      res.json({
        requests: filtered,
        requestsEnabled: reqSettings.enabled !== false,
        counts: { recebido: recebidoCount },
      });
    } catch (err) {
      console.error('Admin requests error:', err);
      res.status(500).json({ error: 'Erro ao listar solicitações.' });
    }
  });

  app.patch('/api/admin/requests/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const { status, note, linkedMediaId } = req.body || {};
      const [existing] = await db
        .select()
        .from(contentRequests)
        .where(eq(contentRequests.id, id))
        .limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Solicitação não encontrada.' });
      }

      const nextStatus = typeof status === 'string' ? status : existing.status;
      const nextHistory = [
        ...(Array.isArray(existing.historyJson) ? existing.historyJson : []),
        {
          status: nextStatus,
          note: String(note || '').trim() || 'Atualizado pelo administrador.',
          actor: 'admin',
          at: new Date().toISOString(),
        },
      ];

      const [updated] = await db
        .update(contentRequests)
        .set({
          status: nextStatus,
          linkedMediaId:
            linkedMediaId !== undefined
              ? linkedMediaId
                ? Number(linkedMediaId)
                : null
              : existing.linkedMediaId,
          historyJson: nextHistory,
          updatedAt: new Date(),
        })
        .where(eq(contentRequests.id, id))
        .returning();

      return res.json({ request: updated });
    } catch (err) {
      console.error('Update request error:', err);
      return res.status(500).json({ error: 'Erro ao atualizar solicitação.' });
    }
  });

  app.post(
    '/api/admin/requests/:id/create-media',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        const id = Number(req.params.id);
        const [reqRow] = await db
          .select()
          .from(contentRequests)
          .where(eq(contentRequests.id, id))
          .limit(1);
        if (!reqRow) {
          return res.status(404).json({ error: 'Solicitação não encontrada.' });
        }

        const mType: 'movie' | 'series' | 'anime' =
          reqRow.mediaType === 'series' || reqRow.mediaType === 'anime'
            ? reqRow.mediaType
            : 'movie';

        let posterUrl = '';
        let backdropUrl = '';
        let synopsis = '';
        let tmdbId = reqRow.tmdbId;
        let imdbId = reqRow.imdbId;
        let releaseYear = reqRow.releaseYear;

        if (isTmdbConfigured()) {
          const enriched = await enrichMediaMetadata({
            title: reqRow.title,
            mediaType: mType,
            tmdbId,
            imdbId,
          }).catch(() => null);
          if (enriched) {
            posterUrl = enriched.posterUrl || '';
            backdropUrl = enriched.backdropUrl || posterUrl;
            synopsis = enriched.synopsis || '';
            if (!tmdbId && enriched.tmdbId) tmdbId = enriched.tmdbId;
            if (!imdbId && enriched.imdbId) imdbId = enriched.imdbId;
            if (!releaseYear && enriched.releaseYear) releaseYear = enriched.releaseYear;
          }
        }

        const slug = await ensureUniqueSlug(reqRow.title);
        const [createdMedia] = await db
          .insert(mediaItems)
          .values({
            slug,
            title: reqRow.title,
            originalTitle: reqRow.title,
            mediaType: mType,
            releaseYear,
            synopsis,
            posterUrl,
            backdropUrl: backdropUrl || posterUrl,
            tmdbId,
            imdbId,
            status: 'active',
            visibility: 'public',
            downloadEnabled: true,
            normalizedTitle: reqRow.normalizedTitle,
          })
          .returning();

        const [updatedRequest] = await db
          .update(contentRequests)
          .set({
            linkedMediaId: createdMedia.id,
            updatedAt: new Date(),
          })
          .where(eq(contentRequests.id, id))
          .returning();

        return res.status(201).json({ item: createdMedia, request: updatedRequest });
      } catch (err) {
        console.error('Create media from request error:', err);
        return res.status(500).json({ error: 'Erro ao adicionar título à biblioteca.' });
      }
    }
  );

  app.delete('/api/admin/requests/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db.delete(contentRequests).where(eq(contentRequests.id, id));
      return res.json({ ok: true });
    } catch (err) {
      console.error('Delete request error:', err);
      return res.status(500).json({ error: 'Erro ao eliminar solicitação.' });
    }
  });

  // =========================================================================
  // ADMIN ADVERTISEMENTS ROUTES
  // =========================================================================

  app.get('/api/admin/ads', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const rows = await db
        .select()
        .from(advertisements)
        .orderBy(asc(advertisements.priority), desc(advertisements.id));
      res.json({ ads: rows });
    } catch (err) {
      console.error('List ads error:', err);
      res.status(500).json({ error: 'Erro ao listar anúncios.' });
    }
  });

  app.post('/api/admin/ads', requireAdmin, async (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const internalName = String(body.internalName || '').trim();
      const codeOrUrl = String(body.codeOrUrl || body.targetUrl || body.htmlCode || '').trim();
      if (!internalName || !codeOrUrl) {
        return res.status(400).json({ error: 'Nome interno e código/URL são obrigatórios.' });
      }

      const isUrl = /^https?:\/\//i.test(codeOrUrl);
      const [created] = await db
        .insert(advertisements)
        .values({
          internalName,
          adType: String(body.adType || 'direct_link'),
          placement: String(body.placement || 'watch_only'),
          htmlCode: isUrl ? '' : codeOrUrl,
          targetUrl: isUrl ? codeOrUrl : '',
          imageUrl: String(body.imageUrl || ''),
          dimensions: String(body.dimensions || '728x90'),
          frequencyLimit: Number(body.frequencyLimit) || 1,
          sessionCooldownMinutes: Number(body.sessionCooldownMinutes) || 30,
          priority: Number(body.priority) || 10,
          isActive: body.isActive !== false,
        })
        .returning();

      return res.status(201).json({ ad: created });
    } catch (err) {
      console.error('Create ad error:', err);
      return res.status(500).json({ error: 'Erro ao guardar anúncio.' });
    }
  });

  app.patch('/api/admin/ads/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const body = req.body || {};
      const patch: Record<string, unknown> = { updatedAt: new Date() };

      if (typeof body.internalName === 'string') patch.internalName = body.internalName.trim();
      if (typeof body.adType === 'string') patch.adType = body.adType;
      if (typeof body.placement === 'string') patch.placement = body.placement;
      if (typeof body.isActive === 'boolean') patch.isActive = body.isActive;
      if (typeof body.codeOrUrl === 'string') {
        const trimmed = body.codeOrUrl.trim();
        const isUrl = /^https?:\/\//i.test(trimmed);
        patch.targetUrl = isUrl ? trimmed : '';
        patch.htmlCode = isUrl ? '' : trimmed;
      }

      const [updated] = await db
        .update(advertisements)
        .set(patch)
        .where(eq(advertisements.id, id))
        .returning();

      if (!updated) {
        return res.status(404).json({ error: 'Anúncio não encontrado.' });
      }
      return res.json({ ad: updated });
    } catch (err) {
      console.error('Update ad error:', err);
      return res.status(500).json({ error: 'Erro ao atualizar anúncio.' });
    }
  });

  app.delete('/api/admin/ads/:id', requireAdmin, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      await db.delete(advertisements).where(eq(advertisements.id, id));
      return res.json({ ok: true });
    } catch (err) {
      console.error('Delete ad error:', err);
      return res.status(500).json({ error: 'Erro ao eliminar anúncio.' });
    }
  });

  // =========================================================================
  // ADMIN SETTINGS ROUTES
  // =========================================================================

  app.get('/api/admin/settings', requireAdmin, async (_req: Request, res: Response) => {
    try {
      const [downloads, embed, uploads, player, ads] = await Promise.all([
        getSetting('downloads', { globalEnabled: true, tokenTtlMinutes: 15 }),
        getSetting('embed', {
          domain: DEFAULT_LIVE_ORIGIN,
          allowAllOrigins: true,
          autoplayDefault: false,
        }),
        getSetting('uploads', {
          maxFileSizeMb: 500,
          allowedFormats: ['mp4', 'webm', 'mkv', 'vtt', 'srt', 'jpg', 'png', 'webp'],
        }),
        getSetting('player', { activeSkin: 'vagaplay' }),
        getSetting('ads', { playerAdCooldownSeconds: 30 }),
      ]);

      return res.json({
        downloads,
        embed,
        uploads,
        player,
        ads,
        tmdbConfigured: isTmdbConfigured(),
      });
    } catch (err) {
      console.error('Get settings error:', err);
      return res.status(500).json({ error: 'Erro ao carregar configurações.' });
    }
  });

  const handleUpdateSetting = async (req: Request, res: Response) => {
    try {
      const key = String(req.params.key || '').trim();
      const allowedKeys = new Set(['downloads', 'embed', 'uploads', 'player', 'ads', 'requests']);
      if (!allowedKeys.has(key)) {
        return res.status(400).json({ error: 'Chave de configuração inválida.' });
      }
      const valueJson =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      await setSetting(key, valueJson);
      return res.json({ ok: true, key, value: valueJson });
    } catch (err) {
      console.error('Update setting error:', err);
      return res.status(500).json({ error: 'Erro ao guardar configuração.' });
    }
  };

  app.put('/api/admin/settings/:key', requireAdmin, handleUpdateSetting);
  app.patch('/api/admin/settings/:key', requireAdmin, handleUpdateSetting);

  // =========================================================================
  // ADMIN BACKUP (.ZIP EXPORT / INSPECT / IMPORT) ROUTES
  // =========================================================================

  const backupUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024 },
  });

  app.get(
    '/api/admin/backup/summary',
    requireAdmin,
    async (_req: Request, res: Response) => {
      try {
        const [allMedia, allSeasons, allEpisodes, allSources] = await Promise.all([
          db.select().from(mediaItems).orderBy(asc(mediaItems.title)),
          db.select().from(seasons),
          db.select().from(episodes),
          db.select().from(videoSources),
        ]);

        const linksCountMap = new Map<number, number>();
        for (const s of allSources) {
          linksCountMap.set(s.mediaItemId, (linksCountMap.get(s.mediaItemId) || 0) + 1);
        }
        const seasonsCountMap = new Map<number, number>();
        for (const sn of allSeasons) {
          seasonsCountMap.set(sn.mediaItemId, (seasonsCountMap.get(sn.mediaItemId) || 0) + 1);
        }
        const epsCountMap = new Map<number, number>();
        for (const ep of allEpisodes) {
          epsCountMap.set(ep.mediaItemId, (epsCountMap.get(ep.mediaItemId) || 0) + 1);
        }

        const items = allMedia
          .filter((m) => (linksCountMap.get(m.id) || 0) > 0)
          .map((m) => ({
            id: m.id,
            title: m.title,
            mediaType: m.mediaType as 'movie' | 'series' | 'anime',
            releaseYear: m.releaseYear,
            posterUrl: m.posterUrl || '',
            tmdbId: m.tmdbId,
            linksCount: linksCountMap.get(m.id) || 0,
            seasonsCount: seasonsCountMap.get(m.id) || 0,
            episodesCount: epsCountMap.get(m.id) || 0,
          }));

        res.json({ items });
      } catch (err) {
        console.error('Backup summary error:', err);
        res.status(500).json({ error: 'Erro ao carregar resumo de backup.' });
      }
    }
  );

  app.post(
    '/api/admin/backup/export',
    requireAdmin,
    async (req: Request, res: Response) => {
      try {
        const mediaIds: number[] = Array.isArray(req.body?.mediaIds)
          ? req.body.mediaIds.map(Number).filter(Number.isFinite)
          : [];

        if (mediaIds.length === 0) {
          return res.status(400).json({ error: 'Selecione pelo menos um título.' });
        }

        const [selectedMedia, allSeasons, allEpisodes, allSources] = await Promise.all([
          db.select().from(mediaItems).where(inArray(mediaItems.id, mediaIds)),
          db.select().from(seasons).where(inArray(seasons.mediaItemId, mediaIds)),
          db.select().from(episodes).where(inArray(episodes.mediaItemId, mediaIds)),
          db
            .select()
            .from(videoSources)
            .where(inArray(videoSources.mediaItemId, mediaIds)),
        ]);

        const epMap = new Map(allEpisodes.map((e) => [e.id, e]));
        const seasonMap = new Map(allSeasons.map((s) => [s.id, s]));

        const entries: BackupMediaEntry[] = selectedMedia.map((m) => {
          const mSeasons = allSeasons
            .filter((s) => s.mediaItemId === m.id)
            .sort((a, b) => a.seasonNumber - b.seasonNumber)
            .map((s) => ({
              seasonNumber: s.seasonNumber,
              title: s.title,
              synopsis: s.synopsis || '',
              posterUrl: s.posterUrl || '',
              downloadEnabled: s.downloadEnabled,
            }));

          const mEpisodes = allEpisodes
            .filter((e) => e.mediaItemId === m.id)
            .sort((a, b) =>
              a.seasonNumber !== b.seasonNumber
                ? a.seasonNumber - b.seasonNumber
                : a.episodeNumber - b.episodeNumber
            )
            .map((e) => ({
              seasonNumber: e.seasonNumber,
              episodeNumber: e.episodeNumber,
              title: e.title,
              synopsis: e.synopsis || '',
              durationSeconds: e.durationSeconds || 0,
              thumbnailUrl: e.thumbnailUrl || '',
              isActive: e.isActive,
              downloadEnabled: e.downloadEnabled,
              sortOrder: e.sortOrder,
            }));

          const mSources = allSources
            .filter((src) => src.mediaItemId === m.id)
            .map((src) => {
              const ep = src.episodeId ? epMap.get(src.episodeId) : null;
              const sn = src.seasonId ? seasonMap.get(src.seasonId) : null;
              return {
                url: src.url,
                seasonNumber: ep?.seasonNumber || sn?.seasonNumber || null,
                episodeNumber: ep?.episodeNumber || null,
                sourceNature: src.sourceNature,
                format: src.format,
                quality: src.quality,
                language: src.language,
                audioType: src.audioType,
                externalSourceId: src.externalSourceId,
                adapterName: src.adapterName,
                subtitlesJson: src.subtitlesJson || [],
                compatibilityScore: src.compatibilityScore,
                isActive: src.isActive,
                downloadable: src.downloadable,
                downloadUrl: src.downloadUrl,
                priority: src.priority,
              };
            });

          return {
            key: `${m.mediaType}:${m.id}`,
            title: m.title,
            originalTitle: m.originalTitle || m.title,
            altTitles: m.altTitles || [],
            mediaType: (m.mediaType as 'movie' | 'series' | 'anime') || 'movie',
            releaseYear: m.releaseYear,
            synopsis: m.synopsis || '',
            genres: m.genres || [],
            language: m.language || 'PT',
            country: m.country || '',
            posterUrl: m.posterUrl || '',
            backdropUrl: m.backdropUrl || '',
            tmdbId: m.tmdbId,
            imdbId: m.imdbId,
            status: m.status,
            visibility: m.visibility,
            downloadEnabled: m.downloadEnabled,
            seasons: mSeasons,
            episodes: mEpisodes,
            sources: mSources,
          };
        });

        const zipBuffer = await buildBackupZipBuffer(entries);
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="vagafilme-backup-links-${new Date().toISOString().slice(0, 10)}.zip"`
        );
        return res.send(zipBuffer);
      } catch (err) {
        console.error('Backup export error:', err);
        return res.status(500).json({ error: 'Erro ao gerar backup ZIP.' });
      }
    }
  );

  app.post(
    '/api/admin/backup/inspect',
    requireAdmin,
    backupUpload.single('file'),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: 'Envie um arquivo .zip.' });
        }
        const parsed = await parseBackupZipBuffer(req.file.buffer);
        return res.json({
          format: parsed.format,
          totalTitles: parsed.totalTitles,
          totalLinks: parsed.totalLinks,
          counts: parsed.counts,
          items: parsed.items.map((it) => ({
            key: it.key,
            title: it.title,
            mediaType: it.mediaType,
            releaseYear: it.releaseYear,
            tmdbId: it.tmdbId,
            seasonsCount: it.seasons.length,
            episodesCount: it.episodes.length,
            linksCount: it.sources.length,
            sampleUrl: it.sources[0]?.url || '',
          })),
        });
      } catch (err) {
        return res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Erro ao inspecionar arquivo ZIP.',
        });
      }
    }
  );

  app.post(
    '/api/admin/backup/import',
    requireAdmin,
    backupUpload.single('file'),
    async (req: Request, res: Response) => {
      try {
        if (!req.file) {
          return res.status(400).json({ error: 'Envie um arquivo .zip.' });
        }
        const parsed = await parseBackupZipBuffer(req.file.buffer);
        let selectedKeys: Set<string> | null = null;
        if (typeof req.body?.selectedKeys === 'string') {
          try {
            const arr = JSON.parse(req.body.selectedKeys);
            if (Array.isArray(arr)) {
              selectedKeys = new Set(arr.map(String));
            }
          } catch {
            // import all if JSON parse fails
          }
        }

        const existingSources = await db
          .select({ normalizedUrl: videoSources.normalizedUrl })
          .from(videoSources);
        const seenNormalized = new Set(existingSources.map((s) => s.normalizedUrl));

        const existingMedia = await db.select().from(mediaItems);
        const byTmdb = new Map<number, typeof existingMedia[number]>();
        const byKey = new Map<string, typeof existingMedia[number]>();
        for (const m of existingMedia) {
          if (m.tmdbId) byTmdb.set(m.tmdbId, m);
          byKey.set(`${m.mediaType}:${m.normalizedTitle}`, m);
        }

        let createdMedia = 0;
        let matchedMedia = 0;
        let createdSeasons = 0;
        let createdEpisodes = 0;
        let addedLinks = 0;
        let skippedDuplicates = 0;

        for (const entry of parsed.items) {
          if (selectedKeys && !selectedKeys.has(entry.key)) continue;

          const normTitle = normalizeTitle(entry.title);
          let target =
            (entry.tmdbId ? byTmdb.get(entry.tmdbId) : null) ||
            byKey.get(`${entry.mediaType}:${normTitle}`) ||
            null;

          if (target) {
            matchedMedia += 1;
          } else {
            const slug = await ensureUniqueSlug(entry.title);
            const [created] = await db
              .insert(mediaItems)
              .values({
                slug,
                title: entry.title,
                originalTitle: entry.originalTitle || entry.title,
                altTitles: entry.altTitles,
                mediaType: entry.mediaType,
                releaseYear: entry.releaseYear,
                synopsis: entry.synopsis,
                genres: entry.genres,
                language: entry.language,
                country: entry.country,
                posterUrl: entry.posterUrl,
                backdropUrl: entry.backdropUrl || entry.posterUrl,
                tmdbId: entry.tmdbId,
                imdbId: entry.imdbId,
                status: 'active',
                visibility: 'public',
                downloadEnabled: entry.downloadEnabled,
                normalizedTitle: normTitle,
              })
              .returning();
            target = created;
            if (target.tmdbId) byTmdb.set(target.tmdbId, target);
            byKey.set(`${entry.mediaType}:${normTitle}`, target);
            createdMedia += 1;
          }

          const seasonCache = new Map<number, number>();
          for (const sn of entry.seasons) {
            const existingSn = await db
              .select()
              .from(seasons)
              .where(
                and(
                  eq(seasons.mediaItemId, target.id),
                  eq(seasons.seasonNumber, sn.seasonNumber)
                )
              )
              .limit(1);
            if (existingSn.length > 0) {
              seasonCache.set(sn.seasonNumber, existingSn[0].id);
            } else {
              const row = await ensureSeasonRecord(
                target.id,
                sn.seasonNumber,
                sn.title,
                sn.synopsis,
                sn.posterUrl
              );
              seasonCache.set(sn.seasonNumber, row.id);
              createdSeasons += 1;
            }
          }

          const epCache = new Map<string, number>();
          for (const ep of entry.episodes) {
            let sId = seasonCache.get(ep.seasonNumber);
            if (!sId) {
              const snRow = await ensureSeasonRecord(target.id, ep.seasonNumber);
              sId = snRow.id;
              seasonCache.set(ep.seasonNumber, sId);
              createdSeasons += 1;
            }
            const existingEp = await db
              .select()
              .from(episodes)
              .where(
                and(
                  eq(episodes.mediaItemId, target.id),
                  eq(episodes.seasonNumber, ep.seasonNumber),
                  eq(episodes.episodeNumber, ep.episodeNumber)
                )
              )
              .limit(1);
            if (existingEp.length > 0) {
              epCache.set(`${ep.seasonNumber}:${ep.episodeNumber}`, existingEp[0].id);
            } else {
              const epRow = await ensureEpisodeRecord({
                mediaItemId: target.id,
                seasonId: sId,
                seasonNumber: ep.seasonNumber,
                episodeNumber: ep.episodeNumber,
                title: ep.title,
                synopsis: ep.synopsis,
                durationSeconds: ep.durationSeconds,
                thumbnailUrl: ep.thumbnailUrl,
              });
              epCache.set(`${ep.seasonNumber}:${ep.episodeNumber}`, epRow.id);
              createdEpisodes += 1;
            }
          }

          for (const src of entry.sources) {
            const normUrl = normalizeSourceUrl(src.url);
            if (seenNormalized.has(normUrl)) {
              skippedDuplicates += 1;
              continue;
            }

            let sId: number | null = null;
            let eId: number | null = null;
            if (src.seasonNumber && src.episodeNumber) {
              sId = seasonCache.get(src.seasonNumber) || null;
              if (!sId) {
                const snRow = await ensureSeasonRecord(target.id, src.seasonNumber);
                sId = snRow.id;
                seasonCache.set(src.seasonNumber, sId);
                createdSeasons += 1;
              }
              eId = epCache.get(`${src.seasonNumber}:${src.episodeNumber}`) || null;
              if (!eId) {
                const epRow = await ensureEpisodeRecord({
                  mediaItemId: target.id,
                  seasonId: sId,
                  seasonNumber: src.seasonNumber,
                  episodeNumber: src.episodeNumber,
                });
                eId = epRow.id;
                epCache.set(`${src.seasonNumber}:${src.episodeNumber}`, eId);
                createdEpisodes += 1;
              }
            }

            await db.insert(videoSources).values({
              mediaItemId: target.id,
              seasonId: sId,
              episodeId: eId,
              url: src.url,
              normalizedUrl: normUrl,
              sourceNature: src.sourceNature,
              format: src.format,
              quality: src.quality,
              language: src.language,
              audioType: src.audioType,
              externalSourceId: src.externalSourceId,
              adapterName: src.adapterName,
              subtitlesJson: src.subtitlesJson,
              compatibilityScore: src.compatibilityScore,
              isActive: src.isActive,
              downloadable: src.downloadable,
              downloadUrl: src.downloadUrl,
              priority: src.priority,
            });
            seenNormalized.add(normUrl);
            addedLinks += 1;
          }
        }

        return res.json({
          createdMedia,
          matchedMedia,
          createdSeasons,
          createdEpisodes,
          addedLinks,
          skippedDuplicates,
        });
      } catch (err) {
        console.error('Backup import error:', err);
        return res.status(500).json({
          error:
            err instanceof Error ? err.message : 'Erro ao importar arquivo ZIP.',
        });
      }
    }
  );

  // Return clean JSON 404 for unknown API paths instead of falling through to SPA HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint de API não encontrado.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
