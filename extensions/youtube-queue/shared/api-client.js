/**
 * API Client for Personal Music Extension
 */

import {
  API_BASE_DEFAULT,
  INGEST_ENDPOINT_PATH,
  SOURCE_ENDPOINT_PATH,
  STORAGE_KEYS,
} from './constants.js';
import { getStorageValue, retryWithBackoff } from './utils.js';

class ApiClient {
  constructor() {
    this.apiBase = API_BASE_DEFAULT;
    this.authToken = '';
    this.initialized = false;
  }

  /**
   * Initialize API client with settings from storage
   */
  async init() {
    if (this.initialized) return;

    const result = await getStorageValue({
      [STORAGE_KEYS.API_BASE]: API_BASE_DEFAULT,
      [STORAGE_KEYS.AUTH_TOKEN]: '',
    });

    this.apiBase = result[STORAGE_KEYS.API_BASE] || API_BASE_DEFAULT;
    this.authToken = result[STORAGE_KEYS.AUTH_TOKEN] || '';
    this.initialized = true;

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

    if (this.authToken) {
      headers['Authorization'] = `Bearer ${this.authToken}`;
    }

    return headers;
  }

  /**
   * Check if a track already exists
   * @param {string} url - Track URL to check
   * @returns {Promise<Response>}
   */
  async checkExistingTrack(url) {
    await this.init();

    const sourceEndpoint = `${this.apiBase}${SOURCE_ENDPOINT_PATH}`;
    const queryUrl = `${sourceEndpoint}?type=embed&ref=${encodeURIComponent(url)}`;

    return await retryWithBackoff(
      async () => {
        const response = await fetch(queryUrl, {
          method: 'GET',
          headers: this.getHeaders(),
        });

        // 404 is expected when track doesn't exist
        if (!response.ok && response.status !== 404) {
          throw new Error(`API responded with ${response.status}`);
        }

        return response;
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
    await this.init();

    const ingestEndpoint = `${this.apiBase}${INGEST_ENDPOINT_PATH}`;

    return await retryWithBackoff(
      async () => {
        const response = await fetch(ingestEndpoint, {
          method: 'POST',
          headers: this.getHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`API responded with ${response.status}: ${errorText}`);
        }

        return response.json().catch(() => ({}));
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
}

// Export singleton instance
export default new ApiClient();
