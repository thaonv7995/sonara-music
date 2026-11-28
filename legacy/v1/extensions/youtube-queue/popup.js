/**
 * Popup script for Personal Music Extension
 * Displays queue status, history, statistics, and quick actions
 */

import AuthManager from './shared/auth-manager.js';
import ApiClient from './shared/api-client.js';
import HistoryManager from './shared/history-manager.js';
import { STORAGE_KEYS } from './shared/constants.js';
import { getStorageValue, setStorageValue } from './shared/utils.js';

// DOM elements
const authStatusBadge = document.getElementById('authStatusBadge');
const userInfoSection = document.getElementById('userInfoSection');
const popupUsername = document.getElementById('popupUsername');
const popupTokenExpiry = document.getElementById('popupTokenExpiry');

const loginPrompt = document.getElementById('loginPrompt');
const tabs = document.querySelectorAll('.tab');
const tabContents = document.querySelectorAll('.tab-content');

const openSettingsBtn = document.getElementById('openSettingsBtn');
const openSettingsBtn2 = document.getElementById('openSettingsBtn2');
const logoutBtn = document.getElementById('logoutBtn');

const sessionQueuesEl = document.getElementById('sessionQueues');
const historyList = document.getElementById('historyList');
const historyEmpty = document.getElementById('historyEmpty');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');

// Stats elements
const statsTotal = document.getElementById('statsTotal');
const statsLast24h = document.getElementById('statsLast24h');
const statsLast7days = document.getElementById('statsLast7days');
const statsLast30days = document.getElementById('statsLast30days');
const statsSuccess = document.getElementById('statsSuccess');
const statsAlreadyQueued = document.getElementById('statsAlreadyQueued');

// Session storage key
const SESSION_QUEUES_KEY = 'personalMusicSessionQueues';

/**
 * Format timestamp to "time ago" string
 * @param {number} timestamp - Timestamp in milliseconds
 * @returns {string} Formatted string like "2 hours ago"
 */
function timeAgo(timestamp) {
  const now = Date.now();
  const diff = now - timestamp;
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (seconds < 60) return 'just now';
  if (minutes < 60) return `${minutes} min${minutes > 1 ? 's' : ''} ago`;
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  if (days < 7) return `${days} day${days > 1 ? 's' : ''} ago`;
  if (days < 30) {
    const weeks = Math.floor(days / 7);
    return `${weeks} week${weeks > 1 ? 's' : ''} ago`;
  }
  const months = Math.floor(days / 30);
  return `${months} month${months > 1 ? 's' : ''} ago`;
}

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
    tabs.forEach(tab => tab.style.display = 'block');
    tabContents.forEach(content => content.style.display = content.classList.contains('active') ? 'block' : 'none');

    // Load session stats
    await loadSessionStats();

    // Load history and stats
    await loadHistory();
    await loadStats();

  } else {
    // Show logged out state
    authStatusBadge.textContent = '❌ Not Logged In';
    authStatusBadge.className = 'status-badge logged-out';

    userInfoSection.classList.add('hidden');
    loginPrompt.classList.remove('hidden');
    tabs.forEach(tab => tab.style.display = 'none');
    tabContents.forEach(content => content.style.display = 'none');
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
 * Load and display history
 */
async function loadHistory() {
  try {
    const history = await HistoryManager.getHistory(50);

    if (history.length === 0) {
      historyList.innerHTML = '';
      historyEmpty.classList.remove('hidden');
      return;
    }

    historyEmpty.classList.add('hidden');

    // Render history items
    historyList.innerHTML = history.map(item => `
      <div class="history-item" data-url="${item.url}">
        <img
          src="${item.thumbnail || 'icons/icon-128.png'}"
          alt="${item.title}"
          class="history-thumbnail"
          onerror="this.src='icons/icon-128.png'"
        />
        <div class="history-details">
          <div class="history-title" title="${item.title}">${item.title}</div>
          <div class="history-meta">
            <span class="history-status ${item.status}">${item.status === 'already_queued' ? 'Already' : item.status === 'requeued' ? 'Requeued' : 'Queued'}</span>
            <span>•</span>
            <span>${timeAgo(item.timestamp)}</span>
          </div>
        </div>
      </div>
    `).join('');

    // Add click handlers to open videos
    document.querySelectorAll('.history-item').forEach(item => {
      item.addEventListener('click', () => {
        const url = item.dataset.url;
        if (url) {
          chrome.tabs.create({ url });
        }
      });
    });

  } catch (error) {
    console.error('[Popup] Failed to load history:', error);
    historyEmpty.classList.remove('hidden');
  }
}

/**
 * Load and display statistics
 */
async function loadStats() {
  try {
    const stats = await HistoryManager.getStats();

    statsTotal.textContent = stats.total || 0;
    statsLast24h.textContent = stats.last24h || 0;
    statsLast7days.textContent = stats.last7days || 0;
    statsLast30days.textContent = stats.last30days || 0;
    statsSuccess.textContent = stats.successCount || 0;
    statsAlreadyQueued.textContent = stats.alreadyQueuedCount || 0;

  } catch (error) {
    console.error('[Popup] Failed to load stats:', error);
  }
}

/**
 * Clear all history
 */
async function clearHistory() {
  if (!confirm('Are you sure you want to clear all queue history? This cannot be undone.')) {
    return;
  }

  try {
    await HistoryManager.clearHistory();
    await loadHistory();
    await loadStats();
    console.log('[Popup] History cleared');
  } catch (error) {
    console.error('[Popup] Failed to clear history:', error);
    alert('Failed to clear history: ' + error.message);
  }
}

/**
 * Switch tabs
 */
function switchTab(tabName) {
  // Update tab buttons
  tabs.forEach(tab => {
    if (tab.dataset.tab === tabName) {
      tab.classList.add('active');
    } else {
      tab.classList.remove('active');
    }
  });

  // Update tab content
  tabContents.forEach(content => {
    if (content.id === `tab-${tabName}`) {
      content.classList.add('active');
    } else {
      content.classList.remove('active');
    }
  });

  // Reload data when switching to history or stats tab
  if (tabName === 'history') {
    loadHistory();
  } else if (tabName === 'stats') {
    loadStats();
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
clearHistoryBtn.addEventListener('click', clearHistory);

// Tab switching
tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    switchTab(tab.dataset.tab);
  });
});

// Listen for storage changes (e.g., when user queues a video)
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync' && changes[SESSION_QUEUES_KEY]) {
    sessionQueuesEl.textContent = changes[SESSION_QUEUES_KEY].newValue || 0;
  }

  // Reload history and stats when history changes
  if (namespace === 'local') {
    loadHistory();
    loadStats();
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

  // Reload history every 30 seconds if on history tab
  setInterval(() => {
    const activeTab = document.querySelector('.tab.active');
    if (activeTab && activeTab.dataset.tab === 'history') {
      loadHistory();
    }
  }, 30000);
})();
