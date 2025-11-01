import { config } from './config.js';
import { pool } from './db.js';
import { logger } from './logger.js';
import { processNextJob } from './jobs/ingestUpload.js';
import { ensureBucket } from './storage.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  try {
    await ensureBucket();
  } catch (error) {
    logger.warn({ error }, 'unable to ensure bucket, continuing');
  }

  logger.info('worker started');
  while (true) {
    let processed = false;
    try {
      processed = await processNextJob();
    } catch (error) {
      logger.error({ error }, 'error processing job');
    }
    if (!processed) {
      await sleep(config.pollIntervalMs);
    }
  }
}

async function shutdown() {
  logger.info('shutting down worker');
  await pool.end();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main().catch((error) => {
  logger.error({ error }, 'worker failed to start');
  process.exit(1);
});
