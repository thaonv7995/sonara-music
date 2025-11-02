/**
 * Mix Service
 * Handles mix-related database operations
 */

import type { RowDataPacket } from 'mysql2';
import { pool } from '../db/pool.js';

export interface Mix {
  id: number;
  title: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  masterKey: string | null;
  hlsMasterKey: string | null;
  durationSec: number | null;
  bpm: number | null;
  keySignature: string | null;
  mixType: 'manual' | 'auto';
  createdBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MixTrack {
  mixId: number;
  trackId: number;
  segmentStart: number;
  segmentEnd: number | null;
  mixPosition: number;
  fadeIn: number;
  fadeOut: number;
  volume: number;
  orderIndex: number;
}

export interface CreateMixInput {
  title: string;
  trackIds: number[];
  segments?: Array<{
    trackId: number;
    startTime?: number;
    endTime?: number;
    mixPosition?: number;
    fadeIn?: number;
    fadeOut?: number;
    volume?: number;
  }>;
  options?: {
    bpm?: number;
    keySignature?: string;
    crossfadeDuration?: number;
    autoAlign?: boolean;
  };
  mixType?: 'manual' | 'auto';
}

export async function createMix(input: CreateMixInput): Promise<number> {
  const mixType = input.mixType ?? 'manual';
  const title = input.title || `Mix ${new Date().toISOString()}`;
  
  const [result] = await pool.query<RowDataPacket[]>(
    'INSERT INTO mixes (title, mix_type, status) VALUES (?, ?, ?)',
    [title, mixType, 'pending']
  );
  
  const mixId = (result as any).insertId;
  
  // Insert mix_tracks
  if (input.segments && input.segments.length > 0) {
    for (let i = 0; i < input.segments.length; i++) {
      const segment = input.segments[i];
      await pool.query(
        `INSERT INTO mix_tracks 
         (mix_id, track_id, segment_start, segment_end, mix_position, fade_in, fade_out, volume, order_index)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mixId,
          segment.trackId,
          segment.startTime ?? 0,
          segment.endTime ?? null,
          segment.mixPosition ?? (i * 30), // Default 30 seconds per segment
          segment.fadeIn ?? 2,
          segment.fadeOut ?? 2,
          segment.volume ?? 1.0,
          i
        ]
      );
    }
  } else {
    // If no segments specified, use full tracks
    for (let i = 0; i < input.trackIds.length; i++) {
      const trackId = input.trackIds[i];
      await pool.query(
        `INSERT INTO mix_tracks 
         (mix_id, track_id, segment_start, segment_end, mix_position, fade_in, fade_out, volume, order_index)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mixId,
          trackId,
          0,
          null, // Full track
          i * 30, // Estimate position (will be adjusted)
          2, // Default fade
          2, // Default fade
          1.0, // Full volume
          i
        ]
      );
    }
  }
  
  // Update mix with options if provided
  if (input.options) {
    const updates: string[] = [];
    const params: any[] = [];
    
    if (input.options.bpm !== undefined) {
      updates.push('bpm = ?');
      params.push(input.options.bpm);
    }
    if (input.options.keySignature) {
      updates.push('key_signature = ?');
      params.push(input.options.keySignature);
    }
    
    if (updates.length > 0) {
      params.push(mixId);
      await pool.query(
        `UPDATE mixes SET ${updates.join(', ')} WHERE id = ?`,
        params
      );
    }
  }
  
  return mixId;
}

export async function getMixById(mixId: number): Promise<Mix | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM mixes WHERE id = ?',
    [mixId]
  );
  
  if (rows.length === 0) return null;
  
  const row = rows[0];
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    masterKey: row.master_key,
    hlsMasterKey: row.hls_master_key,
    durationSec: row.duration_sec,
    bpm: row.bpm,
    keySignature: row.key_signature,
    mixType: row.mix_type,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function getMixTracks(mixId: number): Promise<MixTrack[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM mix_tracks WHERE mix_id = ? ORDER BY order_index ASC',
    [mixId]
  );
  
  return rows.map(row => ({
    mixId: row.mix_id,
    trackId: row.track_id,
    segmentStart: Number(row.segment_start),
    segmentEnd: row.segment_end ? Number(row.segment_end) : null,
    mixPosition: Number(row.mix_position),
    fadeIn: Number(row.fade_in),
    fadeOut: Number(row.fade_out),
    volume: Number(row.volume),
    orderIndex: row.order_index
  }));
}

export interface MixFilters {
  status?: 'pending' | 'processing' | 'ready' | 'failed';
  mixType?: 'manual' | 'auto';
  page?: number;
  limit?: number;
}

export async function listMixes(filters: MixFilters = {}): Promise<{
  items: Mix[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const page = filters.page ?? 1;
  const limit = filters.limit ?? 20;
  const offset = (page - 1) * limit;
  
  const conditions: string[] = [];
  const params: any[] = [];
  
  if (filters.status) {
    conditions.push('status = ?');
    params.push(filters.status);
  }
  
  if (filters.mixType) {
    conditions.push('mix_type = ?');
    params.push(filters.mixType);
  }
  
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  
  // Get total count
  const [countRows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) as total FROM mixes ${whereClause}`,
    params
  );
  const total = (countRows[0]?.total as number) ?? 0;
  
  // Get paginated results
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM mixes ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  
  const items: Mix[] = rows.map(row => ({
    id: row.id,
    title: row.title,
    status: row.status,
    masterKey: row.master_key,
    hlsMasterKey: row.hls_master_key,
    durationSec: row.duration_sec,
    bpm: row.bpm,
    keySignature: row.key_signature,
    mixType: row.mix_type,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }));
  
  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit)
  };
}

export async function deleteMix(mixId: number): Promise<void> {
  await pool.query('DELETE FROM mixes WHERE id = ?', [mixId]);
}

