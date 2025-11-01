import { useEffect, useState } from 'react';
const STORAGE_KEY = 'personal-music:favorites';
const readFavorites = () => {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        return stored ? JSON.parse(stored) : {};
    }
    catch {
        return {};
    }
};
const writeFavorites = (map) => {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    }
    catch {
        // ignore storage errors
    }
};
export const useFavorites = () => {
    const [favorites, setFavorites] = useState({});
    useEffect(() => {
        setFavorites(readFavorites());
    }, []);
    const toggleFavorite = (trackId) => {
        setFavorites((prev) => {
            const next = { ...prev };
            if (next[trackId]) {
                delete next[trackId];
            }
            else {
                next[trackId] = true;
            }
            writeFavorites(next);
            return next;
        });
    };
    const isFavorite = (trackId) => Boolean(favorites[trackId]);
    return { favorites: Object.keys(favorites).map(Number), isFavorite, toggleFavorite };
};
