/**
 * History Manager for Personal Music Extension
 * Manages queue history storage and statistics
 */

import { getStorageValue, setStorageValue } from './utils.js';

const STORAGE_KEY = 'personalMusicQueueHistory';
const MAX_HISTORY_ENTRIES = 100;

class HistoryManager {
  constructor() {
    this.history = [];
    this.initialized = false;
  }

  /**
   * Initialize history manager
   */
  async init() {
    if (this.initialized) return;

    try {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      this.history = result[STORAGE_KEY] || [];
      this.initialized = true;
      console.log('[History Manager] Initialized with', this.history.length, 'entries');
    } catch (error) {
      console.error('[History Manager] Failed to initialize:', error);
      this.history = [];
      this.initialized = true;
    }
  }

  /**
   * Add entry to queue history
   * @param {Object} entry - History entry
   * @param {string} entry.url - Video URL
   * @param {string} entry.title - Video title
   * @param {string} entry.videoId - Video ID
   * @param {string} entry.thumbnail - Thumbnail URL (optional)
   * @param {string} entry.status - Queue status (queued, already_queued, requeued)
   */
  async addEntry(entry) {
    await this.init();

    const historyEntry = {
      id: Date.now().toString(),
      url: entry.url,
      title: entry.title,
      videoId: entry.videoId,
      thumbnail: entry.thumbnail || null,
      status: entry.status || 'queued',
      timestamp: Date.now(),
    };

    // Add to beginning of array
    this.history.unshift(historyEntry);

    // Keep only last MAX_HISTORY_ENTRIES
    if (this.history.length > MAX_HISTORY_ENTRIES) {
      this.history = this.history.slice(0, MAX_HISTORY_ENTRIES);
    }

    // Save to storage
    await chrome.storage.local.set({ [STORAGE_KEY]: this.history });

    console.log('[History Manager] Added entry:', historyEntry.title);
  }

  /**
   * Get queue history
   * @param {number} limit - Maximum number of entries to return
   * @returns {Array} History entries
   */
  async getHistory(limit = 50) {
    await this.init();
    return this.history.slice(0, limit);
  }

  /**
   * Get all history
   * @returns {Array} All history entries
   */
  async getAllHistory() {
    await this.init();
    return this.history;
  }

  /**
   * Clear all history
   */
  async clearHistory() {
    this.history = [];
    await chrome.storage.local.set({ [STORAGE_KEY]: [] });
    console.log('[History Manager] History cleared');
  }

  /**
   * Get statistics
   * @returns {Object} Statistics object
   */
  async getStats() {
    await this.init();

    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;
    const sevenDays = 7 * oneDay;
    const thirtyDays = 30 * oneDay;

    const stats = {
      total: this.history.length,
      last24h: 0,
      last7days: 0,
      last30days: 0,
      successCount: 0,
      alreadyQueuedCount: 0,
      requeuedCount: 0,
    };

    this.history.forEach(entry => {
      const age = now - entry.timestamp;

      if (age <= oneDay) stats.last24h++;
      if (age <= sevenDays) stats.last7days++;
      if (age <= thirtyDays) stats.last30days++;

      if (entry.status === 'queued') stats.successCount++;
      else if (entry.status === 'already_queued') stats.alreadyQueuedCount++;
      else if (entry.status === 'requeued') stats.requeuedCount++;
    });

    return stats;
  }

  /**
   * Get entry by ID
   * @param {string} id - Entry ID
   * @returns {Object|null} History entry
   */
  async getEntryById(id) {
    await this.init();
    return this.history.find(entry => entry.id === id) || null;
  }

  /**
   * Delete entry by ID
   * @param {string} id - Entry ID
   */
  async deleteEntry(id) {
    await this.init();
    this.history = this.history.filter(entry => entry.id !== id);
    await chrome.storage.local.set({ [STORAGE_KEY]: this.history });
    console.log('[History Manager] Deleted entry:', id);
  }
}

// Export singleton instance
export default new HistoryManager();
