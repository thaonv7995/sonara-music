/**
 * Shared utility functions
 */

/**
 * Format track status for display
 * @param {string} status - Raw status from API
 * @returns {string} Formatted status
 */
export function formatStatus(status) {
  if (!status) return '';
  const clean = status.toString().replace(/_/g, ' ').trim();
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Sleep for specified milliseconds
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Retry a function with exponential backoff
 * @param {Function} fn - Function to retry
 * @param {Object} options - Retry options
 * @returns {Promise<*>}
 */
export async function retryWithBackoff(fn, options = {}) {
  const {
    maxAttempts = 3,
    initialDelay = 1000,
    maxDelay = 5000,
    onRetry = null,
  } = options;

  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      if (attempt === maxAttempts) {
        throw error;
      }

      const delay = Math.min(initialDelay * Math.pow(2, attempt - 1), maxDelay);

      if (onRetry) {
        onRetry(attempt, delay, error);
      }

      await sleep(delay);
    }
  }

  throw lastError;
}

/**
 * Debounce a function
 * @param {Function} fn - Function to debounce
 * @param {number} delay - Delay in milliseconds
 * @returns {Function}
 */
export function debounce(fn, delay) {
  let timeoutId;
  return function (...args) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn.apply(this, args), delay);
  };
}

/**
 * Get storage value
 * @param {string|Object} keys - Storage keys
 * @returns {Promise<*>}
 */
export async function getStorageValue(keys) {
  return new Promise((resolve) => {
    chrome.storage.local.get(keys, resolve);
  });
}

/**
 * Set storage value
 * @param {Object} items - Items to store
 * @returns {Promise<void>}
 */
export async function setStorageValue(items) {
  return new Promise((resolve) => {
    chrome.storage.local.set(items, resolve);
  });
}
