import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Clock } from "lucide-react";
import type { MemoryRecord } from "../types/memory";
import { STATUS_COLORS } from "./MemoryGraph";

interface TimelineViewProps {
  memories: MemoryRecord[];
  asOfDate: string | null;
  expanded: boolean;
  onToggleExpand: () => void;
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

function barTextColor(displayStatus: string): string {
  if (displayStatus === "CURRENT" || displayStatus === "REJECTED") {
    return "#FFFFFF";
  }
  return "#1F2430";
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  memories,
  asOfDate,
  expanded,
  onToggleExpand,
  onChangeAsOf,
  onSelectMemory,
}) => {
  const trackContainerRef = useRef<HTMLDivElement | null>(null);
  const [trackWidth, setTrackWidth] = useState(720);

  useEffect(() => {
    const el = trackContainerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setTrackWidth(entry.contentRect.width);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded]);

  const { minTs, maxTs, groups, ticks } = useMemo(() => {
    const validMems = memories.filter((m) => m.status !== "REJECTED");
    if (validMems.length === 0) {
      const now = Date.now();
      return {
        minTs: now - 86400000 * 30,
        maxTs: now,
        groups: [],
        ticks: [] as Array<{ pct: number; label: string }>,
      };
    }
    const starts = validMems.map((m) => new Date(m.valid_from).getTime());
    const ends = validMems.map((m) =>
      m.valid_to ? new Date(m.valid_to).getTime() : Date.parse("2026-04-20T00:00:00Z")
    );
    const minT = Math.min(...starts);
    const maxT = Math.max(...ends, ...starts) + 86400000 * 5;
    const totalSpan = Math.max(1, maxT - minT);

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

    const tickMarks = [0, 0.25, 0.5, 0.75, 1].map((frac) => {
      const t = minT + totalSpan * frac;
      return {
        pct: frac * 100,
        label: new Date(t).toISOString().slice(0, 7),
      };
    });

    return {
      minTs: minT,
      maxTs: maxT,
      groups: Array.from(map.entries()),
      ticks: tickMarks,
    };
  }, [memories]);

  const span = Math.max(1, maxTs - minTs);
  const currentSliderTs = asOfDate ? new Date(asOfDate).getTime() : maxTs;
  const cursorPct = Math.max(
    0,
    Math.min(100, ((currentSliderTs - minTs) / span) * 100)
  );

  return (
    <section
      data-tour="timeline-panel"
      className={`shrink-0 border-t border-rule bg-surface px-4 pb-20 lg:pb-2 transition-all duration-200 ${
        expanded ? "flex flex-col py-2.5 lg:h-[280px]" : "py-2 lg:h-14"
      }`}
    >
      {/* Slim Single-Row Header / Controls Bar (56px collapsed, offset on right for floating launcher) */}
      <div className="mx-auto flex w-full max-w-[1920px] flex-wrap items-center justify-between gap-2.5 lg:flex-nowrap lg:pr-[275px]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleExpand}
            aria-expanded={expanded}
            aria-label={expanded ? "Collapse time-travel strip" : "Expand time-travel strip"}
            className="flex items-center gap-1.5 rounded-md border border-rule bg-surface-2 px-2 py-1 text-xs font-medium text-ink transition hover:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-accent" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-accent" />
            )}
            <Clock className="h-3.5 w-3.5 text-accent" />
            <span className="font-serif text-sm font-semibold text-ink whitespace-nowrap">
              Temporal validity &amp; time-travel
            </span>
          </button>
        </div>

        {/* Inline As-of Slider */}
        <div className="flex min-w-[200px] flex-1 items-center gap-2.5 rounded-md border border-rule bg-surface-2 px-2.5 py-1">
          <span className="whitespace-nowrap text-[11px] font-medium text-ink-muted">
            As of:
          </span>
          <input
            type="range"
            min={0}
            max={1000}
            step={1}
            value={asOfDate ? Math.round(cursorPct * 10) : 1000}
            onChange={(e) => {
              const frac = Number(e.target.value) / 1000;
              if (frac >= 0.99) {
                onChangeAsOf(null);
              } else {
                const ts = minTs + span * frac;
                onChangeAsOf(new Date(ts).toISOString());
              }
            }}
            className="h-1.5 flex-1 cursor-pointer accent-[#C2410C]"
          />
          <span className="w-24 shrink-0 text-right font-mono text-[11px] font-semibold text-accent">
            {asOfDate ? asOfDate.slice(0, 10) : "LIVE (NOW)"}
          </span>
        </div>

        {/* Date Preset Chips */}
        <div className="flex flex-wrap items-center gap-1">
          {PRESET_DATES.map((p) => {
            const active = asOfDate === p.value;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => onChangeAsOf(p.value)}
                className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition focus:outline-none focus:ring-2 focus:ring-accent/40 ${
                  active
                    ? "bg-accent text-accent-ink"
                    : "border border-ink/25 bg-surface text-ink hover:bg-surface-2"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Expanded Validity Bars Area (Internal Scroll) */}
      {expanded && (
        <div className="mx-auto mt-2.5 flex min-h-0 w-full max-w-[1920px] flex-1 flex-col lg:pr-[275px]">
          {ticks.length > 0 && (
            <div className="relative mb-2 h-5 shrink-0 border-b border-rule">
              {ticks.map((tk, i) => (
                <div
                  key={`${tk.label}_${i}`}
                  className="absolute top-0 flex flex-col items-center whitespace-nowrap"
                  style={{
                    left: `${tk.pct}%`,
                    transform:
                      i === 0
                        ? "translateX(0%)"
                        : i === ticks.length - 1
                        ? "translateX(-100%)"
                        : "translateX(-50%)",
                  }}
                >
                  <span className="whitespace-nowrap font-mono text-[10px] text-ink-muted">
                    {tk.label}
                  </span>
                  <span className="mt-0.5 h-1.5 w-px bg-rule" />
                </div>
              ))}
            </div>
          )}

          <div
            ref={trackContainerRef}
            className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 pb-2"
          >
            {groups.length === 0 ? (
              <div className="py-5 text-center text-xs text-ink-muted">
                Timeline intervals appear here after ingesting memories.
              </div>
            ) : (
              groups.map(([groupLabel, items]) => (
                <div key={groupLabel} className="space-y-1">
                  <div className="text-xs font-medium text-ink">{groupLabel}</div>
                  <div className="relative h-6 w-full overflow-hidden rounded-full border border-rule bg-surface-2">
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 bg-accent"
                      style={{ left: `${cursorPct}%` }}
                    />
                    {items.map((m) => {
                      const s = new Date(m.valid_from).getTime();
                      const e = m.valid_to ? new Date(m.valid_to).getTime() : maxTs;
                      const rawLeftPx = Math.max(0, ((s - minTs) / span) * trackWidth);
                      const rawWidthPx = ((e - s) / span) * trackWidth;
                      const barPx = Math.max(48, rawWidthPx);
                      const leftPx = Math.max(0, Math.min(rawLeftPx, trackWidth - barPx));

                      const maxChars = Math.floor((barPx - 14) / 6.2);
                      const barLabel =
                        maxChars < 3
                          ? ""
                          : m.value.length <= maxChars
                          ? m.value
                          : `${m.value.slice(0, maxChars - 1)}…`;

                      const displayStatus =
                        m.needs_revalidation && m.status === "CURRENT"
                          ? "NEEDS_REVALIDATION"
                          : m.status;
                      const bg = STATUS_COLORS[displayStatus] || "#8A8F98";
                      const fg = barTextColor(displayStatus);
                      const rangeStr = `${m.valid_from.slice(0, 10)} → ${
                        m.valid_to ? m.valid_to.slice(0, 10) : "now"
                      }`;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onSelectMemory(m.id)}
                          title={`${m.value} (${rangeStr}) [${displayStatus}]`}
                          style={{
                            left: `${leftPx}px`,
                            width: `${barPx}px`,
                            minWidth: "48px",
                            backgroundColor: bg,
                            color: fg,
                          }}
                          className="absolute top-0.5 bottom-0.5 z-10 flex items-center justify-center overflow-hidden whitespace-nowrap rounded-full px-1.5 font-mono text-[10px] font-semibold transition hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-accent/50"
                        >
                          {barLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
};
