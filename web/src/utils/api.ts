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
