import React, { useEffect, useState } from 'react';
import type { Playlist } from '../utils/api';
import type { Track } from '../types';
import { getPlaylistTracks } from '../utils/api';

interface PlaylistDetailProps {
  playlist: Playlist;
  onBack: () => void;
  onPlay: (track: Track) => void;
  onRemoveTrack: (playlistId: number, trackId: number) => Promise<void>;
  onEdit: (playlist: Playlist) => void;
  onDelete: (playlist: Playlist) => void;
  currentTrack?: Track | null;
}

const PlaylistDetail: React.FC<PlaylistDetailProps> = ({
  playlist,
  onBack,
  onPlay,
  onRemoveTrack,
  onEdit,
  onDelete,
  currentTrack,
}) => {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchTracks = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await getPlaylistTracks(playlist.id);
        setTracks(result.tracks || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load tracks');
      } finally {
        setIsLoading(false);
      }
    };

    fetchTracks();
  }, [playlist.id]);

  const handleRemoveTrack = async (trackId: number) => {
    if (!confirm('Remove this track from playlist?')) return;

    try {
      await onRemoveTrack(playlist.id, trackId);
      setTracks((prev) => prev.filter((t) => t.id !== trackId));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to remove track');
    }
  };

  const handleDelete = () => {
    if (confirm(`Delete playlist "${playlist.title}"?`)) {
      onDelete(playlist);
    }
  };

  const formatDuration = (seconds: number | null | undefined) => {
    if (!seconds) return '';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div style={{ padding: 'var(--spacing-lg)' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 'var(--spacing-lg)',
          marginBottom: 'var(--spacing-xl)',
        }}
      >
        {/* Playlist Art */}
        <div
          style={{
            width: '200px',
            height: '200px',
            backgroundColor: 'var(--color-background-secondary)',
            borderRadius: 'var(--radius-md)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '80px',
            flexShrink: 0,
          }}
        >
          🎵
        </div>

        {/* Playlist Info */}
        <div style={{ flex: 1 }}>
          <button
            onClick={onBack}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--color-primary)',
              cursor: 'pointer',
              fontSize: '14px',
              marginBottom: 'var(--spacing-sm)',
              padding: 0,
            }}
          >
            ← Back to Playlists
          </button>

          <p
            style={{
              margin: '0 0 var(--spacing-xs) 0',
              fontSize: '12px',
              fontWeight: '500',
              textTransform: 'uppercase',
              color: 'var(--color-text-secondary)',
              letterSpacing: '0.5px',
            }}
          >
            {playlist.isPublic ? 'Public' : 'Private'} Playlist
          </p>

          <h1 style={{ margin: '0 0 var(--spacing-sm) 0', fontSize: '32px' }}>
            {playlist.title}
          </h1>

          {playlist.description && (
            <p
              style={{
                margin: '0 0 var(--spacing-md) 0',
                fontSize: '14px',
                color: 'var(--color-text-secondary)',
              }}
            >
              {playlist.description}
            </p>
          )}

          <p
            style={{
              margin: '0 0 var(--spacing-lg) 0',
              fontSize: '14px',
              color: 'var(--color-text-secondary)',
            }}
          >
            {playlist.trackCount} {playlist.trackCount === 1 ? 'track' : 'tracks'}
          </p>

          {/* Actions */}
          <div style={{ display: 'flex', gap: 'var(--spacing-sm)' }}>
            <button
              onClick={() => onEdit(playlist)}
              style={{
                padding: 'var(--spacing-sm) var(--spacing-md)',
                backgroundColor: 'var(--color-primary)',
                color: 'white',
                border: 'none',
                borderRadius: 'var(--radius-sm)',
                cursor: 'pointer',
                fontSize: '14px',
                fontWeight: '500',
              }}
            >
              Edit Playlist
            </button>
            <button
              onClick={handleDelete}
              style={{
                padding: 'var(--spacing-sm) var(--spacing-md)',
                backgroundColor: 'transparent',
                color: 'var(--color-error)',
                border: '1px solid var(--color-error)',
                borderRadius: 'var(--radius-sm)',
                cursor: 'pointer',
                fontSize: '14px',
                fontWeight: '500',
              }}
            >
              Delete Playlist
            </button>
          </div>
        </div>
      </div>

      {/* Tracks List */}
      {isLoading ? (
        <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)' }}>
          Loading tracks...
        </p>
      ) : error ? (
        <div
          style={{
            padding: 'var(--spacing-md)',
            backgroundColor: 'var(--color-error)20',
            color: 'var(--color-error)',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          {error}
        </div>
      ) : tracks.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: 'var(--spacing-xl)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <p style={{ fontSize: '48px', margin: '0 0 var(--spacing-md) 0' }}>🎵</p>
          <p style={{ margin: 0 }}>No tracks in this playlist yet</p>
          <p style={{ fontSize: '12px', margin: '8px 0 0 0' }}>
            Click "+" on any track to add it here
          </p>
        </div>
      ) : (
        <div
          style={{
            backgroundColor: 'var(--color-surface)',
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
          }}
        >
          {tracks.map((track, index) => (
            <div
              key={track.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--spacing-md)',
                padding: 'var(--spacing-md)',
                borderBottom:
                  index < tracks.length - 1 ? '1px solid var(--color-border)' : 'none',
                backgroundColor:
                  currentTrack?.id === track.id
                    ? 'var(--color-primary)20'
                    : 'transparent',
                transition: 'background-color 0.2s',
              }}
              onMouseEnter={(e) => {
                if (currentTrack?.id !== track.id) {
                  e.currentTarget.style.backgroundColor = 'var(--color-background)';
                }
              }}
              onMouseLeave={(e) => {
                if (currentTrack?.id !== track.id) {
                  e.currentTarget.style.backgroundColor = 'transparent';
                }
              }}
            >
              {/* Track Number */}
              <span
                style={{
                  width: '24px',
                  textAlign: 'center',
                  fontSize: '14px',
                  color: 'var(--color-text-secondary)',
                }}
              >
                {index + 1}
              </span>

              {/* Track Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <p
                  style={{
                    margin: 0,
                    fontSize: '14px',
                    fontWeight: '500',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {track.title}
                </p>
                <p
                  style={{
                    margin: '4px 0 0 0',
                    fontSize: '12px',
                    color: 'var(--color-text-secondary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {track.artists?.map((a) => a.name).join(', ')}
                </p>
              </div>

              {/* Duration */}
              <span
                style={{
                  fontSize: '12px',
                  color: 'var(--color-text-secondary)',
                  marginRight: 'var(--spacing-md)',
                }}
              >
                {formatDuration(track.durationSec)}
              </span>

              {/* Actions */}
              <div style={{ display: 'flex', gap: 'var(--spacing-xs)' }}>
                <button
                  onClick={() => onPlay(track)}
                  style={{
                    padding: 'var(--spacing-xs) var(--spacing-sm)',
                    backgroundColor: 'var(--color-primary)',
                    color: 'white',
                    border: 'none',
                    borderRadius: 'var(--radius-sm)',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  {currentTrack?.id === track.id ? '⏸' : '▶'}
                </button>
                <button
                  onClick={() => handleRemoveTrack(track.id)}
                  style={{
                    padding: 'var(--spacing-xs) var(--spacing-sm)',
                    backgroundColor: 'transparent',
                    color: 'var(--color-error)',
                    border: '1px solid var(--color-error)',
                    borderRadius: 'var(--radius-sm)',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PlaylistDetail;
