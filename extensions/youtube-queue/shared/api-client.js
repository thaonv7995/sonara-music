/**
 * API Client for Personal Music Extension
 */

import {
  API_BASE_DEFAULT,
  INGEST_ENDPOINT_PATH,
  SOURCE_ENDPOINT_PATH,
  STORAGE_KEYS,
  AUTH_ENDPOINTS,
} from './constants.js';
import { getStorageValue, retryWithBackoff } from './utils.js';
import AuthManager from './auth-manager.js';

class ApiClient {
  constructor() {
    this.apiBase = API_BASE_DEFAULT;
    this.authToken = ''; // Deprecated - kept for backward compatibility
    this.initialized = false;
  }

  /**
   * Initialize API client with settings from storage
   */
  async init() {
    if (this.initialized) return;

    const result = await getStorageValue({
      [STORAGE_KEYS.API_BASE]: API_BASE_DEFAULT,
      [STORAGE_KEYS.AUTH_TOKEN]: '', // Deprecated - kept for backward compatibility
    });

    this.apiBase = result[STORAGE_KEYS.API_BASE] || API_BASE_DEFAULT;
    this.authToken = result[STORAGE_KEYS.AUTH_TOKEN] || ''; // Deprecated
    this.initialized = true;

    // Initialize AuthManager
    await AuthManager.init();

    console.log('[API Client] Initialized with base:', this.apiBase);
  }

  /**
   * Get request headers with optional auth
   * @param {Object} additionalHeaders - Additional headers to include
   * @returns {Object} Headers object
   */
  getHeaders(additionalHeaders = {}) {
    const headers = {
      'Accept': 'application/json',
      ...additionalHeaders,
    };

    // Use new token system if available, fallback to old token
    const accessToken = AuthManager.getAccessToken() || this.authToken;
    if (accessToken) {
      headers['Authorization'] = `Bearer ${accessToken}`;
    }

    return headers;
  }

  /**
   * Ensure access token is fresh before making API calls
   * Auto-refreshes if token is expired or expiring soon
   */
  async ensureFreshToken() {
    await this.init();

    // Check if token needs refresh
    if (AuthManager.needsRefresh()) {
      console.log('[API Client] Token expired or expiring soon, refreshing...');
      try {
        await this.refreshAccessToken();
      } catch (error) {
        console.error('[API Client] Failed to refresh token:', error);
        // Don't throw here, let the actual request fail if the token is truly invalid
        // This prevents logout loops on transient network errors
      }
    }
  }

  /**
   * Fetch with automatic token refresh on 401
   * @param {string} url - URL to fetch
   * @param {Object} options - Fetch options
   * @returns {Promise<Response>} Fetch response
   */
  async fetchWithAuth(url, options = {}) {
    // First attempt
    let response = await fetch(url, options);

    // If unauthorized, try to refresh token and retry
    if (response.status === 401) {
      console.log('[API Client] Received 401, attempting token refresh...');
      try {
        await this.refreshAccessToken();

        // Update headers with new token
        const newHeaders = this.getHeaders(options.headers || {});
        const newOptions = { ...options, headers: newHeaders };

        console.log('[API Client] Retrying request with new token');
        response = await fetch(url, newOptions);
      } catch (error) {
        console.error('[API Client] Token refresh failed during retry:', error);
        // If refresh fails, we return the original 401 response
        // The caller will handle the error
      }
    }

    return response;
  }

  /**
   * Check if a track already exists
   * @param {string} url - Track URL to check
   * @returns {Promise<Response>}
   */
  async checkExistingTrack(url) {
    await this.ensureFreshToken();

    const sourceEndpoint = `${this.apiBase}${SOURCE_ENDPOINT_PATH}`;
    const queryUrl = `${sourceEndpoint}?type=embed&ref=${encodeURIComponent(url)}`;

    return await retryWithBackoff(
      async () => {
        const response = await this.fetchWithAuth(queryUrl, {
          method: 'GET',
          headers: this.getHeaders(),
        });

        // 404 is expected when track doesn't exist
        if (response.status === 404) {
          return null;
        }

        if (!response.ok) {
          throw new Error(`API responded with ${response.status}`);
        }

        const json = await response.json();
        return json.data || json;
      },
      {
        maxAttempts: 2, // Only retry once for checks
        onRetry: (attempt, delay) => {
          console.log(`[API Client] Retrying check (attempt ${attempt}) after ${delay}ms`);
        },
      }
    );
  }

  /**
   * Queue a video for ingestion
   * @param {Object} payload - Video payload
   * @returns {Promise<Object>} Response data
   */
  async queueVideo(payload) {
    await this.ensureFreshToken();

    const ingestEndpoint = `${this.apiBase}${INGEST_ENDPOINT_PATH}`;

    return await retryWithBackoff(
      async () => {
        const response = await this.fetchWithAuth(ingestEndpoint, {
          method: 'POST',
          headers: this.getHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`API responded with ${response.status}: ${errorText}`);
        }

        const json = await response.json().catch(() => ({}));
        return json.data || json;
      },
      {
        maxAttempts: 3,
        onRetry: (attempt, delay, error) => {
          console.log(`[API Client] Retrying queue (attempt ${attempt}) after ${delay}ms:`, error.message);
        },
      }
    );
  }

  /**
   * Update API base URL
   * @param {string} newBase - New API base URL
   */
  setApiBase(newBase) {
    this.apiBase = newBase;
  }

  /**
   * Update auth token
   * @param {string} newToken - New auth token
   */
  setAuthToken(newToken) {
    this.authToken = newToken;
  }

  /**
   * Reload settings from storage
   */
  async reload() {
    this.initialized = false;
    await this.init();
  }

  // ========================================
  // Authentication Methods
  // ========================================

  /**
   * Login with username/email and password
   * @param {string} emailOrUsername - Email or username
   * @param {string} password - Password
   * @returns {Promise<Object>} Login response with user and tokens
   */
  async login(emailOrUsername, password) {
    await this.init();

    const loginEndpoint = `${this.apiBase}${AUTH_ENDPOINTS.LOGIN}`;

    const response = await fetch(loginEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        emailOrUsername,
        password,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ message: 'Login failed' }));
      throw new Error(errorData.message || `Login failed: ${response.status}`);
    }

    const data = await response.json();

    // Save tokens to AuthManager
    if (data.success && data.data) {
      const { accessToken, refreshToken, user } = data.data;
      // Access token typically expires in 15 minutes (900 seconds)
      await AuthManager.saveTokens(accessToken, refreshToken, 900, user);
      console.log('[API Client] Login successful:', user.username);
    }

    return data;
  }

  /**
   * Register a new user
   * @param {string} email - Email address
   * @param {string} username - Username
   * @param {string} password - Password
   * @param {string} displayName - Display name (optional)
   * @returns {Promise<Object>} Registration response
   */
  async register(email, username, password, displayName = '') {
    await this.init();

    const registerEndpoint = `${this.apiBase}${AUTH_ENDPOINTS.REGISTER}`;

    const response = await fetch(registerEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        email,
        username,
        password,
        displayName: displayName || username,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ message: 'Registration failed' }));
      throw new Error(errorData.message || `Registration failed: ${response.status}`);
    }

    const data = await response.json();

    // Save tokens if registration returns them
    if (data.success && data.data && data.data.accessToken) {
      const { accessToken, refreshToken, user } = data.data;
      await AuthManager.saveTokens(accessToken, refreshToken, 900, user);
      console.log('[API Client] Registration successful:', user.username);
    }

    return data;
  }

  /**
   * Refresh access token using refresh token
   * @returns {Promise<Object>} New access token
   */
  async refreshAccessToken() {
    await this.init();

    const refreshToken = AuthManager.getRefreshToken();
    if (!refreshToken) {
      throw new Error('No refresh token available');
    }

    console.log('[API Client] Refreshing access token...');

    try {
      const response = await fetch(`${this.apiBase}${AUTH_ENDPOINTS.REFRESH}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refreshToken }),
      });

      const data = await response.json();

      if (!response.ok) {
        // If refresh token is invalid/expired (401), clear all tokens
        if (response.status === 401) {
          console.log('[API Client] Refresh token expired, clearing tokens...');
          await AuthManager.clearTokens();
          throw new Error('Refresh token expired. Please login again.');
        }
        throw new Error(`Token refresh failed: ${response.status}`);
      }

      if (!data.data?.accessToken) {
        throw new Error('Invalid refresh response');
      }

      // Save new tokens
      await AuthManager.saveTokens(
        data.data.accessToken,
        data.data.refreshToken,
        data.data.expiresIn,
        data.data.user
      );

      console.log('[API Client] Access token refreshed successfully');
      return data.data.accessToken;
    } catch (error) {
      console.error('[API Client] Token refresh error:', error);
      throw error;
    }
  }

  /**
   * Get current user profile
   * @returns {Promise<Object>} User profile
   */
  async getProfile() {
    await this.ensureFreshToken();

    const profileEndpoint = `${this.apiBase}${AUTH_ENDPOINTS.ME}`;

    const response = await this.fetchWithAuth(profileEndpoint, {
      method: 'GET',
      headers: this.getHeaders(),
    });

    if (!response.ok) {
      throw new Error(`Failed to get profile: ${response.status}`);
    }

    const data = await response.json();

    // Update user info in AuthManager
    if (data.success && data.data) {
      await AuthManager.setUserInfo(data.data);
    }

    return data;
  }

  /**
   * Logout - clear tokens and optionally revoke refresh token on server
   * @returns {Promise<void>}
   */
  async logout() {
    await this.init();

    const refreshToken = AuthManager.getRefreshToken();

    // Try to revoke token on server (best effort)
    if (refreshToken) {
      try {
        const logoutEndpoint = `${this.apiBase}${AUTH_ENDPOINTS.LOGOUT}`;
        await fetch(logoutEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
          },
          body: JSON.stringify({
            refreshToken,
          }),
        });
        console.log('[API Client] Logout successful on server');
      } catch (error) {
        console.warn('[API Client] Failed to revoke token on server:', error);
        // Continue with local logout even if server revocation fails
      }
    }

    // Clear local tokens
    await AuthManager.clearTokens();
    console.log('[API Client] Logged out locally');
  }
}

// Export singleton instance
export default new ApiClient();
