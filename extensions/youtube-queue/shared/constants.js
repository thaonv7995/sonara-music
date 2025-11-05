/**
 * Shared constants for Personal Music Extension
 */

// Default API configuration
export const API_BASE_DEFAULT = 'https://api-be-music.thaonv.site/api/v1';
export const INGEST_ENDPOINT_PATH = '/ingest/link';
export const SOURCE_ENDPOINT_PATH = '/tracks/source';

// Auth endpoints
export const AUTH_ENDPOINTS = {
  LOGIN: '/auth/login',
  REGISTER: '/auth/register',
  REFRESH: '/auth/refresh',
  LOGOUT: '/auth/logout',
  ME: '/auth/me',
};

// Storage keys
export const STORAGE_KEYS = {
  API_BASE: 'personalMusicApiBase',
  AUTH_TOKEN: 'personalMusicAuthToken', // Deprecated - kept for backward compatibility
  ACCESS_TOKEN: 'personalMusicAccessToken',
  REFRESH_TOKEN: 'personalMusicRefreshToken',
  TOKEN_EXPIRES_AT: 'personalMusicTokenExpiresAt',
  USER_INFO: 'personalMusicUserInfo',
};

// UI constants
export const BUTTON_ID = 'personal-music-queue-button';
export const TOAST_ID = 'personal-music-queue-toast';
export const FALLBACK_BUTTON_ID = 'personal-music-queue-floating';
export const BATCH_BUTTON_ID = 'personal-music-batch-queue-button';
export const BATCH_MODAL_ID = 'personal-music-batch-modal';

// Button text
export const BUTTON_TEXT = {
  DEFAULT: 'Queue to Personal Music',
  LOADING: 'Queuing…',
  CHECKING: 'Checking…',
  ALREADY_QUEUED: 'Already queued',
  BATCH_QUEUE: 'Batch Queue Playlist',
  BATCH_LOADING: 'Queueing batch…',
};

// Availability states
export const AVAILABILITY_STATE = {
  CHECKING: 'checking',
  READY: 'ready',
  EXISTS: 'exists',
  ERROR: 'error',
};

// Retry configuration
export const RETRY_CONFIG = {
  MAX_ATTEMPTS: 3,
  INITIAL_DELAY: 1000, // ms
  MAX_DELAY: 5000, // ms
};

// Toast duration
export const TOAST_DURATION = 3000; // ms
