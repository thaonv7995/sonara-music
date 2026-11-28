import { type LyricLine, findActiveLyricIndex } from '@music/audio-core';
import { create } from 'zustand';
import {
  type StreamDescriptor,
  type WebTrackItem,
  apiFetch,
  resolveSameOriginMediaUrl,
} from '../api/client.js';
import {
  type ActiveAudioQuality,
  DualDeckAudioEngine,
  type QualityOption,
} from '../audio/DualDeckEngine.js';

interface PlayerStoreState {
  currentTrack: WebTrackItem | null;
  queue: WebTrackItem[];
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  repeatMode: 'off' | 'all' | 'one';
  shuffleEnabled: boolean;
  isLosslessAvailable: boolean;
  activeQuality: ActiveAudioQuality | null;
  qualityOptions: QualityOption[];
  selectedQualityLevel: number;
  crossfadeSec: number;
  eqGains: number[];
  lyrics: LyricLine[];
  activeLyricIdx: number;
  engine: DualDeckAudioEngine | null;

  initEngine: () => DualDeckAudioEngine;
  playTrack: (track: WebTrackItem, queue?: WebTrackItem[]) => Promise<void>;
  playNext: (isManualSkip?: boolean) => Promise<void>;
  playPrev: () => Promise<void>;
  togglePlay: () => void;
  seekTo: (ms: number) => void;
  setVolume: (v: number) => void;
  setQualityLevel: (levelIndex: number) => void;
  cycleRepeatMode: () => void;
  toggleShuffle: () => void;
  removeFromQueue: (trackId: number) => void;
  handleTrackDeleted: (trackId: number) => void;
  reloadCurrentLyrics: () => Promise<void>;
  setEqGain: (bandIdx: number, db: number) => void;
  setCrossfadeSec: (sec: number) => void;
}

const WEB_DEVICE_ID = 'pm2-studio-web';

export const usePlayerStore = create<PlayerStoreState>((set, get) => ({
  currentTrack: null,
  queue: [],
  isPlaying: false,
  positionMs: 0,
  durationMs: 0,
  volume: 0.9,
  repeatMode: 'off',
  shuffleEnabled: false,
  isLosslessAvailable: false,
  activeQuality: null,
  qualityOptions: [],
  selectedQualityLevel: -1,
  crossfadeSec: Number(localStorage.getItem('pm2.crossfade') ?? 4),
  eqGains: [0, 0, 0, 0, 0],
  lyrics: [],
  activeLyricIdx: -1,
  engine: null,

  initEngine: () => {
    const existing = get().engine;
    if (existing) return existing;
    const engine = new DualDeckAudioEngine(
      (positionMs, durationMs) => {
        const state = get();
        set({
          positionMs,
          durationMs,
          activeLyricIdx: findActiveLyricIndex(state.lyrics, positionMs),
        });
        if (durationMs > 1000 && positionMs >= durationMs - 350) {
          if (state.currentTrack) {
            void apiFetch('/api/v2/me/history', {
              method: 'POST',
              body: JSON.stringify({
                trackId: state.currentTrack.id,
                durationPlayedMs: Math.round(durationMs),
                completed: true,
                skippedEarly: false,
                clientPlatform: 'web',
              }),
            }).catch(() => {});
          }
          void get().playNext(false);
        }
      },
      (activeQuality, qualityOptions) => {
        set({
          activeQuality,
          qualityOptions,
          isLosslessAvailable: activeQuality.isLossless,
        });
      },
    );
    engine.setMasterVolume(get().volume);
    set({ engine });
    return engine;
  },

  playTrack: async (track, nextQueue) => {
    const engine = get().initEngine();
    const queue = nextQueue ?? (get().queue.length > 0 ? get().queue : [track]);
    set({
      currentTrack: track,
      queue,
      positionMs: 0,
      lyrics: [],
      activeLyricIdx: -1,
      activeQuality: null,
    });

    const stream = await apiFetch<StreamDescriptor>(`/api/v2/tracks/${track.id}/stream`);
    const hasLossless = Boolean(stream.losslessDirectUrl);
    set({
      isLosslessAvailable: hasLossless,
      activeQuality: hasLossless
        ? {
            badge: 'ALAC Lossless',
            detail: 'ALAC · Lossless',
            isLossless: true,
            bitrateKbps: 920,
          }
        : {
            badge: 'AAC 256k',
            detail: 'AAC · 256 kbps · 44.1 kHz',
            isLossless: false,
            bitrateKbps: 256,
          },
    });
    await engine.loadAndPlay(resolveSameOriginMediaUrl(stream.hlsMasterUrl), {
      loudnessLufs: stream.loudnessLufs,
      crossfadeSec: get().crossfadeSec,
    });
    set({ isPlaying: true });

    await get().reloadCurrentLyrics();

    void apiFetch('/api/v2/me/history', {
      method: 'POST',
      body: JSON.stringify({
        trackId: track.id,
        durationPlayedMs: 30_000,
        completed: false,
        clientPlatform: 'web',
      }),
    }).catch(() => {});

    void apiFetch('/api/v2/me/player/session', {
      method: 'PUT',
      body: JSON.stringify({
        currentTrackId: track.id,
        positionMs: 0,
        isPlaying: true,
        repeatMode: get().repeatMode,
        shuffleEnabled: get().shuffleEnabled,
        queueTrackIds: queue.map((t) => t.id),
        deviceId: WEB_DEVICE_ID,
        deviceName: 'Trình duyệt Web',
        platform: 'web',
      }),
    }).catch(() => {});
  },

  playNext: async (isManualSkip = true) => {
    const { currentTrack, queue, repeatMode, shuffleEnabled, positionMs } = get();
    if (!currentTrack || queue.length === 0) return;

    // Record early skip (< 15s) so Sonara AI Curator immediately adapts homepage priority
    if (isManualSkip && positionMs > 1000 && positionMs < 15_000) {
      void apiFetch('/api/v2/me/history', {
        method: 'POST',
        body: JSON.stringify({
          trackId: currentTrack.id,
          durationPlayedMs: Math.round(positionMs),
          completed: false,
          skippedEarly: true,
          clientPlatform: 'web',
        }),
      }).catch(() => {});
    }

    if (repeatMode === 'one') {
      await get().playTrack(currentTrack, queue);
      return;
    }
    if (shuffleEnabled && queue.length > 1) {
      const pool = queue.filter((t) => t.id !== currentTrack.id);
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick) await get().playTrack(pick, queue);
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const next = queue[idx + 1];
    if (next) {
      await get().playTrack(next, queue);
    } else if (repeatMode === 'all' && queue[0]) {
      await get().playTrack(queue[0], queue);
    }
  },

  playPrev: async () => {
    const { currentTrack, queue, positionMs } = get();
    if (!currentTrack) return;
    if (positionMs > 3500) {
      get().seekTo(0);
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const prev = idx > 0 ? queue[idx - 1] : queue[0];
    if (prev) await get().playTrack(prev, queue);
  },

  togglePlay: () => {
    const engine = get().engine;
    if (!engine) return;
    const playing = engine.togglePlayPause();
    set({ isPlaying: playing });
  },

  seekTo: (ms) => {
    get().engine?.seekMs(ms);
    set({ positionMs: ms, activeLyricIdx: findActiveLyricIndex(get().lyrics, ms) });
  },

  setVolume: (v) => {
    get().engine?.setMasterVolume(v);
    set({ volume: v });
  },

  setQualityLevel: (levelIndex) => {
    get().engine?.setQualityLevel(levelIndex);
    set({ selectedQualityLevel: levelIndex });
  },

  cycleRepeatMode: () => {
    const order: Array<'off' | 'all' | 'one'> = ['off', 'all', 'one'];
    const next = order[(order.indexOf(get().repeatMode) + 1) % order.length]!;
    set({ repeatMode: next });
  },

  toggleShuffle: () => set({ shuffleEnabled: !get().shuffleEnabled }),

  removeFromQueue: (trackId) => set({ queue: get().queue.filter((item) => item.id !== trackId) }),

  handleTrackDeleted: (trackId) => {
    const state = get();
    const nextQueue = state.queue.filter((item) => item.id !== trackId);
    if (state.currentTrack?.id === trackId) {
      if (state.isPlaying) {
        state.engine?.togglePlayPause();
      }
      set({
        currentTrack: null,
        queue: nextQueue,
        isPlaying: false,
        positionMs: 0,
        durationMs: 0,
        lyrics: [],
        activeLyricIdx: -1,
      });
    } else {
      set({ queue: nextQueue });
    }
  },

  reloadCurrentLyrics: async () => {
    const active = get().currentTrack;
    if (!active) return;
    try {
      const doc = await apiFetch<{ lines: LyricLine[] }>(`/api/v2/tracks/${active.id}/lyrics`);
      set({ lyrics: doc.lines });
    } catch {
      set({ lyrics: [] });
    }
  },

  setEqGain: (bandIdx, db) => {
    const next = [...get().eqGains];
    next[bandIdx] = db;
    get().engine?.setEqBandGain(bandIdx, db);
    set({ eqGains: next });
  },

  setCrossfadeSec: (sec) => {
    localStorage.setItem('pm2.crossfade', String(sec));
    set({ crossfadeSec: sec });
  },
}));
