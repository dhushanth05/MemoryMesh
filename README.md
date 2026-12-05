# MemoryMesh

**Conflict-aware long-term AI memory with temporal validity, source provenance, confidence decay, and dependency propagation.**

[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![SQLite](https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![NetworkX](https://img.shields.io/badge/NetworkX-3.3%2B-2C5AA0)](https://networkx.org/)
[![Tests](https://img.shields.io/badge/pytest-18%20passed-2F7D4F)](#11-run-the-tests)
[![License: MIT](https://img.shields.io/badge/License-MIT-C2410C)](LICENSE)

> Built for **SNH Hackathon (Build. Break. Innovate.)** — Problem Statement **SNH-AI-03**: *MemoryMesh: Conflict-Aware Long-Term AI Memory*.

## Table of Contents
- [The Problem](#1-the-problem)
- [What MemoryMesh Does](#2-what-memorymesh-does)
- [Mapping to Hackathon Expected Output](#3-mapping-to-hackathon-expected-output)
- [Key Features](#4-key-features)
- [How the Decision Engine Works](#5-how-the-decision-engine-works)
- [Architecture](#6-architecture)
- [Demo Walkthrough](#7-demo-walkthrough)
- [Quick Start](#8-quick-start)
- [Run the Tests](#9-run-the-tests)
- [API Reference](#10-api-reference)
- [Project Structure](#11-project-structure)
- [Design Decisions](#12-design-decisions)
- [Limitations and Future Work](#13-limitations-and-future-work)
- [Team and Links](#14-team-and-links)
- [License and Acknowledgements](#15-license-and-acknowledgements)

---

## 1. The Problem
Most AI agent memory pipelines blindly **store → retrieve → generate**. In production, facts become outdated, contradictory, duplicated, context-dependent, and partially reliable. If Memory 1 says *"Server A uses Python 3.10"* and a month later Memory 2 says *"Server A migrated to Python 3.12"*, appending both leaves two active truths in the store—causing retrieval to surface stale or conflicting answers.

## 2. What MemoryMesh Does
For every incoming fact, MemoryMesh extracts `(subject, attribute, value, valid_from, source, context)` and deterministically decides whether to **REPLACE**, **MODIFY**, **COEXIST** with, **REINFORCE**, **REJECT**, **HISTORICAL_INSERT**, or flag **DISPUTED** against existing memory. It closes old validity intervals instead of deleting history, weights sources by trust with exponential half-life decay, and propagates `NEEDS_REVALIDATION` alerts across dependent memories.

## 3. Mapping to Hackathon Expected Output
| Required Output | Where It Lives in This Repo |
|---|---|
| **Memory graph** | [backend/main.py](backend/main.py) (`GET /graph`), [backend/dependency.py](backend/dependency.py), [frontend/src/components/MemoryGraph.tsx](frontend/src/components/MemoryGraph.tsx) |
| **Contradiction engine** | [backend/engine.py](backend/engine.py) (`MemoryEngine.ingest`, `resolve_conflict`), [backend/config.py](backend/config.py) |
| **Temporal reasoning** | [backend/temporal.py](backend/temporal.py) (`parse_timestamp`, `is_valid_at`, `insert_out_of_order_historical`), [frontend/src/components/TimelineView.tsx](frontend/src/components/TimelineView.tsx) |
| **Provenance tracker** | [backend/confidence.py](backend/confidence.py), [backend/database.py](backend/database.py) (`provenance` & `audit_logs`), [frontend/src/components/ProvenanceDrawer.tsx](frontend/src/components/ProvenanceDrawer.tsx) |
| **Context-aware retrieval** | [backend/retrieval.py](backend/retrieval.py) (`query_memories`, `ask_memory`), [frontend/src/components/AskLauncher.tsx](frontend/src/components/AskLauncher.tsx) |
| **Conflicting-information demo** | [backend/demo.py](backend/demo.py) (`load_demo_scenario`, `execute_demo_step`), [docs/demo-script.md](docs/demo-script.md) |

---

## 4. Key Features

### Decision Outcomes
| Decision | Rule | Example |
|---|---|---|
| `CREATE` | First memory seen for `(subject, attribute)` | *"Server A uses Python 3.10"* → `CURRENT` |
| `REINFORCE` | Same value & same context; noisy-OR boost + add provenance | Monitoring repeats `3.10` → confidence `0.50 → 0.97` |
| `COEXIST` | Non-overlapping context (e.g. `env=prod` vs `env=staging`) | `Server A staging uses Python 3.11` → both `CURRENT` |
| `MODIFY` | Value refines existing value (`3.12 → 3.12.4`); prior closed | `3.12` becomes `HISTORICAL`, `3.12.4` becomes `CURRENT` |
| `REPLACE` | Newer fact with `eff_new >= eff_old` replaces old & flags dependents | `Server A migrated to Python 3.12` replaces `3.10` |
| `REJECT` | Clearly lower effective confidence (`eff_new < eff_old - margin`) or weak rumor | Slack rumor `3.9` (`0.30`) rejected against `3.12` (`0.90`) |
| `DISPUTED` | Conflicting claims within `dispute_margin` (`0.10`) & `7` days | Admin (`0.90`) `Node 20` vs Scanner (`0.92`) `Node 22` |
| `HISTORICAL_INSERT` | Out-of-order past fact (`valid_from < current.valid_from`) inserted cleanly | `used Python 3.8 in 2025` inserted `[2025-06-01, 2026-01-10)` |

- **Time-travel queries**: Query `GET /query?as_of=...`, `GET /graph?as_of=...`, or scrub the bottom `As-of` slider (`TimelineView.tsx`) to inspect exact state at any past date.
- **Source trust & half-life decay**: Each `Source` has editable `base_trust` (`0–1`) and `decay_half_life_days` (via `PUT /sources/{id}` or the `Sources` drawer).
- **Dependency propagation**: `networkx.DiGraph` (`nx.descendants`) flags downstream memories `NEEDS_REVALIDATION` whenever upstream memories change or resolve.
- **Context-aware retrieval & Ask memory**: `GET /query` and `POST /ask` exclude `REJECTED` memories by default, prefer matching contexts, and cite matched IDs and confidence.
- **Append-only audit trail**: Every ingest decision and manual conflict resolution writes an immutable row to `audit_logs` (`GET /audit`).
- **Interactive guided tour**: Built-in 10-step spotlight walkthrough ([Tour.tsx](frontend/src/components/Tour.tsx)) on load (bypass anytime with `?tour=off`).

---

## 5. How the Decision Engine Works

```mermaid
flowchart TD
    In["Incoming Fact: (subject, attribute, value, valid_from, source, context)"] --> Exists{"Existing memories for<br/>(subject, attribute)?"}
    Exists -->|No| Create["CREATE (CURRENT)"]
    Exists -->|Yes| Ctx{"Non-overlapping context<br/>and none active in same ctx?"}
    Ctx -->|Yes| Coexist["COEXIST (Keep both CURRENT)"]
    Ctx -->|No| Order{"valid_from < current.valid_from?"}
    Order -->|Yes| OOO["Out-of-Order Check:<br/>REINFORCE / REJECT / HISTORICAL_INSERT"]
    Order -->|No| Dup{"Same value as CURRENT?"}
    Dup -->|Yes| Reinforce["REINFORCE (Noisy-OR + Add Provenance)"]
    Dup -->|No| Ref{"Value refines existing?"}
    Ref -->|Yes| Modify["MODIFY (Close old as HISTORICAL, store CURRENT)"]
    Ref -->|No| Score{"Compare eff_new vs eff_old"}
    Score -->|"eff_new < eff_old - 0.10"| Reject["REJECT (Store REJECTED, keep CURRENT)"]
    Score -->|"abs(margin) <= 0.10 & within 7d"| Disputed["DISPUTED (Flag both for human review)"]
    Score -->|"eff_new >= eff_old"| Replace["REPLACE (Old HISTORICAL, new CURRENT, flag dependents)"]
```

**Confidence & Corroboration Formula** ([backend/confidence.py](backend/confidence.py), [backend/config.py](backend/config.py)):
```text
decay(age_days, half_life) = 0.5 ** (max(0, age_days) / half_life)
effective_confidence       = (base_trust ** w_t) * (fact_confidence ** w_c) * (decay ** w_r)
noisy_or(eff_1..eff_k)     = min(0.99, 1 - prod(1 - eff_i))   # one latest assertion per source_id
```
Defaults in `EngineConfig`: `w_t = w_c = w_r = 1.0`, `dispute_margin = 0.10`, `dispute_time_window_days = 7`, `default_half_life_days = 90.0`, `min_historical_confidence = 0.35`.

---

## 6. Architecture

```mermaid
flowchart LR
    UI["React + Vite + Tailwind UI<br/>(Single-Screen Archive Ledger)"] -->|REST JSON| API["FastAPI (/docs)"]
    API --> EXT["Fact Extractor<br/>(Regex/Template or Optional Gemini)"]
    EXT --> ENG["Deterministic Decision Engine"]
    ENG --> TEMP["Temporal Intervals"]
    ENG --> CONF["Confidence & Provenance"]
    ENG --> DEP["NetworkX Dependency Graph"]
    ENG --> DB[("SQLite<br/>memories, sources, provenance,<br/>conflicts, audit_logs")]
    API --> RET["Context & Time-Travel Retrieval<br/>(/query & /ask)"]
    RET --> DB
```

> **Zero-API-key guarantee:** All conflict decisions, temporal splitting, confidence decay, dependency propagation, and retrieval are **100% deterministic** and work offline with no API key. `GEMINI_API_KEY` is optional and used only to assist free-text fact extraction and natural-language explanations (falling back automatically to regex/templates on absence or error). Deep architecture details live in [docs/architecture.md](docs/architecture.md).

---

## 7. Demo Walkthrough

Seeded sources (`backend/demo.py`): **Prod Monitoring Agent** (`0.95`, `system_log`), **Security Scanner** (`0.92`, `system_log`), **Admin Rahul** (`0.90`, `human_admin`), **Old Wiki** (`0.50`, `document`, `30d` half-life), **Slack Rumor** (`0.30`, `rumor`, `30d` half-life).

| Step | Event | Source | Expected Decision |
|---|---|---|---|
| 1 | `Server A uses Python 3.10` (`2026-01-10`, `env=prod`) | Old Wiki | `CREATE` (`CURRENT`) |
| 2 | `Server A uses Python 3.10` (`2026-02-01`, `env=prod`) | Prod Monitoring Agent | `REINFORCE` (2 sources) |
| 3a | `Billing Service runs on Server A` (`2026-02-05`) | Admin Rahul | `CREATE` (`depends_on` 3.10) |
| 3b | `Billing Service requires Python 3.10` (`2026-02-05`) | Admin Rahul | `CREATE` (`depends_on` 3.10) |
| 4 | `Server A migrated to Python 3.12` (`2026-03-15`, `env=prod`) | Admin Rahul | `REPLACE` (3.10 → `HISTORICAL`; Billing flagged) |
| 5 | `Server A is still on Python 3.9` (`2026-04-01`, `env=prod`) | Slack Rumor | `REJECT` (low trust) |
| 6 | `Server A staging uses Python 3.11` (`2026-04-02`, `env=staging`) | Prod Monitoring Agent | `COEXIST` (`env=staging`) |
| 7 | `Server A uses Python 3.12.4` (`2026-04-05`, `env=prod`) | Admin Rahul | `MODIFY` (refinement) |
| 8 | `Server A used Python 3.8 in 2025` (`2025-06-01`, `env=prod`) | Admin Rahul | `HISTORICAL_INSERT` |
| 9a | `Auth Service uses Node 20` (`2026-04-10 10:00`, `env=prod`) | Admin Rahul | `CREATE` |
| 9b | `Auth Service uses Node 22` (`2026-04-10 12:00`, `env=prod`) | Security Scanner | `DISPUTED` (human review) |

**Ask memory verification queries:**
- *"What does Server A use now?"* → `Server A currently uses Python 3.12.4 in prod (env=prod).`
- *"What did Server A use in February?"* → `3.10` (`HISTORICAL`, valid `2026-01-10` → `2026-03-15`)
- *"What does Server A staging use?"* → `3.11` (`CURRENT`, `env=staging`)
- *"Which memories need re-validation?"* → `Billing Service` (`host=Server A` and `required_python_version=3.10`)

See [docs/demo-script.md](docs/demo-script.md) for the timed narration script.

---

## 8. Quick Start

### Prerequisites
- **Python 3.11+**
- **Node.js 18+**

### Setup
```bash
git clone <YOUR_REPO_URL>
cd "SNH'26"

# Python virtual environment & dependencies
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

# Frontend dependencies
cd frontend && npm install && cd ..

# Optional: copy .env.example to .env (GEMINI_API_KEY is optional)
cp .env.example .env
```

### Run Both Servers
- **One command (Windows):** `run.bat`
- **One command (macOS / Linux):** `chmod +x run.sh && ./run.sh`
- **Manual (two terminals):**
  1. Backend: `python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload`
  2. Frontend: `cd frontend && npm run dev`

**URLs:**
- Frontend UI: `http://127.0.0.1:5173/` (open `http://127.0.0.1:5173/?tour=off` to skip the guided tour)
- Backend API & Swagger Docs: `http://127.0.0.1:8000/docs`

---

## 9. Run the Tests
```bash
python -m pytest -v
```
Verified output: **`18 passed in 0.73s`** across 6 test modules:
- [tests/test_decision_engine.py](tests/test_decision_engine.py): `REINFORCE`, `COEXIST`, `MODIFY`, `REPLACE`, `REJECT` (rumor & older contradiction), `DISPUTED` + resolution.
- [tests/test_temporal.py](tests/test_temporal.py): relative phrase parsing, out-of-order interval splitting, time-travel validity.
- [tests/test_confidence.py](tests/test_confidence.py): half-life decay and noisy-OR corroboration.
- [tests/test_dependencies.py](tests/test_dependencies.py): NetworkX `NEEDS_REVALIDATION` propagation.
- [tests/test_retrieval.py](tests/test_retrieval.py): context-aware `/query` and `/ask` verification.
- [tests/test_demo_e2e.py](tests/test_demo_e2e.py): full 11-step API flow, idempotent `/demo/load`, `/demo/step/{i}`, batch ingest, and live source trust edit.

---

## 10. API Reference
| Method & Endpoint | Description |
|---|---|
| `POST /memories/ingest`, `POST /memories/ingest-batch` | Ingest free-text or structured memory; returns decision, scores, affected IDs |
| `GET /memories`, `GET /memories/{id}` | List/filter memories (`subject`, `attribute`, `status`, `needs_revalidation`) |
| `GET /memories/{id}/provenance`, `GET /memories/{id}/history` | Assertion provenance chain, supersession chain, and context history |
| `GET /graph` | Graph nodes and edges (`supersedes`, `depends_on`, `conflicts_with`, `supported_by`), supports `?as_of=` |
| `GET /conflicts`, `POST /conflicts/{id}/resolve` | List conflicts (`?unresolved_only=true`) and resolve `DISPUTED` pairs |
| `GET /query`, `POST /ask` | Context-aware time-travel query and natural-language Q&A |
| `GET /sources`, `POST /sources`, `PUT /sources/{id}` | Inspect and update live source trust scores and half-life decay |
| `GET /demo/steps`, `POST /demo/step/{i}`, `POST /demo/load`, `POST /demo/reset` | Inspect steps, step through one-by-one, load full demo, or reset |
| `GET /audit`, `GET /health` | Append-only audit log and engine mode/config status |

---

## 11. Project Structure
```text
├── .env.example                 # Optional GEMINI_API_KEY and engine threshold defaults
├── LICENSE                      # MIT License
├── README.md                    # Project overview and quick start
├── requirements.txt             # Python dependencies
├── run.bat / run.sh             # One-command backend + frontend launchers
├── backend/
│   ├── config.py                # EngineConfig weights, dispute margin, decay & env loading
│   ├── models.py                # Pydantic v2 models and enums
│   ├── database.py              # SQLite persistence + append-only audit_logs
│   ├── extractor.py             # Deterministic regex/template extractor + optional Gemini
│   ├── temporal.py              # Interval checks, relative date parsing, out-of-order backfill
│   ├── confidence.py            # Time decay, noisy-OR corroboration, effective confidence
│   ├── dependency.py            # NetworkX DiGraph and NEEDS_REVALIDATION propagation
│   ├── engine.py                # Core MemoryEngine decision and conflict-resolution logic
│   ├── retrieval.py             # Context-aware /query and natural-language /ask
│   ├── demo.py                  # 11-step demo scenario, step runner, and CLI seed script
│   └── main.py                  # FastAPI application and REST endpoints
├── frontend/src/
│   ├── App.tsx                  # Single-screen desktop dashboard & state orchestration
│   ├── api/client.ts            # Typed fetch client for FastAPI endpoints
│   ├── types/memory.ts          # TypeScript interfaces matching backend schemas
│   └── components/
│       ├── TopBar.tsx           # Wordmark, demo controls, + Add fact, Sources, stat chips
│       ├── MemoryGraph.tsx      # react-force-graph-2d canvas, curved edges, label collision guard
│       ├── DecisionFeed.tsx     # Ledger decision feed with left color bars & score pills
│       ├── ConflictsPanel.tsx   # Conflicts & review and Needs re-validation accordions
│       ├── TimelineView.tsx     # Collapsible bottom strip with As-of slider & validity bars
│       ├── IngestPopover.tsx    # Toolbar-anchored + Add fact form
│       ├── SourcesDrawer.tsx    # Right-side drawer for live source trust editing
│       ├── ProvenanceDrawer.tsx # Memory provenance, supersession chain, and conflicts drawer
│       ├── AskLauncher.tsx      # Floating bottom-right Ask memory panel & mobile bottom sheet
│       └── Tour.tsx             # 10-step spotlight guided tour (?tour=off to skip)
├── tests/                       # Pytest suite (18 tests across engine, temporal, API, demo)
└── docs/
    ├── architecture.md          # Detailed system architecture and confidence math
    └── demo-script.md           # Timed 5-minute narration script
```

---

## 12. Design Decisions
- **Deterministic core, optional LLM**: Conflict decisions never depend on an LLM call; Gemini is strictly an optional parser/explainer so behavior is reproducible and API-key free.
- **Close validity intervals instead of deleting**: Superseded or refined facts transition to `HISTORICAL` with `valid_to = new.valid_from`, preserving point-in-time truth for time-travel queries.
- **Escalate close disputes to humans**: When competing claims land within `dispute_margin` (`0.10`) and `dispute_time_window_days` (`7`), both become `DISPUTED` for explicit resolution.
- **Time-decayed source trust**: Old assertions lose weight over `decay_half_life_days` so stale documents cannot block fresh telemetry or admin updates.
- **Append-only audit log**: Every decision and manual resolution appends a permanent `AuditLogEntry` with score breakdowns and affected IDs.

---

## 13. Limitations and Future Work
- **Rule-based extractor scope**: Without `GEMINI_API_KEY`, extraction targets declarative infrastructure/attribute/dependency patterns (`uses`, `migrated to`, `runs on`, `requires`, `is`).
- **Exact-match entity resolution**: `(subject, attribute)` matching is case-insensitive exact text; canonical entity aliases or embedding-based linking are future work.
- **Single-user SQLite & no auth**: Currently targets local hackathon/single-agent demos without multi-tenant auth or concurrency locking.
- **Next steps**: Hybrid vector + structured retrieval, learned source reliability calibration from human resolutions, and multi-agent shared memory namespaces.

---

## 14. Team and Links
- **Team Name:** `[ADD TEAM NAME]`
- **Members:** `[ADD MEMBER NAMES]`
- **College:** `[ADD COLLEGE NAME]`
- **Demo Video:** `[ADD LINK]`
- **Presentation Slides:** `[ADD LINK]`

---

## 15. License and Acknowledgements
Licensed under the [MIT License](LICENSE). Built with FastAPI, Pydantic v2, NetworkX, SQLite, React, Vite, Tailwind CSS, and `react-force-graph-2d`.
