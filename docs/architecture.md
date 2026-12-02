# MemoryMesh Architecture

## System Overview
MemoryMesh separates **deterministic conflict resolution** from optional natural-language extraction so that every memory state transition is reproducible, auditable, and functional with zero external API keys.

```mermaid
flowchart LR
    UI["React + Vite + Tailwind UI<br/>(Graph, Timeline, Feed, Ask, Sources)"] -->|REST JSON| API["FastAPI Server (/docs)"]
    API --> EXT["Fact Extractor<br/>(Regex/Template or Optional Gemini)"]
    EXT --> ENG["Deterministic Decision Engine"]
    ENG --> TEMP["Temporal Engine<br/>(Intervals & Out-of-Order)"]
    ENG --> CONF["Confidence & Provenance<br/>(Time Decay + Noisy-OR)"]
    ENG --> DEP["Dependency Graph<br/>(NetworkX DiGraph)"]
    ENG --> DB[("SQLite<br/>memories, sources, provenance,<br/>conflicts, append-only audit")]
    API --> RET["Context-Aware Retrieval<br/>(/query & /ask)"]
    RET --> DB
    RET --> TEMP
    RET --> CONF
```

## Decision Engine Flowchart

```mermaid
flowchart TD
    A["Incoming Fact: (subject, attribute, value, timestamp, source, context)"] --> B{"Existing memories for<br/>(subject, attribute)?"}
    B -->|No| C["CREATE (CURRENT)"]
    B -->|Yes| D{"Non-overlapping<br/>context?"}
    D -->|Yes, no active in same ctx| E["COEXIST (Both CURRENT)"]
    D -->|Same context active| F{"Valid_from < current.valid_from?"}
    F -->|Yes| G["Out-of-Order Check:<br/>Reinforce / Reject / HISTORICAL_INSERT"]
    F -->|No| H{"Same value?"}
    H -->|Yes| I["REINFORCE (Noisy-OR + Add Provenance)"]
    H -->|No| J{"Value refines old?"}
    J -->|Yes| K["MODIFY (Archive old, store refined CURRENT)"]
    J -->|No| L{"Compare eff_new vs eff_old"}
    L -->|"eff_new < eff_old - margin"| M["REJECT (Store REJECTED, keep CURRENT)"]
    L -->|"|margin| <= 0.10 & within window"| N["DISPUTED (Flag both for manual review)"]
    L -->|"eff_new >= eff_old"| O["REPLACE (Old HISTORICAL, new CURRENT, propagate NEEDS_REVALIDATION)"]
```

## Confidence & Provenance Model
For a single source assertion:
$$\text{eff\_conf} = (\text{base\_trust})^{w_t} \times (\text{fact\_confidence})^{w_c} \times \left(0.5^{\frac{\text{age\_days}}{\text{half\_life\_days}}}\right)^{w_r}$$

When multiple independent sources corroborate the same fact (`REINFORCE`), MemoryMesh combines their decayed effective confidences using noisy-OR:
$$\text{combined} = \min\left(0.99,\; 1 - \prod_{i=1}^{k} (1 - \text{eff\_conf}_i)\right)$$

## Dependency Propagation
`MemoryRecord.depends_on` forms a directed acyclic/cyclic-safe graph in `networkx.DiGraph`. Whenever a memory is `REPLACED`, `MODIFIED`, or resolved after a `DISPUTED` conflict, `nx.descendants(G, changed_id)` flags all transitive active dependents with `needs_revalidation = true` and a human-readable reason.
