/**
 * Popup script for Personal Music Extension
 * Displays queue status, user info, and quick actions
 */

import AuthManager from './shared/auth-manager.js';
import ApiClient from './shared/api-client.js';
import { STORAGE_KEYS } from './shared/constants.js';
import { getStorageValue, setStorageValue } from './shared/utils.js';

// DOM elements
const authStatusBadge = document.getElementById('authStatusBadge');
const userInfoSection = document.getElementById('userInfoSection');
const popupUsername = document.getElementById('popupUsername');
const popupTokenExpiry = document.getElementById('popupTokenExpiry');

const loginPrompt = document.getElementById('loginPrompt');
const mainContent = document.getElementById('mainContent');

const openSettingsBtn = document.getElementById('openSettingsBtn');
const openSettingsBtn2 = document.getElementById('openSettingsBtn2');
const logoutBtn = document.getElementById('logoutBtn');

const sessionQueuesEl = document.getElementById('sessionQueues');

// Session storage key
const SESSION_QUEUES_KEY = 'personalMusicSessionQueues';

/**
 * Update UI based on auth status
 */
async function updateUI() {
  await AuthManager.init();

  const isLoggedIn = AuthManager.isLoggedIn();
  const userInfo = AuthManager.getUserInfo();

  if (isLoggedIn && userInfo) {
    // Show logged in state
    authStatusBadge.textContent = '✅ Logged In';
    authStatusBadge.className = 'status-badge logged-in';

    userInfoSection.classList.remove('hidden');
    popupUsername.textContent = userInfo.username || '-';

    const expiryDisplay = AuthManager.getExpiryDisplay();
    popupTokenExpiry.textContent = expiryDisplay ? `in ${expiryDisplay}` : 'Unknown';

    loginPrompt.classList.add('hidden');
    mainContent.classList.remove('hidden');

    // Load session stats
    await loadSessionStats();

  } else {
    // Show logged out state
    authStatusBadge.textContent = '❌ Not Logged In';
    authStatusBadge.className = 'status-badge logged-out';

    userInfoSection.classList.add('hidden');
    loginPrompt.classList.remove('hidden');
    mainContent.classList.add('hidden');
  }
}

/**
 * Load session statistics
 */
async function loadSessionStats() {
  try {
    const result = await getStorageValue({
      [SESSION_QUEUES_KEY]: 0
    });

    const sessionQueues = result[SESSION_QUEUES_KEY] || 0;
    sessionQueuesEl.textContent = sessionQueues;
  } catch (error) {
    console.error('[Popup] Failed to load session stats:', error);
    sessionQueuesEl.textContent = '0';
  }
}

/**
 * Open settings page
 */
function openSettings() {
  chrome.runtime.openOptionsPage();
  window.close();
}

/**
 * Handle logout
 */
async function handleLogout() {
  if (!confirm('Are you sure you want to logout?')) {
    return;
  }

  try {
    await ApiClient.logout();

    // Reset session stats
    await setStorageValue({ [SESSION_QUEUES_KEY]: 0 });

    // Notify background script
    chrome.runtime.sendMessage({ type: 'SETTINGS_UPDATED' });

    // Update UI
    await updateUI();

  } catch (error) {
    console.error('[Popup] Logout failed:', error);
    alert('Logout failed: ' + error.message);
  }
}

// Event listeners
openSettingsBtn.addEventListener('click', openSettings);
openSettingsBtn2.addEventListener('click', openSettings);
logoutBtn.addEventListener('click', handleLogout);

// Listen for storage changes (e.g., when user queues a video)
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync' && changes[SESSION_QUEUES_KEY]) {
    sessionQueuesEl.textContent = changes[SESSION_QUEUES_KEY].newValue || 0;
  }
});

// Initialize popup
(async function init() {
  await updateUI();

  // Update expiry display every 10 seconds
  setInterval(async () => {
    if (AuthManager.isLoggedIn()) {
      const expiryDisplay = AuthManager.getExpiryDisplay();
      if (popupTokenExpiry && expiryDisplay) {
        popupTokenExpiry.textContent = `in ${expiryDisplay}`;
      }
    }
  }, 10000);
})();
