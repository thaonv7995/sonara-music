import path from 'node:path';

export interface ProbedAudioMetadata {
  codecName: string;
  sampleRate: number;
  channels: number;
  durationSec: number;
  bitRate?: number;
  tags?: {
    title?: string;
    artist?: string;
    album?: string;
    albumArtist?: string;
    genre?: string;
    date?: string;
    lyrics?: string;
  };
}

export interface CmafRenditionTier {
  id: 'aac_64' | 'aac_256' | 'opus_160' | 'alac_lossless';
  codec: 'aac' | 'libopus' | 'alac';
  rfcCodecString: string;
  bandwidth: number;
  averageBandwidth: number;
  subDir: string;
}

const LOSSLESS_CODECS = new Set([
  'flac',
  'alac',
  'wavpack',
  'ape',
  'pcm_s16le',
  'pcm_s24le',
  'pcm_s32le',
  'pcm_f32le',
]);

export function isLosslessCodec(codecName: string): boolean {
  return LOSSLESS_CODECS.has(codecName.trim().toLowerCase());
}

/**
 * Selects CMAF fMP4 tiers compliant with Apple HLS Authoring Specification.
 * Only adds the `alac_lossless` tier when the source master is genuinely lossless
 * (never transcoding lossy MP3/AAC into fake lossless).
 */
export function selectCmafTiers(meta: ProbedAudioMetadata): CmafRenditionTier[] {
  const tiers: CmafRenditionTier[] = [
    {
      id: 'aac_64',
      codec: 'aac',
      rfcCodecString: 'mp4a.40.2',
      bandwidth: 76_000,
      averageBandwidth: 64_000,
      subDir: 'aac_64',
    },
    {
      id: 'opus_160',
      codec: 'libopus',
      rfcCodecString: 'Opus',
      bandwidth: 184_000,
      averageBandwidth: 160_000,
      subDir: 'opus_160',
    },
    {
      id: 'aac_256',
      codec: 'aac',
      rfcCodecString: 'mp4a.40.2',
      bandwidth: 288_000,
      averageBandwidth: 256_000,
      subDir: 'aac_256',
    },
  ];

  if (isLosslessCodec(meta.codecName)) {
    tiers.push({
      id: 'alac_lossless',
      codec: 'alac',
      rfcCodecString: 'alac',
      bandwidth: 1_150_000,
      averageBandwidth: 920_000,
      subDir: 'alac_lossless',
    });
  }

  return tiers;
}

/**
 * Builds a single-decode-pass FFmpeg 7 command using `asplit` to produce all CMAF `.m4s`
 * tiers simultaneously (4x faster than v1's sequential multi-pass decode).
 */
export function buildSinglePassFfmpegCmafArgs(
  inputPath: string,
  outputBaseDir: string,
  tiers: readonly CmafRenditionTier[],
): string[] {
  const splitCount = tiers.length;
  const splitLabels = tiers.map((t) => `[in_${t.id}]`).join('');
  const filterGraph = `[0:a:0]asplit=${splitCount}${splitLabels}`;

  const args: string[] = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    inputPath,
    '-filter_complex',
    filterGraph,
  ];

  for (const tier of tiers) {
    const tierDir = path.join(outputBaseDir, tier.subDir);
    const segmentPattern = path.join(tierDir, 'seg_%05d.m4s');
    const playlistPath = path.join(tierDir, 'prog_index.m3u8');

    args.push('-map', `[in_${tier.id}]`, '-vn');

    if (tier.codec === 'aac') {
      const bitrate = tier.id === 'aac_64' ? '64k' : '256k';
      args.push('-c:a', 'aac', '-b:a', bitrate, '-ar', '44100', '-ac', '2');
    } else if (tier.codec === 'libopus') {
      args.push('-c:a', 'libopus', '-b:a', '160k', '-ar', '48000', '-ac', '2');
    } else {
      args.push('-c:a', 'alac');
    }

    args.push(
      '-f',
      'hls',
      '-hls_time',
      '4',
      '-hls_playlist_type',
      'vod',
      '-hls_segment_type',
      'fmp4',
      '-hls_fmp4_init_filename',
      'init.mp4',
      '-hls_segment_filename',
      segmentPattern,
      playlistPath,
    );
  }

  return args;
}

/**
 * Generates an RFC 8216 / Apple HLS Authoring compliant `master.m3u8` for AVQueuePlayer & hls.js.
 */
export function renderAppleCmafMasterPlaylist(tiers: readonly CmafRenditionTier[]): string {
  const lines: string[] = ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-INDEPENDENT-SEGMENTS', ''];

  for (const tier of tiers) {
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${tier.bandwidth},AVERAGE-BANDWIDTH=${tier.averageBandwidth},CODECS="${tier.rfcCodecString}"`,
    );
    lines.push(`${tier.subDir}/prog_index.m3u8`);
  }

  return `${lines.join('\n')}\n`;
}
