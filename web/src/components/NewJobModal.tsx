import { useRef, useState } from 'react';
import { FileAudio, Link2, Upload, X } from 'lucide-react';
import type { SeparationPreset } from '../types';
import type { CreateJobInput } from '../services/storage';

interface NewJobModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (input: CreateJobInput) => Promise<void>;
}

export function NewJobModal({ open, onClose, onSubmit }: NewJobModalProps) {
  const [sourceType, setSourceType] = useState<'youtube' | 'upload'>('youtube');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [preset, setPreset] = useState<SeparationPreset>('standard');
  const [submitting, setSubmitting] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (sourceType === 'youtube') {
      if (!youtubeUrl.trim() || !/^https?:\/\//i.test(youtubeUrl.trim())) {
        setError('有効な YouTube URL を入力してください。');
        return;
      }
    } else if (!file) {
      setError('音声ファイルを選択してください。');
      return;
    }

    setSubmitting(true);
    setUploadPercent(0);
    try {
      if (sourceType === 'youtube') {
        await onSubmit({
          sourceType: 'youtube',
          youtubeUrl: youtubeUrl.trim(),
          title: title.trim() || undefined,
          preset,
        });
      } else {
        await onSubmit({
          sourceType: 'upload',
          file: file!,
          title: title.trim() || undefined,
          preset,
          onUploadProgress: (pct) => setUploadPercent(pct),
        });
      }
      setYoutubeUrl('');
      setFile(null);
      setTitle('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ジョブの登録に失敗しました。');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="新規楽曲ジョブ登録"
        className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
          <h2 className="text-base font-bold text-white">新規楽曲を解析キューに追加</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-5">
          {/* Source type tabs */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-zinc-950 p-1">
            <button
              type="button"
              onClick={() => setSourceType('youtube')}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
                sourceType === 'youtube'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Link2 className="h-4 w-4" />
              YouTube URL
            </button>
            <button
              type="button"
              onClick={() => setSourceType('upload')}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
                sourceType === 'upload'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Upload className="h-4 w-4" />
              ローカル音声
            </button>
          </div>

          {sourceType === 'youtube' ? (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                YouTube URL
              </label>
              <input
                type="url"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                data-testid="youtube-url-input"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                音声ファイル (WAV / FLAC / MP3 / M4A)
              </label>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const dropped = e.dataTransfer.files[0];
                  if (dropped) setFile(dropped);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-700 bg-zinc-950/70 px-4 py-7 text-center transition hover:border-indigo-500/70"
              >
                <FileAudio className="h-8 w-8 text-indigo-400" />
                <p className="mt-2 text-xs font-medium text-zinc-200">
                  {file ? file.name : 'クリックまたはドラッグ＆ドロップでファイルを選択'}
                </p>
                {file && (
                  <p className="mt-1 text-[11px] text-zinc-500">
                    {(file.size / (1024 * 1024)).toFixed(2)} MB
                  </p>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*,.flac,.wav,.mp3,.m4a,.ogg"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    if (selected) setFile(selected);
                  }}
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              曲タイトル（任意・空欄時は自動取得）
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例: Midnight Groove"
              data-testid="job-title-input"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">
              音源分離プリセット
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPreset('standard')}
                className={`rounded-xl border p-3 text-left transition ${
                  preset === 'standard'
                    ? 'border-indigo-500 bg-indigo-500/15'
                    : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                }`}
              >
                <p className="text-xs font-semibold text-white">標準 (6-stem)</p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  Vocals, Drums, Bass, Guitar, Piano, Other
                </p>
              </button>
              <button
                type="button"
                onClick={() => setPreset('detailed')}
                className={`rounded-xl border p-3 text-left transition ${
                  preset === 'detailed'
                    ? 'border-indigo-500 bg-indigo-500/15'
                    : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                }`}
              >
                <p className="text-xs font-semibold text-white">詳細 (Brass/Strings)</p>
                <p className="mt-1 text-[11px] text-zinc-400">
                  6-stem + Brass &amp; Strings 多段分離
                </p>
              </button>
            </div>
          </div>

          {submitting && sourceType === 'upload' && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-zinc-400">
                <span>Google Drive へアップロード中...</span>
                <span>{uploadPercent}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-indigo-500 transition-all"
                  style={{ width: `${uploadPercent}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-xl px-4 py-2 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              キャンセル
            </button>
            <button
              type="submit"
              disabled={submitting}
              data-testid="submit-job-btn"
              className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting ? '登録中...' : 'キューに追加'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
