"""Context-aware structured retrieval and natural-language /ask query engine."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any, Optional

from backend.confidence import compute_memory_effective_confidence
from backend.config import EngineConfig
from backend.database import Database
from backend.extractor import KNOWN_TECH_MAP
from backend.models import (
    AskRequest,
    AskResponse,
    MemoryRecord,
    MemoryStatus,
    Source,
    ensure_utc,
)
from backend.temporal import extract_time_phrase, is_valid_at, parse_timestamp


def parse_context_param(raw: Optional[str | dict[str, str]]) -> dict[str, str]:
    if not raw:
        return {}
    if isinstance(raw, dict):
        return {str(k).strip().lower(): str(v).strip().lower() for k, v in raw.items()}
    s = raw.strip()
    if s.startswith("{"):
        try:
            data = json.loads(s)
            if isinstance(data, dict):
                return {str(k).strip().lower(): str(v).strip().lower() for k, v in data.items()}
        except Exception:
            pass
    out: dict[str, str] = {}
    for part in s.split(","):
        if "=" in part:
            k, v = part.split("=", 1)
            out[k.strip().lower()] = v.strip().lower()
        elif ":" in part:
            k, v = part.split(":", 1)
            out[k.strip().lower()] = v.strip().lower()
    return out


def _context_score(mem_ctx: dict[str, str], req_ctx: dict[str, str]) -> int:
    """Higher score = better context match. Negative means incompatible."""
    m = {k.lower(): v.lower() for k, v in mem_ctx.items()}
    r = {k.lower(): v.lower() for k, v in req_ctx.items()}
    if not r:
        # When caller gives no context, prefer unscoped or prod over staging/dev
        if not m:
            return 3
        if m.get("env") == "prod":
            return 2
        return 1
    for k, v in r.items():
        if k in m and m[k] != v:
            return -1
    exact_matches = sum(1 for k, v in r.items() if m.get(k) == v)
    if exact_matches == len(r):
        return 10 + exact_matches
    return -1


def query_memories(
    db: Database,
    config: EngineConfig,
    subject: Optional[str] = None,
    attribute: Optional[str] = None,
    context: Optional[dict[str, str]] = None,
    as_of: Optional[datetime | str] = None,
    include_history: bool = False,
    include_rejected: bool = False,
    needs_revalidation: Optional[bool] = None,
    reference_date: Optional[datetime | str] = None,
) -> list[MemoryRecord]:
    """Retrieve memories matching subject, attribute, context, and temporal point-in-time."""
    mems = db.list_memories(
        subject=subject,
        attribute=attribute,
        needs_revalidation=needs_revalidation,
    )
    req_ctx = context or {}
    if as_of is not None:
        eval_dt = parse_timestamp(as_of, reference_date)
    elif reference_date is not None:
        eval_dt = parse_timestamp(reference_date, None)
    else:
        eval_dt = datetime.now(timezone.utc)
    sources: dict[str, Source] = {s.id: s for s in db.list_sources()}

    filtered: list[tuple[int, MemoryRecord]] = []
    for m in mems:
        if m.status == MemoryStatus.REJECTED and not include_rejected:
            continue
        if as_of is not None:
            if not is_valid_at(m, eval_dt, include_disputed=False):
                continue
        elif not include_history:
            if m.status == MemoryStatus.HISTORICAL:
                continue

        ctx_score = _context_score(m.context, req_ctx)
        if ctx_score < 0:
            continue

        eff, _ = compute_memory_effective_confidence(m, sources, eval_dt, config)
        m.effective_confidence = eff
        for p in m.provenance:
            src = sources.get(p.source_id)
            p.effective_confidence = eff if len(m.provenance) == 1 else p.effective_confidence
        filtered.append((ctx_score, m))

    filtered.sort(
        key=lambda item: (
            item[0],
            1 if item[1].status == MemoryStatus.CURRENT else 0,
            item[1].effective_confidence or 0.0,
            ensure_utc(item[1].valid_from),
        ),
        reverse=True,
    )
    return [item[1] for item in filtered]


def _extract_ask_intent(
    question: str,
    known_subjects: list[str],
    reference_date: datetime,
) -> dict[str, Any]:
    q_lower = question.lower()

    # Revalidation intent
    if re.search(r"\b(re-?validat\w*|needs?\s+review|stale\s+depend\w*|flagged)\b", q_lower):
        return {
            "kind": "revalidation",
            "subject": None,
            "attribute": None,
            "context": {},
            "as_of": None,
        }

    # Match longest known subject present in question
    subject: Optional[str] = None
    for s in sorted(set(known_subjects), key=len, reverse=True):
        if re.search(rf"\b{re.escape(s.lower())}\b", q_lower):
            subject = s
            break
    if subject is None:
        m_subj = re.search(r"(?:does|did|is|was)\s+([A-Z][A-Za-z0-9_-]*(?:\s+[A-Z0-9][A-Za-z0-9_-]*)?)", question)
        if m_subj:
            subject = m_subj.group(1).strip()

    # Context detection
    ctx: dict[str, str] = {}
    for env_kw, env_val in [("staging", "staging"), ("prod", "prod"), ("production", "prod"), ("dev", "dev"), ("qa", "qa")]:
        if re.search(rf"\b{env_kw}\b", q_lower):
            ctx["env"] = env_val
            break

    # Attribute detection
    attribute: Optional[str] = None
    if re.search(r"\b(runs\s+on|host|hosted)\b", q_lower):
        attribute = "host"
    elif re.search(r"\b(requires|require|need)\b", q_lower):
        attribute = "required_python_version"
    else:
        for tech, attr_name in KNOWN_TECH_MAP.items():
            if re.search(rf"\b{re.escape(tech)}\b", q_lower):
                attribute = attr_name
                break
        if attribute is None and re.search(r"\b(use|uses|used|version)\b", q_lower):
            # Default to most common version attribute if subject has one, or python_version
            attribute = None

    # Time-travel detection
    as_of_dt, time_phrase = extract_time_phrase(question, reference_date=reference_date)
    if as_of_dt is None and re.search(r"\b(now|currently|today)\b", q_lower):
        as_of_dt = None  # Query CURRENT state

    return {
        "kind": "lookup",
        "subject": subject,
        "attribute": attribute,
        "context": ctx,
        "as_of": as_of_dt.isoformat() if as_of_dt else None,
        "as_of_dt": as_of_dt,
        "time_phrase": time_phrase,
    }


def _format_context_kv(ctx: dict[str, str]) -> str:
    return ", ".join(f"{k}={v}" for k, v in ctx.items())


def _format_natural_answer(mem: MemoryRecord, time_phrase: Optional[str]) -> str:
    is_past = bool(time_phrase)
    attr = mem.attribute.lower()
    if attr == "host":
        verb = "ran on" if is_past else "currently runs on"
        predicate = f"{verb} {mem.value}"
    elif attr.startswith("required_") and attr.endswith("_version"):
        tech = attr.removeprefix("required_").removesuffix("_version").capitalize()
        verb = "required" if is_past else "currently requires"
        predicate = f"{verb} {tech} {mem.value}"
    elif attr.endswith("_version"):
        tech = attr.removesuffix("_version").capitalize()
        verb = "used" if is_past else "currently uses"
        predicate = f"{verb} {tech} {mem.value}"
    else:
        readable_attr = attr.replace("_", " ")
        verb = "was" if is_past else "currently is"
        predicate = f"{readable_attr} {verb} {mem.value}"

    ctx_phrase = ""
    if mem.context:
        if set(mem.context.keys()) == {"env"}:
            ctx_phrase = f" in {mem.context['env']} ({_format_context_kv(mem.context)})"
        else:
            ctx_phrase = f" ({_format_context_kv(mem.context)})"

    time_suffix = f" as of {time_phrase}" if time_phrase else ""
    return f"{mem.subject} {predicate}{ctx_phrase}{time_suffix}."


def ask_memory(db: Database, config: EngineConfig, req: AskRequest) -> AskResponse:
    """Answer natural-language questions against temporal & context-aware memory."""
    ref_dt = (
        parse_timestamp(req.reference_date, None)
        if req.reference_date
        else datetime.now(timezone.utc)
    )
    all_mems = db.list_memories()
    known_subjects = [m.subject for m in all_mems]
    intent = _extract_ask_intent(req.question, known_subjects, ref_dt)
    if req.context:
        intent["context"].update(req.context)

    if intent["kind"] == "revalidation":
        flagged = query_memories(
            db,
            config,
            needs_revalidation=True,
            include_history=False,
            include_rejected=False,
            reference_date=ref_dt,
        )
        if not flagged:
            return AskResponse(
                question=req.question,
                answer="No memories currently need re-validation.",
                confidence=1.0,
                explanation="All active memories and dependency links are up to date.",
                intent={"kind": "revalidation"},
                memories_used=[],
            )
        items_desc = "; ".join(
            f"{m.subject} {m.attribute}={m.value} ({m.revalidation_reason or 'flagged'})"
            for m in flagged
        )
        avg_conf = round(
            sum(m.effective_confidence or m.confidence for m in flagged) / len(flagged), 4
        )
        return AskResponse(
            question=req.question,
            answer=f"{len(flagged)} memories need re-validation: {items_desc}",
            confidence=avg_conf,
            explanation="Traversed NetworkX dependency graph for memories flagged NEEDS_REVALIDATION after upstream changes.",
            intent={"kind": "revalidation"},
            memories_used=flagged,
        )

    as_of_dt: Optional[datetime] = intent.pop("as_of_dt", None)
    results = query_memories(
        db=db,
        config=config,
        subject=intent["subject"],
        attribute=intent["attribute"],
        context=intent["context"] or None,
        as_of=as_of_dt,
        include_history=False,
        include_rejected=False,
        reference_date=ref_dt,
    )

    if not results and intent["attribute"] is None and intent["subject"]:
        results = query_memories(
            db=db,
            config=config,
            subject=intent["subject"],
            context=intent["context"] or None,
            as_of=as_of_dt,
            reference_date=ref_dt,
        )

    if not results:
        return AskResponse(
            question=req.question,
            answer="No matching active memory was found for that query.",
            confidence=0.0,
            explanation=(
                f"Searched subject={intent['subject']}, attribute={intent['attribute']}, "
                f"context={intent['context']}, as_of={intent['as_of']} (rejected memories excluded)."
            ),
            intent=intent,
            memories_used=[],
        )

    top = results[0]
    eff_conf = top.effective_confidence if top.effective_confidence is not None else top.confidence
    ctx_label = f", {_format_context_kv(top.context)}" if top.context else ""
    answer = _format_natural_answer(top, intent.get("time_phrase"))
    explanation = (
        f"Matched memory {top.id} ({top.status.value}{ctx_label}, valid_from={top.valid_from.date().isoformat()}"
        + (f", valid_to={top.valid_to.date().isoformat()}" if top.valid_to else "")
        + f") with {len(top.provenance)} supporting source(s) and effective confidence {eff_conf:.2f}."
    )

    return AskResponse(
        question=req.question,
        answer=answer,
        confidence=eff_conf,
        explanation=explanation,
        intent=intent,
        memories_used=[top],
    )
