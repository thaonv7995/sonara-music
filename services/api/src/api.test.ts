import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { ensureBootstrapAdmin } from './lib/bootstrap.js';
import { InMemoryQueueDispatcher } from './lib/queues.js';
import { RealtimeHub } from './lib/realtime.js';
import { MockStoragePresigner } from './lib/s3.js';
import { signAccessToken } from './lib/security.js';
import { InMemoryMusicRepository } from './repositories/store.js';

function setupTestHarness(options?: { allowRegistration?: boolean; adminPassword?: string }) {
  const config = loadConfig({
    JWT_ACCESS_SECRET: 'test_jwt_secret_at_least_32_characters_long',
    MEDIA_SIGNING_SECRET: 'test_hmac_media_secret_32_characters_long',
    PUBLIC_API_URL: 'http://localhost:22795',
    PUBLIC_MEDIA_URL: 'http://localhost:22795/media',
    ALLOW_REGISTRATION: options?.allowRegistration ? 'true' : 'false',
    ADMIN_EMAIL: 'admin@sonara.com',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: options?.adminPassword ?? '',
  });
  const repo = new InMemoryMusicRepository();
  const queues = new InMemoryQueueDispatcher();
  const storage = new MockStoragePresigner();
  const realtime = new RealtimeHub();
  const app = createApp({ config, repo, queues, storage, realtime });
  return { app, config, repo, queues, realtime };
}

describe('Core API v2 — End-to-End Integration', () => {
  it('filters and sorts the visible library before paginating, including favorites and processing', async () => {
    const { app, config, repo } = setupTestHarness();
    const owner = await repo.createUser({
      email: 'owner@example.com',
      username: 'owner',
      passwordHash: 'fixture',
    });
    const viewer = await repo.createUser({
      email: 'viewer@example.com',
      username: 'viewer',
      passwordHash: 'fixture',
    });
    const token = await signAccessToken(
      { userId: viewer.id, username: viewer.username, role: viewer.role },
      config.jwtAccessSecret,
      300,
    );
    const headers = { authorization: `Bearer ${token}` };

    const create = (
      title: string,
      status: 'queued' | 'ready',
      visibility: 'shared' | 'private' = 'shared',
    ) => repo.createTrack({ ownerId: owner.id, visibility, title, status, sourceType: 'upload' });
    const zebra = await create('Zebra', 'ready');
    const alpha = await create('Ánh sáng', 'queued');
    const untagged = await create('Bản nhạc mới', 'ready');
    const hidden = await create('Bài riêng', 'ready', 'private');
    for (const track of [zebra, alpha]) {
      await repo.enrichTrackMetadata(track.id, owner.id, {
        artistName: 'Đen Vâu',
        albumTitle: 'Đêm nhạc',
        genres: ['Rap'],
      });
    }
    await repo.enrichTrackMetadata(hidden.id, owner.id, {
      artistName: 'Ca sĩ riêng',
      albumTitle: 'Album riêng',
      genres: ['Thể loại riêng'],
    });
    await repo.addFavorite(viewer.id, zebra.id);
    const facetsResponse = await app.request('/api/v2/tracks/facets', { headers });
    expect(facetsResponse.status).toBe(200);
    const facets = await facetsResponse.json();
    expect(facets.artists.map((item: { name: string }) => item.name)).toEqual(['Đen Vâu']);
    expect(facets.albums.map((item: { name: string }) => item.name)).toEqual(['Đêm nhạc']);
    expect(facets.genres).toEqual(['Rap']);

    const get = async (query: string) => {
      const response = await app.request(`/api/v2/tracks?${query}`, { headers });
      expect(response.status).toBe(200);
      return response.json();
    };
    const filter = `artistId=${facets.artists[0].id}&albumId=${facets.albums[0].id}&genre=Rap&sort=title`;
    const first = await get(`${filter}&limit=1`);
    expect(first.total).toBe(2);
    expect(first.items).toMatchObject([
      { id: alpha.id, album: { id: facets.albums[0].id, title: 'Đêm nhạc' } },
    ]);
    const second = await get(`${filter}&limit=1&page=2`);
    expect(second.items).toMatchObject([{ id: zebra.id }]);
    expect(second.total).toBe(2);
    expect((await get(`${filter}&scope=favorites`)).items).toMatchObject([{ id: zebra.id }]);
    expect((await get(`${filter}&scope=processing`)).items).toMatchObject([{ id: alpha.id }]);
    expect((await get('albumId=0')).items).toMatchObject([{ id: untagged.id }]);
    expect((await get('sort=newest&limit=1')).items).toMatchObject([{ id: untagged.id }]);
  });

  it('bootstraps admin@sonara.com on empty DB, blocks public registration by default, and rotates sessions on password change', async () => {
    const { app, config, repo } = setupTestHarness();

    // 1. Fresh DB auto-generates admin@sonara.com with a strong random password
    const firstBoot = await ensureBootstrapAdmin(repo, config);
    expect(firstBoot.created).toBe(true);
    expect(firstBoot.email).toBe('admin@sonara.com');
    expect(firstBoot.generatedPassword).toBeTruthy();
    expect(firstBoot.generatedPassword!.length).toBeGreaterThanOrEqual(16);

    // Subsequent restarts never overwrite or duplicate the admin account
    const secondBoot = await ensureBootstrapAdmin(repo, config);
    expect(secondBoot.created).toBe(false);

    // 2. Public registration is blocked (403) in personal mode
    const blockedRegister = await app.request('/api/v2/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'stranger@example.com',
        username: 'stranger',
        password: 'StrongPassword123!',
      }),
    });
    expect(blockedRegister.status).toBe(403);

    // 3. Login with bootstrapped admin@sonara.com & generated password
    const loginRes = await app.request('/api/v2/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        emailOrUsername: 'admin@sonara.com',
        password: firstBoot.generatedPassword,
        clientPlatform: 'web',
      }),
    });
    expect(loginRes.status).toBe(200);
    const initialSession = await loginRes.json();
    expect(initialSession.user.role).toBe('admin');

    // 4. Rejects wrong current password
    const wrongCurrent = await app.request('/api/v2/auth/password', {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${initialSession.accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        currentPassword: 'WrongPassword123!',
        newPassword: 'UpdatedPassword2026!',
      }),
    });
    expect(wrongCurrent.status).toBe(400);

    // 5. Updates password, issues fresh tokens, and revokes old refresh token
    const changed = await app.request('/api/v2/auth/password', {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${initialSession.accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        currentPassword: firstBoot.generatedPassword,
        newPassword: 'UpdatedPassword2026!',
      }),
    });
    expect(changed.status).toBe(200);
    const updatedSession = await changed.json();
    expect(updatedSession.accessToken).toBeTruthy();
    expect(updatedSession.refreshToken).not.toBe(initialSession.refreshToken);

    // Old refresh token is revoked
    const oldRefresh = await app.request('/api/v2/auth/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: initialSession.refreshToken }),
    });
    expect(oldRefresh.status).toBe(401);

    // Old password no longer works, new password succeeds
    const oldPassLogin = await app.request('/api/v2/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        emailOrUsername: 'admin@sonara.com',
        password: firstBoot.generatedPassword,
      }),
    });
    expect(oldPassLogin.status).toBe(401);

    const newPassLogin = await app.request('/api/v2/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        emailOrUsername: 'admin@sonara.com',
        password: 'UpdatedPassword2026!',
      }),
    });
    expect(newPassLogin.status).toBe(200);
  });

  it('registers, rotates refresh tokens, and enforces multi-user isolation on tracks, playlists & favorites', async () => {
    const { app, repo } = setupTestHarness({ allowRegistration: true });

    // 1. Register User A (Thao on iPhone) and User B (Family member on Web)
    const regA = await app.request('/api/v2/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'thao@example.com',
        username: 'thao',
        password: 'StrongPassword123!',
        displayName: 'Thao Nguyen',
      }),
    });
    expect(regA.status).toBe(201);
    const sessionA = await regA.json();
    expect(sessionA.user.role).toBe('admin');

    // Rotate refresh token
    const refreshed = await app.request('/api/v2/auth/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: sessionA.refreshToken }),
    });
    expect(refreshed.status).toBe(200);
    const rotatedA = await refreshed.json();
    const tokenA = rotatedA.accessToken as string;

    // Reusing old refresh token must fail (rotation security)
    const replayAttempt = await app.request('/api/v2/auth/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: sessionA.refreshToken }),
    });
    expect(replayAttempt.status).toBe(401);

    const regB = await app.request('/api/v2/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'member@example.com',
        username: 'member',
        password: 'StrongPassword123!',
      }),
    });
    const tokenB = (await regB.json()).accessToken as string;

    // 2. Seed a shared ready track and a private ready track owned by User A
    const sharedTrack = await repo.createTrack({
      ownerId: sessionA.user.id,
      visibility: 'shared',
      title: 'Nơi Này Có Anh (Hi-Res Remaster)',
      status: 'ready',
      sourceType: 'upload',
      contentHashSha256: 'b'.repeat(64),
      hlsCmafMasterKey: 'audio/cmaf/1/master.m3u8',
      losslessKey: 'audio/master/1/lossless.alac.m4a',
      bpm: 124,
      camelotKey: '8A',
      energy: 0.78,
    });
    const privateTrack = await repo.createTrack({
      ownerId: sessionA.user.id,
      visibility: 'private',
      title: 'Bản Demo Cá Nhân Bí Mật',
      status: 'ready',
      sourceType: 'upload',
      hlsCmafMasterKey: 'audio/cmaf/2/master.m3u8',
      bpm: 126,
      camelotKey: '9A',
      energy: 0.82,
    });

    // 3. Vietnamese diacritic-insensitive search + visibility check for User B
    const searchB = await app.request('/api/v2/tracks?query=noi%20nay%20co%20anh', {
      headers: { authorization: `Bearer ${tokenB}` },
    });
    const searchDataB = await searchB.json();
    expect(searchDataB.items).toHaveLength(1);
    expect(searchDataB.items[0].id).toBe(sharedTrack.id);

    await repo.enrichTrackMetadata(sharedTrack.id, sessionA.user.id, { artistName: 'Đen Vâu' });
    await repo.enrichTrackMetadata(privateTrack.id, sessionA.user.id, { artistName: 'Đen Vâu' });
    const artistSearchPath = '/api/v2/tracks?query=den%20vau&limit=1';
    const searchByArtistB = await (
      await app.request(artistSearchPath, { headers: { authorization: `Bearer ${tokenB}` } })
    ).json();
    expect(searchByArtistB.total).toBe(1);
    expect(searchByArtistB.items.map((track: { id: number }) => track.id)).toEqual([
      sharedTrack.id,
    ]);
    const searchByArtistA = await (
      await app.request(`${artistSearchPath}&page=2`, {
        headers: { authorization: `Bearer ${tokenA}` },
      })
    ).json();
    expect(searchByArtistA.total).toBe(2);
    expect(searchByArtistA.items).toHaveLength(1);

    // User B cannot access User A's private track
    const forbiddenPrivate = await app.request(`/api/v2/tracks/${privateTrack.id}`, {
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(forbiddenPrivate.status).toBe(404);

    // 4. BOTH User A and User B can favorite the SAME shared track (v1 bug fixed!)
    const favA = await app.request(`/api/v2/me/favorites/${sharedTrack.id}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${tokenA}` },
    });
    const favB = await app.request(`/api/v2/me/favorites/${sharedTrack.id}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(favA.status).toBe(200);
    expect(favB.status).toBe(200);

    // Unfavoriting for User B does NOT remove User A's favorite
    await app.request(`/api/v2/me/favorites/${sharedTrack.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenB}` },
    });
    const favListA = await (
      await app.request('/api/v2/me/favorites', {
        headers: { authorization: `Bearer ${tokenA}` },
      })
    ).json();
    expect(favListA.items).toHaveLength(1);

    // 5. Private playlists stay hidden from User B
    await app.request('/api/v2/playlists', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenA}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ title: 'My Private Late Night', visibility: 'private' }),
    });
    const playlistsB = await (
      await app.request('/api/v2/playlists', {
        headers: { authorization: `Bearer ${tokenB}` },
      })
    ).json();
    expect(playlistsB.items).toHaveLength(0);

    // 6. Signed Apple CMAF HLS & Lossless stream verification
    const streamRes = await app.request(`/api/v2/tracks/${sharedTrack.id}/stream`, {
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(streamRes.status).toBe(200);
    const streamInfo = await streamRes.json();
    expect(streamInfo.protocol).toBe('hls_cmaf');
    expect(streamInfo.losslessDirectUrl).toContain('lossless.alac.m4a');

    // Verify Caddy internal HMAC check allows relative child .m4s segments under same path token
    const parsedStreamUrl = new URL(streamInfo.hlsMasterUrl);
    const childSegmentMediaPath = parsedStreamUrl.pathname
      .replace(/^\/media\//, '')
      .replace('master.m3u8', 'aac_256/seg_0004.m4s');
    const verifySegmentRes = await app.request('/internal/verify-media', {
      headers: { 'x-original-media-path': childSegmentMediaPath },
    });
    expect(verifySegmentRes.status).toBe(204);
    expect(verifySegmentRes.headers.get('x-verified-s3-key')).toBe(
      'audio/cmaf/1/aac_256/seg_0004.m4s',
    );

    // 7. Track deletion enforces ownership (User B blocked, Owner A succeeds)
    const unauthorizedDelete = await app.request(`/api/v2/tracks/${sharedTrack.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenB}` },
    });
    expect(unauthorizedDelete.status).toBe(404);

    const ownerDelete = await app.request(`/api/v2/tracks/${privateTrack.id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(ownerDelete.status).toBe(200);
    expect(await ownerDelete.json()).toEqual({ deleted: true, trackId: privateTrack.id });

    const deletedLookup = await app.request(`/api/v2/tracks/${privateTrack.id}`, {
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(deletedLookup.status).toBe(404);
  });

  it('supports instant SHA-256 upload deduplication, synced LRC lyrics, cross-device handoff, and DJ Auto-Mix', async () => {
    const { app, repo, queues, realtime } = setupTestHarness({ allowRegistration: true });

    const reg = await app.request('/api/v2/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'dj@example.com',
        username: 'dj_thao',
        password: 'StrongPassword123!',
      }),
    });
    const { accessToken, user } = await reg.json();
    const authHeader = {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    };

    const existingHash = 'f'.repeat(64);
    const t1 = await repo.createTrack({
      ownerId: user.id,
      visibility: 'shared',
      title: 'Deep House Opener',
      status: 'ready',
      sourceType: 'upload',
      contentHashSha256: existingHash,
      bpm: 122,
      camelotKey: '8A',
      energy: 0.7,
    });
    const t2 = await repo.createTrack({
      ownerId: user.id,
      visibility: 'shared',
      title: 'Melodic Peak',
      status: 'ready',
      sourceType: 'upload',
      bpm: 124,
      camelotKey: '9A',
      energy: 0.85,
    });

    // 1. Instant SHA-256 deduplication skips S3 upload completely
    const dedupRes = await app.request('/api/v2/ingest/presign', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({
        fileName: 'duplicate.flac',
        mimeType: 'audio/flac',
        fileSizeBytes: 35_000_000,
        contentHashSha256: existingHash,
      }),
    });
    const dedupJson = await dedupRes.json();
    expect(dedupJson.deduplicated).toBe(true);
    expect(dedupJson.trackId).toBe(t1.id);

    // 2. Synced LRC Lyrics upsert & parsed line retrieval
    const putLrc = await app.request(`/api/v2/tracks/${t1.id}/lyrics`, {
      method: 'PUT',
      headers: authHeader,
      body: JSON.stringify({
        language: 'vi',
        lrcContent: '[00:08.20] Đêm dần buông trên phố\n[00:14.50] Giai điệu vang lên',
        source: 'lrclib',
      }),
    });
    expect(putLrc.status).toBe(200);
    const lrcDoc = await putLrc.json();
    expect(lrcDoc.isSynced).toBe(true);
    expect(lrcDoc.lines).toHaveLength(2);
    expect(lrcDoc.lines[0].timeMs).toBe(8_200);

    // 3. Cross-device Handoff (Mac Web -> iPhone Native iOS) + Realtime event
    const receivedEvents: string[] = [];
    const unsub = realtime.subscribe(user.id, (e) => receivedEvents.push(e.type));

    const handoffPut = await app.request('/api/v2/me/player/session', {
      method: 'PUT',
      headers: authHeader,
      body: JSON.stringify({
        currentTrackId: t1.id,
        positionMs: 94_500,
        isPlaying: true,
        repeatMode: 'all',
        shuffleEnabled: false,
        queueTrackIds: [t1.id, t2.id],
        deviceId: 'macbook-pro-web',
        deviceName: 'MacBook Pro (Chrome)',
        platform: 'web',
      }),
    });
    expect(handoffPut.status).toBe(200);
    expect(receivedEvents).toContain('player.handoff');
    unsub();

    const iphoneCheck = await (
      await app.request('/api/v2/me/player/session', { headers: authHeader })
    ).json();
    expect(iphoneCheck.positionMs).toBe(94_500);
    expect(iphoneCheck.queueTrackIds).toEqual([t1.id, t2.id]);

    // 4. AI Stem DJ Auto-Mix enqueues onto isolated `mix-render` queue
    const autoMixRes = await app.request('/api/v2/mixes/auto', {
      method: 'POST',
      headers: authHeader,
      body: JSON.stringify({
        trackCount: 2,
        useStemSeparation: true,
        energyFlow: 'progressive',
        seedTrackId: t1.id,
      }),
    });
    expect(autoMixRes.status).toBe(202);
    const mixData = await autoMixRes.json();
    expect(mixData.mixType).toBe('stem_ai');
    expect(mixData.trackIds).toEqual([t1.id, t2.id]);
    expect(queues.mixJobs).toHaveLength(1);
    expect(queues.ingestJobs).toHaveLength(0); // Ingest queue completely untouched!

    // 5. Verify OpenAPI 3.1 document exposes clean operationIds & schemas for Swift codegen
    const openApiRes = await app.request('/openapi.json');
    expect(openApiRes.status).toBe(200);
    const spec = await openApiRes.json();
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.components.schemas.TrackSummary).toBeDefined();
    expect(spec.components.schemas.StreamPlaybackDescriptor).toBeDefined();
    expect(spec.paths['/api/v2/tracks/{trackId}/stream'].get.operationId).toBe('getTrackStream');
  });

  it('derives HTTPS media and presigned upload URLs dynamically behind a reverse proxy without needing domain in .env', async () => {
    const config = loadConfig({
      JWT_ACCESS_SECRET: 'test_jwt_secret_at_least_32_characters_long',
      MEDIA_SIGNING_SECRET: 'test_hmac_media_secret_32_characters_long',
      PUBLIC_API_URL: 'http://116.104.167.198:22795',
      PUBLIC_MEDIA_URL: 'http://116.104.167.198:22795/media',
      S3_PUBLIC_ENDPOINT: 'http://116.104.167.198:22795',
      ALLOW_REGISTRATION: 'false',
      ADMIN_EMAIL: 'admin@sonara.com',
      ADMIN_PASSWORD: 'InitPassword1234',
    });
    const repo = new InMemoryMusicRepository();
    await ensureBootstrapAdmin(repo, config);
    const app = createApp({
      config,
      repo,
      queues: new InMemoryQueueDispatcher(),
      storage: new MockStoragePresigner(),
      realtime: new RealtimeHub(),
    });

    const loginRes = await app.request('/api/v2/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ emailOrUsername: 'admin@sonara.com', password: 'InitPassword1234' }),
    });
    const { accessToken, user } = await loginRes.json();

    const track = await repo.createTrack({
      ownerId: user.id,
      visibility: 'private',
      title: 'HTTPS Proxy Stream Test',
      status: 'ready',
      sourceType: 'upload',
      hlsCmafMasterKey: 'audio/cmaf/1/master.m3u8',
      losslessKey: 'audio/master/1/lossless.alac.m4a',
    });

    // Case A: Nginx/Cloudflare sets X-Forwarded-Proto: https (forwarded by Caddy as X-Client-Proto)
    const streamViaProxy = await app.request(`/api/v2/tracks/${track.id}/stream`, {
      headers: {
        authorization: `Bearer ${accessToken}`,
        host: 'music.thaonv.site',
        'x-client-proto': 'https',
      },
    });
    expect(streamViaProxy.status).toBe(200);
    const s1 = await streamViaProxy.json();
    expect(s1.hlsMasterUrl).toMatch(/^https:\/\/music\.thaonv\.site\/media\/s\//);
    expect(s1.losslessDirectUrl).toMatch(/^https:\/\/music\.thaonv\.site\/media\/s\//);

    // Case B: Proxy omits X-Forwarded-Proto, fallback infers HTTPS from browser Referer/Origin
    const streamViaReferer = await app.request(`/api/v2/tracks/${track.id}/stream`, {
      headers: {
        authorization: `Bearer ${accessToken}`,
        host: 'music.thaonv.site',
        'x-forwarded-proto': 'http',
        referer: 'https://music.thaonv.site/',
      },
    });
    expect(streamViaReferer.status).toBe(200);
    const s2 = await streamViaReferer.json();
    expect(s2.hlsMasterUrl).toMatch(/^https:\/\/music\.thaonv\.site\/media\/s\//);

    // Case C: Presigned S3 PUT upload URL also switches to the active HTTPS proxy origin
    const presignViaProxy = await app.request('/api/v2/ingest/presign', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
        host: 'music.thaonv.site',
        'x-client-proto': 'https',
      },
      body: JSON.stringify({
        fileName: 'track.flac',
        mimeType: 'audio/flac',
        fileSizeBytes: 1024,
      }),
    });
    expect(presignViaProxy.status).toBe(200);
    const p1 = await presignViaProxy.json();
    expect(p1.uploadUrl).toMatch(/^https:\/\/music\.thaonv\.site\/music-media-v2\//);

    // Case D: Minimal reverse proxy omits both Host and X-Forwarded-Proto (raw IP Host + HTTPS Referer)
    const streamBareProxy = await app.request(`/api/v2/tracks/${track.id}/stream`, {
      headers: {
        authorization: `Bearer ${accessToken}`,
        host: '116.104.167.198:22795',
        referer: 'https://music.thaonv.site/library',
      },
    });
    expect(streamBareProxy.status).toBe(200);
    const s3 = await streamBareProxy.json();
    expect(s3.hlsMasterUrl).toMatch(/^https:\/\/music\.thaonv\.site\/media\/s\//);

    // Case E: Owner can rename track via PATCH /tracks/{id} and Vietnamese search updates immediately
    const renameRes = await app.request(`/api/v2/tracks/${track.id}`, {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
        host: 'music.thaonv.site',
        'x-client-proto': 'https',
      },
      body: JSON.stringify({ title: 'Đêm Đô Thị (Acoustic)' }),
    });
    expect(renameRes.status).toBe(200);
    const renamed = await renameRes.json();
    expect(renamed.title).toBe('Đêm Đô Thị (Acoustic)');

    const searchRenamed = await app.request('/api/v2/tracks?query=dem%20do%20thi', {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect((await searchRenamed.json()).items).toHaveLength(1);
  });
});
