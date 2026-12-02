"""NetworkX dependency graph and NEEDS_REVALIDATION propagation."""

from __future__ import annotations

from typing import Optional

import networkx as nx

from backend.database import Database
from backend.models import MemoryRecord, MemoryStatus


def build_dependency_graph(memories: list[MemoryRecord]) -> nx.DiGraph:
    """
    Build a directed graph where edge (u -> v) means memory `v` depends on memory `u`.
    Traversing `nx.descendants(g, u)` finds all transitive dependents of `u`.
    """
    g = nx.DiGraph()
    for mem in memories:
        g.add_node(mem.id, memory=mem)
    for mem in memories:
        for parent_id in mem.depends_on:
            if parent_id in g and parent_id != mem.id:
                g.add_edge(parent_id, mem.id)
    return g


def resolve_implicit_dependencies(
    subject: str,
    attribute: str,
    value: str,
    explicit_ids: list[str],
    depends_on_refs: list[dict[str, str]],
    all_memories: list[MemoryRecord],
) -> list[str]:
    """
    Resolve explicit IDs, (subject, attribute) refs, and implicit semantic dependencies:
    - If `attribute == "host"` (e.g. "Billing Service runs on Server A"), link to CURRENT
      memories about `value` (Server A).
    - If `attribute.startswith("required_")` (e.g. "Billing Service requires Python 3.10"),
      link to CURRENT memories of any host that `subject` runs on, or matching `python_version`.
    """
    resolved = list(dict.fromkeys(explicit_ids))
    current_mems = [m for m in all_memories if m.status == MemoryStatus.CURRENT]

    for ref in depends_on_refs:
        r_subj = ref.get("subject", "").strip().lower()
        r_attr = ref.get("attribute", "").strip().lower()
        for m in current_mems:
            if m.subject.lower() == r_subj and (not r_attr or m.attribute.lower() == r_attr):
                if m.id not in resolved:
                    resolved.append(m.id)

    if attribute == "host":
        target_subj = value.strip().lower()
        for m in current_mems:
            if m.subject.lower() == target_subj and m.id not in resolved:
                resolved.append(m.id)

    if attribute.startswith("required_"):
        target_attr = attribute.removeprefix("required_")
        # Find hosts that `subject` runs on
        hosts = {
            m.value.strip().lower()
            for m in current_mems
            if m.subject.lower() == subject.strip().lower() and m.attribute == "host"
        }
        for m in current_mems:
            if m.attribute.lower() == target_attr and (
                not hosts or m.subject.strip().lower() in hosts
            ):
                if m.id not in resolved:
                    resolved.append(m.id)

    return resolved


def propagate_revalidation(
    db: Database,
    changed_memory: MemoryRecord,
    change_summary: str,
) -> list[dict[str, str]]:
    """
    Traverse dependents of `changed_memory` via NetworkX and flag active/disputed ones
    with `needs_revalidation = True` and a clear reason.
    """
    all_mems = db.list_memories()
    g = build_dependency_graph(all_mems)
    if changed_memory.id not in g:
        return []

    dependent_ids = nx.descendants(g, changed_memory.id)
    flagged: list[dict[str, str]] = []
    mem_by_id = {m.id: m for m in all_mems}

    reason = f"depends on {changed_memory.subject} {changed_memory.attribute} ({change_summary})"

    for dep_id in sorted(dependent_ids):
        dep = mem_by_id.get(dep_id)
        if not dep:
            continue
        if dep.status in {MemoryStatus.REJECTED, MemoryStatus.HISTORICAL}:
            continue
        dep.needs_revalidation = True
        dep.revalidation_reason = reason
        db.update_memory(dep)
        flagged.append(
            {
                "memory_id": dep.id,
                "subject": dep.subject,
                "attribute": dep.attribute,
                "value": dep.value,
                "reason": reason,
            }
        )
    return flagged
