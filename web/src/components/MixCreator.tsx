import React, { useEffect, useState } from 'react';
import { Track, CreateMixInput, AutoMixInput } from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE ?? 'https://api-be-music.thaonv.site/api').replace(/\/$/, '');

interface MixCreatorProps {
  tracks: Track[];
  onClose: () => void;
  onSuccess?: (mixId: number) => void;
}

type CreatorMode = 'manual' | 'auto';

const MixCreator: React.FC<MixCreatorProps> = ({ tracks, onClose, onSuccess }) => {
  const [mode, setMode] = useState<CreatorMode>('manual');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Manual mode state
  const [selectedTracks, setSelectedTracks] = useState<number[]>([]);
  const [title, setTitle] = useState('');

  // Auto mode state
  const [autoCount, setAutoCount] = useState(3);
  const [autoGenres, setAutoGenres] = useState<string[]>([]);
  const [autoArtists, setAutoArtists] = useState<number[]>([]);

  const availableGenres = Array.from(new Set(
    tracks.flatMap(t => t.genres.map(g => g.name))
  )).sort();

  const availableArtists = Array.from(new Set(
    tracks.flatMap(t => t.artists.map(a => ({ id: a.id, name: a.name })))
  )).reduce((acc, artist) => {
    if (!acc.find(a => a.id === artist.id)) {
      acc.push(artist);
    }
    return acc;
  }, [] as Array<{ id: number; name: string }>).sort((a, b) => a.name.localeCompare(b.name));

  const handleCreateManualMix = async () => {
    if (selectedTracks.length < 2) {
      setError('Please select at least 2 tracks');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const input: CreateMixInput = {
        title: title || undefined,
        trackIds: selectedTracks,
        mixType: 'manual'
      };

      const response = await fetch(`${API_BASE}/v1/mixes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input)
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || 'Failed to create mix');
      }

      const data = await response.json();
      onSuccess?.(data.mixId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create mix');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAutoMix = async () => {
    if (autoCount < 2 || autoCount > 5) {
      setError('Please select 2-5 tracks');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const input: AutoMixInput = {
        count: autoCount,
        filters: {
          genres: autoGenres.length > 0 ? autoGenres : undefined,
          artistIds: autoArtists.length > 0 ? autoArtists : undefined
        }
      };

      const response = await fetch(`${API_BASE}/v1/mixes/auto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input)
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.message || 'Failed to create auto-mix');
      }

      const data = await response.json();
      onSuccess?.(data.mixId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create auto-mix');
    } finally {
      setLoading(false);
    }
  };

  const toggleTrackSelection = (trackId: number) => {
    setSelectedTracks(prev =>
      prev.includes(trackId)
        ? prev.filter(id => id !== trackId)
        : [...prev, trackId]
    );
  };

  const toggleGenre = (genre: string) => {
    setAutoGenres(prev =>
      prev.includes(genre)
        ? prev.filter(g => g !== genre)
        : [...prev, genre]
    );
  };

  const toggleArtist = (artistId: number) => {
    setAutoArtists(prev =>
      prev.includes(artistId)
        ? prev.filter(id => id !== artistId)
        : [...prev, artistId]
    );
  };

  return (
    <div style={{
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
      padding: 'var(--spacing-lg)'
    }}>
      <div style={{
        backgroundColor: 'var(--color-surface)',
        borderRadius: 'var(--radius-lg)',
        padding: 'var(--spacing-xl)',
        maxWidth: '800px',
        width: '100%',
        maxHeight: '90vh',
        overflow: 'auto',
        boxShadow: '0 4px 20px rgba(0, 0, 0, 0.3)'
      }}>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 'var(--spacing-lg)'
        }}>
          <h2 style={{ margin: 0 }}>Create Mix</h2>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              fontSize: '24px',
              cursor: 'pointer',
              color: 'var(--color-text)'
            }}
          >
            ×
          </button>
        </div>

        {/* Mode selector */}
        <div style={{
          display: 'flex',
          gap: 'var(--spacing-sm)',
          marginBottom: 'var(--spacing-lg)',
          borderBottom: '1px solid var(--color-border)',
          paddingBottom: 'var(--spacing-md)'
        }}>
          <button
            onClick={() => setMode('manual')}
            style={{
              padding: 'var(--spacing-sm) var(--spacing-md)',
              border: 'none',
              borderBottom: `2px solid ${mode === 'manual' ? 'var(--color-primary)' : 'transparent'}`,
              backgroundColor: 'transparent',
              color: 'var(--color-text)',
              cursor: 'pointer',
              fontWeight: mode === 'manual' ? '600' : '400'
            }}
          >
            Manual Mix
          </button>
          <button
            onClick={() => setMode('auto')}
            style={{
              padding: 'var(--spacing-sm) var(--spacing-md)',
              border: 'none',
              borderBottom: `2px solid ${mode === 'auto' ? 'var(--color-primary)' : 'transparent'}`,
              backgroundColor: 'transparent',
              color: 'var(--color-text)',
              cursor: 'pointer',
              fontWeight: mode === 'auto' ? '600' : '400'
            }}
          >
            Auto Mix
          </button>
        </div>

        {error && (
          <div className="notice notice--error" style={{ marginBottom: 'var(--spacing-md)' }}>
            {error}
          </div>
        )}

        {mode === 'manual' ? (
          <div>
            <div style={{ marginBottom: 'var(--spacing-md)' }}>
              <label style={{ display: 'block', marginBottom: 'var(--spacing-xs)' }}>
                Title (optional)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="My Awesome Mix"
                style={{
                  width: '100%',
                  padding: 'var(--spacing-sm)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '14px'
                }}
              />
            </div>

            <div style={{ marginBottom: 'var(--spacing-md)' }}>
              <label style={{ display: 'block', marginBottom: 'var(--spacing-xs)' }}>
                Select Tracks ({selectedTracks.length} selected, minimum 2)
              </label>
              <div style={{
                maxHeight: '400px',
                overflowY: 'auto',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                padding: 'var(--spacing-sm)'
              }}>
                {tracks.filter(t => t.status === 'ready').map(track => (
                  <div
                    key={track.id}
                    onClick={() => toggleTrackSelection(track.id)}
                    style={{
                      padding: 'var(--spacing-sm)',
                      cursor: 'pointer',
                      backgroundColor: selectedTracks.includes(track.id)
                        ? 'var(--color-primary)20'
                        : 'transparent',
                      borderRadius: 'var(--radius-sm)',
                      marginBottom: 'var(--spacing-xs)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'var(--spacing-sm)'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedTracks.includes(track.id)}
                      onChange={() => {}}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <span style={{ flex: 1 }}>
                      {track.title} - {track.artists.map(a => a.name).join(', ')}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 'var(--spacing-sm)', justifyContent: 'flex-end' }}>
              <button
                onClick={onClose}
                style={{
                  padding: 'var(--spacing-sm) var(--spacing-md)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'transparent',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleCreateManualMix}
                disabled={loading || selectedTracks.length < 2}
                style={{
                  padding: 'var(--spacing-sm) var(--spacing-md)',
                  border: 'none',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: selectedTracks.length >= 2 && !loading
                    ? 'var(--color-primary)'
                    : 'var(--color-background-secondary)',
                  color: 'white',
                  cursor: selectedTracks.length >= 2 && !loading ? 'pointer' : 'not-allowed'
                }}
              >
                {loading ? 'Creating...' : 'Create Mix'}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div style={{ marginBottom: 'var(--spacing-md)' }}>
              <label style={{ display: 'block', marginBottom: 'var(--spacing-xs)' }}>
                Number of Tracks (2-5)
              </label>
              <input
                type="number"
                min={2}
                max={5}
                value={autoCount}
                onChange={(e) => setAutoCount(Math.max(2, Math.min(5, parseInt(e.target.value) || 2)))}
                style={{
                  width: '100px',
                  padding: 'var(--spacing-sm)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '14px'
                }}
              />
            </div>

            <div style={{ marginBottom: 'var(--spacing-md)' }}>
              <label style={{ display: 'block', marginBottom: 'var(--spacing-xs)' }}>
                Filter by Genres (optional)
              </label>
              <div style={{
                maxHeight: '200px',
                overflowY: 'auto',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                padding: 'var(--spacing-sm)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 'var(--spacing-xs)'
              }}>
                {availableGenres.map(genre => (
                  <button
                    key={genre}
                    onClick={() => toggleGenre(genre)}
                    style={{
                      padding: '4px 8px',
                      border: `1px solid ${autoGenres.includes(genre) ? 'var(--color-primary)' : 'var(--color-border)'}`,
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: autoGenres.includes(genre)
                        ? 'var(--color-primary)20'
                        : 'transparent',
                      color: 'var(--color-text)',
                      cursor: 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    {genre}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: 'var(--spacing-md)' }}>
              <label style={{ display: 'block', marginBottom: 'var(--spacing-xs)' }}>
                Filter by Artists (optional)
              </label>
              <div style={{
                maxHeight: '200px',
                overflowY: 'auto',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                padding: 'var(--spacing-sm)',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 'var(--spacing-xs)'
              }}>
                {availableArtists.slice(0, 50).map(artist => (
                  <button
                    key={artist.id}
                    onClick={() => toggleArtist(artist.id)}
                    style={{
                      padding: '4px 8px',
                      border: `1px solid ${autoArtists.includes(artist.id) ? 'var(--color-primary)' : 'var(--color-border)'}`,
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: autoArtists.includes(artist.id)
                        ? 'var(--color-primary)20'
                        : 'transparent',
                      color: 'var(--color-text)',
                      cursor: 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    {artist.name}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 'var(--spacing-sm)', justifyContent: 'flex-end' }}>
              <button
                onClick={onClose}
                style={{
                  padding: 'var(--spacing-sm) var(--spacing-md)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'transparent',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleCreateAutoMix}
                disabled={loading}
                style={{
                  padding: 'var(--spacing-sm) var(--spacing-md)',
                  border: 'none',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: !loading ? 'var(--color-primary)' : 'var(--color-background-secondary)',
                  color: 'white',
                  cursor: !loading ? 'pointer' : 'not-allowed'
                }}
              >
                {loading ? 'Creating...' : 'Generate Auto-Mix'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default MixCreator;

