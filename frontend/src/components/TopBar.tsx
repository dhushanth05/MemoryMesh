import React from "react";
import {
  Cpu,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  StepForward,
} from "lucide-react";
import type { DemoStepDef, HealthInfo } from "../types/memory";

interface TopBarProps {
  health: HealthInfo | null;
  demoSteps: DemoStepDef[];
  nextStepIndex: number;
  busy: boolean;
  currentCount: number;
  historicalCount: number;
  disputedCount: number;
  revalCount: number;
  rejectedCount: number;
  addFactOpen: boolean;
  sourcesOpen: boolean;
  onLoadDemo: () => Promise<void>;
  onStepDemo: () => Promise<void>;
  onReset: () => Promise<void>;
  onToggleAddFact: () => void;
  onToggleSources: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  health,
  demoSteps,
  nextStepIndex,
  busy,
  currentCount,
  historicalCount,
  disputedCount,
  revalCount,
  rejectedCount,
  addFactOpen,
  sourcesOpen,
  onLoadDemo,
  onStepDemo,
  onReset,
  onToggleAddFact,
  onToggleSources,
}) => {
  const upcomingStep =
    nextStepIndex < demoSteps.length ? demoSteps[nextStepIndex] : null;
  const totalSteps = demoSteps.length || 11;

  return (
    <header className="shrink-0 border-b border-rule bg-surface px-4 py-2">
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center justify-between gap-2.5 lg:flex-nowrap">
        {/* Left: Wordmark + Tagline + Mode Badge */}
        <div className="flex min-w-0 items-center gap-2.5">
          <svg
            width="30"
            height="30"
            viewBox="0 0 36 36"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect
              x="1"
              y="1"
              width="34"
              height="34"
              rx="8"
              fill="#EFE8DA"
              stroke="#D9D0BE"
            />
            <line
              x1="12"
              y1="23"
              x2="24"
              y2="13"
              stroke="#1F2430"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle
              cx="12"
              cy="23"
              r="4.5"
              fill="#2F7D4F"
              stroke="#FFFDF8"
              strokeWidth="1.5"
            />
            <circle
              cx="24"
              cy="13"
              r="4.5"
              fill="#C2410C"
              stroke="#FFFDF8"
              strokeWidth="1.5"
            />
          </svg>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-serif text-lg font-bold leading-none tracking-tight text-ink">
                MemoryMesh
              </h1>
              {health && (
                <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-rule bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-ink">
                  {health.llm_extractor_enabled ? (
                    <>
                      <Sparkles className="h-2.5 w-2.5 text-accent" />
                      LLM-assisted (Gemini)
                    </>
                  ) : (
                    <>
                      <Cpu className="h-2.5 w-2.5 text-status-current" />
                      Deterministic
                    </>
                  )}
                </span>
              )}
            </div>
            <p className="hidden truncate text-[11px] text-ink-muted xl:block">
              Conflict-aware archive ledger
            </p>
          </div>
        </div>

        {/* Center/Right: Toolbar */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            data-tour="demo-controls"
            className="flex flex-wrap items-start gap-1.5"
          >
            <button
              type="button"
              onClick={onLoadDemo}
              disabled={busy}
              className="flex items-center gap-1 rounded-md bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-ink transition hover:bg-[#9A3412] focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
            >
              <Play className="h-3 w-3" />
              Load Demo
            </button>

            <div className="flex flex-col items-start">
              <button
                type="button"
                onClick={onStepDemo}
                disabled={busy || demoSteps.length === 0}
                className="flex items-center gap-1 rounded-md border border-ink/30 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
              >
                <StepForward className="h-3 w-3 text-accent" />
                {upcomingStep
                  ? `Step Through Demo (${nextStepIndex}/${totalSteps})`
                  : `Step Through Demo (${totalSteps}/${totalSteps})`}
              </button>
              <span
                title={
                  upcomingStep
                    ? `Next: ${upcomingStep.label}`
                    : "Demo complete — click to restart"
                }
                className="mt-0.5 max-w-[195px] truncate font-mono text-[10px] leading-tight text-ink-muted"
              >
                {upcomingStep
                  ? `Next: ${upcomingStep.label}`
                  : "Next: Restart from step 1"}
              </span>
            </div>

            <button
              type="button"
              onClick={onReset}
              disabled={busy}
              className="flex items-center gap-1 rounded-md border border-ink/30 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>

          <div className="mx-0.5 hidden h-5 w-px bg-rule sm:block" />

          <button
            type="button"
            data-tour="add-fact-btn"
            onClick={onToggleAddFact}
            aria-expanded={addFactOpen}
            className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-accent/40 ${
              addFactOpen
                ? "border-accent bg-accent text-accent-ink"
                : "border-ink/30 bg-surface text-ink hover:bg-surface-2"
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            Add fact
          </button>

          <button
            type="button"
            data-tour="sources-btn"
            onClick={onToggleSources}
            aria-expanded={sourcesOpen}
            className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-accent/40 ${
              sourcesOpen
                ? "border-accent bg-accent text-accent-ink"
                : "border-ink/30 bg-surface text-ink hover:bg-surface-2"
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            Sources
          </button>
        </div>

        {/* Far Right: Compact Status Chips */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {[
            { label: "Current", short: "Cur", count: currentCount, dot: "#2F7D4F" },
            { label: "Historical", short: "Hist", count: historicalCount, dot: "#8A8F98" },
            { label: "Disputed", short: "Disp", count: disputedCount, dot: "#C77700" },
            { label: "Revalidation", short: "Reval", count: revalCount, dot: "#A68A00" },
            { label: "Rejected", short: "Rej", count: rejectedCount, dot: "#B42318" },
          ].map((stat) => (
            <span
              key={stat.label}
              title={stat.label}
              className="inline-flex items-center gap-1 rounded-full border border-rule bg-surface-2/60 px-2 py-0.5 text-ink"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: stat.dot }}
              />
              <span className="hidden text-ink-muted 2xl:inline">
                {stat.label}
              </span>
              <span className="text-ink-muted 2xl:hidden">{stat.short}</span>
              <span className="font-mono font-semibold text-ink">
                {stat.count}
              </span>
            </span>
          ))}
        </div>
      </div>
    </header>
  );
};
