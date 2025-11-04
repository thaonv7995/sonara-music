import { Router } from 'express';
import { catalogRouter } from './catalog.js';
import { tracksRouter } from './tracks.js';
import { mixesRouter } from './mixes.js';
import { playlistsRouter } from './playlists.js';
import { analyticsRouter } from './analytics.js';

export const apiRouter = Router();

apiRouter.use('/api/v1', tracksRouter);
apiRouter.use('/api/v1', catalogRouter);
apiRouter.use('/api/v1/mixes', mixesRouter);
apiRouter.use('/api/v1/playlists', playlistsRouter);
apiRouter.use('/api/v1/analytics', analyticsRouter);
