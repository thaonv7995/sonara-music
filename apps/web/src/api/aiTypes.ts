import type { WebTrackItem } from './client.js';

export type AiProviderId = 'cli-agy' | 'cli-claude' | 'cli-codex' | 'api-google' | 'api-compatible';

export type AiTimeSlot = 'morning' | 'work' | 'evening' | 'late_night';
export type AiDiscoverySeedType = 'artist' | 'composer' | 'mood' | 'daily_taste';

export interface AiProviderStatus {
  id: AiProviderId;
  displayName: string;
  kind: 'cli' | 'api';
  description: string;
  installed: boolean;
  version: string | null;
  authStatus: 'LOGGED_IN' | 'LOGGED_OUT' | 'INELIGIBLE' | 'UNKNOWN';
  authEmail: string | null;
  supportsInUiLogin: boolean;
  models: string[];
  defaultModel: string;
  quotaStatus: string | null;
  detail: string | null;
}

export interface AiLoginState {
  providerId: AiProviderId;
  state: 'idle' | 'waiting' | 'url' | 'code' | 'device' | 'done' | 'expired' | 'error';
  authUrl: string | null;
  deviceCode: string | null;
  promptHint: string | null;
  needsCodeInput: boolean;
  expiresAt: string | null;
  error: string | null;
}

export interface AiTasteProfile {
  topGenres: string[];
  topMoods: string[];
  topArtists: string[];
  preferredBpmRange?: [number, number] | null;
  listeningPeakSlot?: AiTimeSlot | null;
  summary?: string | null;
  updatedAt?: string | null;
}

export interface AiSettings {
  defaultProvider: AiProviderId;
  defaultModel: string;
  fallbackProviders: AiProviderId[];
  apiGoogle: {
    hasApiKey: boolean;
    maskedApiKey: string | null;
    baseUrl: string | null;
    model: string | null;
  };
  apiCompatible: {
    hasApiKey: boolean;
    maskedApiKey: string | null;
    baseUrl: string | null;
    model: string | null;
  };
  autoReviewOnIngest: boolean;
  autoCleanTitle: boolean;
  autoAssignPlaylists: boolean;
  dailyCronHour: number;
  timezone: string;
  tasteProfile: AiTasteProfile;
  updatedAt: string;
}

export interface AiCompletenessStats {
  completenessScore: number;
  totalTracks: number;
  metadataCoverage: number;
  artworkCoverage: number;
  lyricsCoverage: number;
  reviewCoverage: number;
}

export interface AiPlaylistSummary {
  id: number;
  ownerId: number;
  visibility: 'private' | 'shared' | 'public_link';
  title: string;
  description: string | null;
  trackCount: number;
  isAiManaged?: boolean;
  aiSlug?: string | null;
  updatedAt: string;
}

export interface AiHomeShelf {
  id: string;
  title: string;
  subtitle: string;
  slot?: AiTimeSlot | null;
  tracks: WebTrackItem[];
}

export interface AiHomeResponse {
  currentSlot: AiTimeSlot;
  slotLabel: string;
  aiActive: boolean;
  spotlight: {
    track: WebTrackItem;
    headline: string;
    reason: string;
    slot: AiTimeSlot;
    priorityScore: number;
    moods: string[];
  } | null;
  shelves: AiHomeShelf[];
  dailyMixes: AiPlaylistSummary[];
  digestSummary: string | null;
  digestHeadline: string | null;
  pendingActionCount: number;
  pendingDiscoveryCount: number;
  completeness: AiCompletenessStats;
  pinnedTrackIds: number[];
}

export interface AiTrackReview {
  trackId: number;
  trackTitle?: string;
  providerUsed: string;
  modelUsed: string;
  tasteMatchScore: number;
  qualityScore: number;
  priorityScore: number;
  timeSlots: AiTimeSlot[];
  homepagePin: boolean;
  cooldownUntil: string | null;
  moods: string[];
  contexts: string[];
  genres: string[];
  suggestedTitle: string | null;
  suggestedArtist: string | null;
  summary: string;
  possibleDuplicateTrackId: number | null;
  reviewedAt: string;
}

export interface AiActionItem {
  id: number;
  trackId: number | null;
  actionType:
    | 'rename_track'
    | 'enrich_metadata'
    | 'add_to_playlist'
    | 'remove_duplicate'
    | 'archive_low_engagement'
    | 'fetch_missing_track';
  payload: Record<string, unknown>;
  reason: string;
  status: 'pending' | 'applied' | 'dismissed';
  createdAt: string;
  resolvedAt: string | null;
}

export interface AiDailyDigest {
  id: number;
  digestDate: string;
  providerUsed: string;
  headline: string;
  summary: string;
  stats: Record<string, unknown>;
  generatedPlaylistIds: number[];
  createdAt: string;
}

export interface AiOverviewResponse {
  latestDigest: AiDailyDigest | null;
  dailyMixes: AiPlaylistSummary[];
  pendingActions: AiActionItem[];
  recentReviews: AiTrackReview[];
  tasteProfile: AiTasteProfile;
  completeness: AiCompletenessStats;
  activeProvider: string;
}

export interface AiDiscoverySeed {
  id?: number;
  seedType: AiDiscoverySeedType;
  value: string;
  label: string;
  subtitle?: string | null;
  trackCount: number;
  isCustom?: boolean;
}

export interface AiDiscoverySeedsResponse {
  items: AiDiscoverySeed[];
  artists: AiDiscoverySeed[];
  moods: AiDiscoverySeed[];
  suggestedTopics: AiDiscoverySeed[];
}

export interface AiDiscoveryCandidate {
  platform: 'youtube' | 'soundcloud' | 'external';
  title: string;
  channel: string;
  url: string;
  durationSec: number | null;
  thumbnailUrl: string | null;
  viewCount?: number | null;
  score: number;
}

export interface AiDiscoveryItem {
  id: number;
  seedType: AiDiscoverySeedType;
  seedValue: string;
  title: string;
  artistName: string;
  albumName: string | null;
  releaseYear: number | null;
  tasteMatchScore: number;
  reason: string;
  candidates: AiDiscoveryCandidate[];
  selectedCandidateIdx: number;
  status: 'pending' | 'approved' | 'ingesting' | 'ingested' | 'dismissed';
  ingestedTrackId: number | null;
  createdAt: string;
  resolvedAt: string | null;
}
