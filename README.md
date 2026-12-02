# MemoryMesh: Conflict-Aware Long-Term AI Memory

**MemoryMesh** is a deterministic, conflict-aware long-term memory system for AI agents. Instead of blindly appending facts, MemoryMesh evaluates every incoming claim against existing knowledge using temporal validity intervals, source trust with half-life decay, noisy-OR corroboration, context scoping, and NetworkX dependency propagation—deciding whether to **CREATE**, **REINFORCE (DUPLICATE)**, **COEXIST**, **MODIFY**, **REPLACE**, **REJECT**, **HISTORICAL_INSERT**, or flag **DISPUTED**.

---

## Problem Statement
AI agents store memories over long horizons, but real-world knowledge becomes:
- **Outdated** (*"Server A uses Python 3.10"* -> *"Server A migrated to Python 3.12"*)
- **Contradictory** (a low-trust Slack rumor vs. an admin or monitoring agent)
- **Duplicated** (multiple independent sources corroborating the same fact)
- **Context-dependent** (`env=prod` vs. `env=staging`)
- **Out-of-order** (late-arriving historical facts from 2025 arriving after 2026 updates)
- **Interdependent** (downstream services that must be re-validated when upstream dependencies change)

---

## Architecture

```mermaid
flowchart LR
    UI["React + Vite + Tailwind UI<br/>(Force Graph, Timeline, Feed, Ask, Sources)"] -->|REST| API["FastAPI (/docs)"]
    API --> EXT["Extractor<br/>(Deterministic Regex/Template + Optional Gemini)"]
    EXT --> ENG["Core Decision Engine"]
    ENG --> TEMP["Temporal Engine"]
    ENG --> CONF["Confidence & Provenance<br/>(Decay + Noisy-OR)"]
    ENG --> DEP["NetworkX Dependency Graph"]
    ENG --> DB[("SQLite + Append-Only Audit Log")]
    API --> RET["Context & Time-Travel Query (/query, /ask)"]
    RET --> DB
```

## Decision Engine Flowchart

```mermaid
flowchart TD
    Start["Incoming Fact (subject, attribute, value, valid_from, source, context)"] --> Exists{"Same (subject, attribute)<br/>exists?"}
    Exists -->|No| Create["CREATE (CURRENT)"]
    Exists -->|Yes| Ctx{"Non-overlapping<br/>context?"}
    Ctx -->|Yes| Coexist["COEXIST (Both CURRENT)"]
    Ctx -->|Same context| Order{"valid_from < current.valid_from?"}
    Order -->|Yes| OOO["Out-of-Order:<br/>HISTORICAL_INSERT / REINFORCE / REJECT"]
    Order -->|No| Dup{"Same value?"}
    Dup -->|Yes| Reinforce["REINFORCE (Noisy-OR + Add Provenance)"]
    Dup -->|No| Ref{"Refinement<br/>(e.g. 3.12 -> 3.12.4)?"}
    Ref -->|Yes| Modify["MODIFY (Preserve old as HISTORICAL)"]
    Ref -->|No| Score{"Compare eff_new vs eff_old"}
    Score -->|"eff_new < eff_old - margin"| Reject["REJECT (Store REJECTED)"]
    Score -->|"|margin| <= 0.10 & close time"| Disputed["DISPUTED (Human Review)"]
    Score -->|"eff_new >= eff_old"| Replace["REPLACE (Old HISTORICAL + Flag Dependents)"]
```

---

## Quick Start

### Prerequisites
- Python 3.11+
- Node.js 18+

### 1. Install Dependencies
```bash
pip install -r requirements.txt
cd frontend && npm install && cd ..
```

*(Optional)* Copy `.env.example` to `.env` and add `GEMINI_API_KEY` if you want LLM-assisted extraction and explanations. **No API key is required**—the core engine and rule-based extractor work 100% deterministically offline.

### 2. Run Everything

**One command (Windows):**
```bat
run.bat
```

**One command (macOS / Linux):**
```bash
chmod +x run.sh && ./run.sh
```

**Or run individually:**
- Backend: `python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload` (API docs at `http://127.0.0.1:8000/docs`)
- Frontend: `cd frontend && npm run dev` (UI at `http://127.0.0.1:5173`)
- CLI Seed Demo: `python -m backend.demo`

### 3. Run Tests
```bash
python -m pytest -v
```

---

## API Summary
| Method & Path | Description |
|---|---|
| `POST /memories/ingest` | Ingest free-text or structured memory; returns decision, scores, affected IDs |
| `POST /memories/ingest-batch` | Batch ingest multiple facts |
| `GET /memories`, `GET /memories/{id}` | List/filter memories (`subject`, `attribute`, `status`, `needs_revalidation`) |
| `GET /memories/{id}/provenance` | Full provenance chain, supersession history, and related conflicts |
| `GET /memories/{id}/history` | Chronological validity history for `(subject, attribute, context)` |
| `GET /graph` | Nodes & edges (`supersedes`, `depends_on`, `conflicts_with`, `supported_by`), supports `?as_of=` |
| `GET /conflicts`, `POST /conflicts/{id}/resolve` | View & manually resolve `DISPUTED` conflicts |
| `GET /query`, `POST /ask` | Context-aware & time-travel retrieval + natural-language `/ask` |
| `GET/POST/PUT /sources` | Manage sources and edit live trust scores / half-life |
| `GET /demo/steps`, `POST /demo/step/{i}`, `POST /demo/load`, `POST /demo/reset` | Interactive step-through or idempotent full demo |
| `GET /audit` | Append-only audit log of every decision |

---

## Demo Walkthrough
See [docs/demo-script.md](docs/demo-script.md) for the full 5-minute narrated walkthrough and [docs/architecture.md](docs/architecture.md) for deep technical details.

## Limitations & Future Work
- **Deterministic NLP scope:** Without `GEMINI_API_KEY`, the regex/template extractor targets declarative infrastructure, configuration, dependency, and attribute statements; adding spaCy/GLiNER or embedding-based entity linking would broaden arbitrary prose coverage.
- **Entity alias resolution:** Currently matches `(subject, attribute)` case-insensitively; adding canonical alias tables (e.g., `"svc-billing"` <-> `"Billing Service"`) is a natural next step.
- **Multi-tenant auth & vector hybrid retrieval:** Adding workspace isolation and semantic embedding retrieval alongside structured `(subject, attribute, context)` indexing.
