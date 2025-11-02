import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { runMigrations } from './db/migrations.js';
import { generalLimiter, hlsLimiter } from './middleware/rateLimit.js';
import { apiRouter } from './routes/index.js';
import { ensureReferenceData } from './services/referenceService.js';
import { ensureBucket } from './utils/storage.js';
import { logger } from './utils/logger.js';

const app = express();

// Trust proxy - needed when behind reverse proxy (Nginx, etc.)
// This allows express-rate-limit to correctly identify client IPs
app.set('trust proxy', true);

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Apply rate limiting - HLS endpoints get higher limit
app.use('/api/', (req, res, next) => {
  // Use HLS limiter for HLS streaming endpoints (much higher limit)
  if (req.path.match(/^\/v1\/tracks\/\d+\/hls/)) {
    return hlsLimiter(req, res, next);
  }
  // Use general limiter for all other endpoints
  return generalLimiter(req, res, next);
});

app.get('/healthz', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch (error) {
    logger.error({ error }, 'health check failed');
    res.status(500).json({ status: 'error' });
  }
});

app.use(apiRouter);

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = err.status ?? 500;
  logger.error({ err }, 'request failed');
  res.status(status).json({ message: err.message ?? 'Internal Server Error' });
});

async function start() {
  try {
    await runMigrations();
  } catch (error) {
    logger.error({ error }, 'database migrations failed');
    process.exit(1);
  }
  try {
    await ensureBucket();
  } catch (error) {
    logger.warn({ error }, 'minio bucket ensure failed (continuing)');
  }
  try {
    await ensureReferenceData();
  } catch (error) {
    logger.warn({ error }, 'reference data ensure failed');
  }

  const server = app.listen(config.port, () => {
    logger.info({ port: config.port }, 'API listening');
  });

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  let connections: Set<any> = new Set();
  server.on('connection', (connection) => {
    connections.add(connection);
    connection.on('close', () => connections.delete(connection));
  });

  async function shutdown() {
    logger.info('SIGTERM/SIGINT received, shutting down gracefully...');
    // Close the server to stop accepting new connections
    server.close((err) => {
      if (err) {
        logger.error({ err }, 'Error during server close');
        process.exit(1);
      }
      logger.info('Server closed. Closing database connections.');
      // Close database connections
      pool.end().then(() => {
        logger.info('Database connections closed.');
        process.exit(0);
      }).catch((dbErr) => {
        logger.error({ dbErr }, 'Error closing database connections');
        process.exit(1);
      });
    });

    // Force close connections that are still open after a timeout
    setTimeout(() => {
      logger.warn('Forcing shutdown of remaining connections.');
      connections.forEach((connection) => connection.destroy());
      process.exit(1);
    }, 10000).unref(); // 10 seconds timeout
  }
}

start().catch((error) => {
  logger.error({ error }, 'API startup failed');
  process.exit(1);
});
