# MemoryMesh — 5-Minute Demo Narration Script

**Setup before recording:**
- Run `.\run.bat` (Windows) or `./run.sh` (Linux/macOS), or start backend (`python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000`) and frontend (`cd frontend && npm run dev`).
- Open `http://127.0.0.1:5173/?tour=off` (append `?tour=off` to skip the guided tour while recording). Click **Reset** if needed so the ledger starts clean.

---

### [0:00 – 0:40] The Problem & Architecture
- **Narration:** "AI agents store facts, but real-world knowledge becomes outdated, contradictory, duplicated, and context-dependent. MemoryMesh is a conflict-aware long-term memory engine. Everything here runs deterministically with zero API keys—and optionally uses Gemini only to extract structured facts from free text."
- **Visual cue:** Point to the **Deterministic** / **LLM-assisted (Gemini)** pill in the top bar, then click the **Sources** gear button in the top bar to show the right-side drawer (Monitoring Agent `0.95`, Security Scanner `0.92`, Admin Rahul `0.90`, Old Wiki `0.50`, Slack Rumor `0.30`). Close it with `X` or `Esc`.

### [0:40 – 1:45] Steps 1–4: Corroboration, Dependencies & Replacement
- **Click:** **Step Through Demo (0/11)** -> *"Server A uses Python 3.10"* from Old Wiki (`2026-01-10`).
  - **Narration:** "Step 1 stores Python 3.10 as CURRENT with Old Wiki's trust of 0.50."
- **Click:** **Step Through Demo (1/11)** -> Prod Monitoring Agent repeats Python 3.10 (`2026-02-01`).
  - **Narration:** "Step 2 sees a duplicate in the same context—instead of creating a second node, it REINFORCES confidence via noisy-OR (`0.50 -> 0.97`) and adds Monitoring Agent to the provenance chain."
- **Click:** **Step Through Demo (2/11)** & **(3/11)** -> *"Billing Service runs on Server A"* & *"Billing Service requires Python 3.10"*.
  - **Narration:** "Billing Service now has `depends_on` edges pointing to Server A's Python version."
- **Click:** **Step Through Demo (4/11)** -> Admin Rahul: *"Server A migrated to Python 3.12"* (`2026-03-15`).
  - **Narration:** "Watch the graph: `3.10` turns grey (`HISTORICAL`), `3.12` becomes green (`CURRENT`) with an orange `supersedes` arrow, and NetworkX automatically flags both Billing Service nodes yellow (`NEEDS_REVALIDATION`) in the **Needs re-validation** accordion!"

### [1:45 – 2:45] Steps 5–7: Rejection, Coexistence & Refinement
- **Click:** **Step Through Demo (5/11)** -> Slack Rumor: *"Server A is still on Python 3.9"* (`2026-04-01`).
  - **Narration:** "A low-trust Slack rumor tries to revert Server A to 3.9—it is REJECTED (red node) without touching current state."
- **Click:** **Step Through Demo (6/11)** -> *"Server A staging uses Python 3.11"* (`env=staging`).
  - **Narration:** "Non-overlapping contexts COEXIST—prod stays 3.12 while staging stays 3.11, both green CURRENT."
- **Click:** **Step Through Demo (7/11)** -> *"Server A uses Python 3.12.4"*.
  - **Narration:** "A patch refinement triggers MODIFY, closing 3.12 into history and advancing current to 3.12.4."

### [2:45 – 3:45] Steps 8–9: Out-of-Order History & Manual Conflict Resolution
- **Click:** **Step Through Demo (8/11)** -> *"Server A used Python 3.8 in 2025"* (`2025-06-01`).
  - **Narration:** "A late-arriving 2025 fact is inserted cleanly into history `[2025-06-01 -> 2026-01-10)` as `HISTORICAL_INSERT` without disturbing current 3.12.4."
- **Click:** **Step Through Demo (9/11)** & **(10/11)** -> Admin Rahul says *"Auth Service uses Node 20"* (`10:00`) and Security Scanner says *"Auth Service uses Node 22"* (`12:00`).
  - **Narration:** "Two trusted sources disagree within two hours (`eff=0.90` vs `0.92`, margin `0.02 <= 0.10`)—the engine refuses to guess silently, marks both amber (`DISPUTED`), and auto-opens the **Conflicts & review** accordion."
- **Click:** **Accept "22"** inside **Conflicts & review**.
  - **Narration:** "Human-in-the-loop resolution promotes Node 22 to CURRENT and appends the decision to the audit log."

### [3:45 – 5:00] Step 10: Time-Travel, Provenance & Ask Memory
- **Click** the chevron on the bottom **Temporal validity & time-travel** strip to expand it, then click **2026-02-15 (Feb)**, then **Live (Now)**.
  - **Narration:** "Clicking the time-travel preset rewinds the live knowledge graph back to February—showing Python 3.10 as CURRENT!"
- **Click** the green `python_version = 3.12.4` node (or its timeline bar) to open the **Provenance Drawer**, showing the assertion chain (`INHERITED`, `REFINED`) and supersession history (`3.12 -> 3.10 -> 3.8`). Close the drawer.
- **Click** the floating **Ask memory** button at bottom-right and run the 4 sample chips:
  1. `"What does Server A use now?"` -> `Server A currently uses Python 3.12.4 in prod (env=prod).`
  2. `"What did Server A use in February?"` -> `3.10`
  3. `"What does Server A staging use?"` -> `3.11`
  4. `"Which memories need re-validation?"` -> Billing Service `host=Server A` and `required_python_version=3.10`.
- **Bonus:** Open **Sources**, raise **Slack Rumor** trust slider to `0.96` and click **Save**, then click **+ Add fact** in the top toolbar to ingest a contradicting claim and show how live trust changes alter decisions.
