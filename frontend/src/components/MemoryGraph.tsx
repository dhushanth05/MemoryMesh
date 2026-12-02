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
  CURRENT: "#22c55e",
  HISTORICAL: "#64748b",
  REJECTED: "#ef4444",
  DISPUTED: "#f97316",
  PENDING_REVIEW: "#f97316",
  NEEDS_REVALIDATION: "#eab308",
  SOURCE: "#38bdf8",
};

const EDGE_COLORS: Record<string, string> = {
  supersedes: "#a855f7",
  depends_on: "#06b6d4",
  conflicts_with: "#f97316",
  supported_by: "#475569",
};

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
  const [dims, setDims] = useState({ width: 680, height: 420 });
  const [pulseTick, setPulseTick] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(320, Math.floor(entry.contentRect.width));
        const h = Math.max(340, Math.floor(entry.contentRect.height));
        setDims({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Subtle animation loop while highlighted nodes exist so state changes visually pulse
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

  // Configure generous repulsion & link distance so labels never crowd
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;
    const charge = fg.d3Force("charge") as
      | { strength?: (s: number) => void }
      | undefined;
    if (charge?.strength) charge.strength(-420);
    const link = fg.d3Force("link") as
      | { distance?: (d: number) => void }
      | undefined;
    if (link?.distance) link.distance(115);
    fg.d3ReheatSimulation?.();
  }, [graphData.nodes.length]);

  // Auto-focus on the node that just changed, or fit all when many nodes load
  useEffect(() => {
    if (!fgRef.current) return;
    const timer = window.setTimeout(() => {
      if (focusNodeId && graphData.nodes.length <= 6) {
        const target = graphData.nodes.find((n) => n.id === focusNodeId) as
          | (GraphNode & { x?: number; y?: number })
          | undefined;
        if (target && typeof target.x === "number" && typeof target.y === "number") {
          fgRef.current?.centerAt(target.x, target.y, 500);
          fgRef.current?.zoom(1.35, 500);
          return;
        }
      }
      if (graphData.nodes.length > 0) {
        fgRef.current?.zoomToFit(450, 80);
      }
    }, 550);
    return () => window.clearTimeout(timer);
  }, [focusNodeId, graphData]);

  const drawNode = useCallback(
    (nodeObj: object, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const node = nodeObj as GraphNode & { x: number; y: number };
      const isSource = node.node_type === "source";
      const color = STATUS_COLORS[node.display_status] || "#94a3b8";
      const isSelected = node.id === selectedNodeId;
      const isHighlighted = highlightedNodeIds.includes(node.id);
      const radius = isSource ? 6 : 9;

      // Animated halo for recently changed nodes
      if (isHighlighted) {
        const phase = (pulseTick % 30) / 30;
        const haloR = radius + 4 + phase * 8;
        ctx.beginPath();
        ctx.arc(node.x, node.y, haloR, 0, 2 * Math.PI);
        ctx.strokeStyle = `rgba(56, 189, 248, ${(1 - phase) * 0.85})`;
        ctx.lineWidth = 2 / globalScale;
        ctx.stroke();
      }

      if (isSelected) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius + 3.5, 0, 2 * Math.PI);
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 2 / globalScale;
        ctx.stroke();
      }

      ctx.beginPath();
      if (isSource) {
        ctx.rect(node.x - radius, node.y - radius, radius * 2, radius * 2);
      } else {
        ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI);
      }
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.5 / globalScale;
      ctx.stroke();

      // Label
      const fontSize = Math.max(3.5, 10.5 / Math.sqrt(globalScale));
      ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
      const text = node.label;
      const textWidth = ctx.measureText(text).width;
      const padX = 3 / globalScale;
      const padY = 1.5 / globalScale;
      const labelY = node.y + radius + fontSize + 2;

      ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
      ctx.fillRect(
        node.x - textWidth / 2 - padX,
        labelY - fontSize + padY,
        textWidth + padX * 2,
        fontSize + padY * 2
      );
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillStyle = node.display_status === "REJECTED" ? "#fca5a5" : "#e2e8f0";
      ctx.fillText(text, node.x, labelY + padY * 2);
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
      const fontSize = Math.max(3, 8.5 / Math.sqrt(globalScale));
      ctx.font = `500 ${fontSize}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label = link.type === "conflicts_with" ? "conflict" : link.type;
      const w = ctx.measureText(label).width;
      ctx.fillStyle = "rgba(2, 6, 23, 0.78)";
      ctx.fillRect(midX - w / 2 - 2, midY - fontSize / 2 - 1, w + 4, fontSize + 2);
      ctx.fillStyle = EDGE_COLORS[link.type] || "#94a3b8";
      ctx.fillText(label, midX, midY);
    },
    []
  );

  return (
    <div className="relative flex h-[430px] flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950 shadow-lg">
      {/* Top Toolbar */}
      <div className="flex items-center justify-between border-b border-slate-800/80 bg-slate-900/70 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Memory Knowledge Graph
          </h2>
          {graph.as_of && (
            <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
              Time-Travel: {graph.as_of.slice(0, 10)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleSources}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition ${
              includeSources
                ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
                : "border-slate-700 bg-slate-800 text-slate-400 hover:text-slate-200"
            }`}
          >
            <Eye className="h-3 w-3" />
            Sources
          </button>
          <button
            type="button"
            onClick={() => fgRef.current?.zoomToFit(450, 80)}
            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
          >
            <Maximize2 className="h-3 w-3" />
            Fit
          </button>
        </div>
      </div>

      {/* Fixed Color Legend */}
      <div className="pointer-events-none absolute left-3 top-12 z-10 flex flex-wrap gap-1.5 rounded-lg border border-slate-800/90 bg-slate-900/90 px-2.5 py-1.5 text-[10px] backdrop-blur">
        {[
          ["CURRENT", "#22c55e"],
          ["HISTORICAL", "#64748b"],
          ["REJECTED", "#ef4444"],
          ["DISPUTED", "#f97316"],
          ["NEEDS_REVALIDATION", "#eab308"],
        ].map(([label, hex]) => (
          <span key={label} className="flex items-center gap-1 text-slate-300">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: hex }}
            />
            {label}
          </span>
        ))}
      </div>

      {/* Edge Legend */}
      <div className="pointer-events-none absolute bottom-2.5 left-3 z-10 flex gap-3 rounded-lg border border-slate-800/90 bg-slate-900/90 px-2.5 py-1 text-[10px] backdrop-blur">
        <span className="text-purple-400">--&gt; supersedes</span>
        <span className="text-cyan-400">--&gt; depends_on</span>
        <span className="text-orange-400">--&gt; conflict</span>
      </div>

      {/* Force Graph Canvas */}
      <div ref={containerRef} className="flex-1 w-full">
        {graphData.nodes.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-500">
            No memories stored yet. Click "Load Demo" or "Step Through Demo" to begin.
          </div>
        ) : (
          <ForceGraph2D
            ref={fgRef}
            width={dims.width}
            height={dims.height}
            graphData={graphData}
            backgroundColor="#020617"
            nodeRelSize={7}
            nodeCanvasObject={drawNode}
            nodePointerAreaPaint={(nodeObj, color, ctx) => {
              const node = nodeObj as { x: number; y: number };
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.arc(node.x, node.y, 12, 0, 2 * Math.PI);
              ctx.fill();
            }}
            linkColor={(l) => EDGE_COLORS[(l as GraphEdge).type] || "#475569"}
            linkWidth={(l) => ((l as GraphEdge).type === "conflicts_with" ? 2.2 : 1.6)}
            linkLineDash={(l) =>
              (l as GraphEdge).type === "supersedes" ||
              (l as GraphEdge).type === "conflicts_with"
                ? [5, 3]
                : null
            }
            linkDirectionalArrowLength={5}
            linkDirectionalArrowRelPos={0.85}
            linkCurvature={0.12}
            linkCanvasObjectMode={() => "after"}
            linkCanvasObject={drawLinkLabel}
            onNodeClick={(nodeObj) => {
              const n = nodeObj as GraphNode;
              if (n.node_type === "memory") {
                onSelectNode(n.id);
              }
            }}
            cooldownTicks={80}
          />
        )}
      </div>
    </div>
  );
};
