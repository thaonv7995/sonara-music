/**
 * UI management for extension buttons and toasts
 */

import {
  BUTTON_ID,
  TOAST_ID,
  FALLBACK_BUTTON_ID,
  BATCH_BUTTON_ID,
  BATCH_MODAL_ID,
  BUTTON_TEXT,
  AVAILABILITY_STATE,
  TOAST_DURATION,
} from '../shared/constants.js';
import { formatStatus } from '../shared/utils.js';

class UIManager {
  constructor() {
    this.currentState = null;
  }

  /**
   * Create and inject button into container
   * @param {HTMLElement} container - Container element
   * @param {Function} onClick - Click handler
   * @returns {HTMLElement} Created button
   */
  createButton(container, onClick) {
    if (document.getElementById(BUTTON_ID)) {
      return document.getElementById(BUTTON_ID);
    }

    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.className = 'personal-music-btn style-scope ytd-menu-renderer';

    // Styling
    Object.assign(button.style, {
      marginLeft: '8px',
      padding: '8px 12px',
      borderRadius: '18px',
      border: '1px solid rgba(255, 255, 255, 0.2)',
      background: 'linear-gradient(135deg, #67BBFF, #7C5CFF)',
      color: '#fff',
      fontSize: '13px',
      fontWeight: '600',
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      transition: 'opacity 0.2s ease',
    });

    // Hover effects
    button.addEventListener('mouseenter', () => {
      button.style.opacity = '0.85';
    });
    button.addEventListener('mouseleave', () => {
      button.style.opacity = '1';
    });

    button.addEventListener('click', onClick);

    container.appendChild(button);
    return button;
  }

  /**
   * Create fallback floating button
   * @param {Function} onClick - Click handler
   * @returns {HTMLElement} Created button
   */
  createFallbackButton(onClick) {
    if (document.getElementById(FALLBACK_BUTTON_ID)) {
      return document.getElementById(FALLBACK_BUTTON_ID);
    }

    const button = document.createElement('button');
    button.id = FALLBACK_BUTTON_ID;
    button.type = 'button';

    // Styling for floating button
    Object.assign(button.style, {
      position: 'fixed',
      bottom: '24px',
      left: '24px',
      zIndex: '2147483646',
      padding: '12px 18px',
      borderRadius: '18px',
      border: 'none',
      background: 'linear-gradient(135deg, #67BBFF, #7C5CFF)',
      color: '#fff',
      fontSize: '14px',
      fontWeight: '600',
      cursor: 'pointer',
      boxShadow: '0 12px 24px rgba(0, 0, 0, 0.28)',
      transform: 'translateZ(0)',
      transition: 'opacity 0.2s ease',
    });

    // Hover effects
    button.addEventListener('mouseenter', () => {
      button.style.opacity = '0.85';
    });
    button.addEventListener('mouseleave', () => {
      button.style.opacity = '1';
    });

    button.addEventListener('click', onClick);

    document.body.appendChild(button);
    return button;
  }

  /**
   * Get all buttons (main and fallback)
   * @returns {HTMLElement[]}
   */
  getAllButtons() {
    return Array.from(document.querySelectorAll(`#${BUTTON_ID}, #${FALLBACK_BUTTON_ID}`));
  }

  /**
   * Remove main button
   */
  removeButton() {
    const existing = document.getElementById(BUTTON_ID);
    if (existing) {
      existing.remove();
    }
  }

  /**
   * Remove fallback button
   */
  removeFallbackButton() {
    const existing = document.getElementById(FALLBACK_BUTTON_ID);
    if (existing) {
      existing.remove();
    }
  }

  /**
   * Set button loading state
   * @param {HTMLElement} button - Button element
   * @param {boolean} loading - Loading state
   */
  setButtonLoading(button, loading) {
    if (!button) return;

    if (loading) {
      button.dataset.loading = 'true';
      button.disabled = true;
      button.textContent = BUTTON_TEXT.LOADING;
    } else {
      delete button.dataset.loading;
      this.updateButton(button);
    }
  }

  /**
   * Update button based on current state
   * @param {HTMLElement} button - Button element
   */
  updateButton(button) {
    if (!button || button.dataset.loading === 'true') return;

    const state = this.currentState;
    if (!state) return;

    switch (state.availabilityState) {
      case AVAILABILITY_STATE.CHECKING:
        button.textContent = BUTTON_TEXT.CHECKING;
        button.disabled = true;
        button.title = 'Checking if this video already exists in Personal Music.';
        break;

      case AVAILABILITY_STATE.EXISTS:
        if (state.lastKnownTrackStatus) {
          button.textContent = `${BUTTON_TEXT.ALREADY_QUEUED} (${formatStatus(state.lastKnownTrackStatus)})`;
        } else {
          button.textContent = BUTTON_TEXT.ALREADY_QUEUED;
        }
        button.disabled = true;
        button.title = state.lastKnownSourceRef
          ? `This video is already stored in Personal Music (${state.lastKnownSourceRef}).`
          : 'This video is already stored in Personal Music.';
        break;

      case AVAILABILITY_STATE.ERROR:
        button.textContent = BUTTON_TEXT.DEFAULT;
        button.disabled = false;
        button.title = 'Unable to verify. Click to queue anyway.';
        break;

      case AVAILABILITY_STATE.READY:
      default:
        button.textContent = BUTTON_TEXT.DEFAULT;
        button.disabled = false;
        button.title = 'Queue this video into Personal Music.';
        break;
    }
  }

  /**
   * Update all buttons
   * @param {Object} state - Current state
   */
  updateAllButtons(state) {
    this.currentState = state;
    const buttons = this.getAllButtons();
    buttons.forEach(button => this.updateButton(button));
  }

  /**
   * Create batch queue button
   * @param {HTMLElement} container - Container element
   * @param {Function} onClick - Click handler
   * @param {number} count - Number of tracks
   * @returns {HTMLElement} Created button
   */
  createBatchButton(container, onClick, count) {
    if (document.getElementById(BATCH_BUTTON_ID)) {
      return document.getElementById(BATCH_BUTTON_ID);
    }

    const button = document.createElement('button');
    button.id = BATCH_BUTTON_ID;
    button.type = 'button';
    button.className = 'personal-music-batch-btn style-scope ytd-menu-renderer';

    // Styling
    Object.assign(button.style, {
      marginLeft: '8px',
      padding: '8px 12px',
      borderRadius: '18px',
      border: '1px solid rgba(255, 255, 255, 0.2)',
      background: 'linear-gradient(135deg, #FF6B9D, #C146FF)',
      color: '#fff',
      fontSize: '13px',
      fontWeight: '600',
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      transition: 'opacity 0.2s ease',
    });

    button.textContent = `${BUTTON_TEXT.BATCH_QUEUE} (${count})`;

    // Hover effects
    button.addEventListener('mouseenter', () => {
      button.style.opacity = '0.85';
    });
    button.addEventListener('mouseleave', () => {
      button.style.opacity = '1';
    });

    button.addEventListener('click', onClick);

    container.appendChild(button);
    return button;
  }

  /**
   * Remove batch button
   */
  removeBatchButton() {
    const existing = document.getElementById(BATCH_BUTTON_ID);
    if (existing) {
      existing.remove();
    }
  }

  /**
   * Create batch queue modal
   * @param {Array} tracks - Array of tracks to queue
   * @param {Function} onConfirm - Confirm callback
   * @param {Function} onCancel - Cancel callback
   */
  createBatchModal(tracks, onConfirm, onCancel) {
    // Remove existing modal if any
    this.removeBatchModal();

    const modal = document.createElement('div');
    modal.id = BATCH_MODAL_ID;

    // Modal styling
    Object.assign(modal.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      width: '100%',
      height: '100%',
      backgroundColor: 'rgba(0, 0, 0, 0.85)',
      zIndex: '2147483647',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      animation: 'fadeIn 0.2s ease',
    });

    const modalContent = document.createElement('div');
    Object.assign(modalContent.style, {
      backgroundColor: '#1a1a2e',
      borderRadius: '16px',
      padding: '24px',
      maxWidth: '600px',
      maxHeight: '80vh',
      overflow: 'auto',
      boxShadow: '0 24px 48px rgba(0, 0, 0, 0.4)',
      color: '#fff',
    });

    modalContent.innerHTML = `
      <h2 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 700;">Batch Queue Playlist</h2>
      <p style="margin: 0 0 16px 0; color: #aaa; font-size: 14px;">
        Found ${tracks.length} tracks in this playlist. Select which ones to queue:
      </p>
      <div id="batch-track-list" style="max-height: 400px; overflow-y: auto; margin-bottom: 20px;">
        ${tracks.map((track, idx) => `
          <div style="display: flex; align-items: center; gap: 12px; padding: 8px; border-bottom: 1px solid #333;">
            <input type="checkbox" id="track-${idx}" checked style="width: 18px; height: 18px; cursor: pointer;">
            <label for="track-${idx}" style="flex: 1; cursor: pointer; font-size: 13px; line-height: 1.4;">
              ${this.escapeHtml(track.title)}
            </label>
          </div>
        `).join('')}
      </div>
      <div style="display: flex; gap: 12px; justify-content: flex-end;">
        <button id="batch-select-all" style="padding: 10px 16px; border-radius: 8px; border: 1px solid #555; background: transparent; color: #fff; cursor: pointer; font-size: 14px; font-weight: 600;">
          Select All
        </button>
        <button id="batch-cancel" style="padding: 10px 16px; border-radius: 8px; border: 1px solid #555; background: transparent; color: #fff; cursor: pointer; font-size: 14px; font-weight: 600;">
          Cancel
        </button>
        <button id="batch-confirm" style="padding: 10px 16px; border-radius: 8px; border: none; background: linear-gradient(135deg, #FF6B9D, #C146FF); color: #fff; cursor: pointer; font-size: 14px; font-weight: 600;">
          Queue Selected
        </button>
      </div>
    `;

    modal.appendChild(modalContent);
    document.body.appendChild(modal);

    // Event listeners
    modal.querySelector('#batch-cancel').addEventListener('click', () => {
      this.removeBatchModal();
      if (onCancel) onCancel();
    });

    modal.querySelector('#batch-select-all').addEventListener('click', (e) => {
      const checkboxes = modal.querySelectorAll('input[type="checkbox"]');
      const allChecked = Array.from(checkboxes).every(cb => cb.checked);
      checkboxes.forEach(cb => cb.checked = !allChecked);
      e.target.textContent = allChecked ? 'Select All' : 'Deselect All';
    });

    modal.querySelector('#batch-confirm').addEventListener('click', () => {
      const selectedTracks = [];
      tracks.forEach((track, idx) => {
        const checkbox = modal.querySelector(`#track-${idx}`);
        if (checkbox && checkbox.checked) {
          selectedTracks.push(track);
        }
      });

      if (selectedTracks.length === 0) {
        this.showToast('Please select at least one track', false);
        return;
      }

      this.removeBatchModal();
      if (onConfirm) onConfirm(selectedTracks);
    });

    // Close on background click
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        this.removeBatchModal();
        if (onCancel) onCancel();
      }
    });
  }

  /**
   * Remove batch modal
   */
  removeBatchModal() {
    const existing = document.getElementById(BATCH_MODAL_ID);
    if (existing) {
      existing.remove();
    }
  }

  /**
   * Escape HTML entities
   * @param {string} text - Text to escape
   * @returns {string}
   */
  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * Show batch progress toast
   * @param {number} current - Current progress
   * @param {number} total - Total count
   */
  showBatchProgress(current, total) {
    this.showToast(`Queueing batch: ${current}/${total}`, true);
  }

  /**
   * Show toast notification
   * @param {string} message - Toast message
   * @param {boolean} success - Success state
   */
  showToast(message, success) {
    let toast = document.getElementById(TOAST_ID);

    if (!toast) {
      toast = document.createElement('div');
      toast.id = TOAST_ID;

      Object.assign(toast.style, {
        position: 'fixed',
        bottom: '24px',
        right: '24px',
        zIndex: '2147483647',
        padding: '12px 18px',
        borderRadius: '14px',
        fontSize: '13px',
        fontWeight: '600',
        boxShadow: '0 12px 24px rgba(0, 0, 0, 0.22)',
        transition: 'opacity 0.2s ease',
        opacity: '0',
      });

      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.style.background = success
      ? 'rgba(58, 199, 138, 0.95)'
      : 'rgba(235, 87, 87, 0.95)';
    toast.style.color = '#0B0D17';
    toast.style.opacity = '1';

    clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      toast.style.opacity = '0';
    }, TOAST_DURATION);
  }
}

// Export singleton instance
export default new UIManager();
