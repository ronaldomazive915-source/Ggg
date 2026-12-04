import { Episode, Season, SubtitleTrack, VideoSource } from '../types/vagaplay';

export type CinemaPlaybackStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'ended'
  | 'error';

export type CinemaDeviceKind = 'mobile' | 'tablet' | 'desktop';
export type CinemaOrientation = 'portrait' | 'landscape';

export interface CinemaDeviceProfile {
  kind: CinemaDeviceKind;
  isTouch: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  orientation: CinemaOrientation;
  viewportWidth: number;
  viewportHeight: number;
  isCompactViewport: boolean;
  supportsNativeFullscreen: boolean;
  supportsWebkitVideoFullscreen: boolean;
  supportsOrientationLock: boolean;
  supportsHlsMse: boolean;
  supportsNativeHls: boolean;
}

export interface CinemaQualityOption {
  index: number; // -1 for Auto, >= 0 for HLS level
  label: string;
  height?: number;
}

export interface CinemaLanguageOption {
  id: string;
  label: string;
  kind: 'hls-audio' | 'source';
  hlsTrackIndex?: number;
  source?: VideoSource;
}

export interface CinemaSubtitleOption {
  index: number; // -1 for Off
  label: string;
  lang: string;
  kind: 'hls-text' | 'dom-track';
}

export interface CinemaResolvedStream {
  sourceId: number;
  mode: 'video' | 'embed' | 'blocked';
  format: 'm3u8' | 'mp4' | 'webm' | 'mkv' | 'embed' | 'other';
  url: string;
  proxyUrl: string | null;
  subtitles: SubtitleTrack[];
  reason?: string | null;
}

export type CinemaMenuPanel =
  | null
  | 'sources'
  | 'settings'
  | 'quality'
  | 'language'
  | 'subtitles'
  | 'speed';

export interface CinemaEngineState {
  status: CinemaPlaybackStatus;
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  qualities: CinemaQualityOption[];
  currentQuality: number;
  detectedResolution: string;
  hlsAudioTracks: Array<{ id: number; label: string; lang: string }>;
  currentHlsAudioTrack: number;
  hlsSubtitleTracks: Array<{ id: number; label: string; lang: string }>;
  currentSubtitleIndex: number; // -1 = disabled
  autoMutedByBrowser: boolean;
  errorMessage: string | null;
}

export interface VagaPlayerCinemaHybridProps {
  title: string;
  subtitle?: string;
  posterUrl?: string | null;
  sources: VideoSource[];
  selectedSourceId?: number | null;
  onSelectSource?: (source: VideoSource) => void;
  onRequestContent?: () => void;
  onBack?: () => void;
  episodes?: Episode[];
  seasons?: Season[];
  currentEpisodeId?: number | null;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  hasPrevEpisode?: boolean;
  hasNextEpisode?: boolean;
  autoplay?: boolean;
  compactEmbed?: boolean;
  disableAds?: boolean;
  cinemaMode?: boolean;
  onToggleCinemaMode?: () => void;
  episodeContext?: { seasonNumber: number; episodeNumber: number } | null;
}
