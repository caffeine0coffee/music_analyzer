import { Disc3, LogIn, PlayCircle, ShieldCheck } from 'lucide-react';
import { isDemoModeAvailable } from '../services/auth';

interface LoginScreenProps {
  onGoogleLogin: () => void;
  onDemoLogin: () => void;
  loading: boolean;
  error: string | null;
}

export function LoginScreen({ onGoogleLogin, onDemoLogin, loading, error }: LoginScreenProps) {
  const demoAvailable = isDemoModeAvailable();

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 px-4 text-zinc-100">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/90 p-8 shadow-2xl shadow-black/60">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500/15 ring-1 ring-indigo-500/40">
            <Disc3 className="h-9 w-9 text-indigo-400" />
          </div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-white">Music Analyzer</h1>
          <p className="mt-2 text-sm text-zinc-400">
            マルチトラック音源分離・楽曲構造解析＆耳コピスタジオ
          </p>
        </div>

        <div className="mt-8 space-y-3">
          <button
            type="button"
            onClick={onGoogleLogin}
            disabled={loading}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <LogIn className="h-4 w-4" />
            {loading ? '認証中...' : 'Google でログイン'}
          </button>

          {demoAvailable && (
            <button
              type="button"
              onClick={onDemoLogin}
              disabled={loading}
              data-testid="demo-login-btn"
              className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-zinc-700 bg-zinc-800/80 px-4 py-3 text-sm font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800"
            >
              <PlayCircle className="h-4 w-4 text-emerald-400" />
              デモモードで開く（モック Drive / 合成マルチトラック）
            </button>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs leading-relaxed text-rose-200"
          >
            {error}
          </div>
        )}

        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-zinc-500">
          <ShieldCheck className="h-4 w-4 text-zinc-500" />
          <span>オーナーアカウント専用（Google OAuth + Drive 連携）</span>
        </div>
      </div>
    </div>
  );
}
