import {
  ListMusic,
  MessageSquareQuote,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { EQ_BANDS_HZ } from '../audio/DualDeckEngine.js';
import { usePlayerStore } from '../store/playerStore.js';

function formatClock(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export function StudioPlayerBar({ onOpenLyricsEditor }: { onOpenLyricsEditor: () => void }) {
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
    cycleRepeatMode,
    toggleShuffle,
    removeFromQueue,
    setEqGain,
    setCrossfadeSec,
  } = usePlayerStore();

  const [showLyricsDrawer, setShowLyricsDrawer] = useState(false);
  const [showEqPopover, setShowEqPopover] = useState(false);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let raf = 0;
    const bins = new Uint8Array(64);
    const render = () => {
      const canvas = canvasRef.current;
      if (canvas && engine && isPlaying) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          engine.readSpectrumBins(bins);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const barW = canvas.width / 28;
          for (let i = 0; i < 28; i++) {
            const h = ((bins[i] ?? 0) / 255) * canvas.height;
            ctx.fillStyle = 'rgba(244, 63, 94, 0.88)';
            ctx.fillRect(i * barW, canvas.height - h, barW - 1.5, h);
          }
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [engine, isPlaying]);

  if (!currentTrack) return null;

  return (
    <>
      {showLyricsDrawer && (
        <div className="fixed inset-x-4 bottom-28 z-40 mx-auto max-w-3xl rounded-3xl border border-white/15 bg-zinc-900/95 p-7 text-zinc-100 shadow-2xl backdrop-blur-2xl">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wider text-rose-400 uppercase">
              Synced LRC Sing View — {currentTrack.title}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onOpenLyricsEditor}
                className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/10"
              >
                Chỉnh sửa LRC
              </button>
              <button
                type="button"
                onClick={() => setShowLyricsDrawer(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          {lyrics.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-zinc-400">Chưa có lời bài hát đồng bộ cho bản thu này.</p>
              <button
                type="button"
                onClick={onOpenLyricsEditor}
                className="mt-3 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400"
              >
                + Dán lời bài hát (.lrc)
              </button>
            </div>
          ) : (
            <div className="max-h-72 space-y-3 overflow-y-auto pr-2">
              {lyrics.map((line, idx) => (
                <button
                  key={`${line.timeMs}-${idx}`}
                  type="button"
                  onClick={() => seekTo(line.timeMs)}
                  className={`block w-full text-left transition-all ${
                    idx === activeLyricIdx
                      ? 'scale-[1.01] text-2xl font-bold text-white'
                      : 'text-lg font-medium text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  {line.text || '•••'}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {showQueueDrawer && (
        <div className="fixed right-6 bottom-28 z-40 w-96 rounded-2xl border border-white/15 bg-zinc-900/95 p-5 text-zinc-100 shadow-2xl backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-semibold">Danh sách phát ({queue.length} bài)</span>
            <button
              type="button"
              onClick={() => setShowQueueDrawer(false)}
              className="text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-72 space-y-1.5 overflow-y-auto">
            {queue.map((item) => (
              <div
                key={item.id}
                className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs ${
                  item.id === currentTrack.id ? 'bg-rose-500/20 text-rose-200' : 'hover:bg-white/5'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void playTrack(item, queue)}
                  className="truncate text-left font-medium"
                >
                  {item.title}
                </button>
                {item.id !== currentTrack.id && (
                  <button
                    type="button"
                    onClick={() => removeFromQueue(item.id)}
                    className="ml-2 text-zinc-500 hover:text-rose-400"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {showEqPopover && (
        <div className="fixed right-6 bottom-28 z-40 w-80 rounded-2xl border border-white/15 bg-zinc-900/95 p-5 text-zinc-100 shadow-2xl backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-semibold">5-Band Studio EQ & Crossfade</span>
            <span className="text-xs text-rose-400">{crossfadeSec}s</span>
          </div>
          <input
            type="range"
            min={0}
            max={12}
            step={1}
            value={crossfadeSec}
            onChange={(e) => setCrossfadeSec(Number(e.target.value))}
            className="mb-5 w-full accent-rose-500"
          />
          <div className="grid grid-cols-5 gap-2 text-center">
            {EQ_BANDS_HZ.map((hz, i) => (
              <div key={hz} className="flex flex-col items-center gap-2">
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={1}
                  value={eqGains[i] ?? 0}
                  onChange={(e) => setEqGain(i, Number(e.target.value))}
                  className="h-24 w-2 accent-rose-500 [writing-mode:vertical-lr]"
                />
                <span className="text-[10px] text-zinc-400">
                  {hz >= 1000 ? `${hz / 1000}k` : hz}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <footer className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-7xl items-center justify-between gap-4 rounded-2xl border border-white/15 bg-zinc-900/90 px-5 py-3 text-zinc-100 shadow-2xl backdrop-blur-2xl">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-sm font-semibold text-white">{currentTrack.title}</p>
            {isLosslessAvailable && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                <Sparkles className="h-3 w-3" /> ALAC
              </span>
            )}
          </div>
          <p className="truncate text-xs text-zinc-400">
            {currentTrack.audioFeatures?.bpm
              ? `${Math.round(currentTrack.audioFeatures.bpm)} BPM • Key ${currentTrack.audioFeatures.camelotKey ?? '—'} • LUFS Norm`
              : 'Apple CMAF fMP4 Stream'}
          </p>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={toggleShuffle}
              className={`p-1 ${shuffleEnabled ? 'text-rose-400' : 'text-zinc-400 hover:text-white'}`}
              title="Trộn bài"
            >
              <Shuffle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void playPrev()}
              className="p-1 text-zinc-300 hover:text-white"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-zinc-950 transition hover:scale-105"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5" />
              ) : (
                <Play className="h-5 w-5 translate-x-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void playNext()}
              className="p-1 text-zinc-300 hover:text-white"
            >
              <SkipForward className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={cycleRepeatMode}
              className={`p-1 ${repeatMode !== 'off' ? 'text-rose-400' : 'text-zinc-400 hover:text-white'}`}
              title={`Chế độ lặp: ${repeatMode}`}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="h-4 w-4" />
              ) : (
                <Repeat className="h-4 w-4" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 text-[10px] text-zinc-400">
            <span className="w-8 text-right font-mono">{formatClock(positionMs)}</span>
            <input
              type="range"
              min={0}
              max={Math.max(1, durationMs)}
              value={positionMs}
              onChange={(e) => seekTo(Number(e.target.value))}
              className="h-1 w-56 accent-rose-500 sm:w-72"
            />
            <span className="w-8 font-mono">{formatClock(durationMs)}</span>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-end gap-2.5">
          <canvas ref={canvasRef} width={88} height={28} className="hidden lg:block" />
          <div className="hidden items-center gap-1.5 md:flex">
            <Volume2 className="h-4 w-4 text-zinc-400" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="h-1 w-20 accent-rose-500"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setShowLyricsDrawer((v) => !v);
              setShowQueueDrawer(false);
              setShowEqPopover(false);
            }}
            className={`rounded-lg p-2 ${showLyricsDrawer ? 'bg-rose-500/20 text-rose-400' : 'text-zinc-400 hover:text-white'}`}
            title="Lời bài hát đồng bộ"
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
            className={`rounded-lg p-2 ${showQueueDrawer ? 'bg-rose-500/20 text-rose-400' : 'text-zinc-400 hover:text-white'}`}
            title="Hàng đợi phát"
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
            className={`rounded-lg p-2 ${showEqPopover ? 'bg-rose-500/20 text-rose-400' : 'text-zinc-400 hover:text-white'}`}
            title="5-Band Studio EQ"
          >
            <Sliders className="h-4 w-4" />
          </button>
        </div>
      </footer>
    </>
  );
}
