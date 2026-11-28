import React, { useMemo } from 'react';
import { Track } from '../types';
import TrackCard from './TrackCard';

interface RandomMixProps {
  randomTracks: Track[];
  playTrack: (track: Track, newQueue?: Track[]) => void;
  onShuffle: () => void;
  onActionMenu?: (track: Track, event: React.MouseEvent) => void;
}

const RandomMix: React.FC<RandomMixProps> = ({
  randomTracks,
  playTrack,
  onShuffle,
  onActionMenu,
}) => {
  // Shuffle tracks when component mounts or tracks change
  const shuffledTracks = useMemo(() => {
    if (randomTracks.length === 0) return [];
    return [...randomTracks].sort(() => Math.random() - 0.5);
  }, [randomTracks]);

  const handlePlayAll = () => {
    if (shuffledTracks.length === 0) return;
    const head = shuffledTracks[0];
    playTrack(head, shuffledTracks.slice(1));
  };

  return (
    <div>
      <section className="section">
        <div className="section__header">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
              <div>
              <h2 className="section__title">Random Mix</h2>
              <p className="muted" style={{ marginTop: 'var(--spacing-xs)' }}>
                A shuffled mix of random tracks from your library
              </p>
            </div>
            <div style={{ display: 'flex', gap: 'var(--spacing-sm)' }}>
              {shuffledTracks.length > 0 && (
                <>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={handlePlayAll}
                  >
                    Play All
                  </button>
                  <button
                    type="button"
                    className="ghost-button"
                    onClick={onShuffle}
                  >
                    Shuffle
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
        {shuffledTracks.length > 0 ? (
          <div className="track-grid">
            {shuffledTracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                onPlay={playTrack}
                onActionMenu={onActionMenu}
              />
            ))}
          </div>
        ) : (
          <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)', padding: 'var(--spacing-xl)' }}>
            No tracks available for random mix
          </p>
        )}
      </section>
    </div>
  );
};

export default RandomMix;

