/**
 * Authentication Manager for Personal Music Extension
 * Handles token storage, refresh, and user session management
 */

import { STORAGE_KEYS } from './constants.js';
import { getStorageValue, setStorageValue } from './utils.js';

class AuthManager {
  constructor() {
    this.initialized = false;
    this.accessToken = null;
    this.refreshToken = null;
    this.tokenExpiresAt = null;
    this.userInfo = null;
  }

  /**
   * Initialize auth manager by loading tokens from storage
   */
  async init() {
    if (this.initialized) return;

    // Try to get from local storage first
    let result = await getStorageValue({
      [STORAGE_KEYS.ACCESS_TOKEN]: null,
      [STORAGE_KEYS.REFRESH_TOKEN]: null,
      [STORAGE_KEYS.TOKEN_EXPIRES_AT]: null,
      [STORAGE_KEYS.USER_INFO]: null,
    });

    // Migration logic: Check sync storage if local is empty
    if (!result[STORAGE_KEYS.ACCESS_TOKEN]) {
      console.log('[Auth Manager] Checking sync storage for migration...');
      const syncResult = await new Promise(resolve => {
        chrome.storage.sync.get({
          [STORAGE_KEYS.ACCESS_TOKEN]: null,
          [STORAGE_KEYS.REFRESH_TOKEN]: null,
          [STORAGE_KEYS.TOKEN_EXPIRES_AT]: null,
          [STORAGE_KEYS.USER_INFO]: null,
          [STORAGE_KEYS.AUTH_TOKEN]: null,
        }, resolve);
      });

      if (syncResult[STORAGE_KEYS.ACCESS_TOKEN] || syncResult[STORAGE_KEYS.AUTH_TOKEN]) {
        console.log('[Auth Manager] Migrating tokens from sync to local');
        const accessToken = syncResult[STORAGE_KEYS.ACCESS_TOKEN] || syncResult[STORAGE_KEYS.AUTH_TOKEN];
        const refreshToken = syncResult[STORAGE_KEYS.REFRESH_TOKEN];
        const tokenExpiresAt = syncResult[STORAGE_KEYS.TOKEN_EXPIRES_AT];
        const userInfo = syncResult[STORAGE_KEYS.USER_INFO];

        await this.saveTokens(accessToken, refreshToken, 0, userInfo); // 0 expiry to force refresh check

        // Clear sync storage
        chrome.storage.sync.remove([
          STORAGE_KEYS.ACCESS_TOKEN,
          STORAGE_KEYS.REFRESH_TOKEN,
          STORAGE_KEYS.TOKEN_EXPIRES_AT,
          STORAGE_KEYS.USER_INFO,
          STORAGE_KEYS.AUTH_TOKEN
        ]);

        // Reload from local
        result = await getStorageValue({
          [STORAGE_KEYS.ACCESS_TOKEN]: null,
          [STORAGE_KEYS.REFRESH_TOKEN]: null,
          [STORAGE_KEYS.TOKEN_EXPIRES_AT]: null,
          [STORAGE_KEYS.USER_INFO]: null,
        });
      }
    }

    this.accessToken = result[STORAGE_KEYS.ACCESS_TOKEN];
    this.refreshToken = result[STORAGE_KEYS.REFRESH_TOKEN];
    this.tokenExpiresAt = result[STORAGE_KEYS.TOKEN_EXPIRES_AT];
    this.userInfo = result[STORAGE_KEYS.USER_INFO];

    this.initialized = true;
    console.log('[Auth Manager] Initialized', {
      hasAccessToken: !!this.accessToken,
      hasRefreshToken: !!this.refreshToken,
      expiresAt: this.tokenExpiresAt ? new Date(this.tokenExpiresAt).toISOString() : null,
      user: this.userInfo?.username || null,
    });
  }

  /**
   * Save authentication tokens to storage
   * @param {string} accessToken - JWT access token
   * @param {string} refreshToken - JWT refresh token
   * @param {number} expiresIn - Token expiry in seconds (default 15 minutes)
   * @param {Object} userInfo - User information
   */
  async saveTokens(accessToken, refreshToken, expiresIn = 900, userInfo = null) {
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
    // If expiresIn is 0, keep existing expiry or set to now if null
    if (expiresIn > 0) {
      this.tokenExpiresAt = Date.now() + (expiresIn * 1000);
    } else if (!this.tokenExpiresAt) {
      this.tokenExpiresAt = Date.now();
    }

    this.userInfo = userInfo;

    await setStorageValue({
      [STORAGE_KEYS.ACCESS_TOKEN]: accessToken,
      [STORAGE_KEYS.REFRESH_TOKEN]: refreshToken,
      [STORAGE_KEYS.TOKEN_EXPIRES_AT]: this.tokenExpiresAt,
      [STORAGE_KEYS.USER_INFO]: userInfo,
    });

    console.log('[Auth Manager] Tokens saved', {
      expiresAt: new Date(this.tokenExpiresAt).toISOString(),
      user: userInfo?.username || null,
    });
  }

  /**
   * Get current access token (without auto-refresh)
   * @returns {string|null}
   */
  getAccessToken() {
    return this.accessToken;
  }

  /**
   * Get current refresh token
   * @returns {string|null}
   */
  getRefreshToken() {
    return this.refreshToken;
  }

  /**
   * Get user information
   * @returns {Object|null}
   */
  getUserInfo() {
    return this.userInfo;
  }

  /**
   * Update user information
   * @param {Object} userInfo - User information
   */
  async setUserInfo(userInfo) {
    this.userInfo = userInfo;
    await setStorageValue({
      [STORAGE_KEYS.USER_INFO]: userInfo,
    });
  }

  /**
   * Check if user is logged in
   * @returns {boolean}
   */
  isLoggedIn() {
    return !!this.accessToken;
  }

  /**
   * Check if token is expired or will expire soon
   * @param {number} bufferSeconds - Seconds before expiry to consider as "needs refresh" (default 2 minutes)
   * @returns {boolean}
   */
  isTokenExpired(bufferSeconds = 120) {
    if (!this.tokenExpiresAt) return true;
    return Date.now() >= (this.tokenExpiresAt - (bufferSeconds * 1000));
  }

  /**
   * Check if token needs refresh
   * @returns {boolean}
   */
  needsRefresh() {
    // If we have a refresh token, we can try to refresh even if access token is missing but we have expiration data
    // But generally we need at least a refresh token
    if (!this.refreshToken) return false;

    // If no access token but we have refresh token, definitely refresh
    if (!this.accessToken) return true;

    return this.isTokenExpired();
  }

  /**
   * Get time until token expires
   * @returns {number|null} Milliseconds until expiry, or null if not logged in
   */
  getTimeUntilExpiry() {
    if (!this.tokenExpiresAt) return null;
    return Math.max(0, this.tokenExpiresAt - Date.now());
  }

  /**
   * Get formatted expiry time
   * @returns {string|null}
   */
  getExpiryDisplay() {
    const timeLeft = this.getTimeUntilExpiry();
    if (timeLeft === null) return null;

    const seconds = Math.floor(timeLeft / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days} day${days > 1 ? 's' : ''}`;
    if (hours > 0) return `${hours} hour${hours > 1 ? 's' : ''}`;
    if (minutes > 0) return `${minutes} minute${minutes > 1 ? 's' : ''}`;
    return `${seconds} second${seconds !== 1 ? 's' : ''}`;
  }

  /**
   * Clear all authentication data
   */
  async clearTokens() {
    this.accessToken = null;
    this.refreshToken = null;
    this.tokenExpiresAt = null;
    this.userInfo = null;

    await setStorageValue({
      [STORAGE_KEYS.ACCESS_TOKEN]: null,
      [STORAGE_KEYS.REFRESH_TOKEN]: null,
      [STORAGE_KEYS.TOKEN_EXPIRES_AT]: null,
      [STORAGE_KEYS.USER_INFO]: null,
      [STORAGE_KEYS.AUTH_TOKEN]: null, // Clear old token too
    });

    console.log('[Auth Manager] Tokens cleared');
  }

  /**
   * Update access token after refresh
   * @param {string} newAccessToken - New access token
   * @param {number} expiresIn - Token expiry in seconds
   */
  async updateAccessToken(newAccessToken, expiresIn = 900) {
    this.accessToken = newAccessToken;
    this.tokenExpiresAt = Date.now() + (expiresIn * 1000);

    await setStorageValue({
      [STORAGE_KEYS.ACCESS_TOKEN]: newAccessToken,
      [STORAGE_KEYS.TOKEN_EXPIRES_AT]: this.tokenExpiresAt,
    });

    console.log('[Auth Manager] Access token updated', {
      expiresAt: new Date(this.tokenExpiresAt).toISOString(),
    });
  }
}

// Export singleton instance
export default new AuthManager();
