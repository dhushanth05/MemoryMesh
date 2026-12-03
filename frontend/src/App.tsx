import React, { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api/client";
import { AskLauncher } from "./components/AskLauncher";
import { ConflictsPanel } from "./components/ConflictsPanel";
import { DecisionFeed, type FeedItem } from "./components/DecisionFeed";
import { IngestPopover } from "./components/IngestPopover";
import { MemoryGraph } from "./components/MemoryGraph";
import { ProvenanceDrawer } from "./components/ProvenanceDrawer";
import { SourcesDrawer } from "./components/SourcesDrawer";
import { TimelineView } from "./components/TimelineView";
import { TopBar } from "./components/TopBar";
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

  // Single-screen overlays & collapsible state
  const [addFactOpen, setAddFactOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [timelineExpanded, setTimelineExpanded] = useState(false);
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const [revalOpen, setRevalOpen] = useState(false);

  const [tourOpen, setTourOpen] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return new URLSearchParams(window.location.search).get("tour") !== "off";
  });

  // Snapshot state before Tour temporarily expands/opens anything
  const preTourSnapshotRef = useRef<{
    timelineExpanded: boolean;
    conflictsOpen: boolean;
    revalOpen: boolean;
  } | null>(null);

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

      const hasUnresolved = c.some((item) => !item.resolved);
      setConflictsOpen(hasUnresolved);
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
    setTimelineExpanded(false);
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

  const handleTourOpen = () => {
    preTourSnapshotRef.current = {
      timelineExpanded,
      conflictsOpen,
      revalOpen,
    };
    setAddFactOpen(false);
    setSourcesOpen(false);
    setTourOpen(true);
  };

  const handleTourStepChange = useCallback(
    (stepId: string) => {
      if (!preTourSnapshotRef.current) {
        preTourSnapshotRef.current = {
          timelineExpanded,
          conflictsOpen,
          revalOpen,
        };
      }
      const snap = preTourSnapshotRef.current;
      if (stepId === "timeline") {
        setTimelineExpanded(true);
      } else {
        setTimelineExpanded(snap.timelineExpanded);
      }
      if (stepId === "conflicts") {
        setConflictsOpen(true);
      } else {
        setConflictsOpen(snap.conflictsOpen);
      }
    },
    [timelineExpanded, conflictsOpen, revalOpen]
  );

  const handleTourClose = useCallback(() => {
    setTourOpen(false);
    setAddFactOpen(false);
    setSourcesOpen(false);
    if (preTourSnapshotRef.current) {
      setTimelineExpanded(preTourSnapshotRef.current.timelineExpanded);
      setConflictsOpen(preTourSnapshotRef.current.conflictsOpen);
      setRevalOpen(preTourSnapshotRef.current.revalOpen);
      preTourSnapshotRef.current = null;
    }
  }, []);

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
    <div className="flex min-h-screen flex-col bg-paper text-ink lg:h-screen lg:overflow-hidden">
      {/* 1. Compact Top Bar (~64px) */}
      <TopBar
        health={health}
        demoSteps={demoSteps}
        nextStepIndex={nextStepIndex}
        busy={busy}
        currentCount={currentCount}
        historicalCount={historicalCount}
        disputedCount={disputedCount}
        revalCount={revalCount}
        rejectedCount={rejectedCount}
        addFactOpen={addFactOpen}
        sourcesOpen={sourcesOpen}
        onLoadDemo={handleLoadDemo}
        onStepDemo={handleStepDemo}
        onReset={handleReset}
        onToggleAddFact={() => {
          setSourcesOpen(false);
          setAddFactOpen((v) => !v);
        }}
        onToggleSources={() => {
          setAddFactOpen(false);
          setSourcesOpen((v) => !v);
        }}
      />

      {errorMsg && (
        <div className="mx-auto w-full max-w-[1920px] shrink-0 px-4 pt-2">
          <div className="rounded-lg border border-status-rejected/40 bg-[#FEF2F2] px-3 py-1.5 text-xs font-medium text-status-rejected">
            {errorMsg}
          </div>
        </div>
      )}

      {/* 2. Main Single-Screen 2-Column Area (~68% Graph / ~32% Decision + Accordions) */}
      <main className="mx-auto grid min-h-0 w-full max-w-[1920px] flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-12">
        {/* Left (~68%): Full-height Memory Knowledge Graph */}
        <section className="flex min-h-0 flex-col lg:col-span-8">
          <MemoryGraph
            graph={graph}
            selectedNodeId={selectedMemoryId}
            focusNodeId={focusNodeId}
            highlightedNodeIds={highlightedNodeIds}
            includeSources={includeSources}
            timelineExpanded={timelineExpanded}
            onToggleSources={() => setIncludeSources((v) => !v)}
            onSelectNode={handleSelectMemory}
          />
        </section>

        {/* Right (~32%): Decision Feed (55%) + Conflicts & Revalidation Accordions */}
        <section className="flex min-h-0 flex-col gap-3 lg:col-span-4">
          <DecisionFeed items={feed} onSelectMemory={handleSelectMemory} />
          <ConflictsPanel
            conflicts={conflicts}
            memories={memories}
            conflictsExpanded={conflictsOpen}
            revalExpanded={revalOpen}
            onToggleConflicts={() => setConflictsOpen((v) => !v)}
            onToggleReval={() => setRevalOpen((v) => !v)}
            onResolve={handleResolveConflict}
            onSelectMemory={handleSelectMemory}
          />
        </section>
      </main>

      {/* 3. Collapsible Bottom Time-Travel Strip (56px collapsed / 280px expanded) */}
      <TimelineView
        memories={memories}
        asOfDate={asOfDate}
        expanded={timelineExpanded}
        onToggleExpand={() => setTimelineExpanded((v) => !v)}
        onChangeAsOf={setAsOfDate}
        onSelectMemory={handleSelectMemory}
      />

      {/* 4. + Add fact Popover */}
      <IngestPopover
        open={addFactOpen}
        sources={sources}
        memories={memories}
        busy={busy}
        tourOpen={tourOpen}
        onClose={() => setAddFactOpen(false)}
        onIngest={handleIngest}
      />

      {/* 5. Gear "Sources" Right Drawer */}
      <SourcesDrawer
        open={sourcesOpen}
        sources={sources}
        tourOpen={tourOpen}
        onClose={() => setSourcesOpen(false)}
        onUpdateTrust={handleUpdateTrust}
      />

      {/* 6. Floating Bottom-Right Ask Memory + Take the Tour */}
      <AskLauncher
        onAsk={(q) => api.ask(q, DEMO_REFERENCE_DATE)}
        onSelectMemory={handleSelectMemory}
        onStartTour={handleTourOpen}
        tourOpen={tourOpen}
      />

      {/* 7. Guided Tour Overlay */}
      <Tour
        open={tourOpen}
        onStepChange={handleTourStepChange}
        onClose={handleTourClose}
      />

      {/* 8. Provenance Drawer */}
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
