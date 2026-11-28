import { useEffect, useRef, useState } from 'react';
import { GaplessPlayer as GaplessPlayerUtil, AudioCrossfader } from '../utils/audioUtils';
const GaplessPlayer = ({ current, next, isPlaying, onPlay, onPause, onEnded, onTimeUpdate, mediaUrl, crossfadeEnabled = true, crossfadeDuration = 2 }) => {
    const gaplessPlayerRef = useRef(null);
    const crossfaderRef = useRef(null);
    const nextAudioRef = useRef(null);
    const currentUrlRef = useRef(null);
    const nextUrlRef = useRef(null);
    const [isLoading, setIsLoading] = useState(false);
    const timeUpdateIntervalRef = useRef(null);
    // Initialize gapless player and crossfader
    useEffect(() => {
        gaplessPlayerRef.current = new GaplessPlayerUtil();
        crossfaderRef.current = new AudioCrossfader();
        crossfaderRef.current.configure(crossfadeDuration, crossfadeDuration, 10);
        // Create next audio element for preloading
        nextAudioRef.current = new Audio();
        // Listen for gapless-ended event
        const handleGaplessEnded = () => {
            onEnded();
        };
        window.addEventListener('gapless-ended', handleGaplessEnded);
        return () => {
            // Clean up
            if (gaplessPlayerRef.current) {
                gaplessPlayerRef.current.cleanup();
            }
            if (crossfaderRef.current) {
                crossfaderRef.current.cleanup();
            }
            if (timeUpdateIntervalRef.current) {
                clearInterval(timeUpdateIntervalRef.current);
            }
            window.removeEventListener('gapless-ended', handleGaplessEnded);
        };
    }, []);
    // Configure crossfader when settings change
    useEffect(() => {
        if (crossfaderRef.current) {
            crossfaderRef.current.configure(crossfadeDuration, crossfadeDuration);
        }
    }, [crossfadeDuration]);
    // Handle current track changes
    useEffect(() => {
        if (!current || !current.playback || !current.playback.url) {
            return;
        }
        const url = mediaUrl(current.playback.url);
        // Skip if the URL hasn't changed
        if (url === currentUrlRef.current) {
            return;
        }
        currentUrlRef.current = url;
        setIsLoading(true);
        // Load the audio file
        const loadAudio = async () => {
            try {
                if (gaplessPlayerRef.current) {
                    await gaplessPlayerRef.current.loadAudio(url);
                    setIsLoading(false);
                    if (isPlaying) {
                        gaplessPlayerRef.current.play();
                        startTimeUpdates();
                    }
                }
            }
            catch (error) {
                console.error('Error loading audio:', error);
                setIsLoading(false);
            }
        };
        loadAudio();
        // Clean up time updates
        return () => {
            if (timeUpdateIntervalRef.current) {
                clearInterval(timeUpdateIntervalRef.current);
                timeUpdateIntervalRef.current = null;
            }
        };
    }, [current, mediaUrl]);
    // Handle next track preloading
    useEffect(() => {
        if (!next || !next.playback || !next.playback.url || !crossfadeEnabled) {
            return;
        }
        const url = mediaUrl(next.playback.url);
        // Skip if the URL hasn't changed
        if (url === nextUrlRef.current) {
            return;
        }
        nextUrlRef.current = url;
        // Preload next track
        if (nextAudioRef.current) {
            nextAudioRef.current.src = url;
            nextAudioRef.current.load();
            if (crossfaderRef.current) {
                crossfaderRef.current.preloadNextTrack(nextAudioRef.current);
            }
        }
    }, [next, mediaUrl, crossfadeEnabled]);
    // Handle play/pause state changes
    useEffect(() => {
        if (!gaplessPlayerRef.current)
            return;
        if (isPlaying) {
            if (!gaplessPlayerRef.current.getIsPlaying()) {
                gaplessPlayerRef.current.play(gaplessPlayerRef.current.getCurrentTime());
                startTimeUpdates();
            }
        }
        else {
            if (gaplessPlayerRef.current.getIsPlaying()) {
                gaplessPlayerRef.current.pause();
                stopTimeUpdates();
            }
        }
    }, [isPlaying]);
    // Start sending time updates
    const startTimeUpdates = () => {
        if (timeUpdateIntervalRef.current) {
            clearInterval(timeUpdateIntervalRef.current);
        }
        timeUpdateIntervalRef.current = window.setInterval(() => {
            if (gaplessPlayerRef.current) {
                const currentTime = gaplessPlayerRef.current.getCurrentTime();
                onTimeUpdate(currentTime);
                // Check if it's time to crossfade
                if (crossfadeEnabled && next && crossfaderRef.current && nextAudioRef.current) {
                    const duration = gaplessPlayerRef.current.getDuration();
                    if (duration - currentTime <= crossfadeDuration * 1.5) {
                        crossfaderRef.current.crossfade(nextAudioRef.current, {
                            fadeInDuration: crossfadeDuration,
                            fadeOutDuration: crossfadeDuration,
                            currentTime,
                            duration
                        });
                        // Trigger ended event after crossfade
                        setTimeout(() => {
                            onEnded();
                        }, crossfadeDuration * 1000);
                        // Stop time updates for this track
                        stopTimeUpdates();
                    }
                }
            }
        }, 200);
    };
    // Stop sending time updates
    const stopTimeUpdates = () => {
        if (timeUpdateIntervalRef.current) {
            clearInterval(timeUpdateIntervalRef.current);
            timeUpdateIntervalRef.current = null;
        }
    };
    // Seek to a specific time
    const seekTo = (time) => {
        if (gaplessPlayerRef.current) {
            gaplessPlayerRef.current.seek(time);
            onTimeUpdate(time);
        }
    };
    // This is a hidden component that manages audio playback
    return null;
};
export default GaplessPlayer;
