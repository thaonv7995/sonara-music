import { describe, expect, it } from 'vitest';
import {
  findActiveLyricIndex,
  formatLrc,
  getCompatibleCamelotKeys,
  normalizeExternalSourceUrl,
  normalizeSearchText,
  parseLrc,
  scoreHarmonicTransition,
  toCamelotKey,
} from './index.js';
import { buildSignedMediaUrl, verifyPathEmbeddedMediaUri } from './mediaSign.js';

describe('@music/audio-core', () => {
  it('strips Vietnamese diacritics and normalizes search queries', () => {
    expect(normalizeSearchText('Sơn Tùng M-TP — Chạy Ngay Đi! (Official)')).toBe(
      'son tung m tp chay ngay di official',
    );
    expect(normalizeSearchText('Đen Vâu ft. Vũ.')).toBe('den vau ft vu');
  });

  it('canonicalizes YouTube, YouTube Music, SoundCloud, and Bandcamp URLs', () => {
    const yt = normalizeExternalSourceUrl('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD');
    expect(yt.provider).toBe('youtube_music');
    expect(yt.canonicalRef).toBe('youtube:dQw4w9WgXcQ');

    const sc = normalizeExternalSourceUrl('https://soundcloud.com/FKJ/ylang-ylang/');
    expect(sc.provider).toBe('soundcloud');
    expect(sc.canonicalRef).toBe('soundcloud:/fkj/ylang-ylang');
  });

  it('maps musical keys to Camelot wheel and scores harmonic transitions', () => {
    expect(toCamelotKey('A minor')).toBe('8A');
    expect(toCamelotKey('C major')).toBe('8B');
    expect(getCompatibleCamelotKeys('8A')).toEqual(['8A', '7A', '9A', '8B']);

    const compatible = scoreHarmonicTransition(
      { bpm: 124, camelotKey: '8A', energy: 0.75 },
      { bpm: 126, camelotKey: '9A', energy: 0.8 },
    );
    const clashing = scoreHarmonicTransition(
      { bpm: 124, camelotKey: '8A', energy: 0.75 },
      { bpm: 92, camelotKey: '2B', energy: 0.2 },
    );
    expect(compatible).toBeGreaterThan(0.9);
    expect(clashing).toBeLessThan(0.45);
  });

  it('parses synced LRC timestamps and resolves active line in O(log n)', () => {
    const sample =
      '[ar:Sơn Tùng]\n[offset:0]\n[00:12.50] Câu hát đầu tiên\n[00:18.00] Câu hát thứ hai';
    const parsed = parseLrc(sample);
    expect(parsed.metadata.ar).toBe('Sơn Tùng');
    expect(parsed.lines).toHaveLength(2);
    expect(findActiveLyricIndex(parsed.lines, 5_000)).toBe(-1);
    expect(findActiveLyricIndex(parsed.lines, 14_200)).toBe(0);
    expect(findActiveLyricIndex(parsed.lines, 18_000)).toBe(1);

    const roundtrip = parseLrc(formatLrc(parsed.lines));
    expect(roundtrip.lines[0]?.timeMs).toBe(12_500);
  });

  it('signs and verifies prefix-scoped HMAC media URLs', () => {
    const secret = 'super_secret_media_signing_key_v2';
    const now = 1_700_000_000_000;
    const signed = buildSignedMediaUrl({
      baseUrl: 'https://music.example.com/media',
      objectPath: 'audio/cmaf/42/master.m3u8',
      resourcePrefix: 'audio/cmaf/42',
      secret,
      ttlSec: 3600,
      userId: 7,
      nowMs: now,
    });

    const parsedUrl = new URL(signed.url);
    const relativeAfterMedia = parsedUrl.pathname.replace(/^\/media\//, '');
    const childSegmentUri = relativeAfterMedia.replace('master.m3u8', 'aac_256/seg_0001.m4s');
    const unauthorizedUri = relativeAfterMedia.replace(
      'audio/cmaf/42/master.m3u8',
      'audio/cmaf/99/aac_256/seg_0001.m4s',
    );

    // Allowed for master.m3u8 and relative child .m4s segments under same track prefix
    expect(
      verifyPathEmbeddedMediaUri({
        secret,
        mediaRelativeUri: childSegmentUri,
        nowMs: now + 60_000,
      }),
    ).toEqual({
      valid: true,
      objectKey: 'audio/cmaf/42/aac_256/seg_0001.m4s',
    });

    // Rejected for a different track's segments
    expect(
      verifyPathEmbeddedMediaUri({
        secret,
        mediaRelativeUri: unauthorizedUri,
        nowMs: now + 60_000,
      }).valid,
    ).toBe(false);
  });
});
