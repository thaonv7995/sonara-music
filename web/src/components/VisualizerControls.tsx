import { useState } from 'react';
import '../styles/visualizer.css';

interface VisualizerControlsProps {
  visualizerType: 'bars' | 'waveform' | 'particles';
  setVisualizerType: (type: 'bars' | 'waveform' | 'particles') => void;
  isFullscreen: boolean;
  toggleFullscreen: () => void;
}

const VisualizerControls = ({
  visualizerType,
  setVisualizerType,
  isFullscreen,
  toggleFullscreen
}: VisualizerControlsProps) => {
  return (
    <div className="visualizer-controls">
      <div className="visualizer-type-selector">
        <button
          className={`visualizer-type-button ${visualizerType === 'bars' ? 'active' : ''}`}
          onClick={() => setVisualizerType('bars')}
        >
          Bars
        </button>
        <button
          className={`visualizer-type-button ${visualizerType === 'waveform' ? 'active' : ''}`}
          onClick={() => setVisualizerType('waveform')}
        >
          Waveform
        </button>
        <button
          className={`visualizer-type-button ${visualizerType === 'particles' ? 'active' : ''}`}
          onClick={() => setVisualizerType('particles')}
        >
          Particles
        </button>
      </div>
      <button className="visualizer-fullscreen-button" onClick={toggleFullscreen}>
        {isFullscreen ? (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M5 11H1V15" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M11 11H15V15" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M5 5H1V1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M11 5H15V1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M1 5L5 5L5 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M15 5L11 5L11 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M1 11L5 11L5 15" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            <path d="M15 11L11 11L11 15" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        )}
      </button>
    </div>
  );
};

export default VisualizerControls;
