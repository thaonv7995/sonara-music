/**
 * UI management for extension buttons and toasts
 */

import {
  BUTTON_ID,
  TOAST_ID,
  FALLBACK_BUTTON_ID,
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
