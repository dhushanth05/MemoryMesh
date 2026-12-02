"""SQLite persistence layer for MemoryMesh."""

from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, Optional

from backend.models import (
    AuditLogEntry,
    ConflictEvent,
    DecisionType,
    MemoryRecord,
    MemoryStatus,
    ProvenanceEntry,
    Source,
    SourceType,
    SourceUpdate,
    ensure_utc,
)


def dt_to_str(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    return ensure_utc(dt).isoformat()


def str_to_dt(val: Optional[str]) -> Optional[datetime]:
    if not val:
        return None
    dt = datetime.fromisoformat(val)
    return ensure_utc(dt)


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:10]}"


class Database:
    """Thread-safe SQLite store for memories, sources, provenance, conflicts, and append-only audit logs."""

    def __init__(self, db_path: str = "memorymesh.db") -> None:
        self.db_path = db_path
        if db_path != ":memory:":
            Path(db_path).parent.mkdir(parents=True, exist_ok=True)
        self._persistent_conn: Optional[sqlite3.Connection] = None
        if db_path == ":memory:":
            self._persistent_conn = sqlite3.connect(":memory:", check_same_thread=False)
            self._persistent_conn.row_factory = sqlite3.Row
        self.init_schema()

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        if self._persistent_conn is not None:
            conn = self._persistent_conn
            try:
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
        else:
            conn = sqlite3.connect(self.db_path, check_same_thread=False)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA foreign_keys=ON;")
            try:
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()

    def init_schema(self) -> None:
        with self.connection() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS sources (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    type TEXT NOT NULL,
                    base_trust REAL NOT NULL,
                    decay_half_life_days REAL NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS memories (
                    id TEXT PRIMARY KEY,
                    subject TEXT NOT NULL,
                    attribute TEXT NOT NULL,
                    value TEXT NOT NULL,
                    raw_text TEXT NOT NULL,
                    valid_from TEXT NOT NULL,
                    valid_to TEXT,
                    recorded_at TEXT NOT NULL,
                    status TEXT NOT NULL,
                    source_id TEXT NOT NULL,
                    confidence REAL NOT NULL,
                    context_json TEXT NOT NULL,
                    supersedes_id TEXT,
                    depends_on_json TEXT NOT NULL,
                    needs_revalidation INTEGER NOT NULL DEFAULT 0,
                    revalidation_reason TEXT
                );

                CREATE INDEX IF NOT EXISTS idx_memories_subj_attr
                    ON memories (subject, attribute);
                CREATE INDEX IF NOT EXISTS idx_memories_status
                    ON memories (status);

                CREATE TABLE IF NOT EXISTS provenance (
                    id TEXT PRIMARY KEY,
                    memory_id TEXT NOT NULL,
                    source_id TEXT NOT NULL,
                    base_trust REAL NOT NULL,
                    fact_confidence REAL NOT NULL,
                    timestamp TEXT NOT NULL,
                    raw_text TEXT NOT NULL,
                    action TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_provenance_memory
                    ON provenance (memory_id);

                CREATE TABLE IF NOT EXISTS conflict_events (
                    id TEXT PRIMARY KEY,
                    new_memory_id TEXT,
                    existing_memory_id TEXT,
                    decision TEXT NOT NULL,
                    reason TEXT NOT NULL,
                    scores_json TEXT NOT NULL,
                    resolved INTEGER NOT NULL DEFAULT 0,
                    winning_memory_id TEXT,
                    resolution_note TEXT,
                    timestamp TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS audit_logs (
                    id TEXT PRIMARY KEY,
                    event_type TEXT NOT NULL,
                    decision TEXT,
                    reason TEXT NOT NULL,
                    scores_json TEXT NOT NULL,
                    affected_memory_ids_json TEXT NOT NULL,
                    actor TEXT,
                    timestamp TEXT NOT NULL
                );
                """
            )

    def clear_all(self) -> None:
        """Reset all tables (used only for explicit demo reset / tests)."""
        with self.connection() as conn:
            conn.executescript(
                """
                DELETE FROM provenance;
                DELETE FROM conflict_events;
                DELETE FROM audit_logs;
                DELETE FROM memories;
                DELETE FROM sources;
                """
            )

    # ---------- Sources ----------
    def upsert_source(self, source: Source) -> Source:
        with self.connection() as conn:
            conn.execute(
                """
                INSERT INTO sources (id, name, type, base_trust, decay_half_life_days, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    type = excluded.type,
                    base_trust = excluded.base_trust,
                    decay_half_life_days = excluded.decay_half_life_days
                """,
                (
                    source.id,
                    source.name,
                    source.type.value,
                    source.base_trust,
                    source.decay_half_life_days,
                    dt_to_str(source.created_at),
                ),
            )
        return source

    def get_source(self, source_id: str) -> Optional[Source]:
        with self.connection() as conn:
            row = conn.execute("SELECT * FROM sources WHERE id = ?", (source_id,)).fetchone()
            if not row:
                return None
            return self._row_to_source(row)

    def list_sources(self) -> list[Source]:
        with self.connection() as conn:
            rows = conn.execute("SELECT * FROM sources ORDER BY base_trust DESC, name ASC").fetchall()
            return [self._row_to_source(r) for r in rows]

    def update_source(self, source_id: str, patch: SourceUpdate) -> Optional[Source]:
        existing = self.get_source(source_id)
        if not existing:
            return None
        updated = existing.model_copy(
            update={k: v for k, v in patch.model_dump(exclude_unset=True).items() if v is not None}
        )
        return self.upsert_source(updated)

    @staticmethod
    def _row_to_source(row: sqlite3.Row) -> Source:
        return Source(
            id=row["id"],
            name=row["name"],
            type=SourceType(row["type"]),
            base_trust=float(row["base_trust"]),
            decay_half_life_days=float(row["decay_half_life_days"]),
            created_at=str_to_dt(row["created_at"]) or datetime.now(timezone.utc),
        )

    # ---------- Memories ----------
    def insert_memory(self, mem: MemoryRecord) -> MemoryRecord:
        with self.connection() as conn:
            conn.execute(
                """
                INSERT INTO memories (
                    id, subject, attribute, value, raw_text,
                    valid_from, valid_to, recorded_at, status,
                    source_id, confidence, context_json, supersedes_id,
                    depends_on_json, needs_revalidation, revalidation_reason
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    mem.id,
                    mem.subject,
                    mem.attribute,
                    mem.value,
                    mem.raw_text,
                    dt_to_str(mem.valid_from),
                    dt_to_str(mem.valid_to),
                    dt_to_str(mem.recorded_at),
                    mem.status.value,
                    mem.source_id,
                    mem.confidence,
                    json.dumps(mem.context, sort_keys=True),
                    mem.supersedes_id,
                    json.dumps(mem.depends_on),
                    1 if mem.needs_revalidation else 0,
                    mem.revalidation_reason,
                ),
            )
        return mem

    def update_memory(self, mem: MemoryRecord) -> MemoryRecord:
        with self.connection() as conn:
            conn.execute(
                """
                UPDATE memories SET
                    subject = ?, attribute = ?, value = ?, raw_text = ?,
                    valid_from = ?, valid_to = ?, recorded_at = ?, status = ?,
                    source_id = ?, confidence = ?, context_json = ?, supersedes_id = ?,
                    depends_on_json = ?, needs_revalidation = ?, revalidation_reason = ?
                WHERE id = ?
                """,
                (
                    mem.subject,
                    mem.attribute,
                    mem.value,
                    mem.raw_text,
                    dt_to_str(mem.valid_from),
                    dt_to_str(mem.valid_to),
                    dt_to_str(mem.recorded_at),
                    mem.status.value,
                    mem.source_id,
                    mem.confidence,
                    json.dumps(mem.context, sort_keys=True),
                    mem.supersedes_id,
                    json.dumps(mem.depends_on),
                    1 if mem.needs_revalidation else 0,
                    mem.revalidation_reason,
                    mem.id,
                ),
            )
        return mem

    def get_memory(self, memory_id: str) -> Optional[MemoryRecord]:
        with self.connection() as conn:
            row = conn.execute("SELECT * FROM memories WHERE id = ?", (memory_id,)).fetchone()
            if not row:
                return None
            prov = self.get_provenance_for_memory(memory_id, conn=conn)
            return self._row_to_memory(row, prov)

    def list_memories(
        self,
        subject: Optional[str] = None,
        attribute: Optional[str] = None,
        status: Optional[str] = None,
        needs_revalidation: Optional[bool] = None,
    ) -> list[MemoryRecord]:
        clauses: list[str] = []
        params: list[Any] = []
        if subject:
            clauses.append("LOWER(subject) = LOWER(?)")
            params.append(subject.strip())
        if attribute:
            clauses.append("LOWER(attribute) = LOWER(?)")
            params.append(attribute.strip())
        if status:
            if status.upper() == "NEEDS_REVALIDATION":
                clauses.append("needs_revalidation = 1")
            else:
                clauses.append("status = ?")
                params.append(status.upper())
        if needs_revalidation is not None:
            clauses.append("needs_revalidation = ?")
            params.append(1 if needs_revalidation else 0)

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sql = f"SELECT * FROM memories {where} ORDER BY valid_from ASC, recorded_at ASC"
        with self.connection() as conn:
            rows = conn.execute(sql, params).fetchall()
            prov_map = self._load_all_provenance(conn)
            return [self._row_to_memory(r, prov_map.get(r["id"], [])) for r in rows]

    def find_by_subject_attribute(self, subject: str, attribute: str) -> list[MemoryRecord]:
        return self.list_memories(subject=subject, attribute=attribute)

    def _row_to_memory(self, row: sqlite3.Row, provenance: list[ProvenanceEntry]) -> MemoryRecord:
        return MemoryRecord(
            id=row["id"],
            subject=row["subject"],
            attribute=row["attribute"],
            value=row["value"],
            raw_text=row["raw_text"],
            valid_from=str_to_dt(row["valid_from"]) or datetime.now(timezone.utc),
            valid_to=str_to_dt(row["valid_to"]),
            recorded_at=str_to_dt(row["recorded_at"]) or datetime.now(timezone.utc),
            status=MemoryStatus(row["status"]),
            source_id=row["source_id"],
            confidence=float(row["confidence"]),
            context=json.loads(row["context_json"] or "{}"),
            supersedes_id=row["supersedes_id"],
            depends_on=json.loads(row["depends_on_json"] or "[]"),
            needs_revalidation=bool(row["needs_revalidation"]),
            revalidation_reason=row["revalidation_reason"],
            provenance=provenance,
        )

    # ---------- Provenance ----------
    def add_provenance(self, entry: ProvenanceEntry) -> ProvenanceEntry:
        with self.connection() as conn:
            conn.execute(
                """
                INSERT INTO provenance (
                    id, memory_id, source_id, base_trust, fact_confidence,
                    timestamp, raw_text, action
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    entry.id,
                    entry.memory_id,
                    entry.source_id,
                    entry.base_trust,
                    entry.fact_confidence,
                    dt_to_str(entry.timestamp),
                    entry.raw_text,
                    entry.action,
                ),
            )
        return entry

    def get_provenance_for_memory(
        self, memory_id: str, conn: Optional[sqlite3.Connection] = None
    ) -> list[ProvenanceEntry]:
        if conn is not None:
            return self._fetch_provenance(conn, memory_id)
        with self.connection() as c:
            return self._fetch_provenance(c, memory_id)

    def _fetch_provenance(self, conn: sqlite3.Connection, memory_id: str) -> list[ProvenanceEntry]:
        rows = conn.execute(
            """
            SELECT p.*, s.name AS source_name, s.type AS source_type
            FROM provenance p
            LEFT JOIN sources s ON s.id = p.source_id
            WHERE p.memory_id = ?
            ORDER BY p.timestamp ASC
            """,
            (memory_id,),
        ).fetchall()
        return [self._row_to_provenance(r) for r in rows]

    def _load_all_provenance(self, conn: sqlite3.Connection) -> dict[str, list[ProvenanceEntry]]:
        rows = conn.execute(
            """
            SELECT p.*, s.name AS source_name, s.type AS source_type
            FROM provenance p
            LEFT JOIN sources s ON s.id = p.source_id
            ORDER BY p.timestamp ASC
            """
        ).fetchall()
        out: dict[str, list[ProvenanceEntry]] = {}
        for r in rows:
            entry = self._row_to_provenance(r)
            out.setdefault(entry.memory_id, []).append(entry)
        return out

    @staticmethod
    def _row_to_provenance(row: sqlite3.Row) -> ProvenanceEntry:
        return ProvenanceEntry(
            id=row["id"],
            memory_id=row["memory_id"],
            source_id=row["source_id"],
            source_name=row["source_name"],
            source_type=SourceType(row["source_type"]) if row["source_type"] else None,
            base_trust=float(row["base_trust"]),
            fact_confidence=float(row["fact_confidence"]),
            timestamp=str_to_dt(row["timestamp"]) or datetime.now(timezone.utc),
            raw_text=row["raw_text"],
            action=row["action"],
        )

    # ---------- Conflict Events ----------
    def insert_conflict(self, conflict: ConflictEvent) -> ConflictEvent:
        with self.connection() as conn:
            conn.execute(
                """
                INSERT INTO conflict_events (
                    id, new_memory_id, existing_memory_id, decision, reason,
                    scores_json, resolved, winning_memory_id, resolution_note, timestamp
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    conflict.id,
                    conflict.new_memory_id,
                    conflict.existing_memory_id,
                    conflict.decision.value,
                    conflict.reason,
                    json.dumps(conflict.scores),
                    1 if conflict.resolved else 0,
                    conflict.winning_memory_id,
                    conflict.resolution_note,
                    dt_to_str(conflict.timestamp),
                ),
            )
        return conflict

    def update_conflict(self, conflict: ConflictEvent) -> ConflictEvent:
        with self.connection() as conn:
            conn.execute(
                """
                UPDATE conflict_events SET
                    resolved = ?, winning_memory_id = ?, resolution_note = ?
                WHERE id = ?
                """,
                (
                    1 if conflict.resolved else 0,
                    conflict.winning_memory_id,
                    conflict.resolution_note,
                    conflict.id,
                ),
            )
        return conflict

    def get_conflict(self, conflict_id: str) -> Optional[ConflictEvent]:
        with self.connection() as conn:
            row = conn.execute(
                "SELECT * FROM conflict_events WHERE id = ?", (conflict_id,)
            ).fetchone()
            return self._row_to_conflict(row) if row else None

    def list_conflicts(self, unresolved_only: bool = False) -> list[ConflictEvent]:
        sql = "SELECT * FROM conflict_events"
        if unresolved_only:
            sql += " WHERE resolved = 0"
        sql += " ORDER BY timestamp DESC"
        with self.connection() as conn:
            rows = conn.execute(sql).fetchall()
            return [self._row_to_conflict(r) for r in rows]

    @staticmethod
    def _row_to_conflict(row: sqlite3.Row) -> ConflictEvent:
        return ConflictEvent(
            id=row["id"],
            new_memory_id=row["new_memory_id"],
            existing_memory_id=row["existing_memory_id"],
            decision=DecisionType(row["decision"]),
            reason=row["reason"],
            scores=json.loads(row["scores_json"] or "{}"),
            resolved=bool(row["resolved"]),
            winning_memory_id=row["winning_memory_id"],
            resolution_note=row["resolution_note"],
            timestamp=str_to_dt(row["timestamp"]) or datetime.now(timezone.utc),
        )

    # ---------- Audit Log (append-only) ----------
    def append_audit(self, entry: AuditLogEntry) -> AuditLogEntry:
        with self.connection() as conn:
            conn.execute(
                """
                INSERT INTO audit_logs (
                    id, event_type, decision, reason, scores_json,
                    affected_memory_ids_json, actor, timestamp
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    entry.id,
                    entry.event_type,
                    entry.decision,
                    entry.reason,
                    json.dumps(entry.scores),
                    json.dumps(entry.affected_memory_ids),
                    entry.actor,
                    dt_to_str(entry.timestamp),
                ),
            )
        return entry

    def list_audit_logs(self, limit: int = 200) -> list[AuditLogEntry]:
        with self.connection() as conn:
            rows = conn.execute(
                "SELECT * FROM audit_logs ORDER BY timestamp DESC, rowid DESC LIMIT ?",
                (limit,),
            ).fetchall()
            return [
                AuditLogEntry(
                    id=r["id"],
                    event_type=r["event_type"],
                    decision=r["decision"],
                    reason=r["reason"],
                    scores=json.loads(r["scores_json"] or "{}"),
                    affected_memory_ids=json.loads(r["affected_memory_ids_json"] or "[]"),
                    actor=r["actor"],
                    timestamp=str_to_dt(r["timestamp"]) or datetime.now(timezone.utc),
                )
                for r in rows
            ]
