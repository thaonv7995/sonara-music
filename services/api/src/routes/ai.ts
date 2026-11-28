import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import {
  AiActionBatchResolveRequestSchema,
  AiActionBatchResolveResponseSchema,
  AiActionSchema,
  AiCollectionCompleteResponseSchema,
  AiDailyDigestSchema,
  AiDiscoveryApproveRequestSchema,
  AiDiscoveryBatchApproveRequestSchema,
  AiDiscoveryItemSchema,
  AiDiscoveryRunRequestSchema,
  AiDiscoverySeedSchema,
  AiDiscoverySeedsResponseSchema,
  AiHomeResponseSchema,
  AiLoginStateSchema,
  AiOverviewResponseSchema,
  AiProviderIdSchema,
  AiProviderStatusSchema,
  AiSettingsSchema,
  AiSubmitLoginCodeRequestSchema,
  AiTestConnectionRequestSchema,
  AiTestConnectionResponseSchema,
  AiTrackFeedbackRequestSchema,
  AiTrackReviewSchema,
  ApiErrorSchema,
  CreateCatalogSeedRequestSchema,
  UpdateAiSettingsRequestSchema,
  z,
} from '@music/contracts';
import type { AiProviderId } from '@music/db';
import type { ApiConfig } from '../config.js';
import {
  type StoredApiConfigs,
  decryptApiConfigs,
  encryptApiConfigs,
  maskApiKey,
} from '../lib/ai/crypto.js';
import type { AiCuratorService } from '../lib/ai/curator.js';
import type { AiProviderRegistry } from '../lib/ai/providers.js';
import { isCliProviderId } from '../lib/ai/types.js';
import type { QueueDispatcher } from '../lib/queues.js';
import type { AccessTokenClaims } from '../lib/security.js';
import type {
  AiActionRecord,
  AiDailyDigestRecord,
  AiDiscoveryItemRecord,
  AiRepository,
  AiSettingsRecord,
  AiTrackReviewRecord,
} from '../repositories/aiStore.js';
import type { MusicRepository, TrackRecord } from '../repositories/store.js';

type HonoEnv = {
  Variables: {
    auth: AccessTokenClaims | null;
  };
};

export interface AiRouterDeps {
  config: ApiConfig;
  repo: MusicRepository;
  aiRepo: AiRepository;
  providers: AiProviderRegistry;
  curator: AiCuratorService;
  queues: QueueDispatcher;
  resolveMediaBaseUrl: (
    c: { req: { header(name: string): string | undefined } },
    config: ApiConfig,
  ) => string;
  serializeTrack: (t: TrackRecord, config: ApiConfig, mediaBaseUrl?: string) => any;
}

function serializeSettings(s: AiSettingsRecord, secret: string) {
  const apiConfigs = decryptApiConfigs(s.apiConfigsEncrypted, secret);
  return {
    defaultProvider: s.defaultProvider,
    defaultModel: s.defaultModel,
    fallbackProviders: s.fallbackProviders,
    apiGoogle: {
      hasApiKey: Boolean(apiConfigs.apiGoogle?.apiKey?.trim()),
      maskedApiKey: maskApiKey(apiConfigs.apiGoogle?.apiKey),
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: apiConfigs.apiGoogle?.model ?? 'gemini-2.5-flash',
    },
    apiCompatible: {
      hasApiKey: Boolean(apiConfigs.apiCompatible?.apiKey?.trim()),
      maskedApiKey: maskApiKey(apiConfigs.apiCompatible?.apiKey),
      baseUrl: apiConfigs.apiCompatible?.baseUrl ?? 'https://api.openai.com/v1',
      model: apiConfigs.apiCompatible?.model ?? 'gpt-4o-mini',
    },
    autoReviewOnIngest: s.autoReviewOnIngest,
    autoCleanTitle: s.autoCleanTitle,
    autoAssignPlaylists: s.autoAssignPlaylists,
    dailyCronHour: s.dailyCronHour,
    timezone: s.timezone,
    tasteProfile: {
      topGenres: s.tasteProfile.topGenres ?? [],
      topMoods: s.tasteProfile.topMoods ?? [],
      topArtists: s.tasteProfile.topArtists ?? [],
      preferredBpmRange: s.tasteProfile.preferredBpmRange ?? null,
      listeningPeakSlot: s.tasteProfile.listeningPeakSlot ?? null,
      summary: s.tasteProfile.summary ?? null,
      updatedAt: s.tasteProfile.updatedAt ?? null,
    },
    updatedAt: s.updatedAt.toISOString(),
  };
}

function serializeReview(r: AiTrackReviewRecord, trackTitle?: string) {
  return {
    trackId: r.trackId,
    ...(trackTitle ? { trackTitle } : {}),
    providerUsed: r.providerUsed,
    modelUsed: r.modelUsed,
    tasteMatchScore: r.tasteMatchScore,
    qualityScore: r.qualityScore,
    priorityScore: r.priorityScore,
    timeSlots: r.timeSlots,
    homepagePin: r.homepagePin,
    cooldownUntil: r.cooldownUntil ? r.cooldownUntil.toISOString() : null,
    moods: r.moods,
    contexts: r.contexts,
    genres: r.genres,
    suggestedTitle: r.suggestedTitle,
    suggestedArtist: r.suggestedArtist,
    summary: r.summary,
    possibleDuplicateTrackId: r.possibleDuplicateTrackId,
    reviewedAt: r.reviewedAt.toISOString(),
  };
}

function serializeAction(a: AiActionRecord) {
  return {
    id: a.id,
    trackId: a.trackId,
    actionType: a.actionType,
    payload: a.payloadJson,
    reason: a.reason,
    status: a.status,
    createdAt: a.createdAt.toISOString(),
    resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
  };
}

function serializeDigest(d: AiDailyDigestRecord) {
  return {
    id: d.id,
    digestDate: d.digestDate,
    providerUsed: d.providerUsed,
    headline: d.headline,
    summary: d.summary,
    stats: d.statsJson as Record<string, unknown>,
    generatedPlaylistIds: d.generatedPlaylistIds,
    createdAt: d.createdAt.toISOString(),
  };
}

function serializeDiscoveryItem(item: AiDiscoveryItemRecord) {
  return {
    id: item.id,
    seedType: item.seedType,
    seedValue: item.seedValue,
    title: item.title,
    artistName: item.artistName,
    albumName: item.albumName,
    releaseYear: item.releaseYear,
    tasteMatchScore: item.tasteMatchScore,
    reason: item.reason,
    candidates: item.candidatesJson,
    selectedCandidateIdx: item.selectedCandidateIdx,
    status: item.status,
    ingestedTrackId: item.ingestedTrackId,
    createdAt: item.createdAt.toISOString(),
    resolvedAt: item.resolvedAt ? item.resolvedAt.toISOString() : null,
  };
}

function serializePlaylistSummary(p: {
  id: number;
  ownerId: number;
  visibility: 'private' | 'shared' | 'public_link';
  title: string;
  description: string | null;
  trackCount: number;
  isAiManaged: boolean;
  aiSlug: string | null;
  updatedAt: Date;
}) {
  return {
    id: p.id,
    ownerId: p.ownerId,
    visibility: p.visibility,
    title: p.title,
    description: p.description,
    coverUrl: null,
    blurhash: null,
    trackCount: p.trackCount,
    isAiManaged: p.isAiManaged,
    aiSlug: p.aiSlug,
    updatedAt: p.updatedAt.toISOString(),
  };
}

export function createAiRouter(deps: AiRouterDeps) {
  const router = new OpenAPIHono<HonoEnv>();

  // ==========================================================
  // 5.1 AI PROVIDERS, IN-UI TMUX LOGIN & SETTINGS
  // ==========================================================
  const listProvidersRoute = createRoute({
    method: 'get',
    path: '/providers',
    operationId: 'listAiProviders',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    responses: {
      200: {
        description: 'Available Dual-Mode AI providers and connection statuses',
        content: {
          'application/json': {
            schema: z.object({ items: z.array(AiProviderStatusSchema) }),
          },
        },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(listProvidersRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const settings = await deps.aiRepo.getOrCreateSettings(auth.userId);
    const apiConfigs = decryptApiConfigs(settings.apiConfigsEncrypted, deps.config.jwtAccessSecret);
    const items = await deps.providers.listProviderStatuses(apiConfigs);
    return c.json({ items }, 200);
  });

  const refreshProviderRoute = createRoute({
    method: 'post',
    path: '/providers/{id}/refresh',
    operationId: 'refreshAiProvider',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ id: AiProviderIdSchema }) },
    responses: {
      200: {
        description: 'Refreshed AI provider probe status',
        content: { 'application/json': { schema: AiProviderStatusSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(refreshProviderRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { id } = c.req.valid('param');
    const settings = await deps.aiRepo.getOrCreateSettings(auth.userId);
    const apiConfigs = decryptApiConfigs(settings.apiConfigsEncrypted, deps.config.jwtAccessSecret);
    const status = await deps.providers.probeSingle(id, apiConfigs);
    return c.json(status, 200);
  });

  const startLoginRoute = createRoute({
    method: 'post',
    path: '/providers/{id}/login/start',
    operationId: 'startAiProviderLogin',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ id: AiProviderIdSchema }) },
    responses: {
      200: {
        description: 'Started interactive tmux login session',
        content: { 'application/json': { schema: AiLoginStateSchema } },
      },
      400: {
        description: 'Not a CLI login provider',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(startLoginRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { id } = c.req.valid('param');
    if (!isCliProviderId(id)) {
      return c.json(
        {
          code: 'NOT_CLI_PROVIDER',
          message: 'Chỉ hỗ trợ đăng nhập In-UI cho CLI providers (agy/claude/codex)',
        },
        400,
      );
    }
    const state = await deps.providers.loginManager.startLogin(id);
    return c.json(state, 200);
  });

  const loginStatusRoute = createRoute({
    method: 'get',
    path: '/providers/{id}/login/status',
    operationId: 'getAiProviderLoginStatus',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ id: AiProviderIdSchema }) },
    responses: {
      200: {
        description: 'Current CLI login modal state',
        content: { 'application/json': { schema: AiLoginStateSchema } },
      },
      400: {
        description: 'Not a CLI provider',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(loginStatusRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { id } = c.req.valid('param');
    if (!isCliProviderId(id)) {
      return c.json({ code: 'NOT_CLI_PROVIDER', message: 'Provider không dùng CLI login' }, 400);
    }
    const state = await deps.providers.loginManager.getLoginStatus(id);
    return c.json(state, 200);
  });

  const submitLoginCodeRoute = createRoute({
    method: 'post',
    path: '/providers/{id}/login/code',
    operationId: 'submitAiProviderLoginCode',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: {
      params: z.object({ id: AiProviderIdSchema }),
      body: {
        content: { 'application/json': { schema: AiSubmitLoginCodeRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Submitted OAuth code to tmux login session',
        content: { 'application/json': { schema: AiLoginStateSchema } },
      },
      400: {
        description: 'Not a CLI provider',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(submitLoginCodeRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { id } = c.req.valid('param');
    const { code } = c.req.valid('json');
    if (!isCliProviderId(id)) {
      return c.json({ code: 'NOT_CLI_PROVIDER', message: 'Provider không dùng CLI login' }, 400);
    }
    const state = await deps.providers.loginManager.submitLoginCode(id, code);
    return c.json(state, 200);
  });

  const cancelLoginRoute = createRoute({
    method: 'post',
    path: '/providers/{id}/login/cancel',
    operationId: 'cancelAiProviderLogin',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ id: AiProviderIdSchema }) },
    responses: {
      200: {
        description: 'Cancelled CLI login session',
        content: { 'application/json': { schema: z.object({ cancelled: z.literal(true) }) } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(cancelLoginRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { id } = c.req.valid('param');
    if (isCliProviderId(id)) {
      await deps.providers.loginManager.cancelLogin(id);
    }
    return c.json({ cancelled: true as const }, 200);
  });

  const logoutProviderRoute = createRoute({
    method: 'post',
    path: '/providers/{id}/logout',
    operationId: 'logoutAiProvider',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ id: AiProviderIdSchema }) },
    responses: {
      200: {
        description: 'Logged out AI provider / cleared API key',
        content: { 'application/json': { schema: z.object({ loggedOut: z.literal(true) }) } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(logoutProviderRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { id } = c.req.valid('param');
    if (isCliProviderId(id)) {
      await deps.providers.loginManager.logout(id);
    } else {
      const settings = await deps.aiRepo.getOrCreateSettings(auth.userId);
      const configs = decryptApiConfigs(settings.apiConfigsEncrypted, deps.config.jwtAccessSecret);
      if (id === 'api-google') {
        configs.apiGoogle = { ...configs.apiGoogle, apiKey: '' };
      } else {
        configs.apiCompatible = { ...configs.apiCompatible, apiKey: '' };
      }
      await deps.aiRepo.updateSettings(auth.userId, {
        apiConfigsEncrypted: encryptApiConfigs(configs, deps.config.jwtAccessSecret),
      });
    }
    return c.json({ loggedOut: true as const }, 200);
  });

  const installProviderRoute = createRoute({
    method: 'post',
    path: '/providers/{id}/install',
    operationId: 'installAiProviderCli',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ id: AiProviderIdSchema }) },
    responses: {
      200: {
        description: 'Installed CLI provider binary and probed updated status',
        content: { 'application/json': { schema: AiProviderStatusSchema } },
      },
      400: {
        description: 'Not a CLI provider or install failed',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(installProviderRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { id } = c.req.valid('param');
    if (!isCliProviderId(id)) {
      return c.json({ code: 'NOT_CLI_PROVIDER', message: 'Chỉ hỗ trợ cài đặt CLI provider' }, 400);
    }
    try {
      const status = await deps.providers.loginManager.installProvider(id);
      return c.json(status, 200);
    } catch (err) {
      return c.json(
        {
          code: 'INSTALL_FAILED',
          message: err instanceof Error ? err.message : 'Cài đặt CLI thất bại',
        },
        400,
      );
    }
  });

  const getSettingsRoute = createRoute({
    method: 'get',
    path: '/settings',
    operationId: 'getAiSettings',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    responses: {
      200: {
        description: 'Personal AI Assistant settings (API keys masked)',
        content: { 'application/json': { schema: AiSettingsSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(getSettingsRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const settings = await deps.aiRepo.getOrCreateSettings(auth.userId);
    return c.json(serializeSettings(settings, deps.config.jwtAccessSecret), 200);
  });

  const putSettingsRoute = createRoute({
    method: 'put',
    path: '/settings',
    operationId: 'updateAiSettings',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: UpdateAiSettingsRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Updated AI Assistant settings',
        content: { 'application/json': { schema: AiSettingsSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(putSettingsRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');
    const existing = await deps.aiRepo.getOrCreateSettings(auth.userId);
    const currentConfigs: StoredApiConfigs = decryptApiConfigs(
      existing.apiConfigsEncrypted,
      deps.config.jwtAccessSecret,
    );

    let configsDirty = false;
    if (body.apiGoogle) {
      configsDirty = true;
      currentConfigs.apiGoogle = {
        apiKey:
          body.apiGoogle.apiKey !== undefined
            ? body.apiGoogle.apiKey.trim()
            : currentConfigs.apiGoogle?.apiKey,
        model:
          body.apiGoogle.model !== undefined
            ? body.apiGoogle.model.trim()
            : currentConfigs.apiGoogle?.model,
      };
    }
    if (body.apiCompatible) {
      configsDirty = true;
      currentConfigs.apiCompatible = {
        apiKey:
          body.apiCompatible.apiKey !== undefined
            ? body.apiCompatible.apiKey.trim()
            : currentConfigs.apiCompatible?.apiKey,
        baseUrl:
          body.apiCompatible.baseUrl !== undefined
            ? body.apiCompatible.baseUrl.trim()
            : currentConfigs.apiCompatible?.baseUrl,
        model:
          body.apiCompatible.model !== undefined
            ? body.apiCompatible.model.trim()
            : currentConfigs.apiCompatible?.model,
      };
    }

    const updated = await deps.aiRepo.updateSettings(auth.userId, {
      ...(body.defaultProvider !== undefined ? { defaultProvider: body.defaultProvider } : {}),
      ...(body.defaultModel !== undefined ? { defaultModel: body.defaultModel } : {}),
      ...(body.fallbackProviders !== undefined
        ? { fallbackProviders: body.fallbackProviders as AiProviderId[] }
        : {}),
      ...(configsDirty
        ? { apiConfigsEncrypted: encryptApiConfigs(currentConfigs, deps.config.jwtAccessSecret) }
        : {}),
      ...(body.autoReviewOnIngest !== undefined
        ? { autoReviewOnIngest: body.autoReviewOnIngest }
        : {}),
      ...(body.autoCleanTitle !== undefined ? { autoCleanTitle: body.autoCleanTitle } : {}),
      ...(body.autoAssignPlaylists !== undefined
        ? { autoAssignPlaylists: body.autoAssignPlaylists }
        : {}),
      ...(body.dailyCronHour !== undefined ? { dailyCronHour: body.dailyCronHour } : {}),
      ...(body.timezone !== undefined ? { timezone: body.timezone } : {}),
    });

    if (body.dailyCronHour !== undefined || body.timezone !== undefined) {
      await deps.queues
        .syncDailyCuratorSchedule(updated.dailyCronHour, updated.timezone)
        .catch(() => {});
    }

    return c.json(serializeSettings(updated, deps.config.jwtAccessSecret), 200);
  });

  const testConnectionRoute = createRoute({
    method: 'post',
    path: '/test',
    operationId: 'testAiConnection',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: AiTestConnectionRequestSchema } },
        required: false,
      },
    },
    responses: {
      200: {
        description: 'Live provider connection probe result',
        content: { 'application/json': { schema: AiTestConnectionResponseSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(testConnectionRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = (await c.req.json().catch(() => ({}))) as {
      providerId?: AiProviderId;
      model?: string;
    };
    const settings = await deps.aiRepo.getOrCreateSettings(auth.userId);
    const apiConfigs = decryptApiConfigs(settings.apiConfigsEncrypted, deps.config.jwtAccessSecret);
    const result = await deps.providers.testConnection({
      defaultProvider: settings.defaultProvider,
      defaultModel: settings.defaultModel,
      fallbackProviders: settings.fallbackProviders,
      apiConfigs,
      providerOverride: body.providerId,
      modelOverride: body.model,
    });
    return c.json(result, 200);
  });

  // ==========================================================
  // 5.2 AI HOMEPAGE, CURATOR, REVIEWS, DAILY DIGEST & COMPLETION
  // ==========================================================
  const getAiHomeRoute = createRoute({
    method: 'get',
    path: '/home',
    operationId: 'getAiHome',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    responses: {
      200: {
        description: 'AI-curated time-aware Homepage shelves, spotlight and daily mixes',
        content: { 'application/json': { schema: AiHomeResponseSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(getAiHomeRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const mediaBaseUrl = deps.resolveMediaBaseUrl(c, deps.config);
    const home = await deps.curator.buildAiHome(auth.userId);

    return c.json(
      {
        currentSlot: home.currentSlot,
        slotLabel: home.slotLabel,
        aiActive: home.aiActive,
        spotlight: home.spotlight
          ? {
              ...home.spotlight,
              track: deps.serializeTrack(home.spotlight.track, deps.config, mediaBaseUrl),
            }
          : null,
        shelves: home.shelves.map((s) => ({
          id: s.id,
          title: s.title,
          subtitle: s.subtitle,
          slot: s.slot ?? null,
          tracks: s.tracks.map((t) => deps.serializeTrack(t, deps.config, mediaBaseUrl)),
        })),
        dailyMixes: home.dailyMixes.map(serializePlaylistSummary),
        digestSummary: home.digestSummary,
        digestHeadline: home.digestHeadline,
        pendingActionCount: home.pendingActionCount,
        pendingDiscoveryCount: home.pendingDiscoveryCount,
        completeness: home.completeness,
        pinnedTrackIds: home.pinnedTrackIds,
      },
      200,
    );
  });

  const trackFeedbackRoute = createRoute({
    method: 'post',
    path: '/tracks/{trackId}/feedback',
    operationId: 'sendAiTrackFeedback',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: {
      params: z.object({ trackId: z.coerce.number().int().positive() }),
      body: {
        content: { 'application/json': { schema: AiTrackFeedbackRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Updated track homepage pin / cooldown state',
        content: { 'application/json': { schema: AiTrackReviewSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Track not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(trackFeedbackRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { trackId } = c.req.valid('param');
    const { feedback } = c.req.valid('json');
    const updated = await deps.curator.applyTrackFeedback(auth.userId, trackId, feedback);
    if (!updated) return c.json({ code: 'NOT_FOUND', message: 'Track not found' }, 404);
    return c.json(serializeReview(updated), 200);
  });

  const getOverviewRoute = createRoute({
    method: 'get',
    path: '/overview',
    operationId: 'getAiOverview',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    responses: {
      200: {
        description:
          'AI Assistant dashboard: latest digest, daily mixes, pending actions, reviews & taste profile',
        content: { 'application/json': { schema: AiOverviewResponseSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(getOverviewRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const [
      settings,
      latestDigest,
      playlistsList,
      pendingActions,
      reviews,
      libraryRes,
      completeness,
    ] = await Promise.all([
      deps.aiRepo.getOrCreateSettings(auth.userId),
      deps.aiRepo.getLatestDailyDigest(auth.userId),
      deps.repo.listPlaylistsForViewer(auth.userId),
      deps.curator.listActivePendingActions(auth.userId),
      deps.aiRepo.listTrackReviews(auth.userId, 50),
      deps.repo.listTracks({ viewerUserId: auth.userId, onlyMine: true, page: 1, limit: 300 }),
      deps.curator.computeCompleteness(auth.userId),
    ]);

    const titleMap = new Map(libraryRes.items.map((t) => [t.id, t.title]));
    const dailyMixes = playlistsList
      .filter((p) => p.ownerId === auth.userId && p.isAiManaged)
      .map(serializePlaylistSummary);

    return c.json(
      {
        latestDigest: latestDigest ? serializeDigest(latestDigest) : null,
        dailyMixes,
        pendingActions: pendingActions.map(serializeAction),
        recentReviews: reviews.map((r) => serializeReview(r, titleMap.get(r.trackId))),
        tasteProfile: {
          topGenres: settings.tasteProfile.topGenres ?? [],
          topMoods: settings.tasteProfile.topMoods ?? [],
          topArtists: settings.tasteProfile.topArtists ?? [],
          preferredBpmRange: settings.tasteProfile.preferredBpmRange ?? null,
          listeningPeakSlot: settings.tasteProfile.listeningPeakSlot ?? null,
          summary: settings.tasteProfile.summary ?? null,
          updatedAt: settings.tasteProfile.updatedAt ?? null,
        },
        completeness,
        activeProvider: settings.defaultProvider,
      },
      200,
    );
  });

  const getTrackReviewRoute = createRoute({
    method: 'get',
    path: '/tracks/{trackId}/review',
    operationId: 'getAiTrackReview',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ trackId: z.coerce.number().int().positive() }) },
    responses: {
      200: {
        description: 'AI track review details',
        content: { 'application/json': { schema: AiTrackReviewSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Review not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(getTrackReviewRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { trackId } = c.req.valid('param');
    const track = await deps.repo.getTrackForViewer(trackId, auth.userId);
    if (!track) return c.json({ code: 'NOT_FOUND', message: 'Track not found' }, 404);
    const review = await deps.aiRepo.getTrackReview(trackId);
    if (!review) return c.json({ code: 'NOT_FOUND', message: 'AI review not generated yet' }, 404);
    return c.json(serializeReview(review, track.title), 200);
  });

  const runTrackReviewRoute = createRoute({
    method: 'post',
    path: '/tracks/{trackId}/review',
    operationId: 'runAiTrackReview',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ trackId: z.coerce.number().int().positive() }) },
    responses: {
      200: {
        description: 'Generated or refreshed AI review for a single track',
        content: { 'application/json': { schema: AiTrackReviewSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Track not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(runTrackReviewRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { trackId } = c.req.valid('param');
    const review = await deps.curator.reviewTrack(auth.userId, trackId);
    if (!review) return c.json({ code: 'NOT_FOUND', message: 'Track not found' }, 404);
    const track = await deps.repo.getTrackForViewer(trackId, auth.userId);
    return c.json(serializeReview(review, track?.title), 200);
  });

  const runDailyRoute = createRoute({
    method: 'post',
    path: '/daily/run',
    operationId: 'runAiDailyCurator',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    responses: {
      200: {
        description:
          'Executed Daily AI Curator (taste profile, priority scoring, Daily Mixes & digest)',
        content: { 'application/json': { schema: AiDailyDigestSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(runDailyRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const digest = await deps.curator.runDailyCurator(auth.userId);
    return c.json(serializeDigest(digest), 200);
  });

  const runCollectionCompleteRoute = createRoute({
    method: 'post',
    path: '/collection/complete',
    operationId: 'runAiCollectionComplete',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    responses: {
      200: {
        description:
          'Collection Completion Engine summary (artwork, synced lyrics, metadata & missing tracks)',
        content: { 'application/json': { schema: AiCollectionCompleteResponseSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(runCollectionCompleteRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const summary = await deps.curator.runCollectionCompletion(auth.userId);
    return c.json(summary, 200);
  });

  const applyActionRoute = createRoute({
    method: 'post',
    path: '/actions/{actionId}/apply',
    operationId: 'applyAiAction',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ actionId: z.coerce.number().int().positive() }) },
    responses: {
      200: {
        description: 'Applied pending AI suggestion action',
        content: { 'application/json': { schema: AiActionSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Action not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(applyActionRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { actionId } = c.req.valid('param');
    const resolved = await deps.curator.applyAction(auth.userId, actionId);
    if (!resolved) return c.json({ code: 'NOT_FOUND', message: 'Action not found' }, 404);
    return c.json(serializeAction(resolved), 200);
  });

  const dismissActionRoute = createRoute({
    method: 'post',
    path: '/actions/{actionId}/dismiss',
    operationId: 'dismissAiAction',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ actionId: z.coerce.number().int().positive() }) },
    responses: {
      200: {
        description: 'Dismissed pending AI action',
        content: { 'application/json': { schema: AiActionSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Action not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(dismissActionRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { actionId } = c.req.valid('param');
    const resolved = await deps.curator.dismissAction(auth.userId, actionId);
    if (!resolved) return c.json({ code: 'NOT_FOUND', message: 'Action not found' }, 404);
    return c.json(serializeAction(resolved), 200);
  });

  const resolveActionsBatchRoute = createRoute({
    method: 'post',
    path: '/actions/resolve-batch',
    operationId: 'resolveAiActionsBatch',
    tags: ['AiAssistant'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: AiActionBatchResolveRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Batch resolved pending AI hygiene actions (apply_safe or dismiss_all)',
        content: { 'application/json': { schema: AiActionBatchResolveResponseSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(resolveActionsBatchRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { mode } = c.req.valid('json');
    const result = await deps.curator.resolveActionsBatch(auth.userId, mode);
    return c.json(result, 200);
  });

  // ==========================================================
  // 5.3 AI DISCOVERY (SEED PICKER -> AUTO-SEARCH -> APPROVE INGEST)
  // ==========================================================
  const discoverySeedsRoute = createRoute({
    method: 'get',
    path: '/discovery/seeds',
    operationId: 'getAiDiscoverySeeds',
    tags: ['AiDiscovery'],
    security: [{ BearerAuth: [] }],
    request: {
      query: z.object({
        q: z.string().max(120).optional(),
        kind: z.enum(['artist', 'composer', 'mood']).optional(),
        limit: z.coerce.number().int().min(1).max(200).optional(),
      }),
    },
    responses: {
      200: {
        description: 'Curated DB catalog seeds + library artists for instant auto-suggestion',
        content: { 'application/json': { schema: AiDiscoverySeedsResponseSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(discoverySeedsRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { q, kind, limit } = c.req.valid('query');
    const seeds = await deps.curator.getDiscoverySeeds(auth.userId, {
      query: q,
      kind,
      limit: limit ?? 100,
    });
    return c.json(seeds, 200);
  });

  const createCatalogSeedRoute = createRoute({
    method: 'post',
    path: '/discovery/seeds',
    operationId: 'createAiCatalogSeed',
    tags: ['AiDiscovery'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: CreateCatalogSeedRequestSchema } },
        required: true,
      },
    },
    responses: {
      201: {
        description: 'Saved custom artist / composer / mood into music_catalog_seeds',
        content: { 'application/json': { schema: AiDiscoverySeedSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(createCatalogSeedRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');
    const saved = await deps.aiRepo.upsertCatalogSeed({
      kind: body.kind,
      name: body.name,
      subtitle: body.subtitle ?? null,
      aliases: body.aliases ?? [],
      popularity: 75,
      isCustom: true,
    });
    return c.json(
      {
        id: saved.id,
        seedType: saved.kind,
        value: saved.name,
        label: saved.name,
        subtitle: saved.subtitle,
        trackCount: 0,
        isCustom: saved.isCustom,
      },
      201,
    );
  });

  const discoveryRunRoute = createRoute({
    method: 'post',
    path: '/discovery/run',
    operationId: 'runAiDiscovery',
    tags: ['AiDiscovery'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: AiDiscoveryRunRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Discovered missing tracks with top 3 YouTube/SoundCloud candidates each',
        content: {
          'application/json': {
            schema: z.object({ items: z.array(AiDiscoveryItemSchema) }),
          },
        },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(discoveryRunRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');
    const items = await deps.curator.runDiscovery(auth.userId, body);
    return c.json({ items: items.map(serializeDiscoveryItem) }, 200);
  });

  const listDiscoveryItemsRoute = createRoute({
    method: 'get',
    path: '/discovery/items',
    operationId: 'listAiDiscoveryItems',
    tags: ['AiDiscovery'],
    security: [{ BearerAuth: [] }],
    request: {
      query: z.object({
        status: z.enum(['pending', 'approved', 'ingesting', 'ingested', 'dismissed']).optional(),
      }),
    },
    responses: {
      200: {
        description: 'Stored AI Discovery items awaiting approval or already ingested',
        content: {
          'application/json': {
            schema: z.object({ items: z.array(AiDiscoveryItemSchema) }),
          },
        },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(listDiscoveryItemsRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { status } = c.req.valid('query');
    const items = await deps.aiRepo.listDiscoveryItems(auth.userId, status);
    return c.json({ items: items.map(serializeDiscoveryItem) }, 200);
  });

  const approveDiscoveryItemRoute = createRoute({
    method: 'post',
    path: '/discovery/items/{itemId}/approve',
    operationId: 'approveAiDiscoveryItem',
    tags: ['AiDiscovery'],
    security: [{ BearerAuth: [] }],
    request: {
      params: z.object({ itemId: z.coerce.number().int().positive() }),
      body: {
        content: { 'application/json': { schema: AiDiscoveryApproveRequestSchema } },
        required: false,
      },
    },
    responses: {
      202: {
        description: 'Approved discovery suggestion and enqueued into ingest-fast pipeline',
        content: {
          'application/json': {
            schema: z.object({
              item: AiDiscoveryItemSchema,
              trackId: z.number().int(),
              jobId: z.string(),
            }),
          },
        },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Discovery item not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(approveDiscoveryItemRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { itemId } = c.req.valid('param');
    const body = (await c.req.json().catch(() => ({}))) as {
      candidateIndex?: number;
      targetPlaylistId?: number;
    };
    const result = await deps.curator.approveDiscoveryItem(auth.userId, itemId, body);
    if (!result) return c.json({ code: 'NOT_FOUND', message: 'Discovery item not found' }, 404);
    return c.json(
      {
        item: serializeDiscoveryItem(result.item),
        trackId: result.trackId,
        jobId: result.jobId,
      },
      202,
    );
  });

  const approveDiscoveryBatchRoute = createRoute({
    method: 'post',
    path: '/discovery/items/approve-batch',
    operationId: 'approveAiDiscoveryBatch',
    tags: ['AiDiscovery'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: AiDiscoveryBatchApproveRequestSchema } },
        required: true,
      },
    },
    responses: {
      202: {
        description: 'Batch approved discovery items and enqueued into ingest-fast',
        content: {
          'application/json': {
            schema: z.object({
              approvedCount: z.number().int(),
              results: z.array(
                z.object({
                  itemId: z.number().int(),
                  trackId: z.number().int(),
                  jobId: z.string(),
                }),
              ),
            }),
          },
        },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(approveDiscoveryBatchRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');
    const results: Array<{ itemId: number; trackId: number; jobId: string }> = [];
    for (const entry of body.items) {
      const res = await deps.curator.approveDiscoveryItem(auth.userId, entry.itemId, {
        candidateIndex: entry.candidateIndex,
        targetPlaylistId: body.targetPlaylistId,
      });
      if (res) {
        results.push({ itemId: entry.itemId, trackId: res.trackId, jobId: res.jobId });
      }
    }
    return c.json({ approvedCount: results.length, results }, 202);
  });

  const dismissDiscoveryItemRoute = createRoute({
    method: 'post',
    path: '/discovery/items/{itemId}/dismiss',
    operationId: 'dismissAiDiscoveryItem',
    tags: ['AiDiscovery'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ itemId: z.coerce.number().int().positive() }) },
    responses: {
      200: {
        description: 'Dismissed discovery suggestion so it will not be recommended again',
        content: { 'application/json': { schema: AiDiscoveryItemSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Discovery item not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(dismissDiscoveryItemRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { itemId } = c.req.valid('param');
    const item = await deps.curator.dismissDiscoveryItem(auth.userId, itemId);
    if (!item) return c.json({ code: 'NOT_FOUND', message: 'Discovery item not found' }, 404);
    return c.json(serializeDiscoveryItem(item), 200);
  });

  return router;
}
