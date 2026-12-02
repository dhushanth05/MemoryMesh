"""Unit tests for NetworkX dependency graph and NEEDS_REVALIDATION propagation."""

from __future__ import annotations

from backend.engine import MemoryEngine
from backend.models import DecisionType, IngestRequest


def test_dependency_propagation_on_replace(engine: MemoryEngine) -> None:
    r_base = engine.ingest(
        IngestRequest(
            text="Server A uses Python 3.10",
            source_id="old_wiki",
            timestamp="2026-01-10T00:00:00Z",
        )
    )
    r_dep1 = engine.ingest(
        IngestRequest(
            text="Billing Service runs on Server A",
            source_id="admin_rahul",
            timestamp="2026-02-05T00:00:00Z",
        )
    )
    r_dep2 = engine.ingest(
        IngestRequest(
            text="Billing Service requires Python 3.10",
            source_id="admin_rahul",
            timestamp="2026-02-05T00:05:00Z",
        )
    )
    assert r_base.primary_memory.id in r_dep1.primary_memory.depends_on
    assert r_base.primary_memory.id in r_dep2.primary_memory.depends_on

    r_replace = engine.ingest(
        IngestRequest(
            text="Server A migrated to Python 3.12",
            source_id="admin_rahul",
            timestamp="2026-03-15T00:00:00Z",
        )
    )
    assert r_replace.decision == DecisionType.REPLACE
    flagged_ids = {f["memory_id"] for f in r_replace.flagged_dependents}
    assert r_dep1.primary_memory.id in flagged_ids
    assert r_dep2.primary_memory.id in flagged_ids

    dep1 = engine.db.get_memory(r_dep1.primary_memory.id)
    dep2 = engine.db.get_memory(r_dep2.primary_memory.id)
    assert dep1.needs_revalidation is True
    assert dep2.needs_revalidation is True
    assert "3.10 -> 3.12" in dep1.revalidation_reason
