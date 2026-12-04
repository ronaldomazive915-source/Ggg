import { useCallback, useEffect, useMemo, useState } from 'react';
import { Episode, Season } from '../types/vagaplay';

interface UseEpisodeNavigationOptions {
  episodes: Episode[];
  seasons: Season[];
  currentEpisodeId?: number | null;
  onSelectEpisode?: (episodeId: number) => void;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  hasPrevEpisode?: boolean;
  hasNextEpisode?: boolean;
}

export function useEpisodeNavigation({
  episodes,
  seasons,
  currentEpisodeId,
  onSelectEpisode,
  onPrevEpisode,
  onNextEpisode,
  hasPrevEpisode,
  hasNextEpisode,
}: UseEpisodeNavigationOptions) {
  const orderedEpisodes = useMemo(() => {
    const byKey = new Map<string, Episode>();
    for (const ep of episodes) {
      const key = `${ep.seasonNumber}:${ep.episodeNumber}`;
      if (!byKey.has(key)) {
        byKey.set(key, ep);
      }
    }
    return Array.from(byKey.values()).sort((a, b) => {
      if (a.seasonNumber !== b.seasonNumber) {
        return a.seasonNumber - b.seasonNumber;
      }
      return a.episodeNumber - b.episodeNumber;
    });
  }, [episodes]);

  const currentEpisode = useMemo(() => {
    if (!currentEpisodeId) return null;
    return orderedEpisodes.find((ep) => ep.id === currentEpisodeId) || null;
  }, [orderedEpisodes, currentEpisodeId]);

  const currentEpisodeIndex = useMemo(() => {
    if (!currentEpisode) return -1;
    return orderedEpisodes.findIndex((ep) => ep.id === currentEpisode.id);
  }, [orderedEpisodes, currentEpisode]);

  const seasonNumbers = useMemo(() => {
    const nums = new Set<number>();
    seasons.forEach((s) => nums.add(s.seasonNumber));
    orderedEpisodes.forEach((ep) => nums.add(ep.seasonNumber));
    return Array.from(nums).sort((a, b) => a - b);
  }, [seasons, orderedEpisodes]);

  const [selectedSeasonTab, setSelectedSeasonTab] = useState<number>(
    currentEpisode?.seasonNumber || seasonNumbers[0] || 1
  );

  useEffect(() => {
    if (currentEpisode) {
      setSelectedSeasonTab(currentEpisode.seasonNumber);
    } else if (seasonNumbers.length > 0 && !seasonNumbers.includes(selectedSeasonTab)) {
      setSelectedSeasonTab(seasonNumbers[0]);
    }
  }, [currentEpisode, seasonNumbers, selectedSeasonTab]);

  const episodesInSelectedSeason = useMemo(() => {
    return orderedEpisodes.filter((ep) => ep.seasonNumber === selectedSeasonTab);
  }, [orderedEpisodes, selectedSeasonTab]);

  const computedHasPrev =
    hasPrevEpisode ?? (currentEpisodeIndex > 0);
  const computedHasNext =
    hasNextEpisode ??
    (currentEpisodeIndex >= 0 &&
      currentEpisodeIndex < orderedEpisodes.length - 1);

  const selectEpisode = useCallback(
    (episodeId: number) => {
      onSelectEpisode?.(episodeId);
    },
    [onSelectEpisode]
  );

  const goToPrevEpisode = useCallback(() => {
    if (!computedHasPrev) return;
    if (onPrevEpisode) {
      onPrevEpisode();
      return;
    }
    if (currentEpisodeIndex > 0) {
      onSelectEpisode?.(orderedEpisodes[currentEpisodeIndex - 1].id);
    }
  }, [
    computedHasPrev,
    currentEpisodeIndex,
    onPrevEpisode,
    onSelectEpisode,
    orderedEpisodes,
  ]);

  const goToNextEpisode = useCallback(() => {
    if (!computedHasNext) return;
    if (onNextEpisode) {
      onNextEpisode();
      return;
    }
    if (
      currentEpisodeIndex >= 0 &&
      currentEpisodeIndex < orderedEpisodes.length - 1
    ) {
      onSelectEpisode?.(orderedEpisodes[currentEpisodeIndex + 1].id);
    }
  }, [
    computedHasNext,
    currentEpisodeIndex,
    onNextEpisode,
    onSelectEpisode,
    orderedEpisodes,
  ]);

  return {
    orderedEpisodes,
    currentEpisode,
    seasonNumbers,
    selectedSeasonTab,
    setSelectedSeasonTab,
    episodesInSelectedSeason,
    hasPrevEpisode: computedHasPrev,
    hasNextEpisode: computedHasNext,
    selectEpisode,
    goToPrevEpisode,
    goToNextEpisode,
  };
}
