"""Unit tests for time decay, corroboration, and provenance tracking."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from backend.confidence import compute_memory_effective_confidence, noisy_or, time_decay
from backend.config import EngineConfig
from backend.engine import MemoryEngine
from backend.models import IngestRequest


def test_time_decay_half_life() -> None:
    assert time_decay(0, 30) == 1.0
    assert abs(time_decay(30, 30) - 0.5) < 1e-6
    assert abs(time_decay(60, 30) - 0.25) < 1e-6


def test_noisy_or_corroboration() -> None:
    single = noisy_or([0.5])
    both = noisy_or([0.5, 0.9])
    assert single == 0.5
    assert abs(both - 0.95) < 1e-4


def test_effective_confidence_decays_over_time(engine: MemoryEngine, config: EngineConfig) -> None:
    t0 = datetime(2026, 1, 10, tzinfo=timezone.utc)
    r1 = engine.ingest(
        IngestRequest(
            text="Server A uses Python 3.10",
            source_id="old_wiki",  # base_trust=0.5, half_life=30d
            timestamp=t0,
        )
    )
    mem = r1.primary_memory
    sources = {s.id: s for s in engine.db.list_sources()}
    eff_t0, _ = compute_memory_effective_confidence(mem, sources, t0, config)
    eff_30, _ = compute_memory_effective_confidence(mem, sources, t0 + timedelta(days=30), config)
    assert abs(eff_t0 - 0.5) < 1e-4
    assert abs(eff_30 - 0.25) < 1e-4
