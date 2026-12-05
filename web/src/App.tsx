import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Disc3 } from 'lucide-react';
import {
  AuthError,
  createDemoSession,
  loadStoredSession,
  shouldAutoEnterDemo,
  signInWithGoogle,
  signOut,
} from './services/auth';
import { DemoStorageService } from './services/demoDrive';
import { DriveStorageService } from './services/drive';
import { AuthExpiredError, type CreateJobInput, type StorageService } from './services/storage';
import type { AuthSession, Job, TrackMetadata } from './types';
import { ExportToolbar } from './components/ExportToolbar';
import { Header } from './components/Header';
import { LoginScreen } from './components/LoginScreen';
import { NewJobModal } from './components/NewJobModal';
import { SectionBar } from './components/SectionBar';
import { Sidebar } from './components/Sidebar';
import { StudioPlayer } from './components/StudioPlayer';
import { exportStemAsWav, exportStemRawFlac } from './utils/exporter';

export default function App() {
  const [session, setSession] = useState<AuthSession | null>(() => {
    const existing = loadStoredSession();
    if (existing) return existing;
    if (shouldAutoEnterDemo()) return createDemoSession();
    return null;
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authExpiredBanner, setAuthExpiredBanner] = useState(false);

  const [tracks, setTracks] = useState<TrackMetadata[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [newJobOpen, setNewJobOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const sessionRef = useRef(session);
  sessionRef.current = session;

  const storage: StorageService | null = useMemo(() => {
    if (!session) return null;
    if (session.isDemo) {
      return new DemoStorageService();
    }
    return new DriveStorageService(() => sessionRef.current?.accessToken ?? '');
  }, [session?.isDemo, session?.user.email]);

  const handleStorageError = useCallback((err: unknown) => {
    if (err instanceof AuthExpiredError) {
      setAuthExpiredBanner(true);
      return;
    }
    setGlobalError(err instanceof Error ? err.message : '通信エラーが発生しました。');
  }, []);

  const refreshData = useCallback(async () => {
    if (!storage) return;
    setRefreshing(true);
    setGlobalError(null);
    try {
      await storage.initWorkspace();
      const [trackList, jobList] = await Promise.all([
        storage.listTracks(),
        storage.listJobs(),
      ]);
      setTracks(trackList);
      setJobs(jobList);
      setSelectedTrackId((prev) => {
        if (prev && trackList.some((t) => t.id === prev)) return prev;
        return trackList[0]?.id ?? null;
      });
    } catch (err) {
      handleStorageError(err);
    } finally {
      setRefreshing(false);
    }
  }, [storage, handleStorageError]);

  useEffect(() => {
    if (!storage) return;
    void refreshData();
  }, [storage, refreshData]);

  // Auto-poll when there are active jobs
  useEffect(() => {
    if (!storage || storage.isDemo) return;
    const hasActive = jobs.some((j) => j.status === 'pending' || j.status === 'processing');
    if (!hasActive) return;
    const timer = window.setInterval(() => {
      void refreshData();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [storage, jobs, refreshData]);

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const next = await signInWithGoogle();
      setSession(next);
      setAuthExpiredBanner(false);
    } catch (err) {
      setAuthError(err instanceof AuthError ? err.message : 'ログインに失敗しました。');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleDemoLogin = () => {
    setAuthError(null);
    setSession(createDemoSession());
    setAuthExpiredBanner(false);
  };

  const handleLogout = () => {
    signOut(session);
    setSession(null);
    setTracks([]);
    setJobs([]);
    setSelectedTrackId(null);
    setAuthExpiredBanner(false);
  };

  const handleCreateJob = async (input: CreateJobInput) => {
    if (!storage) return;
    const created = await storage.createJob(input);
    setJobs((prev) => [created, ...prev]);
  };

  const handleRetryJob = async (job: Job) => {
    if (!storage) return;
    try {
      const updated = await storage.retryJob(job);
      setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
    } catch (err) {
      handleStorageError(err);
    }
  };

  const handleDeleteJob = async (job: Job) => {
    if (!storage) return;
    try {
      await storage.deleteJob(job.id);
      setJobs((prev) => prev.filter((j) => j.id !== job.id));
    } catch (err) {
      handleStorageError(err);
    }
  };

  const handleDeleteTrack = async (track: TrackMetadata) => {
    if (!storage) return;
    if (!window.confirm(`「${track.title}」をライブラリから削除しますか？`)) return;
    try {
      await storage.deleteTrack(track.id);
      setTracks((prev) => {
        const remaining = prev.filter((t) => t.id !== track.id);
        setSelectedTrackId((cur) => (cur === track.id ? remaining[0]?.id ?? null : cur));
        return remaining;
      });
    } catch (err) {
      handleStorageError(err);
    }
  };

  const selectedTrack = tracks.find((t) => t.id === selectedTrackId) ?? null;

  if (!session) {
    return (
      <LoginScreen
        onGoogleLogin={handleGoogleLogin}
        onDemoLogin={handleDemoLogin}
        loading={authLoading}
        error={authError}
      />
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <Header
        session={session}
        jobs={jobs}
        refreshing={refreshing}
        onRefresh={() => void refreshData()}
        onOpenNewJob={() => setNewJobOpen(true)}
        onLogout={handleLogout}
        onToggleSidebar={() => setMobileSidebarOpen((v) => !v)}
      />

      {authExpiredBanner && (
        <div className="flex items-center justify-between border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <span>Google の認証トークンが期限切れになりました。再認証してください。</span>
          </div>
          <button
            type="button"
            onClick={() => void handleGoogleLogin()}
            className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
          >
            再ログイン
          </button>
        </div>
      )}

      {globalError && (
        <div className="flex items-center justify-between border-b border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs text-rose-200">
          <span>{globalError}</span>
          <button
            type="button"
            onClick={() => setGlobalError(null)}
            className="text-rose-300 underline"
          >
            閉じる
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          tracks={tracks}
          jobs={jobs}
          selectedTrackId={selectedTrackId}
          onSelectTrack={(t) => setSelectedTrackId(t.id)}
          onDeleteTrack={(t) => void handleDeleteTrack(t)}
          onRetryJob={(j) => void handleRetryJob(j)}
          onDeleteJob={(j) => void handleDeleteJob(j)}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          {selectedTrack && storage ? (
            <StudioPlayer
              track={selectedTrack}
              storage={storage}
              onTrackUpdated={(updated) =>
                setTracks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)))
              }
              onError={handleStorageError}
              renderHeaderActions={({ engine, mixStates, ready }) => (
                <ExportToolbar
                  engine={engine}
                  mixStates={mixStates}
                  track={selectedTrack}
                  disabled={!ready}
                  onError={handleStorageError}
                />
              )}
              renderSectionBar={({ duration, currentTime, onSeek, onSetLoop }) => (
                <SectionBar
                  sections={selectedTrack.sections}
                  duration={duration}
                  currentTime={currentTime}
                  onSeek={onSeek}
                  onSetLoop={onSetLoop}
                  onSaveSections={async (sections) => {
                    try {
                      const updated = await storage.saveTrackMetadata({
                        ...selectedTrack,
                        sections,
                      });
                      setTracks((prev) =>
                        prev.map((t) => (t.id === updated.id ? updated : t)),
                      );
                    } catch (err) {
                      handleStorageError(err);
                      throw err;
                    }
                  }}
                />
              )}
              onDownloadStemWav={(engine, stemName) => {
                try {
                  exportStemAsWav(engine, selectedTrack.title, stemName);
                } catch (err) {
                  handleStorageError(err);
                }
              }}
              onDownloadStemFlac={(engine, stemName, fileName) => {
                try {
                  exportStemRawFlac(engine, selectedTrack.title, stemName, fileName);
                } catch (err) {
                  handleStorageError(err);
                }
              }}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-center text-zinc-500">
              <Disc3 className="h-12 w-12 text-zinc-700" />
              <p className="mt-3 text-sm font-medium text-zinc-400">
                左のライブラリから楽曲を選択するか、「新規曲追加」からジョブを登録してください。
              </p>
            </div>
          )}
        </main>
      </div>

      <NewJobModal
        open={newJobOpen}
        onClose={() => setNewJobOpen(false)}
        onSubmit={handleCreateJob}
      />
    </div>
  );
}
