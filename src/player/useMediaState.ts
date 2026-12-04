import { useCallback, useReducer } from 'react';
import {
  AudioTrackInfo,
  MediaPlaybackState,
  PlaybackStatus,
  QualityLevel,
} from './types';

type MediaAction =
  | { type: 'RESET_FOR_SOURCE'; initialVolume?: number }
  | { type: 'SET_STATUS'; status: PlaybackStatus }
  | { type: 'SET_TIME'; currentTime: number; bufferedEnd?: number }
  | { type: 'SET_DURATION'; duration: number }
  | { type: 'SET_VOLUME'; volume: number }
  | { type: 'TOGGLE_MUTE' }
  | { type: 'SET_MUTED'; muted: boolean }
  | { type: 'SET_RATE'; rate: number }
  | { type: 'TOGGLE_LOOP' }
  | { type: 'SET_BRIGHTNESS'; brightness: number }
  | { type: 'SET_QUALITIES'; qualities: QualityLevel[] }
  | { type: 'SET_CURRENT_QUALITY'; index: number }
  | { type: 'SET_DETECTED_RESOLUTION'; resolution: string }
  | { type: 'SET_AUDIO_TRACKS'; tracks: AudioTrackInfo[] }
  | { type: 'SET_CURRENT_AUDIO_TRACK'; id: number }
  | { type: 'SET_SUBTITLE'; index: number }
  | { type: 'SET_ERROR'; message: string | null };

function createInitialState(defaultVolume = 0.9): MediaPlaybackState {
  return {
    status: 'idle',
    currentTime: 0,
    duration: 0,
    bufferedEnd: 0,
    volume: defaultVolume,
    isMuted: false,
    playbackRate: 1,
    isLoop: false,
    brightness: 1,
    qualities: [],
    currentQuality: -1,
    detectedResolution: 'Auto',
    audioTracks: [],
    currentAudioTrack: 0,
    activeSubtitleIdx: -1,
    errorMessage: null,
  };
}

function mediaReducer(
  state: MediaPlaybackState,
  action: MediaAction
): MediaPlaybackState {
  switch (action.type) {
    case 'RESET_FOR_SOURCE':
      return {
        ...state,
        status: 'loading',
        currentTime: 0,
        duration: 0,
        bufferedEnd: 0,
        qualities: [],
        currentQuality: -1,
        audioTracks: [],
        currentAudioTrack: 0,
        activeSubtitleIdx: -1,
        errorMessage: null,
      };
    case 'SET_STATUS':
      return { ...state, status: action.status };
    case 'SET_TIME':
      return {
        ...state,
        currentTime: action.currentTime,
        bufferedEnd:
          action.bufferedEnd !== undefined
            ? action.bufferedEnd
            : state.bufferedEnd,
      };
    case 'SET_DURATION':
      return { ...state, duration: action.duration };
    case 'SET_VOLUME': {
      const clamped = Math.max(0, Math.min(1, action.volume));
      return {
        ...state,
        volume: clamped,
        isMuted: clamped === 0,
      };
    }
    case 'TOGGLE_MUTE':
      return { ...state, isMuted: !state.isMuted };
    case 'SET_MUTED':
      return { ...state, isMuted: action.muted };
    case 'SET_RATE':
      return { ...state, playbackRate: action.rate };
    case 'TOGGLE_LOOP':
      return { ...state, isLoop: !state.isLoop };
    case 'SET_BRIGHTNESS':
      return {
        ...state,
        brightness: Math.max(0.25, Math.min(1.5, action.brightness)),
      };
    case 'SET_QUALITIES':
      return { ...state, qualities: action.qualities };
    case 'SET_CURRENT_QUALITY':
      return { ...state, currentQuality: action.index };
    case 'SET_DETECTED_RESOLUTION':
      return { ...state, detectedResolution: action.resolution };
    case 'SET_AUDIO_TRACKS':
      return { ...state, audioTracks: action.tracks };
    case 'SET_CURRENT_AUDIO_TRACK':
      return { ...state, currentAudioTrack: action.id };
    case 'SET_SUBTITLE':
      return { ...state, activeSubtitleIdx: action.index };
    case 'SET_ERROR':
      return {
        ...state,
        errorMessage: action.message,
        status: action.message ? 'error' : state.status,
      };
    default:
      return state;
  }
}

export function useMediaState(defaultVolume = 0.9) {
  const [state, dispatch] = useReducer(
    mediaReducer,
    defaultVolume,
    createInitialState
  );

  const resetForSource = useCallback(() => {
    dispatch({ type: 'RESET_FOR_SOURCE' });
  }, []);

  const setStatus = useCallback((status: PlaybackStatus) => {
    dispatch({ type: 'SET_STATUS', status });
  }, []);

  const setTime = useCallback((currentTime: number, bufferedEnd?: number) => {
    dispatch({ type: 'SET_TIME', currentTime, bufferedEnd });
  }, []);

  const setDuration = useCallback((duration: number) => {
    dispatch({ type: 'SET_DURATION', duration });
  }, []);

  const setVolume = useCallback((volume: number) => {
    dispatch({ type: 'SET_VOLUME', volume });
  }, []);

  const toggleMute = useCallback(() => {
    dispatch({ type: 'TOGGLE_MUTE' });
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    dispatch({ type: 'SET_RATE', rate });
  }, []);

  const toggleLoop = useCallback(() => {
    dispatch({ type: 'TOGGLE_LOOP' });
  }, []);

  const setBrightness = useCallback((brightness: number) => {
    dispatch({ type: 'SET_BRIGHTNESS', brightness });
  }, []);

  const setQualities = useCallback((qualities: QualityLevel[]) => {
    dispatch({ type: 'SET_QUALITIES', qualities });
  }, []);

  const setCurrentQuality = useCallback((index: number) => {
    dispatch({ type: 'SET_CURRENT_QUALITY', index });
  }, []);

  const setDetectedResolution = useCallback((resolution: string) => {
    dispatch({ type: 'SET_DETECTED_RESOLUTION', resolution });
  }, []);

  const setAudioTracks = useCallback((tracks: AudioTrackInfo[]) => {
    dispatch({ type: 'SET_AUDIO_TRACKS', tracks });
  }, []);

  const setCurrentAudioTrack = useCallback((id: number) => {
    dispatch({ type: 'SET_CURRENT_AUDIO_TRACK', id });
  }, []);

  const setSubtitleIdx = useCallback((index: number) => {
    dispatch({ type: 'SET_SUBTITLE', index });
  }, []);

  const setError = useCallback((message: string | null) => {
    dispatch({ type: 'SET_ERROR', message });
  }, []);

  return {
    state,
    resetForSource,
    setStatus,
    setTime,
    setDuration,
    setVolume,
    toggleMute,
    setPlaybackRate,
    toggleLoop,
    setBrightness,
    setQualities,
    setCurrentQuality,
    setDetectedResolution,
    setAudioTracks,
    setCurrentAudioTrack,
    setSubtitleIdx,
    setError,
  };
}
