import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { InMemoryQueueDispatcher } from './lib/queues.js';
import { RealtimeHub } from './lib/realtime.js';
import { MockStoragePresigner } from './lib/s3.js';
import { InMemoryMusicRepository } from './repositories/store.js';

function setupTestHarness() {
  const config = loadConfig({
    JWT_ACCESS_SECRET: 'test_jwt_secret_at_least_32_characters_long',
    MEDIA_SIGNING_SECRET: 'test_hmac_media_secret_32_characters_long',
    PUBLIC_API_URL: 'http://localhost:8088',
    PUBLIC_MEDIA_URL: 'http://localhost:8088/media',
  });
  const repo = new InMemoryMusicRepository();
  const queues = new InMemoryQueueDispatcher();
  const storage = new MockStoragePresigner();
  const realtime = new RealtimeHub();
  const app = createApp({ config, repo, queues, storage, realtime });
  return { app, repo, queues, realtime };
}

describe('Core API v2 — End-to-End Integration', () => {
  it('registers, rotates refresh tokens, and enforces multi-user isolation on tracks, playlists & favorites', async () => {
    const { app, repo } = setupTestHarness();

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
    const { app, repo, queues, realtime } = setupTestHarness();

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
});
