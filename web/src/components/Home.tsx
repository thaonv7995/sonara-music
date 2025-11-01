
import React from 'react';
import { Track } from '../types';
import TrackCard from './TrackCard';

interface HomeProps {
  tracks: Track[];
  loading: boolean;
  error: string | null;
  playTrack: (track: Track) => void;
  selectedFilter: string;
  quickPickTracks: Track[];
  readyFavourites: Track[];
  recentTracks: Track[];
  newlyAddedTracks: Track[];
  randomTracks: Track[];
  feedTracks: Track[];
  loader: React.RefObject<HTMLDivElement>;
  page: number;
  onActionMenu?: (track: Track, event: React.MouseEvent) => void;
  onReloadQuickPicks?: () => void;
  onReloadRandomPicks?: () => void;
}

const Home: React.FC<HomeProps> = ({
  tracks,
  loading,
  error,
  playTrack,
  selectedFilter,
  quickPickTracks,
  readyFavourites,
  recentTracks,
  newlyAddedTracks,
  randomTracks,
  feedTracks,
  loader,
  page,
  onActionMenu,
  onReloadQuickPicks,
  onReloadRandomPicks,
}) => {
  const isForYou = selectedFilter === 'For you';

  const renderTrackCard = (track: Track, cardClass: string) => (
    <TrackCard key={track.id} track={track} onPlay={playTrack} onActionMenu={onActionMenu} />
  );

  return (
    <div>
      {error && <div className="notice notice--error">{error}</div>}

      {isForYou && quickPickTracks.length > 0 && (
        <section className="section">
          <div className="section__header">
            <h2 className="section__title">Quick picks</h2>
            {onReloadQuickPicks && (
              <button
                type="button"
                className="section__reload-btn"
                onClick={onReloadQuickPicks}
                aria-label="Reload quick picks"
                title="Shuffle tracks"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="18" height="18">
                  <path d="M16 3h5v5"/>
                  <path d="M8 3H3v5"/>
                  <path d="M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3"/>
                  <path d="m21 3-7.828 7.828A4 4 0 0 0 12 13.828V22"/>
                </svg>
              </button>
            )}
          </div>
          <div className="track-grid-horizontal">
            {quickPickTracks.map((track) => renderTrackCard(track, 'home-quick-card'))}
          </div>
        </section>
      )}

      {isForYou && readyFavourites.length > 0 && (
        <section className="section">
          <div className="section__header">
            <h2 className="section__title">Favourites</h2>
          </div>
          <div className="track-grid">
            {readyFavourites.map((track) => renderTrackCard(track, 'home-horizontal-card'))}
          </div>
        </section>
      )}

      {isForYou && newlyAddedTracks.length > 0 && (
        <section className="section">
          <div className="section__header">
            <h2 className="section__title">Newly Added</h2>
          </div>
          <div className="track-grid">
            {newlyAddedTracks.map((track) => renderTrackCard(track, 'home-horizontal-card'))}
          </div>
        </section>
      )}

      {isForYou && randomTracks.length > 0 && (
        <section className="section">
          <div className="section__header">
            <h2 className="section__title">Random Picks</h2>
            {onReloadRandomPicks && (
              <button
                type="button"
                className="section__reload-btn"
                onClick={onReloadRandomPicks}
                aria-label="Reload random picks"
                title="Shuffle tracks"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="18" height="18">
                  <path d="M16 3h5v5"/>
                  <path d="M8 3H3v5"/>
                  <path d="M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3"/>
                  <path d="m21 3-7.828 7.828A4 4 0 0 0 12 13.828V22"/>
                </svg>
              </button>
            )}
          </div>
          <div className="track-grid-horizontal">
            {randomTracks.map((track) => renderTrackCard(track, 'home-horizontal-card'))}
          </div>
        </section>
      )}

      <section className="section">
        <div className="section__header">
          <h2 className="section__title">{selectedFilter === 'For you' ? 'All tracks' : selectedFilter}</h2>
        </div>
        <div className="track-grid">
          {loading && page === 1 && tracks.length === 0 ? (
            <div>Loading...</div>
          ) : feedTracks.length === 0 ? (
            <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)' }}>No tracks found</p>
          ) : (
            feedTracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                onPlay={playTrack}
                onActionMenu={onActionMenu}
              />
            ))
          )}
        </div>
        <div ref={loader} />
      </section>
    </div>
  );
};

export default Home;
