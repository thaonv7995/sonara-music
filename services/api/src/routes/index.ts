import { Router } from 'express';
import { catalogRouter } from './catalog.js';
import { tracksRouter } from './tracks.js';
import { mixesRouter } from './mixes.js';

export const apiRouter = Router();

apiRouter.use('/api/v1', tracksRouter);
apiRouter.use('/api/v1', catalogRouter);
apiRouter.use('/api/v1/mixes', mixesRouter);
