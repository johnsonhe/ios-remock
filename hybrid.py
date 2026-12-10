"""Reciprocal rank fusion of SQLite BM25 and MiniLM cosine similarity."""
from functools import lru_cache
import json

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

import store

ENCODER = store.DATA / "encoder"


@lru_cache(maxsize=1)
def encoder():
    tokenizer = Tokenizer.from_file(str(ENCODER / "tokenizer.json"))
    tokenizer.enable_truncation(max_length=128)
    tokenizer.enable_padding()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(ENCODER / "model.onnx"), options, providers=["CPUExecutionProvider"])
    return tokenizer, session


def embed(texts):
    tokenizer, session = encoder()
    batch = tokenizer.encode_batch(texts)
    values = {
        "input_ids": np.array([e.ids for e in batch], dtype=np.int64),
        "attention_mask": np.array([e.attention_mask for e in batch], dtype=np.int64),
        "token_type_ids": np.array([e.type_ids for e in batch], dtype=np.int64),
    }
    output = session.run(None, {i.name: values[i.name] for i in session.get_inputs()})[0]
    mask = values["attention_mask"][..., None]
    vectors = (output * mask).sum(axis=1) / mask.sum(axis=1)
    return (vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-12)).astype(np.float32)


@lru_cache(maxsize=1)
def index():
    ids = json.loads((ENCODER / "ids.json").read_text())
    vectors = np.load(ENCODER / "vectors.npy", mmap_mode="r", allow_pickle=False)
    return {rid: i for i, rid in enumerate(ids)}, vectors


def search(query, app_ids=None, category="", corpus="identified", min_rating=1, max_rating=5, mode="hybrid"):
    where, params = store._review_filter("", app_ids, category, max_rating, min_rating, corpus)
    terms = store.query_tokens(query)
    if not terms:
        return {"reviews": [], "method": "Enter a specific review search."}

    with store.connect() as db:
        lexical = [row[0] for row in db.execute(
            f"""SELECT r.id FROM reviews_fts JOIN reviews r ON r.rowid=reviews_fts.rowid
                WHERE reviews_fts MATCH ? AND {where}
                ORDER BY bm25(reviews_fts),r.id LIMIT 40""",
            [" OR ".join(f'"{t}"' for t in terms), *params],
        )]
        semantic = []
        if mode == "hybrid" and corpus != "pooled":
            positions, vectors = index()
            scoped = [row[0] for row in db.execute(f"SELECT r.id FROM reviews r WHERE {where} AND r.app_id IS NOT NULL", params)]
            ids = [rid for rid in scoped if rid in positions]
            if ids:
                embedded = embed([query[:1500]])[0]
                scores = vectors[[positions[rid] for rid in ids]] @ embedded
                semantic = [ids[i] for i in np.argsort(-scores, kind="stable")[:40] if scores[i] >= .22]
        ranks = {}
        for channel, ids in (("keyword", lexical), ("semantic", semantic)):
            for rank, rid in enumerate(ids, 1):
                ranks.setdefault(rid, {})[channel] = rank
        ordered = sorted(ranks, key=lambda rid: (-sum(1 / (30 + i) for i in ranks[rid].values()), rid))[:8]
        if not ordered:
            return {"reviews": [], "method": "No search results in this scope."}
        rows = db.execute(
            f"""SELECT r.*, a.name app_name, a.category FROM reviews r LEFT JOIN apps a ON a.id=r.app_id
                WHERE r.id IN ({','.join('?' for _ in ordered)})""", ordered
        )
        by_id = {row["id"]: dict(row) for row in rows}
    return {
        "reviews": [{**by_id[rid], "search_ranks": ranks[rid]} for rid in ordered],
        "method": (
            "SQLite BM25 plus MiniLM cosine similarity; reciprocal rank fusion. Semantic index covers packaged identified reviews."
            if mode == "hybrid" and corpus != "pooled"
            else "SQLite BM25 keyword ranking."
        ),
    }
