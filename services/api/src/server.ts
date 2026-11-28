import { serve } from '@hono/node-server';
import { createDatabaseClient } from '@music/db';
import pino from 'pino';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { BullMqQueueDispatcher } from './lib/queues.js';
import { RealtimeHub } from './lib/realtime.js';
import { S3StoragePresigner } from './lib/s3.js';
import { DrizzleMusicRepository } from './repositories/store.js';

const logger = pino({ name: 'personal-music-api-v2' });

async function main() {
  const config = loadConfig();
  const { db, sqlClient } = createDatabaseClient(config.databaseUrl);
  const repo = new DrizzleMusicRepository(db);
  const queues = new BullMqQueueDispatcher(config.valkeyUrl);
  const storage = new S3StoragePresigner(config);
  const realtime = new RealtimeHub();

  try {
    await realtime.connectValkey(config.valkeyUrl);
    logger.info('Connected to Valkey 8 Pub/Sub');
  } catch (err) {
    logger.warn({ err }, 'Valkey Pub/Sub unavailable at startup; using local emitter fallback');
  }

  const app = createApp({ config, repo, queues, storage, realtime });

  const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
    logger.info({ port: info.port }, 'Personal Music Core API v2 listening');
  });

  const shutdown = async () => {
    logger.info('Shutting down Core API v2...');
    server.close();
    await Promise.allSettled([queues.close(), realtime.close(), sqlClient.end()]);
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error({ err }, 'Fatal startup error');
  process.exit(1);
});
