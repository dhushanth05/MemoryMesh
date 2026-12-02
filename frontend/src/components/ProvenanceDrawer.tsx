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
  const statusHex = STATUS_COLORS[displayStatus] || "#8A8F98";
  const badgeFg =
    displayStatus === "CURRENT" || displayStatus === "REJECTED"
      ? "#FFFFFF"
      : "#1F2430";

  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-rule bg-surface text-ink shadow-xl">
      <div className="flex items-start justify-between border-b border-rule bg-paper px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-ink-muted">{memory.id}</span>
            <span
              className="rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wide"
              style={{ backgroundColor: statusHex, color: badgeFg }}
            >
              {displayStatus}
            </span>
          </div>
          <h3 className="mt-1.5 font-serif text-base font-semibold text-ink">
            {memory.subject} &middot; {memory.attribute} = {memory.value}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1.5 text-ink-muted transition hover:bg-surface-2 hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
        {memory.needs_revalidation && (
          <div className="rounded-lg border border-status-revalidation/50 bg-[#FEFCE8] p-3 text-ink">
            <div className="font-semibold">Needs Re-validation</div>
            <div className="mt-0.5 text-[11px] text-ink-muted">
              {memory.revalidation_reason}
            </div>
          </div>
        )}

        <div className="space-y-2 rounded-lg border border-rule bg-surface-2/50 p-3.5">
          <div className="text-[11px] font-medium text-ink-muted">
            Raw Statement
          </div>
          <div className="text-sm font-medium text-ink">
            &ldquo;{memory.raw_text}&rdquo;
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 text-[11px] text-ink-muted">
            <div>
              Valid From:{" "}
              <span className="font-mono font-medium text-ink">
                {memory.valid_from.slice(0, 10)}
              </span>
            </div>
            <div>
              Valid To:{" "}
              <span className="font-mono font-medium text-ink">
                {memory.valid_to ? memory.valid_to.slice(0, 10) : "Current"}
              </span>
            </div>
            <div>
              Stored Conf:{" "}
              <span className="font-mono font-medium text-ink">
                {memory.confidence.toFixed(2)}
              </span>
            </div>
            <div>
              Effective Conf:{" "}
              <span className="font-mono font-semibold text-accent">
                {(memory.effective_confidence ?? memory.confidence).toFixed(2)}
              </span>
            </div>
          </div>
          {Object.keys(memory.context).length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {Object.entries(memory.context).map(([k, v]) => (
                <span
                  key={k}
                  className="rounded border border-rule bg-surface px-2 py-0.5 font-mono text-[10px] text-ink"
                >
                  {k}={v}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Provenance Chain */}
        <div>
          <h4 className="mb-2.5 flex items-center gap-1.5 border-b border-rule pb-1.5 font-serif text-sm font-semibold text-ink">
            <Shield className="h-4 w-4 text-accent" />
            Provenance Chain ({provenance.length} assertions)
          </h4>
          <div className="space-y-2">
            {provenance.map((p) => (
              <div
                key={p.id}
                className="rounded-lg border border-rule bg-surface-2/40 p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink">
                    {p.source_name || p.source_id}
                  </span>
                  <span className="rounded border border-rule bg-surface px-2 py-0.5 font-mono text-[10px] font-medium text-ink">
                    {p.action}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-ink-muted">
                  &ldquo;{p.raw_text}&rdquo;
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-ink-muted">
                  <span>
                    trust={p.base_trust.toFixed(2)} &middot; fact=
                    {p.fact_confidence.toFixed(2)}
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
            <h4 className="mb-2.5 flex items-center gap-1.5 border-b border-rule pb-1.5 font-serif text-sm font-semibold text-ink">
              <GitCommitHorizontal className="h-4 w-4 text-accent" />
              Supersession Chain
            </h4>
            <div className="space-y-2">
              {supersession_chain.map((prev) => (
                <button
                  key={prev.id}
                  type="button"
                  onClick={() => onSelectMemory(prev.id)}
                  className="flex w-full items-center justify-between rounded-lg border border-rule bg-surface-2/40 px-3 py-2.5 text-left transition hover:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                >
                  <div>
                    <div className="font-semibold text-ink">
                      {prev.value}{" "}
                      <span className="text-[11px] font-normal text-ink-muted">
                        ({prev.status})
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-ink-muted">
                      {prev.valid_from.slice(0, 10)} &rarr;{" "}
                      {prev.valid_to ? prev.valid_to.slice(0, 10) : "open"}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] font-medium text-accent">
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
            <h4 className="mb-2 border-b border-rule pb-1.5 font-serif text-sm font-semibold text-ink">
              Related Conflict Events ({conflicts.length})
            </h4>
            <div className="space-y-2">
              {conflicts.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg border border-rule bg-surface-2/40 p-2.5 text-[11px]"
                >
                  <div className="font-semibold text-status-disputed">
                    {c.decision}{" "}
                    {c.resolved ? "(Resolved)" : "(Pending Review)"}
                  </div>
                  <div className="mt-0.5 text-ink-muted">{c.reason}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
