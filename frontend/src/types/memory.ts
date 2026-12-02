export type MemoryStatus =
  | "CURRENT"
  | "HISTORICAL"
  | "REJECTED"
  | "DISPUTED"
  | "PENDING_REVIEW";

export type SourceType =
  | "system_log"
  | "human_admin"
  | "user_chat"
  | "rumor"
  | "document";

export type DecisionType =
  | "CREATE"
  | "REINFORCE"
  | "COEXIST"
  | "MODIFY"
  | "REPLACE"
  | "REJECT"
  | "DISPUTED"
  | "HISTORICAL_INSERT"
  | "RESOLVED";

export type EdgeType =
  | "supersedes"
  | "depends_on"
  | "conflicts_with"
  | "supported_by";

export interface Source {
  id: string;
  name: string;
  type: SourceType;
  base_trust: number;
  decay_half_life_days: number;
  created_at: string;
}

export interface ProvenanceEntry {
  id: string;
  memory_id: string;
  source_id: string;
  source_name?: string;
  source_type?: SourceType;
  base_trust: number;
  fact_confidence: number;
  effective_confidence?: number;
  timestamp: string;
  raw_text: string;
  action: string;
}

export interface MemoryRecord {
  id: string;
  subject: string;
  attribute: string;
  value: string;
  raw_text: string;
  valid_from: string;
  valid_to: string | null;
  recorded_at: string;
  status: MemoryStatus;
  source_id: string;
  confidence: number;
  effective_confidence?: number;
  context: Record<string, string>;
  supersedes_id: string | null;
  depends_on: string[];
  needs_revalidation: boolean;
  revalidation_reason: string | null;
  provenance: ProvenanceEntry[];
}

export interface ConflictEvent {
  id: string;
  new_memory_id: string | null;
  existing_memory_id: string | null;
  decision: DecisionType;
  reason: string;
  scores: Record<string, unknown>;
  resolved: boolean;
  winning_memory_id: string | null;
  resolution_note: string | null;
  timestamp: string;
}

export interface DecisionResult {
  decision: DecisionType;
  ui_category: string;
  reason: string;
  explanation: string;
  scores: Record<string, number | boolean | string>;
  affected_memory_ids: string[];
  primary_memory: MemoryRecord | null;
  flagged_dependents: Array<{
    memory_id: string;
    subject: string;
    attribute: string;
    value: string;
    reason: string;
  }>;
  conflict_event_id: string | null;
  extracted_fact: Record<string, unknown>;
}

export interface GraphNode {
  id: string;
  label: string;
  node_type: "memory" | "source";
  status: string;
  display_status: string;
  subject?: string;
  attribute?: string;
  value?: string;
  confidence?: number;
  effective_confidence?: number;
  context: Record<string, string>;
  valid_from?: string;
  valid_to?: string | null;
  needs_revalidation: boolean;
  revalidation_reason?: string | null;
  source_id?: string;
  raw_text?: string;
  x?: number;
  y?: number;
}

export interface GraphEdge {
  id: string;
  source: string | GraphNode;
  target: string | GraphNode;
  type: EdgeType;
  label: string;
}

export interface GraphResponse {
  nodes: GraphNode[];
  edges: GraphEdge[];
  as_of: string | null;
}

export interface AskResponse {
  question: string;
  answer: string;
  confidence: number;
  explanation: string;
  intent: Record<string, unknown>;
  memories_used: MemoryRecord[];
}

export interface ProvenanceDetail {
  memory: MemoryRecord;
  provenance: ProvenanceEntry[];
  supersession_chain: Array<{
    id: string;
    value: string;
    status: string;
    valid_from: string;
    valid_to: string | null;
    source_id: string;
  }>;
  conflicts: ConflictEvent[];
}

export interface DemoStepDef {
  index: number;
  step: number;
  label: string;
  expected: string;
  request: {
    text: string;
    source_id: string;
    timestamp: string;
    context?: Record<string, string>;
  };
}

export interface AuditLogEntry {
  id: string;
  event_type: string;
  decision: string | null;
  reason: string;
  scores: Record<string, unknown>;
  affected_memory_ids: string[];
  actor: string | null;
  timestamp: string;
}

export interface HealthInfo {
  status: string;
  llm_extractor_enabled: boolean;
  dispute_margin: number;
}
