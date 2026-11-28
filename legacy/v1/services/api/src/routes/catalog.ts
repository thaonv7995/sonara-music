import { Router } from 'express';
import { listAlbums, listArtists, listGenres } from '../services/catalogService.js';
import { formatSuccessResponse } from '../utils/errors.js';

export const catalogRouter = Router();

catalogRouter.get('/artists', async (req, res, next) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 25;
    const page = req.query.page ? Number(req.query.page) : 1;
    const response = await listArtists(typeof req.query.query === 'string' ? req.query.query : undefined, limit, page);
    res.json(formatSuccessResponse(response));
  } catch (error) {
    next(error);
  }
});

catalogRouter.get('/albums', async (req, res, next) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 25;
    const page = req.query.page ? Number(req.query.page) : 1;
    const response = await listAlbums(typeof req.query.query === 'string' ? req.query.query : undefined, limit, page);
    res.json(formatSuccessResponse(response));
  } catch (error) {
    next(error);
  }
});

catalogRouter.get('/genres', async (req, res, next) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const page = req.query.page ? Number(req.query.page) : 1;
    const response = await listGenres(limit, page);
    res.json(formatSuccessResponse(response));
  } catch (error) {
    next(error);
  }
});
