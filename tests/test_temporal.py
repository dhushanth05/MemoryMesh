"""Unit tests for temporal reasoning, relative dates, and out-of-order arrival."""

from __future__ import annotations

from datetime import datetime, timezone

from backend.engine import MemoryEngine
from backend.models import DecisionType, IngestRequest, MemoryStatus
from backend.temporal import is_valid_at, parse_timestamp


def test_relative_phrase_parsing() -> None:
    ref = datetime(2026, 4, 15, 12, 0, tzinfo=timezone.utc)
    assert parse_timestamp("yesterday", ref).date().isoformat() == "2026-04-14"
    assert parse_timestamp("last month", ref).date().isoformat() == "2026-03-16"
    assert parse_timestamp("in 2025", ref).year == 2025
    assert parse_timestamp("in February", ref).month == 2


def test_out_of_order_arrival_splits_and_preserves_current(engine: MemoryEngine) -> None:
    # 1. Jan 1 -> 3.10
    r1 = engine.ingest(
        IngestRequest(
            text="Server A uses Python 3.10",
            source_id="monitoring_agent",
            timestamp="2026-01-01T00:00:00Z",
        )
    )
    # 2. Mar 1 -> 3.12 (replaces 3.10)
    r2 = engine.ingest(
        IngestRequest(
            text="Server A migrated to Python 3.12",
            source_id="admin_rahul",
            timestamp="2026-03-01T00:00:00Z",
        )
    )
    assert r2.decision == DecisionType.REPLACE

    # 3. Late arrival: Feb 1 -> 3.11 (arrives AFTER Mar 1)
    r3 = engine.ingest(
        IngestRequest(
            text="Server A used Python 3.11",
            source_id="monitoring_agent",
            timestamp="2026-02-01T00:00:00Z",
        )
    )
    assert r3.decision == DecisionType.HISTORICAL_INSERT
    assert r3.primary_memory.status == MemoryStatus.HISTORICAL

    m1 = engine.db.get_memory(r1.primary_memory.id)
    m2 = engine.db.get_memory(r2.primary_memory.id)
    m3 = engine.db.get_memory(r3.primary_memory.id)

    # Intervals must be contiguous: [Jan 1, Feb 1), [Feb 1, Mar 1), [Mar 1, None)
    assert m1.valid_to == m3.valid_from
    assert m3.valid_to == m2.valid_from
    assert m2.status == MemoryStatus.CURRENT
    assert m2.valid_to is None

    # Time-travel checks
    all_mems = engine.db.list_memories(subject="Server A", attribute="python_version")
    jan_15 = [m for m in all_mems if is_valid_at(m, parse_timestamp("2026-01-15"))]
    feb_15 = [m for m in all_mems if is_valid_at(m, parse_timestamp("2026-02-15"))]
    mar_15 = [m for m in all_mems if is_valid_at(m, parse_timestamp("2026-03-15"))]

    assert [m.value for m in jan_15] == ["3.10"]
    assert [m.value for m in feb_15] == ["3.11"]
    assert [m.value for m in mar_15] == ["3.12"]
