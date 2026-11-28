import type { AuthTokens } from '../types';

const ACCESS_TOKEN_KEY = 'personal-music:accessToken';
const REFRESH_TOKEN_KEY = 'personal-music:refreshToken';

/**
 * Store authentication tokens in localStorage
 */
export const saveTokens = (tokens: AuthTokens): void => {
  try {
    localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
  } catch (error) {
    console.error('Failed to save tokens:', error);
  }
};

/**
 * Retrieve stored tokens from localStorage
 */
export const getTokens = (): AuthTokens | null => {
  try {
    const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);

    if (!accessToken || !refreshToken) {
      return null;
    }

    return { accessToken, refreshToken };
  } catch (error) {
    console.error('Failed to get tokens:', error);
    return null;
  }
};

/**
 * Get only the access token
 */
export const getAccessToken = (): string | null => {
  try {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch (error) {
    console.error('Failed to get access token:', error);
    return null;
  }
};

/**
 * Get only the refresh token
 */
export const getRefreshToken = (): string | null => {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch (error) {
    console.error('Failed to get refresh token:', error);
    return null;
  }
};

/**
 * Clear all stored tokens
 */
export const clearTokens = (): void => {
  try {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch (error) {
    console.error('Failed to clear tokens:', error);
  }
};

/**
 * Check if user has valid tokens stored
 */
export const hasStoredTokens = (): boolean => {
  const tokens = getTokens();
  return tokens !== null;
};
