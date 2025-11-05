/**
 * Content script for Personal Music Extension
 * Orchestrates button injection, API calls, and user interactions
 */

// Use dynamic imports to work around Chrome Extension ES module limitations
let YouTubePlatform, StateManager, UIManager, AVAILABILITY_STATE, HistoryManager;

(async function() {
  try {
    const [
      youtubeModule,
      stateModule,
      uiModule,
      constantsModule,
      historyModule
    ] = await Promise.all([
      import(chrome.runtime.getURL('content/platforms/youtube.js')),
      import(chrome.runtime.getURL('content/state.js')),
      import(chrome.runtime.getURL('content/ui.js')),
      import(chrome.runtime.getURL('shared/constants.js')),
      import(chrome.runtime.getURL('shared/history-manager.js'))
    ]);

    YouTubePlatform = youtubeModule.default;
    StateManager = stateModule.default;
    UIManager = uiModule.default;
    AVAILABILITY_STATE = constantsModule.AVAILABILITY_STATE;
    HistoryManager = historyModule.default;

    console.log('[Personal Music Extension] Content script loaded on', window.location.href);
    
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
    if (!YouTubePlatform.isEligiblePage()) {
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
   * Queue the current video
   */
  async function queueCurrentVideo(button) {
    if (button.dataset.loading === 'true') return;

    const payload = YouTubePlatform.buildPayload();
    if (!payload) {
      UIManager.showToast('Video URL not detected.', false);
      return;
    }

    UIManager.setButtonLoading(button, true);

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
      const statusLabel = data.status === 'already_queued'
        ? 'Already queued'
        : data.status === 'requeued'
          ? 'Requeued'
          : 'Queued';

      UIManager.showToast(`${statusLabel} for ingestion`, true);

      // Save to history
      const videoId = YouTubePlatform.getVideoId();
      const thumbnail = videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : null;
      await HistoryManager.addEntry({
        url: payload.url,
        title: payload.title,
        videoId: videoId || '',
        thumbnail: thumbnail,
        status: data.status || 'queued',
      });

      // Increment session queue counter
      if (data.status !== 'already_queued') {
        chrome.storage.sync.get({ 'personalMusicSessionQueues': 0 }, (result) => {
          const newCount = (result.personalMusicSessionQueues || 0) + 1;
          chrome.storage.sync.set({ 'personalMusicSessionQueues': newCount });
        });
      }

      // Recheck track status
      await checkExistingTrack(true);
    } catch (error) {
      console.error('[Personal Music Extension] Failed to queue video', error);
      StateManager.setAvailabilityState(AVAILABILITY_STATE.ERROR);
      UIManager.showToast('Failed to queue video. Check console for details.', false);
    } finally {
      UIManager.setButtonLoading(button, false);
    }
  }

  /**
   * Ensure button is injected
   */
  function ensureButton() {
    if (!YouTubePlatform.isEligiblePage()) {
      StateManager.reset();
      UIManager.removeButton();
      UIManager.removeFallbackButton();
      return;
    }

    const container = YouTubePlatform.findButtonContainer();

    if (!container) {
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

    // Container found, use normal button
    if (!document.getElementById('personal-music-queue-button')) {
      UIManager.removeButton();
      UIManager.createButton(container, (event) => {
        queueCurrentVideo(event.target);
      });
      UIManager.removeFallbackButton();
      checkExistingTrack();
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
  YouTubePlatform.setupEventListeners(handleNavigation);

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

      if (!YouTubePlatform.isEligiblePage()) {
        UIManager.showToast('Not on a video page', false);
        return;
      }

      // Find existing button or create temporary one
      const buttons = UIManager.getAllButtons();
      if (buttons.length > 0) {
        queueCurrentVideo(buttons[0]);
      } else {
        // No button exists, queue directly without UI
        const payload = YouTubePlatform.buildPayload();
        if (payload) {
          chrome.runtime.sendMessage({
            type: 'QUEUE_VIDEO',
            payload: payload,
          }).then(async response => {
            if (response.success) {
              UIManager.showToast('Queued for ingestion', true);

              // Save to history
              const videoId = YouTubePlatform.getVideoId();
              const thumbnail = videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : null;
              await HistoryManager.addEntry({
                url: payload.url,
                title: payload.title,
                videoId: videoId || '',
                thumbnail: thumbnail,
                status: response.data?.status || 'queued',
              });

              checkExistingTrack(true);
            } else {
              UIManager.showToast('Failed to queue video', false);
            }
          });
        } else {
          UIManager.showToast('Video URL not detected', false);
        }
      }
    }
  });

  // Initial setup
  ensureButton();
  checkExistingTrack(true);
}
