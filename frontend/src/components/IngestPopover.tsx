import React, { useEffect, useRef, useState } from "react";
import { Send, X } from "lucide-react";
import type { MemoryRecord, Source } from "../types/memory";

interface IngestPopoverProps {
  open: boolean;
  sources: Source[];
  memories: MemoryRecord[];
  busy: boolean;
  tourOpen: boolean;
  onClose: () => void;
  onIngest: (payload: {
    text: string;
    source_id: string;
    timestamp?: string;
    context?: Record<string, string>;
    depends_on?: string[];
  }) => Promise<void>;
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

export const IngestPopover: React.FC<IngestPopoverProps> = ({
  open,
  sources,
  memories,
  busy,
  tourOpen,
  onClose,
  onIngest,
}) => {
  const [text, setText] = useState("Server A uses Python 3.12");
  const [sourceId, setSourceId] = useState("admin_rahul");
  const [timestamp, setTimestamp] = useState("");
  const [contextStr, setContextStr] = useState("env=prod");
  const [dependsOnId, setDependsOnId] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeSourceId =
    sources.some((s) => s.id === sourceId) ? sourceId : sources[0]?.id || "";

  useEffect(() => {
    if (!open) return;
    window.setTimeout(() => textareaRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !tourOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, tourOpen, onClose]);

  if (!open) return null;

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
    onClose();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-[#1F2430]/20"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-label="Add a fact"
        className="fixed left-1/2 top-[72px] z-40 w-[min(430px,calc(100vw-24px))] -translate-x-1/2 rounded-[10px] border border-rule bg-surface p-5 text-ink shadow-xl"
      >
        <div className="mb-3.5 flex items-baseline justify-between border-b border-rule pb-2">
          <h2 className="font-serif text-base font-semibold text-ink">
            Add a fact
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add fact"
            className="rounded-md p-1 text-ink-muted transition hover:bg-surface-2 hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink-muted">
              Memory Statement
            </label>
            <textarea
              ref={textareaRef}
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

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-ink/30 bg-surface px-3 py-2 text-xs font-medium text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !text.trim()}
              className="flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-ink transition hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Ingest Fact
            </button>
          </div>
        </form>
      </div>
    </>
  );
};
