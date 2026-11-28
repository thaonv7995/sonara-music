/**
 * Health Check Routes
 * Comprehensive health monitoring for all system components
 */

import { Router } from 'express';
import { pool } from '../db/pool.js';
import { getObject, listObjects } from '../utils/storage.js';
import { logger } from '../utils/logger.js';

export const healthRouter = Router();

interface HealthCheckResult {
  status: 'healthy' | 'unhealthy' | 'degraded';
  message?: string;
  details?: any;
  timestamp: string;
  responseTime?: number;
}

/**
 * Check database health
 */
async function checkDatabase(): Promise<HealthCheckResult> {
  const start = Date.now();
  try {
    await pool.query('SELECT 1');
    const responseTime = Date.now() - start;

    // Get pool status
    const poolStatus = {
      totalConnections: (pool as any).pool?._allConnections?.length || 'unknown',
      activeConnections: (pool as any).pool?._acquiringConnections?.length || 'unknown',
      idleConnections: (pool as any).pool?._freeConnections?.length || 'unknown'
    };

    return {
      status: 'healthy',
      message: 'Database connection successful',
      details: poolStatus,
      timestamp: new Date().toISOString(),
      responseTime
    };
  } catch (error) {
    const responseTime = Date.now() - start;
    logger.error({ error }, 'Database health check failed');
    return {
      status: 'unhealthy',
      message: 'Database connection failed',
      details: { error: error instanceof Error ? error.message : 'Unknown error' },
      timestamp: new Date().toISOString(),
      responseTime
    };
  }
}

/**
 * Check storage (S3/MinIO) health
 */
async function checkStorage(): Promise<HealthCheckResult> {
  const start = Date.now();
  try {
    // Try to list objects (minimal operation)
    await listObjects('', 1);
    const responseTime = Date.now() - start;

    return {
      status: 'healthy',
      message: 'Storage connection successful',
      timestamp: new Date().toISOString(),
      responseTime
    };
  } catch (error) {
    const responseTime = Date.now() - start;
    logger.error({ error }, 'Storage health check failed');
    return {
      status: 'unhealthy',
      message: 'Storage connection failed',
      details: { error: error instanceof Error ? error.message : 'Unknown error' },
      timestamp: new Date().toISOString(),
      responseTime
    };
  }
}

/**
 * Check worker queue health
 */
async function checkWorker(): Promise<HealthCheckResult> {
  const start = Date.now();
  try {
    // Check if there are jobs in the queue
    const [rows] = await pool.query<any[]>(
      'SELECT COUNT(*) as total, ' +
      'SUM(CASE WHEN status = "pending" THEN 1 ELSE 0 END) as pending, ' +
      'SUM(CASE WHEN status = "processing" THEN 1 ELSE 0 END) as processing, ' +
      'SUM(CASE WHEN status = "failed" THEN 1 ELSE 0 END) as failed ' +
      'FROM ingestion_jobs WHERE created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)'
    );

    const responseTime = Date.now() - start;
    const stats = rows[0];

    // Degraded if too many pending or failed jobs
    const status = stats.pending > 100 || stats.failed > 50 ? 'degraded' : 'healthy';

    return {
      status,
      message: 'Worker queue accessible',
      details: {
        totalJobsLastHour: stats.total,
        pending: stats.pending,
        processing: stats.processing,
        failed: stats.failed
      },
      timestamp: new Date().toISOString(),
      responseTime
    };
  } catch (error) {
    const responseTime = Date.now() - start;
    logger.error({ error }, 'Worker health check failed');
    return {
      status: 'unhealthy',
      message: 'Worker queue check failed',
      details: { error: error instanceof Error ? error.message : 'Unknown error' },
      timestamp: new Date().toISOString(),
      responseTime
    };
  }
}

/**
 * GET /health
 * Overall system health
 */
healthRouter.get('/health', async (req, res) => {
  const checks = await Promise.all([
    checkDatabase(),
    checkStorage(),
    checkWorker()
  ]);

  const [database, storage, worker] = checks;

  // Overall status is unhealthy if any component is unhealthy
  const overallStatus = checks.some(c => c.status === 'unhealthy')
    ? 'unhealthy'
    : checks.some(c => c.status === 'degraded')
    ? 'degraded'
    : 'healthy';

  const response = {
    status: overallStatus,
    timestamp: new Date().toISOString(),
    components: {
      database,
      storage,
      worker
    }
  };

  const statusCode = overallStatus === 'healthy' ? 200 : overallStatus === 'degraded' ? 200 : 503;
  res.status(statusCode).json(response);
});

/**
 * GET /health/db
 * Database health only
 */
healthRouter.get('/health/db', async (req, res) => {
  const result = await checkDatabase();
  const statusCode = result.status === 'healthy' ? 200 : 503;
  res.status(statusCode).json(result);
});

/**
 * GET /health/storage
 * Storage health only
 */
healthRouter.get('/health/storage', async (req, res) => {
  const result = await checkStorage();
  const statusCode = result.status === 'healthy' ? 200 : 503;
  res.status(statusCode).json(result);
});

/**
 * GET /health/worker
 * Worker queue health only
 */
healthRouter.get('/health/worker', async (req, res) => {
  const result = await checkWorker();
  const statusCode = result.status === 'healthy' ? 200 : result.status === 'degraded' ? 200 : 503;
  res.status(statusCode).json(result);
});

/**
 * GET /healthz
 * Simple liveness probe (legacy, kept for compatibility)
 */
healthRouter.get('/healthz', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (error) {
    logger.error({ error }, 'healthz check failed');
    res.status(500).json({ status: 'error' });
  }
});
