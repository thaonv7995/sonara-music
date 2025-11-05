import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
const API_BASE = (import.meta.env.VITE_API_BASE ?? 'https://api-be-music.thaonv.site/api/v1').replace(/\/$/, '');
const MixGallery = ({ playMix, onCreateMix }) => {
    const [mixes, setMixes] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [statusFilter, setStatusFilter] = useState('all');
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const fetchMixes = async () => {
        setLoading(true);
        setError(null);
        try {
            const params = new URLSearchParams({
                page: String(page),
                limit: '20'
            });
            if (statusFilter !== 'all') {
                params.append('status', statusFilter);
            }
            const response = await fetch(`${API_BASE}/v1/mixes?${params}`);
            if (!response.ok)
                throw new Error('Failed to fetch mixes');
            const data = await response.json();
            setMixes(data.items);
            setTotalPages(data.totalPages);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Unknown error');
        }
        finally {
            setLoading(false);
        }
    };
    useEffect(() => {
        fetchMixes();
    }, [page, statusFilter]);
    const handleDelete = async (mixId) => {
        if (!confirm('Are you sure you want to delete this mix?'))
            return;
        try {
            const response = await fetch(`${API_BASE}/v1/mixes/${mixId}`, {
                method: 'DELETE'
            });
            if (!response.ok)
                throw new Error('Failed to delete mix');
            await fetchMixes();
        }
        catch (err) {
            alert(err instanceof Error ? err.message : 'Failed to delete mix');
        }
    };
    const formatDuration = (seconds) => {
        if (!seconds)
            return '';
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };
    const getStatusBadge = (status) => {
        const colors = {
            ready: 'var(--color-success)',
            processing: 'var(--color-warning)',
            pending: 'var(--color-info)',
            failed: 'var(--color-error)'
        };
        return (_jsx("span", { style: {
                padding: '4px 8px',
                borderRadius: '4px',
                fontSize: '12px',
                backgroundColor: colors[status] + '20',
                color: colors[status],
                fontWeight: '500'
            }, children: status }));
    };
    return (_jsxs("div", { children: [_jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--spacing-lg)' }, children: [_jsx("h2", { className: "section__title", children: "Mixes" }), _jsx("button", { onClick: onCreateMix, style: {
                            padding: 'var(--spacing-sm) var(--spacing-md)',
                            backgroundColor: 'var(--color-primary)',
                            color: 'white',
                            border: 'none',
                            borderRadius: 'var(--radius-md)',
                            cursor: 'pointer',
                            fontWeight: '500'
                        }, children: "+ Create Mix" })] }), _jsx("div", { style: { marginBottom: 'var(--spacing-md)', display: 'flex', gap: 'var(--spacing-sm)' }, children: ['all', 'ready', 'processing', 'pending'].map(filter => (_jsx("button", { onClick: () => {
                        setStatusFilter(filter);
                        setPage(1);
                    }, style: {
                        padding: '6px 12px',
                        border: `1px solid ${statusFilter === filter ? 'var(--color-primary)' : 'var(--color-border)'}`,
                        borderRadius: 'var(--radius-sm)',
                        backgroundColor: statusFilter === filter ? 'var(--color-primary)' : 'transparent',
                        color: statusFilter === filter ? 'white' : 'var(--color-text)',
                        cursor: 'pointer',
                        textTransform: 'capitalize'
                    }, children: filter }, filter))) }), error && _jsx("div", { className: "notice notice--error", children: error }), loading && mixes.length === 0 ? (_jsx("div", { children: "Loading mixes..." })) : mixes.length === 0 ? (_jsx("p", { style: { textAlign: 'center', color: 'var(--color-text-secondary)', padding: 'var(--spacing-xl)' }, children: "No mixes found" })) : (_jsxs(_Fragment, { children: [_jsx("div", { style: {
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                            gap: 'var(--spacing-md)'
                        }, children: mixes.map(mix => (_jsxs("div", { style: {
                                backgroundColor: 'var(--color-surface)',
                                borderRadius: 'var(--radius-md)',
                                padding: 'var(--spacing-md)',
                                cursor: mix.status === 'ready' && playMix ? 'pointer' : 'default',
                                border: '1px solid var(--color-border)',
                                transition: 'transform 0.2s',
                            }, onMouseEnter: (e) => {
                                if (mix.status === 'ready' && playMix) {
                                    e.currentTarget.style.transform = 'scale(1.02)';
                                }
                            }, onMouseLeave: (e) => {
                                e.currentTarget.style.transform = 'scale(1)';
                            }, onClick: () => mix.status === 'ready' && playMix && playMix(mix), children: [_jsx("div", { style: {
                                        width: '100%',
                                        aspectRatio: '1',
                                        backgroundColor: 'var(--color-background-secondary)',
                                        borderRadius: 'var(--radius-sm)',
                                        marginBottom: 'var(--spacing-sm)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontSize: '48px'
                                    }, children: "\uD83C\uDFB5" }), _jsxs("div", { style: { marginBottom: 'var(--spacing-xs)' }, children: [_jsx("h3", { style: {
                                                fontSize: '14px',
                                                fontWeight: '600',
                                                margin: 0,
                                                marginBottom: '4px',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap'
                                            }, children: mix.title }), _jsxs("p", { style: {
                                                fontSize: '12px',
                                                color: 'var(--color-text-secondary)',
                                                margin: 0
                                            }, children: [mix.mixType === 'auto' ? 'Auto Mix' : 'Manual Mix', mix.bpm && ` • ${mix.bpm} BPM`, mix.keySignature && ` • ${mix.keySignature}`] })] }), _jsxs("div", { style: {
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        marginTop: 'var(--spacing-xs)'
                                    }, children: [getStatusBadge(mix.status), mix.durationSec && (_jsx("span", { style: { fontSize: '12px', color: 'var(--color-text-secondary)' }, children: formatDuration(mix.durationSec) }))] }), mix.status === 'ready' && (_jsx("button", { onClick: (e) => {
                                        e.stopPropagation();
                                        playMix && playMix(mix);
                                    }, style: {
                                        marginTop: 'var(--spacing-sm)',
                                        width: '100%',
                                        padding: 'var(--spacing-xs)',
                                        backgroundColor: 'var(--color-primary)',
                                        color: 'white',
                                        border: 'none',
                                        borderRadius: 'var(--radius-sm)',
                                        cursor: 'pointer',
                                        fontSize: '12px'
                                    }, children: "Play" })), _jsx("button", { onClick: (e) => {
                                        e.stopPropagation();
                                        handleDelete(mix.id);
                                    }, style: {
                                        marginTop: 'var(--spacing-xs)',
                                        width: '100%',
                                        padding: 'var(--spacing-xs)',
                                        backgroundColor: 'transparent',
                                        color: 'var(--color-error)',
                                        border: '1px solid var(--color-error)',
                                        borderRadius: 'var(--radius-sm)',
                                        cursor: 'pointer',
                                        fontSize: '12px'
                                    }, children: "Delete" })] }, mix.id))) }), totalPages > 1 && (_jsxs("div", { style: {
                            display: 'flex',
                            justifyContent: 'center',
                            gap: 'var(--spacing-sm)',
                            marginTop: 'var(--spacing-lg)'
                        }, children: [_jsx("button", { onClick: () => setPage(p => Math.max(1, p - 1)), disabled: page === 1, style: {
                                    padding: 'var(--spacing-xs) var(--spacing-sm)',
                                    border: '1px solid var(--color-border)',
                                    borderRadius: 'var(--radius-sm)',
                                    backgroundColor: page === 1 ? 'var(--color-background-secondary)' : 'transparent',
                                    cursor: page === 1 ? 'not-allowed' : 'pointer'
                                }, children: "Previous" }), _jsxs("span", { style: {
                                    padding: 'var(--spacing-xs) var(--spacing-sm)',
                                    display: 'flex',
                                    alignItems: 'center'
                                }, children: ["Page ", page, " of ", totalPages] }), _jsx("button", { onClick: () => setPage(p => Math.min(totalPages, p + 1)), disabled: page === totalPages, style: {
                                    padding: 'var(--spacing-xs) var(--spacing-sm)',
                                    border: '1px solid var(--color-border)',
                                    borderRadius: 'var(--radius-sm)',
                                    backgroundColor: page === totalPages ? 'var(--color-background-secondary)' : 'transparent',
                                    cursor: page === totalPages ? 'not-allowed' : 'pointer'
                                }, children: "Next" })] }))] }))] }));
};
export default MixGallery;
