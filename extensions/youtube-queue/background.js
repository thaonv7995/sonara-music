/**
 * Background service worker for Personal Music Extension
 */

import ApiClient from './shared/api-client.js';
import AuthManager from './shared/auth-manager.js';

console.log('[Background] Service worker initialized');

// Token refresh interval (check every 5 minutes)
const TOKEN_REFRESH_INTERVAL = 5 * 60 * 1000;

// Listen for settings updates
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'SETTINGS_UPDATED') {
    console.log('[Background] Settings updated, reloading API client');
    ApiClient.reload().then(() => {
      console.log('[Background] API client reloaded');
      sendResponse({ success: true });
    }).catch(error => {
      console.error('[Background] Failed to reload API client:', error);
      sendResponse({ success: false, error: error.message });
    });
    return true; // Keep message channel open for async response
  }

  if (message.type === 'CHECK_TRACK') {
    console.log('[Background] Checking track:', message.url);
    ApiClient.checkExistingTrack(message.url)
      .then(data => {
        if (data) {
          (async () => {
            try {
              const data = await ApiClient.checkExistingTrack(message.url);
              const result = data ? {
                exists: true,
                status: data.status,
                sourceRef: data.sourceRef,
              } : { exists: false };
              sendResponse({ success: true, result });
            } catch (error) {
              console.error('[Background] Check track failed:', error);
              // For 400 errors, it's likely an invalid URL format
              const errorMsg = error.message.includes('400')
                ? 'Invalid track URL'
                : error.message;
              sendResponse({ success: false, error: errorMsg });
            }
          })();
          return true; // Keep message channel open for async response
        }

        if (message.type === 'QUEUE_VIDEO') {
          console.log('[Background] Queueing video:', message.payload);
          ApiClient.queueVideo(message.payload)
            .then(data => {
              sendResponse({ success: true, data });
            })
            .catch(error => {
              console.error('[Background] Queue video failed:', error);
              sendResponse({ success: false, error: error.message });
            });
          return true; // Keep message channel open for async response
        }
      });

    // Initialize API client on startup
    ApiClient.init().then(() => {
      console.log('[Background] API client initialized');
    }).catch(error => {
      console.error('[Background] Failed to initialize API client:', error);
    });

    /**
     * Auto-refresh access token if needed
     * Checks every 5 minutes if token will expire soon and refreshes it
     */
    async function autoRefreshToken() {
      try {
        await AuthManager.init();

        if (AuthManager.needsRefresh()) {
          console.log('[Background] Token needs refresh, refreshing now...');

          try {
            await ApiClient.refreshAccessToken();
            console.log('[Background] Token refreshed successfully');
          } catch (error) {
            console.error('[Background] Failed to refresh token:', error);
            // Do NOT logout here. Let the user try to use the extension.
            // If they open the popup, they will see the login prompt if the token is truly dead.
            // Retrying later is better than clearing everything immediately.
          }
        } else if (AuthManager.isLoggedIn()) {
          const timeLeft = AuthManager.getTimeUntilExpiry();
          const minutesLeft = Math.floor(timeLeft / 1000 / 60);
          // Only log if < 30 mins to reduce noise
          if (minutesLeft < 30) {
            console.log(`[Background] Token still valid, ${minutesLeft} minutes remaining`);
          }
        }
      } catch (error) {
        console.error('[Background] Error in autoRefreshToken:', error);
      }
    }

    // Create alarm for token refresh (every 5 minutes)
    chrome.alarms.create('token-refresh', {
      delayInMinutes: 0.5, // First run after 30 seconds
      periodInMinutes: 5   // Then every 5 minutes
    });

    // Listen to alarm
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === 'token-refresh') {
        console.log('[Background] Token refresh alarm triggered');
        autoRefreshToken();
      }
    });

    // Listen for extension installation
    chrome.runtime.onInstalled.addListener((details) => {
      if (details.reason === 'install') {
        console.log('[Background] Extension installed, opening options page');
        chrome.runtime.openOptionsPage();
      } else if (details.reason === 'update') {
        console.log('[Background] Extension updated to version', chrome.runtime.getManifest().version);
      }

      // Create context menu for YouTube and SoundCloud
      chrome.contextMenus.create({
        id: 'queue-to-personal-music',
        title: 'Queue to Personal Music',
        contexts: ['page', 'link'],
        documentUrlPatterns: [
          'https://www.youtube.com/watch*',
          'https://youtube.com/watch*',
          'https://m.youtube.com/watch*',
          'https://soundcloud.com/*/*',
          'https://www.soundcloud.com/*/*',
          'https://m.soundcloud.com/*/*'
        ]
      });
      console.log('[Background] Context menu created for YouTube and SoundCloud');
    });

    /**
     * Handle keyboard shortcut command
     */
    chrome.commands.onCommand.addListener((command) => {
      if (command === 'queue-current-video') {
        console.log('[Background] Keyboard shortcut triggered');
        // Send message to active tab to queue current video
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs[0]?.id) {
            chrome.tabs.sendMessage(tabs[0].id, { type: 'QUEUE_CURRENT_VIDEO' });
          }
        });
      }
    });

    /**
     * Handle context menu click
     */
    chrome.contextMenus.onClicked.addListener((info, tab) => {
      if (info.menuItemId === 'queue-to-personal-music') {
        console.log('[Background] Context menu clicked');
        // Send message to the tab to queue current video
        if (tab?.id) {
          chrome.tabs.sendMessage(tab.id, { type: 'QUEUE_CURRENT_VIDEO' });
        }
      }
    });
