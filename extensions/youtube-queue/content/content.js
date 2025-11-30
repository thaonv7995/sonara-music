/**
 * Content script for Personal Music Extension
 * Orchestrates button injection, API calls, and user interactions
 * Supports multiple platforms (YouTube, SoundCloud) and batch queueing
 */

// Use dynamic imports to work around Chrome Extension ES module limitations
let Platform, PlatformDetector, StateManager, UIManager, AVAILABILITY_STATE, HistoryManager;

(async function () {
  try {
    const [
      platformDetectorModule,
      stateModule,
      uiModule,
      constantsModule,
      historyModule
    ] = await Promise.all([
      import(chrome.runtime.getURL('content/platforms/platform-detector.js')),
      import(chrome.runtime.getURL('content/state.js')),
      import(chrome.runtime.getURL('content/ui.js')),
      import(chrome.runtime.getURL('shared/constants.js')),
      import(chrome.runtime.getURL('shared/history-manager.js'))
    ]);

    PlatformDetector = platformDetectorModule.default;
    StateManager = stateModule.default;
    UIManager = uiModule.default;
    AVAILABILITY_STATE = constantsModule.AVAILABILITY_STATE;
    HistoryManager = historyModule.default;

    // Detect current platform
    Platform = PlatformDetector.detect();

    if (!Platform) {
      console.log('[Personal Music Extension] Unsupported platform:', window.location.hostname);
      return;
    }

    console.log(`[Personal Music Extension] Content script loaded on ${Platform.name}:`, window.location.href);

    // Initialize after modules are loaded
    initialize();
  } catch (error) {
    console.error('[Personal Music Extension] Failed to load modules:', error);
  }
})();

// Initialize
let intervalAttempts = 0;
let intervalId;

function initialize() {
  /**
   * Check if track exists in Personal Music
   */
  async function checkExistingTrack(force = false) {
    if (!Platform.isEligiblePage()) {
      StateManager.reset();
      return;
    }

    const url = window.location.href.split('#')[0];
    if (!url) return;

    // Skip if already checked this URL
    if (!force && url === StateManager.getState().lastCheckedUrl &&
      StateManager.getState().availabilityState !== AVAILABILITY_STATE.CHECKING) {
      return;
    }

    // Skip if check is already in flight for this URL
    if (!force && StateManager.isCheckInFlight() && StateManager.getState().currentCheckUrl === url) {
      return;
    }

    // Start checking
    StateManager.setCheckedUrl(url);
    StateManager.setAvailabilityState(AVAILABILITY_STATE.CHECKING);

    const checkPromise = (async () => {
      try {
        // Use background script for API call to avoid CORS issues
        const response = await chrome.runtime.sendMessage({
          type: 'CHECK_TRACK',
          url: url,
        });

        if (!response.success) {
          throw new Error(response.error || 'Check failed');
        }

        const { result } = response;

        if (result.exists) {
          StateManager.setTrackInfo({
            status: result.status,
            sourceRef: result.sourceRef,
          });
          StateManager.setAvailabilityState(AVAILABILITY_STATE.EXISTS);
        } else {
          StateManager.setTrackInfo({});
          StateManager.setAvailabilityState(AVAILABILITY_STATE.READY);
        }
      } catch (error) {
        console.error('[Personal Music Extension] Failed to verify existing track', error);
        StateManager.setTrackInfo({});
        StateManager.setAvailabilityState(AVAILABILITY_STATE.ERROR);
      } finally {
        StateManager.clearCheckInFlight();
      }
    })();

    StateManager.setCheckInFlight(checkPromise);
    await checkPromise;
  }

  /**
   * Queue a single track
   */
  async function queueTrack(payload, saveToHistory = true) {
    try {
      // Use background script for API call
      const response = await chrome.runtime.sendMessage({
        type: 'QUEUE_VIDEO',
        payload: payload,
      });

      if (!response.success) {
        throw new Error(response.error || 'Queue failed');
      }

      const { data } = response;

      // Save to history
      if (saveToHistory) {
        let thumbnail = null;
        let videoId = '';

        if (Platform.getThumbnail) {
          thumbnail = Platform.getThumbnail();
        }
        if (Platform.getVideoId) {
          videoId = Platform.getVideoId() || '';
        } else if (Platform.getTrackId) {
          videoId = Platform.getTrackId() || '';
        }

        await HistoryManager.addEntry({
          url: payload.url,
          title: payload.title,
          videoId: videoId,
          thumbnail: thumbnail,
          status: data.status || 'queued',
        });
      }

      // Increment session queue counter
      if (data.status !== 'already_queued') {
        chrome.storage.sync.get({ 'personalMusicSessionQueues': 0 }, (result) => {
          const newCount = (result.personalMusicSessionQueues || 0) + 1;
          chrome.storage.sync.set({ 'personalMusicSessionQueues': newCount });
        });
      }

      return { success: true, data };
    } catch (error) {
      console.error('[Personal Music Extension] Failed to queue track', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Queue the current video/track
   */
  async function queueCurrentVideo(button) {
    if (button.dataset.loading === 'true') return;

    const payload = Platform.buildPayload();
    if (!payload) {
      UIManager.showToast('Track URL not detected.', false);
      return;
    }

    UIManager.setButtonLoading(button, true);

    try {
      const result = await queueTrack(payload, true);

      if (!result.success) {
        throw new Error(result.error || 'Queue failed');
      }

      const { data } = result;
      const statusLabel = data.status === 'already_queued'
        ? 'Already queued'
        : data.status === 'requeued'
          ? 'Requeued'
          : 'Queued';

      UIManager.showToast(`${statusLabel} for ingestion`, true);

      // Recheck track status
      await checkExistingTrack(true);
    } catch (error) {
      console.error('[Personal Music Extension] Failed to queue track', error);
      StateManager.setAvailabilityState(AVAILABILITY_STATE.ERROR);

      // Better error message for user
      let userMessage = 'Failed to queue track.';
      if (error.message.includes('Session expired') || error.message.includes('401')) {
        userMessage = 'Session expired. Please click extension icon to login.';
      } else if (error.message.includes('NetworkError') || error.message.includes('fetch')) {
        userMessage = 'Network error. Please check connection.';
      }

      UIManager.showToast(userMessage, false);
    } finally {
      UIManager.setButtonLoading(button, false);
    }
  }

  /**
   * Batch queue multiple tracks
   */
  async function batchQueueTracks(tracks) {
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];

      // Build payload for each track
      const payload = {
        url: track.url,
        title: track.title,
        note: `Batch queued from ${Platform.name} playlist via browser extension at ${new Date().toISOString()}`,
        license: 'personal',
      };

      // Show progress
      UIManager.showBatchProgress(i + 1, tracks.length);

      const result = await queueTrack(payload, true);

      if (result.success) {
        successCount++;
      } else {
        failCount++;
      }

      // Small delay between requests to avoid overwhelming the API
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    // Show final result
    if (failCount === 0) {
      UIManager.showToast(`✓ Queued all ${successCount} tracks successfully`, true);
    } else {
      UIManager.showToast(`Queued ${successCount} tracks, ${failCount} failed`, successCount > 0);
    }

    // Recheck after batch
    await checkExistingTrack(true);
  }

  /**
   * Handle batch queue button click
   */
  function handleBatchQueue() {
    if (!Platform.getPlaylistTracks) {
      UIManager.showToast('Batch queueing not supported on this platform', false);
      return;
    }

    const tracks = Platform.getPlaylistTracks();

    if (tracks.length === 0) {
      UIManager.showToast('No playlist tracks found', false);
      return;
    }

    // Show modal for track selection
    UIManager.createBatchModal(
      tracks,
      async (selectedTracks) => {
        await batchQueueTracks(selectedTracks);
      },
      () => {
        console.log('[Personal Music Extension] Batch queue cancelled');
      }
    );
  }

  /**
   * Ensure buttons are injected (single queue + batch queue if playlist)
   */
  function ensureButton() {
    if (!Platform.isEligiblePage()) {
      StateManager.reset();
      UIManager.removeButton();
      UIManager.removeFallbackButton();
      UIManager.removeBatchButton();
      return;
    }

    const container = Platform.findButtonContainer();

    if (!container) {
      console.log('[Personal Music Extension] No container found, using fallback');
      // Use fallback floating button
      if (!document.getElementById('personal-music-queue-floating')) {
        UIManager.createFallbackButton(() => {
          const buttons = UIManager.getAllButtons();
          if (buttons.length > 0) {
            queueCurrentVideo(buttons[buttons.length - 1]);
          }
        });
        checkExistingTrack();
      }
      return;
    }

    console.log('[Personal Music Extension] Container found, injecting button');

    // Container found, use normal button
    if (!document.getElementById('personal-music-queue-button')) {
      UIManager.removeButton();
      UIManager.createButton(container, (event) => {
        queueCurrentVideo(event.target);
      });
      UIManager.removeFallbackButton();
      checkExistingTrack();
    }

    // Add batch button if on playlist page
    if (Platform.isPlaylistPage && Platform.isPlaylistPage() && Platform.getPlaylistTracks) {
      if (!document.getElementById('personal-music-batch-queue-button')) {
        const tracks = Platform.getPlaylistTracks();
        if (tracks.length > 0) {
          UIManager.removeBatchButton();
          UIManager.createBatchButton(container, handleBatchQueue, tracks.length);
        }
      }
    } else {
      UIManager.removeBatchButton();
    }
  }

  /**
   * Handle navigation events
   */
  function handleNavigation(type) {
    if (type === 'start') {
      StateManager.reset();
      UIManager.removeButton();
      UIManager.removeFallbackButton();
    } else if (type === 'finish') {
      ensureButton();
      checkExistingTrack(true);
    }
  }

  // Subscribe to state changes
  StateManager.subscribe((state) => {
    UIManager.updateAllButtons(state);
  });

  // Setup platform-specific event listeners
  Platform.setupEventListeners(handleNavigation);

  // Observe DOM changes
  const observer = new MutationObserver(() => {
    ensureButton();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });

  // Periodic check for button injection (first 10 seconds)
  intervalId = setInterval(() => {
    ensureButton();
    intervalAttempts += 1;
    if (intervalAttempts > 25) {
      clearInterval(intervalId);
    }
  }, 400);

  // Listen for messages from background script (keyboard shortcut, context menu)
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'QUEUE_CURRENT_VIDEO') {
      console.log('[Personal Music Extension] Queue command received');

      if (!Platform.isEligiblePage()) {
        UIManager.showToast('Not on a track page', false);
        return;
      }

      // Find existing button or queue directly
      const buttons = UIManager.getAllButtons();
      if (buttons.length > 0) {
        queueCurrentVideo(buttons[0]);
      } else {
        // No button exists, queue directly without UI
        const payload = Platform.buildPayload();
        if (payload) {
          queueTrack(payload, true).then(async result => {
            if (result.success) {
              UIManager.showToast('Queued for ingestion', true);
              checkExistingTrack(true);
            } else {
              UIManager.showToast('Failed to queue track', false);
            }
          });
        } else {
          UIManager.showToast('Track URL not detected', false);
        }
      }
    }
  });

  // Initial setup
  ensureButton();
  checkExistingTrack(true);
}
