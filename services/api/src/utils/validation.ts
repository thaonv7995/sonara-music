import { z } from 'zod';
import type { Request, Response, NextFunction } from 'express';

// Schema for track list query parameters
export const listTracksQuerySchema = z.object({
  query: z.string().optional(),
  genre: z.string().regex(/^\d+$/).transform(Number).optional(),
  artist: z.string().regex(/^\d+$/).transform(Number).optional(),
  year: z.string().regex(/^\d{4}$/).transform(Number).optional(),
  minBPM: z.string().regex(/^\d+$/).transform(Number).optional(),
  maxBPM: z.string().regex(/^\d+$/).transform(Number).optional(),
  keySignature: z.string().optional(),
  minEnergy: z.string().regex(/^0(\.\d+)?$|^1(\.0)?$/).transform(Number).optional(),
  maxEnergy: z.string().regex(/^0(\.\d+)?$|^1(\.0)?$/).transform(Number).optional(),
  sortBy: z.enum(['title', 'createdAt', 'random', 'playCount', 'energy']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  page: z.string().optional().default('1').transform(v => Math.max(1, parseInt(v) || 1)),
  limit: z.string().optional().default('25').transform(v => Math.min(100, Math.max(1, parseInt(v) || 25)))
});

// Schema for track metadata update
export const updateTrackMetadataSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  album: z.string().max(500).optional(),
  primaryArtist: z.string().max(500).optional(),
  artists: z.array(z.string().max(500)).optional(),
  genres: z.array(z.string().max(100)).optional(),
  releaseYear: z.number().int().min(1900).max(2100).optional(),
  sourceRef: z.string().max(512).optional()
});

// Schema for ingest embed request body
export const ingestEmbedSchema = z.object({
  url: z.string().url().max(1000),
  title: z.string().min(1).max(500).optional()
});

// Middleware factory for validating request query parameters
export function validateQuery(schema: z.ZodSchema) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const validated = schema.parse(req.query);
      req.query = validated as any;
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          message: 'Invalid query parameters',
          errors: error.issues.map((err: z.ZodIssue) => ({
            path: err.path.join('.'),
            message: err.message
          }))
        });
      }
      next(error);
    }
  };
}

// Middleware factory for validating request body
export function validateBody(schema: z.ZodSchema) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const validated = schema.parse(req.body);
      req.body = validated;
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          message: 'Invalid request body',
          errors: error.issues.map((err: z.ZodIssue) => ({
            path: err.path.join('.'),
            message: err.message
          }))
        });
      }
      next(error);
    }
  };
}

// Middleware for validating numeric route parameters
export function validateNumericParam(paramName: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const value = req.params[paramName];
    const parsed = Number(value);

    if (!value || isNaN(parsed) || parsed <= 0 || !Number.isInteger(parsed)) {
      return res.status(400).json({
        message: `Invalid ${paramName}: must be a positive integer`
      });
    }

    next();
  };
}
