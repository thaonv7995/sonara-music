import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import ffmpeg from 'fluent-ffmpeg';
import { applyMetadata, completeJob, failJob, getTrack, markTrackBlocked, reserveNextJob, updateTrackMasterKey, updateTrackReady } from '../db.js';
import { logger } from '../logger.js';
import { getObjectStream, putObject } from '../storage.js';

const CONTENT_TYPES: Record<string, string> = {
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.ts': 'video/mp2t',
  '.json': 'application/json'
};

const runCommand = (command: string, args: string[], timeoutMs = 300000) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    let killed = false;

    // Set timeout to kill the process if it takes too long
    const timer = setTimeout(() => {
      killed = true;
      child.kill('SIGTERM');
      setTimeout(() => {
        if (!child.killed) child.kill('SIGKILL');
      }, 5000);
      reject(new Error(`${command} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (killed) return; // Already rejected by timeout
      if (code === 0) return resolve();
      reject(new Error(`${command} exited with code ${code}: ${stderr}`));
    });
  });

const runCommandCapture = (command: string, args: string[], timeoutMs = 300000) =>
  new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let killed = false;

    // Set timeout to kill the process if it takes too long
    const timer = setTimeout(() => {
      killed = true;
      child.kill('SIGTERM');
      setTimeout(() => {
        if (!child.killed) child.kill('SIGKILL');
      }, 5000);
      reject(new Error(`${command} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (killed) return; // Already rejected by timeout
      if (code === 0) return resolve(stdout);
      reject(new Error(`${command} exited with code ${code}: ${stderr}`));
    });
  });

const runCommandCaptureStderr = (command: string, args: string[], timeoutMs = 300000) =>
  new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let killed = false;

    // Set timeout to kill the process if it takes too long
    const timer = setTimeout(() => {
      killed = true;
      child.kill('SIGTERM');
      setTimeout(() => {
        if (!child.killed) child.kill('SIGKILL');
      }, 5000);
      reject(new Error(`${command} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (killed) return; // Already rejected by timeout
      if (code === 0) return resolve(stderr);
      reject(new Error(`${command} exited with code ${code}: ${stderr}`));
    });
  });

const analyzeLoudness = async (filePath: string) => {
  const analysisLog = await runCommandCaptureStderr('ffmpeg', [
    '-i', filePath,
    '-af', 'loudnorm=print_format=json',
    '-f', 'null',
    '-y', // Overwrite output file if it exists (though it's null)
    '-'
  ]);

  // ffmpeg's output is messy, find the JSON block
  const jsonStart = analysisLog.lastIndexOf('{');
  const jsonEnd = analysisLog.lastIndexOf('}');
  if (jsonStart === -1 || jsonEnd === -1) {
    logger.warn({ analysisLog }, 'Could not find loudnorm JSON block in ffmpeg output.');
    return []; // Return no filters if analysis fails
  }

  try {
    const targetI = process.env.FFMPEG_LOUDNESS_TARGET_I ?? '-16';
    const targetLRA = process.env.FFMPEG_LOUDNESS_TARGET_LRA ?? '7';
    const targetTP = process.env.FFMPEG_LOUDNESS_TARGET_TP ?? '-1.5';
    const stats = JSON.parse(analysisLog.substring(jsonStart, jsonEnd + 1));
    return [
      `loudnorm=I=${targetI}:LRA=${targetLRA}:TP=${targetTP}:measured_I=${stats.input_i}:measured_LRA=${stats.input_lra}:measured_TP=${stats.input_tp}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}`
    ];
  } catch (error) {
    logger.warn({ error }, 'Failed to parse loudnorm JSON');
    return [];
  }
};

const createWorkDir = async () => {
  const base = await fsp.mkdtemp(path.join(os.tmpdir(), 'music-worker-'));
  await fsp.mkdir(path.join(base, 'hls'), { recursive: true });
  return base;
};

const fetchYoutubeInfo = async (url: string) => {
  try {
    const output = await runCommandCapture('yt-dlp', ['--no-playlist', '--no-warnings', '--dump-single-json', url]);
    const trimmed = output.trim();
    return trimmed ? JSON.parse(trimmed) : null;
  } catch (error) {
    logger.warn({ error, url }, 'failed to fetch youtube metadata');
    return null;
  }
};

const downloadYoutubeAudio = async (url: string, workDir: string) => {
  const template = path.join(workDir, 'master.%(ext)s');
  const output = await runCommandCapture('yt-dlp', [
    '--no-playlist',
    '--no-progress',
    '--no-warnings',
    '-f', 'bestaudio', // Select the best audio-only format
    '--extract-audio',
    '--audio-format', 'best', // Use the best quality for the extracted audio format
    '--output', template,
    '--print', 'after_move:filepath',
    url
  ]);
  const lines = output.trim().split('\n').map((line) => line.trim()).filter(Boolean);
  const finalPath = lines[lines.length - 1];
  if (!finalPath) {
    throw new Error('yt-dlp did not report downloaded file path');
  }
  return finalPath;
};

const downloadMaster = async (trackId: number, masterKey: string, destination: string) => {
  const stream = await getObjectStream(masterKey);
  await new Promise<void>((resolve, reject) => {
    const writeStream = fs.createWriteStream(destination);
    stream.on('error', reject);
    writeStream.on('error', reject);
    writeStream.on('finish', resolve);
    stream.pipe(writeStream);
  });
  logger.info({ trackId, masterKey, destination }, 'downloaded master file');
};

const transcodeVariant = async (input: string, outputDir: string, bitrate: number, filters: string[] = []) => {
  await fsp.mkdir(outputDir, { recursive: true });
  const segmentPath = path.join(outputDir, 'seg_%05d.ts');
  const playlistPath = path.join(outputDir, 'index.m3u8');

  const args = [
    '-y',
    '-i', input,
  ];

  if (filters.length > 0) {
    args.push('-af', filters.join(','));
  }

  args.push(
    '-ac', '2',
    '-ar', '44100',
    '-b:a', `${bitrate}k`,
    '-hls_time', '6',
    '-hls_segment_type', 'mpegts',
    '-hls_playlist_type', 'vod',
    '-hls_segment_filename', segmentPath,
    playlistPath
  );

  await runCommand('ffmpeg', args);
};

const writeMasterPlaylist = async (directory: string) => {
  const masterContent = `#EXTM3U\n` +
    `#EXT-X-STREAM-INF:BANDWIDTH=80000,CODECS="mp4a.40.2"\n` +
    `v064/index.m3u8\n` +
    `#EXT-X-STREAM-INF:BANDWIDTH=160000,CODECS="mp4a.40.2"\n` +
    `v128/index.m3u8\n` +
    `#EXT-X-STREAM-INF:BANDWIDTH=320000,CODECS="mp4a.40.2"\n` +
    `v256/index.m3u8\n`;
  await fsp.writeFile(path.join(directory, 'index.m3u8'), masterContent, 'utf8');
};

const uploadDirectory = async (baseDir: string, baseKey: string) => {
  const entries = await fsp.readdir(baseDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(baseDir, entry.name);
    const targetKey = path.join(baseKey, entry.name).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      await uploadDirectory(fullPath, targetKey);
      continue;
    }
    const ext = path.extname(entry.name);
    const contentType = CONTENT_TYPES[ext] ?? 'application/octet-stream';
    await new Promise<void>((resolve, reject) => {
      const stream = fs.createReadStream(fullPath);
      stream.on('error', reject);
      putObject(targetKey, stream, undefined, { 'Content-Type': contentType })
        .then(() => resolve())
        .catch(reject);
    });
  }
};

const parseGenres = (raw?: string): string[] => {
  if (!raw) return [];
  return raw
    .split(/[,;/\\]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
};

const extractMetadata = async (filePath: string) => {
  const metadata = await new Promise<ffmpeg.FfprobeData>((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, data) => {
      if (err) return reject(err);
      resolve(data);
    });
  });
  const format = metadata.format ?? {};
  const tags = format.tags ?? {};
  const duration = typeof format.duration === 'number' ? format.duration : Number(format.duration ?? 0);
  const title = typeof tags.title === 'string' ? tags.title : undefined;
  const artist = (tags.artist || tags.Artist || tags.composer) as string | undefined;
  const album = (tags.album || tags.Album) as string | undefined;
  const genreRaw = (tags.genre || tags.Genre) as string | undefined;
  const date = (tags.date || tags.year || tags.Year) as string | undefined;
  const releaseYear = date ? Number(String(date).slice(0, 4)) : undefined;

  return {
    duration: Number.isFinite(duration) ? duration : null,
    title,
    artist,
    album,
    genres: parseGenres(genreRaw),
    releaseYear: Number.isFinite(releaseYear || NaN) ? releaseYear ?? null : null
  };
};

const processEmbedJob = async (job: any) => {
  const payload = job.payload as Record<string, unknown>;
  const trackId = Number(payload.trackId);
  const url = typeof payload.url === 'string' ? payload.url : null;
  if (!trackId || !url) {
    throw new Error('Invalid payload for embed job');
  }

  let workDir: string | null = null;
  try {
    const track = await getTrack(trackId);
    if (!track) throw new Error(`Track ${trackId} not found`);

    workDir = await createWorkDir();
    const info = await fetchYoutubeInfo(url);
    const downloadedPath = await downloadYoutubeAudio(url, workDir);

    const masterExt = path.extname(downloadedPath) || '.mp3';
    const masterKey = `audio/master/${trackId}/${randomUUID()}${masterExt}`;
    const masterStat = await fsp.stat(downloadedPath);
    await putObject(masterKey, fs.createReadStream(downloadedPath), masterStat.size, {
      'Content-Type': masterExt === '.mp3' ? 'audio/mpeg' : 'application/octet-stream'
    });
    await updateTrackMasterKey(trackId, masterKey);

    const meta = await extractMetadata(downloadedPath);

    const loudnessFilters = await analyzeLoudness(downloadedPath);
    const silenceThreshold = process.env.FFMPEG_SILENCE_THRESHOLD ?? '-60dB';
    const silenceFilters = [`silenceremove=start_periods=1:stop_periods=-1:start_threshold=${silenceThreshold}:stop_threshold=${silenceThreshold}`];
    const allFilters = [...loudnessFilters, ...silenceFilters];

    const hlsDir = path.join(workDir, 'hls');
    await transcodeVariant(downloadedPath, path.join(hlsDir, 'v064'), 64, allFilters);
    await transcodeVariant(downloadedPath, path.join(hlsDir, 'v128'), 128, allFilters);
    await transcodeVariant(downloadedPath, path.join(hlsDir, 'v256'), 256, allFilters);
    await writeMasterPlaylist(hlsDir);
    const baseKey = `audio/hls/${trackId}`;
    await uploadDirectory(hlsDir, baseKey);

    const durationSec = meta.duration ? Math.round(meta.duration) : info?.duration ? Math.round(info.duration) : track.durationSec;
    await updateTrackReady(trackId, `${baseKey}/index.m3u8`, durationSec ?? null);

    const releaseYear = meta.releaseYear ?? (info?.release_year ?? (info?.release_date ? Number(String(info.release_date).slice(0, 4)) : undefined));
    const genres = meta.genres.length > 0 ? meta.genres : Array.isArray(info?.tags) ? (info.tags as string[]).slice(0, 3) : [];
    await applyMetadata(trackId, {
      title: meta.title ?? (info?.title ?? track.title),
      artist: meta.artist ?? (info?.artist ?? info?.uploader ?? undefined),
      album: meta.album ?? (info?.album ?? undefined),
      genres,
      releaseYear: releaseYear ?? undefined
    });
  } finally {
    if (workDir) {
      await fsp.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
};

export const processNextJob = async () => {
  const job = await reserveNextJob();
  if (!job) return false;
  if (job.type === 'embed_only') {
    try {
      await processEmbedJob(job);
      await completeJob(job.id);
      logger.info({ jobId: job.id }, 'finished embed ingestion job');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      await failJob(job.id, message);
      const embedTrackId = Number((job.payload as Record<string, unknown>).trackId);
      if (embedTrackId) {
        await markTrackBlocked(embedTrackId, message);
      }
      logger.error({ jobId: job.id, error }, 'failed embed ingestion job');
    }
    return true;
  }
  if (job.type !== 'upload') {
    await failJob(job.id, `Unsupported job type: ${job.type}`);
    return true;
  }

  const trackId = Number(job.payload.trackId);
  if (!trackId) {
    await failJob(job.id, 'Invalid payload: missing trackId');
    return true;
  }

  let workDir: string | null = null;
  try {
    const track = await getTrack(trackId);
    if (!track) throw new Error(`Track ${trackId} not found`);
    const masterKey = (job.payload.masterKey as string | undefined) ?? track.masterKey;
    if (!masterKey) throw new Error('No master key for track');

    workDir = await createWorkDir();
    const masterPath = path.join(workDir, 'master');
    await downloadMaster(trackId, masterKey, masterPath);

    const meta = await extractMetadata(masterPath);

    const loudnessFilters = await analyzeLoudness(masterPath);
    const silenceThreshold = process.env.FFMPEG_SILENCE_THRESHOLD ?? '-60dB';
    const silenceFilters = [`silenceremove=start_periods=1:stop_periods=-1:start_threshold=${silenceThreshold}:stop_threshold=${silenceThreshold}`];
    const allFilters = [...loudnessFilters, ...silenceFilters];

    const hlsDir = path.join(workDir, 'hls');
    await transcodeVariant(masterPath, path.join(hlsDir, 'v064'), 64, allFilters);
    await transcodeVariant(masterPath, path.join(hlsDir, 'v128'), 128, allFilters);
    await transcodeVariant(masterPath, path.join(hlsDir, 'v256'), 256, allFilters);
    await writeMasterPlaylist(hlsDir);

    const baseKey = `audio/hls/${trackId}`;
    await uploadDirectory(hlsDir, baseKey);

    const durationSec = meta.duration ? Math.round(meta.duration) : track.durationSec;
    await updateTrackReady(trackId, `${baseKey}/index.m3u8`, durationSec ?? null);
    await applyMetadata(trackId, {
      title: meta.title ?? track.title,
      artist: meta.artist ?? undefined,
      album: meta.album ?? undefined,
      genres: meta.genres,
      releaseYear: meta.releaseYear ?? undefined
    });

    await completeJob(job.id);
    logger.info({ trackId, jobId: job.id }, 'finished upload ingestion job');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    await failJob(job.id, message);
    await markTrackBlocked(trackId, message);
    logger.error({ jobId: job.id, trackId, error }, 'failed ingestion job');
  } finally {
    if (workDir) {
      await fsp.rm(workDir, { recursive: true, force: true });
    }
  }

  return true;
};
