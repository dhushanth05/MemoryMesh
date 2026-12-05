# MemoryMesh Architecture

## System Overview
MemoryMesh separates **deterministic conflict resolution** from optional natural-language extraction so every memory transition is reproducible, auditable, and functional with **zero external API keys**.

```mermaid
flowchart LR
    UI["React + Vite + Tailwind UI<br/>(Single-Screen Archive Ledger)"] -->|REST JSON| API["FastAPI Server (/docs)"]
    API --> EXT["Fact Extractor<br/>(Rule-Based or Optional Gemini)"]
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
    A["Incoming Fact: (subject, attribute, value, valid_from, source, context)"] --> B{"Existing memories for<br/>(subject, attribute)?"}
    B -->|No| C["CREATE (CURRENT)"]
    B -->|Yes| D{"Non-overlapping<br/>context?"}
    D -->|Yes, none active in same ctx| E["COEXIST (Both CURRENT)"]
    D -->|Same context active| F{"valid_from < current.valid_from?"}
    F -->|Yes| G["Out-of-Order:<br/>REINFORCE / REJECT / HISTORICAL_INSERT"]
    F -->|No| H{"Same value?"}
    H -->|Yes| I["REINFORCE (Noisy-OR + Add Provenance)"]
    H -->|No| J{"Refines existing value?"}
    J -->|Yes| K["MODIFY (Close old, store refined CURRENT)"]
    J -->|No| L{"Compare eff_new vs eff_old"}
    L -->|"eff_new < eff_old - dispute_margin"| M["REJECT (Store REJECTED, keep CURRENT)"]
    L -->|"abs(margin) <= dispute_margin & close time"| N["DISPUTED (Mark both for human review)"]
    L -->|"eff_new >= eff_old"| O["REPLACE (Old HISTORICAL, new CURRENT, flag dependents)"]
```

## Confidence & Provenance Model
Implemented in `backend/confidence.py` and configured in `backend/config.py` (`trust_weight = 1.0`, `confidence_weight = 1.0`, `recency_weight = 1.0`, `default_half_life_days = 90.0`, `dispute_margin = 0.10`, `dispute_time_window_days = 7`, `max_corroborated_confidence = 0.99`, `min_historical_confidence = 0.35`):

For a single source assertion evaluated at time $t_{\text{eval}}$:
$$\text{decay} = 0.5^{\frac{\max(0,\, \text{age\_days})}{\text{half\_life\_days}}}$$
$$\text{eff\_conf} = (\text{base\_trust})^{w_t} \times (\text{fact\_confidence})^{w_c} \times (\text{decay})^{w_r}$$

When multiple independent sources corroborate the same `(subject, attribute, value, context)` (`REINFORCE`), MemoryMesh takes the latest assertion per unique `source_id` and combines their decayed effective confidences via noisy-OR:
$$\text{combined} = \min\left(0.99,\; 1 - \prod_{i=1}^{k} (1 - \text{eff\_conf}_i)\right)$$

## Temporal Reasoning & Out-of-Order Insertion
Implemented in `backend/temporal.py`:
- Every `MemoryRecord` carries `[valid_from, valid_to)` (`valid_to = None` while active).
- `parse_timestamp()` parses ISO-8601 strings and relative phrases (`yesterday`, `last week`, `last month`, `in 2025`, `in February`, `N days ago`) against `reference_date`.
- `insert_out_of_order_historical()` inserts late-arriving historical facts strictly before `current.valid_from` into their chronological slot as `HISTORICAL`, splitting any enclosing historical interval and updating `supersedes_id` links without altering `CURRENT`.

## Dependency Propagation
Implemented in `backend/dependency.py`:
- `MemoryRecord.depends_on` forms a directed graph in `networkx.DiGraph` (`u -> v` means `v` depends on `u`).
- Implicit semantic dependencies are also resolved on ingest (`"Billing Service runs on Server A"` -> `host`, `"Billing Service requires Python 3.10"` -> `required_python_version`).
- On `REPLACE`, `MODIFY`, or manual conflict resolution, `nx.descendants(G, changed_id)` traverses all transitive dependents safely and flags active ones with `needs_revalidation = True` and a reason string.

## Single-Screen Archive Ledger Frontend
Implemented in `frontend/src/`:
- **Compact Top Bar (`TopBar.tsx`)**: Wordmark, deterministic/LLM mode pill, `[Load Demo]`, `[Step Through Demo (n/11)]` with `Next:` caption, `[Reset]`, `[+ Add fact]` popover trigger, `[Sources]` drawer trigger, and live status dot counters.
- **Main Split (`App.tsx`)**:
  - **Left (~68%)**: `MemoryGraph.tsx` (`react-force-graph-2d`) with status & edge legends above the canvas, `ResizeObserver` auto-fit, subject clustering, curved parallel edges, and priority label collision hiding.
  - **Right (~32%)**: `DecisionFeed.tsx` (`38%` height, internal scroll) + `ConflictsPanel.tsx` collapsible accordions (`Conflicts & review` auto-opened when unresolved disputes exist; `Needs re-validation` collapsed by default).
- **Bottom Strip (`TimelineView.tsx`)**: Collapsible bar (`56px` collapsed by default, expands upward to `280px` with date ticks and validity bars), keeping the `As-of` time-travel slider and date presets accessible in both states.
- **Overlays**: `IngestPopover.tsx` (`+ Add fact`), `SourcesDrawer.tsx` (`Sources` trust sliders), `ProvenanceDrawer.tsx` (node provenance & supersession inspector), `AskLauncher.tsx` (fixed `400x560px` bottom-right Ask memory panel / `75vh` mobile sheet), and `Tour.tsx` (10-step spotlight tour, skipped via `?tour=off`).
