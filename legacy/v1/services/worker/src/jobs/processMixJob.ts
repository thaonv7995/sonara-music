/**
 * Mix Track Processing Job
 * Processes mix_tracks ingestion jobs to create remixed audio files
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import ffmpeg from 'fluent-ffmpeg';
import type { IngestionJob } from '../db.js';
import {
  getMix,
  getMixTracks,
  getTrack,
  updateMixStatus,
  updateMixReady,
  saveMixAnalysis,
  completeJob,
  failJob,
  pool
} from '../db.js';
import { logger } from '../logger.js';
import { getObjectStream, putObject } from '../storage.js';
import {
  analyzeBPM,
  analyzeKey,
  analyzeBeats,
  analyzeStructure,
  calculateCompatibility,
  type BPMAnalysis,
  type KeyAnalysis,
  type BeatAnalysis,
  type StructureAnalysis
} from '../audio/audioAnalysis.js';
import { runPythonScript } from '../audio/pythonRunner.js';

const CONTENT_TYPES: Record<string, string> = {
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.ts': 'video/mp2t',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav'
};

const runCommand = (command: string, args: string[], timeoutMs = 300000) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });
    const timeout = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`Command timeout after ${timeoutMs}ms`));
    }, timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timeout);
      if (code !== 0) {
        reject(new Error(`Command failed with code ${code}: ${stderr}`));
      } else {
        resolve();
      }
    });
    child.on('error', reject);
  });

const createWorkDir = async () => {
  const base = await fsp.mkdtemp(path.join(os.tmpdir(), 'music-mix-'));
  return base;
};

/**
 * Download master audio file from storage
 */
const downloadMaster = async (trackId: number, masterKey: string, destination: string): Promise<void> => {
  const stream = await getObjectStream(masterKey);
  await new Promise<void>((resolve, reject) => {
    const writeStream = fs.createWriteStream(destination);
    stream.on('error', reject);
    writeStream.on('error', reject);
    writeStream.on('finish', resolve);
    stream.pipe(writeStream);
  });
  logger.info({ trackId, masterKey, destination }, 'downloaded master file for mixing');
};

/**
 * Extract segment from audio file using FFmpeg
 */
const extractSegment = async (
  inputPath: string,
  outputPath: string,
  startTime: number,
  endTime: number | null
): Promise<void> => {
  const args = ['-y', '-i', inputPath];
  
  if (startTime > 0) {
    args.push('-ss', String(startTime));
  }
  
  if (endTime !== null) {
    args.push('-t', String(endTime - startTime));
  }
  
  args.push('-acodec', 'copy', outputPath);
  
  await runCommand('ffmpeg', args);
};

/**
 * Time-stretch audio segment
 */
const timeStretchSegment = async (
  inputPath: string,
  outputPath: string,
  stretchRatio: number
): Promise<void> => {
  const result = await runPythonScript('time_stretch.py', [
    inputPath,
    outputPath,
    String(stretchRatio)
  ]);
  
  if (!result.success) {
    throw new Error(`Time-stretching failed: ${result.error}`);
  }
};

/**
 * Pitch-shift audio segment
 */
const pitchShiftSegment = async (
  inputPath: string,
  outputPath: string,
  semitones: number
): Promise<void> => {
  const result = await runPythonScript('pitch_shift.py', [
    inputPath,
    outputPath,
    String(semitones)
  ]);
  
  if (!result.success) {
    throw new Error(`Pitch-shifting failed: ${result.error}`);
  }
};

/**
 * Apply crossfade between two audio segments
 */
const applyCrossfade = async (
  segment1Path: string,
  segment2Path: string,
  outputPath: string,
  fadeDuration: number
): Promise<void> => {
  // Use FFmpeg to create crossfade
  // This is a simplified version - can be enhanced with more sophisticated algorithms
  await runCommand('ffmpeg', [
    '-y',
    '-i', segment1Path,
    '-i', segment2Path,
    '-filter_complex',
    `[0:a]afade=t=out:st=${0}:d=${fadeDuration}[a0];
     [1:a]afade=t=in:st=${0}:d=${fadeDuration}[a1];
     [a0][a1]amix=inputs=2:duration=first:dropout_transition=0`,
    '-ac', '2',
    '-ar', '44100',
    outputPath
  ]);
};

/**
 * Concatenate segments using beat-synchronized crossfades
 * Uses Python script for intelligent beat-aligned transitions
 */
/**
 * Apply dynamic EQ to prevent frequency masking between tracks
 */
const applyDynamicEQ = async (
  track1Path: string,
  track2Path: string,
  workDir: string,
  segmentIndex: number
): Promise<{ track1EQ: string; track2EQ: string }> => {
  const track1EQ = path.join(workDir, `eq1_${segmentIndex}.wav`);
  const track2EQ = path.join(workDir, `eq2_${segmentIndex}.wav`);

  try {
    logger.info({ segment: segmentIndex }, 'applying dynamic EQ');

    const result = await runPythonScript('dynamic_eq.py', [
      track1Path,
      track2Path,
      track1EQ,
      track2EQ
    ]);

    if (!result.success) {
      logger.warn(
        { error: result.error, segment: segmentIndex },
        'dynamic EQ failed, using original tracks'
      );
      // Return original paths if EQ fails
      return { track1EQ: track1Path, track2EQ: track2Path };
    }

    logger.info(
      {
        segment: segmentIndex,
        adjustments: result.data?.adjustments
      },
      'dynamic EQ applied successfully'
    );

    return { track1EQ, track2EQ };
  } catch (error) {
    logger.warn({ error, segment: segmentIndex }, 'dynamic EQ error, using original tracks');
    return { track1EQ: track1Path, track2EQ: track2Path };
  }
};

const concatenateSegmentsBeatSync = async (
  segments: Array<{ path: string; fadeIn: number; fadeOut: number; volume: number }>,
  outputPath: string,
  workDir: string
): Promise<void> => {
  if (segments.length === 0) {
    throw new Error('No segments to concatenate');
  }

  if (segments.length === 1) {
    // Single segment: apply both intro and outro fades
    const introFadeDuration = Math.max(segments[0].fadeIn, 2); // At least 2 seconds
    const outroFadeDuration = Math.max(segments[0].fadeOut, 3); // At least 3 seconds

    logger.info(
      { introFadeDuration, outroFadeDuration },
      'applying intro and outro fades to single segment'
    );

    await runCommand('ffmpeg', [
      '-y',
      '-i', segments[0].path,
      '-af', `afade=t=in:st=0:d=${introFadeDuration},afade=t=out:st=0:d=${outroFadeDuration}`,
      '-ac', '2',
      '-ar', '44100',
      outputPath
    ]);
    return;
  }

  // Use beat-sync crossfade for each pair of tracks
  let currentTrack = segments[0].path;

  for (let i = 1; i < segments.length; i++) {
    const nextTrack = segments[i].path;
    const tempOutput = path.join(workDir, `beatmix_${i}.wav`);

    // Calculate fade duration (average of fadeOut and fadeIn)
    const fadeDuration = Math.max(segments[i - 1].fadeOut, segments[i].fadeIn, 2);

    // Determine if this is first or last segment
    const isFirstSegment = i === 1; // First crossfade, track1 needs intro
    const isLastSegment = i === segments.length - 1; // Last crossfade, track2 needs outro

    logger.info(
      { segment: i, fadeDuration, isFirstSegment, isLastSegment },
      'applying beat-synced crossfade with dynamic EQ'
    );

    // Step 1: Apply dynamic EQ to both tracks to prevent frequency masking
    const { track1EQ, track2EQ } = await applyDynamicEQ(currentTrack, nextTrack, workDir, i);

    // Step 2: Apply beat-synced crossfade with EQ'd tracks
    const result = await runPythonScript('beat_sync_crossfade.py', [
      track1EQ,
      track2EQ,
      tempOutput,
      String(fadeDuration),
      'null', // crossfade_position (auto-detect)
      String(isFirstSegment), // intro_fade_track1
      String(isLastSegment)   // outro_fade_track2
    ]);

    if (!result.success) {
      logger.warn(
        { error: result.error, segment: i },
        'beat-sync crossfade failed, falling back to simple concatenation'
      );
      // Fallback to simple concatenation
      await concatenateSegmentsSimple(
        [{ path: currentTrack, fadeIn: 0, fadeOut: segments[i - 1].fadeOut, volume: 1 },
         { path: nextTrack, fadeIn: segments[i].fadeIn, fadeOut: 0, volume: 1 }],
        tempOutput
      );
    } else {
      logger.info(
        {
          segment: i,
          crossfadeStart: result.data?.crossfade_start,
          track1BPM: result.data?.track1_bpm,
          track2BPM: result.data?.track2_bpm
        },
        'beat-synced crossfade completed'
      );
    }

    currentTrack = tempOutput;
  }

  // Copy final result to output
  await fsp.copyFile(currentTrack, outputPath);
};

/**
 * Simple concatenation with linear fades (fallback)
 */
const concatenateSegmentsSimple = async (
  segments: Array<{ path: string; fadeIn: number; fadeOut: number; volume: number }>,
  outputPath: string
): Promise<void> => {
  if (segments.length === 0) {
    throw new Error('No segments to concatenate');
  }

  if (segments.length === 1) {
    // Single segment: apply both intro and outro fades
    const introFadeDuration = Math.max(segments[0].fadeIn, 2); // At least 2 seconds
    const outroFadeDuration = Math.max(segments[0].fadeOut, 3); // At least 3 seconds

    await runCommand('ffmpeg', [
      '-y',
      '-i', segments[0].path,
      '-af', `afade=t=in:st=0:d=${introFadeDuration},afade=t=out:st=0:d=${outroFadeDuration}`,
      '-ac', '2',
      '-ar', '44100',
      outputPath
    ]);
    return;
  }

  // For multiple segments, use FFmpeg concat filter with crossfades
  const filterComplex: string[] = [];
  const inputs: string[] = [];

  for (let i = 0; i < segments.length; i++) {
    inputs.push('-i', segments[i].path);

    if (i === 0) {
      // First segment: fade IN (intro) + fade OUT (for crossfade)
      const introFade = Math.max(segments[i].fadeIn, 2); // Professional intro: 2+ seconds
      if (segments[i].fadeOut > 0) {
        filterComplex.push(
          `[${i}:a]afade=t=in:st=0:d=${introFade},afade=t=out:st=0:d=${segments[i].fadeOut}[a${i}]`
        );
      } else {
        filterComplex.push(`[${i}:a]afade=t=in:st=0:d=${introFade}[a${i}]`);
      }
    } else if (i === segments.length - 1) {
      // Last segment: fade IN (from crossfade) + fade OUT (outro)
      const outroFade = Math.max(segments[i].fadeOut, 3); // Professional outro: 3+ seconds
      if (segments[i].fadeIn > 0) {
        filterComplex.push(
          `[${i}:a]afade=t=in:st=0:d=${segments[i].fadeIn},afade=t=out:st=0:d=${outroFade}[a${i}]`
        );
      } else {
        filterComplex.push(`[${i}:a]afade=t=out:st=0:d=${outroFade}[a${i}]`);
      }
    } else {
      // Middle segments: fade in and out (for crossfades)
      if (segments[i].fadeIn > 0 && segments[i].fadeOut > 0) {
        filterComplex.push(
          `[${i}:a]afade=t=in:st=0:d=${segments[i].fadeIn},afade=t=out:st=0:d=${segments[i].fadeOut}[a${i}]`
        );
      } else if (segments[i].fadeIn > 0) {
        filterComplex.push(`[${i}:a]afade=t=in:st=0:d=${segments[i].fadeIn}[a${i}]`);
      } else if (segments[i].fadeOut > 0) {
        filterComplex.push(`[${i}:a]afade=t=out:st=0:d=${segments[i].fadeOut}[a${i}]`);
      } else {
        filterComplex.push(`[${i}:a]acopy[a${i}]`);
      }
    }
  }

  // Concatenate all segments
  const concatInputs = segments.map((_, i) => `[a${i}]`).join('');
  filterComplex.push(`${concatInputs}concat=n=${segments.length}:v=0:a=1[out]`);

  await runCommand('ffmpeg', [
    '-y',
    ...inputs,
    '-filter_complex', filterComplex.join(';'),
    '-map', '[out]',
    '-ac', '2',
    '-ar', '44100',
    outputPath
  ]);
};

/**
 * Main concatenate function - uses beat-sync when possible
 */
const concatenateSegments = concatenateSegmentsBeatSync;

/**
 * Analyze loudness and apply normalization (similar to ingestUpload.ts)
 */
const analyzeLoudness = async (filePath: string): Promise<string[]> => {
  const analysisLog = await new Promise<string>((resolve, reject) => {
    const child = spawn('ffmpeg', [
      '-i', filePath,
      '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json',
      '-f', 'null', '-'
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    
    let stderr = '';
    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });
    
    child.on('close', (code) => {
      resolve(stderr);
    });
    
    child.on('error', reject);
  });
  
  const jsonStart = analysisLog.lastIndexOf('{');
  const jsonEnd = analysisLog.lastIndexOf('}');
  
  if (jsonStart === -1 || jsonEnd === -1 || jsonEnd <= jsonStart) {
    logger.warn({ analysisLog }, 'Could not find loudnorm JSON block in ffmpeg output.');
    return [];
  }
  
  try {
    const loudnessData = JSON.parse(analysisLog.slice(jsonStart, jsonEnd + 1));
    const inputI = parseFloat(loudnessData.input_i);
    const inputLra = parseFloat(loudnessData.input_lra);
    const inputTp = parseFloat(loudnessData.input_tp);
    
    const targetI = parseFloat(process.env.FFMPEG_LOUDNESS_TARGET_I ?? '-16');
    const targetLra = parseFloat(process.env.FFMPEG_LOUDNESS_TARGET_LRA ?? '11');
    const targetTp = parseFloat(process.env.FFMPEG_LOUDNESS_TARGET_TP ?? '-1.5');
    
    const gain = targetI - inputI;
    const filters: string[] = [];
    
    if (Math.abs(gain) > 0.1) {
      filters.push(`volume=${gain}dB`);
    }
    
    return filters;
  } catch (error) {
    logger.warn({ error, analysisLog }, 'Failed to parse loudness analysis');
    return [];
  }
};

/**
 * Transcode to HLS variants (similar to ingestUpload.ts)
 */
const transcodeVariant = async (
  input: string,
  outputDir: string,
  bitrate: number,
  filters: string[] = []
): Promise<void> => {
  await fsp.mkdir(outputDir, { recursive: true });
  const segmentPath = path.join(outputDir, 'seg_%05d.ts');
  const playlistPath = path.join(outputDir, 'index.m3u8');
  
  const args = ['-y', '-i', input];
  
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

const writeMasterPlaylist = async (directory: string): Promise<void> => {
  const masterContent = `#EXTM3U\n` +
    `#EXT-X-STREAM-INF:BANDWIDTH=80000,CODECS="mp4a.40.2"\n` +
    `v064/index.m3u8\n` +
    `#EXT-X-STREAM-INF:BANDWIDTH=160000,CODECS="mp4a.40.2"\n` +
    `v128/index.m3u8\n` +
    `#EXT-X-STREAM-INF:BANDWIDTH=320000,CODECS="mp4a.40.2"\n` +
    `v256/index.m3u8\n`;
  await fsp.writeFile(path.join(directory, 'index.m3u8'), masterContent, 'utf8');
};

const uploadDirectory = async (baseDir: string, baseKey: string): Promise<void> => {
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

/**
 * Camelot Wheel mapping for harmonic mixing
 * Maps keys to their Camelot codes (1A-12A for minor, 1B-12B for major)
 */
const CAMELOT_WHEEL: Record<string, string> = {
  'C minor': '5A', 'G minor': '6A', 'D minor': '7A', 'A minor': '8A',
  'E minor': '9A', 'B minor': '10A', 'F# minor': '11A', 'C# minor': '12A',
  'G# minor': '1A', 'D# minor': '2A', 'A# minor': '3A', 'F minor': '4A',
  'C major': '8B', 'G major': '9B', 'D major': '10B', 'A major': '11B',
  'E major': '12B', 'B major': '1B', 'F# major': '2B', 'C# major': '3B',
  'G# major': '4B', 'D# major': '5B', 'A# major': '6B', 'F major': '7B'
};

/**
 * Relative keys mapping (major <-> minor)
 */
const RELATIVE_KEYS: Record<string, string> = {
  'C major': 'A minor', 'A minor': 'C major',
  'G major': 'E minor', 'E minor': 'G major',
  'D major': 'B minor', 'B minor': 'D major',
  'A major': 'F# minor', 'F# minor': 'A major',
  'E major': 'C# minor', 'C# minor': 'E major',
  'B major': 'G# minor', 'G# minor': 'B major',
  'F# major': 'D# minor', 'D# minor': 'F# major',
  'C# major': 'A# minor', 'A# minor': 'C# major',
  'G# major': 'F minor', 'F minor': 'G# major',
  'D# major': 'C minor', 'C minor': 'D# major',
  'A# major': 'F minor',
  'F major': 'D minor', 'D minor': 'F major'
};

/**
 * Calculate semitone difference between two keys with harmonic mixing intelligence
 * Returns 0 for relative keys (no pitch shift needed)
 */
const getKeySemitoneDifference = (key1: string, key2: string): number => {
  // If keys are identical, no shift needed
  if (key1 === key2) {
    return 0;
  }

  // Check if they are relative keys (e.g., C major and A minor share same notes)
  if (RELATIVE_KEYS[key1] === key2) {
    return 0; // Relative keys - no pitch shift needed!
  }

  // Parse key components
  const keyToSemitones: Record<string, number> = {
    'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3,
    'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8,
    'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11
  };

  const parseKey = (key: string): { root: number; mode: string } => {
    const parts = key.split(' ');
    const root = keyToSemitones[parts[0]] ?? 0;
    const mode = parts[1] ?? 'major';
    return { root, mode };
  };

  const k1 = parseKey(key1);
  const k2 = parseKey(key2);

  // Calculate semitone difference
  let diff = k2.root - k1.root;

  // Normalize to shortest distance (-6 to +6 semitones)
  if (diff > 6) diff -= 12;
  if (diff < -6) diff += 12;

  // If mixing major with minor (non-relative), prefer smaller shifts
  // This preserves the musical character better
  if (k1.mode !== k2.mode) {
    // Check if shifting by 3 semitones would match the parallel key
    // e.g., C major -> C minor (parallel keys)
    if (Math.abs(diff) === 0) {
      return 0; // Same root, different mode - no pitch shift needed
    }
  }

  return diff;
};

/**
 * Check if two keys are compatible for mixing (Camelot Wheel)
 */
const areKeysCompatible = (key1: string, key2: string): boolean => {
  const camelot1 = CAMELOT_WHEEL[key1];
  const camelot2 = CAMELOT_WHEEL[key2];

  if (!camelot1 || !camelot2) return true; // Unknown keys, allow mixing

  // Extract number and letter from Camelot code
  const num1 = parseInt(camelot1);
  const letter1 = camelot1.slice(-1);
  const num2 = parseInt(camelot2);
  const letter2 = camelot2.slice(-1);

  // Perfect match
  if (camelot1 === camelot2) return true;

  // Same letter, adjacent numbers (±1)
  if (letter1 === letter2) {
    const numDiff = Math.abs(num1 - num2);
    return numDiff === 1 || numDiff === 11; // Wrap around (1 and 12)
  }

  // Same number, different letter (relative keys)
  if (num1 === num2) return true;

  return false;
};

/**
 * Process mix job
 */
export async function processMixJob(job: IngestionJob): Promise<void> {
  const payload = job.payload as Record<string, unknown>;
  const mixId = Number(payload.mixId);
  
  if (!mixId) {
    throw new Error('Invalid payload: mixId is required');
  }
  
  let workDir: string | null = null;
  
  try {
    // Get mix and tracks
    const mix = await getMix(mixId);
    if (!mix) {
      throw new Error(`Mix ${mixId} not found`);
    }
    
    await updateMixStatus(mixId, 'processing');
    
    const mixTracks = await getMixTracks(mixId);
    if (mixTracks.length === 0) {
      throw new Error(`Mix ${mixId} has no tracks`);
    }
    
    workDir = await createWorkDir();
    logger.info({ mixId, workDir }, 'starting mix processing');
    
    // Step 1: Download and analyze all source tracks to find ALL quality segments
    const trackAnalyses: Array<{
      trackId: number;
      segmentIndex: number;
      masterPath: string;
      segmentStart: number;
      segmentEnd: number;
      qualityScore: number;
      bpm?: BPMAnalysis;
      key?: KeyAnalysis;
      beats?: BeatAnalysis;
      structure?: StructureAnalysis;
    }> = [];

    for (const mixTrack of mixTracks) {
      const track = await getTrack(mixTrack.trackId);
      if (!track || !track.masterKey) {
        throw new Error(`Track ${mixTrack.trackId} not found or has no master key`);
      }

      const masterPath = path.join(workDir, `track_${mixTrack.trackId}_master.wav`);
      await downloadMaster(mixTrack.trackId, track.masterKey, masterPath);

      // For auto-mix: analyze full track first to find ALL quality segments
      // For manual mix: use specified segment
      if (mix.mixType === 'auto' && mixTrack.segmentStart === 0 && mixTrack.segmentEnd === null) {
        // SMART EXTENDED MIX: Find ALL high-quality segments
        const fullAnalysis = await analyzeStructure(masterPath);

        if (fullAnalysis && fullAnalysis.chorus_segments.length > 0) {
          logger.info(
            {
              trackId: mixTrack.trackId,
              totalSegments: fullAnalysis.total_quality_segments || fullAnalysis.chorus_segments.length,
              qualityThreshold: fullAnalysis.quality_threshold || 0.65
            },
            'found multiple quality segments for smart extended mix'
          );

          // Process EACH quality segment as a separate part
          for (let segIdx = 0; segIdx < fullAnalysis.chorus_segments.length; segIdx++) {
            const segment = fullAnalysis.chorus_segments[segIdx];

            const segmentStart = segment.start;
            const segmentEnd = segment.end;
            const segmentPath = path.join(workDir, `track_${mixTrack.trackId}_seg${segIdx}.wav`);

            // Extract this segment
            await extractSegment(masterPath, segmentPath, segmentStart, segmentEnd);

            // Analyze this segment
            const [bpm, key, beats, structure] = await Promise.all([
              analyzeBPM(segmentPath),
              analyzeKey(segmentPath),
              analyzeBeats(segmentPath),
              analyzeStructure(segmentPath)
            ]);

            logger.info(
              {
                trackId: mixTrack.trackId,
                segmentIndex: segIdx,
                start: segmentStart,
                end: segmentEnd,
                duration: segmentEnd - segmentStart,
                qualityScore: segment.quality_score || segment.energy,
                type: segment.type
              },
              'extracted quality segment'
            );

            trackAnalyses.push({
              trackId: mixTrack.trackId,
              segmentIndex: segIdx,
              masterPath: segmentPath,
              segmentStart,
              segmentEnd,
              qualityScore: segment.quality_score || segment.energy || 0.7,
              bpm: bpm || undefined,
              key: key || undefined,
              beats: beats || undefined,
              structure: structure || undefined
            });
          }
        } else {
          // Fallback: use middle portion
          const duration = track.durationSec ?? 180;
          const segmentStart = duration * 0.25;
          const segmentEnd = duration * 0.75;
          const segmentPath = path.join(workDir, `track_${mixTrack.trackId}_seg0.wav`);

          await extractSegment(masterPath, segmentPath, segmentStart, segmentEnd);

          const [bpm, key, beats, structure] = await Promise.all([
            analyzeBPM(segmentPath),
            analyzeKey(segmentPath),
            analyzeBeats(segmentPath),
            analyzeStructure(segmentPath)
          ]);

          trackAnalyses.push({
            trackId: mixTrack.trackId,
            segmentIndex: 0,
            masterPath: segmentPath,
            segmentStart,
            segmentEnd,
            qualityScore: 0.7,
            bpm: bpm || undefined,
            key: key || undefined,
            beats: beats || undefined,
            structure: structure || undefined
          });
        }
      } else {
        // Manual mix: use specified segment
        const segmentStart = mixTrack.segmentStart;
        const segmentEnd = mixTrack.segmentEnd ?? (track.durationSec ? track.durationSec : null);
        const segmentPath = path.join(workDir, `track_${mixTrack.trackId}_seg0.wav`);

        if (segmentEnd !== null && segmentEnd > segmentStart) {
          await extractSegment(masterPath, segmentPath, segmentStart, segmentEnd);
        } else {
          await fsp.copyFile(masterPath, segmentPath);
        }

        const [bpm, key, beats, structure] = await Promise.all([
          analyzeBPM(segmentPath),
          analyzeKey(segmentPath),
          analyzeBeats(segmentPath),
          analyzeStructure(segmentPath)
        ]);

        trackAnalyses.push({
          trackId: mixTrack.trackId,
          segmentIndex: 0,
          masterPath: segmentPath,
          segmentStart,
          segmentEnd: segmentEnd || 0,
          qualityScore: 0.8,
          bpm: bpm || undefined,
          key: key || undefined,
          beats: beats || undefined,
          structure: structure || undefined
        });
      }
    }
    
    // Step 2: Calculate compatibility
    const compatibility = await calculateCompatibility(
      trackAnalyses.map(t => ({
        key: t.key?.key,
        bpm: t.bpm?.bpm
      }))
    );
    
    // Save analysis results
    await saveMixAnalysis(mixId, {
      bpmAnalysis: trackAnalyses.map(t => ({ trackId: t.trackId, ...t.bpm })),
      keyAnalysis: trackAnalyses.map(t => ({ trackId: t.trackId, ...t.key })),
      beatGrid: trackAnalyses.map(t => ({ trackId: t.trackId, ...t.beats })),
      harmonicCompatibility: compatibility,
      structureAnalysis: trackAnalyses.map(t => ({ trackId: t.trackId, ...t.structure }))
    });
    
    // Step 3: Determine target BPM and key (use first track as reference, or calculate average)
    const targetBPM = mix.bpm ?? trackAnalyses[0].bpm?.bpm ?? 128;
    const targetKey = mix.keySignature ?? trackAnalyses[0].key?.key ?? 'C major';
    
    // Step 4: Process segments (time-stretch, pitch-shift, loudness-match, beat-align)
    const processedSegments: Array<{ path: string; fadeIn: number; fadeOut: number; volume: number }> = [];

    // Quality control constants
    const MAX_STRETCH_RATIO = 1.15; // Max 15% stretch to avoid artifacts
    const MIN_STRETCH_RATIO = 0.85; // Max 15% compression
    const BPM_THRESHOLD = 5; // Only stretch if BPM difference > 5
    const MAX_PITCH_SHIFT = 2; // Max 2 semitones to preserve timbre
    const TARGET_LOUDNESS = -14.0; // Target loudness in LUFS for all segments

    // Track first segment loudness for reference
    let referenceLoudness: number | null = null;

    for (let i = 0; i < trackAnalyses.length; i++) {
      const analysis = trackAnalyses[i];

      // Find original mixTrack settings (for manual mixes)
      // For auto-mix with multiple segments, use default fade values
      const originalMixTrack = mixTracks.find(mt => mt.trackId === analysis.trackId);
      const fadeIn = originalMixTrack?.fadeIn ?? 3;
      const fadeOut = originalMixTrack?.fadeOut ?? 3;
      const volume = originalMixTrack?.volume ?? 1.0;

      let currentPath = analysis.masterPath;

      // Check key compatibility and warn if incompatible
      if (analysis.key && analysis.key.key !== targetKey) {
        const compatible = areKeysCompatible(analysis.key.key, targetKey);
        if (!compatible) {
          logger.warn(
            {
              trackId: analysis.trackId,
              trackKey: analysis.key.key,
              targetKey,
              camelot1: CAMELOT_WHEEL[analysis.key.key],
              camelot2: CAMELOT_WHEEL[targetKey]
            },
            'Keys not harmonically compatible - mix may sound dissonant'
          );
        }
      }

      // Time-stretch if needed (with quality limits)
      if (analysis.bpm && Math.abs(analysis.bpm.bpm - targetBPM) > BPM_THRESHOLD) {
        const stretchRatio = targetBPM / analysis.bpm.bpm;

        // Check if stretch is within quality limits
        if (stretchRatio >= MIN_STRETCH_RATIO && stretchRatio <= MAX_STRETCH_RATIO) {
          const stretchedPath = path.join(workDir, `track_${analysis.trackId}_seg${analysis.segmentIndex}_stretched.wav`);
          await timeStretchSegment(currentPath, stretchedPath, stretchRatio);
          currentPath = stretchedPath;
          logger.info(
            {
              trackId: analysis.trackId,
              stretchRatio,
              originalBPM: analysis.bpm.bpm,
              targetBPM
            },
            'time-stretched segment'
          );
        } else {
          logger.warn(
            {
              trackId: analysis.trackId,
              stretchRatio,
              originalBPM: analysis.bpm.bpm,
              targetBPM,
              limit: `${MIN_STRETCH_RATIO}-${MAX_STRETCH_RATIO}`
            },
            'BPM difference too large - skipping time-stretch to preserve quality'
          );
          // Use original BPM for this track instead
        }
      }

      // Pitch-shift if needed (with quality limits)
      if (analysis.key && analysis.key.key !== targetKey) {
        const semitones = getKeySemitoneDifference(targetKey, analysis.key.key);

        if (Math.abs(semitones) > 0.5) {
          if (Math.abs(semitones) <= MAX_PITCH_SHIFT) {
            const shiftedPath = path.join(workDir, `track_${analysis.trackId}_seg${analysis.segmentIndex}_shifted.wav`);
            await pitchShiftSegment(currentPath, shiftedPath, semitones);
            currentPath = shiftedPath;
            logger.info(
              {
                trackId: analysis.trackId,
                semitones,
                fromKey: analysis.key.key,
                toKey: targetKey,
                isRelativeKey: RELATIVE_KEYS[analysis.key.key] === targetKey
              },
              'pitch-shifted segment'
            );
          } else {
            logger.warn(
              {
                trackId: analysis.trackId,
                semitones,
                fromKey: analysis.key.key,
                toKey: targetKey,
                maxShift: MAX_PITCH_SHIFT
              },
              'Key difference too large - skipping pitch-shift to preserve timbre'
            );
          }
        }
      }

      // Apply volume
      if (volume !== 1.0) {
        const volumePath = path.join(workDir, `track_${analysis.trackId}_seg${analysis.segmentIndex}_volume.wav`);
        await runCommand('ffmpeg', [
          '-y', '-i', currentPath,
          '-af', `volume=${volume}`,
          volumePath
        ]);
        currentPath = volumePath;
      }

      // Loudness matching to prevent volume jumps between segments
      try {
        const loudnessMatchedPath = path.join(workDir, `track_${analysis.trackId}_seg${analysis.segmentIndex}_loudness.wav`);

        const matchResult = await runPythonScript('match_loudness.py', [
          'match',
          currentPath,
          loudnessMatchedPath,
          String(TARGET_LOUDNESS)
        ]);

        if (matchResult.success && matchResult.data) {
          currentPath = loudnessMatchedPath;

          // Track first segment's loudness for logging
          if (referenceLoudness === null) {
            referenceLoudness = matchResult.data.original_loudness;
          }

          logger.info(
            {
              trackId: analysis.trackId,
              segmentIndex: analysis.segmentIndex,
              originalLoudness: matchResult.data.original_loudness,
              targetLoudness: TARGET_LOUDNESS,
              gainApplied: matchResult.data.gain_db
            },
            'loudness matched segment'
          );
        } else {
          logger.warn(
            {
              trackId: analysis.trackId,
              segmentIndex: analysis.segmentIndex,
              error: matchResult.error
            },
            'loudness matching failed, using original'
          );
        }
      } catch (error) {
        logger.warn(
          { error, trackId: analysis.trackId },
          'loudness matching error, continuing without it'
        );
      }

      processedSegments.push({
        path: currentPath,
        fadeIn,
        fadeOut,
        volume
      });
    }
    
    // Step 5: Concatenate segments with beat-synced crossfades
    logger.info(
      {
        totalSegments: processedSegments.length,
        segmentsByTrack: trackAnalyses.reduce((acc, t) => {
          acc[t.trackId] = (acc[t.trackId] || 0) + 1;
          return acc;
        }, {} as Record<number, number>)
      },
      'concatenating all quality segments into smart extended mix'
    );

    const mixedPath = path.join(workDir, 'mixed.wav');
    await concatenateSegments(processedSegments, mixedPath, workDir);
    
    // Step 6: Analyze loudness and normalize
    const loudnessFilters = await analyzeLoudness(mixedPath);
    const silenceThreshold = process.env.FFMPEG_SILENCE_THRESHOLD ?? '-60dB';
    const silenceFilters = [`silenceremove=start_periods=1:stop_periods=-1:start_threshold=${silenceThreshold}:stop_threshold=${silenceThreshold}`];
    const allFilters = [...loudnessFilters, ...silenceFilters];
    
    // Step 7: Get duration
    const duration = await new Promise<number>((resolve, reject) => {
      ffmpeg.ffprobe(mixedPath, (err, metadata) => {
        if (err) return reject(err);
        const dur = metadata.format?.duration;
        resolve(dur ? Math.round(dur) : 0);
      });
    });
    
    // Step 8: Generate HLS variants
    const hlsDir = path.join(workDir, 'hls');
    await transcodeVariant(mixedPath, path.join(hlsDir, 'v064'), 64, allFilters);
    await transcodeVariant(mixedPath, path.join(hlsDir, 'v128'), 128, allFilters);
    await transcodeVariant(mixedPath, path.join(hlsDir, 'v256'), 256, allFilters);
    await writeMasterPlaylist(hlsDir);
    
    // Step 9: Upload to storage
    const baseKey = `audio/mixes/${mixId}`;
    await uploadDirectory(hlsDir, baseKey);
    
    // Also upload master file
    const masterExt = '.wav';
    const masterKey = `audio/mixes/${mixId}/master${masterExt}`;
    const masterStat = await fsp.stat(mixedPath);
    await putObject(masterKey, fs.createReadStream(mixedPath), masterStat.size, {
      'Content-Type': 'audio/wav'
    });
    
    // Step 10: Update mix record
    await updateMixReady(mixId, masterKey, `${baseKey}/index.m3u8`, duration);
    
    logger.info({ mixId, duration, masterKey }, 'mix processing completed');
    
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    logger.error({ mixId, error }, 'mix processing failed');
    await updateMixStatus(mixId, 'failed');
    throw error;
  } finally {
    if (workDir) {
      await fsp.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

