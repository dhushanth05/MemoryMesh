"""Deterministic regex/template fact extractor and optional Gemini API extractor & explainer."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Optional

from backend.config import EngineConfig
from backend.temporal import extract_time_phrase


@dataclass
class ExtractedFact:
    subject: str
    attribute: str
    value: str
    inferred_context: dict[str, str] = field(default_factory=dict)
    is_migration: bool = False
    is_historical: bool = False
    extracted_time: Optional[datetime] = None
    time_phrase: Optional[str] = None
    dependency_target: Optional[str] = None
    extractor_mode: str = "deterministic"


KNOWN_TECH_MAP = {
    "python": "python_version",
    "node": "node_version",
    "node.js": "node_version",
    "nodejs": "node_version",
    "java": "java_version",
    "go": "go_version",
    "golang": "go_version",
    "rust": "rust_version",
    "postgres": "postgres_version",
    "postgresql": "postgres_version",
    "mysql": "mysql_version",
    "redis": "redis_version",
    "ubuntu": "os_version",
    "debian": "os_version",
    "docker": "docker_version",
    "kubernetes": "k8s_version",
    "k8s": "k8s_version",
}

ENV_KEYWORDS = {
    "prod": "prod",
    "production": "prod",
    "staging": "staging",
    "stage": "staging",
    "dev": "dev",
    "development": "dev",
    "qa": "qa",
    "test": "test",
}


def _clean_subject(raw: str) -> str:
    s = raw.strip().strip("\"'.,;")
    # Strip trailing environment token from subject if present (e.g., "Server A staging")
    tokens = s.split()
    if len(tokens) >= 2 and tokens[-1].lower() in ENV_KEYWORDS:
        s = " ".join(tokens[:-1])
    return s


def _infer_context_from_text(text: str) -> dict[str, str]:
    ctx: dict[str, str] = {}
    lower = text.lower()
    for kw, env_val in ENV_KEYWORDS.items():
        if re.search(rf"\b{re.escape(kw)}\b", lower):
            ctx["env"] = env_val
            break
    region_m = re.search(r"\b(?:in\s+region\s+|region\s*=\s*|in\s+)(us-east|us-west|eu-west|eu-central|ap-south)\b", lower)
    if region_m:
        ctx["region"] = region_m.group(1)
    return ctx


def extract_fact_deterministic(
    text: str,
    reference_date: Optional[datetime] = None,
) -> ExtractedFact:
    """Deterministic regex/template fact extraction (works with zero API keys)."""
    cleaned = text.strip()
    inferred_ctx = _infer_context_from_text(cleaned)
    extracted_dt, time_phrase = extract_time_phrase(cleaned, reference_date=reference_date)

    # Remove trailing time phrase for cleaner value extraction
    core = cleaned
    if time_phrase:
        core = re.sub(re.escape(time_phrase), "", core, flags=re.IGNORECASE).strip(" ,.")

    is_migration = bool(
        re.search(r"\b(migrated|upgraded|updated|switched|moved|bumped)\b", core, re.IGNORECASE)
    )
    is_historical = bool(
        re.search(r"\b(used|was\s+on|formerly|previously)\b", core, re.IGNORECASE)
    )

    # 1. Dependency: "<Subj> runs on / hosted on / deployed on <Target>"
    m_runs = re.match(
        r"^(.+?)\s+(?:runs\s+on|is\s+hosted\s+on|is\s+deployed\s+on|depends\s+on)\s+(.+?)\.?$",
        core,
        re.IGNORECASE,
    )
    if m_runs:
        subj = _clean_subject(m_runs.group(1))
        val = m_runs.group(2).strip().rstrip(".")
        return ExtractedFact(
            subject=subj,
            attribute="host",
            value=val,
            inferred_context=inferred_ctx,
            is_migration=is_migration,
            is_historical=is_historical,
            extracted_time=extracted_dt,
            time_phrase=time_phrase,
            dependency_target=val,
        )

    # 2. Requirement: "<Subj> requires <Tech> <Version>" or "<Subj> requires <Value>"
    m_req = re.match(
        r"^(.+?)\s+(?:requires|needs)\s+([A-Za-z0-9_.+-]+)(?:\s+([0-9][A-Za-z0-9._-]*))?\.?$",
        core,
        re.IGNORECASE,
    )
    if m_req:
        subj = _clean_subject(m_req.group(1))
        tech_or_val = m_req.group(2).strip()
        ver = m_req.group(3).strip() if m_req.group(3) else None
        tech_key = tech_or_val.lower()
        if tech_key in KNOWN_TECH_MAP and ver:
            attr = f"required_{KNOWN_TECH_MAP[tech_key]}"
            val = ver
        else:
            attr = "requirement"
            val = f"{tech_or_val} {ver}".strip() if ver else tech_or_val
        return ExtractedFact(
            subject=subj,
            attribute=attr,
            value=val,
            inferred_context=inferred_ctx,
            is_historical=is_historical,
            extracted_time=extracted_dt,
            time_phrase=time_phrase,
        )

    # 3. Tech version: "<Subj> uses/used/migrated to/is still on/runs <Tech> <Version>"
    m_tech = re.match(
        r"^(.+?)\s+(?:uses|used|runs|is\s+on|is\s+still\s+on|was\s+on|migrated\s+to|upgraded\s+to|updated\s+to|switched\s+to)\s+([A-Za-z][A-Za-z0-9_.+-]*)\s+([vV]?\d+(?:\.\d+)*(?:[-+][A-Za-z0-9.]+)?(?:\s*\([^)]+\))?)\.?$",
        core,
        re.IGNORECASE,
    )
    if m_tech:
        subj = _clean_subject(m_tech.group(1))
        tech = m_tech.group(2).strip()
        ver = m_tech.group(3).strip().lstrip("vV")
        attr = KNOWN_TECH_MAP.get(tech.lower(), f"{tech.lower()}_version")
        return ExtractedFact(
            subject=subj,
            attribute=attr,
            value=ver,
            inferred_context=inferred_ctx,
            is_migration=is_migration,
            is_historical=is_historical,
            extracted_time=extracted_dt,
            time_phrase=time_phrase,
        )

    # 4. Generic possessive or attribute-value: "<Subj>'s <attr> is <val>" or "<Subj> <attr> is <val>"
    m_attr = re.match(
        r"^(.+?)(?:'s)?\s+([A-Za-z_][A-Za-z0-9_ ]{1,30}?)\s+(?:is|was|=)\s+(.+?)\.?$",
        core,
        re.IGNORECASE,
    )
    if m_attr:
        subj = _clean_subject(m_attr.group(1))
        attr = re.sub(r"\s+", "_", m_attr.group(2).strip().lower())
        val = m_attr.group(3).strip().rstrip(".")
        return ExtractedFact(
            subject=subj,
            attribute=attr,
            value=val,
            inferred_context=inferred_ctx,
            is_migration=is_migration,
            is_historical=is_historical,
            extracted_time=extracted_dt,
            time_phrase=time_phrase,
        )

    # 5. Fallback verb split: "<Subj> <verb> <Value>"
    m_verb = re.match(
        r"^(.+?)\s+(?:uses|used|has|had|is|was|runs|contains|supports)\s+(.+?)\.?$",
        core,
        re.IGNORECASE,
    )
    if m_verb:
        subj = _clean_subject(m_verb.group(1))
        val = m_verb.group(2).strip().rstrip(".")
        return ExtractedFact(
            subject=subj,
            attribute="state",
            value=val,
            inferred_context=inferred_ctx,
            is_migration=is_migration,
            is_historical=is_historical,
            extracted_time=extracted_dt,
            time_phrase=time_phrase,
        )

    # 6. Ultimate fallback
    words = core.split()
    subj = " ".join(words[:2]) if len(words) >= 2 else (words[0] if words else "unknown")
    return ExtractedFact(
        subject=subj,
        attribute="statement",
        value=core,
        inferred_context=inferred_ctx,
        is_migration=is_migration,
        is_historical=is_historical,
        extracted_time=extracted_dt,
        time_phrase=time_phrase,
    )


def extract_fact(
    text: str,
    config: EngineConfig,
    reference_date: Optional[datetime] = None,
) -> ExtractedFact:
    """
    Extract structured fact from text. Uses Gemini API ONLY when GEMINI_API_KEY is configured,
    and automatically falls back to deterministic regex/template extraction on missing key or error.
    """
    det = extract_fact_deterministic(text, reference_date=reference_date)
    if not config.gemini_api_key:
        return det

    try:
        import google.generativeai as genai

        genai.configure(api_key=config.gemini_api_key)
        model = genai.GenerativeModel(config.gemini_model)
        prompt = (
            "Extract a single structured fact as JSON with keys: "
            "subject (string), attribute (snake_case string, e.g. python_version, host), "
            "value (string), context (object of string key/value like {\"env\":\"staging\"}), "
            "is_migration (boolean), is_historical (boolean). "
            f"Sentence: {text!r}. Return ONLY valid JSON."
        )
        resp = model.generate_content(prompt)
        raw_json = resp.text.strip()
        raw_json = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_json)
        data = json.loads(raw_json)
        return ExtractedFact(
            subject=str(data.get("subject") or det.subject),
            attribute=str(data.get("attribute") or det.attribute),
            value=str(data.get("value") or det.value),
            inferred_context={
                str(k).lower(): str(v).lower()
                for k, v in (data.get("context") or det.inferred_context).items()
            },
            is_migration=bool(data.get("is_migration", det.is_migration)),
            is_historical=bool(data.get("is_historical", det.is_historical)),
            extracted_time=det.extracted_time,
            time_phrase=det.time_phrase,
            dependency_target=det.dependency_target,
            extractor_mode="gemini+deterministic_fallback",
        )
    except Exception:
        return det


def generate_explanation(
    decision: str,
    reason: str,
    scores: dict[str, Any],
    config: EngineConfig,
) -> str:
    """Generate a natural-language explanation; uses Gemini if key is set, else deterministic template."""
    template = f"Decision [{decision}]: {reason}"
    if scores:
        score_bits = ", ".join(f"{k}={v}" for k, v in list(scores.items())[:5])
        template = f"{template} (Scores: {score_bits})"

    if not config.gemini_api_key:
        return template

    try:
        import google.generativeai as genai

        genai.configure(api_key=config.gemini_api_key)
        model = genai.GenerativeModel(config.gemini_model)
        prompt = (
            "Write a concise 1-2 sentence explanation of this AI memory conflict decision "
            f"based strictly on these verified facts. Decision: {decision}. "
            f"Reason: {reason}. Scores: {json.dumps(scores)}."
        )
        resp = model.generate_content(prompt)
        text = (resp.text or "").strip()
        return text or template
    except Exception:
        return template
