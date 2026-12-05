import { useEffect, useRef } from 'react';
import type { LoopRange } from '../types';

interface WaveformCanvasProps {
  peaks: Float32Array;
  duration: number;
  currentTime: number;
  color: string;
  height?: number;
  loopRange?: LoopRange;
  dimmed?: boolean;
  onSeek: (seconds: number) => void;
  testId?: string;
}

export function WaveformCanvas({
  peaks,
  duration,
  currentTime,
  color,
  height = 48,
  loopRange,
  dimmed = false,
  onSeek,
  testId,
}: WaveformCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const dpr = window.devicePixelRatio || 1;

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // Loop highlight region
    if (
      loopRange?.enabled &&
      loopRange.start !== null &&
      loopRange.end !== null &&
      duration > 0
    ) {
      const x1 = (loopRange.start / duration) * width;
      const x2 = (loopRange.end / duration) * width;
      ctx.fillStyle = 'rgba(99, 102, 241, 0.18)';
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), height);
      ctx.fillStyle = 'rgba(129, 140, 248, 0.7)';
      ctx.fillRect(x1, 0, 1.5, height);
      ctx.fillRect(x2, 0, 1.5, height);
    }

    // Center baseline
    const midY = height / 2;
    ctx.fillStyle = 'rgba(63, 63, 70, 0.35)';
    ctx.fillRect(0, midY - 0.5, width, 1);

    const progressX = duration > 0 ? (currentTime / duration) * width : 0;
    const count = peaks.length;

    if (count > 0) {
      const barWidth = width / count;
      const gap = barWidth > 2.5 ? 1 : 0;
      const drawW = Math.max(1, barWidth - gap);

      for (let i = 0; i < count; i++) {
        const x = i * barWidth;
        const amp = Math.max(0.04, peaks[i]);
        const barH = amp * (height * 0.84);
        const y = midY - barH / 2;
        const isPlayed = x <= progressX;

        ctx.globalAlpha = dimmed ? 0.22 : isPlayed ? 0.95 : 0.4;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, drawW, barH);
      }
    }

    // Playhead
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.min(width - 2, Math.max(0, progressX)), 0, 1.5, height);

    ctx.restore();
  }, [peaks, duration, currentTime, color, height, loopRange, dimmed]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid={testId}
      onClick={handleClick}
      style={{ height }}
      className="block w-full cursor-pointer rounded-lg bg-zinc-950/70"
    />
  );
}
