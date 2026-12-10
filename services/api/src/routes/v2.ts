import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { OpenAPIHono, createRoute } from '@hono/zod-openapi';
import { normalizeExternalSourceUrl, parseLrc, scoreHarmonicTransition } from '@music/audio-core';
import { buildSignedMediaUrl } from '@music/audio-core/server';
import {
  AddPlaylistTrackRequestSchema,
  ApiErrorSchema,
  AuthSessionResponseSchema,
  ChangePasswordRequestSchema,
  CompleteUploadRequestSchema,
  CreateAutoMixRequestSchema,
  CreatePlaylistRequestSchema,
  CreateSmartPlaylistRequestSchema,
  IngestEnqueueResponseSchema,
  IngestLinkRequestSchema,
  LoginRequestSchema,
  LyricDocumentSchema,
  MixSummarySchema,
  PaginatedTracksResponseSchema,
  PlaybackSessionStateSchema,
  PlaylistDetailSchema,
  PlaylistSummarySchema,
  PresignUploadRequestSchema,
  PresignUploadResponseSchema,
  RecordPlayEventRequestSchema,
  RefreshTokenRequestSchema,
  RegisterRequestSchema,
  StreamPlaybackDescriptorSchema,
  TrackFacetsResponseSchema,
  TrackSourceLookupResponseSchema,
  TrackSummarySchema,
  UpdatePlaybackSessionRequestSchema,
  UpdateProfileRequestSchema,
  UpdateTrackRequestSchema,
  UpsertLyricRequestSchema,
  UserListeningStatsSchema,
  UserProfileSchema,
  z,
} from '@music/contracts';
import { streamSSE } from 'hono/streaming';
import type { ApiConfig } from '../config.js';
import { AiCuratorService } from '../lib/ai/curator.js';
import { AiProviderRegistry } from '../lib/ai/providers.js';
import type { QueueDispatcher } from '../lib/queues.js';
import type { RealtimeHub } from '../lib/realtime.js';
import type { StoragePresigner } from '../lib/s3.js';
import {
  type AccessTokenClaims,
  generateOpaqueRefreshToken,
  hashPassword,
  hashRefreshToken,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
} from '../lib/security.js';
import { type AiRepository, InMemoryAiRepository } from '../repositories/aiStore.js';
import type { MusicRepository, TrackRecord, UserEntity } from '../repositories/store.js';
import { createAiRouter } from './ai.js';

export interface AppDependencies {
  config: ApiConfig;
  repo: MusicRepository;
  queues: QueueDispatcher;
  storage: StoragePresigner;
  realtime: RealtimeHub;
  aiRepo?: AiRepository;
  aiProviders?: AiProviderRegistry;
  aiCurator?: AiCuratorService;
}

type HonoEnv = {
  Variables: {
    auth: AccessTokenClaims | null;
  };
};

type HeaderReader = {
  req: {
    header(name: string): string | undefined;
  };
};

function firstHeaderToken(raw: string | undefined): string | null {
  if (!raw) return null;
  const first = raw.split(',')[0]?.trim();
  return first ? first : null;
}

function isIpOrLoopbackHost(host: string): boolean {
  const bare = host
    .replace(/^\[|\]$/g, '')
    .replace(/:\d+$/, '')
    .toLowerCase();
  return bare === 'localhost' || /^(\d{1,3}\.){3}\d{1,3}$/.test(bare) || bare === '::1';
}

/**
 * Resolves the external origin (`https://music.example.com` or `http://<ip>:22795`)
 * that the caller actually reached, honoring upstream reverse proxies (Nginx, Cloudflare,
 * Traefik, Caddy) as well as browser Origin/Referer headers so HTTPS clients never suffer
 * mixed-content blocks on media or presigned upload URLs.
 */
function resolveRequestOrigin(c: HeaderReader, fallbackUrl: string): string | null {
  const host =
    firstHeaderToken(c.req.header('x-client-host')) ??
    firstHeaderToken(c.req.header('x-forwarded-host')) ??
    firstHeaderToken(c.req.header('host'));
  if (!host) return null;

  let proto: string | null = null;

  for (const candidate of [
    firstHeaderToken(c.req.header('x-client-proto')),
    firstHeaderToken(c.req.header('x-forwarded-proto')),
    firstHeaderToken(c.req.header('x-forwarded-scheme')),
  ]) {
    if (candidate === 'https' || candidate === 'http') {
      proto = candidate;
      break;
    }
  }

  if (!proto) {
    const cfVisitor = c.req.header('cf-visitor');
    if (cfVisitor?.includes('"https"')) {
      proto = 'https';
    }
  }

  const reqHostname = host.replace(/:\d+$/, '').toLowerCase();
  for (const refHeader of [c.req.header('origin'), c.req.header('referer')]) {
    if (!refHeader) continue;
    try {
      const refUrl = new URL(refHeader);
      if (refUrl.protocol === 'https:') {
        if (refUrl.hostname.toLowerCase() === reqHostname || isIpOrLoopbackHost(host)) {
          return refUrl.origin;
        }
      }
    } catch {
      // Ignore malformed Origin/Referer headers
    }
  }

  if (!proto) {
    try {
      proto = new URL(fallbackUrl).protocol.replace(':', '');
    } catch {
      proto = 'http';
    }
  }

  return `${proto}://${host}`;
}

function resolveMediaBaseUrl(c: HeaderReader, config: ApiConfig): string {
  const requestOrigin = resolveRequestOrigin(c, config.publicMediaUrl);
  if (!requestOrigin) return config.publicMediaUrl;
  try {
    const parsed = new URL(config.publicMediaUrl);
    const mediaPath = parsed.pathname.replace(/\/+$/, '') || '/media';
    return `${requestOrigin}${mediaPath}`;
  } catch {
    return `${requestOrigin}/media`;
  }
}

function resolveS3PublicEndpoint(c: HeaderReader, config: ApiConfig): string {
  const requestOrigin = resolveRequestOrigin(c, config.s3PublicEndpoint);
  if (!requestOrigin) return config.s3PublicEndpoint;
  try {
    const apiOrigin = new URL(config.publicApiUrl).origin;
    const s3Origin = new URL(config.s3PublicEndpoint).origin;
    // Only follow the incoming request origin when using the built-in single-port gateway
    if (apiOrigin === s3Origin) {
      return requestOrigin;
    }
  } catch {
    // Keep configured S3 endpoint when custom external bucket URL is set
  }
  return config.s3PublicEndpoint;
}

function signStaticMediaAssetUrl(
  objectKey: string | null | undefined,
  mediaBaseUrl: string,
  config: ApiConfig,
): string | null {
  if (!objectKey) return null;
  const cleanKey = objectKey.replace(/^\/+/, '');
  if (!cleanKey) return null;
  return buildSignedMediaUrl({
    baseUrl: mediaBaseUrl,
    objectPath: cleanKey,
    resourcePrefix: path.posix.dirname(cleanKey),
    secret: config.mediaSigningSecret,
    ttlSec: config.mediaUrlTtlSec,
    userId: null,
  }).url;
}

function serializeUser(u: UserEntity, config: ApiConfig, mediaBaseUrl = config.publicMediaUrl) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    displayName: u.displayName,
    avatarUrl: signStaticMediaAssetUrl(u.avatarKey, mediaBaseUrl, config),
    role: u.role,
    storageQuotaBytes: u.storageQuotaBytes,
    preferences: u.preferences,
    createdAt: u.createdAt.toISOString(),
  };
}

function serializeTrack(t: TrackRecord, config: ApiConfig, mediaBaseUrl = config.publicMediaUrl) {
  return {
    id: t.id,
    ownerId: t.ownerId,
    visibility: t.visibility,
    title: t.title,
    artists: t.artists,
    album: t.album
      ? {
          id: t.album.id,
          title: t.album.title,
          releaseYear: t.album.releaseYear,
          artworkUrl: signStaticMediaAssetUrl(t.album.artworkKey, mediaBaseUrl, config),
          blurhash: t.album.blurhash,
          isGaplessAlbum: t.album.isGaplessAlbum,
        }
      : null,
    genres: t.genres,
    releaseYear: t.releaseYear,
    durationMs: t.durationMs,
    status: t.status,
    analysisStatus: t.analysisStatus,
    sourceType: t.sourceType,
    artworkUrl: signStaticMediaAssetUrl(t.artworkKey, mediaBaseUrl, config),
    blurhash: t.blurhash,
    isFavorite: t.isFavorite,
    hasSyncedLyrics: t.hasSyncedLyrics,
    audioFeatures: t.audioFeatures
      ? {
          bpm: t.audioFeatures.bpm,
          musicalKey: t.audioFeatures.musicalKey,
          camelotKey: t.audioFeatures.camelotKey,
          loudnessLufs: t.audioFeatures.loudnessLufs,
          energy: t.audioFeatures.energy,
          introEndSec: t.audioFeatures.introEndSec,
          outroStartSec: t.audioFeatures.outroStartSec,
          waveformUrl: signStaticMediaAssetUrl(t.audioFeatures.waveformKey, mediaBaseUrl, config),
          hasStems: Boolean(t.audioFeatures.stemsPrefixKey),
        }
      : null,
    createdAt: t.createdAt.toISOString(),
  };
}

export function createV2Router(deps: AppDependencies) {
  const router = new OpenAPIHono<HonoEnv>();

  // Attach optional JWT claims on every request
  router.use('*', async (c, next) => {
    const header = c.req.header('authorization');
    const queryToken = c.req.query('access_token');
    const bearer = header?.startsWith('Bearer ') ? header.slice(7).trim() : queryToken;
    if (bearer) {
      const claims = await verifyAccessToken(bearer, deps.config.jwtAccessSecret);
      c.set('auth', claims);
    } else {
      c.set('auth', null);
    }
    await next();
  });

  // ==========================================================
  // 1. AUTH ROUTES
  // ==========================================================
  const registerRoute = createRoute({
    method: 'post',
    path: '/auth/register',
    operationId: 'registerUser',
    tags: ['Auth'],
    request: {
      body: { content: { 'application/json': { schema: RegisterRequestSchema } }, required: true },
    },
    responses: {
      201: {
        description: 'Registered and authenticated session',
        content: { 'application/json': { schema: AuthSessionResponseSchema } },
      },
      403: {
        description: 'Public registration is disabled in personal mode',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      409: {
        description: 'Email or username already exists',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(registerRoute, async (c) => {
    if (!deps.config.allowRegistration) {
      return c.json(
        {
          code: 'REGISTRATION_DISABLED',
          message:
            'Hệ thống cá nhân không mở đăng ký công khai. Vui lòng đăng nhập bằng tài khoản quản trị.',
        },
        403,
      );
    }

    const body = c.req.valid('json');
    const existingEmail = await deps.repo.findUserByLogin(body.email);
    const existingUsername = await deps.repo.findUserByLogin(body.username);
    if (existingEmail || existingUsername) {
      return c.json({ code: 'CONFLICT', message: 'Email or username is already registered' }, 409);
    }

    const passwordHash = await hashPassword(body.password);
    const user = await deps.repo.createUser({
      email: body.email,
      username: body.username,
      passwordHash,
      displayName: body.displayName,
    });

    const accessToken = await signAccessToken(
      { userId: user.id, username: user.username, role: user.role },
      deps.config.jwtAccessSecret,
      deps.config.jwtAccessExpiresSec,
    );
    const { rawToken, tokenHash } = generateOpaqueRefreshToken();
    await deps.repo.saveRefreshToken({
      userId: user.id,
      tokenHash,
      clientPlatform: 'ios',
      expiresAt: new Date(Date.now() + deps.config.refreshTokenTtlDays * 86_400_000),
    });

    return c.json(
      {
        user: serializeUser(user, deps.config),
        accessToken,
        refreshToken: rawToken,
        expiresInSec: deps.config.jwtAccessExpiresSec,
      },
      201,
    );
  });

  const loginRoute = createRoute({
    method: 'post',
    path: '/auth/login',
    operationId: 'loginUser',
    tags: ['Auth'],
    request: {
      body: { content: { 'application/json': { schema: LoginRequestSchema } }, required: true },
    },
    responses: {
      200: {
        description: 'Authenticated session with rotated refresh token',
        content: { 'application/json': { schema: AuthSessionResponseSchema } },
      },
      401: {
        description: 'Invalid credentials',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(loginRoute, async (c) => {
    const body = c.req.valid('json');
    const user = await deps.repo.findUserByLogin(body.emailOrUsername);
    if (!user || !user.isActive) {
      return c.json({ code: 'INVALID_CREDENTIALS', message: 'Invalid login or password' }, 401);
    }

    const valid = await verifyPassword(body.password, user.passwordHash);
    if (!valid) {
      return c.json({ code: 'INVALID_CREDENTIALS', message: 'Invalid login or password' }, 401);
    }

    const accessToken = await signAccessToken(
      { userId: user.id, username: user.username, role: user.role },
      deps.config.jwtAccessSecret,
      deps.config.jwtAccessExpiresSec,
    );
    const { rawToken, tokenHash } = generateOpaqueRefreshToken();
    await deps.repo.saveRefreshToken({
      userId: user.id,
      tokenHash,
      deviceName: body.deviceName,
      clientPlatform: body.clientPlatform,
      expiresAt: new Date(Date.now() + deps.config.refreshTokenTtlDays * 86_400_000),
    });

    return c.json(
      {
        user: serializeUser(user, deps.config),
        accessToken,
        refreshToken: rawToken,
        expiresInSec: deps.config.jwtAccessExpiresSec,
      },
      200,
    );
  });

  const refreshRoute = createRoute({
    method: 'post',
    path: '/auth/refresh',
    operationId: 'refreshSession',
    tags: ['Auth'],
    request: {
      body: {
        content: { 'application/json': { schema: RefreshTokenRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Rotated access & refresh tokens',
        content: { 'application/json': { schema: AuthSessionResponseSchema } },
      },
      401: {
        description: 'Expired or revoked refresh token',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(refreshRoute, async (c) => {
    const { refreshToken } = c.req.valid('json');
    const consumed = await deps.repo.consumeRefreshToken(hashRefreshToken(refreshToken));
    if (!consumed) {
      return c.json(
        { code: 'INVALID_REFRESH_TOKEN', message: 'Refresh token is invalid or expired' },
        401,
      );
    }

    const user = await deps.repo.findUserById(consumed.userId);
    if (!user || !user.isActive) {
      return c.json({ code: 'UNAUTHORIZED', message: 'User account inactive' }, 401);
    }

    const accessToken = await signAccessToken(
      { userId: user.id, username: user.username, role: user.role },
      deps.config.jwtAccessSecret,
      deps.config.jwtAccessExpiresSec,
    );
    const rotated = generateOpaqueRefreshToken();
    await deps.repo.saveRefreshToken({
      userId: user.id,
      tokenHash: rotated.tokenHash,
      deviceName: consumed.deviceName ?? undefined,
      clientPlatform: consumed.clientPlatform,
      expiresAt: new Date(Date.now() + deps.config.refreshTokenTtlDays * 86_400_000),
    });

    return c.json(
      {
        user: serializeUser(user, deps.config),
        accessToken,
        refreshToken: rotated.rawToken,
        expiresInSec: deps.config.jwtAccessExpiresSec,
      },
      200,
    );
  });

  const meRoute = createRoute({
    method: 'get',
    path: '/auth/me',
    operationId: 'getCurrentUser',
    tags: ['Auth'],
    security: [{ BearerAuth: [] }],
    responses: {
      200: {
        description: 'Current user profile',
        content: { 'application/json': { schema: UserProfileSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(meRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const user = await deps.repo.findUserById(auth.userId);
    if (!user) return c.json({ code: 'UNAUTHORIZED', message: 'User not found' }, 401);
    return c.json(serializeUser(user, deps.config), 200);
  });

  const updateMeRoute = createRoute({
    method: 'patch',
    path: '/auth/me',
    operationId: 'updateCurrentUser',
    tags: ['Auth'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: UpdateProfileRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Updated user profile and audio preferences',
        content: { 'application/json': { schema: UserProfileSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(updateMeRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const updated = await deps.repo.updateUserProfile(auth.userId, c.req.valid('json'));
    if (!updated) return c.json({ code: 'UNAUTHORIZED', message: 'User not found' }, 401);
    return c.json(serializeUser(updated, deps.config), 200);
  });

  const changePasswordRoute = createRoute({
    method: 'put',
    path: '/auth/password',
    operationId: 'changePassword',
    tags: ['Auth'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: ChangePasswordRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Password updated and fresh session tokens issued',
        content: { 'application/json': { schema: AuthSessionResponseSchema } },
      },
      400: {
        description: 'Invalid current password or weak new password',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(changePasswordRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);

    const { currentPassword, newPassword } = c.req.valid('json');
    const user = await deps.repo.findUserById(auth.userId);
    if (!user || !user.isActive) {
      return c.json({ code: 'UNAUTHORIZED', message: 'User not found' }, 401);
    }

    const validCurrent = await verifyPassword(currentPassword, user.passwordHash);
    if (!validCurrent) {
      return c.json(
        { code: 'INVALID_CURRENT_PASSWORD', message: 'Mật khẩu hiện tại không chính xác.' },
        400,
      );
    }

    if (currentPassword === newPassword) {
      return c.json(
        { code: 'SAME_PASSWORD', message: 'Mật khẩu mới phải khác mật khẩu hiện tại.' },
        400,
      );
    }

    const newHash = await hashPassword(newPassword);
    await deps.repo.updateUserPassword(user.id, newHash);
    await deps.repo.revokeAllUserRefreshTokens(user.id);

    const accessToken = await signAccessToken(
      { userId: user.id, username: user.username, role: user.role },
      deps.config.jwtAccessSecret,
      deps.config.jwtAccessExpiresSec,
    );
    const { rawToken, tokenHash } = generateOpaqueRefreshToken();
    await deps.repo.saveRefreshToken({
      userId: user.id,
      tokenHash,
      clientPlatform: 'web',
      expiresAt: new Date(Date.now() + deps.config.refreshTokenTtlDays * 86_400_000),
    });

    return c.json(
      {
        user: serializeUser(user, deps.config),
        accessToken,
        refreshToken: rawToken,
        expiresInSec: deps.config.jwtAccessExpiresSec,
      },
      200,
    );
  });

  // ==========================================================
  // 2. TRACKS, APPLE CMAF STREAMING, RADIO & SYNCED LYRICS
  // ==========================================================
  const listTracksRoute = createRoute({
    method: 'get',
    path: '/tracks',
    operationId: 'listTracks',
    tags: ['Tracks'],
    request: {
      query: z.object({
        query: z.string().optional(),
        minBpm: z.coerce.number().optional(),
        maxBpm: z.coerce.number().optional(),
        camelotKey: z.string().optional(),
        artistId: z.coerce.number().int().positive().optional(),
        albumId: z.coerce
          .number()
          .int()
          .min(0)
          .describe('Use 0 for tracks without an album')
          .optional(),
        genre: z.string().min(1).max(128).optional(),
        sort: z.enum(['newest', 'title']).optional(),
        scope: z.enum(['favorites', 'processing']).optional(),
        onlyMine: z
          .enum(['true', 'false'])
          .optional()
          .transform((v) => v === 'true'),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(30),
      }),
    },
    responses: {
      200: {
        description: 'Paginated catalog visible to current user',
        content: { 'application/json': { schema: PaginatedTracksResponseSchema } },
      },
    },
  });

  router.openapi(listTracksRoute, async (c) => {
    const auth = c.get('auth');
    const q = c.req.valid('query');
    const result = await deps.repo.listTracks({ ...q, viewerUserId: auth?.userId ?? null });
    const mediaBaseUrl = resolveMediaBaseUrl(c, deps.config);
    return c.json(
      {
        items: result.items.map((t) => serializeTrack(t, deps.config, mediaBaseUrl)),
        total: result.total,
        page: q.page,
        limit: q.limit,
      },
      200,
    );
  });

  const listTrackFacetsRoute = createRoute({
    method: 'get',
    path: '/tracks/facets',
    operationId: 'listTrackFacets',
    tags: ['Tracks'],
    responses: {
      200: {
        description:
          'Artists, albums and genres associated with tracks visible to the current user',
        content: { 'application/json': { schema: TrackFacetsResponseSchema } },
      },
    },
  });

  router.openapi(listTrackFacetsRoute, async (c) =>
    c.json(await deps.repo.listTrackFacets(c.get('auth')?.userId ?? null), 200),
  );

  const lookupTrackRoute = createRoute({
    method: 'get',
    path: '/tracks/lookup',
    operationId: 'lookupTrackBySourceUrl',
    tags: ['Tracks'],
    request: {
      query: z.object({
        url: z.string().min(1),
      }),
    },
    responses: {
      200: {
        description: 'Checks whether an external URL already exists in the user library',
        content: { 'application/json': { schema: TrackSourceLookupResponseSchema } },
      },
    },
  });

  router.openapi(lookupTrackRoute, async (c) => {
    const auth = c.get('auth');
    const { url } = c.req.valid('query');
    const normalized = normalizeExternalSourceUrl(url);
    const existing = auth
      ? await deps.repo.findTrackBySourceRef(normalized.canonicalRef, auth.userId)
      : null;
    return c.json(
      {
        exists: Boolean(existing),
        provider: normalized.provider,
        canonicalRef: normalized.canonicalRef,
        track: existing ? serializeTrack(existing, deps.config) : null,
      },
      200,
    );
  });

  const getTrackRoute = createRoute({
    method: 'get',
    path: '/tracks/{trackId}',
    operationId: 'getTrackById',
    tags: ['Tracks'],
    request: {
      params: z.object({ trackId: z.coerce.number().int().positive() }),
    },
    responses: {
      200: {
        description: 'Track detail',
        content: { 'application/json': { schema: TrackSummarySchema } },
      },
      404: {
        description: 'Track not found or private to another user',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(getTrackRoute, async (c) => {
    const auth = c.get('auth');
    const { trackId } = c.req.valid('param');
    const track = await deps.repo.getTrackForViewer(trackId, auth?.userId ?? null);
    if (!track) {
      return c.json({ code: 'NOT_FOUND', message: 'Track not found' }, 404);
    }
    return c.json(serializeTrack(track, deps.config, resolveMediaBaseUrl(c, deps.config)), 200);
  });

  const updateTrackRoute = createRoute({
    method: 'patch',
    path: '/tracks/{trackId}',
    operationId: 'updateTrack',
    tags: ['Tracks'],
    security: [{ BearerAuth: [] }],
    request: {
      params: z.object({ trackId: z.coerce.number().int().positive() }),
      body: {
        content: { 'application/json': { schema: UpdateTrackRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Updated track metadata',
        content: { 'application/json': { schema: TrackSummarySchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Track not found or not owned by current user',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(updateTrackRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { trackId } = c.req.valid('param');
    const body = c.req.valid('json');
    const updated = await deps.repo.updateTrackMetadata(trackId, auth.userId, {
      title: body.title,
    });
    if (!updated) {
      return c.json({ code: 'NOT_FOUND', message: 'Track not found' }, 404);
    }
    return c.json(serializeTrack(updated, deps.config, resolveMediaBaseUrl(c, deps.config)), 200);
  });

  const deleteTrackRoute = createRoute({
    method: 'delete',
    path: '/tracks/{trackId}',
    operationId: 'deleteTrack',
    tags: ['Tracks'],
    security: [{ BearerAuth: [] }],
    request: {
      params: z.object({ trackId: z.coerce.number().int().positive() }),
    },
    responses: {
      200: {
        description: 'Track permanently deleted from library and object storage',
        content: {
          'application/json': {
            schema: z.object({ deleted: z.literal(true), trackId: z.number().int() }),
          },
        },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Track not found or not owned by current user',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(deleteTrackRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { trackId } = c.req.valid('param');

    const deleted = await deps.repo.deleteTrack(trackId, auth.userId);
    if (!deleted) {
      return c.json({ code: 'NOT_FOUND', message: 'Track not found' }, 404);
    }

    // Best-effort S3 media cleanup so storage quota is reclaimed immediately
    const cleanupTasks: Array<Promise<unknown>> = [
      deps.storage.deletePrefix(`audio/master/${trackId}/`),
      deps.storage.deletePrefix(`audio/cmaf/${trackId}/`),
      deps.storage.deletePrefix(`waveform/${trackId}/`),
      deps.storage.deletePrefix(`artwork/${trackId}/`),
    ];
    if (deleted.masterKey) cleanupTasks.push(deps.storage.deleteObject(deleted.masterKey));
    if (deleted.losslessKey) cleanupTasks.push(deps.storage.deleteObject(deleted.losslessKey));
    if (deleted.artworkKey) cleanupTasks.push(deps.storage.deleteObject(deleted.artworkKey));
    await Promise.allSettled(cleanupTasks);

    return c.json({ deleted: true as const, trackId }, 200);
  });

  const streamTrackRoute = createRoute({
    method: 'get',
    path: '/tracks/{trackId}/stream',
    operationId: 'getTrackStream',
    tags: ['Tracks'],
    security: [{ BearerAuth: [] }],
    request: {
      params: z.object({ trackId: z.coerce.number().int().positive() }),
    },
    responses: {
      200: {
        description: 'HMAC-signed Apple CMAF HLS URL + optional Hi-Res Lossless URL',
        content: { 'application/json': { schema: StreamPlaybackDescriptorSchema } },
      },
      404: {
        description: 'Track not found or not ready for streaming',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(streamTrackRoute, async (c) => {
    const auth = c.get('auth');
    const { trackId } = c.req.valid('param');
    const track = await deps.repo.getTrackForViewer(trackId, auth?.userId ?? null);
    if (!track || track.status !== 'ready' || !track.hlsCmafMasterKey) {
      return c.json({ code: 'STREAM_NOT_READY', message: 'Track stream is not ready' }, 404);
    }

    const mediaBaseUrl = resolveMediaBaseUrl(c, deps.config);

    const prefix = path.posix.dirname(track.hlsCmafMasterKey);
    const signedHls = buildSignedMediaUrl({
      baseUrl: mediaBaseUrl,
      objectPath: track.hlsCmafMasterKey,
      resourcePrefix: prefix,
      secret: deps.config.mediaSigningSecret,
      ttlSec: deps.config.mediaUrlTtlSec,
      userId: auth?.userId ?? null,
    });

    const signedLossless = track.losslessKey
      ? buildSignedMediaUrl({
          baseUrl: mediaBaseUrl,
          objectPath: track.losslessKey,
          resourcePrefix: track.losslessKey,
          secret: deps.config.mediaSigningSecret,
          ttlSec: deps.config.mediaUrlTtlSec,
          userId: auth?.userId ?? null,
        }).url
      : null;

    return c.json(
      {
        trackId: track.id,
        protocol: 'hls_cmaf' as const,
        hlsMasterUrl: signedHls.url,
        losslessDirectUrl: signedLossless,
        expiresAt: signedHls.expiresAt,
        loudnessLufs: track.audioFeatures?.loudnessLufs ?? null,
        isGaplessAlbum: track.isGaplessAlbum,
      },
      200,
    );
  });

  const trackRadioRoute = createRoute({
    method: 'get',
    path: '/tracks/{trackId}/radio',
    operationId: 'getTrackRadio',
    tags: ['Tracks'],
    request: {
      params: z.object({ trackId: z.coerce.number().int().positive() }),
      query: z.object({ limit: z.coerce.number().int().min(1).max(50).default(15) }),
    },
    responses: {
      200: {
        description: 'Sonically similar tracks powered by pgvector & Camelot harmony',
        content: {
          'application/json': {
            schema: z.object({ items: z.array(TrackSummarySchema) }).openapi('TrackRadioResponse'),
          },
        },
      },
    },
  });

  router.openapi(trackRadioRoute, async (c) => {
    const auth = c.get('auth');
    const { trackId } = c.req.valid('param');
    const { limit } = c.req.valid('query');
    const similar = await deps.repo.getTrackRadio(trackId, auth?.userId ?? null, limit);
    return c.json({ items: similar.map((t) => serializeTrack(t, deps.config)) }, 200);
  });

  const getLyricsRoute = createRoute({
    method: 'get',
    path: '/tracks/{trackId}/lyrics',
    operationId: 'getTrackLyrics',
    tags: ['Tracks'],
    request: {
      params: z.object({ trackId: z.coerce.number().int().positive() }),
      query: z.object({ lang: z.string().optional() }),
    },
    responses: {
      200: {
        description: 'Parsed synced LRC & plain lyrics ready for Apple Music-style Sing UI',
        content: { 'application/json': { schema: LyricDocumentSchema } },
      },
      404: {
        description: 'Lyrics not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(getLyricsRoute, async (c) => {
    const auth = c.get('auth');
    const { trackId } = c.req.valid('param');
    const { lang } = c.req.valid('query');
    const track = await deps.repo.getTrackForViewer(trackId, auth?.userId ?? null);
    if (!track) return c.json({ code: 'NOT_FOUND', message: 'Track not found' }, 404);

    const doc = await deps.repo.getLyrics(trackId, lang);
    if (!doc) return c.json({ code: 'LYRICS_NOT_FOUND', message: 'No lyrics available' }, 404);

    const lines = doc.lrcContent ? parseLrc(doc.lrcContent).lines : [];
    return c.json(
      {
        trackId: doc.trackId,
        language: doc.language,
        isSynced: doc.isSynced,
        source: doc.source,
        plainText: doc.plainText,
        lrcContent: doc.lrcContent,
        lines,
        updatedAt: doc.updatedAt.toISOString(),
      },
      200,
    );
  });

  const putLyricsRoute = createRoute({
    method: 'put',
    path: '/tracks/{trackId}/lyrics',
    operationId: 'upsertTrackLyrics',
    tags: ['Tracks'],
    security: [{ BearerAuth: [] }],
    request: {
      params: z.object({ trackId: z.coerce.number().int().positive() }),
      body: {
        content: { 'application/json': { schema: UpsertLyricRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Saved lyrics document',
        content: { 'application/json': { schema: LyricDocumentSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      403: {
        description: 'Forbidden',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(putLyricsRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { trackId } = c.req.valid('param');
    const track = await deps.repo.getTrackForViewer(trackId, auth.userId);
    if (!track || track.ownerId !== auth.userId) {
      return c.json({ code: 'FORBIDDEN', message: 'Only the track owner can edit lyrics' }, 403);
    }

    const body = c.req.valid('json');
    const saved = await deps.repo.upsertLyrics({
      trackId,
      language: body.language,
      lrcContent: body.lrcContent,
      plainText: body.plainText,
      source: body.source,
    });
    const lines = saved.lrcContent ? parseLrc(saved.lrcContent).lines : [];
    return c.json(
      {
        trackId: saved.trackId,
        language: saved.language,
        isSynced: saved.isSynced,
        source: saved.source,
        plainText: saved.plainText,
        lrcContent: saved.lrcContent,
        lines,
        updatedAt: saved.updatedAt.toISOString(),
      },
      200,
    );
  });

  // ==========================================================
  // 3. TWO-STAGE FAST INGEST (Direct S3 Presign + Link Capture)
  // ==========================================================
  const presignUploadRoute = createRoute({
    method: 'post',
    path: '/ingest/presign',
    operationId: 'presignTrackUpload',
    tags: ['Ingest'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: PresignUploadRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Presigned S3 PUT URL or instant SHA-256 deduplicated track',
        content: { 'application/json': { schema: PresignUploadResponseSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(presignUploadRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');

    // Instant 0.2s content-hash deduplication
    if (body.contentHashSha256) {
      const existing = await deps.repo.findTrackByContentHash(body.contentHashSha256, auth.userId);
      if (existing && existing.status === 'ready') {
        return c.json(
          {
            deduplicated: true,
            trackId: existing.id,
            uploadUrl: null,
            objectKey: null,
            expiresInSec: null,
          },
          200,
        );
      }
    }

    const cleanExt = (path.extname(body.fileName) || '.audio').replace(/[^a-zA-Z0-9.]/g, '');
    const track = await deps.repo.createTrack({
      ownerId: auth.userId,
      visibility: body.visibility,
      title: body.title ?? path.basename(body.fileName, path.extname(body.fileName)),
      status: 'uploading',
      sourceType: 'upload',
      contentHashSha256: body.contentHashSha256 ?? null,
      fileSizeBytes: body.fileSizeBytes,
    });

    const objectKey = `audio/master/${track.id}/${randomUUID()}${cleanExt}`;
    const presigned = await deps.storage.presignUploadPut({
      objectKey,
      contentType: body.mimeType,
      contentLength: body.fileSizeBytes,
      publicEndpoint: resolveS3PublicEndpoint(c, deps.config),
    });

    return c.json(
      {
        deduplicated: false,
        trackId: track.id,
        uploadUrl: presigned.uploadUrl,
        objectKey,
        expiresInSec: presigned.expiresInSec,
      },
      200,
    );
  });

  const completeUploadRoute = createRoute({
    method: 'post',
    path: '/ingest/complete',
    operationId: 'completeTrackUpload',
    tags: ['Ingest'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: CompleteUploadRequestSchema } },
        required: true,
      },
    },
    responses: {
      202: {
        description: 'Enqueued into high-priority ingest-fast BullMQ queue',
        content: { 'application/json': { schema: IngestEnqueueResponseSchema } },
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

  router.openapi(completeUploadRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');

    const updated = await deps.repo.markTrackQueuedAfterUpload(
      body.trackId,
      auth.userId,
      body.objectKey,
    );
    if (!updated) {
      return c.json({ code: 'NOT_FOUND', message: 'Track shell not found' }, 404);
    }

    const jobId = await deps.queues.enqueueIngestFast({
      trackId: updated.id,
      ownerId: auth.userId,
      mode: 's3_upload',
      objectKey: body.objectKey,
    });

    await deps.realtime.publish(auth.userId, 'track.queued', {
      trackId: updated.id,
      jobId,
      title: updated.title,
    });

    return c.json(
      {
        trackId: updated.id,
        jobId,
        queue: 'ingest-fast' as const,
        status: 'queued' as const,
      },
      202,
    );
  });

  const ingestLinkRoute = createRoute({
    method: 'post',
    path: '/ingest/link',
    operationId: 'ingestExternalLink',
    tags: ['Ingest'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: IngestLinkRequestSchema } },
        required: true,
      },
    },
    responses: {
      202: {
        description: 'External link normalized and queued into ingest-fast',
        content: { 'application/json': { schema: IngestEnqueueResponseSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(ingestLinkRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');
    const normalized = normalizeExternalSourceUrl(body.url);

    const existing = await deps.repo.findTrackBySourceRef(normalized.canonicalRef, auth.userId);
    if (existing && existing.status === 'ready') {
      if (body.targetPlaylistId) {
        await deps.repo.addTrackToPlaylist(body.targetPlaylistId, auth.userId, existing.id);
      }
      return c.json(
        {
          trackId: existing.id,
          jobId: 'existing',
          queue: 'ingest-fast' as const,
          status: 'already_ready' as const,
          provider: normalized.provider,
        },
        202,
      );
    }

    const track = await deps.repo.createTrack({
      ownerId: auth.userId,
      visibility: body.visibility,
      title: body.title ?? normalized.normalizedUrl,
      status: 'queued',
      sourceType: normalized.provider,
      sourceUrl: normalized.normalizedUrl,
      sourceRef: normalized.canonicalRef,
    });

    if (body.targetPlaylistId) {
      await deps.repo.addTrackToPlaylist(body.targetPlaylistId, auth.userId, track.id);
    }

    const jobId = await deps.queues.enqueueIngestFast({
      trackId: track.id,
      ownerId: auth.userId,
      mode: 'external_link',
      sourceUrl: normalized.normalizedUrl,
      provider: normalized.provider,
      targetPlaylistId: body.targetPlaylistId,
    });

    await deps.realtime.publish(auth.userId, 'track.queued', {
      trackId: track.id,
      jobId,
      provider: normalized.provider,
    });

    return c.json(
      {
        trackId: track.id,
        jobId,
        queue: 'ingest-fast' as const,
        status: 'queued' as const,
        provider: normalized.provider,
      },
      202,
    );
  });

  // ==========================================================
  // 4. PLAYLISTS & SMART PLAYLISTS (MULTI-USER ISOLATED)
  // ==========================================================
  const listPlaylistsRoute = createRoute({
    method: 'get',
    path: '/playlists',
    operationId: 'listPlaylists',
    tags: ['Playlists'],
    responses: {
      200: {
        description: 'Playlists owned by or shared with current user',
        content: {
          'application/json': {
            schema: z
              .object({ items: z.array(PlaylistSummarySchema) })
              .openapi('PlaylistListResponse'),
          },
        },
      },
    },
  });

  router.openapi(listPlaylistsRoute, async (c) => {
    const auth = c.get('auth');
    const items = await deps.repo.listPlaylistsForViewer(auth?.userId ?? null);
    return c.json(
      {
        items: items.map((p) => ({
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
        })),
      },
      200,
    );
  });

  const createPlaylistRoute = createRoute({
    method: 'post',
    path: '/playlists',
    operationId: 'createPlaylist',
    tags: ['Playlists'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: CreatePlaylistRequestSchema } },
        required: true,
      },
    },
    responses: {
      201: {
        description: 'Created playlist owned by current user',
        content: { 'application/json': { schema: PlaylistSummarySchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(createPlaylistRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');
    const created = await deps.repo.createPlaylist({
      ownerId: auth.userId,
      title: body.title,
      description: body.description,
      visibility: body.visibility,
    });
    return c.json(
      {
        id: created.id,
        ownerId: created.ownerId,
        visibility: created.visibility,
        title: created.title,
        description: created.description,
        coverUrl: null,
        blurhash: null,
        trackCount: 0,
        isAiManaged: false,
        aiSlug: null,
        updatedAt: created.updatedAt.toISOString(),
      },
      201,
    );
  });

  const createSmartPlaylistRoute = createRoute({
    method: 'post',
    path: '/playlists/smart',
    operationId: 'createSmartPlaylist',
    tags: ['Playlists'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: CreateSmartPlaylistRequestSchema } },
        required: true,
      },
    },
    responses: {
      201: {
        description: 'Created dynamic Smart Playlist and evaluated matching tracks',
        content: {
          'application/json': {
            schema: z
              .object({
                id: z.number().int(),
                title: z.string(),
                tracks: z.array(TrackSummarySchema),
              })
              .openapi('SmartPlaylistEvaluationResponse'),
          },
        },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(createSmartPlaylistRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');
    const result = await deps.repo.createSmartPlaylist({
      ownerId: auth.userId,
      title: body.title,
      description: body.description,
      rules: body.rules,
    });
    return c.json(
      {
        id: result.id,
        title: result.title,
        tracks: result.tracks.map((t) => serializeTrack(t, deps.config)),
      },
      201,
    );
  });

  const getPlaylistDetailRoute = createRoute({
    method: 'get',
    path: '/playlists/{playlistId}',
    operationId: 'getPlaylistDetail',
    tags: ['Playlists'],
    request: {
      params: z.object({ playlistId: z.coerce.number().int().positive() }),
    },
    responses: {
      200: {
        description: 'Playlist metadata and ordered tracks',
        content: { 'application/json': { schema: PlaylistDetailSchema } },
      },
      404: {
        description: 'Playlist not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(getPlaylistDetailRoute, async (c) => {
    const auth = c.get('auth');
    const { playlistId } = c.req.valid('param');
    const detail = await deps.repo.getPlaylistDetailForViewer(playlistId, auth?.userId ?? null);
    if (!detail) return c.json({ code: 'NOT_FOUND', message: 'Playlist not found' }, 404);
    return c.json(
      {
        playlist: {
          id: detail.playlist.id,
          ownerId: detail.playlist.ownerId,
          visibility: detail.playlist.visibility,
          title: detail.playlist.title,
          description: detail.playlist.description,
          coverUrl: null,
          blurhash: null,
          trackCount: detail.playlist.trackCount,
          isAiManaged: detail.playlist.isAiManaged,
          aiSlug: detail.playlist.aiSlug,
          updatedAt: detail.playlist.updatedAt.toISOString(),
        },
        tracks: detail.tracks.map((t) =>
          serializeTrack(t, deps.config, resolveMediaBaseUrl(c, deps.config)),
        ),
      },
      200,
    );
  });

  const addPlaylistTrackRoute = createRoute({
    method: 'post',
    path: '/playlists/{playlistId}/tracks',
    operationId: 'addTrackToPlaylist',
    tags: ['Playlists'],
    security: [{ BearerAuth: [] }],
    request: {
      params: z.object({ playlistId: z.coerce.number().int().positive() }),
      body: {
        content: { 'application/json': { schema: AddPlaylistTrackRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Updated playlist detail',
        content: { 'application/json': { schema: PlaylistDetailSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Playlist not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(addPlaylistTrackRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { playlistId } = c.req.valid('param');
    const { trackId } = c.req.valid('json');
    const ok = await deps.repo.addTrackToPlaylist(playlistId, auth.userId, trackId);
    if (!ok) return c.json({ code: 'NOT_FOUND', message: 'Playlist not found' }, 404);
    const detail = await deps.repo.getPlaylistDetailForViewer(playlistId, auth.userId);
    if (!detail) return c.json({ code: 'NOT_FOUND', message: 'Playlist not found' }, 404);
    return c.json(
      {
        playlist: {
          id: detail.playlist.id,
          ownerId: detail.playlist.ownerId,
          visibility: detail.playlist.visibility,
          title: detail.playlist.title,
          description: detail.playlist.description,
          coverUrl: null,
          blurhash: null,
          trackCount: detail.playlist.trackCount,
          isAiManaged: detail.playlist.isAiManaged,
          aiSlug: detail.playlist.aiSlug,
          updatedAt: detail.playlist.updatedAt.toISOString(),
        },
        tracks: detail.tracks.map((t) => serializeTrack(t, deps.config)),
      },
      200,
    );
  });

  const removePlaylistTrackRoute = createRoute({
    method: 'delete',
    path: '/playlists/{playlistId}/tracks/{trackId}',
    operationId: 'removeTrackFromPlaylist',
    tags: ['Playlists'],
    security: [{ BearerAuth: [] }],
    request: {
      params: z.object({
        playlistId: z.coerce.number().int().positive(),
        trackId: z.coerce.number().int().positive(),
      }),
    },
    responses: {
      200: {
        description: 'Removed track from playlist',
        content: { 'application/json': { schema: z.object({ removed: z.literal(true) }) } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Playlist not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(removePlaylistTrackRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { playlistId, trackId } = c.req.valid('param');
    const ok = await deps.repo.removeTrackFromPlaylist(playlistId, auth.userId, trackId);
    if (!ok) return c.json({ code: 'NOT_FOUND', message: 'Playlist not found' }, 404);
    return c.json({ removed: true as const }, 200);
  });

  const deletePlaylistRoute = createRoute({
    method: 'delete',
    path: '/playlists/{playlistId}',
    operationId: 'deletePlaylist',
    tags: ['Playlists'],
    security: [{ BearerAuth: [] }],
    request: {
      params: z.object({ playlistId: z.coerce.number().int().positive() }),
    },
    responses: {
      200: {
        description: 'Deleted playlist',
        content: { 'application/json': { schema: z.object({ deleted: z.literal(true) }) } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      404: {
        description: 'Playlist not found',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(deletePlaylistRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { playlistId } = c.req.valid('param');
    const ok = await deps.repo.deletePlaylist(playlistId, auth.userId);
    if (!ok) return c.json({ code: 'NOT_FOUND', message: 'Playlist not found' }, 404);
    return c.json({ deleted: true as const }, 200);
  });

  // ==========================================================
  // 5. PERSONAL LIBRARY & CROSS-DEVICE HANDOFF (iOS <-> Web)
  // ==========================================================
  const listFavoritesRoute = createRoute({
    method: 'get',
    path: '/me/favorites',
    operationId: 'listFavoriteTracks',
    tags: ['PersonalLibrary'],
    security: [{ BearerAuth: [] }],
    responses: {
      200: {
        description: "Current user's favorite tracks",
        content: {
          'application/json': {
            schema: z
              .object({ items: z.array(TrackSummarySchema) })
              .openapi('FavoriteTracksResponse'),
          },
        },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(listFavoritesRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const items = await deps.repo.listFavorites(auth.userId);
    const mediaBaseUrl = resolveMediaBaseUrl(c, deps.config);
    return c.json({ items: items.map((t) => serializeTrack(t, deps.config, mediaBaseUrl)) }, 200);
  });

  const listeningStatsRoute = createRoute({
    method: 'get',
    path: '/me/stats',
    operationId: 'getListeningStats',
    tags: ['PersonalLibrary'],
    security: [{ BearerAuth: [] }],
    responses: {
      200: {
        description: "Current user's personal listening analytics & recent tracks",
        content: { 'application/json': { schema: UserListeningStatsSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(listeningStatsRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const stats = await deps.repo.getUserListeningStats(auth.userId);
    const mediaBaseUrl = resolveMediaBaseUrl(c, deps.config);
    return c.json(
      {
        ...stats,
        recentTracks: stats.recentTracks.map((t) => serializeTrack(t, deps.config, mediaBaseUrl)),
      },
      200,
    );
  });

  const putFavoriteRoute = createRoute({
    method: 'put',
    path: '/me/favorites/{trackId}',
    operationId: 'addFavoriteTrack',
    tags: ['PersonalLibrary'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ trackId: z.coerce.number().int().positive() }) },
    responses: {
      200: {
        description: 'Track favorited for current user',
        content: {
          'application/json': {
            schema: z.object({ trackId: z.number().int(), isFavorite: z.literal(true) }),
          },
        },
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

  router.openapi(putFavoriteRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { trackId } = c.req.valid('param');
    const track = await deps.repo.getTrackForViewer(trackId, auth.userId);
    if (!track) return c.json({ code: 'NOT_FOUND', message: 'Track not found' }, 404);
    await deps.repo.addFavorite(auth.userId, trackId);
    return c.json({ trackId, isFavorite: true as const }, 200);
  });

  const deleteFavoriteRoute = createRoute({
    method: 'delete',
    path: '/me/favorites/{trackId}',
    operationId: 'removeFavoriteTrack',
    tags: ['PersonalLibrary'],
    security: [{ BearerAuth: [] }],
    request: { params: z.object({ trackId: z.coerce.number().int().positive() }) },
    responses: {
      200: {
        description: 'Track unfavorited for current user',
        content: {
          'application/json': {
            schema: z.object({ trackId: z.number().int(), isFavorite: z.literal(false) }),
          },
        },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(deleteFavoriteRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const { trackId } = c.req.valid('param');
    await deps.repo.removeFavorite(auth.userId, trackId);
    return c.json({ trackId, isFavorite: false as const }, 200);
  });

  const recordPlayRoute = createRoute({
    method: 'post',
    path: '/me/history',
    operationId: 'recordPlayEvent',
    tags: ['PersonalLibrary'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: RecordPlayEventRequestSchema } },
        required: true,
      },
    },
    responses: {
      201: {
        description: 'Recorded listening event (supports offline outbox replay from iOS)',
        content: { 'application/json': { schema: z.object({ recorded: z.literal(true) }) } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(recordPlayRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');
    await deps.repo.recordPlayEvent({ userId: auth.userId, ...body });
    return c.json({ recorded: true as const }, 201);
  });

  const getSessionRoute = createRoute({
    method: 'get',
    path: '/me/player/session',
    operationId: 'getPlaybackSession',
    tags: ['PersonalLibrary'],
    security: [{ BearerAuth: [] }],
    responses: {
      200: {
        description: 'Cross-device playback handoff state',
        content: { 'application/json': { schema: PlaybackSessionStateSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(getSessionRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const state = await deps.repo.getPlaybackSession(auth.userId);
    return c.json({ ...state, updatedAt: state.updatedAt.toISOString() }, 200);
  });

  const putSessionRoute = createRoute({
    method: 'put',
    path: '/me/player/session',
    operationId: 'updatePlaybackSession',
    tags: ['PersonalLibrary'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: UpdatePlaybackSessionRequestSchema } },
        required: true,
      },
    },
    responses: {
      200: {
        description: 'Synced playback session & broadcast player.handoff event to other devices',
        content: { 'application/json': { schema: PlaybackSessionStateSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(putSessionRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');
    const updated = await deps.repo.upsertPlaybackSession({
      userId: auth.userId,
      ...body,
    });

    await deps.realtime.publish(auth.userId, 'player.handoff', {
      currentTrackId: updated.currentTrackId,
      positionMs: updated.positionMs,
      isPlaying: updated.isPlaying,
      activeDeviceId: updated.activeDeviceId,
      activeDeviceName: updated.activeDeviceName,
      activePlatform: updated.activePlatform,
    });

    return c.json({ ...updated, updatedAt: updated.updatedAt.toISOString() }, 200);
  });

  // ==========================================================
  // 6. ISOLATED DJ AUTO-MIX & STEM MIXES
  // ==========================================================
  const createAutoMixRoute = createRoute({
    method: 'post',
    path: '/mixes/auto',
    operationId: 'createAutoMix',
    tags: ['Mixes'],
    security: [{ BearerAuth: [] }],
    request: {
      body: {
        content: { 'application/json': { schema: CreateAutoMixRequestSchema } },
        required: true,
      },
    },
    responses: {
      202: {
        description: 'Harmonic tracklist generated and queued on isolated mix-render worker',
        content: { 'application/json': { schema: MixSummarySchema } },
      },
      400: {
        description: 'Insufficient ready tracks to build mix',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(createAutoMixRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const body = c.req.valid('json');

    const { items } = await deps.repo.listTracks({
      viewerUserId: auth.userId,
      minBpm: body.minBpm,
      maxBpm: body.maxBpm,
      page: 1,
      limit: 100,
    });
    const candidates = items.filter((t) => t.status === 'ready');
    if (candidates.length < 2) {
      return c.json(
        { code: 'NOT_ENOUGH_TRACKS', message: 'At least 2 ready tracks are required for Auto-Mix' },
        400,
      );
    }

    // Greedy Camelot Harmonic Chain Ordering
    const remaining = [...candidates];
    const seedIdx = body.seedTrackId
      ? Math.max(
          0,
          remaining.findIndex((t) => t.id === body.seedTrackId),
        )
      : 0;
    const ordered: TrackRecord[] = [remaining.splice(seedIdx, 1)[0]!];

    while (ordered.length < body.trackCount && remaining.length > 0) {
      const current = ordered[ordered.length - 1]!;
      let bestIdx = 0;
      let bestScore = -1;
      for (const [idx, cand] of remaining.entries()) {
        const s = scoreHarmonicTransition(current.audioFeatures ?? {}, cand.audioFeatures ?? {});
        if (s > bestScore) {
          bestScore = s;
          bestIdx = idx;
        }
      }
      ordered.push(remaining.splice(bestIdx, 1)[0]!);
    }

    const avgBpm =
      ordered.reduce((acc, t) => acc + (t.audioFeatures?.bpm ?? 124), 0) / ordered.length;
    const created = await deps.repo.createMix({
      ownerId: auth.userId,
      title: body.title ?? `AI Harmonic Mix (${Math.round(avgBpm)} BPM)`,
      mixType: body.useStemSeparation ? 'stem_ai' : 'auto',
      energyFlow: body.energyFlow,
      targetBpm: Math.round(avgBpm * 10) / 10,
      trackIds: ordered.map((t) => t.id),
    });

    await deps.queues.enqueueMixRender({
      mixId: created.id,
      ownerId: auth.userId,
      trackIds: created.trackIds,
      useStemSeparation: body.useStemSeparation,
      energyFlow: body.energyFlow,
    });

    return c.json({ ...created, createdAt: created.createdAt.toISOString() }, 202);
  });

  const listMixesRoute = createRoute({
    method: 'get',
    path: '/mixes',
    operationId: 'listMixes',
    tags: ['Mixes'],
    security: [{ BearerAuth: [] }],
    responses: {
      200: {
        description: "User's DJ mixes",
        content: {
          'application/json': {
            schema: z.object({ items: z.array(MixSummarySchema) }).openapi('MixListResponse'),
          },
        },
      },
      401: {
        description: 'Unauthorized',
        content: { 'application/json': { schema: ApiErrorSchema } },
      },
    },
  });

  router.openapi(listMixesRoute, async (c) => {
    const auth = c.get('auth');
    if (!auth) return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    const list = await deps.repo.listMixes(auth.userId);
    return c.json(
      { items: list.map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })) },
      200,
    );
  });

  // ==========================================================
  // 7. REALTIME SERVER-SENT EVENTS (SSE) STREAM
  // ==========================================================
  router.get('/events', async (c) => {
    const auth = c.get('auth');
    if (!auth) {
      return c.json({ code: 'UNAUTHORIZED', message: 'Authentication required' }, 401);
    }

    return streamSSE(c, async (stream) => {
      await stream.writeSSE({
        event: 'connected',
        data: JSON.stringify({
          type: 'connected',
          timestamp: new Date().toISOString(),
          payload: { userId: auth.userId },
        }),
      });

      const unsubscribe = deps.realtime.subscribe(auth.userId, (evt) => {
        void stream.writeSSE({
          event: evt.type,
          data: JSON.stringify({
            type: evt.type,
            timestamp: evt.timestamp,
            payload: evt.payload,
          }),
        });
      });

      await new Promise<void>((resolve) => {
        stream.onAbort(() => {
          unsubscribe();
          resolve();
        });
      });
    });
  });

  // ==========================================================
  // 8. PERSONAL AI MUSIC ASSISTANT (PROVIDERS, CURATOR, DISCOVERY)
  // ==========================================================
  const aiRepo = deps.aiRepo ?? new InMemoryAiRepository();
  const aiProviders =
    deps.aiProviders ??
    new AiProviderRegistry({
      baseDataDir: deps.config.aiProviderDataDir,
    });
  const aiCurator =
    deps.aiCurator ??
    new AiCuratorService({
      config: deps.config,
      repo: deps.repo,
      aiRepo,
      providers: aiProviders,
      queues: deps.queues,
      storage: deps.storage,
      realtime: deps.realtime,
    });

  router.route(
    '/ai',
    createAiRouter({
      config: deps.config,
      repo: deps.repo,
      aiRepo,
      providers: aiProviders,
      curator: aiCurator,
      queues: deps.queues,
      resolveMediaBaseUrl,
      serializeTrack,
    }),
  );

  return router;
}
