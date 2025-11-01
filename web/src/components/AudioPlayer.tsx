import { useEffect, useRef, useState } from 'react';
import AudioVisualizer from './AudioVisualizer';
import VisualizerControls from './VisualizerControls';
import '../styles/visualizer.css';

interface AudioPlayerProps {
  current: any;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (time: number) => void;
  onNext: () => void;
  onPrevious: () => void;
  audioRef: React.RefObject<HTMLAudioElement>;
}

const AudioPlayer = ({
  current,
  isPlaying,
  currentTime,
  duration,
  onPlay,
  onPause,
  onSeek,
  onNext,
  onPrevious,
  audioRef
}: AudioPlayerProps) => {
  const [visualizerType, setVisualizerType] = useState<'bars' | 'waveform' | 'particles'>('bars');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showVisualizer, setShowVisualizer] = useState(true);
  
  const formatTime = (seconds: number) => {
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

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    onSeek(parseFloat(e.target.value));
  };

  if (isFullscreen) {
    return (
      <div className="visualizer-fullscreen">
        <button className="visualizer-close" onClick={toggleFullscreen}>
          ×
        </button>
        <div className="audio-visualizer" style={{ height: '70vh' }}>
          <AudioVisualizer
            audioElement={audioRef.current}
            type={visualizerType}
            height={window.innerHeight * 0.7}
            barCount={128}
            barWidth={6}
            barSpacing={3}
            isPlaying={isPlaying}
          />
        </div>
        <VisualizerControls
          visualizerType={visualizerType}
          setVisualizerType={setVisualizerType}
          isFullscreen={isFullscreen}
          toggleFullscreen={toggleFullscreen}
        />
      </div>
    );
  }

  return (
    <div className="player">
      <div className="player__primary">
        <div className="player__meta">
          <strong>{current?.title || 'No track selected'}</strong>
          <small>
            {current?.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist'}
          </small>
        </div>
        <div className="player__controls">
          <button className="player__square" onClick={onPrevious} title="Previous">
            ⏮
          </button>
          <button
            className={`player__play ${isPlaying ? 'is-playing' : ''}`}
            onClick={isPlaying ? onPause : onPlay}
            title={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? '⏸' : '▶'}
          </button>
          <button className="player__square" onClick={onNext} title="Next">
            ⏭
          </button>
        </div>
        <div className="player__actions">
          <button className="ghost-button" onClick={toggleVisualizer}>
            {showVisualizer ? 'Hide Visualizer' : 'Show Visualizer'}
          </button>
        </div>
      </div>
      
      {showVisualizer && (
        <>
          <AudioVisualizer
            audioElement={audioRef.current}
            type={visualizerType}
            height={70}
            isPlaying={isPlaying}
          />
          <VisualizerControls
            visualizerType={visualizerType}
            setVisualizerType={setVisualizerType}
            isFullscreen={isFullscreen}
            toggleFullscreen={toggleFullscreen}
          />
        </>
      )}
      
      <div className="player__secondary">
        <div className="player__timeline">
          <span>{formatTime(currentTime)}</span>
          <input
            type="range"
            className="player__slider"
            min="0"
            max={duration || 0}
            value={currentTime}
            onChange={handleSeek}
          />
          <span>{formatTime(duration)}</span>
        </div>
      </div>
      <audio ref={audioRef} className="player__audio" />
    </div>
  );
};

export default AudioPlayer;