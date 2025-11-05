/**
 * SoundCloud platform integration
 */

export class SoundCloudPlatform {
  static name = 'SoundCloud';
  static matches = ['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com'];

  /**
   * Check if current page is eligible for queueing
   * @returns {boolean}
   */
  static isEligiblePage() {
    const path = window.location.pathname;
    // SoundCloud track URLs: /artist/track-name
    // Exclude: /discover, /you, /stream, /search, /upload
    const excludedPaths = ['/discover', '/you', '/stream', '/search', '/upload', '/messages', '/settings'];

    if (excludedPaths.some(excluded => path.startsWith(excluded))) {
      return false;
    }

    // Check if it's a track page (has at least 2 path segments)
    const pathSegments = path.split('/').filter(s => s.length > 0);
    return pathSegments.length >= 2;
  }

  /**
   * Check if current page is a playlist/set page
   * @returns {boolean}
   */
  static isPlaylistPage() {
    return window.location.pathname.includes('/sets/');
  }

  /**
   * Find the button container in SoundCloud's DOM
   * @returns {HTMLElement|null}
   */
  static findButtonContainer() {
    const candidates = [
      // Main track page actions
      document.querySelector('.soundActions'),
      document.querySelector('.sound__soundActions'),
      document.querySelector('.listenEngagement'),
      document.querySelector('.sound__actions'),
      document.querySelector('[class*="soundActions"]'),

      // Action buttons container
      document.querySelector('.sc-button-group'),
      document.querySelector('[class*="soundBadge__actions"]'),
      document.querySelector('[class*="listenEngagement__footer"]'),

      // Fallback to any action container
      document.querySelector('[class*="Actions"]'),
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
    const url = window.location.href.split('?')[0].split('#')[0];
    if (!url) return null;

    // Try to get title from different selectors
    let title = null;

    // Try meta tags first (most reliable)
    const metaTitle = document.querySelector('meta[property="og:title"]')?.content
      || document.querySelector('meta[name="twitter:title"]')?.content;

    if (metaTitle) {
      title = metaTitle;
    } else {
      // Fallback to DOM selectors
      title = document.querySelector('.soundTitle__title')?.textContent
        || document.querySelector('[class*="soundTitle__title"]')?.textContent
        || document.querySelector('h1')?.textContent
        || document.title.replace(/\s+by\s+.*\s+\|\s+Free.*$/, '').replace(/\s+\|\s+SoundCloud$/, '');
    }

    return {
      url,
      title: title?.trim() || 'Unknown Title',
      note: `Queued from SoundCloud via browser extension at ${new Date().toISOString()}`,
      license: 'personal',
    };
  }

  /**
   * Get track ID from URL
   * @returns {string|null}
   */
  static getTrackId() {
    const pathSegments = window.location.pathname.split('/').filter(s => s.length > 0);
    return pathSegments.length >= 2 ? pathSegments[pathSegments.length - 1] : null;
  }

  /**
   * Get thumbnail URL
   * @returns {string|null}
   */
  static getThumbnail() {
    // Try to get artwork from meta tags
    const artwork = document.querySelector('meta[property="og:image"]')?.content
      || document.querySelector('meta[name="twitter:image"]')?.content;

    if (artwork) {
      // SoundCloud artwork URLs can be large, try to get smaller version
      return artwork.replace(/-(original|t500x500)\./, '-t200x200.');
    }

    // Fallback to any visible artwork
    const artworkImg = document.querySelector('.sc-artwork')?.querySelector('img')?.src
      || document.querySelector('[class*="artwork"]')?.querySelector('img')?.src;

    return artworkImg || null;
  }

  /**
   * Detect playlist tracks
   * @returns {Array<{url: string, title: string}>}
   */
  static getPlaylistTracks() {
    if (!this.isPlaylistPage()) return [];

    const tracks = [];

    // Try to find track list items
    const trackElements = document.querySelectorAll('[class*="trackItem"], [class*="soundList__item"], .trackList__item');

    trackElements.forEach(trackEl => {
      const link = trackEl.querySelector('a[href*="/"]');
      const title = trackEl.querySelector('[class*="trackItem__title"], [class*="soundTitle"]')?.textContent?.trim();

      if (link && title) {
        const fullUrl = link.href.startsWith('http') ? link.href : `https://soundcloud.com${link.getAttribute('href')}`;
        tracks.push({
          url: fullUrl.split('?')[0].split('#')[0],
          title: title,
        });
      }
    });

    return tracks;
  }

  /**
   * Setup SoundCloud-specific event listeners
   * @param {Function} onNavigate - Navigation callback
   */
  static setupEventListeners(onNavigate) {
    // SoundCloud uses history API for navigation
    let lastUrl = window.location.href;

    const checkUrlChange = () => {
      const currentUrl = window.location.href;
      if (currentUrl !== lastUrl) {
        onNavigate('start');
        lastUrl = currentUrl;

        // Wait for DOM to update
        setTimeout(() => {
          onNavigate('finish');
        }, 500);
      }
    };

    // Listen to popstate (back/forward)
    window.addEventListener('popstate', checkUrlChange);

    // Poll for URL changes (SoundCloud SPA)
    setInterval(checkUrlChange, 1000);
  }
}

export default SoundCloudPlatform;
