import React, { useMemo } from "react";
import { Clock } from "lucide-react";
import type { MemoryRecord } from "../types/memory";
import { STATUS_COLORS } from "./MemoryGraph";

interface TimelineViewProps {
  memories: MemoryRecord[];
  asOfDate: string | null;
  onChangeAsOf: (isoOrNull: string | null) => void;
  onSelectMemory: (id: string) => void;
}

const PRESET_DATES = [
  { label: "2025-07-01", value: "2025-07-01T00:00:00Z" },
  { label: "2026-02-15 (Feb)", value: "2026-02-15T00:00:00Z" },
  { label: "2026-03-20 (Mar)", value: "2026-03-20T00:00:00Z" },
  { label: "2026-04-06 (Apr)", value: "2026-04-06T00:00:00Z" },
  { label: "Live (Now)", value: null },
];

export const TimelineView: React.FC<TimelineViewProps> = ({
  memories,
  asOfDate,
  onChangeAsOf,
  onSelectMemory,
}) => {
  const { minTs, maxTs, groups } = useMemo(() => {
    const validMems = memories.filter((m) => m.status !== "REJECTED");
    if (validMems.length === 0) {
      const now = Date.now();
      return { minTs: now - 86400000 * 30, maxTs: now, groups: [] };
    }
    const starts = validMems.map((m) => new Date(m.valid_from).getTime());
    const ends = validMems.map((m) =>
      m.valid_to ? new Date(m.valid_to).getTime() : Date.parse("2026-04-20T00:00:00Z")
    );
    const minT = Math.min(...starts);
    const maxT = Math.max(...ends, ...starts) + 86400000 * 5;

    const map = new Map<string, MemoryRecord[]>();
    for (const m of validMems) {
      const ctx = Object.entries(m.context)
        .map(([k, v]) => `${k}=${v}`)
        .join(",");
      const key = `${m.subject} · ${m.attribute}${ctx ? ` [${ctx}]` : ""}`;
      const arr = map.get(key) || [];
      arr.push(m);
      map.set(key, arr);
    }
    for (const arr of map.values()) {
      arr.sort(
        (a, b) => new Date(a.valid_from).getTime() - new Date(b.valid_from).getTime()
      );
    }
    return { minTs: minT, maxTs: maxT, groups: Array.from(map.entries()) };
  }, [memories]);

  const span = Math.max(1, maxTs - minTs);
  const currentSliderTs = asOfDate ? new Date(asOfDate).getTime() : maxTs;
  const cursorPct = Math.max(0, Math.min(100, ((currentSliderTs - minTs) / span) * 100));

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5 shadow-lg">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200">
          <Clock className="h-3.5 w-3.5 text-amber-400" />
          Temporal Validity & Time-Travel
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESET_DATES.map((p) => {
            const active = asOfDate === p.value;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => onChangeAsOf(p.value)}
                className={`rounded px-2 py-0.5 text-[10px] font-medium transition ${
                  active
                    ? "bg-amber-500 text-slate-950"
                    : "border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Time-Travel Slider */}
      <div className="mb-3 flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
        <span className="text-[11px] font-medium text-slate-400">As-of:</span>
        <input
          type="range"
          min={minTs}
          max={maxTs}
          value={Math.max(minTs, Math.min(maxTs, currentSliderTs))}
          onChange={(e) => {
            const ts = Number(e.target.value);
            if (ts >= maxTs - 86400000) {
              onChangeAsOf(null);
            } else {
              onChangeAsOf(new Date(ts).toISOString());
            }
          }}
          className="h-1.5 flex-1 cursor-pointer accent-amber-400"
        />
        <span className="w-28 text-right font-mono text-[11px] text-amber-300">
          {asOfDate ? asOfDate.slice(0, 10) : "LIVE (NOW)"}
        </span>
      </div>

      {/* Interval Bars */}
      <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
        {groups.length === 0 ? (
          <div className="py-4 text-center text-xs text-slate-500">
            Timeline intervals appear here after ingesting memories.
          </div>
        ) : (
          groups.map(([groupLabel, items]) => (
            <div key={groupLabel} className="space-y-1">
              <div className="text-[11px] font-medium text-slate-300">
                {groupLabel}
              </div>
              <div className="relative h-7 w-full overflow-hidden rounded-md border border-slate-800 bg-slate-950">
                {/* Vertical time-travel marker */}
                {asOfDate && (
                  <div
                    className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 bg-amber-400 shadow-[0_0_6px_#fbbf24]"
                    style={{ left: `${cursorPct}%` }}
                  />
                )}
                {items.map((m) => {
                  const s = new Date(m.valid_from).getTime();
                  const e = m.valid_to ? new Date(m.valid_to).getTime() : maxTs;
                  const leftPct = Math.max(0, ((s - minTs) / span) * 100);
                  const widthPct = Math.max(4, ((e - s) / span) * 100);
                  const displayStatus =
                    m.needs_revalidation && m.status === "CURRENT"
                      ? "NEEDS_REVALIDATION"
                      : m.status;
                  const bg = STATUS_COLORS[displayStatus] || "#64748b";
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelectMemory(m.id)}
                      title={`${m.value} (${m.valid_from.slice(0, 10)} -> ${
                        m.valid_to ? m.valid_to.slice(0, 10) : "now"
                      }) [${displayStatus}]`}
                      style={{
                        left: `${leftPct}%`,
                        width: `${Math.min(100 - leftPct, widthPct)}%`,
                        backgroundColor: `${bg}33`,
                        borderColor: bg,
                      }}
                      className="absolute top-1 bottom-1 z-10 flex items-center truncate rounded border px-1.5 text-[10px] font-semibold text-slate-100 transition hover:brightness-125"
                    >
                      {m.value}
                    </button>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
