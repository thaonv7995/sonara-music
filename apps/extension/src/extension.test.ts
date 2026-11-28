import { describe, expect, it } from 'vitest';
import { isSupportedMusicPage } from './background.js';

describe('@music/extension provider detection', () => {
  it('recognizes YouTube, YouTube Music, SoundCloud, and Bandcamp track URLs', () => {
    expect(isSupportedMusicPage('https://music.youtube.com/watch?v=abc123XYZ')).toBe(true);
    expect(isSupportedMusicPage('https://soundcloud.com/artist/track')).toBe(true);
    expect(isSupportedMusicPage('https://artist.bandcamp.com/track/song')).toBe(true);
    expect(isSupportedMusicPage('https://news.ycombinator.com')).toBe(false);
  });
});
