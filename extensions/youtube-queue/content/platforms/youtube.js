/**
 * YouTube platform integration
 */

export class YouTubePlatform {
  static name = 'YouTube';
  static matches = ['youtube.com', 'm.youtube.com', 'www.youtube.com'];

  /**
   * Check if current page is eligible for queueing
   * @returns {boolean}
   */
  static isEligiblePage() {
    const path = window.location.pathname;
    return path.startsWith('/watch') || path.startsWith('/shorts/');
  }

  /**
   * Find the button container in YouTube's DOM
   * @returns {HTMLElement|null}
   */
  static findButtonContainer() {
    const candidates = [
      // Primary selectors for watch pages
      document.querySelector('#top-level-buttons-computed'),
      document.querySelector('ytd-watch-flexy #top-level-buttons-computed'),
      document.querySelector('ytd-watch-flexy #actions-inner #top-level-buttons-computed'),
      document.querySelector('ytd-watch-metadata #top-level-buttons-computed'),
      document.querySelector('ytd-watch-metadata #actions-inner #top-level-buttons-computed'),
      document.querySelector('ytd-menu-renderer #top-level-buttons-computed'),

      // Fallback selectors
      document.querySelector('ytd-watch-metadata #actions-inner'),
      document.querySelector('ytd-watch-metadata #flexible-item-buttons'),
      document.querySelector('#actions-inner'),
      document.querySelector('div#top-row #actions-inner #top-level-buttons-computed'),

      // More specific selectors
      document.querySelector('ytd-watch-flexy #actions #top-level-buttons-computed'),
      document.querySelector('ytd-watch-flexy #actions-inner'),
      document.querySelector('ytd-watch-metadata #actions'),
      document.querySelector('#actions'),
      document.querySelector('#info #actions'),

      // Playlist-specific selectors
      document.querySelector('ytd-playlist-panel-renderer #top-level-buttons-computed'),
      document.querySelector('ytd-playlist-panel-renderer #actions-inner'),

      // General fallback selectors
      document.querySelector('#primary-inner #actions'),
      document.querySelector('#primary #actions'),
      document.querySelector('#menu-container #top-level-buttons-computed'),
      document.querySelector('#menu-container #actions'),
      document.querySelector('#below #actions'),
      document.querySelector('#below #menu-container'),
    ];

    for (const candidate of candidates) {
      if (candidate) return candidate;
    }

    return null;
  }

  /**
   * Build payload for queueing
   * @returns {Object|null}
   */
  static buildPayload() {
    const url = window.location.href.split('#')[0];
    if (!url) return null;

    // Try to get title from different selectors
    const title = document.querySelector('h1.title yt-formatted-string')?.textContent
      || document.querySelector('ytd-watch-metadata h1')?.textContent
      || document.title.replace(/\s+-\s+YouTube$/, '');

    return {
      url,
      title: title?.trim() || 'Unknown Title',
      note: `Queued from YouTube via browser extension at ${new Date().toISOString()}`,
      license: 'personal',
    };
  }

  /**
   * Get video ID from URL
   * @returns {string|null}
   */
  static getVideoId() {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get('v');
  }

  /**
   * Setup YouTube-specific event listeners
   * @param {Function} onNavigate - Navigation callback
   */
  static setupEventListeners(onNavigate) {
    // YouTube SPA navigation events
    window.addEventListener('yt-navigate-start', () => {
      onNavigate('start');
    });

    window.addEventListener('yt-navigate-finish', () => {
      onNavigate('finish');
    });
  }
}

export default YouTubePlatform;
