import { describe, expect, it } from 'vitest';
import { isSupportedMusicPage } from './background.js';
import { computeCaptureStats } from './storage.js';

describe('@music/extension Universal Clipper v2', () => {
  it('recognizes YouTube, YouTube Music, SoundCloud, and Bandcamp track URLs', () => {
    expect(isSupportedMusicPage('https://music.youtube.com/watch?v=abc123XYZ')).toBe(true);
    expect(isSupportedMusicPage('https://soundcloud.com/artist/track')).toBe(true);
    expect(isSupportedMusicPage('https://artist.bandcamp.com/track/song')).toBe(true);
    expect(isSupportedMusicPage('https://news.ycombinator.com')).toBe(false);
  });

  it('calculates 24h, 7d, total, and duplicate capture statistics accurately', () => {
    const now = 1_700_500_000_000;
    const stats = computeCaptureStats(
      [
        {
          id: '1',
          trackId: 10,
          title: 'Song A',
          url: 'https://youtu.be/a',
          provider: 'youtube',
          status: 'queued',
          capturedAtMs: now - 3_600_000,
        },
        {
          id: '2',
          trackId: 11,
          title: 'Song B',
          url: 'https://youtu.be/b',
          provider: 'youtube',
          status: 'already_ready',
          capturedAtMs: now - 3 * 86_400_000,
        },
      ],
      now,
    );
    expect(stats.total).toBe(2);
    expect(stats.last24h).toBe(1);
    expect(stats.last7d).toBe(2);
    expect(stats.duplicates).toBe(1);
  });
});
