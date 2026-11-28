import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';

export interface IngestFastJobPayload {
  trackId: number;
  ownerId: number;
  mode: 's3_upload' | 'external_link';
  objectKey?: string;
  sourceUrl?: string;
  provider?: string;
  targetPlaylistId?: number;
}

export interface MixRenderJobPayload {
  mixId: number;
  ownerId: number;
  trackIds: number[];
  useStemSeparation: boolean;
  energyFlow: 'consistent' | 'progressive' | 'peak_time';
}

export interface QueueDispatcher {
  enqueueIngestFast(payload: IngestFastJobPayload): Promise<string>;
  enqueueMixRender(payload: MixRenderJobPayload): Promise<string>;
  close(): Promise<void>;
}

/**
 * Production BullMQ Dispatcher backed by Valkey 8.
 * Isolates fast <15s HLS CMAF transcodes (`ingest-fast`) from heavy CPU DJ mixes (`mix-render`).
 */
export class BullMqQueueDispatcher implements QueueDispatcher {
  private readonly ingestQueue: Queue<IngestFastJobPayload>;
  private readonly mixQueue: Queue<MixRenderJobPayload>;

  constructor(valkeyUrl: string) {
    const parsed = new URL(valkeyUrl);
    const connection = {
      host: parsed.hostname,
      port: Number(parsed.port || 6379),
      password: parsed.password || undefined,
      maxRetriesPerRequest: null,
    };

    this.ingestQueue = new Queue('ingest-fast', {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 3_000 },
        removeOnComplete: 200,
        removeOnFail: 500,
      },
    });

    this.mixQueue = new Queue('mix-render', {
      connection,
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });
  }

  async enqueueIngestFast(payload: IngestFastJobPayload): Promise<string> {
    const job = await this.ingestQueue.add('transcode-cmaf', payload, { priority: 1 });
    return job.id ?? randomUUID();
  }

  async enqueueMixRender(payload: MixRenderJobPayload): Promise<string> {
    const job = await this.mixQueue.add('render-dj-mix', payload, { priority: 10 });
    return job.id ?? randomUUID();
  }

  async close(): Promise<void> {
    await Promise.all([this.ingestQueue.close(), this.mixQueue.close()]);
  }
}

export class InMemoryQueueDispatcher implements QueueDispatcher {
  public readonly ingestJobs: Array<{ id: string; payload: IngestFastJobPayload }> = [];
  public readonly mixJobs: Array<{ id: string; payload: MixRenderJobPayload }> = [];

  async enqueueIngestFast(payload: IngestFastJobPayload): Promise<string> {
    const id = `ingest_${this.ingestJobs.length + 1}`;
    this.ingestJobs.push({ id, payload });
    return id;
  }

  async enqueueMixRender(payload: MixRenderJobPayload): Promise<string> {
    const id = `mix_${this.mixJobs.length + 1}`;
    this.mixJobs.push({ id, payload });
    return id;
  }

  async close(): Promise<void> {}
}
