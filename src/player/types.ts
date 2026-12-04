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

export type ActiveSheet = 'episodes' | null;

export type OrientationMode = 'portrait' | 'landscape';

export interface PlayerConfiguration {
  autoPlay: boolean;
  autoLandscapeFullscreen: boolean;
  controlsHideDelayMs: number;
  seekStepSeconds: number;
  defaultVolume: number;
  enableGestures: boolean;
  enableKeyboardShortcuts: boolean;
}

export interface BrowserCapabilities {
  supportsFullscreen: boolean;
  supportsWebkitVideoFullscreen: boolean;
  supportsOrientationLock: boolean;
  supportsHlsMse: boolean;
  supportsNativeHls: boolean;
  supportsPip: boolean;
  supportsCast: boolean;
  isTouchDevice: boolean;
}

export interface QualityLevel {
  index: number;
  label: string;
  height?: number;
}

export interface AudioTrackInfo {
  id: number;
  label: string;
  language: string;
  enabled: boolean;
}

export interface ResolvedSource {
  sourceId: number;
  mode: 'video' | 'embed' | 'blocked';
  format: 'm3u8' | 'mp4' | 'webm' | 'mkv' | 'embed' | 'other';
  url: string;
  proxyUrl: string | null;
  usingProxy: boolean;
  subtitles: SubtitleTrack[];
  reason?: string | null;
}

export interface GestureFeedback {
  type: 'brightness' | 'volume';
  value: number;
}

export interface HoldSeekState {
  active: boolean;
  secondsAdded: number;
}

export interface MediaPlaybackState {
  status: PlaybackStatus;
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  isLoop: boolean;
  brightness: number;
  qualities: QualityLevel[];
  currentQuality: number;
  detectedResolution: string;
  audioTracks: AudioTrackInfo[];
  currentAudioTrack: number;
  activeSubtitleIdx: number;
  errorMessage: string | null;
}

export interface EmbedControlBarProps {
  title: string;
  subtitle?: string;
  compactEmbed?: boolean;
  detectedResolution?: string;
  onBack?: () => void;
  hasEpisodes: boolean;
  hasPrevEpisode: boolean;
  hasNextEpisode: boolean;
  onPrevEpisode: () => void;
  onNextEpisode: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export interface VideoControlsOverlayProps {
  title: string;
  subtitle?: string;
  compactEmbed?: boolean;
  controlsVisible: boolean;
  isLocked: boolean;
  showUnlockPrompt: boolean;
  isCssRotatedLandscape?: boolean;
  mediaState: MediaPlaybackState;
  capabilities: BrowserCapabilities;
  sources: VideoSource[];
  activeSourceId: number | null;
  hasEpisodes: boolean;
  hasPrevEpisode: boolean;
  hasNextEpisode: boolean;
  isFullscreen: boolean;
  autoMutedByBrowser: boolean;
  seekStepSeconds: number;
  onBack?: () => void;
  onTogglePlay: () => void;
  onSeekTo: (sec: number) => void;
  onSeekBy: (delta: number) => void;
  onSelectQuality: (levelIndex: number) => void;
  onSelectSource: (source: VideoSource) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onUnmuteAutoplay: () => void;
  onPrevEpisode: () => void;
  onNextEpisode: () => void;
  onToggleLock: () => void;
  onTogglePip: () => void;
  onPromptCast: () => void;
  onToggleFullscreen: () => void;
}

export interface VagaPlayProps {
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
  config?: Partial<PlayerConfiguration>;
}
