"""Shared fixtures for MemoryMesh tests."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from backend.config import EngineConfig
from backend.database import Database
from backend.engine import MemoryEngine
from backend.models import Source, SourceType


@pytest.fixture
def config() -> EngineConfig:
    return EngineConfig(
        dispute_margin=0.10,
        dispute_time_window_days=7,
        default_half_life_days=90.0,
        db_path=":memory:",
        gemini_api_key=None,
    )


@pytest.fixture
def db() -> Database:
    return Database(":memory:")


@pytest.fixture
def seeded_db(db: Database) -> Database:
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
    return db


@pytest.fixture
def engine(seeded_db: Database, config: EngineConfig) -> MemoryEngine:
    return MemoryEngine(seeded_db, config)
