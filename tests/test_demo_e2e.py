"""End-to-end API tests covering FastAPI routes and the full 10-step demo scenario."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.config import EngineConfig
from backend.database import Database
from backend.main import app, get_db, get_engine_config


@pytest.fixture
def client() -> TestClient:
    test_db = Database(":memory:")
    test_cfg = EngineConfig(db_path=":memory:", gemini_api_key=None)
    app.dependency_overrides[get_db] = lambda: test_db
    app.dependency_overrides[get_engine_config] = lambda: test_cfg
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_full_demo_e2e_via_api(client: TestClient) -> None:
    resp = client.post("/demo/load")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "loaded"
    decisions = [s["decision"] for s in data["steps"]]
    assert decisions == [
        "CREATE",
        "REINFORCE",
        "CREATE",
        "CREATE",
        "REPLACE",
        "REJECT",
        "COEXIST",
        "MODIFY",
        "HISTORICAL_INSERT",
        "CREATE",
        "DISPUTED",
    ]

    # Verify graph endpoint (current + time-travel)
    g_now = client.get("/graph?include_sources=true").json()
    assert len(g_now["nodes"]) >= 10
    edge_types = {e["type"] for e in g_now["edges"]}
    assert {"supersedes", "depends_on", "conflicts_with", "supported_by"}.issubset(edge_types)

    g_feb = client.get("/graph?as_of=2026-02-15T00:00:00Z").json()
    server_a_feb = [
        n for n in g_feb["nodes"] if n.get("subject") == "Server A" and n.get("status") == "CURRENT"
    ]
    assert [n["value"] for n in server_a_feb] == ["3.10"]

    # Verify unresolved conflict from Step 9 & resolve it via API
    conflicts = client.get("/conflicts?unresolved_only=true").json()
    assert len(conflicts) == 1
    cnf = conflicts[0]
    res_resolve = client.post(
        f"/conflicts/{cnf['id']}/resolve",
        json={"winning_memory_id": cnf["new_memory_id"], "resolution_note": "Confirmed Node 22"},
    )
    assert res_resolve.status_code == 200
    assert res_resolve.json()["resolved"] is True

    # Verify provenance & history endpoints
    mems = client.get("/memories?subject=Server A&attribute=python_version").json()
    current_3124 = next(m for m in mems if m["value"] == "3.12.4")
    prov = client.get(f"/memories/{current_3124['id']}/provenance").json()
    assert len(prov["provenance"]) >= 2
    assert len(prov["supersession_chain"]) >= 2

    hist = client.get(f"/memories/{current_3124['id']}/history").json()
    assert [h["value"] for h in hist] == ["3.8", "3.10", "3.12", "3.12.4"]

    # Verify Step 10 /ask answers
    q_now = client.post("/ask", json={"question": "What does Server A use now?"}).json()
    assert "3.12.4" in q_now["answer"]

    q_feb = client.post("/ask", json={"question": "What did Server A use in February?"}).json()
    assert "3.10" in q_feb["answer"]

    q_stg = client.post("/ask", json={"question": "What does Server A staging use?"}).json()
    assert "3.11" in q_stg["answer"]

    q_rev = client.post("/ask", json={"question": "Which memories need re-validation?"}).json()
    assert "Billing Service" in q_rev["answer"]

    # Verify source update & audit log
    srcs = client.get("/sources").json()
    assert len(srcs) == 5
    upd = client.put("/sources/slack_rumor", json={"base_trust": 0.25}).json()
    assert upd["base_trust"] == 0.25

    audits = client.get("/audit").json()
    assert len(audits) >= 12


def test_batch_ingest_and_reset(client: TestClient) -> None:
    client.post("/demo/reset")
    res = client.post(
        "/memories/ingest-batch",
        json={
            "items": [
                {"text": "Cache A uses Redis 7.0", "source_id": "monitoring_agent", "timestamp": "2026-01-01T00:00:00Z"},
                {"text": "Cache A uses Redis 7.2", "source_id": "admin_rahul", "timestamp": "2026-03-01T00:00:00Z"},
            ]
        },
    )
    assert res.status_code == 200
    items = res.json()
    assert [i["decision"] for i in items] == ["CREATE", "REPLACE"]


def test_demo_idempotent_and_step_through_and_trust_edit(client: TestClient) -> None:
    # Load twice -> idempotent
    r1 = client.post("/demo/load").json()
    r2 = client.post("/demo/load").json()
    assert r1["steps_executed"] == r2["steps_executed"]

    # Step-through mode
    client.post("/demo/reset")
    steps = client.get("/demo/steps").json()
    assert len(steps) == 11
    s0 = client.post("/demo/step/0").json()
    assert s0["result"]["decision"] == "CREATE"
    s1 = client.post("/demo/step/1").json()
    assert s1["result"]["decision"] == "REINFORCE"

    # Editing source trust visibly alters later decision:
    # Boost slack_rumor trust from 0.30 -> 0.96, then ingest contradicting claim -> REPLACE instead of REJECT
    client.post("/demo/reset")
    client.post("/memories/ingest", json={"text": "Web A uses Nginx 1.24", "source_id": "monitoring_agent", "timestamp": "2026-01-01T00:00:00Z"})
    r_low = client.post("/memories/ingest", json={"text": "Web A uses Nginx 1.25", "source_id": "slack_rumor", "timestamp": "2026-02-01T00:00:00Z"}).json()
    assert r_low["decision"] == "REJECT"

    client.put("/sources/slack_rumor", json={"base_trust": 0.96})
    r_high = client.post("/memories/ingest", json={"text": "Web A uses Nginx 1.26", "source_id": "slack_rumor", "timestamp": "2026-03-01T00:00:00Z"}).json()
    assert r_high["decision"] == "REPLACE"
