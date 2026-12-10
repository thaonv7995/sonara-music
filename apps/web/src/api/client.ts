export interface WebTrackItem {
  id: number;
  title: string;
  artists: Array<{ id: number; name: string; role: string }>;
  durationMs: number | null;
  status: string;
  artworkUrl?: string | null;
  isFavorite: boolean;
  hasSyncedLyrics: boolean;
  audioFeatures: {
    bpm: number | null;
    camelotKey: string | null;
    loudnessLufs: number | null;
    energy: number | null;
    hasStems: boolean;
  } | null;
}

export interface StreamDescriptor {
  trackId: number;
  hlsMasterUrl: string;
  losslessDirectUrl: string | null;
  loudnessLufs: number | null;
  isGaplessAlbum: boolean;
}

interface TrackPage {
  items: WebTrackItem[];
  page: number;
  limit: number;
  total: number;
}

export interface TrackCatalogOptions {
  artistId?: number;
  albumId?: number;
  genre?: string;
  sort?: 'newest' | 'title';
  scope?: 'favorites' | 'processing';
}

export interface TrackFacets {
  artists: Array<{ id: number; name: string }>;
  albums: Array<{ id: number; name: string }>;
  genres: string[];
}

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
const TOKEN_STORAGE_KEY = 'pm2.auth.tokens';

/**
 * Ensures relative or proxy-origin `/media/*` stream URLs always match the browser's
 * current HTTPS origin when served behind an HTTPS reverse proxy (Nginx / Cloudflare),
 * preventing `blocked:mixed-content` even if an external proxy omits `X-Forwarded-Proto`.
 */
export function resolveSameOriginMediaUrl(rawUrl: string): string {
  if (API_BASE || typeof window === 'undefined') return rawUrl;
  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.pathname.startsWith('/media/')) {
      return `${window.location.origin}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // Keep original URL if unparseable
  }
  return rawUrl;
}

export function loadSavedTokens(): { accessToken: string; refreshToken: string } | null {
  const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { accessToken: string; refreshToken: string };
  } catch {
    return null;
  }
}

export function saveTokens(tokens: { accessToken: string; refreshToken: string } | null): void {
  if (!tokens) localStorage.removeItem(TOKEN_STORAGE_KEY);
  else localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
}

/**
 * Computes SHA-256 hex in the browser using native WebCrypto SubtleCrypto
 * for 0.2s server-side file deduplication before S3 upload.
 */
export async function computeFileSha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

let inFlightRefresh: Promise<boolean> | null = null;

async function refreshTokensSingleFlight(): Promise<boolean> {
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    const tokens = loadSavedTokens();
    if (!tokens?.refreshToken) return false;
    try {
      const refreshRes = await fetch(`${API_BASE}/api/v2/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });
      if (refreshRes.ok) {
        const session = (await refreshRes.json()) as {
          accessToken: string;
          refreshToken: string;
        };
        saveTokens({ accessToken: session.accessToken, refreshToken: session.refreshToken });
        return true;
      }
      if (refreshRes.status === 401) {
        saveTokens(null);
      }
      return false;
    } catch {
      return false;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  retryOn401 = true,
): Promise<T> {
  const tokens = loadSavedTokens();
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (tokens?.accessToken) {
    headers.set('Authorization', `Bearer ${tokens.accessToken}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (res.status === 401 && retryOn401 && tokens?.refreshToken) {
    const refreshed = await refreshTokensSingleFlight();
    if (refreshed) {
      return apiFetch<T>(path, init, false);
    }
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error((errBody as { message?: string }).message ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export function fetchTrackPage(
  query: string,
  page: number,
  limit: number,
  signal: AbortSignal,
  options?: TrackCatalogOptions,
) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (query) params.set('query', query);
  if (options?.artistId !== undefined) params.set('artistId', String(options.artistId));
  if (options?.albumId !== undefined) params.set('albumId', String(options.albumId));
  if (options?.genre) params.set('genre', options.genre);
  if (options?.sort === 'title') params.set('sort', options.sort);
  if (options?.scope) params.set('scope', options.scope);
  return apiFetch<TrackPage>(`/api/v2/tracks?${params}`, { signal });
}

export async function uploadTrackDirectToS3(
  file: File,
): Promise<{ trackId: number; deduplicated: boolean }> {
  const contentHashSha256 = await computeFileSha256Hex(file);
  const presign = await apiFetch<{
    deduplicated: boolean;
    trackId: number;
    uploadUrl: string | null;
    objectKey: string | null;
  }>('/api/v2/ingest/presign', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type || 'audio/flac',
      fileSizeBytes: file.size,
      contentHashSha256,
    }),
  });

  if (presign.deduplicated || !presign.uploadUrl || !presign.objectKey) {
    return { trackId: presign.trackId, deduplicated: true };
  }

  const putRes = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'audio/flac' },
    body: file,
  });
  if (!putRes.ok) {
    throw new Error(`Direct S3 upload failed (${putRes.status})`);
  }

  await apiFetch('/api/v2/ingest/complete', {
    method: 'POST',
    body: JSON.stringify({ trackId: presign.trackId, objectKey: presign.objectKey }),
  });
  return { trackId: presign.trackId, deduplicated: false };
}

export function connectRealtimeEvents(
  onEvent: (type: string, payload: Record<string, unknown>) => void,
): () => void {
  const tokens = loadSavedTokens();
  if (!tokens?.accessToken) return () => {};
  const url = `${API_BASE}/api/v2/events?access_token=${encodeURIComponent(tokens.accessToken)}`;
  const es = new EventSource(url);

  const eventTypes = [
    'track.queued',
    'track.ready',
    'track.enriched',
    'mix.progress',
    'mix.ready',
    'player.handoff',
    'ai.review_ready',
    'ai.digest_ready',
    'ai.discovery_ready',
  ];
  for (const type of eventTypes) {
    es.addEventListener(type, (evt) => {
      try {
        const envelope = JSON.parse((evt as MessageEvent).data) as {
          payload: Record<string, unknown>;
        };
        onEvent(type, envelope.payload);
      } catch {
        // Ignore malformed SSE message
      }
    });
  }
  return () => es.close();
}
