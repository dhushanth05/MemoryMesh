# MemoryMesh — 5-Minute Demo Narration Script

**Setup before recording:**
- Run `run.bat` (Windows) or `./run.sh` (Linux/macOS), or start backend (`uvicorn backend.main:app --port 8000`) and frontend (`npm run dev` in `frontend/`).
- Open `http://127.0.0.1:5173`. Click **Reset** if needed so the graph starts clean.

---

### [0:00 – 0:40] The Problem & Architecture
- **Narration:** "AI agents today append memories blindly—leading to stale facts, silent contradictions, and broken downstream assumptions. MemoryMesh is a conflict-aware long-term memory engine. Everything you see here runs 100% deterministically with zero API keys—and optionally pairs with Gemini for free-text extraction."
- **Visual cue:** Point to the **Deterministic Engine** badge in the top bar and the **Sources & Trust** panel on the left (Monitoring Agent `0.95`, Admin Rahul `0.90`, Old Wiki `0.50`, Slack Rumor `0.30`).

### [0:40 – 1:45] Steps 1–4: Corroboration, Dependencies & Replacement
- **Click:** **Step Through Demo (1/11)** -> *"Server A uses Python 3.10"* from Old Wiki (`2026-01-10`).
  - **Narration:** "Step 1 stores Python 3.10 as CURRENT with Old Wiki's trust of 0.50."
- **Click:** **Step Through Demo (2/11)** -> Prod Monitoring Agent repeats Python 3.10 (`2026-02-01`).
  - **Narration:** "Step 2 detects a duplicate in the same context—instead of creating a second node, it REINFORCES confidence via noisy-OR and adds Monitoring Agent to the provenance chain."
- **Click:** **Step Through Demo (3/11)** & **(4/11)** -> *"Billing Service runs on Server A"* & *"Billing Service requires Python 3.10"*.
  - **Narration:** "Billing Service now has cyan `depends_on` edges pointing to Server A's Python version."
- **Click:** **Step Through Demo (5/11)** -> Admin Rahul: *"Server A migrated to Python 3.12"* (`2026-03-15`).
  - **Narration:** "Watch the graph: `3.10` turns grey (`HISTORICAL`), `3.12` becomes green (`CURRENT`) with a purple `supersedes` edge, and NetworkX automatically flags both Billing Service nodes yellow (`NEEDS_REVALIDATION`)!"

### [1:45 – 2:45] Steps 5–7: Rejection, Coexistence & Refinement
- **Click:** **Step Through Demo (6/11)** -> Slack Rumor: *"Server A is still on Python 3.9"* (`2026-04-01`).
  - **Narration:** "A low-trust Slack rumor tries to revert Server A to 3.9—it is REJECTED (red node) without touching current state."
- **Click:** **Step Through Demo (7/11)** -> *"Server A staging uses Python 3.11"* (`env=staging`).
  - **Narration:** "Non-overlapping contexts COEXIST—prod stays 3.12 while staging stays 3.11, both green CURRENT."
- **Click:** **Step Through Demo (8/11)** -> *"Server A uses Python 3.12.4"*.
  - **Narration:** "A patch refinement triggers MODIFY, archiving 3.12 and advancing current to 3.12.4."

### [2:45 – 3:45] Steps 8–9: Out-of-Order History & Manual Conflict Resolution
- **Click:** **Step Through Demo (9/11)** -> *"Server A used Python 3.8 in 2025"* (`2025-06-01`).
  - **Narration:** "A late-arriving 2025 fact is inserted cleanly into the timeline `[2025-06-01 -> 2026-01-10)` as HISTORICAL without disturbing current 3.12.4."
- **Click:** **Step Through Demo (10/11)** & **(11/11)** -> Admin Rahul says *"Auth Service uses Node 20"* (`10:00`) and Security Scanner says *"Auth Service uses Node 22"* (`12:00`).
  - **Narration:** "Two high-trust sources disagree within hours—the engine refuses to guess silently and marks both orange (`DISPUTED`) in Conflicts & Review."
- **Click:** **Accept "22"** in the Conflicts & Review panel.
  - **Narration:** "Human-in-the-loop resolution promotes Node 22 to CURRENT and records the decision in the append-only audit log."

### [3:45 – 5:00] Step 10: Time-Travel, Provenance & Ask Memory
- **Click:** Timeline preset **2026-02-15 (Feb)**, then **Live (Now)**.
  - **Narration:** "Sliding the As-Of time-travel control rewinds the live knowledge graph back to February—showing Python 3.10 as CURRENT!"
- **Click:** The green `Server A: python_version=3.12.4` node to open the **Provenance Drawer**, showing the full assertion chain and supersession history.
- **Click** the 4 preset pills in **Ask Memory**:
  1. `"What does Server A use now?"` -> `3.12.4`
  2. `"What did Server A use in February?"` -> `3.10`
  3. `"What does Server A staging use?"` -> `3.11`
  4. `"Which memories need re-validation?"` -> Billing Service items.
- **Bonus:** Adjust **Slack Rumor** trust slider to `0.98`, click **Save**, and ingest a contradicting fact to show how live source trust changes alter engine decisions.
