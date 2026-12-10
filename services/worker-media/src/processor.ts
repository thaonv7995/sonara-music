import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { GetObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { normalizeSearchText } from '@music/audio-core';
import {
  type Database,
  findOrCreateCatalogAlbum,
  findOrCreateCatalogArtist,
  genres,
  trackGenres,
  trackLyrics,
  tracks,
} from '@music/db';
import type { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import pino from 'pino';
import {
  type ProbedAudioMetadata,
  buildSinglePassFfmpegCmafArgs,
  isLosslessCodec,
  renderAppleCmafMasterPlaylist,
  selectCmafTiers,
} from './cmafPlan.js';

const logger = pino({ name: 'worker-media-v2' });

export interface IngestFastJobData {
  trackId: number;
  ownerId: number;
  mode: 's3_upload' | 'external_link';
  objectKey?: string;
  sourceUrl?: string;
  provider?: string;
}

export interface AudioAiJobData {
  trackId: number;
  ownerId: number;
  masterKey: string;
  title: string;
  artistName?: string;
  durationSec: number;
}

export interface AiCuratorReviewJobData {
  kind: 'review_track';
  ownerId: number;
  trackId: number;
}

function execCommand(cmd: string, args: string[], timeoutMs = 300_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${cmd} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(`${cmd} exited ${code}: ${stderr}`));
    });
  });
}

export async function probeAudioFile(filePath: string): Promise<ProbedAudioMetadata> {
  const raw = await execCommand('ffprobe', [
    '-v',
    'quiet',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);
  const parsed = JSON.parse(raw) as {
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      sample_rate?: string;
      channels?: number;
      bit_rate?: string;
    }>;
    format?: {
      duration?: string;
      bit_rate?: string;
      tags?: Record<string, string>;
    };
  };

  const audioStream = parsed.streams?.find((s) => s.codec_type === 'audio');
  const tags = parsed.format?.tags ?? {};
  const normalizedTags: Record<string, string> = {};
  for (const [k, v] of Object.entries(tags)) {
    normalizedTags[k.toLowerCase()] = v;
  }

  return {
    codecName: audioStream?.codec_name ?? 'aac',
    sampleRate: Number.parseInt(audioStream?.sample_rate ?? '44100', 10),
    channels: audioStream?.channels ?? 2,
    durationSec: Number.parseFloat(parsed.format?.duration ?? '0'),
    bitRate: audioStream?.bit_rate ? Number.parseInt(audioStream.bit_rate, 10) : undefined,
    tags: {
      title: normalizedTags.title,
      artist: normalizedTags.artist ?? normalizedTags.album_artist ?? normalizedTags.albumartist,
      album: normalizedTags.album,
      albumArtist: normalizedTags.album_artist ?? normalizedTags.albumartist,
      genre: normalizedTags.genre,
      date: normalizedTags.date ?? normalizedTags.year,
      lyrics:
        normalizedTags.lyrics ?? normalizedTags['lyrics-eng'] ?? normalizedTags.unsyncedlyrics,
    },
  };
}

function contentTypeForMediaFile(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  switch (ext) {
    case '.m3u8':
      return 'application/vnd.apple.mpegurl';
    case '.m4s':
      return 'video/iso.segment';
    case '.mp4':
    case '.m4a':
      return 'audio/mp4';
    case '.flac':
      return 'audio/flac';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    default:
      return 'application/octet-stream';
  }
}

export class MediaIngestProcessor {
  constructor(
    private readonly deps: {
      db: Database;
      s3: S3Client;
      bucket: string;
      pubClient: Redis;
      audioAiQueue: Queue<AudioAiJobData>;
      aiCuratorQueue?: Queue<AiCuratorReviewJobData>;
    },
  ) {}

  private async downloadS3ToFile(key: string, destPath: string): Promise<void> {
    const res = await this.deps.s3.send(
      new GetObjectCommand({ Bucket: this.deps.bucket, Key: key }),
    );
    if (!res.Body) throw new Error(`Empty S3 body for ${key}`);
    const writeStream = fs.createWriteStream(destPath);
    await new Promise<void>((resolve, reject) => {
      (res.Body as NodeJS.ReadableStream)
        .pipe(writeStream)
        .on('finish', () => resolve())
        .on('error', reject);
    });
  }

  private async uploadDirectoryRecursive(localDir: string, s3Prefix: string): Promise<void> {
    const entries = await fsp.readdir(localDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(localDir, entry.name);
      const remoteKey = path.posix.join(s3Prefix, entry.name);
      if (entry.isDirectory()) {
        await this.uploadDirectoryRecursive(fullPath, remoteKey);
      } else {
        const body = await fsp.readFile(fullPath);
        const isImmutable = entry.name.endsWith('.m4s') || entry.name === 'init.mp4';
        await this.deps.s3.send(
          new PutObjectCommand({
            Bucket: this.deps.bucket,
            Key: remoteKey,
            Body: body,
            ContentType: contentTypeForMediaFile(entry.name),
            CacheControl: isImmutable
              ? 'public, max-age=2592000, immutable'
              : 'private, max-age=300',
          }),
        );
      }
    }
  }

  private async extractAndUploadArtwork(
    workDir: string,
    localMasterPath: string,
    trackId: number,
  ): Promise<string | null> {
    try {
      const entries = await fsp.readdir(workDir);
      let sourceImagePath: string | null = null;
      for (const name of entries) {
        if (/\.(jpe?g|png|webp)$/i.test(name) && name !== 'cover.jpg') {
          sourceImagePath = path.join(workDir, name);
          break;
        }
      }

      const normalizedCoverPath = path.join(workDir, 'cover.jpg');
      if (sourceImagePath) {
        await execCommand(
          'ffmpeg',
          [
            '-y',
            '-i',
            sourceImagePath,
            '-vf',
            "scale='min(600,iw)':-2",
            '-q:v',
            '4',
            '-frames:v',
            '1',
            normalizedCoverPath,
          ],
          30_000,
        );
      } else {
        // Attempt to extract embedded cover art from MP3/FLAC/M4A tags (best-effort)
        await execCommand(
          'ffmpeg',
          [
            '-y',
            '-i',
            localMasterPath,
            '-an',
            '-vcodec',
            'mjpeg',
            '-vf',
            "scale='min(600,iw)':-2",
            '-q:v',
            '4',
            '-frames:v',
            '1',
            normalizedCoverPath,
          ],
          30_000,
        );
      }

      const stat = await fsp.stat(normalizedCoverPath).catch(() => null);
      if (!stat || stat.size < 256) return null;

      const artworkKey = `artwork/${trackId}/cover.jpg`;
      await this.deps.s3.send(
        new PutObjectCommand({
          Bucket: this.deps.bucket,
          Key: artworkKey,
          Body: await fsp.readFile(normalizedCoverPath),
          ContentType: 'image/jpeg',
          CacheControl: 'public, max-age=2592000, immutable',
        }),
      );
      return artworkKey;
    } catch {
      // Embedded artwork is optional; never fail audio ingestion if absent
      return null;
    }
  }

  async process(job: IngestFastJobData): Promise<void> {
    const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), `pm2-cmaf-${job.trackId}-`));
    try {
      await this.deps.db
        .update(tracks)
        .set({ status: 'processing', updatedAt: new Date() })
        .where(eq(tracks.id, job.trackId));

      let localMasterPath: string;
      let masterKey = job.objectKey ?? '';

      if (job.mode === 'external_link' && job.sourceUrl) {
        const outTemplate = path.join(workDir, 'external.%(ext)s');
        const ytdlpArgs = [
          '--no-playlist',
          '--no-warnings',
          '--write-thumbnail',
          '--convert-thumbnails',
          'jpg',
          '-f',
          'bestaudio',
          '--output',
          outTemplate,
          '--print',
          'after_move:filepath',
        ];
        const cookiesFile = process.env.YTDLP_COOKIES_FILE?.trim();
        if (cookiesFile && fs.existsSync(cookiesFile)) {
          ytdlpArgs.push('--cookies', cookiesFile);
        }
        ytdlpArgs.push(job.sourceUrl);

        const printed = await execCommand('yt-dlp', ytdlpArgs);
        localMasterPath = printed.trim().split('\n').pop()?.trim() ?? '';
        if (!localMasterPath) throw new Error('yt-dlp failed to produce audio file');

        masterKey = `audio/master/${job.trackId}/${path.basename(localMasterPath)}`;
        await this.deps.s3.send(
          new PutObjectCommand({
            Bucket: this.deps.bucket,
            Key: masterKey,
            Body: await fsp.readFile(localMasterPath),
            ContentType: contentTypeForMediaFile(localMasterPath),
          }),
        );
      } else {
        if (!masterKey) throw new Error('Missing objectKey for s3_upload job');
        localMasterPath = path.join(workDir, `master${path.extname(masterKey) || '.audio'}`);
        await this.downloadS3ToFile(masterKey, localMasterPath);
      }

      // 1. Probe metadata & embedded lyrics
      const meta = await probeAudioFile(localMasterPath);
      const tiers = selectCmafTiers(meta);
      const cmafOutDir = path.join(workDir, 'cmaf');
      for (const tier of tiers) {
        await fsp.mkdir(path.join(cmafOutDir, tier.subDir), { recursive: true });
      }

      // 2. Single-pass FFmpeg 7 CMAF fMP4 transcode
      const ffmpegArgs = buildSinglePassFfmpegCmafArgs(localMasterPath, cmafOutDir, tiers);
      await execCommand('ffmpeg', ffmpegArgs);

      const masterPlaylistContent = renderAppleCmafMasterPlaylist(tiers);
      await fsp.writeFile(path.join(cmafOutDir, 'master.m3u8'), masterPlaylistContent, 'utf8');

      // 3. Upload CMAF tree & optional Cover Artwork to S3
      const s3CmafPrefix = `audio/cmaf/${job.trackId}`;
      const [, artworkKey] = await Promise.all([
        this.uploadDirectoryRecursive(cmafOutDir, s3CmafPrefix),
        this.extractAndUploadArtwork(workDir, localMasterPath, job.trackId),
      ]);
      const hlsCmafMasterKey = `${s3CmafPrefix}/master.m3u8`;

      // 4. Persist embedded lyrics immediately if present
      if (meta.tags?.lyrics) {
        const hasTimestamps = /\[\d{1,2}:\d{2}/.test(meta.tags.lyrics);
        await this.deps.db
          .insert(trackLyrics)
          .values({
            trackId: job.trackId,
            language: 'und',
            isSynced: hasTimestamps,
            lrcContent: hasTimestamps ? meta.tags.lyrics : null,
            plainText: hasTimestamps ? null : meta.tags.lyrics,
            source: 'embedded',
          })
          .onConflictDoNothing();
      }

      // 5. Mark track READY in <15s and broadcast live event to iOS & Web!
      const [existingTrack] = await this.deps.db
        .select()
        .from(tracks)
        .where(eq(tracks.id, job.trackId))
        .limit(1);

      const resolvedTitle = meta.tags?.title || existingTrack?.title || `Track #${job.trackId}`;
      const artistName = meta.tags?.artist?.trim();
      const primaryArtistId =
        existingTrack?.primaryArtistId ??
        (artistName ? await findOrCreateCatalogArtist(this.deps.db, artistName) : null);
      const albumTitle = meta.tags?.album?.trim();
      const albumArtist = meta.tags?.albumArtist?.trim();
      let albumId = existingTrack?.albumId ?? null;
      if (albumId === null && albumTitle) {
        const albumArtistId =
          albumArtist && albumArtist !== artistName
            ? await findOrCreateCatalogArtist(this.deps.db, albumArtist)
            : primaryArtistId;
        albumId = await findOrCreateCatalogAlbum(this.deps.db, albumTitle, albumArtistId);
      }

      await this.deps.db.transaction(async (tx) => {
        const [updated] = await tx
          .update(tracks)
          .set({
            title: resolvedTitle,
            searchNormalized: normalizeSearchText(resolvedTitle),
            primaryArtistId: primaryArtistId ?? undefined,
            albumId: albumId ?? undefined,
            durationMs: Math.round(meta.durationSec * 1000),
            masterKey,
            hlsCmafMasterKey,
            losslessKey: isLosslessCodec(meta.codecName) ? masterKey : null,
            ...(artworkKey ? { artworkKey } : {}),
            status: 'ready',
            updatedAt: new Date(),
          })
          .where(eq(tracks.id, job.trackId))
          .returning({ id: tracks.id });
        if (!updated) throw new Error('Track disappeared before ingest completed');

        const genre = meta.tags?.genre?.trim().slice(0, 128);
        if (genre) {
          await tx
            .insert(genres)
            .values({ name: genre, searchNormalized: normalizeSearchText(genre) })
            .onConflictDoNothing();
          const [stored] = await tx
            .select({ id: genres.id })
            .from(genres)
            .where(eq(genres.name, genre));
          if (stored) {
            await tx
              .insert(trackGenres)
              .values({ trackId: updated.id, genreId: stored.id })
              .onConflictDoNothing();
          }
        }
      });

      await this.deps.pubClient.publish(
        'music:v2:realtime',
        JSON.stringify({
          userId: job.ownerId,
          type: 'track.ready',
          timestamp: new Date().toISOString(),
          payload: {
            trackId: job.trackId,
            title: resolvedTitle,
            durationMs: Math.round(meta.durationSec * 1000),
            hasLossless: isLosslessCodec(meta.codecName),
          },
        }),
      );

      // 6. Enqueue Stage 2 Warm Audio DSP & AI enrichment (non-blocking)
      const aiJobPayload: AudioAiJobData = {
        trackId: job.trackId,
        ownerId: job.ownerId,
        masterKey,
        title: resolvedTitle,
        artistName: meta.tags?.artist,
        durationSec: meta.durationSec,
      };
      await Promise.all([
        this.deps.audioAiQueue.add('analyze-track', aiJobPayload),
        this.deps.pubClient.rpush('music:v2:audio-ai:jobs', JSON.stringify(aiJobPayload)),
        ...(this.deps.aiCuratorQueue
          ? [
              this.deps.aiCuratorQueue
                .add('review-track', {
                  kind: 'review_track',
                  ownerId: job.ownerId,
                  trackId: job.trackId,
                })
                .catch(() => {}),
            ]
          : []),
      ]);

      logger.info(
        { trackId: job.trackId, tiers: tiers.map((t) => t.id) },
        'Stage 1 Apple CMAF transcode complete — track is playable',
      );
    } catch (err) {
      logger.error({ err, trackId: job.trackId }, 'Media ingest failed');
      await this.deps.db
        .update(tracks)
        .set({
          status: 'failed',
          errorMessage: err instanceof Error ? err.message : String(err),
          updatedAt: new Date(),
        })
        .where(eq(tracks.id, job.trackId));
      throw err;
    } finally {
      await fsp.rm(workDir, { recursive: true, force: true });
    }
  }
}
