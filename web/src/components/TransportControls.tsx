import {
  Gauge,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
} from 'lucide-react';
import type { LoopRange } from '../types';

interface TransportControlsProps {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  tempo: number;
  pitchSemitones: number;
  loopRange: LoopRange;
  disabled?: boolean;
  onTogglePlay: () => void;
  onResetToStart: () => void;
  onSetTempo: (tempo: number) => void;
  onSetPitch: (semitones: number) => void;
  onSetLoopA: () => void;
  onSetLoopB: () => void;
  onToggleLoop: () => void;
  onClearLoop: () => void;
}

export function formatTime(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenths}`;
}

export function TransportControls({
  isPlaying,
  currentTime,
  duration,
  tempo,
  pitchSemitones,
  loopRange,
  disabled = false,
  onTogglePlay,
  onResetToStart,
  onSetTempo,
  onSetPitch,
  onSetLoopA,
  onSetLoopB,
  onToggleLoop,
  onClearLoop,
}: TransportControlsProps) {
  const hasLoopPoints =
    loopRange.start !== null && loopRange.end !== null && loopRange.end > loopRange.start;

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/90 p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Playback buttons + clock */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onResetToStart}
            disabled={disabled}
            title="頭出し"
            data-testid="reset-start-btn"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-700 bg-zinc-800 text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-40"
          >
            <SkipBack className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={disabled}
            data-testid="play-pause-btn"
            className="flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-lg shadow-indigo-950/50 transition hover:bg-indigo-500 disabled:opacity-40"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{isPlaying ? '一時停止' : '再生'}</span>
          </button>

          <div
            data-testid="time-display"
            className="ml-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-200"
          >
            <span className="text-white">{formatTime(currentTime)}</span>
            <span className="mx-1.5 text-zinc-600">/</span>
            <span className="text-zinc-400">{formatTime(duration)}</span>
          </div>
        </div>

        {/* A-B Loop controls */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5">
          <span className="mr-1 text-[11px] font-medium text-zinc-400">A-B ループ</span>
          <button
            type="button"
            onClick={onSetLoopA}
            disabled={disabled}
            data-testid="loop-set-a-btn"
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-1 font-mono text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
          >
            A: {loopRange.start !== null ? formatTime(loopRange.start) : '--'}
          </button>
          <button
            type="button"
            onClick={onSetLoopB}
            disabled={disabled}
            data-testid="loop-set-b-btn"
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-1 font-mono text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
          >
            B: {loopRange.end !== null ? formatTime(loopRange.end) : '--'}
          </button>
          <button
            type="button"
            onClick={onToggleLoop}
            disabled={disabled || !hasLoopPoints}
            data-testid="loop-toggle-btn"
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-40 ${
              loopRange.enabled
                ? 'bg-indigo-600 text-white'
                : 'border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            <Repeat className="h-3 w-3" />
            {loopRange.enabled ? 'ON' : 'OFF'}
          </button>
          {(loopRange.start !== null || loopRange.end !== null) && (
            <button
              type="button"
              onClick={onClearLoop}
              data-testid="loop-clear-btn"
              title="ループ解除"
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Practice Controls: Tempo & Key/Pitch */}
      <div className="mt-4 grid gap-4 border-t border-zinc-800/80 pt-4 md:grid-cols-2">
        {/* Speed */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-zinc-300">
              <Gauge className="h-3.5 w-3.5 text-indigo-400" />
              再生速度（音程維持）
            </span>
            <div className="flex items-center gap-1.5">
              {[0.75, 1.0, 1.25].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onSetTempo(preset)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                    Math.abs(tempo - preset) < 0.01
                      ? 'bg-indigo-600 text-white'
                      : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {preset}x
                </button>
              ))}
              <span
                data-testid="tempo-value"
                className="ml-1 w-11 text-right font-mono font-semibold text-white"
              >
                {tempo.toFixed(2)}x
              </span>
            </div>
          </div>
          <input
            type="range"
            min={0.5}
            max={1.5}
            step={0.05}
            value={tempo}
            data-testid="tempo-slider"
            onChange={(e) => onSetTempo(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-indigo-500"
          />
        </div>

        {/* Pitch / Key shift */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-zinc-300">
              <Music className="h-3.5 w-3.5 text-emerald-400" />
              キー / ピッチ変更（速度維持）
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSetPitch(Math.max(-6, pitchSemitones - 1))}
                data-testid="pitch-down-btn"
                className="rounded bg-zinc-800 px-2 py-0.5 text-xs font-bold text-zinc-200 hover:bg-zinc-700"
              >
                -1
              </button>
              <button
                type="button"
                onClick={() => onSetPitch(0)}
                className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400 hover:text-zinc-200"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => onSetPitch(Math.min(6, pitchSemitones + 1))}
                data-testid="pitch-up-btn"
                className="rounded bg-zinc-800 px-2 py-0.5 text-xs font-bold text-zinc-200 hover:bg-zinc-700"
              >
                +1
              </button>
              <span
                data-testid="pitch-value"
                className="ml-1 w-14 text-right font-mono font-semibold text-white"
              >
                {pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones} 半音
              </span>
            </div>
          </div>
          <input
            type="range"
            min={-6}
            max={6}
            step={1}
            value={pitchSemitones}
            data-testid="pitch-slider"
            onChange={(e) => onSetPitch(Number(e.target.value))}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-emerald-500"
          />
        </div>
      </div>
    </div>
  );
}
