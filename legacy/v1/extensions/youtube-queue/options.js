/**
 * Options page script for Personal Music Extension
 * Handles authentication and settings management
 */

import { API_BASE_DEFAULT, STORAGE_KEYS } from './shared/constants.js';
import { getStorageValue, setStorageValue } from './shared/utils.js';
import ApiClient from './shared/api-client.js';
import AuthManager from './shared/auth-manager.js';

// DOM elements
const loginForm = document.getElementById('loginForm');
const emailOrUsernameInput = document.getElementById('emailOrUsername');
const passwordInput = document.getElementById('password');
const registerBtn = document.getElementById('registerBtn');
const loginStatus = document.getElementById('loginStatus');

const userProfile = document.getElementById('userProfile');
const authStatus = document.getElementById('authStatus');
const logoutBtn = document.getElementById('logoutBtn');
const refreshProfileBtn = document.getElementById('refreshProfileBtn');

const settingsForm = document.getElementById('settingsForm');
const apiBaseInput = document.getElementById('apiBase');
const resetBtn = document.getElementById('resetBtn');
const settingsStatus = document.getElementById('settingsStatus');

/**
 * Show status message
 */
function showStatus(statusElement, message, isError = false) {
  statusElement.textContent = message;
  statusElement.className = `status ${isError ? 'error' : 'success'}`;
  statusElement.style.display = 'block';

  setTimeout(() => {
    statusElement.style.display = 'none';
  }, 5000);
}

/**
 * Update auth UI based on login state
 */
async function updateAuthUI() {
  await AuthManager.init();

  const isLoggedIn = AuthManager.isLoggedIn();
  const userInfo = AuthManager.getUserInfo();

  if (isLoggedIn && userInfo) {
    // Show user profile
    loginForm.classList.add('hidden');
    userProfile.classList.remove('hidden');

    // Update auth status badge
    authStatus.innerHTML = `
      <div class="auth-status-badge logged-in">✅ Logged In</div>
      <p class="help-text">Welcome back, ${userInfo.username || 'user'}!</p>
    `;
    authStatus.classList.add('logged-in');

    // Update user info
    document.getElementById('userUsername').textContent = userInfo.username || '-';
    document.getElementById('userEmail').textContent = userInfo.email || '-';

    const expiryDisplay = AuthManager.getExpiryDisplay();
    document.getElementById('tokenExpiry').textContent = expiryDisplay
      ? `in ${expiryDisplay}`
      : 'Unknown';

  } else {
    // Show login form
    loginForm.classList.remove('hidden');
    userProfile.classList.add('hidden');

    // Update auth status badge
    authStatus.innerHTML = `
      <div class="auth-status-badge logged-out">❌ Not Logged In</div>
      <p class="help-text">Please login to use the extension</p>
    `;
    authStatus.classList.remove('logged-in');
  }
}

/**
 * Handle login
 */
async function handleLogin(event) {
  event.preventDefault();

  const emailOrUsername = emailOrUsernameInput.value.trim();
  const password = passwordInput.value;

  if (!emailOrUsername || !password) {
    showStatus(loginStatus, 'Please enter username/email and password', true);
    return;
  }

  // Disable form during login
  const submitBtn = loginForm.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Logging in...';

  try {
    // Call login API
    await ApiClient.login(emailOrUsername, password);

    showStatus(loginStatus, 'Login successful!');

    // Clear password field
    passwordInput.value = '';

    // Update UI
    await updateAuthUI();

    // Notify background script to reload API client
    chrome.runtime.sendMessage({ type: 'SETTINGS_UPDATED' });

  } catch (error) {
    console.error('[Options] Login failed:', error);
    showStatus(loginStatus, error.message || 'Login failed. Please check your credentials.', true);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Login';
  }
}

/**
 * Handle logout
 */
async function handleLogout() {
  if (!confirm('Are you sure you want to logout?')) {
    return;
  }

  logoutBtn.disabled = true;
  logoutBtn.textContent = 'Logging out...';

  try {
    await ApiClient.logout();

    // Update UI
    await updateAuthUI();

    // Notify background script
    chrome.runtime.sendMessage({ type: 'SETTINGS_UPDATED' });

  } catch (error) {
    console.error('[Options] Logout failed:', error);
    alert('Logout failed: ' + error.message);
  } finally {
    logoutBtn.disabled = false;
    logoutBtn.textContent = 'Logout';
  }
}

/**
 * Handle refresh profile
 */
async function handleRefreshProfile() {
  refreshProfileBtn.disabled = true;
  refreshProfileBtn.textContent = 'Refreshing...';

  try {
    await ApiClient.getProfile();
    await updateAuthUI();
    alert('Profile refreshed successfully!');
  } catch (error) {
    console.error('[Options] Refresh profile failed:', error);
    alert('Failed to refresh profile: ' + error.message);
  } finally {
    refreshProfileBtn.disabled = false;
    refreshProfileBtn.textContent = 'Refresh Profile';
  }
}

/**
 * Handle register button - open registration page
 */
function handleRegister() {
  // Open registration page in new tab
  const apiBase = apiBaseInput.value.trim() || API_BASE_DEFAULT;
  const baseUrl = apiBase.replace(/\/api\/v1$/, ''); // Remove /api/v1 suffix
  chrome.tabs.create({ url: `${baseUrl}/register` });
}

/**
 * Load API settings
 */
async function loadSettings() {
  try {
    const result = await getStorageValue({
      [STORAGE_KEYS.API_BASE]: API_BASE_DEFAULT,
    });

    apiBaseInput.value = result[STORAGE_KEYS.API_BASE] || API_BASE_DEFAULT;

    console.log('[Options] Settings loaded');
  } catch (error) {
    console.error('[Options] Failed to load settings:', error);
    showStatus(settingsStatus, 'Failed to load settings', true);
  }
}

/**
 * Save API settings
 */
async function saveSettings(event) {
  event.preventDefault();

  const apiBase = apiBaseInput.value.trim();

  // Validate API base URL
  try {
    new URL(apiBase);
  } catch (error) {
    showStatus(settingsStatus, 'Invalid API base URL', true);
    return;
  }

  try {
    await setStorageValue({
      [STORAGE_KEYS.API_BASE]: apiBase,
    });

    showStatus(settingsStatus, 'Settings saved successfully!');
    console.log('[Options] Settings saved:', { apiBase });

    // Notify background script to reload API client
    chrome.runtime.sendMessage({ type: 'SETTINGS_UPDATED' });
  } catch (error) {
    console.error('[Options] Failed to save settings:', error);
    showStatus(settingsStatus, 'Failed to save settings', true);
  }
}

/**
 * Reset to default settings
 */
async function resetSettings() {
  if (!confirm('Reset to default settings? This will clear your custom API URL.')) {
    return;
  }

  try {
    await setStorageValue({
      [STORAGE_KEYS.API_BASE]: API_BASE_DEFAULT,
    });

    apiBaseInput.value = API_BASE_DEFAULT;

    showStatus(settingsStatus, 'Settings reset to default');
    console.log('[Options] Settings reset to default');

    // Notify background script
    chrome.runtime.sendMessage({ type: 'SETTINGS_UPDATED' });
  } catch (error) {
    console.error('[Options] Failed to reset settings:', error);
    showStatus(settingsStatus, 'Failed to reset settings', true);
  }
}

// Event listeners
loginForm.addEventListener('submit', handleLogin);
logoutBtn.addEventListener('click', handleLogout);
refreshProfileBtn.addEventListener('click', handleRefreshProfile);
registerBtn.addEventListener('click', handleRegister);
settingsForm.addEventListener('submit', saveSettings);
resetBtn.addEventListener('click', resetSettings);

// Load settings and update UI on page load
(async function init() {
  await loadSettings();
  await updateAuthUI();

  // Update expiry display every 10 seconds
  setInterval(async () => {
    if (AuthManager.isLoggedIn()) {
      const expiryDisplay = AuthManager.getExpiryDisplay();
      const expiryElement = document.getElementById('tokenExpiry');
      if (expiryElement && expiryDisplay) {
        expiryElement.textContent = `in ${expiryDisplay}`;
      }
    }
  }, 10000);
})();
