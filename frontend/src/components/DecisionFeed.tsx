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

const BADGE_STYLES: Record<string, string> = {
  REPLACE: "bg-purple-500/20 text-purple-300 border-purple-500/40",
  MODIFY: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
  COEXIST: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  REINFORCE: "bg-teal-500/20 text-teal-300 border-teal-500/40",
  REJECT: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  DISPUTED: "bg-orange-500/20 text-orange-300 border-orange-500/40",
  CREATE: "bg-sky-500/20 text-sky-300 border-sky-500/40",
  HISTORICAL_INSERT: "bg-slate-500/20 text-slate-300 border-slate-500/40",
  RESOLVED: "bg-green-500/20 text-green-300 border-green-500/40",
};

export const DecisionFeed: React.FC<DecisionFeedProps> = ({
  items,
  onSelectMemory,
}) => {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 shadow-lg">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
          <Activity className="h-3.5 w-3.5 text-emerald-400" />
          Decision Feed
        </h2>
        <span className="text-[10px] text-slate-500">{items.length} events</span>
      </div>

      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
        {items.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            Ingest facts or run the demo to see deterministic decision logs.
          </div>
        ) : (
          items.map((item, idx) => {
            const badgeStyle =
              BADGE_STYLES[item.decision] ||
              BADGE_STYLES[item.ui_category] ||
              "bg-slate-800 text-slate-300 border-slate-700";
            const scoreEntries = Object.entries(item.scores || {}).slice(0, 4);
            return (
              <div
                key={item.id}
                className={`rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 text-xs ${
                  idx === 0 ? "animate-change-flash border-sky-500/40" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span
                      className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${badgeStyle}`}
                    >
                      {item.decision === "REINFORCE"
                        ? "COEXIST / REINFORCE"
                        : item.decision}
                    </span>
                    {item.label && (
                      <span className="truncate text-[11px] font-medium text-slate-300">
                        {item.label}
                      </span>
                    )}
                  </div>
                  {item.affected_memory_ids[0] && (
                    <button
                      type="button"
                      onClick={() => onSelectMemory(item.affected_memory_ids[0])}
                      className="shrink-0 font-mono text-[10px] text-sky-400 hover:underline"
                    >
                      {item.affected_memory_ids[0]}
                    </button>
                  )}
                </div>

                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                  {item.reason}
                </p>

                {item.flagged_dependents && item.flagged_dependents.length > 0 && (
                  <div className="mt-1.5 rounded border border-yellow-500/30 bg-yellow-500/10 px-2 py-1 text-[10px] text-yellow-300">
                    Flagged {item.flagged_dependents.length} dependent(s) for
                    re-validation:{" "}
                    {item.flagged_dependents
                      .map((d) => `${d.subject} (${d.value})`)
                      .join(", ")}
                  </div>
                )}

                {scoreEntries.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {scoreEntries.map(([k, v]) => (
                      <span
                        key={k}
                        className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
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
