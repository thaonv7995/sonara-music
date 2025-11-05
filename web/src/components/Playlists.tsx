import React, { useState } from 'react';
import type { Playlist } from '../utils/api';
import PlaylistCard from './PlaylistCard';
import CreatePlaylistModal from './CreatePlaylistModal';
import PlaylistDetail from './PlaylistDetail';
import type { Track } from '../types';
import { usePlaylists } from '../hooks/usePlaylists';

interface PlaylistsProps {
  onPlay: (track: Track) => void;
  currentTrack?: Track | null;
}

const Playlists: React.FC<PlaylistsProps> = ({ onPlay, currentTrack }) => {
  const {
    playlists,
    isLoading,
    error,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
  } = usePlaylists();

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);

  const handleCreateSubmit = async (data: any) => {
    await createPlaylist(data);
    setIsCreateModalOpen(false);
  };

  const handleEditSubmit = async (data: any) => {
    if (editingPlaylist) {
      await updatePlaylist(editingPlaylist.id, data);
      setEditingPlaylist(null);
      setIsCreateModalOpen(false);
    }
  };

  const handleEdit = (playlist: Playlist) => {
    setEditingPlaylist(playlist);
    setIsCreateModalOpen(true);
    setSelectedPlaylist(null);
  };

  const handleDelete = async (playlist: Playlist) => {
    await deletePlaylist(playlist.id);
    setSelectedPlaylist(null);
  };

  const handleCloseCreateModal = () => {
    setIsCreateModalOpen(false);
    setEditingPlaylist(null);
  };

  // If a playlist is selected, show detail view
  if (selectedPlaylist) {
    return (
      <PlaylistDetail
        playlist={selectedPlaylist}
        onBack={() => setSelectedPlaylist(null)}
        onPlay={onPlay}
        onRemoveTrack={removeTrackFromPlaylist}
        onEdit={handleEdit}
        onDelete={handleDelete}
        currentTrack={currentTrack}
      />
    );
  }

  // Otherwise show grid of playlists
  return (
    <div style={{ padding: 'var(--spacing-lg)' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 'var(--spacing-lg)',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '24px' }}>My Playlists</h2>
        <button
          onClick={() => setIsCreateModalOpen(true)}
          style={{
            padding: 'var(--spacing-sm) var(--spacing-md)',
            backgroundColor: 'var(--color-primary)',
            color: 'white',
            border: 'none',
            borderRadius: 'var(--radius-md)',
            cursor: 'pointer',
            fontWeight: '500',
            fontSize: '14px',
          }}
        >
          + Create Playlist
        </button>
      </div>

      {/* Error */}
      {error && (
        <div
          style={{
            padding: 'var(--spacing-md)',
            backgroundColor: 'var(--color-error)20',
            color: 'var(--color-error)',
            borderRadius: 'var(--radius-sm)',
            marginBottom: 'var(--spacing-md)',
          }}
        >
          {error}
        </div>
      )}

      {/* Loading */}
      {isLoading && playlists.length === 0 ? (
        <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)' }}>
          Loading playlists...
        </p>
      ) : playlists.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: 'var(--spacing-xl)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <p style={{ fontSize: '48px', margin: '0 0 var(--spacing-md) 0' }}>🎵</p>
          <p style={{ margin: 0, fontSize: '16px' }}>No playlists yet</p>
          <p style={{ fontSize: '14px', margin: '8px 0 var(--spacing-lg) 0' }}>
            Create your first playlist to organize your music
          </p>
          <button
            onClick={() => setIsCreateModalOpen(true)}
            style={{
              padding: 'var(--spacing-sm) var(--spacing-md)',
              backgroundColor: 'var(--color-primary)',
              color: 'white',
              border: 'none',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
              fontWeight: '500',
              fontSize: '14px',
            }}
          >
            + Create Your First Playlist
          </button>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
            gap: 'var(--spacing-md)',
          }}
        >
          {playlists.map((playlist) => (
            <PlaylistCard
              key={playlist.id}
              playlist={playlist}
              onClick={setSelectedPlaylist}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      {/* Create/Edit Modal */}
      <CreatePlaylistModal
        isOpen={isCreateModalOpen}
        onClose={handleCloseCreateModal}
        onSubmit={editingPlaylist ? handleEditSubmit : handleCreateSubmit}
        editingPlaylist={editingPlaylist}
      />
    </div>
  );
};

export default Playlists;
