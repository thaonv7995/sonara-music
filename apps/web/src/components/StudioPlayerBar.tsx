import {
  ListMusic,
  MessageSquareQuote,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { resolveSameOriginMediaUrl } from '../api/client.js';
import { EQ_BANDS_HZ } from '../audio/DualDeckEngine.js';
import { usePlayerStore } from '../store/playerStore.js';
import { formatDurationMs, getArtworkGradient } from '../themes.js';

const EQ_PRESETS: Array<{ label: string; gains: [number, number, number, number, number] }> = [
  { label: 'Mặc định', gains: [0, 0, 0, 0, 0] },
  { label: 'Bass mạnh', gains: [5, 3, 0, 1, 2] },
  { label: 'Giọng hát', gains: [-2, 1, 4, 3, 0] },
  { label: 'Acoustic', gains: [2, 2, 1, 3, 3] },
];

export function StudioPlayerBar({
  accentColor,
  onOpenLyricsEditor,
}: { accentColor: string; onOpenLyricsEditor: () => void }) {
  const {
    currentTrack,
    queue,
    isPlaying,
    positionMs,
    durationMs,
    volume,
    repeatMode,
    shuffleEnabled,
    isLosslessAvailable,
    activeQuality,
    qualityOptions,
    selectedQualityLevel,
    lyrics,
    activeLyricIdx,
    eqGains,
    crossfadeSec,
    engine,
    playTrack,
    playNext,
    playPrev,
    togglePlay,
    seekTo,
    setVolume,
    setQualityLevel,
    cycleRepeatMode,
    toggleShuffle,
    removeFromQueue,
    setEqGain,
    setCrossfadeSec,
  } = usePlayerStore();

  const [showLyricsDrawer, setShowLyricsDrawer] = useState(false);
  const [showEqPopover, setShowEqPopover] = useState(false);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const playerRootRef = useRef<HTMLDivElement | null>(null);
  const activeLyricBtnRef = useRef<HTMLButtonElement | null>(null);
  const hasTrack = currentTrack !== null;

  // Close drawers / quality popover on outside click or Escape
  useEffect(() => {
    if (!showLyricsDrawer && !showEqPopover && !showQueueDrawer && !showQualityMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (playerRootRef.current && !playerRootRef.current.contains(e.target as Node)) {
        setShowLyricsDrawer(false);
        setShowEqPopover(false);
        setShowQueueDrawer(false);
        setShowQualityMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowLyricsDrawer(false);
        setShowEqPopover(false);
        setShowQueueDrawer(false);
        setShowQualityMenu(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showLyricsDrawer, showEqPopover, showQueueDrawer, showQualityMenu]);

  // Smoothly keep the active synced lyric centered while playing
  useEffect(() => {
    if (!showLyricsDrawer || activeLyricIdx < 0) return;
    activeLyricBtnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [showLyricsDrawer, activeLyricIdx]);

  useEffect(() => {
    const canvas = waveCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!hasTrack || !canvas || !ctx) return;

    let rafId = 0;
    const bins = new Uint8Array(64);
    const barCount = 16;
    const motion = window.matchMedia(
      '(min-width: 640px) and (prefers-reduced-motion: no-preference)',
    );
    const { width, height } = canvas;
    const gap = 3;
    const barW = (width - gap * (barCount - 1)) / barCount;

    const drawWave = (timestamp: number) => {
      const animate = isPlaying && motion.matches;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = accentColor;

      let hasSignal = false;
      if (engine && animate) {
        engine.readSpectrumBins(bins);
        hasSignal = bins.subarray(0, 24).some((bin) => bin > 6);
      }

      const t = timestamp / 1000;
      for (let i = 0; i < barCount; i++) {
        let level = 0.16;
        if (animate && hasSignal) {
          const raw = (bins[i + 1] ?? 0) / 255;
          level = Math.max(0.18, Math.min(1, raw * 1.15));
        } else if (animate) {
          const primary = Math.sin(t * (5.0 + i * 0.42) + i * 0.9);
          const secondary = Math.cos(t * (2.8 + i * 0.25) - i * 0.6);
          const centerEnv = 1 - Math.abs(i - (barCount - 1) / 2) / (barCount * 0.72);
          level = Math.max(0.18, ((primary * 0.6 + secondary * 0.4 + 1) / 2) * centerEnv);
        }
        const barH = Math.max(4, level * height);
        const x = i * (barW + gap);
        const y = (height - barH) / 2;
        ctx.globalAlpha = animate ? 0.55 + level * 0.45 : 0.3;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, barW / 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (animate) rafId = requestAnimationFrame(drawWave);
    };

    const redraw = () => {
      cancelAnimationFrame(rafId);
      drawWave(performance.now());
    };
    redraw();
    motion.addEventListener('change', redraw);
    return () => {
      cancelAnimationFrame(rafId);
      motion.removeEventListener('change', redraw);
    };
  }, [accentColor, engine, hasTrack, isPlaying]);

  if (!currentTrack) return null;

  const artistSubtitle = currentTrack.artists.map((a) => a.name).join(', ') || 'Thư viện cá nhân';
  const progressPct =
    durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0;
  const volumePct = Math.min(100, Math.max(0, volume * 100));

  const applyPreset = (gains: [number, number, number, number, number]) => {
    gains.forEach((db, idx) => setEqGain(idx, db));
  };

  return (
    <div ref={playerRootRef}>
      {/* Lyrics Panel */}
      {showLyricsDrawer && (
        <div
          className="pm-drawer-enter fixed inset-x-4 bottom-24 z-40 mx-auto max-w-2xl rounded-3xl border p-6 shadow-2xl backdrop-blur-2xl"
          style={{
            backgroundColor: 'var(--bg-glass)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p
                className="text-[11px] font-semibold tracking-wider uppercase"
                style={{ color: 'var(--accent)' }}
              >
                Lời bài hát
              </p>
              <p className="truncate text-sm font-bold">{currentTrack.title}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenLyricsEditor}
                className="pm-press rounded-lg border px-2.5 py-1 text-xs font-medium hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                Chỉnh sửa
              </button>
              <button
                type="button"
                onClick={() => setShowLyricsDrawer(false)}
                className="pm-press rounded-lg p-1.5 hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {lyrics.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Chưa có lời bài hát cho bản nhạc này.
              </p>
              <button
                type="button"
                onClick={onOpenLyricsEditor}
                className="pm-press mt-3 rounded-full px-4 py-2 text-xs font-semibold hover:opacity-90"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                Thêm lời bài hát
              </button>
            </div>
          ) : (
            <div className="max-h-72 space-y-3 overflow-y-auto scroll-smooth pr-2">
              {lyrics.map((line, idx) => {
                const isActive = idx === activeLyricIdx;
                return (
                  <button
                    key={`${line.timeMs}-${idx}`}
                    ref={isActive ? activeLyricBtnRef : null}
                    type="button"
                    onClick={() => seekTo(line.timeMs)}
                    className={`block w-full origin-left text-left transition-all duration-300 ${
                      isActive
                        ? 'scale-[1.01] text-xl font-extrabold'
                        : 'text-base font-medium opacity-55 hover:opacity-90'
                    }`}
                    style={{
                      color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                      textShadow: isActive ? '0 0 24px var(--accent-soft)' : undefined,
                    }}
                  >
                    {line.text || '•••'}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Up Next Queue Drawer */}
      {showQueueDrawer && (
        <div
          className="pm-drawer-enter fixed right-4 bottom-24 z-40 w-96 max-w-[calc(100vw-2rem)] rounded-2xl border p-5 shadow-2xl backdrop-blur-2xl"
          style={{
            backgroundColor: 'var(--bg-glass)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-bold">Tiếp theo ({queue.length} bài)</span>
            <button
              type="button"
              onClick={() => setShowQueueDrawer(false)}
              className="pm-press rounded-lg p-1 hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
            {queue.map((item) => {
              const isCurrent = item.id === currentTrack.id;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: isCurrent ? 'var(--bg-active)' : undefined,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => void playTrack(item, queue)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <div
                      className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-md text-white"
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
                        <Music2 className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p
                        className="truncate font-semibold"
                        style={{ color: isCurrent ? 'var(--accent)' : 'var(--text-primary)' }}
                      >
                        {item.title}
                      </p>
                      <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {item.artists.map((a) => a.name).join(', ') || 'Thư viện cá nhân'}
                      </p>
                    </div>
                  </button>
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => removeFromQueue(item.id)}
                      className="rounded-md p-1 transition hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                      title="Xoá khỏi danh sách chờ"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Equalizer & Smooth Transition Popover */}
      {showEqPopover && (
        <div
          className="pm-drawer-enter fixed right-4 bottom-24 z-40 w-80 rounded-2xl border p-5 shadow-2xl backdrop-blur-2xl"
          style={{
            backgroundColor: 'var(--bg-glass)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-bold">Bộ cân bằng âm thanh</span>
            <button
              type="button"
              onClick={() => setShowEqPopover(false)}
              className="rounded-lg p-1 transition hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-4 flex flex-wrap gap-1.5">
            {EQ_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset.gains)}
                className="rounded-full border px-2.5 py-1 text-[11px] font-medium transition hover:border-[var(--accent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-elevated)',
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="mb-4 grid grid-cols-5 gap-2 text-center">
            {EQ_BANDS_HZ.map((hz, i) => (
              <div key={hz} className="flex flex-col items-center gap-2">
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={1}
                  value={eqGains[i] ?? 0}
                  onChange={(e) => setEqGain(i, Number(e.target.value))}
                  className="pm-range h-24 w-1.5 [writing-mode:vertical-lr]"
                />
                <span className="text-[10px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {hz >= 1000 ? `${hz / 1000}k` : hz}
                </span>
              </div>
            ))}
          </div>

          <div className="border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>Chuyển bài mượt (Crossfade)</span>
              <span className="font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                {crossfadeSec === 0 ? 'Tắt' : `${crossfadeSec} giây`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={12}
              step={1}
              value={crossfadeSec}
              onChange={(e) => setCrossfadeSec(Number(e.target.value))}
              className="pm-range h-1.5 w-full"
              style={{ '--range-progress': `${(crossfadeSec / 12) * 100}%` } as React.CSSProperties}
            />
          </div>
        </div>
      )}

      {/* Docked Spotify / Apple Music Style Player Bar */}
      <footer
        className="pm-player-enter fixed inset-x-0 bottom-0 z-50 border-t px-4 py-3 backdrop-blur-2xl transition-shadow duration-300 md:px-6"
        style={{
          backgroundColor: 'var(--bg-glass)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
          boxShadow: isPlaying ? '0 -12px 40px -16px var(--accent-soft)' : undefined,
        }}
      >
        {/* Subtle hairline progress whisper on very top edge */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] opacity-65 transition-all duration-300"
          style={{
            background: `linear-gradient(to right, var(--accent) ${progressPct}%, transparent ${progressPct}%)`,
          }}
        />
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-4">
          {/* Left: Now Playing Info */}
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <div
              className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl text-white shadow-md transition-all duration-300"
              style={{
                background: getArtworkGradient(currentTrack.id),
                boxShadow: isPlaying
                  ? '0 0 0 2px var(--accent-soft), 0 8px 20px rgba(0,0,0,0.34)'
                  : undefined,
                transform: isPlaying ? 'scale(1.02)' : 'scale(1)',
              }}
            >
              {currentTrack.artworkUrl ? (
                <img
                  src={resolveSameOriginMediaUrl(currentTrack.artworkUrl)}
                  alt={currentTrack.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <Music2 className="h-5 w-5" />
              )}
              {isPlaying && (
                <span className="absolute right-1 bottom-1 flex h-3 items-end gap-[1.5px] rounded-sm bg-black/55 px-1 py-0.5 backdrop-blur-sm">
                  <span
                    className="eq-bar h-full w-[2px] rounded-full bg-white"
                    style={{ animationDelay: '0ms' }}
                  />
                  <span
                    className="eq-bar h-full w-[2px] rounded-full bg-white"
                    style={{ animationDelay: '180ms' }}
                  />
                  <span
                    className="eq-bar h-full w-[2px] rounded-full bg-white"
                    style={{ animationDelay: '360ms' }}
                  />
                </span>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-semibold">{currentTrack.title}</p>
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowQualityMenu((v) => !v)}
                    title={activeQuality?.detail ?? 'Chọn chất lượng âm thanh'}
                    className="rounded-md border px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase transition hover:opacity-90"
                    style={
                      (activeQuality?.isLossless ?? isLosslessAvailable)
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent)',
                            color: 'var(--accent)',
                          }
                        : {
                            backgroundColor: 'var(--bg-elevated)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {activeQuality?.badge ?? (isLosslessAvailable ? 'ALAC Lossless' : 'AAC 256k')}
                  </button>

                  {showQualityMenu && qualityOptions.length > 0 && (
                    <div
                      className="pm-drawer-enter absolute bottom-8 left-0 z-50 w-52 rounded-2xl border p-2 shadow-2xl backdrop-blur-xl"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <p
                        className="px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Chất lượng phát
                      </p>
                      {qualityOptions.map((opt) => {
                        const selected = selectedQualityLevel === opt.levelIndex;
                        return (
                          <button
                            key={opt.levelIndex}
                            type="button"
                            onClick={() => {
                              setQualityLevel(opt.levelIndex);
                              setShowQualityMenu(false);
                            }}
                            className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs transition hover:bg-[var(--bg-hover)]"
                            style={{
                              color: selected ? 'var(--accent)' : 'var(--text-primary)',
                            }}
                          >
                            <div>
                              <p className="font-semibold">{opt.label}</p>
                              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                                {opt.detail}
                              </p>
                            </div>
                            {selected && <span className="text-xs font-bold">✓</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
              <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                {artistSubtitle}
              </p>
            </div>
          </div>

          {/* Center: Transport & Timeline */}
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={toggleShuffle}
                className="pm-press relative rounded-lg p-1.5 hover:bg-[var(--bg-hover)]"
                style={{
                  color: shuffleEnabled ? 'var(--accent)' : 'var(--text-secondary)',
                }}
                title="Phát ngẫu nhiên"
              >
                <Shuffle className="h-4 w-4" />
                {shuffleEnabled && (
                  <span
                    className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}
              </button>
              <button
                type="button"
                onClick={() => void playPrev()}
                className="pm-press rounded-lg p-1.5 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                style={{ color: 'var(--text-secondary)' }}
                title="Bài trước"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                className="pm-press flex h-10 w-10 items-center justify-center rounded-full shadow-md hover:scale-105"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                  boxShadow: isPlaying ? '0 4px 16px var(--accent-glow)' : undefined,
                }}
                title={isPlaying ? 'Tạm dừng (Space)' : 'Phát nhạc (Space)'}
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4" fill="currentColor" />
                ) : (
                  <Play className="h-4 w-4 translate-x-0.5" fill="currentColor" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void playNext()}
                className="pm-press rounded-lg p-1.5 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                style={{ color: 'var(--text-secondary)' }}
                title="Bài tiếp theo"
              >
                <SkipForward className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={cycleRepeatMode}
                className="pm-press relative rounded-lg p-1.5 hover:bg-[var(--bg-hover)]"
                style={{
                  color: repeatMode !== 'off' ? 'var(--accent)' : 'var(--text-secondary)',
                }}
                title={
                  repeatMode === 'one'
                    ? 'Lặp lại 1 bài'
                    : repeatMode === 'all'
                      ? 'Lặp lại danh sách'
                      : 'Không lặp'
                }
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="h-4 w-4" />
                ) : (
                  <Repeat className="h-4 w-4" />
                )}
                {repeatMode !== 'off' && (
                  <span
                    className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] tabular-nums">
              <span className="w-9 text-right" style={{ color: 'var(--text-muted)' }}>
                {formatDurationMs(positionMs)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(1, durationMs)}
                value={positionMs}
                onChange={(e) => seekTo(Number(e.target.value))}
                className="pm-range h-1 w-44 hover:h-1.5 sm:w-80 md:w-96"
                style={{ '--range-progress': `${progressPct}%` } as React.CSSProperties}
              />
              <span className="w-9" style={{ color: 'var(--text-muted)' }}>
                {formatDurationMs(durationMs)}
              </span>
            </div>
          </div>

          {/* Right: Live Audio Wave, Lyrics, Queue, EQ & Volume */}
          <div className="flex flex-1 items-center justify-end gap-1.5">
            <canvas ref={waveCanvasRef} width={88} height={24} className="mr-2 hidden sm:block" />
            <button
              type="button"
              onClick={() => {
                setShowLyricsDrawer((v) => !v);
                setShowQueueDrawer(false);
                setShowEqPopover(false);
              }}
              className="pm-press rounded-lg p-2 hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: showLyricsDrawer ? 'var(--bg-active)' : undefined,
                color: showLyricsDrawer ? 'var(--accent)' : 'var(--text-secondary)',
              }}
              title="Lời bài hát"
            >
              <MessageSquareQuote className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowQueueDrawer((v) => !v);
                setShowLyricsDrawer(false);
                setShowEqPopover(false);
              }}
              className="pm-press rounded-lg p-2 hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: showQueueDrawer ? 'var(--bg-active)' : undefined,
                color: showQueueDrawer ? 'var(--accent)' : 'var(--text-secondary)',
              }}
              title="Danh sách phát tiếp theo"
            >
              <ListMusic className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setShowEqPopover((v) => !v);
                setShowLyricsDrawer(false);
                setShowQueueDrawer(false);
              }}
              className="pm-press rounded-lg p-2 hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: showEqPopover ? 'var(--bg-active)' : undefined,
                color: showEqPopover ? 'var(--accent)' : 'var(--text-secondary)',
              }}
              title="Bộ cân bằng âm thanh (EQ)"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>

            <div className="ml-1 hidden items-center gap-2 lg:flex">
              <button
                type="button"
                onClick={() => setVolume(volume > 0 ? 0 : 0.9)}
                className="pm-press rounded-lg p-1.5 hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
                title={volume === 0 ? 'Bật âm thanh' : 'Tắt âm thanh'}
              >
                {volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="pm-range h-1 w-24 hover:h-1.5"
                style={{ '--range-progress': `${volumePct}%` } as React.CSSProperties}
              />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
