import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, type DecodedToken } from '../utils/auth.js';
import { Errors } from '../utils/errors.js';

/**
 * Extend Express Request to include user information
 */
declare global {
  namespace Express {
    interface Request {
      user?: DecodedToken;
    }
  }
}

/**
 * Extract token from Authorization header
 */
function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return null;
  }

  // Bearer token format: "Bearer <token>"
  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return null;
  }

  return parts[1];
}

/**
 * Authentication middleware - Requires valid JWT token
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  try {
    const token = extractToken(req);

    if (!token) {
      throw Errors.unauthorized('No token provided');
    }

    // Verify and decode token
    const decoded = verifyAccessToken(token);

    // Attach user info to request
    req.user = decoded;

    next();
  } catch (error: any) {
    if (error.message === 'Token expired') {
      return next(Errors.unauthorized('Token expired'));
    }
    if (error.message === 'Invalid token') {
      return next(Errors.unauthorized('Invalid token'));
    }
    next(error);
  }
}

/**
 * Optional authentication middleware - Attaches user if token is valid, but doesn't require it
 */
export function optionalAuth(req: Request, res: Response, next: NextFunction): void {
  try {
    const token = extractToken(req);

    if (!token) {
      // No token provided, continue without user
      return next();
    }

    // Verify and decode token
    const decoded = verifyAccessToken(token);

    // Attach user info to request
    req.user = decoded;

    next();
  } catch (error) {
    // Token is invalid, but we don't fail - just continue without user
    next();
  }
}

/**
 * Admin role middleware - Requires user to be authenticated and have admin role
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    return next(Errors.unauthorized('Authentication required'));
  }

  if (req.user.role !== 'admin') {
    return next(Errors.forbidden('Admin access required'));
  }

  next();
}

/**
 * Combined middleware: requireAuth + requireAdmin
 */
export function requireAuthAndAdmin(req: Request, res: Response, next: NextFunction): void {
  requireAuth(req, res, (err) => {
    if (err) return next(err);
    requireAdmin(req, res, next);
  });
}

/**
 * Self or Admin middleware - User can access their own resources or admin can access all
 */
export function requireSelfOrAdmin(paramName: string = 'userId') {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(Errors.unauthorized('Authentication required'));
    }

    const resourceUserId = parseInt(req.params[paramName], 10);

    if (isNaN(resourceUserId)) {
      return next(Errors.badRequest('Invalid user ID'));
    }

    // Allow if user is accessing their own resource or is admin
    if (req.user.userId === resourceUserId || req.user.role === 'admin') {
      return next();
    }

    return next(Errors.forbidden('Access denied'));
  };
}
