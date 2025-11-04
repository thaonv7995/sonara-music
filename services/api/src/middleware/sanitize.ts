import type { Request, Response, NextFunction } from 'express';

/**
 * Sanitize string to prevent XSS attacks
 * Strips HTML tags and dangerous content
 */
export function sanitizeString(input: string): string {
  if (typeof input !== 'string') return input;

  // Remove HTML tags
  let cleaned = input.replace(/<[^>]*>/g, '');

  // Remove potentially dangerous characters for SQL/XSS
  // Keep alphanumeric, spaces, and common punctuation
  cleaned = cleaned.replace(/[^\w\s\-_.@#$%&()+,/:;=?[\]{}~!'"]/gi, '');

  // Decode HTML entities to prevent double-encoding attacks
  cleaned = cleaned
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/');

  // Remove any remaining HTML tags after entity decoding
  cleaned = cleaned.replace(/<[^>]*>/g, '');

  // Trim and normalize whitespace
  return cleaned.trim().replace(/\s+/g, ' ');
}

/**
 * Recursively sanitize object values
 */
function sanitizeObject(obj: any): any {
  if (obj === null || obj === undefined) return obj;

  if (typeof obj === 'string') {
    return sanitizeString(obj);
  }

  if (Array.isArray(obj)) {
    return obj.map(item => sanitizeObject(item));
  }

  if (typeof obj === 'object') {
    const sanitized: any = {};
    for (const [key, value] of Object.entries(obj)) {
      sanitized[key] = sanitizeObject(value);
    }
    return sanitized;
  }

  return obj;
}

/**
 * Middleware to sanitize request body
 * Removes HTML tags and dangerous content from all string fields
 */
export function sanitizeBody(req: Request, res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  next();
}

/**
 * Middleware to sanitize query parameters
 */
export function sanitizeQuery(req: Request, res: Response, next: NextFunction) {
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeObject(req.query);
  }
  next();
}

/**
 * Combined sanitization middleware for both body and query
 */
export function sanitizeAll(req: Request, res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeObject(req.query);
  }
  next();
}
