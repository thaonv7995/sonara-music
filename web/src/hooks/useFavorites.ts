import { useEffect, useState } from 'react';

const STORAGE_KEY = 'personal-music:favorites';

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

  useEffect(() => {
    setFavorites(readFavorites());
  }, []);

  const toggleFavorite = (trackId: number) => {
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
  };

  const isFavorite = (trackId: number) => Boolean(favorites[trackId]);

  return { favorites: Object.keys(favorites).map(Number), isFavorite, toggleFavorite };
};
