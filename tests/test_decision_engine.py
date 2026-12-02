"""Unit tests for all 6 decision engine branches and manual conflict resolution."""

from __future__ import annotations

from backend.engine import MemoryEngine
from backend.models import (
    ConflictResolveRequest,
    DecisionType,
    IngestRequest,
    MemoryStatus,
)


def test_duplicate_reinforce(engine: MemoryEngine) -> None:
    r1 = engine.ingest(
        IngestRequest(
            text="Server A uses Python 3.10",
            source_id="old_wiki",
            timestamp="2026-01-10T00:00:00Z",
        )
    )
    assert r1.decision == DecisionType.CREATE
    assert r1.primary_memory is not None
    initial_conf = r1.primary_memory.confidence

    r2 = engine.ingest(
        IngestRequest(
            text="Server A uses Python 3.10",
            source_id="monitoring_agent",
            timestamp="2026-02-01T00:00:00Z",
        )
    )
    assert r2.decision == DecisionType.REINFORCE
    assert r2.ui_category == "COEXIST"
    assert r2.primary_memory is not None
    assert r2.primary_memory.id == r1.primary_memory.id
    assert r2.primary_memory.confidence > initial_conf
    assert len(r2.primary_memory.provenance) == 2
    assert len(engine.db.list_memories(subject="Server A", attribute="python_version")) == 1


def test_coexist_different_contexts(engine: MemoryEngine) -> None:
    r1 = engine.ingest(
        IngestRequest(
            text="Server A uses Python 3.12",
            source_id="admin_rahul",
            timestamp="2026-03-15T00:00:00Z",
            context={"env": "prod"},
        )
    )
    r2 = engine.ingest(
        IngestRequest(
            text="Server A staging uses Python 3.11",
            source_id="monitoring_agent",
            timestamp="2026-04-02T00:00:00Z",
            context={"env": "staging"},
        )
    )
    assert r1.decision == DecisionType.CREATE
    assert r2.decision == DecisionType.COEXIST
    mems = engine.db.list_memories(subject="Server A", attribute="python_version")
    assert len(mems) == 2
    assert all(m.status == MemoryStatus.CURRENT for m in mems)


def test_modify_refinement_preserves_history(engine: MemoryEngine) -> None:
    r1 = engine.ingest(
        IngestRequest(
            text="Server A uses Python 3.12",
            source_id="admin_rahul",
            timestamp="2026-03-15T00:00:00Z",
        )
    )
    r2 = engine.ingest(
        IngestRequest(
            text="Server A uses Python 3.12.4",
            source_id="admin_rahul",
            timestamp="2026-04-05T00:00:00Z",
        )
    )
    assert r2.decision == DecisionType.MODIFY
    assert r2.primary_memory is not None
    assert r2.primary_memory.value == "3.12.4"
    assert r2.primary_memory.status == MemoryStatus.CURRENT
    assert r2.primary_memory.supersedes_id == r1.primary_memory.id

    old = engine.db.get_memory(r1.primary_memory.id)
    assert old is not None
    assert old.status == MemoryStatus.HISTORICAL
    assert old.valid_to is not None


def test_replace_newer_higher_or_decayed_confidence(engine: MemoryEngine) -> None:
    r1 = engine.ingest(
        IngestRequest(
            text="Server A uses Python 3.10",
            source_id="old_wiki",
            timestamp="2026-01-10T00:00:00Z",
        )
    )
    r2 = engine.ingest(
        IngestRequest(
            text="Server A migrated to Python 3.12",
            source_id="admin_rahul",
            timestamp="2026-03-15T00:00:00Z",
        )
    )
    assert r2.decision == DecisionType.REPLACE
    old = engine.db.get_memory(r1.primary_memory.id)
    assert old is not None
    assert old.status == MemoryStatus.HISTORICAL
    assert old.valid_to == r2.primary_memory.valid_from
    assert r2.primary_memory.status == MemoryStatus.CURRENT
    assert r2.primary_memory.supersedes_id == old.id


def test_reject_low_trust_rumor(engine: MemoryEngine) -> None:
    r1 = engine.ingest(
        IngestRequest(
            text="Server A migrated to Python 3.12",
            source_id="admin_rahul",
            timestamp="2026-03-15T00:00:00Z",
        )
    )
    r2 = engine.ingest(
        IngestRequest(
            text="Server A is still on Python 3.9",
            source_id="slack_rumor",
            timestamp="2026-04-01T00:00:00Z",
        )
    )
    assert r2.decision == DecisionType.REJECT
    assert r2.primary_memory.status == MemoryStatus.REJECTED
    curr = engine.db.get_memory(r1.primary_memory.id)
    assert curr is not None
    assert curr.status == MemoryStatus.CURRENT
    assert curr.value == "3.12"


def test_reject_older_lower_confidence_contradiction(engine: MemoryEngine) -> None:
    r1 = engine.ingest(
        IngestRequest(
            text="Server A uses Python 3.12",
            source_id="monitoring_agent",
            timestamp="2026-03-15T00:00:00Z",
        )
    )
    r2 = engine.ingest(
        IngestRequest(
            text="Server A uses Python 3.10",
            source_id="old_wiki",
            timestamp="2026-01-10T00:00:00Z",
        )
    )
    assert r2.decision == DecisionType.REJECT
    curr = engine.db.get_memory(r1.primary_memory.id)
    assert curr is not None
    assert curr.status == MemoryStatus.CURRENT


def test_disputed_and_manual_resolution(engine: MemoryEngine) -> None:
    r1 = engine.ingest(
        IngestRequest(
            subject="Database X",
            attribute="engine_version",
            value="16.1",
            source_id="admin_rahul",
            timestamp="2026-04-10T10:00:00Z",
        )
    )
    r2 = engine.ingest(
        IngestRequest(
            subject="Database X",
            attribute="engine_version",
            value="16.2",
            source_id="sec_scanner",
            timestamp="2026-04-10T12:00:00Z",
        )
    )
    assert r2.decision == DecisionType.DISPUTED
    assert r2.conflict_event_id is not None

    m1 = engine.db.get_memory(r1.primary_memory.id)
    m2 = engine.db.get_memory(r2.primary_memory.id)
    assert m1.status == MemoryStatus.DISPUTED
    assert m2.status == MemoryStatus.DISPUTED

    unresolved = engine.db.list_conflicts(unresolved_only=True)
    assert len(unresolved) == 1

    resolved = engine.resolve_conflict(
        r2.conflict_event_id,
        ConflictResolveRequest(
            winning_memory_id=m2.id,
            resolution_note="Verified via DB console",
            resolved_by="admin_rahul",
        ),
    )
    assert resolved.resolved is True
    assert resolved.winning_memory_id == m2.id
    assert engine.db.get_memory(m2.id).status == MemoryStatus.CURRENT
    assert engine.db.get_memory(m1.id).status in {MemoryStatus.HISTORICAL, MemoryStatus.REJECTED}
    assert len(engine.db.list_audit_logs()) >= 3
