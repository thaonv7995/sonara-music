import {
  normalizeExternalSourceUrl,
  normalizeSearchText,
  scoreHarmonicTransition,
} from '@music/audio-core';
import { z } from '@music/contracts';
import type {
  AiActionType,
  AiDigestStatsJson,
  AiDiscoveryCandidateJson,
  AiDiscoverySeedType,
  AiHomepageShelfStoredJson,
  AiTasteProfileJson,
  AiTimeSlot,
} from '@music/db';
import type { ApiConfig } from '../../config.js';
import type {
  AiActionRecord,
  AiDailyDigestRecord,
  AiDiscoveryItemRecord,
  AiRepository,
  AiTrackReviewRecord,
} from '../../repositories/aiStore.js';
import type { MusicRepository, TrackRecord } from '../../repositories/store.js';
import type { QueueDispatcher } from '../queues.js';
import type { RealtimeHub } from '../realtime.js';
import type { StoragePresigner } from '../s3.js';
import { decryptApiConfigs } from './crypto.js';
import { type DiscoverySearchService, YtDlpDiscoverySearchService } from './discoverySearch.js';
import {
  cleanNoisyTrackTitle,
  downloadArtworkToS3,
  fetchItunesMetadata,
  fetchLrclibLyrics,
  isPlausibleArtistName,
} from './enrichment.js';
import type { AiProviderRegistry } from './providers.js';

const TrackReviewLlmSchema = z.object({
  cleanedTitle: z.string().min(1).max(255).optional(),
  cleanedArtist: z.string().max(255).nullable().optional(),
  genres: z.array(z.string()).max(6).default([]),
  moods: z.array(z.string()).max(6).default([]),
  contexts: z.array(z.string()).max(6).default([]),
  timeSlots: z
    .array(z.enum(['morning', 'work', 'evening', 'late_night']))
    .min(1)
    .max(4)
    .optional(),
  tasteMatchScore: z.number().min(0).max(100).default(75),
  qualityScore: z.number().min(0).max(100).default(78),
  summary: z.string().max(500).default(''),
  suggestedPlaylists: z.array(z.string()).max(4).default([]),
  possibleDuplicateTrackId: z.number().int().nullable().optional(),
});

const DailyCuratorLlmSchema = z.object({
  headline: z.string().min(1).max(200),
  summary: z.string().min(1).max(1200),
  tasteSummary: z.string().max(400).optional(),
  missingSuggestions: z
    .array(
      z.object({
        title: z.string().min(1),
        artistName: z.string().min(1),
        reason: z.string().min(1),
      }),
    )
    .max(5)
    .default([]),
});

const DiscoveryLlmSchema = z.object({
  items: z
    .array(
      z.object({
        title: z.string().min(1).max(255),
        artistName: z.string().min(1).max(255),
        albumName: z.string().max(255).nullable().optional(),
        releaseYear: z.number().int().min(1940).max(2035).nullable().optional(),
        tasteMatchScore: z.number().min(0).max(100).default(85),
        reason: z.string().min(1).max(400),
      }),
    )
    .max(12),
});

export interface CompletenessStats {
  completenessScore: number;
  totalTracks: number;
  metadataCoverage: number;
  artworkCoverage: number;
  lyricsCoverage: number;
  reviewCoverage: number;
}

export interface AiCuratorDependencies {
  config: ApiConfig;
  repo: MusicRepository;
  aiRepo: AiRepository;
  providers: AiProviderRegistry;
  queues: QueueDispatcher;
  storage: StoragePresigner;
  realtime: RealtimeHub;
  discoverySearch?: DiscoverySearchService;
  fetchFn?: typeof fetch;
}

const SLOT_LABELS: Record<AiTimeSlot, string> = {
  morning: 'Buổi sáng · Khởi động nhẹ nhàng',
  work: 'Giờ làm việc · Tập trung sâu',
  evening: 'Buổi tối · Thư giãn & giải toả',
  late_night: 'Đêm muộn · Lắng đọng & chill',
};

export function resolveCurrentTimeSlot(
  timezone = 'Asia/Ho_Chi_Minh',
  now = new Date(),
): {
  slot: AiTimeSlot;
  label: string;
  localDate: string;
} {
  let hour = now.getUTCHours();
  let localDate = now.toISOString().slice(0, 10);
  try {
    const hourFmt = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: 'numeric',
      hour12: false,
    });
    const parsedHour = Number.parseInt(hourFmt.format(now), 10);
    if (Number.isFinite(parsedHour)) hour = parsedHour % 24;

    const dateFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    localDate = dateFmt.format(now);
  } catch {
    // Fallback to UTC
  }

  let slot: AiTimeSlot;
  if (hour >= 5 && hour < 10) slot = 'morning';
  else if (hour >= 10 && hour < 17) slot = 'work';
  else if (hour >= 17 && hour < 22) slot = 'evening';
  else slot = 'late_night';

  return { slot, label: SLOT_LABELS[slot], localDate };
}

function inferHeuristicMetadata(track: TrackRecord) {
  const cleaned = cleanNoisyTrackTitle(track.title);
  const titleLower = `${track.title} ${track.artists.map((a) => a.name).join(' ')}`.toLowerCase();
  const bpm = track.audioFeatures?.bpm ?? null;
  const energy = track.audioFeatures?.energy ?? null;

  const genres: string[] = [...track.genres];
  const moods: string[] = [];
  const contexts: string[] = [];
  const timeSlots = new Set<AiTimeSlot>();

  if (/(lofi|lo-fi|chillhop|study|beats)/i.test(titleLower)) {
    genres.push('Lo-fi');
    moods.push('Tập trung', 'Chill');
    contexts.push('Làm việc', 'Đọc sách');
    timeSlots.add('work');
    timeSlots.add('late_night');
  }
  if (/(acoustic|unplugged|piano|guitar|ballad|buồn|mưa|đêm|nhớ)/i.test(titleLower)) {
    genres.push('Ballad', 'Acoustic');
    moods.push('Sâu lắng', 'Thư giãn');
    contexts.push('Đêm muộn', 'Thư giãn');
    timeSlots.add('evening');
    timeSlots.add('late_night');
  }
  if (/(indie|chill|dream|city pop)/i.test(titleLower)) {
    genres.push('Indie');
    moods.push('Chill', 'Mơ màng');
    contexts.push('Cà phê sáng', 'Lái xe');
    timeSlots.add('morning');
    timeSlots.add('evening');
  }
  if (/(edm|house|techno|remix|dance|club|workout|trap|hip\s*hop|rap)/i.test(titleLower)) {
    genres.push('Electronic / Dance');
    moods.push('Năng lượng', 'Sôi động');
    contexts.push('Tập luyện', 'Lái xe');
    timeSlots.add('morning');
    timeSlots.add('work');
  }

  if (bpm !== null) {
    if (bpm >= 122) {
      moods.push('Năng lượng');
      timeSlots.add('morning');
      timeSlots.add('work');
    } else if (bpm <= 95) {
      moods.push('Sâu lắng');
      timeSlots.add('evening');
      timeSlots.add('late_night');
    } else {
      moods.push('Dễ chịu');
      timeSlots.add('work');
      timeSlots.add('evening');
    }
  }

  if (energy !== null) {
    if (energy >= 0.72) {
      moods.push('Bùng nổ');
      timeSlots.add('morning');
    } else if (energy <= 0.4) {
      moods.push('Êm dịu');
      timeSlots.add('late_night');
    }
  }

  if (genres.length === 0) {
    genres.push(track.sourceType === 'youtube' ? 'Pop / V-Pop' : 'Personal Collection');
  }
  if (moods.length === 0) moods.push('Dễ nghe', 'Thư giãn');
  if (contexts.length === 0) contexts.push('Nghe hằng ngày', 'Thư giãn');
  if (timeSlots.size === 0) {
    timeSlots.add('work');
    timeSlots.add('evening');
  }

  let qualityScore = 72;
  if (track.losslessKey) qualityScore += 20;
  if (track.artworkKey) qualityScore += 5;
  if (track.hasSyncedLyrics) qualityScore += 3;
  if (track.durationMs && track.durationMs >= 90_000) qualityScore += 4;
  qualityScore = Math.min(100, qualityScore);

  const tasteMatchScore = Math.min(
    96,
    Math.max(58, 72 + (track.isFavorite ? 16 : 0) + (track.losslessKey ? 4 : 0)),
  );

  const uniqueGenres = [...new Set(genres)].slice(0, 4);
  const uniqueMoods = [...new Set(moods)].slice(0, 4);
  const uniqueContexts = [...new Set(contexts)].slice(0, 4);
  const slotsArr = [...timeSlots];

  const summary = `Giai điệu mang màu sắc ${uniqueGenres[0] ?? 'chọn lọc'} · ${(uniqueMoods[0] ?? 'thư giãn').toLowerCase()}, phù hợp nhất cho khung giờ ${slotsArr.map((s) => SLOT_LABELS[s].split('·')[0]?.trim()).join(' & ')}.`;

  return {
    cleanedTitle: cleaned.cleanedTitle,
    cleanedArtist: cleaned.extractedArtist ?? track.artists[0]?.name ?? null,
    wasNoisy: cleaned.wasNoisy,
    genres: uniqueGenres,
    moods: uniqueMoods,
    contexts: uniqueContexts,
    timeSlots: slotsArr,
    tasteMatchScore,
    qualityScore,
    summary,
  };
}

function sortTracksHarmonically(tracksList: TrackRecord[]): TrackRecord[] {
  if (tracksList.length <= 2) return tracksList;
  const remaining = [...tracksList];
  const ordered: TrackRecord[] = [remaining.shift()!];
  while (remaining.length > 0) {
    const current = ordered[ordered.length - 1]!;
    let bestIdx = 0;
    let bestScore = -1;
    for (const [idx, cand] of remaining.entries()) {
      const score = scoreHarmonicTransition(current.audioFeatures ?? {}, cand.audioFeatures ?? {});
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]!);
  }
  return ordered;
}

export class AiCuratorService {
  private readonly discoverySearch: DiscoverySearchService;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly deps: AiCuratorDependencies) {
    this.discoverySearch = deps.discoverySearch ?? new YtDlpDiscoverySearchService();
    this.fetchFn = deps.fetchFn ?? fetch;
  }

  async computeCompleteness(ownerId: number): Promise<CompletenessStats> {
    const [{ items: allTracks }, reviews] = await Promise.all([
      this.deps.repo.listTracks({ viewerUserId: ownerId, onlyMine: true, page: 1, limit: 500 }),
      this.deps.aiRepo.listTrackReviews(ownerId, 500),
    ]);

    const ready = allTracks.filter((t) => t.status === 'ready');
    const total = ready.length;
    if (total === 0) {
      return {
        completenessScore: 100,
        totalTracks: 0,
        metadataCoverage: 100,
        artworkCoverage: 100,
        lyricsCoverage: 100,
        reviewCoverage: 100,
      };
    }

    const reviewedSet = new Set(reviews.map((r) => r.trackId));
    let withMeta = 0;
    let withArt = 0;
    let withLyrics = 0;
    let withReview = 0;

    for (const t of ready) {
      if (t.artists.length > 0 || t.genres.length > 0 || t.releaseYear) withMeta += 1;
      if (t.artworkKey) withArt += 1;
      if (t.hasSyncedLyrics) withLyrics += 1;
      if (reviewedSet.has(t.id)) withReview += 1;
    }

    const metadataCoverage = Math.round((withMeta / total) * 100);
    const artworkCoverage = Math.round((withArt / total) * 100);
    const lyricsCoverage = Math.round((withLyrics / total) * 100);
    const reviewCoverage = Math.round((withReview / total) * 100);
    const completenessScore = Math.round(
      metadataCoverage * 0.3 + artworkCoverage * 0.3 + lyricsCoverage * 0.2 + reviewCoverage * 0.2,
    );

    return {
      completenessScore,
      totalTracks: total,
      metadataCoverage,
      artworkCoverage,
      lyricsCoverage,
      reviewCoverage,
    };
  }

  async reviewTrack(
    ownerId: number,
    trackId: number,
    options?: { skipExternalLlm?: boolean },
  ): Promise<AiTrackReviewRecord | null> {
    const track = await this.deps.repo.getTrackForViewer(trackId, ownerId);
    if (!track) return null;

    const [settings, existingReview, lyrics, libraryRes, existingActions] = await Promise.all([
      this.deps.aiRepo.getOrCreateSettings(ownerId),
      this.deps.aiRepo.getTrackReview(trackId),
      this.deps.repo.getLyrics(trackId),
      this.deps.repo.listTracks({ viewerUserId: ownerId, onlyMine: true, page: 1, limit: 250 }),
      this.deps.aiRepo.listActions(ownerId, 'pending'),
    ]);

    const heuristic = inferHeuristicMetadata(track);

    // Semantic / normalized title duplicate detection against existing tracks
    const cleanNorm = normalizeSearchText(heuristic.cleanedTitle);
    const possibleDup = libraryRes.items.find((other) => {
      if (other.id === track.id || other.status !== 'ready') return false;
      const otherClean = normalizeSearchText(cleanNoisyTrackTitle(other.title).cleanedTitle);
      if (!cleanNorm || cleanNorm.length < 4) return false;
      return otherClean === cleanNorm;
    });

    let providerUsed = 'heuristic';
    let modelUsed = 'sonara-music-rules-v1';
    let cleanedTitle = heuristic.cleanedTitle;
    let cleanedArtist = heuristic.cleanedArtist;
    let genres = heuristic.genres;
    let moods = heuristic.moods;
    let contexts = heuristic.contexts;
    let timeSlots: AiTimeSlot[] = heuristic.timeSlots;
    let tasteMatchScore = heuristic.tasteMatchScore;
    let qualityScore = heuristic.qualityScore;
    let summary = heuristic.summary;
    let possibleDuplicateTrackId: number | null = possibleDup?.id ?? null;
    let rawJson: Record<string, unknown> = { mode: 'heuristic' };

    if (!options?.skipExternalLlm) {
      const apiConfigs = decryptApiConfigs(
        settings.apiConfigsEncrypted,
        this.deps.config.jwtAccessSecret,
      );
      const siblingContext = libraryRes.items
        .filter((t) => t.id !== track.id && t.status === 'ready')
        .slice(0, 12)
        .map(
          (t) => `#${t.id} "${t.title}" (${t.artists.map((a) => a.name).join(', ') || 'Unknown'})`,
        )
        .join('\n');

      const lyricSnippet = (lyrics?.plainText ?? lyrics?.lrcContent ?? '').slice(0, 350);

      try {
        const llm = await this.deps.providers.completeJson({
          systemPrompt:
            'Bạn là Sonara AI Personal Music Curator. Hãy phân tích bài hát cá nhân và trả về JSON chính xác với nhận xét tự nhiên, tinh tế bằng tiếng Việt.',
          userPrompt: `Hãy đánh giá bài hát sau để phân loại cho kho nhạc cá nhân:
- ID: ${track.id}
- Tiêu đề gốc: ${track.title}
- Nghệ sĩ hiện có: ${track.artists.map((a) => a.name).join(', ') || 'Chưa rõ'}
- Thể loại hiện có: ${track.genres.join(', ') || 'Chưa rõ'}
- Nguồn: ${track.sourceType} | Thời lượng: ${track.durationMs ? `${Math.round(track.durationMs / 1000)}s` : 'N/A'} | Lossless: ${Boolean(track.losslessKey)}
- Audio features: BPM=${track.audioFeatures?.bpm ?? 'N/A'}, Key=${track.audioFeatures?.musicalKey ?? 'N/A'}, Energy=${track.audioFeatures?.energy ?? 'N/A'}, LUFS=${track.audioFeatures?.loudnessLufs ?? 'N/A'}
- Trích đoạn lời: ${lyricSnippet || 'Không có'}
- Hồ sơ gu cá nhân hiện tại: ${JSON.stringify(settings.tasteProfile)}
- Một số bài khác trong kho (để đối chiếu trùng bài):
${siblingContext || '(chưa có)'}

Trả JSON với các trường:
{
  "cleanedTitle": "tên bài hát sạch bỏ rác MV/4K/Official nếu cần",
  "cleanedArtist": "tên ca sĩ/nghệ sĩ hoặc null",
  "genres": ["tối đa 3 thể loại"],
  "moods": ["tối đa 3 tâm trạng bằng tiếng Việt ngắn gọn"],
  "contexts": ["tối đa 3 ngữ cảnh nghe"],
  "timeSlots": ["morning" | "work" | "evening" | "late_night"],
  "tasteMatchScore": 0-100,
  "qualityScore": 0-100,
  "summary": "1-2 câu nhận xét tự nhiên bằng tiếng Việt",
  "suggestedPlaylists": ["tên playlist gợi ý"],
  "possibleDuplicateTrackId": null hoặc id bài trùng trong danh sách trên
}`,
          schema: TrackReviewLlmSchema,
          defaultProvider: settings.defaultProvider,
          defaultModel: settings.defaultModel,
          fallbackProviders: settings.fallbackProviders,
          apiConfigs,
          timeoutMs: 30_000,
        });

        providerUsed = llm.providerUsed;
        modelUsed = llm.modelUsed;
        if (llm.data.cleanedTitle?.trim()) cleanedTitle = llm.data.cleanedTitle.trim();
        if (llm.data.cleanedArtist !== undefined)
          cleanedArtist = llm.data.cleanedArtist?.trim() || null;
        if (llm.data.genres.length > 0) genres = llm.data.genres.slice(0, 4);
        if (llm.data.moods.length > 0) moods = llm.data.moods.slice(0, 4);
        if (llm.data.contexts.length > 0) contexts = llm.data.contexts.slice(0, 4);
        if (llm.data.timeSlots?.length) timeSlots = llm.data.timeSlots;
        tasteMatchScore = llm.data.tasteMatchScore;
        qualityScore = llm.data.qualityScore;
        if (llm.data.summary.trim()) summary = llm.data.summary.trim();
        if (llm.data.possibleDuplicateTrackId) {
          possibleDuplicateTrackId = llm.data.possibleDuplicateTrackId;
        }
        rawJson = llm.data as unknown as Record<string, unknown>;
      } catch {
        // Gracefully stay on deterministic musicological heuristic when no LLM provider is connected
      }
    }

    const basePriority = Math.round(
      Math.min(
        100,
        Math.max(
          10,
          tasteMatchScore * 0.65 +
            qualityScore * 0.25 +
            (track.isFavorite ? 12 : 0) +
            (existingReview?.homepagePin ? 20 : 0),
        ),
      ),
    );

    const saved = await this.deps.aiRepo.upsertTrackReview({
      trackId: track.id,
      ownerId,
      providerUsed,
      modelUsed,
      tasteMatchScore,
      qualityScore,
      priorityScore: basePriority,
      timeSlots,
      homepagePin: existingReview?.homepagePin ?? false,
      cooldownUntil: existingReview?.cooldownUntil ?? null,
      moods,
      contexts,
      genres,
      suggestedTitle: cleanedTitle !== track.title ? cleanedTitle : null,
      suggestedArtist: cleanedArtist,
      summary,
      possibleDuplicateTrackId,
      rawJson,
    });

    // Safe metadata enrichment (genres + plausible artist if missing)
    const safeArtist = isPlausibleArtistName(cleanedArtist) ? cleanedArtist!.trim() : null;
    const missingGenres = track.genres.length === 0 && genres.length > 0;
    const missingArtist = track.artists.length === 0 && Boolean(safeArtist);
    if (missingGenres || missingArtist) {
      await this.deps.repo.enrichTrackMetadata(track.id, ownerId, {
        ...(missingArtist && safeArtist ? { artistName: safeArtist } : {}),
        ...(missingGenres ? { genres } : {}),
      });
    }

    // Handle noisy title cleanup: auto-rename if enabled, else queue 1-click approval action
    const hasPendingAction = (type: AiActionType) =>
      existingActions.some((a) => a.trackId === track.id && a.actionType === type);

    if (cleanedTitle && cleanedTitle.toLowerCase() !== track.title.toLowerCase()) {
      if (settings.autoCleanTitle) {
        await this.deps.repo.updateTrackMetadata(track.id, ownerId, { title: cleanedTitle });
      } else if (!hasPendingAction('rename_track')) {
        await this.deps.aiRepo.createAction({
          ownerId,
          trackId: track.id,
          actionType: 'rename_track',
          payloadJson: {
            currentTitle: track.title,
            suggestedTitle: cleanedTitle,
            suggestedArtist: safeArtist,
          },
          reason: `${track.title} → ${cleanedTitle}${safeArtist ? ` · ${safeArtist}` : ''}`,
        });
      }
    }

    // Always ask 1-click confirmation before deleting a possible duplicate — never create symmetric pairs
    if (possibleDuplicateTrackId) {
      const dupTrack = libraryRes.items.find((t) => t.id === possibleDuplicateTrackId);
      const hasPairAction =
        dupTrack &&
        existingActions.some((a) => {
          if (a.actionType !== 'remove_duplicate') return false;
          const otherId = Number(a.payloadJson?.duplicateOfTrackId ?? a.payloadJson?.keepTrackId);
          const delId = Number(a.payloadJson?.targetDeleteTrackId ?? a.trackId);
          const pairIds = new Set([a.trackId, otherId, delId].filter(Boolean));
          return pairIds.has(track.id) && pairIds.has(dupTrack.id);
        });

      if (dupTrack && !hasPairAction) {
        const keepCurrent =
          (Boolean(track.losslessKey) && !dupTrack.losslessKey) ||
          (Boolean(track.losslessKey) === Boolean(dupTrack.losslessKey) &&
            (track.durationMs ?? 0) > (dupTrack.durationMs ?? 0));
        const keepTrack = keepCurrent ? track : dupTrack;
        const deleteTrack = keepCurrent ? dupTrack : track;
        const keepQuality = keepTrack.losslessKey ? 'Lossless' : 'Chuẩn';
        const deleteQuality = deleteTrack.losslessKey ? 'Lossless' : 'Chuẩn';

        await this.deps.aiRepo.createAction({
          ownerId,
          trackId: deleteTrack.id,
          actionType: 'remove_duplicate',
          payloadJson: {
            duplicateOfTrackId: keepTrack.id,
            duplicateTitle: keepTrack.title,
            keepTrackId: keepTrack.id,
            keepTitle: keepTrack.title,
            keepArtist: keepTrack.artists.map((a) => a.name).join(', ') || null,
            keepQuality,
            keepDurationMs: keepTrack.durationMs,
            keepSourceType: keepTrack.sourceType,
            targetDeleteTrackId: deleteTrack.id,
            deleteTitle: deleteTrack.title,
            deleteArtist: deleteTrack.artists.map((a) => a.name).join(', ') || null,
            deleteQuality,
            deleteDurationMs: deleteTrack.durationMs,
            deleteSourceType: deleteTrack.sourceType,
          },
          reason: `Trùng bài "${keepTrack.title}" — giữ bản ${keepQuality}, xoá bản ${deleteQuality}.`,
        });
      }
    }

    await this.deps.realtime.publish(ownerId, 'ai.review_ready', {
      trackId: track.id,
      title: track.title,
      priorityScore: saved.priorityScore,
      tasteMatchScore: saved.tasteMatchScore,
      moods: saved.moods,
      providerUsed: saved.providerUsed,
    });

    return saved;
  }

  async applyTrackFeedback(
    ownerId: number,
    trackId: number,
    feedback: 'pin' | 'unpin' | 'demote',
  ): Promise<AiTrackReviewRecord | null> {
    const track = await this.deps.repo.getTrackForViewer(trackId, ownerId);
    if (!track) return null;

    let review = await this.deps.aiRepo.getTrackReview(trackId);
    if (!review) {
      review = await this.reviewTrack(ownerId, trackId, { skipExternalLlm: true });
    }
    if (!review) return null;

    if (feedback === 'pin') {
      return this.deps.aiRepo.updateTrackReviewFeedback(ownerId, trackId, {
        homepagePin: true,
        cooldownUntil: null,
        priorityScore: Math.min(100, Math.max(92, review.priorityScore + 20)),
      });
    }
    if (feedback === 'unpin') {
      return this.deps.aiRepo.updateTrackReviewFeedback(ownerId, trackId, {
        homepagePin: false,
        priorityScore: Math.min(90, review.priorityScore),
      });
    }
    // demote: 14-day cooldown off homepage
    const cooldownUntil = new Date(Date.now() + 14 * 86_400_000);
    return this.deps.aiRepo.updateTrackReviewFeedback(ownerId, trackId, {
      homepagePin: false,
      cooldownUntil,
      priorityScore: Math.max(10, review.priorityScore - 30),
    });
  }

  async runDailyCurator(ownerId: number): Promise<AiDailyDigestRecord> {
    const [settings, libraryRes, history30d, existingReviews] = await Promise.all([
      this.deps.aiRepo.getOrCreateSettings(ownerId),
      this.deps.repo.listTracks({ viewerUserId: ownerId, onlyMine: true, page: 1, limit: 500 }),
      this.deps.repo.listRecentPlayHistory(ownerId, 30),
      this.deps.aiRepo.listTrackReviews(ownerId, 500),
    ]);

    const readyTracks = libraryRes.items.filter((t) => t.status === 'ready');
    const reviewMap = new Map(existingReviews.map((r) => [r.trackId, r]));

    // Ensure unreviewed ready tracks get classified first (fast batch)
    let reviewedLast24h = 0;
    const oneDayAgo = Date.now() - 86_400_000;
    for (const track of readyTracks) {
      let rev = reviewMap.get(track.id);
      if (!rev) {
        const created = await this.reviewTrack(ownerId, track.id, {
          skipExternalLlm: readyTracks.length > 25,
        });
        if (created) {
          reviewMap.set(track.id, created);
          rev = created;
        }
      }
      if (rev && rev.reviewedAt.getTime() >= oneDayAgo) {
        reviewedLast24h += 1;
      }
    }

    // Aggregate 30-day play behavior per track
    const statsByTrack = new Map<
      number,
      {
        plays: number;
        completed: number;
        earlySkips: number;
        recent48hPlays: number;
        lastPlayedAt: number;
      }
    >();
    const slotPlayCounts: Record<AiTimeSlot, number> = {
      morning: 0,
      work: 0,
      evening: 0,
      late_night: 0,
    };
    const cutoff48h = Date.now() - 48 * 3_600_000;

    for (const ev of history30d) {
      const slotInfo = resolveCurrentTimeSlot(settings.timezone, ev.playedAt);
      slotPlayCounts[slotInfo.slot] += 1;
      const cur = statsByTrack.get(ev.trackId) ?? {
        plays: 0,
        completed: 0,
        earlySkips: 0,
        recent48hPlays: 0,
        lastPlayedAt: 0,
      };
      cur.plays += 1;
      if (ev.completed) cur.completed += 1;
      if (ev.skippedEarly) cur.earlySkips += 1;
      if (ev.playedAt.getTime() >= cutoff48h) cur.recent48hPlays += 1;
      cur.lastPlayedAt = Math.max(cur.lastPlayedAt, ev.playedAt.getTime());
      statsByTrack.set(ev.trackId, cur);
    }

    // Recalculate priorityScore & cooldowns for every track
    const now = Date.now();
    const sevenDaysMs = 7 * 86_400_000;
    const genreCounts = new Map<string, number>();
    const moodCounts = new Map<string, number>();
    const artistCounts = new Map<string, number>();
    const bpms: number[] = [];

    for (const track of readyTracks) {
      const rev = reviewMap.get(track.id);
      if (!rev) continue;
      const st = statsByTrack.get(track.id);

      let priority = rev.tasteMatchScore * 0.48 + rev.qualityScore * 0.22;
      if (track.isFavorite) priority += 16;
      if (st?.completed) priority += Math.min(14, st.completed * 4);
      if (now - track.createdAt.getTime() < sevenDaysMs && rev.tasteMatchScore >= 70) {
        priority += 9;
      }
      if (rev.homepagePin) priority += 24;
      if (st?.earlySkips) priority -= st.earlySkips * 18;
      if (st && st.recent48hPlays >= 5) priority -= 10;

      priority = Math.round(Math.max(5, Math.min(100, priority)));

      let cooldownUntil = rev.cooldownUntil;
      if (!rev.homepagePin && st && st.earlySkips >= 2) {
        cooldownUntil = new Date(now + 14 * 86_400_000);
      }

      const updated = await this.deps.aiRepo.upsertTrackReview({
        ...rev,
        priorityScore: priority,
        cooldownUntil,
      });
      reviewMap.set(track.id, updated);

      const weight = 1 + (track.isFavorite ? 2 : 0) + (st?.completed ?? 0);
      for (const g of updated.genres) genreCounts.set(g, (genreCounts.get(g) ?? 0) + weight);
      for (const m of updated.moods) moodCounts.set(m, (moodCounts.get(m) ?? 0) + weight);
      for (const a of track.artists) {
        artistCounts.set(a.name, (artistCounts.get(a.name) ?? 0) + weight);
      }
      if (updated.suggestedArtist && track.artists.length === 0) {
        artistCounts.set(
          updated.suggestedArtist,
          (artistCounts.get(updated.suggestedArtist) ?? 0) + weight,
        );
      }
      if (track.audioFeatures?.bpm) bpms.push(track.audioFeatures.bpm);
    }

    const topN = (map: Map<string, number>, n: number) =>
      [...map.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([k]) => k);

    const listeningPeakSlot = (Object.entries(slotPlayCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ??
      'evening') as AiTimeSlot;

    const sortedBpm = [...bpms].sort((a, b) => a - b);
    const preferredBpmRange: [number, number] | undefined =
      sortedBpm.length >= 2
        ? [
            Math.round(sortedBpm[Math.floor(sortedBpm.length * 0.2)]!),
            Math.round(sortedBpm[Math.floor(sortedBpm.length * 0.8)]!),
          ]
        : undefined;

    const topGenres = topN(genreCounts, 5);
    const topMoods = topN(moodCounts, 5);
    const topArtists = topN(artistCounts, 8);

    // Build 4 AI-managed Daily Mix playlists (overwritten cleanly each day!)
    const eligible = readyTracks
      .filter((t) => {
        const rev = reviewMap.get(t.id);
        return !rev?.cooldownUntil || rev.cooldownUntil.getTime() <= now || rev.homepagePin;
      })
      .sort(
        (a, b) =>
          (reviewMap.get(b.id)?.priorityScore ?? 50) - (reviewMap.get(a.id)?.priorityScore ?? 50),
      );

    const pickForSlot = (slot: AiTimeSlot, limit = 15): TrackRecord[] => {
      const matched = eligible.filter((t) => reviewMap.get(t.id)?.timeSlots.includes(slot));
      const pool = matched.length >= 3 ? matched : eligible;
      return sortTracksHarmonically(pool.slice(0, limit));
    };

    const rediscoverCutoff = now - 30 * 86_400_000;
    const rediscoverPool = eligible
      .filter((t) => {
        const st = statsByTrack.get(t.id);
        return (
          (t.isFavorite || (reviewMap.get(t.id)?.tasteMatchScore ?? 0) >= 75) &&
          (!st || st.lastPlayedAt < rediscoverCutoff)
        );
      })
      .slice(0, 15);

    const mixDefs = [
      {
        aiSlug: 'ai-daily-morning',
        title: 'AI · Khởi đầu ngày mới',
        description:
          'Giai điệu trong trẻo, giàu năng lượng được Sonara AI tuyển chọn cho buổi sáng.',
        tracks: pickForSlot('morning', 15),
      },
      {
        aiSlug: 'ai-daily-work',
        title: 'AI · Tập trung sâu',
        description:
          'Nhịp điệu mượt mà, ổn định BPM giúp duy trì mạch làm việc sâu không gián đoạn.',
        tracks: pickForSlot('work', 15),
      },
      {
        aiSlug: 'ai-daily-night',
        title: 'AI · Thư giãn đêm muộn',
        description: 'Những bản nhạc sâu lắng, êm dịu giúp thả lỏng tâm trí vào cuối ngày.',
        tracks: pickForSlot('late_night', 15),
      },
      {
        aiSlug: 'ai-daily-rediscover',
        title: 'AI · Kho báu bị lãng quên',
        description: 'Những bài hát hợp gu hoặc yêu thích bạn lâu rồi chưa mở lại.',
        tracks: rediscoverPool.length > 0 ? rediscoverPool : eligible.slice(0, 12),
      },
    ];

    const generatedPlaylistIds: number[] = [];
    if (readyTracks.length > 0) {
      for (const def of mixDefs) {
        if (def.tracks.length === 0) continue;
        const pl = await this.deps.repo.upsertAiManagedPlaylist({
          ownerId,
          aiSlug: def.aiSlug,
          title: def.title,
          description: def.description,
          trackIds: def.tracks.map((t) => t.id),
        });
        generatedPlaylistIds.push(pl.id);
      }
    }

    // Build Homepage Shelves JSON
    const { slot: currentSlot, localDate } = resolveCurrentTimeSlot(settings.timezone);
    const homepageShelvesJson: AiHomepageShelfStoredJson[] = [
      {
        id: 'priority_slot',
        title: `Ưu tiên cho ${SLOT_LABELS[currentSlot].split('·')[0]?.trim() ?? 'lúc này'}`,
        subtitle: 'Sonara AI tuyển chọn theo khung giờ và gu nghe cá nhân của bạn',
        slot: currentSlot,
        trackIds: pickForSlot(currentSlot, 12).map((t) => t.id),
      },
      {
        id: 'priority_queue',
        title: 'Danh sách ưu tiên hàng đầu',
        subtitle: 'Xếp hạng tự động theo điểm hợp gu, lượt nghe trọn vẹn và độ mới',
        trackIds: eligible.slice(0, 16).map((t) => t.id),
      },
      {
        id: 'new_worth_playing',
        title: 'Mới thêm · Đáng nghe ngay',
        subtitle: 'Bài mới nạp đạt điểm đánh giá cao từ trợ lý AI',
        trackIds: [...eligible]
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, 10)
          .map((t) => t.id),
      },
      {
        id: 'rediscover',
        title: 'Kho báu bị lãng quên',
        subtitle: 'Những giai điệu bạn từng yêu thích nhưng lâu chưa mở lại',
        trackIds: (rediscoverPool.length > 0 ? rediscoverPool : eligible.slice(-8)).map(
          (t) => t.id,
        ),
      },
    ];

    const completeness = await this.computeCompleteness(ownerId);
    const pendingActions = await this.deps.aiRepo.listActions(ownerId, 'pending');

    let providerUsed = 'heuristic';
    let headline = `Bản tin AI ${localDate} · ${readyTracks.length} bài hát đã sẵn sàng`;
    let summary = `Hôm nay kho nhạc của bạn có ${readyTracks.length} bài hát (độ hoàn thiện ${completeness.completenessScore}%). Gu nghe nổi bật nghiêng về ${topGenres.slice(0, 3).join(', ') || 'nhiều thể loại'} với sắc thái ${topMoods.slice(0, 3).join(', ') || 'thư giãn'}. AI đã làm mới ${generatedPlaylistIds.length} Daily Mix và xếp lại Trang chủ theo khung giờ.`;
    let tasteSummary = `Bạn thường thích ${topGenres.slice(0, 3).join(', ') || 'nhạc chọn lọc'} mang không khí ${topMoods.slice(0, 3).join(', ') || 'chill & sâu lắng'}${topArtists.length ? `, nổi bật với ${topArtists.slice(0, 3).join(', ')}` : ''}.`;

    const apiConfigs = decryptApiConfigs(
      settings.apiConfigsEncrypted,
      this.deps.config.jwtAccessSecret,
    );

    try {
      const llm = await this.deps.providers.completeJson({
        systemPrompt:
          'Bạn là Sonara AI Personal Music Curator. Hãy viết bản tin tổng kết âm nhạc hằng ngày ngắn gọn, ấm áp, tinh tế bằng tiếng Việt dưới dạng JSON.',
        userPrompt: `Dữ liệu thư viện ngày ${localDate}:
- Tổng số bài: ${readyTracks.length}, mới đánh giá 24h qua: ${reviewedLast24h}
- Độ hoàn thiện kho nhạc: ${completeness.completenessScore}% (Metadata ${completeness.metadataCoverage}%, Artwork ${completeness.artworkCoverage}%, Lyrics ${completeness.lyricsCoverage}%)
- Top thể loại: ${topGenres.join(', ') || 'Đa dạng'}
- Top mood: ${topMoods.join(', ') || 'Chill'}
- Top nghệ sĩ: ${topArtists.join(', ') || 'Chưa phân loại đủ'}
- Số đề xuất đang chờ duyệt: ${pendingActions.length}

Trả JSON:
{
  "headline": "Tiêu đề ngắn dưới 90 ký tự",
  "summary": "2-3 câu tóm tắt tình hình kho nhạc và gợi ý nghe hôm nay",
  "tasteSummary": "1 câu mô tả gu âm nhạc cá nhân",
  "missingSuggestions": [{"title": "tên bài nên bổ sung", "artistName": "nghệ sĩ", "reason": "lý do ngắn"}]
}`,
        schema: DailyCuratorLlmSchema,
        defaultProvider: settings.defaultProvider,
        defaultModel: settings.defaultModel,
        fallbackProviders: settings.fallbackProviders,
        apiConfigs,
        timeoutMs: 30_000,
      });

      providerUsed = llm.providerUsed;
      headline = llm.data.headline;
      summary = llm.data.summary;
      if (llm.data.tasteSummary) tasteSummary = llm.data.tasteSummary;
    } catch {
      // Heuristic digest already populated cleanly
    }

    const updatedProfile: AiTasteProfileJson = {
      topGenres,
      topMoods,
      topArtists,
      preferredBpmRange,
      listeningPeakSlot,
      summary: tasteSummary,
      updatedAt: new Date().toISOString(),
    };
    await this.deps.aiRepo.updateSettings(ownerId, { tasteProfile: updatedProfile });

    const statsJson: AiDigestStatsJson = {
      totalTracks: readyTracks.length,
      reviewedLast24h,
      pendingActionsCount: pendingActions.length,
      completenessScore: completeness.completenessScore,
      metadataCoverage: completeness.metadataCoverage,
      artworkCoverage: completeness.artworkCoverage,
      lyricsCoverage: completeness.lyricsCoverage,
      reviewCoverage: completeness.reviewCoverage,
    };

    const digest = await this.deps.aiRepo.createDailyDigest({
      ownerId,
      digestDate: localDate,
      providerUsed,
      headline,
      summary,
      statsJson,
      generatedPlaylistIds,
      homepageShelvesJson,
    });

    await this.deps.realtime.publish(ownerId, 'ai.digest_ready', {
      digestId: digest.id,
      digestDate: digest.digestDate,
      headline: digest.headline,
      generatedPlaylistCount: generatedPlaylistIds.length,
    });

    return digest;
  }

  async buildAiHome(ownerId: number) {
    const [
      settings,
      libraryRes,
      reviews,
      latestDigest,
      playlistsList,
      pendingActions,
      pendingDiscovery,
    ] = await Promise.all([
      this.deps.aiRepo.getOrCreateSettings(ownerId),
      this.deps.repo.listTracks({ viewerUserId: ownerId, onlyMine: true, page: 1, limit: 300 }),
      this.deps.aiRepo.listTrackReviews(ownerId, 300),
      this.deps.aiRepo.getLatestDailyDigest(ownerId),
      this.deps.repo.listPlaylistsForViewer(ownerId),
      this.listActivePendingActions(ownerId),
      this.deps.aiRepo.listDiscoveryItems(ownerId, 'pending'),
    ]);

    const { slot: currentSlot, label: slotLabel } = resolveCurrentTimeSlot(settings.timezone);
    const readyTracks = libraryRes.items.filter((t) => t.status === 'ready');
    const trackMap = new Map(readyTracks.map((t) => [t.id, t]));
    const reviewMap = new Map(reviews.map((r) => [r.trackId, r]));
    const now = Date.now();

    const visibleTracks = readyTracks.filter((t) => {
      const rev = reviewMap.get(t.id);
      if (!rev) return true;
      if (rev.homepagePin) return true;
      return !rev.cooldownUntil || rev.cooldownUntil.getTime() <= now;
    });

    const sortedByPriority = [...visibleTracks].sort((a, b) => {
      const ra = reviewMap.get(a.id);
      const rb = reviewMap.get(b.id);
      const pinDiff = Number(Boolean(rb?.homepagePin)) - Number(Boolean(ra?.homepagePin));
      if (pinDiff !== 0) return pinDiff;
      const scoreDiff = (rb?.priorityScore ?? 60) - (ra?.priorityScore ?? 60);
      if (scoreDiff !== 0) return scoreDiff;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });

    const slotMatched = sortedByPriority.filter((t) =>
      reviewMap.get(t.id)?.timeSlots.includes(currentSlot),
    );
    const slotPool = slotMatched.length > 0 ? slotMatched : sortedByPriority;
    const spotlightTrack = slotPool[0] ?? sortedByPriority[0] ?? null;
    const spotlightReview = spotlightTrack ? reviewMap.get(spotlightTrack.id) : null;

    const spotlight = spotlightTrack
      ? {
          track: spotlightTrack,
          headline: spotlightReview?.homepagePin
            ? 'Đã ghim ưu tiên trên Trang chủ'
            : `Tâm điểm ${slotLabel.split('·')[0]?.trim() ?? 'hôm nay'}`,
          reason:
            spotlightReview?.summary ||
            'Bài hát nổi bật trong thư viện cá nhân phù hợp nhất để bắt đầu ngay lúc này.',
          slot: currentSlot,
          priorityScore: spotlightReview?.priorityScore ?? 75,
          moods: spotlightReview?.moods ?? [],
        }
      : null;

    const shelves: Array<{
      id: string;
      title: string;
      subtitle: string;
      slot?: AiTimeSlot | null;
      tracks: TrackRecord[];
    }> = [];

    if (slotPool.length > 0) {
      shelves.push({
        id: 'priority_slot',
        title: `Ưu tiên cho ${slotLabel.split('·')[0]?.trim() ?? 'lúc này'}`,
        subtitle: slotLabel,
        slot: currentSlot,
        tracks: slotPool.slice(0, 12),
      });
    }

    if (sortedByPriority.length > 0) {
      shelves.push({
        id: 'priority_queue',
        title: 'Danh sách ưu tiên hàng đầu',
        subtitle: 'AI xếp hạng theo gu nghe, mức độ hoàn thiện và phản hồi của bạn',
        slot: null,
        tracks: sortedByPriority.slice(0, 16),
      });
    }

    const newest = [...visibleTracks]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 10);
    if (newest.length > 0) {
      shelves.push({
        id: 'new_worth_playing',
        title: 'Mới thêm · Đáng nghe ngay',
        subtitle: 'Các bài mới bổ sung gần đây trong kho nhạc của bạn',
        slot: null,
        tracks: newest,
      });
    }

    // If digest has a rediscover shelf, map its IDs cleanly while still honoring active cooldowns
    const visibleTrackMap = new Map(visibleTracks.map((t) => [t.id, t]));
    const storedRediscover = latestDigest?.homepageShelvesJson.find((s) => s.id === 'rediscover');
    if (storedRediscover?.trackIds.length) {
      const mapped = storedRediscover.trackIds
        .map((id) => visibleTrackMap.get(id))
        .filter((t): t is TrackRecord => Boolean(t));
      if (mapped.length > 0) {
        shelves.push({
          id: 'rediscover',
          title: storedRediscover.title,
          subtitle: storedRediscover.subtitle,
          slot: null,
          tracks: mapped.slice(0, 10),
        });
      }
    }
    void trackMap;

    const dailyMixes = playlistsList.filter((p) => p.ownerId === ownerId && p.isAiManaged);
    const completeness = await this.computeCompleteness(ownerId);
    const pinnedTrackIds = reviews.filter((r) => r.homepagePin).map((r) => r.trackId);

    return {
      currentSlot,
      slotLabel,
      aiActive: reviews.length > 0 || Boolean(latestDigest),
      spotlight,
      shelves,
      dailyMixes,
      digestSummary: latestDigest?.summary ?? null,
      digestHeadline: latestDigest?.headline ?? null,
      pendingActionCount: pendingActions.length,
      pendingDiscoveryCount: pendingDiscovery.length,
      completeness,
      pinnedTrackIds,
    };
  }

  async runCollectionCompletion(ownerId: number) {
    const [{ items: allTracks }, reviews] = await Promise.all([
      this.deps.repo.listTracks({ viewerUserId: ownerId, onlyMine: true, page: 1, limit: 300 }),
      this.deps.aiRepo.listTrackReviews(ownerId, 300),
    ]);

    const readyTracks = allTracks.filter((t) => t.status === 'ready');
    const reviewMap = new Map(reviews.map((r) => [r.trackId, r]));

    let artworkAdded = 0;
    let lyricsAdded = 0;
    let metadataUpdated = 0;
    let reviewsCreated = 0;
    const missingTrackActionsCreated = 0;

    // Limit external network lookups per run to keep response snappy
    const batch = readyTracks.slice(0, 20);
    for (const track of batch) {
      const cleaned = cleanNoisyTrackTitle(track.title);
      const artistHint = track.artists[0]?.name ?? cleaned.extractedArtist ?? undefined;

      const needsArt = !track.artworkKey;
      const needsMeta =
        track.artists.length === 0 || track.genres.length === 0 || !track.releaseYear;
      const needsLyrics = !track.hasSyncedLyrics;

      if (needsArt || needsMeta) {
        const itunes = await fetchItunesMetadata(cleaned.cleanedTitle, artistHint, this.fetchFn);
        if (itunes) {
          let uploadedArtworkKey: string | undefined;
          if (needsArt && itunes.artworkUrl600) {
            const key = await downloadArtworkToS3({
              artworkUrl: itunes.artworkUrl600,
              trackId: track.id,
              storage: this.deps.storage,
              fetchFn: this.fetchFn,
            });
            if (key) {
              uploadedArtworkKey = key;
              artworkAdded += 1;
            }
          }

          if (needsMeta || uploadedArtworkKey) {
            await this.deps.repo.enrichTrackMetadata(track.id, ownerId, {
              artistName: track.artists.length === 0 ? itunes.artistName : undefined,
              genres: track.genres.length === 0 && itunes.genre ? [itunes.genre] : undefined,
              releaseYear: !track.releaseYear ? itunes.releaseYear : undefined,
              artworkKey: uploadedArtworkKey,
            });
            if (needsMeta) metadataUpdated += 1;
          }
        }
      }

      if (needsLyrics) {
        const lrc = await fetchLrclibLyrics(cleaned.cleanedTitle, artistHint, this.fetchFn);
        if (lrc && (lrc.syncedLyrics || lrc.plainLyrics)) {
          await this.deps.repo.upsertLyrics({
            trackId: track.id,
            language: 'vi',
            lrcContent: lrc.syncedLyrics ?? undefined,
            plainText: lrc.plainLyrics ?? undefined,
            source: 'lrclib',
          });
          lyricsAdded += 1;
        }
      }

      if (!reviewMap.has(track.id)) {
        const created = await this.reviewTrack(ownerId, track.id, { skipExternalLlm: true });
        if (created) reviewsCreated += 1;
      }
    }

    // Keep the approval inbox focused on library hygiene (rename / deduplicate);
    // new music recommendations live exclusively in Discovery ("Tìm & thêm nhạc mới").
    const completeness = await this.computeCompleteness(ownerId);
    return {
      scannedTracks: batch.length,
      artworkAdded,
      lyricsAdded,
      metadataUpdated,
      reviewsCreated,
      missingTrackActionsCreated,
      completeness,
    };
  }

  async getDiscoverySeeds(
    ownerId: number,
    options?: { query?: string; kind?: AiDiscoverySeedType; limit?: number },
  ) {
    const [{ items: allTracks }, reviews, catalogSeeds] = await Promise.all([
      this.deps.repo.listTracks({ viewerUserId: ownerId, onlyMine: true, page: 1, limit: 500 }),
      this.deps.aiRepo.listTrackReviews(ownerId, 500),
      this.deps.aiRepo.searchCatalogSeeds({
        query: options?.query,
        kind: options?.kind,
        limit: options?.limit ?? 100,
      }),
    ]);

    const artistCounts = new Map<string, number>();
    const artistCountByNorm = new Map<string, number>();
    const moodCounts = new Map<string, number>();

    const bumpArtist = (name: string) => {
      artistCounts.set(name, (artistCounts.get(name) ?? 0) + 1);
      const norm = normalizeSearchText(name);
      if (norm) artistCountByNorm.set(norm, (artistCountByNorm.get(norm) ?? 0) + 1);
    };

    for (const track of allTracks) {
      if (track.artists.length > 0) {
        for (const a of track.artists) {
          if (isPlausibleArtistName(a.name)) bumpArtist(a.name);
        }
      } else {
        const cleaned = cleanNoisyTrackTitle(track.title);
        if (cleaned.extractedArtist && isPlausibleArtistName(cleaned.extractedArtist)) {
          bumpArtist(cleaned.extractedArtist);
        }
      }
    }

    for (const rev of reviews) {
      if (rev.suggestedArtist && isPlausibleArtistName(rev.suggestedArtist)) {
        bumpArtist(rev.suggestedArtist);
      }
      for (const m of rev.moods) {
        moodCounts.set(m, (moodCounts.get(m) ?? 0) + 1);
      }
    }

    // Build unified auto-suggestion items from PostgreSQL `music_catalog_seeds` + user library artists
    const seenKeys = new Set<string>();
    const items: Array<{
      id?: number;
      seedType: AiDiscoverySeedType;
      value: string;
      label: string;
      subtitle: string | null;
      trackCount: number;
      isCustom: boolean;
    }> = [];

    for (const seed of catalogSeeds) {
      const key = `${seed.kind}:${seed.searchNormalized}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      items.push({
        id: seed.id,
        seedType: seed.kind,
        value: seed.name,
        label: seed.name,
        subtitle: seed.subtitle,
        trackCount: artistCountByNorm.get(seed.searchNormalized) ?? 0,
        isCustom: seed.isCustom,
      });
    }

    // Also include clean artists from the user's own library not yet in `music_catalog_seeds`
    const normQuery = options?.query ? normalizeSearchText(options.query) : '';
    if (!options?.kind || options.kind === 'artist') {
      for (const [name, count] of artistCounts.entries()) {
        const norm = normalizeSearchText(name);
        if (!norm || seenKeys.has(`artist:${norm}`)) continue;
        if (normQuery && !norm.includes(normQuery)) continue;
        seenKeys.add(`artist:${norm}`);
        items.unshift({
          seedType: 'artist',
          value: name,
          label: name,
          subtitle: 'Nghệ sĩ trong thư viện của bạn',
          trackCount: count,
          isCustom: true,
        });
      }
    }

    const artists = [...artistCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([name, count]) => ({
        seedType: 'artist' as const,
        value: name,
        label: name,
        subtitle: 'Trong thư viện',
        trackCount: count,
        isCustom: false,
      }));

    const moods = [...moodCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([mood, count]) => ({
        seedType: 'mood' as const,
        value: mood,
        label: mood,
        subtitle: null,
        trackCount: count,
        isCustom: false,
      }));

    const suggestedTopics = items.slice(0, 16);

    return { items: items.slice(0, options?.limit ?? 100), artists, moods, suggestedTopics };
  }

  private async fetchItunesArtistTopTracks(
    query: string,
    limit: number,
    seedType: AiDiscoverySeedType = 'artist',
  ): Promise<
    Array<{
      title: string;
      artistName: string;
      albumName: string | null;
      releaseYear: number | null;
      tasteMatchScore: number;
      reason: string;
    }>
  > {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6_000);
    try {
      const hasViChars =
        /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(query);
      const countryParam = hasViChars ? '&country=VN' : '';
      const attrParam = seedType === 'artist' ? '&attribute=artistTerm' : '';
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song${attrParam}${countryParam}&limit=${Math.min(30, limit * 4)}`;
      const res = await this.fetchFn(url, { signal: controller.signal });
      if (!res.ok) return [];
      const json = (await res.json()) as {
        results?: Array<{
          trackName?: string;
          artistName?: string;
          collectionName?: string;
          releaseDate?: string;
          primaryGenreName?: string;
        }>;
      };
      const normQuery = normalizeSearchText(query);
      const seen = new Set<string>();
      const out: Array<{
        title: string;
        artistName: string;
        albumName: string | null;
        releaseYear: number | null;
        tasteMatchScore: number;
        reason: string;
      }> = [];
      const baseTitleKey = (raw: string) =>
        normalizeSearchText(raw.replace(/\s*(\([^)]*\)|\[[^\]]*\])/g, ' ').trim());

      const matchesArtistQuery = (candidateArtist: string, targetNorm: string): boolean => {
        const normArt = normalizeSearchText(candidateArtist);
        if (!normArt || !targetNorm) return false;
        if (normArt === targetNorm) return true;
        // Split collaborating artists ("Đen & Vũ.", "AMEE, Hoàng Dũng")
        const segments = candidateArtist
          .split(/\s*(?:,|&|x|feat\.?|ft\.?|và)\s*/i)
          .map((s) => normalizeSearchText(s))
          .filter(Boolean);
        if (segments.includes(targetNorm)) return true;
        // Guard against short substring false positives (e.g. "den" inside "thuong nhau den the...")
        const minLen = Math.min(normArt.length, targetNorm.length);
        const maxLen = Math.max(normArt.length, targetNorm.length);
        if (minLen / maxLen < 0.6) return false;
        return normArt.includes(targetNorm) || targetNorm.includes(normArt);
      };

      for (const r of json.results ?? []) {
        if (!r.trackName || !r.artistName) continue;
        if (seedType === 'artist' && normQuery.length >= 2) {
          if (!matchesArtistQuery(r.artistName, normQuery)) {
            continue;
          }
        }
        const norm = baseTitleKey(r.trackName);
        if (!norm || seen.has(norm)) continue;
        seen.add(norm);
        const yearMatch = r.releaseDate?.match(/^(\d{4})/);
        out.push({
          title: r.trackName,
          artistName: r.artistName,
          albumName: r.collectionName ?? null,
          releaseYear: yearMatch ? Number.parseInt(yearMatch[1]!, 10) : null,
          tasteMatchScore: 84,
          reason: `Tác phẩm tiêu biểu gắn với "${query}"${r.primaryGenreName ? ` (${r.primaryGenreName})` : ''}, chưa có trong thư viện của bạn.`,
        });
        if (out.length >= limit) break;
      }
      return out;
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  async runDiscovery(
    ownerId: number,
    input: {
      seedType: AiDiscoverySeedType;
      seedValue: string;
      platform?: 'youtube' | 'soundcloud';
      limit?: number;
    },
  ): Promise<AiDiscoveryItemRecord[]> {
    const platform = input.platform ?? 'youtube';
    const limit = Math.min(10, Math.max(1, input.limit ?? 6));

    // Replace previous pending discovery batch while remembering dismissed/ingested items forever
    await this.deps.aiRepo.clearPendingDiscoveryItems(ownerId);

    const [settings, libraryRes, existingDiscovery] = await Promise.all([
      this.deps.aiRepo.getOrCreateSettings(ownerId),
      this.deps.repo.listTracks({ viewerUserId: ownerId, onlyMine: true, page: 1, limit: 500 }),
      this.deps.aiRepo.listDiscoveryItems(ownerId),
    ]);

    const baseTitleKey = (raw: string) =>
      normalizeSearchText(raw.replace(/\s*(\([^)]*\)|\[[^\]]*\])/g, ' ').trim());

    // Strict dedup set: every normalized existing library track + dismissed/ingested discovery items
    const excludedNorm = new Set<string>();
    const existingListPreview: string[] = [];
    for (const t of libraryRes.items) {
      const cleaned = cleanNoisyTrackTitle(t.title).cleanedTitle;
      excludedNorm.add(normalizeSearchText(t.title));
      excludedNorm.add(normalizeSearchText(cleaned));
      excludedNorm.add(baseTitleKey(cleaned));
      existingListPreview.push(`${t.artists[0]?.name ? `${t.artists[0].name} - ` : ''}${cleaned}`);
    }
    for (const d of existingDiscovery) {
      if (d.status === 'pending') continue;
      excludedNorm.add(normalizeSearchText(d.title));
      excludedNorm.add(baseTitleKey(d.title));
      excludedNorm.add(normalizeSearchText(`${d.artistName} ${d.title}`));
    }

    let rawProposals: Array<{
      title: string;
      artistName: string;
      albumName?: string | null;
      releaseYear?: number | null;
      tasteMatchScore: number;
      reason: string;
    }> = [];

    const apiConfigs = decryptApiConfigs(
      settings.apiConfigsEncrypted,
      this.deps.config.jwtAccessSecret,
    );

    try {
      const llm = await this.deps.providers.completeJson({
        systemPrompt:
          'Bạn là chuyên gia tuyển chọn âm nhạc Sonara Discovery. Gợi ý các bài hát thực tế, chất lượng cao, hợp gu cá nhân mà người dùng CHƯA CÓ trong kho nhạc.',
        userPrompt: `Hãy đề xuất ${limit + 3} bài hát thực tế (có thật trên YouTube/SoundCloud) cho yêu cầu khám phá sau:
- Loại hạt giống: ${input.seedType} (artist=ca sĩ, composer=nhạc sĩ/tác giả, mood=tâm trạng/chủ đề, daily_taste=hợp gu hằng ngày)
- Giá trị chọn: "${input.seedValue}"
- Hồ sơ gu âm nhạc cá nhân: ${JSON.stringify(settings.tasteProfile)}
- Danh sách bài người dùng ĐÃ CÓ (TUYỆT ĐỐI KHÔNG gợi ý trùng):
${existingListPreview.slice(0, 60).join(', ') || '(trống)'}

Trả JSON chính xác:
{
  "items": [
    {
      "title": "Tên bài hát chuẩn",
      "artistName": "Tên ca sĩ trình bày chính",
      "albumName": "Tên album hoặc null",
      "releaseYear": 2022,
      "tasteMatchScore": 88,
      "reason": "1 câu giải thích ngắn bằng tiếng Việt vì sao nên thêm bài này"
    }
  ]
}`,
        schema: DiscoveryLlmSchema,
        defaultProvider: settings.defaultProvider,
        defaultModel: settings.defaultModel,
        fallbackProviders: settings.fallbackProviders,
        apiConfigs,
        timeoutMs: 35_000,
      });
      rawProposals = llm.data.items;
    } catch {
      // Fallback 1: live iTunes catalog search for the chosen artist/composer/topic
      rawProposals = await this.fetchItunesArtistTopTracks(
        input.seedValue,
        limit + 3,
        input.seedType,
      );
    }

    // Filter duplicates cleanly (including variants like "(2018)" / "(Acoustic Version)" in the same batch)
    const seenInBatch = new Set<string>();
    const dedupedProposals = rawProposals
      .filter((p) => {
        const normTitle = normalizeSearchText(p.title);
        const normBase = baseTitleKey(p.title);
        const normBoth = normalizeSearchText(`${p.artistName} ${p.title}`);
        if (
          !normTitle ||
          !normBase ||
          excludedNorm.has(normTitle) ||
          excludedNorm.has(normBase) ||
          excludedNorm.has(normBoth) ||
          seenInBatch.has(normBase)
        ) {
          return false;
        }
        seenInBatch.add(normBase);
        return true;
      })
      .slice(0, limit);

    // If neither LLM nor iTunes returned results (e.g. offline/custom niche query), still allow direct yt-dlp search!
    if (dedupedProposals.length === 0) {
      const directCandidates = await this.discoverySearch.searchCandidates({
        artist: input.seedValue,
        title: input.seedType === 'mood' ? 'playlist mix' : 'official audio',
        platform,
      });
      for (const cand of directCandidates.slice(0, limit)) {
        const cleaned = cleanNoisyTrackTitle(cand.title);
        if (excludedNorm.has(normalizeSearchText(cleaned.cleanedTitle))) continue;
        dedupedProposals.push({
          title: cleaned.cleanedTitle,
          artistName: cleaned.extractedArtist ?? cand.channel ?? input.seedValue,
          albumName: null,
          releaseYear: null,
          tasteMatchScore: Math.max(70, Math.min(95, cand.score)),
          reason: `Tìm thấy trực tiếp trên ${platform === 'youtube' ? 'YouTube' : 'SoundCloud'} theo từ khoá "${input.seedValue}".`,
        });
      }
    }

    // Auto-search YouTube/SoundCloud candidates in small parallel chunks (concurrency 3)
    const createdItems: AiDiscoveryItemRecord[] = [];
    for (let i = 0; i < dedupedProposals.length; i += 3) {
      const chunk = dedupedProposals.slice(i, i + 3);
      const batchCreated = await Promise.all(
        chunk.map(async (prop) => {
          const candidates: AiDiscoveryCandidateJson[] = await this.discoverySearch
            .searchCandidates({
              artist: prop.artistName,
              title: prop.title,
              platform,
            })
            .catch(() => []);

          return this.deps.aiRepo.createDiscoveryItem({
            ownerId,
            seedType: input.seedType,
            seedValue: input.seedValue,
            title: prop.title,
            artistName: prop.artistName,
            albumName: prop.albumName ?? null,
            releaseYear: prop.releaseYear ?? null,
            tasteMatchScore: prop.tasteMatchScore,
            reason: prop.reason,
            candidatesJson: candidates,
            selectedCandidateIdx: 0,
          });
        }),
      );
      createdItems.push(...batchCreated);
    }

    // Remember valid searched artist/composer in `music_catalog_seeds` for future auto-suggestion
    if (
      createdItems.length > 0 &&
      input.seedValue.trim().length >= 2 &&
      (input.seedType !== 'artist' || isPlausibleArtistName(input.seedValue))
    ) {
      await this.deps.aiRepo
        .upsertCatalogSeed({
          kind: input.seedType === 'daily_taste' ? 'mood' : input.seedType,
          name: input.seedValue.trim(),
          subtitle: input.seedType === 'composer' ? 'Nhạc sĩ đã tìm' : 'Đã tìm gần đây',
          popularity: 62,
          isCustom: true,
        })
        .catch(() => {});
    }

    await this.deps.realtime.publish(ownerId, 'ai.discovery_ready', {
      seedType: input.seedType,
      seedValue: input.seedValue,
      count: createdItems.length,
    });

    return createdItems;
  }

  async approveDiscoveryItem(
    ownerId: number,
    itemId: number,
    options?: { candidateIndex?: number; targetPlaylistId?: number },
  ): Promise<{ item: AiDiscoveryItemRecord; trackId: number; jobId: string } | null> {
    const item = await this.deps.aiRepo.getDiscoveryItem(ownerId, itemId);
    if (!item) return null;

    const chosenIdx = Math.min(
      Math.max(0, options?.candidateIndex ?? item.selectedCandidateIdx),
      Math.max(0, item.candidatesJson.length - 1),
    );
    const candidate = item.candidatesJson[chosenIdx];
    const sourceUrl =
      candidate?.url ?? `ytsearch1:${item.artistName} - ${item.title} official audio`;

    const isHttpUrl = /^https?:\/\//i.test(sourceUrl);
    const normalized = isHttpUrl ? normalizeExternalSourceUrl(sourceUrl) : null;

    if (normalized) {
      const existing = await this.deps.repo.findTrackBySourceRef(normalized.canonicalRef, ownerId);
      if (existing) {
        if (options?.targetPlaylistId) {
          await this.deps.repo.addTrackToPlaylist(options.targetPlaylistId, ownerId, existing.id);
        }
        const updated = await this.deps.aiRepo.updateDiscoveryItem(ownerId, item.id, {
          selectedCandidateIdx: chosenIdx,
          status: 'ingested',
          ingestedTrackId: existing.id,
          resolvedAt: new Date(),
        });
        return { item: updated ?? item, trackId: existing.id, jobId: 'dedup_existing' };
      }
    }

    const sourceType =
      normalized?.provider === 'youtube' ||
      normalized?.provider === 'youtube_music' ||
      normalized?.provider === 'soundcloud' ||
      normalized?.provider === 'bandcamp'
        ? normalized.provider
        : 'youtube';

    const track = await this.deps.repo.createTrack({
      ownerId,
      visibility: 'shared',
      title: `${item.artistName} - ${item.title}`,
      status: 'queued',
      sourceType,
      sourceUrl,
      sourceRef: normalized?.canonicalRef ?? null,
    });

    await this.deps.repo.enrichTrackMetadata(track.id, ownerId, {
      title: item.title,
      artistName: item.artistName,
      releaseYear: item.releaseYear ?? undefined,
    });

    if (options?.targetPlaylistId) {
      await this.deps.repo.addTrackToPlaylist(options.targetPlaylistId, ownerId, track.id);
    }

    const jobId = await this.deps.queues.enqueueIngestFast({
      trackId: track.id,
      ownerId,
      mode: 'external_link',
      sourceUrl,
      provider: normalized?.provider ?? 'youtube',
      targetPlaylistId: options?.targetPlaylistId,
    });

    await this.deps.realtime.publish(ownerId, 'track.queued', {
      trackId: track.id,
      title: item.title,
      provider: sourceType,
      fromDiscoveryItemId: item.id,
    });

    const updated = await this.deps.aiRepo.updateDiscoveryItem(ownerId, item.id, {
      selectedCandidateIdx: chosenIdx,
      status: 'ingesting',
      ingestedTrackId: track.id,
      resolvedAt: new Date(),
    });

    return { item: updated ?? item, trackId: track.id, jobId };
  }

  async dismissDiscoveryItem(
    ownerId: number,
    itemId: number,
  ): Promise<AiDiscoveryItemRecord | null> {
    return this.deps.aiRepo.updateDiscoveryItem(ownerId, itemId, {
      status: 'dismissed',
      resolvedAt: new Date(),
    });
  }

  async applyAction(ownerId: number, actionId: number): Promise<AiActionRecord | null> {
    const action = await this.deps.aiRepo.getAction(ownerId, actionId);
    if (!action) return null;
    if (action.status !== 'pending') return action;

    const payload = action.payloadJson ?? {};

    if (action.actionType === 'rename_track' && action.trackId) {
      const suggestedTitle = String(payload.suggestedTitle ?? '').trim();
      const suggestedArtist = String(payload.suggestedArtist ?? '').trim();
      if (suggestedTitle) {
        await this.deps.repo.enrichTrackMetadata(action.trackId, ownerId, {
          title: suggestedTitle,
          ...(suggestedArtist ? { artistName: suggestedArtist } : {}),
        });
      }
    } else if (action.actionType === 'enrich_metadata' && action.trackId) {
      await this.deps.repo.enrichTrackMetadata(action.trackId, ownerId, {
        title: typeof payload.title === 'string' ? payload.title : undefined,
        artistName: typeof payload.artistName === 'string' ? payload.artistName : undefined,
        genres: Array.isArray(payload.genres) ? payload.genres.map(String) : undefined,
        releaseYear: typeof payload.releaseYear === 'number' ? payload.releaseYear : undefined,
      });
    } else if (action.actionType === 'add_to_playlist' && action.trackId) {
      const playlistId = Number(payload.playlistId);
      if (Number.isInteger(playlistId) && playlistId > 0) {
        await this.deps.repo.addTrackToPlaylist(playlistId, ownerId, action.trackId);
      }
    } else if (action.actionType === 'remove_duplicate') {
      const targetDeleteId = Number(payload.targetDeleteTrackId ?? action.trackId);
      if (Number.isInteger(targetDeleteId) && targetDeleteId > 0) {
        const deleted = await this.deps.repo.deleteTrack(targetDeleteId, ownerId);
        if (deleted) {
          await Promise.allSettled([
            this.deps.storage.deletePrefix(`audio/master/${deleted.id}/`),
            this.deps.storage.deletePrefix(`audio/cmaf/${deleted.id}/`),
            this.deps.storage.deletePrefix(`artwork/${deleted.id}/`),
            this.deps.storage.deletePrefix(`waveforms/${deleted.id}/`),
          ]);
        }
      }
    } else if (action.actionType === 'archive_low_engagement' && action.trackId) {
      await this.applyTrackFeedback(ownerId, action.trackId, 'demote');
    } else if (action.actionType === 'fetch_missing_track') {
      const title = String(payload.title ?? '').trim();
      const artistName = String(payload.artistName ?? '').trim();
      const searchQuery =
        String(payload.searchQuery ?? '').trim() ||
        `${artistName} - ${title} official audio`.trim();

      if (title) {
        const candidates = await this.discoverySearch
          .searchCandidates({ artist: artistName, title, platform: 'youtube' })
          .catch(() => []);
        const sourceUrl = candidates[0]?.url ?? `ytsearch1:${searchQuery}`;
        const normalized = /^https?:\/\//i.test(sourceUrl)
          ? normalizeExternalSourceUrl(sourceUrl)
          : null;

        const track = await this.deps.repo.createTrack({
          ownerId,
          visibility: 'shared',
          title: artistName ? `${artistName} - ${title}` : title,
          status: 'queued',
          sourceType: 'youtube',
          sourceUrl,
          sourceRef: normalized?.canonicalRef ?? null,
        });
        if (artistName) {
          await this.deps.repo.enrichTrackMetadata(track.id, ownerId, {
            title,
            artistName,
          });
        }
        await this.deps.queues.enqueueIngestFast({
          trackId: track.id,
          ownerId,
          mode: 'external_link',
          sourceUrl,
          provider: 'youtube',
        });
        await this.deps.realtime.publish(ownerId, 'track.queued', {
          trackId: track.id,
          title,
          provider: 'youtube',
        });
      }
    }

    return this.deps.aiRepo.resolveAction(ownerId, actionId, 'applied');
  }

  /**
   * Returns clean, de-duplicated, up-to-date pending library-hygiene actions.
   * Automatically dismisses legacy `fetch_missing_track` rows (moved to Discovery),
   * stale actions whose target tracks were deleted or already renamed, and symmetric duplicate pairs.
   */
  async listActivePendingActions(ownerId: number): Promise<AiActionRecord[]> {
    const [pending, libraryRes] = await Promise.all([
      this.deps.aiRepo.listActions(ownerId, 'pending'),
      this.deps.repo.listTracks({ viewerUserId: ownerId, onlyMine: true, page: 1, limit: 500 }),
    ]);

    const trackMap = new Map(libraryRes.items.map((t) => [t.id, t]));
    const seenDupPairs = new Set<string>();
    const active: AiActionRecord[] = [];

    for (const act of pending) {
      // Retire legacy blind `fetch_missing_track` rows from the approval inbox
      if (act.actionType === 'fetch_missing_track') {
        await this.deps.aiRepo.resolveAction(ownerId, act.id, 'dismissed');
        continue;
      }

      if (act.actionType === 'rename_track') {
        const track = act.trackId ? trackMap.get(act.trackId) : undefined;
        const suggestedTitle = String(act.payloadJson?.suggestedTitle ?? '').trim();
        const rawArtist = String(act.payloadJson?.suggestedArtist ?? '').trim();
        const safeArtist = isPlausibleArtistName(rawArtist) ? rawArtist : null;

        if (
          !track ||
          !suggestedTitle ||
          track.title.toLowerCase() === suggestedTitle.toLowerCase()
        ) {
          await this.deps.aiRepo.resolveAction(ownerId, act.id, 'dismissed');
          continue;
        }

        active.push({
          ...act,
          payloadJson: {
            ...act.payloadJson,
            currentTitle: track.title,
            suggestedTitle,
            suggestedArtist: safeArtist,
          },
          reason: `${track.title} → ${suggestedTitle}${safeArtist ? ` · ${safeArtist}` : ''}`,
        });
        continue;
      }

      if (act.actionType === 'remove_duplicate') {
        const p = act.payloadJson ?? {};
        const deleteId = Number(p.targetDeleteTrackId ?? act.trackId ?? 0);
        const keepId = Number(p.keepTrackId ?? p.duplicateOfTrackId ?? 0);
        // Handle legacy actions where trackId was the keep track and targetDeleteTrackId was dupTrack
        const resolvedKeepId = keepId === deleteId ? Number(act.trackId ?? 0) : keepId;
        const keepTrack = trackMap.get(resolvedKeepId);
        const deleteTrack = trackMap.get(deleteId);

        if (!keepTrack || !deleteTrack || keepTrack.id === deleteTrack.id) {
          await this.deps.aiRepo.resolveAction(ownerId, act.id, 'dismissed');
          continue;
        }

        const pairKey = [
          Math.min(keepTrack.id, deleteTrack.id),
          Math.max(keepTrack.id, deleteTrack.id),
        ].join(':');
        if (seenDupPairs.has(pairKey)) {
          await this.deps.aiRepo.resolveAction(ownerId, act.id, 'dismissed');
          continue;
        }
        seenDupPairs.add(pairKey);

        const keepQuality = keepTrack.losslessKey ? 'Lossless' : 'Chuẩn';
        const deleteQuality = deleteTrack.losslessKey ? 'Lossless' : 'Chuẩn';

        active.push({
          ...act,
          payloadJson: {
            ...p,
            duplicateOfTrackId: keepTrack.id,
            duplicateTitle: keepTrack.title,
            keepTrackId: keepTrack.id,
            keepTitle: keepTrack.title,
            keepArtist: keepTrack.artists.map((a) => a.name).join(', ') || null,
            keepQuality,
            keepDurationMs: keepTrack.durationMs,
            keepSourceType: keepTrack.sourceType,
            targetDeleteTrackId: deleteTrack.id,
            deleteTitle: deleteTrack.title,
            deleteArtist: deleteTrack.artists.map((a) => a.name).join(', ') || null,
            deleteQuality,
            deleteDurationMs: deleteTrack.durationMs,
            deleteSourceType: deleteTrack.sourceType,
          },
          reason: `Trùng bài "${keepTrack.title}" — giữ bản ${keepQuality}, xoá bản ${deleteQuality}.`,
        });
        continue;
      }

      // Other track-bound actions: prune if track was deleted
      if (act.trackId && !trackMap.has(act.trackId)) {
        await this.deps.aiRepo.resolveAction(ownerId, act.id, 'dismissed');
        continue;
      }

      active.push(act);
    }

    return active;
  }

  async resolveActionsBatch(
    ownerId: number,
    mode: 'apply_safe' | 'dismiss_all',
  ): Promise<{ processedCount: number; appliedIds: number[]; dismissedIds: number[] }> {
    const active = await this.listActivePendingActions(ownerId);
    const appliedIds: number[] = [];
    const dismissedIds: number[] = [];

    if (mode === 'dismiss_all') {
      for (const act of active) {
        const res = await this.dismissAction(ownerId, act.id);
        if (res) dismissedIds.push(act.id);
      }
    } else {
      // Safe batch apply: only reversible metadata cleanups (`rename_track`), NEVER bulk-delete tracks
      for (const act of active) {
        if (act.actionType !== 'rename_track') continue;
        const res = await this.applyAction(ownerId, act.id);
        if (res) appliedIds.push(act.id);
      }
    }

    return {
      processedCount: appliedIds.length + dismissedIds.length,
      appliedIds,
      dismissedIds,
    };
  }

  async dismissAction(ownerId: number, actionId: number): Promise<AiActionRecord | null> {
    return this.deps.aiRepo.resolveAction(ownerId, actionId, 'dismissed');
  }
}
