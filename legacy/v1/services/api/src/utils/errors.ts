/**
 * Standardized Error Response Utilities
 * Ensures consistent error formatting across all endpoints
 */

export interface ApiError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: any;
  };
  timestamp: string;
  path?: string;
}

export interface ApiSuccess<T = any> {
  success: true;
  data: T;
  timestamp: string;
}

/**
 * Standard error codes
 */
export const ErrorCodes = {
  // Client errors (4xx)
  BAD_REQUEST: 'BAD_REQUEST',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  RATE_LIMIT_EXCEEDED: 'RATE_LIMIT_EXCEEDED',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',

  // Server errors (5xx)
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  DATABASE_ERROR: 'DATABASE_ERROR',
  STORAGE_ERROR: 'STORAGE_ERROR',
  WORKER_ERROR: 'WORKER_ERROR'
} as const;

export type ErrorCode = typeof ErrorCodes[keyof typeof ErrorCodes];

/**
 * Custom API Error class
 */
export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    public message: string,
    public statusCode: number = 500,
    public details?: any
  ) {
    super(message);
    this.name = 'AppError';
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Predefined error factories
 */
export const Errors = {
  badRequest: (message: string, details?: any) =>
    new AppError(ErrorCodes.BAD_REQUEST, message, 400, details),

  unauthorized: (message: string = 'Authentication required') =>
    new AppError(ErrorCodes.UNAUTHORIZED, message, 401),

  forbidden: (message: string = 'Access denied') =>
    new AppError(ErrorCodes.FORBIDDEN, message, 403),

  notFound: (resource: string = 'Resource') =>
    new AppError(ErrorCodes.NOT_FOUND, `${resource} not found`, 404),

  conflict: (message: string) =>
    new AppError(ErrorCodes.CONFLICT, message, 409),

  validation: (message: string, details?: any) =>
    new AppError(ErrorCodes.VALIDATION_ERROR, message, 400, details),

  rateLimit: (retryAfter?: number) =>
    new AppError(
      ErrorCodes.RATE_LIMIT_EXCEEDED,
      'Too many requests, please try again later',
      429,
      { retryAfter }
    ),

  payloadTooLarge: (maxSize?: string) =>
    new AppError(
      ErrorCodes.PAYLOAD_TOO_LARGE,
      `Payload too large${maxSize ? `. Maximum size: ${maxSize}` : ''}`,
      413
    ),

  internal: (message: string = 'Internal server error') =>
    new AppError(ErrorCodes.INTERNAL_ERROR, message, 500),

  unavailable: (message: string = 'Service temporarily unavailable') =>
    new AppError(ErrorCodes.SERVICE_UNAVAILABLE, message, 503),

  database: (message: string = 'Database operation failed') =>
    new AppError(ErrorCodes.DATABASE_ERROR, message, 500),

  storage: (message: string = 'Storage operation failed') =>
    new AppError(ErrorCodes.STORAGE_ERROR, message, 500),

  worker: (message: string = 'Worker operation failed') =>
    new AppError(ErrorCodes.WORKER_ERROR, message, 500)
};

/**
 * Format error response
 */
export function formatErrorResponse(
  error: AppError | Error,
  path?: string
): ApiError {
  if (error instanceof AppError) {
    return {
      success: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details
      },
      timestamp: new Date().toISOString(),
      path
    };
  }

  // Generic error fallback
  return {
    success: false,
    error: {
      code: ErrorCodes.INTERNAL_ERROR,
      message: error.message || 'An unexpected error occurred',
    },
    timestamp: new Date().toISOString(),
    path
  };
}

/**
 * Format success response
 */
export function formatSuccessResponse<T>(data: T): ApiSuccess<T> {
  return {
    success: true,
    data,
    timestamp: new Date().toISOString()
  };
}
