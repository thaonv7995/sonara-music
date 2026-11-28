import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';

export type RealtimeEventType =
  | 'connected'
  | 'track.queued'
  | 'track.ready'
  | 'track.enriched'
  | 'mix.progress'
  | 'mix.ready'
  | 'player.handoff'
  | 'ai.review_ready'
  | 'ai.digest_ready'
  | 'ai.discovery_ready';

export interface UserRealtimeEvent {
  userId: number;
  type: RealtimeEventType;
  timestamp: string;
  payload: Record<string, unknown>;
}

const VALKEY_CHANNEL = 'music:v2:realtime';

/**
 * Fan-out hub for Server-Sent Events (SSE) / WebSocket notifications.
 * Bridges Valkey Pub/Sub across worker & API processes while supporting zero-dependency
 * in-memory operation during unit/integration tests.
 */
export class RealtimeHub {
  private readonly emitter = new EventEmitter();
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;

  constructor() {
    this.emitter.setMaxListeners(10_000);
  }

  async connectValkey(valkeyUrl: string): Promise<void> {
    this.pubClient = new Redis(valkeyUrl, { maxRetriesPerRequest: null, lazyConnect: true });
    this.subClient = new Redis(valkeyUrl, { maxRetriesPerRequest: null, lazyConnect: true });
    await Promise.all([this.pubClient.connect(), this.subClient.connect()]);

    await this.subClient.subscribe(VALKEY_CHANNEL);
    this.subClient.on('message', (channel, raw) => {
      if (channel !== VALKEY_CHANNEL) return;
      try {
        const parsed = JSON.parse(raw) as UserRealtimeEvent;
        this.emitter.emit(`user:${parsed.userId}`, parsed);
      } catch {
        // Ignore malformed pubsub frames
      }
    });
  }

  async publish(
    userId: number,
    type: Exclude<RealtimeEventType, 'connected'>,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const event: UserRealtimeEvent = {
      userId,
      type,
      timestamp: new Date().toISOString(),
      payload,
    };

    if (this.pubClient) {
      await this.pubClient.publish(VALKEY_CHANNEL, JSON.stringify(event));
    } else {
      this.emitter.emit(`user:${userId}`, event);
    }
  }

  subscribe(userId: number, listener: (event: UserRealtimeEvent) => void): () => void {
    const key = `user:${userId}`;
    this.emitter.on(key, listener);
    return () => {
      this.emitter.off(key, listener);
    };
  }

  async close(): Promise<void> {
    this.emitter.removeAllListeners();
    await Promise.all([this.pubClient?.quit(), this.subClient?.quit()]);
  }
}
