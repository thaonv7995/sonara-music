import React, { useState } from 'react';
import type { Playlist } from '../utils/api';
import type { Track } from '../types';

interface AddToPlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
  track: Track | null;
  playlists: Playlist[];
  onAddToPlaylist: (playlistId: number, trackId: number) => Promise<void>;
  onCreateNewPlaylist: () => void;
}

const AddToPlaylistModal: React.FC<AddToPlaylistModalProps> = ({
  isOpen,
  onClose,
  track,
  playlists,
  onAddToPlaylist,
  onCreateNewPlaylist,
}) => {
  const [isAdding, setIsAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleAddToPlaylist = async (playlistId: number) => {
    if (!track) return;

    setIsAdding(true);
    setError(null);
    setSuccessMessage(null);

    try {
      await onAddToPlaylist(playlistId, track.id);
      const playlist = playlists.find((p) => p.id === playlistId);
      setSuccessMessage(`Added to "${playlist?.title}"`);

      // Auto-close after success
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add track');
    } finally {
      setIsAdding(false);
    }
  };

  const handleCreateNew = () => {
    onClose();
    onCreateNewPlaylist();
  };

  if (!isOpen || !track) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: 'var(--spacing-lg)',
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          borderRadius: 'var(--radius-lg)',
          padding: 'var(--spacing-xl)',
          maxWidth: '500px',
          width: '100%',
          maxHeight: '80vh',
          overflow: 'auto',
          boxShadow: '0 4px 20px rgba(0, 0, 0, 0.3)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 'var(--spacing-md)',
          }}
        >
          <h2 style={{ margin: 0 }}>Add to Playlist</h2>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              fontSize: '24px',
              cursor: 'pointer',
              color: 'var(--color-text)',
            }}
          >
            ×
          </button>
        </div>

        {/* Track Info */}
        <div
          style={{
            padding: 'var(--spacing-sm)',
            backgroundColor: 'var(--color-background)',
            borderRadius: 'var(--radius-sm)',
            marginBottom: 'var(--spacing-lg)',
          }}
        >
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
            }}
          >
            {track.artists?.map((a) => a.name).join(', ')}
          </p>
        </div>

        {/* Success Message */}
        {successMessage && (
          <div
            style={{
              padding: 'var(--spacing-sm)',
              backgroundColor: 'var(--color-success)20',
              color: 'var(--color-success)',
              borderRadius: 'var(--radius-sm)',
              marginBottom: 'var(--spacing-md)',
              fontSize: '14px',
              textAlign: 'center',
            }}
          >
            ✓ {successMessage}
          </div>
        )}

        {/* Error Message */}
        {error && (
          <div
            style={{
              padding: 'var(--spacing-sm)',
              backgroundColor: 'var(--color-error)20',
              color: 'var(--color-error)',
              borderRadius: 'var(--radius-sm)',
              marginBottom: 'var(--spacing-md)',
              fontSize: '14px',
            }}
          >
            {error}
          </div>
        )}

        {/* Create New Playlist Button */}
        <button
          onClick={handleCreateNew}
          disabled={isAdding}
          style={{
            width: '100%',
            padding: 'var(--spacing-sm)',
            backgroundColor: 'var(--color-primary)',
            color: 'white',
            border: 'none',
            borderRadius: 'var(--radius-sm)',
            cursor: isAdding ? 'not-allowed' : 'pointer',
            fontSize: '14px',
            fontWeight: '500',
            marginBottom: 'var(--spacing-md)',
            opacity: isAdding ? 0.5 : 1,
          }}
        >
          + Create New Playlist
        </button>

        {/* Divider */}
        <div
          style={{
            height: '1px',
            backgroundColor: 'var(--color-border)',
            margin: 'var(--spacing-md) 0',
          }}
        />

        {/* Playlist List */}
        {playlists.length === 0 ? (
          <p
            style={{
              textAlign: 'center',
              color: 'var(--color-text-secondary)',
              padding: 'var(--spacing-lg)',
              margin: 0,
            }}
          >
            No playlists yet. Create one to get started!
          </p>
        ) : (
          <div>
            <h3
              style={{
                fontSize: '12px',
                fontWeight: '500',
                color: 'var(--color-text-secondary)',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
                margin: '0 0 var(--spacing-sm) 0',
              }}
            >
              Your Playlists
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-xs)' }}>
              {playlists.map((playlist) => (
                <button
                  key={playlist.id}
                  onClick={() => handleAddToPlaylist(playlist.id)}
                  disabled={isAdding}
                  style={{
                    width: '100%',
                    padding: 'var(--spacing-sm)',
                    backgroundColor: 'var(--color-background)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-sm)',
                    cursor: isAdding ? 'not-allowed' : 'pointer',
                    textAlign: 'left',
                    transition: 'background-color 0.2s',
                    opacity: isAdding ? 0.5 : 1,
                  }}
                  onMouseEnter={(e) => {
                    if (!isAdding) {
                      e.currentTarget.style.backgroundColor = 'var(--color-surface)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = 'var(--color-background)';
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-sm)' }}>
                    <span style={{ fontSize: '20px' }}>🎵</span>
                    <div style={{ flex: 1 }}>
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
                        {playlist.title}
                      </p>
                      <p
                        style={{
                          margin: '2px 0 0 0',
                          fontSize: '12px',
                          color: 'var(--color-text-secondary)',
                        }}
                      >
                        {playlist.trackCount} {playlist.trackCount === 1 ? 'track' : 'tracks'}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AddToPlaylistModal;
