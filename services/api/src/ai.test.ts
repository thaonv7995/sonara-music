import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { decryptApiConfigs, encryptApiConfigs, maskApiKey } from './lib/ai/crypto.js';
import { AiCuratorService } from './lib/ai/curator.js';
import { type DiscoverySearchService, scoreDiscoveryCandidate } from './lib/ai/discoverySearch.js';
import { cleanNoisyTrackTitle, isPlausibleArtistName } from './lib/ai/enrichment.js';
import { AiProviderRegistry } from './lib/ai/providers.js';
import { extractOauthUrl } from './lib/ai/tmuxLogin.js';
import type { CommandExecResult, CommandRunner, FetchLike } from './lib/ai/types.js';
import { InMemoryQueueDispatcher } from './lib/queues.js';
import { RealtimeHub } from './lib/realtime.js';
import { MockStoragePresigner } from './lib/s3.js';
import { InMemoryAiRepository } from './repositories/aiStore.js';
import { InMemoryMusicRepository } from './repositories/store.js';

class FakeTmuxRunner implements CommandRunner {
  public readonly commands: string[] = [];
  public paneOutputs = new Map<string, string>();
  public submittedCodes: string[] = [];
  public installedBinaries = new Set(['tmux', 'agy', 'claude', 'codex']);
  public loggedInCli = new Set<string>();

  async exec(cmd: string, args: string[]): Promise<CommandExecResult> {
    this.commands.push(`${cmd} ${args.join(' ')}`);
    if (cmd === 'which') {
      const bin = args[0] ?? '';
      return this.installedBinaries.has(bin)
        ? { code: 0, stdout: `/usr/local/bin/${bin}\n`, stderr: '' }
        : { code: 1, stdout: '', stderr: '' };
    }
    if (args[0] === '--version') {
      return { code: 0, stdout: `${cmd} 1.2.3\n`, stderr: '' };
    }
    if (
      (cmd === 'agy' && args[0] === 'auth' && args[1] === 'status') ||
      (cmd === 'claude' && args[0] === 'auth' && args[1] === 'status') ||
      (cmd === 'codex' && args[0] === 'login' && args[1] === 'status')
    ) {
      if (this.loggedInCli.has(cmd)) {
        return { code: 0, stdout: 'Logged in as tester@sonara.dev\n', stderr: '' };
      }
      return { code: 1, stdout: 'Not logged in\n', stderr: '' };
    }
    if (cmd === 'tmux' && args[0] === 'new-session') {
      return { code: 0, stdout: '', stderr: '' };
    }
    if (cmd === 'tmux' && args[0] === 'capture-pane') {
      const targetIdx = args.indexOf('-t');
      const session = targetIdx >= 0 ? (args[targetIdx + 1] ?? '') : '';
      return { code: 0, stdout: this.paneOutputs.get(session) ?? '', stderr: '' };
    }
    if (cmd === 'tmux' && args[0] === 'send-keys') {
      const lIdx = args.indexOf('-l');
      if (lIdx >= 0 && args[lIdx + 1]) {
        this.submittedCodes.push(args[lIdx + 1]!);
        const targetIdx = args.indexOf('-t');
        const session = targetIdx >= 0 ? (args[targetIdx + 1] ?? '') : '';
        this.paneOutputs.set(session, 'Successfully logged in as claude-user@sonara.dev\n');
      }
      return { code: 0, stdout: '', stderr: '' };
    }
    if (cmd === 'tmux' && args[0] === 'kill-session') {
      return { code: 0, stdout: '', stderr: '' };
    }
    return { code: 0, stdout: '', stderr: '' };
  }
}

describe('Sonara AI Personal Music Assistant', () => {
  it('encrypts & decrypts API configs cleanly with AES-256-GCM and masks API keys', () => {
    const secret = 'test_jwt_secret_for_aes_gcm_encryption_32bytes';
    const raw = {
      apiGoogle: { apiKey: 'AIzaSyTestSecretKey9876543210', model: 'gemini-2.5-flash' },
      apiCompatible: {
        apiKey: 'sk-proj-testkey123456789',
        baseUrl: 'https://openrouter.ai/api/v1',
        model: 'openai/gpt-4o-mini',
      },
    };
    const encrypted = encryptApiConfigs(raw, secret);
    expect(encrypted).not.toContain('AIzaSy');
    expect(encrypted).not.toContain('sk-proj');

    const decrypted = decryptApiConfigs(encrypted, secret);
    expect(decrypted).toEqual(raw);
    expect(maskApiKey(raw.apiGoogle.apiKey)).toBe('AIza...3210');
    expect(decryptApiConfigs(encrypted, 'wrong_secret')).toEqual({});
  });

  it('cleans noisy YouTube titles and scores discovery candidates while filtering junk', () => {
    const cleaned = cleanNoisyTrackTitle('Vũ. - Lạ Lùng (Official MV) [4K UHD] | Lyrics Video');
    expect(cleaned.cleanedTitle).toBe('Lạ Lùng');
    expect(cleaned.extractedArtist).toBe('Vũ.');
    expect(cleaned.wasNoisy).toBe(true);

    const officialScore = scoreDiscoveryCandidate(
      {
        title: 'Vũ. - Lạ Lùng (Official Audio)',
        channel: 'Vũ. Official',
        durationSec: 261,
        viewCount: 15_000_000,
      },
      'Vũ.',
      'Lạ Lùng',
    );
    const reactionScore = scoreDiscoveryCandidate(
      {
        title: 'Reaction to Vũ. Lạ Lùng 1 Hour Loop Karaoke',
        channel: 'Random Reacts',
        durationSec: 3600,
        viewCount: 500,
      },
      'Vũ.',
      'Lạ Lùng',
    );
    expect(officialScore).toBeGreaterThan(80);
    expect(reactionScore).toBeLessThan(0);
  });

  it('supports OpenDocs-style tmux login state machines for cli-codex, cli-claude, and cli-agy', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'sonara-ai-test-'));
    try {
      const runner = new FakeTmuxRunner();
      runner.paneOutputs.set(
        'sonara_login_cli_codex',
        'Open https://auth.openai.com/codex/device and enter code ABCD-12345 to continue.',
      );
      runner.paneOutputs.set(
        'sonara_login_cli_claude',
        'Please visit https://claude.ai/oauth/authorize?client_id=abc and paste code here:',
      );
      runner.paneOutputs.set(
        'sonara_login_cli_agy',
        'Choose color scheme\nVisit https://accounts.google.com/o/oauth2/auth?scope=openid',
      );

      const registry = new AiProviderRegistry({ baseDataDir: tmpDir, runner });

      // 1. Codex device auth
      const codexState = await registry.loginManager.startLogin('cli-codex');
      expect(codexState.state).toBe('device');
      expect(codexState.authUrl).toContain('auth.openai.com/codex/device');
      expect(codexState.deviceCode).toBe('ABCD-12345');

      // 2. Claude OAuth URL + paste code -> done
      const claudeStart = await registry.loginManager.startLogin('cli-claude');
      expect(claudeStart.state).toBe('code');
      expect(claudeStart.needsCodeInput).toBe(true);
      expect(claudeStart.authUrl).toContain('claude.ai/oauth');

      const claudeDone = await registry.loginManager.submitLoginCode(
        'cli-claude',
        'oauth-code-999',
      );
      expect(runner.submittedCodes).toContain('oauth-code-999');
      expect(claudeDone.state).toBe('done');

      // 3. Antigravity (agy): OpenDocs Terms-of-Service wizard drives Down -> Right -> Enter & blocks /terms URL
      expect(
        extractOauthUrl(
          'cli-agy',
          'Terms of Service: https://antigravity.google/terms\nPrivacy: https://policies.google.com/privacy',
        ),
      ).toBeNull();
      expect(
        extractOauthUrl(
          'cli-agy',
          'Open https://accounts.google.com/o/oauth2/auth?client_id=abc&\nscope=openid+email',
        ),
      ).toBe('https://accounts.google.com/o/oauth2/auth?client_id=abc&scope=openid+email');

      runner.paneOutputs.set(
        'sonara_login_cli_agy',
        'Terms of Service & Data Use\nhttps://antigravity.google/terms\n[ ] Opt-in\n[Back] [Done]',
      );
      const agyTerms = await registry.loginManager.startLogin('cli-agy');
      expect(agyTerms.state).toBe('waiting');
      expect(agyTerms.authUrl).toBeNull();
      expect(runner.commands).toContain('tmux send-keys -t sonara_login_cli_agy Down');
      expect(runner.commands).toContain('tmux send-keys -t sonara_login_cli_agy Right');
      expect(runner.commands).toContain('tmux send-keys -t sonara_login_cli_agy Enter');

      runner.paneOutputs.set(
        'sonara_login_cli_agy',
        'Select login method\nVisit https://accounts.google.com/o/oauth2/auth?scope=openid',
      );
      const agyState = await registry.loginManager.getLoginStatus('cli-agy');
      expect(agyState.state).toBe('url');
      expect(agyState.authUrl).toContain('accounts.google.com');

      await registry.loginManager.shutdown();
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('fails over automatically from blocker primary API provider to fallback provider', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'sonara-ai-failover-'));
    try {
      const calls: string[] = [];
      const mockFetch: FetchLike = async (input) => {
        const url = String(input);
        calls.push(url);
        if (url.includes('generativelanguage.googleapis.com')) {
          return {
            ok: false,
            status: 429,
            text: async () => 'RESOURCE_EXHAUSTED quota exceeded',
            json: async () => ({}),
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () => '',
          json: async () => ({
            choices: [
              { message: { content: JSON.stringify({ ok: true, message: 'Fallback OK!' }) } },
            ],
          }),
        };
      };

      const registry = new AiProviderRegistry({
        baseDataDir: tmpDir,
        runner: new FakeTmuxRunner(),
        fetchFn: mockFetch,
      });

      const res = await registry.testConnection({
        defaultProvider: 'api-google',
        fallbackProviders: ['api-compatible'],
        apiConfigs: {
          apiGoogle: { apiKey: 'AIzaTestKey123456789' },
          apiCompatible: {
            apiKey: 'sk-fallback-key',
            baseUrl: 'https://api.openai.com/v1',
            model: 'gpt-4o-mini',
          },
        },
      });

      expect(res.ok).toBe(true);
      expect(res.providerUsed).toBe('api-compatible');
      expect(res.message).toBe('Fallback OK!');
      expect(calls.length).toBe(2);
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('runs end-to-end AI Review, Daily Curator, AI Homepage Pin/Demote, Action Apply, and Discovery Approve -> ingest-fast', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'sonara-ai-e2e-'));
    try {
      const config = loadConfig({
        JWT_ACCESS_SECRET: 'test_jwt_secret_at_least_32_characters_long',
        MEDIA_SIGNING_SECRET: 'test_hmac_media_secret_32_characters_long',
        PUBLIC_API_URL: 'http://localhost:22795',
        PUBLIC_MEDIA_URL: 'http://localhost:22795/media',
        ALLOW_REGISTRATION: 'true',
        AI_PROVIDER_DATA_DIR: tmpDir,
      });
      const repo = new InMemoryMusicRepository();
      const aiRepo = new InMemoryAiRepository();
      const queues = new InMemoryQueueDispatcher();
      const storage = new MockStoragePresigner();
      const realtime = new RealtimeHub();

      const fakeRunner = new FakeTmuxRunner();
      fakeRunner.installedBinaries.clear(); // No local CLIs installed -> deterministic heuristic + mock API

      const fakeFetch: FetchLike = async (input) => {
        const url = String(input);
        if (url.includes('itunes.apple.com/search')) {
          return {
            ok: true,
            status: 200,
            text: async () => '',
            json: async () => ({
              results: [
                {
                  trackName: 'Bước Qua Mùa Cô Đơn',
                  artistName: 'Vũ.',
                  collectionName: 'Single',
                  releaseDate: '2020-12-10T08:00:00Z',
                  primaryGenreName: 'Indie',
                  artworkUrl100: 'https://example.com/art/100x100bb.jpg',
                },
                {
                  trackName: 'Những Lời Hứa Bỏ Quên',
                  artistName: 'Vũ.',
                  collectionName: 'Bảo Tàng Của Nuối Tiếc',
                  releaseDate: '2024-09-27T08:00:00Z',
                  primaryGenreName: 'Indie',
                },
              ],
            }),
          };
        }
        return { ok: false, status: 404, text: async () => '', json: async () => ({}) };
      };

      const fakeSearch: DiscoverySearchService = {
        async searchCandidates({ artist, title, platform }) {
          return [
            {
              platform,
              title: `${artist} - ${title} (Official Audio)`,
              channel: `${artist} Official`,
              url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
              durationSec: 254,
              thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
              viewCount: 5_000_000,
              score: 94,
            },
          ];
        },
      };

      const aiProviders = new AiProviderRegistry({
        baseDataDir: tmpDir,
        runner: fakeRunner,
        fetchFn: fakeFetch,
      });
      const aiCurator = new AiCuratorService({
        config,
        repo,
        aiRepo,
        providers: aiProviders,
        queues,
        storage,
        realtime,
        discoverySearch: fakeSearch,
        fetchFn: fakeFetch as unknown as typeof fetch,
      });

      const app = createApp({
        config,
        repo,
        queues,
        storage,
        realtime,
        aiRepo,
        aiProviders,
        aiCurator,
      });

      // Register & authenticate user
      const regRes = await app.request('/api/v2/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'curator@sonara.com',
          username: 'curator',
          password: 'Password123!',
        }),
      });
      expect(regRes.status).toBe(201);
      const { accessToken, user } = await regRes.json();
      const authHeaders = {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      };

      // Seed 2 ready tracks (one with noisy YouTube title, one chill lo-fi)
      const track1 = await repo.createTrack({
        ownerId: user.id,
        visibility: 'shared',
        title: 'Vũ. - Lạ Lùng (Official MV) [4K]',
        status: 'ready',
        sourceType: 'youtube',
        bpm: 86,
        energy: 0.35,
      });
      const track2 = await repo.createTrack({
        ownerId: user.id,
        visibility: 'shared',
        title: 'Midnight Study Lo-fi Beats',
        status: 'ready',
        sourceType: 'upload',
        bpm: 92,
        energy: 0.42,
      });

      // 1. List providers + save masked API settings
      const provRes = await app.request('/api/v2/ai/providers', { headers: authHeaders });
      expect(provRes.status).toBe(200);
      const provBody = await provRes.json();
      expect(provBody.items).toHaveLength(5);

      const settingsRes = await app.request('/api/v2/ai/settings', {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          defaultProvider: 'cli-agy',
          dailyCronHour: 4,
          apiGoogle: { apiKey: 'AIzaSyFakeDemoKey9999', model: 'gemini-2.5-flash' },
        }),
      });
      expect(settingsRes.status).toBe(200);
      const savedSettings = await settingsRes.json();
      expect(savedSettings.apiGoogle.hasApiKey).toBe(true);
      expect(savedSettings.apiGoogle.maskedApiKey).toBe('AIza...9999');
      expect(queues.dailySchedule?.hour).toBe(4);

      // 2. Per-track AI review detects noisy title & creates 1-click rename_track action
      const reviewRes = await app.request(`/api/v2/ai/tracks/${track1.id}/review`, {
        method: 'POST',
        headers: authHeaders,
      });
      expect(reviewRes.status).toBe(200);
      const review = await reviewRes.json();
      expect(review.suggestedTitle).toBe('Lạ Lùng');
      expect(review.suggestedArtist).toBe('Vũ.');

      // 3. Record early skip on track2 + run Daily Curator
      const skipRes = await app.request('/api/v2/me/history', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          trackId: track2.id,
          durationPlayedMs: 6000,
          completed: false,
          skippedEarly: true,
          clientPlatform: 'web',
        }),
      });
      expect(skipRes.status).toBe(201);

      const dailyRes = await app.request('/api/v2/ai/daily/run', {
        method: 'POST',
        headers: authHeaders,
      });
      expect(dailyRes.status).toBe(200);
      const digest = await dailyRes.json();
      expect(digest.generatedPlaylistIds.length).toBeGreaterThanOrEqual(4);

      // 4. AI Homepage + Pin / Demote feedback
      const pinRes = await app.request(`/api/v2/ai/tracks/${track1.id}/feedback`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ feedback: 'pin' }),
      });
      expect(pinRes.status).toBe(200);

      const demoteRes = await app.request(`/api/v2/ai/tracks/${track2.id}/feedback`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ feedback: 'demote' }),
      });
      expect(demoteRes.status).toBe(200);

      const homeRes = await app.request('/api/v2/ai/home', { headers: authHeaders });
      expect(homeRes.status).toBe(200);
      const home = await homeRes.json();
      expect(home.aiActive).toBe(true);
      expect(home.spotlight.track.id).toBe(track1.id);
      expect(home.pinnedTrackIds).toContain(track1.id);
      // Demoted track2 is hidden from Homepage shelves while still existing in Library!
      const homeTrackIds = home.shelves.flatMap((s: any) => s.tracks.map((t: any) => t.id));
      expect(homeTrackIds).not.toContain(track2.id);

      // 5. Apply pending rename_track action from Overview
      const overviewRes = await app.request('/api/v2/ai/overview', { headers: authHeaders });
      expect(overviewRes.status).toBe(200);
      const overview = await overviewRes.json();
      const renameAction = overview.pendingActions.find(
        (a: any) => a.actionType === 'rename_track',
      );
      expect(renameAction).toBeTruthy();

      const applyRes = await app.request(`/api/v2/ai/actions/${renameAction.id}/apply`, {
        method: 'POST',
        headers: authHeaders,
      });
      expect(applyRes.status).toBe(200);
      const updatedTrack1 = await repo.getTrackForViewer(track1.id, user.id);
      expect(updatedTrack1?.title).toBe('Lạ Lùng');

      // 6. AI Discovery: Catalog Seeds Auto-Suggestion -> Run Discovery -> Auto-Search YouTube -> Approve -> ingest-fast!
      const seedsRes = await app.request('/api/v2/ai/discovery/seeds', { headers: authHeaders });
      expect(seedsRes.status).toBe(200);
      const seeds = await seedsRes.json();
      expect(seeds.artists.some((a: any) => a.value === 'Vũ.')).toBe(true);
      expect(
        seeds.items.some((c: any) => c.value === 'Trịnh Công Sơn' && c.seedType === 'composer'),
      ).toBe(true);
      expect(seeds.items.length).toBeGreaterThan(0);

      // Unaccented & alias autocomplete queries against music_catalog_seeds
      const mtpRes = await app.request('/api/v2/ai/discovery/seeds?q=mtp', {
        headers: authHeaders,
      });
      expect(mtpRes.status).toBe(200);
      const mtpSeeds = await mtpRes.json();
      expect(mtpSeeds.items.some((s: any) => s.value === 'Sơn Tùng M-TP')).toBe(true);

      const trinhRes = await app.request('/api/v2/ai/discovery/seeds?q=trinh&kind=composer', {
        headers: authHeaders,
      });
      expect(trinhRes.status).toBe(200);
      const trinhSeeds = await trinhRes.json();
      expect(trinhSeeds.items[0]?.value).toBe('Trịnh Công Sơn');
      expect(trinhSeeds.items[0]?.seedType).toBe('composer');

      // Adding a custom catalog seed persists for future auto-suggestion
      const addSeedRes = await app.request('/api/v2/ai/discovery/seeds', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          kind: 'artist',
          name: 'Tiên Tiên',
          subtitle: 'V-Pop / Acoustic',
          aliases: ['tien tien'],
        }),
      });
      expect(addSeedRes.status).toBe(201);
      const queryCustomRes = await app.request('/api/v2/ai/discovery/seeds?q=tien', {
        headers: authHeaders,
      });
      expect(queryCustomRes.status).toBe(200);
      const customSeeds = await queryCustomRes.json();
      expect(customSeeds.items.some((s: any) => s.value === 'Tiên Tiên')).toBe(true);

      const runDiscRes = await app.request('/api/v2/ai/discovery/run', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          seedType: 'artist',
          seedValue: 'Vũ.',
          platform: 'youtube',
          limit: 3,
        }),
      });
      expect(runDiscRes.status).toBe(200);
      const discBody = await runDiscRes.json();
      expect(discBody.items.length).toBeGreaterThanOrEqual(1);
      expect(discBody.items[0].candidates[0].url).toContain('youtube.com/watch');

      const approveRes = await app.request(
        `/api/v2/ai/discovery/items/${discBody.items[0].id}/approve`,
        {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ candidateIndex: 0 }),
        },
      );
      expect(approveRes.status).toBe(202);
      const approved = await approveRes.json();
      expect(approved.item.status).toBe('ingesting');
      expect(queues.ingestJobs.length).toBe(1);
      expect(queues.ingestJobs[0]?.payload.mode).toBe('external_link');
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects reversed YouTube remix strings as artist names, prunes legacy fetch_missing_track actions, deduplicates pairs, and supports safe batch resolve', async () => {
    // Reversed Vietnamese YouTube format: "Song Title Remix (Bản Viral TikTok) - Artist"
    expect(isPlausibleArtistName('Thương Nhau Đến Thế Remix (Bản Viral TikTok)')).toBe(false);
    expect(isPlausibleArtistName('Vũ Phụng Tiên')).toBe(true);
    const reversed = cleanNoisyTrackTitle(
      'Thương Nhau Đến Thế Remix (Bản Viral TikTok) - Vũ Phụng Tiên',
    );
    expect(reversed.extractedArtist).toBe('Vũ Phụng Tiên');
    expect(reversed.cleanedTitle).toContain('Thương Nhau Đến Thế');

    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'sonara-ai-hygiene-'));
    try {
      const config = loadConfig({
        JWT_ACCESS_SECRET: 'test_jwt_secret_at_least_32_characters_long',
        MEDIA_SIGNING_SECRET: 'test_hmac_media_secret_32_characters_long',
        PUBLIC_API_URL: 'http://localhost:22795',
        PUBLIC_MEDIA_URL: 'http://localhost:22795/media',
        ALLOW_REGISTRATION: 'true',
        AI_PROVIDER_DATA_DIR: tmpDir,
      });
      const repo = new InMemoryMusicRepository();
      const aiRepo = new InMemoryAiRepository();
      const queues = new InMemoryQueueDispatcher();
      const storage = new MockStoragePresigner();
      const realtime = new RealtimeHub();
      const fakeRunner = new FakeTmuxRunner();
      fakeRunner.installedBinaries.clear();

      const aiProviders = new AiProviderRegistry({ baseDataDir: tmpDir, runner: fakeRunner });
      const aiCurator = new AiCuratorService({
        config,
        repo,
        aiRepo,
        providers: aiProviders,
        queues,
        storage,
        realtime,
      });
      const app = createApp({
        config,
        repo,
        queues,
        storage,
        realtime,
        aiRepo,
        aiProviders,
        aiCurator,
      });

      const regRes = await app.request('/api/v2/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'hygiene@sonara.com',
          username: 'hygiene',
          password: 'Password123!',
        }),
      });
      const { accessToken, user } = await regRes.json();
      const authHeaders = {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      };

      const t1 = await repo.createTrack({
        ownerId: user.id,
        visibility: 'shared',
        title: 'Hà Anh Tuấn - Tháng Tư Là Lời Nói Dối Của Em (Official MV)',
        status: 'ready',
        sourceType: 'youtube',
        losslessKey: 'audio/master/1/alac.m4a',
        durationMs: 260_000,
      });
      const t2 = await repo.createTrack({
        ownerId: user.id,
        visibility: 'shared',
        title: 'Hà Anh Tuấn - Tháng Tư Là Lời Nói Dối Của Em [Lyrics]',
        status: 'ready',
        sourceType: 'youtube',
        durationMs: 258_000,
      });

      // Seed a legacy fetch_missing_track action (should be auto-pruned on overview)
      await aiRepo.createAction({
        ownerId: user.id,
        trackId: null,
        actionType: 'fetch_missing_track',
        payloadJson: { title: 'Lối Nhỏ', artistName: 'Đen' },
        reason: 'Legacy blind fetch suggestion',
      });

      await aiCurator.reviewTrack(user.id, t1.id, { skipExternalLlm: true });
      await aiCurator.reviewTrack(user.id, t2.id, { skipExternalLlm: true });

      const ovRes = await app.request('/api/v2/ai/overview', { headers: authHeaders });
      expect(ovRes.status).toBe(200);
      const ov = await ovRes.json();

      // Legacy fetch_missing_track was auto-pruned
      expect(ov.pendingActions.some((a: any) => a.actionType === 'fetch_missing_track')).toBe(
        false,
      );
      // Duplicate pair created ONLY ONCE (never symmetric 2 rows) with structured Keep vs Delete metadata
      const dupActions = ov.pendingActions.filter((a: any) => a.actionType === 'remove_duplicate');
      expect(dupActions).toHaveLength(1);
      expect(dupActions[0].payload.keepTrackId).toBe(t1.id);
      expect(dupActions[0].payload.keepQuality).toBe('Lossless');
      expect(dupActions[0].payload.targetDeleteTrackId).toBe(t2.id);

      // Safe batch apply applies ONLY rename_track actions and leaves remove_duplicate untouched
      const batchRes = await app.request('/api/v2/ai/actions/resolve-batch', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ mode: 'apply_safe' }),
      });
      expect(batchRes.status).toBe(200);
      const batch = await batchRes.json();
      expect(batch.appliedIds.length).toBeGreaterThanOrEqual(1);

      const ovAfterRes = await app.request('/api/v2/ai/overview', { headers: authHeaders });
      const ovAfter = await ovAfterRes.json();
      expect(ovAfter.pendingActions.some((a: any) => a.actionType === 'rename_track')).toBe(false);
      expect(
        ovAfter.pendingActions.filter((a: any) => a.actionType === 'remove_duplicate'),
      ).toHaveLength(1);
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
