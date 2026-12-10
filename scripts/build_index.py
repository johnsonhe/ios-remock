"""Embed the packaged identified review snapshot in batches."""
import gzip
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import hybrid
import store

with gzip.open(store.DATA / "reviews.jsonl.gz", "rt") as f:
    reviews = [r for line in f if (r := json.loads(line))["app_id"]]
reviews.sort(key=lambda r: r["id"])
vectors = []
for start in range(0, len(reviews), 48):
    batch = reviews[start:start + 48]
    vectors.append(hybrid.embed([f"{r['title']} {r['text']}" for r in batch]))
    if start % 960 == 0:
        print(f"Encoded {start + len(batch)}/{len(reviews)} reviews", flush=True)
np.save(hybrid.ENCODER / "vectors.npy", np.concatenate(vectors), allow_pickle=False)
(hybrid.ENCODER / "ids.json").write_text(json.dumps([r["id"] for r in reviews]))
