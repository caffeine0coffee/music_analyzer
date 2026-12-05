import { useState } from 'react';
import { Archive, Check, Disc, Loader2 } from 'lucide-react';
import type { MultiTrackAudioEngine } from '../services/audioEngine';
import type { StemMixState, TrackMetadata } from '../types';
import { exportAllStemsZip, exportCustomMixWav } from '../utils/exporter';

interface ExportToolbarProps {
  engine: MultiTrackAudioEngine;
  mixStates: Record<string, StemMixState>;
  track: TrackMetadata;
  disabled: boolean;
  onError: (err: unknown) => void;
}

export function ExportToolbar({
  engine,
  mixStates,
  track,
  disabled,
  onError,
}: ExportToolbarProps) {
  const [busy, setBusy] = useState<'mix' | 'zip' | null>(null);
  const [doneLabel, setDoneLabel] = useState<string | null>(null);

  const showDone = (label: string) => {
    setDoneLabel(label);
    window.setTimeout(() => setDoneLabel(null), 3000);
  };

  const handleCustomMix = async () => {
    setBusy('mix');
    try {
      const name = await exportCustomMixWav(engine, mixStates, track.title);
      showDone(`書き出し完了: ${name}`);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(null);
    }
  };

  const handleZip = () => {
    setBusy('zip');
    try {
      const name = exportAllStemsZip(engine, track);
      showDone(`ZIP 作成完了: ${name}`);
    } catch (err) {
      onError(err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {doneLabel && (
        <span
          data-testid="export-status-badge"
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300"
        >
          <Check className="h-3.5 w-3.5" />
          {doneLabel}
        </span>
      )}

      <button
        type="button"
        disabled={disabled || busy !== null}
        onClick={() => void handleCustomMix()}
        data-testid="export-custom-mix-btn"
        className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-40"
      >
        {busy === 'mix' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Disc className="h-3.5 w-3.5" />
        )}
        カスタムミックス WAV
      </button>

      <button
        type="button"
        disabled={disabled || busy !== null}
        onClick={handleZip}
        data-testid="export-zip-btn"
        className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-40"
      >
        {busy === 'zip' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Archive className="h-3.5 w-3.5" />
        )}
        全ステム ZIP
      </button>
    </div>
  );
}
