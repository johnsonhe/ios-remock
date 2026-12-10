"""Compare keyword and hybrid recall on three hand-inspected review cases."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hybrid
import store

# Selected after inspecting these review texts. This is a small diagnostic set.
CASES = [
    ("572688855", "alerts locked behind Pro", {"14495111029"}, "An alerts paywall complaint."),
    ("281796108", "access downloaded notes without connectivity", {"14546463136"}, "Downloaded notebooks still fail offline."),
    ("324684580", "commercial interruptions between tracks", {"14746746480", "14746696595", "14746901999"}, "Reviewers describe ads interrupting playback."),
]

if __name__ == "__main__":
    store.initialize()
    for app, query, relevant, label in CASES:
        expected = {f"apple:us:{app}:{rid}" for rid in relevant}
        print(f"\n{query} — {label}")
        for mode in ("keyword", "hybrid"):
            rows = hybrid.search(query, app_ids=[app], mode=mode)["reviews"]
            assert all(row["app_id"] == app for row in rows)
            ids = [row["id"] for row in rows]
            hits = [i for i, rid in enumerate(ids, start=1) if rid in expected]
            print(f"{mode:8} recall@8={len(hits) / len(expected):.2f} relevant ranks={hits}")
