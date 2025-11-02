import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useState } from 'react';
import AudioVisualizer from './AudioVisualizer';
import VisualizerControls from './VisualizerControls';
import '../styles/visualizer.css';
const AudioPlayer = ({ current, isPlaying, currentTime, duration, onPlay, onPause, onSeek, onNext, onPrevious, audioRef }) => {
    const [visualizerType, setVisualizerType] = useState('bars');
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [showVisualizer, setShowVisualizer] = useState(true);
    const formatTime = (seconds) => {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    };
    const toggleFullscreen = () => {
        setIsFullscreen(!isFullscreen);
    };
    const toggleVisualizer = () => {
        setShowVisualizer(!showVisualizer);
    };
    const handleSeek = (e) => {
        onSeek(parseFloat(e.target.value));
    };
    if (isFullscreen) {
        return (_jsxs("div", { className: "visualizer-fullscreen", children: [_jsx("button", { className: "visualizer-close", onClick: toggleFullscreen, children: "\u00D7" }), _jsx("div", { className: "audio-visualizer", style: { height: '70vh' }, children: _jsx(AudioVisualizer, { audioElement: audioRef.current, type: visualizerType, height: window.innerHeight * 0.7, barCount: 128, barWidth: 6, barSpacing: 3, isPlaying: isPlaying }) }), _jsx(VisualizerControls, { visualizerType: visualizerType, setVisualizerType: setVisualizerType, isFullscreen: isFullscreen, toggleFullscreen: toggleFullscreen })] }));
    }
    return (_jsxs("div", { className: "player", children: [_jsxs("div", { className: "player__primary", children: [_jsxs("div", { className: "player__meta", children: [_jsx("strong", { children: current?.title || 'No track selected' }), _jsx("small", { children: current?.artists?.map((a) => a.name).join(', ') || 'Unknown Artist' })] }), _jsxs("div", { className: "player__controls", children: [_jsx("button", { className: "player__square", onClick: onPrevious, title: "Previous", children: "\u23EE" }), _jsx("button", { className: `player__play ${isPlaying ? 'is-playing' : ''}`, onClick: isPlaying ? onPause : onPlay, title: isPlaying ? "Pause" : "Play", children: isPlaying ? '⏸' : '▶' }), _jsx("button", { className: "player__square", onClick: onNext, title: "Next", children: "\u23ED" })] }), _jsx("div", { className: "player__actions", children: _jsx("button", { className: "ghost-button", onClick: toggleVisualizer, children: showVisualizer ? 'Hide Visualizer' : 'Show Visualizer' }) })] }), showVisualizer && (_jsxs(_Fragment, { children: [_jsx(AudioVisualizer, { audioElement: audioRef.current, type: visualizerType, height: 70, isPlaying: isPlaying }), _jsx(VisualizerControls, { visualizerType: visualizerType, setVisualizerType: setVisualizerType, isFullscreen: isFullscreen, toggleFullscreen: toggleFullscreen })] })), _jsx("div", { className: "player__secondary", children: _jsxs("div", { className: "player__timeline", children: [_jsx("span", { children: formatTime(currentTime) }), _jsx("input", { type: "range", className: "player__slider", min: "0", max: duration || 0, value: currentTime, onChange: handleSeek }), _jsx("span", { children: formatTime(duration) })] }) }), _jsx("audio", { ref: audioRef, className: "player__audio" })] }));
};
export default AudioPlayer;
