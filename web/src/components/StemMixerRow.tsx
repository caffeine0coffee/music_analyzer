import { Download, Volume2, VolumeX } from 'lucide-react';
import type { LoopRange, StemInfo, StemMixState } from '../types';
import { WaveformCanvas } from './WaveformCanvas';

interface StemMixerRowProps {
  stem: StemInfo;
  mixState: StemMixState;
  anySolo: boolean;
  peaks: Float32Array;
  duration: number;
  currentTime: number;
  loopRange: LoopRange;
  onToggleMute: () => void;
  onToggleSolo: () => void;
  onVolumeChange: (volume: number) => void;
  onSeek: (seconds: number) => void;
  onDownloadStemWav?: () => void;
  onDownloadStemFlac?: () => void;
}

export function StemMixerRow({
  stem,
  mixState,
  anySolo,
  peaks,
  duration,
  currentTime,
  loopRange,
  onToggleMute,
  onToggleSolo,
  onVolumeChange,
  onSeek,
  onDownloadStemWav,
  onDownloadStemFlac,
}: StemMixerRowProps) {
  const isAudible = !mixState.muted && (!anySolo || mixState.solo) && mixState.volume > 0;

  return (
    <div
      data-testid={`stem-row-${stem.name}`}
      className={`grid grid-cols-1 items-center gap-3 rounded-xl border px-3 py-2.5 transition md:grid-cols-[220px_1fr_auto] ${
        isAudible
          ? 'border-zinc-800 bg-zinc-900/80'
          : 'border-zinc-900 bg-zinc-950/60 opacity-75'
      }`}
    >
      {/* Left controls: label, M, S, volume */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: stem.color }}
            />
            <span className="truncate text-xs font-semibold text-zinc-100">
              {stem.label}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleMute}
              data-testid={`mute-btn-${stem.name}`}
              aria-pressed={mixState.muted}
              title="ミュート (M)"
              className={`h-6 w-6 rounded text-[11px] font-bold transition ${
                mixState.muted
                  ? 'bg-rose-600 text-white'
                  : 'border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              M
            </button>
            <button
              type="button"
              onClick={onToggleSolo}
              data-testid={`solo-btn-${stem.name}`}
              aria-pressed={mixState.solo}
              title="ソロ (S)"
              className={`h-6 w-6 rounded text-[11px] font-bold transition ${
                mixState.solo
                  ? 'bg-amber-500 text-zinc-950'
                  : 'border border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              S
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mixState.muted || mixState.volume === 0 ? (
            <VolumeX className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
          ) : (
            <Volume2 className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          )}
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.01}
            value={mixState.volume}
            data-testid={`volume-slider-${stem.name}`}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-zinc-800 accent-indigo-500"
          />
          <span className="w-9 text-right font-mono text-[10px] text-zinc-400">
            {Math.round(mixState.volume * 100)}%
          </span>
        </div>
      </div>

      {/* Center waveform */}
      <div className="min-w-0">
        <WaveformCanvas
          peaks={peaks}
          duration={duration}
          currentTime={currentTime}
          color={stem.color}
          height={44}
          loopRange={loopRange}
          dimmed={!isAudible}
          onSeek={onSeek}
          testId={`waveform-${stem.name}`}
        />
      </div>

      {/* Right per-stem download buttons */}
      <div className="flex items-center justify-end gap-1.5">
        {onDownloadStemWav && (
          <button
            type="button"
            onClick={onDownloadStemWav}
            data-testid={`download-wav-${stem.name}`}
            title={`${stem.label} を WAV で書き出し`}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800"
          >
            <Download className="h-3 w-3" />
            WAV
          </button>
        )}
        {onDownloadStemFlac && (
          <button
            type="button"
            onClick={onDownloadStemFlac}
            data-testid={`download-flac-${stem.name}`}
            title={`${stem.label} の元ファイル (${stem.fileName}) をダウンロード`}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
          >
            FLAC
          </button>
        )}
      </div>
    </div>
  );
}
