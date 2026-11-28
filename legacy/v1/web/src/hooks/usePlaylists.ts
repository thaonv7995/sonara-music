import { useEffect, useState, useCallback } from 'react';
import {
  getPlaylists,
  createPlaylist as createPlaylistAPI,
  updatePlaylist as updatePlaylistAPI,
  deletePlaylist as deletePlaylistAPI,
  getPlaylistTracks,
  addTrackToPlaylist as addTrackAPI,
  removeTrackFromPlaylist as removeTrackAPI,
  type Playlist,
  type CreatePlaylistInput,
  type UpdatePlaylistInput,
} from '../utils/api';
import { getAccessToken } from '../utils/tokenStorage';

export const usePlaylists = () => {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch all playlists
  const fetchPlaylists = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setPlaylists([]);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const result = await getPlaylists({ limit: 100 });
      setPlaylists(result.items || []);
    } catch (err) {
      console.error('Failed to fetch playlists:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch playlists');
      setPlaylists([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initialize: fetch playlists
  useEffect(() => {
    fetchPlaylists();
  }, [fetchPlaylists]);

  // Create new playlist
  const createPlaylist = useCallback(async (data: CreatePlaylistInput): Promise<Playlist> => {
    try {
      setError(null);
      const newPlaylist = await createPlaylistAPI(data);
      setPlaylists((prev) => [newPlaylist, ...prev]);
      return newPlaylist;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to create playlist';
      setError(errorMsg);
      throw err;
    }
  }, []);

  // Update playlist
  const updatePlaylist = useCallback(async (id: number, data: UpdatePlaylistInput): Promise<Playlist> => {
    try {
      setError(null);
      const updatedPlaylist = await updatePlaylistAPI(id, data);
      setPlaylists((prev) =>
        prev.map((p) => (p.id === id ? updatedPlaylist : p))
      );
      return updatedPlaylist;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to update playlist';
      setError(errorMsg);
      throw err;
    }
  }, []);

  // Delete playlist
  const deletePlaylist = useCallback(async (id: number): Promise<void> => {
    try {
      setError(null);
      await deletePlaylistAPI(id);
      setPlaylists((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to delete playlist';
      setError(errorMsg);
      throw err;
    }
  }, []);

  // Add track to playlist
  const addTrackToPlaylist = useCallback(async (playlistId: number, trackId: number): Promise<void> => {
    try {
      setError(null);
      await addTrackAPI(playlistId, trackId);
      // Update track count
      setPlaylists((prev) =>
        prev.map((p) => (p.id === playlistId ? { ...p, trackCount: p.trackCount + 1 } : p))
      );
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to add track to playlist';
      setError(errorMsg);
      throw err;
    }
  }, []);

  // Remove track from playlist
  const removeTrackFromPlaylist = useCallback(async (playlistId: number, trackId: number): Promise<void> => {
    try {
      setError(null);
      await removeTrackAPI(playlistId, trackId);
      // Update track count
      setPlaylists((prev) =>
        prev.map((p) => (p.id === playlistId ? { ...p, trackCount: Math.max(0, p.trackCount - 1) } : p))
      );
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to remove track from playlist';
      setError(errorMsg);
      throw err;
    }
  }, []);

  return {
    playlists,
    isLoading,
    error,
    fetchPlaylists,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    getPlaylistTracks,
  };
};
