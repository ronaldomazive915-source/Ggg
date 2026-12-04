import 'dotenv/config';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.ts';

const sqlite = new Database('vagaplay.sqlite');

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uid TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL,
    display_name TEXT DEFAULT '',
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS media_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    original_title TEXT DEFAULT '',
    alt_titles TEXT DEFAULT '[]',
    media_type TEXT NOT NULL DEFAULT 'movie',
    release_year INTEGER,
    synopsis TEXT DEFAULT '',
    genres TEXT DEFAULT '[]',
    language TEXT DEFAULT 'PT',
    country TEXT DEFAULT '',
    poster_url TEXT DEFAULT '',
    backdrop_url TEXT DEFAULT '',
    tmdb_id INTEGER,
    imdb_id TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    visibility TEXT NOT NULL DEFAULT 'public',
    download_enabled INTEGER NOT NULL DEFAULT 1,
    normalized_title TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS seasons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    media_item_id INTEGER NOT NULL,
    season_number INTEGER NOT NULL,
    title TEXT NOT NULL,
    synopsis TEXT DEFAULT '',
    poster_url TEXT DEFAULT '',
    download_enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS episodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    media_item_id INTEGER NOT NULL,
    season_id INTEGER NOT NULL,
    season_number INTEGER NOT NULL,
    episode_number INTEGER NOT NULL,
    title TEXT NOT NULL,
    synopsis TEXT DEFAULT '',
    duration_seconds INTEGER DEFAULT 0,
    thumbnail_url TEXT DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    download_enabled INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS video_sources (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    media_item_id INTEGER NOT NULL,
    season_id INTEGER,
    episode_id INTEGER,
    url TEXT NOT NULL,
    normalized_url TEXT NOT NULL,
    source_nature TEXT NOT NULL DEFAULT 'direct_video',
    format TEXT NOT NULL DEFAULT 'mp4',
    quality TEXT NOT NULL DEFAULT '1080p',
    language TEXT NOT NULL DEFAULT 'PT-PT',
    audio_type TEXT NOT NULL DEFAULT 'original',
    external_source_id TEXT,
    adapter_name TEXT,
    subtitles_json TEXT DEFAULT '[]',
    validation_status TEXT NOT NULL DEFAULT 'valid',
    validation_details TEXT,
    compatibility_score INTEGER NOT NULL DEFAULT 100,
    is_active INTEGER NOT NULL DEFAULT 1,
    downloadable INTEGER NOT NULL DEFAULT 0,
    download_url TEXT,
    priority INTEGER NOT NULL DEFAULT 10,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS source_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id INTEGER,
    media_item_id INTEGER,
    action TEXT NOT NULL,
    actor_uid TEXT NOT NULL,
    changes_json TEXT DEFAULT '{}',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS media_uploads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    media_item_id INTEGER,
    season_id INTEGER,
    episode_id INTEGER,
    asset_type TEXT NOT NULL,
    file_name TEXT NOT NULL,
    stored_path TEXT NOT NULL,
    public_url TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    upload_status TEXT NOT NULL DEFAULT 'ready',
    processing_message TEXT DEFAULT '',
    uploaded_by_uid TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS download_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL UNIQUE,
    media_item_id INTEGER NOT NULL,
    episode_id INTEGER,
    source_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    downloads_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS content_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    normalized_title TEXT NOT NULL,
    media_type TEXT NOT NULL DEFAULT 'movie',
    release_year INTEGER,
    tmdb_id INTEGER,
    imdb_id TEXT,
    season_number INTEGER,
    episode_number INTEGER,
    message TEXT DEFAULT '',
    requester_email TEXT DEFAULT '',
    requester_uid TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'recebido',
    linked_media_id INTEGER,
    duplicate_count INTEGER NOT NULL DEFAULT 1,
    history_json TEXT DEFAULT '[]',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS advertisements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    internal_name TEXT NOT NULL,
    ad_type TEXT NOT NULL,
    placement TEXT NOT NULL DEFAULT 'global',
    html_code TEXT DEFAULT '',
    image_url TEXT DEFAULT '',
    target_url TEXT DEFAULT '',
    dimensions TEXT DEFAULT '728x90',
    frequency_limit INTEGER NOT NULL DEFAULT 1,
    session_cooldown_minutes INTEGER NOT NULL DEFAULT 30,
    priority INTEGER NOT NULL DEFAULT 10,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

export const db = drizzle(sqlite, { schema });
