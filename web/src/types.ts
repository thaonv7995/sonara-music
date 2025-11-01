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
