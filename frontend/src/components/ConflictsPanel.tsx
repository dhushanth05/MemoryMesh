import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Scale,
} from "lucide-react";
import type { ConflictEvent, MemoryRecord } from "../types/memory";

interface ConflictsPanelProps {
  conflicts: ConflictEvent[];
  memories: MemoryRecord[];
  conflictsExpanded: boolean;
  revalExpanded: boolean;
  onToggleConflicts: () => void;
  onToggleReval: () => void;
  onResolve: (conflictId: string, winningMemoryId: string) => Promise<void>;
  onSelectMemory: (id: string) => void;
}

export const ConflictsPanel: React.FC<ConflictsPanelProps> = ({
  conflicts,
  memories,
  conflictsExpanded,
  revalExpanded,
  onToggleConflicts,
  onToggleReval,
  onResolve,
  onSelectMemory,
}) => {
  const memMap = new Map(memories.map((m) => [m.id, m]));
  const unresolved = conflicts.filter((c) => !c.resolved);
  const needsReval = memories.filter(
    (m) =>
      m.needs_revalidation &&
      m.status !== "REJECTED" &&
      m.status !== "HISTORICAL"
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
      {/* Accordion 1: Conflicts & Review */}
      <div
        data-tour="conflicts-panel"
        className={`paper-card flex flex-col overflow-hidden ${
          conflictsExpanded ? "min-h-0 flex-[1.3]" : "shrink-0"
        }`}
      >
        <button
          type="button"
          onClick={onToggleConflicts}
          aria-expanded={conflictsExpanded}
          className="flex w-full shrink-0 items-center justify-between px-4 py-2.5 text-left transition hover:bg-surface-2/50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent/40"
        >
          <span className="flex items-center gap-2 font-serif text-sm font-semibold text-ink">
            {conflictsExpanded ? (
              <ChevronDown className="h-4 w-4 text-ink-muted" />
            ) : (
              <ChevronRight className="h-4 w-4 text-ink-muted" />
            )}
            <Scale className="h-4 w-4 text-status-disputed" />
            Conflicts &amp; review
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
              unresolved.length > 0
                ? "bg-status-disputed text-white"
                : "border border-rule bg-surface-2 text-ink-muted"
            }`}
          >
            {unresolved.length} disputed
          </span>
        </button>

        {conflictsExpanded && (
          <div className="min-h-0 flex-1 overflow-y-auto border-t border-rule px-4 py-3">
            {unresolved.length === 0 ? (
              <div className="flex items-center gap-2 rounded-md border border-rule bg-surface-2/60 p-2.5 text-xs text-ink-muted">
                <CheckCircle2 className="h-4 w-4 text-status-current" />
                No unresolved disputed conflicts pending review.
              </div>
            ) : (
              <div className="space-y-2.5">
                {unresolved.map((c) => {
                  const mOld = c.existing_memory_id
                    ? memMap.get(c.existing_memory_id)
                    : undefined;
                  const mNew = c.new_memory_id
                    ? memMap.get(c.new_memory_id)
                    : undefined;
                  const scores = (c.scores || {}) as Record<string, unknown>;
                  const oldEff =
                    typeof scores.existing_effective_confidence === "number"
                      ? scores.existing_effective_confidence
                      : mOld
                      ? mOld.effective_confidence ?? mOld.confidence
                      : 0;
                  const newEff =
                    typeof scores.new_effective_confidence === "number"
                      ? scores.new_effective_confidence
                      : mNew
                      ? mNew.effective_confidence ?? mNew.confidence
                      : 0;
                  return (
                    <div
                      key={c.id}
                      className="rounded-lg border border-status-disputed/50 bg-[#FFF7ED] p-3 text-xs"
                    >
                      <div className="font-medium text-ink">{c.reason}</div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {mOld && (
                          <div className="rounded-md border border-rule bg-surface p-2">
                            <div className="font-mono text-[10px] text-ink-muted">
                              Existing ({mOld.source_id})
                            </div>
                            <div className="mt-0.5 font-semibold text-ink">
                              {mOld.subject}: {mOld.value}
                            </div>
                            <div className="font-mono text-[11px] text-ink-muted">
                              eff={oldEff.toFixed(2)}
                            </div>
                            <button
                              type="button"
                              onClick={() => onResolve(c.id, mOld.id)}
                              className="mt-2 w-full rounded-md border border-ink/30 bg-surface px-2 py-1 text-[11px] font-semibold text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/40"
                            >
                              Accept &ldquo;{mOld.value}&rdquo;
                            </button>
                          </div>
                        )}
                        {mNew && (
                          <div className="rounded-md border border-rule bg-surface p-2">
                            <div className="font-mono text-[10px] text-ink-muted">
                              Incoming ({mNew.source_id})
                            </div>
                            <div className="mt-0.5 font-semibold text-ink">
                              {mNew.subject}: {mNew.value}
                            </div>
                            <div className="font-mono text-[11px] text-ink-muted">
                              eff={newEff.toFixed(2)}
                            </div>
                            <button
                              type="button"
                              onClick={() => onResolve(c.id, mNew.id)}
                              className="mt-2 w-full rounded-md bg-accent px-2 py-1 text-[11px] font-semibold text-accent-ink transition hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-accent/40"
                            >
                              Accept &ldquo;{mNew.value}&rdquo;
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Accordion 2: Needs Re-validation */}
      <div
        className={`paper-card flex flex-col overflow-hidden ${
          revalExpanded ? "min-h-0 flex-1" : "shrink-0"
        }`}
      >
        <button
          type="button"
          onClick={onToggleReval}
          aria-expanded={revalExpanded}
          className="flex w-full shrink-0 items-center justify-between px-4 py-2.5 text-left transition hover:bg-surface-2/50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent/40"
        >
          <span className="flex items-center gap-2 font-serif text-sm font-semibold text-ink">
            {revalExpanded ? (
              <ChevronDown className="h-4 w-4 text-ink-muted" />
            ) : (
              <ChevronRight className="h-4 w-4 text-ink-muted" />
            )}
            <AlertTriangle className="h-3.5 w-3.5 text-status-revalidation" />
            Needs re-validation
          </span>
          <span className="rounded-full border border-status-revalidation/40 bg-[#FEFCE8] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink">
            {needsReval.length}
          </span>
        </button>

        {revalExpanded && (
          <div className="min-h-0 flex-1 overflow-y-auto border-t border-rule px-4 py-3">
            {needsReval.length === 0 ? (
              <div className="text-xs text-ink-muted">
                No dependent memories flagged.
              </div>
            ) : (
              <div className="space-y-2">
                {needsReval.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMemory(m.id)}
                    className="w-full rounded-md border border-status-revalidation/45 bg-[#FEFCE8] p-2.5 text-left transition hover:bg-[#FEF9C3] focus:outline-none focus:ring-2 focus:ring-accent/40"
                  >
                    <div className="text-xs font-semibold text-ink">
                      {m.subject} &middot; {m.attribute} = {m.value}
                    </div>
                    <div className="mt-0.5 text-[11px] text-ink-muted">
                      {m.revalidation_reason}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
