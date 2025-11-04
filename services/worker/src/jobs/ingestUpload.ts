import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import ffmpeg from 'fluent-ffmpeg';
import { applyMetadata, completeJob, failJob, getTrack, markTrackBlocked, pool, reserveNextJob, updateTrackMasterKey, updateTrackReady } from '../db.js';
import { logger } from '../logger.js';
import { getObjectStream, putObject } from '../storage.js';
import { runPythonScript } from '../audio/pythonRunner.js';
import {
  analyzeBPM,
  analyzeKey,
  analyzeBeats,
  analyzeStructure,
  type BPMAnalysis,
  type KeyAnalysis,
  type BeatAnalysis,
  type StructureAnalysis
} from '../audio/audioAnalysis.js';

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

/**
 * Parse YouTube metadata and extract enhanced information
 */
interface ParsedYoutubeMetadata {
  title?: string;
  artist?: string;
  channel?: string;
  channelId?: string;
  album?: string;
  genres: string[];
  releaseYear?: number;
  description?: string;
  thumbnail?: string;
  categories?: string[];
  uploadDate?: string;
}

const parseYoutubeMetadata = (info: any): ParsedYoutubeMetadata => {
  const result: ParsedYoutubeMetadata = {
    genres: [],
    categories: []
  };

  // Basic fields
  if (info?.title) result.title = String(info.title).trim();
  if (info?.channel) result.channel = String(info.channel).trim();
  if (info?.channel_id) result.channelId = String(info.channel_id).trim();
  if (info?.upload_date) result.uploadDate = String(info.upload_date);
  if (info?.description) result.description = String(info.description);

  // Extract artist - prefer channel name if it's a music channel
  if (info?.artist) {
    result.artist = String(info.artist).trim();
  } else if (info?.channel && info.channel) {
    // Use channel name as artist if no artist field
    const channelName = String(info.channel).trim();
    // Skip common non-artist channel patterns
    if (!channelName.toLowerCase().includes('topic') && 
        !channelName.toLowerCase().includes('vevo') &&
        channelName.length > 0) {
      result.artist = channelName;
    }
  } else if (info?.uploader) {
    result.artist = String(info.uploader).trim();
  }

  // Extract album from title patterns or description
  if (info?.album) {
    result.album = String(info.album).trim();
  }

  // Extract genres from tags and categories
  if (Array.isArray(info?.tags)) {
    result.genres.push(...info.tags.slice(0, 5).map((tag: any) => String(tag).trim()).filter(Boolean));
  }
  if (Array.isArray(info?.categories)) {
    const categories = info.categories.map((cat: any) => String(cat).trim()).filter(Boolean);
    if (result.categories) {
      result.categories.push(...categories);
      // Add categories as potential genres
      if (categories.length > 0) {
        result.genres.push(...categories.slice(0, 3));
      }
    }
  }

  // Extract release year
  if (info?.release_year) {
    result.releaseYear = Number(info.release_year);
  } else if (info?.release_date) {
    const releaseDate = String(info.release_date);
    const year = Number(releaseDate.slice(0, 4));
    if (Number.isFinite(year) && year >= 1900 && year <= new Date().getFullYear() + 1) {
      result.releaseYear = year;
    }
  } else if (info?.upload_date) {
    // Use upload date as fallback for release year
    const uploadDate = String(info.upload_date);
    const year = Number(uploadDate.slice(0, 4));
    if (Number.isFinite(year) && year >= 2005 && year <= new Date().getFullYear() + 1) {
      result.releaseYear = year;
    }
  }

  // Extract best quality thumbnail
  if (info?.thumbnail) {
    result.thumbnail = String(info.thumbnail);
  } else if (info?.thumbnails && Array.isArray(info.thumbnails) && info.thumbnails.length > 0) {
    // Get highest resolution thumbnail
    const thumbnails = info.thumbnails.filter((t: any) => t.url);
    thumbnails.sort((a: any, b: any) => {
      const widthA = Number(a.width || a.preference || 0);
      const widthB = Number(b.width || b.preference || 0);
      return widthB - widthA;
    });
    if (thumbnails.length > 0) {
      result.thumbnail = String(thumbnails[0].url);
    }
  }

  // Parse description for additional metadata
  if (result.description) {
    const desc = result.description.toLowerCase();
    
    // Try to extract artist from common patterns
    if (!result.artist) {
      const artistPatterns = [
        /artist[:\s]+([^\n]+)/i,
        /performed by[:\s]+([^\n]+)/i,
        /by[:\s]+([^\n]+)/i
      ];
      for (const pattern of artistPatterns) {
        const match = result.description.match(pattern);
        if (match && match[1]) {
          result.artist = match[1].trim().split(/[,\n]/)[0].trim();
          break;
        }
      }
    }

    // Try to extract album from description
    if (!result.album) {
      const albumPatterns = [
        /album[:\s]+([^\n]+)/i,
        /from[:\s]+([^\n]+)/i
      ];
      for (const pattern of albumPatterns) {
        const match = result.description.match(pattern);
        if (match && match[1]) {
          const albumCandidate = match[1].trim().split(/[,\n]/)[0].trim();
          // Validate album name (not too long, not a URL)
          if (albumCandidate.length > 0 && albumCandidate.length < 100 && !albumCandidate.startsWith('http')) {
            result.album = albumCandidate;
            break;
          }
        }
      }
    }

    // Extract genres from description keywords
    const genreKeywords = ['pop', 'rock', 'jazz', 'classical', 'electronic', 'hip hop', 'rap', 'country', 'folk', 'blues', 'metal', 'punk', 'reggae', 'latin', 'r&b', 'soul', 'funk', 'disco', 'indie', 'alternative'];
    for (const keyword of genreKeywords) {
      if (desc.includes(keyword) && !result.genres.some(g => g.toLowerCase().includes(keyword))) {
        result.genres.push(keyword.charAt(0).toUpperCase() + keyword.slice(1));
      }
    }
  }

  // Deduplicate genres
  result.genres = [...new Set(result.genres.map(g => g.trim()).filter(Boolean))].slice(0, 5);

  return result;
};

/**
 * Download thumbnail image from URL
 */
const downloadThumbnail = async (thumbnailUrl: string, workDir: string): Promise<string | null> => {
  try {
    const https = await import('https');
    const http = await import('http');
    
    const url = new URL(thumbnailUrl);
    const client = url.protocol === 'https:' ? https : http;
    
    return new Promise<string | null>((resolve, reject) => {
      const ext = path.extname(url.pathname) || '.jpg';
      const thumbnailPath = path.join(workDir, `thumbnail${ext}`);
      const fileStream = fs.createWriteStream(thumbnailPath);
      
      client.get(thumbnailUrl, (response) => {
        if (response.statusCode !== 200) {
          fileStream.close();
          fs.unlink(thumbnailPath, () => {});
          resolve(null);
          return;
        }
        
        response.pipe(fileStream);
        fileStream.on('finish', () => {
          fileStream.close();
          resolve(thumbnailPath);
        });
      }).on('error', (error) => {
        fileStream.close();
        fs.unlink(thumbnailPath, () => {});
        logger.warn({ error, thumbnailUrl }, 'failed to download thumbnail');
        resolve(null);
      });
    });
  } catch (error) {
    logger.warn({ error, thumbnailUrl }, 'failed to download thumbnail');
    return null;
  }
};

/**
 * Update album cover key
 */
const updateAlbumCoverKey = async (albumId: number, coverKey: string): Promise<void> => {
  await pool.query(
    'UPDATE albums SET cover_key = ?, updated_at = NOW() WHERE id = ?',
    [coverKey, albumId]
  );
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

/**
 * Validate audio quality before processing
 */
const validateAudioQuality = async (filePath: string): Promise<{
  passed: boolean;
  errors: string[];
  warnings: string[];
  qualityScore: number;
}> => {
  try {
    const result = await runPythonScript('validate_audio_quality.py', [filePath]);

    if (!result.success || !result.data) {
      return {
        passed: false,
        errors: ['Quality validation failed'],
        warnings: [],
        qualityScore: 0
      };
    }

    return {
      passed: result.data.passed ?? false,
      errors: result.data.errors ?? [],
      warnings: result.data.warnings ?? [],
      qualityScore: result.data.quality_score ?? 0
    };
  } catch (error) {
    logger.warn({ error, filePath }, 'audio quality validation failed');
    // Don't fail ingestion if validation fails, just log warning
    return {
      passed: true, // Allow processing to continue
      errors: [],
      warnings: ['Quality validation could not be performed'],
      qualityScore: 50
    };
  }
};

/**
 * Analyze music features (BPM, key, structure)
 */
const analyzeMusicFeatures = async (filePath: string): Promise<{
  bpm?: number;
  keySignature?: string;
  energy?: number;
}> => {
  try {
    logger.info({ filePath }, 'analyzing music features');

    // Run analyses in parallel for speed
    const [bpmResult, keyResult, structureResult] = await Promise.all([
      analyzeBPM(filePath),
      analyzeKey(filePath),
      analyzeStructure(filePath)
    ]);

    const result: {
      bpm?: number;
      keySignature?: string;
      energy?: number;
    } = {};

    if (bpmResult && bpmResult.bpm) {
      result.bpm = Math.round(bpmResult.bpm);
    }

    if (keyResult && keyResult.key) {
      result.keySignature = keyResult.key;
    }

    if (structureResult && structureResult.energy_profile) {
      // Calculate average energy from energy profile
      const energyValues = structureResult.energy_profile.energy || [];
      if (energyValues.length > 0) {
        const avgEnergy = energyValues.reduce((sum, val) => sum + val, 0) / energyValues.length;
        result.energy = Math.round(avgEnergy * 100) / 100; // Round to 2 decimals
      }
    }

    logger.info({ ...result, filePath }, 'music features analyzed');
    return result;
  } catch (error) {
    logger.warn({ error, filePath }, 'music feature analysis failed');
    return {};
  }
};

/**
 * Generate waveform image for UI visualization
 */
const generateWaveform = async (
  filePath: string,
  trackId: number,
  workDir: string
): Promise<string | null> => {
  try {
    const waveformPath = path.join(workDir, 'waveform.png');
    const result = await runPythonScript('generate_waveform.py', [
      filePath,
      waveformPath,
      '1800', // width
      '280',  // height
      '1800'  // samples
    ]);

    if (!result.success || !result.data) {
      logger.warn({ trackId }, 'waveform generation failed');
      return null;
    }

    // Upload waveform to S3
    const waveformKey = `waveforms/${trackId}/waveform.png`;
    const waveformStat = await fsp.stat(waveformPath);

    await putObject(
      waveformKey,
      fs.createReadStream(waveformPath),
      waveformStat.size,
      { 'Content-Type': 'image/png' }
    );

    logger.info({ trackId, waveformKey }, 'waveform uploaded');
    return waveformKey;
  } catch (error) {
    logger.warn({ error, trackId }, 'waveform generation failed');
    return null;
  }
};

/**
 * Update track music analysis in database
 */
const updateTrackMusicAnalysis = async (
  trackId: number,
  analysis: {
    bpm?: number;
    keySignature?: string;
    energy?: number;
    waveformKey?: string | null;
  }
): Promise<void> => {
  const updates: string[] = [];
  const params: any[] = [];

  if (analysis.bpm !== undefined) {
    updates.push('bpm = ?');
    params.push(analysis.bpm);
  }

  if (analysis.keySignature !== undefined) {
    updates.push('key_signature = ?');
    params.push(analysis.keySignature);
  }

  if (analysis.energy !== undefined) {
    updates.push('energy = ?');
    params.push(analysis.energy);
  }

  if (analysis.waveformKey !== undefined) {
    updates.push('waveform_key = ?');
    params.push(analysis.waveformKey);
  }

  if (updates.length > 0) {
    updates.push('analyzed_at = NOW()');
    updates.push('analysis_version = 1');

    params.push(trackId);

    await pool.query(
      `UPDATE tracks SET ${updates.join(', ')} WHERE id = ?`,
      params
    );

    logger.info({ trackId, ...analysis }, 'track music analysis updated');
  }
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

    // Step 1: Validate audio quality
    const qualityCheck = await validateAudioQuality(downloadedPath);
    if (!qualityCheck.passed) {
      logger.error({ trackId, errors: qualityCheck.errors, qualityScore: qualityCheck.qualityScore }, 'audio quality validation failed');
      throw new Error(`Audio quality validation failed: ${qualityCheck.errors.join(', ')}`);
    }
    if (qualityCheck.warnings.length > 0) {
      logger.warn({ trackId, warnings: qualityCheck.warnings, qualityScore: qualityCheck.qualityScore }, 'audio quality warnings detected');
    }

    // Step 2: Upload master file
    const masterExt = path.extname(downloadedPath) || '.mp3';
    const masterKey = `audio/master/${trackId}/${randomUUID()}${masterExt}`;
    const masterStat = await fsp.stat(downloadedPath);
    await putObject(masterKey, fs.createReadStream(downloadedPath), masterStat.size, {
      'Content-Type': masterExt === '.mp3' ? 'audio/mpeg' : 'application/octet-stream'
    });
    await updateTrackMasterKey(trackId, masterKey);

    // Step 3: Extract metadata
    const meta = await extractMetadata(downloadedPath);

    // Step 4: Analyze loudness for normalization
    const loudnessFilters = await analyzeLoudness(downloadedPath);
    const silenceThreshold = process.env.FFMPEG_SILENCE_THRESHOLD ?? '-60dB';
    const silenceFilters = [`silenceremove=start_periods=1:stop_periods=-1:start_threshold=${silenceThreshold}:stop_threshold=${silenceThreshold}`];
    const allFilters = [...loudnessFilters, ...silenceFilters];

    // Step 5: Transcode to HLS variants in PARALLEL
    const hlsDir = path.join(workDir, 'hls');
    await Promise.all([
      transcodeVariant(downloadedPath, path.join(hlsDir, 'v064'), 64, allFilters),
      transcodeVariant(downloadedPath, path.join(hlsDir, 'v128'), 128, allFilters),
      transcodeVariant(downloadedPath, path.join(hlsDir, 'v256'), 256, allFilters)
    ]);
    await writeMasterPlaylist(hlsDir);

    // Step 6: Run music analysis and waveform generation in PARALLEL with HLS upload
    const baseKey = `audio/hls/${trackId}`;
    const [musicAnalysis, waveformKey] = await Promise.all([
      analyzeMusicFeatures(downloadedPath),
      generateWaveform(downloadedPath, trackId, workDir),
      uploadDirectory(hlsDir, baseKey)
    ]);

    // Step 7: Update track as ready
    const durationSec = meta.duration ? Math.round(meta.duration) : info?.duration ? Math.round(info.duration) : track.durationSec;
    await updateTrackReady(trackId, `${baseKey}/index.m3u8`, durationSec ?? null);

    // Parse enhanced YouTube metadata
    const youtubeMeta = info ? parseYoutubeMetadata(info) : null;
    
    // Merge metadata: file metadata > YouTube metadata > existing track
    const finalMetadata = {
      title: meta.title ?? youtubeMeta?.title ?? track.title,
      artist: meta.artist ?? youtubeMeta?.artist ?? (info?.uploader ? String(info.uploader) : undefined),
      album: meta.album ?? youtubeMeta?.album,
      genres: meta.genres.length > 0 
        ? meta.genres 
        : (youtubeMeta?.genres && youtubeMeta.genres.length > 0 
            ? youtubeMeta.genres 
            : (Array.isArray(info?.tags) ? info.tags.slice(0, 3).map((t: any) => String(t)) : [])),
      releaseYear: meta.releaseYear ?? youtubeMeta?.releaseYear ?? (info?.release_year ?? (info?.release_date ? Number(String(info.release_date).slice(0, 4)) : undefined))
    };

    // Apply metadata first to create/get album
    await applyMetadata(trackId, {
      title: finalMetadata.title !== track.title ? finalMetadata.title : undefined,
      artist: finalMetadata.artist,
      album: finalMetadata.album,
      genres: finalMetadata.genres,
      releaseYear: finalMetadata.releaseYear
    });

    // Step 8: Update music analysis data
    await updateTrackMusicAnalysis(trackId, {
      bpm: musicAnalysis.bpm,
      keySignature: musicAnalysis.keySignature,
      energy: musicAnalysis.energy,
      waveformKey: waveformKey
    });

    logger.info({ trackId, bpm: musicAnalysis.bpm, key: musicAnalysis.keySignature }, 'embed ingestion completed music analysis');

    // Download and upload thumbnail if available
    if (youtubeMeta?.thumbnail) {
      try {
        const thumbnailPath = await downloadThumbnail(youtubeMeta.thumbnail, workDir);
        if (thumbnailPath) {
          const thumbnailStat = await fsp.stat(thumbnailPath);
          const thumbnailExt = path.extname(thumbnailPath) || '.jpg';
          const thumbnailKey = `covers/${trackId}/thumbnail${thumbnailExt}`;
          
          await putObject(
            thumbnailKey,
            fs.createReadStream(thumbnailPath),
            thumbnailStat.size,
            { 'Content-Type': thumbnailExt === '.jpg' || thumbnailExt === '.jpeg' ? 'image/jpeg' : 'image/png' }
          );
          
          logger.info({ trackId, thumbnailKey }, 'uploaded thumbnail');
          
          // Try to update album cover if we have album
          // Note: This requires getting album ID from the track, which we'd need to fetch after applyMetadata
          // For now, we'll store thumbnail but not link it to album automatically
          // This can be enhanced later if needed
        }
      } catch (error) {
        logger.warn({ error, trackId }, 'failed to process thumbnail');
      }
    }
  } finally {
    if (workDir) {
      await fsp.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
};

export const processNextJob = async () => {
  const job = await reserveNextJob();
  if (!job) return false;
  
  // Handle mix_tracks jobs separately
  if (job.type === 'mix_tracks') {
    const { processMixJob } = await import('./processMixJob.js');
    try {
      await processMixJob(job);
      await completeJob(job.id);
      logger.info({ jobId: job.id }, 'finished mix ingestion job');
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      await failJob(job.id, message);
      logger.error({ jobId: job.id, error }, 'mix job failed');
      return true;
    }
  }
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

    // Step 1: Validate audio quality
    const qualityCheck = await validateAudioQuality(masterPath);
    if (!qualityCheck.passed) {
      logger.error({ trackId, errors: qualityCheck.errors, qualityScore: qualityCheck.qualityScore }, 'audio quality validation failed');
      throw new Error(`Audio quality validation failed: ${qualityCheck.errors.join(', ')}`);
    }
    if (qualityCheck.warnings.length > 0) {
      logger.warn({ trackId, warnings: qualityCheck.warnings, qualityScore: qualityCheck.qualityScore }, 'audio quality warnings detected');
    }

    // Step 2: Extract metadata
    const meta = await extractMetadata(masterPath);

    // Step 3: Analyze loudness for normalization
    const loudnessFilters = await analyzeLoudness(masterPath);
    const silenceThreshold = process.env.FFMPEG_SILENCE_THRESHOLD ?? '-60dB';
    const silenceFilters = [`silenceremove=start_periods=1:stop_periods=-1:start_threshold=${silenceThreshold}:stop_threshold=${silenceThreshold}`];
    const allFilters = [...loudnessFilters, ...silenceFilters];

    // Step 4: Transcode to HLS variants in PARALLEL
    const hlsDir = path.join(workDir, 'hls');
    await Promise.all([
      transcodeVariant(masterPath, path.join(hlsDir, 'v064'), 64, allFilters),
      transcodeVariant(masterPath, path.join(hlsDir, 'v128'), 128, allFilters),
      transcodeVariant(masterPath, path.join(hlsDir, 'v256'), 256, allFilters)
    ]);
    await writeMasterPlaylist(hlsDir);

    // Step 5: Run music analysis and waveform generation in PARALLEL with HLS upload
    const [musicAnalysis, waveformKey] = await Promise.all([
      analyzeMusicFeatures(masterPath),
      generateWaveform(masterPath, trackId, workDir),
      uploadDirectory(hlsDir, `audio/hls/${trackId}`)
    ]);

    // Step 6: Update track as ready with all metadata
    const baseKey = `audio/hls/${trackId}`;
    const durationSec = meta.duration ? Math.round(meta.duration) : track.durationSec;
    await updateTrackReady(trackId, `${baseKey}/index.m3u8`, durationSec ?? null);

    await applyMetadata(trackId, {
      title: meta.title ?? track.title,
      artist: meta.artist ?? undefined,
      album: meta.album ?? undefined,
      genres: meta.genres,
      releaseYear: meta.releaseYear ?? undefined
    });

    // Step 7: Update music analysis data
    await updateTrackMusicAnalysis(trackId, {
      bpm: musicAnalysis.bpm,
      keySignature: musicAnalysis.keySignature,
      energy: musicAnalysis.energy,
      waveformKey: waveformKey
    });

    await completeJob(job.id);
    logger.info({ trackId, jobId: job.id, bpm: musicAnalysis.bpm, key: musicAnalysis.keySignature }, 'finished upload ingestion job');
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
