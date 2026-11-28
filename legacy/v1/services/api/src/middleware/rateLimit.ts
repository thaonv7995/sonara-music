import rateLimit from 'express-rate-limit';
import { logger } from '../utils/logger.js';

// Rate limiting middleware to prevent abuse
export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10000, // Limit each IP to 10,000 requests per windowMs
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  handler: (_req, res) => {
    logger.warn({ ip: _req.ip }, 'Rate limit exceeded');
    res.status(429).json({
      message: 'Too many requests, please try again later.',
      retryAfter: 15 * 60 // seconds
    });
  }
});

// Stricter rate limiting for upload endpoints
export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20, // Limit each IP to 20 uploads per hour
  message: 'Too many uploads from this IP, please try again later.',
  skipSuccessfulRequests: false,
  handler: (_req, res) => {
    logger.warn({ ip: _req.ip }, 'Upload rate limit exceeded');
    res.status(429).json({
      message: 'Too many upload requests, please try again in an hour.',
      retryAfter: 60 * 60 // seconds
    });
  }
});

// Very high rate limit for HLS streaming endpoints (practically unlimited)
export const hlsLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 100000, // Limit each IP to 100,000 requests per hour (practically unlimited)
  message: 'Too many HLS requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    logger.warn({ ip: _req.ip }, 'HLS rate limit exceeded');
    res.status(429).json({
      message: 'Too many HLS requests, please try again later.',
      retryAfter: 60 * 60 // seconds
    });
  }
});

