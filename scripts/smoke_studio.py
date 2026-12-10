"""Check the public studio workflow, choosing an idea other than the recommendation."""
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
    assert len(created["proposals"]) in (2, 3)
    assert not created["approval"] and not created["prototype"]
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
    assert finished["prototype"]["spec"]["inputs"]
    assert client.post("/api/workspace/prototype", headers=headers, json={"proposal_id": created["recommended_id"]}).status_code == 409
    assert client.get("/api/workspace", headers=headers).json() == finished
    rating = client.post("/api/workspace/feedback", headers=headers, json={"rating": 8})
    assert rating.json() == {"rating": 8}
    assert client.get("/api/workspace", headers=headers).json()["rating"] == 8
    print("Mockup:", finished["prototype"]["spec"]["title"], "→", finished["prototype"]["spec"]["action"], flush=True)
    print("Proposal usage:", created["usage"], "Mockup usage:", finished["prototype"]["usage"], flush=True)
    print("Verified in", round(time.monotonic() - start, 2), "seconds", flush=True)
    if args.output:
        args.output.write_text(json.dumps({"workspace": finished, "elapsed": done["elapsed"]}, ensure_ascii=False, indent=2))
