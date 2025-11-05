/**
 * Platform detector - automatically detects current platform
 */

import YouTubePlatform from './youtube.js';
import SoundCloudPlatform from './soundcloud.js';

export class PlatformDetector {
  static platforms = [YouTubePlatform, SoundCloudPlatform];

  /**
   * Detect current platform
   * @returns {Object|null} Platform class or null
   */
  static detect() {
    const hostname = window.location.hostname;

    for (const Platform of this.platforms) {
      if (Platform.matches.some(match => hostname.includes(match))) {
        return Platform;
      }
    }

    return null;
  }

  /**
   * Get all supported platforms
   * @returns {Array<Object>}
   */
  static getSupportedPlatforms() {
    return this.platforms;
  }
}

export default PlatformDetector;
