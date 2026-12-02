"""Tests for context-aware retrieval (/query) and natural-language (/ask)."""

from __future__ import annotations

from backend.config import EngineConfig
from backend.demo import DEMO_REFERENCE_DATE, load_demo_scenario
from backend.engine import MemoryEngine
from backend.models import AskRequest
from backend.retrieval import ask_memory, query_memories


def test_retrieval_time_travel_and_context(engine: MemoryEngine, config: EngineConfig) -> None:
    load_demo_scenario(engine.db, engine)

    # Now (prod) -> 3.12.4
    now_prod = query_memories(
        engine.db, config, subject="Server A", attribute="python_version", context={"env": "prod"}
    )
    assert len(now_prod) == 1
    assert now_prod[0].value == "3.12.4"

    # Staging -> 3.11
    staging = query_memories(
        engine.db, config, subject="Server A", attribute="python_version", context={"env": "staging"}
    )
    assert len(staging) == 1
    assert staging[0].value == "3.11"

    # As of February 2026 -> 3.10
    feb = query_memories(
        engine.db,
        config,
        subject="Server A",
        attribute="python_version",
        context={"env": "prod"},
        as_of="2026-02-15T00:00:00Z",
    )
    assert len(feb) == 1
    assert feb[0].value == "3.10"

    # As of mid-2025 -> 3.8 (inserted out-of-order!)
    y2025 = query_memories(
        engine.db,
        config,
        subject="Server A",
        attribute="python_version",
        context={"env": "prod"},
        as_of="2025-07-01T00:00:00Z",
    )
    assert len(y2025) == 1
    assert y2025[0].value == "3.8"

    # Rejected 3.9 must NEVER be returned unless include_rejected=True
    all_default = query_memories(engine.db, config, subject="Server A", include_history=True)
    assert all(m.value != "3.9" for m in all_default)


def test_ask_endpoint_questions(engine: MemoryEngine, config: EngineConfig) -> None:
    load_demo_scenario(engine.db, engine)

    a1 = ask_memory(engine.db, config, AskRequest(question="What does Server A use now?", reference_date=DEMO_REFERENCE_DATE))
    assert "3.12.4" in a1.answer
    assert a1.confidence > 0.5

    a2 = ask_memory(engine.db, config, AskRequest(question="What did Server A use in February?", reference_date=DEMO_REFERENCE_DATE))
    assert "3.10" in a2.answer

    a3 = ask_memory(engine.db, config, AskRequest(question="What does Server A staging use?", reference_date=DEMO_REFERENCE_DATE))
    assert "3.11" in a3.answer

    a4 = ask_memory(engine.db, config, AskRequest(question="Which memories need re-validation?", reference_date=DEMO_REFERENCE_DATE))
    assert "Billing Service" in a4.answer
    assert len(a4.memories_used) == 2
