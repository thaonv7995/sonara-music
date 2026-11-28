import { MessageSquareQuote, Pause, Play, Sliders, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { EQ_BANDS_HZ } from '../audio/DualDeckEngine.js';
import { usePlayerStore } from '../store/playerStore.js';

export function StudioPlayerBar() {
  const {
    currentTrack,
    isPlaying,
    positionMs,
    durationMs,
    isLosslessAvailable,
    lyrics,
    activeLyricIdx,
    eqGains,
    crossfadeSec,
    engine,
    togglePlay,
    seekTo,
    setEqGain,
    setCrossfadeSec,
  } = usePlayerStore();

  const [showLyricsDrawer, setShowLyricsDrawer] = useState(false);
  const [showEqPopover, setShowEqPopover] = useState(false);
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
          const barW = canvas.width / 32;
          for (let i = 0; i < 32; i++) {
            const h = ((bins[i] ?? 0) / 255) * canvas.height;
            ctx.fillStyle = 'rgba(244, 63, 94, 0.85)';
            ctx.fillRect(i * barW, canvas.height - h, barW - 2, h);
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
        <div className="fixed inset-x-0 bottom-24 z-40 mx-auto max-w-3xl rounded-3xl border border-white/10 bg-zinc-900/90 p-8 shadow-2xl backdrop-blur-2xl">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wider text-rose-400 uppercase">
              Synced LRC Sing View
            </span>
            <button
              type="button"
              onClick={() => setShowLyricsDrawer(false)}
              className="text-xs text-zinc-400 hover:text-white"
            >
              Đóng
            </button>
          </div>
          {lyrics.length === 0 ? (
            <p className="py-10 text-center text-zinc-500">
              Chưa có lời bài hát đồng bộ cho bản thu này.
            </p>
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

      {showEqPopover && (
        <div className="fixed right-8 bottom-24 z-40 w-80 rounded-2xl border border-white/10 bg-zinc-900/95 p-5 shadow-2xl backdrop-blur-xl">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-sm font-semibold">5-Band Studio EQ & Crossfade</span>
            <span className="text-xs text-rose-400">{crossfadeSec}s Crossfade</span>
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

      <footer className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-6xl items-center justify-between gap-6 rounded-2xl border border-white/10 bg-zinc-900/85 px-6 py-3.5 shadow-2xl backdrop-blur-2xl">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-semibold text-white">{currentTrack.title}</p>
            {isLosslessAvailable && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                <Sparkles className="h-3 w-3" /> ALAC Lossless
              </span>
            )}
          </div>
          <p className="truncate text-xs text-zinc-400">
            {currentTrack.audioFeatures?.bpm
              ? `${Math.round(currentTrack.audioFeatures.bpm)} BPM • Camelot ${currentTrack.audioFeatures.camelotKey ?? '—'}`
              : 'Apple CMAF fMP4 Stream'}
          </p>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={togglePlay}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-zinc-950 transition hover:scale-105"
          >
            {isPlaying ? (
              <Pause className="h-5 w-5" />
            ) : (
              <Play className="h-5 w-5 translate-x-0.5" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(1, durationMs)}
            value={positionMs}
            onChange={(e) => seekTo(Number(e.target.value))}
            className="h-1 w-64 accent-rose-500"
          />
        </div>

        <div className="flex flex-1 items-center justify-end gap-4">
          <canvas ref={canvasRef} width={110} height={32} className="hidden sm:block" />
          <button
            type="button"
            onClick={() => setShowLyricsDrawer((v) => !v)}
            className={`rounded-lg p-2 transition ${showLyricsDrawer ? 'bg-rose-500/20 text-rose-400' : 'text-zinc-400 hover:text-white'}`}
            title="Synced Lyrics"
          >
            <MessageSquareQuote className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setShowEqPopover((v) => !v)}
            className={`rounded-lg p-2 transition ${showEqPopover ? 'bg-rose-500/20 text-rose-400' : 'text-zinc-400 hover:text-white'}`}
            title="5-Band Parametric EQ & Crossfade"
          >
            <Sliders className="h-5 w-5" />
          </button>
        </div>
      </footer>
    </>
  );
}
