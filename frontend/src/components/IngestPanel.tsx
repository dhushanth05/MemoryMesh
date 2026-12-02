import React, { useState } from "react";
import { Play, RotateCcw, Send, StepForward } from "lucide-react";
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
    <div className="paper-card p-5">
      <div className="mb-4 flex items-baseline justify-between border-b border-rule pb-2.5">
        <h2 className="font-serif text-base font-semibold text-ink">
          Archive ingest &amp; demo
        </h2>
        <span className="font-mono text-xs text-ink-muted">
          {Math.min(nextStepIndex, demoSteps.length)}/{demoSteps.length || 11}
        </span>
      </div>

      {/* Demo Actions */}
      <div data-tour="demo-controls">
        <div className="mb-3 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onLoadDemo}
            disabled={busy}
            className="flex items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-2 text-xs font-semibold text-accent-ink transition hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            Load Demo
          </button>
          <button
            type="button"
            onClick={onReset}
            disabled={busy}
            className="flex items-center justify-center gap-1.5 rounded-md border border-ink/30 bg-surface px-3 py-2 text-xs font-medium text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        <button
          type="button"
          onClick={onStepDemo}
          disabled={busy || demoSteps.length === 0}
          className="mb-3 flex w-full items-center justify-between rounded-md border border-ink/30 bg-surface px-3 py-2 text-left text-xs font-medium text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
        >
          <span className="flex items-center gap-1.5">
            <StepForward className="h-3.5 w-3.5 text-accent" />
            {upcomingStep
              ? `Step Through Demo (${nextStepIndex + 1}/${demoSteps.length})`
              : "Restart Step-Through Demo"}
          </span>
          <span className="font-mono text-[11px] text-ink-muted">step</span>
        </button>

        {upcomingStep && (
          <div className="mb-4 rounded-md border border-rule bg-surface-2 px-3 py-2 text-xs">
            <div className="font-medium text-ink">Next: {upcomingStep.label}</div>
            <div className="mt-0.5 truncate text-ink-muted">
              &ldquo;{upcomingStep.request.text}&rdquo;
            </div>
          </div>
        )}
      </div>

      {/* Manual Ingest Form */}
      <form data-tour="ingest-form" onSubmit={handleSubmit} className="space-y-3 border-t border-rule pt-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-ink-muted">
            Memory Statement
          </label>
          <textarea
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. Server A migrated to Python 3.12"
            className="w-full rounded-md border border-rule bg-surface-2 px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              Source
            </label>
            <select
              value={activeSourceId}
              onChange={(e) => setSourceId(e.target.value)}
              className="w-full rounded-md border border-rule bg-surface-2 px-2.5 py-2 text-xs text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            >
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.base_trust.toFixed(2)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              Timestamp / Phrase
            </label>
            <input
              type="text"
              value={timestamp}
              onChange={(e) => setTimestamp(e.target.value)}
              placeholder="YYYY-MM-DD"
              className="w-full rounded-md border border-rule bg-surface-2 px-2.5 py-2 font-mono text-xs text-ink placeholder:font-sans placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              Context (k=v)
            </label>
            <input
              type="text"
              value={contextStr}
              onChange={(e) => setContextStr(e.target.value)}
              placeholder="env=prod"
              className="w-full rounded-md border border-rule bg-surface-2 px-2.5 py-2 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              Depends On
            </label>
            <select
              value={dependsOnId}
              onChange={(e) => setDependsOnId(e.target.value)}
              className="w-full rounded-md border border-rule bg-surface-2 px-2.5 py-2 text-xs text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25"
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
          className="flex w-full items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-2 text-xs font-semibold text-accent-ink transition hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          Ingest Fact
        </button>
      </form>
    </div>
  );
};
