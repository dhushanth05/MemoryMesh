import React, { useCallback, useEffect, useState } from "react";
import { BrainCircuit, Cpu, Sparkles } from "lucide-react";
import { api } from "./api/client";
import { AskBox } from "./components/AskBox";
import { ConflictsPanel } from "./components/ConflictsPanel";
import { DecisionFeed, type FeedItem } from "./components/DecisionFeed";
import { IngestPanel } from "./components/IngestPanel";
import { MemoryGraph } from "./components/MemoryGraph";
import { ProvenanceDrawer } from "./components/ProvenanceDrawer";
import { SourcesPanel } from "./components/SourcesPanel";
import { TimelineView } from "./components/TimelineView";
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

  const refreshAll = useCallback(
    async (targetAsOf: string | null = asOfDate, withSources = includeSources) => {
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
        const [steps] = await Promise.all([api.getDemoSteps(), refreshAll(null, false)]);
        setDemoSteps(steps);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to connect to backend");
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
  const historicalCount = memories.filter((m) => m.status === "HISTORICAL").length;
  const disputedCount = memories.filter((m) => m.status === "DISPUTED").length;
  const revalCount = memories.filter(
    (m) => m.needs_revalidation && m.status === "CURRENT"
  ).length;
  const rejectedCount = memories.filter((m) => m.status === "REJECTED").length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/90 px-4 py-2.5 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600/20 text-indigo-400 border border-indigo-500/30">
              <BrainCircuit className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-100">
                MemoryMesh
              </h1>
              <p className="text-[11px] text-slate-400">
                Conflict-Aware Long-Term AI Memory
              </p>
            </div>

            {health && (
              <span
                className={`ml-2 flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${
                  health.llm_extractor_enabled
                    ? "border-purple-500/40 bg-purple-500/15 text-purple-300"
                    : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                }`}
              >
                {health.llm_extractor_enabled ? (
                  <>
                    <Sparkles className="h-3 w-3" />
                    LLM-assisted (Gemini)
                  </>
                ) : (
                  <>
                    <Cpu className="h-3 w-3" />
                    Deterministic Engine (No API Key)
                  </>
                )}
              </span>
            )}
          </div>

          {/* Live Status Counters */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
              CURRENT: <b>{currentCount}</b>
            </span>
            <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-slate-300">
              HISTORICAL: <b>{historicalCount}</b>
            </span>
            <span className="rounded-md border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-orange-300">
              DISPUTED: <b>{disputedCount}</b>
            </span>
            <span className="rounded-md border border-yellow-500/30 bg-yellow-500/10 px-2 py-0.5 text-yellow-300">
              REVALIDATION: <b>{revalCount}</b>
            </span>
            <span className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-rose-300">
              REJECTED: <b>{rejectedCount}</b>
            </span>
          </div>
        </div>
      </header>

      {errorMsg && (
        <div className="mx-auto mt-2 max-w-[1600px] px-4">
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        </div>
      )}

      {/* Main 3-Column Workbench */}
      <main className="mx-auto grid max-w-[1600px] grid-cols-1 gap-3.5 p-3.5 lg:grid-cols-12">
        {/* Left Column: Ingest & Sources */}
        <section className="space-y-3.5 lg:col-span-3">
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
        <section className="space-y-3.5 lg:col-span-5">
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

        {/* Right Column: Decision Feed, Conflicts, Ask */}
        <section className="space-y-3.5 lg:col-span-4">
          <DecisionFeed items={feed} onSelectMemory={handleSelectMemory} />
          <ConflictsPanel
            conflicts={conflicts}
            memories={memories}
            onResolve={handleResolveConflict}
            onSelectMemory={handleSelectMemory}
          />
          <AskBox
            onAsk={(q) => api.ask(q, DEMO_REFERENCE_DATE)}
            onSelectMemory={handleSelectMemory}
          />
        </section>
      </main>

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
