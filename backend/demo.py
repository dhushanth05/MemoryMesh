"""Built-in 10-step MemoryMesh demonstration scenario and CLI seed script."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from backend.config import get_config
from backend.database import Database
from backend.engine import MemoryEngine
from backend.models import AskRequest, DecisionResult, IngestRequest, Source, SourceType
from backend.retrieval import ask_memory

DEMO_REFERENCE_DATE = "2026-04-12T00:00:00Z"


def seed_demo_sources(db: Database) -> list[Source]:
    now = datetime(2026, 1, 1, tzinfo=timezone.utc)
    sources = [
        Source(
            id="monitoring_agent",
            name="Prod Monitoring Agent",
            type=SourceType.SYSTEM_LOG,
            base_trust=0.95,
            decay_half_life_days=90.0,
            created_at=now,
        ),
        Source(
            id="admin_rahul",
            name="Admin Rahul",
            type=SourceType.HUMAN_ADMIN,
            base_trust=0.90,
            decay_half_life_days=90.0,
            created_at=now,
        ),
        Source(
            id="slack_rumor",
            name="Slack Rumor",
            type=SourceType.RUMOR,
            base_trust=0.30,
            decay_half_life_days=30.0,
            created_at=now,
        ),
        Source(
            id="old_wiki",
            name="Old Wiki",
            type=SourceType.DOCUMENT,
            base_trust=0.50,
            decay_half_life_days=30.0,
            created_at=now,
        ),
        Source(
            id="sec_scanner",
            name="Security Scanner",
            type=SourceType.SYSTEM_LOG,
            base_trust=0.92,
            decay_half_life_days=90.0,
            created_at=now,
        ),
    ]
    for s in sources:
        db.upsert_source(s)
    return sources


def get_demo_steps() -> list[dict[str, Any]]:
    """Ordered demonstration steps for full load and interactive step-through."""
    return [
        {
            "index": 0,
            "step": 1,
            "label": "Wiki initial fact",
            "expected": "CREATE",
            "request": {
                "text": "Server A uses Python 3.10",
                "source_id": "old_wiki",
                "timestamp": "2026-01-10T09:00:00Z",
                "context": {"env": "prod"},
            },
        },
        {
            "index": 1,
            "step": 2,
            "label": "Monitoring corroboration (duplicate)",
            "expected": "REINFORCE",
            "request": {
                "text": "Server A uses Python 3.10",
                "source_id": "monitoring_agent",
                "timestamp": "2026-02-01T10:00:00Z",
                "context": {"env": "prod"},
            },
        },
        {
            "index": 2,
            "step": 3,
            "label": "Dependency: Billing Service host",
            "expected": "CREATE",
            "request": {
                "text": "Billing Service runs on Server A",
                "source_id": "admin_rahul",
                "timestamp": "2026-02-05T11:00:00Z",
                "depends_on_refs": [{"subject": "Server A", "attribute": "python_version"}],
            },
        },
        {
            "index": 3,
            "step": 3,
            "label": "Dependency: Billing Service requirement",
            "expected": "CREATE",
            "request": {
                "text": "Billing Service requires Python 3.10",
                "source_id": "admin_rahul",
                "timestamp": "2026-02-05T11:05:00Z",
                "depends_on_refs": [{"subject": "Server A", "attribute": "python_version"}],
            },
        },
        {
            "index": 4,
            "step": 4,
            "label": "Admin migration to Python 3.12",
            "expected": "REPLACE",
            "request": {
                "text": "Server A migrated to Python 3.12",
                "source_id": "admin_rahul",
                "timestamp": "2026-03-15T14:00:00Z",
                "context": {"env": "prod"},
            },
        },
        {
            "index": 5,
            "step": 5,
            "label": "Slack rumor contradiction",
            "expected": "REJECT",
            "request": {
                "text": "Server A is still on Python 3.9",
                "source_id": "slack_rumor",
                "timestamp": "2026-04-01T12:00:00Z",
                "context": {"env": "prod"},
            },
        },
        {
            "index": 6,
            "step": 6,
            "label": "Staging environment coexist",
            "expected": "COEXIST",
            "request": {
                "text": "Server A staging uses Python 3.11",
                "source_id": "monitoring_agent",
                "timestamp": "2026-04-02T08:30:00Z",
                "context": {"env": "staging"},
            },
        },
        {
            "index": 7,
            "step": 7,
            "label": "Patch refinement to 3.12.4",
            "expected": "MODIFY",
            "request": {
                "text": "Server A uses Python 3.12.4",
                "source_id": "admin_rahul",
                "timestamp": "2026-04-05T16:00:00Z",
                "context": {"env": "prod"},
            },
        },
        {
            "index": 8,
            "step": 8,
            "label": "Late-arriving 2025 historical fact",
            "expected": "HISTORICAL_INSERT",
            "request": {
                "text": "Server A used Python 3.8 in 2025",
                "source_id": "admin_rahul",
                "timestamp": "2025-06-01T00:00:00Z",
                "context": {"env": "prod"},
            },
        },
        {
            "index": 9,
            "step": 9,
            "label": "Trusted claim A (Auth Service Node 20)",
            "expected": "CREATE",
            "request": {
                "text": "Auth Service uses Node 20",
                "source_id": "admin_rahul",
                "timestamp": "2026-04-10T10:00:00Z",
                "context": {"env": "prod"},
            },
        },
        {
            "index": 10,
            "step": 9,
            "label": "Conflicting trusted claim B (Auth Service Node 22)",
            "expected": "DISPUTED",
            "request": {
                "text": "Auth Service uses Node 22",
                "source_id": "sec_scanner",
                "timestamp": "2026-04-10T12:00:00Z",
                "context": {"env": "prod"},
            },
        },
    ]


def execute_demo_step(db: Database, engine: MemoryEngine, index: int) -> dict[str, Any]:
    """Execute a single demo step by index (ensuring demo sources exist)."""
    steps = get_demo_steps()
    if index < 0 or index >= len(steps):
        raise ValueError(f"Demo step index {index} out of range (0..{len(steps) - 1})")
    if not db.list_sources():
        seed_demo_sources(db)
    step_def = steps[index]
    req = IngestRequest(**step_def["request"])
    res: DecisionResult = engine.ingest(req)
    return {
        "index": index,
        "total_steps": len(steps),
        "step": step_def["step"],
        "label": step_def["label"],
        "result": res.model_dump(),
    }


def load_demo_scenario(db: Database, engine: MemoryEngine) -> dict[str, Any]:
    """Idempotently reset database and execute the complete 10-step demo scenario."""
    db.clear_all()
    sources = seed_demo_sources(db)

    steps_out: list[dict[str, Any]] = []
    for step_def in get_demo_steps():
        req = IngestRequest(**step_def["request"])
        res = engine.ingest(req)
        steps_out.append(
            {
                "index": step_def["index"],
                "step": step_def["step"],
                "label": step_def["label"],
                "decision": res.decision.value,
                "ui_category": res.ui_category,
                "reason": res.reason,
                "affected_memory_ids": res.affected_memory_ids,
                "flagged_dependents": res.flagged_dependents,
                "scores": res.scores,
                "conflict_event_id": res.conflict_event_id,
                "memory_id": res.primary_memory.id if res.primary_memory else None,
            }
        )

    sample_questions = [
        "What does Server A use now?",
        "What did Server A use in February?",
        "What does Server A staging use?",
        "Which memories need re-validation?",
    ]
    query_results = [
        ask_memory(
            db,
            engine.config,
            AskRequest(question=q, reference_date=DEMO_REFERENCE_DATE),
        ).model_dump()
        for q in sample_questions
    ]

    return {
        "status": "loaded",
        "sources_count": len(sources),
        "steps_executed": len(steps_out),
        "steps": steps_out,
        "sample_queries": query_results,
    }


if __name__ == "__main__":
    cfg = get_config()
    database = Database(cfg.db_path)
    eng = MemoryEngine(database, cfg)
    summary = load_demo_scenario(database, eng)
    print(f"Loaded MemoryMesh demo into {cfg.db_path}: {summary['steps_executed']} steps.")
    for q in summary["sample_queries"]:
        print(f"  Q: {q['question']} -> A: {q['answer']} (conf={q['confidence']})")
