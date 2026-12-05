import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, SlidersHorizontal } from 'lucide-react';
import { MultiTrackAudioEngine, type EngineSnapshot } from '../services/audioEngine';
import type { StorageService } from '../services/storage';
import type { LoopRange, StemMixState, TrackMetadata } from '../types';
import { computeMasterPeaks, computeWaveformPeaks } from '../utils/waveform';
import { StemMixerRow } from './StemMixerRow';
import { TransportControls } from './TransportControls';
import { WaveformCanvas } from './WaveformCanvas';

interface StudioPlayerProps {
  track: TrackMetadata;
  storage: StorageService;
  onTrackUpdated: (updated: TrackMetadata) => void;
  onError: (err: unknown) => void;
  renderHeaderActions?: (ctx: {
    engine: MultiTrackAudioEngine;
    mixStates: Record<string, StemMixState>;
    ready: boolean;
  }) => React.ReactNode;
  renderSectionBar?: (ctx: {
    duration: number;
    currentTime: number;
    onSeek: (sec: number) => void;
    onSetLoop: (start: number, end: number) => void;
  }) => React.ReactNode;
  onDownloadStemWav?: (engine: MultiTrackAudioEngine, stemName: string) => void;
  onDownloadStemFlac?: (engine: MultiTrackAudioEngine, stemName: string, fileName: string) => void;
}

export function StudioPlayer({
  track,
  storage,
  onError,
  renderHeaderActions,
  renderSectionBar,
  onDownloadStemWav,
  onDownloadStemFlac,
}: StudioPlayerProps) {
  const engineRef = useRef<MultiTrackAudioEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new MultiTrackAudioEngine();
  }
  const engine = engineRef.current;

  const [snapshot, setSnapshot] = useState<EngineSnapshot>(() => engine.getSnapshot());
  const [mixStates, setMixStates] = useState<Record<string, StemMixState>>({});
  const [stemPeaks, setStemPeaks] = useState<Record<string, Float32Array>>({});
  const [masterPeaks, setMasterPeaks] = useState<Float32Array>(() => new Float32Array(0));
  const [loopRange, setLoopRange] = useState<LoopRange>({
    start: null,
    end: null,
    enabled: false,
  });

  const [loading, setLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState({ loadedCount: 0, totalCount: 0 });

  useEffect(() => {
    const unsub = engine.subscribe(setSnapshot);
    return () => {
      unsub();
      engine.dispose();
    };
  }, [engine]);

  // Keyboard shortcut: Space to toggle play/pause (when not typing in an input)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (loading) return;
      e.preventDefault();
      if (engine.getSnapshot().isPlaying) {
        engine.pause();
      } else {
        void engine.play();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [engine, loading]);

  // Load all stems when track changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadProgress({ loadedCount: 0, totalCount: track.stems.length });
    setLoopRange({ start: null, end: null, enabled: false });
    engine.setLoopRange({ start: null, end: null, enabled: false });

    const initialMix: Record<string, StemMixState> = {};
    for (const stem of track.stems) {
      initialMix[stem.name] = { volume: 1.0, muted: false, solo: false };
    }
    setMixStates(initialMix);

    (async () => {
      try {
        let completed = 0;
        const fetched = await Promise.all(
          track.stems.map(async (stem) => {
            const bytes = await storage.fetchStemAudio(track.id, stem.fileName);
            completed += 1;
            if (!cancelled) {
              setLoadProgress({ loadedCount: completed, totalCount: track.stems.length });
            }
            return { name: stem.name, bytes };
          }),
        );
        if (cancelled) return;

        const buffers = await engine.decodeAndLoadStems(fetched);
        if (cancelled) return;

        engine.setMixStates(initialMix);
        const peaksMap: Record<string, Float32Array> = {};
        const peaksList: Float32Array[] = [];
        for (const [name, buf] of buffers.entries()) {
          const p = computeWaveformPeaks(buf, 220);
          peaksMap[name] = p;
          peaksList.push(p);
        }
        setStemPeaks(peaksMap);
        setMasterPeaks(computeMasterPeaks(peaksList, 360));
      } catch (err) {
        if (!cancelled) onError(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      engine.stop();
    };
  }, [track.id, storage, engine, onError]);

  const anySolo = useMemo(
    () => Object.values(mixStates).some((s) => s.solo),
    [mixStates],
  );

  const updateMixState = (stemName: string, updater: (prev: StemMixState) => StemMixState) => {
    setMixStates((prev) => {
      const current = prev[stemName] ?? { volume: 1.0, muted: false, solo: false };
      const next = { ...prev, [stemName]: updater(current) };
      engine.setMixStates(next);
      return next;
    });
  };

  const updateLoop = (next: LoopRange) => {
    setLoopRange(next);
    engine.setLoopRange(next);
  };

  const handleSetLoopRange = (start: number, end: number) => {
    const next: LoopRange = { start, end, enabled: true };
    updateLoop(next);
    engine.seek(start);
  };

  const duration = snapshot.duration || track.duration;

  return (
    <div className="mx-auto max-w-6xl space-y-4 pb-10">
      {/* Track Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/90 px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1
              data-testid="studio-track-title"
              className="truncate text-lg font-bold text-white sm:text-xl"
            >
              {track.title}
            </h1>
            <span className="rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-medium text-indigo-300">
              {track.preset === 'detailed' ? '詳細プリセット' : '標準 6-stem'}
            </span>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            {track.artist} • <span className="font-mono text-zinc-200">{Math.round(track.bpm)} BPM</span> •{' '}
            {track.stems.length} ステム
          </p>
        </div>

        {renderHeaderActions && (
          <div className="flex flex-wrap items-center gap-2">
            {renderHeaderActions({ engine, mixStates, ready: !loading })}
          </div>
        )}
      </div>

      {/* Loading progress banner */}
      {loading && (
        <div
          data-testid="stem-loading-banner"
          className="flex items-center gap-3 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-xs text-indigo-200"
        >
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
          <div className="flex-1">
            <div className="flex justify-between">
              <span>マルチトラック音声を読み込み・デコード中...</span>
              <span className="font-mono">
                {loadProgress.loadedCount} / {loadProgress.totalCount}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full bg-indigo-500 transition-all"
                style={{
                  width: `${
                    loadProgress.totalCount > 0
                      ? (loadProgress.loadedCount / loadProgress.totalCount) * 100
                      : 10
                  }%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Section Bar + Master Waveform */}
      <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/90 p-4">
        {renderSectionBar?.({
          duration,
          currentTime: snapshot.currentTime,
          onSeek: (sec) => engine.seek(sec),
          onSetLoop: handleSetLoopRange,
        })}

        <div>
          <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
            <span>マスター波形（クリックでシーク）</span>
            {loopRange.enabled && loopRange.start !== null && loopRange.end !== null && (
              <span data-testid="active-loop-indicator" className="font-mono text-indigo-300">
                LOOP: {loopRange.start.toFixed(1)}s – {loopRange.end.toFixed(1)}s
              </span>
            )}
          </div>
          <WaveformCanvas
            peaks={masterPeaks}
            duration={duration}
            currentTime={snapshot.currentTime}
            color="#818cf8"
            height={68}
            loopRange={loopRange}
            onSeek={(sec) => engine.seek(sec)}
            testId="master-waveform"
          />
        </div>
      </div>

      {/* Transport & Practice Controls */}
      <TransportControls
        isPlaying={snapshot.isPlaying}
        currentTime={snapshot.currentTime}
        duration={duration}
        tempo={snapshot.tempo}
        pitchSemitones={snapshot.pitchSemitones}
        loopRange={loopRange}
        disabled={loading}
        onTogglePlay={() => {
          if (snapshot.isPlaying) {
            engine.pause();
          } else {
            void engine.play();
          }
        }}
        onResetToStart={() => engine.seek(0)}
        onSetTempo={(t) => engine.setTempo(t)}
        onSetPitch={(p) => engine.setPitchSemitones(p)}
        onSetLoopA={() => {
          const a = Math.round(engine.getCurrentTime() * 10) / 10;
          const b = loopRange.end !== null && loopRange.end > a ? loopRange.end : null;
          updateLoop({ start: a, end: b, enabled: b !== null ? loopRange.enabled : false });
        }}
        onSetLoopB={() => {
          const b = Math.round(engine.getCurrentTime() * 10) / 10;
          const a = loopRange.start ?? 0;
          if (b > a + 0.1) {
            updateLoop({ start: a, end: b, enabled: true });
          } else {
            updateLoop({
              start: Math.max(0, b - 2),
              end: Math.min(duration, Math.max(b, 2)),
              enabled: true,
            });
          }
        }}
        onToggleLoop={() => updateLoop({ ...loopRange, enabled: !loopRange.enabled })}
        onClearLoop={() => updateLoop({ start: null, end: null, enabled: false })}
      />

      {/* Multi-Track Mixer */}
      <section className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/90 p-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-400">
            <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-400" />
            マルチトラックミキサー
          </h2>
          <button
            type="button"
            onClick={() => {
              const reset: Record<string, StemMixState> = {};
              for (const s of track.stems) {
                reset[s.name] = { volume: 1.0, muted: false, solo: false };
              }
              setMixStates(reset);
              engine.setMixStates(reset);
            }}
            className="text-[11px] text-zinc-400 hover:text-zinc-200"
          >
            ミキサーリセット
          </button>
        </div>

        <div className="space-y-2">
          {track.stems.map((stem) => (
            <StemMixerRow
              key={stem.name}
              stem={stem}
              mixState={
                mixStates[stem.name] ?? { volume: 1.0, muted: false, solo: false }
              }
              anySolo={anySolo}
              peaks={stemPeaks[stem.name] ?? new Float32Array(0)}
              duration={duration}
              currentTime={snapshot.currentTime}
              loopRange={loopRange}
              onToggleMute={() =>
                updateMixState(stem.name, (prev) => ({ ...prev, muted: !prev.muted }))
              }
              onToggleSolo={() =>
                updateMixState(stem.name, (prev) => ({ ...prev, solo: !prev.solo }))
              }
              onVolumeChange={(volume) =>
                updateMixState(stem.name, (prev) => ({ ...prev, volume }))
              }
              onSeek={(sec) => engine.seek(sec)}
              onDownloadStemWav={
                onDownloadStemWav
                  ? () => onDownloadStemWav(engine, stem.name)
                  : undefined
              }
              onDownloadStemFlac={
                onDownloadStemFlac
                  ? () => onDownloadStemFlac(engine, stem.name, stem.fileName)
                  : undefined
              }
            />
          ))}
        </div>
      </section>
    </div>
  );
}
