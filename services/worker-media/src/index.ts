import { S3Client } from '@aws-sdk/client-s3';
import { createDatabaseClient } from '@music/db';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import pino from 'pino';
import {
  type AiCuratorReviewJobData,
  type AudioAiJobData,
  type IngestFastJobData,
  MediaIngestProcessor,
} from './processor.js';

const logger = pino({ name: 'worker-media-main' });

async function main() {
  const valkeyUrl = process.env.VALKEY_URL ?? 'redis://localhost:6379';
  const parsedValkey = new URL(valkeyUrl);
  const connection = {
    host: parsedValkey.hostname,
    port: Number(parsedValkey.port || 6379),
    password: parsedValkey.password || undefined,
    maxRetriesPerRequest: null,
  };

  const { db, sqlClient } = createDatabaseClient(process.env.DATABASE_URL);
  const pubClient = new Redis(valkeyUrl, { maxRetriesPerRequest: null });
  const s3 = new S3Client({
    region: process.env.S3_REGION ?? 'auto',
    endpoint: process.env.S3_ENDPOINT ?? 'http://localhost:9000',
    forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? 'true') === 'true',
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY ?? 'minio',
      secretAccessKey: process.env.S3_SECRET_KEY ?? 'minio12345',
    },
  });

  const audioAiQueue = new Queue<AudioAiJobData>('audio-ai', { connection });
  const aiCuratorQueue = new Queue<AiCuratorReviewJobData>('ai-curator', { connection });
  const processor = new MediaIngestProcessor({
    db,
    s3,
    bucket: process.env.S3_BUCKET ?? 'music-media-v2',
    pubClient,
    audioAiQueue,
    aiCuratorQueue,
  });

  const worker = new Worker<IngestFastJobData>(
    'ingest-fast',
    async (job) => {
      await processor.process(job.data);
    },
    {
      connection,
      concurrency: Number(process.env.MEDIA_WORKER_CONCURRENCY ?? 2),
    },
  );

  worker.on('failed', (job, err) => {
    logger.error({ jobId: job?.id, err }, 'ingest-fast job failed');
  });

  logger.info('Apple CMAF Media Worker v2 started (listening on queue: ingest-fast)');

  const shutdown = async () => {
    logger.info('Shutting down Media Worker v2...');
    await worker.close();
    await Promise.allSettled([
      audioAiQueue.close(),
      aiCuratorQueue.close(),
      pubClient.quit(),
      sqlClient.end(),
    ]);
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error({ err }, 'Media Worker fatal startup error');
  process.exit(1);
});
