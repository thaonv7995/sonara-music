import {
  BarChart3,
  Command,
  Compass,
  Disc3,
  FileText,
  FolderPlus,
  Heart,
  Library,
  Link2,
  ListMusic,
  LogOut,
  Moon,
  Plus,
  Radio,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  type WebTrackItem,
  apiFetch,
  connectRealtimeEvents,
  loadSavedTokens,
  saveTokens,
  uploadTrackDirectToS3,
} from './api/client.js';
import { CommandPaletteModal, LyricsEditorModal } from './components/StudioModals.js';
import { StudioPlayerBar } from './components/StudioPlayerBar.js';
import { usePlayerStore } from './store/playerStore.js';

type ActiveSection = 'discover' | 'library' | 'playlists' | 'mixes' | 'analytics' | 'settings';

interface PlaylistItem {
  id: number;
  title: string;
  description: string | null;
  visibility: 'private' | 'shared' | 'public_link';
  trackCount: number;
}

interface MixItem {
  id: number;
  title: string;
  mixType: 'manual' | 'auto' | 'stem_ai';
  status: 'queued' | 'processing' | 'ready' | 'failed';
  progressPercent: number;
  targetBpm: number | null;
  energyFlow: string;
  trackIds: number[];
}

interface ListeningStats {
  totalTracksVisible: number;
  totalFavorites: number;
  totalPlaylists: number;
  totalPlays: number;
  totalDurationPlayedMs: number;
  recentTracks: WebTrackItem[];
}

export function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(loadSavedTokens()));
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [section, setSection] = useState<ActiveSection>('discover');
  const [theme, setTheme] = useState<'dark' | 'light'>(
    () => (localStorage.getItem('pm2.theme') as 'dark' | 'light') || 'dark',
  );

  const [tracks, setTracks] = useState<WebTrackItem[]>([]);
  const [favorites, setFavorites] = useState<WebTrackItem[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistItem[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<{
    playlist: PlaylistItem;
    tracks: WebTrackItem[];
  } | null>(null);
  const [mixes, setMixes] = useState<MixItem[]>([]);
  const [stats, setStats] = useState<ListeningStats | null>(null);

  // Filters & Modals
  const [query, setQuery] = useState('');
  const [camelotFilter, setCamelotFilter] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [editingLyricsTrack, setEditingLyricsTrack] = useState<WebTrackItem | null>(null);

  // Playlist & Auto-Mix Creation Forms
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [smartMinBpm, setSmartMinBpm] = useState(118);
  const [smartMaxBpm, setSmartMaxBpm] = useState(130);
  const [smartTitle, setSmartTitle] = useState('');
  const [mixCount, setMixCount] = useState(6);
  const [mixFlow, setMixFlow] = useState<'consistent' | 'progressive' | 'peak_time'>('progressive');
  const [mixUseStems, setMixUseStems] = useState(true);

  const [handoffDevice, setHandoffDevice] = useState<{
    deviceName: string;
    trackId: number;
    positionMs: number;
  } | null>(null);

  const { currentTrack, playTrack, seekTo, reloadCurrentLyrics, crossfadeSec, setCrossfadeSec } =
    usePlayerStore();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('pm2.theme', theme);
  }, [theme]);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const refreshAllData = useCallback(async () => {
    const params = new URLSearchParams();
    if (query) params.set('query', query);
    if (camelotFilter) params.set('camelotKey', camelotFilter);
    const qs = params.toString() ? `?${params.toString()}` : '';

    const tracksPromise = apiFetch<{ items: WebTrackItem[] }>(`/api/v2/tracks${qs}`).catch(() => ({
      items: [],
    }));
    const playlistsPromise = apiFetch<{ items: PlaylistItem[] }>('/api/v2/playlists').catch(() => ({
      items: [],
    }));

    const [tRes, pRes] = await Promise.all([tracksPromise, playlistsPromise]);
    setTracks(tRes.items);
    setPlaylists(pRes.items);

    if (isAuthenticated) {
      const [favRes, mixRes, stRes] = await Promise.all([
        apiFetch<{ items: WebTrackItem[] }>('/api/v2/me/favorites').catch(() => ({ items: [] })),
        apiFetch<{ items: MixItem[] }>('/api/v2/mixes').catch(() => ({ items: [] })),
        apiFetch<ListeningStats>('/api/v2/me/stats').catch(() => null),
      ]);
      setFavorites(favRes.items);
      setMixes(mixRes.items);
      if (stRes) setStats(stRes);
    }
  }, [camelotFilter, isAuthenticated, query]);

  useEffect(() => {
    void refreshAllData();
  }, [refreshAllData]);

  useEffect(() => {
    if (!isAuthenticated) return;
    return connectRealtimeEvents((type, payload) => {
      if (type === 'track.ready') {
        setStatusBanner(`Đã sẵn sàng phát Apple CMAF HLS: ${String(payload.title ?? '')}`);
        void refreshAllData();
      } else if (type === 'track.enriched') {
        setStatusBanner(
          `AI DSP hoàn tất: ${String(payload.bpm ?? '')} BPM • Key ${String(payload.camelotKey ?? '')}`,
        );
        void refreshAllData();
      } else if (type === 'mix.progress' || type === 'mix.ready') {
        void refreshAllData();
      } else if (type === 'player.handoff' && payload.activePlatform === 'ios') {
        setHandoffDevice({
          deviceName: String(payload.activeDeviceName ?? 'iPhone'),
          trackId: Number(payload.currentTrackId ?? 0),
          positionMs: Number(payload.positionMs ?? 0),
        });
      }
    });
  }, [isAuthenticated, refreshAllData]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const body =
        authMode === 'login'
          ? { emailOrUsername: authEmail, password: authPassword, clientPlatform: 'web' }
          : {
              email: authEmail,
              username: authUsername || authEmail.split('@')[0],
              password: authPassword,
            };
      const session = await apiFetch<{ accessToken: string; refreshToken: string }>(
        `/api/v2/auth/${authMode}`,
        { method: 'POST', body: JSON.stringify(body) },
      );
      saveTokens(session);
      setIsAuthenticated(true);
      setStatusBanner(null);
      void refreshAllData();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Xác thực thất bại');
    }
  };

  const handleDirectUpload = async (file: File) => {
    setStatusBanner(`Đang tính mã băm SHA-256 & tải trực tiếp ${file.name} lên S3...`);
    try {
      const res = await uploadTrackDirectToS3(file);
      setStatusBanner(
        res.deduplicated
          ? '✓ Khớp SHA-256 (0.2s Instant Deduplication) — liên kết tức thì không cần upload lại!'
          : `✓ Đã xếp hàng ưu tiên cao ingest-fast (Track #${res.trackId})`,
      );
      void refreshAllData();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Lỗi tải file');
    }
  };

  const openPlaylistDetail = async (id: number) => {
    const detail = await apiFetch<{ playlist: PlaylistItem; tracks: WebTrackItem[] }>(
      `/api/v2/playlists/${id}`,
    );
    setSelectedPlaylist(detail);
  };

  const isLight = theme === 'light';

  // Dedicated Glassmorphic Onboarding / Sign-In Screen when unauthenticated
  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-zinc-950 via-zinc-900 to-rose-950/40 p-6 text-zinc-100">
        <div className="w-full max-w-md rounded-3xl border border-white/15 bg-zinc-900/80 p-8 shadow-2xl backdrop-blur-2xl">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-amber-500 shadow-lg shadow-rose-500/25">
              <Disc3 className="h-7 w-7 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Personal Music v2</h1>
              <p className="text-xs text-zinc-400">Hi-Res Apple CMAF • ALAC • AI DJ Studio</p>
            </div>
          </div>

          <div className="mb-6 grid grid-cols-2 rounded-xl bg-zinc-950 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`rounded-lg py-2 ${authMode === 'login' ? 'bg-rose-500 text-white' : 'text-zinc-400'}`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => setAuthMode('register')}
              className={`rounded-lg py-2 ${authMode === 'register' ? 'bg-rose-500 text-white' : 'text-zinc-400'}`}
            >
              Tạo tài khoản
            </button>
          </div>

          {statusBanner && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {statusBanner}
            </div>
          )}

          <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-3.5">
            <input
              type="text"
              required
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder={
                authMode === 'login' ? 'Email hoặc Username' : 'Email (vd: thao@music.vn)'
              }
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-3 text-sm outline-none focus:border-rose-500"
            />
            {authMode === 'register' && (
              <input
                type="text"
                required
                minLength={3}
                value={authUsername}
                onChange={(e) => setAuthUsername(e.target.value)}
                placeholder="Username (vd: thao_hires)"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-3 text-sm outline-none focus:border-rose-500"
              />
            )}
            <input
              type="password"
              required
              minLength={8}
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              placeholder="Mật khẩu (tối thiểu 8 ký tự)"
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-3 text-sm outline-none focus:border-rose-500"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-rose-500 py-3 text-sm font-semibold text-white shadow-lg shadow-rose-500/25 transition hover:bg-rose-400"
            >
              {authMode === 'login' ? 'Vào phòng nghe Studio' : 'Khởi tạo Kho nhạc Cá nhân'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex min-h-screen pb-32 transition-colors ${
        isLight ? 'bg-zinc-50 text-zinc-900' : 'bg-zinc-950 text-zinc-100'
      }`}
    >
      {/* Left Studio Sidebar */}
      <aside
        className={`hidden w-64 shrink-0 flex-col justify-between border-r p-5 md:flex ${
          isLight ? 'border-zinc-200 bg-white' : 'border-white/10 bg-zinc-950'
        }`}
      >
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-amber-500">
              <Disc3 className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="text-sm font-bold">Personal Music</p>
              <p className="text-[10px] text-rose-400">v2 Hi-Res Studio</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs ${
              isLight
                ? 'border-zinc-200 bg-zinc-100 text-zinc-600'
                : 'border-white/10 bg-zinc-900 text-zinc-400'
            }`}
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5" /> Tìm nhanh...
            </span>
            <kbd className="rounded bg-black/20 px-1.5 py-0.5 text-[10px]">⌘K</kbd>
          </button>

          <nav className="space-y-1">
            {(
              [
                ['discover', 'Khám phá', Compass],
                ['library', 'Kho nhạc & Upload', Library],
                ['playlists', 'Playlists & Smart', ListMusic],
                ['mixes', 'DJ Mix Studio', Wand2],
                ['analytics', 'Thống kê nghe', BarChart3],
                ['settings', 'Cài đặt & Giao diện', Settings],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    active
                      ? 'bg-rose-500 text-white shadow-md shadow-rose-500/20'
                      : isLight
                        ? 'text-zinc-600 hover:bg-zinc-100'
                        : 'text-zinc-400 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => {
            saveTokens(null);
            setIsAuthenticated(false);
          }}
          className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-zinc-500 hover:text-rose-400"
        >
          <LogOut className="h-4 w-4" /> Đăng xuất
        </button>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 px-6 pt-6 lg:px-10">
        {/* Top Search & Quick Theme Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="relative flex-1 max-w-lg">
            <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-zinc-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm không dấu bài hát, nghệ sĩ (vd: son tung, chung ta)..."
              className={`w-full rounded-xl border py-2 pr-4 pl-10 text-sm outline-none focus:border-rose-500 ${
                isLight
                  ? 'border-zinc-300 bg-white text-zinc-900'
                  : 'border-white/10 bg-zinc-900 text-zinc-100'
              }`}
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCommandPalette(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-400"
            >
              <Command className="h-3.5 w-3.5" /> ⌘K
            </button>
            <button
              type="button"
              onClick={() => setTheme(isLight ? 'dark' : 'light')}
              className="rounded-xl border border-white/10 p-2 text-zinc-400 hover:text-rose-400"
              title="Đổi giao diện Sáng / Tối"
            >
              {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {statusBanner && (
          <div className="mb-6 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-300">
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
            className="mb-6 flex w-full items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-5 py-3.5 text-left"
          >
            <div className="flex items-center gap-3">
              <Smartphone className="h-5 w-5 text-emerald-400" />
              <div>
                <p className="text-sm font-semibold text-emerald-300">
                  Đang phát trên {handoffDevice.deviceName}
                </p>
                <p className="text-xs text-emerald-400/80">
                  Chạm để nhận phiên Handoff từ iPhone sang Studio Web ngay lập tức
                </p>
              </div>
            </div>
          </button>
        )}

        {/* SECTION 1: DISCOVER */}
        {section === 'discover' && (
          <div className="space-y-8">
            <div className="rounded-3xl bg-gradient-to-r from-rose-600 via-pink-600 to-amber-500 p-8 text-white shadow-xl">
              <span className="inline-flex items-center gap-1 rounded-full bg-black/25 px-3 py-1 text-xs font-semibold">
                <Sparkles className="h-3.5 w-3.5" /> Chuẩn Apple HLS CMAF + ALAC Lossless
              </span>
              <h2 className="mt-3 text-2xl font-bold">Không gian Âm nhạc Cá nhân Thế hệ 2</h2>
              <p className="mt-1 max-w-2xl text-sm text-white/85">
                Phát trực tuyến fMP4 0ms Gapless, tự động chuẩn hoá âm lượng -14 LUFS, gợi ý Track
                Radio bằng vector âm thanh 512 chiều và đồng bộ tức thì với ứng dụng Native iOS 18.
              </p>
            </div>

            {favorites.length > 0 && (
              <div>
                <h3 className="mb-3 text-base font-bold">Bài hát Đã thích ({favorites.length})</h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {favorites.slice(0, 6).map((fav) => (
                    <button
                      key={fav.id}
                      type="button"
                      onClick={() => void playTrack(fav, favorites)}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-zinc-900/50 p-4 text-left transition hover:border-rose-500/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{fav.title}</p>
                        <p className="text-xs text-zinc-400">
                          {fav.audioFeatures?.bpm
                            ? `${Math.round(fav.audioFeatures.bpm)} BPM • ${fav.audioFeatures.camelotKey ?? ''}`
                            : 'Hi-Res Ready'}
                        </p>
                      </div>
                      <Heart className="h-4 w-4 shrink-0 text-rose-500" fill="currentColor" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 className="mb-3 text-base font-bold">Mới thêm gần đây</h3>
              <TrackTable
                tracks={tracks.slice(0, 15)}
                playlists={playlists}
                currentTrackId={currentTrack?.id ?? null}
                onPlay={(t) => void playTrack(t, tracks)}
                onRadio={(t) => {
                  void apiFetch<{ items: WebTrackItem[] }>(`/api/v2/tracks/${t.id}/radio`).then(
                    (r) => void playTrack(t, [t, ...r.items]),
                  );
                }}
                onToggleFav={(t) => {
                  void apiFetch(`/api/v2/me/favorites/${t.id}`, {
                    method: t.isFavorite ? 'DELETE' : 'PUT',
                  }).then(() => refreshAllData());
                }}
                onEditLyrics={(t) => setEditingLyricsTrack(t)}
                onAddToPlaylist={(playlistId, trackId) => {
                  void apiFetch(`/api/v2/playlists/${playlistId}/tracks`, {
                    method: 'POST',
                    body: JSON.stringify({ trackId }),
                  }).then(() => {
                    setStatusBanner('✓ Đã thêm bài hát vào Playlist');
                    void refreshAllData();
                  });
                }}
              />
            </div>
          </div>
        )}

        {/* SECTION 2: LIBRARY & DIRECT INGEST */}
        {section === 'library' && (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="flex cursor-pointer items-center gap-4 rounded-2xl border border-dashed border-rose-500/40 bg-rose-500/5 p-5 transition hover:bg-rose-500/10">
                <Upload className="h-8 w-8 text-rose-400" />
                <div>
                  <p className="text-sm font-semibold">
                    Tải lên trực tiếp S3 (Hi-Res FLAC / WAV / MP3)
                  </p>
                  <p className="text-xs text-zinc-400">
                    Tự động băm WebCrypto SHA-256 chống trùng 0.2s & tạo luồng ALAC/CMAF
                  </p>
                </div>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleDirectUpload(f);
                  }}
                />
              </label>

              <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-zinc-900/50 p-5">
                <Link2 className="h-6 w-6 shrink-0 text-sky-400" />
                <input
                  type="url"
                  value={externalUrl}
                  onChange={(e) => setExternalUrl(e.target.value)}
                  placeholder="Dán link YouTube, YT Music, SoundCloud, Bandcamp..."
                  className="min-w-0 flex-1 bg-transparent text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!externalUrl.trim()) return;
                    void apiFetch('/api/v2/ingest/link', {
                      method: 'POST',
                      body: JSON.stringify({ url: externalUrl }),
                    }).then(() => {
                      setExternalUrl('');
                      setStatusBanner('✓ Đã xếp hàng thu nạp link nhạc ngoại');
                      void refreshAllData();
                    });
                  }}
                  className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-400"
                >
                  Thu nạp
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-zinc-400">Lọc theo khóa hòa âm Camelot:</span>
              {['', '8A', '8B', '9A', '9B', '7A', '10A', '11B'].map((key) => (
                <button
                  key={key || 'all'}
                  type="button"
                  onClick={() => setCamelotFilter(key)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    camelotFilter === key
                      ? 'bg-rose-500 text-white'
                      : 'border border-white/10 text-zinc-400 hover:text-white'
                  }`}
                >
                  {key || 'Tất cả'}
                </button>
              ))}
            </div>

            <TrackTable
              tracks={tracks}
              playlists={playlists}
              currentTrackId={currentTrack?.id ?? null}
              onPlay={(t) => void playTrack(t, tracks)}
              onRadio={(t) => {
                void apiFetch<{ items: WebTrackItem[] }>(`/api/v2/tracks/${t.id}/radio`).then(
                  (r) => void playTrack(t, [t, ...r.items]),
                );
              }}
              onToggleFav={(t) => {
                void apiFetch(`/api/v2/me/favorites/${t.id}`, {
                  method: t.isFavorite ? 'DELETE' : 'PUT',
                }).then(() => refreshAllData());
              }}
              onEditLyrics={(t) => setEditingLyricsTrack(t)}
              onAddToPlaylist={(playlistId, trackId) => {
                void apiFetch(`/api/v2/playlists/${playlistId}/tracks`, {
                  method: 'POST',
                  body: JSON.stringify({ trackId }),
                }).then(() => {
                  setStatusBanner('✓ Đã thêm bài hát vào Playlist');
                  void refreshAllData();
                });
              }}
            />
          </div>
        )}

        {/* SECTION 3: PLAYLISTS & SMART PLAYLISTS */}
        {section === 'playlists' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold">
                  <FolderPlus className="h-4 w-4 text-rose-400" /> Tạo Playlist mới
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newPlaylistTitle}
                    onChange={(e) => setNewPlaylistTitle(e.target.value)}
                    placeholder="Tên Playlist (vd: Acoustic Đêm Khuya)"
                    className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newPlaylistTitle.trim()) return;
                      void apiFetch('/api/v2/playlists', {
                        method: 'POST',
                        body: JSON.stringify({ title: newPlaylistTitle, visibility: 'private' }),
                      }).then(() => {
                        setNewPlaylistTitle('');
                        void refreshAllData();
                      });
                    }}
                    className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white"
                  >
                    Tạo
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-purple-500/25 bg-purple-500/5 p-5">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-purple-300">
                  <Sparkles className="h-4 w-4" /> Smart Playlist (Tự động lọc theo BPM)
                </h3>
                <div className="space-y-3 text-xs">
                  <input
                    type="text"
                    value={smartTitle}
                    onChange={(e) => setSmartTitle(e.target.value)}
                    placeholder="Tên Smart Playlist (vd: Running 120-130 BPM)"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <label>
                      BPM tối thiểu:
                      <input
                        type="number"
                        value={smartMinBpm}
                        onChange={(e) => setSmartMinBpm(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-950 px-2 py-1.5"
                      />
                    </label>
                    <label>
                      BPM tối đa:
                      <input
                        type="number"
                        value={smartMaxBpm}
                        onChange={(e) => setSmartMaxBpm(Number(e.target.value))}
                        className="mt-1 w-full rounded-lg border border-white/10 bg-zinc-950 px-2 py-1.5"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!smartTitle.trim()) return;
                      void apiFetch<{ title: string; tracks: WebTrackItem[] }>(
                        '/api/v2/playlists/smart',
                        {
                          method: 'POST',
                          body: JSON.stringify({
                            title: smartTitle,
                            rules: { minBpm: smartMinBpm, maxBpm: smartMaxBpm, limit: 40 },
                          }),
                        },
                      ).then((res) => {
                        setSmartTitle('');
                        setStatusBanner(
                          `✓ Smart Playlist "${res.title}" khớp ${res.tracks.length} bài hát!`,
                        );
                        if (res.tracks[0]) void playTrack(res.tracks[0], res.tracks);
                      });
                    }}
                    className="w-full rounded-xl bg-purple-500 py-2 font-semibold text-white hover:bg-purple-400"
                  >
                    Tạo & Phát Smart Playlist
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {playlists.map((pl) => (
                  <div
                    key={pl.id}
                    className="flex items-center justify-between rounded-2xl border border-white/10 bg-zinc-900/40 px-4 py-3"
                  >
                    <button
                      type="button"
                      onClick={() => void openPlaylistDetail(pl.id)}
                      className="text-left"
                    >
                      <p className="text-sm font-semibold">{pl.title}</p>
                      <p className="text-xs text-zinc-400">
                        {pl.trackCount} bài • {pl.visibility}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void apiFetch(`/api/v2/playlists/${pl.id}`, { method: 'DELETE' }).then(() =>
                          refreshAllData(),
                        );
                      }}
                      className="text-zinc-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-zinc-900/40 p-5">
              {selectedPlaylist ? (
                <>
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h3 className="text-base font-bold">{selectedPlaylist.playlist.title}</h3>
                      <p className="text-xs text-zinc-400">
                        {selectedPlaylist.tracks.length} bản thu trong danh sách
                      </p>
                    </div>
                    {selectedPlaylist.tracks[0] && (
                      <button
                        type="button"
                        onClick={() =>
                          void playTrack(selectedPlaylist.tracks[0]!, selectedPlaylist.tracks)
                        }
                        className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white"
                      >
                        Phát tất cả
                      </button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {selectedPlaylist.tracks.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => void playTrack(t, selectedPlaylist.tracks)}
                          className="truncate font-medium"
                        >
                          {t.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void apiFetch(
                              `/api/v2/playlists/${selectedPlaylist.playlist.id}/tracks/${t.id}`,
                              { method: 'DELETE' },
                            ).then(() => openPlaylistDetail(selectedPlaylist.playlist.id));
                          }}
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          Xoá
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="py-20 text-center text-xs text-zinc-500">
                  Chọn một Playlist bên trái để xem và phát các bài hát.
                </p>
              )}
            </div>
          </div>
        )}

        {/* SECTION 4: DJ MIX STUDIO */}
        {section === 'mixes' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-purple-500/30 bg-purple-500/10 p-6">
              <h3 className="mb-4 flex items-center gap-2 text-base font-bold text-purple-200">
                <Wand2 className="h-5 w-5" /> Phòng phối AI Stem DJ
              </h3>
              <div className="space-y-4 text-xs">
                <label className="block">
                  Số lượng bài hát ({mixCount} bài):
                  <input
                    type="range"
                    min={2}
                    max={15}
                    value={mixCount}
                    onChange={(e) => setMixCount(Number(e.target.value))}
                    className="mt-1 w-full accent-purple-500"
                  />
                </label>

                <label className="block">
                  Đường cong năng lượng (Energy Flow):
                  <select
                    value={mixFlow}
                    onChange={(e) =>
                      setMixFlow(e.target.value as 'consistent' | 'progressive' | 'peak_time')
                    }
                    className="mt-1 w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2"
                  >
                    <option value="progressive">Progressive (Tăng dần cao trào)</option>
                    <option value="consistent">Consistent (Giữ nhịp ổn định)</option>
                    <option value="peak_time">Peak Time (Năng lượng cao)</option>
                  </select>
                </label>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={mixUseStems}
                    onChange={(e) => setMixUseStems(e.target.checked)}
                  />
                  <span>Tách Vocal/Beat bằng AI Stem khi nối bài</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    void apiFetch('/api/v2/mixes/auto', {
                      method: 'POST',
                      body: JSON.stringify({
                        trackCount: mixCount,
                        energyFlow: mixFlow,
                        useStemSeparation: mixUseStems,
                      }),
                    })
                      .then(() => {
                        setStatusBanner(
                          '✓ Đã đẩy bản phối vào hàng đợi độc lập mix-render (không chặn upload nhạc)!',
                        );
                        void refreshAllData();
                      })
                      .catch((err: Error) => setStatusBanner(err.message));
                  }}
                  className="w-full rounded-xl bg-purple-500 py-2.5 font-semibold text-white hover:bg-purple-400"
                >
                  Khởi tạo Bản phối Tự động
                </button>
              </div>
            </div>

            <div className="space-y-3 lg:col-span-2">
              <h3 className="text-base font-bold">Danh sách Bản phối DJ ({mixes.length})</h3>
              {mixes.length === 0 ? (
                <p className="rounded-2xl border border-white/10 py-16 text-center text-xs text-zinc-500">
                  Chưa có bản phối nào. Hãy tạo bản phối đầu tiên ở khung bên trái!
                </p>
              ) : (
                mixes.map((mix) => (
                  <div
                    key={mix.id}
                    className="rounded-2xl border border-white/10 bg-zinc-900/50 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold">{mix.title}</p>
                        <p className="text-xs text-zinc-400">
                          {mix.mixType.toUpperCase()} • {mix.trackIds.length} bài •{' '}
                          {mix.targetBpm ? `${mix.targetBpm} BPM` : ''} • Trạng thái: {mix.status}
                        </p>
                      </div>
                      <span className="rounded-full bg-purple-500/20 px-3 py-1 text-xs font-semibold text-purple-300">
                        {mix.status === 'ready' ? '100% Ready' : `${mix.progressPercent}%`}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* SECTION 5: ANALYTICS */}
        {section === 'analytics' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5">
                <p className="text-xs text-zinc-400">Tổng lượt phát cá nhân</p>
                <p className="mt-1 text-2xl font-bold text-rose-400">{stats?.totalPlays ?? 0}</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5">
                <p className="text-xs text-zinc-400">Thời lượng thưởng thức</p>
                <p className="mt-1 text-2xl font-bold text-amber-400">
                  {Math.round((stats?.totalDurationPlayedMs ?? 0) / 60_000)} phút
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5">
                <p className="text-xs text-zinc-400">Bài hát Yêu thích</p>
                <p className="mt-1 text-2xl font-bold text-emerald-400">
                  {stats?.totalFavorites ?? 0}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5">
                <p className="text-xs text-zinc-400">Playlists sở hữu</p>
                <p className="mt-1 text-2xl font-bold text-sky-400">{stats?.totalPlaylists ?? 0}</p>
              </div>
            </div>

            {stats && stats.recentTracks.length > 0 && (
              <div>
                <h3 className="mb-3 text-base font-bold">Nghe gần đây</h3>
                <TrackTable
                  tracks={stats.recentTracks}
                  playlists={playlists}
                  currentTrackId={currentTrack?.id ?? null}
                  onPlay={(t) => void playTrack(t, stats.recentTracks)}
                  onRadio={(t) => {
                    void apiFetch<{ items: WebTrackItem[] }>(`/api/v2/tracks/${t.id}/radio`).then(
                      (r) => void playTrack(t, [t, ...r.items]),
                    );
                  }}
                  onToggleFav={(t) => {
                    void apiFetch(`/api/v2/me/favorites/${t.id}`, {
                      method: t.isFavorite ? 'DELETE' : 'PUT',
                    }).then(() => refreshAllData());
                  }}
                  onEditLyrics={(t) => setEditingLyricsTrack(t)}
                  onAddToPlaylist={(playlistId, trackId) => {
                    void apiFetch(`/api/v2/playlists/${playlistId}/tracks`, {
                      method: 'POST',
                      body: JSON.stringify({ trackId }),
                    });
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* SECTION 6: SETTINGS & AUDIO PREFERENCES */}
        {section === 'settings' && (
          <div className="max-w-xl space-y-5 rounded-2xl border border-white/10 bg-zinc-900/50 p-6">
            <h3 className="text-base font-bold">Cấu hình Âm thanh & Giao diện Studio</h3>
            <div className="flex items-center justify-between text-sm">
              <span>Chế độ màu giao diện</span>
              <button
                type="button"
                onClick={() => setTheme(isLight ? 'dark' : 'light')}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold"
              >
                {isLight ? 'Chuyển sang Dark Studio' : 'Chuyển sang Light Mode'}
              </button>
            </div>
            <div>
              <span className="text-sm">Thời gian Crossfade mặc định: {crossfadeSec} giây</span>
              <input
                type="range"
                min={0}
                max={12}
                value={crossfadeSec}
                onChange={(e) => setCrossfadeSec(Number(e.target.value))}
                className="mt-2 w-full accent-rose-500"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                void apiFetch('/api/v2/auth/me', {
                  method: 'PATCH',
                  body: JSON.stringify({
                    preferences: {
                      theme,
                      crossfadeSec,
                      preferredStreamTier: 'lossless_alac',
                      loudnessNormalization: true,
                    },
                  }),
                }).then(() => setStatusBanner('✓ Đã đồng bộ cấu hình âm thanh lên tài khoản!'));
              }}
              className="rounded-xl bg-rose-500 px-5 py-2.5 text-xs font-semibold text-white hover:bg-rose-400"
            >
              Đồng bộ cấu hình với iPhone (Cloud Sync)
            </button>
          </div>
        )}
      </div>

      {showCommandPalette && (
        <CommandPaletteModal
          tracks={tracks}
          onClose={() => setShowCommandPalette(false)}
          onSelectTrack={(t) => void playTrack(t, tracks)}
          onNavigate={(tab) => setSection(tab)}
        />
      )}

      {editingLyricsTrack && (
        <LyricsEditorModal
          track={editingLyricsTrack}
          onClose={() => setEditingLyricsTrack(null)}
          onSaved={() => {
            setStatusBanner('✓ Đã lưu lời bài hát đồng bộ (.lrc)');
            void refreshAllData();
            void reloadCurrentLyrics();
          }}
        />
      )}

      <StudioPlayerBar
        onOpenLyricsEditor={() => {
          if (currentTrack) setEditingLyricsTrack(currentTrack);
        }}
      />
    </div>
  );
}

function TrackTable({
  tracks,
  playlists,
  currentTrackId,
  onPlay,
  onRadio,
  onToggleFav,
  onEditLyrics,
  onAddToPlaylist,
}: {
  tracks: WebTrackItem[];
  playlists: PlaylistItem[];
  currentTrackId: number | null;
  onPlay: (t: WebTrackItem) => void;
  onRadio: (t: WebTrackItem) => void;
  onToggleFav: (t: WebTrackItem) => void;
  onEditLyrics: (t: WebTrackItem) => void;
  onAddToPlaylist: (playlistId: number, trackId: number) => void;
}) {
  if (tracks.length === 0) {
    return (
      <div className="rounded-2xl border border-white/10 py-14 text-center text-xs text-zinc-500">
        Chưa có bản thu nào khớp bộ lọc hiện tại.
      </div>
    );
  }

  return (
    <div className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/40">
      {tracks.map((track) => (
        <div
          key={track.id}
          className={`flex items-center justify-between gap-4 px-5 py-3 transition hover:bg-white/[0.03] ${
            currentTrackId === track.id ? 'bg-rose-500/10' : ''
          }`}
        >
          <button
            type="button"
            disabled={track.status !== 'ready'}
            onClick={() => onPlay(track)}
            className="min-w-0 flex-1 text-left disabled:opacity-50"
          >
            <p className="truncate text-sm font-medium">{track.title}</p>
            <p className="text-xs text-zinc-500">
              {track.status}
              {track.audioFeatures?.bpm
                ? ` • ${Math.round(track.audioFeatures.bpm)} BPM • Camelot ${track.audioFeatures.camelotKey ?? '—'}`
                : ''}
              {track.hasSyncedLyrics ? ' • LRC ✓' : ''}
            </p>
          </button>

          <div className="flex items-center gap-1.5">
            {playlists.length > 0 && (
              <select
                defaultValue=""
                onChange={(e) => {
                  const pid = Number(e.target.value);
                  if (pid) onAddToPlaylist(pid, track.id);
                  e.target.value = '';
                }}
                className="rounded-lg border border-white/10 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-400"
                title="Thêm vào Playlist"
              >
                <option value="">+ Playlist</option>
                {playlists.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.title}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => onEditLyrics(track)}
              className="rounded-lg p-2 text-zinc-400 hover:bg-white/5 hover:text-amber-300"
              title="Chỉnh sửa Lyrics (.lrc)"
            >
              <FileText className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onRadio(track)}
              className="rounded-lg p-2 text-zinc-400 hover:bg-white/5 hover:text-rose-400"
              title="Phát Track Radio tương đồng (pgvector)"
            >
              <Radio className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onToggleFav(track)}
              className={`rounded-lg p-2 ${
                track.isFavorite ? 'text-rose-500' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Heart className="h-4 w-4" fill={track.isFavorite ? 'currentColor' : 'none'} />
            </button>
            <Plus className="hidden h-3 w-3" />
          </div>
        </div>
      ))}
    </div>
  );
}
