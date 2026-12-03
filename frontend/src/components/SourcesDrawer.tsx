import React, { useEffect, useState } from "react";
import { Check, ShieldCheck, X } from "lucide-react";
import type { Source } from "../types/memory";

interface SourcesDrawerProps {
  open: boolean;
  sources: Source[];
  tourOpen: boolean;
  onClose: () => void;
  onUpdateTrust: (sourceId: string, trust: number) => Promise<void>;
}

const SOURCE_TYPE_LABELS: Record<string, string> = {
  system_log: "System Log",
  human_admin: "Human Admin",
  document: "Document",
  user_chat: "User Chat",
  rumor: "Rumor",
};

export const SourcesDrawer: React.FC<SourcesDrawerProps> = ({
  open,
  sources,
  tourOpen,
  onClose,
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

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !tourOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, tourOpen, onClose]);

  if (!open) return null;

  const handleSave = async (id: string) => {
    const val = drafts[id];
    if (val === undefined) return;
    await onUpdateTrust(id, val);
    setSavedId(id);
    setTimeout(() => setSavedId((curr) => (curr === id ? null : curr)), 1500);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-[#1F2430]/20"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-label="Sources and trust"
        className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[380px] flex-col border-l border-rule bg-surface text-ink shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-rule bg-paper px-5 py-3.5">
          <div>
            <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-ink">
              <ShieldCheck className="h-4 w-4 text-accent" />
              Sources &amp; trust
            </h2>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              Edit live base trust scores to alter future conflict decisions
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sources drawer"
            className="rounded-md p-1.5 text-ink-muted transition hover:bg-surface-2 hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5 pb-20">
          {sources.map((src) => {
            const val = drafts[src.id] ?? src.base_trust;
            const dirty = Math.abs(val - src.base_trust) > 0.001;
            return (
              <div
                key={src.id}
                className="rounded-lg border border-rule bg-surface-2/60 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-ink">
                    {src.name}
                  </span>
                  <span className="shrink-0 rounded border border-rule bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                    {SOURCE_TYPE_LABELS[src.type] || src.type}
                  </span>
                </div>

                <div className="mt-2 flex items-center gap-2.5">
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
                    className="h-1.5 flex-1 cursor-pointer accent-[#C2410C]"
                  />
                  <span className="w-10 text-right font-mono text-xs font-medium text-ink">
                    {val.toFixed(2)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSave(src.id)}
                    disabled={!dirty}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition focus:outline-none focus:ring-2 focus:ring-accent/40 ${
                      dirty
                        ? "bg-accent text-accent-ink hover:bg-[#9A3412]"
                        : savedId === src.id
                        ? "bg-status-current text-white"
                        : "border border-rule bg-surface text-ink-muted"
                    }`}
                  >
                    {savedId === src.id ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      "Save"
                    )}
                  </button>
                </div>
                <div className="mt-1 font-mono text-[11px] text-ink-muted">
                  half-life: {src.decay_half_life_days}d
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    </>
  );
};
