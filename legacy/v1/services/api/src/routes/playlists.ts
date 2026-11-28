/**
 * Playlist Routes
 * API endpoints for playlist management
 */

import { Router } from 'express';
import { z } from 'zod';
import { validateBody, validateQuery, validateNumericParam } from '../utils/validation.js';
import { requireAuth, optionalAuth } from '../middleware/auth.js';
import {
  createPlaylist,
  getPlaylistById,
  listPlaylists,
  updatePlaylist,
  deletePlaylist,
  getPlaylistTracks,
  addTrackToPlaylist,
  removeTrackFromPlaylist,
  reorderPlaylistTracks
} from '../services/playlistService.js';
import { Errors } from '../utils/errors.js';

export const playlistsRouter = Router();

// Validation schemas
const createPlaylistSchema = z.object({
  title: z.string().min(1).max(255),
  description: z.string().max(2000).optional(),
  isPublic: z.boolean().optional().default(true)
});

const updatePlaylistSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  description: z.string().max(2000).optional(),
  coverKey: z.string().max(512).optional(),
  isPublic: z.boolean().optional()
});

const addTrackSchema = z.object({
  trackId: z.number().int().positive()
});

const reorderTracksSchema = z.object({
  trackIds: z.array(z.number().int().positive()).min(1)
});

const listPlaylistsSchema = z.object({
  isPublic: z.enum(['true', 'false']).optional().transform(v => v === 'true'),
  page: z.string().regex(/^\d+$/).optional().default('1').transform(v => parseInt(v)),
  limit: z.string().regex(/^\d+$/).optional().default('20').transform(v => parseInt(v))
});

/**
 * POST /api/v1/playlists
 * Create a new playlist
 */
playlistsRouter.post('/',
  requireAuth,
  validateBody(createPlaylistSchema),
  async (req, res, next) => {
    try {
      const playlistId = await createPlaylist(req.body);
      const playlist = await getPlaylistById(playlistId);

      res.status(201).json({
        success: true,
        data: playlist,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/playlists
 * List playlists with pagination
 */
playlistsRouter.get('/',
  optionalAuth,
  validateQuery(listPlaylistsSchema),
  async (req, res, next) => {
    try {
      const { isPublic, page, limit } = req.query as any;

      const result = await listPlaylists({
        isPublic,
        page,
        limit
      });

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
 * GET /api/v1/playlists/:id
 * Get playlist by ID
 */
playlistsRouter.get('/:id',
  optionalAuth,
  validateNumericParam('id'),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const playlist = await getPlaylistById(id);

      if (!playlist) {
        throw Errors.notFound('Playlist');
      }

      res.json({
        success: true,
        data: playlist,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PATCH /api/v1/playlists/:id
 * Update playlist
 */
playlistsRouter.patch('/:id',
  requireAuth,
  validateNumericParam('id'),
  validateBody(updatePlaylistSchema),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const playlist = await updatePlaylist(id, req.body);

      if (!playlist) {
        throw Errors.notFound('Playlist');
      }

      res.json({
        success: true,
        data: playlist,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /api/v1/playlists/:id
 * Delete playlist
 */
playlistsRouter.delete('/:id',
  requireAuth,
  validateNumericParam('id'),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const playlist = await getPlaylistById(id);

      if (!playlist) {
        throw Errors.notFound('Playlist');
      }

      await deletePlaylist(id);

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/v1/playlists/:id/tracks
 * Get tracks in playlist
 */
playlistsRouter.get('/:id/tracks',
  optionalAuth,
  validateNumericParam('id'),
  async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const playlist = await getPlaylistById(id);

      if (!playlist) {
        throw Errors.notFound('Playlist');
      }

      const tracks = await getPlaylistTracks(id);

      res.json({
        success: true,
        data: {
          playlist,
          tracks
        },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/v1/playlists/:id/tracks
 * Add track to playlist
 */
playlistsRouter.post('/:id/tracks',
  requireAuth,
  validateNumericParam('id'),
  validateBody(addTrackSchema),
  async (req, res, next) => {
    try {
      const playlistId = Number(req.params.id);
      const { trackId } = req.body;

      const playlist = await getPlaylistById(playlistId);
      if (!playlist) {
        throw Errors.notFound('Playlist');
      }

      await addTrackToPlaylist(playlistId, trackId);

      const tracks = await getPlaylistTracks(playlistId);

      res.status(201).json({
        success: true,
        data: {
          playlist,
          tracks
        },
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /api/v1/playlists/:id/tracks/:trackId
 * Remove track from playlist
 */
playlistsRouter.delete('/:id/tracks/:trackId',
  requireAuth,
  validateNumericParam('id'),
  validateNumericParam('trackId'),
  async (req, res, next) => {
    try {
      const playlistId = Number(req.params.id);
      const trackId = Number(req.params.trackId);

      await removeTrackFromPlaylist(playlistId, trackId);

      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PUT /api/v1/playlists/:id/tracks/reorder
 * Reorder tracks in playlist
 */
playlistsRouter.put('/:id/tracks/reorder',
  requireAuth,
  validateNumericParam('id'),
  validateBody(reorderTracksSchema),
  async (req, res, next) => {
    try {
      const playlistId = Number(req.params.id);
      const { trackIds } = req.body;

      await reorderPlaylistTracks(playlistId, trackIds);

      const tracks = await getPlaylistTracks(playlistId);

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
