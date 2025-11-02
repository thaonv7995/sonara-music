import React, { useEffect, useState } from 'react';
import { Mix, MixListResponse } from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE ?? 'https://api-be-music.thaonv.site/api').replace(/\/$/, '');

interface MixGalleryProps {
  playMix?: (mix: Mix) => void;
  onCreateMix?: () => void;
}

const MixGallery: React.FC<MixGalleryProps> = ({ playMix, onCreateMix }) => {
  const [mixes, setMixes] = useState<Mix[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'ready' | 'processing' | 'pending'>('all');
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
      if (!response.ok) throw new Error('Failed to fetch mixes');
      
      const data: MixListResponse = await response.json();
      setMixes(data.items);
      setTotalPages(data.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMixes();
  }, [page, statusFilter]);

  const handleDelete = async (mixId: number) => {
    if (!confirm('Are you sure you want to delete this mix?')) return;
    
    try {
      const response = await fetch(`${API_BASE}/v1/mixes/${mixId}`, {
        method: 'DELETE'
      });
      if (!response.ok) throw new Error('Failed to delete mix');
      await fetchMixes();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete mix');
    }
  };

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return '';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getStatusBadge = (status: Mix['status']) => {
    const colors = {
      ready: 'var(--color-success)',
      processing: 'var(--color-warning)',
      pending: 'var(--color-info)',
      failed: 'var(--color-error)'
    };
    return (
      <span style={{
        padding: '4px 8px',
        borderRadius: '4px',
        fontSize: '12px',
        backgroundColor: colors[status] + '20',
        color: colors[status],
        fontWeight: '500'
      }}>
        {status}
      </span>
    );
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--spacing-lg)' }}>
        <h2 className="section__title">Mixes</h2>
        <button
          onClick={onCreateMix}
          style={{
            padding: 'var(--spacing-sm) var(--spacing-md)',
            backgroundColor: 'var(--color-primary)',
            color: 'white',
            border: 'none',
            borderRadius: 'var(--radius-md)',
            cursor: 'pointer',
            fontWeight: '500'
          }}
        >
          + Create Mix
        </button>
      </div>

      {/* Filters */}
      <div style={{ marginBottom: 'var(--spacing-md)', display: 'flex', gap: 'var(--spacing-sm)' }}>
        {(['all', 'ready', 'processing', 'pending'] as const).map(filter => (
          <button
            key={filter}
            onClick={() => {
              setStatusFilter(filter);
              setPage(1);
            }}
            style={{
              padding: '6px 12px',
              border: `1px solid ${statusFilter === filter ? 'var(--color-primary)' : 'var(--color-border)'}`,
              borderRadius: 'var(--radius-sm)',
              backgroundColor: statusFilter === filter ? 'var(--color-primary)' : 'transparent',
              color: statusFilter === filter ? 'white' : 'var(--color-text)',
              cursor: 'pointer',
              textTransform: 'capitalize'
            }}
          >
            {filter}
          </button>
        ))}
      </div>

      {error && <div className="notice notice--error">{error}</div>}

      {loading && mixes.length === 0 ? (
        <div>Loading mixes...</div>
      ) : mixes.length === 0 ? (
        <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)', padding: 'var(--spacing-xl)' }}>
          No mixes found
        </p>
      ) : (
        <>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
            gap: 'var(--spacing-md)'
          }}>
            {mixes.map(mix => (
              <div
                key={mix.id}
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderRadius: 'var(--radius-md)',
                  padding: 'var(--spacing-md)',
                  cursor: mix.status === 'ready' && playMix ? 'pointer' : 'default',
                  border: '1px solid var(--color-border)',
                  transition: 'transform 0.2s',
                }}
                onMouseEnter={(e) => {
                  if (mix.status === 'ready' && playMix) {
                    e.currentTarget.style.transform = 'scale(1.02)';
                  }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'scale(1)';
                }}
                onClick={() => mix.status === 'ready' && playMix && playMix(mix)}
              >
                {/* Placeholder artwork */}
                <div style={{
                  width: '100%',
                  aspectRatio: '1',
                  backgroundColor: 'var(--color-background-secondary)',
                  borderRadius: 'var(--radius-sm)',
                  marginBottom: 'var(--spacing-sm)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '48px'
                }}>
                  🎵
                </div>

                <div style={{ marginBottom: 'var(--spacing-xs)' }}>
                  <h3 style={{
                    fontSize: '14px',
                    fontWeight: '600',
                    margin: 0,
                    marginBottom: '4px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}>
                    {mix.title}
                  </h3>
                  <p style={{
                    fontSize: '12px',
                    color: 'var(--color-text-secondary)',
                    margin: 0
                  }}>
                    {mix.mixType === 'auto' ? 'Auto Mix' : 'Manual Mix'}
                    {mix.bpm && ` • ${mix.bpm} BPM`}
                    {mix.keySignature && ` • ${mix.keySignature}`}
                  </p>
                </div>

                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 'var(--spacing-xs)'
                }}>
                  {getStatusBadge(mix.status)}
                  {mix.durationSec && (
                    <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                      {formatDuration(mix.durationSec)}
                    </span>
                  )}
                </div>

                {mix.status === 'ready' && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      playMix && playMix(mix);
                    }}
                    style={{
                      marginTop: 'var(--spacing-sm)',
                      width: '100%',
                      padding: 'var(--spacing-xs)',
                      backgroundColor: 'var(--color-primary)',
                      color: 'white',
                      border: 'none',
                      borderRadius: 'var(--radius-sm)',
                      cursor: 'pointer',
                      fontSize: '12px'
                    }}
                  >
                    Play
                  </button>
                )}

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(mix.id);
                  }}
                  style={{
                    marginTop: 'var(--spacing-xs)',
                    width: '100%',
                    padding: 'var(--spacing-xs)',
                    backgroundColor: 'transparent',
                    color: 'var(--color-error)',
                    border: '1px solid var(--color-error)',
                    borderRadius: 'var(--radius-sm)',
                    cursor: 'pointer',
                    fontSize: '12px'
                  }}
                >
                  Delete
                </button>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 'var(--spacing-sm)',
              marginTop: 'var(--spacing-lg)'
            }}>
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                style={{
                  padding: 'var(--spacing-xs) var(--spacing-sm)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: page === 1 ? 'var(--color-background-secondary)' : 'transparent',
                  cursor: page === 1 ? 'not-allowed' : 'pointer'
                }}
              >
                Previous
              </button>
              <span style={{
                padding: 'var(--spacing-xs) var(--spacing-sm)',
                display: 'flex',
                alignItems: 'center'
              }}>
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                style={{
                  padding: 'var(--spacing-xs) var(--spacing-sm)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: page === totalPages ? 'var(--color-background-secondary)' : 'transparent',
                  cursor: page === totalPages ? 'not-allowed' : 'pointer'
                }}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default MixGallery;

