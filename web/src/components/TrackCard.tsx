import React from 'react';
import { Track } from '../types';
import '../styles/track-card.css';

interface TrackCardProps {
  track: Track;
  onPlay: (track: Track) => void;
  isPlaying?: boolean;
  isFavorite?: boolean;
  onActionMenu?: (track: Track, event: React.MouseEvent) => void;
}

const TrackCard: React.FC<TrackCardProps> = ({ track, onPlay, isPlaying, isFavorite, onActionMenu }) => {
  const artistsLabel = track.artists?.map((artist) => artist.name).join(', ') || 'Unknown Artist';
  const albumArtUrl = track.album?.coverKey
    ? `${import.meta.env.VITE_MEDIA_BASE || 'https://api-be-music.thaonv.site'}/api/storage/${track.album.coverKey}`
    : null;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onPlay(track);
  };

  const handlePlayClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onPlay(track);
  };

  const handleActionMenuClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onActionMenu) {
      onActionMenu(track, e);
    }
  };

  const formatDuration = (seconds: number | null | undefined) => {
    if (!seconds) return '';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div
      className={`track-card ${isPlaying ? 'track-card--playing' : ''} ${isFavorite ? 'track-card--favorited' : ''}`}
      onClick={handleClick}
    >
      {/* Favorite badge */}
      {isFavorite && (
        <div className="track-card__favorite">
          ❤️
        </div>
      )}

      {/* Album artwork */}
      <div className="track-card__artwork">
        {albumArtUrl ? (
          <img
            src={albumArtUrl}
            alt={track.album?.title || track.title}
            className="track-card__artwork-img"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : (
          <div className="track-card__artwork-placeholder">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
            </svg>
          </div>
        )}

        {/* Play button overlay */}
        <button
          className="track-card__play-btn"
          onClick={handlePlayClick}
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          <span className="track-card__play-icon">
            {isPlaying ? '⏸' : '▶'}
          </span>
        </button>

        {/* Action menu button */}
        {onActionMenu && (
          <button
            className="track-card__action-btn"
            onClick={handleActionMenuClick}
            aria-label="More options"
            title="More options"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="18" height="18">
              <circle cx="12" cy="12" r="1"/>
              <circle cx="12" cy="5" r="1"/>
              <circle cx="12" cy="19" r="1"/>
            </svg>
          </button>
        )}
      </div>

      {/* Track info */}
      <div className="track-card__info">
        <div className="track-card__title" title={track.title}>
          {track.title}
        </div>
        <div className="track-card__artist" title={artistsLabel}>
          {artistsLabel}
        </div>
        {(track.releaseYear || track.durationSec) && (
          <div className="track-card__metadata">
            {track.releaseYear && (
              <span className="track-card__metadata-item">{track.releaseYear}</span>
            )}
            {track.releaseYear && track.durationSec && (
              <span className="track-card__metadata-dot" />
            )}
            {track.durationSec && (
              <span className="track-card__metadata-item">{formatDuration(track.durationSec)}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default TrackCard;
