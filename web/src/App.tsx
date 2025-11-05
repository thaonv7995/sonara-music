import Hls from 'hls.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFavorites } from './hooks/useFavorites';
import type { IngestionJobItem, Track, TrackListResponse } from './types';
import {
  scoreAndSortTracks,
  type TrackWithTimestamp,
  type ScoringContext
} from './utils/trackScoring';

import { useAuth } from './contexts/AuthContext';
import { AuthPage } from './components/AuthPage';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import Home from './components/Home';
import Explore from './components/Explore';
import Library from './components/Library';
import RandomMix from './components/RandomMix';
import Settings from './components/Settings';
import AudioVisualizer from './components/AudioVisualizer';
import MixGallery from './components/MixGallery';
import MixCreator from './components/MixCreator';
import Playlists from './components/Playlists';
import Analytics from './components/Analytics';
import AddToPlaylistModal from './components/AddToPlaylistModal';
import type { Mix } from './types';
import { apiRequest, recordPlay } from './utils/api';
import { usePlaylists } from './hooks/usePlaylists';

// Use production API
const API_BASE = (import.meta.env.VITE_API_BASE ?? 'https://api-be-music.thaonv.site/api/v1').replace(/\/$/, '');
const MEDIA_BASE = (import.meta.env.VITE_MEDIA_BASE ?? 'https://api-be-music.thaonv.site').replace(/\/$/, '');
const PAGE_SIZE = 50;
const JOBS_PER_PAGE = 5;

const QUICK_PICK_SIZE = 6;
const PLAY_COUNT_STORAGE_KEY = 'personal-music:playCounts';
const QUICK_PICK_ROTATE_MS = 30000;

// Mulberry32 is a simple pseudorandom number generator (PRNG).
const mulberry32 = (seed: number) => {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffleTracksList = (input: Track[], seed: number) => {
  const random = mulberry32(seed);
  const array = [...input];
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
};

type JobStatusTone = 'info' | 'warning' | 'success' | 'error';

const JOB_STATUS_META: Record<string, { progress: number; tone: JobStatusTone; label: string }> = {
  queued: { progress: 20, tone: 'info', label: 'Queued' },
  pending: { progress: 25, tone: 'info', label: 'Pending' },
  processing: { progress: 65, tone: 'warning', label: 'Processing' },
  running: { progress: 65, tone: 'warning', label: 'Processing' },
  done: { progress: 100, tone: 'success', label: 'Completed' },
  completed: { progress: 100, tone: 'success', label: 'Completed' },
  success: { progress: 100, tone: 'success', label: 'Completed' },
  failed: { progress: 100, tone: 'error', label: 'Failed' },
  error: { progress: 100, tone: 'error', label: 'Failed' },
};

const toDisplayStatus = (status: string) =>
  status
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ') || 'Unknown';

const getJobStatusMeta = (status: string) => {
  const normalized = (status ?? '').toLowerCase();
  return (
    JOB_STATUS_META[normalized] ?? {
      progress: 0,
      tone: 'info' as JobStatusTone,
      label: toDisplayStatus(normalized || 'unknown'),
    }
  );
};

type AsyncState = {
  status: 'idle' | 'pending' | 'success' | 'error';
  message: string | null;
};

type LinkProvider = 'auto' | 'youtube' | 'soundcloud' | 'other';

const PROVIDER_LABELS: Record<Exclude<LinkProvider, 'auto'>, string> = {
  youtube: 'YouTube',
  soundcloud: 'SoundCloud',
  other: 'External'
};

const LINK_PROVIDER_OPTIONS: { value: LinkProvider; label: string }[] = [
  { value: 'auto', label: 'Auto detect' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'soundcloud', label: 'SoundCloud' },
  { value: 'other', label: 'Other link' }
];

const PROVIDER_PLACEHOLDERS: Record<Exclude<LinkProvider, 'auto'>, string> = {
  youtube: 'https://youtube.com/watch?v=…',
  soundcloud: 'https://soundcloud.com/artist/track…',
  other: 'https://example.com/audio.mp3'
};

const apiUrl = (path: string, params?: URLSearchParams) => {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const query = params ? `?${params.toString()}` : '';
  return `${API_BASE}${normalizedPath}${query}`;
};

const mediaUrl = (path: string) => {
  if (/^https?:/i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return MEDIA_BASE ? `${MEDIA_BASE}${normalizedPath}` : normalizedPath;
};

const formatDuration = (seconds: number | null) => {
  if (!seconds) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const formatTimecode = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const initials = (value: string) => {
  if (!value) return '?';
  return value.trim().slice(0, 1).toUpperCase();
};

const detectLinkProvider = (value: string): LinkProvider => {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return 'auto';
  if (trimmed.includes('soundcloud.com') || trimmed.includes('snd.sc')) return 'soundcloud';
  if (
    trimmed.includes('youtube.com') ||
    trimmed.includes('youtu.be') ||
    trimmed.includes('music.youtube.com')
  ) {
    return 'youtube';
  }
  return 'other';
};

const resolveLinkProvider = (selection: LinkProvider, value: string): Exclude<LinkProvider, 'auto'> => {
  const detected = detectLinkProvider(value);
  if (selection === 'auto') {
    if (detected === 'auto') return 'other';
    return detected;
  }
  return selection;
};

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  return 'Good evening';
};


function App() {
  const { isAuthenticated, isLoading } = useAuth();
  const [tracks, setTracks] = useState<Track[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [refreshToken, setRefreshToken] = useState(0);

  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadState, setUploadState] = useState<AsyncState>({ status: 'idle', message: null });

  const [linkUrl, setLinkUrl] = useState('');
  const [linkState, setLinkState] = useState<AsyncState>({ status: 'idle', message: null });
  const [linkProvider, setLinkProvider] = useState<LinkProvider>('auto');
  const [showUploadModal, setShowUploadModal] = useState(false);

  const [current, setCurrent] = useState<Track | Mix | null>(null);
  const [currentMix, setCurrentMix] = useState<Mix | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [history, setHistory] = useState<Array<Track & { lastPlayedAt: number }>>([]);
  const [isRepeatOne, setRepeatOne] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const [isSettingsOpen, setSettingsOpen] = useState(false);
  const [isQueueOpen, setQueueOpen] = useState(false);

  const [jobs, setJobs] = useState<IngestionJobItem[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [jobsRefresh, setJobsRefresh] = useState(0);
  const [jobsPage, setJobsPage] = useState(1);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [deletingTrack, setDeletingTrack] = useState<Track | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [actionMenu, setActionMenu] = useState<{ track: Track; x: number; y: number } | null>(null);
  const [showMixCreator, setShowMixCreator] = useState(false);
  
  const [totalTracks, setTotalTracks] = useState(0);
  const [playCounts, setPlayCounts] = useState<Record<number, number>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const stored = window.localStorage.getItem(PLAY_COUNT_STORAGE_KEY);
      return stored ? (JSON.parse(stored) as Record<number, number>) : {};
    } catch {
      return {};
    }
  });
  const [newlyAddedTracks, setNewlyAddedTracks] = useState<Track[]>([]);
  const [randomTracks, setRandomTracks] = useState<Track[]>([]);
  const [quickPickSeed, setQuickPickSeed] = useState(Date.now());

  useEffect(() => {
    // Only load discovery tracks if authenticated
    if (!isAuthenticated) {
      return;
    }

    const fetchDiscoveryTracks = async () => {
      const newlyAddedParams = new URLSearchParams({ limit: '20', sortBy: 'createdAt', sortOrder: 'desc' });
      const randomParams = new URLSearchParams({ limit: '10', sortBy: 'random' });

      try {
        const [newlyAddedData, randomData] = await Promise.all([
          apiRequest<TrackListResponse>(`/tracks?${newlyAddedParams.toString()}`),
          apiRequest<TrackListResponse>(`/tracks?${randomParams.toString()}`)
        ]);

        const readyTracks = newlyAddedData.items.filter((item: Track) => item.status === 'ready');

        // Filter tracks created within last 10 days
        const tenDaysAgo = new Date();
        tenDaysAgo.setDate(tenDaysAgo.getDate() - 10);
        const recentTracks = readyTracks.filter((item: Track) => {
          if (!item.createdAt) return false;
          const createdAt = new Date(item.createdAt);
          return createdAt >= tenDaysAgo;
        });

        // Limit to 8 tracks
        setNewlyAddedTracks(recentTracks.slice(0, 8));

        setRandomTracks(randomData.items.filter((item: Track) => item.status === 'ready'));
      } catch (error) {
        console.error("Failed to fetch discovery tracks", error);
      }
    };

    fetchDiscoveryTracks();
  }, [refreshToken, isAuthenticated]);

  const FILTER_OPTIONS = ['For you', 'Favourites', 'Recently played', 'Queue'] as const;
  const [selectedFilter, setSelectedFilter] = useState<typeof FILTER_OPTIONS[number]>('For you');
  const [currentView, setCurrentView] = useState<string>('home');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);

  const { favorites, isFavorite, toggleFavorite } = useFavorites();
  const { playlists, addTrackToPlaylist } = usePlaylists();

  // AddToPlaylist modal state
  const [showAddToPlaylistModal, setShowAddToPlaylistModal] = useState(false);
  const [trackToAdd, setTrackToAdd] = useState<Track | null>(null);

  const observer = useRef<IntersectionObserver>();
  const loader = useRef<HTMLDivElement>(null);

  const handleObserver = useCallback((entries: IntersectionObserverEntry[]) => {
    const target = entries[0];
    if (target.isIntersecting) {
      setPage((prev) => prev + 1);
    }
  }, []);

  useEffect(() => {
    const option = {
      root: null,
      rootMargin: "20px",
      threshold: 0
    };
    observer.current = new IntersectionObserver(handleObserver, option);
    if (loader.current) observer.current.observe(loader.current);
  }, [handleObserver]);

  useEffect(() => {
    if (loading) return;
    if (tracks.length >= totalTracks) {
        observer.current?.disconnect();
    } else {
        if (loader.current) {
            observer.current?.observe(loader.current);
        }
    }
  }, [loading, tracks.length, totalTracks]);

  const detectedLinkProvider = useMemo(() => detectLinkProvider(linkUrl), [linkUrl]);
  const resolvedLinkProvider = useMemo(
    () => resolveLinkProvider(linkProvider, linkUrl),
    [linkProvider, linkUrl]
  );
  const linkPlaceholder = useMemo(
    () => PROVIDER_PLACEHOLDERS[resolvedLinkProvider],
    [resolvedLinkProvider]
  );
  const detectedProviderLabel = useMemo(
    () => (detectedLinkProvider === 'auto' ? null : PROVIDER_LABELS[detectedLinkProvider]),
    [detectedLinkProvider]
  );

  const resetTrackData = useCallback(() => {
    setTracks([]);
    setPage(1);
  }, []);

  const triggerRefresh = useCallback(() => {
    setTracks([]);
    setTotalTracks(0);
    setRefreshToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(PLAY_COUNT_STORAGE_KEY, JSON.stringify(playCounts));
    } catch {
      // ignore storage write failures
    }
  }, [playCounts]);

  useEffect(() => {
    // Only load tracks if authenticated
    if (!isAuthenticated) {
      return;
    }

    const controller = new AbortController();
    const loadTracks = async () => {
      setLoading(true);
      setError(null);
      // Use 12 for first page, PAGE_SIZE for subsequent pages
      const limit = page === 1 ? 12 : PAGE_SIZE;
      const params = new URLSearchParams({ limit: String(limit), page: String(page) });
      if (query) params.set('query', query);

      try {
        const data = await apiRequest<TrackListResponse>(`/tracks?${params.toString()}`, {
          signal: controller.signal
        });

        const readyOnly = data.items.filter((item) => item.status === 'ready');

        setTracks(prev => page === 1 ? readyOnly : [...prev, ...readyOnly]);
        setTotalTracks(data.total ?? 0);

      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError((err as Error).message);
        }
      } finally {
        setLoading(false);
      }
    };

    void loadTracks();
    return () => controller.abort();
  }, [page, query, refreshToken, isAuthenticated]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // Check if current is a Mix or Track
    const isMix = currentMix !== null;
    const playback = isMix 
      ? (currentMix.hlsMasterKey ? { type: 'hls' as const, url: currentMix.hlsMasterKey } : null)
      : (current && 'playback' in current ? current.playback : null);

    if (!current || !playback) {
      audio.pause();
      audio.removeAttribute('src');
      hlsRef.current?.destroy();
      hlsRef.current = null;
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    setCurrentTime(0);
    setDuration(0);

    const playbackUrl = mediaUrl(playback.url);

    if (Hls.isSupported()) {
      hlsRef.current?.destroy();
      const hls = new Hls();
      hls.loadSource(playbackUrl);
      hls.attachMedia(audio);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        // Find the level index for the highest available bitrate
        let bestLevelIndex = -1;
        let maxBitrate = 0;
        for (let i = 0; i < hls.levels.length; i++) {
          if (hls.levels[i].bitrate > maxBitrate) {
            maxBitrate = hls.levels[i].bitrate;
            bestLevelIndex = i;
          }
        }
        if (bestLevelIndex !== -1) {
          hls.currentLevel = bestLevelIndex; // Set the default quality level to the best available
          console.log(`Set HLS default quality to best available level ${bestLevelIndex} (${hls.levels[bestLevelIndex].bitrate / 1000} kbps)`);
        } else {
          console.warn(`Could not find any HLS levels. Using default adaptive streaming.`);
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        console.error('HLS error', data);
      });
      hlsRef.current = hls;
    } else if (audio.canPlayType('application/vnd.apple.mpegurl')) {
      audio.src = playbackUrl;
    } else {
      audio.src = playbackUrl;
    }

    void audio.play().catch(() => {
      // ignore autoplay errors
    });

    return () => {
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [current, currentMix]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
      if (Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
    };
    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
    };
    const handleEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('ended', handleEnded);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setInterval(() => {
      setQuickPickSeed(Date.now());
    }, QUICK_PICK_ROTATE_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    // Only load jobs if authenticated
    if (!isAuthenticated) return;
    // Load jobs when Settings modal is open OR when Settings view is active
    if (!isSettingsOpen && !isQueueOpen && currentView !== 'settings') return;
    let cancelled = false;
    const loadJobs = async () => {
      setJobsLoading(true);
      setJobsError(null);
      try {
        const data = await apiRequest<{ items: IngestionJobItem[] }>('/ingest/jobs?limit=20');
        if (!cancelled) {
          setJobs(data.items);
          setJobsPage(1);
        }
      } catch (err) {
        if (!cancelled) setJobsError((err as Error).message);
      } finally {
        if (!cancelled) setJobsLoading(false);
      }
    };

    void loadJobs();
    const interval = setInterval(loadJobs, 5000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isSettingsOpen, isQueueOpen, currentView, refreshToken, jobsRefresh, isAuthenticated]);

  useEffect(() => {
    setJobsPage((prev) => {
      const total = Math.max(1, Math.ceil(jobs.length / JOBS_PER_PAGE));
      return Math.min(prev, total);
    });
  }, [jobs.length]);

  const jobsTotalPages = Math.max(1, Math.ceil(jobs.length / JOBS_PER_PAGE));
  const paginatedJobs = useMemo(() => {
    const start = (jobsPage - 1) * JOBS_PER_PAGE;
    return jobs.slice(start, start + JOBS_PER_PAGE);
  }, [jobs, jobsPage]);

  const jobErrorMap = useMemo(() => {
    const map = new Map<number, string>();
    jobs.forEach((job:any) => {
      if (job.trackId && job.errMsg) {
        map.set(job.trackId, job.errMsg);
      }
    });
    return map;
  }, [jobs]);

  const buildPrioritizedList = useCallback(
    (source: Track[], seed: number) => {
      if (source.length === 0) return [];
      
      // Convert to tracks with timestamps for scoring
      const sourceWithTimestamps: TrackWithTimestamp[] = source.map(track => {
        const historyEntry = history.find(h => h.id === track.id);
        return {
          ...track,
          lastPlayedAt: historyEntry?.lastPlayedAt
        };
      });

      // Build scoring context
      const recentHistory: TrackWithTimestamp[] = history.slice(-12);
      const favoritesSet = new Set(favorites);
      
      const context: ScoringContext = {
        currentTrack: current && 'artists' in current ? current : null,
        recentHistory,
        playCounts,
        favorites: favoritesSet
      };

      // Score all tracks
      const scored = scoreAndSortTracks(sourceWithTimestamps, context);
      
      // Apply seed-based shuffling within score ranges to maintain variety
      // Group by score ranges and shuffle within each group
      const scoreGroups = new Map<number, Track[]>();
      scored.forEach(({ track, score }) => {
        // Round score to nearest 10 for grouping
        const scoreGroup = Math.floor(score / 10) * 10;
        if (!scoreGroups.has(scoreGroup)) {
          scoreGroups.set(scoreGroup, []);
        }
        scoreGroups.get(scoreGroup)!.push(track);
      });

      // Shuffle within each score group and combine
      const result: Track[] = [];
      const sortedGroups = Array.from(scoreGroups.entries()).sort((a, b) => b[0] - a[0]);
      
      for (const [scoreGroup, tracks] of sortedGroups) {
        const shuffled = shuffleTracksList(tracks, seed + scoreGroup);
        result.push(...shuffled);
      }

      return result;
    },
    [favorites, playCounts, history, current]
  );

  const allReadyTracks = useMemo(() => tracks.filter((track) => track.status === 'ready'), [tracks]);

  const quickPickSource = useMemo(() => {
    const library = allReadyTracks.filter((track) => track.playback?.type !== 'external');
    if (library.length < QUICK_PICK_SIZE * 2) return library;
    return newlyAddedTracks.length > 0 ? newlyAddedTracks : library;
  }, [allReadyTracks, newlyAddedTracks]);

  // Track previous quick picks to avoid repetition in same session
  const previousQuickPicksRef = useRef<Set<number>>(new Set());
  
  const quickPickTracks = useMemo(() => {
    const prioritized = buildPrioritizedList(quickPickSource, quickPickSeed);
    if (prioritized.length === 0) {
      previousQuickPicksRef.current.clear();
      return [];
    }
    
    // Filter out tracks shown in previous quick picks for better rotation
    const availableForPicks = prioritized.filter(t => !previousQuickPicksRef.current.has(t.id));
    const source = availableForPicks.length >= QUICK_PICK_SIZE ? availableForPicks : prioritized;
    
    // If we filtered everything out, clear the exclusion set
    if (source.length === 0) {
      previousQuickPicksRef.current.clear();
      const startIndex = quickPickSeed % prioritized.length;
      const rotated = [...prioritized.slice(startIndex), ...prioritized.slice(0, startIndex)];
      const picks = rotated.slice(0, QUICK_PICK_SIZE);
      // Update ref for next time
      picks.forEach(t => previousQuickPicksRef.current.add(t.id));
      return picks;
    }
    
    // Rotate based on seed for variety
    const startIndex = quickPickSeed % source.length;
    const rotated = [...source.slice(startIndex), ...source.slice(0, startIndex)];
    const picks = rotated.slice(0, QUICK_PICK_SIZE);
    
    // Update ref to track these picks
    picks.forEach(t => previousQuickPicksRef.current.add(t.id));
    
    // Clean up ref if it gets too large (keep last 20)
    if (previousQuickPicksRef.current.size > 20) {
      const recentIds = new Set(picks.map(t => t.id));
      previousQuickPicksRef.current = recentIds;
    }
    
    return picks;
  }, [buildPrioritizedList, quickPickSeed, quickPickSource]);

  const playableLibraryTracks = useMemo(
    () => allReadyTracks.filter((track) => track.playback?.type !== 'external'),
    [allReadyTracks]
  );

  const neverPlayedTracks = useMemo(() => {
    const unplayed = allReadyTracks.filter((track) => (playCounts[track.id] ?? 0) === 0);
    return shuffleTracksList(unplayed, quickPickSeed + 5).slice(0, QUICK_PICK_SIZE);
  }, [allReadyTracks, playCounts, quickPickSeed]);

  const lowRotationTracks = useMemo(() => {
    const lowSpin = allReadyTracks.filter((track) => (playCounts[track.id] ?? 0) === 1);
    return shuffleTracksList(lowSpin, quickPickSeed + 6).slice(0, QUICK_PICK_SIZE);
  }, [allReadyTracks, playCounts, quickPickSeed]);

  const handleActionMenu = useCallback((track: Track, event: React.MouseEvent) => {
    setActionMenu({
      track,
      x: event.clientX,
      y: event.clientY,
    });
  }, []);

  const handleReloadQuickPicks = useCallback(() => {
    setQuickPickSeed(Date.now());
  }, []);

  const handleReloadRandomPicks = useCallback(async () => {
    try {
      const data = await apiRequest<TrackListResponse>('/tracks?limit=20&sortBy=random');
      setRandomTracks(data.items.filter((item: Track) => item.status === 'ready'));
    } catch (error) {
      console.error("Failed to reload random tracks", error);
    }
  }, []);

  const handleUpdateTitle = async (trackId: number) => {
    const originalTitle = tracks.find(t => t.id === trackId)?.title;
    if (!editingTitle.trim() || editingTitle === originalTitle) {
      setEditingTrack(null);
      return;
    }

    try {
      const updatedTrack = await apiRequest<Track>(`/tracks/${trackId}/metadata`, {
        method: 'POST',
        body: JSON.stringify({ title: editingTitle }),
      });

      const updateTrackInList = (list: Track[]) => list.map(t => t.id === trackId ? updatedTrack : t);
      const updateTrackInHistoryList = (list: Array<Track & { lastPlayedAt: number }>) =>
        list.map(t => t.id === trackId ? { ...updatedTrack, lastPlayedAt: t.lastPlayedAt } : t);

      setTracks(updateTrackInList);
      setNewlyAddedTracks(updateTrackInList);
      setRandomTracks(updateTrackInList);
      setHistory(updateTrackInHistoryList);
      setQueue(updateTrackInList);
      if (current?.id === trackId) {
        setCurrent(updatedTrack);
      }

    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEditingTrack(null);
      setEditingTitle('');
    }
  };

  const handleDeleteTrack = async (track: Track) => {
    try {
      await apiRequest(`/tracks/${track.id}`, { method: 'DELETE' });
      setInfoMessage('Track deleted');

      // Remove from all lists
      setTracks((prev) => prev.filter((item) => item.id !== track.id));
      setNewlyAddedTracks((prev) => prev.filter((item) => item.id !== track.id));
      setRandomTracks((prev) => prev.filter((item) => item.id !== track.id));
      setQueue((prev) => prev.filter((item) => item.id !== track.id));
      setHistory((prev) => prev.filter((item) => item.id !== track.id));

      if (current?.id === track.id) {
        setCurrent(null);
      }
      triggerRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };


  const playMix = (mix: Mix) => {
    if (mix.status !== 'ready' || !mix.hlsMasterKey) {
      alert('Mix is not ready for playback');
      return;
    }

    // Convert mix to a track-like object for playback
    const mixAsTrack: Track = {
      id: mix.id,
      title: mix.title,
      album: { id: null, title: null, coverKey: null },
      artists: [],
      genres: [],
      releaseYear: null,
      durationSec: mix.durationSec,
      status: 'ready',
      hlsMasterKey: mix.hlsMasterKey,
      playback: {
        type: 'hls',
        url: mix.hlsMasterKey
      }
    };

    setCurrentMix(mix);
    setCurrent(mixAsTrack);
    setQueue([]);
    setIsPlaying(true);
  };

  const playTrack = (track: Track, newQueue?: Track[]) => {
    setCurrentMix(null);
    if (track.playback?.type === 'external') {
      window.open(track.playback.url, '_blank', 'noopener');
      return;
    }
    const now = Date.now();
    setHistory((prev) => {
      if (current && 'artists' in current && current.id !== track.id) {
        const trimmed = prev.length > 24 ? prev.slice(prev.length - 24) : prev;
        return [...trimmed, { ...current as Track, lastPlayedAt: now }];
      }
      return prev;
    });
    setQueue((prev) => {
      const base = newQueue ?? prev;
      return base.filter((item) => item.id !== track.id);
    });
    setPlayCounts((prev) => {
      const next = { ...prev };
      next[track.id] = (next[track.id] ?? 0) + 1;
      return next;
    });
    setQuickPickSeed(Date.now());
    setCurrent(track);

    // Record play event to analytics
    recordPlay({
      trackId: track.id,
      source: 'web'
    });
  };

  const enqueueTrack = (track: Track) => {
    if (track.playback?.type === 'external') {
      window.open(track.playback.url, '_blank', 'noopener');
      return;
    }
    setQueue((prev) => {
      if (prev.some((item) => item.id === track.id)) return prev;
      return [...prev, track];
    });
  };

  const selectRandomReadyTrack = useCallback(
    (queueSnapshot: Track[]) => {
      // Convert to tracks with timestamps
      const candidatesWithTimestamps: TrackWithTimestamp[] = allReadyTracks.map(track => {
        // Find last played timestamp from history
        const historyEntry = history.find(h => h.id === track.id);
        return {
          ...track,
          lastPlayedAt: historyEntry?.lastPlayedAt
        };
      });

      // Build scoring context
      const recentHistory: TrackWithTimestamp[] = history.slice(-12);
      const favoritesSet = new Set(favorites);
      
      const context: ScoringContext = {
        currentTrack: current && 'artists' in current ? current : null,
        recentHistory,
        playCounts,
        favorites: favoritesSet
      };

      // Filter out current track and queue tracks (still exclude these)
      const excludedIds = new Set<number>();
      if (current) excludedIds.add(current.id);
      queueSnapshot.forEach((item) => excludedIds.add(item.id));
      
      const filteredCandidates = candidatesWithTimestamps.filter(
        track => !excludedIds.has(track.id)
      );

      if (filteredCandidates.length === 0) {
        // Fallback: only exclude current track if we have too few candidates
        const minimalCandidates = candidatesWithTimestamps.filter(
          track => !current || track.id !== current.id
        );
        if (minimalCandidates.length === 0) return null;
        
        const scored = scoreAndSortTracks(minimalCandidates, context);
        return scored.length > 0 ? scored[0].track : null;
      }

      // Score and sort candidates
      const scored = scoreAndSortTracks(filteredCandidates, context);
      
      // Return top scored track
      return scored.length > 0 ? scored[0].track : null;
    },
    [allReadyTracks, current, history, playCounts, favorites]
  );

  const advanceToNext = useCallback(
    (ignoreRepeat = false) => {
      if (!ignoreRepeat && isRepeatOne && current) {
        const audio = audioRef.current;
        if (audio) {
          audio.currentTime = 0;
          void audio.play().catch(() => {
            /* ignore repeat autoplay errors */
          });
        }
        return;
      }

      setQueue((prev) => {
        // Don't advance if playing a mix
        if (currentMix) return prev;
        
        const now = Date.now();
        if (prev.length === 0) {
          setHistory((hist) => {
            if (current && 'artists' in current) {
              const trimmed = hist.length > 24 ? hist.slice(hist.length - 24) : hist;
              return [...trimmed, { ...current, lastPlayedAt: now }];
            }
            return hist;
          });
          const fallback = selectRandomReadyTrack(prev);
          if (fallback) {
            setCurrent(fallback);
          } else {
            setCurrent(null);
            setIsPlaying(false);
            setCurrentTime(0);
            setDuration(0);
          }
          return [];
        }

        const [next, ...rest] = prev;
        setHistory((hist) => {
          if (current && 'artists' in current) {
            const trimmed = hist.length > 24 ? hist.slice(hist.length - 24) : hist;
            return [...trimmed, { ...current, lastPlayedAt: now }];
          }
          return hist;
        });
        setCurrent(next);
        return rest;
      });
    },
    [isRepeatOne, current, currentMix, selectRandomReadyTrack]
  );

  const handleNext = () => {
    advanceToNext();
  };

  const handleSkipNext = () => {
    advanceToNext(true);
  };

  const handleTogglePlay = () => {
    if (!current) return;
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => {
        /* ignore toggle autoplay errors */
      });
    } else {
      audio.pause();
    }
  };

  const handleSeekChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio || duration === 0) return;
    const value = Number(event.target.value);
    const nextTime = (value / 100) * duration;
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const timelinePercent = useMemo(() => {
    if (!current || duration === 0) return 0;
    return Math.min(100, Math.max(0, (currentTime / duration) * 100));
  }, [current, currentTime, duration]);

  const toggleRepeat = () => {
    setRepeatOne((prev) => !prev);
  };

  const handlePrev = () => {
    // Don't handle prev if playing a mix
    if (currentMix) return;
    
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      // History structure: [oldest, ..., newest] where newest is the current track that was just added
      // To go previous, we need to:
      // 1. Remove the last element (current track that was just added)
      // 2. Get the new last element as the previous track
      const nextHistory = [...prev];
      nextHistory.pop(); // Remove current track from history
      if (nextHistory.length === 0) return prev; // Can't go back further
      
      const previous = nextHistory[nextHistory.length - 1]; // Get the last element as previous
      if (previous) {
        // Extract just the Track part (without lastPlayedAt)
        const { lastPlayedAt, ...previousTrack } = previous;
        // Put current track back to queue at the front (only if it's a Track)
        if (current && 'artists' in current) {
          setQueue((queuePrev) => [current, ...queuePrev]);
        }
        setCurrent(previousTrack);
      }
      return nextHistory;
    });
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    resetTrackData();
    setPage(1);
    setQuery(search.trim());
  };

  const openSettings = () => {
    setLinkState({ status: 'idle', message: null });
    setLinkProvider('auto');
    closeUploadModal();
    setSettingsOpen(true);
  };

  const closeSettings = () => {
    setSettingsOpen(false);
    setLinkState({ status: 'idle', message: null });
    setLinkProvider('auto');
    closeUploadModal();
  };

  const [uploadMode, setUploadMode] = useState<'link' | 'file'>('link');
  
  const openUploadModal = () => {
    setUploadState({ status: 'idle', message: null });
    setLinkState({ status: 'idle', message: null });
    setUploadTitle('');
    setUploadFile(null);
    setLinkUrl('');
    setLinkProvider('auto');
    setUploadMode('link');
    setShowUploadModal(true);
  };

  const closeUploadModal = () => {
    setUploadState({ status: 'idle', message: null });
    setLinkState({ status: 'idle', message: null });
    setUploadTitle('');
    setUploadFile(null);
    setLinkUrl('');
    setLinkProvider('auto');
    setUploadMode('link');
    setShowUploadModal(false);
  };

  useEffect(() => {
    if (isSettingsOpen) {
      const timer = window.setTimeout(() => {
        linkInputRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isSettingsOpen]);

  useEffect(() => {
    if (showUploadModal && uploadMode === 'link') {
      const timer = window.setTimeout(() => {
        linkInputRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [showUploadModal, uploadMode]);

  const handleUploadSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!uploadFile) {
      setUploadState({ status: 'error', message: 'Please choose an audio file to upload.' });
      return;
    }
    const formData = new FormData();
    formData.append('file', uploadFile);
    if (uploadTitle.trim()) {
      formData.append('title', uploadTitle.trim());
    }

    setUploadState({ status: 'pending', message: 'Uploading…' });
    try {
      const data = await apiRequest<{ status?: string; jobId?: number }>('/ingest/upload', {
        method: 'POST',
        body: formData
      });
      const status = typeof data?.status === 'string' ? data.status : undefined;
      let message = 'Upload queued for processing.';
      if (status === 'already_queued' && data?.jobId) {
        message = `Upload already queued (#${data.jobId})`;
      } else if (status === 'requeued' && data?.jobId) {
        message = `Upload requeued (#${data.jobId})`;
      } else if (data?.jobId) {
        message = `Upload queued (#${data.jobId})`;
      }
      setUploadState({
        status: 'success',
        message
      });
      setUploadTitle('');
      setUploadFile(null);
      form.reset();
      setPage(1);
      triggerRefresh();
      setJobsRefresh((prev) => prev + 1);
      setInfoMessage(message);
      closeUploadModal();
    } catch (err) {
      setUploadState({ status: 'error', message: (err as Error).message });
    }
  };

  const handlePasteFromClipboard = useCallback(async () => {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      setLinkState({ status: 'error', message: 'Clipboard access is not supported in this browser.' });
      return;
    }
    try {
      const pasted = await navigator.clipboard.readText();
      if (!pasted) {
        setLinkState({ status: 'error', message: 'Clipboard is empty.' });
        return;
      }
      setLinkUrl(pasted.trim());
      setLinkState({ status: 'idle', message: null });
      window.requestAnimationFrame(() => {
        linkInputRef.current?.focus();
      });
    } catch (error) {
      setLinkState({
        status: 'error',
        message: 'Unable to read clipboard. Grant permission and try again.'
      });
    }
  }, []);

  const handleLinkSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const trimmedUrl = linkUrl.trim();
    if (!trimmedUrl) {
      setLinkState({ status: 'error', message: 'Paste a source URL to ingest.' });
      return;
    }
    const provider = resolvedLinkProvider;
    const providerLabel = PROVIDER_LABELS[provider];
    const autoNote = provider !== 'other' ? `[${providerLabel}]` : undefined;

    setLinkState({ status: 'pending', message: 'Submitting link…' });
    try {
      const data = await apiRequest<{ status?: string; jobId?: number }>('/ingest/link', {
        method: 'POST',
        body: JSON.stringify({
          url: trimmedUrl,
          note: autoNote,
          provider
        })
      });
      const status = typeof data?.status === 'string' ? data.status : undefined;
      const jobId = typeof data?.jobId === 'number' ? data.jobId : undefined;
      let message = `${providerLabel} link queued successfully.`;
      if (status === 'already_queued' && jobId) {
        message = `${providerLabel} link already queued (#${jobId})`;
      } else if (status === 'requeued' && jobId) {
        message = `${providerLabel} link requeued (#${jobId})`;
      } else if (jobId) {
        message = `${providerLabel} link queued (#${jobId})`;
      } else if (status === 'already_queued') {
        message = `${providerLabel} link already queued.`;
      } else if (status === 'requeued') {
        message = `${providerLabel} link requeued.`;
      } else if (typeof status === 'string') {
        message = toDisplayStatus(status);
      }
      setLinkState({
        status: 'success',
        message
      });
      setLinkUrl('');
      setLinkProvider('auto');
      form.reset();
      setPage(1);
      triggerRefresh();
      setJobsRefresh((prev) => prev + 1);
      setInfoMessage(message);
      closeUploadModal();
    } catch (err) {
      setLinkState({ status: 'error', message: (err as Error).message });
    }
  };

  const readyFavourites = useMemo(
    () => tracks.filter((track) => isFavorite(track.id)),
    [tracks, isFavorite]
  );

  const recentTracks = useMemo(() => {
    const list: Track[] = [];
    // Only add current if it's a Track (not a Mix)
    if (current && 'artists' in current) {
      list.push(current);
    }
    // History now has lastPlayedAt timestamp, but we just need Track for display
    for (let i = history.length - 1; i >= 0 && list.length < 12; i -= 1) {
      const candidate = history[i];
      if (!list.some((item) => item.id === candidate.id)) {
        // Extract just the Track part (without lastPlayedAt)
        const { lastPlayedAt, ...track } = candidate;
        list.push(track);
      }
    }
    return list;
  }, [current, history]);

  const feedTracks = useMemo(() => {
    switch (selectedFilter) {
      case 'Favourites':
        return readyFavourites;
      case 'Recently played':
        return recentTracks;
      case 'Queue':
        return queue;
      default:
        return tracks;
    }
  }, [selectedFilter, readyFavourites, recentTracks, queue, tracks]);

  const feedPlayableTracks = useMemo(
    () => feedTracks.filter((track) => track.playback?.type !== 'external'),
    [feedTracks]
  );

  const handleShuffle = () => {
    const useLibrary = selectedFilter === 'For you' && query.length === 0;
    const base = useLibrary ? playableLibraryTracks : feedPlayableTracks;
    if (base.length === 0) {
      setInfoMessage('Nothing to shuffle');
      return;
    }
    
    // Exclude current track (still exclude this to avoid immediate repeat)
    const excludedIds = new Set<number>();
    if (current) excludedIds.add(current.id);
    
    const availableTracks = base.filter((track) => !excludedIds.has(track.id));
    if (availableTracks.length === 0) {
      setInfoMessage('Nothing to shuffle');
      return;
    }
    
    // Use buildPrioritizedList which now uses scoring system with diversity
    // Scoring system already handles recent history penalties
    const prioritized = buildPrioritizedList(availableTracks, Date.now());
    if (prioritized.length === 0) {
      setInfoMessage('Nothing to shuffle');
      return;
    }
    
    // buildPrioritizedList already includes shuffling within score groups
    // but we can add one more layer for final variety
    const shuffled = shuffleTracksList(prioritized, Date.now() + 1);
    setCurrent(shuffled[0]);
    setQueue(shuffled.slice(1));
    setInfoMessage('Shuffling playlist');
  };

  const isForYou = selectedFilter === 'For you';
  const greeting = getGreeting();

  const handlePlayAll = () => {
    if (feedTracks.length === 0) return;
    if (selectedFilter === 'For you') {
      handleShuffle();
      return;
    }
    const head = feedTracks[0];
    playTrack(head, feedTracks.slice(1));
  };

  // Show loading screen while checking auth
  if (isLoading) {
    return (
      <div className="loading-screen">
        <div className="loading-spinner">
          <div className="spinner-ring"></div>
          <div className="spinner-ring"></div>
          <div className="spinner-ring"></div>
        </div>
        <p>Loading Personal Music...</p>
      </div>
    );
  }

  // Show auth page if not authenticated
  if (!isAuthenticated) {
    return <AuthPage />;
  }

  // Main app (authenticated users only)
  return (
    <div className="app">
      <div className="app__sidebar">
        <Sidebar 
          currentView={currentView}
          onNavigate={(view) => {
            setCurrentView(view);
            if (view === 'upload') {
              openUploadModal();
            } else if (view === 'home') {
              setSelectedFilter('For you');
              setSearch(''); // Clear search when switching to home
            } else if (view === 'favorites') {
              setSelectedFilter('Favourites');
              setSearch(''); // Clear search when switching to favorites
            } else if (view === 'recent') {
              setSelectedFilter('Recently played');
              setSearch(''); // Clear search when switching to recent
            } else if (view === 'search') {
              // Focus on search bar - don't clear search
              const searchInput = document.querySelector('.header__search-form input') as HTMLInputElement;
              if (searchInput) {
                searchInput.focus();
              }
            } else if (view === 'library') {
              setSelectedFilter('For you');
              setSearch(''); // Clear search when switching to library
              setQuery(''); // Clear query to show all tracks
              setPage(1); // Reset to first page
              setTracks([]); // Clear tracks to reload fresh
            } else if (view === 'random') {
              setSelectedFilter('For you');
              setSearch(''); // Clear search when switching to random
            } else if (view === 'explore') {
              setSelectedFilter('For you');
              setSearch(''); // Clear search when switching to explore
            } else if (view === 'settings') {
              setSelectedFilter('For you');
              setSearch(''); // Clear search when switching to settings
            }
            // Scroll to top of main content
            const mainContent = document.querySelector('.main-content');
            if (mainContent) {
              mainContent.scrollTo({ top: 0, behavior: 'smooth' });
            }
          }}
        />
      </div>
      <div className="app__main">
        <div className="main-content">
                <Header 
                  search={search} 
                  setSearch={setSearch} 
                  handleSearchSubmit={handleSearchSubmit}
                />
          {currentView === 'explore' ? (
            <Explore
              newlyAddedTracks={newlyAddedTracks}
              randomTracks={randomTracks}
              playTrack={playTrack}
              onActionMenu={handleActionMenu}
            />
          ) : currentView === 'library' ? (
            <Library
              tracks={tracks.filter((track) => track.status === 'ready' && track.playback?.type !== 'external')}
              loading={loading}
              error={error}
              playTrack={playTrack}
              loader={loader}
              onActionMenu={handleActionMenu}
              totalTracks={totalTracks}
            />
          ) : currentView === 'random' ? (
            <RandomMix
              randomTracks={tracks.filter((track) => track.status === 'ready' && track.playback?.type !== 'external').slice(0, 100)}
              playTrack={playTrack}
              onShuffle={handleShuffle}
              onActionMenu={handleActionMenu}
            />
          ) : currentView === 'settings' ? (
            <Settings
              jobs={jobs}
              jobsLoading={jobsLoading}
              jobsError={jobsError}
              jobsPage={jobsPage}
              jobsTotalPages={jobsTotalPages}
              paginatedJobs={paginatedJobs}
              onJobsRefresh={() => setJobsRefresh((prev) => prev + 1)}
              onJobsPageChange={setJobsPage}
              getJobStatusMeta={getJobStatusMeta}
            />
          ) : currentView === 'mixes' ? (
            <MixGallery
              playMix={playMix}
              onCreateMix={() => setShowMixCreator(true)}
            />
          ) : currentView === 'playlists' ? (
            <Playlists
              onPlay={playTrack}
              currentTrack={current && 'album' in current ? current : null}
            />
          ) : currentView === 'analytics' ? (
            <Analytics
              onPlay={playTrack}
              currentTrack={current && 'album' in current ? current : null}
            />
          ) : (
            <Home
              tracks={tracks}
              loading={loading}
              error={error}
              playTrack={playTrack}
              selectedFilter={selectedFilter}
              quickPickTracks={quickPickTracks}
              readyFavourites={readyFavourites}
              recentTracks={recentTracks}
              newlyAddedTracks={newlyAddedTracks}
              randomTracks={randomTracks}
              feedTracks={feedTracks}
              loader={loader}
              page={page}
              onActionMenu={handleActionMenu}
              onReloadQuickPicks={handleReloadQuickPicks}
              onReloadRandomPicks={handleReloadRandomPicks}
            />
          )}
        </div>
      </div>

      {/* Mix Creator Modal */}
      {showMixCreator && (
        <MixCreator
          tracks={tracks.filter(t => t.status === 'ready')}
          onClose={() => setShowMixCreator(false)}
          onSuccess={(mixId) => {
            setShowMixCreator(false);
            setCurrentView('mixes');
            // Refresh mix gallery could be added here if needed
          }}
        />
      )}

      {/* Add to Playlist Modal */}
      <AddToPlaylistModal
        isOpen={showAddToPlaylistModal}
        onClose={() => {
          setShowAddToPlaylistModal(false);
          setTrackToAdd(null);
        }}
        track={trackToAdd}
        playlists={playlists}
        onAddToPlaylist={addTrackToPlaylist}
        onCreateNewPlaylist={() => {
          setShowAddToPlaylistModal(false);
          setCurrentView('playlists');
        }}
      />

      <footer className="app__player player">
        <div className="player__primary">
          <div className="player__art" aria-hidden="true">
            {current ? initials(current.title) : '♪'}
          </div>
          <div className="player__meta-section">
            <div className="player__meta-row">
              <div className="player__meta">
                <strong>{current ? current.title : 'Nothing playing'}</strong>
                <small>
                  {currentMix 
                    ? `${currentMix.mixType === 'auto' ? 'Auto' : 'Manual'} Mix`
                    : current && 'artists' in current && current.artists
                      ? current.artists.map((a) => a.name).join(', ')
                      : 'Select a track to begin'}
                </small>
              </div>
              {current && (
                <div className="player__waveform">
                  <AudioVisualizer
                    audioElement={audioRef.current}
                    type="bars"
                    height={40}
                    barCount={48}
                    barWidth={2}
                    barSpacing={1}
                    backgroundColor="transparent"
                    isPlaying={isPlaying}
                  />
                </div>
              )}
            </div>
            <div className="player__timeline-row">
              <div className="player__timeline">
                <span className="player__time">{formatTimecode(currentTime)}</span>
                <div 
                  className="player__timeline-container"
                  style={{ '--progress': `${timelinePercent}%` } as React.CSSProperties}
                >
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="0.1"
                    value={timelinePercent}
                    onChange={handleSeekChange}
                    disabled={!current || duration === 0}
                    className="player__slider"
                    aria-label="Seek within track"
                  />
                </div>
                <span className="player__time">{formatTimecode(duration)}</span>
              </div>
              <div className="player__controls-row">
                <div className="player__controls">
                  <button
                    type="button"
                    className="player__square"
                    onClick={handlePrev}
                    disabled={history.length === 0}
                    aria-label="Play previous track"
                  >
                    ⏮
                  </button>
                  <button
                    type="button"
                    className={`player__play${isPlaying ? ' is-playing' : ''}`}
                    onClick={handleTogglePlay}
                    disabled={!current}
                    aria-label={isPlaying ? 'Pause playback' : 'Resume playback'}
                  >
                    {isPlaying ? '⏸' : '▶'}
                  </button>
                  <button
                    type="button"
                    className="player__square"
                    onClick={handleSkipNext}
                    disabled={queue.length === 0 && tracks.length === 0}
                    aria-label="Play next track"
                  >
                    ⏭
                  </button>
                  <button
                    type="button"
                    className={`player__square${isRepeatOne ? ' is-active' : ''}`}
                    onClick={toggleRepeat}
                    aria-pressed={isRepeatOne}
                    aria-label={isRepeatOne ? 'Disable repeat current track' : 'Repeat current track'}
                    title={isRepeatOne ? 'Disable repeat current track' : 'Repeat current track'}
                  >
                    ⟲
                  </button>
                </div>
                <button type="button" className="ghost-button" onClick={() => setQueueOpen(true)}>
                  Queue ({queue.length})
                </button>
              </div>
            </div>
          </div>
        </div>
        <audio ref={audioRef} onEnded={handleNext} className="player__audio" />
      </footer>

      {actionMenu && (
        <>
          <div className="action-menu-backdrop" onClick={() => setActionMenu(null)} />
          <div className="action-menu" style={{ top: actionMenu.y, left: actionMenu.x }}>
            <button type="button" onClick={() => {
                setTrackToAdd(actionMenu.track);
                setShowAddToPlaylistModal(true);
                setActionMenu(null);
              }}>
              Add to Playlist
            </button>
            <button type="button" onClick={() => {
                toggleFavorite(actionMenu.track.id);
                setActionMenu(null);
              }}>
              {isFavorite(actionMenu.track.id) ? '❤️ Remove from Favorites' : '🤍 Add to Favorites'}
            </button>
            <button type="button" onClick={() => {
                setEditingTrack(actionMenu.track);
                setEditingTitle(actionMenu.track.title);
                setActionMenu(null);
              }}>
              Edit
            </button>
            <button type="button" className="action-menu__delete" onClick={() => {
                setDeletingTrack(actionMenu.track);
                setActionMenu(null);
              }}>
              Delete
            </button>
          </div>
        </>
      )}

      {editingTrack && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Edit track">
          <div className="modal__backdrop" onClick={() => setEditingTrack(null)} />
          <div className="modal__panel modal__panel--compact">
            <header className="modal__header">
              <h2>Edit Track</h2>
              <button type="button" className="ghost-button" onClick={() => setEditingTrack(null)} aria-label="Close">
                ✕
              </button>
            </header>
            <div className="modal__body">
              <form className="form" onSubmit={(e) => { e.preventDefault(); handleUpdateTitle(editingTrack.id); }}>
                <label className="form__group">
                  <span>Title</span>
                  <input
                    type="text"
                    value={editingTitle}
                    onChange={(e) => setEditingTitle(e.target.value)}
                    autoFocus
                  />
                </label>
                <button type="submit">Save Changes</button>
              </form>
            </div>
          </div>
        </div>
      )}

      {deletingTrack && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Confirm deletion">
          <div className="modal__backdrop" onClick={() => setDeletingTrack(null)} />
          <div className="modal__panel modal__panel--compact">
            <header className="modal__header">
              <h2>Confirm Deletion</h2>
              <button type="button" className="ghost-button" onClick={() => setDeletingTrack(null)} aria-label="Close">
                ✕
              </button>
            </header>
            <div className="modal__body">
              <p>Are you sure you want to delete "{deletingTrack.title}"?</p>
              <div className="upload-modal__actions">
                <button type="button" className="ghost-button" onClick={() => setDeletingTrack(null)}>
                  Cancel
                </button>
                <button type="button" className="action-menu__delete" onClick={() => {
                  handleDeleteTrack(deletingTrack);
                  setDeletingTrack(null);
                }}>
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isSettingsOpen && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Library settings">
          <div className="modal__backdrop" onClick={closeSettings} />
          <div className="modal__panel">
            <header className="modal__header">
              <div>
                <h2>Library settings</h2>
                <p className="muted">Import music from the web first; upload local files only when you need to.</p>
              </div>
              <button type="button" className="ghost-button" onClick={closeSettings} aria-label="Close settings">
                ✕
              </button>
            </header>
            <div className="modal__body">
              <div className="ingest-layout">
                <section className="ingest-card ingest-card--primary">
                  <header className="ingest-card__header">
                    <div>
                      <h3>Quick import</h3>
                      <p>Paste a YouTube or SoundCloud URL and Personal Music will grab the audio for you.</p>
                    </div>
                    <span className="ingest-card__badge ingest-card__badge--primary">Recommended</span>
                  </header>
                  <form className="form ingest-form" onSubmit={handleLinkSubmit}>
                    <label className="form__group">
                      <span>Source</span>
                      <div className="provider-toggle" role="group" aria-label="Choose import provider">
                        {LINK_PROVIDER_OPTIONS.map((option) => {
                          const isSelected = linkProvider === option.value;
                          const isEffective =
                            (option.value === 'auto' && linkProvider === 'auto') ||
                            (option.value !== 'auto' && resolvedLinkProvider === option.value);
                          const isDetected =
                            option.value !== 'auto' && detectedLinkProvider !== 'auto' && detectedLinkProvider === option.value;
                          const classNames = [
                            'provider-toggle__button',
                            isSelected ? 'is-selected' : '',
                            isEffective ? 'is-active' : '',
                            isDetected ? 'is-detected' : ''
                          ]
                            .filter(Boolean)
                            .join(' ');
                          const detectedLabel =
                            option.value === 'auto' && detectedLinkProvider !== 'auto'
                              ? PROVIDER_LABELS[detectedLinkProvider]
                              : null;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              className={classNames}
                              onClick={() => setLinkProvider(option.value)}
                            >
                              {option.label}
                              {detectedLabel && <span className="provider-toggle__hint">{detectedLabel}</span>}
                            </button>
                          );
                        })}
                      </div>
                      <p className="ingest-hint">
                        {detectedProviderLabel
                          ? `Detected ${detectedProviderLabel} link.`
                          : 'Auto-detect supports YouTube & SoundCloud.'}{' '}
                        Other links are queued as generic downloads. Need a local file instead? Tap the 📁 icon.
                      </p>
                    </label>
                    <label className="form__group">
                      <span>Source URL</span>
                      <div className="input-with-action">
                        <input
                          type="url"
                          required
                          placeholder={linkPlaceholder}
                          value={linkUrl}
                          onChange={(event) => setLinkUrl(event.target.value)}
                          ref={linkInputRef}
                        />
                        <div className="input-with-action__actions">
                          <button
                            type="button"
                            className="input-with-action__button"
                            onClick={handlePasteFromClipboard}
                            aria-label="Paste link from clipboard"
                            title="Paste from clipboard"
                          >
                            📋
                          </button>
                          <button
                            type="button"
                            className="input-with-action__button"
                            onClick={openUploadModal}
                            aria-label="Upload local audio"
                            title="Open upload dialog"
                          >
                            📁
                          </button>
                        </div>
                      </div>
                    </label>
                    {linkState.message && (
                      <p className={`form-status form-status--${linkState.status}`}>{linkState.message}</p>
                        )}
                        <button type="submit" disabled={linkState.status === 'pending'}>
                          {linkState.status === 'pending' ? 'Queuing…' : 'Queue link'}
                        </button>
                      </form>
                      <footer className="ingest-card__footer">
                        <p className="muted">
                          Tip: paste track URLs (playlist imports coming soon). The worker uses yt-dlp under the hood.
                        </p>
                      </footer>
                    </section>
              </div>
              <div className="ingest-activity jobs">
                <div className="jobs__header">
                  <h3>Recent activity</h3>
                  <button type="button" className="ghost-button" onClick={() => setJobsRefresh((prev) => prev + 1)}>
                    Refresh
                  </button>
                </div>
                {jobsLoading && <p className="muted">Loading…</p>}
                {jobsError && <p className="notice notice--error">{jobsError}</p>}
                {!jobsLoading && jobs.length === 0 && !jobsError && <p className="muted">No recent jobs.</p>}
                <ul className="jobs__list">
                  {paginatedJobs.map((job) => {
                    const meta = getJobStatusMeta(job.status);
                    return (
                      <li key={job.id}>
                        <div className="jobs__details">
                          <strong>{job.trackTitle ?? `Track #${job.trackId ?? '—'}`}</strong>
                          <small>{job.type} · {new Date(job.updatedAt).toLocaleString()}</small>
                        </div>
                        <div className={`jobs__progress jobs__progress--${meta.tone}`}>
                          <div
                            className="jobs__progress-track"
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={meta.progress}
                          >
                            <div className="jobs__progress-fill" style={{ width: `${meta.progress}%` }} />
                          </div>
                          <div className="jobs__progress-text">
                            <span>{meta.label}</span>
                            {job.errMsg && <span className="jobs__progress-error">{job.errMsg}</span>}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {jobsTotalPages > 1 && (
                  <footer className="jobs__pagination">
                    <button type="button" onClick={() => setJobsPage((prev) => Math.max(1, prev - 1))} disabled={jobsPage === 1}>
                      Previous
                    </button>
                    <span>Page {jobsPage} / {jobsTotalPages}</span>
                    <button
                      type="button"
                      onClick={() => setJobsPage((prev) => Math.min(jobsTotalPages, prev + 1))}
                      disabled={jobsPage === jobsTotalPages}
                    >
                      Next
                    </button>
                  </footer>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {showUploadModal && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Add music">
          <div className="modal__backdrop" onClick={closeUploadModal} />
          <div className="modal__panel">
            <header className="modal__header">
              <div>
                <h2>Add music</h2>
                <p className="muted">Import from URL or upload a local file.</p>
              </div>
              <button type="button" className="ghost-button" onClick={closeUploadModal} aria-label="Close dialog">
                ✕
              </button>
            </header>
            <div className="modal__body upload-modal__body">
              {/* Mode tabs */}
              <div className="upload-modal__tabs">
                <button
                  type="button"
                  className={`upload-modal__tab ${uploadMode === 'link' ? 'upload-modal__tab--active' : ''}`}
                  onClick={() => setUploadMode('link')}
                >
                  Paste Link
                </button>
                <button
                  type="button"
                  className={`upload-modal__tab ${uploadMode === 'file' ? 'upload-modal__tab--active' : ''}`}
                  onClick={() => setUploadMode('file')}
                >
                  Upload File
                </button>
              </div>

              {/* Link mode */}
              {uploadMode === 'link' && (
                <form className="form ingest-form" onSubmit={handleLinkSubmit}>
                  <label className="form__group">
                    <span>Source</span>
                    <div className="provider-toggle" role="group" aria-label="Choose import provider">
                      {LINK_PROVIDER_OPTIONS.map((option) => {
                        const isSelected = linkProvider === option.value;
                        const isEffective =
                          (option.value === 'auto' && linkProvider === 'auto') ||
                          (option.value !== 'auto' && resolvedLinkProvider === option.value);
                        const isDetected =
                          option.value !== 'auto' && detectedLinkProvider !== 'auto' && detectedLinkProvider === option.value;
                        const classNames = [
                          'provider-toggle__button',
                          isSelected ? 'is-selected' : '',
                          isEffective ? 'is-active' : '',
                          isDetected ? 'is-detected' : ''
                        ]
                          .filter(Boolean)
                          .join(' ');
                        const detectedLabel =
                          option.value === 'auto' && detectedLinkProvider !== 'auto'
                            ? PROVIDER_LABELS[detectedLinkProvider]
                            : null;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            className={classNames}
                            onClick={() => setLinkProvider(option.value)}
                          >
                            {option.label}
                            {detectedLabel && <span className="provider-toggle__hint">{detectedLabel}</span>}
                          </button>
                        );
                      })}
                    </div>
                    <p className="ingest-hint">
                      {detectedProviderLabel
                        ? `Detected ${detectedProviderLabel} link.`
                        : 'Auto-detect supports YouTube & SoundCloud.'}{' '}
                      Other links are queued as generic downloads.
                    </p>
                  </label>
                  <label className="form__group">
                    <span>Source URL</span>
                    <div className="input-with-action">
                      <input
                        type="url"
                        required
                        placeholder={linkPlaceholder}
                        value={linkUrl}
                        onChange={(event) => setLinkUrl(event.target.value)}
                        ref={linkInputRef}
                      />
                      <div className="input-with-action__actions">
                        <button
                          type="button"
                          className="input-with-action__button"
                          onClick={handlePasteFromClipboard}
                          aria-label="Paste link from clipboard"
                          title="Paste from clipboard"
                        >
                          📋
                        </button>
                      </div>
                    </div>
                  </label>
                  {linkState.message && (
                    <p className={`form-status form-status--${linkState.status}`}>{linkState.message}</p>
                  )}
                  <div className="upload-modal__actions">
                    <button type="button" className="ghost-button" onClick={closeUploadModal}>
                      Cancel
                    </button>
                    <button type="submit" disabled={linkState.status === 'pending'}>
                      {linkState.status === 'pending' ? 'Queuing…' : 'Queue link'}
                    </button>
                  </div>
                </form>
              )}

              {/* File upload mode */}
              {uploadMode === 'file' && (
                <form className="form ingest-form" onSubmit={handleUploadSubmit}>
                  <label className="form__group">
                    <span>Track title (optional)</span>
                    <input
                      type="text"
                      placeholder="Auto-detect from tags if blank"
                      value={uploadTitle}
                      onChange={(event) => setUploadTitle(event.target.value)}
                    />
                  </label>
                  <label className="form__group form__group--file ingest-form__file">
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={(event) => setUploadFile(event.target.files?.[0] ?? null)}
                    />
                    <span>{uploadFile ? uploadFile.name : 'Click to choose or drag a file (≤ 200 MB)'}</span>
                  </label>
                  {uploadState.message && (
                    <p className={`form-status form-status--${uploadState.status}`}>{uploadState.message}</p>
                  )}
                  <div className="upload-modal__actions">
                    <button type="button" className="ghost-button" onClick={closeUploadModal}>
                      Cancel
                    </button>
                    <button type="submit" disabled={uploadState.status === 'pending'}>
                      {uploadState.status === 'pending' ? 'Uploading…' : 'Upload & queue'}
                    </button>
                  </div>
                </form>
              )}

              <footer className="ingest-card__footer">
                <p className="muted">
                  {uploadMode === 'link' 
                    ? 'Tip: paste track URLs (playlist imports coming soon). The worker uses yt-dlp under the hood.'
                    : 'Supports MP3, FLAC, WAV, AAC. Files are transcoded automatically once queued.'}
                </p>
              </footer>
            </div>
          </div>
        </div>
      )}

      {isQueueOpen && (
        <div className="drawer" role="dialog" aria-modal="true" aria-label="Playback queue">
          <div className="drawer__backdrop" onClick={() => setQueueOpen(false)} />
          <div className="drawer__panel">
            <header className="drawer__header">
              <h3>Playback queue</h3>
              <button type="button" className="ghost-button" onClick={() => setQueueOpen(false)} aria-label="Close queue">
                Close
              </button>
            </header>
            <div className="drawer__body">
              {queue.length === 0 ? (
                <p className="muted">Queue is empty — tap any track to play.</p>
              ) : (
                <ul className="drawer__list">
                  {queue.map((track) => {
                    const errorMessage = jobErrorMap.get(track.id) ??
                      (track.status === 'blocked' ? 'This track failed to ingest. Try requeueing from Settings.' : null);
                    const itemStyle = errorMessage ? { opacity: 0.7 } : undefined;
                    return (
                      <li key={track.id} style={itemStyle}>
                        <strong>{track.title}</strong>
                        <span>{track.artists.map((a) => a.name).join(', ')}</span>
                        <div className="drawer__actions">
                          {errorMessage ? (
                            <button
                              type="button"
                              className="icon-button"
                              title={errorMessage}
                              onClick={() => window.alert(errorMessage)}
                            >
                              ℹ
                            </button>
                          ) : (
                            <button type="button" className="icon-button" onClick={() => playTrack(track)} title="Play now">
                              ▶
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => setQueue((prev) => prev.filter((item) => item.id !== track.id))}
                            title="Remove from queue"
                          >
                            ✕
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;