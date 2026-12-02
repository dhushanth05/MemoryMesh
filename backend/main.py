"""FastAPI application for MemoryMesh: Conflict-Aware Long-Term AI Memory."""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from backend.confidence import compute_memory_effective_confidence
from backend.config import EngineConfig, get_config
from backend.database import Database, new_id
from backend.demo import execute_demo_step, get_demo_steps, load_demo_scenario, seed_demo_sources
from backend.engine import MemoryEngine
from backend.models import (
    AskRequest,
    AskResponse,
    AuditLogEntry,
    BatchIngestRequest,
    ConflictEvent,
    ConflictResolveRequest,
    DecisionResult,
    EdgeType,
    GraphEdge,
    GraphNode,
    GraphResponse,
    IngestRequest,
    MemoryRecord,
    MemoryStatus,
    Source,
    SourceCreate,
    SourceUpdate,
    ensure_utc,
)
from backend.retrieval import ask_memory, parse_context_param, query_memories
from backend.temporal import is_valid_at, parse_timestamp

_config: EngineConfig = get_config()
_db: Database = Database(_config.db_path)


@asynccontextmanager
async def lifespan(_: FastAPI):
    if not _db.list_sources():
        seed_demo_sources(_db)
    yield


app = FastAPI(
    title="MemoryMesh: Conflict-Aware Long-Term AI Memory",
    version="1.0.0",
    description="Deterministic conflict-aware AI memory with temporal reasoning, provenance, and dependency propagation.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "*",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db() -> Database:
    return _db


def get_engine_config() -> EngineConfig:
    return _config


def get_engine(
    db: Database = Depends(get_db),
    cfg: EngineConfig = Depends(get_engine_config),
) -> MemoryEngine:
    return MemoryEngine(db, cfg)


def _enrich_memory(
    mem: MemoryRecord, db: Database, cfg: EngineConfig, eval_time: Optional[datetime] = None
) -> MemoryRecord:
    sources = {s.id: s for s in db.list_sources()}
    et = eval_time or datetime.now(timezone.utc)
    eff, _ = compute_memory_effective_confidence(mem, sources, et, cfg)
    mem.effective_confidence = eff
    return mem


@app.get("/health")
def health(cfg: EngineConfig = Depends(get_engine_config)) -> dict[str, Any]:
    return {
        "status": "ok",
        "llm_extractor_enabled": bool(cfg.gemini_api_key),
        "dispute_margin": cfg.dispute_margin,
    }


# ---------- Ingest ----------
@app.post("/memories/ingest", response_model=DecisionResult)
def ingest_memory(
    req: IngestRequest,
    engine: MemoryEngine = Depends(get_engine),
) -> DecisionResult:
    try:
        return engine.ingest(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/memories/ingest-batch", response_model=list[DecisionResult])
def ingest_batch(
    req: BatchIngestRequest,
    engine: MemoryEngine = Depends(get_engine),
) -> list[DecisionResult]:
    results: list[DecisionResult] = []
    for item in req.items:
        try:
            results.append(engine.ingest(item))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return results


# ---------- Memories ----------
@app.get("/memories", response_model=list[MemoryRecord])
def list_memories(
    subject: Optional[str] = None,
    attribute: Optional[str] = None,
    status: Optional[str] = None,
    needs_revalidation: Optional[bool] = None,
    db: Database = Depends(get_db),
    cfg: EngineConfig = Depends(get_engine_config),
) -> list[MemoryRecord]:
    mems = db.list_memories(
        subject=subject,
        attribute=attribute,
        status=status,
        needs_revalidation=needs_revalidation,
    )
    return [_enrich_memory(m, db, cfg) for m in mems]


@app.get("/memories/{memory_id}", response_model=MemoryRecord)
def get_memory(
    memory_id: str,
    db: Database = Depends(get_db),
    cfg: EngineConfig = Depends(get_engine_config),
) -> MemoryRecord:
    mem = db.get_memory(memory_id)
    if not mem:
        raise HTTPException(status_code=404, detail="Memory not found")
    return _enrich_memory(mem, db, cfg)


@app.get("/memories/{memory_id}/provenance")
def get_memory_provenance(
    memory_id: str,
    db: Database = Depends(get_db),
    cfg: EngineConfig = Depends(get_engine_config),
) -> dict[str, Any]:
    mem = db.get_memory(memory_id)
    if not mem:
        raise HTTPException(status_code=404, detail="Memory not found")
    mem = _enrich_memory(mem, db, cfg)

    # Walk supersession chain backwards
    supersession_chain: list[dict[str, Any]] = []
    cursor_id = mem.supersedes_id
    visited = {mem.id}
    while cursor_id and cursor_id not in visited:
        visited.add(cursor_id)
        prev = db.get_memory(cursor_id)
        if not prev:
            break
        supersession_chain.append(
            {
                "id": prev.id,
                "value": prev.value,
                "status": prev.status.value,
                "valid_from": prev.valid_from,
                "valid_to": prev.valid_to,
                "source_id": prev.source_id,
            }
        )
        cursor_id = prev.supersedes_id

    related_conflicts = [
        c
        for c in db.list_conflicts()
        if c.new_memory_id == memory_id or c.existing_memory_id == memory_id
    ]
    return {
        "memory": mem,
        "provenance": mem.provenance,
        "supersession_chain": supersession_chain,
        "conflicts": related_conflicts,
    }


@app.get("/memories/{memory_id}/history", response_model=list[MemoryRecord])
def get_memory_history(
    memory_id: str,
    include_rejected: bool = False,
    db: Database = Depends(get_db),
    cfg: EngineConfig = Depends(get_engine_config),
) -> list[MemoryRecord]:
    mem = db.get_memory(memory_id)
    if not mem:
        raise HTTPException(status_code=404, detail="Memory not found")
    same_pair = db.find_by_subject_attribute(mem.subject, mem.attribute)
    same_ctx = [
        m
        for m in same_pair
        if m.context == mem.context and (include_rejected or m.status != MemoryStatus.REJECTED)
    ]
    same_ctx.sort(key=lambda m: ensure_utc(m.valid_from))
    return [_enrich_memory(m, db, cfg) for m in same_ctx]


# ---------- Graph ----------
@app.get("/graph", response_model=GraphResponse)
def get_graph(
    as_of: Optional[str] = None,
    include_sources: bool = False,
    db: Database = Depends(get_db),
    cfg: EngineConfig = Depends(get_engine_config),
) -> GraphResponse:
    as_of_dt = parse_timestamp(as_of, None) if as_of else None
    eval_dt = as_of_dt or datetime.now(timezone.utc)
    memories = db.list_memories()
    sources = {s.id: s for s in db.list_sources()}

    nodes: list[GraphNode] = []
    edges: list[GraphEdge] = []
    seen_mem_ids: set[str] = set()

    for m in memories:
        _enrich_memory(m, db, cfg, eval_time=eval_dt)
        # In time-travel mode, adjust status display relative to `as_of_dt`
        effective_status = m.status.value
        if as_of_dt is not None:
            if m.status == MemoryStatus.REJECTED:
                effective_status = MemoryStatus.REJECTED.value
            elif ensure_utc(m.valid_from) > as_of_dt:
                # Not yet recorded/valid at as_of_dt: skip future memories during time-travel
                continue
            elif is_valid_at(m, as_of_dt, include_disputed=True):
                effective_status = (
                    MemoryStatus.DISPUTED.value
                    if m.status == MemoryStatus.DISPUTED
                    else MemoryStatus.CURRENT.value
                )
            else:
                effective_status = MemoryStatus.HISTORICAL.value

        display_status = (
            "NEEDS_REVALIDATION"
            if (m.needs_revalidation and effective_status == MemoryStatus.CURRENT.value)
            else effective_status
        )
        ctx_tag = (
            f" [{','.join(f'{k}={v}' for k, v in m.context.items())}]"
            if m.context
            else ""
        )
        nodes.append(
            GraphNode(
                id=m.id,
                label=f"{m.subject}: {m.attribute}={m.value}{ctx_tag}",
                node_type="memory",
                status=effective_status,
                display_status=display_status,
                subject=m.subject,
                attribute=m.attribute,
                value=m.value,
                confidence=m.confidence,
                effective_confidence=m.effective_confidence,
                context=m.context,
                valid_from=m.valid_from,
                valid_to=m.valid_to,
                needs_revalidation=m.needs_revalidation,
                revalidation_reason=m.revalidation_reason,
                source_id=m.source_id,
                raw_text=m.raw_text,
            )
        )
        seen_mem_ids.add(m.id)

    for m in memories:
        if m.id not in seen_mem_ids:
            continue
        if m.supersedes_id and m.supersedes_id in seen_mem_ids:
            edges.append(
                GraphEdge(
                    id=f"sup_{m.id}_{m.supersedes_id}",
                    source=m.id,
                    target=m.supersedes_id,
                    type=EdgeType.SUPERSEDES,
                    label="supersedes",
                )
            )
        for dep_id in m.depends_on:
            if dep_id in seen_mem_ids:
                edges.append(
                    GraphEdge(
                        id=f"dep_{m.id}_{dep_id}",
                        source=m.id,
                        target=dep_id,
                        type=EdgeType.DEPENDS_ON,
                        label="depends_on",
                    )
                )

    for c in db.list_conflicts():
        if c.new_memory_id in seen_mem_ids and c.existing_memory_id in seen_mem_ids:
            if c.decision.value in {"DISPUTED", "REJECT"}:
                edges.append(
                    GraphEdge(
                        id=f"cnf_{c.id}",
                        source=c.new_memory_id,
                        target=c.existing_memory_id,
                        type=EdgeType.CONFLICTS_WITH,
                        label="conflicts_with" if not c.resolved else f"conflict ({c.decision.value})",
                    )
                )

    if include_sources:
        used_sources: set[str] = set()
        for m in memories:
            if m.id not in seen_mem_ids:
                continue
            for p in m.provenance:
                used_sources.add(p.source_id)
                edges.append(
                    GraphEdge(
                        id=f"supby_{m.id}_{p.id}",
                        source=m.id,
                        target=f"src_{p.source_id}",
                        type=EdgeType.SUPPORTED_BY,
                        label="supported_by",
                    )
                )
        for sid in used_sources:
            s = sources.get(sid)
            if s:
                nodes.append(
                    GraphNode(
                        id=f"src_{s.id}",
                        label=f"{s.name} ({s.base_trust:.2f})",
                        node_type="source",
                        status="SOURCE",
                        display_status="SOURCE",
                        confidence=s.base_trust,
                    )
                )

    return GraphResponse(nodes=nodes, edges=edges, as_of=as_of_dt)


# ---------- Conflicts ----------
@app.get("/conflicts", response_model=list[ConflictEvent])
def list_conflicts(
    unresolved_only: bool = False,
    db: Database = Depends(get_db),
) -> list[ConflictEvent]:
    return db.list_conflicts(unresolved_only=unresolved_only)


@app.post("/conflicts/{conflict_id}/resolve", response_model=ConflictEvent)
def resolve_conflict(
    conflict_id: str,
    req: ConflictResolveRequest,
    engine: MemoryEngine = Depends(get_engine),
) -> ConflictEvent:
    try:
        return engine.resolve_conflict(conflict_id, req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ---------- Retrieval ----------
@app.get("/query", response_model=list[MemoryRecord])
def query_endpoint(
    subject: Optional[str] = None,
    attribute: Optional[str] = None,
    context: Optional[str] = None,
    as_of: Optional[str] = None,
    include_history: bool = False,
    include_rejected: bool = False,
    needs_revalidation: Optional[bool] = None,
    db: Database = Depends(get_db),
    cfg: EngineConfig = Depends(get_engine_config),
) -> list[MemoryRecord]:
    parsed_ctx = parse_context_param(context)
    return query_memories(
        db=db,
        config=cfg,
        subject=subject,
        attribute=attribute,
        context=parsed_ctx or None,
        as_of=as_of,
        include_history=include_history,
        include_rejected=include_rejected,
        needs_revalidation=needs_revalidation,
    )


@app.post("/ask", response_model=AskResponse)
def ask_endpoint(
    req: AskRequest,
    db: Database = Depends(get_db),
    cfg: EngineConfig = Depends(get_engine_config),
) -> AskResponse:
    return ask_memory(db, cfg, req)


# ---------- Sources ----------
@app.get("/sources", response_model=list[Source])
def list_sources(db: Database = Depends(get_db)) -> list[Source]:
    return db.list_sources()


@app.post("/sources", response_model=Source)
def create_source(req: SourceCreate, db: Database = Depends(get_db)) -> Source:
    src = Source(
        id=req.id or new_id("src"),
        name=req.name,
        type=req.type,
        base_trust=req.base_trust,
        decay_half_life_days=req.decay_half_life_days,
        created_at=datetime.now(timezone.utc),
    )
    return db.upsert_source(src)


@app.put("/sources/{source_id}", response_model=Source)
def update_source(
    source_id: str,
    req: SourceUpdate,
    db: Database = Depends(get_db),
) -> Source:
    updated = db.update_source(source_id, req)
    if not updated:
        raise HTTPException(status_code=404, detail="Source not found")
    return updated


# ---------- Demo & Audit ----------
@app.get("/demo/steps")
def demo_steps() -> list[dict[str, Any]]:
    return get_demo_steps()


@app.post("/demo/step/{index}")
def demo_step(
    index: int,
    db: Database = Depends(get_db),
    engine: MemoryEngine = Depends(get_engine),
) -> dict[str, Any]:
    try:
        return execute_demo_step(db, engine, index)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/demo/load")
def demo_load(
    db: Database = Depends(get_db),
    engine: MemoryEngine = Depends(get_engine),
) -> dict[str, Any]:
    return load_demo_scenario(db, engine)


@app.post("/demo/reset")
def demo_reset(db: Database = Depends(get_db)) -> dict[str, Any]:
    db.clear_all()
    sources = seed_demo_sources(db)
    return {"status": "reset", "sources_count": len(sources)}


@app.get("/audit", response_model=list[AuditLogEntry])
def list_audit(
    limit: int = Query(default=200, ge=1, le=1000),
    db: Database = Depends(get_db),
) -> list[AuditLogEntry]:
    return db.list_audit_logs(limit=limit)
