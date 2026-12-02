import React, { useState } from "react";
import { Play, RotateCcw, Send, StepForward, Sparkles } from "lucide-react";
import type { DemoStepDef, MemoryRecord, Source } from "../types/memory";

interface IngestPanelProps {
  sources: Source[];
  memories: MemoryRecord[];
  demoSteps: DemoStepDef[];
  nextStepIndex: number;
  busy: boolean;
  onIngest: (payload: {
    text: string;
    source_id: string;
    timestamp?: string;
    context?: Record<string, string>;
    depends_on?: string[];
  }) => Promise<void>;
  onLoadDemo: () => Promise<void>;
  onStepDemo: () => Promise<void>;
  onReset: () => Promise<void>;
}

function parseContextInput(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const sep = trimmed.includes("=") ? "=" : trimmed.includes(":") ? ":" : null;
    if (sep) {
      const [k, v] = trimmed.split(sep, 2);
      if (k.trim() && v.trim()) {
        out[k.trim().toLowerCase()] = v.trim().toLowerCase();
      }
    }
  }
  return out;
}

export const IngestPanel: React.FC<IngestPanelProps> = ({
  sources,
  memories,
  demoSteps,
  nextStepIndex,
  busy,
  onIngest,
  onLoadDemo,
  onStepDemo,
  onReset,
}) => {
  const [text, setText] = useState("Server A uses Python 3.12");
  const [sourceId, setSourceId] = useState("admin_rahul");
  const [timestamp, setTimestamp] = useState("");
  const [contextStr, setContextStr] = useState("env=prod");
  const [dependsOnId, setDependsOnId] = useState("");

  const activeSourceId =
    sources.some((s) => s.id === sourceId) ? sourceId : sources[0]?.id || "";

  const upcomingStep =
    nextStepIndex < demoSteps.length ? demoSteps[nextStepIndex] : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !activeSourceId) return;
    await onIngest({
      text: text.trim(),
      source_id: activeSourceId,
      timestamp: timestamp.trim() || undefined,
      context: parseContextInput(contextStr),
      depends_on: dependsOnId ? [dependsOnId] : [],
    });
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 shadow-lg">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
          Demo & Memory Ingest
        </h2>
        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
          Step {Math.min(nextStepIndex, demoSteps.length)}/{demoSteps.length || 11}
        </span>
      </div>

      {/* Demo Actions */}
      <div className="mb-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onLoadDemo}
          disabled={busy}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-2 text-xs font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          Load Demo
        </button>
        <button
          type="button"
          onClick={onReset}
          disabled={busy}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      <button
        type="button"
        onClick={onStepDemo}
        disabled={busy || demoSteps.length === 0}
        className="mb-3 flex w-full items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-left text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
      >
        <span className="flex items-center gap-1.5">
          <StepForward className="h-3.5 w-3.5" />
          {upcomingStep
            ? `Step Through Demo (${nextStepIndex + 1}/${demoSteps.length})`
            : "Restart Step-Through Demo"}
        </span>
        <Sparkles className="h-3.5 w-3.5 opacity-80" />
      </button>

      {upcomingStep && (
        <div className="mb-3 rounded-lg border border-slate-800 bg-slate-950/70 p-2 text-[11px] text-slate-400">
          <div className="font-medium text-slate-200">
            Next: {upcomingStep.label}
          </div>
          <div className="mt-0.5 truncate text-slate-400">
            "{upcomingStep.request.text}"
          </div>
        </div>
      )}

      {/* Manual Ingest Form */}
      <form onSubmit={handleSubmit} className="space-y-2.5 border-t border-slate-800 pt-3">
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-400">
            Memory Statement
          </label>
          <textarea
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. Server A migrated to Python 3.12"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Source
            </label>
            <select
              value={activeSourceId}
              onChange={(e) => setSourceId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
            >
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.base_trust.toFixed(2)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Timestamp / Phrase
            </label>
            <input
              type="text"
              value={timestamp}
              onChange={(e) => setTimestamp(e.target.value)}
              placeholder="2026-04-12 or yesterday"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Context (k=v)
            </label>
            <input
              type="text"
              value={contextStr}
              onChange={(e) => setContextStr(e.target.value)}
              placeholder="env=prod"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              Depends On (opt)
            </label>
            <select
              value={dependsOnId}
              onChange={(e) => setDependsOnId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Auto / None</option>
              {memories
                .filter((m) => m.status === "CURRENT")
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.subject}: {m.value}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-sky-500 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Ingest Fact
        </button>
      </form>
    </div>
  );
};
