import React from 'react';
import type { Playlist } from '../utils/api';

interface PlaylistCardProps {
  playlist: Playlist;
  onClick: (playlist: Playlist) => void;
  onDelete?: (playlist: Playlist) => void;
  onEdit?: (playlist: Playlist) => void;
}

const PlaylistCard: React.FC<PlaylistCardProps> = ({ playlist, onClick, onDelete, onEdit }) => {
  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClick(playlist);
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onDelete && confirm(`Delete playlist "${playlist.title}"?`)) {
      onDelete(playlist);
    }
  };

  const handleEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onEdit) {
      onEdit(playlist);
    }
  };

  return (
    <div
      className="playlist-card"
      onClick={handleClick}
      style={{
        backgroundColor: 'var(--color-surface)',
        borderRadius: 'var(--radius-md)',
        padding: 'var(--spacing-md)',
        cursor: 'pointer',
        border: '1px solid var(--color-border)',
        transition: 'transform 0.2s, box-shadow 0.2s',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = 'translateY(-2px)';
        e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.1)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = 'translateY(0)';
        e.currentTarget.style.boxShadow = 'none';
      }}
    >
      {/* Playlist Icon */}
      <div
        style={{
          width: '100%',
          aspectRatio: '1',
          backgroundColor: 'var(--color-background-secondary)',
          borderRadius: 'var(--radius-sm)',
          marginBottom: 'var(--spacing-sm)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '48px',
        }}
      >
        🎵
      </div>

      {/* Playlist Info */}
      <div style={{ marginBottom: 'var(--spacing-xs)' }}>
        <h3
          style={{
            fontSize: '14px',
            fontWeight: '600',
            margin: 0,
            marginBottom: '4px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {playlist.title}
        </h3>
        <p
          style={{
            fontSize: '12px',
            color: 'var(--color-text-secondary)',
            margin: 0,
          }}
        >
          {playlist.trackCount} {playlist.trackCount === 1 ? 'track' : 'tracks'}
          {!playlist.isPublic && ' • Private'}
        </p>
      </div>

      {/* Description */}
      {playlist.description && (
        <p
          style={{
            fontSize: '12px',
            color: 'var(--color-text-secondary)',
            margin: '0 0 var(--spacing-sm) 0',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
          }}
        >
          {playlist.description}
        </p>
      )}

      {/* Actions */}
      <div
        style={{
          display: 'flex',
          gap: 'var(--spacing-xs)',
          marginTop: 'var(--spacing-sm)',
        }}
      >
        {onEdit && (
          <button
            onClick={handleEdit}
            style={{
              flex: 1,
              padding: 'var(--spacing-xs)',
              backgroundColor: 'var(--color-primary)',
              color: 'white',
              border: 'none',
              borderRadius: 'var(--radius-sm)',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            Edit
          </button>
        )}
        {onDelete && (
          <button
            onClick={handleDelete}
            style={{
              flex: 1,
              padding: 'var(--spacing-xs)',
              backgroundColor: 'transparent',
              color: 'var(--color-error)',
              border: '1px solid var(--color-error)',
              borderRadius: 'var(--radius-sm)',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            Delete
          </button>
        )}
      </div>
    </div>
  );
};

export default PlaylistCard;
