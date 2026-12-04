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

export interface VideoSource {
  id: number;
  mediaItemId: number;
  seasonId: number | null;
  episodeId: number | null;
  url: string;
  normalizedUrl?: string;
  sourceNature: string;
  format: string;
  quality: string;
  language: string;
  audioType: string;
  externalSourceId?: string | null;
  adapterName?: string | null;
  subtitlesJson: SubtitleTrack[];
  validationStatus?: string;
  validationDetails?: ValidationDetails | null;
  compatibilityScore: number;
  isActive: boolean;
  downloadable?: boolean;
  downloadUrl?: string | null;
  priority: number;
  createdAt?: string;
  mediaTitle?: string;
  mediaType?: string;
  mediaStatus?: string;
  episodeInfo?: Episode | null;
}

export interface Season {
  id: number;
  mediaItemId: number;
  seasonNumber: number;
  title: string;
  synopsis: string | null;
  posterUrl: string | null;
  downloadEnabled: boolean;
}

export interface Episode {
  id: number;
  mediaItemId: number;
  seasonId: number;
  seasonNumber: number;
  episodeNumber: number;
  title: string;
  synopsis: string | null;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  isActive: boolean;
  downloadEnabled: boolean;
  sortOrder: number;
}

export interface MediaItem {
  id: number;
  slug: string;
  title: string;
  originalTitle: string | null;
  altTitles?: string[];
  mediaType: 'movie' | 'series' | 'anime';
  releaseYear: number | null;
  synopsis: string | null;
  genres: string[];
  language: string | null;
  country: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  tmdbId: number | null;
  imdbId: string | null;
  status: string;
  visibility: string;
  downloadEnabled: boolean;
  seasonsCount?: number;
  episodesCount?: number;
  sourcesCount?: number;
  hasPlayableSource?: boolean;
  seasons?: Season[];
  episodes?: Episode[];
  sources?: VideoSource[];
}

export interface ContentRequest {
  id: number;
  title: string;
  mediaType: 'movie' | 'series' | 'anime';
  releaseYear: number | null;
  tmdbId: number | null;
  imdbId: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  message: string | null;
  requesterEmail: string | null;
  status:
    | 'recebido'
    | 'em_analise'
    | 'aprovado'
    | 'em_preparacao'
    | 'disponivel'
    | 'nao_aprovado';
  linkedMediaId: number | null;
  duplicateCount: number;
  historyJson: Array<{
    status: string;
    note: string;
    actor: string;
    at: string;
  }>;
  createdAt: string;
}

export interface MediaUpload {
  id: number;
  mediaItemId: number | null;
  seasonId: number | null;
  episodeId: number | null;
  assetType: 'video' | 'subtitle' | 'poster' | 'backdrop' | 'thumbnail';
  fileName: string;
  publicUrl: string;
  mimeType: string;
  fileSizeBytes: number;
  uploadStatus: string;
  processingMessage: string | null;
  createdAt: string;
}

export interface Advertisement {
  id: number;
  internalName?: string;
  adType: 'pop_under' | 'direct_link' | 'banner_mobile' | 'banner_desktop';
  placement: 'global' | 'watch_only';
  htmlCode: string;
  imageUrl: string;
  targetUrl: string;
  dimensions: string;
  frequencyLimit: number;
  sessionCooldownMinutes: number;
  priority: number;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type PlayerSkinId = 'vagaplay' | 'cinema-hybrid' | 'mobile-touch';

export interface SystemSettingsState {
  downloads: {
    globalEnabled: boolean;
    tokenTtlMinutes: number;
  };
  embed: {
    domain: string;
    allowAllOrigins: boolean;
    autoplayDefault: boolean;
  };
  uploads: {
    maxFileSizeMb: number;
    allowedFormats: string[];
  };
  player?: {
    activeSkin: PlayerSkinId;
  };
  ads?: {
    playerAdCooldownSeconds: number;
  };
  tmdbConfigured: boolean;
}
