import { useEffect, useRef } from 'react';

interface AudioVisualizerProps {
  audioElement: HTMLAudioElement | null;
  type?: 'bars' | 'waveform' | 'particles';
  height?: number;
  barCount?: number;
  barWidth?: number;
  barSpacing?: number;
  barColor?: string;
  barGradient?: boolean;
  backgroundColor?: string;
  isPlaying: boolean;
}

// Cache AudioContext and nodes per audio element to prevent
// "MediaElementAudioSourceNode can only be created once" error
// and to avoid running out of AudioContexts.
const audioGraphCache = new WeakMap<HTMLAudioElement, {
  context: AudioContext;
  source: MediaElementAudioSourceNode;
  analyser: AnalyserNode;
}>();

const AudioVisualizer = ({
  audioElement,
  type = 'bars',
  height = 70,
  barCount = 64,
  barWidth = 4,
  barSpacing = 2,
  barColor = '#67bbff',
  barGradient = true,
  backgroundColor = 'rgba(0, 0, 0, 0.2)',
  isPlaying
}: AudioVisualizerProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number>();
  const dataArrayRef = useRef<Uint8Array>();

  // Refs to hold the graph nodes for this component instance
  const contextRef = useRef<AudioContext>();
  const analyserRef = useRef<AnalyserNode>();

  useEffect(() => {
    if (!audioElement || !canvasRef.current) return;

    // Initialize or retrieve audio graph
    if (!audioGraphCache.has(audioElement)) {
      const context = new (window.AudioContext || (window as any).webkitAudioContext)();
      const analyser = context.createAnalyser();
      const source = context.createMediaElementSource(audioElement);

      source.connect(analyser);
      analyser.connect(context.destination);

      analyser.fftSize = 256;

      audioGraphCache.set(audioElement, { context, source, analyser });
    }

    const graph = audioGraphCache.get(audioElement)!;
    contextRef.current = graph.context;
    analyserRef.current = graph.analyser;

    // Resume context if suspended (browser policy)
    if (graph.context.state === 'suspended') {
      graph.context.resume();
    }

    // Initialize data array
    const bufferLength = graph.analyser.frequencyBinCount;
    dataArrayRef.current = new Uint8Array(bufferLength);

    const draw = () => {
      if (!canvasRef.current || !analyserRef.current || !dataArrayRef.current) return;

      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Set canvas dimensions to match container
      const container = canvas.parentElement;
      if (container) {
        canvas.width = container.clientWidth;
        canvas.height = height;
      }

      // Clear canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Don't draw background if backgroundColor is transparent
      if (backgroundColor && backgroundColor !== 'transparent' && !backgroundColor.includes('rgba(0, 0, 0, 0)')) {
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      if (!isPlaying && type === 'bars') {
        // Draw idle state - minimal bars
        const actualBarCount = Math.min(barCount, canvas.width / (barWidth + barSpacing));
        const totalBarWidth = actualBarCount * (barWidth + barSpacing) - barSpacing;
        const startX = (canvas.width - totalBarWidth) / 2;

        for (let i = 0; i < actualBarCount; i++) {
          const x = startX + i * (barWidth + barSpacing);
          const barHeight = 4; // Small idle height
          const y = (canvas.height - barHeight) / 2;

          ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
          ctx.fillRect(x, y, barWidth, barHeight);
        }
        return;
      } else if (!isPlaying) {
        // Draw idle state for other types
        const centerY = canvas.height / 2;
        ctx.beginPath();
        ctx.moveTo(0, centerY);
        ctx.lineTo(canvas.width, centerY);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
        ctx.lineWidth = 1;
        ctx.stroke();
        return;
      }

      // Get frequency data
      if (analyserRef.current && dataArrayRef.current) {
        // Use a temporary array to avoid TypeScript errors
        const tempArray = new Uint8Array(dataArrayRef.current.length);
        analyserRef.current.getByteFrequencyData(tempArray);

        // Copy values to our ref array
        for (let i = 0; i < tempArray.length; i++) {
          dataArrayRef.current[i] = tempArray[i];
        }
      }

      if (type === 'bars') {
        // Calculate bar dimensions based on canvas size
        const actualBarCount = Math.min(barCount, canvas.width / (barWidth + barSpacing));
        const totalBarWidth = actualBarCount * (barWidth + barSpacing) - barSpacing;
        const startX = (canvas.width - totalBarWidth) / 2;

        // Draw frequency bars
        for (let i = 0; i < actualBarCount; i++) {
          // Get data point from frequency data (distribute evenly across the available data)
          if (!dataArrayRef.current) continue;
          const dataIndex = Math.floor((i / actualBarCount) * dataArrayRef.current.length);
          const value = dataArrayRef.current[dataIndex];

          // Calculate bar height (0-255 -> 0-canvas.height)
          const barHeight = (value / 255) * canvas.height;

          // Calculate bar position
          const x = startX + i * (barWidth + barSpacing);
          const y = canvas.height - barHeight;

          // Draw bar with gradient if enabled
          if (barGradient) {
            const gradient = ctx.createLinearGradient(0, canvas.height, 0, 0);
            gradient.addColorStop(0, barColor);
            gradient.addColorStop(1, 'rgba(255, 255, 255, 0.7)');
            ctx.fillStyle = gradient;
          } else {
            ctx.fillStyle = barColor;
          }

          ctx.fillRect(x, y, barWidth, barHeight);
        }
      } else if (type === 'waveform') {
        // Draw waveform using time domain data for better waveform visualization
        if (!analyserRef.current || !dataArrayRef.current) return;

        // Get time domain data instead of frequency data for waveform
        const timeData = new Uint8Array(dataArrayRef.current.length);
        analyserRef.current.getByteTimeDomainData(timeData);

        ctx.beginPath();
        const sliceWidth = canvas.width / timeData.length;
        let x = 0;

        for (let i = 0; i < timeData.length; i++) {
          const v = timeData[i] / 128.0;
          const y = (v * canvas.height) / 2;

          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
          x += sliceWidth;
        }

        ctx.lineWidth = 2;
        ctx.strokeStyle = barColor;
        ctx.stroke();
      } else if (type === 'particles') {
        // Draw particles
        const particles = 30;
        const radius = 3;

        if (!dataArrayRef.current) return;
        for (let i = 0; i < particles; i++) {
          const dataIndex = Math.floor((i / particles) * dataArrayRef.current.length);
          const value = dataArrayRef.current[dataIndex] / 255.0;

          const x = (canvas.width / particles) * i + (canvas.width / particles) / 2;
          const baseY = canvas.height / 2;
          const offset = value * (canvas.height / 2);

          // Draw upper particle
          ctx.beginPath();
          ctx.arc(x, baseY - offset, radius, 0, Math.PI * 2);
          ctx.fillStyle = barColor;
          ctx.fill();

          // Draw lower particle
          ctx.beginPath();
          ctx.arc(x, baseY + offset, radius, 0, Math.PI * 2);
          ctx.fillStyle = barColor;
          ctx.fill();
        }
      }

      // Request next frame
      animationRef.current = requestAnimationFrame(draw);
    };

    // Start animation
    draw();

    // Cleanup
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [audioElement, type, height, barCount, barWidth, barSpacing, barColor, barGradient, backgroundColor, isPlaying]);

  return (
    <div className="audio-visualizer" style={{ width: '100%', height: `${height}px` }}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
};

export default AudioVisualizer;