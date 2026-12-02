"""Pydantic v2 data models for MemoryMesh."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Optional

from pydantic import BaseModel, Field, field_validator


def ensure_utc(dt: datetime) -> datetime:
    """Normalize any datetime to timezone-aware UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class MemoryStatus(str, Enum):
    CURRENT = "CURRENT"
    HISTORICAL = "HISTORICAL"
    REJECTED = "REJECTED"
    DISPUTED = "DISPUTED"
    PENDING_REVIEW = "PENDING_REVIEW"


class SourceType(str, Enum):
    SYSTEM_LOG = "system_log"
    HUMAN_ADMIN = "human_admin"
    USER_CHAT = "user_chat"
    RUMOR = "rumor"
    DOCUMENT = "document"


class DecisionType(str, Enum):
    CREATE = "CREATE"
    REINFORCE = "REINFORCE"
    COEXIST = "COEXIST"
    MODIFY = "MODIFY"
    REPLACE = "REPLACE"
    REJECT = "REJECT"
    DISPUTED = "DISPUTED"
    HISTORICAL_INSERT = "HISTORICAL_INSERT"
    RESOLVED = "RESOLVED"


class EdgeType(str, Enum):
    SUPERSEDES = "supersedes"
    DEPENDS_ON = "depends_on"
    CONFLICTS_WITH = "conflicts_with"
    SUPPORTED_BY = "supported_by"


class SourceCreate(BaseModel):
    id: Optional[str] = None
    name: str
    type: SourceType
    base_trust: float = Field(ge=0.0, le=1.0)
    decay_half_life_days: float = Field(default=90.0, gt=0.0)


class SourceUpdate(BaseModel):
    name: Optional[str] = None
    type: Optional[SourceType] = None
    base_trust: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    decay_half_life_days: Optional[float] = Field(default=None, gt=0.0)


class Source(BaseModel):
    id: str
    name: str
    type: SourceType
    base_trust: float = Field(ge=0.0, le=1.0)
    decay_half_life_days: float = Field(gt=0.0)
    created_at: datetime


class ProvenanceEntry(BaseModel):
    id: str
    memory_id: str
    source_id: str
    source_name: Optional[str] = None
    source_type: Optional[SourceType] = None
    base_trust: float = Field(ge=0.0, le=1.0)
    fact_confidence: float = Field(ge=0.0, le=1.0)
    effective_confidence: Optional[float] = None
    timestamp: datetime
    raw_text: str
    action: str = "ASSERTED"


class MemoryRecord(BaseModel):
    id: str
    subject: str
    attribute: str
    value: str
    raw_text: str
    valid_from: datetime
    valid_to: Optional[datetime] = None
    recorded_at: datetime
    status: MemoryStatus
    source_id: str
    confidence: float = Field(ge=0.0, le=1.0)
    effective_confidence: Optional[float] = None
    context: dict[str, str] = Field(default_factory=dict)
    supersedes_id: Optional[str] = None
    depends_on: list[str] = Field(default_factory=list)
    needs_revalidation: bool = False
    revalidation_reason: Optional[str] = None
    provenance: list[ProvenanceEntry] = Field(default_factory=list)

    @property
    def display_status(self) -> str:
        if self.needs_revalidation and self.status == MemoryStatus.CURRENT:
            return "NEEDS_REVALIDATION"
        return self.status.value


class ConflictEvent(BaseModel):
    id: str
    new_memory_id: Optional[str] = None
    existing_memory_id: Optional[str] = None
    decision: DecisionType
    reason: str
    scores: dict[str, Any] = Field(default_factory=dict)
    resolved: bool = False
    winning_memory_id: Optional[str] = None
    resolution_note: Optional[str] = None
    timestamp: datetime


class AuditLogEntry(BaseModel):
    id: str
    event_type: str
    decision: Optional[str] = None
    reason: str
    scores: dict[str, Any] = Field(default_factory=dict)
    affected_memory_ids: list[str] = Field(default_factory=list)
    actor: Optional[str] = None
    timestamp: datetime


class IngestRequest(BaseModel):
    text: Optional[str] = None
    subject: Optional[str] = None
    attribute: Optional[str] = None
    value: Optional[str] = None
    source_id: str
    timestamp: Optional[datetime | str] = None
    reference_date: Optional[datetime | str] = None
    valid_to: Optional[datetime | str] = None
    context: dict[str, str] = Field(default_factory=dict)
    confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    depends_on: list[str] = Field(default_factory=list)
    depends_on_refs: list[dict[str, str]] = Field(default_factory=list)

    @field_validator("context", mode="before")
    @classmethod
    def normalize_context(cls, v: Any) -> dict[str, str]:
        if v is None:
            return {}
        return {str(k).strip().lower(): str(val).strip().lower() for k, val in dict(v).items()}


class BatchIngestRequest(BaseModel):
    items: list[IngestRequest]


class DecisionResult(BaseModel):
    decision: DecisionType
    ui_category: str
    reason: str
    explanation: str
    scores: dict[str, Any] = Field(default_factory=dict)
    affected_memory_ids: list[str] = Field(default_factory=list)
    primary_memory: Optional[MemoryRecord] = None
    flagged_dependents: list[dict[str, Any]] = Field(default_factory=list)
    conflict_event_id: Optional[str] = None
    extracted_fact: dict[str, Any] = Field(default_factory=dict)


class ConflictResolveRequest(BaseModel):
    winning_memory_id: str
    resolution_note: Optional[str] = None
    resolved_by: str = "human_reviewer"


class AskRequest(BaseModel):
    question: str
    reference_date: Optional[datetime | str] = None
    context: Optional[dict[str, str]] = None


class AskResponse(BaseModel):
    question: str
    answer: str
    confidence: float
    explanation: str
    intent: dict[str, Any] = Field(default_factory=dict)
    memories_used: list[MemoryRecord] = Field(default_factory=list)


class GraphNode(BaseModel):
    id: str
    label: str
    node_type: str  # "memory" | "source"
    status: str
    display_status: str
    subject: Optional[str] = None
    attribute: Optional[str] = None
    value: Optional[str] = None
    confidence: Optional[float] = None
    effective_confidence: Optional[float] = None
    context: dict[str, str] = Field(default_factory=dict)
    valid_from: Optional[datetime] = None
    valid_to: Optional[datetime] = None
    needs_revalidation: bool = False
    revalidation_reason: Optional[str] = None
    source_id: Optional[str] = None
    raw_text: Optional[str] = None


class GraphEdge(BaseModel):
    id: str
    source: str
    target: str
    type: EdgeType
    label: str


class GraphResponse(BaseModel):
    nodes: list[GraphNode]
    edges: list[GraphEdge]
    as_of: Optional[datetime] = None
