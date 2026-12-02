"""Core deterministic conflict-aware decision engine for MemoryMesh."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Optional

from backend.confidence import (
    compute_memory_effective_confidence,
    compute_single_effective_confidence,
    noisy_or,
)
from backend.config import EngineConfig
from backend.database import Database, new_id
from backend.dependency import propagate_revalidation, resolve_implicit_dependencies
from backend.extractor import ExtractedFact, extract_fact, generate_explanation
from backend.models import (
    AuditLogEntry,
    ConflictEvent,
    ConflictResolveRequest,
    DecisionResult,
    DecisionType,
    IngestRequest,
    MemoryRecord,
    MemoryStatus,
    ProvenanceEntry,
    Source,
    SourceType,
    ensure_utc,
)
from backend.temporal import (
    find_covering_memory,
    insert_out_of_order_historical,
    parse_timestamp,
)


def contexts_equal(c1: dict[str, str], c2: dict[str, str]) -> bool:
    return {k.lower(): v.lower() for k, v in c1.items()} == {
        k.lower(): v.lower() for k, v in c2.items()
    }


def contexts_non_overlapping(c1: dict[str, str], c2: dict[str, str]) -> bool:
    """
    True when two contexts represent distinct, non-overlapping scopes:
    - A shared key has differing values (e.g. env=prod vs env=staging, region=us vs region=eu)
    - Or one is explicitly scoped while the other is unscoped default ({}).
    """
    n1 = {k.lower(): v.lower() for k, v in c1.items()}
    n2 = {k.lower(): v.lower() for k, v in c2.items()}
    if bool(n1) != bool(n2):
        return True
    shared = set(n1.keys()) & set(n2.keys())
    return any(n1[k] != n2[k] for k in shared)


def is_refinement(old_val: str, new_val: str) -> bool:
    """
    Detect if `new_val` refines `old_val` (e.g. "3.12" -> "3.12.4", "3.12" -> "3.12 (LTS)").
    """
    o = old_val.strip()
    n = new_val.strip()
    if o.lower() == n.lower():
        return False
    # Version refinement: 3.12 -> 3.12.4 or 3.12-slim
    if re.match(rf"^{re.escape(o)}[.\-+_ ]", n, re.IGNORECASE):
        return True
    # Qualifier added: "Python 3.12" -> "Python 3.12 (LTS)"
    if len(n) > len(o) and re.search(rf"\b{re.escape(o)}\b", n, re.IGNORECASE):
        return True
    return False


class MemoryEngine:
    """Deterministic conflict-aware memory ingestion, decision, and resolution engine."""

    def __init__(self, db: Database, config: EngineConfig) -> None:
        self.db = db
        self.config = config

    def _sources_map(self) -> dict[str, Source]:
        return {s.id: s for s in self.db.list_sources()}

    def _attach_effective_confidence(
        self, mem: MemoryRecord, eval_time: Optional[datetime] = None
    ) -> MemoryRecord:
        sources = self._sources_map()
        eff, _ = compute_memory_effective_confidence(
            mem, sources, eval_time or datetime.now(timezone.utc), self.config
        )
        mem.effective_confidence = eff
        for p in mem.provenance:
            src = sources.get(p.source_id)
            trust = src.base_trust if src else p.base_trust
            hl = src.decay_half_life_days if src else self.config.default_half_life_days
            p_eff, _ = compute_single_effective_confidence(
                trust, p.fact_confidence, p.timestamp, eval_time or datetime.now(timezone.utc), hl, self.config
            )
            p.effective_confidence = p_eff
        return mem

    def _log_audit(
        self,
        event_type: str,
        decision: Optional[DecisionType | str],
        reason: str,
        scores: dict[str, Any],
        affected_ids: list[str],
        actor: Optional[str],
        timestamp: datetime,
    ) -> AuditLogEntry:
        entry = AuditLogEntry(
            id=new_id("aud"),
            event_type=event_type,
            decision=decision.value if isinstance(decision, DecisionType) else decision,
            reason=reason,
            scores=scores,
            affected_memory_ids=affected_ids,
            actor=actor,
            timestamp=timestamp,
        )
        return self.db.append_audit(entry)

    def ingest(self, req: IngestRequest) -> DecisionResult:
        source = self.db.get_source(req.source_id)
        if source is None:
            raise ValueError(f"Unknown source_id: {req.source_id}")

        ref_dt = parse_timestamp(req.reference_date, None) if req.reference_date else datetime.now(timezone.utc)
        now_dt = datetime.now(timezone.utc)

        if req.text and not (req.subject and req.attribute and req.value):
            extracted = extract_fact(req.text, self.config, reference_date=ref_dt)
        else:
            extracted = ExtractedFact(
                subject=req.subject or "unknown",
                attribute=req.attribute or "statement",
                value=req.value or (req.text or ""),
                inferred_context={},
                is_migration=bool(req.text and re.search(r"\b(migrated|upgraded|switched)\b", req.text, re.I)),
                is_historical=bool(req.text and re.search(r"\b(used|was\s+on|formerly)\b", req.text, re.I)),
                extractor_mode="structured",
            )

        subject = (req.subject or extracted.subject).strip()
        attribute = (req.attribute or extracted.attribute).strip().lower()
        value = (req.value or extracted.value).strip()
        raw_text = req.text or f"{subject} {attribute} is {value}"

        context: dict[str, str] = dict(extracted.inferred_context)
        context.update(req.context)

        if req.timestamp is not None:
            valid_from = parse_timestamp(req.timestamp, reference_date=ref_dt)
        elif extracted.extracted_time is not None:
            valid_from = extracted.extracted_time
        else:
            valid_from = ref_dt

        valid_to = parse_timestamp(req.valid_to, reference_date=ref_dt) if req.valid_to else None
        fact_confidence = req.confidence if req.confidence is not None else 1.0

        all_memories = self.db.list_memories()
        resolved_deps = resolve_implicit_dependencies(
            subject=subject,
            attribute=attribute,
            value=value,
            explicit_ids=req.depends_on,
            depends_on_refs=req.depends_on_refs,
            all_memories=all_memories,
        )

        extracted_info = {
            "subject": subject,
            "attribute": attribute,
            "value": value,
            "context": context,
            "valid_from": valid_from.isoformat(),
            "extractor_mode": extracted.extractor_mode,
        }

        same_pair = [
            m
            for m in all_memories
            if m.subject.lower() == subject.lower() and m.attribute.lower() == attribute.lower()
        ]
        same_ctx_all = [m for m in same_pair if contexts_equal(m.context, context)]
        same_ctx_active = [
            m
            for m in same_ctx_all
            if m.status in {MemoryStatus.CURRENT, MemoryStatus.DISPUTED, MemoryStatus.PENDING_REVIEW}
        ]
        diff_ctx_active = [
            m
            for m in same_pair
            if m.status == MemoryStatus.CURRENT and contexts_non_overlapping(m.context, context)
        ]

        new_mem = MemoryRecord(
            id=new_id("mem"),
            subject=subject,
            attribute=attribute,
            value=value,
            raw_text=raw_text,
            valid_from=valid_from,
            valid_to=valid_to,
            recorded_at=now_dt,
            status=MemoryStatus.CURRENT,
            source_id=source.id,
            confidence=round(source.base_trust * fact_confidence, 4),
            context=context,
            depends_on=resolved_deps,
        )

        # Case 0: Brand new fact for (subject, attribute)
        if not same_pair:
            return self._finish_create(
                new_mem=new_mem,
                source=source,
                fact_confidence=fact_confidence,
                decision=DecisionType.CREATE,
                ui_category="CREATE",
                reason=f"Stored initial memory for ({subject}, {attribute}) = '{value}'.",
                scores={"new_effective_confidence": new_mem.confidence},
                extracted_info=extracted_info,
            )

        # Case 2 (checked early when no active memory exists in the incoming context): COEXIST
        if not same_ctx_active and diff_ctx_active:
            other_ctxs = [m.context for m in diff_ctx_active]
            return self._finish_create(
                new_mem=new_mem,
                source=source,
                fact_confidence=fact_confidence,
                decision=DecisionType.COEXIST,
                ui_category="COEXIST",
                reason=(
                    f"Context {context or {'scope': 'default'}} does not overlap existing "
                    f"contexts {other_ctxs}; storing both as CURRENT."
                ),
                scores={"new_effective_confidence": new_mem.confidence},
                extracted_info=extracted_info,
            )

        # No active same-context memory and no diff-context active (e.g., only historical/rejected)
        if not same_ctx_active:
            # Check if there are historical records and this is older -> insert chronologically
            if same_ctx_all and any(ensure_utc(m.valid_from) > ensure_utc(valid_from) for m in same_ctx_all):
                return self._handle_out_of_order(
                    new_mem, same_ctx_all, source, fact_confidence, extracted, extracted_info
                )
            return self._finish_create(
                new_mem=new_mem,
                source=source,
                fact_confidence=fact_confidence,
                decision=DecisionType.CREATE,
                ui_category="CREATE",
                reason=f"Stored new CURRENT memory for ({subject}, {attribute}) = '{value}'.",
                scores={"new_effective_confidence": new_mem.confidence},
                extracted_info=extracted_info,
            )

        # We have active memory/memories in the SAME context
        same_ctx_active.sort(key=lambda m: ensure_utc(m.valid_from), reverse=True)
        existing = same_ctx_active[0]
        sources_map = self._sources_map()

        # Check out-of-order late arrival (incoming timestamp strictly older than current memory)
        if ensure_utc(valid_from) < ensure_utc(existing.valid_from):
            return self._handle_out_of_order(
                new_mem, same_ctx_all, source, fact_confidence, extracted, extracted_info, current=existing
            )

        # 1. DUPLICATE -> REINFORCE
        if existing.value.strip().lower() == value.strip().lower() and existing.status == MemoryStatus.CURRENT:
            old_conf = existing.confidence
            incoming_signal = round(source.base_trust * fact_confidence, 4)
            reinforced = noisy_or([old_conf, incoming_signal], cap=self.config.max_corroborated_confidence)
            existing.confidence = reinforced
            if resolved_deps:
                existing.depends_on = list(dict.fromkeys(existing.depends_on + resolved_deps))
            self.db.update_memory(existing)

            prov = ProvenanceEntry(
                id=new_id("prov"),
                memory_id=existing.id,
                source_id=source.id,
                base_trust=source.base_trust,
                fact_confidence=fact_confidence,
                timestamp=valid_from,
                raw_text=raw_text,
                action="CORROBORATED",
            )
            self.db.add_provenance(prov)
            updated = self.db.get_memory(existing.id) or existing
            self._attach_effective_confidence(updated, eval_time=valid_from)

            eff_now, _ = compute_memory_effective_confidence(updated, sources_map, valid_from, self.config)
            scores = {
                "previous_confidence": old_conf,
                "incoming_signal": incoming_signal,
                "reinforced_confidence": reinforced,
                "effective_confidence": eff_now,
                "provenance_count": len(updated.provenance),
            }
            reason = (
                f"Duplicate value '{value}' in context {context}; reinforced confidence "
                f"{old_conf:.2f} -> {reinforced:.2f} via {source.name} ({len(updated.provenance)} sources)."
            )
            self._log_audit(
                "INGEST_DECISION",
                DecisionType.REINFORCE,
                reason,
                scores,
                [existing.id],
                source.id,
                now_dt,
            )
            return DecisionResult(
                decision=DecisionType.REINFORCE,
                ui_category="COEXIST",
                reason=reason,
                explanation=generate_explanation("REINFORCE", reason, scores, self.config),
                scores=scores,
                affected_memory_ids=[existing.id],
                primary_memory=updated,
                extracted_fact=extracted_info,
            )

        # Evaluate effective confidence of existing vs incoming at max timestamp
        eval_time = max(ensure_utc(valid_from), ensure_utc(existing.valid_from))
        eff_new, new_decay = compute_single_effective_confidence(
            base_trust=source.base_trust,
            fact_confidence=fact_confidence,
            event_time=valid_from,
            eval_time=eval_time,
            half_life_days=source.decay_half_life_days,
            config=self.config,
        )
        eff_old, old_meta = compute_memory_effective_confidence(
            existing, sources_map, eval_time, self.config
        )
        margin = round(eff_new - eff_old, 4)
        delta_days = (ensure_utc(valid_from) - ensure_utc(existing.valid_from)).total_seconds() / 86400.0

        scores = {
            "new_effective_confidence": eff_new,
            "existing_effective_confidence": eff_old,
            "margin": margin,
            "dispute_margin": self.config.dispute_margin,
            "new_decay": new_decay,
            "existing_avg_decay": old_meta["avg_decay"],
            "delta_days": round(delta_days, 2),
        }

        # 3. MODIFY (refinement)
        if is_refinement(existing.value, value):
            if eff_new < eff_old - self.config.dispute_margin and source.type == SourceType.RUMOR:
                return self._finish_reject(
                    new_mem, existing, source, fact_confidence, scores,
                    f"Low-trust source {source.name} cannot refine '{existing.value}' -> '{value}'.",
                    extracted_info,
                )
            existing.status = MemoryStatus.HISTORICAL
            existing.valid_to = valid_from
            self.db.update_memory(existing)

            new_mem.supersedes_id = existing.id
            new_mem.depends_on = list(dict.fromkeys(existing.depends_on + resolved_deps))
            new_mem.confidence = max(existing.confidence, round(source.base_trust * fact_confidence, 4))
            self.db.insert_memory(new_mem)

            # Preserve prior provenance links + record new refinement provenance
            for old_p in existing.provenance:
                self.db.add_provenance(
                    ProvenanceEntry(
                        id=new_id("prov"),
                        memory_id=new_mem.id,
                        source_id=old_p.source_id,
                        base_trust=old_p.base_trust,
                        fact_confidence=old_p.fact_confidence,
                        timestamp=old_p.timestamp,
                        raw_text=old_p.raw_text,
                        action="INHERITED",
                    )
                )
            self.db.add_provenance(
                ProvenanceEntry(
                    id=new_id("prov"),
                    memory_id=new_mem.id,
                    source_id=source.id,
                    base_trust=source.base_trust,
                    fact_confidence=fact_confidence,
                    timestamp=valid_from,
                    raw_text=raw_text,
                    action="REFINED",
                )
            )
            flagged = propagate_revalidation(
                self.db, existing, f"refined {existing.value} -> {value}"
            )
            stored = self.db.get_memory(new_mem.id) or new_mem
            self._attach_effective_confidence(stored, eval_time=valid_from)
            reason = (
                f"Refined '{existing.value}' -> '{value}' in context {context}; "
                f"prior version preserved in history."
            )
            affected = [new_mem.id, existing.id] + [f["memory_id"] for f in flagged]
            self._log_audit("INGEST_DECISION", DecisionType.MODIFY, reason, scores, affected, source.id, now_dt)
            return DecisionResult(
                decision=DecisionType.MODIFY,
                ui_category="MODIFY",
                reason=reason,
                explanation=generate_explanation("MODIFY", reason, scores, self.config),
                scores=scores,
                affected_memory_ids=affected,
                primary_memory=stored,
                flagged_dependents=flagged,
                extracted_fact=extracted_info,
            )

        # 5. REJECT: clearly lower effective confidence than existing
        if eff_new < eff_old - self.config.dispute_margin:
            reason = (
                f"Rejected '{value}' from {source.name} (eff={eff_new:.2f}) because it contradicts "
                f"current '{existing.value}' (eff={eff_old:.2f}, margin={margin:.2f})."
            )
            return self._finish_reject(
                new_mem, existing, source, fact_confidence, scores, reason, extracted_info
            )

        # 6. DISPUTED: close confidence margin within temporal dispute window
        if abs(margin) <= self.config.dispute_margin and (
            abs(delta_days) <= self.config.dispute_time_window_days and not extracted.is_migration
        ):
            existing.status = MemoryStatus.DISPUTED
            self.db.update_memory(existing)

            new_mem.status = MemoryStatus.DISPUTED
            self.db.insert_memory(new_mem)
            self.db.add_provenance(
                ProvenanceEntry(
                    id=new_id("prov"),
                    memory_id=new_mem.id,
                    source_id=source.id,
                    base_trust=source.base_trust,
                    fact_confidence=fact_confidence,
                    timestamp=valid_from,
                    raw_text=raw_text,
                    action="DISPUTED",
                )
            )
            reason = (
                f"Close confidence scores ({eff_new:.2f} vs {eff_old:.2f}, |margin|={abs(margin):.2f} <= "
                f"{self.config.dispute_margin:.2f}) within {abs(delta_days):.1f}d; marked DISPUTED for manual review."
            )
            conflict = self.db.insert_conflict(
                ConflictEvent(
                    id=new_id("cnf"),
                    new_memory_id=new_mem.id,
                    existing_memory_id=existing.id,
                    decision=DecisionType.DISPUTED,
                    reason=reason,
                    scores=scores,
                    resolved=False,
                    timestamp=now_dt,
                )
            )
            stored = self.db.get_memory(new_mem.id) or new_mem
            self._attach_effective_confidence(stored, eval_time=valid_from)
            affected = [new_mem.id, existing.id]
            self._log_audit("INGEST_DECISION", DecisionType.DISPUTED, reason, scores, affected, source.id, now_dt)
            return DecisionResult(
                decision=DecisionType.DISPUTED,
                ui_category="DISPUTED",
                reason=reason,
                explanation=generate_explanation("DISPUTED", reason, scores, self.config),
                scores=scores,
                affected_memory_ids=affected,
                primary_memory=stored,
                conflict_event_id=conflict.id,
                extracted_fact=extracted_info,
            )

        # 4. REPLACE: newer fact with eff_new >= eff_old (or clearly supersedes after time decay)
        existing.status = MemoryStatus.HISTORICAL
        existing.valid_to = valid_from
        self.db.update_memory(existing)

        new_mem.status = MemoryStatus.CURRENT
        new_mem.supersedes_id = existing.id
        self.db.insert_memory(new_mem)
        self.db.add_provenance(
            ProvenanceEntry(
                id=new_id("prov"),
                memory_id=new_mem.id,
                source_id=source.id,
                base_trust=source.base_trust,
                fact_confidence=fact_confidence,
                timestamp=valid_from,
                raw_text=raw_text,
                action="SUPERSEDED_EXISTING",
            )
        )
        flagged = propagate_revalidation(
            self.db, existing, f"changed {existing.value} -> {value}"
        )
        reason = (
            f"Replaced '{existing.value}' (eff={eff_old:.2f}) with '{value}' (eff={eff_new:.2f}); "
            f"old memory moved to HISTORICAL (valid_to={valid_from.date().isoformat()})."
        )
        conflict = self.db.insert_conflict(
            ConflictEvent(
                id=new_id("cnf"),
                new_memory_id=new_mem.id,
                existing_memory_id=existing.id,
                decision=DecisionType.REPLACE,
                reason=reason,
                scores=scores,
                resolved=True,
                winning_memory_id=new_mem.id,
                resolution_note="Auto-resolved by REPLACE rule",
                timestamp=now_dt,
            )
        )
        stored = self.db.get_memory(new_mem.id) or new_mem
        self._attach_effective_confidence(stored, eval_time=valid_from)
        affected = [new_mem.id, existing.id] + [f["memory_id"] for f in flagged]
        self._log_audit("INGEST_DECISION", DecisionType.REPLACE, reason, scores, affected, source.id, now_dt)
        return DecisionResult(
            decision=DecisionType.REPLACE,
            ui_category="REPLACE",
            reason=reason,
            explanation=generate_explanation("REPLACE", reason, scores, self.config),
            scores=scores,
            affected_memory_ids=affected,
            primary_memory=stored,
            flagged_dependents=flagged,
            conflict_event_id=conflict.id,
            extracted_fact=extracted_info,
        )

    def _handle_out_of_order(
        self,
        new_mem: MemoryRecord,
        same_ctx_all: list[MemoryRecord],
        source: Source,
        fact_confidence: float,
        extracted: ExtractedFact,
        extracted_info: dict[str, Any],
        current: Optional[MemoryRecord] = None,
    ) -> DecisionResult:
        sources_map = self._sources_map()
        valid_from = ensure_utc(new_mem.valid_from)
        covering = find_covering_memory(same_ctx_all, valid_from)

        # Duplicate historical match
        if covering and covering.value.strip().lower() == new_mem.value.strip().lower():
            old_conf = covering.confidence
            incoming_sig = round(source.base_trust * fact_confidence, 4)
            covering.confidence = noisy_or([old_conf, incoming_sig], cap=self.config.max_corroborated_confidence)
            self.db.update_memory(covering)
            self.db.add_provenance(
                ProvenanceEntry(
                    id=new_id("prov"),
                    memory_id=covering.id,
                    source_id=source.id,
                    base_trust=source.base_trust,
                    fact_confidence=fact_confidence,
                    timestamp=valid_from,
                    raw_text=new_mem.raw_text,
                    action="CORROBORATED_HISTORICAL",
                )
            )
            updated = self.db.get_memory(covering.id) or covering
            scores = {"previous_confidence": old_conf, "reinforced_confidence": covering.confidence}
            reason = f"Corroborated historical memory '{covering.value}' at {valid_from.date().isoformat()}."
            self._log_audit("INGEST_DECISION", DecisionType.REINFORCE, reason, scores, [covering.id], source.id, datetime.now(timezone.utc))
            return DecisionResult(
                decision=DecisionType.REINFORCE,
                ui_category="COEXIST",
                reason=reason,
                explanation=generate_explanation("REINFORCE", reason, scores, self.config),
                scores=scores,
                affected_memory_ids=[covering.id],
                primary_memory=updated,
                extracted_fact=extracted_info,
            )

        eff_new, _ = compute_single_effective_confidence(
            source.base_trust, fact_confidence, valid_from, valid_from, source.decay_half_life_days, self.config
        )
        ref_mem = covering or current or same_ctx_all[0]
        eff_ref, _ = compute_memory_effective_confidence(
            ref_mem, sources_map, ensure_utc(ref_mem.valid_from), self.config
        )
        scores = {
            "new_effective_confidence": eff_new,
            "reference_effective_confidence": eff_ref,
            "is_out_of_order": True,
        }

        # Reject if low-trust/rumor OR if covering memory at that timestamp has higher confidence
        # OR if non-historical present claim older than current with clearly lower confidence
        if source.type == SourceType.RUMOR or eff_new < self.config.min_historical_confidence:
            return self._finish_reject(
                new_mem, ref_mem, source, fact_confidence, scores,
                f"Rejected late-arriving low-trust claim '{new_mem.value}' ({eff_new:.2f}) from {source.name}.",
                extracted_info,
            )
        if covering and eff_new < eff_ref - self.config.dispute_margin:
            return self._finish_reject(
                new_mem, covering, source, fact_confidence, scores,
                f"Rejected out-of-order '{new_mem.value}' (eff={eff_new:.2f}); contradicted by '{covering.value}' (eff={eff_ref:.2f}) at {valid_from.date().isoformat()}.",
                extracted_info,
            )
        if covering is None and current is not None and not extracted.is_historical and new_mem.valid_to is None:
            if eff_new < eff_ref - self.config.dispute_margin:
                return self._finish_reject(
                    new_mem, current, source, fact_confidence, scores,
                    f"Rejected older contradicting claim '{new_mem.value}' ({valid_from.date().isoformat()}, eff={eff_new:.2f}) vs current '{current.value}' ({current.valid_from.date().isoformat()}, eff={eff_ref:.2f}).",
                    extracted_info,
                )

        # Insert into history without overriding CURRENT
        inserted, modified = insert_out_of_order_historical(new_mem, same_ctx_all)
        self.db.insert_memory(inserted)
        for m in modified:
            self.db.update_memory(m)
        self.db.add_provenance(
            ProvenanceEntry(
                id=new_id("prov"),
                memory_id=inserted.id,
                source_id=source.id,
                base_trust=source.base_trust,
                fact_confidence=fact_confidence,
                timestamp=valid_from,
                raw_text=inserted.raw_text,
                action="HISTORICAL_BACKFILL",
            )
        )
        stored = self.db.get_memory(inserted.id) or inserted
        self._attach_effective_confidence(stored)
        end_str = stored.valid_to.date().isoformat() if stored.valid_to else "open"
        reason = (
            f"Out-of-order historical fact '{stored.value}' ({valid_from.date().isoformat()} -> {end_str}) "
            f"inserted into history without altering CURRENT memory."
        )
        affected = [stored.id] + [m.id for m in modified]
        self._log_audit(
            "INGEST_DECISION",
            DecisionType.HISTORICAL_INSERT,
            reason,
            scores,
            affected,
            source.id,
            datetime.now(timezone.utc),
        )
        return DecisionResult(
            decision=DecisionType.HISTORICAL_INSERT,
            ui_category="COEXIST",
            reason=reason,
            explanation=generate_explanation("HISTORICAL_INSERT", reason, scores, self.config),
            scores=scores,
            affected_memory_ids=affected,
            primary_memory=stored,
            extracted_fact=extracted_info,
        )

    def _finish_create(
        self,
        new_mem: MemoryRecord,
        source: Source,
        fact_confidence: float,
        decision: DecisionType,
        ui_category: str,
        reason: str,
        scores: dict[str, Any],
        extracted_info: dict[str, Any],
    ) -> DecisionResult:
        self.db.insert_memory(new_mem)
        self.db.add_provenance(
            ProvenanceEntry(
                id=new_id("prov"),
                memory_id=new_mem.id,
                source_id=source.id,
                base_trust=source.base_trust,
                fact_confidence=fact_confidence,
                timestamp=new_mem.valid_from,
                raw_text=new_mem.raw_text,
                action="ASSERTED",
            )
        )
        stored = self.db.get_memory(new_mem.id) or new_mem
        self._attach_effective_confidence(stored, eval_time=new_mem.valid_from)
        self._log_audit(
            "INGEST_DECISION",
            decision,
            reason,
            scores,
            [stored.id],
            source.id,
            datetime.now(timezone.utc),
        )
        return DecisionResult(
            decision=decision,
            ui_category=ui_category,
            reason=reason,
            explanation=generate_explanation(decision.value, reason, scores, self.config),
            scores=scores,
            affected_memory_ids=[stored.id],
            primary_memory=stored,
            extracted_fact=extracted_info,
        )

    def _finish_reject(
        self,
        new_mem: MemoryRecord,
        existing: MemoryRecord,
        source: Source,
        fact_confidence: float,
        scores: dict[str, Any],
        reason: str,
        extracted_info: dict[str, Any],
    ) -> DecisionResult:
        now_dt = datetime.now(timezone.utc)
        new_mem.status = MemoryStatus.REJECTED
        new_mem.valid_to = new_mem.valid_from
        self.db.insert_memory(new_mem)
        self.db.add_provenance(
            ProvenanceEntry(
                id=new_id("prov"),
                memory_id=new_mem.id,
                source_id=source.id,
                base_trust=source.base_trust,
                fact_confidence=fact_confidence,
                timestamp=new_mem.valid_from,
                raw_text=new_mem.raw_text,
                action="REJECTED",
            )
        )
        conflict = self.db.insert_conflict(
            ConflictEvent(
                id=new_id("cnf"),
                new_memory_id=new_mem.id,
                existing_memory_id=existing.id,
                decision=DecisionType.REJECT,
                reason=reason,
                scores=scores,
                resolved=True,
                winning_memory_id=existing.id,
                resolution_note="Auto-rejected by decision engine",
                timestamp=now_dt,
            )
        )
        stored = self.db.get_memory(new_mem.id) or new_mem
        self._attach_effective_confidence(stored, eval_time=new_mem.valid_from)
        affected = [new_mem.id, existing.id]
        self._log_audit("INGEST_DECISION", DecisionType.REJECT, reason, scores, affected, source.id, now_dt)
        return DecisionResult(
            decision=DecisionType.REJECT,
            ui_category="REJECT",
            reason=reason,
            explanation=generate_explanation("REJECT", reason, scores, self.config),
            scores=scores,
            affected_memory_ids=affected,
            primary_memory=stored,
            conflict_event_id=conflict.id,
            extracted_fact=extracted_info,
        )

    def resolve_conflict(self, conflict_id: str, req: ConflictResolveRequest) -> ConflictEvent:
        conflict = self.db.get_conflict(conflict_id)
        if not conflict:
            raise ValueError(f"Unknown conflict_id: {conflict_id}")
        if conflict.resolved:
            return conflict

        winner = self.db.get_memory(req.winning_memory_id)
        if not winner:
            raise ValueError(f"Unknown winning_memory_id: {req.winning_memory_id}")

        other_id = (
            conflict.existing_memory_id
            if conflict.new_memory_id == winner.id
            else conflict.new_memory_id
        )
        affected = [winner.id]
        winner.status = MemoryStatus.CURRENT
        winner.valid_to = None
        self.db.update_memory(winner)

        if other_id:
            loser = self.db.get_memory(other_id)
            if loser:
                if ensure_utc(loser.valid_from) < ensure_utc(winner.valid_from):
                    loser.status = MemoryStatus.HISTORICAL
                    loser.valid_to = winner.valid_from
                    winner.supersedes_id = loser.id
                    self.db.update_memory(winner)
                else:
                    loser.status = MemoryStatus.REJECTED
                    loser.valid_to = loser.valid_from
                self.db.update_memory(loser)
                affected.append(loser.id)
                propagate_revalidation(
                    self.db, loser, f"dispute resolved in favor of '{winner.value}'"
                )

        conflict.resolved = True
        conflict.winning_memory_id = winner.id
        conflict.resolution_note = req.resolution_note or f"Resolved by {req.resolved_by}"
        self.db.update_conflict(conflict)

        self._log_audit(
            event_type="CONFLICT_RESOLVED",
            decision=DecisionType.RESOLVED,
            reason=f"Conflict {conflict.id} resolved in favor of {winner.id} ('{winner.value}'). {conflict.resolution_note}",
            scores=conflict.scores,
            affected_ids=affected,
            actor=req.resolved_by,
            timestamp=datetime.now(timezone.utc),
        )
        return conflict
