"""Check on-demand generation and reopening two proposal mockups."""
import argparse
import json
from pathlib import Path
import time

import httpx

parser = argparse.ArgumentParser()
parser.add_argument("url")
parser.add_argument("--output", type=Path)
args = parser.parse_args()
base = args.url.rstrip("/")
start = time.monotonic()
with httpx.Client(base_url=base, timeout=290) as client:
    health = client.get("/health")
    health.raise_for_status()
    print("Health:", health.json(), flush=True)
    question = ("Find small app ideas for a solo iOS developer based on friction reported in Notion, "
                "Evernote, and Todoist US reviews. Focus on reminders, pricing, and offline workflows.")
    with client.stream("POST", "/chat/stream", json={"message": question, "workflow": "studio"}) as response:
        response.raise_for_status()
        done = None
        for line in response.iter_lines():
            if line.startswith("data: "):
                event = json.loads(line[6:])
                if event["type"] == "agent_start":
                    print(event["agent"], event["topic"], flush=True)
                if event["type"] == "done":
                    done = event
    assert done and done["status"] == "complete" and done["workspace"], (done or {}).get("studio_error")
    created = done["workspace"]
    key = created.pop("key")
    headers = {"Authorization": "Bearer " + key}
    assert len(created["proposals"]) == 3
    assert not created["approvals"] and not created["prototypes"]
    assert any(c["name"] == "hybrid_reviews" and c["result"].get("reviews") for c in done["result"]["tool_calls"])
    assert client.get("/api/workspace").status_code == 404
    assert client.post("/api/workspace/prototype", headers=headers, json={"proposal_id": 0}).status_code == 422
    saved = client.get("/api/workspace", headers=headers)
    saved.raise_for_status()
    assert saved.json() == created
    pick = next(p for p in created["proposals"] if p["id"] != created["recommended_id"])
    print("Judge recommended", created["recommended_id"], "user selected", pick["id"], pick["name"], flush=True)
    result = client.post("/api/workspace/prototype", headers=headers, json={"proposal_id": pick["id"]})
    result.raise_for_status()
    finished = result.json()
    assert finished["approval"]["proposal_id"] == finished["prototype"]["proposal_id"] == pick["id"]
    assert finished["prototype"]["spec"]["format"] == "app_screens_v3"
    assert len(finished["prototype"]["spec"]["screens"]) == 2
    assert set(finished["prototypes"]) == {str(pick["id"])}
    first = finished["prototype"]
    second_id = created["recommended_id"]
    result = client.post("/api/workspace/prototype", headers=headers, json={"proposal_id": second_id})
    result.raise_for_status()
    finished = result.json()
    assert set(finished["prototypes"]) == {str(pick["id"]), str(second_id)}
    assert finished["prototypes"][str(pick["id"])] == first
    assert finished["prototype"]["proposal_id"] == second_id
    first_layout = first["spec"]["screens"][0]["layout"]
    second_layout = finished["prototype"]["spec"]["screens"][0]["layout"]
    assert first_layout != second_layout
    for proposal_id, value in [(pick["id"], 8), (second_id, 6)]:
        response = client.post("/api/workspace/feedback", headers=headers, json={"proposal_id": proposal_id, "rating": value})
        response.raise_for_status()
        assert response.json() == {"rating": value}
    finished = client.get("/api/workspace", headers=headers).json()
    assert finished["prototypes"][str(pick["id"])]["rating"] == 8
    assert finished["prototypes"][str(second_id)]["rating"] == 6
    repeated = client.post("/api/workspace/prototype", headers=headers, json={"proposal_id": pick["id"]})
    assert repeated.status_code == 200 and repeated.json() == finished
    for prototype in finished["prototypes"].values():
        print("Mockup:", prototype["spec"]["title"], "→", [screen["heading"] for screen in prototype["spec"]["screens"]], flush=True)
    print("Verified in", round(time.monotonic() - start, 2), "seconds", flush=True)
    if args.output:
        args.output.write_text(json.dumps({"workspace": finished, "elapsed": done["elapsed"]}, ensure_ascii=False, indent=2))
