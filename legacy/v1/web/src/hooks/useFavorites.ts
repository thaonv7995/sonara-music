import { useEffect, useState, useCallback } from 'react';
import { getFavorites, addFavorite as addFavoriteAPI, removeFavorite as removeFavoriteAPI } from '../utils/api';
import { getAccessToken } from '../utils/tokenStorage';

const STORAGE_KEY = 'personal-music:favorites';
const MIGRATED_KEY = 'personal-music:favorites-migrated';

type FavoriteMap = Record<number, true>;

const readFavorites = (): FavoriteMap => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) as FavoriteMap) : {};
  } catch {
    return {};
  }
};

const writeFavorites = (map: FavoriteMap) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
};

export const useFavorites = () => {
  const [favorites, setFavorites] = useState<FavoriteMap>({});
  const [isLoading, setIsLoading] = useState(false);

  // Fetch favorites from backend
  const fetchFavorites = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      // Not authenticated, use localStorage only
      setFavorites(readFavorites());
      return;
    }

    try {
      setIsLoading(true);
      const result = await getFavorites();
      const favoriteMap: FavoriteMap = {};

      if (result.tracks && Array.isArray(result.tracks)) {
        result.tracks.forEach((track: any) => {
          favoriteMap[track.id] = true;
        });
      }

      setFavorites(favoriteMap);
      writeFavorites(favoriteMap);
    } catch (error) {
      console.error('Failed to fetch favorites:', error);
      // Fallback to localStorage
      setFavorites(readFavorites());
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Migrate localStorage favorites to backend (one-time)
  const migrateLocalFavorites = useCallback(async () => {
    const token = getAccessToken();
    const migrated = localStorage.getItem(MIGRATED_KEY);

    if (!token || migrated === 'true') {
      return;
    }

    const localFavorites = readFavorites();
    const trackIds = Object.keys(localFavorites).map(Number);

    if (trackIds.length === 0) {
      localStorage.setItem(MIGRATED_KEY, 'true');
      return;
    }

    try {
      // Upload all local favorites to backend
      await Promise.all(
        trackIds.map(trackId =>
          addFavoriteAPI(trackId).catch(err => console.warn(`Failed to migrate favorite ${trackId}:`, err))
        )
      );
      localStorage.setItem(MIGRATED_KEY, 'true');
      console.log(`Migrated ${trackIds.length} favorites to backend`);
    } catch (error) {
      console.error('Failed to migrate favorites:', error);
    }
  }, []);

  // Initialize: fetch from backend or localStorage
  useEffect(() => {
    const init = async () => {
      await migrateLocalFavorites();
      await fetchFavorites();
    };
    init();
  }, [migrateLocalFavorites, fetchFavorites]);

  const toggleFavorite = useCallback(async (trackId: number) => {
    const token = getAccessToken();
    const wasFavorite = favorites[trackId];

    // Optimistic update
    setFavorites((prev) => {
      const next = { ...prev };
      if (next[trackId]) {
        delete next[trackId];
      } else {
        next[trackId] = true;
      }
      writeFavorites(next);
      return next;
    });

    // Sync with backend if authenticated
    if (token) {
      try {
        if (wasFavorite) {
          await removeFavoriteAPI(trackId);
        } else {
          await addFavoriteAPI(trackId);
        }
      } catch (error) {
        console.error('Failed to sync favorite:', error);
        // Rollback on error
        setFavorites((prev) => {
          const next = { ...prev };
          if (wasFavorite) {
            next[trackId] = true;
          } else {
            delete next[trackId];
          }
          writeFavorites(next);
          return next;
        });
      }
    }
  }, [favorites]);

  const isFavorite = useCallback((trackId: number) => Boolean(favorites[trackId]), [favorites]);

  return {
    favorites: Object.keys(favorites).map(Number),
    isFavorite,
    toggleFavorite,
    isLoading,
    refreshFavorites: fetchFavorites
  };
};
