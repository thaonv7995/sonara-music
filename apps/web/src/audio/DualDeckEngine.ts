import Hls from 'hls.js';

export const EQ_BANDS_HZ = [60, 230, 910, 3600, 14000] as const;

export function computeLufsLinearGain(loudnessLufs: number | null, targetLufs = -14): number {
  if (loudnessLufs === null || !Number.isFinite(loudnessLufs)) return 1.0;
  const deltaDb = Math.min(0, targetLufs - loudnessLufs);
  return Math.min(1.0, Math.max(0.25, 10 ** (deltaDb / 20)));
}

/**
 * Dual-Deck Web Audio DSP Engine:
 * - Deck A & Deck B `<audio>` + `Hls.js` CMAF fMP4 loaders for gapless / equal-power crossfades
 * - 5-band Parametric Peaking EQ (`BiquadFilterNode`)
 * - EBU R128 `-14 LUFS` loudness normalization
 * - 60fps FFT `AnalyserNode` for real-time spectrum visualization
 */
export class DualDeckAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private activeDeck: 'A' | 'B' = 'A';
  private readonly decks: Record<
    'A' | 'B',
    { el: HTMLAudioElement; hls: Hls | null; gain: GainNode | null }
  >;

  constructor(private readonly onTimeUpdate: (positionMs: number, durationMs: number) => void) {
    const createEl = () => {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      return el;
    };
    this.decks = {
      A: { el: createEl(), hls: null, gain: null },
      B: { el: createEl(), hls: null, gain: null },
    };

    for (const key of ['A', 'B'] as const) {
      this.decks[key].el.addEventListener('timeupdate', () => {
        if (this.activeDeck !== key) return;
        const el = this.decks[key].el;
        this.onTimeUpdate(
          Math.round(el.currentTime * 1000),
          Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : 0,
        );
      });
    }
  }

  private ensureAudioGraph(): void {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;

    this.eqFilters = EQ_BANDS_HZ.map((freq) => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'peaking';
      filter.frequency.value = freq;
      filter.Q.value = 1.1;
      filter.gain.value = 0;
      return filter;
    });

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    this.analyser = analyser;

    // Chain EQ filters -> Analyser -> Destination
    let head: AudioNode = this.eqFilters[0]!;
    for (let i = 1; i < this.eqFilters.length; i++) {
      head.connect(this.eqFilters[i]!);
      head = this.eqFilters[i]!;
    }
    head.connect(analyser);
    analyser.connect(ctx.destination);

    for (const key of ['A', 'B'] as const) {
      const src = ctx.createMediaElementSource(this.decks[key].el);
      const gain = ctx.createGain();
      src.connect(gain);
      gain.connect(this.eqFilters[0]!);
      this.decks[key].gain = gain;
    }
  }

  async loadAndPlay(
    hlsUrl: string,
    options: { loudnessLufs: number | null; crossfadeSec: number },
  ): Promise<void> {
    this.ensureAudioGraph();
    if (this.ctx?.state === 'suspended') {
      await this.ctx.resume();
    }

    const outgoingKey = this.activeDeck;
    const incomingKey: 'A' | 'B' = outgoingKey === 'A' ? 'B' : 'A';
    this.activeDeck = incomingKey;

    const incoming = this.decks[incomingKey];
    const outgoing = this.decks[outgoingKey];

    incoming.hls?.destroy();
    incoming.hls = null;

    if (Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true, lowLatencyMode: false });
      hls.loadSource(hlsUrl);
      hls.attachMedia(incoming.el);
      incoming.hls = hls;
    } else {
      incoming.el.src = hlsUrl;
    }

    const targetGain = computeLufsLinearGain(options.loudnessLufs);
    const now = this.ctx!.currentTime;
    const fadeSec = Math.max(0.15, options.crossfadeSec);

    if (incoming.gain && outgoing.gain && !outgoing.el.paused && options.crossfadeSec > 0) {
      incoming.gain.gain.setValueAtTime(0.001, now);
      incoming.gain.gain.linearRampToValueAtTime(targetGain, now + fadeSec);
      outgoing.gain.gain.setValueAtTime(outgoing.gain.gain.value, now);
      outgoing.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      setTimeout(() => outgoing.el.pause(), fadeSec * 1000 + 100);
    } else if (incoming.gain) {
      outgoing.el.pause();
      incoming.gain.gain.setValueAtTime(targetGain, now);
    }

    await incoming.el.play();
  }

  togglePlayPause(): boolean {
    const el = this.decks[this.activeDeck].el;
    if (el.paused) {
      void el.play();
      return true;
    }
    el.pause();
    return false;
  }

  seekMs(ms: number): void {
    this.decks[this.activeDeck].el.currentTime = Math.max(0, ms) / 1000;
  }

  setMasterVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    this.decks.A.el.volume = clamped;
    this.decks.B.el.volume = clamped;
  }

  setEqBandGain(bandIndex: number, gainDb: number): void {
    const node = this.eqFilters[bandIndex];
    if (node) {
      node.gain.value = Math.max(-12, Math.min(12, gainDb));
    }
  }

  readSpectrumBins(target: Uint8Array<ArrayBuffer>): void {
    if (!this.analyser) return;
    this.analyser.getByteFrequencyData(target);
  }
}
