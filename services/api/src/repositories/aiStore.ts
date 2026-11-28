import {
  type AiActionStatus,
  type AiActionType,
  type AiDigestStatsJson,
  type AiDiscoveryCandidateJson,
  type AiDiscoverySeedType,
  type AiDiscoveryStatus,
  type AiHomepageShelfStoredJson,
  type AiProviderId,
  type AiTasteProfileJson,
  type AiTimeSlot,
  type Database,
  aiActions,
  aiDailyDigests,
  aiDiscoveryItems,
  aiSettings,
  aiTrackReviews,
} from '@music/db';
import { and, desc, eq } from 'drizzle-orm';

export interface AiSettingsRecord {
  ownerId: number;
  defaultProvider: AiProviderId;
  defaultModel: string;
  fallbackProviders: AiProviderId[];
  apiConfigsEncrypted: string | null;
  autoReviewOnIngest: boolean;
  autoCleanTitle: boolean;
  autoAssignPlaylists: boolean;
  dailyCronHour: number;
  timezone: string;
  tasteProfile: AiTasteProfileJson;
  updatedAt: Date;
}

export interface AiTrackReviewRecord {
  trackId: number;
  ownerId: number;
  providerUsed: string;
  modelUsed: string;
  tasteMatchScore: number;
  qualityScore: number;
  priorityScore: number;
  timeSlots: AiTimeSlot[];
  homepagePin: boolean;
  cooldownUntil: Date | null;
  moods: string[];
  contexts: string[];
  genres: string[];
  suggestedTitle: string | null;
  suggestedArtist: string | null;
  summary: string;
  possibleDuplicateTrackId: number | null;
  rawJson: Record<string, unknown>;
  reviewedAt: Date;
  updatedAt: Date;
}

export interface AiDailyDigestRecord {
  id: number;
  ownerId: number;
  digestDate: string;
  providerUsed: string;
  headline: string;
  summary: string;
  statsJson: AiDigestStatsJson;
  generatedPlaylistIds: number[];
  homepageShelvesJson: AiHomepageShelfStoredJson[];
  createdAt: Date;
}

export interface AiActionRecord {
  id: number;
  ownerId: number;
  trackId: number | null;
  actionType: AiActionType;
  payloadJson: Record<string, unknown>;
  reason: string;
  status: AiActionStatus;
  createdAt: Date;
  resolvedAt: Date | null;
}

export interface AiDiscoveryItemRecord {
  id: number;
  ownerId: number;
  seedType: AiDiscoverySeedType;
  seedValue: string;
  title: string;
  artistName: string;
  albumName: string | null;
  releaseYear: number | null;
  tasteMatchScore: number;
  reason: string;
  candidatesJson: AiDiscoveryCandidateJson[];
  selectedCandidateIdx: number;
  status: AiDiscoveryStatus;
  ingestedTrackId: number | null;
  createdAt: Date;
  resolvedAt: Date | null;
}

export interface AiRepository {
  getOrCreateSettings(ownerId: number): Promise<AiSettingsRecord>;
  updateSettings(
    ownerId: number,
    patch: Partial<Omit<AiSettingsRecord, 'ownerId' | 'updatedAt'>>,
  ): Promise<AiSettingsRecord>;

  getTrackReview(trackId: number): Promise<AiTrackReviewRecord | null>;
  listTrackReviews(ownerId: number, limit?: number): Promise<AiTrackReviewRecord[]>;
  upsertTrackReview(
    input: Omit<AiTrackReviewRecord, 'reviewedAt' | 'updatedAt'> & { reviewedAt?: Date },
  ): Promise<AiTrackReviewRecord>;
  updateTrackReviewFeedback(
    ownerId: number,
    trackId: number,
    patch: { homepagePin?: boolean; cooldownUntil?: Date | null; priorityScore?: number },
  ): Promise<AiTrackReviewRecord | null>;

  createDailyDigest(
    input: Omit<AiDailyDigestRecord, 'id' | 'createdAt'>,
  ): Promise<AiDailyDigestRecord>;
  getLatestDailyDigest(ownerId: number): Promise<AiDailyDigestRecord | null>;

  createAction(
    input: Omit<AiActionRecord, 'id' | 'status' | 'createdAt' | 'resolvedAt'>,
  ): Promise<AiActionRecord>;
  listActions(ownerId: number, status?: AiActionStatus): Promise<AiActionRecord[]>;
  getAction(ownerId: number, actionId: number): Promise<AiActionRecord | null>;
  resolveAction(
    ownerId: number,
    actionId: number,
    status: 'applied' | 'dismissed',
  ): Promise<AiActionRecord | null>;

  createDiscoveryItem(
    input: Omit<
      AiDiscoveryItemRecord,
      'id' | 'status' | 'ingestedTrackId' | 'createdAt' | 'resolvedAt'
    >,
  ): Promise<AiDiscoveryItemRecord>;
  clearPendingDiscoveryItems(ownerId: number): Promise<void>;
  listDiscoveryItems(ownerId: number, status?: AiDiscoveryStatus): Promise<AiDiscoveryItemRecord[]>;
  getDiscoveryItem(ownerId: number, itemId: number): Promise<AiDiscoveryItemRecord | null>;
  updateDiscoveryItem(
    ownerId: number,
    itemId: number,
    patch: Partial<
      Pick<
        AiDiscoveryItemRecord,
        'selectedCandidateIdx' | 'status' | 'ingestedTrackId' | 'resolvedAt'
      >
    >,
  ): Promise<AiDiscoveryItemRecord | null>;
}

function defaultSettings(ownerId: number): AiSettingsRecord {
  return {
    ownerId,
    defaultProvider: 'cli-agy',
    defaultModel: '',
    fallbackProviders: ['api-google', 'api-compatible'],
    apiConfigsEncrypted: null,
    autoReviewOnIngest: true,
    autoCleanTitle: false,
    autoAssignPlaylists: true,
    dailyCronHour: 3,
    timezone: 'Asia/Ho_Chi_Minh',
    tasteProfile: {},
    updatedAt: new Date(),
  };
}

export class DrizzleAiRepository implements AiRepository {
  constructor(private readonly db: Database) {}

  async getOrCreateSettings(ownerId: number): Promise<AiSettingsRecord> {
    const [existing] = await this.db
      .select()
      .from(aiSettings)
      .where(eq(aiSettings.ownerId, ownerId))
      .limit(1);
    if (existing) return existing;

    const defaults = defaultSettings(ownerId);
    const [inserted] = await this.db
      .insert(aiSettings)
      .values({
        ownerId,
        defaultProvider: defaults.defaultProvider,
        defaultModel: defaults.defaultModel,
        fallbackProviders: defaults.fallbackProviders,
        autoReviewOnIngest: defaults.autoReviewOnIngest,
        autoCleanTitle: defaults.autoCleanTitle,
        autoAssignPlaylists: defaults.autoAssignPlaylists,
        dailyCronHour: defaults.dailyCronHour,
        timezone: defaults.timezone,
        tasteProfile: defaults.tasteProfile,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted) return inserted;
    const [reloaded] = await this.db
      .select()
      .from(aiSettings)
      .where(eq(aiSettings.ownerId, ownerId))
      .limit(1);
    return reloaded ?? defaults;
  }

  async updateSettings(
    ownerId: number,
    patch: Partial<Omit<AiSettingsRecord, 'ownerId' | 'updatedAt'>>,
  ): Promise<AiSettingsRecord> {
    await this.getOrCreateSettings(ownerId);
    const [updated] = await this.db
      .update(aiSettings)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(eq(aiSettings.ownerId, ownerId))
      .returning();
    return updated!;
  }

  async getTrackReview(trackId: number): Promise<AiTrackReviewRecord | null> {
    const [row] = await this.db
      .select()
      .from(aiTrackReviews)
      .where(eq(aiTrackReviews.trackId, trackId))
      .limit(1);
    return row ?? null;
  }

  async listTrackReviews(ownerId: number, limit = 200): Promise<AiTrackReviewRecord[]> {
    return this.db
      .select()
      .from(aiTrackReviews)
      .where(eq(aiTrackReviews.ownerId, ownerId))
      .orderBy(desc(aiTrackReviews.priorityScore), desc(aiTrackReviews.reviewedAt))
      .limit(limit);
  }

  async upsertTrackReview(
    input: Omit<AiTrackReviewRecord, 'reviewedAt' | 'updatedAt'> & { reviewedAt?: Date },
  ): Promise<AiTrackReviewRecord> {
    const now = new Date();
    const [row] = await this.db
      .insert(aiTrackReviews)
      .values({
        ...input,
        reviewedAt: input.reviewedAt ?? now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: aiTrackReviews.trackId,
        set: {
          ownerId: input.ownerId,
          providerUsed: input.providerUsed,
          modelUsed: input.modelUsed,
          tasteMatchScore: input.tasteMatchScore,
          qualityScore: input.qualityScore,
          priorityScore: input.priorityScore,
          timeSlots: input.timeSlots,
          homepagePin: input.homepagePin,
          cooldownUntil: input.cooldownUntil,
          moods: input.moods,
          contexts: input.contexts,
          genres: input.genres,
          suggestedTitle: input.suggestedTitle,
          suggestedArtist: input.suggestedArtist,
          summary: input.summary,
          possibleDuplicateTrackId: input.possibleDuplicateTrackId,
          rawJson: input.rawJson,
          reviewedAt: input.reviewedAt ?? now,
          updatedAt: now,
        },
      })
      .returning();
    return row!;
  }

  async updateTrackReviewFeedback(
    ownerId: number,
    trackId: number,
    patch: { homepagePin?: boolean; cooldownUntil?: Date | null; priorityScore?: number },
  ): Promise<AiTrackReviewRecord | null> {
    const [row] = await this.db
      .update(aiTrackReviews)
      .set({
        ...(patch.homepagePin !== undefined ? { homepagePin: patch.homepagePin } : {}),
        ...(patch.cooldownUntil !== undefined ? { cooldownUntil: patch.cooldownUntil } : {}),
        ...(patch.priorityScore !== undefined ? { priorityScore: patch.priorityScore } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(aiTrackReviews.trackId, trackId), eq(aiTrackReviews.ownerId, ownerId)))
      .returning();
    return row ?? null;
  }

  async createDailyDigest(
    input: Omit<AiDailyDigestRecord, 'id' | 'createdAt'>,
  ): Promise<AiDailyDigestRecord> {
    const [row] = await this.db.insert(aiDailyDigests).values(input).returning();
    return row!;
  }

  async getLatestDailyDigest(ownerId: number): Promise<AiDailyDigestRecord | null> {
    const [row] = await this.db
      .select()
      .from(aiDailyDigests)
      .where(eq(aiDailyDigests.ownerId, ownerId))
      .orderBy(desc(aiDailyDigests.createdAt))
      .limit(1);
    return row ?? null;
  }

  async createAction(
    input: Omit<AiActionRecord, 'id' | 'status' | 'createdAt' | 'resolvedAt'>,
  ): Promise<AiActionRecord> {
    const [row] = await this.db
      .insert(aiActions)
      .values({ ...input, status: 'pending' })
      .returning();
    return row!;
  }

  async listActions(ownerId: number, status?: AiActionStatus): Promise<AiActionRecord[]> {
    const cond = status
      ? and(eq(aiActions.ownerId, ownerId), eq(aiActions.status, status))
      : eq(aiActions.ownerId, ownerId);
    return this.db
      .select()
      .from(aiActions)
      .where(cond)
      .orderBy(desc(aiActions.createdAt))
      .limit(100);
  }

  async getAction(ownerId: number, actionId: number): Promise<AiActionRecord | null> {
    const [row] = await this.db
      .select()
      .from(aiActions)
      .where(and(eq(aiActions.id, actionId), eq(aiActions.ownerId, ownerId)))
      .limit(1);
    return row ?? null;
  }

  async resolveAction(
    ownerId: number,
    actionId: number,
    status: 'applied' | 'dismissed',
  ): Promise<AiActionRecord | null> {
    const [row] = await this.db
      .update(aiActions)
      .set({ status, resolvedAt: new Date() })
      .where(and(eq(aiActions.id, actionId), eq(aiActions.ownerId, ownerId)))
      .returning();
    return row ?? null;
  }

  async createDiscoveryItem(
    input: Omit<
      AiDiscoveryItemRecord,
      'id' | 'status' | 'ingestedTrackId' | 'createdAt' | 'resolvedAt'
    >,
  ): Promise<AiDiscoveryItemRecord> {
    const [row] = await this.db
      .insert(aiDiscoveryItems)
      .values({ ...input, status: 'pending' })
      .returning();
    return row!;
  }

  async clearPendingDiscoveryItems(ownerId: number): Promise<void> {
    await this.db
      .delete(aiDiscoveryItems)
      .where(and(eq(aiDiscoveryItems.ownerId, ownerId), eq(aiDiscoveryItems.status, 'pending')));
  }

  async listDiscoveryItems(
    ownerId: number,
    status?: AiDiscoveryStatus,
  ): Promise<AiDiscoveryItemRecord[]> {
    const cond = status
      ? and(eq(aiDiscoveryItems.ownerId, ownerId), eq(aiDiscoveryItems.status, status))
      : eq(aiDiscoveryItems.ownerId, ownerId);
    return this.db
      .select()
      .from(aiDiscoveryItems)
      .where(cond)
      .orderBy(desc(aiDiscoveryItems.createdAt))
      .limit(100);
  }

  async getDiscoveryItem(ownerId: number, itemId: number): Promise<AiDiscoveryItemRecord | null> {
    const [row] = await this.db
      .select()
      .from(aiDiscoveryItems)
      .where(and(eq(aiDiscoveryItems.id, itemId), eq(aiDiscoveryItems.ownerId, ownerId)))
      .limit(1);
    return row ?? null;
  }

  async updateDiscoveryItem(
    ownerId: number,
    itemId: number,
    patch: Partial<
      Pick<
        AiDiscoveryItemRecord,
        'selectedCandidateIdx' | 'status' | 'ingestedTrackId' | 'resolvedAt'
      >
    >,
  ): Promise<AiDiscoveryItemRecord | null> {
    const [row] = await this.db
      .update(aiDiscoveryItems)
      .set(patch)
      .where(and(eq(aiDiscoveryItems.id, itemId), eq(aiDiscoveryItems.ownerId, ownerId)))
      .returning();
    return row ?? null;
  }
}

export class InMemoryAiRepository implements AiRepository {
  private digestSeq = 1;
  private actionSeq = 1;
  private discoverySeq = 1;

  private readonly settingsMap = new Map<number, AiSettingsRecord>();
  private readonly reviewsMap = new Map<number, AiTrackReviewRecord>();
  private readonly digestsList: AiDailyDigestRecord[] = [];
  private readonly actionsList: AiActionRecord[] = [];
  private readonly discoveryList: AiDiscoveryItemRecord[] = [];

  async getOrCreateSettings(ownerId: number): Promise<AiSettingsRecord> {
    let existing = this.settingsMap.get(ownerId);
    if (!existing) {
      existing = defaultSettings(ownerId);
      this.settingsMap.set(ownerId, existing);
    }
    return {
      ...existing,
      fallbackProviders: [...existing.fallbackProviders],
      tasteProfile: { ...existing.tasteProfile },
    };
  }

  async updateSettings(
    ownerId: number,
    patch: Partial<Omit<AiSettingsRecord, 'ownerId' | 'updatedAt'>>,
  ): Promise<AiSettingsRecord> {
    const existing = await this.getOrCreateSettings(ownerId);
    const updated: AiSettingsRecord = {
      ...existing,
      ...patch,
      ownerId,
      updatedAt: new Date(),
    };
    this.settingsMap.set(ownerId, updated);
    return updated;
  }

  async getTrackReview(trackId: number): Promise<AiTrackReviewRecord | null> {
    return this.reviewsMap.get(trackId) ?? null;
  }

  async listTrackReviews(ownerId: number, limit = 200): Promise<AiTrackReviewRecord[]> {
    return [...this.reviewsMap.values()]
      .filter((r) => r.ownerId === ownerId)
      .sort(
        (a, b) =>
          b.priorityScore - a.priorityScore || b.reviewedAt.getTime() - a.reviewedAt.getTime(),
      )
      .slice(0, limit);
  }

  async upsertTrackReview(
    input: Omit<AiTrackReviewRecord, 'reviewedAt' | 'updatedAt'> & { reviewedAt?: Date },
  ): Promise<AiTrackReviewRecord> {
    const now = new Date();
    const record: AiTrackReviewRecord = {
      ...input,
      reviewedAt: input.reviewedAt ?? now,
      updatedAt: now,
    };
    this.reviewsMap.set(input.trackId, record);
    return record;
  }

  async updateTrackReviewFeedback(
    ownerId: number,
    trackId: number,
    patch: { homepagePin?: boolean; cooldownUntil?: Date | null; priorityScore?: number },
  ): Promise<AiTrackReviewRecord | null> {
    const existing = this.reviewsMap.get(trackId);
    if (!existing || existing.ownerId !== ownerId) return null;
    const updated: AiTrackReviewRecord = {
      ...existing,
      homepagePin: patch.homepagePin !== undefined ? patch.homepagePin : existing.homepagePin,
      cooldownUntil:
        patch.cooldownUntil !== undefined ? patch.cooldownUntil : existing.cooldownUntil,
      priorityScore:
        patch.priorityScore !== undefined ? patch.priorityScore : existing.priorityScore,
      updatedAt: new Date(),
    };
    this.reviewsMap.set(trackId, updated);
    return updated;
  }

  async createDailyDigest(
    input: Omit<AiDailyDigestRecord, 'id' | 'createdAt'>,
  ): Promise<AiDailyDigestRecord> {
    const record: AiDailyDigestRecord = {
      ...input,
      id: this.digestSeq++,
      createdAt: new Date(),
    };
    this.digestsList.unshift(record);
    return record;
  }

  async getLatestDailyDigest(ownerId: number): Promise<AiDailyDigestRecord | null> {
    return this.digestsList.find((d) => d.ownerId === ownerId) ?? null;
  }

  async createAction(
    input: Omit<AiActionRecord, 'id' | 'status' | 'createdAt' | 'resolvedAt'>,
  ): Promise<AiActionRecord> {
    const record: AiActionRecord = {
      ...input,
      id: this.actionSeq++,
      status: 'pending',
      createdAt: new Date(),
      resolvedAt: null,
    };
    this.actionsList.unshift(record);
    return record;
  }

  async listActions(ownerId: number, status?: AiActionStatus): Promise<AiActionRecord[]> {
    return this.actionsList
      .filter((a) => a.ownerId === ownerId && (!status || a.status === status))
      .slice(0, 100);
  }

  async getAction(ownerId: number, actionId: number): Promise<AiActionRecord | null> {
    return this.actionsList.find((a) => a.id === actionId && a.ownerId === ownerId) ?? null;
  }

  async resolveAction(
    ownerId: number,
    actionId: number,
    status: 'applied' | 'dismissed',
  ): Promise<AiActionRecord | null> {
    const item = this.actionsList.find((a) => a.id === actionId && a.ownerId === ownerId);
    if (!item) return null;
    item.status = status;
    item.resolvedAt = new Date();
    return item;
  }

  async createDiscoveryItem(
    input: Omit<
      AiDiscoveryItemRecord,
      'id' | 'status' | 'ingestedTrackId' | 'createdAt' | 'resolvedAt'
    >,
  ): Promise<AiDiscoveryItemRecord> {
    const record: AiDiscoveryItemRecord = {
      ...input,
      id: this.discoverySeq++,
      status: 'pending',
      ingestedTrackId: null,
      createdAt: new Date(),
      resolvedAt: null,
    };
    this.discoveryList.unshift(record);
    return record;
  }

  async clearPendingDiscoveryItems(ownerId: number): Promise<void> {
    for (let i = this.discoveryList.length - 1; i >= 0; i -= 1) {
      const item = this.discoveryList[i];
      if (item && item.ownerId === ownerId && item.status === 'pending') {
        this.discoveryList.splice(i, 1);
      }
    }
  }

  async listDiscoveryItems(
    ownerId: number,
    status?: AiDiscoveryStatus,
  ): Promise<AiDiscoveryItemRecord[]> {
    return this.discoveryList
      .filter((d) => d.ownerId === ownerId && (!status || d.status === status))
      .slice(0, 100);
  }

  async getDiscoveryItem(ownerId: number, itemId: number): Promise<AiDiscoveryItemRecord | null> {
    return this.discoveryList.find((d) => d.id === itemId && d.ownerId === ownerId) ?? null;
  }

  async updateDiscoveryItem(
    ownerId: number,
    itemId: number,
    patch: Partial<
      Pick<
        AiDiscoveryItemRecord,
        'selectedCandidateIdx' | 'status' | 'ingestedTrackId' | 'resolvedAt'
      >
    >,
  ): Promise<AiDiscoveryItemRecord | null> {
    const item = this.discoveryList.find((d) => d.id === itemId && d.ownerId === ownerId);
    if (!item) return null;
    Object.assign(item, patch);
    return item;
  }
}
