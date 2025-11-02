import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import '../styles/track-card.css';
const TrackCard = ({ track, onPlay, isPlaying, isFavorite, onActionMenu }) => {
    const artistsLabel = track.artists?.map((artist) => artist.name).join(', ') || 'Unknown Artist';
    const albumArtUrl = track.album?.coverKey
        ? `${import.meta.env.VITE_MEDIA_BASE || 'https://api-be-music.thaonv.site'}/api/storage/${track.album.coverKey}`
        : null;
    const handleClick = (e) => {
        e.stopPropagation();
        onPlay(track);
    };
    const handlePlayClick = (e) => {
        e.stopPropagation();
        onPlay(track);
    };
    const handleActionMenuClick = (e) => {
        e.stopPropagation();
        if (onActionMenu) {
            onActionMenu(track, e);
        }
    };
    const formatDuration = (seconds) => {
        if (!seconds)
            return '';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };
    return (_jsxs("div", { className: `track-card ${isPlaying ? 'track-card--playing' : ''} ${isFavorite ? 'track-card--favorited' : ''}`, onClick: handleClick, children: [isFavorite && (_jsx("div", { className: "track-card__favorite", children: "\u2764\uFE0F" })), _jsxs("div", { className: "track-card__artwork", children: [albumArtUrl ? (_jsx("img", { src: albumArtUrl, alt: track.album?.title || track.title, className: "track-card__artwork-img", onError: (e) => {
                            e.currentTarget.style.display = 'none';
                        } })) : (_jsx("div", { className: "track-card__artwork-placeholder", children: _jsxs("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", children: [_jsx("path", { d: "M9 18V5l12-2v13" }), _jsx("circle", { cx: "6", cy: "18", r: "3" }), _jsx("circle", { cx: "18", cy: "16", r: "3" })] }) })), _jsx("button", { className: "track-card__play-btn", onClick: handlePlayClick, "aria-label": isPlaying ? 'Pause' : 'Play', children: _jsx("span", { className: "track-card__play-icon", children: isPlaying ? '⏸' : '▶' }) }), onActionMenu && (_jsx("button", { className: "track-card__action-btn", onClick: handleActionMenuClick, "aria-label": "More options", title: "More options", children: _jsxs("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round", width: "18", height: "18", children: [_jsx("circle", { cx: "12", cy: "12", r: "1" }), _jsx("circle", { cx: "12", cy: "5", r: "1" }), _jsx("circle", { cx: "12", cy: "19", r: "1" })] }) }))] }), _jsxs("div", { className: "track-card__info", children: [_jsx("div", { className: "track-card__title", title: track.title, children: track.title }), _jsx("div", { className: "track-card__artist", title: artistsLabel, children: artistsLabel }), (track.releaseYear || track.durationSec) && (_jsxs("div", { className: "track-card__metadata", children: [track.releaseYear && (_jsx("span", { className: "track-card__metadata-item", children: track.releaseYear })), track.releaseYear && track.durationSec && (_jsx("span", { className: "track-card__metadata-dot" })), track.durationSec && (_jsx("span", { className: "track-card__metadata-item", children: formatDuration(track.durationSec) }))] }))] })] }));
};
export default TrackCard;
