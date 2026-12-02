import React from "react";
import { GitCommitHorizontal, Shield, X } from "lucide-react";
import type { ProvenanceDetail } from "../types/memory";
import { STATUS_COLORS } from "./MemoryGraph";

interface ProvenanceDrawerProps {
  detail: ProvenanceDetail | null;
  onClose: () => void;
  onSelectMemory: (id: string) => void;
}

export const ProvenanceDrawer: React.FC<ProvenanceDrawerProps> = ({
  detail,
  onClose,
  onSelectMemory,
}) => {
  if (!detail) return null;
  const { memory, provenance, supersession_chain, conflicts } = detail;
  const displayStatus =
    memory.needs_revalidation && memory.status === "CURRENT"
      ? "NEEDS_REVALIDATION"
      : memory.status;
  const statusHex = STATUS_COLORS[displayStatus] || "#94a3b8";

  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-800 bg-slate-950 shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-slate-400">{memory.id}</span>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-bold text-slate-950"
              style={{ backgroundColor: statusHex }}
            >
              {displayStatus}
            </span>
          </div>
          <h3 className="mt-1 text-sm font-semibold text-slate-100">
            {memory.subject} · {memory.attribute} = {memory.value}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {memory.needs_revalidation && (
          <div className="rounded-lg border border-yellow-500/40 bg-yellow-500/10 p-3 text-yellow-200">
            <div className="font-semibold">Needs Re-validation</div>
            <div className="mt-0.5 text-[11px]">{memory.revalidation_reason}</div>
          </div>
        )}

        <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-1.5">
          <div className="text-[11px] text-slate-400">Raw Statement</div>
          <div className="text-slate-100">"{memory.raw_text}"</div>
          <div className="grid grid-cols-2 gap-2 pt-2 text-[11px] text-slate-400">
            <div>
              Valid From:{" "}
              <span className="font-mono text-slate-200">
                {memory.valid_from.slice(0, 10)}
              </span>
            </div>
            <div>
              Valid To:{" "}
              <span className="font-mono text-slate-200">
                {memory.valid_to ? memory.valid_to.slice(0, 10) : "Current"}
              </span>
            </div>
            <div>
              Stored Conf:{" "}
              <span className="font-mono text-slate-200">
                {memory.confidence.toFixed(2)}
              </span>
            </div>
            <div>
              Effective Conf:{" "}
              <span className="font-mono text-sky-300">
                {(memory.effective_confidence ?? memory.confidence).toFixed(2)}
              </span>
            </div>
          </div>
          {Object.keys(memory.context).length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {Object.entries(memory.context).map(([k, v]) => (
                <span
                  key={k}
                  className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300"
                >
                  {k}={v}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Provenance Chain */}
        <div>
          <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            <Shield className="h-3.5 w-3.5 text-sky-400" />
            Provenance Chain ({provenance.length} assertions)
          </h4>
          <div className="space-y-2">
            {provenance.map((p) => (
              <div
                key={p.id}
                className="rounded-lg border border-slate-800 bg-slate-900/50 p-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-200">
                    {p.source_name || p.source_id}
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-sky-300">
                    {p.action}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  "{p.raw_text}"
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-slate-500">
                  <span>
                    trust={p.base_trust.toFixed(2)} · fact={p.fact_confidence.toFixed(2)}
                  </span>
                  <span>{p.timestamp.slice(0, 10)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Supersession History */}
        {supersession_chain.length > 0 && (
          <div>
            <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              <GitCommitHorizontal className="h-3.5 w-3.5 text-purple-400" />
              Supersession Chain
            </h4>
            <div className="space-y-1.5">
              {supersession_chain.map((prev) => (
                <button
                  key={prev.id}
                  type="button"
                  onClick={() => onSelectMemory(prev.id)}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-left hover:border-purple-500/40"
                >
                  <div>
                    <div className="font-medium text-slate-200">
                      {prev.value}{" "}
                      <span className="text-[10px] text-slate-500">
                        ({prev.status})
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {prev.valid_from.slice(0, 10)} -&gt;{" "}
                      {prev.valid_to ? prev.valid_to.slice(0, 10) : "open"}
                    </div>
                  </div>
                  <span className="font-mono text-[10px] text-purple-400">
                    {prev.id}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Related Conflicts */}
        {conflicts.length > 0 && (
          <div>
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Related Conflict Events ({conflicts.length})
            </h4>
            <div className="space-y-1.5">
              {conflicts.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-slate-800 bg-slate-900/50 p-2 text-[11px]"
                >
                  <div className="font-semibold text-orange-300">
                    {c.decision} {c.resolved ? "(Resolved)" : "(Pending Review)"}
                  </div>
                  <div className="mt-0.5 text-slate-400">{c.reason}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
