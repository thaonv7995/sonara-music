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
    const selectors = [
      // Primary selectors for watch pages (Modern UI)
      '#top-level-buttons-computed',
      'ytd-watch-metadata #top-level-buttons-computed',
      'ytd-watch-metadata #actions #top-level-buttons-computed',
      'ytd-watch-metadata #actions-inner #top-level-buttons-computed',

      // Selectors for Mix/Playlist pages
      'ytd-playlist-panel-renderer #top-level-buttons-computed',
      'ytd-playlist-panel-renderer #actions #top-level-buttons-computed',

      // Legacy / Alternative layouts
      'ytd-watch-flexy #top-level-buttons-computed',
      'ytd-watch-flexy #actions #top-level-buttons-computed',
      '#menu-container #top-level-buttons-computed',

      // Fallback to broader containers if specific button lists aren't found
      'ytd-watch-metadata #actions-inner',
      'ytd-watch-metadata #actions',
      '#actions-inner',
      '#actions',
      '#menu-container #actions',
    ];

    for (const selector of selectors) {
      const elements = document.querySelectorAll(selector);
      for (const element of elements) {
        // Check if element is visible (has dimensions and is in the document flow)
        if (element && element.offsetParent !== null) {
          console.log(`[YouTube Platform] Found visible container: ${selector}`);
          return element;
        }
      }
    }

    console.log('[YouTube Platform] No visible button container found');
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
   * Get thumbnail URL
   * @returns {string|null}
   */
  static getThumbnail() {
    const videoId = this.getVideoId();
    return videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : null;
  }

  /**
   * Check if current page is a playlist page
   * @returns {boolean}
   */
  static isPlaylistPage() {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.has('list');
  }

  /**
   * Get playlist ID from URL
   * @returns {string|null}
   */
  static getPlaylistId() {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get('list');
  }

  /**
   * Detect playlist tracks from YouTube playlist
   * @returns {Array<{url: string, title: string, videoId: string, thumbnail: string}>}
   */
  static getPlaylistTracks() {
    if (!this.isPlaylistPage()) return [];

    const tracks = [];
    const playlistId = this.getPlaylistId();

    // Find playlist items in the DOM
    const playlistItems = document.querySelectorAll('ytd-playlist-panel-video-renderer, ytd-playlist-video-renderer');

    playlistItems.forEach(item => {
      try {
        // Get video ID
        const videoIdMatch = item.querySelector('a')?.href?.match(/[?&]v=([^&]+)/);
        const videoId = videoIdMatch ? videoIdMatch[1] : null;

        if (!videoId) return;

        // Get title
        const title = item.querySelector('#video-title')?.textContent?.trim()
          || item.querySelector('.title')?.textContent?.trim()
          || 'Unknown Title';

        // Build URL
        const url = `https://www.youtube.com/watch?v=${videoId}`;
        const thumbnail = `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

        tracks.push({
          url,
          title,
          videoId,
          thumbnail,
        });
      } catch (error) {
        console.warn('[YouTube Platform] Failed to parse playlist item:', error);
      }
    });

    return tracks;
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
