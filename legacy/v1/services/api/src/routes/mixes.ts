/**
 * Mix Routes
 * API endpoints for track mixing feature
 */

import { Router } from 'express';
import { z } from 'zod';
import { validateBody, validateQuery, validateNumericParam } from '../utils/validation.js';
import { createMix, getMixById, getMixTracks, listMixes, deleteMix } from '../services/mixService.js';
import { autoGenerateMix } from '../services/autoMixService.js';
import { enqueueIngestionJob } from '../services/ingestionService.js';
import { getObject } from '../utils/storage.js';
import { logger } from '../utils/logger.js';
import { formatSuccessResponse } from '../utils/errors.js';

export const mixesRouter = Router();

// Validation schemas using Zod
const createMixSchema = z.object({
  title: z.string().max(255).optional(),
  trackIds: z.array(z.number().int().positive()).min(2).max(10),
  segments: z.array(z.object({
    trackId: z.number().int().positive(),
    startTime: z.number().min(0).optional(),
    endTime: z.number().min(0).optional(),
    mixPosition: z.number().min(0).optional(),
    fadeIn: z.number().min(0).max(10).optional(),
    fadeOut: z.number().min(0).max(10).optional(),
    volume: z.number().min(0).max(1).optional()
  })).optional(),
  options: z.object({
    bpm: z.number().int().min(60).max(200).optional(),
    keySignature: z.string().optional(),
    crossfadeDuration: z.number().min(0).max(10).optional(),
    autoAlign: z.boolean().optional()
  }).optional(),
  mixType: z.enum(['manual', 'auto']).optional()
});

const autoMixSchema = z.object({
  count: z.number().int().min(2).max(10),
  filters: z.object({
    genres: z.array(z.string()).optional(),
    artists: z.array(z.number().int().positive()).optional(),
    minBPM: z.number().int().min(60).max(200).optional(),
    maxBPM: z.number().int().min(60).max(200).optional(),
    minEnergy: z.number().min(0).max(1).optional(),
    maxEnergy: z.number().min(0).max(1).optional(),
    energyFlow: z.enum(['consistent', 'progressive', 'dynamic']).optional()
  }).optional()
});

const listMixesQuerySchema = z.object({
  status: z.enum(['pending', 'processing', 'ready', 'failed']).optional(),
  mixType: z.enum(['manual', 'auto']).optional(),
  page: z.string().regex(/^\d+$/).optional().default('1').transform(v => parseInt(v)),
  limit: z.string().regex(/^\d+$/).optional().default('20').transform(v => parseInt(v))
});

/**
 * POST /api/v1/mixes
 * Create a new mix
 */
mixesRouter.post('/',
  validateBody(createMixSchema),
  async (req, res, next) => {
    try {
      const input = req.body;
      const mixId = await createMix(input);

      // Enqueue mix processing job
      const jobId = await enqueueIngestionJob('mix_tracks', { mixId });

      res.status(201).json(formatSuccessResponse({
        mixId,
        jobId,
        status: 'queued'
      }));
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/mixes/auto
 * Auto-generate a mix (system selects compatible tracks)
 */
mixesRouter.post('/auto',
  validateBody(autoMixSchema),
  async (req, res, next) => {
    try {
      const { count, filters } = req.body;

      // Auto-generate mix
      const { mixId, trackIds } = await autoGenerateMix({
        count,
        genres: filters?.genres,
        artistIds: filters?.artistIds,
        minBPM: filters?.minBPM,
        maxBPM: filters?.maxBPM,
        minEnergy: filters?.minEnergy,
        maxEnergy: filters?.maxEnergy,
        energyFlow: filters?.energyFlow
      });

      // Enqueue mix processing job
      const jobId = await enqueueIngestionJob('mix_tracks', { mixId });

      res.status(201).json(formatSuccessResponse({
        mixId,
        jobId,
        trackIds,
        status: 'queued',
        message: 'Auto-mix created and queued for processing'
      }));
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/mixes
 * List mixes with pagination and filters
 */
mixesRouter.get('/',
  validateQuery(listMixesQuerySchema),
  async (req, res, next) => {
    try {
      const filters = {
        status: req.query.status as any,
        mixType: req.query.mixType as any,
        page: req.query.page ? Number(req.query.page) : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined
      };

      const result = await listMixes(filters);
      res.json(formatSuccessResponse(result));
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/mixes/:id
 * Get mix details including tracks
 */
mixesRouter.get('/:id',
  validateNumericParam('id'),
  async (req, res, next) => {
    try {
      const mixId = Number(req.params.id);
      const mix = await getMixById(mixId);

      if (!mix) {
        return res.status(404).json({ message: 'Mix not found' });
      }

      const mixTracks = await getMixTracks(mixId);

      res.json(formatSuccessResponse({
        ...mix,
        tracks: mixTracks
      }));
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/mixes/:id/audio
 * Stream mix audio (HLS or direct)
 */
mixesRouter.get('/:id/audio',
  validateNumericParam('id'),
  async (req, res, next) => {
    try {
      const mixId = Number(req.params.id);
      const mix = await getMixById(mixId);

      if (!mix) {
        return res.status(404).json({ message: 'Mix not found' });
      }

      if (mix.status !== 'ready' || !mix.hlsMasterKey) {
        return res.status(400).json({ message: 'Mix is not ready for playback' });
      }

      // Similar to track streaming, serve HLS playlist
      const stream = await getObject(mix.hlsMasterKey);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      stream.pipe(res);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /api/v1/mixes/:id
 * Delete a mix
 */
mixesRouter.delete('/:id',
  validateNumericParam('id'),
  async (req, res, next) => {
    try {
      const mixId = Number(req.params.id);
      const mix = await getMixById(mixId);

      if (!mix) {
        return res.status(404).json({ message: 'Mix not found' });
      }

      await deleteMix(mixId);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

