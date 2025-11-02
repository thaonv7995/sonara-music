import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMemo } from 'react';
import TrackCard from './TrackCard';
const RandomMix = ({ randomTracks, playTrack, onShuffle, onActionMenu, }) => {
    // Shuffle tracks when component mounts or tracks change
    const shuffledTracks = useMemo(() => {
        if (randomTracks.length === 0)
            return [];
        return [...randomTracks].sort(() => Math.random() - 0.5);
    }, [randomTracks]);
    const handlePlayAll = () => {
        if (shuffledTracks.length === 0)
            return;
        const head = shuffledTracks[0];
        playTrack(head, shuffledTracks.slice(1));
    };
    return (_jsx("div", { children: _jsxs("section", { className: "section", children: [_jsx("div", { className: "section__header", children: _jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }, children: [_jsxs("div", { children: [_jsx("h2", { className: "section__title", children: "Random Mix" }), _jsx("p", { className: "muted", style: { marginTop: 'var(--spacing-xs)' }, children: "A shuffled mix of random tracks from your library" })] }), _jsx("div", { style: { display: 'flex', gap: 'var(--spacing-sm)' }, children: shuffledTracks.length > 0 && (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", className: "ghost-button", onClick: handlePlayAll, children: "Play All" }), _jsx("button", { type: "button", className: "ghost-button", onClick: onShuffle, children: "Shuffle" })] })) })] }) }), shuffledTracks.length > 0 ? (_jsx("div", { className: "track-grid", children: shuffledTracks.map((track) => (_jsx(TrackCard, { track: track, onPlay: playTrack, onActionMenu: onActionMenu }, track.id))) })) : (_jsx("p", { style: { textAlign: 'center', color: 'var(--color-text-secondary)', padding: 'var(--spacing-xl)' }, children: "No tracks available for random mix" }))] }) }));
};
export default RandomMix;
