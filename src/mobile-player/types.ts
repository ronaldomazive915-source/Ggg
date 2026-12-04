import { Episode, Season, SubtitleTrack, VideoSource } from '../types/vagaplay';

export type PlaybackStatus =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'buffering'
  | 'ended'
  | 'error';

export type OrientationPreference = 'auto' | 'horizontal' | 'vertical';
export type PhysicalOrientation = 'portrait' | 'landscape';
export type DeviceKind = 'mobile' | 'tablet' | 'desktop';
export type VideoNaturalShape = 'landscape' | 'vertical' | 'square';

export type ActiveMobileSheet =
  | 'sources'
  | 'language'
  | 'subtitles'
  | 'quality'
  | 'speed'
  | 'orientation'
  | 'episodes'
  | null;

export interface MobileDeviceProfile {
  kind: DeviceKind;
  isTouch: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  viewportWidth: number;
  viewportHeight: number;
  physicalOrientation: PhysicalOrientation;
  supportsNativeFullscreen: boolean;
  supportsOrientationLock: boolean;
  supportsPip: boolean;
  supportsHlsMse: boolean;
  supportsNativeHls: boolean;
}

export interface MobileQualityOption {
  index: number;
  label: string;
  height?: number;
}

export interface MobileAudioOption {
  id: string;
  label: string;
  kind: 'hls-audio' | 'source';
  hlsTrackIndex?: number;
  source?: VideoSource;
}

export interface MobileSubtitleOption {
  index: number;
  label: string;
  lang: string;
  kind: 'hls-text' | 'dom-track';
}

export interface ResolvedMobileStream {
  sourceId: number;
  mode: 'video' | 'embed' | 'blocked';
  format: 'm3u8' | 'mp4' | 'webm' | 'mkv' | 'embed' | 'other';
  url: string;
  proxyUrl: string | null;
  subtitles: SubtitleTrack[];
  reason?: string | null;
}

export type PlayerErrorKind =
  | 'network'
  | 'decode'
  | 'blocked'
  | 'unsupported'
  | 'unknown';

export interface PlayerErrorInfo {
  kind: PlayerErrorKind;
  message: string;
  recoverable: boolean;
}

export interface MobilePlaybackState {
  status: PlaybackStatus;
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  volume: number;
  isMuted: boolean;
  brightness: number;
  playbackRate: number;
  qualities: MobileQualityOption[];
  currentQuality: number;
  detectedResolution: string;
  hlsAudioTracks: Array<{ id: number; label: string; lang: string }>;
  currentHlsAudioTrack: number;
  hlsSubtitleTracks: Array<{ id: number; label: string; lang: string }>;
  currentSubtitleIndex: number;
  autoMutedByBrowser: boolean;
  videoNaturalShape: VideoNaturalShape;
  error: PlayerErrorInfo | null;
}

export interface DoubleTapSeekFeedback {
  side: 'left' | 'right';
  seconds: number;
  nonce: number;
}

export interface GestureHudState {
  type: 'volume' | 'brightness';
  value: number;
}

export interface VagaPlayerMobileTouchProps {
  title: string;
  subtitle?: string;
  synopsis?: string;
  posterUrl?: string | null;
  sources: VideoSource[];
  selectedSourceId?: number | null;
  onSelectSource?: (source: VideoSource) => void;
  onRequestContent?: () => void;
  onBack?: () => void;
  episodes?: Episode[];
  seasons?: Season[];
  currentEpisodeId?: number | null;
  onSelectEpisode?: (episodeId: number) => void;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  hasPrevEpisode?: boolean;
  hasNextEpisode?: boolean;
  autoplay?: boolean;
  compactEmbed?: boolean;
  disableAds?: boolean;
  episodeContext?: { seasonNumber: number; episodeNumber: number } | null;
}
