import React from 'react';
import { Track } from '../types';
import TrackCard from './TrackCard';

interface LibraryProps {
  tracks: Track[];
  loading: boolean;
  error: string | null;
  playTrack: (track: Track) => void;
  loader: React.RefObject<HTMLDivElement>;
  onActionMenu?: (track: Track, event: React.MouseEvent) => void;
  totalTracks?: number;
}

const Library: React.FC<LibraryProps> = ({
  tracks,
  loading,
  error,
  playTrack,
  loader,
  onActionMenu,
  totalTracks,
}) => {
  const displayCount = totalTracks ?? tracks.length;
  
  return (
    <div>
      {error && <div className="notice notice--error">{error}</div>}

      <section className="section">
        <div className="section__header">
          <h2 className="section__title">Your Library</h2>
          <p className="muted" style={{ marginTop: 'var(--spacing-xs)' }}>
            {totalTracks ? (
              <>
                {tracks.length} of {displayCount} tracks loaded
              </>
            ) : (
              <>
                {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'} in your collection
              </>
            )}
          </p>
        </div>
        <div className="track-grid">
          {loading && tracks.length === 0 ? (
            <div>Loading...</div>
          ) : tracks.length === 0 ? (
            <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)', padding: 'var(--spacing-xl)' }}>
              No tracks in library
            </p>
          ) : (
            tracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                onPlay={playTrack}
                onActionMenu={onActionMenu}
              />
            ))
          )}
        </div>
        {loading && tracks.length > 0 && (
          <div style={{ textAlign: 'center', padding: 'var(--spacing-lg)', color: 'var(--color-text-secondary)' }}>
            Loading more tracks...
          </div>
        )}
        <div ref={loader} />
      </section>
    </div>
  );
};

export default Library;

