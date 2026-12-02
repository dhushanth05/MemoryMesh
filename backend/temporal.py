"""Temporal reasoning: interval management, relative date parsing, out-of-order insertion, and time-travel."""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Optional

from dateutil import parser as dateutil_parser

from backend.models import MemoryRecord, MemoryStatus, ensure_utc

MONTH_MAP = {
    "january": 1, "jan": 1,
    "february": 2, "feb": 2,
    "march": 3, "mar": 3,
    "april": 4, "apr": 4,
    "may": 5,
    "june": 6, "jun": 6,
    "july": 7, "jul": 7,
    "august": 8, "aug": 8,
    "september": 9, "sep": 9, "sept": 9,
    "october": 10, "oct": 10,
    "november": 11, "nov": 11,
    "december": 12, "dec": 12,
}


def parse_timestamp(
    value: Optional[datetime | str],
    reference_date: Optional[datetime | str] = None,
) -> datetime:
    """Parse ISO strings, datetime objects, or relative time phrases against reference_date."""
    ref = (
        ensure_utc(reference_date)
        if isinstance(reference_date, datetime)
        else (
            parse_timestamp(reference_date, None)
            if isinstance(reference_date, str)
            else datetime.now(timezone.utc)
        )
    )
    if value is None:
        return ref
    if isinstance(value, datetime):
        return ensure_utc(value)

    raw = value.strip()
    lower = raw.lower()
    if lower in {"now", "today", "current", "currently"}:
        return ref
    if lower == "yesterday":
        return ref - timedelta(days=1)
    if lower == "last week":
        return ref - timedelta(weeks=1)
    if lower == "last month":
        return ref - timedelta(days=30)
    if lower == "last year":
        return ref - timedelta(days=365)

    m_ago = re.match(r"^(\d+)\s+(day|days|week|weeks|month|months|year|years)\s+ago$", lower)
    if m_ago:
        qty = int(m_ago.group(1))
        unit = m_ago.group(2)
        if unit.startswith("day"):
            return ref - timedelta(days=qty)
        if unit.startswith("week"):
            return ref - timedelta(weeks=qty)
        if unit.startswith("month"):
            return ref - timedelta(days=30 * qty)
        if unit.startswith("year"):
            return ref - timedelta(days=365 * qty)

    m_year = re.match(r"^(?:in\s+)?(20\d{2}|19\d{2})$", lower)
    if m_year:
        year = int(m_year.group(1))
        return datetime(year, 6, 1, tzinfo=timezone.utc)

    m_month_year = re.match(
        r"^(?:in\s+|as\s+of\s+)?([a-z]+)(?:\s+(20\d{2}))?$",
        lower,
    )
    if m_month_year and m_month_year.group(1) in MONTH_MAP:
        month = MONTH_MAP[m_month_year.group(1)]
        year = int(m_month_year.group(2)) if m_month_year.group(2) else ref.year
        # Use mid-month (15th) for month-level queries like "in February"
        return datetime(year, month, 15, tzinfo=timezone.utc)

    parsed = dateutil_parser.parse(raw)
    return ensure_utc(parsed)


def extract_time_phrase(text: str, reference_date: Optional[datetime] = None) -> tuple[Optional[datetime], Optional[str]]:
    """Detect explicit dates or relative time phrases inside free text."""
    lower = text.lower()
    patterns = [
        r"\b(on\s+\d{4}-\d{2}-\d{2})\b",
        r"\b(\d{4}-\d{2}-\d{2})\b",
        r"\b(in\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+\d{4})?)\b",
        r"\b(in\s+\d{4})\b",
        r"\b(\d+\s+(?:day|days|week|weeks|month|months|year|years)\s+ago)\b",
        r"\b(yesterday|last\s+week|last\s+month|last\s+year)\b",
    ]
    for pat in patterns:
        m = re.search(pat, lower)
        if m:
            phrase = m.group(1)
            cleaned = re.sub(r"^on\s+", "", phrase).strip()
            try:
                dt = parse_timestamp(cleaned, reference_date)
                return dt, phrase
            except Exception:
                continue
    return None, None


def is_valid_at(memory: MemoryRecord, as_of: datetime, include_disputed: bool = False) -> bool:
    """Check whether a memory is temporally valid at `as_of`."""
    if memory.status == MemoryStatus.REJECTED:
        return False
    if not include_disputed and memory.status in {MemoryStatus.DISPUTED, MemoryStatus.PENDING_REVIEW}:
        return False
    as_of_utc = ensure_utc(as_of)
    start = ensure_utc(memory.valid_from)
    end = ensure_utc(memory.valid_to) if memory.valid_to else None
    if as_of_utc < start:
        return False
    if end is not None and as_of_utc >= end:
        return False
    return True


def find_covering_memory(
    memories: list[MemoryRecord],
    target_time: datetime,
) -> Optional[MemoryRecord]:
    """Find the non-rejected memory covering `target_time` in a single context."""
    target = ensure_utc(target_time)
    candidates = [
        m
        for m in memories
        if m.status != MemoryStatus.REJECTED
        and ensure_utc(m.valid_from) <= target
        and (m.valid_to is None or target < ensure_utc(m.valid_to))
    ]
    if not candidates:
        return None
    candidates.sort(key=lambda m: ensure_utc(m.valid_from), reverse=True)
    return candidates[0]


def insert_out_of_order_historical(
    new_mem: MemoryRecord,
    same_context_memories: list[MemoryRecord],
) -> tuple[MemoryRecord, list[MemoryRecord]]:
    """
    Insert a late-arriving historical memory into the timeline without overriding CURRENT.
    Splits or closes intervals chronologically and returns (new_mem, modified_existing_memories).
    """
    active_timeline = [
        m
        for m in same_context_memories
        if m.status in {MemoryStatus.CURRENT, MemoryStatus.HISTORICAL}
    ]
    active_timeline.sort(key=lambda m: ensure_utc(m.valid_from))

    new_start = ensure_utc(new_mem.valid_from)
    new_mem.status = MemoryStatus.HISTORICAL
    modified: list[MemoryRecord] = []

    # Find predecessor (starts strictly before new_start) and successor (starts strictly after new_start)
    predecessors = [m for m in active_timeline if ensure_utc(m.valid_from) < new_start]
    successors = [m for m in active_timeline if ensure_utc(m.valid_from) > new_start]

    pred = predecessors[-1] if predecessors else None
    succ = successors[0] if successors else None

    if succ is not None:
        new_mem.valid_to = ensure_utc(succ.valid_from)
        # Keep supersession chain coherent if succ previously superseded pred (or had none)
        if succ.supersedes_id is None or (pred is not None and succ.supersedes_id == pred.id):
            succ.supersedes_id = new_mem.id
            modified.append(succ)

    if pred is not None:
        pred_end = ensure_utc(pred.valid_to) if pred.valid_to else None
        if pred_end is None or pred_end > new_start:
            # Split pred's interval at new_start (only if pred is HISTORICAL; never alter CURRENT)
            if pred.status == MemoryStatus.HISTORICAL:
                pred.valid_to = new_start
                modified.append(pred)
        new_mem.supersedes_id = pred.id

    return new_mem, modified
