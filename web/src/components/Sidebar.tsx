import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Music2,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Job, TrackMetadata } from '../types';

interface SidebarProps {
  tracks: TrackMetadata[];
  jobs: Job[];
  selectedTrackId: string | null;
  onSelectTrack: (track: TrackMetadata) => void;
  onDeleteTrack: (track: TrackMetadata) => void;
  onRetryJob: (job: Job) => void;
  onDeleteJob: (job: Job) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

type SortKey = 'newest' | 'title' | 'bpm';

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function Sidebar({
  tracks,
  jobs,
  selectedTrackId,
  onSelectTrack,
  onDeleteTrack,
  onRetryJob,
  onDeleteJob,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('newest');
  const [tab, setTab] = useState<'tracks' | 'jobs'>('tracks');

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? tracks.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q),
        )
      : [...tracks];

    list.sort((a, b) => {
      if (sortKey === 'title') return a.title.localeCompare(b.title);
      if (sortKey === 'bpm') return b.bpm - a.bpm;
      return b.createdAt.localeCompare(a.createdAt);
    });
    return list;
  }, [tracks, query, sortKey]);

  const activeJobs = jobs.filter((j) => j.status !== 'completed');

  const content = (
    <div className="flex h-full flex-col bg-zinc-900/95">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2.5">
        <div className="flex gap-1 rounded-lg bg-zinc-950 p-1">
          <button
            type="button"
            onClick={() => setTab('tracks')}
            data-testid="sidebar-tab-tracks"
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              tab === 'tracks'
                ? 'bg-zinc-800 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            ライブラリ ({tracks.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('jobs')}
            data-testid="sidebar-tab-jobs"
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              tab === 'jobs'
                ? 'bg-zinc-800 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            ジョブ ({activeJobs.length})
          </button>
        </div>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="サイドバーを閉じる"
          className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {tab === 'tracks' ? (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="space-y-2 border-b border-zinc-800/80 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="曲名・アーティスト検索..."
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-zinc-500">
              <span>並び順</span>
              <select
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as SortKey)}
                className="rounded border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] text-zinc-300 focus:border-indigo-500 focus:outline-none"
              >
                <option value="newest">新しい順</option>
                <option value="title">曲名順</option>
                <option value="bpm">BPM 順</option>
              </select>
            </div>
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {filteredTracks.length === 0 ? (
              <div className="px-3 py-8 text-center text-xs text-zinc-500">
                楽曲がありません。「新規曲追加」からジョブを登録してください。
              </div>
            ) : (
              filteredTracks.map((track) => {
                const selected = track.id === selectedTrackId;
                return (
                  <div
                    key={track.id}
                    data-testid={`track-item-${track.id}`}
                    className={`group flex items-center justify-between rounded-xl border px-3 py-2.5 transition ${
                      selected
                        ? 'border-indigo-500/60 bg-indigo-500/15'
                        : 'border-transparent hover:border-zinc-800 hover:bg-zinc-800/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTrack(track);
                        onCloseMobile();
                      }}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                    >
                      <div
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          selected
                            ? 'bg-indigo-500 text-white'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        <Music2 className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-zinc-100">
                          {track.title}
                        </p>
                        <p className="truncate text-[11px] text-zinc-400">
                          {track.artist}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                          <span>{Math.round(track.bpm)} BPM</span>
                          <span>•</span>
                          <span>{formatDuration(track.duration)}</span>
                          <span>•</span>
                          <span className="rounded bg-zinc-800 px-1.5 py-0.2 text-zinc-300">
                            {track.stems.length} stems
                          </span>
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteTrack(track)}
                      title="この曲を削除"
                      className="ml-1 rounded-md p-1.5 text-zinc-500 opacity-0 transition hover:bg-rose-500/15 hover:text-rose-400 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {jobs.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              登録されたジョブはありません。
            </div>
          ) : (
            jobs.map((job) => (
              <div
                key={job.id}
                data-testid={`job-item-${job.id}`}
                className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-zinc-100">
                      {job.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      {job.preset === 'detailed' ? '詳細プリセット' : '標準 6-stem'} ・{' '}
                      {job.sourceType === 'youtube' ? 'YouTube' : 'アップロード'}
                    </p>
                  </div>
                  <JobStatusIcon status={job.status} />
                </div>

                <div className="mt-2">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="truncate">{job.progressMessage}</span>
                    <span>{job.progress}%</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className={`h-full transition-all ${
                        job.status === 'failed'
                          ? 'bg-rose-500'
                          : job.status === 'completed'
                            ? 'bg-emerald-500'
                            : 'bg-indigo-500'
                      }`}
                      style={{ width: `${Math.max(4, job.progress)}%` }}
                    />
                  </div>
                </div>

                {job.error && (
                  <p className="mt-2 rounded-lg bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-300">
                    {job.error}
                  </p>
                )}

                <div className="mt-2.5 flex items-center justify-end gap-1.5">
                  {job.status === 'failed' && (
                    <button
                      type="button"
                      onClick={() => onRetryJob(job)}
                      data-testid={`retry-job-${job.id}`}
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                    >
                      <RotateCcw className="h-3 w-3" />
                      再試行
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteJob(job)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    削除
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-72 shrink-0 border-r border-zinc-800 lg:block xl:w-80">
        {content}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside
            data-testid="mobile-sidebar-drawer"
            className="relative z-50 h-full w-80 max-w-[85vw] border-r border-zinc-800 shadow-2xl"
          >
            {content}
          </aside>
        </div>
      )}
    </>
  );
}

function JobStatusIcon({ status }: { status: Job['status'] }) {
  switch (status) {
    case 'completed':
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />;
    case 'failed':
      return <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />;
    case 'processing':
      return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-400" />;
    default:
      return <Clock className="h-4 w-4 shrink-0 text-amber-400" />;
  }
}
