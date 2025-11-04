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
  minEnergy?: number; // 0.0-1.0
  maxEnergy?: number; // 0.0-1.0
  energyFlow?: 'consistent' | 'progressive' | 'dynamic'; // Energy pattern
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
 * Camelot Wheel for harmonic mixing
 * Maps musical keys to Camelot codes (1A-12A for minor, 1B-12B for major)
 */
const CAMELOT_WHEEL: Record<string, string> = {
  'C minor': '5A', 'G minor': '6A', 'D minor': '7A', 'A minor': '8A',
  'E minor': '9A', 'B minor': '10A', 'F# minor': '11A', 'C# minor': '12A',
  'G# minor': '1A', 'D# minor': '2A', 'A# minor': '3A', 'F minor': '4A',
  'C major': '8B', 'G major': '9B', 'D major': '10B', 'A major': '11B',
  'E major': '12B', 'B major': '1B', 'F# major': '2B', 'C# major': '3B',
  'G# major': '4B', 'D# major': '5B', 'A# major': '6B', 'F major': '7B'
};

/**
 * Relative keys mapping (major <-> minor that share same notes)
 */
const RELATIVE_KEYS: Record<string, string> = {
  'C major': 'A minor', 'A minor': 'C major',
  'G major': 'E minor', 'E minor': 'G major',
  'D major': 'B minor', 'B minor': 'D major',
  'A major': 'F# minor', 'F# minor': 'A major',
  'E major': 'C# minor', 'C# minor': 'E major',
  'B major': 'G# minor', 'G# minor': 'B major',
  'F# major': 'D# minor', 'D# minor': 'F# major',
  'C# major': 'A# minor', 'A# minor': 'C# major',
  'G# major': 'F minor', 'F minor': 'G# major',
  'D# major': 'C minor', 'C minor': 'D# major',
  'A# major': 'F minor',
  'F major': 'D minor', 'D minor': 'F major'
};

/**
 * Calculate key compatibility score using Camelot Wheel
 */
function calculateKeyCompatibility(key1?: string, key2?: string): number {
  if (!key1 || !key2) return 0.5; // Unknown keys, neutral score

  // Exact match
  if (key1 === key2) return 1.0;

  // Relative keys (C major and A minor) - very compatible
  if (RELATIVE_KEYS[key1] === key2) return 0.95;

  const camelot1 = CAMELOT_WHEEL[key1];
  const camelot2 = CAMELOT_WHEEL[key2];

  if (!camelot1 || !camelot2) return 0.5; // Unknown keys in Camelot mapping

  // Extract number and letter from Camelot code
  const num1 = parseInt(camelot1);
  const letter1 = camelot1.slice(-1);
  const num2 = parseInt(camelot2);
  const letter2 = camelot2.slice(-1);

  // Same letter (major/minor), adjacent numbers (±1 step) - good compatibility
  if (letter1 === letter2) {
    const numDiff = Math.abs(num1 - num2);
    const wrappedDiff = Math.min(numDiff, 12 - numDiff); // Handle wrap-around

    if (wrappedDiff === 1) return 0.85; // Adjacent keys, good compatibility
    if (wrappedDiff === 2) return 0.6;  // 2 steps away, moderate
    return 0.3; // Far apart, poor compatibility
  }

  // Same number, different letter (already handled by relative keys above)
  if (num1 === num2) return 0.95;

  // Different number and letter - poor compatibility
  return 0.2;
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
 * Calculate BPM compatibility score
 */
function calculateBPMCompatibility(bpm1?: number, bpm2?: number): number {
  if (!bpm1 || !bpm2) return 0.5; // Unknown, neutral score

  const diff = Math.abs(bpm1 - bpm2);

  // Perfect match or very close
  if (diff <= 3) return 1.0;

  // Within stretchable range (±15%)
  if (diff <= 20) return 0.8 - (diff / 20) * 0.3;

  // Large difference - poor compatibility
  return 0.3;
}

/**
 * Calculate energy compatibility score
 */
function calculateEnergyCompatibility(
  energy1?: number,
  energy2?: number,
  energyFlow: 'consistent' | 'progressive' | 'dynamic' = 'consistent'
): number {
  if (!energy1 || !energy2) return 0.5; // Unknown, neutral score

  const diff = Math.abs(energy1 - energy2);

  switch (energyFlow) {
    case 'consistent':
      // Prefer similar energy levels (±0.15)
      if (diff <= 0.1) return 1.0;
      if (diff <= 0.2) return 0.8;
      if (diff <= 0.3) return 0.5;
      return 0.3;

    case 'progressive':
      // Prefer gradually increasing energy
      // This will be handled in track selection order
      // For compatibility, just check they're not too different
      if (diff <= 0.3) return 0.8;
      return 0.4;

    case 'dynamic':
      // Prefer contrasting energy for variety
      if (diff >= 0.3) return 1.0; // High contrast = good
      if (diff >= 0.2) return 0.8;
      if (diff >= 0.1) return 0.6;
      return 0.4; // Too similar = less variety

    default:
      return 0.5;
  }
}

/**
 * Calculate musical compatibility score between tracks
 */
function calculateMixCompatibility(
  track: TrackDetail,
  selectedTracks: TrackDetail[],
  energyFlow: 'consistent' | 'progressive' | 'dynamic' = 'consistent'
): number {
  if (selectedTracks.length === 0) return 1.0;

  let totalScore = 0;
  const scores: number[] = [];

  for (const selected of selectedTracks) {
    let trackScore = 0; // Start from 0, add weighted components

    // BPM compatibility (if available) - 30% weight
    const trackBPM = track.bpm ?? undefined;
    const selectedBPM = selected.bpm ?? undefined;
    const bpmScore = calculateBPMCompatibility(trackBPM, selectedBPM);
    trackScore += bpmScore * 0.30;

    // Key compatibility (if available) - 25% weight
    const trackKey = track.keySignature ?? undefined;
    const selectedKey = selected.keySignature ?? undefined;
    const keyScore = calculateKeyCompatibility(trackKey, selectedKey);
    trackScore += keyScore * 0.25;

    // Energy compatibility (if available) - 20% weight
    const trackEnergy = track.energy ?? undefined;
    const selectedEnergy = selected.energy ?? undefined;
    const energyScore = calculateEnergyCompatibility(trackEnergy, selectedEnergy, energyFlow);
    trackScore += energyScore * 0.20;

    // Genre overlap (musical similarity) - 10% weight
    const trackGenreIds = new Set(track.genres.map(g => g.id));
    const selectedGenreIds = new Set(selected.genres.map(g => g.id));
    const commonGenres = [...trackGenreIds].filter(gid => selectedGenreIds.has(gid)).length;
    const genreScore = commonGenres > 0 ? 0.8 : 0.2;
    trackScore += genreScore * 0.10;

    // Artist diversity (prefer different artists) - 15% weight
    const trackArtistIds = new Set(track.artists.map(a => a.id));
    const selectedArtistIds = new Set(selected.artists.map(a => a.id));
    const hasSameArtist = [...trackArtistIds].some(aid => selectedArtistIds.has(aid));
    const diversityScore = hasSameArtist ? 0.3 : 0.9;
    trackScore += diversityScore * 0.15;

    scores.push(trackScore);
  }

  // Average compatibility with all selected tracks
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

/**
 * Auto-generate a mix with intelligent track selection
 * Pre-filters by BPM and musical compatibility
 */
export async function autoGenerateMix(
  filters: AutoMixFilters
): Promise<{ mixId: number; trackIds: number[] }> {
  // Step 1: Fetch candidate tracks
  let candidates = await fetchCandidateTracks(filters);

  if (candidates.length < filters.count) {
    throw new Error(`Not enough tracks found. Need ${filters.count}, found ${candidates.length}`);
  }

  // Step 2: Pre-filter by BPM if specified
  if (filters.minBPM || filters.maxBPM) {
    candidates = candidates.filter(track => {
      if (!track.bpm) return true; // Keep tracks without BPM data
      if (filters.minBPM && track.bpm < filters.minBPM) return false;
      if (filters.maxBPM && track.bpm > filters.maxBPM) return false;
      return true;
    });
  }

  // Step 2b: Pre-filter by energy if specified
  if (filters.minEnergy !== undefined || filters.maxEnergy !== undefined) {
    candidates = candidates.filter(track => {
      if (!track.energy) return true; // Keep tracks without energy data
      if (filters.minEnergy !== undefined && track.energy < filters.minEnergy) return false;
      if (filters.maxEnergy !== undefined && track.energy > filters.maxEnergy) return false;
      return true;
    });
  }

  // Step 3: Smart selection using compatibility scoring
  const selected: TrackDetail[] = [];
  const energyFlow = filters.energyFlow || 'consistent';

  // Start with a random track that has analysis data (if available)
  const tracksWithAnalysis = candidates.filter(t => t.bpm && t.keySignature);
  if (tracksWithAnalysis.length > 0) {
    // For progressive energy, start with lowest energy track
    if (energyFlow === 'progressive') {
      const sortedByEnergy = [...tracksWithAnalysis].sort((a, b) => (a.energy || 0.5) - (b.energy || 0.5));
      selected.push(sortedByEnergy[0]);
    } else {
      const firstTrack = tracksWithAnalysis[Math.floor(Math.random() * tracksWithAnalysis.length)];
      selected.push(firstTrack);
    }
  } else if (candidates.length > 0) {
    selected.push(candidates[0]);
  }

  // Select remaining tracks based on compatibility
  while (selected.length < filters.count && candidates.length > 0) {
    // Score all remaining candidates
    const scored = candidates
      .filter(track => !selected.some(s => s.id === track.id))
      .map(track => ({
        track,
        score: calculateMixCompatibility(track, selected, energyFlow)
      }))
      .sort((a, b) => b.score - a.score); // Sort by score descending

    if (scored.length === 0) break;

    // Select from top candidates with some randomization
    // Take top 30% and randomly select from them to add variety
    const topCandidates = scored.slice(0, Math.max(1, Math.ceil(scored.length * 0.3)));
    const nextTrack = topCandidates[Math.floor(Math.random() * topCandidates.length)].track;

    selected.push(nextTrack);
  }

  if (selected.length < filters.count) {
    throw new Error(`Could not find enough compatible tracks. Found ${selected.length}, need ${filters.count}`);
  }

  // Step 3b: Apply progressive energy ordering if requested
  if (energyFlow === 'progressive' && selected.length > 1) {
    // Sort by energy ascending (low → high)
    selected.sort((a, b) => (a.energy || 0.5) - (b.energy || 0.5));
  }

  // Step 4: Create mix record (will be analyzed and processed by worker)
  const trackIds = selected.slice(0, filters.count).map(t => t.id);

  // Create mix title with BPM info if available
  const artistNames = selected[0]?.artists[0]?.name ?? 'Various';
  const avgBPM = selected
    .filter(t => t.bpm)
    .reduce((sum, t) => sum + (t.bpm || 0), 0) / selected.filter(t => t.bpm).length;

  const bpmInfo = avgBPM ? ` [${Math.round(avgBPM)} BPM]` : '';

  const title = filters.count === 2
    ? `${selected[0]?.title ?? 'Track 1'} × ${selected[1]?.title ?? 'Track 2'}${bpmInfo}`
    : `${artistNames} & ${filters.count - 1} More - Auto Mix${bpmInfo}`;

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
        3, // Slightly longer fade for auto-mix
        3, // Slightly longer fade for auto-mix
        1.0, // Full volume
        i
      ]
    );
  }

  return { mixId, trackIds };
}

