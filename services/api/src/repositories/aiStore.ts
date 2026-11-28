import { normalizeSearchText } from '@music/audio-core';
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
  musicCatalogSeeds,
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

export interface MusicCatalogSeedRecord {
  id: number;
  kind: AiDiscoverySeedType;
  name: string;
  searchNormalized: string;
  subtitle: string | null;
  aliases: string[];
  popularity: number;
  isCustom: boolean;
  createdAt: Date;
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

  searchCatalogSeeds(params?: {
    query?: string;
    kind?: AiDiscoverySeedType;
    limit?: number;
  }): Promise<MusicCatalogSeedRecord[]>;
  upsertCatalogSeed(input: {
    kind: AiDiscoverySeedType;
    name: string;
    subtitle?: string | null;
    aliases?: string[];
    popularity?: number;
    isCustom?: boolean;
  }): Promise<MusicCatalogSeedRecord>;
}

function filterAndRankSeeds(
  rows: MusicCatalogSeedRecord[],
  query?: string,
  limit = 30,
): MusicCatalogSeedRecord[] {
  const normQ = query ? normalizeSearchText(query) : '';
  if (!normQ) {
    return [...rows].sort((a, b) => b.popularity - a.popularity).slice(0, limit);
  }
  const scored: Array<{ row: MusicCatalogSeedRecord; score: number }> = [];
  for (const row of rows) {
    const normSub = row.subtitle ? normalizeSearchText(row.subtitle) : '';
    const normAliases = row.aliases.map((a) => normalizeSearchText(a));
    let score = 0;
    if (row.searchNormalized === normQ || normAliases.includes(normQ)) score = 1000;
    else if (
      row.searchNormalized.startsWith(normQ) ||
      normAliases.some((a) => a.startsWith(normQ))
    ) {
      score = 700;
    } else if (row.searchNormalized.includes(normQ) || normAliases.some((a) => a.includes(normQ))) {
      score = 400;
    } else if (normSub.includes(normQ)) {
      score = 200;
    }
    if (score > 0) {
      scored.push({ row, score: score + row.popularity });
    }
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.row);
}

const DEFAULT_IN_MEMORY_SEEDS: Array<{
  kind: AiDiscoverySeedType;
  name: string;
  subtitle: string;
  aliases: string[];
  popularity: number;
}> = [
  {
    kind: 'artist',
    name: 'Vũ.',
    subtitle: 'Indie · Ballad Việt',
    aliases: ['thai vu', 'vu'],
    popularity: 100,
  },
  {
    kind: 'artist',
    name: 'Hà Anh Tuấn',
    subtitle: 'Acoustic · Pop Ballad',
    aliases: ['hat'],
    popularity: 99,
  },
  {
    kind: 'artist',
    name: 'Sơn Tùng M-TP',
    subtitle: 'V-Pop · R&B',
    aliases: ['son tung', 'mtp'],
    popularity: 98,
  },
  {
    kind: 'artist',
    name: 'Đen Vâu',
    subtitle: 'Rap · Hip-Hop Việt',
    aliases: ['den'],
    popularity: 97,
  },
  {
    kind: 'artist',
    name: 'Ngọt',
    subtitle: 'Indie Rock · Pop',
    aliases: ['ngot band'],
    popularity: 94,
  },
  {
    kind: 'artist',
    name: 'Lana Del Rey',
    subtitle: 'Dream Pop · Indie',
    aliases: ['lana'],
    popularity: 95,
  },
  {
    kind: 'composer',
    name: 'Trịnh Công Sơn',
    subtitle: 'Nhạc sĩ · Nhạc Trịnh',
    aliases: ['tcs', 'nhac trinh'],
    popularity: 99,
  },
  {
    kind: 'composer',
    name: 'Joe Hisaishi',
    subtitle: 'Nhà soạn nhạc · Studio Ghibli Piano',
    aliases: ['ghibli'],
    popularity: 96,
  },
  {
    kind: 'mood',
    name: 'Indie Acoustic Đêm mưa',
    subtitle: 'Chủ đề · Chill & Sâu lắng',
    aliases: ['dem mua', 'acoustic'],
    popularity: 90,
  },
  {
    kind: 'mood',
    name: 'Deep Focus Lo-fi',
    subtitle: 'Chủ đề · Làm việc tập trung',
    aliases: ['lofi', 'study'],
    popularity: 89,
  },
];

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

  async searchCatalogSeeds(params?: {
    query?: string;
    kind?: AiDiscoverySeedType;
    limit?: number;
  }): Promise<MusicCatalogSeedRecord[]> {
    const rows = params?.kind
      ? await this.db
          .select()
          .from(musicCatalogSeeds)
          .where(eq(musicCatalogSeeds.kind, params.kind))
          .orderBy(desc(musicCatalogSeeds.popularity))
          .limit(300)
      : await this.db
          .select()
          .from(musicCatalogSeeds)
          .orderBy(desc(musicCatalogSeeds.popularity))
          .limit(300);

    return filterAndRankSeeds(rows, params?.query, params?.limit ?? 30);
  }

  async upsertCatalogSeed(input: {
    kind: AiDiscoverySeedType;
    name: string;
    subtitle?: string | null;
    aliases?: string[];
    popularity?: number;
    isCustom?: boolean;
  }): Promise<MusicCatalogSeedRecord> {
    const cleanName = input.name.trim().slice(0, 250);
    const searchNormalized = normalizeSearchText(cleanName);
    const [existing] = await this.db
      .select()
      .from(musicCatalogSeeds)
      .where(
        and(
          eq(musicCatalogSeeds.kind, input.kind),
          eq(musicCatalogSeeds.searchNormalized, searchNormalized),
        ),
      )
      .limit(1);
    if (existing) return existing;

    const [inserted] = await this.db
      .insert(musicCatalogSeeds)
      .values({
        kind: input.kind,
        name: cleanName,
        searchNormalized,
        subtitle: input.subtitle?.trim() || null,
        aliases: input.aliases ?? [],
        popularity: input.popularity ?? 60,
        isCustom: input.isCustom ?? true,
      })
      .onConflictDoNothing()
      .returning();

    if (inserted) return inserted;
    const [reloaded] = await this.db
      .select()
      .from(musicCatalogSeeds)
      .where(
        and(
          eq(musicCatalogSeeds.kind, input.kind),
          eq(musicCatalogSeeds.searchNormalized, searchNormalized),
        ),
      )
      .limit(1);
    return reloaded!;
  }
}

export class InMemoryAiRepository implements AiRepository {
  private digestSeq = 1;
  private actionSeq = 1;
  private discoverySeq = 1;
  private catalogSeedSeq = 1;

  private readonly settingsMap = new Map<number, AiSettingsRecord>();
  private readonly reviewsMap = new Map<number, AiTrackReviewRecord>();
  private readonly digestsList: AiDailyDigestRecord[] = [];
  private readonly actionsList: AiActionRecord[] = [];
  private readonly discoveryList: AiDiscoveryItemRecord[] = [];
  private readonly catalogSeedsList: MusicCatalogSeedRecord[] = DEFAULT_IN_MEMORY_SEEDS.map(
    (s) => ({
      id: this.catalogSeedSeq++,
      kind: s.kind,
      name: s.name,
      searchNormalized: normalizeSearchText(s.name),
      subtitle: s.subtitle,
      aliases: s.aliases,
      popularity: s.popularity,
      isCustom: false,
      createdAt: new Date(),
    }),
  );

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

  async searchCatalogSeeds(params?: {
    query?: string;
    kind?: AiDiscoverySeedType;
    limit?: number;
  }): Promise<MusicCatalogSeedRecord[]> {
    const filtered = params?.kind
      ? this.catalogSeedsList.filter((s) => s.kind === params.kind)
      : this.catalogSeedsList;
    return filterAndRankSeeds(filtered, params?.query, params?.limit ?? 30);
  }

  async upsertCatalogSeed(input: {
    kind: AiDiscoverySeedType;
    name: string;
    subtitle?: string | null;
    aliases?: string[];
    popularity?: number;
    isCustom?: boolean;
  }): Promise<MusicCatalogSeedRecord> {
    const cleanName = input.name.trim().slice(0, 250);
    const searchNormalized = normalizeSearchText(cleanName);
    const existing = this.catalogSeedsList.find(
      (s) => s.kind === input.kind && s.searchNormalized === searchNormalized,
    );
    if (existing) return existing;
    const record: MusicCatalogSeedRecord = {
      id: this.catalogSeedSeq++,
      kind: input.kind,
      name: cleanName,
      searchNormalized,
      subtitle: input.subtitle?.trim() || null,
      aliases: input.aliases ?? [],
      popularity: input.popularity ?? 60,
      isCustom: input.isCustom ?? true,
      createdAt: new Date(),
    };
    this.catalogSeedsList.push(record);
    return record;
  }
}
