import { Disc3, Heart, Link2, Radio, Search, Smartphone, Upload, Wand2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  type WebTrackItem,
  apiFetch,
  connectRealtimeEvents,
  loadSavedTokens,
  saveTokens,
  uploadTrackDirectToS3,
} from './api/client.js';
import { StudioPlayerBar } from './components/StudioPlayerBar.js';
import { usePlayerStore } from './store/playerStore.js';

export function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(loadSavedTokens()));
  const [loginInput, setLoginInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [tracks, setTracks] = useState<WebTrackItem[]>([]);
  const [query, setQuery] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [handoffDevice, setHandoffDevice] = useState<{
    deviceName: string;
    trackId: number;
    positionMs: number;
  } | null>(null);

  const playTrack = usePlayerStore((s) => s.playTrack);
  const seekTo = usePlayerStore((s) => s.seekTo);

  const loadTracks = useCallback(async (search = '') => {
    try {
      const qs = search ? `?query=${encodeURIComponent(search)}` : '';
      const res = await apiFetch<{ items: WebTrackItem[] }>(`/api/v2/tracks${qs}`);
      setTracks(res.items);
    } catch {
      // Unauthenticated or empty catalog
    }
  }, []);

  useEffect(() => {
    void loadTracks(query);
  }, [loadTracks, query]);

  useEffect(() => {
    if (!isAuthenticated) return;
    return connectRealtimeEvents((type, payload) => {
      if (type === 'track.ready') {
        setStatusBanner(`Đã sẵn sàng phát CMAF HLS: ${String(payload.title ?? '')}`);
        void loadTracks(query);
      } else if (type === 'track.enriched') {
        setStatusBanner(
          `AI DSP hoàn tất: ${String(payload.bpm ?? '')} BPM • Key ${String(payload.camelotKey ?? '')}`,
        );
        void loadTracks(query);
      } else if (type === 'player.handoff' && payload.activePlatform === 'ios') {
        setHandoffDevice({
          deviceName: String(payload.activeDeviceName ?? 'iPhone'),
          trackId: Number(payload.currentTrackId ?? 0),
          positionMs: Number(payload.positionMs ?? 0),
        });
      }
    });
  }, [isAuthenticated, loadTracks, query]);

  const handleAuthSubmit = async (mode: 'login' | 'register') => {
    try {
      const body =
        mode === 'login'
          ? { emailOrUsername: loginInput, password: passwordInput, clientPlatform: 'web' }
          : {
              email: loginInput.includes('@') ? loginInput : `${loginInput}@music.local`,
              username: loginInput.split('@')[0] ?? loginInput,
              password: passwordInput,
            };
      const session = await apiFetch<{ accessToken: string; refreshToken: string }>(
        `/api/v2/auth/${mode}`,
        { method: 'POST', body: JSON.stringify(body) },
      );
      saveTokens(session);
      setIsAuthenticated(true);
      void loadTracks();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    }
  };

  const handleDirectUpload = async (file: File) => {
    setStatusBanner(`Đang băm SHA-256 & tải trực tiếp ${file.name} lên S3...`);
    try {
      const res = await uploadTrackDirectToS3(file);
      setStatusBanner(
        res.deduplicated
          ? 'Khớp mã băm SHA-256 (0.2s Instant Deduplication) — không cần tải lại!'
          : `Đã đẩy vào hàng đợi ưu tiên cao ingest-fast (Track #${res.trackId})`,
      );
      void loadTracks(query);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Lỗi tải file');
    }
  };

  const handleIngestExternalLink = async () => {
    if (!externalUrl.trim()) return;
    try {
      const res = await apiFetch<{ provider?: string; status: string }>('/api/v2/ingest/link', {
        method: 'POST',
        body: JSON.stringify({ url: externalUrl }),
      });
      setExternalUrl('');
      setStatusBanner(`Đã nhận link ${res.provider ?? 'external'} (${res.status})`);
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Không thể thêm link');
    }
  };

  const handleTriggerAutoMix = async () => {
    try {
      const mix = await apiFetch<{ title: string }>('/api/v2/mixes/auto', {
        method: 'POST',
        body: JSON.stringify({ trackCount: 6, useStemSeparation: true, energyFlow: 'progressive' }),
      });
      setStatusBanner(`Đang kết xuất ngầm bản phối "${mix.title}" trên hàng đợi mix-render...`);
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : 'Cần tối thiểu 2 bài hát sẵn sàng để tạo Auto-Mix',
      );
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-zinc-950 via-zinc-950 to-black pb-32">
      <header className="sticky top-0 z-30 border-b border-white/5 bg-zinc-950/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 shadow-lg shadow-rose-500/20">
              <Disc3 className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Personal Music v2</h1>
              <p className="text-[11px] text-zinc-400">
                Apple CMAF • ALAC Lossless • pgvector Radio • iOS Handoff
              </p>
            </div>
          </div>

          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-zinc-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm không dấu bài hát, nghệ sĩ, BPM..."
              className="w-full rounded-xl border border-white/10 bg-zinc-900/90 py-2 pr-4 pl-10 text-sm outline-none focus:border-rose-500"
            />
          </div>

          {!isAuthenticated ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Username / Email"
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                className="w-36 rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs"
              />
              <input
                type="password"
                placeholder="Mật khẩu"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-28 rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => void handleAuthSubmit('login')}
                className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-400"
              >
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => void handleAuthSubmit('register')}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs hover:bg-white/5"
              >
                Đăng ký
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                saveTokens(null);
                setIsAuthenticated(false);
              }}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-400 hover:text-white"
            >
              Đăng xuất
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 pt-8">
        {statusBanner && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {statusBanner}
          </div>
        )}

        {handoffDevice && (
          <button
            type="button"
            onClick={() => {
              const target = tracks.find((t) => t.id === handoffDevice.trackId);
              if (target) {
                void playTrack(target, tracks).then(() => seekTo(handoffDevice.positionMs));
                setHandoffDevice(null);
              }
            }}
            className="flex w-full items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-3.5 text-left transition hover:bg-emerald-500/15"
          >
            <div className="flex items-center gap-3">
              <Smartphone className="h-5 w-5 text-emerald-400" />
              <div>
                <p className="text-sm font-semibold text-emerald-200">
                  Đang phát trên {handoffDevice.deviceName}
                </p>
                <p className="text-xs text-emerald-300/80">
                  Chạm để chuyển phiên phát sang trình duyệt Studio Web ngay lập tức
                </p>
              </div>
            </div>
          </button>
        )}

        {isAuthenticated && (
          <section className="grid gap-4 md:grid-cols-3">
            <label className="flex cursor-pointer items-center gap-4 rounded-2xl border border-dashed border-white/15 bg-zinc-900/50 p-5 transition hover:border-rose-500/60">
              <Upload className="h-7 w-7 text-rose-400" />
              <div>
                <p className="text-sm font-semibold">Direct S3 Hi-Res Upload</p>
                <p className="text-xs text-zinc-400">FLAC / WAV / ALAC / MP3 (SHA-256 Dedup)</p>
              </div>
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleDirectUpload(file);
                }}
              />
            </label>

            <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-zinc-900/50 p-4">
              <Link2 className="h-5 w-5 shrink-0 text-sky-400" />
              <input
                type="url"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="Dán link YouTube / SoundCloud / Bandcamp..."
                className="min-w-0 flex-1 bg-transparent text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => void handleIngestExternalLink()}
                className="rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/30"
              >
                Thu nạp
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleTriggerAutoMix()}
              className="flex items-center gap-4 rounded-2xl border border-purple-500/25 bg-purple-500/10 p-5 text-left transition hover:bg-purple-500/15"
            >
              <Wand2 className="h-7 w-7 text-purple-400" />
              <div>
                <p className="text-sm font-semibold text-purple-200">AI Stem Harmonic Mix</p>
                <p className="text-xs text-purple-300/75">Phối tự động theo vòng Camelot & BPM</p>
              </div>
            </button>
          </section>
        )}

        <section>
          <h2 className="mb-4 text-base font-semibold text-zinc-200">
            Kho nhạc ({tracks.length} bản thu)
          </h2>
          <div className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/40">
            {tracks.length === 0 ? (
              <p className="py-16 text-center text-sm text-zinc-500">
                Kho nhạc đang trống — tải lên file FLAC/MP3 hoặc dán link để bắt đầu.
              </p>
            ) : (
              tracks.map((track) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 transition hover:bg-white/[0.03]"
                >
                  <button
                    type="button"
                    disabled={track.status !== 'ready'}
                    onClick={() => void playTrack(track, tracks)}
                    className="min-w-0 flex-1 text-left disabled:opacity-50"
                  >
                    <p className="truncate font-medium text-zinc-100">{track.title}</p>
                    <p className="text-xs text-zinc-500">
                      Trạng thái: {track.status}
                      {track.audioFeatures?.bpm
                        ? ` • ${Math.round(track.audioFeatures.bpm)} BPM • ${track.audioFeatures.camelotKey ?? ''}`
                        : ''}
                    </p>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void apiFetch<{ items: WebTrackItem[] }>(
                          `/api/v2/tracks/${track.id}/radio`,
                        ).then((r) => {
                          if (r.items.length > 0) void playTrack(track, [track, ...r.items]);
                        });
                      }}
                      className="rounded-lg p-2 text-zinc-400 hover:bg-white/5 hover:text-rose-400"
                      title="Phát Track Radio tương đồng bằng pgvector"
                    >
                      <Radio className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void apiFetch(`/api/v2/me/favorites/${track.id}`, {
                          method: track.isFavorite ? 'DELETE' : 'PUT',
                        }).then(() => loadTracks(query));
                      }}
                      className={`rounded-lg p-2 ${track.isFavorite ? 'text-rose-500' : 'text-zinc-500 hover:text-zinc-300'}`}
                    >
                      <Heart
                        className="h-4 w-4"
                        fill={track.isFavorite ? 'currentColor' : 'none'}
                      />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>

      <StudioPlayerBar />
    </div>
  );
}
