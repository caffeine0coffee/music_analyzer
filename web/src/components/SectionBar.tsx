import { useEffect, useState } from 'react';
import { Check, Edit3, Plus, Repeat, Save, Trash2, X } from 'lucide-react';
import type { Section } from '../types';

interface SectionBarProps {
  sections: Section[];
  duration: number;
  currentTime: number;
  onSeek: (seconds: number) => void;
  onSetLoop: (start: number, end: number) => void;
  onSaveSections: (sections: Section[]) => Promise<void>;
}

const SECTION_COLORS: Record<string, string> = {
  intro: 'bg-sky-500/25 border-sky-500/50 text-sky-200 hover:bg-sky-500/35',
  verse: 'bg-emerald-500/25 border-emerald-500/50 text-emerald-200 hover:bg-emerald-500/35',
  chorus: 'bg-rose-500/25 border-rose-500/50 text-rose-200 hover:bg-rose-500/35',
  bridge: 'bg-amber-500/25 border-amber-500/50 text-amber-200 hover:bg-amber-500/35',
  solo: 'bg-purple-500/25 border-purple-500/50 text-purple-200 hover:bg-purple-500/35',
  outro: 'bg-slate-500/25 border-slate-500/50 text-slate-200 hover:bg-slate-500/35',
};

function getSectionColorClass(label: string): string {
  const key = label.trim().toLowerCase();
  return (
    SECTION_COLORS[key] ??
    'bg-indigo-500/25 border-indigo-500/50 text-indigo-200 hover:bg-indigo-500/35'
  );
}

export function SectionBar({
  sections,
  duration,
  currentTime,
  onSeek,
  onSetLoop,
  onSaveSections,
}: SectionBarProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Section[]>(sections);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(sections);
    setEditing(false);
  }, [sections]);

  const activeSections = editing ? draft : sections;

  const handleAddSection = () => {
    const lastEnd = draft.length > 0 ? draft[draft.length - 1].end : 0;
    const start = Math.min(duration, Math.round(lastEnd * 10) / 10);
    const end = Math.min(duration, Math.round(Math.max(start + 2, duration) * 10) / 10);
    const next: Section = {
      id: `sec_${Date.now()}`,
      label: 'bridge',
      start: start >= duration ? Math.max(0, Math.round((duration - 2) * 10) / 10) : start,
      end: Math.max(0.5, end),
    };
    setDraft((prev) => [...prev, next]);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const cleaned = [...draft]
        .map((s) => ({
          ...s,
          label: s.label.trim() || 'section',
          start: Math.max(0, Math.min(duration, Number(s.start) || 0)),
          end: Math.max(0, Math.min(duration, Number(s.end) || duration)),
        }))
        .filter((s) => s.end > s.start)
        .sort((a, b) => a.start - b.start);

      await onSaveSections(cleaned);
      setEditing(false);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            楽曲構造セクション
          </span>
          <span className="hidden text-[11px] text-zinc-500 sm:inline">
            （クリックでジャンプ・ダブルクリックで A-B ループ）
          </span>
          {savedNotice && (
            <span
              data-testid="section-saved-badge"
              className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-300"
            >
              <Check className="h-3 w-3" />
              保存しました
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (editing) {
              setDraft(sections);
              setEditing(false);
            } else {
              setDraft(sections);
              setEditing(true);
            }
          }}
          data-testid="toggle-section-edit-btn"
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
            editing
              ? 'border-zinc-700 bg-zinc-800 text-zinc-200'
              : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
          }`}
        >
          {editing ? (
            <>
              <X className="h-3.5 w-3.5" />
              編集をキャンセル
            </>
          ) : (
            <>
              <Edit3 className="h-3.5 w-3.5" />
              セクション編集
            </>
          )}
        </button>
      </div>

      {/* Visual timeline blocks */}
      <div className="flex min-h-[38px] w-full gap-1 overflow-x-auto rounded-xl bg-zinc-950/90 p-1">
        {activeSections.length === 0 ? (
          <div className="flex flex-1 items-center justify-center text-xs text-zinc-500">
            セクション情報がありません。「セクション編集」から追加できます。
          </div>
        ) : (
          activeSections.map((sec) => {
            const widthPct =
              duration > 0 ? Math.max(8, ((sec.end - sec.start) / duration) * 100) : 20;
            const isCurrent = currentTime >= sec.start && currentTime < sec.end;

            return (
              <div
                key={sec.id}
                style={{ flexBasis: `${widthPct}%` }}
                data-testid={`section-block-${sec.id}`}
                onClick={() => onSeek(sec.start)}
                onDoubleClick={() => onSetLoop(sec.start, sec.end)}
                title={`${sec.label} (${sec.start.toFixed(1)}s - ${sec.end.toFixed(1)}s)`}
                className={`group relative flex min-w-[72px] shrink-0 grow cursor-pointer items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold capitalize transition ${getSectionColorClass(
                  sec.label,
                )} ${isCurrent ? 'ring-2 ring-white/80' : ''}`}
              >
                <span className="truncate">{sec.label}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSetLoop(sec.start, sec.end);
                  }}
                  data-testid={`section-loop-${sec.id}`}
                  title={`${sec.label} を A-B ループ`}
                  className="rounded p-0.5 opacity-70 transition hover:bg-black/30 hover:opacity-100"
                >
                  <Repeat className="h-3 w-3" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Manual edit table */}
      {editing && (
        <div
          data-testid="section-editor-panel"
          className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950 p-3"
        >
          <div className="space-y-2">
            {draft.map((sec, idx) => (
              <div
                key={sec.id}
                data-testid={`section-edit-row-${idx}`}
                className="grid grid-cols-[1fr_90px_90px_auto] items-center gap-2"
              >
                <input
                  type="text"
                  value={sec.label}
                  data-testid={`section-label-input-${idx}`}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev.map((item) =>
                        item.id === sec.id ? { ...item, label: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="ラベル (intro, chorus...)"
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={duration}
                  value={sec.start}
                  data-testid={`section-start-input-${idx}`}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev.map((item) =>
                        item.id === sec.id
                          ? { ...item, start: Number(e.target.value) }
                          : item,
                      ),
                    )
                  }
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={duration}
                  value={sec.end}
                  data-testid={`section-end-input-${idx}`}
                  onChange={(e) =>
                    setDraft((prev) =>
                      prev.map((item) =>
                        item.id === sec.id
                          ? { ...item, end: Number(e.target.value) }
                          : item,
                      ),
                    )
                  }
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => prev.filter((item) => item.id !== sec.id))
                  }
                  title="セクションを削除"
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-2.5">
            <button
              type="button"
              onClick={handleAddSection}
              data-testid="add-section-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              セクションを追加
            </button>

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              data-testid="save-sections-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? '保存中...' : 'Drive へ保存'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
