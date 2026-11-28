/**
 * Audio utilities for handling gapless playback and crossfade
 */
export class AudioCrossfader {
    constructor() {
        this.audioContext = null;
        this.currentSource = null;
        this.nextSource = null;
        this.currentGain = null;
        this.nextGain = null;
        this.fadeInDuration = 2; // default 2 seconds
        this.fadeOutDuration = 2; // default 2 seconds
        this.isCrossfading = false;
        this.preloadThreshold = 15; // seconds before end to preload next track
        // Create audio context on first user interaction to comply with browser policies
        const initializeContext = () => {
            if (!this.audioContext) {
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            }
            document.removeEventListener('click', initializeContext);
            document.removeEventListener('touchstart', initializeContext);
        };
        document.addEventListener('click', initializeContext);
        document.addEventListener('touchstart', initializeContext);
    }
    /**
     * Set up audio nodes for the current playing track
     * @param audioElement The currently playing audio element
     */
    setupCurrentTrack(audioElement) {
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }
        // Disconnect any existing sources
        if (this.currentSource) {
            this.currentSource.disconnect();
        }
        if (this.currentGain) {
            this.currentGain.disconnect();
        }
        // Create new audio source and gain nodes
        this.currentSource = this.audioContext.createMediaElementSource(audioElement);
        this.currentGain = this.audioContext.createGain();
        // Connect nodes
        this.currentSource.connect(this.currentGain);
        this.currentGain.connect(this.audioContext.destination);
        // Set initial gain to 1 (full volume)
        this.currentGain.gain.value = 1;
    }
    /**
     * Prepare the next track for gapless playback or crossfade
     * @param nextAudioElement The audio element for the next track
     */
    preloadNextTrack(nextAudioElement) {
        if (!this.audioContext)
            return;
        // Create source and gain nodes for next track
        this.nextSource = this.audioContext.createMediaElementSource(nextAudioElement);
        this.nextGain = this.audioContext.createGain();
        // Connect nodes
        this.nextSource.connect(this.nextGain);
        this.nextGain.connect(this.audioContext.destination);
        // Set initial gain to 0 (muted)
        this.nextGain.gain.value = 0;
        // Preload audio by loading metadata
        nextAudioElement.preload = 'metadata';
    }
    /**
     * Check if it's time to preload the next track
     * @param currentTime Current playback position in seconds
     * @param duration Total duration of current track in seconds
     * @returns boolean indicating if preload should start
     */
    shouldPreloadNext(currentTime, duration) {
        return duration - currentTime <= this.preloadThreshold;
    }
    /**
     * Perform crossfade between current and next track
     * @param nextAudioElement The audio element for the next track
     * @param options Crossfade options
     */
    crossfade(nextAudioElement, options = {}) {
        if (!this.audioContext || !this.currentGain || !this.nextGain || this.isCrossfading)
            return;
        this.isCrossfading = true;
        const fadeOut = options.fadeOutDuration || this.fadeOutDuration;
        const fadeIn = options.fadeInDuration || this.fadeInDuration;
        const currentTime = this.audioContext.currentTime;
        // Start playing next track
        nextAudioElement.play().catch(err => {
            console.error('Error starting next track playback:', err);
            this.isCrossfading = false;
        });
        // Fade out current track
        this.currentGain.gain.setValueAtTime(1, currentTime);
        this.currentGain.gain.linearRampToValueAtTime(0, currentTime + fadeOut);
        // Fade in next track
        this.nextGain.gain.setValueAtTime(0, currentTime);
        this.nextGain.gain.linearRampToValueAtTime(1, currentTime + fadeIn);
        // Reset state after crossfade
        setTimeout(() => {
            this.isCrossfading = false;
            // The next track is now the current track
            this.currentSource = this.nextSource;
            this.currentGain = this.nextGain;
            this.nextSource = null;
            this.nextGain = null;
        }, fadeOut * 1000);
    }
    /**
     * Configure crossfade settings
     * @param fadeInDuration Fade in duration in seconds
     * @param fadeOutDuration Fade out duration in seconds
     * @param preloadThreshold Seconds before track end to preload next track
     */
    configure(fadeInDuration, fadeOutDuration, preloadThreshold) {
        if (fadeInDuration !== undefined)
            this.fadeInDuration = fadeInDuration;
        if (fadeOutDuration !== undefined)
            this.fadeOutDuration = fadeOutDuration;
        if (preloadThreshold !== undefined)
            this.preloadThreshold = preloadThreshold;
    }
    /**
     * Clean up audio nodes and connections
     */
    cleanup() {
        if (this.currentSource) {
            this.currentSource.disconnect();
            this.currentSource = null;
        }
        if (this.nextSource) {
            this.nextSource.disconnect();
            this.nextSource = null;
        }
        if (this.currentGain) {
            this.currentGain.disconnect();
            this.currentGain = null;
        }
        if (this.nextGain) {
            this.nextGain.disconnect();
            this.nextGain = null;
        }
        this.isCrossfading = false;
    }
}
/**
 * Utility to handle gapless playback
 */
export class GaplessPlayer {
    constructor() {
        this.audioContext = null;
        this.bufferSource = null;
        this.audioBuffer = null;
        this.isPlaying = false;
        this.startTime = 0;
        this.startOffset = 0;
        // Create audio context on first user interaction
        const initializeContext = () => {
            if (!this.audioContext) {
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            }
            document.removeEventListener('click', initializeContext);
            document.removeEventListener('touchstart', initializeContext);
        };
        document.addEventListener('click', initializeContext);
        document.addEventListener('touchstart', initializeContext);
    }
    /**
     * Load audio file for gapless playback
     * @param url URL of the audio file
     * @returns Promise that resolves when audio is loaded
     */
    async loadAudio(url) {
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        }
        try {
            const response = await fetch(url);
            const arrayBuffer = await response.arrayBuffer();
            this.audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
        }
        catch (error) {
            console.error('Error loading audio:', error);
            throw error;
        }
    }
    /**
     * Start playback
     * @param offset Start position in seconds (optional)
     */
    play(offset = 0) {
        if (!this.audioContext || !this.audioBuffer)
            return;
        // Stop any current playback
        this.stop();
        // Create a new buffer source
        this.bufferSource = this.audioContext.createBufferSource();
        this.bufferSource.buffer = this.audioBuffer;
        this.bufferSource.connect(this.audioContext.destination);
        // Set up ended event
        this.bufferSource.onended = () => {
            if (this.isPlaying) {
                this.isPlaying = false;
                this.startOffset = 0;
                // Dispatch ended event
                window.dispatchEvent(new CustomEvent('gapless-ended'));
            }
        };
        // Start playback
        this.startTime = this.audioContext.currentTime;
        this.startOffset = offset;
        this.bufferSource.start(0, offset);
        this.isPlaying = true;
    }
    /**
     * Pause playback
     */
    pause() {
        if (!this.isPlaying)
            return;
        this.stop();
        // Calculate current position
        this.startOffset += this.audioContext.currentTime - this.startTime;
        this.isPlaying = false;
    }
    /**
     * Stop playback and reset position
     */
    stop() {
        if (this.bufferSource) {
            this.bufferSource.onended = null;
            try {
                this.bufferSource.stop();
            }
            catch (e) {
                // Ignore errors if already stopped
            }
            this.bufferSource.disconnect();
            this.bufferSource = null;
        }
        this.isPlaying = false;
    }
    /**
     * Get current playback position
     * @returns Current position in seconds
     */
    getCurrentTime() {
        if (!this.isPlaying) {
            return this.startOffset;
        }
        return this.startOffset + (this.audioContext.currentTime - this.startTime);
    }
    /**
     * Seek to a specific position
     * @param time Position in seconds
     */
    seek(time) {
        if (this.isPlaying) {
            this.play(time);
        }
        else {
            this.startOffset = time;
        }
    }
    /**
     * Get total duration of current audio
     * @returns Duration in seconds
     */
    getDuration() {
        return this.audioBuffer ? this.audioBuffer.duration : 0;
    }
    /**
     * Check if audio is currently playing
     * @returns Boolean indicating playback state
     */
    getIsPlaying() {
        return this.isPlaying;
    }
    /**
     * Clean up resources
     */
    cleanup() {
        this.stop();
        this.audioBuffer = null;
    }
}
/**
 * Detect if the browser supports gapless playback
 * @returns Boolean indicating support
 */
export function supportsGaplessPlayback() {
    return !!(window.AudioContext || window.webkitAudioContext);
}
/**
 * Format time in seconds to MM:SS format
 * @param seconds Time in seconds
 * @returns Formatted time string
 */
export function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}
