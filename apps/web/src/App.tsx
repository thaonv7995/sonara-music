import {
  Check,
  Clock3,
  CloudUpload,
  FileText,
  FolderPlus,
  Heart,
  Home,
  KeyRound,
  Library,
  Link2,
  ListMusic,
  LogOut,
  Music2,
  Palette,
  Pencil,
  Pin,
  Play,
  Plus,
  Radio,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  ThumbsDown,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { AiHomeResponse } from './api/aiTypes.js';
import {
  type WebTrackItem,
  apiFetch,
  connectRealtimeEvents,
  loadSavedTokens,
  resolveSameOriginMediaUrl,
  saveTokens,
  uploadTrackDirectToS3,
} from './api/client.js';
import { AiAssistantView } from './components/AiAssistantView.js';
import { AiProviderSettings } from './components/AiProviderSettings.js';
import { SonaraBrandMark } from './components/SonaraLogo.js';
import {
  CommandPaletteModal,
  DeleteTrackConfirmModal,
  EditTrackModal,
  LyricsEditorModal,
  type NavSection,
} from './components/StudioModals.js';
import { StudioPlayerBar } from './components/StudioPlayerBar.js';
import { usePlayerStore } from './store/playerStore.js';
import {
  THEME_PRESETS,
  type ThemeId,
  applyTheme,
  formatDurationMs,
  formatTrackStatus,
  getArtworkGradient,
  getGreetingByHour,
  loadSavedTheme,
} from './themes.js';

interface UserProfile {
  id: number;
  email: string;
  username: string;
  displayName: string | null;
}

interface PlaylistItem {
  id: number;
  title: string;
  description: string | null;
  visibility: 'private' | 'shared' | 'public_link';
  trackCount: number;
  isAiManaged?: boolean;
  aiSlug?: string | null;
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
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [section, setSection] = useState<NavSection>('home');
  const [theme, setTheme] = useState<ThemeId>(() => loadSavedTheme());

  const [tracks, setTracks] = useState<WebTrackItem[]>([]);
  const [favorites, setFavorites] = useState<WebTrackItem[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistItem[]>([]);
  const [selectedPlaylist, setSelectedPlaylist] = useState<{
    playlist: PlaylistItem;
    tracks: WebTrackItem[];
  } | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<ListeningStats | null>(null);
  const [aiHome, setAiHome] = useState<AiHomeResponse | null>(null);

  // Filters, Upload & Modals
  const [query, setQuery] = useState('');
  const [libraryFilter, setLibraryFilter] = useState<'all' | 'favorites' | 'processing'>('all');
  const [externalUrl, setExternalUrl] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [editingLyricsTrack, setEditingLyricsTrack] = useState<WebTrackItem | null>(null);
  const [editingTrack, setEditingTrack] = useState<WebTrackItem | null>(null);
  const [pendingDeleteTrack, setPendingDeleteTrack] = useState<WebTrackItem | null>(null);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');

  const [handoffDevice, setHandoffDevice] = useState<{
    deviceName: string;
    trackId: number;
    positionMs: number;
  } | null>(null);

  const {
    currentTrack,
    isPlaying,
    playTrack,
    seekTo,
    handleTrackDeleted,
    reloadCurrentLyrics,
    crossfadeSec,
    setCrossfadeSec,
  } = usePlayerStore();

  const notify = useCallback((text: string, tone: 'info' | 'error' = 'info') => {
    setToast({ text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    applyTheme(theme);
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
    if (query.trim()) params.set('query', query.trim());
    const qs = params.toString() ? `?${params.toString()}` : '';

    const [tRes, pRes] = await Promise.all([
      apiFetch<{ items: WebTrackItem[] }>(`/api/v2/tracks${qs}`).catch(() => ({ items: [] })),
      apiFetch<{ items: PlaylistItem[] }>('/api/v2/playlists').catch(() => ({ items: [] })),
    ]);
    setTracks(tRes.items);
    setPlaylists(pRes.items);

    if (isAuthenticated) {
      const [meRes, favRes, stRes, homeRes] = await Promise.all([
        apiFetch<UserProfile>('/api/v2/auth/me').catch(() => null),
        apiFetch<{ items: WebTrackItem[] }>('/api/v2/me/favorites').catch(() => ({ items: [] })),
        apiFetch<ListeningStats>('/api/v2/me/stats').catch(() => null),
        apiFetch<AiHomeResponse>('/api/v2/ai/home').catch(() => null),
      ]);
      if (meRes) setCurrentUser(meRes);
      setFavorites(favRes.items);
      if (stRes) setStats(stRes);
      if (homeRes) setAiHome(homeRes);
    }
  }, [isAuthenticated, query]);

  useEffect(() => {
    void refreshAllData();
  }, [refreshAllData]);

  useEffect(() => {
    if (!isAuthenticated) return;
    return connectRealtimeEvents((type, payload) => {
      if (type === 'track.ready') {
        notify(`Bài hát đã sẵn sàng phát: ${String(payload.title ?? '')}`);
        void refreshAllData();
      } else if (type === 'track.enriched') {
        void refreshAllData();
      } else if (type === 'ai.review_ready') {
        notify(`AI vừa phân loại xong: ${String(payload.title ?? 'bài hát mới')}`);
        void refreshAllData();
      } else if (type === 'ai.digest_ready') {
        notify(`Bản tin AI mới đã sẵn sàng: ${String(payload.headline ?? '')}`);
        void refreshAllData();
      } else if (type === 'ai.discovery_ready') {
        notify(`Khám phá AI tìm thấy ${String(payload.count ?? 0)} bài mới chờ duyệt!`);
        void refreshAllData();
      } else if (type === 'player.handoff' && payload.activePlatform === 'ios') {
        setHandoffDevice({
          deviceName: String(payload.activeDeviceName ?? 'iPhone'),
          trackId: Number(payload.currentTrackId ?? 0),
          positionMs: Number(payload.positionMs ?? 0),
        });
      }
    });
  }, [isAuthenticated, notify, refreshAllData]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const session = await apiFetch<{ accessToken: string; refreshToken: string }>(
        '/api/v2/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            emailOrUsername: authEmail.trim(),
            password: authPassword,
            clientPlatform: 'web',
          }),
        },
      );
      saveTokens(session);
      setAuthPassword('');
      setIsAuthenticated(true);
      setToast(null);
      void refreshAllData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Thông tin đăng nhập không chính xác.', 'error');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      notify('Mật khẩu mới cần tối thiểu 8 ký tự.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify('Mật khẩu xác nhận không khớp.', 'error');
      return;
    }
    if (newPassword === currentPassword) {
      notify('Mật khẩu mới phải khác mật khẩu hiện tại.', 'error');
      return;
    }
    setIsChangingPassword(true);
    try {
      const session = await apiFetch<{ accessToken: string; refreshToken: string }>(
        '/api/v2/auth/password',
        {
          method: 'PUT',
          body: JSON.stringify({
            currentPassword,
            newPassword,
          }),
        },
      );
      saveTokens(session);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify('Đã cập nhật mật khẩu mới thành công.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể đổi mật khẩu lúc này.', 'error');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleUploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    for (const file of list) {
      notify(`Đang tải lên "${file.name}"...`);
      try {
        const res = await uploadTrackDirectToS3(file);
        notify(
          res.deduplicated
            ? `"${file.name}" đã có sẵn trong thư viện của bạn.`
            : `Đã tải lên "${file.name}". Hệ thống đang xử lý để phát nhạc.`,
        );
        void refreshAllData();
      } catch (err) {
        notify(err instanceof Error ? err.message : `Không thể tải lên "${file.name}".`, 'error');
      }
    }
  };

  const handleImportLink = async () => {
    const url = externalUrl.trim();
    if (!url) return;
    try {
      await apiFetch('/api/v2/ingest/link', {
        method: 'POST',
        body: JSON.stringify({ url }),
      });
      setExternalUrl('');
      notify('Đã thêm liên kết vào hàng đợi tải về thư viện.');
      void refreshAllData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Liên kết chưa được hỗ trợ.', 'error');
    }
  };

  const openPlaylistDetail = async (id: number) => {
    const detail = await apiFetch<{ playlist: PlaylistItem; tracks: WebTrackItem[] }>(
      `/api/v2/playlists/${id}`,
    );
    setSelectedPlaylist(detail);
    setSection('playlists');
  };

  const handleCreatePlaylist = async () => {
    const title = newPlaylistTitle.trim();
    if (!title) return;
    await apiFetch('/api/v2/playlists', {
      method: 'POST',
      body: JSON.stringify({ title, visibility: 'private' }),
    });
    setNewPlaylistTitle('');
    notify(`Đã tạo playlist "${title}".`);
    void refreshAllData();
  };

  const handleToggleFavorite = (t: WebTrackItem) => {
    void apiFetch(`/api/v2/me/favorites/${t.id}`, {
      method: t.isFavorite ? 'DELETE' : 'PUT',
    }).then(() => refreshAllData());
  };

  const handlePlaySimilar = (t: WebTrackItem) => {
    void apiFetch<{ items: WebTrackItem[] }>(`/api/v2/tracks/${t.id}/radio`).then((r) => {
      void playTrack(t, [t, ...r.items]);
      notify(`Đang phát danh sách nhạc tương tự "${t.title}".`);
    });
  };

  const handleAddToPlaylist = (playlistId: number, trackId: number) => {
    void apiFetch(`/api/v2/playlists/${playlistId}/tracks`, {
      method: 'POST',
      body: JSON.stringify({ trackId }),
    }).then(() => {
      notify('Đã thêm bài hát vào playlist.');
      void refreshAllData();
    });
  };

  const handleRenameTrack = async (track: WebTrackItem, newTitle: string) => {
    const updated = await apiFetch<WebTrackItem>(`/api/v2/tracks/${track.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: newTitle }),
    });
    setTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    if (selectedPlaylist) {
      setSelectedPlaylist({
        ...selectedPlaylist,
        tracks: selectedPlaylist.tracks.map((t) => (t.id === updated.id ? updated : t)),
      });
    }
    notify(`Đã đổi tên thành "${updated.title}".`);
    await refreshAllData();
  };

  const handleConfirmDeleteTrack = async (track: WebTrackItem) => {
    await apiFetch(`/api/v2/tracks/${track.id}`, { method: 'DELETE' });
    handleTrackDeleted(track.id);
    if (selectedPlaylist) {
      setSelectedPlaylist({
        ...selectedPlaylist,
        tracks: selectedPlaylist.tracks.filter((item) => item.id !== track.id),
      });
    }
    notify(`Đã xoá bài hát "${track.title}".`);
    await refreshAllData();
  };

  const handleAiTrackFeedback = async (
    track: WebTrackItem,
    feedback: 'pin' | 'unpin' | 'demote',
  ) => {
    try {
      await apiFetch(`/api/v2/ai/tracks/${track.id}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ feedback }),
      });
      notify(
        feedback === 'pin'
          ? `Đã ghim "${track.title}" lên ưu tiên Trang chủ.`
          : feedback === 'unpin'
            ? `Đã bỏ ghim "${track.title}".`
            : `AI sẽ ẩn bớt "${track.title}" trên Trang chủ trong 14 ngày (vẫn còn trong Thư viện).`,
      );
      await refreshAllData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể gửi phản hồi AI.', 'error');
    }
  };

  const handleRunAiReviewTrack = async (track: WebTrackItem) => {
    try {
      const review = await apiFetch<{ priorityScore: number; moods: string[] }>(
        `/api/v2/ai/tracks/${track.id}/review`,
        { method: 'POST' },
      );
      notify(
        `AI đánh giá "${track.title}": ưu tiên ${Math.round(review.priorityScore)} · ${review.moods.join(', ')}`,
      );
      await refreshAllData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể phân tích AI lúc này.', 'error');
    }
  };

  const aiBadgeCount = (aiHome?.pendingActionCount ?? 0) + (aiHome?.pendingDiscoveryCount ?? 0);
  const pinnedTrackIdsSet = new Set(aiHome?.pinnedTrackIds ?? []);

  const filteredLibraryTracks =
    libraryFilter === 'favorites'
      ? favorites
      : libraryFilter === 'processing'
        ? tracks.filter((t) => t.status !== 'ready')
        : tracks;

  const quickAccessTracks = (favorites.length > 0 ? favorites : tracks).slice(0, 6);

  // ==========================================================
  // AUTH SCREEN
  // ==========================================================
  if (!isAuthenticated) {
    return (
      <div
        className="relative flex min-h-screen flex-col items-center justify-center p-6"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
      >
        <div
          className="pointer-events-none fixed inset-0"
          style={{ background: 'var(--hero-glow)' }}
        />

        <div
          className="relative z-10 w-full max-w-md rounded-3xl border p-8 shadow-2xl"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
          }}
        >
          <div className="mb-7 flex items-center gap-3.5">
            <SonaraBrandMark size={46} />
            <div>
              <h1 className="text-xl font-extrabold tracking-tight">Sonara</h1>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Không gian âm nhạc cá nhân
              </p>
            </div>
          </div>

          {toast && (
            <div
              className="mb-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium"
              style={{
                borderColor: 'var(--accent)',
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--text-primary)',
              }}
            >
              {toast.text}
            </div>
          )}

          <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-3.5">
            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                Email hoặc tên đăng nhập
              </label>
              <input
                id="auth-email"
                type="text"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="admin@sonara.com"
                className="w-full rounded-xl border px-4 py-2.5 text-sm outline-none transition focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-xs font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                Mật khẩu
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Nhập mật khẩu của bạn"
                className="w-full rounded-xl border px-4 py-2.5 text-sm outline-none transition focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <button
              type="submit"
              className="mt-2 w-full rounded-xl py-3 text-sm font-semibold shadow-md transition hover:opacity-95"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
            >
              Đăng nhập
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==========================================================
  // AUTHENTICATED SPOTIFY / YOUTUBE MUSIC APP SHELL
  // ==========================================================
  return (
    <div
      className="flex min-h-screen pb-28 md:pb-24"
      style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* Left Navigation Sidebar */}
      <aside
        className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between border-r p-4 md:flex"
        style={{
          backgroundColor: 'var(--bg-sidebar)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-5">
          {/* Brand Header */}
          <button
            type="button"
            onClick={() => setSection('home')}
            className="flex items-center gap-3 rounded-xl px-2 py-1 text-left"
          >
            <SonaraBrandMark size={36} />
            <div>
              <p className="text-sm font-extrabold tracking-tight">Sonara</p>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Âm nhạc của bạn
              </p>
            </div>
          </button>

          {/* Primary Navigation */}
          <nav className="space-y-1">
            {(
              [
                ['home', 'Trang chủ', Home],
                ['assistant', 'Trợ lý AI', Sparkles],
                ['library', 'Thư viện', Library],
                ['playlists', 'Playlist', ListMusic],
                ['add', 'Thêm nhạc', CloudUpload],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition"
                  style={
                    active
                      ? { backgroundColor: 'var(--bg-active)', color: 'var(--accent)' }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </span>
                  {id === 'assistant' && aiBadgeCount > 0 && (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                      {aiBadgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Sidebar Playlist Shortcuts */}
          <div
            className="flex min-h-0 flex-1 flex-col border-t pt-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="mb-2 flex items-center justify-between px-3">
              <span
                className="text-[11px] font-bold tracking-wider uppercase"
                style={{ color: 'var(--text-muted)' }}
              >
                Playlist của bạn
              </span>
              <button
                type="button"
                onClick={() => setSection('playlists')}
                className="rounded-md p-1 transition hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
                title="Tạo playlist mới"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex-1 space-y-0.5 overflow-y-auto pr-1">
              {playlists.length === 0 ? (
                <p className="px-3 py-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                  Chưa có playlist nào.
                </p>
              ) : (
                playlists.map((pl) => {
                  const isSelected =
                    section === 'playlists' && selectedPlaylist?.playlist.id === pl.id;
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => void openPlaylistDetail(pl.id)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition hover:bg-[var(--bg-hover)]"
                      style={{
                        backgroundColor: isSelected ? 'var(--bg-active)' : undefined,
                        color: isSelected ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      <div
                        className="h-6 w-6 shrink-0 rounded-md"
                        style={{ background: getArtworkGradient(pl.id + 11) }}
                      />
                      <span className="truncate">{pl.title}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Bottom Settings Link */}
        <div className="border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
          <button
            type="button"
            onClick={() => setSection('settings')}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition hover:bg-[var(--bg-hover)]"
            style={
              section === 'settings'
                ? { backgroundColor: 'var(--bg-active)', color: 'var(--accent)' }
                : { color: 'var(--text-secondary)' }
            }
          >
            <Settings className="h-4 w-4" />
            <span>Cài đặt</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative flex-1 overflow-x-hidden">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-80"
          style={{ background: 'var(--hero-glow)' }}
        />

        {/* Sticky Top Header */}
        <header
          className="sticky top-0 z-30 border-b px-5 py-3.5 backdrop-blur-xl lg:px-8"
          style={{
            backgroundColor: 'var(--bg-glass)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm bài hát, nghệ sĩ..."
                className="w-full rounded-full border py-2 pr-14 pl-10 text-sm outline-none transition focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                onClick={() => setShowCommandPalette(true)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-muted)',
                }}
                title="Mở tìm kiếm nhanh"
              >
                ⌘K
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSection('add')}
                className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold shadow-sm transition hover:opacity-90"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm nhạc</span>
              </button>

              <button
                type="button"
                onClick={() => setSection('settings')}
                className="flex h-9 w-9 items-center justify-center rounded-full border text-xs font-bold transition hover:border-[var(--accent)]"
                style={{
                  backgroundColor:
                    section === 'settings' ? 'var(--bg-active)' : 'var(--bg-surface)',
                  borderColor: section === 'settings' ? 'var(--accent)' : 'var(--border-subtle)',
                  color: 'var(--accent)',
                }}
                title="Cài đặt"
              >
                {(currentUser?.displayName || currentUser?.username || 'U')
                  .slice(0, 1)
                  .toUpperCase()}
              </button>
            </div>
          </div>
        </header>

        <main className="relative mx-auto max-w-6xl px-5 pt-7 pb-10 lg:px-8">
          {/* Toast Notification */}
          {toast && (
            <div
              className="mb-6 flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-medium shadow-sm"
              style={{
                borderColor: 'var(--accent)',
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--text-primary)',
              }}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="ml-4 text-[11px] font-semibold opacity-75 hover:opacity-100"
              >
                Đóng
              </button>
            </div>
          )}

          {/* Cross-Device Continue Listening Banner */}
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
              className="mb-6 flex w-full items-center justify-between rounded-2xl border px-5 py-3.5 text-left transition hover:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <div className="flex items-center gap-3.5">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold">Đang phát trên {handoffDevice.deviceName}</p>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Chạm để tiếp tục nghe tại trình duyệt này
                  </p>
                </div>
              </div>
              <span
                className="rounded-full px-3 py-1 text-xs font-semibold"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              >
                Nghe tiếp
              </span>
            </button>
          )}

          {/* ========================================================== */}
          {/* VIEW 1: TRANG CHỦ DO AI ĐIỀU PHỐI (AI-CURATED HOME) */}
          {/* ========================================================== */}
          {section === 'home' && (
            <div className="space-y-9">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  {aiHome && (
                    <span
                      className="mb-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <Sparkles className="h-3 w-3" />
                      {aiHome.slotLabel}
                    </span>
                  )}
                  <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                    {getGreetingByHour()}
                  </h2>
                  <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                    {aiHome?.digestSummary ??
                      'Trang chủ được Sonara AI ưu tiên theo khung giờ và gu nghe cá nhân của bạn.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setSection('assistant')}
                  className="inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition hover:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                  }}
                >
                  <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Trợ lý AI & Khám phá</span>
                  {aiBadgeCount > 0 && (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                      {aiBadgeCount}
                    </span>
                  )}
                </button>
              </div>

              {/* AI Spotlight Hero Card */}
              {aiHome?.spotlight && (
                <section
                  className="flex flex-col justify-between gap-5 rounded-3xl border p-6 sm:flex-row sm:items-center"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                  }}
                >
                  <div className="flex items-center gap-4">
                    <div
                      className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl text-white shadow-lg"
                      style={{ background: getArtworkGradient(aiHome.spotlight.track.id) }}
                    >
                      {aiHome.spotlight.track.artworkUrl ? (
                        <img
                          src={resolveSameOriginMediaUrl(aiHome.spotlight.track.artworkUrl)}
                          alt={aiHome.spotlight.track.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Music2 className="h-9 w-9 opacity-90" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p
                        className="text-[11px] font-bold tracking-wider uppercase"
                        style={{ color: 'var(--accent)' }}
                      >
                        {aiHome.spotlight.headline} · Ưu tiên{' '}
                        {Math.round(aiHome.spotlight.priorityScore)}/100
                      </p>
                      <h3 className="mt-1 truncate text-xl font-extrabold">
                        {aiHome.spotlight.track.title}
                      </h3>
                      <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                        {aiHome.spotlight.track.artists.map((a) => a.name).join(', ') ||
                          'Thư viện cá nhân'}
                      </p>
                      <p
                        className="mt-1.5 line-clamp-2 max-w-xl text-xs leading-relaxed"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {aiHome.spotlight.reason}
                      </p>
                      {aiHome.spotlight.moods.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {aiHome.spotlight.moods.slice(0, 4).map((m) => (
                            <span
                              key={m}
                              className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent)',
                              }}
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void playTrack(aiHome.spotlight!.track, aiHome.shelves[0]?.tracks ?? tracks)
                      }
                      className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold shadow-md transition hover:scale-[1.02]"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                      }}
                    >
                      <Play className="h-4 w-4" fill="currentColor" />
                      Phát ngay
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleAiTrackFeedback(
                          aiHome.spotlight!.track,
                          pinnedTrackIdsSet.has(aiHome.spotlight!.track.id) ? 'unpin' : 'pin',
                        )
                      }
                      className="rounded-full border p-2.5 transition hover:border-[var(--accent)]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: pinnedTrackIdsSet.has(aiHome.spotlight.track.id)
                          ? 'var(--accent)'
                          : 'var(--text-secondary)',
                      }}
                      title={
                        pinnedTrackIdsSet.has(aiHome.spotlight.track.id)
                          ? 'Bỏ ghim khỏi Trang chủ'
                          : 'Ghim lên Trang chủ'
                      }
                    >
                      <Pin className="h-4 w-4" />
                    </button>
                  </div>
                </section>
              )}

              {/* AI Daily Mixes Row */}
              {aiHome && aiHome.dailyMixes.length > 0 && (
                <section>
                  <div className="mb-3.5 flex items-center justify-between">
                    <h3 className="flex items-center gap-2 text-lg font-bold tracking-tight">
                      <Sparkles className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                      Daily Mixes do AI tuyển chọn
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSection('assistant')}
                      className="text-xs font-semibold hover:underline"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Tuỳ chỉnh AI
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    {aiHome.dailyMixes.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => void openPlaylistDetail(pl.id)}
                        className="group rounded-2xl border p-3.5 text-left transition hover:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div
                          className="mb-3 flex aspect-square w-full items-center justify-center rounded-xl text-white shadow-sm transition group-hover:scale-[1.02]"
                          style={{ background: getArtworkGradient(pl.id + 23) }}
                        >
                          <Sparkles className="h-8 w-8 opacity-95" />
                        </div>
                        <p className="truncate text-sm font-bold">{pl.title}</p>
                        <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                          {pl.trackCount} bài hát
                        </p>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Priority Slot Quick-Play Grid */}
              {(aiHome?.shelves[0]?.tracks.length
                ? aiHome.shelves[0].tracks.slice(0, 6)
                : quickAccessTracks
              ).length > 0 && (
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-lg font-bold tracking-tight">
                      {aiHome?.shelves[0]?.title ?? 'Nghe nhanh'}
                    </h3>
                    <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      {aiHome?.shelves[0]?.subtitle ?? ''}
                    </span>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {(aiHome?.shelves[0]?.tracks.length
                      ? aiHome.shelves[0].tracks.slice(0, 6)
                      : quickAccessTracks
                    ).map((item, _, arr) => {
                      const active = currentTrack?.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={item.status !== 'ready'}
                          onClick={() => void playTrack(item, arr)}
                          className="group flex items-center gap-3.5 overflow-hidden rounded-xl border pr-3.5 text-left transition hover:border-[var(--border-strong)] disabled:opacity-50"
                          style={{
                            backgroundColor: active ? 'var(--bg-active)' : 'var(--bg-surface)',
                            borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                          }}
                        >
                          <div
                            className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden text-white"
                            style={{ background: getArtworkGradient(item.id) }}
                          >
                            {item.artworkUrl ? (
                              <img
                                src={resolveSameOriginMediaUrl(item.artworkUrl)}
                                alt={item.title}
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <Music2 className="h-6 w-6 opacity-90" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 py-2">
                            <p
                              className="truncate text-sm font-bold"
                              style={{ color: active ? 'var(--accent)' : 'var(--text-primary)' }}
                            >
                              {item.title}
                            </p>
                            <p
                              className="truncate text-xs"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {item.artists.map((a) => a.name).join(', ') || 'Thư viện cá nhân'}
                            </p>
                          </div>
                          <span
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full opacity-0 shadow-md transition group-hover:opacity-100"
                            style={{
                              backgroundColor: 'var(--accent)',
                              color: 'var(--accent-contrast)',
                            }}
                          >
                            <Play className="h-4 w-4 translate-x-0.5" fill="currentColor" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Playlists Row */}
              {playlists.filter((p) => !p.isAiManaged).length > 0 && (
                <section>
                  <div className="mb-3.5 flex items-center justify-between">
                    <h3 className="text-lg font-bold tracking-tight">Playlist của bạn</h3>
                    <button
                      type="button"
                      onClick={() => setSection('playlists')}
                      className="text-xs font-semibold hover:underline"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Xem tất cả
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                    {playlists
                      .filter((p) => !p.isAiManaged)
                      .slice(0, 5)
                      .map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => void openPlaylistDetail(pl.id)}
                          className="group rounded-2xl border p-3.5 text-left transition hover:border-[var(--border-strong)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <div
                            className="mb-3 flex aspect-square w-full items-center justify-center rounded-xl text-white shadow-sm transition group-hover:scale-[1.02]"
                            style={{ background: getArtworkGradient(pl.id + 11) }}
                          >
                            <ListMusic className="h-9 w-9 opacity-90" />
                          </div>
                          <p className="truncate text-sm font-bold">{pl.title}</p>
                          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                            {pl.trackCount} bài hát
                          </p>
                        </button>
                      ))}
                  </div>
                </section>
              )}

              {/* AI Priority Queue List */}
              <section>
                <div className="mb-3.5 flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-bold tracking-tight">
                      {aiHome?.shelves[1]?.title ?? 'Danh sách ưu tiên hàng đầu'}
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Ghim bài yêu thích lên đầu hoặc bấm "Ít hiện" để AI tinh chỉnh Trang chủ (Thư
                      viện vẫn giữ đủ 100% bài hát).
                    </p>
                  </div>
                  {tracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSection('library')}
                      className="text-xs font-semibold hover:underline"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Mở toàn bộ thư viện
                    </button>
                  )}
                </div>
                <TrackListTable
                  tracks={
                    aiHome?.shelves[1]?.tracks.length
                      ? aiHome.shelves[1].tracks
                      : tracks.slice(0, 15)
                  }
                  playlists={playlists}
                  currentTrackId={currentTrack?.id ?? null}
                  isPlaying={isPlaying}
                  pinnedTrackIds={pinnedTrackIdsSet}
                  onPlay={(t) =>
                    void playTrack(
                      t,
                      aiHome?.shelves[1]?.tracks.length ? aiHome.shelves[1].tracks : tracks,
                    )
                  }
                  onPlaySimilar={handlePlaySimilar}
                  onToggleFav={handleToggleFavorite}
                  onEditLyrics={(t) => setEditingLyricsTrack(t)}
                  onRenameTrack={(t) => setEditingTrack(t)}
                  onAddToPlaylist={handleAddToPlaylist}
                  onDeleteTrack={(t) => setPendingDeleteTrack(t)}
                  onAiPin={(t) =>
                    void handleAiTrackFeedback(t, pinnedTrackIdsSet.has(t.id) ? 'unpin' : 'pin')
                  }
                  onAiDemote={(t) => void handleAiTrackFeedback(t, 'demote')}
                  onAiReview={(t) => void handleRunAiReviewTrack(t)}
                  onEmptyAction={() => setSection('add')}
                />
              </section>
            </div>
          )}

          {/* ========================================================== */}
          {/* VIEW 1B: TRỢ LÝ AI & KHÁM PHÁ (AI ASSISTANT & DISCOVERY) */}
          {/* ========================================================== */}
          {section === 'assistant' && (
            <AiAssistantView
              playlists={playlists}
              onOpenPlaylist={(id) => void openPlaylistDetail(id)}
              onOpenSettings={() => setSection('settings')}
              onRefreshLibrary={refreshAllData}
              onNotify={notify}
            />
          )}

          {/* ========================================================== */}
          {/* VIEW 2: THƯ VIỆN (LIBRARY) */}
          {/* ========================================================== */}
          {section === 'library' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-extrabold tracking-tight">Thư viện nhạc</h2>
                  <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                    {tracks.length} bài hát trong kho lưu trữ cá nhân
                  </p>
                </div>

                <div
                  className="inline-flex rounded-full border p-1 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  {(
                    [
                      ['all', `Tất cả (${tracks.length})`],
                      ['favorites', `Yêu thích (${favorites.length})`],
                      ['processing', 'Đang xử lý'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setLibraryFilter(key)}
                      className="rounded-full px-3.5 py-1.5 transition"
                      style={
                        libraryFilter === key
                          ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <TrackListTable
                tracks={filteredLibraryTracks}
                playlists={playlists}
                currentTrackId={currentTrack?.id ?? null}
                isPlaying={isPlaying}
                onPlay={(t) => void playTrack(t, filteredLibraryTracks)}
                onPlaySimilar={handlePlaySimilar}
                onToggleFav={handleToggleFavorite}
                onEditLyrics={(t) => setEditingLyricsTrack(t)}
                onRenameTrack={(t) => setEditingTrack(t)}
                onAddToPlaylist={handleAddToPlaylist}
                onDeleteTrack={(t) => setPendingDeleteTrack(t)}
                onEmptyAction={() => setSection('add')}
              />
            </div>
          )}

          {/* ========================================================== */}
          {/* VIEW 3: PLAYLIST */}
          {/* ========================================================== */}
          {section === 'playlists' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight">Playlist</h2>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Sắp xếp các bản nhạc yêu thích theo tâm trạng và chủ đề riêng.
                </p>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                {/* Left Column: Create & List */}
                <div className="space-y-4 lg:col-span-5">
                  <div
                    className="rounded-2xl border p-4"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <label
                      htmlFor="new-playlist-title"
                      className="mb-2 flex items-center gap-2 text-xs font-bold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <FolderPlus className="h-4 w-4" style={{ color: 'var(--accent)' }} />
                      Tạo playlist mới
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="new-playlist-title"
                        type="text"
                        value={newPlaylistTitle}
                        onChange={(e) => setNewPlaylistTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleCreatePlaylist();
                        }}
                        placeholder="Ví dụ: Acoustic cuối tuần..."
                        className="min-w-0 flex-1 rounded-xl border px-3.5 py-2 text-sm outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => void handleCreatePlaylist()}
                        className="rounded-xl px-4 py-2 text-xs font-semibold transition hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-contrast)',
                        }}
                      >
                        Tạo
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {playlists.length === 0 ? (
                      <div
                        className="rounded-2xl border py-12 text-center text-xs"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        Bạn chưa có playlist nào. Hãy tạo playlist đầu tiên ở trên.
                      </div>
                    ) : (
                      playlists.map((pl) => {
                        const active = selectedPlaylist?.playlist.id === pl.id;
                        return (
                          <div
                            key={pl.id}
                            className="flex items-center justify-between gap-3 rounded-2xl border p-3 transition"
                            style={{
                              backgroundColor: active ? 'var(--bg-active)' : 'var(--bg-surface)',
                              borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => void openPlaylistDetail(pl.id)}
                              className="flex min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              <div
                                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white"
                                style={{ background: getArtworkGradient(pl.id + 11) }}
                              >
                                <ListMusic className="h-5 w-5" />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold">{pl.title}</p>
                                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                  {pl.trackCount} bài hát
                                </p>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void apiFetch(`/api/v2/playlists/${pl.id}`, {
                                  method: 'DELETE',
                                }).then(() => {
                                  if (selectedPlaylist?.playlist.id === pl.id) {
                                    setSelectedPlaylist(null);
                                  }
                                  notify(`Đã xoá playlist "${pl.title}".`);
                                  void refreshAllData();
                                });
                              }}
                              className="rounded-lg p-2 transition hover:bg-[var(--bg-hover)]"
                              style={{ color: 'var(--text-muted)' }}
                              title="Xoá playlist"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Right Column: Selected Playlist Detail */}
                <div
                  className="rounded-2xl border p-6 lg:col-span-7"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  {selectedPlaylist ? (
                    <>
                      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                          <div
                            className="flex h-20 w-20 items-center justify-center rounded-2xl text-white shadow-md"
                            style={{
                              background: getArtworkGradient(selectedPlaylist.playlist.id + 11),
                            }}
                          >
                            <ListMusic className="h-8 w-8" />
                          </div>
                          <div>
                            <p
                              className="text-[11px] font-bold tracking-wider uppercase"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              Playlist
                            </p>
                            <h3 className="text-xl font-extrabold">
                              {selectedPlaylist.playlist.title}
                            </h3>
                            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                              {selectedPlaylist.tracks.length} bài hát
                            </p>
                          </div>
                        </div>

                        {selectedPlaylist.tracks[0] && (
                          <button
                            type="button"
                            onClick={() =>
                              void playTrack(selectedPlaylist.tracks[0]!, selectedPlaylist.tracks)
                            }
                            className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold shadow-md transition hover:scale-[1.02]"
                            style={{
                              backgroundColor: 'var(--accent)',
                              color: 'var(--accent-contrast)',
                            }}
                          >
                            <Play className="h-4 w-4" fill="currentColor" />
                            Phát tất cả
                          </button>
                        )}
                      </div>

                      {selectedPlaylist.tracks.length === 0 ? (
                        <div
                          className="py-16 text-center text-xs"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Playlist này chưa có bài hát. Bạn có thể thêm từ mục Thư viện.
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {selectedPlaylist.tracks.map((t, index) => (
                            <div
                              key={t.id}
                              className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition hover:bg-[var(--bg-hover)]"
                            >
                              <button
                                type="button"
                                onClick={() => void playTrack(t, selectedPlaylist.tracks)}
                                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                              >
                                <span
                                  className="w-5 text-center text-xs tabular-nums"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {index + 1}
                                </span>
                                <div
                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
                                  style={{ background: getArtworkGradient(t.id) }}
                                >
                                  <Music2 className="h-4 w-4" />
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold">{t.title}</p>
                                  <p
                                    className="truncate text-xs"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    {t.artists.map((a) => a.name).join(', ') || 'Thư viện cá nhân'}
                                  </p>
                                </div>
                              </button>
                              <span
                                className="text-xs tabular-nums"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {formatDurationMs(t.durationMs)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  void apiFetch(
                                    `/api/v2/playlists/${selectedPlaylist.playlist.id}/tracks/${t.id}`,
                                    { method: 'DELETE' },
                                  ).then(() => openPlaylistDetail(selectedPlaylist.playlist.id));
                                }}
                                className="rounded-lg px-2 py-1 text-xs font-medium transition hover:bg-[var(--bg-hover)]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                Gỡ
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <div
                      className="flex flex-col items-center justify-center py-24 text-center"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <ListMusic className="mb-3 h-10 w-10 opacity-40" />
                      <p className="text-sm font-medium">
                        Chọn một playlist để xem danh sách bài hát
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* VIEW 4: THÊM NHẠC (UPLOAD & IMPORT LINK) */}
          {/* ========================================================== */}
          {section === 'add' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight">Thêm nhạc vào thư viện</h2>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Tải lên tệp âm thanh từ máy tính hoặc dán liên kết trực tuyến để lưu về kho cá
                  nhân.
                </p>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                {/* Drag & Drop Audio Upload */}
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    if (e.dataTransfer.files.length > 0) {
                      void handleUploadFiles(e.dataTransfer.files);
                    }
                  }}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed p-10 text-center transition"
                  style={{
                    backgroundColor: isDraggingFile ? 'var(--bg-active)' : 'var(--bg-surface)',
                    borderColor: isDraggingFile ? 'var(--accent)' : 'var(--border-strong)',
                  }}
                >
                  <div
                    className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    <Upload className="h-7 w-7" />
                  </div>
                  <p className="text-base font-bold">Kéo thả hoặc chọn tệp âm thanh</p>
                  <p
                    className="mt-1.5 max-w-xs text-xs leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Hỗ trợ FLAC, WAV, ALAC, MP3, M4A và OGG. Tự động nhận diện tệp trùng lặp để tiết
                    kiệm dung lượng.
                  </p>
                  <span
                    className="mt-5 rounded-full px-5 py-2 text-xs font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  >
                    Chọn tệp từ thiết bị
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) void handleUploadFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>

                {/* Import from Link */}
                <div
                  className="flex flex-col justify-between rounded-3xl border p-8"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div>
                    <div
                      className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      <Link2 className="h-6 w-6" />
                    </div>
                    <h3 className="text-base font-bold">Lưu nhạc từ liên kết</h3>
                    <p
                      className="mt-1 text-xs leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Dán đường dẫn bài hát để hệ thống tự động tải về và đồng bộ lên mọi thiết bị
                      của bạn.
                    </p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {['YouTube', 'YouTube Music', 'SoundCloud', 'Bandcamp'].map((source) => (
                        <span
                          key={source}
                          className="rounded-full border px-2.5 py-1 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {source}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="mt-6 space-y-3">
                    <input
                      type="url"
                      value={externalUrl}
                      onChange={(e) => setExternalUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleImportLink();
                      }}
                      placeholder="https://music.youtube.com/watch?v=..."
                      className="w-full rounded-xl border px-4 py-3 text-sm outline-none focus:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => void handleImportLink()}
                      className="w-full rounded-xl py-3 text-sm font-semibold transition hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                      }}
                    >
                      Thêm vào hàng đợi tải về
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* VIEW 5: CÀI ĐẶT (HỒ SƠ, CHỦ ĐỀ, THỐNG KÊ & PHÁT NHẠC) */}
          {/* ========================================================== */}
          {section === 'settings' && (
            <div className="space-y-7">
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight">Cài đặt</h2>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Quản lý hồ sơ tài khoản, chủ đề giao diện và tùy chọn phát nhạc của bạn.
                </p>
              </div>

              {/* Profile & Account Card */}
              <section
                className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border p-6"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center gap-4">
                  <div
                    className="flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-extrabold"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {(currentUser?.displayName || currentUser?.username || 'U')
                      .slice(0, 1)
                      .toUpperCase()}
                  </div>
                  <div>
                    <h3 className="text-base font-bold">
                      {currentUser?.displayName ||
                        (currentUser ? `@${currentUser.username}` : 'Tài khoản cá nhân')}
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {currentUser ? `@${currentUser.username} · ${currentUser.email}` : ''}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    saveTokens(null);
                    setCurrentUser(null);
                    setIsAuthenticated(false);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Đăng xuất
                </button>
              </section>

              {/* Listening Overview Cards */}
              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Lượt phát', value: String(stats?.totalPlays ?? 0) },
                  {
                    label: 'Thời lượng nghe',
                    value: `${Math.round((stats?.totalDurationPlayedMs ?? 0) / 60_000)} phút`,
                  },
                  { label: 'Bài hát yêu thích', value: String(stats?.totalFavorites ?? 0) },
                  { label: 'Playlist đang có', value: String(stats?.totalPlaylists ?? 0) },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl border p-5"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      {stat.label}
                    </p>
                    <p
                      className="mt-1.5 text-2xl font-extrabold tabular-nums"
                      style={{ color: 'var(--accent)' }}
                    >
                      {stat.value}
                    </p>
                  </div>
                ))}
              </section>

              {/* 5-Theme Visual Gallery */}
              <section
                className="rounded-3xl border p-6"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="mb-4 flex items-center gap-2.5">
                  <Palette className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                  <div>
                    <h3 className="text-base font-bold">Giao diện & Chủ đề</h3>
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Chọn phong cách màu sắc phù hợp với không gian nghe nhạc của bạn
                    </p>
                  </div>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
                  {THEME_PRESETS.map((preset) => {
                    const selected = theme === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setTheme(preset.id)}
                        className="group relative flex flex-col overflow-hidden rounded-2xl border p-3 text-left transition hover:scale-[1.01]"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)',
                          boxShadow: selected ? '0 0 0 1px var(--accent)' : undefined,
                        }}
                      >
                        {/* Mini UI Preview Swatch */}
                        <div
                          className="mb-3 flex h-16 w-full flex-col justify-between rounded-xl border p-2.5"
                          style={{
                            backgroundColor: preset.canvas,
                            borderColor: 'rgba(128,128,128,0.2)',
                          }}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className="h-2.5 w-10 rounded-full"
                              style={{ backgroundColor: preset.surface }}
                            />
                            <span
                              className="h-3.5 w-3.5 rounded-full"
                              style={{ backgroundColor: preset.accent }}
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-2 flex-1 rounded-full"
                              style={{ backgroundColor: preset.surface }}
                            />
                            <span
                              className="h-2 w-6 rounded-full"
                              style={{ backgroundColor: preset.accent }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold">{preset.name}</span>
                          {selected && (
                            <span
                              className="flex h-4 w-4 items-center justify-center rounded-full"
                              style={{
                                backgroundColor: 'var(--accent)',
                                color: 'var(--accent-contrast)',
                              }}
                            >
                              <Check className="h-2.5 w-2.5" />
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {preset.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Playback Preferences & Security Password Update */}
              <div className="grid gap-5 lg:grid-cols-2">
                <section
                  className="rounded-3xl border p-6"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="mb-4 flex items-center gap-2.5">
                    <Settings className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                    <h3 className="text-base font-bold">Tùy chọn phát nhạc</h3>
                  </div>

                  <div className="space-y-5">
                    <div>
                      <div className="mb-2 flex items-center justify-between text-sm">
                        <span>Chuyển bài mượt (Crossfade)</span>
                        <span
                          className="font-semibold tabular-nums"
                          style={{ color: 'var(--accent)' }}
                        >
                          {crossfadeSec === 0 ? 'Tắt' : `${crossfadeSec} giây`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        value={crossfadeSec}
                        onChange={(e) => setCrossfadeSec(Number(e.target.value))}
                        className="pm-range h-1.5 w-full"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        void apiFetch('/api/v2/auth/me', {
                          method: 'PATCH',
                          body: JSON.stringify({
                            preferences: {
                              theme: theme === 'daylight' ? 'light' : 'dark',
                              crossfadeSec,
                              preferredStreamTier: 'lossless_alac',
                              loudnessNormalization: true,
                            },
                          }),
                        }).then(() => notify('Đã lưu tùy chọn lên tài khoản của bạn.'));
                      }}
                      className="rounded-xl px-5 py-2.5 text-xs font-semibold transition hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                      }}
                    >
                      Lưu tùy chọn lên tài khoản
                    </button>
                  </div>
                </section>

                <section
                  className="rounded-3xl border p-6"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="mb-4 flex items-center gap-2.5">
                    <KeyRound className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                    <div>
                      <h3 className="text-base font-bold">Đổi mật khẩu</h3>
                      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        Cập nhật mật khẩu tài khoản quản trị cá nhân của bạn
                      </p>
                    </div>
                  </div>

                  <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
                    <div>
                      <label
                        htmlFor="cur-password"
                        className="mb-1 block text-xs font-medium"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Mật khẩu hiện tại
                      </label>
                      <input
                        id="cur-password"
                        type="password"
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Nhập mật khẩu hiện tại"
                        className="w-full rounded-xl border px-3.5 py-2 text-sm outline-none transition focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="new-password"
                        className="mb-1 block text-xs font-medium"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Mật khẩu mới
                      </label>
                      <input
                        id="new-password"
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Tối thiểu 8 ký tự"
                        className="w-full rounded-xl border px-3.5 py-2 text-sm outline-none transition focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="confirm-password"
                        className="mb-1 block text-xs font-medium"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Nhập lại mật khẩu mới
                      </label>
                      <input
                        id="confirm-password"
                        type="password"
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Nhập lại mật khẩu mới"
                        className="w-full rounded-xl border px-3.5 py-2 text-sm outline-none transition focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isChangingPassword}
                      className="rounded-xl px-5 py-2.5 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                      }}
                    >
                      {isChangingPassword ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
                    </button>
                  </form>
                </section>
              </div>

              {/* Dual-Mode AI Providers & Curator Settings */}
              <AiProviderSettings onNotify={notify} />
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t py-1.5 backdrop-blur-xl md:hidden"
        style={{
          backgroundColor: 'var(--bg-glass)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {(
          [
            ['home', 'Trang chủ', Home],
            ['assistant', 'AI', Sparkles],
            ['library', 'Thư viện', Library],
            ['playlists', 'Playlist', ListMusic],
            ['add', 'Thêm', CloudUpload],
            ['settings', 'Cài đặt', Settings],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className="flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold"
              style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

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
            notify('Đã lưu lời bài hát.');
            void refreshAllData();
            void reloadCurrentLyrics();
          }}
        />
      )}

      {editingTrack && (
        <EditTrackModal
          track={editingTrack}
          onClose={() => setEditingTrack(null)}
          onSave={(newTitle) => handleRenameTrack(editingTrack, newTitle)}
        />
      )}

      {pendingDeleteTrack && (
        <DeleteTrackConfirmModal
          track={pendingDeleteTrack}
          onClose={() => setPendingDeleteTrack(null)}
          onConfirm={() => handleConfirmDeleteTrack(pendingDeleteTrack)}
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

function TrackListTable({
  tracks,
  playlists,
  currentTrackId,
  isPlaying,
  pinnedTrackIds,
  onPlay,
  onPlaySimilar,
  onToggleFav,
  onEditLyrics,
  onRenameTrack,
  onAddToPlaylist,
  onDeleteTrack,
  onAiPin,
  onAiDemote,
  onAiReview,
  onEmptyAction,
}: {
  tracks: WebTrackItem[];
  playlists: PlaylistItem[];
  currentTrackId: number | null;
  isPlaying: boolean;
  pinnedTrackIds?: Set<number>;
  onPlay: (t: WebTrackItem) => void;
  onPlaySimilar: (t: WebTrackItem) => void;
  onToggleFav: (t: WebTrackItem) => void;
  onEditLyrics: (t: WebTrackItem) => void;
  onRenameTrack: (t: WebTrackItem) => void;
  onAddToPlaylist: (playlistId: number, trackId: number) => void;
  onDeleteTrack: (t: WebTrackItem) => void;
  onAiPin?: (t: WebTrackItem) => void;
  onAiDemote?: (t: WebTrackItem) => void;
  onAiReview?: (t: WebTrackItem) => void;
  onEmptyAction: () => void;
}) {
  if (tracks.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center rounded-2xl border py-16 text-center"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <Music2 className="mb-3 h-10 w-10 opacity-35" />
        <p className="text-sm font-semibold">Chưa có bài hát nào</p>
        <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
          Tải lên tệp nhạc hoặc lưu liên kết từ YouTube, SoundCloud để bắt đầu nghe.
        </p>
        <button
          type="button"
          onClick={onEmptyAction}
          className="mt-4 rounded-full px-4 py-2 text-xs font-semibold"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
        >
          + Thêm nhạc ngay
        </button>
      </div>
    );
  }

  return (
    <div
      className="overflow-hidden rounded-2xl border"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Table Header */}
      <div
        className="hidden grid-cols-[2.5rem_1fr_auto_auto] items-center gap-4 border-b px-4 py-2.5 text-[11px] font-semibold tracking-wider uppercase sm:grid"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <span className="text-center">#</span>
        <span>Tiêu đề</span>
        <span className="pr-2">Thao tác</span>
        <span className="flex w-12 justify-end">
          <Clock3 className="h-3.5 w-3.5" />
        </span>
      </div>

      {/* Track Rows */}
      <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
        {tracks.map((track, idx) => {
          const isCurrent = currentTrackId === track.id;
          const artistLine = track.artists.map((a) => a.name).join(', ') || 'Thư viện cá nhân';

          return (
            <div
              key={track.id}
              className="group flex items-center justify-between gap-3 px-4 py-2.5 transition hover:bg-[var(--bg-hover)] sm:grid sm:grid-cols-[2.5rem_1fr_auto_auto] sm:gap-4"
              style={{
                backgroundColor: isCurrent ? 'var(--bg-active)' : undefined,
                borderColor: 'var(--border-subtle)',
              }}
            >
              {/* Index / Animated Playing Equalizer */}
              <div className="hidden items-center justify-center sm:flex">
                {isCurrent && isPlaying ? (
                  <div className="flex h-3.5 items-end gap-0.5">
                    <span
                      className="eq-bar w-0.5 h-full rounded-full"
                      style={{ backgroundColor: 'var(--accent)', animationDelay: '0ms' }}
                    />
                    <span
                      className="eq-bar w-0.5 h-full rounded-full"
                      style={{ backgroundColor: 'var(--accent)', animationDelay: '220ms' }}
                    />
                    <span
                      className="eq-bar w-0.5 h-full rounded-full"
                      style={{ backgroundColor: 'var(--accent)', animationDelay: '440ms' }}
                    />
                  </div>
                ) : (
                  <span
                    className="text-xs tabular-nums"
                    style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-muted)' }}
                  >
                    {idx + 1}
                  </span>
                )}
              </div>

              {/* Artwork + Title + Artist */}
              <button
                type="button"
                disabled={track.status !== 'ready'}
                onClick={() => onPlay(track)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:opacity-50"
              >
                <div
                  className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg text-white shadow-sm"
                  style={{ background: getArtworkGradient(track.id) }}
                >
                  {track.artworkUrl ? (
                    <img
                      src={resolveSameOriginMediaUrl(track.artworkUrl)}
                      alt={track.title}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <Music2 className="h-4 w-4 opacity-90" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p
                      className="truncate text-sm font-semibold"
                      style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
                    >
                      {track.title}
                    </p>
                    {track.status !== 'ready' && (
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {formatTrackStatus(track.status)}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {artistLine}
                  </p>
                </div>
              </button>

              {/* Inline Actions */}
              <div className="flex items-center gap-1">
                {playlists.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const pid = Number(e.target.value);
                      if (pid) onAddToPlaylist(pid, track.id);
                      e.target.value = '';
                    }}
                    className="hidden rounded-lg border px-2 py-1 text-[11px] outline-none sm:block"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                    title="Thêm vào playlist"
                  >
                    <option value="">+ Playlist</option>
                    {playlists.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.title}
                      </option>
                    ))}
                  </select>
                )}

                {onAiPin && (
                  <button
                    type="button"
                    onClick={() => onAiPin(track)}
                    className="rounded-lg p-2 transition hover:bg-[var(--bg-hover)]"
                    style={{
                      color: pinnedTrackIds?.has(track.id) ? 'var(--accent)' : 'var(--text-muted)',
                    }}
                    title={
                      pinnedTrackIds?.has(track.id)
                        ? 'Bỏ ghim khỏi Trang chủ'
                        : 'Ghim ưu tiên lên Trang chủ'
                    }
                  >
                    <Pin className="h-4 w-4" />
                  </button>
                )}

                {onAiDemote && (
                  <button
                    type="button"
                    onClick={() => onAiDemote(track)}
                    className="rounded-lg p-2 transition hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--text-muted)' }}
                    title="Ít hiện bài này trên Trang chủ (14 ngày)"
                  >
                    <ThumbsDown className="h-4 w-4" />
                  </button>
                )}

                {onAiReview && (
                  <button
                    type="button"
                    onClick={() => onAiReview(track)}
                    className="rounded-lg p-2 transition hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--text-muted)' }}
                    title="Phân tích lại bằng AI"
                  >
                    <Sparkles className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onRenameTrack(track)}
                  className="rounded-lg p-2 transition hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                  title="Đổi tên bài hát"
                >
                  <Pencil className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onEditLyrics(track)}
                  className="rounded-lg p-2 transition hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                  title="Lời bài hát"
                >
                  <FileText className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onPlaySimilar(track)}
                  className="rounded-lg p-2 transition hover:bg-[var(--bg-hover)]"
                  style={{ color: 'var(--text-muted)' }}
                  title="Phát nhạc tương tự"
                >
                  <Radio className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFav(track)}
                  className="rounded-lg p-2 transition hover:bg-[var(--bg-hover)]"
                  style={{
                    color: track.isFavorite ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                  title={track.isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
                >
                  <Heart className="h-4 w-4" fill={track.isFavorite ? 'currentColor' : 'none'} />
                </button>

                <button
                  type="button"
                  onClick={() => onDeleteTrack(track)}
                  className="rounded-lg p-2 transition hover:bg-red-500/10 hover:text-red-500"
                  style={{ color: 'var(--text-muted)' }}
                  title="Xoá bài hát"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Duration */}
              <span
                className="hidden w-12 text-right text-xs tabular-nums sm:block"
                style={{ color: 'var(--text-muted)' }}
              >
                {formatDurationMs(track.durationMs)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
