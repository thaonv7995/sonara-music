import type { AuthTokens, LoginCredentials, RegisterCredentials, User } from '../types';
import { getAccessToken, getRefreshToken, saveTokens, clearTokens } from './tokenStorage';

const API_BASE = (import.meta.env.VITE_API_BASE ?? '/api/v1').replace(/\/$/, '');

/**
 * API Error class
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data?: any
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Build API URL
 */
export const apiUrl = (path: string, params?: URLSearchParams): string => {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const query = params ? `?${params.toString()}` : '';
  return `${API_BASE}${normalizedPath}${query}`;
};

/**
 * Make authenticated API request
 */
export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = apiUrl(path);
  const accessToken = getAccessToken();

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> || {}),
  };

  // Only set Content-Type if not FormData (browser will set it with boundary)
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  // Add auth header if token exists
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  try {
    const response = await fetch(url, {
      ...options,
      headers,
    });

    // Handle 401 - Token expired or invalid
    if (response.status === 401 && accessToken) {
      // Try to refresh token
      const refreshed = await refreshAccessToken();

      if (refreshed) {
        // Retry the original request with new token
        headers['Authorization'] = `Bearer ${getAccessToken()}`;
        const retryResponse = await fetch(url, {
          ...options,
          headers,
        });

        if (!retryResponse.ok) {
          throw new ApiError(
            'Request failed after token refresh',
            retryResponse.status,
            await retryResponse.json().catch(() => null)
          );
        }

        const data = await retryResponse.json();
        return data.data ?? data;
      } else {
        // Refresh failed, clear tokens and throw
        clearTokens();
        throw new ApiError('Authentication expired', 401);
      }
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      throw new ApiError(
        errorData?.message || errorData?.error || 'Request failed',
        response.status,
        errorData
      );
    }

    const data = await response.json();
    // Handle API response format: { success: true, data: {...} }
    return data.data ?? data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(
      error instanceof Error ? error.message : 'Network error',
      0
    );
  }
}

// ============================================================================
// Auth API Methods
// ============================================================================

/**
 * Register new user
 */
export async function register(credentials: RegisterCredentials): Promise<{ user: User }> {
  return apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(credentials),
  });
}

/**
 * Login user
 */
export async function login(credentials: LoginCredentials): Promise<{
  user: User;
  accessToken: string;
  refreshToken: string;
}> {
  const response = await apiRequest<{
    user: User;
    accessToken: string;
    refreshToken: string;
  }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  });

  // Save tokens
  saveTokens({
    accessToken: response.accessToken,
    refreshToken: response.refreshToken,
  });

  return response;
}

/**
 * Logout user
 */
export async function logout(): Promise<void> {
  const refreshToken = getRefreshToken();

  if (refreshToken) {
    try {
      await apiRequest('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      });
    } catch (error) {
      // Ignore logout errors, still clear local tokens
      console.error('Logout error:', error);
    }
  }

  clearTokens();
}

/**
 * Refresh access token
 */
export async function refreshAccessToken(): Promise<boolean> {
  const refreshToken = getRefreshToken();

  if (!refreshToken) {
    return false;
  }

  try {
    const response = await fetch(apiUrl('/auth/refresh'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken }),
    });

    if (!response.ok) {
      return false;
    }

    const data = await response.json();
    const tokens: AuthTokens = data.data ?? data;

    saveTokens(tokens);
    return true;
  } catch (error) {
    console.error('Token refresh failed:', error);
    return false;
  }
}

/**
 * Get current user profile
 */
export async function getCurrentUser(): Promise<User> {
  const response = await apiRequest<{ user: User }>('/auth/me');
  return response.user;
}

/**
 * Update user profile
 */
export async function updateProfile(data: {
  displayName?: string;
  email?: string;
}): Promise<User> {
  const response = await apiRequest<{ user: User }>('/auth/me', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
  return response.user;
}

/**
 * Change password
 */
export async function changePassword(data: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await apiRequest('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// ============================================================================
// Favorites API Methods
// ============================================================================

/**
 * Get all favorite tracks
 */
export async function getFavorites(limit = 100, offset = 0): Promise<{ tracks: any[]; total: number }> {
  return apiRequest(`/analytics/favorites?limit=${limit}&offset=${offset}`);
}

/**
 * Add track to favorites
 */
export async function addFavorite(trackId: number): Promise<void> {
  await apiRequest(`/analytics/favorites/${trackId}`, {
    method: 'POST',
  });
}

/**
 * Remove track from favorites
 */
export async function removeFavorite(trackId: number): Promise<void> {
  await apiRequest(`/analytics/favorites/${trackId}`, {
    method: 'DELETE',
  });
}

// ============================================================================
// Playlist API Methods
// ============================================================================

export interface Playlist {
  id: number;
  title: string;
  description?: string;
  coverKey?: string;
  isPublic: boolean;
  trackCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePlaylistInput {
  title: string;
  description?: string;
  isPublic?: boolean;
}

export interface UpdatePlaylistInput {
  title?: string;
  description?: string;
  coverKey?: string;
  isPublic?: boolean;
}

/**
 * Get all playlists
 */
export async function getPlaylists(params?: {
  isPublic?: boolean;
  page?: number;
  limit?: number;
}): Promise<{ items: Playlist[]; total: number; page: number; totalPages: number }> {
  const query = new URLSearchParams();
  if (params?.isPublic !== undefined) query.append('isPublic', String(params.isPublic));
  if (params?.page) query.append('page', String(params.page));
  if (params?.limit) query.append('limit', String(params.limit));

  return apiRequest(`/playlists?${query.toString()}`);
}

/**
 * Get playlist by ID
 */
export async function getPlaylistById(id: number): Promise<Playlist> {
  return apiRequest(`/playlists/${id}`);
}

/**
 * Create new playlist
 */
export async function createPlaylist(data: CreatePlaylistInput): Promise<Playlist> {
  return apiRequest('/playlists', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

/**
 * Update playlist
 */
export async function updatePlaylist(id: number, data: UpdatePlaylistInput): Promise<Playlist> {
  return apiRequest(`/playlists/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

/**
 * Delete playlist
 */
export async function deletePlaylist(id: number): Promise<void> {
  await apiRequest(`/playlists/${id}`, {
    method: 'DELETE',
  });
}

/**
 * Get tracks in playlist
 */
export async function getPlaylistTracks(id: number): Promise<{ playlist: Playlist; tracks: any[] }> {
  return apiRequest(`/playlists/${id}/tracks`);
}

/**
 * Add track to playlist
 */
export async function addTrackToPlaylist(playlistId: number, trackId: number): Promise<void> {
  await apiRequest(`/playlists/${playlistId}/tracks`, {
    method: 'POST',
    body: JSON.stringify({ trackId }),
  });
}

/**
 * Remove track from playlist
 */
export async function removeTrackFromPlaylist(playlistId: number, trackId: number): Promise<void> {
  await apiRequest(`/playlists/${playlistId}/tracks/${trackId}`, {
    method: 'DELETE',
  });
}

/**
 * Reorder tracks in playlist
 */
export async function reorderPlaylistTracks(playlistId: number, trackIds: number[]): Promise<void> {
  await apiRequest(`/playlists/${playlistId}/tracks/reorder`, {
    method: 'PUT',
    body: JSON.stringify({ trackIds }),
  });
}

// ============================================================================
// Analytics API Methods
// ============================================================================

export interface PlayEvent {
  trackId: number;
  durationPlayed?: number;
  completed?: boolean;
  source?: 'web' | 'mobile' | 'api';
}

export interface TrackStats {
  trackId: number;
  playCount: number;
  lastPlayedAt: string | null;
  firstPlayedAt: string | null;
  totalPlayDuration: number;
  completionRate: number;
  isFavorite: boolean;
}

export interface ListeningStats {
  totalPlays: number;
  totalListeningTime: number;
  uniqueTracks: number;
  averageSessionDuration: number;
  topGenres: Array<{ genre: string; count: number }>;
}

/**
 * Record a play event
 */
export async function recordPlay(event: PlayEvent): Promise<void> {
  try {
    await apiRequest('/analytics/play', {
      method: 'POST',
      body: JSON.stringify(event),
    });
  } catch (error) {
    // Silent fail - don't disrupt user experience
    console.warn('Failed to record play event:', error);
  }
}

/**
 * Get track statistics
 */
export async function getTrackStats(trackId: number): Promise<TrackStats> {
  return apiRequest(`/analytics/tracks/${trackId}/stats`);
}

/**
 * Get popular tracks
 */
export async function getPopularTracks(limit = 20): Promise<{ tracks: any[] }> {
  return apiRequest(`/analytics/popular?limit=${limit}`);
}

/**
 * Get recently played tracks
 */
export async function getRecentlyPlayed(limit = 20): Promise<{ history: any[] }> {
  return apiRequest(`/analytics/recent?limit=${limit}`);
}

/**
 * Get overall listening statistics
 */
export async function getListeningStats(): Promise<ListeningStats> {
  return apiRequest('/analytics/stats');
}

