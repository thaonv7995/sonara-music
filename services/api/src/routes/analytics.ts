/**
 * Analytics Routes
 * Endpoints for play tracking, favorites, and statistics
 */

import { Router } from 'express';
import { z } from 'zod';
import { validateBody, validateQuery, validateNumericParam } from '../utils/validation.js';
import { requireAuth, optionalAuth } from '../middleware/auth.js';
import {
  recordPlay,
  getTrackStats,
  getPopularTracks,
  getRecentlyPlayed,
  addFavorite,
  removeFavorite,
  getFavorites,
  getListeningStats
} from '../services/analyticsService.js';

export const analyticsRouter = Router();

// Validation schemas
const recordPlaySchema = z.object({
  trackId: z.number().int().positive(),
  durationPlayed: z.number().int().min(0).optional(),
  completed: z.boolean().optional(),
  source: z.enum(['web', 'mobile', 'api']).optional()
});

const paginationSchema = z.object({
  limit: z.string().regex(/^\d+$/).optional().default('20').transform(v => Math.min(parseInt(v), 100)),
  offset: z.string().regex(/^\d+$/).optional().default('0').transform(v => parseInt(v))
});

/**
 * POST /api/v1/analytics/play
 * Record a play event
 */
analyticsRouter.post('/play',
  optionalAuth,
  validateBody(recordPlaySchema),
  async (req, res, next) => {
    try {
      await recordPlay(req.body);

      res.status(201).json({
        success: true,
        data: { recorded: true },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/analytics/tracks/:id/stats
 * Get statistics for a specific track
 */
analyticsRouter.get('/tracks/:id/stats',
  validateNumericParam('id'),
  async (req, res, next) => {
    try {
      const trackId = Number(req.params.id);
      const stats = await getTrackStats(trackId);

      res.json({
        success: true,
        data: stats || {
          trackId,
          playCount: 0,
          lastPlayedAt: null,
          firstPlayedAt: null,
          totalPlayDuration: 0,
          completionRate: 0,
          isFavorite: false
        },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/analytics/popular
 * Get most played tracks
 */
analyticsRouter.get('/popular',
  validateQuery(z.object({
    limit: z.string().regex(/^\d+$/).optional().default('20').transform(v => Math.min(parseInt(v), 100))
  })),
  async (req, res, next) => {
    try {
      const limit = Number(req.query.limit);
      const tracks = await getPopularTracks(limit);

      res.json({
        success: true,
        data: { tracks },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/analytics/recent
 * Get recently played tracks
 */
analyticsRouter.get('/recent',
  validateQuery(z.object({
    limit: z.string().regex(/^\d+$/).optional().default('20').transform(v => Math.min(parseInt(v), 100))
  })),
  async (req, res, next) => {
    try {
      const limit = Number(req.query.limit);
      const history = await getRecentlyPlayed(limit);

      res.json({
        success: true,
        data: { history },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/analytics/favorites/:trackId
 * Add track to favorites
 */
analyticsRouter.post('/favorites/:trackId',
  requireAuth,
  validateNumericParam('trackId'),
  async (req, res, next) => {
    try {
      const trackId = Number(req.params.trackId);
      await addFavorite(trackId);

      res.status(201).json({
        success: true,
        data: { trackId, favorited: true },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /api/v1/analytics/favorites/:trackId
 * Remove track from favorites
 */
analyticsRouter.delete('/favorites/:trackId',
  requireAuth,
  validateNumericParam('trackId'),
  async (req, res, next) => {
    try {
      const trackId = Number(req.params.trackId);
      await removeFavorite(trackId);

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/analytics/favorites
 * Get all favorite tracks
 */
analyticsRouter.get('/favorites',
  requireAuth,
  validateQuery(paginationSchema),
  async (req, res, next) => {
    try {
      const { limit, offset } = req.query as any;
      const result = await getFavorites(limit, offset);

      res.json({
        success: true,
        data: result,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/analytics/stats
 * Get overall listening statistics
 */
analyticsRouter.get('/stats',
  async (req, res, next) => {
    try {
      const stats = await getListeningStats();

      res.json({
        success: true,
        data: stats,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
