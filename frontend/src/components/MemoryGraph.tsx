import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ForceGraph2D, { type ForceGraphMethods } from "react-force-graph-2d";
import { Eye, Maximize2 } from "lucide-react";
import type { GraphEdge, GraphNode, GraphResponse } from "../types/memory";

interface MemoryGraphProps {
  graph: GraphResponse;
  selectedNodeId: string | null;
  focusNodeId: string | null;
  highlightedNodeIds: string[];
  includeSources: boolean;
  onToggleSources: () => void;
  onSelectNode: (nodeId: string) => void;
}

export const STATUS_COLORS: Record<string, string> = {
  CURRENT: "#2F7D4F",
  HISTORICAL: "#8A8F98",
  REJECTED: "#B42318",
  DISPUTED: "#C77700",
  PENDING_REVIEW: "#C77700",
  NEEDS_REVALIDATION: "#A68A00",
  SOURCE: "#475569",
};

const EDGE_COLORS: Record<string, string> = {
  supersedes: "#C2410C",
  depends_on: "#475569",
  conflicts_with: "#B42318",
  supported_by: "#8A8F98",
};

function shortNodeLabel(node: GraphNode): string {
  if (node.node_type === "source") return node.label;
  const attr = node.attribute || "fact";
  const val = node.value || "";
  const ctxEntries = Object.entries(node.context || {});
  const ctxSuffix =
    ctxEntries.length > 0 && ctxEntries.some(([, v]) => v !== "prod")
      ? ` [${ctxEntries.map(([, v]) => v).join(",")}]`
      : "";
  return `${attr} = ${val}${ctxSuffix}`;
}

export const MemoryGraph: React.FC<MemoryGraphProps> = ({
  graph,
  selectedNodeId,
  focusNodeId,
  highlightedNodeIds,
  includeSources,
  onToggleSources,
  onSelectNode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fgRef = useRef<ForceGraphMethods | undefined>(undefined);
  const [dims, setDims] = useState({ width: 680, height: 520 });
  const [pulseTick, setPulseTick] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        const h = Math.max(460, Math.floor(entry.contentRect.height));
        setDims({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (highlightedNodeIds.length === 0) return;
    const id = window.setInterval(() => {
      setPulseTick((t) => (t + 1) % 60);
    }, 60);
    return () => window.clearInterval(id);
  }, [highlightedNodeIds]);

  const graphData = useMemo(
    () => ({
      nodes: graph.nodes.map((n) => ({ ...n })),
      links: graph.edges.map((e) => ({
        ...e,
        source: typeof e.source === "string" ? e.source : e.source.id,
        target: typeof e.target === "string" ? e.target : e.target.id,
      })),
    }),
    [graph]
  );

  // Cluster same-subject nodes gently, prevent overlaps, and stop isolated nodes drifting
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;

    const charge = fg.d3Force("charge") as
      | { strength?: (s: number) => void }
      | undefined;
    if (charge?.strength) charge.strength(-310);

    const link = fg.d3Force("link") as
      | { distance?: (d: number) => void }
      | undefined;
    if (link?.distance) link.distance(95);

    type SimNode = GraphNode & { x?: number; y?: number; vx?: number; vy?: number };
    let simNodes: SimNode[] = [];
    const maxRadiusFromCenter = 200;
    const clusterAndCenterForce = (alpha: number) => {
      const centroids = new Map<string, { x: number; y: number; count: number }>();
      for (const n of simNodes) {
        if (typeof n.x !== "number" || typeof n.y !== "number") continue;
        // Weak center pull so disconnected clusters (Auth Service, staging) stay near main graph
        n.vx = (n.vx || 0) - n.x * 0.12 * alpha;
        n.vy = (n.vy || 0) - n.y * 0.12 * alpha;

        // Cap radial distance from center so nothing drifts to the canvas edges
        const distFromCenter = Math.hypot(n.x, n.y);
        if (distFromCenter > maxRadiusFromCenter) {
          const clampScale = maxRadiusFromCenter / distFromCenter;
          n.x *= clampScale;
          n.y *= clampScale;
          n.vx = (n.vx || 0) * 0.5;
          n.vy = (n.vy || 0) * 0.5;
        }

        const subj = (n.subject || "source").toLowerCase();
        const entry = centroids.get(subj) || { x: 0, y: 0, count: 0 };
        entry.x += n.x;
        entry.y += n.y;
        entry.count += 1;
        centroids.set(subj, entry);
      }
      // Gentle subject grouping
      for (const n of simNodes) {
        if (typeof n.x !== "number" || typeof n.y !== "number") continue;
        const subj = (n.subject || "source").toLowerCase();
        const c = centroids.get(subj);
        if (c && c.count > 1) {
          const cx = c.x / c.count;
          const cy = c.y / c.count;
          n.vx = (n.vx || 0) + (cx - n.x) * 0.11 * alpha;
          n.vy = (n.vy || 0) + (cy - n.y) * 0.11 * alpha;
        }
      }
      // Elliptical label-spacing repulsion (wider horizontally to keep text labels apart)
      const minRx = 115;
      const minRy = 58;
      for (let i = 0; i < simNodes.length; i++) {
        const a = simNodes[i];
        if (typeof a.x !== "number" || typeof a.y !== "number") continue;
        for (let j = i + 1; j < simNodes.length; j++) {
          const b = simNodes[j];
          if (typeof b.x !== "number" || typeof b.y !== "number") continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const nx = dx / minRx;
          const ny = dy / minRy;
          const ellipDist = Math.hypot(nx, ny) || 0.01;
          if (ellipDist < 1.0) {
            const push = (1.0 - ellipDist) * 3.0 * alpha;
            const ux = dx / (Math.hypot(dx, dy) || 1);
            const uy = dy / (Math.hypot(dx, dy) || 1);
            a.vx = (a.vx || 0) - ux * push;
            a.vy = (a.vy || 0) - uy * push;
            b.vx = (b.vx || 0) + ux * push;
            b.vy = (b.vy || 0) + uy * push;
          }
        }
      }
    };
    (clusterAndCenterForce as unknown as { initialize: (n: SimNode[]) => void }).initialize = (
      nodes: SimNode[]
    ) => {
      simNodes = nodes;
    };

    fg.d3Force("subjectCluster", clusterAndCenterForce as unknown as never);
    fg.d3ReheatSimulation?.();
  }, [graphData]);

  const fitGraphCleanly = useCallback(() => {
    const fg = fgRef.current;
    if (!fg || graphData.nodes.length === 0) return;
    if (graphData.nodes.length === 1) {
      const n = graphData.nodes[0] as GraphNode & { x?: number; y?: number };
      fg.centerAt(n.x || 0, n.y || 0, 350);
      fg.zoom(1.15, 350);
      return;
    }
    fg.zoomToFit(350, 95);
    window.setTimeout(() => {
      const currZoom = fg.zoom();
      if (typeof currZoom === "number" && currZoom > 1.3) {
        fg.zoom(1.3, 200);
      }
    }, 370);
  }, [graphData.nodes]);

  // zoomToFit with generous padding after load and after each ingest
  useEffect(() => {
    if (graphData.nodes.length === 0) return;
    const t1 = window.setTimeout(fitGraphCleanly, 350);
    const t2 = window.setTimeout(fitGraphCleanly, 850);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [fitGraphCleanly, focusNodeId]);

  const drawBackgroundGrid = useCallback(
    (ctx: CanvasRenderingContext2D, globalScale: number) => {
      const step = 28;
      const halfW = (dims.width / globalScale) * 2;
      const halfH = (dims.height / globalScale) * 2;
      ctx.fillStyle = "rgba(31, 36, 48, 0.12)";
      const dotR = Math.max(0.7, 1.0 / globalScale);
      for (let x = -halfW; x <= halfW; x += step) {
        for (let y = -halfH; y <= halfH; y += step) {
          ctx.fillRect(x - dotR / 2, y - dotR / 2, dotR, dotR);
        }
      }
    },
    [dims.width, dims.height]
  );

  const drawNode = useCallback(
    (nodeObj: object, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const node = nodeObj as GraphNode & { x: number; y: number };
      const isSource = node.node_type === "source";
      const color = STATUS_COLORS[node.display_status] || "#8A8F98";
      const isSelected = node.id === selectedNodeId;
      const isHighlighted = highlightedNodeIds.includes(node.id);
      const radius = (isSource ? 6.5 : 9.5) / globalScale;

      if (isHighlighted) {
        const phase = (pulseTick % 30) / 30;
        const haloR = radius + (4 + phase * 7) / globalScale;
        ctx.beginPath();
        ctx.arc(node.x, node.y, haloR, 0, 2 * Math.PI);
        ctx.strokeStyle = `rgba(194, 65, 12, ${(1 - phase) * 0.8})`;
        ctx.lineWidth = 2.2 / globalScale;
        ctx.stroke();
      }

      if (isSelected) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius + 4 / globalScale, 0, 2 * Math.PI);
        ctx.strokeStyle = "#C2410C";
        ctx.lineWidth = 2.2 / globalScale;
        ctx.stroke();
      }

      // Filled circle with 2px white ring
      ctx.beginPath();
      if (isSource) {
        ctx.rect(node.x - radius, node.y - radius, radius * 2, radius * 2);
      } else {
        ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI);
      }
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2 / globalScale;
      ctx.stroke();

      // Short label ("attribute = value") rendered at true 12px screen size with paper halo
      const fontSize = 12 / globalScale;
      ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
      const text = shortNodeLabel(node);
      const labelY = node.y + radius + 14 / globalScale;

      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#F6F1E7";
      ctx.lineWidth = 4 / globalScale;
      ctx.strokeText(text, node.x, labelY);
      ctx.fillStyle = node.display_status === "REJECTED" ? "#991B1B" : "#1F2430";
      ctx.fillText(text, node.x, labelY);
    },
    [selectedNodeId, highlightedNodeIds, pulseTick]
  );

  const drawLinkLabel = useCallback(
    (linkObj: object, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const link = linkObj as GraphEdge & {
        source: { x: number; y: number };
        target: { x: number; y: number };
      };
      if (
        !link.source ||
        !link.target ||
        typeof link.source.x !== "number" ||
        typeof link.target.x !== "number"
      ) {
        return;
      }
      const midX = (link.source.x + link.target.x) / 2;
      const midY = (link.source.y + link.target.y) / 2;
      const fontSize = 10 / globalScale;
      ctx.font = `500 ${fontSize}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label = link.type === "conflicts_with" ? "conflict" : link.type;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#F6F1E7";
      ctx.lineWidth = 3.5 / globalScale;
      ctx.strokeText(label, midX, midY);
      ctx.fillStyle = EDGE_COLORS[link.type] || "#6B6F7A";
      ctx.fillText(label, midX, midY);
    },
    []
  );

  return (
    <div
      data-tour="memory-graph"
      className="paper-card relative flex h-[58vh] min-h-[520px] flex-col overflow-hidden"
    >
      {/* Top Toolbar */}
      <div className="flex items-center justify-between border-b border-rule bg-surface px-5 py-3">
        <div className="flex items-center gap-3">
          <h2 className="font-serif text-base font-semibold text-ink">
            Memory knowledge graph
          </h2>
          {graph.as_of && (
            <span className="rounded-full border border-accent/40 bg-accent-ink px-2.5 py-0.5 font-mono text-[11px] font-medium text-accent">
              As of {graph.as_of.slice(0, 10)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSources}
            className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-accent/40 ${
              includeSources
                ? "border-accent bg-accent text-accent-ink"
                : "border-ink/25 bg-surface text-ink hover:bg-surface-2"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            Sources
          </button>
          <button
            type="button"
            onClick={fitGraphCleanly}
            className="flex items-center gap-1 rounded-md border border-ink/25 bg-surface px-2.5 py-1 text-xs font-medium text-ink transition hover:bg-surface-2 focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Fit
          </button>
        </div>
      </div>

      {/* Fixed Status Color Legend */}
      <div className="pointer-events-none absolute left-4 top-14 z-10 flex flex-wrap gap-3 rounded-lg border border-rule bg-surface/95 px-3 py-1.5 text-[11px] text-ink shadow-sm">
        {[
          ["Current", "#2F7D4F"],
          ["Historical", "#8A8F98"],
          ["Rejected", "#B42318"],
          ["Disputed", "#C77700"],
          ["Needs Revalidation", "#A68A00"],
        ].map(([label, hex]) => (
          <span key={label} className="flex items-center gap-1.5 font-medium">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full border border-white shadow-sm"
              style={{ backgroundColor: hex }}
            />
            {label}
          </span>
        ))}
      </div>

      {/* Edge Legend */}
      <div className="pointer-events-none absolute bottom-3 left-4 z-10 flex gap-3.5 rounded-lg border border-rule bg-surface/95 px-3 py-1.5 text-[11px] font-medium shadow-sm">
        <span style={{ color: "#C2410C" }}>&rarr; supersedes</span>
        <span style={{ color: "#475569" }}>&rarr; depends_on</span>
        <span style={{ color: "#B42318" }}>--- conflict</span>
      </div>

      {/* Force Graph Canvas */}
      <div ref={containerRef} className="w-full flex-1 bg-paper">
        {graphData.nodes.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-ink-muted">
            Archive is empty. Click &ldquo;Load Demo&rdquo; or &ldquo;Step Through Demo&rdquo; to populate the ledger.
          </div>
        ) : (
          <ForceGraph2D
            ref={fgRef}
            width={dims.width}
            height={dims.height}
            graphData={graphData}
            backgroundColor="#F6F1E7"
            onRenderFramePre={drawBackgroundGrid}
            nodeRelSize={10}
            nodeLabel={(nodeObj) => {
              const n = nodeObj as GraphNode;
              if (n.node_type === "source") return n.label;
              const ctx = Object.entries(n.context || {})
                .map(([k, v]) => `${k}=${v}`)
                .join(", ");
              const eff =
                typeof n.effective_confidence === "number"
                  ? n.effective_confidence.toFixed(2)
                  : "—";
              return `<div style="background:#FFFDF8;color:#1F2430;border:1px solid #D9D0BE;border-radius:8px;padding:8px 10px;font-family:Inter,sans-serif;font-size:12px;max-width:260px;">
                <div style="font-weight:700;">${n.subject || ""} · ${n.attribute || ""} = ${n.value || ""}</div>
                <div style="color:#6B6F7A;margin-top:2px;">"${n.raw_text || ""}"</div>
                <div style="margin-top:4px;font-family:'JetBrains Mono',monospace;font-size:11px;">Status: ${n.display_status} · eff=${eff}${ctx ? ` · ${ctx}` : ""}</div>
              </div>`;
            }}
            nodeCanvasObject={drawNode}
            nodePointerAreaPaint={(nodeObj, color, ctx) => {
              const node = nodeObj as { x: number; y: number };
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.arc(node.x, node.y, 14, 0, 2 * Math.PI);
              ctx.fill();
            }}
            linkColor={(l) => EDGE_COLORS[(l as GraphEdge).type] || "#6B6F7A"}
            linkWidth={(l) => ((l as GraphEdge).type === "conflicts_with" ? 2.2 : 1.7)}
            linkLineDash={(l) =>
              (l as GraphEdge).type === "conflicts_with" ? [5, 4] : null
            }
            linkDirectionalArrowLength={(l) =>
              (l as GraphEdge).type === "conflicts_with" ? 0 : 6
            }
            linkDirectionalArrowRelPos={0.84}
            linkCurvature={0.14}
            linkCanvasObjectMode={() => "after"}
            linkCanvasObject={drawLinkLabel}
            onNodeClick={(nodeObj) => {
              const n = nodeObj as GraphNode;
              if (n.node_type === "memory") {
                onSelectNode(n.id);
              }
            }}
            minZoom={0.45}
            maxZoom={1.55}
            onEngineStop={fitGraphCleanly}
            cooldownTicks={90}
          />
        )}
      </div>
    </div>
  );
};
