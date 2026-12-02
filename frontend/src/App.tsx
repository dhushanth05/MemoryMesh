import React, { useCallback, useEffect, useState } from "react";
import { Cpu, Sparkles } from "lucide-react";
import { api } from "./api/client";
import { AskLauncher } from "./components/AskLauncher";
import { ConflictsPanel } from "./components/ConflictsPanel";
import { DecisionFeed, type FeedItem } from "./components/DecisionFeed";
import { IngestPanel } from "./components/IngestPanel";
import { MemoryGraph } from "./components/MemoryGraph";
import { ProvenanceDrawer } from "./components/ProvenanceDrawer";
import { SourcesPanel } from "./components/SourcesPanel";
import { TimelineView } from "./components/TimelineView";
import { Tour } from "./components/Tour";
import type {
  ConflictEvent,
  DemoStepDef,
  GraphResponse,
  HealthInfo,
  MemoryRecord,
  ProvenanceDetail,
  Source,
} from "./types/memory";

const DEMO_REFERENCE_DATE = "2026-04-12T00:00:00Z";

export default function App() {
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [conflicts, setConflicts] = useState<ConflictEvent[]>([]);
  const [graph, setGraph] = useState<GraphResponse>({
    nodes: [],
    edges: [],
    as_of: null,
  });
  const [demoSteps, setDemoSteps] = useState<DemoStepDef[]>([]);
  const [nextStepIndex, setNextStepIndex] = useState(0);
  const [feed, setFeed] = useState<FeedItem[]>([]);

  const [asOfDate, setAsOfDate] = useState<string | null>(null);
  const [includeSources, setIncludeSources] = useState(false);
  const [selectedMemoryId, setSelectedMemoryId] = useState<string | null>(null);
  const [provenanceDetail, setProvenanceDetail] =
    useState<ProvenanceDetail | null>(null);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [highlightedNodeIds, setHighlightedNodeIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return new URLSearchParams(window.location.search).get("tour") !== "off";
  });

  const refreshAll = useCallback(
    async (
      targetAsOf: string | null = asOfDate,
      withSources = includeSources
    ) => {
      const [h, s, m, c, g] = await Promise.all([
        api.health(),
        api.listSources(),
        api.listMemories(),
        api.listConflicts(false),
        api.getGraph(targetAsOf, withSources),
      ]);
      setHealth(h);
      setSources(s);
      setMemories(m);
      setConflicts(c);
      setGraph(g);
    },
    [asOfDate, includeSources]
  );

  useEffect(() => {
    void (async () => {
      try {
        const [steps] = await Promise.all([
          api.getDemoSteps(),
          refreshAll(null, false),
        ]);
        setDemoSteps(steps);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Failed to connect to backend"
        );
      }
    })();
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const g = await api.getGraph(asOfDate, includeSources);
        setGraph(g);
      } catch {
        // ignore transient refresh error
      }
    })();
  }, [asOfDate, includeSources]);

  const handleSelectMemory = async (id: string) => {
    setSelectedMemoryId(id);
    try {
      const detail = await api.getProvenance(id);
      setProvenanceDetail(detail);
    } catch {
      setProvenanceDetail(null);
    }
  };

  const highlightChangedNodes = (ids: string[]) => {
    setHighlightedNodeIds(ids);
    if (ids[0]) setFocusNodeId(ids[0]);
    window.setTimeout(() => {
      setHighlightedNodeIds([]);
    }, 3200);
  };

  const handleIngest = async (payload: {
    text: string;
    source_id: string;
    timestamp?: string;
    context?: Record<string, string>;
    depends_on?: string[];
  }) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await api.ingest(payload);
      setFeed((prev) => [
        {
          id: `${Date.now()}_${Math.random()}`,
          label: "Manual Ingest",
          decision: res.decision,
          ui_category: res.ui_category,
          reason: res.reason,
          scores: res.scores,
          affected_memory_ids: res.affected_memory_ids,
          flagged_dependents: res.flagged_dependents,
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);
      await refreshAll();
      highlightChangedNodes(res.affected_memory_ids);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Ingest failed");
    } finally {
      setBusy(false);
    }
  };

  const handleLoadDemo = async () => {
    setBusy(true);
    setErrorMsg(null);
    setAsOfDate(null);
    try {
      const res = await api.loadDemo();
      const loadedFeed: FeedItem[] = res.steps
        .slice()
        .reverse()
        .map((s) => ({
          id: `demo_${s.index}_${Date.now()}`,
          label: `Step ${s.step}: ${s.label}`,
          decision: s.decision,
          ui_category: s.ui_category,
          reason: s.reason,
          scores: s.scores,
          affected_memory_ids: s.affected_memory_ids,
          flagged_dependents: s.flagged_dependents,
          timestamp: new Date().toISOString(),
        }));
      setFeed(loadedFeed);
      setNextStepIndex(res.steps.length);
      await refreshAll(null, includeSources);
      const last = res.steps[res.steps.length - 1];
      if (last) highlightChangedNodes(last.affected_memory_ids);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Demo load failed");
    } finally {
      setBusy(false);
    }
  };

  const handleStepDemo = async () => {
    setBusy(true);
    setErrorMsg(null);
    setAsOfDate(null);
    try {
      let idx = nextStepIndex;
      if (idx === 0 || idx >= demoSteps.length) {
        await api.resetDemo();
        setFeed([]);
        idx = 0;
      }
      const stepRes = await api.runDemoStep(idx);
      const r = stepRes.result;
      setFeed((prev) => [
        {
          id: `step_${stepRes.index}_${Date.now()}`,
          label: `Step ${stepRes.step}: ${stepRes.label}`,
          decision: r.decision,
          ui_category: r.ui_category,
          reason: r.reason,
          scores: r.scores,
          affected_memory_ids: r.affected_memory_ids,
          flagged_dependents: r.flagged_dependents,
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);
      setNextStepIndex(idx + 1);
      await refreshAll(null, includeSources);
      highlightChangedNodes(r.affected_memory_ids);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Demo step failed");
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setErrorMsg(null);
    setAsOfDate(null);
    setSelectedMemoryId(null);
    setProvenanceDetail(null);
    try {
      await api.resetDemo();
      setFeed([]);
      setNextStepIndex(0);
      await refreshAll(null, includeSources);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateTrust = async (sourceId: string, trust: number) => {
    await api.updateSource(sourceId, { base_trust: trust });
    await refreshAll();
  };

  const handleResolveConflict = async (
    conflictId: string,
    winningMemoryId: string
  ) => {
    setBusy(true);
    try {
      const cnf = await api.resolveConflict(conflictId, {
        winning_memory_id: winningMemoryId,
        resolution_note: "Resolved manually via MemoryMesh UI",
      });
      setFeed((prev) => [
        {
          id: `res_${cnf.id}_${Date.now()}`,
          label: "Manual Conflict Resolution",
          decision: "RESOLVED",
          ui_category: "RESOLVED",
          reason: `Conflict ${cnf.id} resolved in favor of ${winningMemoryId}`,
          scores: {},
          affected_memory_ids: [winningMemoryId],
          timestamp: new Date().toISOString(),
        },
        ...prev,
      ]);
      await refreshAll();
      highlightChangedNodes([winningMemoryId]);
    } finally {
      setBusy(false);
    }
  };

  const currentCount = memories.filter((m) => m.status === "CURRENT").length;
  const historicalCount = memories.filter(
    (m) => m.status === "HISTORICAL"
  ).length;
  const disputedCount = memories.filter((m) => m.status === "DISPUTED").length;
  const revalCount = memories.filter(
    (m) => m.needs_revalidation && m.status === "CURRENT"
  ).length;
  const rejectedCount = memories.filter((m) => m.status === "REJECTED").length;

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Editorial Archive Header */}
      <header className="border-b border-rule bg-surface px-6 py-3.5">
        <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {/* Simple Two-Linked-Nodes SVG Mark */}
            <svg
              width="34"
              height="34"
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

            <div>
              <div className="flex items-center gap-3">
                <h1 className="font-serif text-xl font-bold tracking-tight text-ink">
                  MemoryMesh
                </h1>
                {health && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-ink">
                    {health.llm_extractor_enabled ? (
                      <>
                        <Sparkles className="h-3 w-3 text-accent" />
                        LLM-assisted (Gemini)
                      </>
                    ) : (
                      <>
                        <Cpu className="h-3 w-3 text-status-current" />
                        Deterministic Engine (No API Key)
                      </>
                    )}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-muted">
                A living archive of facts, temporal lineage, and conflict resolution
              </p>
            </div>
          </div>

          {/* Stat Chips with Colored Dots */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {[
              { label: "Current", count: currentCount, dot: "#2F7D4F" },
              { label: "Historical", count: historicalCount, dot: "#8A8F98" },
              { label: "Disputed", count: disputedCount, dot: "#C77700" },
              { label: "Revalidation", count: revalCount, dot: "#A68A00" },
              { label: "Rejected", count: rejectedCount, dot: "#B42318" },
            ].map((stat) => (
              <span
                key={stat.label}
                className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-surface-2/60 px-3 py-1 text-ink"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: stat.dot }}
                />
                <span className="text-ink-muted">{stat.label}</span>
                <span className="font-mono font-semibold text-ink">
                  {stat.count}
                </span>
              </span>
            ))}
          </div>
        </div>
      </header>

      {errorMsg && (
        <div className="mx-auto mt-4 max-w-[1640px] px-6">
          <div className="rounded-lg border border-status-rejected/40 bg-[#FEF2F2] px-4 py-2.5 text-xs font-medium text-status-rejected">
            {errorMsg}
          </div>
        </div>
      )}

      {/* Main 3-Column Editorial Workbench */}
      <main className="mx-auto grid max-w-[1640px] grid-cols-1 gap-5 p-5 lg:grid-cols-12">
        {/* Left Column: Ingest & Sources */}
        <section className="space-y-5 lg:col-span-3">
          <IngestPanel
            sources={sources}
            memories={memories}
            demoSteps={demoSteps}
            nextStepIndex={nextStepIndex}
            busy={busy}
            onIngest={handleIngest}
            onLoadDemo={handleLoadDemo}
            onStepDemo={handleStepDemo}
            onReset={handleReset}
          />
          <SourcesPanel sources={sources} onUpdateTrust={handleUpdateTrust} />
        </section>

        {/* Center Column: Graph & Timeline */}
        <section className="space-y-5 lg:col-span-5">
          <MemoryGraph
            graph={graph}
            selectedNodeId={selectedMemoryId}
            focusNodeId={focusNodeId}
            highlightedNodeIds={highlightedNodeIds}
            includeSources={includeSources}
            onToggleSources={() => setIncludeSources((v) => !v)}
            onSelectNode={handleSelectMemory}
          />
          <TimelineView
            memories={memories}
            asOfDate={asOfDate}
            onChangeAsOf={setAsOfDate}
            onSelectMemory={handleSelectMemory}
          />
        </section>

        {/* Right Column: Decision Feed & Conflicts / Needs re-validation */}
        <section className="space-y-5 lg:col-span-4">
          <DecisionFeed items={feed} onSelectMemory={handleSelectMemory} />
          <ConflictsPanel
            conflicts={conflicts}
            memories={memories}
            onResolve={handleResolveConflict}
            onSelectMemory={handleSelectMemory}
          />
        </section>
      </main>

      <AskLauncher
        onAsk={(q) => api.ask(q, DEMO_REFERENCE_DATE)}
        onSelectMemory={handleSelectMemory}
        onStartTour={() => setTourOpen(true)}
        tourOpen={tourOpen}
      />

      <Tour open={tourOpen} onClose={() => setTourOpen(false)} />

      <ProvenanceDrawer
        detail={provenanceDetail}
        onClose={() => {
          setProvenanceDetail(null);
          setSelectedMemoryId(null);
        }}
        onSelectMemory={handleSelectMemory}
      />
    </div>
  );
}
