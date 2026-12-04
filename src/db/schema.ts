import { relations, sql } from 'drizzle-orm';
import {
  sqliteTable,
  text,
  integer,
} from 'drizzle-orm/sqlite-core';

export interface SubtitleTrack {
  label: string;
  lang: string;
  url: string;
}

export interface ValidationDetails {
  compatibleBrowsers: string[];
  requiresAdapter: string | null;
  detectedMime: string | null;
  protocol: string;
  hasCorsRisk: boolean;
  notes: string[];
}

export interface RequestHistoryEntry {
  status: string;
  note: string;
  actor: string;
  at: string;
}

export const users = sqliteTable('users', {
  id: integer('id', { mode: 'number' }).primaryKey({ autoIncrement: true }),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').default(''),
  role: text('role').notNull().default('user'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
});

export const mediaItems = sqliteTable('media_items', {
  id: integer('id', { mode: 'number' }).primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  originalTitle: text('original_title').default(''),
  altTitles: text('alt_titles', { mode: 'json' }).$type<string[]>().default([]).notNull(),
  mediaType: text('media_type').notNull().default('movie'),
  releaseYear: integer('release_year'),
  synopsis: text('synopsis').default(''),
  genres: text('genres', { mode: 'json' }).$type<string[]>().default([]).notNull(),
  language: text('language').default('PT'),
  country: text('country').default(''),
  posterUrl: text('poster_url').default(''),
  backdropUrl: text('backdrop_url').default(''),
  tmdbId: integer('tmdb_id'),
  imdbId: text('imdb_id'),
  status: text('status').notNull().default('active'),
  visibility: text('visibility').notNull().default('public'),
  downloadEnabled: integer('download_enabled', { mode: 'boolean' }).notNull().default(true),
  normalizedTitle: text('normalized_title').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
});

export const seasons = sqliteTable('seasons', {
  id: integer('id', { mode: 'number' }).primaryKey({ autoIncrement: true }),
  mediaItemId: integer('media_item_id').notNull(),
  seasonNumber: integer('season_number').notNull(),
  title: text('title').notNull(),
  synopsis: text('synopsis').default(''),
  posterUrl: text('poster_url').default(''),
  downloadEnabled: integer('download_enabled', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
});

export const episodes = sqliteTable('episodes', {
  id: integer('id', { mode: 'number' }).primaryKey({ autoIncrement: true }),
  mediaItemId: integer('media_item_id').notNull(),
  seasonId: integer('season_id').notNull(),
  seasonNumber: integer('season_number').notNull(),
  episodeNumber: integer('episode_number').notNull(),
  title: text('title').notNull(),
  synopsis: text('synopsis').default(''),
  durationSeconds: integer('duration_seconds').default(0),
  thumbnailUrl: text('thumbnail_url').default(''),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  downloadEnabled: integer('download_enabled', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
});

export const videoSources = sqliteTable('video_sources', {
  id: integer('id', { mode: 'number' }).primaryKey({ autoIncrement: true }),
  mediaItemId: integer('media_item_id').notNull(),
  seasonId: integer('season_id'),
  episodeId: integer('episode_id'),
  url: text('url').notNull(),
  normalizedUrl: text('normalized_url').notNull(),
  sourceNature: text('source_nature').notNull().default('direct_video'),
  format: text('format').notNull().default('mp4'),
  quality: text('quality').notNull().default('1080p'),
  language: text('language').notNull().default('PT-PT'),
  audioType: text('audio_type').notNull().default('original'),
  externalSourceId: text('external_source_id'),
  adapterName: text('adapter_name'),
  subtitlesJson: text('subtitles_json', { mode: 'json' }).$type<SubtitleTrack[]>().default([]).notNull(),
  validationStatus: text('validation_status').notNull().default('valid'),
  validationDetails: text('validation_details', { mode: 'json' }).$type<ValidationDetails>(),
  compatibilityScore: integer('compatibility_score').notNull().default(100),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  downloadable: integer('downloadable', { mode: 'boolean' }).notNull().default(false),
  downloadUrl: text('download_url'),
  priority: integer('priority').notNull().default(10),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
});

export const sourceHistory = sqliteTable('source_history', {
  id: integer('id', { mode: 'number' }).primaryKey({ autoIncrement: true }),
  sourceId: integer('source_id'),
  mediaItemId: integer('media_item_id'),
  action: text('action').notNull(),
  actorUid: text('actor_uid').notNull(),
  changesJson: text('changes_json', { mode: 'json' }).$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
});

export const mediaUploads = sqliteTable('media_uploads', {
  id: integer('id', { mode: 'number' }).primaryKey({ autoIncrement: true }),
  mediaItemId: integer('media_item_id'),
  seasonId: integer('season_id'),
  episodeId: integer('episode_id'),
  assetType: text('asset_type').notNull(),
  fileName: text('file_name').notNull(),
  storedPath: text('stored_path').notNull(),
  publicUrl: text('public_url').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  uploadStatus: text('upload_status').notNull().default('ready'),
  processingMessage: text('processing_message').default(''),
  uploadedByUid: text('uploaded_by_uid').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
});

export const downloadTokens = sqliteTable('download_tokens', {
  id: integer('id', { mode: 'number' }).primaryKey({ autoIncrement: true }),
  token: text('token').notNull().unique(),
  mediaItemId: integer('media_item_id').notNull(),
  episodeId: integer('episode_id'),
  sourceId: integer('source_id').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  downloadsCount: integer('downloads_count').notNull().default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
});

export const contentRequests = sqliteTable('content_requests', {
  id: integer('id', { mode: 'number' }).primaryKey({ autoIncrement: true }),
  title: text('title').notNull(),
  normalizedTitle: text('normalized_title').notNull(),
  mediaType: text('media_type').notNull().default('movie'),
  releaseYear: integer('release_year'),
  tmdbId: integer('tmdb_id'),
  imdbId: text('imdb_id'),
  seasonNumber: integer('season_number'),
  episodeNumber: integer('episode_number'),
  message: text('message').default(''),
  requesterEmail: text('requester_email').default(''),
  requesterUid: text('requester_uid').default(''),
  status: text('status').notNull().default('recebido'),
  linkedMediaId: integer('linked_media_id'),
  duplicateCount: integer('duplicate_count').notNull().default(1),
  historyJson: text('history_json', { mode: 'json' }).$type<RequestHistoryEntry[]>().default([]).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
});

export const advertisements = sqliteTable('advertisements', {
  id: integer('id', { mode: 'number' }).primaryKey({ autoIncrement: true }),
  internalName: text('internal_name').notNull(),
  adType: text('ad_type').notNull(),
  placement: text('placement').notNull().default('global'),
  htmlCode: text('html_code').default(''),
  imageUrl: text('image_url').default(''),
  targetUrl: text('target_url').default(''),
  dimensions: text('dimensions').default('728x90'),
  frequencyLimit: integer('frequency_limit').notNull().default(1),
  sessionCooldownMinutes: integer('session_cooldown_minutes').notNull().default(30),
  priority: integer('priority').notNull().default(10),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
});

export const systemSettings = sqliteTable('system_settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
});

export const mediaItemsRelations = relations(mediaItems, ({ many }) => ({
  seasons: many(seasons),
  episodes: many(episodes),
  sources: many(videoSources),
}));

export const seasonsRelations = relations(seasons, ({ one, many }) => ({
  mediaItem: one(mediaItems, {
    fields: [seasons.mediaItemId],
    references: [mediaItems.id],
  }),
  episodes: many(episodes),
}));

export const episodesRelations = relations(episodes, ({ one, many }) => ({
  mediaItem: one(mediaItems, {
    fields: [episodes.mediaItemId],
    references: [mediaItems.id],
  }),
  season: one(seasons, {
    fields: [episodes.seasonId],
    references: [seasons.id],
  }),
  sources: many(videoSources),
}));

export const videoSourcesRelations = relations(videoSources, ({ one }) => ({
  mediaItem: one(mediaItems, {
    fields: [videoSources.mediaItemId],
    references: [mediaItems.id],
  }),
  episode: one(episodes, {
    fields: [videoSources.episodeId],
    references: [episodes.id],
  }),
}));
