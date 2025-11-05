import React, { useEffect, useState } from 'react';
import { getPopularTracks, getListeningStats, type ListeningStats } from '../utils/api';
import type { Track } from '../types';

interface AnalyticsProps {
  onPlay: (track: Track) => void;
  currentTrack?: Track | null;
}

interface PopularTrack extends Track {
  playCount?: number;
}

const Analytics: React.FC<AnalyticsProps> = ({ onPlay, currentTrack }) => {
  const [popularTracks, setPopularTracks] = useState<PopularTrack[]>([]);
  const [stats, setStats] = useState<ListeningStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [popularData, statsData] = await Promise.all([
          getPopularTracks(20),
          getListeningStats()
        ]);
        setPopularTracks(popularData.tracks || []);
        setStats(statsData);
      } catch (err) {
        console.error('Failed to fetch analytics:', err);
        setError(err instanceof Error ? err.message : 'Failed to load analytics');
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, []);

  const formatDuration = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hours > 0) {
      return `${hours}h ${mins}m`;
    }
    return `${mins}m`;
  };

  const formatNumber = (num: number) => {
    return num.toLocaleString();
  };

  return (
    <div style={{ padding: 'var(--spacing-lg)' }}>
      {/* Header */}
      <div style={{ marginBottom: 'var(--spacing-xl)' }}>
        <h2 style={{ margin: '0 0 var(--spacing-xs) 0', fontSize: '24px' }}>
          Analytics & Insights
        </h2>
        <p style={{ margin: 0, color: 'var(--color-text-secondary)', fontSize: '14px' }}>
          Track your listening habits and discover trends
        </p>
      </div>

      {/* Error */}
      {error && (
        <div
          style={{
            padding: 'var(--spacing-md)',
            backgroundColor: 'var(--color-error)20',
            color: 'var(--color-error)',
            borderRadius: 'var(--radius-sm)',
            marginBottom: 'var(--spacing-md)',
          }}
        >
          {error}
        </div>
      )}

      {/* Loading */}
      {isLoading ? (
        <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)' }}>
          Loading analytics...
        </p>
      ) : (
        <>
          {/* Stats Cards */}
          {stats && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: 'var(--spacing-md)',
                marginBottom: 'var(--spacing-xl)',
              }}
            >
              <div
                style={{
                  backgroundColor: 'var(--color-surface)',
                  padding: 'var(--spacing-lg)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <p
                  style={{
                    margin: '0 0 var(--spacing-xs) 0',
                    fontSize: '12px',
                    color: 'var(--color-text-secondary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                  }}
                >
                  Total Plays
                </p>
                <p style={{ margin: 0, fontSize: '32px', fontWeight: '600' }}>
                  {formatNumber(stats.totalPlays)}
                </p>
              </div>

              <div
                style={{
                  backgroundColor: 'var(--color-surface)',
                  padding: 'var(--spacing-lg)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <p
                  style={{
                    margin: '0 0 var(--spacing-xs) 0',
                    fontSize: '12px',
                    color: 'var(--color-text-secondary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                  }}
                >
                  Listening Time
                </p>
                <p style={{ margin: 0, fontSize: '32px', fontWeight: '600' }}>
                  {formatDuration(stats.totalListeningTime)}
                </p>
              </div>

              <div
                style={{
                  backgroundColor: 'var(--color-surface)',
                  padding: 'var(--spacing-lg)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <p
                  style={{
                    margin: '0 0 var(--spacing-xs) 0',
                    fontSize: '12px',
                    color: 'var(--color-text-secondary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                  }}
                >
                  Unique Tracks
                </p>
                <p style={{ margin: 0, fontSize: '32px', fontWeight: '600' }}>
                  {formatNumber(stats.uniqueTracks)}
                </p>
              </div>

              <div
                style={{
                  backgroundColor: 'var(--color-surface)',
                  padding: 'var(--spacing-lg)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <p
                  style={{
                    margin: '0 0 var(--spacing-xs) 0',
                    fontSize: '12px',
                    color: 'var(--color-text-secondary)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.5px',
                  }}
                >
                  Avg Session
                </p>
                <p style={{ margin: 0, fontSize: '32px', fontWeight: '600' }}>
                  {formatDuration(stats.averageSessionDuration)}
                </p>
              </div>
            </div>
          )}

          {/* Popular Tracks */}
          <div>
            <h3
              style={{
                margin: '0 0 var(--spacing-md) 0',
                fontSize: '18px',
                fontWeight: '600',
              }}
            >
              Most Played Tracks
            </h3>

            {popularTracks.length === 0 ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: 'var(--spacing-xl)',
                  color: 'var(--color-text-secondary)',
                  backgroundColor: 'var(--color-surface)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <p style={{ fontSize: '48px', margin: '0 0 var(--spacing-md) 0' }}>📊</p>
                <p style={{ margin: 0 }}>No play data yet</p>
                <p style={{ fontSize: '12px', margin: '8px 0 0 0' }}>
                  Start listening to see your stats!
                </p>
              </div>
            ) : (
              <div
                style={{
                  backgroundColor: 'var(--color-surface)',
                  borderRadius: 'var(--radius-md)',
                  overflow: 'hidden',
                }}
              >
                {popularTracks.map((track, index) => (
                  <div
                    key={track.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 'var(--spacing-md)',
                      padding: 'var(--spacing-md)',
                      borderBottom:
                        index < popularTracks.length - 1
                          ? '1px solid var(--color-border)'
                          : 'none',
                      backgroundColor:
                        currentTrack?.id === track.id
                          ? 'var(--color-primary)20'
                          : 'transparent',
                      transition: 'background-color 0.2s',
                    }}
                    onMouseEnter={(e) => {
                      if (currentTrack?.id !== track.id) {
                        e.currentTarget.style.backgroundColor = 'var(--color-background)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (currentTrack?.id !== track.id) {
                        e.currentTarget.style.backgroundColor = 'transparent';
                      }
                    }}
                  >
                    {/* Rank */}
                    <span
                      style={{
                        width: '32px',
                        textAlign: 'center',
                        fontSize: '18px',
                        fontWeight: '600',
                        color:
                          index < 3 ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                      }}
                    >
                      {index + 1}
                    </span>

                    {/* Track Info */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p
                        style={{
                          margin: 0,
                          fontSize: '14px',
                          fontWeight: '500',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {track.title}
                      </p>
                      <p
                        style={{
                          margin: '4px 0 0 0',
                          fontSize: '12px',
                          color: 'var(--color-text-secondary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {track.artists?.map((a: any) => a.name).join(', ') || 'Unknown Artist'}
                      </p>
                    </div>

                    {/* Play Count */}
                    {track.playCount && (
                      <span
                        style={{
                          fontSize: '12px',
                          color: 'var(--color-text-secondary)',
                          marginRight: 'var(--spacing-md)',
                        }}
                      >
                        {formatNumber(track.playCount)} plays
                      </span>
                    )}

                    {/* Play Button */}
                    <button
                      onClick={() => onPlay(track)}
                      style={{
                        padding: 'var(--spacing-xs) var(--spacing-sm)',
                        backgroundColor: 'var(--color-primary)',
                        color: 'white',
                        border: 'none',
                        borderRadius: 'var(--radius-sm)',
                        cursor: 'pointer',
                        fontSize: '12px',
                      }}
                    >
                      {currentTrack?.id === track.id ? '⏸' : '▶'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Top Genres */}
          {stats && stats.topGenres && stats.topGenres.length > 0 && (
            <div style={{ marginTop: 'var(--spacing-xl)' }}>
              <h3
                style={{
                  margin: '0 0 var(--spacing-md) 0',
                  fontSize: '18px',
                  fontWeight: '600',
                }}
              >
                Top Genres
              </h3>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 'var(--spacing-sm)',
                }}
              >
                {stats.topGenres.map((genre) => (
                  <div
                    key={genre.genre}
                    style={{
                      padding: 'var(--spacing-sm) var(--spacing-md)',
                      backgroundColor: 'var(--color-surface)',
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <span style={{ fontWeight: '500' }}>{genre.genre}</span>
                    <span
                      style={{
                        marginLeft: 'var(--spacing-xs)',
                        color: 'var(--color-text-secondary)',
                        fontSize: '12px',
                      }}
                    >
                      {genre.count} plays
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Analytics;
