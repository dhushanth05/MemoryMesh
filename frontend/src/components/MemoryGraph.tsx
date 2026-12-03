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
  timelineExpanded: boolean;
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

function isPriorityLabelNode(
  node: GraphNode,
  selectedId: string | null,
  hoveredId: string | null,
  highlightedIds: string[]
): boolean {
  if (
    node.id === selectedId ||
    node.id === hoveredId ||
    highlightedIds.includes(node.id)
  ) {
    return true;
  }
  return (
    node.display_status === "CURRENT" ||
    node.display_status === "DISPUTED" ||
    node.display_status === "PENDING_REVIEW" ||
    node.display_status === "REJECTED" ||
    node.display_status === "NEEDS_REVALIDATION"
  );
}

type CurvedEdge = GraphEdge & {
  source: string;
  target: string;
  _curve: number;
};

export const MemoryGraph: React.FC<MemoryGraphProps> = ({
  graph,
  selectedNodeId,
  focusNodeId,
  highlightedNodeIds,
  includeSources,
  timelineExpanded,
  onToggleSources,
  onSelectNode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fgRef = useRef<ForceGraphMethods | undefined>(undefined);
  const [dims, setDims] = useState({ width: 720, height: 480 });
  const [pulseTick, setPulseTick] = useState(0);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const hiddenLabelIdsRef = useRef<Set<string>>(new Set());

  const graphData = useMemo(() => {
    const rawLinks = graph.edges.map((e) => ({
      ...e,
      source: typeof e.source === "string" ? e.source : e.source.id,
      target: typeof e.target === "string" ? e.target : e.target.id,
    }));

    // Assign distinct signed curvatures when multiple edges overlap between the same node pair
    const pairCounts = new Map<string, number>();
    for (const l of rawLinks) {
      const pairKey = [l.source, l.target].sort().join("::");
      pairCounts.set(pairKey, (pairCounts.get(pairKey) || 0) + 1);
    }
    const pairSeen = new Map<string, number>();
    const curvedLinks: CurvedEdge[] = rawLinks.map((l) => {
      const pairKey = [l.source, l.target].sort().join("::");
      const total = pairCounts.get(pairKey) || 1;
      const idx = pairSeen.get(pairKey) || 0;
      pairSeen.set(pairKey, idx + 1);
      let curve = 0.14;
      if (total > 1) {
        const offsets = [0.28, -0.28, 0.48, -0.48];
        curve = offsets[idx % offsets.length];
        // Flip sign if edge direction is reversed relative to sorted pair so curves fan out
        if (l.source > l.target) curve = -curve;
      }
      return { ...l, _curve: curve };
    });

    return {
      nodes: graph.nodes.map((n) => ({ ...n })),
      links: curvedLinks,
    };
  }, [graph]);

  const fitGraphCleanly = useCallback(() => {
    const fg = fgRef.current;
    if (!fg || graphData.nodes.length === 0) return;
    if (graphData.nodes.length === 1) {
      const n = graphData.nodes[0] as GraphNode & { x?: number; y?: number };
      fg.centerAt(n.x || 0, n.y || 0, 320);
      fg.zoom(1.75, 320);
      return;
    }
    fg.zoomToFit(320, 75);
    window.setTimeout(() => {
      const currZoom = fg.zoom();
      if (typeof currZoom === "number" && currZoom > 2.15) {
        fg.zoom(2.15, 180);
      }
    }, 340);
  }, [graphData.nodes]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, Math.floor(entry.contentRect.width));
        const h = Math.max(240, Math.floor(entry.contentRect.height));
        setDims((prev) => {
          if (prev.width === w && prev.height === h) return prev;
          return { width: w, height: h };
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (graphData.nodes.length === 0) return;
    const t = window.setTimeout(fitGraphCleanly, 180);
    return () => window.clearTimeout(t);
  }, [
    dims.width,
    dims.height,
    timelineExpanded,
    fitGraphCleanly,
    graphData.nodes.length,
  ]);

  useEffect(() => {
    if (highlightedNodeIds.length === 0) return;
    const id = window.setInterval(() => {
      setPulseTick((t) => (t + 1) % 60);
    }, 60);
    return () => window.clearInterval(id);
  }, [highlightedNodeIds]);

  // Spacious force layout: wider charge & links, subject clustering with cluster separation,
  // label-width-aware collision avoidance, and radial cap from center
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;

    const charge = fg.d3Force("charge") as
      | { strength?: (s: number) => void }
      | undefined;
    if (charge?.strength) charge.strength(-480);

    const link = fg.d3Force("link") as
      | { distance?: (d: number) => void }
      | undefined;
    if (link?.distance) link.distance(130);

    type SimNode = GraphNode & { x?: number; y?: number; vx?: number; vy?: number };
    let simNodes: SimNode[] = [];
    const maxRadiusFromCenter = 310;

    const clusterAndCollideForce = (alpha: number) => {
      const centroids = new Map<string, { x: number; y: number; count: number }>();

      for (const n of simNodes) {
        if (typeof n.x !== "number" || typeof n.y !== "number") continue;
        // Gentle center pull so disconnected clusters don't drift away
        n.vx = (n.vx || 0) - n.x * 0.085 * alpha;
        n.vy = (n.vy || 0) - n.y * 0.085 * alpha;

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

      // 1) Pull nodes of the same subject softly toward their subject centroid
      for (const n of simNodes) {
        if (typeof n.x !== "number" || typeof n.y !== "number") continue;
        const subj = (n.subject || "source").toLowerCase();
        const c = centroids.get(subj);
        if (c && c.count > 1) {
          const cx = c.x / c.count;
          const cy = c.y / c.count;
          n.vx = (n.vx || 0) + (cx - n.x) * 0.08 * alpha;
          n.vy = (n.vy || 0) + (cy - n.y) * 0.08 * alpha;
        }
      }

      // 2) Keep distinct subject clusters visibly separated
      const subjKeys = Array.from(centroids.keys());
      for (let i = 0; i < subjKeys.length; i++) {
        for (let j = i + 1; j < subjKeys.length; j++) {
          const cA = centroids.get(subjKeys[i])!;
          const cB = centroids.get(subjKeys[j])!;
          const ax = cA.x / cA.count;
          const ay = cA.y / cA.count;
          const bx = cB.x / cB.count;
          const by = cB.y / cB.count;
          const dx = bx - ax;
          const dy = by - ay;
          const dist = Math.hypot(dx, dy) || 1;
          const minClusterSep = 200;
          if (dist < minClusterSep) {
            const push = ((minClusterSep - dist) / minClusterSep) * 2.2 * alpha;
            const ux = dx / dist;
            const uy = dy / dist;
            for (const n of simNodes) {
              const s = (n.subject || "source").toLowerCase();
              if (s === subjKeys[i]) {
                n.vx = (n.vx || 0) - ux * push;
                n.vy = (n.vy || 0) - uy * push;
              } else if (s === subjKeys[j]) {
                n.vx = (n.vx || 0) + ux * push;
                n.vy = (n.vy || 0) + uy * push;
              }
            }
          }
        }
      }

      // 3) Label-width-aware pairwise collision radius so labels never overlap
      for (let i = 0; i < simNodes.length; i++) {
        const a = simNodes[i];
        if (typeof a.x !== "number" || typeof a.y !== "number") continue;
        const wA = Math.max(95, shortNodeLabel(a).length * 7.2 + 24);
        for (let j = i + 1; j < simNodes.length; j++) {
          const b = simNodes[j];
          if (typeof b.x !== "number" || typeof b.y !== "number") continue;
          const wB = Math.max(95, shortNodeLabel(b).length * 7.2 + 24);
          const minRx = (wA + wB) * 0.56;
          const minRy = 64;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const nx = dx / minRx;
          const ny = dy / minRy;
          const ellipDist = Math.hypot(nx, ny) || 0.01;
          if (ellipDist < 1.0) {
            const push = (1.0 - ellipDist) * 4.2 * alpha;
            const dist = Math.hypot(dx, dy) || 1;
            const ux = dx / dist;
            const uy = dy / dist;
            a.vx = (a.vx || 0) - ux * push;
            a.vy = (a.vy || 0) - uy * push;
            b.vx = (b.vx || 0) + ux * push;
            b.vy = (b.vy || 0) + uy * push;
          }
        }
      }
    };
    (
      clusterAndCollideForce as unknown as { initialize: (n: SimNode[]) => void }
    ).initialize = (nodes: SimNode[]) => {
      simNodes = nodes;
    };

    fg.d3Force("subjectCluster", clusterAndCollideForce as unknown as never);
    fg.d3ReheatSimulation?.();
  }, [graphData]);

  useEffect(() => {
    if (graphData.nodes.length === 0) return;
    const t1 = window.setTimeout(fitGraphCleanly, 340);
    const t2 = window.setTimeout(fitGraphCleanly, 880);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [fitGraphCleanly, focusNodeId]);

  const drawBackgroundAndComputeCollisions = useCallback(
    (ctx: CanvasRenderingContext2D, globalScale: number) => {
      // Faint paper dot grid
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

      const fontSize = 12 / globalScale;
      ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
      const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      const hidden = new Set<string>();

      const sorted = [...graphData.nodes].sort((a, b) => {
        const pa = isPriorityLabelNode(
          a,
          selectedNodeId,
          hoveredNodeId,
          highlightedNodeIds
        )
          ? 0
          : 1;
        const pb = isPriorityLabelNode(
          b,
          selectedNodeId,
          hoveredNodeId,
          highlightedNodeIds
        )
          ? 0
          : 1;
        return pa - pb;
      });

      const boxH = 16 / globalScale;
      for (const n of sorted) {
        const nx = (n as GraphNode & { x?: number }).x;
        const ny = (n as GraphNode & { y?: number }).y;
        if (typeof nx !== "number" || typeof ny !== "number") continue;

        const isPriority = isPriorityLabelNode(
          n,
          selectedNodeId,
          hoveredNodeId,
          highlightedNodeIds
        );
        const text = shortNodeLabel(n);
        const textW = ctx.measureText(text).width + 10 / globalScale;
        const radius = (n.node_type === "source" ? 6.5 : 9.5) / globalScale;
        const labelBottom = ny + radius + 15 / globalScale;
        const box = {
          x1: nx - textW / 2,
          x2: nx + textW / 2,
          y1: labelBottom - boxH,
          y2: labelBottom,
        };

        if (!isPriority) {
          const collides = placed.some(
            (p) =>
              box.x1 < p.x2 &&
              box.x2 > p.x1 &&
              box.y1 < p.y2 &&
              box.y2 > p.y1
          );
          if (collides) {
            hidden.add(n.id);
            continue;
          }
        }
        placed.push(box);
      }

      hiddenLabelIdsRef.current = hidden;
    },
    [
      dims.width,
      dims.height,
      graphData.nodes,
      selectedNodeId,
      hoveredNodeId,
      highlightedNodeIds,
    ]
  );

  const drawNode = useCallback(
    (nodeObj: object, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const node = nodeObj as GraphNode & { x: number; y: number };
      const isSource = node.node_type === "source";
      const color = STATUS_COLORS[node.display_status] || "#8A8F98";
      const isSelected = node.id === selectedNodeId;
      const isHovered = node.id === hoveredNodeId;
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

      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius + 4 / globalScale, 0, 2 * Math.PI);
        ctx.strokeStyle = "#C2410C";
        ctx.lineWidth = 2.2 / globalScale;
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
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2 / globalScale;
      ctx.stroke();

      if (hiddenLabelIdsRef.current.has(node.id)) {
        return;
      }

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
    [selectedNodeId, hoveredNodeId, highlightedNodeIds, pulseTick]
  );

  const drawLinkLabel = useCallback(
    (linkObj: object, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const link = linkObj as CurvedEdge & {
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
      const dx = link.target.x - link.source.x;
      const dy = link.target.y - link.source.y;
      const curve = link._curve ?? 0.14;
      // Offset midpoint perpendicular to edge along quadratic Bezier curve
      const midX = (link.source.x + link.target.x) / 2 - dy * (curve * 0.5);
      const midY = (link.source.y + link.target.y) / 2 + dx * (curve * 0.5);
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
      className="paper-card flex min-h-[380px] flex-1 flex-col overflow-hidden lg:min-h-0"
    >
      {/* Top Toolbar */}
      <div className="flex shrink-0 items-center justify-between border-b border-rule bg-surface px-4 py-2.5">
        <div className="flex items-center gap-2.5">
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

      {/* Collapsed Chip Legend Bar Above Canvas */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-rule bg-surface-2/50 px-4 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-3 text-ink">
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
        <div className="flex items-center gap-3 font-medium">
          <span style={{ color: "#C2410C" }}>&rarr; supersedes</span>
          <span style={{ color: "#475569" }}>&rarr; depends_on</span>
          <span style={{ color: "#B42318" }}>--- conflict</span>
        </div>
      </div>

      {/* Force Graph Canvas */}
      <div ref={containerRef} className="min-h-0 w-full flex-1 bg-paper">
        {graphData.nodes.length === 0 ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs text-ink-muted">
            Archive is empty. Click &ldquo;Load Demo&rdquo; or &ldquo;Step Through Demo&rdquo; in the top bar to populate the ledger.
          </div>
        ) : (
          <ForceGraph2D
            ref={fgRef}
            width={dims.width}
            height={dims.height}
            graphData={graphData}
            backgroundColor="#F6F1E7"
            onRenderFramePre={drawBackgroundAndComputeCollisions}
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
            onNodeHover={(nodeObj) => {
              const n = nodeObj as GraphNode | null;
              setHoveredNodeId(n ? n.id : null);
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
            linkCurvature={(l) => (l as CurvedEdge)._curve ?? 0.14}
            linkCanvasObjectMode={() => "after"}
            linkCanvasObject={drawLinkLabel}
            onNodeClick={(nodeObj) => {
              const n = nodeObj as GraphNode;
              if (n.node_type === "memory") {
                onSelectNode(n.id);
              }
            }}
            minZoom={0.45}
            maxZoom={2.2}
            onEngineStop={fitGraphCleanly}
            cooldownTicks={110}
          />
        )}
      </div>
    </div>
  );
};
