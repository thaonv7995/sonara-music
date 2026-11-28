import { serve } from '@hono/node-server';
import { createDatabaseClient, runPostgresMigrations } from '@music/db';
import pino from 'pino';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { AiCuratorService } from './lib/ai/curator.js';
import { AiProviderRegistry } from './lib/ai/providers.js';
import { startAiCuratorWorker } from './lib/ai/worker.js';
import { ensureBootstrapAdmin } from './lib/bootstrap.js';
import { BullMqQueueDispatcher, InMemoryQueueDispatcher } from './lib/queues.js';
import { RealtimeHub } from './lib/realtime.js';
import { MockStoragePresigner, S3StoragePresigner } from './lib/s3.js';
import { DrizzleAiRepository, InMemoryAiRepository } from './repositories/aiStore.js';
import { DrizzleMusicRepository, InMemoryMusicRepository } from './repositories/store.js';

const logger = pino({ name: 'personal-music-api-v2' });

async function main() {
  const config = loadConfig();
  const useInMemory = process.env.STANDALONE_IN_MEMORY === 'true';

  if (useInMemory) {
    const repo = new InMemoryMusicRepository();
    const aiRepo = new InMemoryAiRepository();
    const bootstrap = await ensureBootstrapAdmin(repo, config);
    if (bootstrap.created) {
      logger.info(
        {
          email: bootstrap.email,
          username: bootstrap.username,
          generatedPassword: bootstrap.generatedPassword,
        },
        'Initialized first Sonara admin account',
      );
    }
    const queues = new InMemoryQueueDispatcher();
    const storage = new MockStoragePresigner();
    const realtime = new RealtimeHub();
    const aiProviders = new AiProviderRegistry({ baseDataDir: config.aiProviderDataDir });
    const aiCurator = new AiCuratorService({
      config,
      repo,
      aiRepo,
      providers: aiProviders,
      queues,
      storage,
      realtime,
    });
    const app = createApp({
      config,
      repo,
      queues,
      storage,
      realtime,
      aiRepo,
      aiProviders,
      aiCurator,
    });
    serve({ fetch: app.fetch, port: config.port }, (info) => {
      logger.info({ port: info.port }, 'Core API v2 listening (STANDALONE_IN_MEMORY mode)');
    });
    return;
  }

  await runPostgresMigrations(config.databaseUrl).catch((err) => {
    logger.warn({ err }, 'PostgreSQL migration check skipped or already initialized');
  });

  const { db, sqlClient } = createDatabaseClient(config.databaseUrl);
  const repo = new DrizzleMusicRepository(db);
  const aiRepo = new DrizzleAiRepository(db);
  const bootstrap = await ensureBootstrapAdmin(repo, config);
  if (bootstrap.created) {
    logger.info(
      {
        email: bootstrap.email,
        username: bootstrap.username,
        ...(bootstrap.generatedPassword ? { generatedPassword: bootstrap.generatedPassword } : {}),
      },
      'Initialized first Sonara admin account',
    );
  }
  const queues = new BullMqQueueDispatcher(config.valkeyUrl);
  const storage = new S3StoragePresigner(config);
  const realtime = new RealtimeHub();
  const aiProviders = new AiProviderRegistry({ baseDataDir: config.aiProviderDataDir });
  const aiCurator = new AiCuratorService({
    config,
    repo,
    aiRepo,
    providers: aiProviders,
    queues,
    storage,
    realtime,
  });

  await storage.ensureBucketExists().catch((err) => {
    logger.warn({ err }, 'Could not ensure S3 bucket at startup (will retry on demand)');
  });

  try {
    await realtime.connectValkey(config.valkeyUrl);
    logger.info('Connected to Valkey 8 Pub/Sub');
  } catch (err) {
    logger.warn({ err }, 'Valkey Pub/Sub unavailable at startup; using local emitter fallback');
  }

  const aiWorker = startAiCuratorWorker({
    valkeyUrl: config.valkeyUrl,
    curator: aiCurator,
    repo,
    aiRepo,
  });

  await queues.syncDailyCuratorSchedule(3, 'Asia/Ho_Chi_Minh').catch((err) => {
    logger.warn({ err }, 'Could not register default Daily AI Curator schedule at startup');
  });

  const app = createApp({
    config,
    repo,
    queues,
    storage,
    realtime,
    aiRepo,
    aiProviders,
    aiCurator,
  });

  const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
    logger.info({ port: info.port }, 'Personal Music Core API v2 listening');
  });

  const shutdown = async () => {
    logger.info('Shutting down Core API v2...');
    server.close();
    await Promise.allSettled([
      aiProviders.loginManager.shutdown(),
      aiWorker.close(),
      queues.close(),
      realtime.close(),
      sqlClient.end(),
    ]);
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error({ err }, 'Fatal startup error');
  process.exit(1);
});
