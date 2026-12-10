import time

import pytest
from httpx import ASGITransport, AsyncClient

import app
import memory


@pytest.fixture
def workspace_storage(tmp_path, monkeypatch):
    monkeypatch.setattr(memory, "BUCKET", "")
    monkeypatch.setattr(memory, "LOCAL", tmp_path)
    return memory.new_key()


async def test_legacy_mockup_is_preserved_when_generating_another(workspace_storage, monkeypatch):
    key = workspace_storage
    first = {"proposal_id": 1, "spec": {"title": "Original"}}
    await memory.write(key, {
        "proposals": [{"id": 1}, {"id": 2}, {"id": 3}],
        "recommended_id": 2,
        "approval": {"proposal_id": 1, "started_at": time.time()},
        "prototype": first,
        "rating": 7,
    })
    generated = []

    async def generate(proposal, used_layouts):
        saved, _ = await memory.read(key)
        assert saved["approvals"]["2"]["proposal_id"] == 2
        generated.append(proposal["id"])
        return {"title": "Second"}

    monkeypatch.setattr(app.studio, "prototype", generate)
    headers = {"Authorization": f"Bearer {key}"}
    async with AsyncClient(transport=ASGITransport(app=app.app), base_url="http://test", headers=headers) as client:
        reopened = (await client.get("/api/workspace")).json()
        assert reopened["prototypes"] == {"1": {**first, "rating": 7}}
        result = await client.post("/api/workspace/prototype", json={"proposal_id": 2})
        assert result.status_code == 200
        assert set(result.json()["prototypes"]) == {"1", "2"}
        repeat = await client.post("/api/workspace/prototype", json={"proposal_id": 1})
        assert repeat.status_code == 200
        assert generated == [2]
        assert (await client.post("/api/workspace/feedback", json={"proposal_id": 2, "rating": 4})).status_code == 200
        assert (await client.post("/api/workspace/feedback", json={"proposal_id": 3, "rating": 5})).status_code == 409
        saved = (await client.get("/api/workspace")).json()
        assert saved["prototypes"]["1"] == {**first, "rating": 7}
        assert saved["prototypes"]["2"]["rating"] == 4
        assert "3" not in saved["approvals"]


async def test_pending_approval_prevents_conflicting_writes(workspace_storage, monkeypatch):
    key = workspace_storage
    async with AsyncClient(transport=ASGITransport(app=app.app), base_url="http://test",
                           headers={"Authorization": f"Bearer {key}"}) as client:
        async def generate(proposal, used_layouts):
            assert (await client.post("/api/workspace/prototype", json={"proposal_id": 2})).status_code == 409
            assert (await client.post("/api/workspace/prototype", json={"proposal_id": 1})).status_code == 409
            assert (await client.post("/api/workspace/feedback", json={"rating": 7})).status_code == 409
            raise ValueError("Temporary mockup model error")

        await memory.write(key, {"proposals": [{"id": 1}, {"id": 2}], "recommended_id": 1})
        monkeypatch.setattr(app.studio, "prototype", generate)
        assert (await client.post("/api/workspace/prototype", json={"proposal_id": 1})).status_code == 502

        async def retry(proposal, used_layouts):
            return {"title": "Recovered"}

        monkeypatch.setattr(app.studio, "prototype", retry)
        assert (await client.post("/api/workspace/prototype", json={"proposal_id": 2})).status_code == 200


async def test_upgrade_preserves_existing_preview_until_success(workspace_storage, monkeypatch):
    key = workspace_storage
    original = {"proposal_id": 1, "spec": {"title": "Original", "format": "app_screens_v2"}}
    await memory.write(key, {"proposals": [{"id": 1}], "recommended_id": 1, "prototype": original, "rating": 7})

    async def redesign(proposal, used_layouts):
        pending, _ = await memory.read(key)
        assert pending["prototypes"]["1"]["spec"] == original["spec"]
        assert pending["approvals"]["1"]["upgrading"] is True
        return {"format": app.studio.MOCKUP_FORMAT, "screens": [{"layout": "map"}]}

    monkeypatch.setattr(app.studio, "prototype", redesign)
    async with AsyncClient(transport=ASGITransport(app=app.app), base_url="http://test",
                           headers={"Authorization": f"Bearer {key}"}) as client:
        response = await client.post("/api/workspace/prototype", json={"proposal_id": 1, "upgrade": True})
        assert response.status_code == 200
        saved = response.json()
        assert saved["prototypes"]["1"]["spec"]["format"] == app.studio.MOCKUP_FORMAT
        assert saved["prototypes"]["1"]["rating"] == 7
        assert not saved["approvals"]["1"].get("upgrading")


async def test_mockup_retries_a_primary_layout_used_by_another_proposal(monkeypatch):
    from types import SimpleNamespace

    repeated = SimpleNamespace(screens=[SimpleNamespace(layout="map"), SimpleNamespace(layout="reader")])
    alternate = SimpleNamespace(
        screens=[SimpleNamespace(layout="player"), SimpleNamespace(layout="calendar")],
        model_dump=lambda: {"format": app.studio.MOCKUP_FORMAT},
    )
    responses = iter((repeated, alternate))

    async def generate(model, instruction, prompt, schema):
        assert '"used_primary_layouts": ["map"]' in prompt
        return next(responses)

    monkeypatch.setattr(app.research, "json_model", generate)
    assert await app.studio.prototype({"name": "Speaking practice"}, ["map"]) == alternate.model_dump()
