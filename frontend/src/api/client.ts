import type {
  AskResponse,
  AuditLogEntry,
  ConflictEvent,
  DecisionResult,
  DemoStepDef,
  GraphResponse,
  HealthInfo,
  MemoryRecord,
  ProvenanceDetail,
  Source,
} from "../types/memory";

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthInfo>("/health"),

  listSources: () => request<Source[]>("/sources"),

  updateSource: (id: string, patch: { base_trust?: number; decay_half_life_days?: number }) =>
    request<Source>(`/sources/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(patch),
    }),

  listMemories: () => request<MemoryRecord[]>("/memories"),

  getProvenance: (id: string) =>
    request<ProvenanceDetail>(`/memories/${encodeURIComponent(id)}/provenance`),

  getGraph: (asOf?: string | null, includeSources = false) => {
    const params = new URLSearchParams();
    if (asOf) params.set("as_of", asOf);
    if (includeSources) params.set("include_sources", "true");
    const qs = params.toString();
    return request<GraphResponse>(`/graph${qs ? `?${qs}` : ""}`);
  },

  ingest: (payload: {
    text: string;
    source_id: string;
    timestamp?: string;
    context?: Record<string, string>;
    depends_on?: string[];
  }) =>
    request<DecisionResult>("/memories/ingest", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listConflicts: (unresolvedOnly = false) =>
    request<ConflictEvent[]>(`/conflicts?unresolved_only=${unresolvedOnly}`),

  resolveConflict: (
    conflictId: string,
    payload: { winning_memory_id: string; resolution_note?: string }
  ) =>
    request<ConflictEvent>(`/conflicts/${encodeURIComponent(conflictId)}/resolve`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  ask: (question: string, referenceDate?: string) =>
    request<AskResponse>("/ask", {
      method: "POST",
      body: JSON.stringify({ question, reference_date: referenceDate }),
    }),

  getDemoSteps: () => request<DemoStepDef[]>("/demo/steps"),

  runDemoStep: (index: number) =>
    request<{
      index: number;
      total_steps: number;
      step: number;
      label: string;
      result: DecisionResult;
    }>(`/demo/step/${index}`, { method: "POST" }),

  loadDemo: () =>
    request<{
      status: string;
      sources_count: number;
      steps_executed: number;
      steps: Array<{
        index: number;
        step: number;
        label: string;
        decision: string;
        ui_category: string;
        reason: string;
        affected_memory_ids: string[];
        flagged_dependents: DecisionResult["flagged_dependents"];
        scores: Record<string, number | boolean | string>;
        conflict_event_id: string | null;
        memory_id: string | null;
      }>;
    }>("/demo/load", { method: "POST" }),

  resetDemo: () => request<{ status: string }>("/demo/reset", { method: "POST" }),

  listAudit: () => request<AuditLogEntry[]>("/audit?limit=100"),
};
