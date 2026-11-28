import { type LyricLine, findActiveLyricIndex } from '@music/audio-core';
import { create } from 'zustand';
import { type StreamDescriptor, type WebTrackItem, apiFetch } from '../api/client.js';
import { DualDeckAudioEngine } from '../audio/DualDeckEngine.js';

interface PlayerStoreState {
  currentTrack: WebTrackItem | null;
  queue: WebTrackItem[];
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  isLosslessAvailable: boolean;
  crossfadeSec: number;
  eqGains: number[];
  lyrics: LyricLine[];
  activeLyricIdx: number;
  engine: DualDeckAudioEngine | null;

  initEngine: () => DualDeckAudioEngine;
  playTrack: (track: WebTrackItem, queue?: WebTrackItem[]) => Promise<void>;
  togglePlay: () => void;
  seekTo: (ms: number) => void;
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
  isLosslessAvailable: false,
  crossfadeSec: 4,
  eqGains: [0, 0, 0, 0, 0],
  lyrics: [],
  activeLyricIdx: -1,
  engine: null,

  initEngine: () => {
    const existing = get().engine;
    if (existing) return existing;
    const engine = new DualDeckAudioEngine((positionMs, durationMs) => {
      const lines = get().lyrics;
      set({
        positionMs,
        durationMs,
        activeLyricIdx: findActiveLyricIndex(lines, positionMs),
      });
    });
    set({ engine });
    return engine;
  },

  playTrack: async (track, nextQueue) => {
    const engine = get().initEngine();
    const queue = nextQueue ?? get().queue;
    set({ currentTrack: track, queue, positionMs: 0, lyrics: [], activeLyricIdx: -1 });

    const stream = await apiFetch<StreamDescriptor>(`/api/v2/tracks/${track.id}/stream`);
    await engine.loadAndPlay(stream.hlsMasterUrl, {
      loudnessLufs: stream.loudnessLufs,
      crossfadeSec: get().crossfadeSec,
    });
    set({ isPlaying: true, isLosslessAvailable: Boolean(stream.losslessDirectUrl) });

    // Load synced LRC lyrics if available
    apiFetch<{ lines: LyricLine[] }>(`/api/v2/tracks/${track.id}/lyrics`)
      .then((doc) => set({ lyrics: doc.lines }))
      .catch(() => set({ lyrics: [] }));

    // Broadcast Cross-Device Handoff state so iPhone sees live playback immediately
    void apiFetch('/api/v2/me/player/session', {
      method: 'PUT',
      body: JSON.stringify({
        currentTrackId: track.id,
        positionMs: 0,
        isPlaying: true,
        repeatMode: 'off',
        shuffleEnabled: false,
        queueTrackIds: queue.map((t) => t.id),
        deviceId: WEB_DEVICE_ID,
        deviceName: 'Personal Music Studio Web',
        platform: 'web',
      }),
    }).catch(() => {});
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

  setEqGain: (bandIdx, db) => {
    const next = [...get().eqGains];
    next[bandIdx] = db;
    get().engine?.setEqBandGain(bandIdx, db);
    set({ eqGains: next });
  },

  setCrossfadeSec: (sec) => set({ crossfadeSec: sec }),
}));
