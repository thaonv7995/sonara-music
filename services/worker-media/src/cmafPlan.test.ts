import { describe, expect, it } from 'vitest';
import {
  buildSinglePassFfmpegCmafArgs,
  isLosslessCodec,
  renderAppleCmafMasterPlaylist,
  selectCmafTiers,
} from './cmafPlan.js';

describe('@music/worker-media Apple CMAF HLS planner', () => {
  it('adds ALAC Lossless tier only for genuine lossless sources (FLAC/WAV/ALAC)', () => {
    expect(isLosslessCodec('flac')).toBe(true);
    expect(isLosslessCodec('mp3')).toBe(false);

    const flacTiers = selectCmafTiers({
      codecName: 'flac',
      sampleRate: 96_000,
      channels: 2,
      durationSec: 240,
    });
    expect(flacTiers.map((t) => t.id)).toContain('alac_lossless');

    const mp3Tiers = selectCmafTiers({
      codecName: 'mp3',
      sampleRate: 44_100,
      channels: 2,
      durationSec: 240,
    });
    expect(mp3Tiers.map((t) => t.id)).not.toContain('alac_lossless');
  });

  it('constructs a single-pass FFmpeg asplit fMP4 command and RFC 8216 master playlist', () => {
    const tiers = selectCmafTiers({
      codecName: 'flac',
      sampleRate: 48_000,
      channels: 2,
      durationSec: 200,
    });
    const args = buildSinglePassFfmpegCmafArgs('/tmp/in.flac', '/tmp/out', tiers);
    expect(args).toContain('-filter_complex');
    expect(args.join(' ')).toContain('asplit=4');
    expect(args).toContain('fmp4');
    expect(args).toContain('alac');

    const m3u8 = renderAppleCmafMasterPlaylist(tiers);
    expect(m3u8).toContain('#EXT-X-VERSION:7');
    expect(m3u8).toContain('#EXT-X-INDEPENDENT-SEGMENTS');
    expect(m3u8).toContain('CODECS="mp4a.40.2"');
    expect(m3u8).toContain('CODECS="alac"');
    expect(m3u8).toContain('aac_256/prog_index.m3u8');
  });
});
