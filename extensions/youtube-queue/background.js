/**
 * Background service worker for Personal Music Extension
 */

import ApiClient from './shared/api-client.js';

console.log('[Background] Service worker initialized');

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
      .then(response => {
        if (response.ok) {
          return response.json().then(data => ({
            exists: true,
            status: data.status,
            sourceRef: data.sourceRef,
          }));
        } else if (response.status === 404) {
          return { exists: false };
        } else {
          throw new Error(`API responded with ${response.status}`);
        }
      })
      .then(result => {
        sendResponse({ success: true, result });
      })
      .catch(error => {
        console.error('[Background] Check track failed:', error);
        sendResponse({ success: false, error: error.message });
      });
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

// Listen for extension installation
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('[Background] Extension installed, opening options page');
    chrome.runtime.openOptionsPage();
  } else if (details.reason === 'update') {
    console.log('[Background] Extension updated to version', chrome.runtime.getManifest().version);
  }
});
