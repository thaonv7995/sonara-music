import {
  Check,
  ChevronDown,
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
  MoreHorizontal,
  Music2,
  Palette,
  Pencil,
  Play,
  Plus,
  Radio,
  Settings,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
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
import {
  LibraryPageControls,
  LibraryRecommendations,
  type LibraryView,
  LibraryViewSwitch,
} from './components/LibraryBrowse.js';
import { type LibraryFilterOptions, LibraryFilters } from './components/LibraryFilters.js';
import { LibrarySearch } from './components/LibrarySearch.js';
import { SonaraBrandMark } from './components/SonaraLogo.js';
import {
  CommandPaletteModal,
  DeleteTrackConfirmModal,
  EditTrackModal,
  LyricsEditorModal,
  type NavSection,
} from './components/StudioModals.js';
import { StudioPlayerBar } from './components/StudioPlayerBar.js';
import { LIBRARY_PAGE_SIZE, useTrackCatalog } from './hooks/useTrackCatalog.js';
import { useTrackFacets } from './hooks/useTrackFacets.js';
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
  const [libraryOptions, setLibraryOptions] = useState<LibraryFilterOptions>({});
  const [libraryView, setLibraryView] = useState<LibraryView>(() =>
    localStorage.getItem('pm2.libraryView') === 'scroll' ? 'scroll' : 'pages',
  );
  const [libraryPage, setLibraryPage] = useState(1);
  const [externalUrl, setExternalUrl] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [editingLyricsTrack, setEditingLyricsTrack] = useState<WebTrackItem | null>(null);
  const [editingTrack, setEditingTrack] = useState<WebTrackItem | null>(null);
  const [pendingDeleteTrack, setPendingDeleteTrack] = useState<WebTrackItem | null>(null);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');

  const searching = Boolean(query);
  const browseByPage = libraryView === 'pages';
  const showLibraryListing = section === 'library';
  const hasMetadataFilters =
    libraryOptions.artistId !== undefined ||
    libraryOptions.albumId !== undefined ||
    Boolean(libraryOptions.genre);
  const scopedLibrary = searching || hasMetadataFilters || libraryFilter !== 'all';
  const useLibraryCatalog = browseByPage || scopedLibrary || libraryOptions.sort === 'title';
  const libraryRequestOptions = useMemo(
    () => ({ ...libraryOptions, scope: libraryFilter === 'all' ? undefined : libraryFilter }),
    [libraryOptions, libraryFilter],
  );
  const {
    facets,
    failed: facetsFailed,
    refresh: refreshLibraryFacets,
  } = useTrackFacets(isAuthenticated && showLibraryListing);
  const {
    tracks,
    setTracks,
    refresh: refreshTrackCatalog,
    ...catalog
  } = useTrackCatalog('', isAuthenticated);
  const {
    tracks: libraryTracks,
    setTracks: setLibraryTracks,
    refresh: refreshLibraryCatalog,
    ...libraryCatalog
  } = useTrackCatalog(
    query,
    isAuthenticated && showLibraryListing && useLibraryCatalog,
    browseByPage ? libraryPage : undefined,
    libraryRequestOptions,
  );
  const {
    total: trackTotal,
    hasMore: hasMoreTracks,
    hasResult: hasLibraryResult,
    isLoading: isLoadingTracks,
    failedLoad: trackLoadFailed,
    loadMore: loadMoreTracks,
    retry: retryTracks,
  } = useLibraryCatalog && showLibraryListing ? libraryCatalog : catalog;
  const totalTrackCount = trackTotal ?? (scopedLibrary ? null : catalog.total);
  const libraryPageCount = Math.max(1, Math.ceil((trackTotal ?? 0) / LIBRARY_PAGE_SIZE));
  const libraryListStartRef = useRef<HTMLDivElement>(null);
  const libraryEndRef = useRef<HTMLDivElement>(null);
  const autoLoadLibrary = showLibraryListing && !browseByPage && hasMoreTracks;
  const isEmptyFilteredList = scopedLibrary && hasLibraryResult && totalTrackCount === 0;

  useEffect(() => {
    if (
      showLibraryListing &&
      browseByPage &&
      trackTotal !== null &&
      libraryPage > libraryPageCount
    ) {
      setLibraryPage(libraryPageCount);
    }
  }, [browseByPage, libraryPage, libraryPageCount, showLibraryListing, trackTotal]);

  useEffect(() => {
    const target = libraryEndRef.current;
    if (!autoLoadLibrary || !target || isLoadingTracks || trackLoadFailed) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void loadMoreTracks();
      },
      { rootMargin: '0px 0px 160px 0px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [autoLoadLibrary, isLoadingTracks, loadMoreTracks, trackLoadFailed]);

  const [handoffDevice, setHandoffDevice] = useState<{
    deviceName: string;
    trackId: number;
    positionMs: number;
  } | null>(null);

  const {
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    seekTo,
    handleTrackDeleted,
    reloadCurrentLyrics,
    crossfadeSec,
    setCrossfadeSec,
  } = usePlayerStore(
    useShallow((state) => ({
      currentTrack: state.currentTrack,
      isPlaying: state.isPlaying,
      playTrack: state.playTrack,
      togglePlay: state.togglePlay,
      seekTo: state.seekTo,
      handleTrackDeleted: state.handleTrackDeleted,
      reloadCurrentLyrics: state.reloadCurrentLyrics,
      crossfadeSec: state.crossfadeSec,
      setCrossfadeSec: state.setCrossfadeSec,
    })),
  );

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

  // Global Cmd+K / Ctrl+K shortcut & Spacebar play/pause when not typing
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
        return;
      }
      if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          tag === 'BUTTON' ||
          target?.isContentEditable
        ) {
          return;
        }
        if (currentTrack) {
          e.preventDefault();
          togglePlay();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [currentTrack, togglePlay]);

  const refreshPlaylistsAndProfile = useCallback(async () => {
    if (!isAuthenticated) return;
    const [pRes, meRes, favRes, stRes, homeRes] = await Promise.all([
      apiFetch<{ items: PlaylistItem[] }>('/api/v2/playlists').catch(() => ({ items: [] })),
      apiFetch<UserProfile>('/api/v2/auth/me').catch(() => null),
      apiFetch<{ items: WebTrackItem[] }>('/api/v2/me/favorites').catch(() => ({ items: [] })),
      apiFetch<ListeningStats>('/api/v2/me/stats').catch(() => null),
      apiFetch<AiHomeResponse>('/api/v2/ai/home').catch(() => null),
    ]);
    setPlaylists(pRes.items);
    if (meRes) setCurrentUser(meRes);
    setFavorites(favRes.items);
    if (stRes) setStats(stRes);
    if (homeRes) setAiHome(homeRes);
  }, [isAuthenticated]);

  const refreshAllData = useCallback(async () => {
    await Promise.all([
      refreshTrackCatalog(),
      refreshLibraryCatalog(),
      refreshLibraryFacets(),
      refreshPlaylistsAndProfile(),
    ]);
  }, [
    refreshPlaylistsAndProfile,
    refreshTrackCatalog,
    refreshLibraryCatalog,
    refreshLibraryFacets,
  ]);

  useEffect(() => {
    void refreshPlaylistsAndProfile();
  }, [refreshPlaylistsAndProfile]);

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
    setLibraryTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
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

  const aiBadgeCount = (aiHome?.pendingActionCount ?? 0) + (aiHome?.pendingDiscoveryCount ?? 0);

  const openLibrarySearch = (value: string) => {
    setQuery(value.trim());
    if (section !== 'library') setLibraryFilter('all');
    setSection('library');
    setLibraryPage(1);
  };

  const changeLibraryPage = (page: number) => {
    setLibraryPage(page);
    libraryListStartRef.current?.focus({ preventScroll: true });
    libraryListStartRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };

  const filteredLibraryTracks = useLibraryCatalog ? libraryTracks : tracks;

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
            className="group flex items-center gap-3 rounded-xl px-2 py-1 text-left transition hover:bg-[var(--bg-hover)]"
          >
            <span className="transition-transform duration-200 group-hover:scale-105">
              <SonaraBrandMark size={36} />
            </span>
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
                ['assistant', 'Trợ lý', Sparkles],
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
                  className="pm-press relative flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold hover:bg-[var(--bg-hover)]"
                  style={
                    active
                      ? { backgroundColor: 'var(--bg-active)', color: 'var(--accent)' }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  {active && (
                    <span
                      className="absolute top-1/2 left-1 h-4 w-1 -translate-y-1/2 rounded-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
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
            <LibrarySearch
              value={query}
              onSearch={openLibrarySearch}
              onPlay={(track, queue) => void playTrack(track, queue)}
              onOpenQuickSearch={() => setShowCommandPalette(true)}
            />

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
          {/* Floating Glass Toast Notification (zero layout shift) */}
          {toast && (
            <output
              className="pm-toast-enter fixed right-5 bottom-24 z-50 flex max-w-md items-center gap-3 rounded-2xl border px-4 py-3 text-xs font-medium shadow-2xl backdrop-blur-2xl"
              style={{
                borderColor:
                  toast.tone === 'error' ? 'rgba(239, 68, 68, 0.45)' : 'var(--border-strong)',
                backgroundColor: 'var(--bg-glass)',
                color: 'var(--text-primary)',
              }}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  backgroundColor: toast.tone === 'error' ? '#f87171' : 'var(--accent)',
                }}
              />
              <span className="leading-snug">{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="ml-2 shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold opacity-65 transition hover:bg-[var(--bg-hover)] hover:opacity-100"
              >
                Đóng
              </button>
            </output>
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
          {/* VIEW 1: TRANG CHỦ (SILENT AI-CURATED, ZERO CLUTTER) */}
          {/* ========================================================== */}
          {section === 'home' && (
            <div key="view-home" className="pm-view-enter space-y-9">
              <div>
                <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                  {getGreetingByHour()}
                </h2>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Tuyển chọn riêng cho khung giờ này và thư viện cá nhân của bạn.
                </p>
              </div>

              {/* Quick-Play Grid (Silently prioritized for current time slot) */}
              {(aiHome?.shelves[0]?.tracks.length
                ? aiHome.shelves[0].tracks.slice(0, 6)
                : quickAccessTracks
              ).length > 0 && (
                <section>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {(aiHome?.shelves[0]?.tracks.length
                      ? aiHome.shelves[0].tracks.slice(0, 6)
                      : quickAccessTracks
                    ).map((item, cardIdx, arr) => {
                      const active = currentTrack?.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={item.status !== 'ready'}
                          onClick={() => void playTrack(item, arr)}
                          className="pm-card-lift pm-stagger group flex items-center gap-3.5 overflow-hidden rounded-xl border pr-3.5 text-left hover:border-[var(--border-strong)] disabled:opacity-50"
                          style={
                            {
                              '--i': cardIdx,
                              backgroundColor: active ? 'var(--bg-active)' : 'var(--bg-surface)',
                              borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                            } as React.CSSProperties
                          }
                        >
                          <div
                            className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden text-white"
                            style={{ background: getArtworkGradient(item.id) }}
                          >
                            {item.artworkUrl ? (
                              <img
                                src={resolveSameOriginMediaUrl(item.artworkUrl)}
                                alt={item.title}
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                loading="lazy"
                              />
                            ) : (
                              <Music2 className="h-6 w-6 opacity-90 transition-transform duration-300 group-hover:scale-110" />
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
                          {active && isPlaying ? (
                            <span
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                              style={{ backgroundColor: 'var(--accent-soft)' }}
                            >
                              <span className="flex h-3.5 items-end gap-0.5">
                                <span
                                  className="eq-bar h-full w-0.5 rounded-full"
                                  style={{
                                    backgroundColor: 'var(--accent)',
                                    animationDelay: '0ms',
                                  }}
                                />
                                <span
                                  className="eq-bar h-full w-0.5 rounded-full"
                                  style={{
                                    backgroundColor: 'var(--accent)',
                                    animationDelay: '200ms',
                                  }}
                                />
                                <span
                                  className="eq-bar h-full w-0.5 rounded-full"
                                  style={{
                                    backgroundColor: 'var(--accent)',
                                    animationDelay: '380ms',
                                  }}
                                />
                              </span>
                            </span>
                          ) : (
                            <span
                              className="flex h-9 w-9 shrink-0 translate-y-1 items-center justify-center rounded-full opacity-0 shadow-lg transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100"
                              style={{
                                backgroundColor: 'var(--accent)',
                                color: 'var(--accent-contrast)',
                                boxShadow: '0 6px 16px var(--accent-glow)',
                              }}
                            >
                              <Play className="h-4 w-4 translate-x-0.5" fill="currentColor" />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Daily Mixes Row (Quietly curated) */}
              {aiHome && aiHome.dailyMixes.length > 0 && (
                <section>
                  <div className="mb-3.5 flex items-center justify-between">
                    <h3 className="text-lg font-bold tracking-tight">Dành cho bạn hôm nay</h3>
                  </div>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    {aiHome.dailyMixes.map((pl, idx) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => void openPlaylistDetail(pl.id)}
                        className="pm-card-lift pm-stagger group rounded-2xl border p-3.5 text-left hover:border-[var(--border-strong)]"
                        style={
                          {
                            '--i': idx,
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                          } as React.CSSProperties
                        }
                      >
                        <div
                          className="relative mb-3 flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl text-white shadow-sm"
                          style={{ background: getArtworkGradient(pl.id + 23) }}
                        >
                          <ListMusic className="h-9 w-9 opacity-90 transition-transform duration-300 group-hover:scale-110" />
                          <span
                            className="absolute right-2.5 bottom-2.5 flex h-9 w-9 translate-y-2 items-center justify-center rounded-full opacity-0 shadow-lg transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100"
                            style={{
                              backgroundColor: 'var(--accent)',
                              color: 'var(--accent-contrast)',
                            }}
                          >
                            <Play className="h-4 w-4 translate-x-0.5" fill="currentColor" />
                          </span>
                        </div>
                        <p className="truncate text-sm font-bold">
                          {pl.title.replace(/^AI\s*·\s*/i, '')}
                        </p>
                        <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                          {pl.trackCount} bài hát
                        </p>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* User Playlists Row */}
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
                      .map((pl, idx) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => void openPlaylistDetail(pl.id)}
                          className="pm-card-lift pm-stagger group rounded-2xl border p-3.5 text-left hover:border-[var(--border-strong)]"
                          style={
                            {
                              '--i': idx,
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-subtle)',
                            } as React.CSSProperties
                          }
                        >
                          <div
                            className="relative mb-3 flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl text-white shadow-sm"
                            style={{ background: getArtworkGradient(pl.id + 11) }}
                          >
                            <ListMusic className="h-9 w-9 opacity-90 transition-transform duration-300 group-hover:scale-110" />
                            <span
                              className="absolute right-2.5 bottom-2.5 flex h-9 w-9 translate-y-2 items-center justify-center rounded-full opacity-0 shadow-lg transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100"
                              style={{
                                backgroundColor: 'var(--accent)',
                                color: 'var(--accent-contrast)',
                              }}
                            >
                              <Play className="h-4 w-4 translate-x-0.5" fill="currentColor" />
                            </span>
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

              {/* Curated Track Queue (Clean rows, zero AI button clutter) */}
              <section>
                <div className="mb-3.5 flex items-center justify-between">
                  <h3 className="text-lg font-bold tracking-tight">Gợi ý nghe tiếp</h3>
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
                  onEmptyAction={() => setSection('add')}
                />
              </section>
            </div>
          )}

          {/* ========================================================== */}
          {/* VIEW 1B: TRỢ LÝ (MINIMAL INBOX + FIND NEW MUSIC) */}
          {/* ========================================================== */}
          {section === 'assistant' && (
            <div key="view-assistant" className="pm-view-enter">
              <AiAssistantView
                onOpenSettings={() => setSection('settings')}
                onRefreshLibrary={refreshAllData}
                onNotify={notify}
              />
            </div>
          )}

          {/* ========================================================== */}
          {/* VIEW 2: THƯ VIỆN (LIBRARY) */}
          {/* ========================================================== */}
          {section === 'library' && (
            <div key="view-library" className="pm-view-enter space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-extrabold tracking-tight">Thư viện nhạc</h2>
                  {totalTrackCount !== null && (
                    <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                      {totalTrackCount}{' '}
                      {searching
                        ? 'kết quả tìm kiếm'
                        : hasMetadataFilters
                          ? 'bài hát khớp bộ lọc'
                          : libraryFilter === 'favorites'
                            ? 'bài hát yêu thích'
                            : libraryFilter === 'processing'
                              ? 'bài hát chưa sẵn sàng'
                              : 'bài hát trong kho lưu trữ cá nhân'}
                    </p>
                  )}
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
                      ['all', catalog.total === null ? 'Tất cả' : `Tất cả (${catalog.total})`],
                      ['favorites', `Yêu thích (${favorites.length})`],
                      ['processing', 'Đang xử lý'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        if (key === libraryFilter) return;
                        setLibraryFilter(key);
                        setLibraryPage(1);
                      }}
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

              {!scopedLibrary && (
                <LibraryRecommendations
                  seed={
                    stats?.recentTracks?.find((track) => track.status === 'ready') ??
                    favorites.find((track) => track.status === 'ready')
                  }
                  fallbackTracks={[
                    ...(aiHome?.shelves.find((shelf) => shelf.id === 'rediscover')?.tracks ?? []),
                    ...(aiHome?.shelves[0]?.tracks ?? []),
                    ...favorites.slice(0, 6),
                    ...tracks.slice(0, 12),
                  ]}
                  onPlay={(track, queue) => void playTrack(track, queue)}
                />
              )}

              <LibraryFilters
                value={libraryOptions}
                facets={facets}
                failed={facetsFailed}
                onChange={(next) => {
                  setLibraryOptions(next);
                  setLibraryPage(1);
                }}
                onRetry={() => void refreshLibraryFacets()}
              />

              {showLibraryListing && (
                <div
                  ref={libraryListStartRef}
                  tabIndex={-1}
                  className="flex scroll-mt-20 flex-wrap items-center justify-between gap-3 focus:outline-none"
                >
                  <LibraryViewSwitch
                    view={libraryView}
                    onChange={(view) => {
                      setLibraryView(view);
                      localStorage.setItem('pm2.libraryView', view);
                    }}
                  />
                  {browseByPage && totalTrackCount !== null && (
                    <LibraryPageControls
                      page={libraryPage}
                      total={totalTrackCount}
                      onChange={changeLibraryPage}
                    />
                  )}
                </div>
              )}

              {isEmptyFilteredList && (
                <p className="py-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                  {searching || hasMetadataFilters
                    ? 'Không tìm thấy bài hát phù hợp.'
                    : libraryFilter === 'favorites'
                      ? 'Chưa có bài hát yêu thích.'
                      : 'Không có bài hát đang xử lý.'}
                </p>
              )}
              {!isEmptyFilteredList &&
                (!showLibraryListing ||
                  (hasLibraryResult && (!browseByPage || libraryPage <= libraryPageCount))) && (
                  <TrackListTable
                    tracks={filteredLibraryTracks}
                    rowOffset={
                      showLibraryListing && browseByPage ? (libraryPage - 1) * LIBRARY_PAGE_SIZE : 0
                    }
                    compact={showLibraryListing && browseByPage}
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
                )}
              {showLibraryListing &&
                browseByPage &&
                hasLibraryResult &&
                totalTrackCount !== null && (
                  <LibraryPageControls
                    page={libraryPage}
                    total={totalTrackCount}
                    onChange={changeLibraryPage}
                    footer
                  />
                )}
              {showLibraryListing && (autoLoadLibrary || isLoadingTracks || trackLoadFailed) && (
                <div
                  ref={libraryEndRef}
                  className="min-h-px text-center text-sm"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {isLoadingTracks && (
                    <output className="block py-2">
                      {totalTrackCount === null ? 'Đang tải thư viện…' : 'Đang tải bài hát…'}
                    </output>
                  )}
                  {trackLoadFailed && !isLoadingTracks && (
                    <div className="flex flex-wrap items-center justify-center gap-3 py-2">
                      <output>Không tải được bài hát.</output>
                      <button
                        type="button"
                        onClick={retryTracks}
                        className="rounded-full border px-3 py-1.5 font-semibold"
                        style={{ borderColor: 'var(--border-subtle)', color: 'var(--accent)' }}
                      >
                        Thử lại
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ========================================================== */}
          {/* VIEW 3: PLAYLIST */}
          {/* ========================================================== */}
          {section === 'playlists' && (
            <div key="view-playlists" className="pm-view-enter space-y-6">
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
                                  className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg text-white"
                                  style={{ background: getArtworkGradient(t.id) }}
                                >
                                  {t.artworkUrl ? (
                                    <img
                                      src={resolveSameOriginMediaUrl(t.artworkUrl)}
                                      alt={t.title}
                                      className="h-full w-full object-cover"
                                      loading="lazy"
                                    />
                                  ) : (
                                    <Music2 className="h-4 w-4" />
                                  )}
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
            <div key="view-add" className="pm-view-enter space-y-6">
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
            <div key="view-settings" className="pm-view-enter space-y-7">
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
          onSelectTrack={(track, results) => void playTrack(track, results)}
          onSearchLibrary={openLibrarySearch}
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
        accentColor={
          (THEME_PRESETS.find((preset) => preset.id === theme) ?? THEME_PRESETS[0]!).accent
        }
        onOpenLyricsEditor={() => {
          if (currentTrack) setEditingLyricsTrack(currentTrack);
        }}
      />
    </div>
  );
}

function TrackListTable({
  tracks,
  rowOffset = 0,
  compact = false,
  playlists,
  currentTrackId,
  isPlaying,
  onPlay,
  onPlaySimilar,
  onToggleFav,
  onEditLyrics,
  onRenameTrack,
  onAddToPlaylist,
  onDeleteTrack,
  onEmptyAction,
}: {
  tracks: WebTrackItem[];
  rowOffset?: number;
  compact?: boolean;
  playlists: PlaylistItem[];
  currentTrackId: number | null;
  isPlaying: boolean;
  onPlay: (t: WebTrackItem) => void;
  onPlaySimilar: (t: WebTrackItem) => void;
  onToggleFav: (t: WebTrackItem) => void;
  onEditLyrics: (t: WebTrackItem) => void;
  onRenameTrack: (t: WebTrackItem) => void;
  onAddToPlaylist: (playlistId: number, trackId: number) => void;
  onDeleteTrack: (t: WebTrackItem) => void;
  onEmptyAction: () => void;
}) {
  const [openMenuTrackId, setOpenMenuTrackId] = useState<number | null>(null);
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [popHeartTrackId, setPopHeartTrackId] = useState<number | null>(null);
  const tableRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (openMenuTrackId === null) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (tableRef.current && !tableRef.current.contains(ev.target as Node)) {
        setOpenMenuTrackId(null);
        setPlaylistMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpenMenuTrackId(null);
        setPlaylistMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuTrackId]);

  const manualPlaylists = playlists.filter((pl) => !pl.isAiManaged);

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
      ref={tableRef}
      className="rounded-2xl border"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Table Header */}
      <div
        className="hidden grid-cols-[2.5rem_1fr_auto_auto] items-center gap-4 rounded-t-2xl border-b px-4 py-2.5 text-[11px] font-semibold tracking-wider uppercase sm:grid"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <span className="text-center">#</span>
        <span>Tiêu đề</span>
        <span />
        <span className="flex w-12 justify-end">
          <Clock3 className="h-3.5 w-3.5" />
        </span>
      </div>

      {/* Track Rows */}
      <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
        {tracks.map((track, idx) => {
          const isCurrent = currentTrackId === track.id;
          const isMenuOpen = openMenuTrackId === track.id;
          const openUpward = tracks.length >= 4 && idx >= tracks.length - 2;
          const isLastRow = idx === tracks.length - 1;
          const artistLine = track.artists.map((a) => a.name).join(', ') || 'Thư viện cá nhân';

          return (
            <div
              key={track.id}
              className={`group relative flex items-center justify-between gap-3 px-4 transition hover:bg-[var(--bg-hover)] sm:grid sm:grid-cols-[2.5rem_1fr_auto_auto] sm:gap-4 ${compact ? 'py-1.5' : 'py-2.5'} ${isLastRow ? 'rounded-b-2xl' : ''}`}
              style={{
                backgroundColor: isCurrent ? 'var(--bg-active)' : undefined,
                borderColor: 'var(--border-subtle)',
              }}
            >
              {/* Index / Hover Play / Animated Playing Equalizer */}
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
                  <button
                    type="button"
                    disabled={track.status !== 'ready'}
                    onClick={() => onPlay(track)}
                    className="relative flex h-6 w-6 items-center justify-center disabled:opacity-40"
                    aria-label={`Phát ${track.title}`}
                  >
                    <span
                      className="text-xs tabular-nums transition-opacity duration-150 group-hover:opacity-0"
                      style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-muted)' }}
                    >
                      {rowOffset + idx + 1}
                    </span>
                    <Play
                      className="absolute h-3.5 w-3.5 translate-x-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                      style={{ color: 'var(--accent)' }}
                      fill="currentColor"
                    />
                  </button>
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
                  className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg text-white shadow-sm ${compact ? 'size-8' : 'size-10'}`}
                  style={{ background: getArtworkGradient(track.id) }}
                >
                  {track.artworkUrl ? (
                    <img
                      src={resolveSameOriginMediaUrl(track.artworkUrl)}
                      alt={track.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      loading="lazy"
                    />
                  ) : (
                    <Music2 className="h-4 w-4 opacity-90 transition-transform duration-300 group-hover:scale-110" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p
                      className="truncate text-sm font-semibold transition-colors"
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

              {/* Minimal Row Actions: Favorite + More Dropdown */}
              <div className="relative flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setPopHeartTrackId(track.id);
                    window.setTimeout(
                      () => setPopHeartTrackId((cur) => (cur === track.id ? null : cur)),
                      340,
                    );
                    onToggleFav(track);
                  }}
                  className={`pm-press rounded-full p-2 hover:bg-[var(--bg-elevated)] ${
                    track.isFavorite ? 'opacity-100' : 'opacity-55 group-hover:opacity-100'
                  }`}
                  style={{
                    color: track.isFavorite ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                  title={track.isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
                  aria-label={track.isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
                >
                  <Heart
                    className={`h-4 w-4 ${popHeartTrackId === track.id ? 'pm-heart-pop' : ''}`}
                    fill={track.isFavorite ? 'currentColor' : 'none'}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isMenuOpen) {
                      setOpenMenuTrackId(null);
                      setPlaylistMenuOpen(false);
                    } else {
                      setOpenMenuTrackId(track.id);
                      setPlaylistMenuOpen(false);
                    }
                  }}
                  className={`pm-press rounded-full p-2 hover:bg-[var(--bg-elevated)] ${
                    isMenuOpen ? 'opacity-100' : 'opacity-60 group-hover:opacity-100'
                  }`}
                  style={{
                    color: isMenuOpen ? 'var(--text-primary)' : 'var(--text-muted)',
                    backgroundColor: isMenuOpen ? 'var(--bg-elevated)' : undefined,
                  }}
                  title="Tùy chọn khác"
                  aria-label="Tùy chọn khác"
                  aria-expanded={isMenuOpen}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>

                {isMenuOpen && (
                  <div
                    className={`pm-popover-enter absolute right-0 z-30 w-56 rounded-xl border p-1.5 shadow-2xl backdrop-blur-xl ${
                      openUpward
                        ? 'bottom-full mb-1.5 origin-bottom-right'
                        : 'top-full mt-1.5 origin-top-right'
                    }`}
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuTrackId(null);
                        onPlaySimilar(track);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Radio className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
                      Phát nhạc tương tự
                    </button>

                    {manualPlaylists.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setPlaylistMenuOpen((v) => !v)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium transition hover:bg-[var(--bg-hover)]"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          <span className="flex items-center gap-2.5">
                            <ListMusic
                              className="h-3.5 w-3.5"
                              style={{ color: 'var(--text-secondary)' }}
                            />
                            Thêm vào playlist
                          </span>
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition-transform ${playlistMenuOpen ? 'rotate-180' : ''}`}
                            style={{ color: 'var(--text-muted)' }}
                          />
                        </button>
                        {playlistMenuOpen && (
                          <div
                            className="mx-1.5 my-1 max-h-40 space-y-0.5 overflow-y-auto rounded-lg border p-1"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            {manualPlaylists.map((pl) => (
                              <button
                                key={pl.id}
                                type="button"
                                onClick={() => {
                                  onAddToPlaylist(pl.id, track.id);
                                  setOpenMenuTrackId(null);
                                  setPlaylistMenuOpen(false);
                                }}
                                className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition hover:bg-[var(--bg-hover)]"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                <span className="truncate">{pl.title}</span>
                                <span
                                  className="ml-2 shrink-0 text-[10px]"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {pl.trackCount}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuTrackId(null);
                        onRenameTrack(track);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Pencil className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
                      Đổi tên bài hát
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuTrackId(null);
                        onEditLyrics(track);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <FileText
                        className="h-3.5 w-3.5"
                        style={{ color: 'var(--text-secondary)' }}
                      />
                      Lời bài hát
                    </button>

                    <div
                      className="my-1 border-t"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    />

                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuTrackId(null);
                        onDeleteTrack(track);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-red-400 transition hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xoá bài hát
                    </button>
                  </div>
                )}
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
