/**
 * State management for extension
 */

import { AVAILABILITY_STATE } from '../shared/constants.js';

class StateManager {
  constructor() {
    this.availabilityState = AVAILABILITY_STATE.CHECKING;
    this.lastCheckedUrl = null;
    this.lastKnownTrackStatus = null;
    this.lastKnownSourceRef = null;
    this.currentCheckUrl = null;
    this.checkInFlight = null;
    this.listeners = new Set();
  }

  /**
   * Get current state
   * @returns {Object}
   */
  getState() {
    return {
      availabilityState: this.availabilityState,
      lastCheckedUrl: this.lastCheckedUrl,
      lastKnownTrackStatus: this.lastKnownTrackStatus,
      lastKnownSourceRef: this.lastKnownSourceRef,
    };
  }

  /**
   * Set availability state and notify listeners
   * @param {string} state - New state
   */
  setAvailabilityState(state) {
    if (this.availabilityState !== state) {
      this.availabilityState = state;
      this.notifyListeners();
    }
  }

  /**
   * Update track info
   * @param {Object} info - Track information
   */
  setTrackInfo(info) {
    this.lastKnownTrackStatus = info.status || null;
    this.lastKnownSourceRef = info.sourceRef || null;
    this.notifyListeners();
  }

  /**
   * Reset state
   */
  reset() {
    this.availabilityState = AVAILABILITY_STATE.CHECKING;
    this.lastCheckedUrl = null;
    this.lastKnownTrackStatus = null;
    this.lastKnownSourceRef = null;
    this.currentCheckUrl = null;
    this.checkInFlight = null;
    this.notifyListeners();
  }

  /**
   * Subscribe to state changes
   * @param {Function} listener - Callback function
   * @returns {Function} Unsubscribe function
   */
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Notify all listeners of state change
   */
  notifyListeners() {
    const state = this.getState();
    this.listeners.forEach(listener => listener(state));
  }

  /**
   * Set check in flight
   * @param {Promise} promise - Check promise
   */
  setCheckInFlight(promise) {
    this.checkInFlight = promise;
  }

  /**
   * Get check in flight status
   * @returns {boolean}
   */
  isCheckInFlight() {
    return this.checkInFlight !== null;
  }

  /**
   * Clear check in flight
   */
  clearCheckInFlight() {
    this.checkInFlight = null;
  }

  /**
   * Update checked URL
   * @param {string} url - URL that was checked
   */
  setCheckedUrl(url) {
    this.lastCheckedUrl = url;
    this.currentCheckUrl = url;
  }
}

// Export singleton instance
export default new StateManager();
