import React from "react";
import { AlertTriangle, CheckCircle2, Scale } from "lucide-react";
import type { ConflictEvent, MemoryRecord } from "../types/memory";

interface ConflictsPanelProps {
  conflicts: ConflictEvent[];
  memories: MemoryRecord[];
  onResolve: (conflictId: string, winningMemoryId: string) => Promise<void>;
  onSelectMemory: (id: string) => void;
}

export const ConflictsPanel: React.FC<ConflictsPanelProps> = ({
  conflicts,
  memories,
  onResolve,
  onSelectMemory,
}) => {
  const memMap = new Map(memories.map((m) => [m.id, m]));
  const unresolved = conflicts.filter((c) => !c.resolved);
  const needsReval = memories.filter(
    (m) => m.needs_revalidation && m.status !== "REJECTED" && m.status !== "HISTORICAL"
  );

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 shadow-lg space-y-3">
      {/* Disputed Items */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
            <Scale className="h-3.5 w-3.5 text-orange-400" />
            Conflicts & Review
          </h2>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              unresolved.length > 0
                ? "bg-orange-500/20 text-orange-300"
                : "bg-slate-800 text-slate-400"
            }`}
          >
            {unresolved.length} disputed
          </span>
        </div>

        {unresolved.length === 0 ? (
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-[11px] text-slate-400">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            No unresolved DISPUTED conflicts pending review.
          </div>
        ) : (
          <div className="space-y-2">
            {unresolved.map((c) => {
              const mOld = c.existing_memory_id
                ? memMap.get(c.existing_memory_id)
                : undefined;
              const mNew = c.new_memory_id ? memMap.get(c.new_memory_id) : undefined;
              return (
                <div
                  key={c.id}
                  className="rounded-lg border border-orange-500/40 bg-orange-950/20 p-2.5 text-xs"
                >
                  <div className="text-[11px] font-medium text-orange-200">
                    {c.reason}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {mOld && (
                      <div className="rounded border border-slate-700 bg-slate-950/80 p-2">
                        <div className="text-[10px] text-slate-400">
                          Existing ({mOld.source_id})
                        </div>
                        <div className="mt-0.5 font-semibold text-slate-100">
                          {mOld.subject}: {mOld.value}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          eff={(mOld.effective_confidence ?? mOld.confidence).toFixed(2)}
                        </div>
                        <button
                          type="button"
                          onClick={() => onResolve(c.id, mOld.id)}
                          className="mt-1.5 w-full rounded bg-orange-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-orange-500"
                        >
                          Accept "{mOld.value}"
                        </button>
                      </div>
                    )}
                    {mNew && (
                      <div className="rounded border border-slate-700 bg-slate-950/80 p-2">
                        <div className="text-[10px] text-slate-400">
                          Incoming ({mNew.source_id})
                        </div>
                        <div className="mt-0.5 font-semibold text-slate-100">
                          {mNew.subject}: {mNew.value}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          eff={(mNew.effective_confidence ?? mNew.confidence).toFixed(2)}
                        </div>
                        <button
                          type="button"
                          onClick={() => onResolve(c.id, mNew.id)}
                          className="mt-1.5 w-full rounded bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-500"
                        >
                          Accept "{mNew.value}"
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

      {/* Needs Revalidation Section */}
      <div className="border-t border-slate-800 pt-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-yellow-300">
            <AlertTriangle className="h-3.5 w-3.5 text-yellow-400" />
            Needs Re-validation
          </h3>
          <span className="rounded-full bg-yellow-500/20 px-2 py-0.5 text-[10px] font-semibold text-yellow-300">
            {needsReval.length}
          </span>
        </div>
        {needsReval.length === 0 ? (
          <div className="text-[11px] text-slate-500">
            No dependent memories flagged.
          </div>
        ) : (
          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            {needsReval.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMemory(m.id)}
                className="w-full rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-2 text-left transition hover:bg-yellow-500/20"
              >
                <div className="text-[11px] font-semibold text-yellow-200">
                  {m.subject} · {m.attribute} = {m.value}
                </div>
                <div className="mt-0.5 text-[10px] text-yellow-300/80">
                  {m.revalidation_reason}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
