/**
 * Options page script
 */

import { API_BASE_DEFAULT, STORAGE_KEYS } from './shared/constants.js';
import { getStorageValue, setStorageValue } from './shared/utils.js';

// DOM elements
const form = document.getElementById('settingsForm');
const apiBaseInput = document.getElementById('apiBase');
const authTokenInput = document.getElementById('authToken');
const resetBtn = document.getElementById('resetBtn');
const statusDiv = document.getElementById('status');

/**
 * Show status message
 */
function showStatus(message, isError = false) {
  statusDiv.textContent = message;
  statusDiv.className = `status ${isError ? 'error' : 'success'}`;
  statusDiv.style.display = 'block';

  setTimeout(() => {
    statusDiv.style.display = 'none';
  }, 3000);
}

/**
 * Load saved settings
 */
async function loadSettings() {
  try {
    const result = await getStorageValue({
      [STORAGE_KEYS.API_BASE]: API_BASE_DEFAULT,
      [STORAGE_KEYS.AUTH_TOKEN]: '',
    });

    apiBaseInput.value = result[STORAGE_KEYS.API_BASE] || API_BASE_DEFAULT;
    authTokenInput.value = result[STORAGE_KEYS.AUTH_TOKEN] || '';

    console.log('[Options] Settings loaded');
  } catch (error) {
    console.error('[Options] Failed to load settings:', error);
    showStatus('Failed to load settings', true);
  }
}

/**
 * Save settings
 */
async function saveSettings(event) {
  event.preventDefault();

  const apiBase = apiBaseInput.value.trim();
  const authToken = authTokenInput.value.trim();

  // Validate API base URL
  try {
    new URL(apiBase);
  } catch (error) {
    showStatus('Invalid API base URL', true);
    return;
  }

  try {
    await setStorageValue({
      [STORAGE_KEYS.API_BASE]: apiBase,
      [STORAGE_KEYS.AUTH_TOKEN]: authToken,
    });

    showStatus('Settings saved successfully!');
    console.log('[Options] Settings saved:', { apiBase, hasToken: !!authToken });

    // Notify background script to reload API client
    chrome.runtime.sendMessage({ type: 'SETTINGS_UPDATED' });
  } catch (error) {
    console.error('[Options] Failed to save settings:', error);
    showStatus('Failed to save settings', true);
  }
}

/**
 * Reset to default settings
 */
async function resetSettings() {
  if (!confirm('Reset to default settings? This will clear your custom API URL and authentication token.')) {
    return;
  }

  try {
    await setStorageValue({
      [STORAGE_KEYS.API_BASE]: API_BASE_DEFAULT,
      [STORAGE_KEYS.AUTH_TOKEN]: '',
    });

    apiBaseInput.value = API_BASE_DEFAULT;
    authTokenInput.value = '';

    showStatus('Settings reset to default');
    console.log('[Options] Settings reset to default');

    // Notify background script
    chrome.runtime.sendMessage({ type: 'SETTINGS_UPDATED' });
  } catch (error) {
    console.error('[Options] Failed to reset settings:', error);
    showStatus('Failed to reset settings', true);
  }
}

// Event listeners
form.addEventListener('submit', saveSettings);
resetBtn.addEventListener('click', resetSettings);

// Load settings on page load
loadSettings();
