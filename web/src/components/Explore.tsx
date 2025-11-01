import React from 'react';
import { Track } from '../types';
import TrackCard from './TrackCard';

interface ExploreProps {
  newlyAddedTracks: Track[];
  randomTracks: Track[];
  playTrack: (track: Track) => void;
  onActionMenu?: (track: Track, event: React.MouseEvent) => void;
}

const Explore: React.FC<ExploreProps> = ({
  newlyAddedTracks,
  randomTracks,
  playTrack,
  onActionMenu,
}) => {
  const renderTrackCard = (track: Track) => (
    <TrackCard key={track.id} track={track} onPlay={playTrack} onActionMenu={onActionMenu} />
  );

  return (
    <div>
      <section className="section">
        <div className="section__header">
          <h2 className="section__title">Newly Added</h2>
          <p className="muted" style={{ marginTop: 'var(--spacing-xs)' }}>
            Discover the latest tracks added to the library
          </p>
        </div>
        {newlyAddedTracks.length > 0 ? (
          <div className="track-grid">
            {newlyAddedTracks.map(renderTrackCard)}
          </div>
        ) : (
          <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)', padding: 'var(--spacing-xl)' }}>
            No new tracks yet
          </p>
        )}
      </section>

      <section className="section">
        <div className="section__header">
          <h2 className="section__title">Random Discovery</h2>
          <p className="muted" style={{ marginTop: 'var(--spacing-xs)' }}>
            Explore tracks from across the library
          </p>
        </div>
        {randomTracks.length > 0 ? (
          <div className="track-grid">
            {randomTracks.map(renderTrackCard)}
          </div>
        ) : (
          <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)', padding: 'var(--spacing-xl)' }}>
            No tracks available
          </p>
        )}
      </section>
    </div>
  );
};

export default Explore;

