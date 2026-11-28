import { Worker } from 'bullmq';
import pino from 'pino';
import type { AiRepository } from '../../repositories/aiStore.js';
import type { MusicRepository } from '../../repositories/store.js';
import type { AiCuratorJobPayload } from '../queues.js';
import type { AiCuratorService } from './curator.js';

const logger = pino({ name: 'sonara-ai-curator-worker' });

export function startAiCuratorWorker(params: {
  valkeyUrl: string;
  curator: AiCuratorService;
  repo: MusicRepository;
  aiRepo: AiRepository;
}): Worker<AiCuratorJobPayload> {
  const parsed = new URL(params.valkeyUrl);
  const connection = {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    password: parsed.password || undefined,
    maxRetriesPerRequest: null,
  };

  const worker = new Worker<AiCuratorJobPayload>(
    'ai-curator',
    async (job) => {
      const payload = job.data;
      if (payload.kind === 'review_track') {
        const settings = await params.aiRepo.getOrCreateSettings(payload.ownerId);
        if (!settings.autoReviewOnIngest) {
          logger.info(
            { trackId: payload.trackId, ownerId: payload.ownerId },
            'Skipped auto-review (disabled in AI settings)',
          );
          return;
        }
        await params.curator.reviewTrack(payload.ownerId, payload.trackId);
        logger.info({ trackId: payload.trackId }, 'Completed background AI track review');
        return;
      }

      if (payload.kind === 'daily_curator') {
        const owners = payload.ownerId ? [payload.ownerId] : await params.repo.listAllOwnerIds();
        for (const ownerId of owners) {
          await params.curator.runDailyCurator(ownerId);
        }
        logger.info({ ownerCount: owners.length }, 'Completed scheduled Daily AI Curator run');
        return;
      }

      if (payload.kind === 'collection_complete') {
        await params.curator.runCollectionCompletion(payload.ownerId);
        logger.info({ ownerId: payload.ownerId }, 'Completed background Collection Completion');
      }
    },
    {
      connection,
      concurrency: 2,
    },
  );

  worker.on('failed', (job, err) => {
    logger.warn({ jobId: job?.id, err }, 'ai-curator background job failed');
  });

  return worker;
}
