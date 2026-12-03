import React from "react";
import { Activity } from "lucide-react";
import type { DecisionResult } from "../types/memory";

export interface FeedItem {
  id: string;
  label?: string;
  decision: string;
  ui_category: string;
  reason: string;
  scores: Record<string, unknown>;
  affected_memory_ids: string[];
  flagged_dependents?: DecisionResult["flagged_dependents"];
  timestamp: string;
}

interface DecisionFeedProps {
  items: FeedItem[];
  onSelectMemory: (id: string) => void;
}

const DECISION_COLORS: Record<string, string> = {
  REPLACE: "#1D4ED8",
  MODIFY: "#7C3AED",
  COEXIST: "#0F766E",
  REINFORCE: "#2F7D4F",
  REJECT: "#B42318",
  DISPUTED: "#C77700",
  CREATE: "#475569",
  HISTORICAL_INSERT: "#8A8F98",
  RESOLVED: "#2F7D4F",
};

export const DecisionFeed: React.FC<DecisionFeedProps> = ({
  items,
  onSelectMemory,
}) => {
  return (
    <div
      data-tour="decision-feed"
      className="paper-card flex min-h-[220px] flex-col overflow-hidden p-4 lg:h-[47%] lg:min-h-0"
    >
      <div className="mb-3 flex shrink-0 items-baseline justify-between border-b border-rule pb-2">
        <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-ink">
          <Activity className="h-4 w-4 text-accent" />
          Decision feed
        </h2>
        <span className="font-mono text-xs text-ink-muted">
          {items.length} entries
        </span>
      </div>

      <div className="min-h-0 flex-1 divide-y divide-rule overflow-y-auto pr-1">
        {items.length === 0 ? (
          <div className="py-6 text-center text-xs text-ink-muted">
            Ingest facts or run the demo to record ledger decisions.
          </div>
        ) : (
          items.map((item, idx) => {
            const colorHex =
              DECISION_COLORS[item.decision] ||
              DECISION_COLORS[item.ui_category] ||
              "#475569";
            const scoreEntries = Object.entries(item.scores || {}).slice(0, 3);
            const badgeText =
              item.decision === "REINFORCE" ? "REINFORCE" : item.decision;

            return (
              <div
                key={item.id}
                style={{ borderLeftColor: colorHex }}
                className={`border-l-4 bg-surface py-2.5 pl-3 pr-2 text-xs ${
                  idx === 0 ? "ledger-flash" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-ink">
                      {item.label || "Memory Decision"}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-ink-muted">
                      <span>{item.timestamp.slice(11, 19)}</span>
                      {item.affected_memory_ids[0] && (
                        <>
                          <span>&middot;</span>
                          <button
                            type="button"
                            onClick={() =>
                              onSelectMemory(item.affected_memory_ids[0])
                            }
                            className="text-accent hover:underline focus:outline-none focus:ring-1 focus:ring-accent"
                          >
                            {item.affected_memory_ids[0]}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <span
                    style={{ backgroundColor: colorHex }}
                    className="shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-white"
                  >
                    {badgeText}
                  </span>
                </div>

                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                  {item.reason}
                </p>

                {item.flagged_dependents &&
                  item.flagged_dependents.length > 0 && (
                    <div className="mt-2 rounded-md border border-[#A68A00]/40 bg-[#FEFCE8] px-2.5 py-1.5 text-[11px] text-ink">
                      Flagged {item.flagged_dependents.length} dependent(s) for
                      re-validation:{" "}
                      <span className="font-medium">
                        {item.flagged_dependents
                          .map((d) => `${d.subject} (${d.value})`)
                          .join(", ")}
                      </span>
                    </div>
                  )}

                {scoreEntries.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {scoreEntries.map(([k, v]) => (
                      <span
                        key={k}
                        className="rounded border border-rule bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-ink"
                      >
                        {k}: {typeof v === "number" ? v.toFixed(2) : String(v)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
