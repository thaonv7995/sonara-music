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

export type AiCuratorJobPayload =
  | { kind: 'review_track'; ownerId: number; trackId: number }
  | { kind: 'daily_curator'; ownerId?: number }
  | { kind: 'collection_complete'; ownerId: number };

export interface QueueDispatcher {
  enqueueIngestFast(payload: IngestFastJobPayload): Promise<string>;
  enqueueMixRender(payload: MixRenderJobPayload): Promise<string>;
  enqueueAiCurator(payload: AiCuratorJobPayload): Promise<string>;
  syncDailyCuratorSchedule(hour: number, timezone: string): Promise<void>;
  close(): Promise<void>;
}

/**
 * Production BullMQ Dispatcher backed by Valkey 8.
 * Isolates fast <15s HLS CMAF transcodes (`ingest-fast`), heavy CPU DJ mixes (`mix-render`),
 * and background Personal AI Music Curator jobs (`ai-curator`).
 */
export class BullMqQueueDispatcher implements QueueDispatcher {
  private readonly ingestQueue: Queue<IngestFastJobPayload>;
  private readonly mixQueue: Queue<MixRenderJobPayload>;
  private readonly aiCuratorQueue: Queue<AiCuratorJobPayload>;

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

    this.aiCuratorQueue = new Queue('ai-curator', {
      connection,
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: 150,
        removeOnFail: 250,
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

  async enqueueAiCurator(payload: AiCuratorJobPayload): Promise<string> {
    const jobName =
      payload.kind === 'review_track'
        ? 'review-track'
        : payload.kind === 'daily_curator'
          ? 'daily-curator'
          : 'collection-complete';
    const job = await this.aiCuratorQueue.add(jobName, payload, { priority: 5 });
    return job.id ?? randomUUID();
  }

  async syncDailyCuratorSchedule(hour: number, timezone: string): Promise<void> {
    const safeHour = Math.min(23, Math.max(0, Math.floor(hour)));
    await this.aiCuratorQueue.upsertJobScheduler(
      'sonara-daily-curator',
      {
        pattern: `0 ${safeHour} * * *`,
        tz: timezone || 'Asia/Ho_Chi_Minh',
      },
      {
        name: 'daily-curator',
        data: { kind: 'daily_curator' },
      },
    );
  }

  async close(): Promise<void> {
    await Promise.all([
      this.ingestQueue.close(),
      this.mixQueue.close(),
      this.aiCuratorQueue.close(),
    ]);
  }
}

export class InMemoryQueueDispatcher implements QueueDispatcher {
  public readonly ingestJobs: Array<{ id: string; payload: IngestFastJobPayload }> = [];
  public readonly mixJobs: Array<{ id: string; payload: MixRenderJobPayload }> = [];
  public readonly aiCuratorJobs: Array<{ id: string; payload: AiCuratorJobPayload }> = [];
  public dailySchedule: { hour: number; timezone: string } | null = null;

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

  async enqueueAiCurator(payload: AiCuratorJobPayload): Promise<string> {
    const id = `ai_${this.aiCuratorJobs.length + 1}`;
    this.aiCuratorJobs.push({ id, payload });
    return id;
  }

  async syncDailyCuratorSchedule(hour: number, timezone: string): Promise<void> {
    this.dailySchedule = { hour, timezone };
  }

  async close(): Promise<void> {}
}
