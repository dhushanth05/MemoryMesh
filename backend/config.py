"""Configuration for MemoryMesh decision engine, decay weights, and optional LLM."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env")


class EngineConfig(BaseModel):
    """Configurable weights and thresholds for MemoryMesh."""

    # Close-margin threshold to trigger DISPUTED instead of silent REPLACE/REJECT
    dispute_margin: float = Field(
        default_factory=lambda: float(os.getenv("DISPUTE_MARGIN", "0.10")),
        ge=0.0,
        le=1.0,
    )
    # Time window (days) within which two conflicting claims of close confidence are DISPUTED
    dispute_time_window_days: int = Field(
        default_factory=lambda: int(os.getenv("DISPUTE_TIME_WINDOW_DAYS", "7")),
        ge=0,
    )
    # Default half-life (days) if a source does not specify one
    default_half_life_days: float = Field(
        default_factory=lambda: float(os.getenv("DEFAULT_HALF_LIFE_DAYS", "90.0")),
        gt=0.0,
    )
    # Weighting exponents / multipliers in effective_confidence = (trust^w_t) * (fact^w_c) * (decay^w_r)
    trust_weight: float = Field(default=1.0, ge=0.0, le=5.0)
    confidence_weight: float = Field(default=1.0, ge=0.0, le=5.0)
    recency_weight: float = Field(default=1.0, ge=0.0, le=5.0)

    # Minimum effective confidence to accept an out-of-order historical backfill
    min_historical_confidence: float = Field(default=0.35, ge=0.0, le=1.0)
    # Upper cap for noisy-OR corroboration
    max_corroborated_confidence: float = Field(default=0.99, ge=0.5, le=1.0)

    # Storage & Optional LLM
    db_path: str = Field(
        default_factory=lambda: os.getenv("MEMORYMESH_DB_PATH", str(ROOT_DIR / "memorymesh.db"))
    )
    gemini_api_key: Optional[str] = Field(
        default_factory=lambda: os.getenv("GEMINI_API_KEY") or None
    )
    gemini_model: str = Field(
        default_factory=lambda: os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    )

    @classmethod
    def from_file(cls, path: Path) -> "EngineConfig":
        if path.exists():
            data = json.loads(path.read_text(encoding="utf-8"))
            return cls(**data)
        return cls()


def get_config() -> EngineConfig:
    config_file = ROOT_DIR / "config.json"
    if config_file.exists():
        return EngineConfig.from_file(config_file)
    return EngineConfig()
