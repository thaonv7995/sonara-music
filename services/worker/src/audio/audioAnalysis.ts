/**
 * Audio analysis module
 * Wraps Python scripts for BPM, key, beat, and structure detection
 */

import { access } from 'fs/promises';
import { logger } from '../logger.js';
import { runPythonScript } from './pythonRunner.js';

export interface BPMAnalysis {
  bpm: number;
  confidence: number;
  beat_positions: number[];
  sample_rate?: number;
  duration?: number;
}

export interface KeyAnalysis {
  key: string;
  confidence: number;
  chroma_strength?: number;
}

export interface BeatAnalysis {
  bpm: number;
  beat_positions: number[];
  beat_strengths: number[];
  sample_rate?: number;
  duration?: number;
}

export interface StructureAnalysis {
  duration: number;
  intro: { start: number; end: number };
  outro: { start: number; end: number };
  chorus_segments: Array<{
    start: number;
    end: number;
    energy: number;
    type: string;
    quality_score?: number;
  }>;
  energy_profile?: {
    times: number[];
    energy: number[];
  };
  total_quality_segments?: number;
  quality_threshold?: number;
}

export interface CompatibilityMatrix {
  key_compatibility: number[][];
  bpm_compatibility: number[][];
  overall_compatibility: number[][];
}

/**
 * Analyze BPM from audio file
 */
export async function analyzeBPM(audioPath: string): Promise<BPMAnalysis | null> {
  try {
    // Verify file exists
    await access(audioPath);
    
    const result = await runPythonScript<BPMAnalysis>('analyze_bpm.py', [audioPath]);
    
    if (!result.success || !result.data) {
      logger.warn({ audioPath, error: result.error }, 'BPM analysis failed');
      return null;
    }
    
    return result.data;
  } catch (error) {
    logger.error({ audioPath, error }, 'BPM analysis error');
    return null;
  }
}

/**
 * Analyze key signature from audio file
 */
export async function analyzeKey(audioPath: string): Promise<KeyAnalysis | null> {
  try {
    await access(audioPath);
    
    const result = await runPythonScript<KeyAnalysis>('analyze_key.py', [audioPath]);
    
    if (!result.success || !result.data) {
      logger.warn({ audioPath, error: result.error }, 'Key analysis failed');
      return null;
    }
    
    return result.data;
  } catch (error) {
    logger.error({ audioPath, error }, 'Key analysis error');
    return null;
  }
}

/**
 * Analyze beat positions from audio file
 */
export async function analyzeBeats(audioPath: string): Promise<BeatAnalysis | null> {
  try {
    await access(audioPath);
    
    const result = await runPythonScript<BeatAnalysis>('analyze_beats.py', [audioPath]);
    
    if (!result.success || !result.data) {
      logger.warn({ audioPath, error: result.error }, 'Beat analysis failed');
      return null;
    }
    
    return result.data;
  } catch (error) {
    logger.error({ audioPath, error }, 'Beat analysis error');
    return null;
  }
}

/**
 * Analyze song structure from audio file
 */
export async function analyzeStructure(audioPath: string): Promise<StructureAnalysis | null> {
  try {
    await access(audioPath);
    
    const result = await runPythonScript<StructureAnalysis>('analyze_structure.py', [audioPath]);
    
    if (!result.success || !result.data) {
      logger.warn({ audioPath, error: result.error }, 'Structure analysis failed');
      return null;
    }
    
    return result.data;
  } catch (error) {
    logger.error({ audioPath, error }, 'Structure analysis error');
    return null;
  }
}

/**
 * Calculate harmonic compatibility between multiple tracks
 */
export async function calculateCompatibility(
  tracksData: Array<{ key?: string; bpm?: number }>
): Promise<CompatibilityMatrix | null> {
  try {
    const tracksJson = JSON.stringify(tracksData);
    const result = await runPythonScript<CompatibilityMatrix>(
      'analyze_compatibility.py',
      [tracksJson]
    );
    
    if (!result.success || !result.data) {
      logger.warn({ error: result.error }, 'Compatibility calculation failed');
      return null;
    }
    
    return result.data;
  } catch (error) {
    logger.error({ error }, 'Compatibility calculation error');
    return null;
  }
}

/**
 * Analyze all aspects of an audio file
 */
export interface FullAudioAnalysis {
  bpm?: BPMAnalysis;
  key?: KeyAnalysis;
  beats?: BeatAnalysis;
  structure?: StructureAnalysis;
}

export async function analyzeAudioFull(audioPath: string): Promise<FullAudioAnalysis> {
  const [bpm, key, beats, structure] = await Promise.all([
    analyzeBPM(audioPath),
    analyzeKey(audioPath),
    analyzeBeats(audioPath),
    analyzeStructure(audioPath)
  ]);
  
  return {
    bpm: bpm || undefined,
    key: key || undefined,
    beats: beats || undefined,
    structure: structure || undefined
  };
}

