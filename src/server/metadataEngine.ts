import { eq, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { mediaItems } from '../db/schema.ts';
import { normalizeTitle } from './sourceEngine.ts';

export interface MetadataSearchResult {
  source: 'tmdb' | 'local';
  tmdbId: number | null;
  imdbId: string | null;
  title: string;
  originalTitle: string;
  mediaType: 'movie' | 'series' | 'anime';
  releaseYear: number | null;
  synopsis: string;
  posterUrl: string;
  backdropUrl: string;
  genres: string[];
  language: string;
  country: string;
  confidence: number;
  alreadyInLibraryId: number | null;
}

const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

function getTmdbKey(): string | null {
  const key = process.env.TMDB_API_KEY?.trim();
  return key && key.length > 10 ? key : null;
}

export function isTmdbConfigured(): boolean {
  return Boolean(getTmdbKey());
}

function classifyTmdbMedia(
  item: {
    media_type?: string;
    genre_ids?: number[];
    original_language?: string;
    origin_country?: string[];
  },
  fallbackType: 'movie' | 'tv'
): 'movie' | 'series' | 'anime' {
  const type = item.media_type || fallbackType;
  const isAnimation = Array.isArray(item.genre_ids) && item.genre_ids.includes(16);
  const isJapanese =
    item.original_language === 'ja' ||
    (Array.isArray(item.origin_country) && item.origin_country.includes('JP'));

  if (isAnimation && isJapanese) {
    return 'anime';
  }
  return type === 'movie' ? 'movie' : 'series';
}

export async function searchMetadata(
  query: string,
  preferredType?: 'movie' | 'series' | 'anime'
): Promise<{
  tmdbConfigured: boolean;
  results: MetadataSearchResult[];
}> {
  const trimmed = query.trim();
  const tmdbKey = getTmdbKey();
  const results: MetadataSearchResult[] = [];

  if (!trimmed) {
    return { tmdbConfigured: Boolean(tmdbKey), results: [] };
  }

  // 1. Check local library matches first (supports title, TMDB ID, IMDb ID)
  const localItems = await db.select().from(mediaItems);
  const normQuery = normalizeTitle(trimmed);

  for (const item of localItems) {
    const matchesId =
      (item.imdbId && item.imdbId.toLowerCase() === trimmed.toLowerCase()) ||
      (item.tmdbId && String(item.tmdbId) === trimmed);
    const matchesTitle =
      item.normalizedTitle.includes(normQuery) ||
      normalizeTitle(item.originalTitle || '').includes(normQuery);

    if (matchesId || matchesTitle) {
      results.push({
        source: 'local',
        tmdbId: item.tmdbId,
        imdbId: item.imdbId,
        title: item.title,
        originalTitle: item.originalTitle || item.title,
        mediaType: (item.mediaType as 'movie' | 'series' | 'anime') || 'movie',
        releaseYear: item.releaseYear,
        synopsis: item.synopsis || '',
        posterUrl: item.posterUrl || '',
        backdropUrl: item.backdropUrl || '',
        genres: item.genres || [],
        language: item.language || 'PT',
        country: item.country || '',
        confidence: matchesId ? 100 : 88,
        alreadyInLibraryId: item.id,
      });
    }
  }

  if (!tmdbKey) {
    return { tmdbConfigured: false, results };
  }

  try {
    // Handle IMDb ID lookup via TMDB /find
    if (/^tt\d{6,10}$/i.test(trimmed)) {
      const findUrl = `https://api.themoviedb.org/3/find/${encodeURIComponent(
        trimmed
      )}?api_key=${encodeURIComponent(tmdbKey)}&external_source=imdb_id&language=pt-PT`;
      const resp = await fetch(findUrl);
      if (resp.ok) {
        const data = (await resp.json()) as {
          movie_results?: Array<Record<string, unknown>>;
          tv_results?: Array<Record<string, unknown>>;
        };
        for (const m of data.movie_results || []) {
          const tmdbId = Number(m.id);
          const existing = localItems.find((li: { tmdbId?: number | null }) => li.tmdbId === tmdbId);
          results.push({
            source: 'tmdb',
            tmdbId,
            imdbId: trimmed.toLowerCase(),
            title: String(m.title || ''),
            originalTitle: String(m.original_title || m.title || ''),
            mediaType: 'movie',
            releaseYear: m.release_date
              ? Number(String(m.release_date).slice(0, 4))
              : null,
            synopsis: String(m.overview || ''),
            posterUrl: m.poster_path
              ? `${TMDB_IMAGE_BASE}/w500${m.poster_path}`
              : '',
            backdropUrl: m.backdrop_path
              ? `${TMDB_IMAGE_BASE}/w1280${m.backdrop_path}`
              : '',
            genres: [],
            language: String(m.original_language || 'EN').toUpperCase(),
            country: '',
            confidence: 99,
            alreadyInLibraryId: existing?.id ?? null,
          });
        }
        for (const tv of data.tv_results || []) {
          const tmdbId = Number(tv.id);
          const existing = localItems.find((li: { tmdbId?: number | null }) => li.tmdbId === tmdbId);
          results.push({
            source: 'tmdb',
            tmdbId,
            imdbId: trimmed.toLowerCase(),
            title: String(tv.name || ''),
            originalTitle: String(tv.original_name || tv.name || ''),
            mediaType: classifyTmdbMedia(
              {
                media_type: 'tv',
                genre_ids: tv.genre_ids as number[] | undefined,
                original_language: tv.original_language as string | undefined,
                origin_country: tv.origin_country as string[] | undefined,
              },
              'tv'
            ),
            releaseYear: tv.first_air_date
              ? Number(String(tv.first_air_date).slice(0, 4))
              : null,
            synopsis: String(tv.overview || ''),
            posterUrl: tv.poster_path
              ? `${TMDB_IMAGE_BASE}/w500${tv.poster_path}`
              : '',
            backdropUrl: tv.backdrop_path
              ? `${TMDB_IMAGE_BASE}/w1280${tv.backdrop_path}`
              : '',
            genres: [],
            language: String(tv.original_language || 'EN').toUpperCase(),
            country: '',
            confidence: 99,
            alreadyInLibraryId: existing?.id ?? null,
          });
        }
      }
      return { tmdbConfigured: true, results };
    }

    // Handle numeric TMDB ID direct lookup
    if (/^\d{1,9}$/.test(trimmed)) {
      const endpoints: Array<'movie' | 'tv'> =
        preferredType === 'movie'
          ? ['movie', 'tv']
          : preferredType === 'series' || preferredType === 'anime'
            ? ['tv', 'movie']
            : ['movie', 'tv'];

      for (const ep of endpoints) {
        const url = `https://api.themoviedb.org/3/${ep}/${trimmed}?api_key=${encodeURIComponent(
          tmdbKey
        )}&language=pt-PT&append_to_response=external_ids`;
        const resp = await fetch(url);
        if (resp.ok) {
          const d = (await resp.json()) as Record<string, unknown>;
          const ext = (d.external_ids || {}) as { imdb_id?: string };
          const tmdbId = Number(d.id);
          const existing = localItems.find((li: { tmdbId?: number | null }) => li.tmdbId === tmdbId);
          const genres = Array.isArray(d.genres)
            ? d.genres.map((g: { name?: string }) => g.name || '').filter(Boolean)
            : [];
          const releaseStr = String(d.release_date || d.first_air_date || '');
          results.push({
            source: 'tmdb',
            tmdbId,
            imdbId: ext.imdb_id || null,
            title: String(d.title || d.name || ''),
            originalTitle: String(d.original_title || d.original_name || ''),
            mediaType:
              ep === 'movie'
                ? 'movie'
                : classifyTmdbMedia(
                    {
                      media_type: 'tv',
                      genre_ids: Array.isArray(d.genres)
                        ? d.genres.map((g: { id?: number }) => Number(g.id))
                        : [],
                      original_language: d.original_language as string | undefined,
                      origin_country: d.origin_country as string[] | undefined,
                    },
                    'tv'
                  ),
            releaseYear: releaseStr ? Number(releaseStr.slice(0, 4)) : null,
            synopsis: String(d.overview || ''),
            posterUrl: d.poster_path
              ? `${TMDB_IMAGE_BASE}/w500${d.poster_path}`
              : '',
            backdropUrl: d.backdrop_path
              ? `${TMDB_IMAGE_BASE}/w1280${d.backdrop_path}`
              : '',
            genres,
            language: String(d.original_language || 'EN').toUpperCase(),
            country: Array.isArray(d.origin_country)
              ? String(d.origin_country[0] || '')
              : '',
            confidence: 96,
            alreadyInLibraryId: existing?.id ?? null,
          });
        }
      }
      return { tmdbConfigured: true, results };
    }

    // Text search in TMDB (prefer typed endpoint when preferredType is provided so movies and TV never collide)
    const cleanedTmdbQuery = trimmed
      .replace(/(?:\s+[-–:]?\s*)?(?:season|temporada)\s*\d+$/i, '')
      .trim() || trimmed;
    const searchEndpoint =
      preferredType === 'movie'
        ? 'search/movie'
        : preferredType === 'series' || preferredType === 'anime'
          ? 'search/tv'
          : 'search/multi';
    const searchUrl = `https://api.themoviedb.org/3/${searchEndpoint}?api_key=${encodeURIComponent(
      tmdbKey
    )}&query=${encodeURIComponent(cleanedTmdbQuery)}&language=pt-PT&include_adult=false`;
    const resp = await fetch(searchUrl);
    if (resp.ok) {
      const data = (await resp.json()) as {
        results?: Array<Record<string, unknown>>;
      };
      for (const r of (data.results || []).slice(0, 12)) {
        const inferredTmdbType =
          searchEndpoint === 'search/movie'
            ? 'movie'
            : searchEndpoint === 'search/tv'
              ? 'tv'
              : String(r.media_type || '');
        if (inferredTmdbType !== 'movie' && inferredTmdbType !== 'tv') continue;
        const tmdbId = Number(r.id);
        const existing = localItems.find((li: { tmdbId?: number | null }) => li.tmdbId === tmdbId);
        const releaseStr = String(r.release_date || r.first_air_date || '');
        const mType = classifyTmdbMedia(
          {
            media_type: inferredTmdbType,
            genre_ids: r.genre_ids as number[] | undefined,
            original_language: r.original_language as string | undefined,
            origin_country: r.origin_country as string[] | undefined,
          },
          inferredTmdbType === 'movie' ? 'movie' : 'tv'
        );
        results.push({
          source: 'tmdb',
          tmdbId,
          imdbId: null,
          title: String(r.title || r.name || ''),
          originalTitle: String(r.original_title || r.original_name || ''),
          mediaType: mType,
          releaseYear: releaseStr ? Number(releaseStr.slice(0, 4)) : null,
          synopsis: String(r.overview || ''),
          posterUrl: r.poster_path
            ? `${TMDB_IMAGE_BASE}/w500${r.poster_path}`
            : '',
          backdropUrl: r.backdrop_path
            ? `${TMDB_IMAGE_BASE}/w1280${r.backdrop_path}`
            : '',
          genres: [],
          language: String(r.original_language || 'EN').toUpperCase(),
          country: '',
          confidence:
            preferredType && preferredType !== mType ? 68 : 85,
          alreadyInLibraryId: existing?.id ?? null,
        });
      }
    }
  } catch (error) {
    console.error('TMDB search error:', error);
  }

  return { tmdbConfigured: true, results };
}

export async function fetchTmdbDetailsWithSeasons(
  tmdbId: number,
  mediaType: 'movie' | 'series' | 'anime'
) {
  const tmdbKey = getTmdbKey();
  if (!tmdbKey) return null;

  const ep = mediaType === 'movie' ? 'movie' : 'tv';
  const url = `https://api.themoviedb.org/3/${ep}/${tmdbId}?api_key=${encodeURIComponent(
    tmdbKey
  )}&language=pt-PT&append_to_response=external_ids`;

  const resp = await fetch(url);
  if (!resp.ok) return null;
  const d = (await resp.json()) as Record<string, unknown>;
  const ext = (d.external_ids || {}) as { imdb_id?: string };

  const seasonsList: Array<{
    seasonNumber: number;
    title: string;
    synopsis: string;
    posterUrl: string;
    episodes: Array<{
      episodeNumber: number;
      title: string;
      synopsis: string;
      durationSeconds: number;
      thumbnailUrl: string;
    }>;
  }> = [];

  if (ep === 'tv' && Array.isArray(d.seasons)) {
    const validSeasons = (d.seasons as Array<Record<string, unknown>>)
      .filter((s) => Number(s.season_number) > 0)
      .slice(0, 25);

    for (const s of validSeasons) {
      const sNum = Number(s.season_number);
      const sResp = await fetch(
        `https://api.themoviedb.org/3/tv/${tmdbId}/season/${sNum}?api_key=${encodeURIComponent(
          tmdbKey
        )}&language=pt-PT`
      );
      const episodesList: Array<{
        episodeNumber: number;
        title: string;
        synopsis: string;
        durationSeconds: number;
        thumbnailUrl: string;
      }> = [];

      if (sResp.ok) {
        const sData = (await sResp.json()) as {
          episodes?: Array<Record<string, unknown>>;
        };
        for (const e of sData.episodes || []) {
          episodesList.push({
            episodeNumber: Number(e.episode_number),
            title: String(e.name || `Episódio ${e.episode_number}`),
            synopsis: String(e.overview || ''),
            durationSeconds: e.runtime ? Number(e.runtime) * 60 : 2400,
            thumbnailUrl: e.still_path
              ? `${TMDB_IMAGE_BASE}/w500${e.still_path}`
              : '',
          });
        }
      }

      seasonsList.push({
        seasonNumber: sNum,
        title: String(s.name || `Temporada ${sNum}`),
        synopsis: String(s.overview || ''),
        posterUrl: s.poster_path
          ? `${TMDB_IMAGE_BASE}/w500${s.poster_path}`
          : '',
        episodes: episodesList,
      });
    }
  }

  const releaseStr = String(d.release_date || d.first_air_date || '');
  return {
    tmdbId: Number(d.id),
    imdbId: ext.imdb_id || null,
    title: String(d.title || d.name || ''),
    originalTitle: String(d.original_title || d.original_name || ''),
    releaseYear: releaseStr ? Number(releaseStr.slice(0, 4)) : null,
    synopsis: String(d.overview || ''),
    posterUrl: d.poster_path ? `${TMDB_IMAGE_BASE}/w500${d.poster_path}` : '',
    backdropUrl: d.backdrop_path
      ? `${TMDB_IMAGE_BASE}/w1280${d.backdrop_path}`
      : '',
    genres: Array.isArray(d.genres)
      ? d.genres.map((g: { name?: string }) => g.name || '').filter(Boolean)
      : [],
    language: String(d.original_language || 'EN').toUpperCase(),
    country: Array.isArray(d.origin_country)
      ? String(d.origin_country[0] || '')
      : '',
    seasons: seasonsList,
  };
}

export async function findDuplicateMedia(params: {
  tmdbId?: number | null;
  imdbId?: string | null;
  title: string;
  originalTitle?: string | null;
  releaseYear?: number | null;
  mediaType: string;
}) {
  const conditions = [];
  if (params.tmdbId) {
    conditions.push(eq(mediaItems.tmdbId, params.tmdbId));
  }
  if (params.imdbId && params.imdbId.trim()) {
    conditions.push(eq(mediaItems.imdbId, params.imdbId.trim().toLowerCase()));
  }

  if (conditions.length > 0) {
    const idMatches = await db
      .select()
      .from(mediaItems)
      .where(conditions.length === 1 ? conditions[0] : or(...conditions));
    if (idMatches.length > 0) {
      return {
        isDuplicate: true,
        reason: 'Identificador TMDB ou IMDb já existente na biblioteca.',
        existingItem: idMatches[0],
      };
    }
  }

  const normTitle = normalizeTitle(params.title);
  const normOriginal = params.originalTitle
    ? normalizeTitle(params.originalTitle)
    : '';

  const allItems = await db
    .select()
    .from(mediaItems)
    .where(eq(mediaItems.mediaType, params.mediaType));

  for (const item of allItems) {
    const sameTitle =
      item.normalizedTitle === normTitle ||
      (normOriginal &&
        normalizeTitle(item.originalTitle || '') === normOriginal);
    const sameYear =
      !params.releaseYear ||
      !item.releaseYear ||
      item.releaseYear === params.releaseYear;

    if (sameTitle && sameYear) {
      return {
        isDuplicate: true,
        reason: 'Título e ano correspondem a um conteúdo já existente.',
        existingItem: item,
      };
    }
  }

  return { isDuplicate: false, reason: null, existingItem: null };
}

export async function enrichMediaMetadata(params: {
  title: string;
  mediaType?: 'movie' | 'series' | 'anime';
  tmdbId?: number | null;
  imdbId?: string | null;
}): Promise<MetadataSearchResult | null> {
  const query =
    params.imdbId ||
    (params.tmdbId ? String(params.tmdbId) : '') ||
    params.title;
  if (!query.trim()) return null;

  const { results } = await searchMetadata(query, params.mediaType);
  const tmdbOnly = results.filter((r) => r.source === 'tmdb' && r.posterUrl);
  if (tmdbOnly.length === 0) return null;

  if (params.mediaType === 'movie') {
    return tmdbOnly.find((r) => r.mediaType === 'movie') || null;
  }
  if (params.mediaType === 'series' || params.mediaType === 'anime') {
    return (
      tmdbOnly.find((r) => r.mediaType === params.mediaType) ||
      tmdbOnly.find((r) => r.mediaType === 'series' || r.mediaType === 'anime') ||
      null
    );
  }
  return tmdbOnly[0];
}

export async function checkTmdbMediaKind(
  tmdbId: number,
  expectedTitle?: string
): Promise<'movie' | 'series' | null> {
  const tmdbKey = getTmdbKey();
  if (!tmdbKey || !tmdbId) return null;

  const normExpected = expectedTitle ? normalizeTitle(expectedTitle) : '';
  const [mResp, tvResp] = await Promise.all([
    fetch(`https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${encodeURIComponent(tmdbKey)}&language=pt-PT`).catch(() => null),
    fetch(`https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${encodeURIComponent(tmdbKey)}&language=pt-PT`).catch(() => null),
  ]);

  const mOk = Boolean(mResp && mResp.ok);
  const tvOk = Boolean(tvResp && tvResp.ok);
  if (mOk && !tvOk) return 'movie';
  if (tvOk && !mOk) return 'series';
  if (mOk && tvOk && mResp && tvResp) {
    const mJson = (await mResp.json().catch(() => ({}))) as { title?: string; original_title?: string };
    const tvJson = (await tvResp.json().catch(() => ({}))) as { name?: string; original_name?: string };
    if (normExpected) {
      const mTitles = [normalizeTitle(mJson.title || ''), normalizeTitle(mJson.original_title || '')];
      const tvTitles = [normalizeTitle(tvJson.name || ''), normalizeTitle(tvJson.original_name || '')];
      if (mTitles.some((t) => t && (t === normExpected || t.includes(normExpected) || normExpected.includes(t)))) {
        return 'movie';
      }
      if (tvTitles.some((t) => t && (t === normExpected || t.includes(normExpected) || normExpected.includes(t)))) {
        return 'series';
      }
    }
  }
  return null;
}

export function cleanSeriesTitle(raw: string): string {
  if (!raw) return '';
  let cleaned = raw
    .replace(/\s*[\(\[\{]?(?:s\d{1,2}|season\s*\d{1,2}|temporada\s*\d{1,2}|temp\s*\d{1,2})[\)\]\}]?.*$/i, '')
    .replace(/\s*[\(\[\{]?(?:e\d{1,4}|ep\s*\d{1,4}|epis[oó]dio\s*\d{1,4})[\)\]\}]?.*$/i, '')
    .replace(/[-_.]+(?:s\d{1,2}|season\d{1,2}|temp\d{1,2}).*$/i, '')
    .replace(/\s+-\s*$/g, '')
    .trim();

  return cleaned || raw.trim();
}

export interface TmdbUpdateItem {
  tmdbId: number;
  title: string;
  mediaType: 'movie' | 'series' | 'anime';
  releaseYear: number | null;
  synopsis: string;
  posterUrl: string;
  backdropUrl: string;
}

const CURATED_MULTIYEAR_CATALOG: TmdbUpdateItem[] = [
  // 2026
  {
    tmdbId: 1170608,
    title: 'Duna: Parte Três',
    mediaType: 'movie',
    releaseYear: 2026,
    synopsis: 'Paul Atreides enfrenta as consequências do seu domínio sobre Arrakis e o destino do universo conhecido.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/8WBjwT8TBCt5PCFHjmBeb1St8BS.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/8WBjwT8TBCt5PCFHjmBeb1St8BS.jpg',
  },
  {
    tmdbId: 1003596,
    title: 'Vingadores: Doomsday',
    mediaType: 'movie',
    releaseYear: 2026,
    synopsis: 'Os heróis enfrentam uma ameaça multiversal liderada pelo Doutor Destino.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/s6orZYtTN3MUKrUUogT4vnHIWGh.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/s6orZYtTN3MUKrUUogT4vnHIWGh.jpg',
  },
  {
    tmdbId: 255661,
    title: 'Jovem Sherlock',
    mediaType: 'series',
    releaseYear: 2026,
    synopsis: 'A história lendária da origem de Sherlock Holmes num mistério irreverente e pleno de ação.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/o7xUlQziNpkz09EuHAof82gWmod.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/8mmDLb108DoFZlE8sfc64TRqLvm.jpg',
  },
  {
    tmdbId: 209867,
    title: 'Frieren: Beyond Journey’s End',
    mediaType: 'anime',
    releaseYear: 2026,
    synopsis: 'Frieren, Fern e Stark continuam a jornada para o norte em busca de respostas e memórias.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/dqZENchTd7lp5zht7BdlqM7RBhD.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/dqZENchTd7lp5zht7BdlqM7RBhD.jpg',
  },
  // 2025
  {
    tmdbId: 1061474,
    title: 'Superman',
    mediaType: 'movie',
    releaseYear: 2025,
    synopsis: 'Clark Kent procura reconciliar a sua herança kryptoniana com a sua educação humana em Smallville.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/ombsmhYUqR4qqOLOxAyr5V8hbyv.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/ombsmhYUqR4qqOLOxAyr5V8hbyv.jpg',
  },
  {
    tmdbId: 93405,
    title: 'Squid Game',
    mediaType: 'series',
    releaseYear: 2025,
    synopsis: 'Gi-hun regressa ao jogo mortal determinado a desmantelar a organização por dentro.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/1QdXdRYfktUSONkl1oD5gc6Be0s.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/2meX1nMdScFOoV4370rqHWKmXhY.jpg',
  },
  // 2024
  {
    tmdbId: 84773,
    title: 'O Senhor dos Anéis: Os Anéis do Poder',
    mediaType: 'series',
    releaseYear: 2024,
    synopsis: 'Na Segunda Era da Terra Média, heróis e reinos erguem-se contra o ressurgimento do mal.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/ewhPoWv3COnlPNbuqVSwNUNrYYq.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/ewhPoWv3COnlPNbuqVSwNUNrYYq.jpg',
  },
  {
    tmdbId: 533535,
    title: 'Deadpool & Wolverine',
    mediaType: 'movie',
    releaseYear: 2024,
    synopsis: 'Wade Wilson junta-se a um Wolverine relutante para salvar a linha temporal do universo.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg',
  },
  {
    tmdbId: 85937,
    title: 'Kimetsu no Yaiba: Hashira Training Arc',
    mediaType: 'anime',
    releaseYear: 2024,
    synopsis: 'Tanjiro visita o Hashira da Pedra, Himejima, para iniciar o rigoroso treino para a batalha final.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/xUfRZu2mi8jH6SzQEJGP6tjBuYj.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/xUfRZu2mi8jH6SzQEJGP6tjBuYj.jpg',
  },
  {
    tmdbId: 693134,
    title: 'Dune: Parte 2',
    mediaType: 'movie',
    releaseYear: 2024,
    synopsis: 'Paul Atreides une-se a Chani e aos Fremen enquanto planeia vingar-se dos conspiradores que destruíram a sua família.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/8b8R8l88Qje9dn9OE8PY05Nxl1X.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/8b8R8l88Qje9dn9OE8PY05Nxl1X.jpg',
  },
  // 2023
  {
    tmdbId: 872585,
    title: 'Oppenheimer',
    mediaType: 'movie',
    releaseYear: 2023,
    synopsis: 'A história do físico teórico J. Robert Oppenheimer e do desenvolvimento da primeira bomba atómica.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg',
  },
  {
    tmdbId: 100088,
    title: 'The Last of Us',
    mediaType: 'series',
    releaseYear: 2023,
    synopsis: 'Vinte anos após a destruição da civilização moderna, Joel é contratado para escoltar Ellie.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/uKvVjHNqB5VmOrdxqAt2F7J78ED.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
  },
  {
    tmdbId: 95479,
    title: 'Jujutsu Kaisen: Shibuya Incident',
    mediaType: 'anime',
    releaseYear: 2023,
    synopsis: 'Os feiticeiros enfrentam uma emboscada mortal no distrito de Shibuya no Halloween.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/hJfI6AGrmr4uSHRccfJuSsapvOb.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/hJfI6AGrmr4uSHRccfJuSsapvOb.jpg',
  },
  // 2022
  {
    tmdbId: 361743,
    title: 'Top Gun: Maverick',
    mediaType: 'movie',
    releaseYear: 2022,
    synopsis: 'Depois de mais de trinta anos ao serviço, Pete Maverick Mitchell treina uma nova geração de pilotos.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/62HCnUTziyWcpDaBO2i1DX17ljH.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/odJ4hx6g6vBt4lBWKFD1tI8WS4x.jpg',
  },
  {
    tmdbId: 119051,
    title: 'Wednesday',
    mediaType: 'series',
    releaseYear: 2022,
    synopsis: 'Wednesday Addams tenta dominar a sua habilidade psíquica enquanto investiga um mistério na Nevermore Academy.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/9PFonBhy4cQy7Jz20NpMygczOkv.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/iHSwvRVsRyxpX7FE7GbviaDvgGZ.jpg',
  },
  {
    tmdbId: 114410,
    title: 'Chainsaw Man',
    mediaType: 'anime',
    releaseYear: 2022,
    synopsis: 'Denji funde-se com o demónio-motosserra Pochita e passa a caçar demónios para a Segurança Pública.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/npdB6eFzizki0WaZ1OvKcJrWe97.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/npdB6eFzizki0WaZ1OvKcJrWe97.jpg',
  },
  // 2021 & older
  {
    tmdbId: 634649,
    title: 'Spider-Man: No Way Home',
    mediaType: 'movie',
    releaseYear: 2021,
    synopsis: 'Com a identidade revelada, Peter Parker pede ajuda ao Doutor Estranho e abre o multiverso.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/1g0dhYtq4irTY1GPXvft6k4YLjm.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/iQFcwSGbZXMkeyKrxbPnwnRo5fl.jpg',
  },
  {
    tmdbId: 99966,
    title: 'All of Us Are Dead',
    mediaType: 'series',
    releaseYear: 2022,
    synopsis: 'Uma escola secundária torna-se o epicentro de um surto viral zumbi, forçando os alunos a lutar pela sobrevivência.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/d9yefq8dNke4UbuqStBtUcO9TxD.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/d9yefq8dNke4UbuqStBtUcO9TxD.jpg',
  },
  {
    tmdbId: 1429,
    title: 'Attack on Titan',
    mediaType: 'anime',
    releaseYear: 2013,
    synopsis: 'A humanidade sobrevive atrás de muralhas gigantes enquanto enfrenta Titãs devoradores.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/hTP1DtLGFamjfu8WqjnuQdP1n4i.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/rqbCbjB19amtOtFQbb3K2lgm2zv.jpg',
  },
];

function mapTmdbItem(
  item: any,
  forcedType?: 'movie' | 'series' | 'anime'
): TmdbUpdateItem {
  const isMovie =
    forcedType === 'movie' ||
    (!forcedType && (item.media_type || 'movie') === 'movie');
  const title = item.title || item.name || '';
  const isAnime =
    forcedType === 'anime' ||
    (Array.isArray(item.genre_ids) &&
      item.genre_ids.includes(16) &&
      item.original_language === 'ja');
  const mediaType: 'movie' | 'series' | 'anime' =
    forcedType || (isAnime ? 'anime' : isMovie ? 'movie' : 'series');
  const dateStr = item.release_date || item.first_air_date || '';
  return {
    tmdbId: Number(item.id),
    title,
    mediaType,
    releaseYear: dateStr ? Number(dateStr.slice(0, 4)) || null : null,
    synopsis: item.overview || 'Disponível no catálogo mundial TMDB.',
    posterUrl: item.poster_path ? `${TMDB_IMAGE_BASE}/w500${item.poster_path}` : '',
    backdropUrl: item.backdrop_path
      ? `${TMDB_IMAGE_BASE}/w1280${item.backdrop_path}`
      : '',
  };
}

export async function fetchTmdbTrendingOrUpdates(options?: {
  year?: number | null;
  mediaType?: 'all' | 'movie' | 'series' | 'anime';
  query?: string;
}): Promise<TmdbUpdateItem[]> {
  const year =
    options?.year && Number.isFinite(options.year) ? Number(options.year) : null;
  const mediaType = options?.mediaType || 'all';
  const query = (options?.query || '').trim();
  const tmdbKey = getTmdbKey();

  if (tmdbKey) {
    try {
      const collected: TmdbUpdateItem[] = [];
      const fetches: Promise<void>[] = [];

      const safeFetchJson = async (url: string) => {
        const resp = await fetch(url, { signal: AbortSignal.timeout(6000) });
        if (!resp.ok) return [];
        const data = await resp.json();
        return Array.isArray(data.results) ? data.results : [];
      };

      if (query) {
        if (mediaType === 'all') {
          fetches.push(
            safeFetchJson(
              `https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(
                tmdbKey
              )}&language=pt-PT&query=${encodeURIComponent(query)}&include_adult=false&page=1`
            ).then((rows) => {
              for (const r of rows.slice(0, 20)) {
                if (r.media_type !== 'movie' && r.media_type !== 'tv') continue;
                const mapped = mapTmdbItem(r);
                if (!year || mapped.releaseYear === year) {
                  collected.push(mapped);
                }
              }
            })
          );
        } else if (mediaType === 'movie') {
          fetches.push(
            safeFetchJson(
              `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(
                tmdbKey
              )}&language=pt-PT&query=${encodeURIComponent(query)}${
                year ? `&primary_release_year=${year}` : ''
              }&include_adult=false&page=1`
            ).then((rows) => {
              for (const r of rows.slice(0, 20)) {
                collected.push(mapTmdbItem(r, 'movie'));
              }
            })
          );
        } else {
          fetches.push(
            safeFetchJson(
              `https://api.themoviedb.org/3/search/tv?api_key=${encodeURIComponent(
                tmdbKey
              )}&language=pt-PT&query=${encodeURIComponent(query)}${
                year ? `&first_air_date_year=${year}` : ''
              }&include_adult=false&page=1`
            ).then((rows) => {
              for (const r of rows.slice(0, 20)) {
                const mapped = mapTmdbItem(r, mediaType === 'anime' ? undefined : 'series');
                if (mediaType === 'anime' && mapped.mediaType !== 'anime') continue;
                collected.push(mapped);
              }
            })
          );
        }
      } else if (year) {
        if (mediaType === 'all' || mediaType === 'movie') {
          fetches.push(
            safeFetchJson(
              `https://api.themoviedb.org/3/discover/movie?api_key=${encodeURIComponent(
                tmdbKey
              )}&language=pt-PT&primary_release_year=${year}&sort_by=popularity.desc&include_adult=false&page=1`
            ).then((rows) => {
              for (const r of rows.slice(0, 15)) {
                collected.push(mapTmdbItem(r, 'movie'));
              }
            })
          );
        }
        if (mediaType === 'all' || mediaType === 'series') {
          fetches.push(
            safeFetchJson(
              `https://api.themoviedb.org/3/discover/tv?api_key=${encodeURIComponent(
                tmdbKey
              )}&language=pt-PT&first_air_date_year=${year}&without_genres=16&sort_by=popularity.desc&include_adult=false&page=1`
            ).then((rows) => {
              for (const r of rows.slice(0, 15)) {
                collected.push(mapTmdbItem(r, 'series'));
              }
            })
          );
        }
        if (mediaType === 'all' || mediaType === 'anime') {
          fetches.push(
            safeFetchJson(
              `https://api.themoviedb.org/3/discover/tv?api_key=${encodeURIComponent(
                tmdbKey
              )}&language=pt-PT&first_air_date_year=${year}&with_genres=16&with_original_language=ja&sort_by=popularity.desc&include_adult=false&page=1`
            ).then((rows) => {
              for (const r of rows.slice(0, 15)) {
                collected.push(mapTmdbItem(r, 'anime'));
              }
            })
          );
        }
      } else {
        fetches.push(
          safeFetchJson(
            `https://api.themoviedb.org/3/trending/all/day?api_key=${encodeURIComponent(
              tmdbKey
            )}&language=pt-PT`
          ).then((rows) => {
            for (const r of rows.slice(0, 20)) {
              const mapped = mapTmdbItem(r);
              if (mediaType === 'all' || mapped.mediaType === mediaType) {
                collected.push(mapped);
              }
            }
          })
        );
        if (mediaType === 'all' || mediaType === 'anime') {
          fetches.push(
            safeFetchJson(
              `https://api.themoviedb.org/3/discover/tv?api_key=${encodeURIComponent(
                tmdbKey
              )}&language=pt-PT&with_genres=16&with_original_language=ja&sort_by=popularity.desc&page=1`
            ).then((rows) => {
              for (const r of rows.slice(0, 10)) {
                collected.push(mapTmdbItem(r, 'anime'));
              }
            })
          );
        }
      }

      await Promise.all(fetches);

      if (collected.length > 0) {
        const seen = new Set<number>();
        const unique: TmdbUpdateItem[] = [];
        for (const item of collected) {
          if (!item.tmdbId || seen.has(item.tmdbId)) continue;
          seen.add(item.tmdbId);
          unique.push(item);
        }
        return unique;
      }
      if (query) {
        return [];
      }
    } catch (err) {
      console.warn('Failed to fetch TMDB live updates:', err);
    }
  }

  // Fallback uses ONLY authentic TMDB-backed items with verified image.tmdb.org posters
  const normQ = query ? normalizeTitle(query) : '';
  const dbRows = await db.select().from(mediaItems);
  const dbTmdbItems: TmdbUpdateItem[] = [];
  for (const row of dbRows) {
    if (!row.tmdbId || !row.posterUrl || !row.posterUrl.includes('image.tmdb.org')) {
      continue;
    }
    const rType = (row.mediaType as 'movie' | 'series' | 'anime') || 'movie';
    if (year && row.releaseYear !== year) continue;
    if (mediaType !== 'all' && rType !== mediaType) continue;
    if (
      normQ &&
      !normalizeTitle(row.title).includes(normQ) &&
      !normalizeTitle(row.originalTitle || '').includes(normQ)
    ) {
      continue;
    }
    dbTmdbItems.push({
      tmdbId: row.tmdbId,
      title: row.title,
      mediaType: rType,
      releaseYear: row.releaseYear,
      synopsis: row.synopsis || 'Título oficial TMDB.',
      posterUrl: row.posterUrl,
      backdropUrl: row.backdropUrl || row.posterUrl,
    });
  }

  const curated = CURATED_MULTIYEAR_CATALOG.filter((item) => {
    if (year && item.releaseYear !== year) return false;
    if (mediaType !== 'all' && item.mediaType !== mediaType) return false;
    if (normQ && !normalizeTitle(item.title).includes(normQ)) return false;
    return true;
  });

  const merged = [...curated, ...dbTmdbItems];
  const seenIds = new Set<number>();
  return merged
    .filter((m) => {
      if (seenIds.has(m.tmdbId)) return false;
      seenIds.add(m.tmdbId);
      return true;
    })
    .slice(0, 40);
}


