import { Track } from '../types';

export interface TrackWithTimestamp extends Track {
  lastPlayedAt?: number; // timestamp in milliseconds
}

export interface ScoringContext {
  currentTrack: Track | null;
  recentHistory: TrackWithTimestamp[]; // Last 12-24 tracks with timestamps
  playCounts: Record<number, number>;
  favorites: Set<number>;
}

/**
 * Calculate freshness score based on time since last play
 * Higher score = more fresh (longer since last played)
 * Range: 0-30
 */
export function calculateFreshnessScore(
  track: TrackWithTimestamp,
  now: number = Date.now()
): number {
  if (!track.lastPlayedAt) {
    // Never played = maximum freshness
    return 30;
  }

  const hoursSincePlay = (now - track.lastPlayedAt) / (1000 * 60 * 60);
  
  // Exponential decay: fresh tracks (24-48h) get higher scores
  if (hoursSincePlay >= 48) {
    return 30; // Maximum freshness
  } else if (hoursSincePlay >= 24) {
    return 25; // Very fresh
  } else if (hoursSincePlay >= 12) {
    return 20; // Fresh
  } else if (hoursSincePlay >= 6) {
    return 15; // Moderately fresh
  } else if (hoursSincePlay >= 2) {
    return 10; // Recently played but acceptable
  } else if (hoursSincePlay >= 1) {
    return 5; // Very recently played
  }
  
  return 0; // Just played (< 1 hour)
}

/**
 * Calculate diversity bonus based on artist/genre difference from current track
 * Range: 0-20
 */
export function calculateDiversityScore(
  track: Track,
  context: ScoringContext
): number {
  if (!context.currentTrack) {
    // No current track = neutral diversity
    return 10;
  }

  let diversityScore = 10; // Base neutral score

  // Check artist diversity
  const currentArtistIds = new Set(
    context.currentTrack.artists?.map(a => a.id) || []
  );
  const trackArtistIds = new Set(track.artists?.map(a => a.id) || []);
  
  const hasDifferentArtist = !Array.from(trackArtistIds).some(id => 
    currentArtistIds.has(id)
  );
  
  if (hasDifferentArtist) {
    diversityScore += 10; // Different artist = full bonus
  } else {
    diversityScore -= 5; // Same artist = penalty
  }

  // Check genre diversity
  const currentGenreIds = new Set(
    context.currentTrack.genres?.map(g => g.id) || []
  );
  const trackGenreIds = new Set(track.genres?.map(g => g.id) || []);
  
  const hasDifferentGenre = !Array.from(trackGenreIds).some(id => 
    currentGenreIds.has(id)
  );
  
  if (hasDifferentGenre) {
    diversityScore += 5; // Different genre = bonus
  } else if (currentGenreIds.size > 0 && trackGenreIds.size > 0) {
    diversityScore -= 5; // Same genre = penalty
  }

  // Clamp to 0-20 range
  return Math.max(0, Math.min(20, diversityScore));
}

/**
 * Calculate penalty based on play count
 * More plays = lower score
 * Range: -20 to 0
 */
export function calculatePlayCountPenalty(
  track: Track,
  playCounts: Record<number, number>
): number {
  const count = playCounts[track.id] ?? 0;
  
  if (count === 0) {
    return 0; // Never played = no penalty
  } else if (count === 1) {
    return -2; // Played once = minimal penalty
  } else if (count <= 3) {
    return -5; // Low play count
  } else if (count <= 10) {
    return -10; // Moderate play count
  } else if (count <= 25) {
    return -15; // High play count
  }
  
  return -20; // Very high play count = maximum penalty
}

/**
 * Calculate recent history penalty
 * Tracks played in last 12 tracks get penalty
 * Range: -30 to 0
 */
export function calculateRecentPenalty(
  track: Track,
  recentHistory: TrackWithTimestamp[]
): number {
  const recentCount = recentHistory.filter(h => h.id === track.id).length;
  
  if (recentCount === 0) {
    return 0; // Not in recent history
  } else if (recentCount === 1) {
    // In recent history once - penalty based on position
    const positions = recentHistory
      .map((h, idx) => h.id === track.id ? idx : -1)
      .filter(idx => idx >= 0);
    
    if (positions.length > 0) {
      const position = positions[0];
      const total = recentHistory.length;
      // More recent = higher penalty
      const penalty = -30 + Math.floor((position / total) * 20);
      return Math.max(-30, Math.min(-10, penalty));
    }
    return -15; // Default penalty
  }
  
  // Appeared multiple times in recent history = maximum penalty
  return -30;
}

/**
 * Calculate favorite boost
 * Range: 0-10
 */
export function calculateFavoriteBoost(
  track: Track,
  favorites: Set<number>
): number {
  return favorites.has(track.id) ? 10 : 0;
}

/**
 * Calculate final track score based on all factors
 * Range: 0-100 (theoretical, but can go negative with penalties)
 */
export function calculateTrackScore(
  track: TrackWithTimestamp,
  context: ScoringContext,
  now: number = Date.now()
): number {
  const baseScore = 50; // Neutral base score
  
  const freshnessBonus = calculateFreshnessScore(track, now);
  const diversityBonus = calculateDiversityScore(track, context);
  const playCountPenalty = calculatePlayCountPenalty(track, context.playCounts);
  const recentPenalty = calculateRecentPenalty(track, context.recentHistory);
  const favoriteBoost = calculateFavoriteBoost(track, context.favorites);
  
  const finalScore = baseScore + 
    freshnessBonus + 
    diversityBonus + 
    playCountPenalty + 
    recentPenalty + 
    favoriteBoost;
  
  // Clamp to reasonable range (0-150, but typically 0-100)
  return Math.max(0, Math.min(150, finalScore));
}

/**
 * Score and sort tracks by their calculated scores
 */
export function scoreAndSortTracks(
  tracks: TrackWithTimestamp[],
  context: ScoringContext,
  now: number = Date.now()
): Array<{ track: TrackWithTimestamp; score: number }> {
  const scored = tracks.map(track => ({
    track,
    score: calculateTrackScore(track, context, now)
  }));
  
  // Sort by score descending (highest score first)
  scored.sort((a, b) => b.score - a.score);
  
  return scored;
}

