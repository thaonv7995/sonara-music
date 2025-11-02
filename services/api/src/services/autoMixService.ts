/**
 * Auto-Mix Service
 * Intelligently selects compatible tracks and generates mixes automatically
 */

import { pool } from '../db/pool.js';
import type { RowDataPacket } from 'mysql2';
import { listTracks } from './trackService.js';
import type { TrackDetail } from './trackService.js';

export interface AutoMixFilters {
  genres?: string[];
  artistIds?: number[];
  minBPM?: number;
  maxBPM?: number;
  count: number;
}

export interface TrackAnalysis {
  trackId: number;
  track: TrackDetail;
  bpm?: number;
  key?: string;
  energy?: number; // Placeholder for future energy analysis
}

/**
 * Fetch tracks with optional filters
 */
async function fetchCandidateTracks(filters: AutoMixFilters): Promise<TrackDetail[]> {
  // Fetch more tracks than needed to have options for compatibility scoring
  const candidateCount = Math.max(filters.count * 3, 50); // Get 3x the needed amount
  
  const trackFilters = {
    genreId: filters.genres && filters.genres.length > 0 
      ? undefined // Will filter by genre name later if needed
      : undefined,
    artistId: filters.artistIds && filters.artistIds.length > 0 
      ? filters.artistIds[0] // Can only filter by one artist at a time
      : undefined,
    limit: candidateCount,
    page: 1,
    sortBy: 'random' as const
  };
  
  const result = await listTracks(trackFilters);
  
  // Filter by genres if specified (client-side filter since we need genre names)
  let tracks = result.items.filter(t => t.status === 'ready' && t.masterKey);
  
  if (filters.genres && filters.genres.length > 0) {
    tracks = tracks.filter(track => 
      track.genres.some(g => 
        filters.genres!.some(fg => 
          g.name.toLowerCase().includes(fg.toLowerCase()) || 
          fg.toLowerCase().includes(g.name.toLowerCase())
        )
      )
    );
  }
  
  // Filter by multiple artists if specified
  if (filters.artistIds && filters.artistIds.length > 0) {
    tracks = tracks.filter(track =>
      track.artists.some(a => filters.artistIds!.includes(a.id))
    );
  }
  
  return tracks.slice(0, candidateCount);
}

/**
 * Calculate diversity score for track selection
 * Uses genre and artist overlap to determine compatibility
 * Full BPM/key analysis happens in worker during processing
 */
function calculateDiversityScore(
  track: TrackDetail,
  selectedArtistIds: Set<number>,
  selectedGenreIds: Set<number>
): number {
  let score = 0.5; // Base score
  
  const trackArtistIds = new Set(track.artists.map(a => a.id));
  const trackGenreIds = new Set(track.genres.map(g => g.id));
  
  // Prefer different artists (diversity)
  const hasSameArtist = [...trackArtistIds].some(aid => selectedArtistIds.has(aid));
  if (!hasSameArtist) {
    score += 0.3; // Different artist = more diverse
  } else {
    score -= 0.2; // Same artist = less diverse
  }
  
  // Prefer some genre overlap but not identical
  const commonGenres = [...trackGenreIds].filter(gid => selectedGenreIds.has(gid)).length;
  const totalGenres = trackGenreIds.size;
  if (commonGenres > 0 && commonGenres < totalGenres) {
    score += 0.2; // Some overlap = good
  } else if (commonGenres === 0) {
    score -= 0.1; // No overlap = less compatible
  }
  
  return score;
}

/**
 * Auto-generate a mix
 * This creates a mix job that will be processed by worker
 * The worker will analyze tracks and create the mix
 */
export async function autoGenerateMix(
  filters: AutoMixFilters
): Promise<{ mixId: number; trackIds: number[] }> {
  // Step 1: Fetch candidate tracks
  const candidates = await fetchCandidateTracks(filters);
  
  if (candidates.length < filters.count) {
    throw new Error(`Not enough tracks found. Need ${filters.count}, found ${candidates.length}`);
  }
  
  // Step 2: Select diverse tracks (different artists, some genre overlap)
  // Worker will analyze BPM/key during processing and adjust compatibility
  const selected: TrackDetail[] = [];
  const selectedArtistIds = new Set<number>();
  const selectedGenreIds = new Set<number>();
  
  // First, select tracks with some diversity
  for (const track of candidates) {
    if (selected.length >= filters.count) break;
    
    const trackArtistIds = new Set(track.artists.map(a => a.id));
    const trackGenreIds = new Set(track.genres.map(g => g.id));
    
    // Prefer tracks with different artists but some genre overlap
    const hasCommonGenre = [...trackGenreIds].some(gid => selectedGenreIds.has(gid));
    const hasSameArtist = [...trackArtistIds].some(aid => selectedArtistIds.has(aid));
    
    // Accept if: no same artist AND (has common genre OR we don't have enough yet)
    if (!hasSameArtist && (hasCommonGenre || selected.length < filters.count / 2)) {
      selected.push(track);
      trackArtistIds.forEach(id => selectedArtistIds.add(id));
      trackGenreIds.forEach(id => selectedGenreIds.add(id));
    }
  }
  
  // If we don't have enough, fill with remaining candidates
  if (selected.length < filters.count) {
    for (const track of candidates) {
      if (selected.length >= filters.count) break;
      if (selected.some(s => s.id === track.id)) continue;
      selected.push(track);
    }
  }
  
  // Step 3: Create mix record (will be analyzed and processed by worker)
  const trackIds = selected.slice(0, filters.count).map(t => t.id);
  
  // Create mix title
  const artistNames = selected[0]?.artists[0]?.name ?? 'Various';
  const title = filters.count === 2 
    ? `${selected[0]?.title ?? 'Track 1'} × ${selected[1]?.title ?? 'Track 2'}`
    : `${artistNames} & ${filters.count - 1} More - Auto Mix`;
  
  // Create mix (without segments - worker will auto-select best segments)
  const mixType = 'auto';
  const [result] = await pool.query<RowDataPacket[]>(
    'INSERT INTO mixes (title, mix_type, status) VALUES (?, ?, ?)',
    [title, mixType, 'pending']
  );
  
  const mixId = (result as any).insertId;
  
  // Insert mix_tracks (full tracks, worker will select best segments)
  for (let i = 0; i < trackIds.length; i++) {
    await pool.query(
      `INSERT INTO mix_tracks 
       (mix_id, track_id, segment_start, segment_end, mix_position, fade_in, fade_out, volume, order_index)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        mixId,
        trackIds[i],
        0, // Start at beginning - worker will auto-select best segment
        null, // Full track - worker will auto-select best segment
        i * 30, // Estimate position
        2, // Default fade
        2, // Default fade
        1.0, // Full volume
        i
      ]
    );
  }
  
  return { mixId, trackIds };
}

