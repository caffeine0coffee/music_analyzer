import {
  Disc3,
  ExternalLink,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { getColabNotebookUrl } from '../services/auth';
import type { AuthSession, Job } from '../types';

interface HeaderProps {
  session: AuthSession;
  jobs: Job[];
  refreshing: boolean;
  onRefresh: () => void;
  onOpenNewJob: () => void;
  onLogout: () => void;
  onToggleSidebar: () => void;
}

export function Header({
  session,
  jobs,
  refreshing,
  onRefresh,
  onOpenNewJob,
  onLogout,
  onToggleSidebar,
}: HeaderProps) {
  const activeJobsCount = jobs.filter(
    (j) => j.status === 'pending' || j.status === 'processing',
  ).length;
  const colabUrl = getColabNotebookUrl();

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-800 bg-zinc-900/95 px-3 sm:px-5">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="ライブラリを開く"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400">
            <Disc3 className="h-5 w-5" />
          </div>
          <span className="whitespace-nowrap text-sm font-bold tracking-tight text-white sm:text-base">
            Music Analyzer
          </span>
        </div>

        {session.isDemo && (
          <span
            data-testid="demo-badge"
            className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300"
          >
            <Sparkles className="h-3 w-3" />
            DEMO
          </span>
        )}

        {activeJobsCount > 0 && (
          <span
            data-testid="active-jobs-badge"
            className="hidden items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300 sm:inline-flex"
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
            処理/待機 {activeJobsCount}件
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          title="ライブラリ・ジョブ状態を更新"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onOpenNewJob}
          data-testid="open-new-job-btn"
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 sm:px-3 sm:text-sm"
        >
          <Plus className="h-4 w-4" />
          <span className="sm:hidden">追加</span>
          <span className="hidden sm:inline">新規曲追加</span>
        </button>

        <a
          href={colabUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="hidden items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800 md:inline-flex"
        >
          <span>Colab</span>
          <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
        </a>

        <div className="hidden items-center gap-2 border-l border-zinc-800 pl-2 sm:flex">
          <span className="max-w-[140px] truncate text-xs text-zinc-400">
            {session.user.email}
          </span>
        </div>

        <button
          type="button"
          onClick={onLogout}
          title="ログアウト"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-zinc-800 hover:text-rose-300"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
