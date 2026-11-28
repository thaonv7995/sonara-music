import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
const API_BASE = (import.meta.env.VITE_API_BASE ?? 'https://api-be-music.thaonv.site/api/v1').replace(/\/$/, '');
const MixCreator = ({ tracks, onClose, onSuccess }) => {
    const [mode, setMode] = useState('manual');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    // Manual mode state
    const [selectedTracks, setSelectedTracks] = useState([]);
    const [title, setTitle] = useState('');
    // Auto mode state
    const [autoCount, setAutoCount] = useState(3);
    const [autoGenres, setAutoGenres] = useState([]);
    const [autoArtists, setAutoArtists] = useState([]);
    const availableGenres = Array.from(new Set(tracks.flatMap(t => t.genres.map(g => g.name)))).sort();
    const availableArtists = Array.from(new Set(tracks.flatMap(t => t.artists.map(a => ({ id: a.id, name: a.name }))))).reduce((acc, artist) => {
        if (!acc.find(a => a.id === artist.id)) {
            acc.push(artist);
        }
        return acc;
    }, []).sort((a, b) => a.name.localeCompare(b.name));
    const handleCreateManualMix = async () => {
        if (selectedTracks.length < 2) {
            setError('Please select at least 2 tracks');
            return;
        }
        setLoading(true);
        setError(null);
        try {
            const input = {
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
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create mix');
        }
        finally {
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
            const input = {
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
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to create auto-mix');
        }
        finally {
            setLoading(false);
        }
    };
    const toggleTrackSelection = (trackId) => {
        setSelectedTracks(prev => prev.includes(trackId)
            ? prev.filter(id => id !== trackId)
            : [...prev, trackId]);
    };
    const toggleGenre = (genre) => {
        setAutoGenres(prev => prev.includes(genre)
            ? prev.filter(g => g !== genre)
            : [...prev, genre]);
    };
    const toggleArtist = (artistId) => {
        setAutoArtists(prev => prev.includes(artistId)
            ? prev.filter(id => id !== artistId)
            : [...prev, artistId]);
    };
    return (_jsx("div", { style: {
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
        }, children: _jsxs("div", { style: {
                backgroundColor: 'var(--color-surface)',
                borderRadius: 'var(--radius-lg)',
                padding: 'var(--spacing-xl)',
                maxWidth: '800px',
                width: '100%',
                maxHeight: '90vh',
                overflow: 'auto',
                boxShadow: '0 4px 20px rgba(0, 0, 0, 0.3)'
            }, children: [_jsxs("div", { style: {
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 'var(--spacing-lg)'
                    }, children: [_jsx("h2", { style: { margin: 0 }, children: "Create Mix" }), _jsx("button", { onClick: onClose, style: {
                                background: 'none',
                                border: 'none',
                                fontSize: '24px',
                                cursor: 'pointer',
                                color: 'var(--color-text)'
                            }, children: "\u00D7" })] }), _jsxs("div", { style: {
                        display: 'flex',
                        gap: 'var(--spacing-sm)',
                        marginBottom: 'var(--spacing-lg)',
                        borderBottom: '1px solid var(--color-border)',
                        paddingBottom: 'var(--spacing-md)'
                    }, children: [_jsx("button", { onClick: () => setMode('manual'), style: {
                                padding: 'var(--spacing-sm) var(--spacing-md)',
                                border: 'none',
                                borderBottom: `2px solid ${mode === 'manual' ? 'var(--color-primary)' : 'transparent'}`,
                                backgroundColor: 'transparent',
                                color: 'var(--color-text)',
                                cursor: 'pointer',
                                fontWeight: mode === 'manual' ? '600' : '400'
                            }, children: "Manual Mix" }), _jsx("button", { onClick: () => setMode('auto'), style: {
                                padding: 'var(--spacing-sm) var(--spacing-md)',
                                border: 'none',
                                borderBottom: `2px solid ${mode === 'auto' ? 'var(--color-primary)' : 'transparent'}`,
                                backgroundColor: 'transparent',
                                color: 'var(--color-text)',
                                cursor: 'pointer',
                                fontWeight: mode === 'auto' ? '600' : '400'
                            }, children: "Auto Mix" })] }), error && (_jsx("div", { className: "notice notice--error", style: { marginBottom: 'var(--spacing-md)' }, children: error })), mode === 'manual' ? (_jsxs("div", { children: [_jsxs("div", { style: { marginBottom: 'var(--spacing-md)' }, children: [_jsx("label", { style: { display: 'block', marginBottom: 'var(--spacing-xs)' }, children: "Title (optional)" }), _jsx("input", { type: "text", value: title, onChange: (e) => setTitle(e.target.value), placeholder: "My Awesome Mix", style: {
                                        width: '100%',
                                        padding: 'var(--spacing-sm)',
                                        border: '1px solid var(--color-border)',
                                        borderRadius: 'var(--radius-sm)',
                                        fontSize: '14px'
                                    } })] }), _jsxs("div", { style: { marginBottom: 'var(--spacing-md)' }, children: [_jsxs("label", { style: { display: 'block', marginBottom: 'var(--spacing-xs)' }, children: ["Select Tracks (", selectedTracks.length, " selected, minimum 2)"] }), _jsx("div", { style: {
                                        maxHeight: '400px',
                                        overflowY: 'auto',
                                        border: '1px solid var(--color-border)',
                                        borderRadius: 'var(--radius-sm)',
                                        padding: 'var(--spacing-sm)'
                                    }, children: tracks.filter(t => t.status === 'ready').map(track => (_jsxs("div", { onClick: () => toggleTrackSelection(track.id), style: {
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
                                        }, children: [_jsx("input", { type: "checkbox", checked: selectedTracks.includes(track.id), onChange: () => { }, onClick: (e) => e.stopPropagation() }), _jsxs("span", { style: { flex: 1 }, children: [track.title, " - ", track.artists.map(a => a.name).join(', ')] })] }, track.id))) })] }), _jsxs("div", { style: { display: 'flex', gap: 'var(--spacing-sm)', justifyContent: 'flex-end' }, children: [_jsx("button", { onClick: onClose, style: {
                                        padding: 'var(--spacing-sm) var(--spacing-md)',
                                        border: '1px solid var(--color-border)',
                                        borderRadius: 'var(--radius-sm)',
                                        backgroundColor: 'transparent',
                                        cursor: 'pointer'
                                    }, children: "Cancel" }), _jsx("button", { onClick: handleCreateManualMix, disabled: loading || selectedTracks.length < 2, style: {
                                        padding: 'var(--spacing-sm) var(--spacing-md)',
                                        border: 'none',
                                        borderRadius: 'var(--radius-sm)',
                                        backgroundColor: selectedTracks.length >= 2 && !loading
                                            ? 'var(--color-primary)'
                                            : 'var(--color-background-secondary)',
                                        color: 'white',
                                        cursor: selectedTracks.length >= 2 && !loading ? 'pointer' : 'not-allowed'
                                    }, children: loading ? 'Creating...' : 'Create Mix' })] })] })) : (_jsxs("div", { children: [_jsxs("div", { style: { marginBottom: 'var(--spacing-md)' }, children: [_jsx("label", { style: { display: 'block', marginBottom: 'var(--spacing-xs)' }, children: "Number of Tracks (2-5)" }), _jsx("input", { type: "number", min: 2, max: 5, value: autoCount, onChange: (e) => setAutoCount(Math.max(2, Math.min(5, parseInt(e.target.value) || 2))), style: {
                                        width: '100px',
                                        padding: 'var(--spacing-sm)',
                                        border: '1px solid var(--color-border)',
                                        borderRadius: 'var(--radius-sm)',
                                        fontSize: '14px'
                                    } })] }), _jsxs("div", { style: { marginBottom: 'var(--spacing-md)' }, children: [_jsx("label", { style: { display: 'block', marginBottom: 'var(--spacing-xs)' }, children: "Filter by Genres (optional)" }), _jsx("div", { style: {
                                        maxHeight: '200px',
                                        overflowY: 'auto',
                                        border: '1px solid var(--color-border)',
                                        borderRadius: 'var(--radius-sm)',
                                        padding: 'var(--spacing-sm)',
                                        display: 'flex',
                                        flexWrap: 'wrap',
                                        gap: 'var(--spacing-xs)'
                                    }, children: availableGenres.map(genre => (_jsx("button", { onClick: () => toggleGenre(genre), style: {
                                            padding: '4px 8px',
                                            border: `1px solid ${autoGenres.includes(genre) ? 'var(--color-primary)' : 'var(--color-border)'}`,
                                            borderRadius: 'var(--radius-sm)',
                                            backgroundColor: autoGenres.includes(genre)
                                                ? 'var(--color-primary)20'
                                                : 'transparent',
                                            color: 'var(--color-text)',
                                            cursor: 'pointer',
                                            fontSize: '12px'
                                        }, children: genre }, genre))) })] }), _jsxs("div", { style: { marginBottom: 'var(--spacing-md)' }, children: [_jsx("label", { style: { display: 'block', marginBottom: 'var(--spacing-xs)' }, children: "Filter by Artists (optional)" }), _jsx("div", { style: {
                                        maxHeight: '200px',
                                        overflowY: 'auto',
                                        border: '1px solid var(--color-border)',
                                        borderRadius: 'var(--radius-sm)',
                                        padding: 'var(--spacing-sm)',
                                        display: 'flex',
                                        flexWrap: 'wrap',
                                        gap: 'var(--spacing-xs)'
                                    }, children: availableArtists.slice(0, 50).map(artist => (_jsx("button", { onClick: () => toggleArtist(artist.id), style: {
                                            padding: '4px 8px',
                                            border: `1px solid ${autoArtists.includes(artist.id) ? 'var(--color-primary)' : 'var(--color-border)'}`,
                                            borderRadius: 'var(--radius-sm)',
                                            backgroundColor: autoArtists.includes(artist.id)
                                                ? 'var(--color-primary)20'
                                                : 'transparent',
                                            color: 'var(--color-text)',
                                            cursor: 'pointer',
                                            fontSize: '12px'
                                        }, children: artist.name }, artist.id))) })] }), _jsxs("div", { style: { display: 'flex', gap: 'var(--spacing-sm)', justifyContent: 'flex-end' }, children: [_jsx("button", { onClick: onClose, style: {
                                        padding: 'var(--spacing-sm) var(--spacing-md)',
                                        border: '1px solid var(--color-border)',
                                        borderRadius: 'var(--radius-sm)',
                                        backgroundColor: 'transparent',
                                        cursor: 'pointer'
                                    }, children: "Cancel" }), _jsx("button", { onClick: handleCreateAutoMix, disabled: loading, style: {
                                        padding: 'var(--spacing-sm) var(--spacing-md)',
                                        border: 'none',
                                        borderRadius: 'var(--radius-sm)',
                                        backgroundColor: !loading ? 'var(--color-primary)' : 'var(--color-background-secondary)',
                                        color: 'white',
                                        cursor: !loading ? 'pointer' : 'not-allowed'
                                    }, children: loading ? 'Creating...' : 'Generate Auto-Mix' })] })] }))] }) }));
};
export default MixCreator;
