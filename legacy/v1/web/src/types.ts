export interface TrackPlayback {
  type: 'hls' | 'external';
  url: string;
}

export interface TrackArtist {
  id: number;
  name: string;
  role: string;
}

export interface TrackGenre {
  id: number;
  name: string;
}

export interface TrackAlbum {
  id: number | null;
  title: string | null;
  coverKey: string | null;
}

export interface Track {
  id: number;
  title: string;
  album: TrackAlbum;
  artists: TrackArtist[];
  genres: TrackGenre[];
  releaseYear: number | null;
  durationSec: number | null;
  status: 'pending' | 'ready' | 'blocked';
  sourceType?: string;
  sourceRef?: string | null;
  masterKey?: string | null;
  hlsMasterKey?: string | null;
  playback?: TrackPlayback;
  createdAt?: string;
}

export interface TrackListResponse {
  items: Track[];
  total: number;
  limit: number;
  page: number;
}

export interface IngestionJobItem {
  id: number;
  type: string;
  status: string;
  trackId: number | null;
  trackTitle: string | null;
  trackStatus: string | null;
  errMsg: string | null;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// Mix Types
// ============================================================================

export interface MixTrack {
  mixId: number;
  trackId: number;
  segmentStart: number;
  segmentEnd: number | null;
  mixPosition: number;
  fadeIn: number;
  fadeOut: number;
  volume: number;
  orderIndex: number;
}

export interface Mix {
  id: number;
  title: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  masterKey: string | null;
  hlsMasterKey: string | null;
  durationSec: number | null;
  bpm: number | null;
  keySignature: string | null;
  mixType: 'manual' | 'auto';
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
  tracks?: MixTrack[];
}

export interface MixListResponse {
  items: Mix[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CreateMixInput {
  title?: string;
  trackIds: number[];
  segments?: Array<{
    trackId: number;
    startTime?: number;
    endTime?: number;
    mixPosition?: number;
    fadeIn?: number;
    fadeOut?: number;
    volume?: number;
  }>;
  options?: {
    bpm?: number;
    keySignature?: string;
    crossfadeDuration?: number;
    autoAlign?: boolean;
  };
  mixType?: 'manual' | 'auto';
}

export interface AutoMixInput {
  count: number;
  filters?: {
    genres?: string[];
    artistIds?: number[];
    minBPM?: number;
    maxBPM?: number;
  };
}

// ============================================================================
// Auth Types
// ============================================================================

export interface User {
  id: number;
  email: string;
  username: string;
  displayName: string | null;
  avatarKey: string | null;
  role: 'user' | 'admin';
  isActive: boolean;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginCredentials {
  emailOrUsername: string;
  password: string;
}

export interface RegisterCredentials {
  email: string;
  password: string;
  username: string;
  displayName?: string;
}

export interface AuthState {
  user: User | null;
  tokens: AuthTokens | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}
