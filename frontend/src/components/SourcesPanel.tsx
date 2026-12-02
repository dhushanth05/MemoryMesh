import React, { useEffect, useState } from "react";
import { ShieldCheck, Check } from "lucide-react";
import type { Source } from "../types/memory";

interface SourcesPanelProps {
  sources: Source[];
  onUpdateTrust: (sourceId: string, trust: number) => Promise<void>;
}

const SOURCE_TYPE_COLORS: Record<string, string> = {
  system_log: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  human_admin: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  document: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  user_chat: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  rumor: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

export const SourcesPanel: React.FC<SourcesPanelProps> = ({
  sources,
  onUpdateTrust,
}) => {
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [savedId, setSavedId] = useState<string | null>(null);

  useEffect(() => {
    const init: Record<string, number> = {};
    for (const s of sources) {
      init[s.id] = s.base_trust;
    }
    setDrafts(init);
  }, [sources]);

  const handleSave = async (id: string) => {
    const val = drafts[id];
    if (val === undefined) return;
    await onUpdateTrust(id, val);
    setSavedId(id);
    setTimeout(() => setSavedId((curr) => (curr === id ? null : curr)), 1500);
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 shadow-lg">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
          Sources & Trust
        </h2>
        <span className="text-[10px] text-slate-500">Editable live</span>
      </div>

      <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
        {sources.map((src) => {
          const val = drafts[src.id] ?? src.base_trust;
          const dirty = Math.abs(val - src.base_trust) > 0.001;
          return (
            <div
              key={src.id}
              className="rounded-lg border border-slate-800 bg-slate-950/70 p-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-medium text-slate-200">
                  {src.name}
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                    SOURCE_TYPE_COLORS[src.type] || "bg-slate-800 text-slate-300"
                  }`}
                >
                  {src.type}
                </span>
              </div>

              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={val}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [src.id]: parseFloat(e.target.value),
                    }))
                  }
                  className="h-1.5 flex-1 cursor-pointer accent-sky-500"
                />
                <span className="w-9 text-right font-mono text-[11px] text-slate-200">
                  {val.toFixed(2)}
                </span>
                <button
                  type="button"
                  onClick={() => handleSave(src.id)}
                  disabled={!dirty}
                  className={`rounded px-2 py-0.5 text-[10px] font-medium transition ${
                    dirty
                      ? "bg-sky-600 text-white hover:bg-sky-500"
                      : savedId === src.id
                      ? "bg-emerald-600/30 text-emerald-300"
                      : "bg-slate-800 text-slate-500"
                  }`}
                >
                  {savedId === src.id ? (
                    <Check className="h-3 w-3" />
                  ) : (
                    "Save"
                  )}
                </button>
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">
                Half-life: {src.decay_half_life_days}d
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
