"""Confidence scoring, exponential time decay, noisy-OR corroboration, and provenance tracking."""

from __future__ import annotations

import math
from datetime import datetime
from typing import Iterable

from backend.config import EngineConfig
from backend.models import MemoryRecord, ProvenanceEntry, Source, ensure_utc


def time_decay(age_days: float, half_life_days: float) -> float:
    """Exponential decay factor in (0, 1] with configurable half-life."""
    if age_days <= 0.0:
        return 1.0
    if half_life_days <= 0.0:
        return 0.0
    return math.pow(0.5, age_days / half_life_days)


def noisy_or(probs: Iterable[float], cap: float = 0.99) -> float:
    """Combine independent confidence signals using noisy-OR: 1 - prod(1 - p_i)."""
    complement = 1.0
    count = 0
    for p in probs:
        clamped = max(0.0, min(1.0, float(p)))
        complement *= (1.0 - clamped)
        count += 1
    if count == 0:
        return 0.0
    return round(min(cap, 1.0 - complement), 4)


def compute_single_effective_confidence(
    base_trust: float,
    fact_confidence: float,
    event_time: datetime,
    eval_time: datetime,
    half_life_days: float,
    config: EngineConfig,
) -> tuple[float, float]:
    """
    Compute effective confidence and decay factor for a single source assertion.
    effective_confidence = (base_trust^w_t) * (fact_confidence^w_c) * (decay^w_r)
    """
    age_seconds = max(0.0, (ensure_utc(eval_time) - ensure_utc(event_time)).total_seconds())
    age_days = age_seconds / 86400.0
    decay = time_decay(age_days, half_life_days)

    trust_term = math.pow(max(0.0, min(1.0, base_trust)), config.trust_weight)
    conf_term = math.pow(max(0.0, min(1.0, fact_confidence)), config.confidence_weight)
    recency_term = math.pow(decay, config.recency_weight)

    eff = max(0.0, min(1.0, trust_term * conf_term * recency_term))
    return round(eff, 4), round(decay, 4)


def compute_memory_effective_confidence(
    memory: MemoryRecord,
    sources_by_id: dict[str, Source],
    eval_time: datetime,
    config: EngineConfig,
) -> tuple[float, dict[str, float]]:
    """
    Compute a memory's effective confidence at `eval_time`.
    Corroboration from multiple independent sources combines via noisy-OR.
    """
    if memory.provenance:
        # Take the strongest/latest assertion per independent source_id
        latest_per_source: dict[str, ProvenanceEntry] = {}
        for entry in memory.provenance:
            prev = latest_per_source.get(entry.source_id)
            if prev is None or ensure_utc(entry.timestamp) >= ensure_utc(prev.timestamp):
                latest_per_source[entry.source_id] = entry

        per_source_scores: list[float] = []
        decays: list[float] = []
        for sid, entry in latest_per_source.items():
            src = sources_by_id.get(sid)
            base_trust = src.base_trust if src else entry.base_trust
            half_life = src.decay_half_life_days if src else config.default_half_life_days
            eff, decay = compute_single_effective_confidence(
                base_trust=base_trust,
                fact_confidence=entry.fact_confidence,
                event_time=entry.timestamp,
                eval_time=eval_time,
                half_life_days=half_life,
                config=config,
            )
            per_source_scores.append(eff)
            decays.append(decay)

        combined = (
            per_source_scores[0]
            if len(per_source_scores) == 1
            else noisy_or(per_source_scores, cap=config.max_corroborated_confidence)
        )
        avg_decay = round(sum(decays) / len(decays), 4) if decays else 1.0
        return combined, {
            "independent_sources": float(len(latest_per_source)),
            "avg_decay": avg_decay,
            "raw_stored_confidence": round(memory.confidence, 4),
        }

    src = sources_by_id.get(memory.source_id)
    base_trust = src.base_trust if src else 0.5
    half_life = src.decay_half_life_days if src else config.default_half_life_days
    eff, decay = compute_single_effective_confidence(
        base_trust=base_trust,
        fact_confidence=memory.confidence,
        event_time=memory.valid_from,
        eval_time=eval_time,
        half_life_days=half_life,
        config=config,
    )
    return eff, {
        "independent_sources": 1.0,
        "avg_decay": decay,
        "raw_stored_confidence": round(memory.confidence, 4),
    }
