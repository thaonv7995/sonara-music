import { useState } from 'react';

interface CrossfadeControlsProps {
  crossfadeEnabled: boolean;
  setCrossfadeEnabled: (enabled: boolean) => void;
  crossfadeDuration: number;
  setCrossfadeDuration: (duration: number) => void;
  gaplessEnabled: boolean;
  setGaplessEnabled: (enabled: boolean) => void;
}

const CrossfadeControls = ({
  crossfadeEnabled,
  setCrossfadeEnabled,
  crossfadeDuration,
  setCrossfadeDuration,
  gaplessEnabled,
  setGaplessEnabled
}: CrossfadeControlsProps) => {
  const [showSettings, setShowSettings] = useState(false);

  const handleDurationChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCrossfadeDuration(Number(e.target.value));
  };

  return (
    <div className="crossfade-controls">
      <button 
        className={`ghost-button ${(crossfadeEnabled || gaplessEnabled) ? 'ghost-button--active' : ''}`}
        onClick={() => setShowSettings(!showSettings)}
      >
        {crossfadeEnabled ? 'Crossfade: On' : gaplessEnabled ? 'Gapless: On' : 'Transition: Off'}
      </button>
      
      {showSettings && (
        <div className="crossfade-settings">
          <div className="crossfade-settings__options">
            <label className="crossfade-settings__option">
              <input
                type="radio"
                name="playback-mode"
                checked={!crossfadeEnabled && !gaplessEnabled}
                onChange={() => {
                  setCrossfadeEnabled(false);
                  setGaplessEnabled(false);
                }}
              />
              <span>Normal</span>
            </label>
            
            <label className="crossfade-settings__option">
              <input
                type="radio"
                name="playback-mode"
                checked={gaplessEnabled && !crossfadeEnabled}
                onChange={() => {
                  setGaplessEnabled(true);
                  setCrossfadeEnabled(false);
                }}
              />
              <span>Gapless</span>
            </label>
            
            <label className="crossfade-settings__option">
              <input
                type="radio"
                name="playback-mode"
                checked={crossfadeEnabled}
                onChange={() => {
                  setCrossfadeEnabled(true);
                  setGaplessEnabled(true);
                }}
              />
              <span>Crossfade</span>
            </label>
          </div>
          
          {crossfadeEnabled && (
            <div className="crossfade-settings__duration">
              <label>
                <span>Duration: {crossfadeDuration}s</span>
                <input
                  type="range"
                  min="1"
                  max="12"
                  step="0.5"
                  value={crossfadeDuration}
                  onChange={handleDurationChange}
                />
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CrossfadeControls;
